import { Router, Request, Response } from 'express';
import { Worker } from 'worker_threads';
import path from 'path';
import { db } from '../db';

const router = Router();

// In-memory global jobs map
interface JobState {
    jobId: string;
    status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
    progressPct: number;
    currentPhase: string;
    currentBest?: any;
    estimatedCompletionAt?: string;
    planId?: string;
    error?: string;
    worker?: Worker;
    queuedAt: string;
}

const jobsMap = new Map<string, JobState>();

// 1. POST /api/schedule/run - 提交排程設定並啟動背景運算
router.post('/run', (req: Request, res: Response) => {
    const { startDate, endDate, lineIds, weights, qualityLevel, safetyStockPolicy } = req.body;

    if (!startDate || !endDate || !qualityLevel || !safetyStockPolicy) {
        res.status(400).json({ message: 'Missing required fields: startDate, endDate, qualityLevel, safetyStockPolicy' });
        return;
    }

    const jobId = `JOB-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const queuedAt = new Date().toISOString();

    const job: JobState = {
        jobId,
        status: 'QUEUED',
        progressPct: 0,
        currentPhase: '前處理',
        queuedAt
    };

    jobsMap.set(jobId, job);

    try {
        const isTs = __filename.endsWith('.ts');
        const workerPath = isTs 
            ? path.resolve(__dirname, '../workers/scheduleWorker.ts') 
            : path.resolve(__dirname, '../workers/scheduleWorker.js');

        // 建立背景工作執行緒，傳入 jobId 與請求參數
        const worker = new Worker(workerPath, {
            workerData: { jobId, request: req.body },
            execArgv: isTs ? ['-r', 'ts-node/register'] : []
        });

        job.worker = worker;
        job.status = 'RUNNING';
        job.estimatedCompletionAt = new Date(Date.now() + 8000).toISOString(); // 模擬排程需要約 8 秒

        worker.on('message', (msg) => {
            if (msg.type === 'PROGRESS') {
                job.progressPct = msg.progressPct;
                job.currentPhase = msg.currentPhase;
                if (msg.currentBest) {
                    job.currentBest = msg.currentBest;
                }
            } else if (msg.type === 'COMPLETED') {
                job.status = 'COMPLETED';
                job.progressPct = 100;
                job.currentPhase = '完成';
                job.planId = msg.planId;
                if (msg.currentBest) {
                    job.currentBest = msg.currentBest;
                }
                job.worker = undefined;
                console.log(`Job ${jobId} completed successfully. Generated Plan: ${msg.planId}`);
            } else if (msg.type === 'FAILED') {
                job.status = 'FAILED';
                job.currentPhase = '失敗';
                job.error = msg.error;
                job.worker = undefined;
                console.error(`Job ${jobId} failed inside worker:`, msg.error);
            }
        });

        worker.on('error', (err: any) => {
            job.status = 'FAILED';
            job.currentPhase = '異常結束';
            job.error = err.message;
            job.worker = undefined;
            console.error(`Job ${jobId} worker thread error:`, err);
        });

        worker.on('exit', (code) => {
            if (code !== 0 && job.status === 'RUNNING') {
                job.status = 'FAILED';
                job.currentPhase = '異常結束';
                job.error = `Worker exited with code ${code}`;
                job.worker = undefined;
                console.error(`Job ${jobId} worker thread exited unexpectedly with code ${code}`);
            }
        });

        // 立即回傳 Job 資訊
        res.json({
            jobId,
            status: 'QUEUED',
            queuedAt
        });

    } catch (error: any) {
        console.error('Failed to launch schedule worker thread:', error);
        job.status = 'FAILED';
        job.currentPhase = '失敗';
        job.error = error.message;
        job.worker = undefined;

        res.status(500).json({ message: 'Failed to launch background worker thread', error: error.message });
    }
});

// 2. GET /api/schedule/jobs/:jobId/status - 取得背景排程任務狀態
router.get('/jobs/:jobId/status', (req: Request, res: Response) => {
    const jobId = req.params.jobId as string;
    const job = jobsMap.get(jobId);

    if (!job) {
        res.status(404).json({ message: `Job with ID "${jobId}" not found` });
        return;
    }

    res.json({
        jobId: job.jobId,
        status: job.status,
        progressPct: job.progressPct,
        currentPhase: job.currentPhase,
        currentBest: job.currentBest,
        estimatedCompletionAt: job.estimatedCompletionAt,
        planId: job.planId,
        error: job.error
    });
});

// 3. DELETE /api/schedule/jobs/:jobId - 中斷並取消背景排程任務
router.delete('/jobs/:jobId', async (req: Request, res: Response) => {
    const jobId = req.params.jobId as string;
    const job = jobsMap.get(jobId);

    if (!job) {
        res.status(404).json({ message: `Job with ID "${jobId}" not found` });
        return;
    }

    try {
        if (job.worker) {
            await job.worker.terminate();
        }

        job.status = 'FAILED';
        job.currentPhase = '已取消';
        job.error = 'Job cancelled by user';
        job.worker = undefined;

        res.status(204).send();
    } catch (error: any) {
        console.error(`Error terminating worker for job ${jobId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// ── Phase 4：排程計畫版本確認、工單鎖定與 Calendar 組合 API ──────────────────────────

// Helper: 依 planId 取得計畫統計與品質資料
function getPlanQualityAndWorkOrders(planId: string) {
    const plan = db.prepare('SELECT * FROM schedule_plan WHERE plan_id = ?').get(planId) as any;
    if (!plan) return null;

    const blocks = db.prepare(`
        SELECT mb.*, b.bom_name 
        FROM manual_block mb
        LEFT JOIN bom_master b ON mb.bom_id = b.bom_id
        WHERE mb.plan_id = ? AND mb.block_type = 'PRODUCTION'
    `).all(planId) as any[];

    let lateCount = 0;
    let setupCount = 0;
    const workOrders = blocks.map(b => {
        let noteObj: any = {};
        try {
            if (b.note) {
                noteObj = JSON.parse(b.note);
            }
        } catch (e) {}

        const isLate = noteObj.delayMinutes > 0;
        if (isLate) lateCount++;
        if (noteObj.setupMinutesBefore > 0) setupCount++;

        return {
            woId: b.block_id,
            bomId: b.bom_id,
            bomName: b.bom_name || '',
            lineId: b.line_id,
            plannedQty: b.qty,
            plannedStartTime: b.start_at,
            plannedEndTime: b.end_at,
            requiredShipDate: new Date(b.end_at).toISOString().slice(0, 10), // 估算
            deadlineAt: b.end_at, // 簡化
            isLate,
            setupMinutesBefore: noteObj.setupMinutesBefore || 0,
            alertType: noteObj.alertType || 'ON_TIME',
            locked: b.is_locked === 1,
            lockReason: b.locked_reason || undefined
        };
    });

    const totalOrders = workOrders.length;
    const deliveryRatePct = totalOrders > 0 
        ? parseFloat(((totalOrders - lateCount) / totalOrders * 100).toFixed(1)) 
        : 100.0;

    const qualityReport = {
        deliveryRatePct,
        deliveryRateTargetPct: 100.0,
        deliveryRateImprovablePct: parseFloat((100.0 - deliveryRatePct).toFixed(1)),
        setupCount,
        setupCountLowerBound: Math.max(1, Math.floor(setupCount * 0.6)),
        utilizationPct: 80.0 // 模擬平均利用率
    };

    let executionLog = null;
    try {
        if (plan.execution_log) {
            executionLog = JSON.parse(plan.execution_log);
        }
    } catch (e) {
        console.error('Failed to parse execution_log from database:', e);
    }

    return {
        planId: plan.plan_id,
        jobId: plan.job_id,
        generatedAt: plan.generated_at,
        strategyUsed: 'Heuristic+LocalSearch',
        status: plan.status,
        isWhatIf: plan.is_what_if === 1,
        qualityReport,
        workOrders,
        executionLog
    };
}

// 4. GET /api/schedule/:jobId/result - 取得特定 Job 產出的完整工單、利用率與警示明細
router.get('/:jobId/result', (req: Request, res: Response) => {
    const jobId = req.params.jobId as string;
    const job = jobsMap.get(jobId);

    let planId = job?.planId;
    if (!planId) {
        // 若記憶體內找不到，從 database 中嘗試依 job_id 找尋最近產出的 plan
        const plan = db.prepare('SELECT plan_id FROM schedule_plan WHERE job_id = ? ORDER BY created_at DESC LIMIT 1').get(jobId) as any;
        if (!plan) {
            res.status(404).json({ message: `No scheduling result found for Job "${jobId}"` });
            return;
        }
        planId = plan.plan_id;
    }

    const result = getPlanQualityAndWorkOrders(planId!);
    if (!result) {
        res.status(404).json({ message: `Plan associated with Job "${jobId}" not found` });
        return;
    }

    res.json(result);
});

// 4.5 POST /api/schedule/plans - 新建空計畫版本 (沿用前版非生產 Block)
router.post('/plans', (req: Request, res: Response) => {
    try {
        const row = db.prepare('SELECT MAX(version) as maxVer FROM schedule_plan').get() as any;
        const nextVersion = (row?.maxVer ?? 0) + 1;
        const planId = `PLAN-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        const generatedAt = new Date().toISOString();

        db.transaction(() => {
            // A. 建立計畫主檔
            db.prepare(`
                INSERT INTO schedule_plan (plan_id, job_id, version, status, is_what_if, generated_at)
                VALUES (?, 'MANUAL_CREATE', ?, 'DRAFT', 0, ?)
            `).run(planId, nextVersion, generatedAt);

            // B. 沿用上一版計畫的非生產型手動 Block
            const prevPlan = db.prepare("SELECT plan_id FROM schedule_plan WHERE plan_id != ? ORDER BY created_at DESC LIMIT 1").get(planId) as any;
            if (prevPlan) {
                const prevPlanId = prevPlan.plan_id;
                const prevManualBlocks = db.prepare(`
                    SELECT * FROM manual_block 
                    WHERE plan_id = ? AND block_type != 'PRODUCTION'
                `).all(prevPlanId) as any[];

                const insertManualBlock = db.prepare(`
                    INSERT INTO manual_block (block_id, plan_id, line_id, block_type, bom_id, qty, start_at, end_at, title, note, is_locked, locked_reason)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `);

                prevManualBlocks.forEach(b => {
                    const newBlockId = `BLOCK-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
                    insertManualBlock.run(
                        newBlockId,
                        planId,
                        b.line_id,
                        b.block_type,
                        b.bom_id || null,
                        b.qty || null,
                        b.start_at,
                        b.end_at,
                        b.title,
                        b.note || null,
                        b.is_locked,
                        b.locked_reason || null
                    );
                });
            }
        })();

        res.status(201).json({
            planId,
            version: nextVersion,
            status: 'DRAFT',
            generatedAt
        });
    } catch (error: any) {
        console.error('Error in POST /api/schedule/plans:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 5. GET /api/schedule/plans - 取得存檔的排程計畫版本清單
router.get('/plans', (req: Request, res: Response) => {
    try {
        const plans = db.prepare('SELECT * FROM schedule_plan ORDER BY created_at DESC').all() as any[];
        const result = plans.map(p => ({
            planId: p.plan_id,
            jobId: p.job_id,
            version: p.version,
            status: p.status,
            generatedAt: p.generated_at,
            confirmedAt: p.confirmed_at || undefined,
            confirmedBy: p.confirmed_by || undefined,
            isWhatIf: p.is_what_if === 1
        }));
        res.json(result);
    } catch (error: any) {
        console.error('Error in GET /api/schedule/plans:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 6. GET /api/schedule/plans/:planId - 取得特定版本的排程結果
router.get('/plans/:planId', (req: Request, res: Response) => {
    const planId = req.params.planId as string;
    const result = getPlanQualityAndWorkOrders(planId);

    if (!result) {
        res.status(404).json({ message: `Plan with ID "${planId}" not found` });
        return;
    }

    res.json(result);
});

// 6.5 DELETE /api/schedule/plans/:planId - 刪除排程計畫版本
router.delete('/plans/:planId', (req: Request, res: Response) => {
    const planId = req.params.planId as string;
    try {
        const plan = db.prepare('SELECT * FROM schedule_plan WHERE plan_id = ?').get(planId) as any;
        if (!plan) {
            res.status(404).json({ message: `Plan with ID "${planId}" not found` });
            return;
        }

        if (plan.status === 'CONFIRMED') {
            res.status(400).json({ message: '已確認發佈的計畫版本無法刪除' });
            return;
        }

        db.transaction(() => {
            db.prepare('DELETE FROM schedule_plan WHERE plan_id = ?').run(planId);
        })();

        res.status(200).json({ message: `Plan "${planId}" successfully deleted` });
    } catch (error: any) {
        console.error(`Error deleting plan ${planId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 7. POST /api/schedule/plans/:planId/confirm - 確認發佈此排程計畫
router.post('/plans/:planId/confirm', (req: Request, res: Response) => {
    const planId = req.params.planId as string;
    try {
        const plan = db.prepare('SELECT * FROM schedule_plan WHERE plan_id = ?').get(planId);
        if (!plan) {
            res.status(404).json({ message: `Plan with ID "${planId}" not found` });
            return;
        }

        db.prepare(`
            UPDATE schedule_plan 
            SET status = 'CONFIRMED', confirmed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), confirmed_by = 'System User'
            WHERE plan_id = ?
        `).run(planId);

        const updated = db.prepare('SELECT * FROM schedule_plan WHERE plan_id = ?').get(planId) as any;
        res.json({
            planId: updated.plan_id,
            jobId: updated.job_id,
            version: updated.version,
            status: updated.status,
            generatedAt: updated.generated_at,
            confirmedAt: updated.confirmed_at,
            confirmedBy: updated.confirmed_by,
            isWhatIf: updated.is_what_if === 1
        });
    } catch (error: any) {
        console.error(`Error in POST /api/schedule/plans/${planId}/confirm:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 8. POST /api/schedule/plans/:planId/locks - 鎖定與更新工單備註
router.post('/plans/:planId/locks', (req: Request, res: Response) => {
    const planId = req.params.planId as string;
    const { woId, locked, lockReason } = req.body;

    if (!woId) {
        res.status(400).json({ message: 'Missing required field: woId' });
        return;
    }

    try {
        const isLocked = locked !== undefined ? (locked ? 1 : 0) : 1;
        db.transaction(() => {
            // 寫入鎖定明細表
            db.prepare(`
                INSERT INTO schedule_work_order_lock (plan_id, wo_id, is_locked, locked_reason)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(plan_id, wo_id) DO UPDATE SET
                    is_locked = excluded.is_locked,
                    locked_reason = excluded.locked_reason,
                    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            `).run(planId, woId, isLocked, lockReason !== undefined ? lockReason : null);

            // 同步更新工單 Block
            db.prepare(`
                UPDATE manual_block 
                SET is_locked = ?, locked_reason = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                WHERE plan_id = ? AND block_id = ?
            `).run(isLocked, lockReason !== undefined ? lockReason : null, planId, woId);
        })();

        res.json({ planId, woId, locked: isLocked === 1, lockReason });
    } catch (error: any) {
        console.error('Error in POST locks:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 9. DELETE /api/schedule/plans/:planId/locks/:woId - 解除指定工單的鎖定 (保留備註)
router.delete('/plans/:planId/locks/:woId', (req: Request, res: Response) => {
    const planId = req.params.planId as string;
    const woId = req.params.woId as string;

    try {
        db.transaction(() => {
            // 更新鎖定明細
            db.prepare(`
                UPDATE schedule_work_order_lock 
                SET is_locked = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                WHERE plan_id = ? AND wo_id = ?
            `).run(planId, woId);

            // 解鎖工單 Block (保留備註)
            db.prepare(`
                UPDATE manual_block 
                SET is_locked = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                WHERE plan_id = ? AND block_id = ?
            `).run(planId, woId);
        })();

        res.status(204).send();
    } catch (error: any) {
        console.error('Error in DELETE locks:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 10. POST /api/schedule/plans/:planId/manual-blocks - 新增手動 Block
router.post('/plans/:planId/manual-blocks', (req: Request, res: Response) => {
    const planId = req.params.planId as string;
    const { lineId, type, startAt, endAt, bomId, qty, title, note, locked, lockReason } = req.body;

    if (!lineId || !type || !startAt || !title) {
        res.status(400).json({ message: 'Missing required fields: lineId, type, startAt, title' });
        return;
    }

    try {
        const blockId = `BLOCK-${Date.now()}`;
        const blockType = type.toUpperCase();
        
        let calculatedEndAt = endAt || startAt;

        // 若類型是 PRODUCTION，需要計算生產工時並寫入 end_at
        if (blockType === 'PRODUCTION') {
            if (!bomId || qty === undefined) {
                res.status(400).json({ message: 'BOM ID (bomId) and Quantity (qty) are required for PRODUCTION blocks' });
                return;
            }
            const bom = db.prepare('SELECT cycle_time_sec FROM bom_master WHERE bom_id = ? AND is_active = 1').get(bomId) as any;
            if (!bom) {
                res.status(400).json({ message: `Active BOM "${bomId}" not found` });
                return;
            }
            const durationMin = Math.ceil((qty * bom.cycle_time_sec) / 60);
            const startMs = new Date(startAt).getTime();
            calculatedEndAt = new Date(startMs + durationMin * 60 * 1000).toISOString();
        }

        db.prepare(`
            INSERT INTO manual_block (block_id, plan_id, line_id, block_type, bom_id, qty, start_at, end_at, title, note, is_locked, locked_reason)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            blockId,
            planId,
            lineId,
            blockType,
            bomId || null,
            qty || null,
            startAt,
            calculatedEndAt,
            title,
            note || null,
            locked ? 1 : 0,
            lockReason || null
        );

        const newBlock = db.prepare('SELECT * FROM manual_block WHERE block_id = ?').get(blockId) as any;
        res.status(201).json({
            blockId: newBlock.block_id,
            planId: newBlock.plan_id,
            lineId: newBlock.line_id,
            type: newBlock.block_type.charAt(0) + newBlock.block_type.slice(1).toLowerCase(), // Production, Maintenance 等
            startAt: newBlock.start_at,
            endAt: newBlock.end_at,
            bomId: newBlock.bom_id || undefined,
            qty: newBlock.qty || undefined,
            title: newBlock.title,
            note: newBlock.note || undefined,
            locked: newBlock.is_locked === 1,
            lockReason: newBlock.locked_reason || undefined
        });
    } catch (error: any) {
        console.error('Error in POST manual-blocks:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 11. PUT /api/schedule/plans/:planId/manual-blocks/:blockId - 更新手動 Block
router.put('/plans/:planId/manual-blocks/:blockId', (req: Request, res: Response) => {
    const { planId, blockId } = req.params;
    const { startAt, endAt, title, note, locked, lockReason } = req.body;

    try {
        const item = db.prepare('SELECT * FROM manual_block WHERE plan_id = ? AND block_id = ?').get(planId, blockId) as any;
        if (!item) {
            res.status(404).json({ message: `Manual block "${blockId}" not found in Plan "${planId}"` });
            return;
        }

        const finalStart = startAt !== undefined ? startAt : item.start_at;
        let finalEnd = endAt !== undefined ? endAt : item.end_at;
        const finalTitle = title !== undefined ? title : item.title;
        const finalNote = note !== undefined ? note : item.note;
        const finalLocked = locked !== undefined ? (locked ? 1 : 0) : item.is_locked;
        const finalLockReason = lockReason !== undefined ? lockReason : item.locked_reason;

        // 如果是 PRODUCTION，若時間有變動需要重新計算完工時間
        if (item.block_type === 'PRODUCTION' && startAt !== undefined && endAt === undefined) {
            const bom = db.prepare('SELECT cycle_time_sec FROM bom_master WHERE bom_id = ?').get(item.bom_id) as any;
            if (bom) {
                const durationMin = Math.ceil((item.qty * bom.cycle_time_sec) / 60);
                const startMs = new Date(finalStart).getTime();
                finalEnd = new Date(startMs + durationMin * 60 * 1000).toISOString();
            }
        }

        db.prepare(`
            UPDATE manual_block 
            SET start_at = ?, end_at = ?, title = ?, note = ?, is_locked = ?, locked_reason = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE plan_id = ? AND block_id = ?
        `).run(finalStart, finalEnd, finalTitle, finalNote, finalLocked, finalLockReason, planId, blockId);

        const updated = db.prepare('SELECT * FROM manual_block WHERE block_id = ?').get(blockId) as any;
        res.json({
            blockId: updated.block_id,
            planId: updated.plan_id,
            lineId: updated.line_id,
            type: updated.block_type.charAt(0) + updated.block_type.slice(1).toLowerCase(),
            startAt: updated.start_at,
            endAt: updated.end_at,
            bomId: updated.bom_id || undefined,
            qty: updated.qty || undefined,
            title: updated.title,
            note: updated.note || undefined,
            locked: updated.is_locked === 1,
            lockReason: updated.locked_reason || undefined
        });
    } catch (error: any) {
        console.error('Error in PUT manual-blocks:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 12. DELETE /api/schedule/plans/:planId/manual-blocks/:blockId - 刪除手動 Block
router.delete('/plans/:planId/manual-blocks/:blockId', (req: Request, res: Response) => {
    const { planId, blockId } = req.params;

    try {
        const item = db.prepare('SELECT * FROM manual_block WHERE plan_id = ? AND block_id = ?').get(planId, blockId);
        if (!item) {
            res.status(404).json({ message: `Manual block "${blockId}" not found in Plan "${planId}"` });
            return;
        }

        db.prepare('DELETE FROM manual_block WHERE plan_id = ? AND block_id = ?').run(planId, blockId);
        res.status(204).send();
    } catch (error: any) {
        console.error('Error in DELETE manual-blocks:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 13. DELETE /api/schedule/plans/:planId/work-orders - 清除排程引擎產生的工單 (僅 DRAFT 計畫，手動區塊保留)
router.delete('/plans/:planId/work-orders', (req: Request, res: Response) => {
    const planId = req.params.planId as string;

    try {
        const plan = db.prepare('SELECT * FROM schedule_plan WHERE plan_id = ?').get(planId) as any;
        if (!plan) {
            res.status(404).json({ message: `Plan with ID "${planId}" not found` });
            return;
        }

        if (plan.status !== 'DRAFT') {
            res.status(409).json({ message: `Plan "${planId}" 狀態為 "${plan.status}"，僅 DRAFT 計畫可清除排程工單` });
            return;
        }

        const result = db.transaction(() => {
            const blocks = db.prepare(
                `SELECT block_id FROM manual_block WHERE plan_id = ? AND block_type = 'PRODUCTION'`
            ).all(planId) as any[];

            for (const b of blocks) {
                db.prepare('DELETE FROM schedule_work_order_lock WHERE plan_id = ? AND wo_id = ?').run(planId, b.block_id);
            }

            db.prepare(`DELETE FROM manual_block WHERE plan_id = ? AND block_type = 'PRODUCTION'`).run(planId);

            return blocks.length;
        })();

        res.json({ planId, clearedCount: result });
    } catch (error: any) {
        console.error(`Error in DELETE work-orders for plan ${planId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 14. GET /api/schedule/plans/:planId/calendar-blocks - 週曆組合渲染端點 (融合工單、保養與手動 blocks)
router.get('/plans/:planId/calendar-blocks', (req: Request, res: Response) => {
    const planId = req.params.planId as string;
    const { weekStart, weekEnd, lineIds: lineIdsParam } = req.query;

    try {
        const plan = db.prepare('SELECT * FROM schedule_plan WHERE plan_id = ?').get(planId) as any;
        if (!plan) {
            res.status(404).json({ message: `Plan with ID "${planId}" not found` });
            return;
        }

        // 解析 lineIds 篩選
        const filterLineIds: string[] = lineIdsParam
            ? (lineIdsParam as string).split(',').filter(Boolean)
            : [];

        // 解析篩選時間範圍 (毫秒)
        const filterStartMs = weekStart ? new Date(weekStart as string).getTime() : 0;
        const filterEndMs = weekEnd ? new Date(weekEnd as string).getTime() : Infinity;

        const calendarBlocks: any[] = [];

        // A. 載入該計畫下的 manual_block (含 PRODUCTION 工單)，依 lineIds 過濾
        const lineFilter = filterLineIds.length > 0
            ? `AND mb.line_id IN (${filterLineIds.map(() => '?').join(',')})`
            : '';
        const dbBlocks = db.prepare(`
            SELECT mb.*, b.bom_name
            FROM manual_block mb
            LEFT JOIN bom_master b ON mb.bom_id = b.bom_id
            WHERE mb.plan_id = ? ${lineFilter}
        `).all(planId, ...filterLineIds) as any[];

        dbBlocks.forEach(b => {
            const blockStartMs = new Date(b.start_at).getTime();
            const blockEndMs = new Date(b.end_at).getTime();

            // 時間區間過濾
            if (blockEndMs <= filterStartMs || blockStartMs >= filterEndMs) {
                return;
            }

            const blockType = b.block_type.charAt(0) + b.block_type.slice(1).toLowerCase(); // Production, Training...
            const isProd = b.block_type === 'PRODUCTION';

            let subtitle = b.note || '';
            let status = 'normal';
            let warningIcons: any[] = [];
            let metadata: any = {};
            let setupMinutes = 0;

            if (isProd) {
                let noteObj: any = {};
                try {
                    if (b.note) {
                        noteObj = JSON.parse(b.note);
                    }
                } catch (e) {}

                subtitle = `${b.bom_name || b.bom_id} | ${b.qty} pcs`;

                const shortageDetails = noteObj.shortageDetails || [];

                // 警示狀態映射 — label 帶上具體數字，讓使用者不用點開子視窗就能看到異常的嚴重程度
                if (noteObj.alertType === 'SHORTAGE') {
                    status = 'danger';
                    const totalShortfall = shortageDetails.reduce((sum: number, s: any) => sum + (s.shortfallQty || 0), 0);
                    warningIcons.push({
                        type: 'materialShortage',
                        label: `缺料：${shortageDetails.length} 項料號，缺口共 ${totalShortfall} 單位`,
                        severity: 'danger'
                    });
                } else if (noteObj.alertType === 'LATE') {
                    status = 'danger';
                    warningIcons.push({ type: 'late', label: `嚴重遲交：慢 ${noteObj.delayMinutes || 0} 分鐘`, severity: 'danger' });
                } else if (noteObj.alertType === 'SLIGHTLY_LATE') {
                    status = 'warning';
                    warningIcons.push({ type: 'late', label: `微幅遲交：慢 ${noteObj.delayMinutes || 0} 分鐘`, severity: 'warning' });
                }

                setupMinutes = noteObj.setupMinutesBefore || 0;

                metadata = {
                    bomId: b.bom_id,
                    qty: b.qty,
                    delayMinutes: noteObj.delayMinutes || 0,
                    setupMinutesBefore: setupMinutes,
                    alertType: noteObj.alertType || 'ON_TIME',
                    soAndLines: noteObj.soAndLines || [],
                    shortageDetails
                };
            }

            calendarBlocks.push({
                id: b.block_id,
                resourceId: b.line_id,
                startAt: b.start_at,
                endAt: b.end_at,
                type: blockType,
                title: b.title,
                subtitle: subtitle || undefined,
                status,
                locked: b.is_locked === 1,
                lockReason: b.locked_reason || undefined,
                source: isProd ? 'Auto' : 'Manual',
                conflict: false,
                conflictMessages: [],
                setupPosition: setupMinutes > 0 ? 'start' : 'hidden',
                setupMinutes: setupMinutes > 0 ? setupMinutes : undefined,
                warningIcons: warningIcons.length > 0 ? warningIcons : undefined,
                metadata: Object.keys(metadata).length > 0 ? metadata : undefined
            });
        });

        // B. 自動展開保養時段（限選取的線別）
        const allLines = db.prepare('SELECT line_id FROM production_line WHERE is_active = 1').all() as any[];
        const lineIds = filterLineIds.length > 0
            ? allLines.map((l: any) => l.line_id).filter((id: string) => filterLineIds.includes(id))
            : allLines.map((l: any) => l.line_id);

        lineIds.forEach(lineId => {
            const maintenances = db.prepare('SELECT * FROM production_line_maintenance WHERE line_id = ? AND is_active = 1').all(lineId) as any[];
            maintenances.forEach(m => {
                const effMs = new Date(`${m.effective_date}T00:00:00.000Z`).getTime();
                const expMs = m.expiry_date ? new Date(`${m.expiry_date}T23:59:59.999Z`).getTime() : Infinity;

                // 若指定了篩選，只在篩選區間內展開；否則只在 plan 本身的起迄或近一週展開
                const expandStartMs = filterStartMs > 0 ? filterStartMs : Date.now();
                const expandEndMs = filterEndMs < Infinity ? filterEndMs : Date.now() + 7 * 24 * 60 * 60 * 1000;

                let currDate = new Date(expandStartMs);
                // 確保從當天零點開始
                currDate.setUTCHours(0, 0, 0, 0);

                while (currDate.getTime() <= expandEndMs) {
                    const currMs = currDate.getTime();
                    if (currMs >= effMs && currMs <= expMs) {
                        let isMatch = false;
                        if (m.recurrence === 'DAILY') {
                            isMatch = true;
                        } else if (m.recurrence === 'WEEKLY') {
                            if (currDate.getUTCDay() === m.day_of_week) {
                                isMatch = true;
                            }
                        } else if (m.recurrence === 'MONTHLY') {
                            const targetDay = new Date(m.effective_date).getUTCDate();
                            if (currDate.getUTCDate() === targetDay) {
                                isMatch = true;
                            }
                        } else if (m.recurrence === 'NONE') {
                            if (currDate.toISOString().slice(0, 10) === m.effective_date) {
                                isMatch = true;
                            }
                        }

                        if (isMatch) {
                            const dateStr = currDate.toISOString().slice(0, 10);
                            const startStr = `${dateStr}T${m.start_time}`;
                            const startMaintMs = new Date(startStr).getTime();
                            const endMaintMs = startMaintMs + m.duration_min * 60 * 1000;

                            // 時間範圍過濾
                            if (endMaintMs > filterStartMs && startMaintMs < filterEndMs) {
                                calendarBlocks.push({
                                    id: `MAINT-${m.id}-${dateStr}`,
                                    resourceId: lineId,
                                    startAt: startStr,
                                    endAt: new Date(endMaintMs).toISOString(),
                                    type: 'Maintenance',
                                    title: `定期保養`,
                                    subtitle: `類型: ${m.maintenance_type}`,
                                    status: 'muted',
                                    locked: true,
                                    source: 'Auto',
                                    conflict: false,
                                    conflictMessages: []
                                });
                            }
                        }
                    }
                    currDate.setUTCDate(currDate.getUTCDate() + 1);
                }
            });
        });

        // ── C. 後端重疊衝突檢測 (Requirement.md / Schedule-DTO.md) ──────────
        // 相同產線 (resourceId) 且時間區間存在重疊者，標記 conflict = true
        for (let i = 0; i < calendarBlocks.length; i++) {
            const blockA = calendarBlocks[i];
            const startA = new Date(blockA.startAt).getTime();
            const endA = new Date(blockA.endAt).getTime();

            for (let j = i + 1; j < calendarBlocks.length; j++) {
                const blockB = calendarBlocks[j];
                if (blockA.resourceId !== blockB.resourceId) continue;

                const startB = new Date(blockB.startAt).getTime();
                const endB = new Date(blockB.endAt).getTime();

                // 判斷重疊
                if (Math.max(startA, startB) < Math.min(endA, endB)) {
                    blockA.conflict = true;
                    blockA.status = 'danger';
                    if (!blockA.conflictMessages.includes(`與 "${blockB.title}" 時間重疊`)) {
                        blockA.conflictMessages.push(`與 "${blockB.title}" 時間重疊`);
                    }

                    blockB.conflict = true;
                    blockB.status = 'danger';
                    if (!blockB.conflictMessages.includes(`與 "${blockA.title}" 時間重疊`)) {
                        blockB.conflictMessages.push(`與 "${blockA.title}" 時間重疊`);
                    }
                }
            }
        }

        res.json(calendarBlocks);
    } catch (error: any) {
        console.error('Error in GET calendar-blocks:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

export default router;
