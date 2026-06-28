# 前端開發 Task

## 1. 文件目的
本文件用於追蹤前端開發工作項目的進度。內容會依需求討論持續調整。

---

## 🗺️ 開發順序總覽

Calendar 細節優化（FE-0402~FE-0413）**大部分延後**，優先完成管理頁面與資料串接，讓真實資料能進入系統再回頭驗收 Calendar polish。

```
後端 Phase 1a 就緒   →  FE-LINES     產線設定頁面
                         /api/lines 切換為真實 API（取代 mock resources）
   ↓
後端 Phase 1b 就緒   →  FE-IMPORT    共用匯入 UI 元件
                         FE-BOM       BOM + 物料管理頁面
   ↓
後端 Phase 1c 就緒   →  FE-SO        SO 訂單管理頁面
   ↓
後端 Phase 1d 就緒   →  FE-INV       庫存 + 預計入庫管理頁面
   ↓
後端 Phase 4 就緒    →  FE-0406      Popover 編輯 / 刪除手動 Block
                         FE-0411      Manual Block Editor 編輯模式
                         FE-0413      重新排程確認彈窗串接 Job API
                         FE-CALENDAR-API  移除 mock data，接真實 calendar-blocks
   ↓
收尾 polish          →  FE-0402  Toolbar 日期選擇 / 刻度切換
                         FE-0403  動態格線刻度
                         FE-0404  跨日 Block 切分
                         FE-0405  setupPosition='end' / Accessibility
                         FE-0410  測試框架與單元測試
```

---

## 2. 已完成事項
- [x] **FE-NAV-01 分頁名稱更新**：將導覽分頁「產線保養設定」更名為「排程基礎設定」（`AppLayout.tsx`）。
- [x] **FE-0401 建立 Weekly Multi-Line Calendar 基礎元件**：建立週曆主視圖元件，左側整合獨立的產線多選垂直面板（ResourceFilterPanel），以週曆方式呈現多條線在一週內的排程。
- [x] **FE-0403 Calendar Grid 基礎格線**：產生 7 個 day column，左側顯示 `0:00` 至 `24:00` 的時間軸刻度，並具備 sticky header。
- [x] **FE-0404 Calendar Block Layout 基礎定位**：依同日時間重疊分群（overlap clustering）與第一可用 Lane 演算法動態計算寬度與 Lane 分配，無重疊區塊佔滿 100% 寬度。
- [x] **FE-0405 Calendar Block 基礎元件**：區分生產與非生產區塊，支援代表色與鎖定/警示圖示浮動。支援上方換線時間虛線渲染（`setupPosition = 'start'`）。
- [x] **FE-0407 多項目顯示過多時的 UX 策略**：當同日重疊區塊達 4 個以上時，自動觸發 compact 模式調整文字與欄寬密度。
- [x] **FE-0408 Calendar Empty / Loading / Error 狀態**：實作排程資料加載中（Skeleton / Loading）、無資料及錯誤時的 UI 提示與 Retry 機制。
- [x] **FE-0412 Block Lock / Unlock 互動**：支援在 Popover 中鎖定與解鎖區塊，鎖定時要求填寫原因，鎖定後顯示 lock 圖示，後續重排時固定。
- [x] **FE-BADGE：狀態標籤設計系統統一**：建立共用 `Badge` 元件（`src/components/ui/Badge.tsx`），統一 soft-pill 樣式（`padding: 2px 7px`、`var(--radius-full)`、`letterSpacing: 0.06em`）。更新 BomPage、SoPage、InventoryPage、CalendarDetailPopover 全數改用 CSS token 配色，移除 hardcode 色碼。

---

## 3. 待辦事項（未完成）

### [ ] FE-0402 Calendar Toolbar 功能完善
- **日期選擇器 (Date Selection)**：支援日期選擇並自動換算所屬週，跳轉至該週週曆。
- **時間刻度切換**：提供時間刻度顯示密度選擇（例如 1 小時 / 2 小時）。
- **狀態篩選**：可擴充狀態篩選功能。
- **建議 Props 更新**：
  ```typescript
  selectedDate?: Date;
  onSelectedDateChange?: (date: Date) => void;
  timeScaleMinutes: number;
  onTimeScaleChange: (minutes: number) => void;
  ```

### [ ] FE-0403 Calendar Grid 動態刻度與格線
- **動態刻度**：依據 `timeScaleMinutes` 設定，動態顯示 60 或 120 分鐘的左側時間軸刻度與橫向背景格線（目前寫死為 120 分鐘）。

