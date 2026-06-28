import { Router, Request, Response } from 'express';
import { db } from '../db';

const router = Router();

// Helper to map DB inventory row to DTO
function mapInventoryRow(row: any): any {
    return {
        materialId: row.material_id,
        materialName: row.material_name,
        materialType: row.material_type,
        unit: row.unit,
        warehouseId: row.warehouse_id,
        onHandQty: row.on_hand_qty,
        reservedQty: row.reserved_qty,
        inTransitQty: row.in_transit_qty,
        snapshotDate: row.snapshot_date
    };
}

// Helper to map DB receipt row to DTO
function mapReceiptRow(row: any): any {
    return {
        id: row.id,
        materialId: row.material_id,
        materialName: row.material_name || '',
        unit: row.unit || '',
        warehouseId: row.warehouse_id,
        qty: row.qty,
        expectedArrivalAt: row.expected_arrival_at,
        sourceType: row.source_type,
        sourceRefId: row.source_ref_id || undefined,
        status: row.status
    };
}

// 1. GET /api/inventory - 取得當前庫存快照清單
router.get('/', (req: Request, res: Response) => {
    const { snapshotDate } = req.query;
    try {
        let targetDate = snapshotDate as string;
        
        // 若無指定日期，自動尋找最新的快照日期
        if (!targetDate) {
            const latest = db.prepare('SELECT snapshot_date FROM inventory ORDER BY snapshot_date DESC LIMIT 1').get() as any;
            if (latest) {
                targetDate = latest.snapshot_date;
            }
        }

        if (!targetDate) {
            res.json([]);
            return;
        }

        const items = db.prepare(`
            SELECT i.*, m.material_name, m.material_type, m.unit 
            FROM inventory i 
            JOIN material_master m ON i.material_id = m.material_id 
            WHERE i.snapshot_date = ?
        `).all(targetDate);

        res.json(items.map(mapInventoryRow));
    } catch (error: any) {
        console.error('Error in GET /api/inventory:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 2. PUT /api/inventory/:materialId - 更新指定料號的實體庫存量 (針對最新快照)
router.put('/:materialId', (req: Request, res: Response) => {
    const { materialId } = req.params;
    const { onHandQty, reservedQty, inTransitQty } = req.body;

    try {
        // 尋找最新的快照日期
        const latest = db.prepare('SELECT snapshot_date FROM inventory ORDER BY snapshot_date DESC LIMIT 1').get() as any;
        if (!latest) {
            res.status(400).json({ message: 'No inventory snapshot exists. Please create a snapshot first.' });
            return;
        }
        const snapshotDate = latest.snapshot_date;

        const item = db.prepare('SELECT * FROM inventory WHERE material_id = ? AND snapshot_date = ?').get(materialId, snapshotDate) as any;
        if (!item) {
            res.status(404).json({ message: `Inventory item for material "${materialId}" on date "${snapshotDate}" not found` });
            return;
        }

        const finalOnHand = onHandQty !== undefined ? onHandQty : item.on_hand_qty;
        const finalReserved = reservedQty !== undefined ? reservedQty : item.reserved_qty;
        const finalInTransit = inTransitQty !== undefined ? inTransitQty : item.in_transit_qty;

        db.prepare(`
            UPDATE inventory 
            SET on_hand_qty = ?, reserved_qty = ?, in_transit_qty = ?, 
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
            WHERE material_id = ? AND snapshot_date = ?
        `).run(finalOnHand, finalReserved, finalInTransit, materialId, snapshotDate);

        const updated = db.prepare(`
            SELECT i.*, m.material_name, m.material_type, m.unit 
            FROM inventory i 
            JOIN material_master m ON i.material_id = m.material_id 
            WHERE i.material_id = ? AND i.snapshot_date = ?
        `).get(materialId, snapshotDate);

        res.json(mapInventoryRow(updated));
    } catch (error: any) {
        console.error(`Error in PUT /api/inventory/${materialId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 3. POST /api/inventory/snapshot - 建立新的庫存快照
router.post('/snapshot', (req: Request, res: Response) => {
    const { snapshotDate } = req.body;

    if (!snapshotDate) {
        res.status(400).json({ message: 'Missing required field: snapshotDate' });
        return;
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(snapshotDate)) {
        res.status(400).json({ message: 'snapshotDate must be in YYYY-MM-DD format' });
        return;
    }

    try {
        // 尋找當前最新的快照日期，用以複製資料
        const latest = db.prepare('SELECT snapshot_date FROM inventory ORDER BY snapshot_date DESC LIMIT 1').get() as any;
        const latestDate = latest ? latest.snapshot_date : null;

        // 取得所有啟用的物料
        const activeMaterials = db.prepare('SELECT material_id FROM material_master WHERE is_active = 1').all();

        const insertTx = db.transaction(() => {
            // 先清理該日期的舊快照，防止衝突
            db.prepare('DELETE FROM inventory WHERE snapshot_date = ?').run(snapshotDate);

            const insertStmt = db.prepare(`
                INSERT INTO inventory (material_id, warehouse_id, on_hand_qty, reserved_qty, in_transit_qty, snapshot_date)
                VALUES (?, 'DEFAULT', ?, ?, ?, ?)
            `);

            activeMaterials.forEach((m: any) => {
                let onHand = 0;
                let reserved = 0;
                let inTransit = 0;

                // 若有舊快照，則複製其數值
                if (latestDate) {
                    const oldVal = db.prepare('SELECT on_hand_qty, reserved_qty, in_transit_qty FROM inventory WHERE material_id = ? AND snapshot_date = ?').get(m.material_id, latestDate) as any;
                    if (oldVal) {
                        onHand = oldVal.on_hand_qty;
                        reserved = oldVal.reserved_qty;
                        inTransit = oldVal.in_transit_qty;
                    }
                }

                insertStmt.run(m.material_id, onHand, reserved, inTransit, snapshotDate);
            });
        });

        insertTx();

        const items = db.prepare(`
            SELECT i.*, m.material_name, m.material_type, m.unit 
            FROM inventory i 
            JOIN material_master m ON i.material_id = m.material_id 
            WHERE i.snapshot_date = ?
        `).all(snapshotDate);

        res.status(201).json(items.map(mapInventoryRow));
    } catch (error: any) {
        console.error('Error in POST /api/inventory/snapshot:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 4. GET /api/inventory/receipts - 取得預計入庫時序清單
router.get('/receipts', (req: Request, res: Response) => {
    try {
        const items = db.prepare(`
            SELECT r.*, m.material_name, m.unit 
            FROM material_receipt_plan r 
            JOIN material_master m ON r.material_id = m.material_id
            ORDER BY r.expected_arrival_at ASC
        `).all();
        res.json(items.map(mapReceiptRow));
    } catch (error: any) {
        console.error('Error in GET /api/inventory/receipts:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 5. POST /api/inventory/receipts - 新增預計入庫排程
router.post('/receipts', (req: Request, res: Response) => {
    const {
        materialId,
        warehouseId = 'DEFAULT',
        qty,
        expectedArrivalAt,
        sourceType,
        sourceRefId
    } = req.body;

    if (!materialId || qty === undefined || !expectedArrivalAt || !sourceType) {
        res.status(400).json({ message: 'Missing required fields: materialId, qty, expectedArrivalAt, sourceType' });
        return;
    }

    const validSourceTypes = ['PO', 'WIP', 'MANUAL'];
    if (!validSourceTypes.includes(sourceType)) {
        res.status(400).json({ message: `Invalid sourceType. Must be one of: ${validSourceTypes.join(', ')}` });
        return;
    }

    try {
        // 驗證物料料號是否存在
        const m = db.prepare('SELECT material_id FROM material_master WHERE material_id = ? AND is_active = 1').get(materialId);
        if (!m) {
            res.status(400).json({ message: `Material with ID "${materialId}" does not exist or is inactive` });
            return;
        }

        const info = db.prepare(`
            INSERT INTO material_receipt_plan (material_id, warehouse_id, qty, expected_arrival_at, source_type, source_ref_id, status)
            VALUES (?, ?, ?, ?, ?, ?, 'PLANNED')
        `).run(materialId, warehouseId, qty, expectedArrivalAt, sourceType, sourceRefId || null);

        const newReceipt = db.prepare(`
            SELECT r.*, m.material_name, m.unit 
            FROM material_receipt_plan r 
            JOIN material_master m ON r.material_id = m.material_id 
            WHERE r.id = ?
        `).get(info.lastInsertRowid);

        res.status(201).json(mapReceiptRow(newReceipt));
    } catch (error: any) {
        console.error('Error in POST /api/inventory/receipts:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 6. PUT /api/inventory/receipts/:id - 更新/取消預計入庫狀態
router.put('/receipts/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const { qty, expectedArrivalAt, sourceType, sourceRefId, status } = req.body;

    try {
        const item = db.prepare('SELECT * FROM material_receipt_plan WHERE id = ?').get(id) as any;
        if (!item) {
            res.status(404).json({ message: `Material Receipt Plan with ID ${id} not found` });
            return;
        }

        const finalQty = qty !== undefined ? qty : item.qty;
        const finalArrival = expectedArrivalAt !== undefined ? expectedArrivalAt : item.expected_arrival_at;
        const finalSource = sourceType !== undefined ? sourceType : item.source_type;
        const finalRef = sourceRefId !== undefined ? sourceRefId : item.source_ref_id;
        const finalStatus = status !== undefined ? status : item.status;

        const validStatuses = ['PLANNED', 'ARRIVED', 'CANCELLED'];
        if (status !== undefined && !validStatuses.includes(status)) {
            res.status(400).json({ message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
            return;
        }

        db.prepare(`
            UPDATE material_receipt_plan 
            SET qty = ?, expected_arrival_at = ?, source_type = ?, source_ref_id = ?, status = ?, 
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
            WHERE id = ?
        `).run(finalQty, finalArrival, finalSource, finalRef, finalStatus, id);

        const updated = db.prepare(`
            SELECT r.*, m.material_name, m.unit 
            FROM material_receipt_plan r 
            JOIN material_master m ON r.material_id = m.material_id 
            WHERE r.id = ?
        `).get(id);

        res.json(mapReceiptRow(updated));
    } catch (error: any) {
        console.error(`Error in PUT /api/inventory/receipts/${id}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

export default router;
