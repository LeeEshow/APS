# 排程系統資料庫 Schema 與 DTO 規格書 (TypeScript 版)

**狀態：** Draft  
**最後更新：** 2026-06-27  
**基準文件：** 對齊 [Requirement.md](Requirement.md) v1.4 與 [Frontend-Tasks.md](Frontend-Tasks.md)

## 1. 文件目的

本文件整合了排程系統所有的**資料庫實體 Table Schema** 與**前端/後端資料傳輸對象 (DTO)** 的定義，作為本地 SQLite 資料庫建表與前後端對接的唯一合約來源 (Single Source of Truth)。

---

## 2. 基礎資料與 DTO 定義

### 2.0 單人使用設計 (Single User Scope)

本系統為單人使用系統，不進行多租戶公司資料隔離（無 `company_id`、`created_by`、`updated_by` 等欄位），資料均為全域共享。

#### 共通資料表欄位規則
所有資料表均排除租戶與使用者資訊，僅保留基本的審計時間戳記：
```text
created_at    // 建立時間 (DATETIME, 預設 NOW())
updated_at    // 最後更新時間 (DATETIME, 預設 NOW() 且 ON UPDATE NOW())
```

唯一鍵限制直接以業務主鍵為準：
```text
bom_master:       UNIQUE(bom_id)
material_master:  UNIQUE(material_id)
so_header:        UNIQUE(so_id)
production_line:  UNIQUE(line_id)
```

#### 2.0.2 SQLite 資料型別映射規範
由於 SQLite 不具備部分傳統資料庫的原生型別，實作本機資料庫建表時需遵循以下映射準則：

| 欄位型別 (Schema) | SQLite 實際型別 | 寫入與儲存格式規範 |
|---|---|---|
| `BIGINT` / `INT` / `TINYINT` | `INTEGER` | 整數。布林值（如 `is_active`, `is_locked`）以 `1` (true) 或 `0` (false) 儲存。 |
| `DECIMAL(p,s)` / `REAL` | `REAL` | 浮點數（如 `daily_available_hours`, `qty_per_unit`）。 |
| `VARCHAR(n)` / `TEXT` / `ENUM` | `TEXT` | 字串。ENUM 項目在寫入前由後端進行值驗證。 |
| `DATE` | `TEXT` | 字串，格式固定為 `YYYY-MM-DD`（例如：`2026-06-27`）。 |
| `TIME` | `TEXT` | 字串，格式固定為 `HH:mm:ss`（例如：`23:59:59`）。 |
| `DATETIME` | `TEXT` | 字串，格式固定為 ISO-8601 `YYYY-MM-DDTHH:mm:ss.sssZ`（例如：`2026-06-27T13:00:00.000Z`）。 |

---

### 2.1 BOM (Bill of Materials)

#### 2.1.1 BOM 主檔 — `bom_master`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| bom_id | VARCHAR(32) | BOM 唯一識別碼（成品料號） | PK |
| bom_name | VARCHAR(128) | 成品名稱 | |
| description | VARCHAR(256) | 規格描述 | |
| safety_stock_qty | INT UNSIGNED | 安全庫存量 | 預設 0 |
| min_lot_size | INT UNSIGNED | 最小生產批量 | 預設 50 |
| cycle_time_sec | INT UNSIGNED | 單件生產時間（秒） | 用於排程工時計算 |
| unit | VARCHAR(16) | 計量單位 | PCS / SET / EA |
| is_active | TINYINT(1) | 是否啟用 | 1=啟用，0=停用（軟刪除） |

#### 2.1.2 BOM 子件清單 — `bom_component`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| id | BIGINT | PK Auto Increment | PK |
| bom_id | VARCHAR(32) | 父件 BOM ID | FK → bom_master |
| component_material_id | VARCHAR(32) | 子件料號 | FK → material_master |
| qty_per_unit | DECIMAL(12,4) | 每個成品用量 | |
| unit | VARCHAR(16) | 子件計量單位 | |
| level | TINYINT | BOM 層級（1=直接子件） | |
| is_active | TINYINT(1) | 是否啟用 | 1 |