### [ ] FE-0404 Calendar Block Layout 跨日切分
- **跨日 Block 切分顯示**：當 Block 跨日（例如週一 22:00 至週二 06:00）時，自動切分成多個單日 Block 顯示（例如 Monday 22:00-24:00 與 Tuesday 00:00-06:00），以避免定位與高度計算錯誤。

### [ ] FE-0405 Calendar Block Component 細節優化
- **`setupPosition = 'end'` 渲染**：支援當 `setupPosition` 為 `'end'` 時，將準備時間虛線區顯示在 Block 的下方。
- **獨立換線 Block 樣式**：類型為 `setup` 的獨立排程區塊，需套用與內嵌換線區一致的條紋/虛線樣式（而非目前的實心灰色背景），以跟保養/故障區隔。
- **鍵盤 Focus 與 Accessibility**：補強 Keyboard Focus 的 CSS 樣式（如 Accent 框線或陰影），並為區塊按鈕提供 Accessible label（格式：`{resourceLabel}, {title}, {startTime} to {endTime}, {status}`）。

### [ ] FE-0406 Calendar Detail Popover 動作補強
- **手動 Block 動作**：針對手動建立的 Block（`source = 'manual'`），在 Popover 中提供「編輯手動 block」與「刪除手動 block」的操作按鈕。非手動 Block 不顯示刪除按鈕。

### [ ] FE-0411 手動編排 Manual Block Editor 擴充
- **編輯模式 (Edit Mode)**：表單支援帶入現有的 Block 資料，允許使用者修改線別、日期、起訖時間、類型、BOM、數量、備註及鎖定狀態。
- **動態設定值帶入**：換線準備時間（`setupMinutes`）與產能彈性係數（`flexibilityPct`）需由選取的產線或系統全域設定動態帶入（目前寫死為 30 分鐘與 10%）。

### [x] FE-0413 Calendar Rerun Schedule Action 重新排程確認
- ✅ 已作為 FE-CALENDAR-API 一部分完成（`RunConfirmModal` in `SchedulePage.tsx`）。
- 確認彈窗顯示：鎖定 Block 數量、衝突 Block 數量、排程日期範圍。
- 設定選項：品質等級（Fast/Standard/Deep）、安全庫存策略。
- 排程中：進度條 + currentPhase 文字；失敗顯示錯誤訊息；完成後自動關閉。

### [ ] FE-0410 Calendar 測試項目
- **測試框架設定**：在專案中整合測試工具（例如 Vitest + React Testing Library）。
- **關鍵測試內容**：
  - 時間定位與高度（top / height）計算
  - 重疊 Lane 分配演算法 (unit test `getPositionedBlocks`)
  - 跨日 Block 切分邏輯
  - 區塊點擊、鎖定/解鎖與編輯 callback 互動

---

---

## 3b. 管理頁面任務（依後端 API 解鎖）

### [x] FE-LINES：產線設定頁面
*解鎖條件：後端 Phase 1a 完成*
- 產線清單（`GET /api/lines?showInactive=true`），顯示名稱、類型、顏色、是否啟用（含停用狀態）。
- 新增產線：Modal 子視窗，含產線 ID、名稱、類型、顏色選擇器、工時、換線時間、最小批量、彈性係數。
- 編輯產線：右側面板，支援停用（`PUT isActive: false`）、重新啟用（`PUT isActive: true`）、永久刪除（`DELETE /permanent`）。
- 保養時段管理：在產線詳細頁中列出保養時段，支援新增 / 編輯 / 刪除（`POST/PUT/DELETE /api/lines/:lineId/maintenance`）。
- 串接後端 Phase 1a 真實 API，mock fallback 保留供離線使用。

### [x] FE-IMPORT：共用匯入 UI 元件
*解鎖條件：後端 Phase 1b 完成（匯入框架建立後）*
- 全螢幕 Overlay 三步驟精靈 `ImportWizard`（`src/features/imports/ImportWizard.tsx`）。
- Step 1：拖放或點擊上傳 `.xlsx` / `.csv`，使用 `xlsx` 套件瀏覽器端解析。
- Step 2：預覽前 5 列 + 欄位對應表（User 欄 → DTO 欄），支援模糊自動偵測（正規化後比對 key / label）。
- Step 3：POST 至後端驗證，顯示錯誤清單（含列號 / 欄位名稱 / 錯誤訊息），全通過後「確認匯入」。
- Props：`{ importType, title, onClose, onSuccess }`，可被 FE-BOM / FE-SO / FE-INV 共用。

