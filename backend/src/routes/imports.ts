import { Router, Request, Response } from 'express';
import { db } from '../db';
import path from 'path';
import fs from 'fs';

const router = Router();

const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// 1. POST /api/imports/validate - 接收 DTO 陣列並進行業務規則驗證
router.post('/validate', (req: Request, res: Response) => {
    const { importType, fileName, rows } = req.body;

    if (!importType || !Array.isArray(rows)) {
        res.status(400).json({ message: 'Missing required fields: importType, rows (array)' });
        return;
    }

    const validImportTypes = ['BOM', 'MATERIAL', 'INVENTORY', 'RECEIPT', 'SO', 'LINE'];
    if (!validImportTypes.includes(importType)) {
        res.status(400).json({ message: `Invalid importType. Must be one of: ${validImportTypes.join(', ')}` });
        return;
    }

    const batchId = `BATCH-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const filePath = path.resolve(UPLOADS_DIR, `batch-${batchId}.json`);

    const errors: Array<{ rowNo: number; fieldName: string; message: string }> = [];

    // 業務規則驗證
    if (importType === 'MATERIAL') {
        rows.forEach((row: any, idx: number) => {
            const rowNo = idx + 1;
            if (!row.materialId || typeof row.materialId !== 'string' || row.materialId.trim() === '') {
                errors.push({ rowNo, fieldName: 'materialId', message: '物料料號為必填欄位且不可為空' });
            } else if (row.materialId.length > 32) {
                errors.push({ rowNo, fieldName: 'materialId', message: '物料料號長度不可超過 32 個字元' });
            }

            if (!row.materialName || typeof row.materialName !== 'string' || row.materialName.trim() === '') {
                errors.push({ rowNo, fieldName: 'materialName', message: '物料名稱為必填欄位且不可為空' });
            }

            const validTypes = ['RAW', 'WIP', 'FINISH'];
            if (!row.materialType || !validTypes.includes(row.materialType)) {
                errors.push({ rowNo, fieldName: 'materialType', message: `物料類型必須是 ${validTypes.join(' / ')} 之一` });
            }

            if (!row.unit || typeof row.unit !== 'string' || row.unit.trim() === '') {
                errors.push({ rowNo, fieldName: 'unit', message: '計量單位為必填欄位' });
            }

            if (row.leadTimeDays !== undefined && (typeof row.leadTimeDays !== 'number' || row.leadTimeDays < 0 || !Number.isInteger(row.leadTimeDays))) {
                errors.push({ rowNo, fieldName: 'leadTimeDays', message: '前置天數必須為大於或等於 0 的整數' });
            }

            if (row.minOrderQty !== undefined && (typeof row.minOrderQty !== 'number' || row.minOrderQty < 0 || !Number.isInteger(row.minOrderQty))) {
                errors.push({ rowNo, fieldName: 'minOrderQty', message: '最小採購量必須為大於或等於 0 的整數' });
            }
        });
    } else if (importType === 'BOM') {
        // 先載入資料庫中現有的所有物料料號，供 FK 檢查
        const existingMaterials = new Set(
            db.prepare('SELECT material_id FROM material_master WHERE is_active = 1')
              .all()
              .map((m: any) => m.material_id)
        );

        rows.forEach((row: any, idx: number) => {
            const rowNo = idx + 1;
            if (!row.bomId || typeof row.bomId !== 'string' || row.bomId.trim() === '') {
                errors.push({ rowNo, fieldName: 'bomId', message: 'BOM成品料號為必填欄位且不可為空' });
            } else if (row.bomId.length > 32) {
                errors.push({ rowNo, fieldName: 'bomId', message: 'BOM成品料號長度不可超過 32 個字元' });
            }

            if (!row.bomName || typeof row.bomName !== 'string' || row.bomName.trim() === '') {
                errors.push({ rowNo, fieldName: 'bomName', message: '成品名稱為必填欄位且不可為空' });
            }

            if (row.cycleTimeSec === undefined || typeof row.cycleTimeSec !== 'number' || row.cycleTimeSec <= 0 || !Number.isInteger(row.cycleTimeSec)) {
                errors.push({ rowNo, fieldName: 'cycleTimeSec', message: '單件生產時間（秒）必須為大於 0 的整數' });
            }

            if (row.safetyStockQty !== undefined && (typeof row.safetyStockQty !== 'number' || row.safetyStockQty < 0 || !Number.isInteger(row.safetyStockQty))) {
                errors.push({ rowNo, fieldName: 'safetyStockQty', message: '安全庫存量必須為大於或等於 0 的整數' });
            }

            if (row.minLotSize !== undefined && (typeof row.minLotSize !== 'number' || row.minLotSize <= 0 || !Number.isInteger(row.minLotSize))) {
                errors.push({ rowNo, fieldName: 'minLotSize', message: '最小生產批量必須為大於 0 的整數' });
            }

            if (!row.unit || typeof row.unit !== 'string' || row.unit.trim() === '') {
                errors.push({ rowNo, fieldName: 'unit', message: '成品計量單位為必填欄位' });
            }

            // 子件驗證
            if (row.componentMaterialId) {
                if (typeof row.componentMaterialId !== 'string' || row.componentMaterialId.trim() === '') {
                    errors.push({ rowNo, fieldName: 'componentMaterialId', message: '子件料號不可為空' });
                } else if (!existingMaterials.has(row.componentMaterialId)) {
                    // 若資料庫內無此物料，檢查本批次中是否包含此物料的導入？
                    // 為了簡化，在此處提示該子件物料必須先存在於物料主檔中
                    errors.push({ rowNo, fieldName: 'componentMaterialId', message: `子件料號 "${row.componentMaterialId}" 在物料主檔中不存在，請先導入物料主檔` });
                }

                if (row.qtyPerUnit === undefined || typeof row.qtyPerUnit !== 'number' || row.qtyPerUnit <= 0) {
                    errors.push({ rowNo, fieldName: 'qtyPerUnit', message: '子件用量必須為大於 0 的數字' });
                }

                if (!row.componentUnit || typeof row.componentUnit !== 'string' || row.componentUnit.trim() === '') {
                    errors.push({ rowNo, fieldName: 'componentUnit', message: '子件計量單位不可為空' });
                }

                if (row.level !== undefined && (typeof row.level !== 'number' || row.level <= 0 || !Number.isInteger(row.level))) {
                    errors.push({ rowNo, fieldName: 'level', message: 'BOM層級必須為大於 0 的整數' });
                }
            }
        });
    } else if (importType === 'SO') {
        const existingBoms = new Set(
            db.prepare('SELECT bom_id FROM bom_master WHERE is_active = 1')
              .all()
              .map((b: any) => b.bom_id)
        );

        rows.forEach((row: any, idx: number) => {
            const rowNo = idx + 1;
            if (!row.soId || typeof row.soId !== 'string' || row.soId.trim() === '') {
                errors.push({ rowNo, fieldName: 'soId', message: '訂單唯一識別碼 (soId) 為必填欄位且不可為空' });
            } else if (row.soId.length > 32) {
                errors.push({ rowNo, fieldName: 'soId', message: '訂單唯一識別碼長度不可超過 32 個字元' });
            }

            if (!row.customerId || typeof row.customerId !== 'string' || row.customerId.trim() === '') {
                errors.push({ rowNo, fieldName: 'customerId', message: '客戶 ID (customerId) 為必填欄位且不可為空' });
            } else if (row.customerId.length > 32) {
                errors.push({ rowNo, fieldName: 'customerId', message: '客戶 ID 長度不可超過 32 個字元' });
            }

            if (!row.customerName || typeof row.customerName !== 'string' || row.customerName.trim() === '') {
                errors.push({ rowNo, fieldName: 'customerName', message: '客戶名稱 (customerName) 為必填欄位且不可為空' });
            }

            const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
            if (!row.soDate || typeof row.soDate !== 'string' || !dateRegex.test(row.soDate)) {
                errors.push({ rowNo, fieldName: 'soDate', message: '訂單日期 (soDate) 為必填欄位，格式必須為 YYYY-MM-DD' });
            }

            if (row.lineNo === undefined || typeof row.lineNo !== 'number' || row.lineNo <= 0 || !Number.isInteger(row.lineNo)) {
                errors.push({ rowNo, fieldName: 'lineNo', message: '明細項次 (lineNo) 必須為大於 0 的整數' });
            }

            if (!row.bomId || typeof row.bomId !== 'string' || row.bomId.trim() === '') {
                errors.push({ rowNo, fieldName: 'bomId', message: '成品料號 (bomId) 為必填欄位' });
            } else if (!existingBoms.has(row.bomId)) {
                errors.push({ rowNo, fieldName: 'bomId', message: `成品料號 "${row.bomId}" 在 BOM 主檔中不存在，請先導入 BOM 主檔` });
            }

            if (row.requiredQty === undefined || typeof row.requiredQty !== 'number' || row.requiredQty <= 0 || !Number.isInteger(row.requiredQty)) {
                errors.push({ rowNo, fieldName: 'requiredQty', message: '需求數量 (requiredQty) 必須為大於 0 的整數' });
            }

            if (row.shippedQty !== undefined && (typeof row.shippedQty !== 'number' || row.shippedQty < 0 || !Number.isInteger(row.shippedQty))) {
                errors.push({ rowNo, fieldName: 'shippedQty', message: '已出貨數量 (shippedQty) 必須為大於或等於 0 的整數' });
            }

            if (!row.requiredShipDate || typeof row.requiredShipDate !== 'string' || !dateRegex.test(row.requiredShipDate)) {
                errors.push({ rowNo, fieldName: 'requiredShipDate', message: '最晚出貨日期 (requiredShipDate) 為必填欄位，格式必須為 YYYY-MM-DD' });
            }

            const timeRegex = /^\d{2}:\d{2}:\d{2}$/;
            if (row.requiredShipTime !== undefined && (typeof row.requiredShipTime !== 'string' || !timeRegex.test(row.requiredShipTime))) {
                errors.push({ rowNo, fieldName: 'requiredShipTime', message: '最晚出貨時間 (requiredShipTime) 格式必須為 HH:mm:ss' });
            }

            const validLineStatuses = ['PENDING', 'SCHEDULED', 'SHIPPED'];
            if (row.status !== undefined && !validLineStatuses.includes(row.status)) {
                errors.push({ rowNo, fieldName: 'status', message: `項次狀態必須是 ${validLineStatuses.join(' / ')} 之一` });
            }
        });
    } else if (importType === 'INVENTORY') {
        const existingMaterials = new Set(
            db.prepare('SELECT material_id FROM material_master WHERE is_active = 1')
              .all()
              .map((m: any) => m.material_id)
        );

        rows.forEach((row: any, idx: number) => {
            const rowNo = idx + 1;
            if (!row.materialId || typeof row.materialId !== 'string' || row.materialId.trim() === '') {
                errors.push({ rowNo, fieldName: 'materialId', message: '物料料號 (materialId) 為必填欄位且不可為空' });
            } else if (!existingMaterials.has(row.materialId)) {
                errors.push({ rowNo, fieldName: 'materialId', message: `物料料號 "${row.materialId}" 在物料主檔中不存在，請先導入物料主檔` });
            }

            if (row.warehouseId !== undefined && (typeof row.warehouseId !== 'string' || row.warehouseId.trim() === '')) {
                errors.push({ rowNo, fieldName: 'warehouseId', message: '倉庫 ID (warehouseId) 不可為空' });
            }

            if (row.onHandQty === undefined || typeof row.onHandQty !== 'number' || !Number.isInteger(row.onHandQty)) {
                errors.push({ rowNo, fieldName: 'onHandQty', message: '現有庫存量 (onHandQty) 必須為整數' });
            }

            if (row.reservedQty !== undefined && (typeof row.reservedQty !== 'number' || row.reservedQty < 0 || !Number.isInteger(row.reservedQty))) {
                errors.push({ rowNo, fieldName: 'reservedQty', message: '已分配量 (reservedQty) 必須為大於或等於 0 的整數' });
            }

            if (row.inTransitQty !== undefined && (typeof row.inTransitQty !== 'number' || row.inTransitQty < 0 || !Number.isInteger(row.inTransitQty))) {
                errors.push({ rowNo, fieldName: 'inTransitQty', message: '在途數量 (inTransitQty) 必須為大於或等於 0 的整數' });
            }

            const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
            if (!row.snapshotDate || typeof row.snapshotDate !== 'string' || !dateRegex.test(row.snapshotDate)) {
                errors.push({ rowNo, fieldName: 'snapshotDate', message: '快照日期 (snapshotDate) 為必填欄位，格式必須為 YYYY-MM-DD' });
            }
        });
    } else if (importType === 'RECEIPT') {
        const existingMaterials = new Set(
            db.prepare('SELECT material_id FROM material_master WHERE is_active = 1')
              .all()
              .map((m: any) => m.material_id)
        );

        rows.forEach((row: any, idx: number) => {
            const rowNo = idx + 1;
            if (!row.materialId || typeof row.materialId !== 'string' || row.materialId.trim() === '') {
                errors.push({ rowNo, fieldName: 'materialId', message: '物料料號 (materialId) 為必填欄位且不可為空' });
            } else if (!existingMaterials.has(row.materialId)) {
                errors.push({ rowNo, fieldName: 'materialId', message: `物料料號 "${row.materialId}" 在物料主檔中不存在，請先導入物料主檔` });
            }

            if (row.warehouseId !== undefined && (typeof row.warehouseId !== 'string' || row.warehouseId.trim() === '')) {
                errors.push({ rowNo, fieldName: 'warehouseId', message: '倉庫 ID (warehouseId) 不可為空' });
            }

            if (row.qty === undefined || typeof row.qty !== 'number' || row.qty <= 0 || !Number.isInteger(row.qty)) {
                errors.push({ rowNo, fieldName: 'qty', message: '預計入庫數量 (qty) 必須為大於 0 的整數' });
            }

            if (!row.expectedArrivalAt || typeof row.expectedArrivalAt !== 'string' || isNaN(Date.parse(row.expectedArrivalAt))) {
                errors.push({ rowNo, fieldName: 'expectedArrivalAt', message: '預計入庫時間 (expectedArrivalAt) 必須為有效的 ISO-8601 日期字串' });
            }

            const validSourceTypes = ['PO', 'WIP', 'MANUAL'];
            if (!row.sourceType || !validSourceTypes.includes(row.sourceType)) {
                errors.push({ rowNo, fieldName: 'sourceType', message: `來源類型 (sourceType) 必須是 ${validSourceTypes.join(' / ')} 之一` });
            }

            if (row.sourceRefId !== undefined && (typeof row.sourceRefId !== 'string' || row.sourceRefId.trim() === '')) {
                errors.push({ rowNo, fieldName: 'sourceRefId', message: '來源單號 (sourceRefId) 不可為空字串' });
            }

            const validStatuses = ['PLANNED', 'ARRIVED', 'CANCELLED'];
            if (row.status !== undefined && !validStatuses.includes(row.status)) {
                errors.push({ rowNo, fieldName: 'status', message: `入庫狀態 (status) 必須是 ${validStatuses.join(' / ')} 之一` });
            }
        });
    } else {
        // 其他暫未實作的類型 (LINE) 做基礎空值檢測
        rows.forEach((row: any, idx: number) => {
            const rowNo = idx + 1;
            if (Object.keys(row).length === 0) {
                errors.push({ rowNo, fieldName: 'row', message: '資料列不可為空' });
            }
        });
    }

    const totalRows = rows.length;
    const errorRows = new Set(errors.map(e => e.rowNo)).size;
    const validRows = totalRows - errorRows;

    try {
        // 寫入暫存 JSON 檔案
        fs.writeFileSync(filePath, JSON.stringify(rows, null, 2), 'utf8');

        // 寫入 import_batch
        db.prepare(`
            INSERT INTO import_batch (batch_id, import_type, file_name, file_path, status, total_rows, valid_rows, error_rows)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            batchId, 
            importType, 
            fileName || 'uploaded_json', 
            filePath, 
            errorRows > 0 ? 'FAILED' : 'VALIDATED', 
            totalRows, 
            validRows, 
            errorRows
        );

        // 寫入 import_validation_error
        if (errors.length > 0) {
            const insertError = db.prepare(`
                INSERT INTO import_validation_error (batch_id, row_no, field_name, message)
                VALUES (?, ?, ?, ?)
            `);
            const insertErrorsTx = db.transaction(() => {
                errors.forEach(err => {
                    insertError.run(batchId, err.rowNo, err.fieldName, err.message);
                });
            });
            insertErrorsTx();
        }

        res.json({
            batchId,
            totalRows,
            validRows,
            errorRows,
            errors
        });
    } catch (error: any) {
        console.error('Error in POST /api/imports/validate:', error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 2. GET /api/imports/:batchId/errors - 取得詳細驗證錯誤清單
router.get('/:batchId/errors', (req: Request, res: Response) => {
    const { batchId } = req.params;
    try {
        const errors = db.prepare('SELECT row_no as rowNo, field_name as fieldName, message FROM import_validation_error WHERE batch_id = ? ORDER BY row_no ASC').all(batchId);
        res.json(errors);
    } catch (error: any) {
        console.error(`Error in GET /api/imports/${batchId}/errors:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 3. POST /api/imports/:batchId/confirm - 確認匯入，將資料 Upsert 至正式表
router.post('/:batchId/confirm', (req: Request, res: Response) => {
    const { batchId } = req.params;
    try {
        const batch = db.prepare('SELECT * FROM import_batch WHERE batch_id = ?').get(batchId) as any;
        if (!batch) {
            res.status(404).json({ message: `Import batch "${batchId}" not found` });
            return;
        }

        if (batch.status === 'IMPORTED') {
            res.status(400).json({ message: 'This batch has already been imported' });
            return;
        }
        if (batch.status === 'CANCELLED') {
            res.status(400).json({ message: 'This batch has been cancelled' });
            return;
        }

        if (!batch.file_path || !fs.existsSync(batch.file_path)) {
            res.status(400).json({ message: 'Temporary import data file not found' });
            return;
        }

        const rawData = fs.readFileSync(batch.file_path, 'utf8');
        const rows = JSON.parse(rawData);

        let importedCount = 0;

        const importTx = db.transaction(() => {
            if (batch.import_type === 'MATERIAL') {
                const upsertMaterial = db.prepare(`
                    INSERT INTO material_master (material_id, material_name, material_type, unit, lead_time_days, min_order_qty, description, is_active)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
                    ON CONFLICT(material_id) DO UPDATE SET
                        material_name = excluded.material_name,
                        material_type = excluded.material_type,
                        unit = excluded.unit,
                        lead_time_days = excluded.lead_time_days,
                        min_order_qty = excluded.min_order_qty,
                        description = excluded.description,
                        is_active = 1,
                        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                `);

                rows.forEach((row: any) => {
                    upsertMaterial.run(
                        row.materialId,
                        row.materialName,
                        row.materialType,
                        row.unit,
                        row.leadTimeDays || 0,
                        row.minOrderQty || 0,
                        row.description || null
                    );
                });
                importedCount = rows.length;

            } else if (batch.import_type === 'BOM') {
                const upsertBom = db.prepare(`
                    INSERT INTO bom_master (bom_id, bom_name, description, safety_stock_qty, min_lot_size, cycle_time_sec, unit, is_active)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
                    ON CONFLICT(bom_id) DO UPDATE SET
                        bom_name = excluded.bom_name,
                        description = excluded.description,
                        safety_stock_qty = excluded.safety_stock_qty,
                        min_lot_size = excluded.min_lot_size,
                        cycle_time_sec = excluded.cycle_time_sec,
                        unit = excluded.unit,
                        is_active = 1,
                        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                `);

                const insertComponent = db.prepare(`
                    INSERT INTO bom_component (bom_id, component_material_id, qty_per_unit, unit, level, is_active)
                    VALUES (?, ?, ?, ?, ?, 1)
                `);

                // 收集所有本批次的 bomIds，用以清理舊有子件
                const uniqueBomIds = Array.from(new Set(rows.map((r: any) => r.bomId))) as string[];
                uniqueBomIds.forEach(bomId => {
                    db.prepare('DELETE FROM bom_component WHERE bom_id = ?').run(bomId);
                });

                // 一邊 Upsert Master，一邊 Insert Components
                const upsertedBoms = new Set<string>();
                rows.forEach((row: any) => {
                    if (!upsertedBoms.has(row.bomId)) {
                        upsertBom.run(
                            row.bomId,
                            row.bomName,
                            row.description || null,
                            row.safetyStockQty || 0,
                            row.minLotSize || 50,
                            row.cycleTimeSec,
                            row.unit
                        );
                        upsertedBoms.add(row.bomId);
                    }

                    if (row.componentMaterialId) {
                        insertComponent.run(
                            row.bomId,
                            row.componentMaterialId,
                            row.qtyPerUnit,
                            row.componentUnit || row.unit,
                            row.level || 1
                        );
                    }
                });

                importedCount = upsertedBoms.size;
            } else if (batch.import_type === 'SO') {
                const upsertSoHeader = db.prepare(`
                    INSERT INTO so_header (so_id, customer_id, customer_name, so_date, status, note)
                    VALUES (?, ?, ?, ?, 'OPEN', ?)
                    ON CONFLICT(so_id) DO UPDATE SET
                        customer_id = excluded.customer_id,
                        customer_name = excluded.customer_name,
                        so_date = excluded.so_date,
                        note = excluded.note,
                        status = 'OPEN',
                        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                `);

                const insertSoLine = db.prepare(`
                    INSERT INTO so_line_item (so_id, line_no, bom_id, required_qty, shipped_qty, required_ship_date, required_ship_time, deadline_at, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `);

                // 收集所有本批次的 soIds，用以清理舊有訂單明細
                const uniqueSoIds = Array.from(new Set(rows.map((r: any) => r.soId))) as string[];
                uniqueSoIds.forEach(soId => {
                    db.prepare('DELETE FROM so_line_item WHERE so_id = ?').run(soId);
                });

                // 一邊 Upsert Header，一邊 Insert Lines
                const upsertedSos = new Set<string>();
                rows.forEach((row: any) => {
                    if (!upsertedSos.has(row.soId)) {
                        upsertSoHeader.run(
                            row.soId,
                            row.customerId,
                            row.customerName,
                            row.soDate,
                            row.note || null
                        );
                        upsertedSos.add(row.soId);
                    }

                    const finalTime = row.requiredShipTime || '23:59:59';
                    const deadlineAt = `${row.requiredShipDate}T${finalTime}.000Z`;

                    insertSoLine.run(
                        row.soId,
                        row.lineNo,
                        row.bomId,
                        row.requiredQty,
                        row.shippedQty || 0,
                        row.requiredShipDate,
                        finalTime,
                        deadlineAt,
                        row.status || 'PENDING'
                    );
                });

                importedCount = upsertedSos.size;
            } else if (batch.import_type === 'INVENTORY') {
                const insertInv = db.prepare('INSERT INTO inventory (material_id, warehouse_id, on_hand_qty, reserved_qty, in_transit_qty, snapshot_date) VALUES (?, ?, ?, ?, ?, ?)');
                const uniqueDates = Array.from(new Set(rows.map((r: any) => r.snapshotDate))) as string[];
                uniqueDates.forEach(date => {
                    db.prepare('DELETE FROM inventory WHERE snapshot_date = ?').run(date);
                });
                rows.forEach((row: any) => {
                    insertInv.run(
                        row.materialId,
                        row.warehouseId || 'DEFAULT',
                        row.onHandQty,
                        row.reservedQty || 0,
                        row.inTransitQty || 0,
                        row.snapshotDate
                    );
                });
                importedCount = rows.length;
            } else if (batch.import_type === 'RECEIPT') {
                const checkExisting = db.prepare('SELECT id FROM material_receipt_plan WHERE source_ref_id = ? AND material_id = ?');
                const updateReceipt = db.prepare('UPDATE material_receipt_plan SET warehouse_id = ?, qty = ?, expected_arrival_at = ?, source_type = ?, status = ?, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\') WHERE id = ?');
                const insertReceipt = db.prepare('INSERT INTO material_receipt_plan (material_id, warehouse_id, qty, expected_arrival_at, source_type, source_ref_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)');
                rows.forEach((row: any) => {
                    const warehouse = row.warehouseId || 'DEFAULT';
                    const status = row.status || 'PLANNED';
                    let existingRecord: any = null;
                    if (row.sourceRefId) {
                        existingRecord = checkExisting.get(row.sourceRefId, row.materialId);
                    }
                    if (existingRecord) {
                        updateReceipt.run(warehouse, row.qty, row.expectedArrivalAt, row.sourceType, status, existingRecord.id);
                    } else {
                        insertReceipt.run(row.materialId, warehouse, row.qty, row.expectedArrivalAt, row.sourceType, row.sourceRefId || null, status);
                    }
                });
                importedCount = rows.length;
            }
            
            // 更新狀態為 IMPORTED
            db.prepare(`
                UPDATE import_batch 
                SET status = 'IMPORTED' 
                WHERE batch_id = ?
            `).run(batchId);
        });

        importTx();

        // 刪除暫存 JSON 檔案
        if (fs.existsSync(batch.file_path)) {
            fs.unlinkSync(batch.file_path);
        }

        res.json({ imported: importedCount });
    } catch (error: any) {
        console.error(`Error in POST /api/imports/${batchId}/confirm:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// 4. DELETE /api/imports/:batchId - 取消批次，清理暫存
router.delete('/:batchId', (req: Request, res: Response) => {
    const { batchId } = req.params;
    try {
        const batch = db.prepare('SELECT * FROM import_batch WHERE batch_id = ?').get(batchId) as any;
        if (!batch) {
            res.status(404).json({ message: `Import batch "${batchId}" not found` });
            return;
        }

        db.prepare(`
            UPDATE import_batch 
            SET status = 'CANCELLED' 
            WHERE batch_id = ?
        `).run(batchId);

        // 刪除該批次的所有驗證錯誤
        db.prepare('DELETE FROM import_validation_error WHERE batch_id = ?').run(batchId);

        // 刪除暫存檔
        if (batch.file_path && fs.existsSync(batch.file_path)) {
            fs.unlinkSync(batch.file_path);
        }

        res.status(204).send();
    } catch (error: any) {
        console.error(`Error in DELETE /api/imports/${batchId}:`, error);
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

export default router;