#### 2.1.3 TypeScript DTO
```typescript
export interface BomMasterDto {
    bomId: string;
    bomName: string;
    description?: string;
    safetyStockQty: number; // 預設 0
    minLotSize: number;     // 預設 50
    cycleTimeSec: number;
    unit: string;           // PCS / SET / EA
    isActive: boolean;
    components: BomComponentDto[];
}

export interface BomComponentDto {
    componentMaterialId: string;
    qtyPerUnit: number;
    unit: string;
    level: number;          // BOM 層級 (1 = 直接子件)
}
```

---

### 2.2 物料主檔 (Material Master)

#### 2.2.1 物料資料表 — `material_master`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| material_id | VARCHAR(32) | 料號 | PK |
| material_name | VARCHAR(128) | 物料名稱 | |
| material_type | ENUM | RAW / WIP / FINISH | 原物料/在製品/成品 |
| unit | VARCHAR(16) | 計量單位 | |
| lead_time_days | INT | 採購前置天數 | |
| min_order_qty | INT UNSIGNED | 最小採購量 | |
| description | VARCHAR(256) | 規格描述 | |
| is_active | TINYINT(1) | 是否啟用 | 1 |

#### 2.2.2 TypeScript DTO
```typescript
export interface MaterialMasterDto {
    materialId: string;
    materialName: string;
    materialType: 'RAW' | 'WIP' | 'FINISH';
    unit: string;
    leadTimeDays: number;
    minOrderQty: number;
    description?: string;
}
```

---

### 2.3 庫存與到貨 (Inventory & Receipt)

#### 2.3.1 庫存快照 — `inventory`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| id | BIGINT | PK | Auto Increment |
| material_id | VARCHAR(32) | 物料料號 | FK → material_master |
| warehouse_id | VARCHAR(32) | 倉庫 ID | 預設 'DEFAULT' |
| on_hand_qty | INT | 現有庫存量 | 可為負數（代表短期缺料賒欠） |
| reserved_qty | INT | 已分配量 | 保留給已在製工單的量 |
| in_transit_qty | INT | 在途數量 | 已下採購單但尚未入庫 |
| snapshot_date | DATE | 快照日期 | YYYY-MM-DD |

#### 2.3.2 預計入庫時序清單 — `material_receipt_plan`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| id | BIGINT | PK | Auto Increment |
| material_id | VARCHAR(32) | 物料料號 | FK → material_master |
| warehouse_id | VARCHAR(32) | 倉庫 ID | 預設 'DEFAULT' |
| qty | INT UNSIGNED | 預計入庫數量 | |
| expected_arrival_at | DATETIME | 預計入庫時間 | 用於時序庫存可用性檢查 |
| source_type | ENUM | PO / WIP / MANUAL | 採購在途 / 前製程在製 / 手動登錄 |
| source_ref_id | VARCHAR(64) | 來源單號 | 採購單號或前製程工單號 |
| status | ENUM | PLANNED / ARRIVED / CANCELLED | 預計 / 已入庫 / 已取消 |

#### 2.3.3 TypeScript DTO
```typescript
export interface InventoryDto {
    materialId: string;
    materialName: string;
    warehouseId: string;    // 預設 'DEFAULT'
    onHandQty: number;
    reservedQty: number;    // 已預留量
    inTransitQty: number;   // 總在途量
    availableQty: number;   // 計算屬性: onHandQty - reservedQty
    snapshotDate: string;   // YYYY-MM-DD
}

export interface MaterialReceiptPlanDto {
    materialId: string;
    warehouseId: string;
    qty: number;
    expectedArrivalAt: string; // ISO-8601 時間字串 (排程引擎依此做時序庫存)
    sourceType: 'PO' | 'WIP' | 'MANUAL';
    sourceRefId?: string;      // 來源單號
    status: 'PLANNED' | 'ARRIVED' | 'CANCELLED';
}
```

---

### 2.4 客戶出貨需求 (Sales Order)

#### 2.4.1 訂單主檔 — `so_header`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| so_id | VARCHAR(32) | 訂單單號 | PK |
| customer_id | VARCHAR(32) | 客戶代碼 | |
| customer_name | VARCHAR(128) | 客戶名稱 | |
| so_date | DATE | 訂單日期 | YYYY-MM-DD |
| status | ENUM | OPEN / PARTIAL / CLOSED / CANCELLED | |
| note | VARCHAR(256) | 備註 | |

