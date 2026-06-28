import { Router, Request, Response } from 'express';
import { db } from '../db';

const router = Router();

// Helper to map DB row to DTO
function mapBomRow(row: any, components: any[] = []): any {
    return {
        bomId: row.bom_id,
        bomName: row.bom_name,
        description: row.description || undefined,
        safetyStockQty: row.safety_stock_qty,
        minLotSize: row.min_lot_size,
        cycleTimeSec: row.cycle_time_sec,
        unit: row.unit,
        isActive: row.is_active === 1,
        components: components.map(c => ({
            componentMaterialId: c.component_material_id,
            qtyPerUnit: c.qty_per_unit,
            unit: c.unit,
            level: c.level
        }))
    };
}

// 1. GET /api/bom - 取得全域 BOM 清單
router.get('/', (req: Request, res: Response) => {
    try {
        const boms = db.prepare('SELECT * FROM bom_master WHERE is_active = 1').all();
        const result = boms.map((bom: any) => {
            const comps = db.prepare('SELECT * FROM bom_component WHERE bom_id = ? AND is_active = 1').all(bom.bom_id);
            return mapBomRow(bom, comps);
        });
        res.json(result);
    } catch (error: any) {
        console.error('Error in GET /api/bom:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 2. GET /api/bom/:bomId - 取得單一 BOM (合併回傳子件 components 清單)
router.get('/:bomId', (req: Request, res: Response) => {
    const { bomId } = req.params;
    try {
        const bom = db.prepare('SELECT * FROM bom_master WHERE bom_id = ? AND is_active = 1').get(bomId) as any;
        if (!bom) {
            res.status(404).json({ message: `BOM with ID "${bomId}" not found or inactive` });
            return;
        }
        const comps = db.prepare('SELECT * FROM bom_component WHERE bom_id = ? AND is_active = 1').all(bomId);
        res.json(mapBomRow(bom, comps));
    } catch (error: any) {
        console.error(`Error in GET /api/bom/${bomId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 3. POST /api/bom - 新增 BOM 主檔與子件
router.post('/', (req: Request, res: Response) => {
    const {
        bomId,
        bomName,
        description,
        safetyStockQty = 0,
        minLotSize = 50,
        cycleTimeSec,
        unit,
        components = []
    } = req.body;

    if (!bomId || !bomName || cycleTimeSec === undefined || !unit) {
        res.status(400).json({ message: 'Missing required fields: bomId, bomName, cycleTimeSec, unit' });
        return;
    }

    try {
        // 檢查是否已存在
        const existing = db.prepare('SELECT bom_id, is_active FROM bom_master WHERE bom_id = ?').get(bomId) as any;
        if (existing) {
            if (existing.is_active === 1) {
                res.status(400).json({ message: `BOM with ID "${bomId}" already exists` });
                return;
            } else {
                // 若被軟刪除則直接覆蓋重啟
                const insertTx = db.transaction(() => {
                    db.prepare(`
                        UPDATE bom_master 
                        SET bom_name = ?, description = ?, safety_stock_qty = ?, min_lot_size = ?, 
                            cycle_time_sec = ?, unit = ?, is_active = 1,
                            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                        WHERE bom_id = ?
                    `).run(bomName, description || null, safetyStockQty, minLotSize, cycleTimeSec, unit, bomId);

                    // 清理舊子件
                    db.prepare('DELETE FROM bom_component WHERE bom_id = ?').run(bomId);

                    // 新增子件
                    const insertComp = db.prepare(`
                        INSERT INTO bom_component (bom_id, component_material_id, qty_per_unit, unit, level, is_active)
                        VALUES (?, ?, ?, ?, ?, 1)
                    `);
                    components.forEach((c: any) => {
                        insertComp.run(bomId, c.componentMaterialId, c.qtyPerUnit, c.unit, c.level || 1);
                    });
                });
                insertTx();

                const updatedBom = db.prepare('SELECT * FROM bom_master WHERE bom_id = ?').get(bomId);
                const comps = db.prepare('SELECT * FROM bom_component WHERE bom_id = ? AND is_active = 1').all(bomId);
                res.status(201).json(mapBomRow(updatedBom, comps));
                return;
            }
        }

        const insertTx = db.transaction(() => {
            db.prepare(`
                INSERT INTO bom_master (bom_id, bom_name, description, safety_stock_qty, min_lot_size, cycle_time_sec, unit, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, 1)
            `).run(bomId, bomName, description || null, safetyStockQty, minLotSize, cycleTimeSec, unit);

            const insertComp = db.prepare(`
                INSERT INTO bom_component (bom_id, component_material_id, qty_per_unit, unit, level, is_active)
                VALUES (?, ?, ?, ?, ?, 1)
            `);
            components.forEach((c: any) => {
                insertComp.run(bomId, c.componentMaterialId, c.qtyPerUnit, c.unit, c.level || 1);
            });
        });

        insertTx();

        const bom = db.prepare('SELECT * FROM bom_master WHERE bom_id = ?').get(bomId);
        const comps = db.prepare('SELECT * FROM bom_component WHERE bom_id = ? AND is_active = 1').all(bomId);
        res.status(201).json(mapBomRow(bom, comps));
    } catch (error: any) {
        console.error('Error in POST /api/bom:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 4. PUT /api/bom/:bomId - 更新 BOM 規格與子件用量
router.put('/:bomId', (req: Request, res: Response) => {
    const { bomId } = req.params;
    const {
        bomName,
        description,
        safetyStockQty,
        minLotSize,
        cycleTimeSec,
        unit,
        components
    } = req.body;

    try {
        const bom = db.prepare('SELECT * FROM bom_master WHERE bom_id = ? AND is_active = 1').get(bomId) as any;
        if (!bom) {
            res.status(404).json({ message: `BOM with ID "${bomId}" not found or inactive` });
            return;
        }

        const finalName = bomName !== undefined ? bomName : bom.bom_name;
        const finalDesc = description !== undefined ? description : bom.description;
        const finalSafety = safetyStockQty !== undefined ? safetyStockQty : bom.safety_stock_qty;
        const finalMinLot = minLotSize !== undefined ? minLotSize : bom.min_lot_size;
        const finalCycle = cycleTimeSec !== undefined ? cycleTimeSec : bom.cycle_time_sec;
        const finalUnit = unit !== undefined ? unit : bom.unit;

        const updateTx = db.transaction(() => {
            db.prepare(`
                UPDATE bom_master 
                SET bom_name = ?, description = ?, safety_stock_qty = ?, min_lot_size = ?, 
                    cycle_time_sec = ?, unit = ?, 
                    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                WHERE bom_id = ?
            `).run(finalName, finalDesc, finalSafety, finalMinLot, finalCycle, finalUnit, bomId);

            if (components !== undefined) {
                // 清理並重新插入子件
                db.prepare('DELETE FROM bom_component WHERE bom_id = ?').run(bomId);

                const insertComp = db.prepare(`
                    INSERT INTO bom_component (bom_id, component_material_id, qty_per_unit, unit, level, is_active)
                    VALUES (?, ?, ?, ?, ?, 1)
                `);
                components.forEach((c: any) => {
                    insertComp.run(bomId, c.componentMaterialId, c.qtyPerUnit, c.unit, c.level || 1);
                });
            }
        });

        updateTx();

        const updatedBom = db.prepare('SELECT * FROM bom_master WHERE bom_id = ?').get(bomId);
        const comps = db.prepare('SELECT * FROM bom_component WHERE bom_id = ? AND is_active = 1').all(bomId);
        res.json(mapBomRow(updatedBom, comps));
    } catch (error: any) {
        console.error(`Error in PUT /api/bom/${bomId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 5. DELETE /api/bom/:bomId - 停用 BOM (軟刪除)
router.delete('/:bomId', (req: Request, res: Response) => {
    const { bomId } = req.params;
    try {
        const bom = db.prepare('SELECT * FROM bom_master WHERE bom_id = ? AND is_active = 1').get(bomId);
        if (!bom) {
            res.status(404).json({ message: `BOM with ID "${bomId}" not found or already inactive` });
            return;
        }

        const deleteTx = db.transaction(() => {
            db.prepare(`
                UPDATE bom_master 
                SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
                WHERE bom_id = ?
            `).run(bomId);

            // 同步停用子件
            db.prepare(`
                UPDATE bom_component 
                SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
                WHERE bom_id = ?
            `).run(bomId);
        });

        deleteTx();
        res.status(204).send();
    } catch (error: any) {
        console.error(`Error in DELETE /api/bom/${bomId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

export default router;
