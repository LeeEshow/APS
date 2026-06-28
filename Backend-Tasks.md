# 排程系統後端開發待辦事項 (Backend Tasks)

本文件用以規劃排程系統 Node.js (TypeScript) 後端的開發任務與 API 設計進度。

---

## 🗺️ 開發順序總覽

測試資料以 **Excel/CSV 匯入**為主，Seeder 僅放最小必要資料（產線樣本），因此匯入功能須與各資料 CRUD 同步完成，不可延後。

```
Phase 0   DB Schema + Express 基礎 + 最小 Seeder（僅產線樣本資料）
   ↓
Phase 1a  產線 CRUD + 保養時段（手動建立，無需匯入）
   ↓
Phase 1b  BOM + 物料 CRUD  →  立刻接 Excel/CSV 匯入
   ↓
Phase 1c  SO 訂單 CRUD     →  立刻接 Excel/CSV 匯入
   ↓
Phase 1d  庫存 + 預計入庫 CRUD  →  立刻接 Excel/CSV 匯入
   ↓
Phase 2   排程引擎 Job 管理（非同步背景執行緒）
   ↓
Phase 3   排程演算法（Heuristic + Local Search + ILP 選用）
   ↓
Phase 4   排程計畫管理 + calendar-blocks 組合端點（前端切換至真實 API）
   ↓
Phase 5   MCP Server 對接
```

> **Seeder 範圍**：僅包含 2–3 條產線基本資料與保養時段，供前端 `/api/lines` 初始化使用。BOM / 物料 / SO / 庫存全部靠匯入補入，Seeder 不覆蓋這些資料表。

---

## 📅 開發階段規劃與 API 設計

### 🟩 Phase 0：資料庫初始化與基礎結構
*   **目標**：建立 SQLite 資料庫、資料表 Schema、Express 伺服器基礎，以及最小 Seeder。
*   [x] **資料庫 Schema 檔案**：
    *   在 `src/db/schema.sql` 撰寫所有資料表的 `CREATE TABLE` SQL 指令。
    *   欄位命名採用 snake_case，排除 `company_id` 等多租戶屬性，保留 `created_at` 與 `updated_at`。
*   [x] **資料庫初始化邏輯**：
    *   在 `src/db.ts` 中實作：若資料庫檔案 `scheduling.db` 不存在，自動讀取並執行 `schema.sql` 完成建表。
*   [x] **最小 Seeder**：
    *   建立 `src/db/seeder.ts`，**僅**植入 2–3 條產線基本資料與對應保養時段樣本。
    *   BOM / 物料 / SO / 庫存**不在 Seeder 範圍內**，全部透過 Phase 1b–1d 的匯入功能填入。
*   [x] **Express API 基礎設置**：
    *   設定 JSON 請求解析、CORS 以及健康檢查路由 (`GET /api/health`)。

---

### 🟩 Phase 1a：產線 CRUD + 保養時段
*   **目標**：實作產線基本設定與保養時段的維護端點。產線資料手動建立，**無需匯入功能**。
*   [x] **產線 API (`/api/lines`)**：
    *   `GET /api/lines`：取得產線基礎設定清單（預設僅 `isActive = true`，帶入 `?showInactive=true` 則包含停用產線）。
    *   `GET /api/lines/:lineId`：取得單一產線的細部配置與保養規則設定。
    *   `POST /api/lines`：新增產線基本參數（含 `displayColor`）。
    *   `PUT /api/lines/:lineId`：更新產線產能、最小批量、換線時間（Setup Time）與前端週曆顯示顏色（`displayColor`），亦可透過 `isActive` 參數重新啟用（`true`）或停用（`false`）。
    *   `DELETE /api/lines/:lineId`：停用產線（軟刪除，`is_active = 0`，同步停用所屬保養時段）。
    *   `DELETE /api/lines/:lineId/permanent`：永久刪除產線（硬刪除，從 DB 徹底刪除包含保養與 manual_block 等關聯記錄，回傳是否含有歷史數據）。
    *   `POST /api/lines/:lineId/maintenance`：新增固定週期性或單次保養時段設定。
    *   `PUT /api/lines/:lineId/maintenance/:id`：更新保養時段。
    *   `DELETE /api/lines/:lineId/maintenance/:id`：刪除保養時段。
*   [x] **Phase 1a 補充項目**（停用 vs 刪除設計）：
    *   `GET /api/lines` 加入 `?showInactive=true` query param，回傳包含已停用產線的完整清單。
    *   `PUT /api/lines/:lineId` 加入 `isActive: boolean` 欄位支援，允許從停用狀態重新啟用（`isActive: true`）或直接停用（`isActive: false`，效果同 DELETE 軟刪除）。
    *   新增 `DELETE /api/lines/:lineId/permanent`：**永久刪除**產線（硬刪除，從資料庫移除記錄）。同步刪除該產線所有保養時段。若該產線已有歷史排程工單，需在 Response 中警告（`hasHistoricalData: true`），但仍允許刪除。Response: `200 { deleted: true, hasHistoricalData: boolean }`。