#### 2.4.2 訂單明細檔 — `so_line_item`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| id | BIGINT | PK | Auto Increment |
| so_id | VARCHAR(32) | 訂單單號 | FK → so_header |
| line_no | INT | 項次 | |
| bom_id | VARCHAR(32) | 出貨成品料號 | FK → bom_master |
| required_qty | INT UNSIGNED | 需求數量 | |
| shipped_qty | INT UNSIGNED | 已出貨數量 | 預設 0 |
| required_ship_date | DATE | 最晚出貨日期 | YYYY-MM-DD |
| required_ship_time | TIME | 最晚出貨時間 | 預設 23:59:59 |
| status | ENUM | PENDING / SCHEDULED / SHIPPED | 待排程 / 已排程 / 已出貨 |

#### 2.4.3 TypeScript DTO
```typescript
export interface SoHeaderDto {
    soId: string;
    customerId: string;
    customerName: string;
    soDate: string;         // YYYY-MM-DD
    status: 'OPEN' | 'PARTIAL' | 'CLOSED' | 'CANCELLED';
    note?: string;
    lineItems: SoLineItemDto[];
}

export interface SoLineItemDto {
    lineNo: number;
    bomId: string;
    bomName: string;
    requiredQty: number;
    shippedQty: number;
    requiredShipDate: string; // YYYY-MM-DD
    requiredShipTime: string; // HH:mm:ss (預設 23:59:59)
    deadlineAt: string;       // ISO-8601，由 date + time 組合，排程引擎內部使用
    status: 'PENDING' | 'SCHEDULED' | 'SHIPPED';
}
```

---

### 2.5 排程基礎設定 (產線與保養)

#### 2.5.1 產線基本設定 — `production_line`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| line_id | VARCHAR(32) | 產線唯一 ID | PK |
| line_name | VARCHAR(128) | 產線名稱 | |
| line_type | VARCHAR(32) | 產線類型 | 例如：SMT_A, ASSEMBLY |
| display_color | VARCHAR(16) | 前端週曆顯示顏色 | Hex 格式，例如 `#5c7c99`，由使用者新增/編輯產線時指定 |
| daily_available_hours | DECIMAL(4,2) | 每日可用工時 | 預設 24.00 |
| setup_time_min | INT UNSIGNED | 換線時間（分鐘） | 預設 30 |
| min_lot_size | INT UNSIGNED | 最小生產批量限制 | 預設 10 |
| flexibility_pct | DECIMAL(5,2) | 產能彈性範圍 % | 預設 10.00 (即 ±10%) |
| is_active | TINYINT(1) | 是否啟用 | 1 |

#### 2.5.2 產線固定保養時段 — `production_line_maintenance`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| id | BIGINT | PK | Auto Increment |
| line_id | VARCHAR(32) | 產線 ID | FK → production_line |
| maintenance_type | ENUM | PERIODIC / ONE_TIME | 固定週期保養 / 單次保養 |
| recurrence | ENUM | DAILY / WEEKLY / MONTHLY / NONE | |
| day_of_week | TINYINT | 星期幾保養 | 0=日, 1=一... |
| start_time | TIME | 保養開始時間 | HH:mm:ss |
| duration_min | INT UNSIGNED | 保養持續分鐘數 | |
| effective_date | DATE | 生效日期 | |
| expiry_date | DATE | 失效日期 | nullable = 永久生效 |
| is_active | TINYINT(1) | 是否啟用 | 1 |

#### 2.5.3 TypeScript DTO

> **停用 vs 永久刪除**：
> - **停用** (`DELETE /api/lines/:lineId`)：軟刪除，`is_active = 0`。資料保留於 DB，歷史工單不受影響。可透過 `PUT /api/lines/:lineId` 傳入 `{ isActive: true }` 重新啟用。
> - **永久刪除** (`DELETE /api/lines/:lineId/permanent`)：硬刪除，從資料庫移除所有記錄（含保養時段），不可復原。
> - `GET /api/lines` 預設只回傳 `isActive = true` 的產線；加上 `?showInactive=true` 可取得含停用的完整清單。

