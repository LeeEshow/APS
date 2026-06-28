# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# 開發模式 (nodemon + ts-node，port 5000)
npm run dev

# 編譯 TypeScript → dist/
npm run build

# 正式啟動 (需先 build)
npm run start

# 啟動 MCP Stdio Server (供 Claude Desktop 連線)
npm run mcp
```

無測試框架，目前沒有 `npm test` 指令。健康檢查端點：`GET /api/health`。

## Architecture

### Entry Points

- `src/index.ts` — Express 啟動入口，啟動時自動呼叫 `seedDatabase()`
- `src/mcp.ts` — MCP Stdio Server，工具目前為 **stub**，未實際連接資料庫

### Database (`src/db.ts`)

單例 `better-sqlite3` 連線，WAL 模式，啟用外鍵約束。初次啟動時從 `src/db/schema.sql` 建立 14 張資料表；後續啟動執行 inline migration（目前有 `so_line_item.deadline_at` 欄位補丁）。資料庫檔案路徑為 `backend/scheduling.db`。

所有時間戳記以 **ISO-8601 字串**儲存。master 資料表使用 `is_active` 軟刪除。

### Schema 概覽

| 分類 | 資料表 |
|------|--------|
| 物料/BOM | `material_master`, `bom_master`, `bom_component` |
| 庫存 | `inventory` (快照), `material_receipt_plan` (預計到貨) |
| 訂單 | `so_header`, `so_line_item` |
| 產線 | `production_line`, `production_line_maintenance` |
| 匯入 | `import_batch`, `import_validation_error` |
| 排程 | `schedule_plan`, `schedule_work_order_lock`, `manual_block` |

`manual_block` 是雙用途資料表：排程引擎寫入的 `block_type='PRODUCTION'` 工單，以及使用者手動新增的保養/停機區塊，都存在同一張表。

### Routes (`src/routes/`)

| 路徑 | 主要功能 |
|------|----------|
| `/api/lines` | 產線與保養排程 CRUD |
| `/api/bom` | BOM 主檔與子件 CRUD |
| `/api/materials` | 物料主檔 CRUD |
| `/api/so` | 訂單 CRUD |
| `/api/inventory` | 庫存快照與預計到貨 CRUD |
| `/api/imports` | 批次匯入（validate → confirm 兩段式） |
| `/api/schedule` | 排程 Job 控制、計畫管理、Calendar API |

### Scheduling Engine (`src/workers/scheduleWorker.ts`)

以 **Worker Thread** 執行，避免阻塞主執行緒。排程流程：

1. **前處理**：載入產線、BOM、庫存、Open 訂單，同 BOM+同交期的訂單合併為一張工單，計算 `PriorityScore = 0.5×DueDateUrgency + 0.3×MaterialReadyScore + 0.2×SetupAffinity`
2. **展開 Busy Intervals**：保養時段 + 已鎖定的 `manual_block`
3. **啟發式求解＋局部搜尋**：迭代次數由 `qualityLevel`（Fast=10, Standard=60, Deep=180）決定，每輪以 swap 鄰域擾動，最小化目標函數 `F = w1×LateMin + w2×SetupCount×30 + w3×IdleMin - w5×utilizationPct`，貪婪指派時用 Jaccard 相似度計算換線親和度
4. **寫入資料庫**：產生 `schedule_plan` 紀錄，並將工單以 `block_type='PRODUCTION'` 寫入 `manual_block`，`note` 欄位存 JSON（包含 `alertType`、`delayMinutes`、`soAndLines` 等）

Worker 通過 `parentPort.postMessage` 回傳 `PROGRESS` / `COMPLETED` / `FAILED`，route 層保存在 in-memory `jobsMap`（重啟後消失，但可從 DB 的 `schedule_plan.job_id` 重建）。

### Import Flow (`src/routes/imports.ts`)

兩段式：
1. `POST /api/imports/validate` — 業務規則驗證（FK 檢查、格式、必填），將原始 rows 暫存至 `uploads/batch-{batchId}.json`
2. `POST /api/imports/:batchId/confirm` — 讀取暫存 JSON，以事務 Upsert 至正式資料表，完成後刪除暫存檔

BOM 匯入時，同一 `bomId` 的所有子件先 `DELETE` 再重新 `INSERT`（replace pattern）。SO 匯入同理：先刪舊明細再重新插入。

### Utilities (`src/utils/preprocessing.ts`)

三個純函式，供 MCP Server 及路由呼叫：
- `calculateNetRequirements()` — 淨需求 = 訂單總需求 - 現有庫存 - 在途到貨
- `calculateProjectedOnHand(materialId, startDate, endDate)` — 時序庫存流量
- `calculateWorkOrderStartDeadlines()` — 逆推最遲開工時間

## Key Invariants

- `db.ts` 使用同步 `better-sqlite3`，**不得**在 Worker Thread 之外使用非同步查詢模式
- MCP Server (`mcp.ts`) 的 debug log 必須輸出至 `console.error`（stdout 保留給 MCP 協定串流）
- `schedule_plan` 狀態流：`DRAFT` → `CONFIRMED`（不可逆）或 `CANCELLED`/`SUPERSEDED`
- 新增 Schema 欄位時，必須同時在 `schema.sql` 新增，**並**在 `db.ts` 的 `initDatabase()` 加入 inline migration，確保現有 DB 不需重建