---

### 🟩 Phase 1b：BOM + 物料 CRUD + 匯入
*   **目標**：實作 BOM 與物料主資料維護端點，並**同步**完成 Excel/CSV 匯入功能。測試資料透過匯入填入，不靠 Seeder。
*   [x] **共用匯入框架 (`/api/imports`)**（本 Phase 建立，後續 1c/1d 複用）：
    > **架構說明**：Excel/CSV 解析與欄位對應（Column Mapping Wizard）全部在**前端**完成，後端只接收已轉換為標準 DTO 格式的 JSON 陣列，不處理原始檔案。
    *   `POST /api/imports/validate`：接收前端已轉換的 DTO 陣列（`{ importType, fileName?, rows[] }`），執行業務規則驗證，寫入 `import_batch` 與 `import_validation_error`，**同步**回傳驗證結果（`batchId`、`totalRows`、`validRows`、`errorRows`、`errors[]`）。
    *   `GET /api/imports/:batchId/errors`：取得詳細驗證錯誤清單（含 `rowNo`、`fieldName`、`message`、`value`）。
    *   `POST /api/imports/:batchId/confirm`：確認匯入，將資料 Upsert 至對應資料表，批次狀態改為 `IMPORTED`。Response: `{ imported: number }`。
    *   `DELETE /api/imports/:batchId`：取消批次，狀態改為 `CANCELLED`，清理暫存驗證資料。
*   [x] **BOM 主資料 API (`/api/bom`)**：
    *   `GET /api/bom`：取得全域 BOM 清單（支援軟刪除篩選）。
    *   `GET /api/bom/:bomId`：取得單一 BOM（合併回傳子件 `components` 清單）。
    *   `POST /api/bom`：新增 BOM 主檔與子件。
    *   `PUT /api/bom/:bomId`：更新 BOM 規格與子件用量。
    *   `DELETE /api/bom/:bomId`：將 `is_active` 設為 0（軟停用）。
*   [x] **物料主資料 API (`/api/materials`)**：
    *   `GET /api/materials`：取得物料清單。
    *   `POST /api/materials`：新增物料。
    *   `PUT /api/materials/:materialId`：更新物料規格。

---

### 🟩 Phase 1c：SO 訂單 CRUD + 匯入
*   **目標**：實作客戶出貨需求維護端點，並**同步**完成 SO Excel/CSV 匯入。
*   [x] **出貨需求 API (`/api/so`)**：
    *   `GET /api/so`：取得 Sales Order 清單（支援篩選 `status = OPEN`）。
    *   `GET /api/so/:soId`：取得單一訂單（含明細品項）。
    *   `POST /api/so`：手動登錄新訂單。
    *   `PUT /api/so/:soId`：更新訂單主檔資訊。
    *   `PUT /api/so/:soId/lines/:lineNo`：更新特定品項需求量或最晚出貨時間。
    *   `DELETE /api/so/:soId`：取消訂單（軟刪除）。
*   [x] **SO 匯入支援**：複用 Phase 1b 的匯入框架，`import_type = 'SO'`。

---

### 🟩 Phase 1d：庫存 + 預計入庫 CRUD + 匯入
*   **目標**：實作庫存快照與預計入庫時序維護端點，並**同步**完成匯入。
*   [x] **庫存 API (`/api/inventory`)**：
    *   `GET /api/inventory`：取得當前庫存快照清單。
    *   `PUT /api/inventory/:materialId`：更新指定料號的實體庫存量。
    *   `POST /api/inventory/snapshot`：建立新的庫存快照（排程啟動前使用）。
    *   `GET /api/inventory/receipts`：取得預計入庫時序清單。
    *   `POST /api/inventory/receipts`：新增預計入庫排程。
    *   `PUT /api/inventory/receipts/:id`：更新/取消預計入庫狀態。
*   [x] **庫存 + 到貨匯入支援**：複用 Phase 1b 的匯入框架，`import_type = 'INVENTORY' | 'RECEIPT'`。

---

### 🟩 Phase 2：排程引擎背景非同步 Job 管理
*   **目標**：實作非同步排程的 Job 排隊、進度更新與背景執行執行緒。
*   [x] **非同步 Job 管理 API (`/api/schedule`)**：
    *   `POST /api/schedule/run`：提交排程設定（日期範圍、產線、權重權衡、補庫策略），將 Job 寫入排隊，立即回傳 `jobId`。
    *   `GET /api/schedule/jobs/:jobId/status`：輪詢取得 Job 當前進度（`progressPct`、`currentPhase`）與當前最優品質指標。
    *   `DELETE /api/schedule/jobs/:jobId`：發送取消訊號，中斷正在背景執行的排程運算。
*   [x] **背景工作執行緒 (Worker Threads)**：
    *   利用 Node.js 的 `worker_threads` 或獨立進程，避免排程演算法的 CPU 密集計算阻塞 Express 的 Event Loop。