```typescript
// ── GET /api/lines、GET /api/lines/:lineId Response ──────────────────────────
export interface ProductionLineDto {
    lineId: string;
    lineName: string;
    lineType: string;
    displayColor: string;             // Hex 格式 e.g. '#5c7c99'
    dailyAvailableHours: number;
    setupTimeMin: number;
    minLotSize: number;
    flexibilityPct: number;
    isActive: boolean;                // 唯讀：由 DELETE（停用）與 PUT { isActive: true }（重新啟用）控制
    maintenances: MaintenanceScheduleResponseDto[];
}

// ── POST /api/lines Request Body ─────────────────────────────────────────────
export interface ProductionLineCreateRequestDto {
    lineId: string;                   // 必填，使用者自訂，全系統唯一（建立後不可變更）
    lineName: string;
    lineType: string;
    displayColor?: string;            // 預設 '#5c7c99'
    dailyAvailableHours?: number;     // 預設 24
    setupTimeMin?: number;            // 預設 30
    minLotSize?: number;              // 預設 10
    flexibilityPct?: number;          // 預設 10
    // isActive 不需傳入，新建一律為 true
}

// ── PUT /api/lines/:lineId Request Body ──────────────────────────────────────
// 可更新設定參數，也可透過 isActive 控制停用（false）或重新啟用（true）
export interface ProductionLineUpdateRequestDto {
    lineName?: string;
    lineType?: string;
    displayColor?: string;
    dailyAvailableHours?: number;
    setupTimeMin?: number;
    minLotSize?: number;
    flexibilityPct?: number;
    isActive?: boolean;               // true = 重新啟用；false = 停用（效果同 DELETE 軟刪除）
}

// ── DELETE /api/lines/:lineId ─────────────────────────────────────────────────
// 停用產線（軟刪除，isActive = false）。同步停用該產線所有保養時段。Response: 204 No Content

// ── DELETE /api/lines/:lineId/permanent ──────────────────────────────────────
// 永久刪除產線（硬刪除）。同步刪除該產線所有保養時段。不可復原。
// 若該產線已有歷史排程工單，Response 中會警告但仍允許刪除。
// Response: 200 { deleted: true, hasHistoricalData: boolean }

// ── GET 回傳的保養時段（含 id）────────────────────────────────────────────────
export interface MaintenanceScheduleResponseDto {
    id: number;                       // DB 自動遞增 PK
    maintenanceType: 'PERIODIC' | 'ONE_TIME';
    recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'NONE';
    dayOfWeek?: number;               // 0=週日, 1=週一 … WEEKLY 時有效
    startTime: string;                // HH:mm:ss
    durationMin: number;
    effectiveDate: string;            // YYYY-MM-DD
    expiryDate?: string;              // YYYY-MM-DD，undefined = 永久生效
}

// ── POST /api/lines/:lineId/maintenance
//    PUT  /api/lines/:lineId/maintenance/:id  Request Body ───────────────────
export interface MaintenanceScheduleRequestDto {
    maintenanceType: 'PERIODIC' | 'ONE_TIME';
    recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'NONE';
    dayOfWeek?: number;               // WEEKLY 時必填
    startTime: string;                // HH:mm:ss
    durationMin: number;
    effectiveDate: string;            // YYYY-MM-DD
    expiryDate?: string;              // YYYY-MM-DD，不傳 = 永久生效
}
// DELETE /api/lines/:lineId/maintenance/:id  Response: 204 No Content（軟刪除）
```

---

### 2.6 檔案匯入批次 (Import Batch)

> **架構說明**：Excel / CSV 解析與 Column Mapping Wizard 全部在**前端**完成。後端只接收已轉換為標準 DTO 格式的 JSON 陣列，不儲存原始檔案、不處理欄位推斷。

#### 2.6.1 匯入歷史紀錄 — `import_batch`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| batch_id | VARCHAR(32) | 匯入批次 ID | PK |
| import_type | ENUM | BOM / MATERIAL / INVENTORY / RECEIPT / SO | |
| file_name | VARCHAR(256) | 原始檔名（前端傳入，僅供顯示） | nullable |
| status | ENUM | VALIDATED / IMPORTED / FAILED / CANCELLED | |
| total_rows | INT | 總筆數 | |
| valid_rows | INT | 有效筆數 | |
| error_rows | INT | 錯誤筆數 | |
| created_at | DATETIME | 建立時間 | DEFAULT NOW() |

