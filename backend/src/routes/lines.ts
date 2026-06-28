import { Router, Request, Response } from 'express';
import { db } from '../db';

const router = Router();

// Helper to map DB production_line row to DTO
function mapLineRow(row: any, maintenances: any[] = []): any {
    return {
        lineId: row.line_id,
        lineName: row.line_name,
        lineType: row.line_type,
        displayColor: row.display_color,
        dailyAvailableHours: row.daily_available_hours,
        setupTimeMin: row.setup_time_min,
        minLotSize: row.min_lot_size,
        flexibilityPct: row.flexibility_pct,
        isActive: row.is_active === 1,
        maintenances: maintenances.map(m => ({
            id: m.id,
            maintenanceType: m.maintenance_type,
            recurrence: m.recurrence,
            dayOfWeek: m.day_of_week !== null ? m.day_of_week : undefined,
            startTime: m.start_time,
            durationMin: m.duration_min,
            effectiveDate: m.effective_date,
            expiryDate: m.expiry_date || undefined
        }))
    };
}

// 1. GET /api/lines - 取得產線基礎設定清單 (可傳入 showInactive=true 取得包含停用產線的清單)
router.get('/', (req: Request, res: Response) => {
    const showInactive = req.query.showInactive === 'true';
    try {
        const lines = showInactive
            ? db.prepare('SELECT * FROM production_line').all()
            : db.prepare('SELECT * FROM production_line WHERE is_active = 1').all();

        const result = lines.map((line: any) => {
            const maintenances = db.prepare('SELECT * FROM production_line_maintenance WHERE line_id = ? AND is_active = 1').all(line.line_id);
            return mapLineRow(line, maintenances);
        });
        res.json(result);
    } catch (error: any) {
        console.error('Error in GET /api/lines:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 2. GET /api/lines/:lineId - 取得單一產線的細部配置與保養規則設定
router.get('/:lineId', (req: Request, res: Response) => {
    const { lineId } = req.params;
    try {
        const line = db.prepare('SELECT * FROM production_line WHERE line_id = ? AND is_active = 1').get(lineId) as any;
        if (!line) {
            res.status(404).json({ message: `Production line with ID "${lineId}" not found or inactive` });
            return;
        }
        const maintenances = db.prepare('SELECT * FROM production_line_maintenance WHERE line_id = ? AND is_active = 1').all(lineId);
        res.json(mapLineRow(line, maintenances));
    } catch (error: any) {
        console.error(`Error in GET /api/lines/${lineId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 3. POST /api/lines - 新增產線基本參數
router.post('/', (req: Request, res: Response) => {
    const {
        lineId,
        lineName,
        lineType,
        displayColor = '#5c7c99',
        dailyAvailableHours = 24.00,
        setupTimeMin = 30,
        minLotSize = 10,
        flexibilityPct = 10.00
    } = req.body;

    if (!lineId || !lineName || !lineType) {
        res.status(400).json({ message: 'Missing required fields: lineId, lineName, lineType' });
        return;
    }

    try {
        // 檢查是否已存在同 ID 產線
        const existing = db.prepare('SELECT line_id, is_active FROM production_line WHERE line_id = ?').get(lineId) as any;
        if (existing) {
            if (existing.is_active === 1) {
                res.status(400).json({ message: `Production line with ID "${lineId}" already exists` });
                return;
            } else {
                // 如果先前被軟刪除，則直接更新並重啟
                db.prepare(`
                    UPDATE production_line 
                    SET line_name = ?, line_type = ?, display_color = ?, daily_available_hours = ?, 
                        setup_time_min = ?, min_lot_size = ?, flexibility_pct = ?, is_active = 1, 
                        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                    WHERE line_id = ?
                `).run(lineName, lineType, displayColor, dailyAvailableHours, setupTimeMin, minLotSize, flexibilityPct, lineId);
                
                const line = db.prepare('SELECT * FROM production_line WHERE line_id = ?').get(lineId);
                res.status(201).json(mapLineRow(line));
                return;
            }
        }

        db.prepare(`
            INSERT INTO production_line (line_id, line_name, line_type, display_color, daily_available_hours, setup_time_min, min_lot_size, flexibility_pct, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).run(lineId, lineName, lineType, displayColor, dailyAvailableHours, setupTimeMin, minLotSize, flexibilityPct);

        const line = db.prepare('SELECT * FROM production_line WHERE line_id = ?').get(lineId);
        res.status(201).json(mapLineRow(line));
    } catch (error: any) {
        console.error('Error in POST /api/lines:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 4. PUT /api/lines/:lineId - 更新產線設定 (支援重新啟用與停用)
router.put('/:lineId', (req: Request, res: Response) => {
    const { lineId } = req.params;
    const {
        lineName,
        lineType,
        displayColor,
        dailyAvailableHours,
        setupTimeMin,
        minLotSize,
        flexibilityPct,
        isActive
    } = req.body;

    try {
        const line = db.prepare('SELECT * FROM production_line WHERE line_id = ?').get(lineId) as any;
        if (!line) {
            res.status(404).json({ message: `Production line with ID "${lineId}" not found` });
            return;
        }

        // 僅更新有傳入的欄位，保留原本欄位
        const finalName = lineName !== undefined ? lineName : line.line_name;
        const finalType = lineType !== undefined ? lineType : line.line_type;
        const finalColor = displayColor !== undefined ? displayColor : line.display_color;
        const finalHours = dailyAvailableHours !== undefined ? dailyAvailableHours : line.daily_available_hours;
        const finalSetup = setupTimeMin !== undefined ? setupTimeMin : line.setup_time_min;
        const finalMinLot = minLotSize !== undefined ? minLotSize : line.min_lot_size;
        const finalFlex = flexibilityPct !== undefined ? flexibilityPct : line.flexibility_pct;
        
        let finalActive = line.is_active;
        if (isActive !== undefined) {
            finalActive = isActive ? 1 : 0;
        }

        db.prepare(`
            UPDATE production_line 
            SET line_name = ?, line_type = ?, display_color = ?, daily_available_hours = ?, 
                setup_time_min = ?, min_lot_size = ?, flexibility_pct = ?, is_active = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE line_id = ?
        `).run(finalName, finalType, finalColor, finalHours, finalSetup, finalMinLot, finalFlex, finalActive, lineId);

        // 注意：停用產線時不連動修改保養計畫的 is_active。
        // production_line.is_active 已經是排程引擎與週曆 calendar-blocks 篩選產線的唯一依據，
        // 停用的產線本來就不會被排程或顯示，保養計畫不需要、也不應該跟著被停用——
        // 否則重新啟用產線時，這些保養計畫不會自動恢復（沒有對稱的還原邏輯），看起來就像資料被清除。
        const updatedLine = db.prepare('SELECT * FROM production_line WHERE line_id = ?').get(lineId);
        const maintenances = db.prepare('SELECT * FROM production_line_maintenance WHERE line_id = ? AND is_active = 1').all(lineId);
        res.json(mapLineRow(updatedLine, maintenances));
    } catch (error: any) {
        console.error(`Error in PUT /api/lines/${lineId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 5. DELETE /api/lines/:lineId - 停用產線 (軟刪除)
router.delete('/:lineId', (req: Request, res: Response) => {
    const { lineId } = req.params;
    try {
        const line = db.prepare('SELECT * FROM production_line WHERE line_id = ? AND is_active = 1').get(lineId);
        if (!line) {
            res.status(404).json({ message: `Production line with ID "${lineId}" not found or already inactive` });
            return;
        }

        db.prepare(`
            UPDATE production_line 
            SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
            WHERE line_id = ?
        `).run(lineId);

        // 同步停用該產線的所有保養計畫
        db.prepare(`
            UPDATE production_line_maintenance 
            SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
            WHERE line_id = ?
        `).run(lineId);

        res.status(204).send();
    } catch (error: any) {
        console.error(`Error in DELETE /api/lines/${lineId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 5.1 DELETE /api/lines/:lineId/permanent - 永久刪除產線 (硬刪除)
router.delete('/:lineId/permanent', (req: Request, res: Response) => {
    const { lineId } = req.params;
    try {
        const line = db.prepare('SELECT * FROM production_line WHERE line_id = ?').get(lineId);
        if (!line) {
            res.status(404).json({ message: `Production line with ID "${lineId}" not found` });
            return;
        }

        // 偵測是否有歷史排程工單 (以 manual_block 當前關聯此產線的數量來判斷歷史資料的存在性)
        const blockCount = db.prepare('SELECT COUNT(*) as count FROM manual_block WHERE line_id = ?').get(lineId) as any;
        const hasHistoricalData = blockCount ? blockCount.count > 0 : false;

        // 硬刪除所有關聯的保養計畫、手動 Block 與產線主檔本身
        const deleteTransaction = db.transaction(() => {
            db.prepare('DELETE FROM production_line_maintenance WHERE line_id = ?').run(lineId);
            db.prepare('DELETE FROM manual_block WHERE line_id = ?').run(lineId);
            db.prepare('DELETE FROM production_line WHERE line_id = ?').run(lineId);
        });
        
        deleteTransaction();

        res.json({
            deleted: true,
            hasHistoricalData
        });
    } catch (error: any) {
        console.error(`Error in permanent DELETE /api/lines/${lineId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 6. POST /api/lines/:lineId/maintenance - 新增固定週期性或單次保養時段設定
router.post('/:lineId/maintenance', (req: Request, res: Response) => {
    const { lineId } = req.params;
    const {
        maintenanceType,
        recurrence,
        dayOfWeek,
        startTime,
        durationMin,
        effectiveDate,
        expiryDate
    } = req.body;

    if (!maintenanceType || !recurrence || !startTime || durationMin === undefined || !effectiveDate) {
        res.status(400).json({ message: 'Missing required fields: maintenanceType, recurrence, startTime, durationMin, effectiveDate' });
        return;
    }

    try {
        // 確認產線存在
        const line = db.prepare('SELECT * FROM production_line WHERE line_id = ? AND is_active = 1').get(lineId);
        if (!line) {
            res.status(404).json({ message: `Production line with ID "${lineId}" not found or inactive` });
            return;
        }

        const info = db.prepare(`
            INSERT INTO production_line_maintenance (line_id, maintenance_type, recurrence, day_of_week, start_time, duration_min, effective_date, expiry_date, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).run(lineId, maintenanceType, recurrence, dayOfWeek !== undefined ? dayOfWeek : null, startTime, durationMin, effectiveDate, expiryDate || null);

        const newMaintenance = db.prepare('SELECT * FROM production_line_maintenance WHERE id = ?').get(info.lastInsertRowid) as any;
        
        res.status(201).json({
            id: newMaintenance.id,
            maintenanceType: newMaintenance.maintenance_type,
            recurrence: newMaintenance.recurrence,
            dayOfWeek: newMaintenance.day_of_week !== null ? newMaintenance.day_of_week : undefined,
            startTime: newMaintenance.start_time,
            durationMin: newMaintenance.duration_min,
            effectiveDate: newMaintenance.effective_date,
            expiryDate: newMaintenance.expiry_date || undefined
        });
    } catch (error: any) {
        console.error(`Error in POST /api/lines/${lineId}/maintenance:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 7. PUT /api/lines/:lineId/maintenance/:id - 更新保養時段
router.put('/:lineId/maintenance/:id', (req: Request, res: Response) => {
    const { lineId, id } = req.params;
    const {
        maintenanceType,
        recurrence,
        dayOfWeek,
        startTime,
        durationMin,
        effectiveDate,
        expiryDate
    } = req.body;

    try {
        // 確認產線存在
        const line = db.prepare('SELECT * FROM production_line WHERE line_id = ? AND is_active = 1').get(lineId);
        if (!line) {
            res.status(404).json({ message: `Production line with ID "${lineId}" not found or inactive` });
            return;
        }

        // 確認保養計畫存在且屬於該產線
        const m = db.prepare('SELECT * FROM production_line_maintenance WHERE id = ? AND line_id = ? AND is_active = 1').get(id, lineId) as any;
        if (!m) {
            res.status(404).json({ message: `Maintenance schedule with ID ${id} not found on line "${lineId}"` });
            return;
        }

        const finalType = maintenanceType !== undefined ? maintenanceType : m.maintenance_type;
        const finalRecurrence = recurrence !== undefined ? recurrence : m.recurrence;
        const finalDayOfWeek = dayOfWeek !== undefined ? dayOfWeek : m.day_of_week;
        const finalStartTime = startTime !== undefined ? startTime : m.start_time;
        const finalDuration = durationMin !== undefined ? durationMin : m.duration_min;
        const finalEffective = effectiveDate !== undefined ? effectiveDate : m.effective_date;
        const finalExpiry = expiryDate !== undefined ? expiryDate : m.expiry_date;

        db.prepare(`
            UPDATE production_line_maintenance 
            SET maintenance_type = ?, recurrence = ?, day_of_week = ?, start_time = ?, 
                duration_min = ?, effective_date = ?, expiry_date = ?, 
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = ?
        `).run(finalType, finalRecurrence, finalDayOfWeek, finalStartTime, finalDuration, finalEffective, finalExpiry, id);

        const updatedM = db.prepare('SELECT * FROM production_line_maintenance WHERE id = ?').get(id) as any;
        res.json({
            id: updatedM.id,
            maintenanceType: updatedM.maintenance_type,
            recurrence: updatedM.recurrence,
            dayOfWeek: updatedM.day_of_week !== null ? updatedM.day_of_week : undefined,
            startTime: updatedM.start_time,
            durationMin: updatedM.duration_min,
            effectiveDate: updatedM.effective_date,
            expiryDate: updatedM.expiry_date || undefined
        });
    } catch (error: any) {
        console.error(`Error in PUT /api/lines/${lineId}/maintenance/${id}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 8. DELETE /api/lines/:lineId/maintenance/:id - 刪除保養時段 (軟刪除)
router.delete('/:lineId/maintenance/:id', (req: Request, res: Response) => {
    const { lineId, id } = req.params;
    try {
        const m = db.prepare('SELECT * FROM production_line_maintenance WHERE id = ? AND line_id = ? AND is_active = 1').get(id, lineId);
        if (!m) {
            res.status(404).json({ message: `Maintenance schedule with ID ${id} not found or already inactive on line "${lineId}"` });
            return;
        }

        db.prepare(`
            UPDATE production_line_maintenance 
            SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
            WHERE id = ?
        `).run(id);

        res.status(204).send();
    } catch (error: any) {
        console.error(`Error in DELETE /api/lines/${lineId}/maintenance/${id}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

export default router;