*   [x] **排程前處理邏輯 (Phase 0)**：
    *   實作淨需求計算 (Net Qty)。
    *   實作時序庫存分配 (Projected On Hand) 及缺料評估。
    *   計算工單的 `deadlineAt` 分鐘基準與最遲開工時間。

---

### 🟩 Phase 3：排程演算法實作 (Heuristic & Local Search)
*   **目標**：實作核心 Matheuristic 混合演算法，輸出工單時序安排與品質指標。
*   [x] **啟發式工單指派 (Heuristic Solver)**：
    *   實作優先級排序分數（Priority Score = 交期權重 + 庫存緊迫度 + 客戶等級）。
    *   在滿足「物料可用時間 (Material Earliest Availability)」與「產線空閒時間」的前提下，指派至合適產線，計算起迄時間。
*   [x] **時間軸插值與保養避讓**：
    *   自動將產線固定保養時段 (`production_line_maintenance`) 與手動 Block 插入時間軸。
    *   若工單與保養/手動 Block 重疊，自動將工單往後推移（避讓）並插入換線準備時間 (`setup_time_min`)。
*   [x] **局部搜尋優化 (Local Search - Heuristics)**：
    *   針對排程結果進行鄰域搜尋（例如 Swap、Relocate、Split/Merge），以減少換線次數與縮短延遲。
*   [x] **排程品質報告與四色警示**：
    *   計算最終達交率、換線次數與理論下界、產能利用率。
    *   為每張排成的工單計算延遲狀態，產生四色警示（準時/微幅延遲/嚴重延遲/缺料）。
*   [x] **排程演算法日誌記錄 (方案 A)**：
    *   在排程期間收集前處理、搜尋迭代與工單指派的三階段詳細日誌。
    *   在 SQLite 資料庫的 `schedule_plan` 資料表新增 `execution_log` 欄位並自動執行 Migration。
    *   在 API 回傳計畫結果時解析並附帶此日誌內容。
*   [x] **工單指派換線時間規則修正**：
    *   不論是否為產線的第一個工單或前後 BOM 是否相同，每張生產工單皆計入換線時間 `line.setup_time_min`。
*   [x] **優化非生產排程 Block 配色**：
    *   週曆上非生產類型 block（如保養、手動鎖定）不使用產線的顏色覆蓋，改用其專屬配色。

---

### 🟩 Phase 4：排程計畫版本確認、工單鎖定與 Calendar 組合 API
*   **目標**：實作排程結果存檔、鎖定重排控制以及專供前端週曆渲染的組合端點。
*   [x] **排程結果 API (`/api/schedule`)**：
    *   `GET /api/schedule/:jobId/result`：取得特定 Job 產出的完整工單、利用率與警示明細。
    *   `GET /api/schedule/plans`：取得存檔的排程計畫版本清單。
    *   `GET /api/schedule/plans/:planId`：取得特定版本的排程結果。
    *   `POST /api/schedule/plans/:planId/confirm`：確認發佈此排程計畫，變更狀態為 `CONFIRMED`。
*   [x] **排程工單鎖定 API (`/api/schedule/plans/:planId/locks`)**：
    *   `POST /api/schedule/plans/:planId/locks`：鎖定指定工單（重排時不可移動產線與時間）。
    *   `DELETE /api/schedule/plans/:planId/locks/:woId`：解除指定工單鎖定。
*   [x] **手動 Block 管理 API (`/api/schedule/plans/:planId/manual-blocks`)**：
    *   `POST /api/schedule/plans/:planId/manual-blocks`：在特定計畫的產線上插入手動 Block。
    *   `PUT /api/schedule/plans/:planId/manual-blocks/:blockId`：更新手動 Block（調整時間、說明、以及鎖定狀態 `locked` / `lockReason`）。Manual Block 的鎖定透過此端點控制，不另開 `/lock` 子路由。
    *   `DELETE /api/schedule/plans/:planId/manual-blocks/:blockId`：刪除手動 Block。
*   [x] **Calendar 組合渲染端點 (`/api/schedule/plans/:planId/calendar-blocks`)**：
    *   實作後端組合邏輯，讀取計畫中的 `workOrders`、`manual_blocks` 與產線保養時段。
    *   合併轉化為 `CalendarBlockDto[]` 格式，計算是否有時間重疊衝突，直接輸出給前端。

---

### 🟩 Phase 5：MCP Server 實體功能對接
*   **目標**：將排程系統的讀寫操作暴露為 MCP Tools，讓 AI 助理直接操作。
*   [ ] **MCP Tool 呼叫實作 (`src/mcp.ts`)**：
    *   `get_calendar_blocks`：介接並查詢資料庫與組合服務。
    *   `create_manual_block`：在資料庫中寫入手動 Block。
    *   `toggle_block_lock`：呼叫鎖定/解鎖服務更新資料表。
    *   `run_scheduler`：觸發非同步 Job 佇列。
    *   `get_schedule_alerts`：讀取目前計畫版本的警示與品質指標。
*   [ ] **AI 互動驗證**：
    *   測試使用 IDE 助理或 Claude Desktop 直接讀寫與分析排程。
