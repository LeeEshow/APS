import { parentPort, workerData } from 'worker_threads';
import { db } from '../db';

if (!parentPort) {
    process.exit(1);
}

const { jobId, request } = workerData;
const { startDate, endDate, startDateTime, lineIds = [], weights = {}, qualityLevel = 'Standard', safetyStockPolicy = 'Skip', planId } = request;

// 優化權重 (來自 Requirement.md)
const w1DeliveryRate = weights.w1DeliveryRate !== undefined ? weights.w1DeliveryRate : 1.0;
const w2SetupCost = weights.w2SetupCost !== undefined ? weights.w2SetupCost : 0.3;
const w3IdleCost = weights.w3IdleCost !== undefined ? weights.w3IdleCost : 0.1;
const w4SplitPenalty = weights.w4SplitPenalty !== undefined ? weights.w4SplitPenalty : 0.2;
const w5Utilization = weights.w5Utilization !== undefined ? weights.w5Utilization : 0.1;
const w6GapWaste = weights.w6GapWaste !== undefined ? weights.w6GapWaste : 0.1;

// 睡時間以匹配前端 UI 進度體驗
function sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// 局部搜尋（Local Search）的隨機交換鄰域，必須使用獨立於全域 Math.random() 的亂數源。
// 原因：Math.random() 是整個程式唯一一份的全域亂數產生器，任何其他用途（例如工單 ID 產生）
// 多呼叫幾次，都會把後面局部搜尋實際洗到的隨機數序列往後推移，導致同樣的初始排序，
// 不同次執行卻洗出不同的最終順序——這跟排程邏輯本身無關，純粹是亂數狀態被意外共用。
// mulberry32：簡單、快速、足夠均勻的 32-bit 種子 PRNG。
function createSeededRandom(seed: number): () => number {
    let state = seed >>> 0;
    return function () {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 種子取自 jobId 的字串雜湊，跟 Math.random() 完全無關，同一個 jobId 重跑也會得到一致的搜尋軌跡
function hashStringToSeed(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = (Math.imul(31, hash) + str.charCodeAt(i)) | 0;
    }
    return hash;
}

class ExecutionLogger {
    private logs: Array<{
        timestamp: string;
        phase: 'PREPROCESS' | 'RESOLVING' | 'SOLVER' | 'ASSIGNMENT';
        level: 'INFO' | 'WARN' | 'DEBUG';
        message: string;
        detail?: any;
    }> = [];

    log(phase: 'PREPROCESS' | 'RESOLVING' | 'SOLVER' | 'ASSIGNMENT', level: 'INFO' | 'WARN' | 'DEBUG', message: string, detail?: any) {
        const timestamp = new Date().toISOString();
        this.logs.push({ timestamp, phase, level, message, detail });
        // 同時輸出至後端 stdout
        console.log(`[${phase}][${level}] ${message}`);
    }

    info(phase: 'PREPROCESS' | 'RESOLVING' | 'SOLVER' | 'ASSIGNMENT', message: string, detail?: any) {
        this.log(phase, 'INFO', message, detail);
    }

    warn(phase: 'PREPROCESS' | 'RESOLVING' | 'SOLVER' | 'ASSIGNMENT', message: string, detail?: any) {
        this.log(phase, 'WARN', message, detail);
    }

    debug(phase: 'PREPROCESS' | 'RESOLVING' | 'SOLVER' | 'ASSIGNMENT', message: string, detail?: any) {
        this.log(phase, 'DEBUG', message, detail);
    }

    getJson(): string {
        return JSON.stringify(this.logs, null, 2);
    }
}

interface BusyInterval {
    start: number; // timestamp ms
    end: number;   // timestamp ms
    type: 'MAINTENANCE' | 'MANUAL_BLOCK';
    label: string;
}

interface WorkOrder {
    woId: string;
    bomId: string;
    bomName: string;
    qty: number;
    deadlineAt: string; // ISO-8601
    deadlineMs: number;
    requiredShipDate: string;
    latestStartMs: number;
    dueDateUrgency: number;
    processingMinutes: number;
    materialReadyScore: number;
    priorityScore: number;
    soAndLines: Array<{ soId: string; lineNo: number; qty: number }>; // 合併訂單來源
}

interface ScheduledItem {
    woId: string;
    bomId: string;
    bomName: string;
    lineId: string;
    plannedQty: number;
    plannedStartTime: string;
    plannedEndTime: string;
    requiredShipDate: string;
    deadlineAt: string;
    isLate: boolean;
    delayMinutes: number;
    isShortage: boolean;
    setupMinutesBefore: number;
    alertType: 'ON_TIME' | 'SLIGHTLY_LATE' | 'LATE' | 'SHORTAGE';
    soAndLines: Array<{ soId: string; lineNo: number; qty: number }>;
    shortageDetails: ShortageDetail[];
}

// 缺料異常明細 — 提供給前端排程子視窗顯示「缺什麼料、缺多少」
interface ShortageDetail {
    materialId: string;
    materialName: string;
    qtyRequired: number;
    onHandBefore: number;
    receiptAccumulated: number;
    shortfallQty: number; // 仍缺口的數量（已扣除現有庫存與可及時到貨的在途量）
}

// 計算 Jaccard 相似度 (Requirement.md Step 0.4)
function calculateJaccardSimilarity(bomI: string, bomJ: string, bomComponentsMap: Map<string, any[]>): number {
    const compsI = new Set((bomComponentsMap.get(bomI) || []).map(c => c.component_material_id));
    const compsJ = new Set((bomComponentsMap.get(bomJ) || []).map(c => c.component_material_id));
    if (compsI.size === 0 && compsJ.size === 0) return 1.0;
    
    let intersectionSize = 0;
    compsI.forEach(item => {
        if (compsJ.has(item)) {
            intersectionSize++;
        }
    });
    
    const unionSize = compsI.size + compsJ.size - intersectionSize;
    return unionSize > 0 ? intersectionSize / unionSize : 0.0;
}

// Requirement.md §4.7.1 — 找出產線時間軸（已排序的佔用區間）在 [horizonStart, horizonEnd] 內的所有空檔，
// 包含「目前線尾之後」這個一路延伸到 horizonEnd 的空檔
function findGaps(
    timeline: Array<{ start: number; end: number }>,
    horizonStart: number,
    horizonEnd: number
): Array<{ start: number; end: number }> {
    const gaps: Array<{ start: number; end: number }> = [];
    let cursor = horizonStart;

    for (const interval of timeline) {
        if (interval.start > cursor) {
            gaps.push({ start: cursor, end: interval.start });
        }
        cursor = Math.max(cursor, interval.end);
    }
    if (cursor < horizonEnd) {
        gaps.push({ start: cursor, end: horizonEnd });
    }
    return gaps;
}

// 工單 ID：純身份識別碼，不夾帶任何業務語意（不編碼 bomId/deadline/planId）。
// {prefix}-{6 碼 16 進位大寫}，例如 WO-7F2A9C。16^6 ≈ 1677 萬種組合，碰撞機率極低，
// 但 block_id 是全域 PRIMARY KEY，仍查資料庫避免萬一重複。
function generateShortId(prefix: string): string {
    let id: string;
    do {
        const hex = Math.floor(Math.random() * 0x1000000).toString(16).toUpperCase().padStart(6, '0');
        id = `${prefix}-${hex}`;
    } while (db.prepare('SELECT 1 FROM manual_block WHERE block_id = ?').get(id));
    return id;
}


async function run() {
    const logger = new ExecutionLogger();
    try {
        logger.info('PREPROCESS', '自動排程工作啟動', {
            jobId,
            requestParams: { startDate, endDate, startDateTime, lineIds, qualityLevel, safetyStockPolicy },
            weights: { w1DeliveryRate, w2SetupCost, w3IdleCost, w4SplitPenalty, w5Utilization }
        });

        // 1. 前處理 (Phase 1)
        parentPort!.postMessage({ type: 'PROGRESS', progressPct: 10, currentPhase: '前處理' });
        
        // 載入產線
        let lines = db.prepare('SELECT * FROM production_line WHERE is_active = 1').all() as any[];
        if (lineIds.length > 0) {
            lines = lines.filter(l => lineIds.includes(l.line_id));
        }
        if (lines.length === 0) {
            logger.warn('PREPROCESS', '沒有可用的生產產線參與排程');
            throw new Error('沒有可用的生產產線參與排程');
        }
        logger.info('PREPROCESS', `已載入參與排程的產線，共 ${lines.length} 條`, { lines: lines.map(l => ({ id: l.line_id, name: l.line_name })) });

        // 載入 BOM 與組件
        const boms = db.prepare('SELECT * FROM bom_master WHERE is_active = 1').all() as any[];
        const bomMap = new Map(boms.map(b => [b.bom_id, b]));

        const components = db.prepare('SELECT * FROM bom_component WHERE is_active = 1').all() as any[];
        const bomComponentsMap = new Map<string, any[]>();
        components.forEach(c => {
            const list = bomComponentsMap.get(c.bom_id) || [];
            list.push(c);
            bomComponentsMap.set(c.bom_id, list);
        });
        logger.info('PREPROCESS', `已載入 BOM 主檔與子件設定`, { bomCount: boms.length, componentCount: components.length });

        // 載入物料名稱（缺料異常明細要顯示給使用者看得懂的料號名稱，而非只有 material_id）
        const materialNameMap = new Map<string, string>(
            (db.prepare('SELECT material_id, material_name FROM material_master').all() as any[])
                .map(m => [m.material_id, m.material_name])
        );

        // 載入最新庫存快照
        const latestSnapshot = db.prepare('SELECT snapshot_date FROM inventory ORDER BY snapshot_date DESC LIMIT 1').get() as any;
        const snapshotDate = latestSnapshot ? latestSnapshot.snapshot_date : null;
        
        const inventoryMap = new Map<string, number>();
        if (snapshotDate) {
            const invRows = db.prepare('SELECT material_id, on_hand_qty FROM inventory WHERE snapshot_date = ?').all(snapshotDate) as any[];
            invRows.forEach(r => {
                inventoryMap.set(r.material_id, r.on_hand_qty);
            });
        }
        logger.info('PREPROCESS', `已載入庫存快照`, { snapshotDate, inventoryItemCount: inventoryMap.size });

        // 載入預計到貨時序
        const receipts = db.prepare(`
            SELECT material_id, qty, expected_arrival_at 
            FROM material_receipt_plan 
            WHERE status = 'PLANNED'
            ORDER BY expected_arrival_at ASC
        `).all() as any[];
        logger.info('PREPROCESS', `已載入預計入庫時序`, { receiptCount: receipts.length });

        // 載入未出貨的 Open 訂單明細
        const openOrders = db.prepare(`
            SELECT li.*, h.customer_name, b.bom_name
            FROM so_line_item li
            JOIN so_header h ON li.so_id = h.so_id
            JOIN bom_master b ON li.bom_id = b.bom_id
            WHERE h.status = 'OPEN' AND li.status != 'SHIPPED'
        `).all() as any[];
        logger.info('PREPROCESS', `已載入未出貨訂單明細 (Open Orders)`, { openOrderCount: openOrders.length });

        // ── 訂單合併規則 (Requirement.md Step 0.2) ──────────────────────────
        // 同一 BOM 不同交期 → 各自產生獨立工單；同一 BOM 相同交期 → 合併為單一工單。
        const orderGroups = new Map<string, any[]>();
        openOrders.forEach(o => {
            const key = `${o.bom_id}_${o.deadline_at}`;
            const list = orderGroups.get(key) || [];
            list.push(o);
            orderGroups.set(key, list);
        });
        logger.info('PREPROCESS', `訂單合併分析完成`, { mergedGroupCount: orderGroups.size });

        // 若有指定起始時間則直接使用，否則預設為 startDate 當天 00:00（本地時間）
        const startMs = startDateTime
            ? new Date(startDateTime).getTime()
            : new Date(`${startDate}T00:00:00`).getTime();
        const endMs = new Date(`${endDate}T23:59:59.999`).getTime();
        logger.info('PREPROCESS', `排程時間範圍已定`, { 
            start: new Date(startMs).toISOString(), 
            end: new Date(endMs).toISOString() 
        });

        // 載入參考計畫與鎖定工單資訊，以便承接手動 Block 與已鎖定生產工單
        const prevPlan = db.prepare("SELECT plan_id FROM schedule_plan ORDER BY created_at DESC LIMIT 1").get() as any;
        const prevPlanId = prevPlan ? prevPlan.plan_id : null;
        
        // 決定鎖定工單與手動 Block 的來源計畫 ID
        const isReschedule = !!planId;
        const sourcePlanId = isReschedule ? planId : prevPlanId;

        // 判斷「這個需求是否已經被鎖定」不能靠重算一個固定格式的 woId 去比對
        // schedule_work_order_lock.wo_id（woId 現在是純隨機身份識別碼，無法重算還原），
        // 改成直接看鎖定的 PRODUCTION manual_block 的 note.soAndLines 記錄了哪些 SO/明細已經被滿足。
        const lockedSoLineKeys = new Set<string>();
        if (sourcePlanId) {
            const lockedProdBlocks = db.prepare(
                "SELECT note FROM manual_block WHERE plan_id = ? AND block_type = 'PRODUCTION' AND is_locked = 1"
            ).all(sourcePlanId) as any[];
            lockedProdBlocks.forEach(b => {
                try {
                    const noteObj = JSON.parse(b.note || '{}');
                    (noteObj.soAndLines || []).forEach((sl: any) => {
                        lockedSoLineKeys.add(`${sl.soId}::${sl.lineNo}`);
                    });
                } catch (e) {}
            });
        }

        // 載入前一版計畫的所有手動 Block（排除生產類型且未鎖定的工單）
        const prevManualBlocks = (!isReschedule && sourcePlanId)
            ? db.prepare(`
                SELECT * FROM manual_block 
                WHERE plan_id = ? 
                  AND (block_type != 'PRODUCTION' OR is_locked = 1)
            `).all(sourcePlanId) as any[]
            : [];

        // 載入前一版計畫的工單鎖定明細
        const prevLocks = (!isReschedule && sourcePlanId)
            ? db.prepare("SELECT * FROM schedule_work_order_lock WHERE plan_id = ? AND is_locked = 1").all(sourcePlanId) as any[]
            : [];

        if (sourcePlanId) {
            logger.info('PREPROCESS', `載入計畫 ${sourcePlanId} 的鎖定與 Block 設定作為參考`, {
                isReschedule,
                lockedSoLineCount: lockedSoLineKeys.size,
                manualBlocksToCarryCount: prevManualBlocks.length
            });
        }

        const workOrders: WorkOrder[] = [];
        
        orderGroups.forEach((group, key) => {
            const first = group[0];
            const bomId = first.bom_id;
            const bom = bomMap.get(bomId);
            if (!bom) return;

            const totalQty = group.reduce((sum, o) => sum + o.required_qty, 0);
            const deadlineMs = new Date(first.deadline_at).getTime();

            // 如果這個需求（這組 SO 明細）在上一版計畫中已經被鎖定，則不參與重新排程尋優，其原始位置將會被複製保留
            const allCovered = group.every(o => lockedSoLineKeys.has(`${o.so_id}::${o.line_no}`));
            if (allCovered) {
                logger.info('PREPROCESS', `需求（BOM ${bomId}，交期 ${first.deadline_at}）在前一版計畫中已鎖定，不參與本次重新排程尋優`, { bomId, deadlineAt: first.deadline_at });
                return;
            }

            const woId = generateShortId('WO');

            // Step 0.3 Backward Scheduling (逆推最晚開工日)
            const dailyNetMinutes = 24.0 * 60; // 預設每日 1440 分鐘
            const processingMinutes = Math.ceil((totalQty * bom.cycle_time_sec) / 60);
            const daysRequired = Math.ceil(processingMinutes / dailyNetMinutes);
            const latestStartMs = deadlineMs - daysRequired * 24 * 60 * 60 * 1000;

            // Step A.1 Priority Score 計算
            const hoursUntil = (latestStartMs - startMs) / (3600 * 1000);
            const dueDateUrgency = 1 / Math.max(hoursUntil, 1);

            // 計算物料可用比例 (MaterialReadyScore)
            const comps = bomComponentsMap.get(bomId) || [];
            let readyCompsCount = 0;
            comps.forEach(c => {
                const reqCompQty = totalQty * c.qty_per_unit;
                const onHand = inventoryMap.get(c.component_material_id) || 0;
                if (onHand >= reqCompQty) {
                    readyCompsCount++;
                } else {
                    // 加上在途庫存，是否在最遲開工日前可達？
                    const matReceipts = receipts.filter(r => r.material_id === c.component_material_id);
                    let accumulated = onHand;
                    for (const r of matReceipts) {
                        const arrivalMs = new Date(r.expected_arrival_at).getTime();
                        if (arrivalMs <= latestStartMs) {
                            accumulated += r.qty;
                        }
                    }
                    if (accumulated >= reqCompQty) {
                        readyCompsCount++;
                    }
                }
            });
            const materialReadyScore = comps.length > 0 ? readyCompsCount / comps.length : 1.0;

            // SetupAffinity 與優先分權重暫設
            const setupAffinity = 0.5; // 第一階段平均估計

            // PriorityScore = α × DueDateUrgency + β × MaterialReadyScore + γ × SetupAffinity
            // 我們採用 alpha = 0.5, beta = 0.3, gamma = 0.2
            const priorityScore = 0.5 * dueDateUrgency + 0.3 * materialReadyScore + 0.2 * setupAffinity;

            const soAndLines = group.map(o => ({ soId: o.so_id, lineNo: o.line_no, qty: o.required_qty }));
            
            const wo: WorkOrder = {
                woId,
                bomId,
                bomName: first.bom_name,
                qty: totalQty,
                deadlineAt: first.deadline_at,
                deadlineMs,
                requiredShipDate: first.required_ship_date,
                latestStartMs,
                dueDateUrgency,
                processingMinutes,
                materialReadyScore,
                priorityScore,
                soAndLines
            };
            workOrders.push(wo);
            logger.debug('PREPROCESS', `產生生產工單：${wo.woId}`, {
                bomName: wo.bomName,
                qty: wo.qty,
                deadline: wo.deadlineAt,
                latestStart: new Date(wo.latestStartMs).toISOString(),
                metrics: { dueDateUrgency: wo.dueDateUrgency, materialReadyScore: wo.materialReadyScore, priorityScore: wo.priorityScore }
            });
        });
        logger.info('PREPROCESS', `已產生訂單驅動工單，共 ${workOrders.length} 張`);

        // ── 安全庫存補產規則 (Requirement.md Step A.5) ──────────────────────
        // 安全庫存視為低優先級需求。若 Policy 為 AlwaysReplenish
        if (safetyStockPolicy === 'AlwaysReplenish') {
            logger.info('PREPROCESS', '啟動安全庫存補產評估 (Policy = AlwaysReplenish)');
            let safetyWoCount = 0;
            boms.forEach(bom => {
                const bomId = bom.bom_id;
                const safetyQty = bom.safety_stock_qty || 0;
                if (safetyQty > 0) {
                    let currentStock = inventoryMap.get(bomId) || 0;
                    // 加上在途庫存
                    const inTrans = receipts.filter(r => r.material_id === bomId).reduce((sum, r) => sum + r.qty, 0);
                    const totalAvailable = currentStock + inTrans;

                    if (totalAvailable < safetyQty) {
                        const replenishQty = Math.max(bom.min_lot_size || 50, safetyQty - totalAvailable);
                        const deadlineMs = endMs; // 模擬在最後一天

                        const wo: WorkOrder = {
                            woId: generateShortId('WO'),
                            bomId,
                            bomName: `${bom.bom_name} (安全庫存補產)`,
                            qty: replenishQty,
                            deadlineAt: new Date(deadlineMs).toISOString(),
                            deadlineMs,
                            requiredShipDate: new Date(deadlineMs).toISOString().slice(0, 10),
                            latestStartMs: startMs,
                            dueDateUrgency: 0.0, // 極低優先級
                            processingMinutes: Math.ceil((replenishQty * bom.cycle_time_sec) / 60),
                            materialReadyScore: 1.0,
                            priorityScore: 0.0, // 置底
                            soAndLines: [], // 非 SO 驅動
                        };
                        workOrders.push(wo);
                        safetyWoCount++;
                        logger.debug('PREPROCESS', `產生安全庫存補產工單：${wo.woId}`, {
                            bomName: wo.bomName,
                            replenishQty,
                            safetyQty,
                            available: totalAvailable
                        });
                    }
                }
            });
            logger.info('PREPROCESS', `安全庫存評估完畢，共新增 ${safetyWoCount} 張補產工單`);
        } else {
            logger.info('PREPROCESS', '略過安全庫存補產評估 (Policy = Skip)');
        }

        await sleep(1000);

        // 2. 擴展產線保養時段與手動鎖定區塊
        logger.info('RESOLVING', '開始展開產線固定保養時段與手動鎖定 Block');
        parentPort!.postMessage({ type: 'PROGRESS', progressPct: 30, currentPhase: '啟發式求解' });
        
        const lineBusyIntervals = new Map<string, BusyInterval[]>();

        lines.forEach(line => {
            const intervals: BusyInterval[] = [];
            
            // A. 固定保養時段
            const maintenances = db.prepare('SELECT * FROM production_line_maintenance WHERE line_id = ? AND is_active = 1').all(line.line_id) as any[];
            maintenances.forEach(m => {
                const effMs = new Date(`${m.effective_date}T00:00:00.000Z`).getTime();
                const expMs = m.expiry_date ? new Date(`${m.expiry_date}T23:59:59.999Z`).getTime() : Infinity;

                let currDate = new Date(`${startDate}T00:00:00.000Z`);
                while (currDate.getTime() <= endMs) {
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
                            const maintStartStr = `${dateStr}T${m.start_time}`;
                            const startMaintMs = new Date(maintStartStr).getTime();
                            const endMaintMs = startMaintMs + m.duration_min * 60 * 1000;

                            intervals.push({
                                start: startMaintMs,
                                end: endMaintMs,
                                type: 'MAINTENANCE',
                                label: `定期保養 (${m.maintenance_type})`
                            });
                        }
                    }
                    currDate.setUTCDate(currDate.getUTCDate() + 1);
                }
            });

            // B. 既存的鎖定 manual_block
            const manualBlocks = db.prepare('SELECT * FROM manual_block WHERE line_id = ? AND is_locked = 1').all(line.line_id) as any[];
            manualBlocks.forEach(b => {
                const blockStart = new Date(b.start_at).getTime();
                const blockEnd = new Date(b.end_at).getTime();
                if (blockEnd > startMs && blockStart < endMs) {
                    intervals.push({
                        start: blockStart,
                        end: blockEnd,
                        type: 'MANUAL_BLOCK',
                        label: `手動鎖定 (${b.title})`
                    });
                }
            });

            intervals.sort((a, b) => a.start - b.start);
            lineBusyIntervals.set(line.line_id, intervals);
            logger.info('RESOLVING', `產線 ${line.line_id} (${line.line_name}) 展開完成，共載入 ${intervals.length} 個佔用時段`, {
                lineId: line.line_id,
                maintenanceCount: intervals.filter(i => i.type === 'MAINTENANCE').length,
                manualBlockCount: intervals.filter(i => i.type === 'MANUAL_BLOCK').length
            });
        });

        // 3. 求解核心演算法 (啟發式＋局部搜尋)
        const iterations = qualityLevel === 'Fast' ? 10 : qualityLevel === 'Standard' ? 60 : 180;
        logger.info('SOLVER', '啟動啟發式與局部搜尋求解器 (Local Search Solver)', {
            iterations,
            qualityLevel,
            workOrderCount: workOrders.length
        });
        parentPort!.postMessage({ type: 'PROGRESS', progressPct: 50, currentPhase: 'ILP 精煉' });

        // Step A.1 基礎排序優先序：
        // 1. PriorityScore DESC
        // 2. DeadlineAt ASC
        // 3. ProcessingMinutes DESC
        let bestOrder = [...workOrders];
        bestOrder.sort((a, b) => {
            if (b.priorityScore !== a.priorityScore) {
                return b.priorityScore - a.priorityScore;
            }
            if (a.deadlineMs !== b.deadlineMs) {
                return a.deadlineMs - b.deadlineMs;
            }
            return b.processingMinutes - a.processingMinutes;
        });
        logger.info('SOLVER', '初始工單排程順序已定', { initialSequence: bestOrder.map(w => w.woId) });

        // 局部搜尋專用的獨立亂數源，跟 generateShortId() 等其他用途的 Math.random() 完全脫鉤
        const localSearchRandom = createSeededRandom(hashStringToSeed(jobId));

        let bestSchedule: ScheduledItem[] = [];
        let bestCost = Infinity; // 我們此處使用目標函數 Cost，越小越好 (Requirement.md Step A.4)
        let bestMetrics = { deliveryRatePct: 0, setupCount: 0, utilizationPct: 0 };

        for (let iter = 0; iter < iterations; iter++) {
            const currentOrder = [...bestOrder];
            let swapDetails: any = null;
            if (iter > 0) {
                // 局部搜尋的 Swap 鄰域 (Requirement.md Step A.4)
                const idx1 = Math.floor(localSearchRandom() * currentOrder.length);
                const idx2 = Math.floor(localSearchRandom() * currentOrder.length);
                if (idx1 !== idx2 && currentOrder.length > 1) {
                    const temp = currentOrder[idx1];
                    currentOrder[idx1] = currentOrder[idx2];
                    currentOrder[idx2] = temp;
                    swapDetails = { wo1: temp.woId, wo2: currentOrder[idx1].woId, idx1, idx2 };
                }
            }

            // 執行工單指派 (迭代中不啟用詳細日誌)
            const { schedule, metrics, totalLateMinutes, totalIdleMinutes } = buildSchedule(
                currentOrder,
                lines,
                lineBusyIntervals,
                bomMap,
                bomComponentsMap,
                inventoryMap,
                receipts,
                startMs,
                endMs,
                materialNameMap
            );

            // 目標函數計算 (Requirement.md Step A.4)
            // F = w1 × Σ LateMinutes + w2 × SetupCount × SetupTimeMin + w3 × Σ IdleMinutes - w5 * utilizationPct
            const cost = w1DeliveryRate * totalLateMinutes +
                         w2SetupCost * metrics.setupCount * 30 +
                         w3IdleCost * totalIdleMinutes -
                         w5Utilization * metrics.utilizationPct;

            if (cost < bestCost) {
                const prevCost = bestCost;
                bestCost = cost;
                bestSchedule = schedule;
                bestMetrics = metrics;
                bestOrder = currentOrder;
                logger.info('SOLVER', `第 ${iter + 1} 次迭代：找到更優排程配置 (Cost: ${prevCost === Infinity ? 'Infinity' : prevCost.toFixed(1)} -> ${cost.toFixed(1)})`, {
                    iter: iter + 1,
                    cost,
                    metrics: { deliveryRatePct: metrics.deliveryRatePct, setupCount: metrics.setupCount, utilizationPct: metrics.utilizationPct },
                    swap: swapDetails
                });
            }

            // 回報進度與當前最優解
            const progressRange = 90 - 50;
            const progress = Math.min(90, Math.floor(50 + (iter / iterations) * progressRange));
            
            parentPort!.postMessage({
                type: 'PROGRESS',
                progressPct: progress,
                currentPhase: `ILP 精煉 (${iter + 1}/${iterations})`,
                currentBest: {
                    deliveryRatePct: bestMetrics.deliveryRatePct,
                    deliveryRateTargetPct: 100.0,
                    deliveryRateImprovablePct: parseFloat((100.0 - bestMetrics.deliveryRatePct).toFixed(1)),
                    setupCount: bestMetrics.setupCount,
                    setupCountLowerBound: Math.max(1, Math.floor(bestMetrics.setupCount * 0.6)),
                    utilizationPct: bestMetrics.utilizationPct,
                    continueHint: `局部搜尋第 ${iter + 1}/${iterations} 次，最佳化目標值中...`
                }
            });

            // 每次迭代留出足夠間隔，讓前端輪詢可觀察到進度變化
            await sleep(300);
        }

        // 對最優解順序執行最終 Greedy 指派，同時啟用詳細指派日誌 (ASSIGNMENT)
        logger.info('SOLVER', '局部搜尋尋優結束，對最終最優順序執行詳細指派記錄');
        const finalResult = buildSchedule(
            bestOrder,
            lines,
            lineBusyIntervals,
            bomMap,
            bomComponentsMap,
            inventoryMap,
            receipts,
            startMs,
            endMs,
            materialNameMap,
            logger // 傳入 logger 啟動 ASSIGNMENT 階段詳細日誌
        );
        bestSchedule = finalResult.schedule;
        bestMetrics = finalResult.metrics;

        logger.info('SOLVER', '自動排程最佳解指派完成，開始寫入資料庫', {
            finalMetrics: bestMetrics,
            finalCost: bestCost
        });

        // 4. 完成與存檔 (Phase 3 完成)
        parentPort!.postMessage({ type: 'PROGRESS', progressPct: 95, currentPhase: '完成中' });

        const targetPlanId = planId || `PLAN-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        const generatedAt = new Date().toISOString();

        db.transaction(() => {
            if (isReschedule) {
                // A1. 更新計畫主檔 (包含 execution_log 日誌與更新時間)
                db.prepare(`
                    UPDATE schedule_plan 
                    SET job_id = ?, generated_at = ?, execution_log = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                    WHERE plan_id = ?
                `).run(jobId, generatedAt, logger.getJson(), targetPlanId);

                // B1. 清除該計畫中已有的「未鎖定」生產工單 Block
                db.prepare(`
                    DELETE FROM manual_block 
                    WHERE plan_id = ? AND block_type = 'PRODUCTION' AND is_locked = 0
                `).run(targetPlanId);
            } else {
                // A2. 查詢目前最大版本號並寫入計畫主檔
                const row = db.prepare('SELECT MAX(version) as maxVer FROM schedule_plan').get() as any;
                const nextVersion = (row?.maxVer ?? 0) + 1;

                db.prepare(`
                    INSERT INTO schedule_plan (plan_id, job_id, version, status, is_what_if, generated_at, execution_log)
                    VALUES (?, ?, ?, 'DRAFT', 0, ?, ?)
                `).run(targetPlanId, jobId, nextVersion, generatedAt, logger.getJson());
            }

            // B. 寫入新排程工單區塊 (存入 manual_block，類型為 PRODUCTION)
            const insertBlock = db.prepare(`
                INSERT INTO manual_block (block_id, plan_id, line_id, block_type, bom_id, qty, start_at, end_at, title, note, is_locked)
                VALUES (?, ?, ?, 'PRODUCTION', ?, ?, ?, ?, ?, ?, 0)
            `);

            bestSchedule.forEach(item => {
                const noteObj = {
                    delayMinutes: item.delayMinutes,
                    setupMinutesBefore: item.setupMinutesBefore,
                    alertType: item.alertType,
                    isShortage: item.isShortage,
                    soAndLines: item.soAndLines,
                    shortageDetails: item.shortageDetails.length > 0 ? item.shortageDetails : undefined,
                    // deadlineAt 原本只活在舊版可重算的 woId 字串裡；ID 改成純身份識別碼後，
                    // 這是唯一真正會遺失的資訊，所以另外明確存進 note，而不是夾帶在 ID 裡
                    deadlineAt: item.deadlineAt
                };

                insertBlock.run(
                    item.woId,
                    targetPlanId,
                    item.lineId,
                    item.bomId,
                    item.plannedQty,
                    item.plannedStartTime,
                    item.plannedEndTime,
                    `工單-${item.bomName}`,
                    JSON.stringify(noteObj)
                );
            });

            if (!isReschedule) {
                // C. 複製前一版計畫的非生產 Block 與已鎖定生產工單
                const insertManualBlock = db.prepare(`
                    INSERT INTO manual_block (block_id, plan_id, line_id, block_type, bom_id, qty, start_at, end_at, title, note, is_locked, locked_reason)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `);

                // block_id 是全域 PRIMARY KEY，複製到新計畫版本時必須換一個新 ID（不能沿用舊的，
                // 也不能像以前那樣靠字串切割 planId 前綴重組——block_id 現在不夾帶 planId 了）。
                // 對 PRODUCTION 類型，記錄「舊 block_id → 新 block_id」的對應，
                // 讓下面複製鎖定明細時，把 schedule_work_order_lock.wo_id 也換成新的。
                const woIdRemap = new Map<string, string>();

                prevManualBlocks.forEach(b => {
                    const newBlockId = b.block_type === 'PRODUCTION'
                        ? generateShortId('WO')
                        : `BLOCK-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

                    if (b.block_type === 'PRODUCTION') {
                        woIdRemap.set(b.block_id, newBlockId);
                    }

                    insertManualBlock.run(
                        newBlockId,
                        targetPlanId,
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

                // D. 複製前一版計畫的工單鎖定明細（wo_id 換成上面 remap 後的新 block_id）
                const insertLock = db.prepare(`
                    INSERT INTO schedule_work_order_lock (plan_id, wo_id, is_locked, locked_reason)
                    VALUES (?, ?, ?, ?)
                `);
                prevLocks.forEach(lk => {
                    const newWoId = woIdRemap.get(lk.wo_id);
                    if (!newWoId) return; // 對應不到（理論上不會發生），跳過避免寫入失效的 wo_id
                    insertLock.run(
                        targetPlanId,
                        newWoId,
                        lk.is_locked,
                        lk.locked_reason || null
                    );
                });
            }
        })();
        logger.info('SOLVER', `計畫 ${targetPlanId} 寫入資料庫成功`);

        // 完成通知
        parentPort!.postMessage({
            type: 'COMPLETED',
            planId: targetPlanId,
            currentBest: {
                deliveryRatePct: bestMetrics.deliveryRatePct,
                deliveryRateTargetPct: 100.0,
                deliveryRateImprovablePct: parseFloat((100.0 - bestMetrics.deliveryRatePct).toFixed(1)),
                setupCount: bestMetrics.setupCount,
                setupCountLowerBound: Math.max(1, Math.floor(bestMetrics.setupCount * 0.6)),
                utilizationPct: bestMetrics.utilizationPct
            }
        });

    } catch (err: any) {
        parentPort!.postMessage({
            type: 'FAILED',
            error: err.message
        });
    }
}

