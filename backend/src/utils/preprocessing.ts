import { db } from '../db';

interface NetRequirement {
    bomId: string;
    bomName: string;
    totalRequiredQty: number;
    onHandQty: number;
    inTransitQty: number;
    netQty: number;
}

/**
 * 1. 實作淨需求計算 (Net Qty)
 * 淨需求 = 訂單總需求量 - 當前現有庫存 - 預計到貨量
 */
export function calculateNetRequirements(): NetRequirement[] {
    // 取得所有 OPEN 訂單的成品需求
    const demandRows = db.prepare(`
        SELECT li.bom_id, b.bom_name, SUM(li.required_qty) as total_required
        FROM so_line_item li
        JOIN so_header h ON li.so_id = h.so_id
        JOIN bom_master b ON li.bom_id = b.bom_id
        WHERE h.status = 'OPEN' AND li.status != 'SHIPPED'
        GROUP BY li.bom_id
    `).all() as any[];

    // 取得最新庫存快照
    const latestSnapshot = db.prepare('SELECT snapshot_date FROM inventory ORDER BY snapshot_date DESC LIMIT 1').get() as any;
    const snapshotDate = latestSnapshot ? latestSnapshot.snapshot_date : null;

    const result: NetRequirement[] = [];

    for (const demand of demandRows) {
        const bomId = demand.bom_id;
        const totalRequiredQty = demand.total_required;

        // 當前現有量 (從 inventory 取得，若無則為 0)
        let onHandQty = 0;
        if (snapshotDate) {
            const inv = db.prepare('SELECT on_hand_qty FROM inventory WHERE material_id = ? AND snapshot_date = ?').get(bomId, snapshotDate) as any;
            if (inv) {
                onHandQty = inv.on_hand_qty;
            }
        }

        // 預計到貨量 (從 material_receipt_plan 取得 PLANNED 且未到貨的數量)
        const receipt = db.prepare(`
            SELECT SUM(qty) as total_receipt 
            FROM material_receipt_plan 
            WHERE material_id = ? AND status = 'PLANNED'
        `).get(bomId) as any;
        const inTransitQty = receipt && receipt.total_receipt ? receipt.total_receipt : 0;

        // 淨需求 = 總需求 - 現有量 - 在途到貨量
        const netQty = Math.max(0, totalRequiredQty - onHandQty - inTransitQty);

        result.push({
            bomId,
            bomName: demand.bom_name,
            totalRequiredQty,
            onHandQty,
            inTransitQty,
            netQty
        });
    }

    return result;
}

interface ProjectedStockFlow {
    materialId: string;
    timestamp: string; // ISO-8601
    type: 'SNAPSHOT' | 'RECEIPT' | 'CONSUMPTION';
    changeQty: number;
    projectedOnHand: number;
}

/**
 * 2. 實作時序庫存分配 (Projected On Hand) 及缺料評估
 * 根據時間序列計算特定物料在各時間點的預估庫存水位。
 */
export function calculateProjectedOnHand(materialId: string, startDate: string, endDate: string): ProjectedStockFlow[] {
    const flows: ProjectedStockFlow[] = [];

    // 取得最新庫存快照作為初始水位
    const latestSnapshot = db.prepare('SELECT snapshot_date FROM inventory ORDER BY snapshot_date DESC LIMIT 1').get() as any;
    const snapshotDate = latestSnapshot ? latestSnapshot.snapshot_date : null;

    let currentStock = 0;
    if (snapshotDate) {
        const inv = db.prepare('SELECT on_hand_qty FROM inventory WHERE material_id = ? AND snapshot_date = ?').get(materialId, snapshotDate) as any;
        if (inv) {
            currentStock = inv.on_hand_qty;
        }
    }

    // 初始快照點
    flows.push({
        materialId,
        timestamp: snapshotDate ? `${snapshotDate}T00:00:00.000Z` : new Date().toISOString(),
        type: 'SNAPSHOT',
        changeQty: currentStock,
        projectedOnHand: currentStock
    });

    // 取得時間區間內的所有預計入庫時序
    const receipts = db.prepare(`
        SELECT qty, expected_arrival_at 
        FROM material_receipt_plan 
        WHERE material_id = ? AND status = 'PLANNED' 
          AND expected_arrival_at BETWEEN ? AND ?
        ORDER BY expected_arrival_at ASC
    `).all(materialId, startDate, endDate) as any[];

    receipts.forEach(r => {
        currentStock += r.qty;
        flows.push({
            materialId,
            timestamp: r.expected_arrival_at,
            type: 'RECEIPT',
            changeQty: r.qty,
            projectedOnHand: currentStock
        });
    });

    return flows;
}

interface WorkOrderStartDeadline {
    soId: string;
    lineNo: number;
    bomId: string;
    requiredQty: number;
    deadlineAt: string; // ISO-8601
    cycleTimeSec: number;
    productionDurationMin: number;
    latestStartAt: string; // ISO-8601，deadline - productionDuration - setupTime
}

/**
 * 3. 計算工單的 deadlineAt 分鐘基準與最遲開工時間
 */
export function calculateWorkOrderStartDeadlines(): WorkOrderStartDeadline[] {
    // 取得所有 OPEN 訂單明細與成品 BOM 的生產屬性
    const items = db.prepare(`
        SELECT li.so_id, li.line_no, li.bom_id, li.required_qty, li.deadline_at, b.cycle_time_sec
        FROM so_line_item li
        JOIN so_header h ON li.so_id = h.so_id
        JOIN bom_master b ON li.bom_id = b.bom_id
        WHERE h.status = 'OPEN' AND li.status != 'SHIPPED'
    `).all() as any[];

    const defaultSetupTimeMin = 30; // 預設換線時間 30 分鐘

    return items.map(item => {
        const requiredQty = item.required_qty;
        const cycleTimeSec = item.cycle_time_sec;
        const deadlineAt = item.deadline_at; // YYYY-MM-DDTHH:mm:ss.sssZ

        // 生產總時間 (分鐘)
        const productionDurationMin = Math.ceil((requiredQty * cycleTimeSec) / 60);

        // 最遲開工時間 = 交期 - 生產時間 - 換線準備時間
        const deadlineMs = new Date(deadlineAt).getTime();
        const setupMs = defaultSetupTimeMin * 60 * 1000;
        const prodMs = productionDurationMin * 60 * 1000;
        const latestStartMs = deadlineMs - prodMs - setupMs;

        const latestStartAt = new Date(latestStartMs).toISOString();

        return {
            soId: item.so_id,
            lineNo: item.line_no,
            bomId: item.bom_id,
            requiredQty,
            deadlineAt,
            cycleTimeSec,
            productionDurationMin,
            latestStartAt
        };
    });
}
