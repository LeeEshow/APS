-- 啟用 SQLite 外鍵約束 (在每次資料庫連線時均需執行，此處僅作為說明，實體程式中會調用 PRAGMA)
PRAGMA foreign_keys = ON;

-- 1. 物料主檔 Table
CREATE TABLE IF NOT EXISTS material_master (
    material_id TEXT PRIMARY KEY,
    material_name TEXT NOT NULL,
    material_type TEXT CHECK(material_type IN ('RAW', 'WIP', 'FINISH')) NOT NULL,
    unit TEXT NOT NULL,
    lead_time_days INTEGER NOT NULL DEFAULT 0,
    min_order_qty INTEGER NOT NULL DEFAULT 0,
    description TEXT,
    is_active INTEGER NOT NULL DEFAULT 1, -- 1=啟用, 0=停用
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 2. BOM 主檔 Table
CREATE TABLE IF NOT EXISTS bom_master (
    bom_id TEXT PRIMARY KEY,
    bom_name TEXT NOT NULL,
    description TEXT,
    safety_stock_qty INTEGER NOT NULL DEFAULT 0,
    min_lot_size INTEGER NOT NULL DEFAULT 50,
    cycle_time_sec INTEGER NOT NULL,
    unit TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1, -- 1=啟用, 0=停用
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 3. BOM 子件清單 Table
CREATE TABLE IF NOT EXISTS bom_component (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bom_id TEXT NOT NULL,
    component_material_id TEXT NOT NULL,
    qty_per_unit REAL NOT NULL,
    unit TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (bom_id) REFERENCES bom_master(bom_id) ON DELETE CASCADE,
    FOREIGN KEY (component_material_id) REFERENCES material_master(material_id)
);

-- 4. 庫存快照 Table
CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_id TEXT NOT NULL,
    warehouse_id TEXT NOT NULL DEFAULT 'DEFAULT',
    on_hand_qty INTEGER NOT NULL DEFAULT 0,
    reserved_qty INTEGER NOT NULL DEFAULT 0,
    in_transit_qty INTEGER NOT NULL DEFAULT 0,
    snapshot_date TEXT NOT NULL, -- YYYY-MM-DD
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (material_id) REFERENCES material_master(material_id)
);

-- 5. 預計入庫時序清單 Table
CREATE TABLE IF NOT EXISTS material_receipt_plan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_id TEXT NOT NULL,
    warehouse_id TEXT NOT NULL DEFAULT 'DEFAULT',
    qty INTEGER NOT NULL,
    expected_arrival_at TEXT NOT NULL, -- ISO-8601 string
    source_type TEXT CHECK(source_type IN ('PO', 'WIP', 'MANUAL')) NOT NULL,
    source_ref_id TEXT,
    status TEXT CHECK(status IN ('PLANNED', 'ARRIVED', 'CANCELLED')) NOT NULL DEFAULT 'PLANNED',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (material_id) REFERENCES material_master(material_id)
);