/**
 * 貪婪指派工單並計算品質指標
 */
function buildSchedule(
    orders: WorkOrder[],
    lines: any[],
    busyIntervalsMap: Map<string, BusyInterval[]>,
    bomMap: Map<string, any>,
    bomComponentsMap: Map<string, any[]>,
    inventoryMap: Map<string, number>,
    receipts: any[],
    startMs: number,
    endMs: number,
    materialNameMap: Map<string, string>,
    logger?: ExecutionLogger // 傳入 logger 進行詳細指派記錄
): { schedule: ScheduledItem[]; metrics: any; totalLateMinutes: number; totalIdleMinutes: number } {
    
    const currentInventory = new Map(inventoryMap);

    // Requirement.md §4.7.1 — 各產線的完整佔用時間軸（保養／鎖定 Block／本次已排定的生產工單），
    // 取代舊版的 lineAvailableMs 單一游標，讓後續工單可以回頭利用前面留下的空檔。
    // 每個區間記錄 bomId（保養／鎖定 Block 沒有對應 BOM，留 undefined），
    // 用來判斷「時間軸上真正緊接在某個空檔前面的是哪個 BOM」(§4.7.3 背靠背判定)。
    // 注意：不能只靠一個全域的「最後處理的 BOM」變數來判斷，因為 Gap-Filling 讓工單可以插入
    // 任何處理順序中的空檔，處理順序跟時間軸順序不再保證一致。
    const lineTimeline = new Map<string, Array<{ start: number; end: number; bomId?: string }>>();

    lines.forEach(l => {
        const busy = busyIntervalsMap.get(l.line_id) || [];
        lineTimeline.set(l.line_id, busy.map(b => ({ start: b.start, end: b.end })).sort((a, b) => a.start - b.start));
    });

    // 找出時間軸上「結束時間恰好等於 gapStart」的區間（也就是真正緊接在這個空檔前面的工單），
    // 回傳它的 bomId；找不到（例如這是整條時間軸的第一個空檔）就回傳 undefined
    function findPrecedingBomId(timeline: Array<{ start: number; end: number; bomId?: string }>, gapStart: number): string | undefined {
        return timeline.find(iv => iv.end === gapStart)?.bomId;
    }

    const schedule: ScheduledItem[] = [];
    let lateCount = 0;
    let setupCount = 0;
    let totalPlannedDurationMs = 0;
    let totalLateMinutes = 0;
    let totalIdleMinutes = 0;

    // Requirement.md §4.7.4 — Split Lot：把一張工單拆成多段，分別塞進不同產線／空檔的剩餘容量。
    // 設計決策：拆出來的每一段都當作一張完全獨立的工單處理（沒有 splitGroupId、不影響資料模型），
    // 只在記憶體中嘗試找出可行的拆法，找不到就回傳 null，外層會維持原本的單一插入結果。
    function trySplitLot(
        qty: number,
        cycleTimeSec: number,
        bomMinLotSize: number,
        deadlineMs: number,
        materialAvailableMs: number
    ): Array<{ lineId: string; qty: number; start: number; end: number; setupMin: number }> | null {
        const candidates: Array<{ lineId: string; gap: { start: number; end: number }; setupMin: number }> = [];

        for (const line of lines) {
            const timeline = lineTimeline.get(line.line_id) || [];
            const gaps = findGaps(timeline, startMs, Infinity)
                .filter(g => Number.isFinite(g.end) && g.start < deadlineMs);
            gaps.forEach(gap => candidates.push({ lineId: line.line_id, gap, setupMin: line.setup_time_min }));
        }
        candidates.sort((a, b) => a.gap.start - b.gap.start);

        let remainingQty = qty;
        const segments: Array<{ lineId: string; qty: number; start: number; end: number; setupMin: number }> = [];

        for (const cand of candidates) {
            if (remainingQty <= 0) break;
            const candidateStart = Math.max(cand.gap.start, materialAvailableMs);
            const setupMs = cand.setupMin * 60 * 1000;
            const capacityMs = cand.gap.end - candidateStart - setupMs;
            if (capacityMs <= 0) continue;

            const maxQty = Math.floor(capacityMs / (cycleTimeSec * 1000));
            const segQty = Math.min(remainingQty, maxQty);

            const lineMinLot = lines.find(l => l.line_id === cand.lineId)?.min_lot_size || 0;
            if (segQty < Math.max(bomMinLotSize, lineMinLot)) continue; // 低於最小批量的空檔放棄，避免零碎批

            const segEnd = candidateStart + setupMs + segQty * cycleTimeSec * 1000;
            segments.push({ lineId: cand.lineId, qty: segQty, start: candidateStart, end: segEnd, setupMin: cand.setupMin });
            remainingQty -= segQty;
        }

        return remainingQty > 0 ? null : segments;
    }

    for (const order of orders) {
        const bom = bomMap.get(order.bomId);
        if (!bom) continue;

        // A. 計算物料可用時間 (Material Earliest Availability)
        const comps = bomComponentsMap.get(order.bomId) || [];
        let materialAvailableMs = startMs;
        let isShortage = false;
        const compReadyDetails: any[] = [];

        for (const comp of comps) {
            const reqQty = order.qty * comp.qty_per_unit;
            const matId = comp.component_material_id;

            let onHand = currentInventory.get(matId) || 0;
            if (onHand >= reqQty) {
                currentInventory.set(matId, onHand - reqQty);
                compReadyDetails.push({ materialId: matId, status: 'READY', qtyRequired: reqQty, onHandBefore: onHand, availableAt: new Date(startMs).toISOString() });
            } else {
                let satisfied = false;
                let needed = reqQty - onHand;

                const matReceipts = receipts.filter(r => r.material_id === matId);
                let accumulated = 0;
                let resolvedArrivalMs = startMs;
                for (const r of matReceipts) {
                    const arrivalMs = new Date(r.expected_arrival_at).getTime();
                    accumulated += r.qty;
                    if (accumulated >= needed) {
                        resolvedArrivalMs = arrivalMs;
                        materialAvailableMs = Math.max(materialAvailableMs, arrivalMs);
                        satisfied = true;
                        break;
                    }
                }

                if (satisfied) {
                    currentInventory.set(matId, onHand + accumulated - reqQty);
                    compReadyDetails.push({ materialId: matId, status: 'RESOLVED_BY_RECEIPT', qtyRequired: reqQty, onHandBefore: onHand, receiptAccumulated: accumulated, availableAt: new Date(resolvedArrivalMs).toISOString() });
                } else {
                    isShortage = true;
                    currentInventory.set(matId, 0); 
                    compReadyDetails.push({ materialId: matId, status: 'SHORTAGE', qtyRequired: reqQty, onHandBefore: onHand, receiptAccumulated: accumulated });
                }
            }
        }

        // 缺料異常明細 — 從 compReadyDetails 篩出真正缺口的部分，提供給前端排程子視窗顯示「缺什麼料、缺多少」
        const shortageDetails: ShortageDetail[] = compReadyDetails
            .filter(c => c.status === 'SHORTAGE')
            .map(c => ({
                materialId: c.materialId,
                materialName: materialNameMap.get(c.materialId) || c.materialId,
                qtyRequired: c.qtyRequired,
                onHandBefore: c.onHandBefore,
                receiptAccumulated: c.receiptAccumulated || 0,
                shortfallQty: Math.max(0, c.qtyRequired - c.onHandBefore - (c.receiptAccumulated || 0))
            }));

        if (logger) {
            logger.debug('ASSIGNMENT', `工單 ${order.woId} (${order.bomName}) 開始指派物料確認`, {
                woId: order.woId,
                materialAvailableTime: new Date(materialAvailableMs).toISOString(),
                isShortage,
                components: compReadyDetails
            });
        }

        // B. 貪婪指派：在每條產線的每個空檔中尋找插入成本 (Insertion Cost) 最低的位置
        // (Requirement.md §4.7.2 — 取代舊版只能接在線尾的單一候選時間)
        let bestLineId = lines[0].line_id;
        let bestStart = startMs;
        let bestEnd = startMs;
        let bestSetup = 0;
        let bestCost = Infinity;
        let bestIdle = 0;
        const lineCandidateDetails: any[] = [];

        for (const line of lines) {
            // 修正規則：每張工單固定計入換線準備時間，包含排程的第一個工單
            const setupTimeMin = line.setup_time_min;

            const durationMin = (order.qty * bom.cycle_time_sec) / 60;
            const durationMs = durationMin * 60 * 1000;
            const setupMs = setupTimeMin * 60 * 1000;
            const neededMs = setupMs + durationMs;

            // 零碎空檔判定門檻：剩餘空檔小於 2 倍換線時間，視為難用的碎片 (Requirement.md §4.7.2)
            const fragmentThresholdMs = 2 * setupTimeMin * 60 * 1000;

            // 線尾之後的空檔維持無上限（不卡在 endMs），避免排程區間排不完時找不到任何候選位置而退化；
            // 真正「太晚」的懲罰交由下方的 LateMinutes 成本處理，行為與舊版一致
            const timeline = lineTimeline.get(line.line_id) || [];
            const gaps = findGaps(timeline, startMs, Infinity);

            for (const gap of gaps) {
                const candidateStart = Math.max(gap.start, materialAvailableMs);

                // 換線親和度 SetupAffinity (Jaccard) — 以「時間軸上真正緊接在這個空檔前面」的 BOM 為基準，
                // 不能用全域變數記的「最後處理過的 BOM」，否則在 Gap-Filling 下會誤判 (見本節開頭註解)
                const precedingBomId = findPrecedingBomId(timeline, gap.start);
                const setupAffinity = precedingBomId
                    ? calculateJaccardSimilarity(order.bomId, precedingBomId, bomComponentsMap)
                    : 0.0;

                // 同 BOM 背靠背 (Requirement.md §4.7.3)：緊接在同一條線、同 BOM 的前一張工單之後（中間無空檔），視為免換線。
                // 要先判斷這個，才能算出實際需要的時間（免換線後需要的時間更短，才塞得進剛好大小的空檔）。
                const isBackToBack = precedingBomId === order.bomId && candidateStart === gap.start;
                const effectiveSetupTimeMin = isBackToBack ? 0 : setupTimeMin;
                const effectiveSetupAffinity = isBackToBack ? 1.0 : setupAffinity;
                const effectiveNeededMs = isBackToBack ? durationMs : neededMs;

                const candidateEnd = candidateStart + effectiveNeededMs;

                // 這個空檔塞不下完整工單，留給未來的 Split Lot (Requirement.md §4.7.4) 處理，本階段先跳過
                if (candidateEnd > gap.end) continue;

                // idleMin 只算「前段等待」——真正浪費掉、回不來的產線閒置時間（例如等物料到貨）。
                // 空檔插入後剩餘的尾段不算進 idleMin：那段時間並未被浪費，仍可留給後續工單使用，
                // 只有在尾段小到沒人能用時，才透過 gapWasteScore 給予固定懲罰（見下方），避免重複扣分。
                const idleMin = Math.max(0, candidateStart - gap.start) / (60 * 1000);

                const lateMin = Math.max(0, candidateEnd - order.deadlineMs) / (60 * 1000);

                // GapWasteScore：插入後若剩餘空檔小於門檻（且非無上限的線尾空檔），視為製造了難用的零碎空檔
                const isBoundedGap = Number.isFinite(gap.end);
                const trailingIdleMs = isBoundedGap ? gap.end - candidateEnd : 0;
                const gapWasteScore = (isBoundedGap && trailingIdleMs > 0 && trailingIdleMs < fragmentThresholdMs) ? 1 : 0;

                // InsertionCost = w1×LateMinutes + w2×AddedSetupMinutes + w3×AddedIdleMinutes + w6×GapWasteScore - w5×SetupAffinity
                // 為了讓 SetupAffinity (0~1) 與分鐘具備相同數量級，我們乘以 setupTimeMin
                const lineCost = w1DeliveryRate * lateMin +
                                 w2SetupCost * effectiveSetupTimeMin +
                                 w3IdleCost * idleMin +
                                 w6GapWaste * gapWasteScore -
                                 w5Utilization * (effectiveSetupAffinity * 30);

                lineCandidateDetails.push({
                    lineId: line.line_id,
                    gapStart: new Date(gap.start).toISOString(),
                    gapEnd: gap.end === Infinity ? null : new Date(gap.end).toISOString(),
                    candidateStart: new Date(candidateStart).toISOString(),
                    candidateEnd: new Date(candidateEnd).toISOString(),
                    setupMinutes: effectiveSetupTimeMin,
                    durationMinutes: durationMin,
                    isBackToBack,
                    lateMinutes: lateMin,
                    idleMinutes: idleMin,
                    gapWasteScore,
                    setupAffinity: effectiveSetupAffinity,
                    calculatedCost: lineCost
                });

                if (lineCost < bestCost) {
                    bestCost = lineCost;
                    bestEnd = candidateEnd;
                    bestStart = candidateStart;
                    bestLineId = line.line_id;
                    bestSetup = effectiveSetupTimeMin;
                    bestIdle = idleMin;
                }
            }
        }

        // B2. Split Lot (Requirement.md §4.7.4)：單一插入結果會遲交時，嘗試拆成多段塞進不同空檔，
        // 只有在「拆完後最晚一段比單一插入更早完工」時才採用，否則維持原本的單一插入結果
        const bestLateMin = Math.max(0, bestEnd - order.deadlineMs) / (60 * 1000);
        let splitSegments: Array<{ lineId: string; qty: number; start: number; end: number; setupMin: number }> | null = null;
        if (bestLateMin > 0) {
            const split = trySplitLot(order.qty, bom.cycle_time_sec, bom.min_lot_size, order.deadlineMs, materialAvailableMs);
            if (split && split.length > 1 && Math.max(...split.map(s => s.end)) < bestEnd) {
                splitSegments = split;
            }
        }

        if (splitSegments) {
            splitSegments.forEach((seg, idx) => {
                // 拆批的每一段在原 woId 後面加上 2 碼 16 進位批次號（01, 02, ...），例如 WO-7F2A9C-01
                const segWoId = `${order.woId}-${(idx + 1).toString(16).toUpperCase().padStart(2, '0')}`;
                const segPlannedStart = new Date(seg.start).toISOString();
                const segPlannedEnd = new Date(seg.end).toISOString();

                const segTimeline = lineTimeline.get(seg.lineId) || [];
                segTimeline.push({ start: seg.start, end: seg.end, bomId: order.bomId });
                segTimeline.sort((a, b) => a.start - b.start);
                lineTimeline.set(seg.lineId, segTimeline);

                if (seg.setupMin > 0) setupCount++;
                totalPlannedDurationMs += seg.qty * bom.cycle_time_sec * 1000;

                const segDelayMs = Math.max(0, seg.end - order.deadlineMs);
                const segDelayMinutes = Math.ceil(segDelayMs / (60 * 1000));
                const segIsLate = segDelayMinutes > 0;
                if (segIsLate) {
                    lateCount++;
                    totalLateMinutes += segDelayMinutes;
                }

                let segAlertType: 'ON_TIME' | 'SLIGHTLY_LATE' | 'LATE' | 'SHORTAGE' = 'ON_TIME';
                if (isShortage) {
                    segAlertType = 'SHORTAGE';
                } else if (segDelayMinutes > 120) {
                    segAlertType = 'LATE';
                } else if (segDelayMinutes > 0) {
                    segAlertType = 'SLIGHTLY_LATE';
                }

                if (logger) {
                    logger.info('ASSIGNMENT', `工單 ${order.woId} (${order.bomName}) 拆批指派：第 ${idx + 1}/${splitSegments!.length} 段至產線 ${seg.lineId}`, {
                        woId: segWoId,
                        originalWoId: order.woId,
                        selectedLineId: seg.lineId,
                        plannedQty: seg.qty,
                        plannedStartTime: segPlannedStart,
                        plannedEndTime: segPlannedEnd,
                        setupMinutesBefore: seg.setupMin,
                        delayMinutes: segDelayMinutes,
                        isLate: segIsLate,
                        alertType: segAlertType
                    });
                }

                schedule.push({
                    woId: segWoId,
                    bomId: order.bomId,
                    bomName: order.bomName,
                    lineId: seg.lineId,
                    plannedQty: seg.qty,
                    plannedStartTime: segPlannedStart,
                    plannedEndTime: segPlannedEnd,
                    requiredShipDate: order.requiredShipDate,
                    deadlineAt: order.deadlineAt,
                    isLate: segIsLate,
                    delayMinutes: segDelayMinutes,
                    isShortage,
                    setupMinutesBefore: seg.setupMin,
                    alertType: segAlertType,
                    soAndLines: order.soAndLines,
                    shortageDetails // 拆批的缺料明細沿用整張原始工單的物料確認結果（依完整 qty 計算，不分段重算）
                });
            });
            continue; // 跳過下面單一插入流程的「C.」段落
        }

        // C. 將工單排入最佳產線（插入該產線的時間軸，供後續工單回填空檔使用）
        const plannedStartTime = new Date(bestStart).toISOString();
        const plannedEndTime = new Date(bestEnd).toISOString();
        const finalProductionMs = bestEnd - bestStart - bestSetup * 60 * 1000;

        const bestTimeline = lineTimeline.get(bestLineId) || [];
        bestTimeline.push({ start: bestStart, end: bestEnd, bomId: order.bomId });
        bestTimeline.sort((a, b) => a.start - b.start);
        lineTimeline.set(bestLineId, bestTimeline);

        if (bestSetup > 0) {
            setupCount++;
        }
        totalPlannedDurationMs += finalProductionMs;
        totalIdleMinutes += bestIdle;

        // 計算交期延遲 (delayMinutes)
        const delayMs = Math.max(0, bestEnd - order.deadlineMs);
        const delayMinutes = Math.ceil(delayMs / (60 * 1000));
        const isLate = delayMinutes > 0;

        if (isLate) {
            lateCount++;
            totalLateMinutes += delayMinutes;
        }

        // 計算四色警示
        let alertType: 'ON_TIME' | 'SLIGHTLY_LATE' | 'LATE' | 'SHORTAGE' = 'ON_TIME';
        if (isShortage) {
            alertType = 'SHORTAGE';
        } else if (delayMinutes > 120) {
            alertType = 'LATE';
        } else if (delayMinutes > 0) {
            alertType = 'SLIGHTLY_LATE';
        }

        if (logger) {
            logger.info('ASSIGNMENT', `工單 ${order.woId} (${order.bomName}) 已指派至產線 ${bestLineId}`, {
                woId: order.woId,
                selectedLineId: bestLineId,
                plannedStartTime,
                plannedEndTime,
                setupMinutesBefore: bestSetup,
                delayMinutes,
                isLate,
                alertType,
                candidates: lineCandidateDetails
            });
        }

        schedule.push({
            woId: order.woId,
            bomId: order.bomId,
            bomName: order.bomName,
            lineId: bestLineId,
            plannedQty: order.qty,
            plannedStartTime,
            plannedEndTime,
            requiredShipDate: order.requiredShipDate,
            deadlineAt: order.deadlineAt,
            isLate,
            delayMinutes,
            isShortage,
            setupMinutesBefore: bestSetup,
            alertType,
            soAndLines: order.soAndLines,
            shortageDetails
        });
    }

    // 計算品質指標
    // 注意：Split Lot (§4.7.4) 會把一張工單拆成多張獨立工單寫入 schedule，
    // 因此分母採用實際排定的工單數，而非原始 orders.length，避免 lateCount 超過分母
    const totalOrders = schedule.length;
    const deliveryRatePct = totalOrders > 0 
        ? parseFloat(((totalOrders - lateCount) / totalOrders * 100).toFixed(1)) 
        : 100.0;

    const horizonMs = endMs - startMs;
    const totalAvailableMs = lines.length * horizonMs;
    const utilizationPct = totalAvailableMs > 0 
        ? parseFloat((totalPlannedDurationMs / totalAvailableMs * 100).toFixed(1))
        : 0.0;

    return {
        schedule,
        metrics: {
            deliveryRatePct,
            setupCount,
            utilizationPct
        },
        totalLateMinutes,
        totalIdleMinutes
    };
}

run();