#### 2.6.2 匯入欄位驗證錯誤明細 — `import_validation_error`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| id | BIGINT | PK | Auto Increment |
| batch_id | VARCHAR(32) | 匯入批次 ID | FK → import_batch |
| row_no | INT | 資料列號（1-indexed，對應前端預覽的列） | |
| field_name | VARCHAR(64) | 欄位名稱（DTO 欄位名） | |
| message | VARCHAR(512) | 錯誤訊息 | |
| value | VARCHAR(256) | 原始傳入值（方便使用者定位） | nullable |

#### 2.6.3 匯入 API TypeScript DTO

```typescript
// ── POST /api/imports/validate  Request Body ──────────────────────────────
export interface ImportValidateRequestDto {
    importType: 'BOM' | 'MATERIAL' | 'SO' | 'INVENTORY' | 'RECEIPT';
    fileName?: string;          // 原始檔名，前端帶入，僅供記錄
    rows: ImportRowDto[];       // 已完成欄位對應與型別轉換的 DTO 陣列
}

// ── POST /api/imports/validate  Response ─────────────────────────────────
export interface ImportValidateResponseDto {
    batchId: string;
    importType: string;
    totalRows: number;
    validRows: number;
    errorRows: number;
    status: 'VALIDATED' | 'FAILED';
    errors: ImportValidationErrorDto[];
}

export interface ImportValidationErrorDto {
    rowNo: number;              // 資料列號（1-indexed）
    fieldName: string;          // DTO 欄位名稱
    message: string;            // 錯誤原因
    value?: string;             // 原始值
}

// ── POST /api/imports/:batchId/confirm  Response ─────────────────────────
export interface ImportConfirmResponseDto {
    imported: number;           // 實際寫入筆數
}
```

#### 2.6.4 各 importType 對應的 Row DTO

```typescript
// ── importType: 'MATERIAL' ────────────────────────────────────────────────
export interface MaterialImportRowDto {
    materialId: string;                       // 料號（必填）
    materialName: string;                     // 物料名稱（必填）
    materialType: 'RAW' | 'WIP' | 'FINISH';  // 物料類型（必填）
    unit: string;                             // 計量單位（必填）
    leadTimeDays: number;                     // 採購前置天數（必填）
    minOrderQty: number;                      // 最小採購量（必填）
    description?: string;                     // 規格描述
}

// ── importType: 'BOM' ─────────────────────────────────────────────────────
// 每列代表一個 BOM 子件。相同 bomId 的列會合併為一個 BOM 主檔 + 子件清單。
export interface BomImportRowDto {
    bomId: string;                            // 成品料號（必填）
    bomName: string;                          // 成品名稱（必填）
    cycleTimeSec: number;                     // 單件生產時間 秒（必填）
    unit?: string;                            // 成品計量單位（預設 PCS）
    safetyStockQty?: number;                  // 安全庫存量（預設 0）
    minLotSize?: number;                      // 最小生產批量（預設 50）
    componentMaterialId: string;              // 子件料號（必填）
    componentUnit: string;                    // 子件單位（必填）
    qtyPerUnit: number;                       // 每成品用量（必填）
    level?: number;                           // BOM 層級（預設 1）
}

// ── importType: 'SO' ──────────────────────────────────────────────────────
// 每列代表一個訂單品項（SO Line）。相同 soId 的列會合併為同一張訂單。
export interface SoImportRowDto {
    soId: string;                             // 訂單號（必填）
    customerName?: string;                    // 客戶名稱
    orderDate: string;                        // 下單日期 YYYY-MM-DD（必填）
    lineNo: number;                           // 品項行號（必填，同 soId 內唯一）
    bomId: string;                            // 成品 BOM ID（必填）
    qty: number;                              // 需求數量（必填）
    requiredDate: string;                     // 最晚出貨日 YYYY-MM-DD（必填）
    priority?: number;                        // 優先權 1–10（預設 5）
}

// ── importType: 'INVENTORY' ───────────────────────────────────────────────
// 每列代表一個料號的現有庫存快照。
export interface InventoryImportRowDto {
    materialId: string;                       // 料號（必填）
    onHandQty: number;                        // 現有庫存量（必填）
    snapshotDate: string;                     // 快照日期 YYYY-MM-DD（必填）
}

// ── importType: 'RECEIPT' ─────────────────────────────────────────────────
// 每列代表一筆預計入庫紀錄。
export interface ReceiptImportRowDto {
    materialId: string;                       // 料號（必填）
    expectedQty: number;                      // 預計到貨量（必填）
    expectedDate: string;                     // 預計到貨日 YYYY-MM-DD（必填）
    poNumber?: string;                        // 採購單號（選填，供備查）
}

type ImportRowDto =
    | MaterialImportRowDto
    | BomImportRowDto
    | SoImportRowDto
    | InventoryImportRowDto
    | ReceiptImportRowDto;
```