-- 6. 訂單主檔 Table
CREATE TABLE IF NOT EXISTS so_header (
    so_id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    so_date TEXT NOT NULL, -- YYYY-MM-DD
    status TEXT CHECK(status IN ('OPEN', 'PARTIAL', 'CLOSED', 'CANCELLED')) NOT NULL DEFAULT 'OPEN',
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 7. 訂單明細檔 Table
CREATE TABLE IF NOT EXISTS so_line_item (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    so_id TEXT NOT NULL,
    line_no INTEGER NOT NULL,
    bom_id TEXT NOT NULL,
    required_qty INTEGER NOT NULL,
    shipped_qty INTEGER NOT NULL DEFAULT 0,
    required_ship_date TEXT NOT NULL, -- YYYY-MM-DD
    required_ship_time TEXT NOT NULL DEFAULT '23:59:59', -- HH:mm:ss
    deadline_at TEXT NOT NULL, -- 最晚交期 ISO-8601 (YYYY-MM-DDTHH:mm:ss.sssZ)
    status TEXT CHECK(status IN ('PENDING', 'SCHEDULED', 'SHIPPED')) NOT NULL DEFAULT 'PENDING',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE(so_id, line_no),
    FOREIGN KEY (so_id) REFERENCES so_header(so_id) ON DELETE CASCADE,
    FOREIGN KEY (bom_id) REFERENCES bom_master(bom_id)
);

-- 8. 產線基本設定 Table
CREATE TABLE IF NOT EXISTS production_line (
    line_id TEXT PRIMARY KEY,
    line_name TEXT NOT NULL,
    line_type TEXT NOT NULL,
    display_color TEXT NOT NULL DEFAULT '#5c7c99', -- 前端週曆顯示顏色 (Hex 格式)
    daily_available_hours REAL NOT NULL DEFAULT 24.00,
    setup_time_min INTEGER NOT NULL DEFAULT 30,
    min_lot_size INTEGER NOT NULL DEFAULT 10,
    flexibility_pct REAL NOT NULL DEFAULT 10.00,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 9. 產線固定保養時段 Table
CREATE TABLE IF NOT EXISTS production_line_maintenance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    line_id TEXT NOT NULL,
    maintenance_type TEXT CHECK(maintenance_type IN ('PERIODIC', 'ONE_TIME')) NOT NULL,
    recurrence TEXT CHECK(recurrence IN ('DAILY', 'WEEKLY', 'MONTHLY', 'NONE')) NOT NULL,
    day_of_week INTEGER, -- 0=週日, 1=週一...
    start_time TEXT NOT NULL, -- HH:mm:ss
    duration_min INTEGER NOT NULL,
    effective_date TEXT NOT NULL, -- YYYY-MM-DD
    expiry_date TEXT, -- YYYY-MM-DD, nullable
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (line_id) REFERENCES production_line(line_id) ON DELETE CASCADE
);

-- 10. 檔案匯入歷史紀錄 Table
CREATE TABLE IF NOT EXISTS import_batch (
    batch_id TEXT PRIMARY KEY,
    import_type TEXT CHECK(import_type IN ('BOM', 'MATERIAL', 'INVENTORY', 'RECEIPT', 'SO', 'LINE')) NOT NULL,
    file_name TEXT NOT NULL,
    file_path TEXT,
    status TEXT CHECK(status IN ('UPLOADED', 'VALIDATING', 'VALIDATED', 'IMPORTED', 'FAILED', 'CANCELLED')) NOT NULL DEFAULT 'UPLOADED',
    total_rows INTEGER NOT NULL DEFAULT 0,
    valid_rows INTEGER NOT NULL DEFAULT 0,
    error_rows INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 11. 匯入驗證錯誤明細 Table
CREATE TABLE IF NOT EXISTS import_validation_error (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id TEXT NOT NULL,
    row_no INTEGER NOT NULL,
    field_name TEXT NOT NULL,
    message TEXT NOT NULL,
    FOREIGN KEY (batch_id) REFERENCES import_batch(batch_id) ON DELETE CASCADE
);

-- 12. 排程計畫版本 Table
CREATE TABLE IF NOT EXISTS schedule_plan (
    plan_id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT CHECK(status IN ('DRAFT', 'CONFIRMED', 'CANCELLED', 'SUPERSEDED')) NOT NULL DEFAULT 'DRAFT',
    is_what_if INTEGER NOT NULL DEFAULT 0, -- 1=是, 0=否
    generated_at TEXT NOT NULL, -- ISO-8601
    confirmed_at TEXT, -- ISO-8601
    confirmed_by TEXT,
    execution_log TEXT, -- 三階段計算日誌 (JSON 格式)
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);


-- 13. 排程工單鎖定 Table
CREATE TABLE IF NOT EXISTS schedule_work_order_lock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id TEXT NOT NULL,
    wo_id TEXT NOT NULL,
    is_locked INTEGER NOT NULL DEFAULT 1, -- 1=鎖定, 0=解鎖
    locked_reason TEXT,
    lock_until TEXT, -- ISO-8601
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE(plan_id, wo_id),
    FOREIGN KEY (plan_id) REFERENCES schedule_plan(plan_id) ON DELETE CASCADE
);

-- 14. 手動 Block 持久化 Table
CREATE TABLE IF NOT EXISTS manual_block (
    block_id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL,
    line_id TEXT NOT NULL,
    block_type TEXT CHECK(block_type IN ('PRODUCTION', 'MAINTENANCE', 'TRAINING', 'DOWNTIME', 'SETUP', 'CUSTOM')) NOT NULL,
    bom_id TEXT, -- type = PRODUCTION 時必填
    qty INTEGER, -- type = PRODUCTION 時必填
    start_at TEXT NOT NULL, -- ISO-8601
    end_at TEXT NOT NULL, -- ISO-8601
    title TEXT NOT NULL,
    note TEXT,
    is_locked INTEGER NOT NULL DEFAULT 1,
    locked_reason TEXT,
    locked_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    lock_until TEXT, -- ISO-8601
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (plan_id) REFERENCES schedule_plan(plan_id) ON DELETE CASCADE,
    FOREIGN KEY (line_id) REFERENCES production_line(line_id) ON DELETE CASCADE,
    FOREIGN KEY (bom_id) REFERENCES bom_master(bom_id)
);
