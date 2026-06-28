import { Router, Request, Response } from 'express';
import { db } from '../db';

const router = Router();

// Helper to map DB row to DTO
function mapSoRow(header: any, lines: any[] = []): any {
    return {
        soId: header.so_id,
        customerId: header.customer_id,
        customerName: header.customer_name,
        soDate: header.so_date,
        status: header.status,
        note: header.note || undefined,
        lines: lines.map(l => ({
            lineNo: l.line_no,
            bomId: l.bom_id,
            bomName: l.bom_name || '', // joined from bom_master
            requiredQty: l.required_qty,
            shippedQty: l.shipped_qty,
            requiredShipDate: l.required_ship_date,
            requiredShipTime: l.required_ship_time,
            deadlineAt: l.deadline_at,
            status: l.status
        }))
    };
}

// 1. GET /api/so - 取得 Sales Order 清單 (可選 status 篩選，預設若無傳入則回傳全部)
router.get('/', (req: Request, res: Response) => {
    const { status } = req.query;
    try {
        let headers: any[];
        if (status) {
            headers = db.prepare('SELECT * FROM so_header WHERE status = ?').all(status);
        } else {
            headers = db.prepare('SELECT * FROM so_header').all();
        }

        const result = headers.map((header: any) => {
            const lines = db.prepare(`
                SELECT li.*, b.bom_name 
                FROM so_line_item li 
                LEFT JOIN bom_master b ON li.bom_id = b.bom_id 
                WHERE li.so_id = ?
            `).all(header.so_id);
            return mapSoRow(header, lines);
        });

        res.json(result);
    } catch (error: any) {
        console.error('Error in GET /api/so:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 2. GET /api/so/:soId - 取得單一訂單 (含明細品項)
router.get('/:soId', (req: Request, res: Response) => {
    const { soId } = req.params;
    try {
        const header = db.prepare('SELECT * FROM so_header WHERE so_id = ?').get(soId) as any;
        if (!header) {
            res.status(404).json({ message: `Sales Order with ID "${soId}" not found` });
            return;
        }

        const lines = db.prepare(`
            SELECT li.*, b.bom_name 
            FROM so_line_item li 
            LEFT JOIN bom_master b ON li.bom_id = b.bom_id 
            WHERE li.so_id = ?
        `).all(soId);

        res.json(mapSoRow(header, lines));
    } catch (error: any) {
        console.error(`Error in GET /api/so/${soId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 3. POST /api/so - 手動登錄新訂單
router.post('/', (req: Request, res: Response) => {
    const {
        soId,
        customerId,
        customerName,
        soDate,
        note,
        lines = []
    } = req.body;

    if (!soId || !customerId || !customerName || !soDate) {
        res.status(400).json({ message: 'Missing required fields: soId, customerId, customerName, soDate' });
        return;
    }

    try {
        // 檢查是否已存在
        const existing = db.prepare('SELECT so_id FROM so_header WHERE so_id = ?').get(soId);
        if (existing) {
            res.status(400).json({ message: `Sales Order with ID "${soId}" already exists` });
            return;
        }

        // 驗證成品料號是否存在於 bom_master
        const existingBoms = new Set(
            db.prepare('SELECT bom_id FROM bom_master WHERE is_active = 1')
              .all()
              .map((b: any) => b.bom_id)
        );

        for (const line of lines) {
            if (!line.bomId || !existingBoms.has(line.bomId)) {
                res.status(400).json({ message: `BOM ID "${line.bomId}" does not exist or is inactive` });
                return;
            }
        }

        const insertTx = db.transaction(() => {
            db.prepare(`
                INSERT INTO so_header (so_id, customer_id, customer_name, so_date, status, note)
                VALUES (?, ?, ?, ?, 'OPEN', ?)
            `).run(soId, customerId, customerName, soDate, note || null);

            const insertLine = db.prepare(`
                INSERT INTO so_line_item (so_id, line_no, bom_id, required_qty, shipped_qty, required_ship_date, required_ship_time, deadline_at, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);

            lines.forEach((line: any) => {
                const finalTime = line.requiredShipTime || '23:59:59';
                const deadlineAt = `${line.requiredShipDate}T${finalTime}.000Z`;
                insertLine.run(
                    soId,
                    line.lineNo,
                    line.bomId,
                    line.requiredQty,
                    line.shippedQty || 0,
                    line.requiredShipDate,
                    finalTime,
                    deadlineAt,
                    line.status || 'PENDING'
                );
            });
        });

        insertTx();

        const header = db.prepare('SELECT * FROM so_header WHERE so_id = ?').get(soId);
        const addedLines = db.prepare(`
            SELECT li.*, b.bom_name 
            FROM so_line_item li 
            LEFT JOIN bom_master b ON li.bom_id = b.bom_id 
            WHERE li.so_id = ?
        `).all(soId);

        res.status(201).json(mapSoRow(header, addedLines));
    } catch (error: any) {
        console.error('Error in POST /api/so:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 4. PUT /api/so/:soId - 更新訂單主檔資訊
router.put('/:soId', (req: Request, res: Response) => {
    const { soId } = req.params;
    const { customerId, customerName, soDate, note, status } = req.body;

    try {
        const header = db.prepare('SELECT * FROM so_header WHERE so_id = ?').get(soId) as any;
        if (!header) {
            res.status(404).json({ message: `Sales Order with ID "${soId}" not found` });
            return;
        }

        const finalCustomerId = customerId !== undefined ? customerId : header.customer_id;
        const finalCustomerName = customerName !== undefined ? customerName : header.customer_name;
        const finalSoDate = soDate !== undefined ? soDate : header.so_date;
        const finalNote = note !== undefined ? note : header.note;
        const finalStatus = status !== undefined ? status : header.status;

        const validStatuses = ['OPEN', 'PARTIAL', 'CLOSED', 'CANCELLED'];
        if (status !== undefined && !validStatuses.includes(status)) {
            res.status(400).json({ message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
            return;
        }

        db.prepare(`
            UPDATE so_header 
            SET customer_id = ?, customer_name = ?, so_date = ?, note = ?, status = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE so_id = ?
        `).run(finalCustomerId, finalCustomerName, finalSoDate, finalNote, finalStatus, soId);

        const updatedHeader = db.prepare('SELECT * FROM so_header WHERE so_id = ?').get(soId);
        const lines = db.prepare(`
            SELECT li.*, b.bom_name 
            FROM so_line_item li 
            LEFT JOIN bom_master b ON li.bom_id = b.bom_id 
            WHERE li.so_id = ?
        `).all(soId);

        res.json(mapSoRow(updatedHeader, lines));
    } catch (error: any) {
        console.error(`Error in PUT /api/so/${soId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 5. PUT /api/so/:soId/lines/:lineNo - 更新特定品項需求量或最晚出貨時間
router.put('/:soId/lines/:lineNo', (req: Request, res: Response) => {
    const { soId, lineNo } = req.params;
    const { requiredQty, shippedQty, requiredShipDate, requiredShipTime, status } = req.body;

    try {
        // 確認訂單存在
        const header = db.prepare('SELECT * FROM so_header WHERE so_id = ?').get(soId);
        if (!header) {
            res.status(404).json({ message: `Sales Order with ID "${soId}" not found` });
            return;
        }

        // 確認明細存在
        const line = db.prepare('SELECT * FROM so_line_item WHERE so_id = ? AND line_no = ?').get(soId, lineNo) as any;
        if (!line) {
            res.status(404).json({ message: `Line item #${lineNo} not found on Sales Order "${soId}"` });
            return;
        }

        const finalQty = requiredQty !== undefined ? requiredQty : line.required_qty;
        const finalShipped = shippedQty !== undefined ? shippedQty : line.shipped_qty;
        const finalShipDate = requiredShipDate !== undefined ? requiredShipDate : line.required_ship_date;
        const finalShipTime = requiredShipTime !== undefined ? requiredShipTime : line.required_ship_time;
        const finalStatus = status !== undefined ? status : line.status;

        const validStatuses = ['PENDING', 'SCHEDULED', 'SHIPPED'];
        if (status !== undefined && !validStatuses.includes(status)) {
            res.status(400).json({ message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
            return;
        }

        const deadlineAt = `${finalShipDate}T${finalShipTime}.000Z`;

        db.prepare(`
            UPDATE so_line_item
            SET required_qty = ?, shipped_qty = ?, required_ship_date = ?, required_ship_time = ?, deadline_at = ?, status = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE so_id = ? AND line_no = ?
        `).run(finalQty, finalShipped, finalShipDate, finalShipTime, deadlineAt, finalStatus, soId, lineNo);

        const updatedLine = db.prepare(`
            SELECT li.*, b.bom_name 
            FROM so_line_item li 
            LEFT JOIN bom_master b ON li.bom_id = b.bom_id 
            WHERE li.so_id = ? AND li.line_no = ?
        `).get(soId, lineNo) as any;

        res.json({
            lineNo: updatedLine.line_no,
            bomId: updatedLine.bom_id,
            bomName: updatedLine.bom_name || '',
            requiredQty: updatedLine.required_qty,
            shippedQty: updatedLine.shipped_qty,
            requiredShipDate: updatedLine.required_ship_date,
            requiredShipTime: updatedLine.required_ship_time,
            deadlineAt: updatedLine.deadline_at,
            status: updatedLine.status
        });
    } catch (error: any) {
        console.error(`Error in PUT /api/so/${soId}/lines/${lineNo}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 6. DELETE /api/so/:soId - 取消訂單 (軟刪除，將 status 設為 CANCELLED)
router.delete('/:soId', (req: Request, res: Response) => {
    const { soId } = req.params;
    try {
        const header = db.prepare('SELECT * FROM so_header WHERE so_id = ?').get(soId) as any;
        if (!header) {
            res.status(404).json({ message: `Sales Order with ID "${soId}" not found` });
            return;
        }

        db.prepare(`
            UPDATE so_header 
            SET status = 'CANCELLED', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') 
            WHERE so_id = ?
        `).run(soId);

        res.status(204).send();
    } catch (error: any) {
        console.error(`Error in DELETE /api/so/${soId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

export default router;