---

## 3. 排程計畫與引擎 DTO

### 3.0 排程計畫版本與鎖定 Schema

#### 3.0.1 排程計畫版本 — `schedule_plan`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| plan_id | VARCHAR(32) | 排程計畫 ID | PK |
| job_id | VARCHAR(32) | 關聯計算 Job | |
| version | INT | 版本號 | 自動遞增 |
| status | ENUM | DRAFT / CONFIRMED / CANCELLED / SUPERSEDED | |
| is_what_if | TINYINT(1) | 是否為模擬排程 | 預設 0 |
| generated_at | DATETIME | 產生時間 | |
| confirmed_at | DATETIME | 確認時間 | nullable |
| confirmed_by | VARCHAR(64) | 確認人員 | nullable |

#### 3.0.2 排程工單鎖定 — `schedule_work_order_lock`
| 欄位名稱 | 資料型別 | 說明 | 備註 |
|----------|----------|------|------|
| id | BIGINT | PK | Auto Increment |
| plan_id | VARCHAR(32) | 排程計畫 ID | FK → schedule_plan |
| wo_id | VARCHAR(32) | 工單 ID | |
| is_locked | TINYINT(1) | 是否鎖定 | 1 |
| locked_reason | VARCHAR(128) | 鎖定原因 | 例如：已確認 / 已備料 / 生產中 |
| lock_until | DATETIME | 鎖定到期時間 | nullable = 未指定 |

---

### 3.1 排程請求與設定 DTO
```typescript
export type ScheduleQualityLevel = 'Fast' | 'Standard' | 'Deep';
export type SafetyStockPolicy = 'ReplenishIfCapacity' | 'AlwaysReplenish' | 'Skip';

export interface ScheduleRequestDto {
    startDate: string;      // 排程起始日 (YYYY-MM-DD)
    endDate: string;        // 排程結束日 (YYYY-MM-DD)
    lineIds: string[];      // 參與排程的產線清單 (空代表全部)
    weights: ObjectiveWeightDto;
    qualityLevel: ScheduleQualityLevel;
    rollingHorizon?: RollingHorizonDto; // null 代表一次排完
    safetyStockPolicy: SafetyStockPolicy;
}

export interface ObjectiveWeightDto {
    w1DeliveryRate: number; // 達交率權重 (主目標，預設 1.0)
    w2SetupCost: number;    // 換線次數權重 (預設 0.3)
    w3IdleCost: number;     // 閒置時間權重 (預設 0.1)
    w4SplitPenalty: number; // 工單分拆懲罰 (預設 0.2)
    w5Utilization: number;  // 產能利用率權重 (預設 0.1)
}

export interface RollingHorizonDto {
    windowDays: number;     // 每次求解視窗天數，預設 7
    stepDays: number;       // 每次滾動步進天數，預設 7
}
```

---

### 3.2 排程計畫版本 DTO
```typescript
export interface SchedulePlanDto {
    planId: string;
    jobId: string;
    version: number;
    status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED' | 'SUPERSEDED';
    generatedAt: string;    // ISO-8601
    confirmedAt?: string;   // ISO-8601
    confirmedBy?: string;
    isWhatIf: boolean;
}
```

---

### 3.3 非同步排程 Job DTO
```typescript
export interface ScheduleJobResponseDto {
    jobId: string;
    status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
    queuedAt: string;       // ISO-8601
}

export interface ScheduleJobStatusDto {
    jobId: string;
    status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
    progressPct: number;    // 0 ~ 100
    currentPhase: string;   // "前處理" | "啟發式求解" | "ILP 精煉" | "完成"
    currentBest?: ScheduleQualityReportDto;
    estimatedCompletionAt?: string; // ISO-8601
}
```

---

