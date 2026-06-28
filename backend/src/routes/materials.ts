import { Router, Request, Response } from 'express';
import { db } from '../db';

const router = Router();

// Helper to map DB row to DTO
function mapMaterialRow(row: any): any {
    return {
        materialId: row.material_id,
        materialName: row.material_name,
        materialType: row.material_type,
        unit: row.unit,
        leadTimeDays: row.lead_time_days,
        minOrderQty: row.min_order_qty,
        description: row.description || undefined,
        isActive: row.is_active === 1
    };
}

// 1. GET /api/materials - 取得物料清單
router.get('/', (req: Request, res: Response) => {
    try {
        const materials = db.prepare('SELECT * FROM material_master WHERE is_active = 1').all();
        const result = materials.map((m: any) => mapMaterialRow(m));
        res.json(result);
    } catch (error: any) {
        console.error('Error in GET /api/materials:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 2. GET /api/materials/:materialId - 取得單一物料
router.get('/:materialId', (req: Request, res: Response) => {
    const { materialId } = req.params;
    try {
        const m = db.prepare('SELECT * FROM material_master WHERE material_id = ? AND is_active = 1').get(materialId);
        if (!m) {
            res.status(404).json({ message: `Material with ID "${materialId}" not found or inactive` });
            return;
        }
        res.json(mapMaterialRow(m));
    } catch (error: any) {
        console.error(`Error in GET /api/materials/${materialId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 3. POST /api/materials - 新增物料
router.post('/', (req: Request, res: Response) => {
    const {
        materialId,
        materialName,
        materialType,
        unit,
        leadTimeDays = 0,
        minOrderQty = 0,
        description
    } = req.body;

    if (!materialId || !materialName || !materialType || !unit) {
        res.status(400).json({ message: 'Missing required fields: materialId, materialName, materialType, unit' });
        return;
    }

    const validTypes = ['RAW', 'WIP', 'FINISH'];
    if (!validTypes.includes(materialType)) {
        res.status(400).json({ message: `Invalid materialType. Must be one of: ${validTypes.join(', ')}` });
        return;
    }

    try {
        // 檢查是否已存在
        const existing = db.prepare('SELECT material_id, is_active FROM material_master WHERE material_id = ?').get(materialId) as any;
        if (existing) {
            if (existing.is_active === 1) {
                res.status(400).json({ message: `Material with ID "${materialId}" already exists` });
                return;
            } else {
                // 如果先前被軟刪除，則直接更新並重啟
                db.prepare(`
                    UPDATE material_master 
                    SET material_name = ?, material_type = ?, unit = ?, lead_time_days = ?, 
                        min_order_qty = ?, description = ?, is_active = 1, 
                        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                    WHERE material_id = ?
                `).run(materialName, materialType, unit, leadTimeDays, minOrderQty, description || null, materialId);
                
                const m = db.prepare('SELECT * FROM material_master WHERE material_id = ?').get(materialId);
                res.status(201).json(mapMaterialRow(m));
                return;
            }
        }

        db.prepare(`
            INSERT INTO material_master (material_id, material_name, material_type, unit, lead_time_days, min_order_qty, description, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        `).run(materialId, materialName, materialType, unit, leadTimeDays, minOrderQty, description || null);

        const m = db.prepare('SELECT * FROM material_master WHERE material_id = ?').get(materialId);
        res.status(201).json(mapMaterialRow(m));
    } catch (error: any) {
        console.error('Error in POST /api/materials:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 4. PUT /api/materials/:materialId - 更新物料規格
router.put('/:materialId', (req: Request, res: Response) => {
    const { materialId } = req.params;
    const {
        materialName,
        materialType,
        unit,
        leadTimeDays,
        minOrderQty,
        description
    } = req.body;

    try {
        const m = db.prepare('SELECT * FROM material_master WHERE material_id = ? AND is_active = 1').get(materialId) as any;
        if (!m) {
            res.status(404).json({ message: `Material with ID "${materialId}" not found or inactive` });
            return;
        }

        const finalName = materialName !== undefined ? materialName : m.material_name;
        const finalType = materialType !== undefined ? materialType : m.material_type;
        const finalUnit = unit !== undefined ? unit : m.unit;
        const finalLead = leadTimeDays !== undefined ? leadTimeDays : m.lead_time_days;
        const finalMinOrder = minOrderQty !== undefined ? minOrderQty : m.min_order_qty;
        const finalDesc = description !== undefined ? description : m.description;

        const validTypes = ['RAW', 'WIP', 'FINISH'];
        if (materialType !== undefined && !validTypes.includes(materialType)) {
            res.status(400).json({ message: `Invalid materialType. Must be one of: ${validTypes.join(', ')}` });
            return;
        }

        db.prepare(`
            UPDATE material_master 
            SET material_name = ?, material_type = ?, unit = ?, lead_time_days = ?, 
                min_order_qty = ?, description = ?, 
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE material_id = ?
        `).run(finalName, finalType, finalUnit, finalLead, finalMinOrder, finalDesc, materialId);

        const updatedM = db.prepare('SELECT * FROM material_master WHERE material_id = ?').get(materialId);
        res.json(mapMaterialRow(updatedM));
    } catch (error: any) {
        console.error(`Error in PUT /api/materials/${materialId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 5. DELETE /api/materials/:materialId - 停用物料 (軟刪除)
router.delete('/:materialId', (req: Request, res: Response) => {
    const { materialId } = req.params;
    try {
        const m = db.prepare('SELECT * FROM material_master WHERE material_id = ? AND is_active = 1').get(materialId);
        if (!m) {
            res.status(404).json({ message: `Material with ID "${materialId}" not found or already inactive` });
            return;
        }

        db.prepare(`
            UPDATE material_master 
            SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
            WHERE material_id = ?
        `).run(materialId);

        res.status(204).send();
    } catch (error: any) {
        console.error(`Error in DELETE /api/materials/${materialId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

export default router;