### [x] FE-BOM：BOM + 物料管理頁面
*解鎖條件：後端 Phase 1b 完成*
- 頁內 Tab 切換：物料清單 / BOM 清單，各有獨立搜尋列與匯入按鈕。
- 物料清單：表格顯示料號、名稱、類型 Badge（RAW/WIP/FINISH）、單位、前置天數、最小採購量。
- BOM 清單：可展開列顯示子件（料號、名稱 join、用量、層級），並顯示成品週期時間、批量、安全庫存。
- 整合 `ImportWizard`，importType 分別為 `MATERIAL` / `BOM`，匯入成功後自動 reload。
- BOM 匯入 Tab 顯示提示：「請先確認物料已匯入（子件料號須存在於物料主檔）」。
- Mock fallback：`mockData.ts` 提供離線示範資料。

### [x] FE-SO：SO 訂單管理頁面
*解鎖條件：後端 Phase 1c 完成*
- SO 清單（顯示客戶、品項、需求日期、狀態）。
- 支援手動新增單筆訂單。
- 整合 `FE-IMPORT` 元件，支援 SO Excel 匯入。
- ✅ **後端 API 驗證完成**（`GET /api/so`、import validate+confirm）。
- ✅ **DTO 欄位對齊**：endpoint 改 `/so`；`lines`（非 `lineItems`）、`soDate`、`customerId`、`requiredQty`、`requiredShipDate`；SO header status 改為 `OPEN / PARTIAL / CLOSED / CANCELLED`。

### [x] FE-INV：庫存 + 預計入庫管理頁面
*解鎖條件：後端 Phase 1d 完成*
- 庫存快照清單（顯示料號、現貨量、在途量、可用量）。
- 預計入庫時序清單，支援新增 / 更新 / 取消。
- 整合 `FE-IMPORT` 元件，支援庫存 / 到貨 Excel 匯入。
- ✅ **後端 API 驗證完成**（`GET /api/inventory`、`GET /api/inventory/receipts`、INVENTORY / RECEIPT import、`POST` 新增、`PUT` 取消）。
- ✅ **DTO 欄位對齊**：snapshot endpoint 改 `/inventory`；`inTransitQty`、可用量前端計算；receipt `id`（number）、`qty`、`expectedArrivalAt`、`sourceType`、`sourceRefId`；status 改 `PLANNED`；取消改 `PUT { status: 'CANCELLED' }`（非 DELETE）。

### [x] FE-CALENDAR-API：週曆切換至真實 API
*解鎖條件：後端 Phase 4 完成*
- ✅ `scheduleModel` 新增 `getLatestPlan()`、`getPlanResult()`、`getJobStatus()`，移除硬編碼 `JOB-999` / `PLAN-2026-001`。
- ✅ `toggleWorkOrderLock` 依 `block.source === 'manual'` 分流：auto 呼叫 lock/unlock API，manual 呼叫 `updateManualBlock`。
- ✅ `useScheduleViewModel` 完整改寫：掛載時 `loadLatestPlan()` 取得最新 planId；`loadScheduleResult()` 改用 `getPlanResult(planId)`。
- ✅ `RunConfirmModal`（`SchedulePage.tsx` inline 元件）：確認模式顯示鎖定數/衝突數/日期範圍/品質選擇/安全庫存策略；執行中顯示 Job 進度條與階段說明；失敗顯示錯誤訊息。
- ✅ Mock fallback 保留（離線/demo 可用）。

---

## 4. 設計決議記錄（2026-06-21）
- **獨立「換線」手動 Block**：採用，`CalendarBlock.type` 與 `ManualCalendarBlockFormValues.type` 皆保留 `setup`，已於 FE-0404 / FE-0405 補上對應渲染樣式。
- **手動生產 Block 的 EndAt 計算權威**：後端權威計算，前端僅做表單填寫時的即時預覽，已反映於 FE-0411。
- **拖拉調整時間（drag-to-reschedule）**：本次範圍不列入，先用「點擊 Block → 開表單編輯時間」的方式。
- **單日聚焦模式**：本次範圍不列入，先只做週視圖。
- **Block 橫向 lane 分配演算法變更**：原 FE-0404 草稿公式（`lane = selectedResourceIds.indexOf(...)`，固定依選取線別數量等分寬度）改為「同日時間重疊分群」動態演算法——只有實際時間重疊的 block 才會分配到不同 lane 並等分寬度，未重疊者一律佔滿整欄寬度。
- **線別篩選 UI 由 Toolbar 移至左側垂直面板**：原 FE-0401 wireframe 將「多選項目」畫在 Toolbar 同一行，改為週曆左側獨立的垂直清單面板（新元件 `ResourceFilterPanel`）。

## 5. 後續待討論
- 多項目過多時採 compact、horizontal scroll 或 summary 的最終策略（FE-0407 已有預設行為，待實際資料量驗證後微調）
- 是否需要列印或匯出週排程
- 是否需要 mobile 專用視圖