### 3.4 排程品質報告 DTO
```typescript
export interface ScheduleQualityReportDto {
    deliveryRatePct: number;          // 預估達交率 %
    deliveryRateTargetPct: number;    // 目標 % (100.0)
    deliveryRateImprovablePct: number;// 預估可再改善幅度 %
    setupCount: number;               // 換線次數
    setupCountLowerBound: number;     // 理論最少次數 (下界)
    // setupCountGap 由前端自行計算：setupCount - setupCountLowerBound，後端不需回傳
    utilizationPct: number;           // 平均產能利用率 %
    continueHint?: string;            // 繼續優化建議 (如 "繼續運算可改善...")
}
```

---

### 3.5 排程結果與工單 DTO
在對齊週曆主視圖時，已將原有的 `LineScheduleSlotDto` 與 `LineScheduleDto.Slots`（30分鐘離散資料）移除，改由工單、保養與手動 Block 在 `CalendarBlock` 組合端點中進行連續性渲染。

`WorkOrderDto` 新增了 `SetupMinutesBefore` 以直接提供工單前的換線準備時間：

```typescript
export type WoType = 'SO_Driven' | 'SafetyStock';

export interface WorkOrderDto {
    woId: string;
    bomId: string;
    bomName: string;
    lineId: string;
    plannedQty: number;
    plannedStartTime: string;  // ISO-8601 (分鐘精度)
    plannedEndTime: string;    // ISO-8601
    requiredShipDate: string;  // YYYY-MM-DD
    deadlineAt: string;        // ISO-8601 (分鐘級交期判斷基準)
    isLate: boolean;
    lateMinutes: number;
    woType: WoType;
    isSplit: boolean;          // 是否為分拆工單
    parentWoId?: string;       // 分拆來源工單
    locked: boolean;
    lockReason?: string;
    lockUntil?: string;        // ISO-8601
    setupMinutesBefore: number;// 工單生產前插入的換線分鐘數
}

export interface ScheduleResultDto {
    planId: string;
    jobId: string;
    generatedAt: string;       // ISO-8601
    strategyUsed: string;      // "Heuristic" | "Heuristic+ILP" | "ILP"
    qualityReport: ScheduleQualityReportDto;
    workOrders: WorkOrderDto[];
    alerts: ScheduleAlertDto[];
    utilizations: LineUtilizationDto[];
}

export interface LineUtilizationDto {
    lineId: string;
    productionPct: number;
    setupPct: number;
    maintenancePct: number;
    idlePct: number;
}

export type AlertLevel = 'Red' | 'Yellow' | 'Orange' | 'Blue';
export type AlertType = 'CannotDeliver' | 'DeliveryRisk' | 'MaterialShortage' | 'SafetyStockLow';

export interface ScheduleAlertDto {
    level: AlertLevel;
    type: AlertType;
    woId?: string;
    bomId?: string;
    message: string;
    suggestion: string;
}
```

---

## 4. 手動 Block 持久化模型

### 4.1 `manual_block` 資料表 Schema
用於記錄保養、調機、教育訓練、停機、換線及手動指定生產等事件。

| 欄位名稱 | 資料型別 | 說明 | 備註 |
|---|---|---|---|
| block_id | VARCHAR(32) | 手動 Block ID | PK |
| plan_id | VARCHAR(32) | 所屬排程計畫 | FK → schedule_plan |
| line_id | VARCHAR(32) | 產線 ID | FK → production_line |
| block_type | ENUM | PRODUCTION / MAINTENANCE / TRAINING / DOWNTIME / SETUP / CUSTOM | |
| bom_id | VARCHAR(32) | 成品料號 | PRODUCTION 類型必填 |
| qty | INT UNSIGNED | 生產數量 | PRODUCTION 類型必填，須 ≥ MAX(BOM.MinLotSize, Line.MinLotSize) |
| start_at | DATETIME | 開始時間 | |
| end_at | DATETIME | 結束時間 | PRODUCTION 類型由後端計算寫入 |
| title | VARCHAR(128) | 標題 | |
| note | TEXT | 備註 | nullable |
| is_locked | TINYINT(1) | 是否鎖定 | PRODUCTION 預設 1 |
| locked_reason | VARCHAR(128) | 鎖定原因 | |
| locked_at | DATETIME | 鎖定時間 | |
| lock_until | DATETIME | 鎖定到期時間 | nullable |

### 4.2 TypeScript DTO 定義
```typescript
export type ManualBlockType = 'Production' | 'Maintenance' | 'Training' | 'Downtime' | 'Setup' | 'Custom';

export interface ManualBlockCreateRequestDto {
    lineId: string;
    type: ManualBlockType;
    startAt: string;           // ISO-8601

    /// 非 Production 類型必填；Production 類型由後端計算，傳入值會被忽略
    endAt?: string;            // ISO-8601

    /// Type = Production 時必填
    bomId?: string;

    /// Type = Production 時必填，需 >= MAX(BOM.MinLotSize, Line.MinLotSize)
    qty?: number;

    title: string;
    note?: string;
    locked: boolean;

    /// locked = true 時必填
    lockReason?: string;
}

export interface ManualBlockDto {
    blockId: string;
    planId: string;
    lineId: string;
    type: ManualBlockType;
    startAt: string;           // ISO-8601
    endAt: string;             // 權威值，由後端依規格公式計算

    productionMinutes?: number;
    setupMinutes?: number;
    flexMinutes?: number;
    bomId?: string;
    bomName?: string;
    qty?: number;
    title: string;
    note?: string;
    locked: boolean;
    lockReason?: string;
    lockedAt?: string;         // ISO-8601
    lockUntil?: string;        // ISO-8601
    conflict: boolean;
    conflictMessages?: string[];
}

/**
 * 更新手動 Block（含鎖定狀態）
 * PUT /api/schedule/plans/:planId/manual-blocks/:blockId
 * 鎖定透過此端點的 locked / lockReason 欄位控制，不另開 /lock 子路由
 */
export interface ManualBlockUpdateRequestDto {
    startAt?: string;
    endAt?: string;
    title?: string;
    note?: string;
    locked?: boolean;
    lockReason?: string;       // locked = true 時必填
}
```

---

### 4.3 工單鎖定端點（Auto WO）

自動排程產生的工單，鎖定透過獨立的 `/locks` 資源管理（與 manual block 分離）：

```typescript
// POST /api/schedule/plans/:planId/locks
export interface WorkOrderLockRequestDto {
    woId: string;
    lockReason: string;
}

// DELETE /api/schedule/plans/:planId/locks/:woId  → 204 No Content
```

---

## 5. Calendar 組合端點

為避免前端自行合併 WorkOrder、保養時段與 ManualBlock 三種不同的來源，後端統一提供一個組合端點，直接輸出 `CalendarBlock` 格式的資料，前端只需做 Layout 與渲染。

`GET /api/schedule/plans/{planId}/calendar-blocks?weekStart=&weekEnd=&lineIds=`

```typescript
export type CalendarBlockType = 'Production' | 'Maintenance' | 'Training' | 'Downtime' | 'Setup' | 'Idle' | 'Custom';
export type CalendarBlockSource = 'Auto' | 'Manual';

export interface CalendarBlockDto {
    /// WoId 或 ManualBlock 的 BlockId
    id: string;

    /// LineId
    resourceId: string;

    startAt: string;           // ISO-8601
    endAt: string;             // ISO-8601
    type: CalendarBlockType;
    title: string;

    /**
     * 後端預格式化的第二行顯示文字，前端以 ' | ' 分割後各自獨立一行渲染。
     * 格式慣例：
     *   production   → "{bomName} | {qty} pcs"   (e.g. "主板 A1 | 500 pcs")
     *   maintenance  → 說明文字或負責人           (e.g. "工程二組負責")
     *   training     → 說明文字或指導員
     *   其他類型     → 自由文字，無 ' | ' 則單行顯示
     */
    subtitle?: string;

    status?: 'normal' | 'warning' | 'danger' | 'muted';

    locked: boolean;
    lockReason?: string;
    source: CalendarBlockSource;
    conflict: boolean;
    conflictMessages?: string[];

    setupPosition?: 'start' | 'end' | 'hidden';

    setupMinutes?: number;
    warningIcons?: CalendarBlockWarningDto[];

    /// 例如 WoId、BomId、Qty 等延伸資訊
    metadata?: Record<string, any>;
}

export interface CalendarBlockWarningDto {
    // 注意：'locked' 不在此處使用，鎖定狀態由 CalendarBlockDto.locked 欄位表示
    type: 'inTransitMaterial' | 'materialShortage' | 'deliveryRisk' | 'late' | 'split' | 'manual' | 'custom';
    label: string;
    severity: 'info' | 'warning' | 'danger';
}
```
