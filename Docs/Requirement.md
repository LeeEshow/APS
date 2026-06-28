# 排程系統設計規格書

**版本：** v1.12 Draft
**架構：** React + Node.js (Express / TypeScript) + SQLite + MCP Server
**設計日期：** 2026-06-28
**更新紀錄：**
- v1.1：演算法章節全面更新，新增混合型自動策略、非同步背景運算、Rolling Horizon、排程品質報告
- v1.2：補強交期時間定義、時序庫存、排程版本與鎖定、啟發式演算法優化、分段開發計畫
- v1.3：新增公司層級資料隔離、基礎資料沿用、匯入批次與 Azure 部署資料流建議
- v1.4：後端架構轉換為 Node.js + SQLite，並新增 MCP Server 規格支援
- v1.5：新增 §11 前端資訊面板設計規格（產能利用率前端計算、警示前端推導、移除 continueHint）
- v1.6：新增 §4.7 排程引擎升級規劃（Gap-Filling 排程、同 BOM 背靠背、Split Lot），修正現行 `buildSchedule()` 序列化貪婪指派只會往後堆疊、不會回填空檔的問題
- v1.7：新增 §11.4 前端獨立達交稽核設計（依 BOM 累積產出 vs 累積需求，與後端排程判定完全並存、互不干預，顯示於週曆日期表頭）
- v1.8：新增 §4.8 MaterialReadyScore 跨工單競料盲區問題記錄（多工單共用物料時，缺料分配缺乏明確規則，目前由 dueDateUrgency 意外決定，待後續修正）
- v1.9：新增 §4.9 工單 ID 自動生成規則改版（WO-{6 碼 16 進位}，block_id 不再疊加 planId 前綴），並重寫鎖定工單跨重新排程的延續比對機制（改用 soAndLines 比對，不再依賴可重算的固定 ID 公式）
- v1.10：撤回 §4.9 的 ID 格式改動，恢復原本的 `WO-${bomId}-${deadlineMs}` 命名規則與鎖定延續比對機制；過程中發現的「多線插入成本平手時固定偏向第一條線」問題改記錄於 §4.9 末段，留待後續討論
- v1.11：重做 §4.9 工單 ID 改版（確認 v1.10 撤回的根因跟 ID 格式無關後）。設計原則改為「ID 只負責身份識別，不夾帶業務語意」：`bomId`/`planId` 改用既有的獨立欄位，不重複編碼進 ID；新增 `note.deadlineAt` 補上原本只活在 ID 字串裡、沒有其他地方存的交期資訊
- v1.12：新增 §4.10，修正局部搜尋與 ID 產生意外共用全域 `Math.random()` 的問題（這正是 v1.11 上線後使用者觀察到「LINE-1 排程出現大缺口」的真正根因）。局部搜尋改用獨立、以 jobId 為種子的 PRNG

---

## 目錄

1. [系統概述](#1-系統概述)
2. [資料模型與 DTO 設計](#2-資料模型與-dto-設計)
3. [排程引擎 DTO](#3-排程引擎-dto)
4. [演算法設計規格](#4-演算法設計規格)
5. [警示系統設計](#5-警示系統設計)
6. [Web API 端點設計](#6-web-api-端點設計)
7. [Mock 假後端資料規格](#7-mock-假後端資料規格)
8. [學術參考文獻](#8-學術參考文獻)
9. [後續擴充規劃](#9-後續擴充規劃)
10. [分段開發計畫](#10-分段開發計畫)
11. [前端資訊面板設計規格](#11-前端資訊面板設計規格)

---

## 1. 系統概述

### 1.1 系統定位

本系統為混合式生產排程系統（MTO + 安全庫存緩衝），以客戶出貨需求（Sales Order）為驅動，透過演算法自動產生最佳化產線排程，並提供產能警示與備料提示。

### 1.2 核心目標

- 達交率最大化（主目標）
- 換線次數最小化（次目標）
- 產能利用率最佳化（參考指標）
- 安全庫存自動補產（有餘裕時執行）

### 1.3 製程範圍

> **本期範圍：** 第一製程排程（原物料 → WIP 輸出）。第二製程以第一製程 WIP 作為在途料，屬獨立排程模組，列為後續擴充。

各製程為獨立排程單元，可依序擴充：

```
製程 1 排程：原物料 → WIP
製程 2 排程：WIP → 成品
（後續可串聯為多段製程排程）
```

### 1.4 技術架構

| 層級 | 技術 |
|------|------|
| 前端 | React + MVVM 模式 |
| 後端 | Node.js (Express / TypeScript) |
| 資料庫 | SQLite |
| 排程引擎 | Node.js 背景工作執行緒 / 異步任務處理 (混合自動策略) |
| 非同步通訊 | WebSocket / SSE 推播排程進度 |
| AI 介面 | MCP (Model Context Protocol) Server (Stdio / SSE) |

### 1.5 Azure 部署資料流建議

```text
User 上傳 Excel / CSV
  → 前端預覽與欄位對應
  → Node.js Web API 接收檔案
  → 原始檔存 Azure Blob Storage
  → 建立 import_batch 並執行驗證
  → User 確認匯入
  → 寫入 company_id 範圍內的正式資料 / 快照
  → 排程 Job 進入背景非同步任務 Queue (如 BullMQ / Redis)
  → Node.js Worker 讀取 SQLite 執行排程
  → 結果、警示、品質報告寫回 SQLite
  → 前端讀取結果展示
```

建議 Azure 元件：

| 用途 | Azure 服務 |
|------|------------|
| 前後端與 MCP | Azure App Service (Linux) 或 Azure Container Apps |
| 背景排程 | Container Apps Job 或 Node.js background worker / BullMQ |
| Queue / Cache | Azure Cache for Redis (用於 BullMQ 佇列) |
| DB | SQLite 檔案 (掛載 Azure Files 持久化硬碟，並定期備份至 Azure Blob Storage) |
| 原始檔 | Azure Blob Storage |
| 身分驗證 | Microsoft Entra External ID / Azure AD B2C |

---

## 2. 資料模型與資料庫 Schema

> 本系統的資料庫實體 Table Schema 與 TypeScript DTO 定義已整合移至獨立的排程 DTO 規格文件 [Schedule-DTO.md](Schedule-DTO.md) 中維護，以作為資料儲存與前後端對接的唯一合約來源。

---

## 3. 排程引擎 DTO

> 本章節已與基礎資料 DTO 一併移至獨立的排程 DTO 規格文件 [Schedule-DTO.md](Schedule-DTO.md) 維護，以作為前後端對接的唯一合約來源。

---

## 4. 演算法設計規格

### 4.1 整體架構：混合自動策略（Matheuristic）

本系統採用**混合型演算法（Matheuristic）**，不需 User 手動選擇演算法，系統依工單規模自動決定策略組合。架構如下：

```
ScheduleEngine
├── WorkloadEvaluator          ← 依工單數自動分級
├── HeuristicSolver            ← 永遠先執行，產生初始解
├── ILPSolver (Warm Start)     ← 接收初始解繼續精煉
├── TimeBudgetController       ← 依 QualityLevel 控制時間
├── RollingHorizonController   ← 可選，分段求解長區間
└── QualityReporter            ← 以業務指標回報解的品質
```

#### 自動策略分級（依工單數）

| 工單數 | 自動策略 | Fast 時限 | Standard 時限 | Deep |
|--------|----------|-----------|---------------|------|
| ≤ 50 | 直接 ILP（冷啟動） | 1 min | 5 min | 無上限 |
| 51 ~ 300 | 啟發式 Warm Start + ILP | 1 min | 5 min | 無上限 |
| > 300 | 啟發式主導 + ILP 局部精煉 | 1 min | 5 min | 無上限 |

> 閾值為可設定參數，可依實測調整。

#### 非同步背景執行流程

```
1. POST /api/schedule/run
   → 立即回傳 { jobId, status: "QUEUED" }

2. Worker Service 背景執行排程引擎
   → 即時更新 job status、progress、currentBest

3. 前端輪詢 GET /api/schedule/jobs/{jobId}/status
   或 WebSocket 訂閱即時推播

4. 完成後 status 變為 COMPLETED
   → 前端取得完整結果 GET /api/schedule/{jobId}/result
```

---

### 4.2 Rolling Horizon（滾動排程）

適用於排程區間超過 2 週，或希望近期精確、遠期彈性的情境。

```
概念：不一次排完整個月，改以滾動視窗分段求解

設定範例：WindowDays = 7, StepDays = 7

執行流程：
  第 1 輪：排 Day 1~7   → 精確 ILP 求解
  第 2 輪：排 Day 8~14  → 以第 1 輪結果為 WIP 基礎，繼續求解
  第 3 輪：排 Day 15~21 → 依此類推
  ...

優點：
  - 每輪求解規模小，速度快
  - 近期排程精確，遠期保留彈性
  - 插單或緊急調整只需重排當前視窗，不影響全局
```

---

### 4.3 前處理（Phase 0）——共用

#### Step 0.1 淨需求計算（Net Requirement）

```
// 安全庫存扣抵規則：
AvailableForSO = MAX( OnHand - SafetyStock, 0 )
NetQty(bom)    = MAX( SO_Demand - AvailableForSO, 0 )

// 時序庫存可用性：
// 排程某一時間點 t 可用量需加入 expected_arrival_at <= t 的預計入庫
AvailableAt(material, t) =
    OnHand - Reserved
  + Σ ReceiptPlan.qty where expected_arrival_at <= t and status = PLANNED
```

#### Step 0.2 工單產生

```
// 若 NetQty > 0 → 產生工單
WorkOrder = {
    WoId            : UUID,
    BomId           : bom_id,
    TotalQty        : NetQty,
    RequiredShipDate: SO.RequiredShipDate,
    DeadlineAt      : SO.RequiredShipDate + SO.RequiredShipTime,
    Status          : PENDING
}

// 同一 BOM 不同交期 → 各自產生獨立工單（保留交期資訊）
// 同一 BOM 相同交期 → 合併為單一工單
```

#### Step 0.3 Backward Scheduling（逆推最晚開工日）

```
// 每日淨可用工時（扣除保養）
DailyNetMinutes(line, date) = DailyAvailableHours × 60 - Σ MaintenanceMin(date)

// 工單在單一產線所需工作分鐘
WoMinutes(wo) = CEIL( wo.TotalQty × BOM.CycleTimeSec / 60 )

// 最晚開工日逆推（保守估計，不含換線）
LatestStartDate(wo) = DeadlineAt - CEIL( WoMinutes / DailyNetMinutes )

// 風險標記
if LatestStartDate < ScheduleStartDate → Alert: DELIVERY_RISK
```

#### Step 0.4 BOM 相似度矩陣

```
// Jaccard Similarity（決定工單相鄰排列的換線分組優先性）
Similarity(bom_i, bom_j) =
    |Components(bom_i) ∩ Components(bom_j)| / |Components(bom_i) ∪ Components(bom_j)|

// 建立 N×N 矩陣，N = 本次排程涉及的 BOM 數
```

> 第一版可先用 Jaccard Similarity 估算換線親和度；後續若現場提供不同 BOM 之間的實際換線時間，可升級為 `setup_matrix[from_bom][to_bom]`，支援 A→B 與 B→A 不同成本。

#### Step 0.5 鎖定工單載入

```
LockedSlots = 已確認、已備料、已開工或 User 手動鎖定的工單

排程引擎初始化每條產線時間軸時：
  1. 先放入保養時段
  2. 再放入 LockedSlots
  3. 後續啟發式與 ILP 只能使用剩餘可排空間
```

---

### 4.4 Phase A——啟發式求解（Heuristic）

永遠先執行，產生初始可行解。工單數少時此解即為最終輸出；工單數多時作為 ILP 的 Warm Start。

#### Step A.1 工單排序（Priority Score）

```
// 第一版可用 EDD 作為基礎，並保留可調權重擴充。
DueDateUrgency      = 1 / MAX( hours_until(LatestStartDate), 1 )
MaterialReadyScore  = BOM 子件在 LatestStartDate 前可用比例
SetupAffinity       = 與各產線 LastBom 的最大相似度
ProcessingMinutes   = WoMinutes(wo)

PriorityScore =
    α × DueDateUrgency
  + β × MaterialReadyScore
  + γ × SetupAffinity
  + δ × ProcessingMinutes

排序方式：
  PriorityScore DESC
  DeadlineAt ASC
  ProcessingMinutes DESC
```

#### Step A.2 插入式工單分配（多產線）

```
for each wo in sorted WorkOrders:

    urgency = (LatestStartDate - ScheduleStartDate).TotalDays

    if urgency <= UrgencyThreshold:  // 預設 2 天，可設定
        // 緊急工單：分拆到多條產線同時生產
        splitLines = MIN( CEIL(wo.TotalQty / SingleLineFeasibleQty), ActiveLines.Count )
        → 產生候選分拆方案
    else:
        → 產生不分拆方案

    // 對每個候選方案，嘗試插入每條產線的可行位置
    best = null
    for each candidate in CandidatePlans:
        for each line in ActiveLines:
            for each feasible_position in line.timeline:
                cost = InsertionCost(candidate, line, feasible_position)
                best = MIN_BY(cost)

    Apply(best)

// 分拆最小批量限制
SubWoQty >= MAX( BOM.MinLotSize, Line.MinLotSize )

// 插入成本：
InsertionCost =
    w1 × LateMinutes
  + w2 × AddedSetupMinutes
  + w3 × AddedIdleMinutes
  + w4 × SplitPenalty
  - w5 × SetupAffinity
```

#### Step A.3 時間槽填充（分鐘精度）

```
for each sub_wo assigned to line:

    // 換線時間插入（前後 BOM 不同時）
    if LastBom[line] ≠ sub_wo.BomId:
        InsertSetupSlot(line, SetupTimeMin)
        LinePointer[line] += SetupTimeMin

    // 生產時間計算
    ProductionMin = CEIL( sub_wo.Qty × CycleTimeSec / 60 )
    StartTime     = NextAvailableSlot(line, ProductionMin)   // 自動跳過保養時段
    EndTime       = StartTime + ProductionMin

    // 記錄（內部分鐘精度，呈現以 30 分鐘為單位）
    sub_wo.PlannedStartTime = StartTime
    sub_wo.PlannedEndTime   = EndTime
    sub_wo.IsLate           = EndTime > DeadlineAt (in minutes)
```

#### Step A.4 Local Search 微調（Swap / Relocate / Merge）

```
// 對每條產線嘗試改善目標函數值，先做成本低且容易實作的鄰域搜尋。
repeat until no_improvement or iteration > MaxIter (預設 500):
    1. Swap：交換同一產線兩個工單順序
    2. Relocate：將工單移到同線或其他線的另一個可行位置
    3. SplitMerge：若分拆工單造成額外換線且交期仍可達成，嘗試合併回單線

// 目標函數：
F =
    w1 × Σ LateMinutes
  + w2 × SetupCount × SetupTimeMin
  + w3 × Σ IdleMinutes
  + w4 × SplitCount
  - w5 × UtilizationPct
```

#### Step A.5 安全庫存補產

```
// 安全庫存視為低優先級需求，而不是與 SO 同等級競爭。
for each bom:
    Gap = MAX( SafetyStock - ProjectedOnHand, 0 )
    if Gap > 0:
        產生安全庫存工單（WoType = SafetyStock）
        Priority = SafetyStockPriority

SafetyStockPolicy:
  ReplenishIfCapacity：SO 排完後有餘裕才排入
  AlwaysReplenish：納入低優先級排程，可使用產能彈性但不可犧牲 SO 達交
  Skip：不產生安全庫存工單，只產生藍色警示
```

---

### 4.5 Phase B——ILP 精煉（Warm Start）

以 Phase A 的結果作為初始解，由求解器繼續搜尋更好的解。

#### 決策變數

```
x[i][l]     ∈ {0,1}    工單 i 是否分配到產線 l
qty[i][l]   ∈ Z+       工單 i 分配到產線 l 的生產數量
start[i][l] ∈ Z+       工單 i 在產線 l 的開始時刻（分鐘，相對排程起點）
y[i][j][l]  ∈ {0,1}    產線 l 上工單 i 緊接工單 j（換線判斷）
late[i]     ∈ Z+       工單 i 的遲交分鐘數
```

#### 目標函數

```
Minimize F =
    w1 × Σ_i late[i]
  + w2 × Σ_l Σ_{i≠j} y[i][j][l] × SetupTimeMin
  + w3 × Σ_l idle[l]
  + w4 × Σ_i split[i]
  - w5 × (Σ_l Σ_i qty[i][l] × CycleTimeSec) / TotalCapacitySec
```

#### 約束條件

```
C1. 每工單總產量滿足淨需求
    Σ_l qty[i][l] = NetQty[i]  ∀i

C2. 產線每日產能上限（含彈性）
    Σ_i (qty[i][l] × CT[i] / 60) + Σ 換線時間 ≤ DailyCapacity[l] × (1 + Flex%)  ∀l,day

C3. 最小批量
    qty[i][l] ≥ x[i][l] × MinLotSize[bom_i]  ∀i,l

C4. 換線邏輯（Big-M 線性化）
    start[j][l] ≥ start[i][l] + ProductionMin[i][l] + y[i][j][l] × SetupTimeMin - M×(1-y[i][j][l])
    Σ_{j≠i} y[i][j][l] = x[i][l]  ∀i,l

C5. 遲交計算
    late[i] ≥ max_l(start[i][l] + ProductionMin[i][l]) - DeadlineMin[i]
    late[i] ≥ 0

C6. 保養時段不可用（Big-M 線性化）
    start[i][l] + ProductionMin[i][l] ≤ MaintenanceStart[l][m]  OR
    start[i][l] ≥ MaintenanceEnd[l][m]  ∀i,l,m

C7. 鎖定工單不可移動
    locked work order 的 line、start、end 固定
    其他工單不得與 locked slot 重疊
```

#### 求解器建議

- 首選：**@highs-js/node (HiGHS WebAssembly)** — 開源，將強大的 HiGHS 求解器編譯為 WASM 在 Node.js 中執行，免去本機安裝二進位檔的麻煩，支援完整。
- 備選：**javascript-lp-solver** — 純 JavaScript 實現，適合輕量級的線性規劃與混合整數規劃。
- 外部二進位呼叫：使用 Node.js `child_process` 直接呼叫本機安裝的 **highs** 或 **cbc** 二進位執行檔以獲得極致效能。
- 大規模（> 300 工單）：搭配 Rolling Horizon 分段求解，避免變數爆炸。
- 實作建議：第一版以啟發式 + Local Search 為主；ILP 先限制在小規模或 Rolling Horizon 的局部視窗，避免 `y[i][j][l]` 造成 O(n² × lines) 變數爆炸。

---

### 4.6 品質報告產生邏輯

```
達交率（後端計算）：
    DeliveryRatePct = 準時完工工單數 / 總工單數 × 100
    // §4.7.4 Split Lot 實作後，「總工單數」採實際寫入 schedule 的項目數，
    // 而非原始 orders.length——拆批後的每一段都各自計入分母

換線次數下界（後端計算，用於估計可改善空間）：
    SetupCountLowerBound = Σ_line MAX(0, DistinctBomOnLine(line) - 1)
    // 若尚未分線，可用 MAX(0, DistinctBomTotal - ActiveLineCount) 作為粗估下界

產能利用率（前端計算，見 §11.1）：
    UtilizationPct = Σ ProductionBlockMinutes / Σ (dailyAvailableHours × 7 × 60) × 100
    // 後端不計算此值；前端由 calendarBlocks + lines.dailyAvailableHours 即時推算

可改善提示（ContinueHint）：
    ⛔ 本期移除。需要優化引擎支援 incremental improvement 並回報可改善幅度，
    當前排程引擎不提供此資訊。Phase 4 完成 TimeBudgetController 後可重新評估。
```

---

### 4.7 排程引擎升級規劃（Gap-Filling 排程）— v1.6 New

#### 4.7.0 現況問題（與現行實作的落差）

目前 `backend/src/workers/scheduleWorker.ts` 的 `buildSchedule()` 是**序列化單向貪婪指派**：

```
for each wo in sorted WorkOrders:
    for each line in ActiveLines:
        candidateStart = MAX( lineAvailableMs[line], materialAvailableMs )
        // 撞到 busy interval（保養 / 鎖定 / 已排定工單）就直接跳到 busy.end，
        // 純粹往後堆，不會検查 lineAvailableMs 之前是否還有更早的空檔
        ...
    指派到 insertion cost 最低的產線
    lineAvailableMs[bestLine] = candidateEnd   // 只會往後推進，不會回填
```

問題：
1. 一旦某張工單因物料晚到或避讓保養而被排到很晚的時間點，它與「前一張工單結束」之間留下的產線空檔，**沒有任何機制讓後面的工單回頭塞進去**——因為所有工單只跑一次 for-loop，排完就不會回顧。
2. 合併規則（Step 0.2）只認「同 BOM + 同交期」，同一 BOM 不同交期的兩張工單即使排到同一條線、即使中間沒有別的工單卡著，也不會被視為「可以背靠背執行」，仍可能被插入不相關的換線。
3. 一張工單目前只能整批指派到單一產線的單一連續區段，無法拆批利用零碎空檔。

這與本文件 §4.4 Step A.2／A.4 原先描述的「分拆到多條產線」「SplitMerge 局部搜尋」設計意圖不符——**規格本來就要求這些能力，但目前實作從未落地**。本節是把這個落差補上的具體技術設計。

#### 4.7.1 資料結構：產線時間軸（LineTimeline）

把現有的 `BusyInterval`（保養 + 鎖定 block）概念擴充成「該條線在排程區間內的完整佔用表」，**已排定的生產工單也會即時加入這張表**，而不是只用一個 `lineAvailableMs` 游標代表「目前排到哪裡」：

```
LineTimeline(line) = 已排序的區間陣列，元素為：
    { start: ms, end: ms, type: 'MAINTENANCE' | 'MANUAL_BLOCK' | 'PRODUCTION', woId?, bomId? }

// 衍生函式：找出該時間軸上所有「可插入空檔」
FindGaps(timeline, horizonStart, horizonEnd):
    gaps = []
    cursor = horizonStart
    for interval in timeline (按 start 排序):
        if interval.start > cursor:
            gaps.push({ start: cursor, end: interval.start })
        cursor = MAX(cursor, interval.end)
    if cursor < horizonEnd:
        gaps.push({ start: cursor, end: horizonEnd })
    return gaps   // 包含「目前線尾之後」這個無上限空檔
```

`lineAvailableMs` 這個游標**保留**作為「最後一個空檔的起點」的特例，不需要丟棄既有結構，只是新增「往前找空檔」這一步。

#### 4.7.2 插入成本計算：改為「逐空檔評估」

`buildSchedule()` 內層迴圈（現行 [scheduleWorker.ts:808](../backend/src/workers/scheduleWorker.ts) 的 `for (const line of lines)`）改為兩層：

```
for each wo in orders:
    for each line in lines:
        gaps = FindGaps(LineTimeline(line), startMs, endMs)
        for each gap in gaps:
            candidateStart = MAX( gap.start, materialAvailableMs )
            candidateEnd   = candidateStart + setupMs + durationMs
            if candidateEnd > gap.end:
                continue   // 這個空檔塞不下完整工單，留給 4.7.4 的 Split Lot 處理
            cost = InsertionCost(line, gap, candidateStart, candidateEnd, wo)
            keep MIN_BY(cost)
    指派到全域成本最低的 (line, gap) 組合
    LineTimeline(bestLine).insert({ start: candidateStart, end: candidateEnd, type: 'PRODUCTION', woId: wo.woId, bomId: wo.bomId })
```

**InsertionCost 公式維持 §4.4 Step A.2 既有結構，新增一項 GapWasteScore：**

```
InsertionCost =
    w1 × LateMinutes
  + w2 × AddedSetupMinutes
  + w3 × AddedIdleMinutes        // 只算「前段等待」：candidateStart - gap.start，真正回不來的浪費
  + w4 × SplitPenalty
  + w6 × GapWasteScore           // 插入後在空檔尾端留下的零碎空檔，二元懲罰
  - w5 × SetupAffinity

// GapWasteScore：避免「為了搶最早空檔，把一個大空檔切成兩個更難用的小空檔」
// 門檻採動態值，以該產線的換線時間為基準，而非寫死的分鐘數：
FragmentThresholdMin(line) = 2 × line.setupTimeMin
  // 剩餘空檔小於「2 倍換線時間」時，代表這個碎片連塞一張小工單再換線都不夠划算，
  // 視為零碎空檔給予額外懲罰；門檻隨各產線的換線設定自動調整，不需要另外維護全域常數

GapWasteScore = (isBoundedGap AND 0 < gap.end - candidateEnd < FragmentThresholdMin(line)) ? 1 : 0
  // 注意：AddedIdleMinutes 與 GapWasteScore 故意分開算，不要把「空檔尾端剩餘量」同時做線性與二元兩次扣分——
  // 早期草稿曾把兩者疊加，造成「線尾無上限空檔」(trailing 視為 0) 比「本週內有限空檔」(trailing 要算分) 更便宜，
  // 演算法因此把工單錯誤地推到下一週。修正後 AddedIdleMinutes 只看前段等待，
  // 空檔尾端剩餘量「夠大」完全不扣分（留給之後的工單用），只有小到沒人能用時才透過 GapWasteScore 扣固定分。
```

> `w6` 預設值建議 `0.1`，與既有 `w3IdleCost` 同量級，可在 `weights` 參數中調整。

#### 4.7.3 同 BOM 背靠背（Back-to-Back Affinity）

現行 `lineLastBomId` + Jaccard 相似度只影響「挑哪條線」，現在要讓它也影響「挑哪個空檔」：

```
// 在 4.7.2 的 InsertionCost 計算中：
isBackToBack = (lastBomId[line] === wo.bomId) AND (candidateStart === gap.start)
  // 必須是「同 BOM」且「緊接在 gap 起點」（中間沒有等待物料的前段閒置），否則不算背靠背

if isBackToBack:
    effectiveSetupTimeMin = 0      // 同 BOM 視為免換線，連需要的時間量都跟著變短
    effectiveSetupAffinity = 1.0   // 等同 Jaccard 滿分
else:
    effectiveSetupTimeMin = line.setupTimeMin
    effectiveSetupAffinity = SetupAffinity (Jaccard)

candidateEnd = candidateStart + effectiveSetupTimeMin × 60000 + durationMs
  // 注意：要先判斷 isBackToBack 才能算 candidateEnd，
  // 免換線後需要的時間更短，才有機會塞進「剛好大小」的空檔
```

實作上不需要新的資料結構，`lastBomId[line]` 沿用現有的 `lineLastBomId` Map，只是現在額外多檢查 `candidateStart === gap.start` 這個條件（這個資訊已經在 `LineTimeline` 裡，不需要額外查詢）。

> 注意：這只解決「演算法挑選時會優先讓同 BOM 接續」，**不會**主動把已排定的工單重新排列去製造背靠背機會——那是 §4.4 Step A.4 Local Search（Swap / Relocate）要負責的事，背靠背親和度只是讓 Swap 鄰域搜尋「更容易往對的方向移動」。

#### 4.7.4 Split Lot（拆批填縫）

**觸發條件（實作後修正）：** 草稿原本設計的觸發條件是「所有空檔都塞不下完整工單」，但這個條件實際上永遠不會成立——因為 4.7.1 的 `FindGaps` 一定會回傳一個無上限的線尾空檔，任何有限大小的工單都「塞得進去」，只是可能很晚。

因此實際觸發條件改為：**單一插入的結果會遲交（`bestLateMin > 0`）時，才嘗試計算拆批方案；只有當拆批後最晚一段的完工時間比單一插入的結果更早，才採用拆批，否則維持原本的單一插入。**

**設計決策：拆批 = 直接生成多張獨立工單，不引入「同一邏輯工單的多個 segment」概念。**（與草稿一致）但實作時機不同：不是在 Step 0.2 工單產生階段預先決定，而是在 `buildSchedule()` 指派迴圈裡，發現某張工單的最佳單一插入結果會遲交時，才即時嘗試拆批（因為「能不能拆得好」取決於當下各產線的即時空檔狀況，在 Step 0.2 階段還無法得知）：

```
// 在算出 bestLineId / bestStart / bestEnd（單一插入的最佳結果）之後：
if bestLateMin > 0:
    candidates = []
    for line in lines:
        gaps = FindGaps(LineTimeline(line), startMs, Infinity)
                 .filter(g => isBounded(g) AND g.start < wo.deadlineMs)
        candidates.push(...gaps as { line, gap })
    candidates.sort by gap.start ASC   // 由早到晚依序嘗試填，不是依空檔大小排序

    remainingQty = wo.qty
    segments = []
    for { line, gap } in candidates:
        if remainingQty <= 0: break
        candidateStart = MAX(gap.start, materialAvailableMs)
        capacityMs = gap.end - candidateStart - line.setupTimeMin × 60000
        if capacityMs <= 0: continue
        segQty = MIN( remainingQty, FLOOR(capacityMs / (bom.cycleTimeSec × 1000)) )
        if segQty < MAX(bom.minLotSize, line.minLotSize): continue   // 低於最小批量的空檔放棄
        segments.push({ line, qty: segQty, start: candidateStart, end: candidateStart + setupMs + segQty×cycleTimeSec×1000 })
        remainingQty -= segQty

    if remainingQty > 0: split = null   // 拆不完，放棄拆批
    else if MAX(segments.map(s => s.end)) >= bestEnd: split = null   // 拆了也沒有比單一插入更早完工，不值得拆
    else: 採用 split，每段各自產生一張獨立工單 `${wo.woId}-SPLIT${idx}`
```

**資料模型影響：無。** 每個 segment 就是一張普通的 `WorkOrder` → 一筆普通的 `manual_block`，套用現有的 `block_id = ${planId}-${woId}` 命名規則、現有的 `schedule_work_order_lock`（以 `wo_id` 為鎖定單位）即可，不需要新增 `splitGroupId` 之類的欄位，也不用改鎖定語意。前端完全不需要額外的「同一工單多段」視覺設計——`CalendarGrid.tsx` 直接把它們當成兩張普通工單渲染就符合預期。

**代價：** 達交率等指標統計時，會把同一個原始需求的兩段拆批工單算成兩筆獨立工單（而不是一筆）。為了讓 `DeliveryRatePct` 的分母與實際排定的工單數一致，§4.6 的計算改用「實際寫入 `schedule` 的項目數」作分母，而不是原始 `orders.length`。若日後要追溯「這兩張工單其實來自同一個淨需求」，需要從 `soAndLines` 反查，而不是靠 `woId` 命名規則（`-SPLITn` 後綴僅供除錯辨識，不是正式關聯鍵）。

**最小批量保護：** `SubWoQty >= MAX(BOM.MinLotSize, Line.MinLotSize)`（沿用 §4.4 Step A.2 既有規則），避免拆出不符合產線最小生產批量的零碎批次。

**目前未處理的邊界情況：** 拆批時固定收取每段的全額換線時間，不會跟 4.7.3 的同 BOM 背靠背折扣互動（即使某段恰好接在同 BOM 工單後面，仍會被當成需要換線）。這在大多數情況影響很小，但若日後發現拆批頻繁與背靠背场景重疊，可以再補上這個互動。

#### 4.7.5 實作狀態

三項已於 `backend/src/workers/scheduleWorker.ts` 的 `buildSchedule()` 全數實作完成：

| 項目 | 狀態 | 實際影響範圍 |
|---|---|---|
| Gap-Filling（§4.7.1, 4.7.2） | ✅ 已實作 | `lineTimeline` 取代 `lineAvailableMs`；新增 `findGaps()`；插入成本改為逐空檔評估 |
| 同 BOM 背靠背（§4.7.3） | ✅ 已實作 | InsertionCost 內新增 `isBackToBack` 判斷分支 |
| Split Lot（§4.7.4） | ✅ 已實作 | 新增 `trySplitLot()`，作為單一插入會遲交時的 runtime fallback；不動 schema、不動前端渲染 |

實作過程中發現並修正一個設計疏漏：原草稿的 `AddedIdleMinutes` 同時把「空檔尾端剩餘量」與 `GapWasteScore` 重複扣分，導致「線尾無上限空檔」（trailing 視為 0）比「本週內的有限空檔」更便宜，使工單被錯誤地推到下一個排程週期之外。修正後 `AddedIdleMinutes` 只計算前段等待，空檔尾端剩餘量只透過 `GapWasteScore` 做二元懲罰，詳見 §4.7.2。

> §4.4 Step A.2 與 Step A.4 描述的「分拆到多條產線」「SplitMerge」設計意圖，已透過本節三項改動對應到實際程式碼；§4.4 原文保留作為演算法設計背景，不再額外更新。

---

### 4.8 MaterialReadyScore 跨工單競料盲區 — 待修正（已記錄，未實作）

**問題現象：** 多張工單共用同一個物料時，若該物料的總需求量超過庫存，缺口必然落在某一張工單身上——這本身合理（料真的不夠），但**目前落在哪一張身上是不可控的副作用，不是刻意的決策**。

**根因：** §4.3 Step 0.1 / §4.4 Step A.1 的 `MaterialReadyScore` 在 PREPROCESS 階段，是**每張工單各自獨立**對著同一份未扣帳的 `inventoryMap` 快照去檢查「我需要的料夠不夠」，完全沒有考慮「其他工單也會跟我搶同一批料」。實測案例：

```
IC-006 庫存 5000
工單A1 需求 2400  → MaterialReadyScore = 1.0（獨立檢查時看起來夠）
工單B  需求 1500  → MaterialReadyScore = 1.0（獨立檢查時看起來夠）
工單A2 需求 1600  → MaterialReadyScore = 1.0（獨立檢查時看起來夠）
總需求 5500 > 庫存 5000，缺口 500 一定會發生在某一張工單上
```

三張工單的 `MaterialReadyScore` 全部顯示 1.0（看起來都沒問題），直到 `buildSchedule()` 依優先序真正依序扣帳，才會在排到第三張時才發現「料已經被前面兩張用掉了」。目前決定「缺口算在誰頭上」的實際上只有 `dueDateUrgency`（由 `latestStartDate` 反推的緊急度），跟「這張工單能不能承受缺料」完全無關。

**可能的修正方向（待下一輪討論決定，本次只記錄問題，不实作）：**

1. **依序模擬扣帳：** 把 `MaterialReadyScore` 的計算改成依照初步排序（例如先用 `dueDateUrgency` 排序），依序模擬扣帳，後面的工單檢查時用「已被前面工單扣過的庫存」而不是原始快照。這樣至少能讓排序「知道」自己可能搶不到料，而不是大家都誤判成 1.0。
2. **明確的缺料分配規則：** 當總需求超過庫存時，制定規則決定優先犧牲誰（例如：犧牲 SafetyStockPolicy 產生的低優先級工單、犧牲交期最晚的工單、或犧牲數量最小的工單以降低總體影響）。
3. **這兩者可以疊加：** 先用方向 1 讓排序看到真實的物料競爭狀況，再用方向 2 在分數打平或衝突時決定取捨。

**影響範圍：** 只動 `scheduleWorker.ts` 的 `run()` 內 Step 0.1/A.1 物料可用率計算區塊（產生 `WorkOrder.materialReadyScore` 的迴圈），不影響 §4.7 已實作的 Gap-Filling / 背靠背 / Split Lot。

---

### 4.9 工單 ID 自動生成規則改版 — ✅ 已實作（第二版，設計原則修正）

**設計原則：ID 只負責身份識別，不夾帶任何業務語意。** 第一版改動曾經一併撤回過（見下方「歷史」），原因是第一版改完才發現「改 ID」牽連了至少四種不同性質的隱性契約。這次重做之前，先把問題盤點清楚：

| 業務資料 | 原本怎麼存 | 現在怎麼存 |
|---|---|---|
| `bomId` | 編碼進 `woId` 字串 + `manual_block.bom_id` 欄位（重複） | 只用 `manual_block.bom_id` 欄位 |
| `planId` | 編碼進 `block_id` 字串（`${planId}-${woId}`） + `manual_block.plan_id` 欄位（重複） | 只用 `manual_block.plan_id` 欄位 |
| `deadlineAt`（交期） | **只**編碼進 `woId` 字串，沒有其他地方存 | 新增存進 `note.deadlineAt`（之前 `ScheduledItem.deadlineAt` 早就算出來了，只是從未寫入資料庫） |

**新格式：**

```
woId     = WO-{6 碼 16 進位大寫}              例如 WO-7F2A9C
                                                （16^6 ≈ 1677 萬種組合，碰撞機率極低；
                                                 仍會查詢 manual_block 確認不重複才採用）
block_id = woId                                不疊加任何前綴，plan_id 已經是獨立欄位，不需要重複編碼
拆批段落 = {woId}-{2 碼 16 進位批次號}         例如 WO-7F2A9C-01、WO-7F2A9C-02
```

**鎖定工單跨重新排程的延續比對機制：** 改用 `note.soAndLines`（SO 來源明細）比對，不依賴 ID 格式。重新排程前，先掃過上一版計畫所有已鎖定的 PRODUCTION 區塊，把它們的 `soId::lineNo` 收集成一個集合；產生新一輪需求分組時，若這組需求的 SO 明細**全部**已經在這個集合裡，視為「已鎖定，不重新排程」。

**建立新計畫版本時的鎖定明細複製：** `block_id` 是全域 PRIMARY KEY，複製到新版本時必須產生新 ID（不能像舊版那樣靠字串切割 `planId` 前綴重組，因為 `block_id` 現在根本不含 `planId`）。複製邏輯記錄「舊 `block_id` → 新 `block_id`」的對應表，複製 `schedule_work_order_lock` 明細時，把 `wo_id` 也換成對應的新 ID。

**驗證結果：** 重新跑一次排程，`block_id` 確認是純 `WO-{6碼}` 格式、`plan_id` 是獨立欄位、`note.deadlineAt` 正確帶出；鎖定一張工單後觸發 reschedule，鎖定的工單 ID 維持不變、其餘未鎖定工單換成新的隨機 ID，執行日誌正確顯示「需求（BOM B003，交期 ...）在前一版計畫中已鎖定，不參與本次重新排程尋優」。

---

**歷史：第一版改動曾經短暫撤回過。**

第一版只解決了「ID 太長太難讀」，做法是 `woId = WO-{6碼}`、`block_id = woId`，但沒有先盤點清楚「原本 ID 字串裡夾帶的業務資料還能不能透過其他管道取得」。改完後在雙產線情境下觀察到排程把所有工單幾乎都堆在同一條線、另一條線大量閒置；經排查，這個現象其實是 §4.7.2 InsertionCost 公式本身的既有限制（多條規格相同的產線在沒有遲交、沒有閒置差異時，插入成本會打平，平手時迴圈固定挑陣列裡第一條線），**跟 ID 格式改動本身無關**，但使用者當下選擇先撤回觀察，重新確認問題根因後才定案這次的第二版。

**待討論的後續問題（非 ID 格式相關）：** 多條規格相同的產線之間，插入成本沒有任何鼓勵「分散負載」的訊號，平手時的 tie-breaker 也只是死板地照陣列順序選第一條線。這個觀察記錄於此，留待下一輪演算法討論決定修法方向。

---

### 4.10 局部搜尋與 ID 產生共用全域亂數源 — ✅ 已修正

**問題現象：** §4.9 第二版改完後，使用者回報「同樣的需求、同樣的初始排序，改 ID 之後 LINE-1 排程多了一個 36 小時的大缺口」。比對兩次執行日誌發現：兩次的 `初始工單排程順序`（依 PriorityScore 排序、不涉及任何隨機性）完全一致，但**局部搜尋跑完 60 次迭代後的最終順序卻不同**，導致貪婪指派出來的結果一邊連續、一邊有大缺口。

**根因：** `Math.random()` 是 JavaScript 整個程式唯一一份的全域 PRNG。`generateShortId()`（§4.9）在 PREPROCESS 階段，每張工單都會呼叫它來產生隨機碼，這些呼叫發生在局部搜尋迴圈**之前**。多消耗掉幾次 `Math.random()`，就把後面局部搜尋「隨機選兩個位置做 Swap」實際抽到的數字序列整個往後推移——同樣的初始排序，兩次執行因此走上完全不同的搜尋路徑，找到的最終解自然不同。這不是排程邏輯被改錯，是兩段不相關的程式碼意外共用了同一份隱性全域狀態。

**修法：** 新增 `createSeededRandom()`（mulberry32 演算法）與 `hashStringToSeed(jobId)`，讓局部搜尋的 Swap 鄰域改用**獨立於 `Math.random()` 的亂數源**，種子直接從 `jobId` 字串雜湊算出，跟 ID 產生、`Date.now()` 等其他用途完全脫鉤。副作用：同一個 `jobId` 重跑會得到一致的搜尋軌跡，方便除錯。

**驗證結果：** 連續兩次呼叫相同參數的排程（不同 `jobId`），LINE-1 都排得完全連續、沒有缺口——雖然兩次最終的工單順序不同（隨機搜尋探索路徑本來就會因 `jobId` 不同而不同，這是預期行為），但都找到了緊密排滿的解，不再出現因亂數狀態污染而搜不到好解的情況。

**影響範圍：** `scheduleWorker.ts` 新增兩個工具函式，並把 `for (let iter ...)` 迴圈內的兩處 `Math.random()` 換成 `localSearchRandom()`。不影響 InsertionCost、Gap-Filling、Split Lot 等核心邏輯。

---

## 5. 警示系統設計

| 等級 | 類型 | 觸發條件 | 訊息範例 | 建議行動 |
|------|------|----------|----------|----------|
| 🔴 紅 | 無法達交 | 即使全線投入，工單最早完工 > 出貨日 | WO-001 缺口 8H，無法準時達交 | 協商交期 / 外包 |
| 🟡 黃 | 達交風險 | LatestStartDate 距今 ≤ 2 天 | WO-002 餘裕 1 天，已優先排入 | 確認產線狀態 |
| 🟠 橙 | 備料不足 | BOM Explosion 後子件庫存 < 需求量 | 料號 M-001 缺 500 pcs，需 3 日到料 | 啟動採購 |
| 🔵 藍 | 安全庫存偏低 | 排程結束後 OnHand < SafetyStock | BOM-A 安全庫存缺 200 pcs | 有餘裕時補產 |

---

## 6. Web API 端點設計

> 本系統為單人使用系統，API 無須進行公司隔離驗證，預設處理全域的排程與主資料。

### 6.0 檔案匯入管理

| Method | Endpoint | 說明 |
|--------|----------|------|
| GET | /api/imports | 取得匯入批次清單 |
| POST | /api/imports/upload | 上傳 Excel / CSV，建立匯入批次 |
| GET | /api/imports/{batchId} | 取得匯入批次狀態、統計與預覽 |
| GET | /api/imports/{batchId}/errors | 取得匯入驗證錯誤 |
| POST | /api/imports/{batchId}/confirm | 確認匯入並寫入正式資料或快照 |
| DELETE | /api/imports/{batchId} | 取消匯入批次 |

### 6.1 BOM 管理

| Method | Endpoint | 說明 |
|--------|----------|------|
| GET | /api/bom | 取得所有 BOM 清單 |
| GET | /api/bom/{bomId} | 取得單一 BOM（含子件） |
| POST | /api/bom | 新增 BOM |
| PUT | /api/bom/{bomId} | 更新 BOM |
| DELETE | /api/bom/{bomId} | 停用 BOM（軟刪除） |

### 6.2 庫存管理

| Method | Endpoint | 說明 |
|--------|----------|------|
| GET | /api/inventory | 取得庫存清單（可依料號/倉庫篩選） |
| PUT | /api/inventory/{materialId} | 更新庫存快照 |
| POST | /api/inventory/snapshot | 建立庫存快照（排程前使用） |
| GET | /api/inventory/receipts | 取得預計入庫清單 |
| POST | /api/inventory/receipts | 新增預計入庫 |
| PUT | /api/inventory/receipts/{id} | 更新預計入庫 |

### 6.3 Sales Order

| Method | Endpoint | 說明 |
|--------|----------|------|
| GET | /api/so | 取得 SO 清單（可依日期/狀態篩選） |
| GET | /api/so/{soId} | 取得單一 SO（含明細） |
| POST | /api/so | 新增 SO |
| PUT | /api/so/{soId} | 更新 SO 主檔 |
| PUT | /api/so/{soId}/lines/{lineNo} | 更新 SO 明細 |

### 6.4 排程基礎設定 (產線與保養)

| Method | Endpoint | 說明 |
|--------|----------|------|
| GET | /api/lines | 取得所有產線 |
| GET | /api/lines/{lineId} | 取得單一產線（含保養設定） |
| POST | /api/lines | 新增產線 |
| PUT | /api/lines/{lineId} | 更新產線設定 |
| POST | /api/lines/{lineId}/maintenance | 新增保養時間設定 |

### 6.5 排程引擎

| Method | Endpoint | 說明 |
|--------|----------|------|
| POST | /api/schedule/run | 提交排程請求，立即回傳 JobId（非同步） |
| GET | /api/schedule/jobs/{jobId}/status | 查詢排程進度與即時最佳解品質 |
| GET | /api/schedule/{jobId}/result | 取得完整排程結果 |
| GET | /api/schedule/plans | 取得排程計畫版本清單 |
| GET | /api/schedule/plans/{planId} | 取得單一排程計畫 |
| GET | /api/schedule/{jobId}/gantt | 取得甘特圖資料 |
| GET | /api/schedule/{jobId}/alerts | 取得警示清單 |
| POST | /api/schedule/plans/{planId}/confirm | 確認並鎖定排程 |
| POST | /api/schedule/plans/{planId}/locks | 鎖定指定工單或時間區段 |
| DELETE | /api/schedule/plans/{planId}/locks/{woId} | 解除指定工單鎖定 |
| DELETE | /api/schedule/jobs/{jobId} | 取消正在執行的排程 Job |

### 6.6 MCP (Model Context Protocol) Server 工具規格

MCP 服務端點允許大語言模型助理（如 Antigravity / Claude Code）直接呼叫後端功能來操作系統，後端需實作以下 MCP 工具：

#### 6.6.1 `get_calendar_blocks`
*   **用途**：取得指定週區間與產線的排程區塊資料，用以分析排程狀態。
*   **參數 (JSON Schema)**：
    *   `weekStart` (string, required): 週起始日期 (YYYY-MM-DD)
    *   `weekEnd` (string, required): 週結束日期 (YYYY-MM-DD)
    *   `lineIds` (array of string, optional): 指定產線 ID 清單。若未指定則查詢全部。

#### 6.6.2 `create_manual_block`
*   **用途**：手動在週曆上插入排程區塊（如保養、手動生產需求等）。
*   **參數 (JSON Schema)**：
    *   `lineId` (string, required): 產線 ID
    *   `type` (string, required): 事件類型 (production | maintenance | training | downtime | setup | custom)
    *   `startAt` (string, required): 開始時間 (ISO-8601 或 YYYY-MM-DDTHH:mm:ss)
    *   `endAt` (string, optional): 結束時間。非 production 類型時必填。
    *   `bomId` (string, optional): 成品料號。type 為 production 時必填。
    *   `qty` (number, optional): 生產數量。type 為 production 時必填。
    *   `title` (string, required): 標題。
    *   `note` (string, optional): 備註。
    *   `locked` (boolean, optional): 是否立即鎖定。預設為 true。
    *   `lockReason` (string, optional): 鎖定原因。

#### 6.6.3 `toggle_block_lock`
*   **用途**：鎖定或解鎖指定的排程工單或手動區塊。
*   **參數 (JSON Schema)**：
    *   `blockId` (string, required): 區塊 ID
    *   `locked` (boolean, required): 鎖定狀態 (true=鎖定, false=解鎖)
    *   `lockReason` (string, optional): 鎖定原因。

#### 6.6.4 `run_scheduler`
*   **用途**：啟動自動排程引擎，重新規劃未鎖定區段。
*   **參數 (JSON Schema)**：
    *   `startDate` (string, required): 排程起始日期
    *   `endDate` (string, required): 排程結束日期
    *   `lineIds` (array of string, optional): 參與排程的產線清單
    *   `qualityLevel` (string, optional): 排程品質等級 (Fast | Standard | Deep)
    *   `safetyStockPolicy` (string, optional): 安全庫存補產策略

#### 6.6.5 `get_schedule_alerts`
*   **用途**：取得當前排程的品質指標報告與欠料/達交警示列表。
*   **參數**：無。

---

## 7. Mock 假後端資料規格

### 7.1 BOM 範例資料

```json
[
  { "bomId": "BOM-A001", "bomName": "主板 A1",  "cycleTimeSec": 45,  "safetyStockQty": 200, "minLotSize": 50 },
  { "bomId": "BOM-A002", "bomName": "主板 A2",  "cycleTimeSec": 60,  "safetyStockQty": 150, "minLotSize": 50 },
  { "bomId": "BOM-B001", "bomName": "控制板 B1","cycleTimeSec": 30,  "safetyStockQty": 100, "minLotSize": 30 },
  { "bomId": "BOM-C001", "bomName": "電源板 C1","cycleTimeSec": 90,  "safetyStockQty": 80,  "minLotSize": 50 },
  { "bomId": "BOM-D001", "bomName": "擴充板 D1","cycleTimeSec": 120, "safetyStockQty": 50,  "minLotSize": 20 }
]
```

### 7.2 庫存範例資料

> 刻意設計部分低於安全庫存以觸發工單

```json
[
  { "materialId": "BOM-A001", "onHandQty": 350, "reservedQty": 0 },
  { "materialId": "BOM-A002", "onHandQty": 80,  "reservedQty": 0 },
  { "materialId": "BOM-B001", "onHandQty": 120, "reservedQty": 20 },
  { "materialId": "BOM-C001", "onHandQty": 40,  "reservedQty": 0 },
  { "materialId": "BOM-D001", "onHandQty": 60,  "reservedQty": 0 }
]
```

### 7.3 SO 範例資料

```
SO-2026-001（客戶: CUST-01）
  Line 1: BOM-A001, 500 pcs, 2026-05-22
  Line 2: BOM-B001, 300 pcs, 2026-05-23
  Line 3: BOM-C001, 200 pcs, 2026-05-21  ← 交期最急

SO-2026-002（客戶: CUST-02）
  Line 1: BOM-A001, 200 pcs, 2026-05-24
  Line 2: BOM-A002, 400 pcs, 2026-05-23

SO-2026-003（客戶: CUST-03）
  Line 1: BOM-D001, 150 pcs, 2026-05-26
  Line 2: BOM-A002, 100 pcs, 2026-05-22  ← 急單
```

### 7.4 產線範例資料

```json
[
  { "lineId": "LINE-01", "lineName": "產線 1", "dailyAvailableHours": 24, "setupTimeMin": 30, "minLotSize": 10, "flexibilityPct": 10 },
  { "lineId": "LINE-02", "lineName": "產線 2", "dailyAvailableHours": 24, "setupTimeMin": 30, "minLotSize": 10, "flexibilityPct": 10 },
  { "lineId": "LINE-03", "lineName": "產線 3", "dailyAvailableHours": 16, "setupTimeMin": 30, "minLotSize": 10, "flexibilityPct": 5  }
]
```

> LINE-03 每日僅 16H（有固定保養時段）

---

## 8. 學術參考文獻

本系統對應 **ILSSP（Integrated Lot Sizing and Scheduling Problem）+ Parallel Machines + Sequence-Dependent Setup Times + Due Dates**。

| 方向 | 參考 | 與本系統關聯 |
|------|------|--------------|
| 核心模型 | Carvalho & Nascimento（ILSSP-NT） | 平行機、換線成本/時間、交期與庫存成本 |
| MTO MILP | MTO 環境多期多品項平行機排程（2025） | MTO、多期、多品項、延遲交貨懲罰、HiGHS |
| 混合演算法 | IG+VND、HAIG（2023） | 啟發式 Warm Start、局部搜尋、緊急工單分拆 |
| 滾動排程 | Rolling Horizon with Preventive Maintenance（2022） | 長區間分段求解、保養時段、重排彈性 |
| 求解器 | OR-Tools / HiGHS | OR-Tools 為 .NET 首選；HiGHS 可作中大型備選 |

---

## 9. 後續擴充規劃

### 9.1 後續功能擴充項目

| 優先級 | 項目 | 說明 |
|--------|------|------|
| P1 | 第二製程排程 | 以第一製程 WIP 為輸入，獨立排程模組，架構與本期一致 |
| P1 | 工單優先等級 | SO 層級新增優先標記，影響 EDD 排序權重 |
| P2 | 在途料追蹤 | 原物料採購在途、WIP 在途即時更新 |
| P2 | 多目標帕雷托前沿 | ILP 模式輸出多個帕雷托解供使用者選擇 |
| P3 | GA 遺傳演算法 | 大規模工單（> 1000 張）時的替代演算法 |
| P3 | 產線模擬（What-if） | 模擬增減產線、調整換線時間後的排程變化 |

### 9.2 統計數據與排程指標擴充規劃

為了讓排程結果對生管、現場製造主管與業務團隊更具決策支援價值，規劃擴充統計指標，並細化其計算公式、業務邏輯與前端 UI 的排版設計。

#### 9.2.1 指標定義與計算公式

##### 1. 交付品質維度 (Delivery Quality)
*   **最大延遲時間 (Max Tardiness, \(T_{\max}\))**
    *   **公式**：
        \[ T_{\max} = \max_{i \in \text{WorkOrders}} \left( \max(PlannedEndTime_i - DeadlineAt_i, 0) \right) \]
    *   **說明**：找出所有工單中，偏離交期最遠的單一遲交時數/天數。輔助生管快速抓出最嚴重的瓶頸訂單，以便進行交期談判、產能調配或外包協商。
*   **平均交期餘裕時間 (Average Slack Time, \(Slack_{avg}\))**
    *   **公式**：
        \[ Slack_{avg} = \frac{1}{|N_{on\_time}|} \sum_{i \in N_{on\_time}} (DeadlineAt_i - PlannedEndTime_i) \]
        其中 \(N_{on\_time}\) 為所有準時完工的工單集合（即 \(PlannedEndTime_i \le DeadlineAt_i\)）。
    *   **說明**：量化整體排程的「容錯防禦空間」。若餘裕時間過小，代表生產現場不容許任何設備停機或工時延遲，排程健康度與安全邊際較低。
*   **重點客戶達交率 (VIP Delivery Rate, \(DR_{vip}\))**
    *   **公式**：
        \[ DR_{vip} = \frac{|VIP_{on\_time}|}{|VIP_{total}|} \times 100\% \]
        其中 \(VIP_{total}\) 為重點客戶（或高優先級）的工單總數，\(VIP_{on\_time}\) 為其中準時完工的工單數。
    *   **說明**：確保在產能吃緊時，高優先級訂單不會被演算法無差別排擠，保障關鍵商業利益與重點客戶關係。

##### 2. 生產與設備效率維度 (Production & Equipment Efficiency)
*   **換線工時佔比 (Setup Time Ratio, \(R_{setup}\))**
    *   **公式**：
        \[ R_{setup} = \frac{\sum_{l \in \text{Lines}} \sum_{s \in \text{SetupSlots}_l} SetupDuration_s}{\sum_{l \in \text{SelectedLines}} dailyAvailableHours_l \times 7 \times 60} \times 100\% \]
        *(註：分母為所選產線的一週總可用分鐘數)*
    *   **說明**：換線次數僅代表換線頻率，而此指標反映因換線造成的「實際產能時間損耗」。若佔比過高，生管應考慮調高排程引擎的換線親和度權重。
*   **產線負載平衡率 (Line Balance Rate, \(LBR\))**
    *   **公式**：
        \[ LBR = \left( 1 - \frac{\text{Standard Deviation}(UtilizationPct_l)}{\text{Mean}(UtilizationPct_l)} \right) \times 100\% \]
        其中 \(UtilizationPct_l\) 為產線 \(l\) 各自的產能利用率。
    *   **說明**：反映各產線的工作分配均衡度。極低的平衡率代表產線間工作分配極度不均，易造成特定產線過載而其餘產線閒置。

##### 3. 供應鏈物料風險維度 (Material Risk)
*   **物料到位滿足率 (Material Readiness Rate, \(MRR\))**
    *   **公式**：
        \[ MRR = \frac{|\{ wo \in \text{WorkOrders} \mid \forall c \in Components(wo), AvailableAt(c, PlannedStartTime_{wo}) \ge Qty(c) \}|}{|WorkOrders|} \times 100\% \]
    *   **說明**：評估排程對「未來預計入庫物料」的依賴程度。若該值偏低，代表許多工單高度依賴尚未入庫的採購料件，排程存在較高供應鏈延遲風險。

##### 4. 排程穩定度維度 (Schedule Stability)
*   **排程擾動指數 (Schedule Nervousness, \(SN\))**
    *   **公式**：
        \[ SN = \frac{|\{ wo \in \text{UnLockedWorkOrders} \mid |PlannedStartTime_{new} - PlannedStartTime_{old}| > \theta \text{ or } Line_{new} \ne Line_{old} \}|}{|UnLockedWorkOrders|} \times 100\% \]
        *(其中 \(\theta\) 為容許時間差閾值，例如 4 小時)*
    *   **說明**：衡量滾動排程（Rolling Horizon）重新運算時，相較於前一版本（Locked Plan）的順序變動率。維持低擾動指數能確保現場備料與人員調配的穩定性。

---

#### 9.2.2 前端 UI 排版設計 (UI Layout Design)

為使生管能一目了然，前端資訊面板（左側欄）將採用簡潔的縱向條列式排版展示，且不設置多餘的彩色燈號以求畫面簡單乾淨。

##### 1. 排程健康度儀表板 (Dashboard Layout)

```text
┌────────────────────────────────────────────────────────┐
│  當前排程健康度                                         │
├────────────────────────────────────────────────────────┤
│  [核心交付] 預估達交率：93.5%  (重點客戶達交率：100%)    │
│  [交期風險] 最大遲交：3.5 小時 (平均餘裕：1.2 天)       │
├────────────────────────────────────────────────────────┤
│  [產線損耗] 換線時間佔比：4.2%  (換線 5 次，共 150 分)   │
│  [產能狀態] 平均產能利用率：7.5% (產線負載極差：12.5%)   │
├────────────────────────────────────────────────────────┤
│  [物料風險] 開工物料到位率：88.0%                       │
└────────────────────────────────────────────────────────┘
```

##### 2. 排版與樣式規格
*   **佈局結構 (Layout Structure)**：採用單列垂直條列 (Single Column Vertical List)。每個分類項目以水平線分割，確保結構清晰，適合側邊欄窄版顯示。
*   **字型與樣式 (Typography & Styles)**：
    *   文字與數值大小統一使用 `14px` / `0.875rem`，採用單一前景色（如預設系統文字色），保持最純粹的簡約視覺。

---

## 10. 分段開發計畫

此計畫用於初步切分前後端開發 Task。建議先做可操作的端到端排程流程，再逐步增加演算法精度與現場情境。

### Phase 0：專案基礎與資料骨架

**目標：** 建立可開發、可測試、可接 Mock 資料的基礎環境。

| 類別 | 開發項目 |
|------|----------|
| 後端 | 建立 Node.js (Express / TypeScript) 專案、初始化 npm 與 tsconfig.json、設定 SQLite 連線 |
| 後端 | 建立 Company / AppUser / Role 基礎模型與 company_id 查詢隔離 |
| 後端 | 建立 BOM、Material、Inventory、SO 以及產線與保養等排程基礎設定 DTO |
| 後端 | 建立 Mock Data Seeder |
| 後端 | 建立 Azure Blob Storage / 本機檔案儲存抽象介面 |
| 前端 | 建立 React 專案、路由、Layout、API Client、基礎狀態管理 |
| 前端 | 建立主資料清單頁框架：BOM / 庫存 / SO / 產線 |
| 前端 | 建立登入後公司資訊顯示與基礎權限判斷 |
| 測試 | API smoke test、資料庫連線測試 |

### Phase 1：主資料維護與 Mock 假後端

**目標：** 完成排程前必要資料的 CRUD 與畫面檢視。

| 類別 | 開發項目 |
|------|----------|
| 後端 | BOM CRUD（含子件清單） |
| 後端 | Material CRUD |
| 後端 | Inventory snapshot CRUD |
| 後端 | MaterialReceiptPlan CRUD |
| 後端 | SO Header / Line Item CRUD |
| 後端 | ProductionLine / Maintenance 排程基礎設定 CRUD |
| 後端 | ImportBatch：檔案上傳、驗證、預覽、確認匯入 |
| 前端 | BOM 維護頁、SO 維護頁、庫存頁、產線與保養設定頁 |
| 前端 | 匯入流程 UI：上傳、欄位對應、驗證錯誤、確認匯入 |
| 前端 | 表單驗證、查詢篩選、狀態標籤、錯誤提示 |
| 測試 | CRUD API integration test、前端主要表單流程測試 |

### Phase 2：排程引擎 MVP（啟發式）

**目標：** 做出第一版可產生排程結果的核心引擎，先不導入完整 ILP。

| 類別 | 開發項目 |
|------|----------|
| 後端 | ScheduleRequest / Job / Plan 資料模型 |
| 後端 | 淨需求計算、BOM Explosion、時序庫存可用性檢查 |
| 後端 | LatestStartDate / DeadlineAt 計算 |
| 後端 | Priority Score 排序 |
| 後端 | 插入式工單分配與時間槽填充 |
| 後端 | 保養時段避讓、30 分鐘 Slot 輸出 |
| 前端 | 排程執行頁：日期區間、產線選擇、品質等級、補庫存策略 |
| 前端 | Job 進度輪詢、執行狀態顯示 |
| 前端 | 初版甘特圖 / 產線時間軸 |
| 測試 | 使用 Mock 資料驗證可產生穩定排程 |

### Phase 3：警示、品質報告與排程確認

**目標：** 讓排程結果可被業務與現場判讀，並能確認鎖定。

| 類別 | 開發項目 |
|------|----------|
| 後端 | ScheduleQualityReport 計算：達交率、換線次數、產能利用率 |
| 後端 | 警示產生：無法達交、達交風險、備料不足、安全庫存偏低 |
| 後端 | SchedulePlan version / status 管理 |
| 後端 | Confirm plan、Lock work order、Unlock work order |
| 前端 | 品質報告儀表板 |
| 前端 | 警示列表與篩選 |
| 前端 | 排程確認、鎖定、解除鎖定操作 |
| 測試 | 遲交、缺料、保養衝突、鎖定重排情境測試 |

### Phase 4：演算法優化（Local Search + Rolling Horizon）

**目標：** 提升排程品質與中大型資料效能。

| 類別 | 開發項目 |
|------|----------|
| 後端 | Swap / Relocate / SplitMerge Local Search |
| 後端 | 分拆懲罰、閒置成本、換線親和度權重調整 |
| 後端 | SafetyStockPolicy 完整策略 |
| 後端 | Rolling Horizon Controller |
| 後端 | TimeBudgetController：Fast / Standard / Deep |
| 前端 | 權重設定 UI、品質等級 UI |
| 前端 | ContinueHint 與「繼續優化」互動 |
| 測試 | 大量工單效能測試、品質指標回歸測試 |

### Phase 5：ILP 局部精煉與背景推播

**目標：** 將 OR-Tools 作為精煉器導入，而非第一版唯一核心。

| 類別 | 開發項目 |
|------|----------|
| 後端 | @highs-js/node 或是 highs/cbc 外部 CLI 求解器介接與 MCP Server 工具定義 |
| 後端 | Heuristic Warm Start 匯入 |
| 後端 | 小規模 / Rolling Horizon 視窗 ILP 精煉 |
| 後端 | WebSocket / SSE 推播 Job Progress 與 CurrentBest |
| 前端 | 即時進度推播整合 |
| 前端 | CurrentBest 即時品質展示 |
| 測試 | Solver timeout、取消 Job、失敗復原測試 |

### Phase 6：進階功能與後續擴充

**目標：** 依實際使用回饋導入進階規劃能力。

| 類別 | 開發項目 |
|------|----------|
| 後端 | 第二製程排程模組 |
| 後端 | SO / 工單優先等級 |
| 後端 | What-if 模擬版本 |
| 後端 | 多目標帕雷托解輸出 |
| 前端 | What-if 模擬入口與版本比較 |
| 前端 | 多版本排程比較視圖 |
| 測試 | 多製程銜接、版本比較、模擬情境測試 |

---

---

## 11. 前端資訊面板設計規格

左側資訊面板分為「當前排程指標」與「產線警示清單」兩個區塊，所有數值均由前端即時計算，不依賴後端額外 API。

---

### 11.1 產能利用率計算（前端）

**決策背景：** 後端目前將 `utilizationPct` 寫死為 `80.0`，且計算正確值需要知道每條產線的班制（每日可用工時），而此資料已存在於 `GET /api/lines` 的 `dailyAvailableHours` 欄位，因此改由前端自行推算。

**計算公式：**

```
分母（可用分鐘）= Σ resource.dailyAvailableHours × 7 × 60
                  （僅加總目前已選取的產線，7 = 一週天數）

分子（生產分鐘）= Σ (block.endAt - block.startAt) / 60000
                  （僅計算 type === 'production' 的 blocks，且 resourceId 屬於已選取產線）

UtilizationPct = 分子 / 分母 × 100，四捨五入至小數點後一位
```

**資料來源：**

| 資料 | 來源 |
|---|---|
| `dailyAvailableHours` | `GET /api/lines` → `CalendarResource.dailyAvailableHours` |
| `calendarBlocks` | `GET /api/schedule/plans/:planId/calendar-blocks` |
| `selectedResourceIds` | localStorage `scheduling:selectedResourceIds` |

**觸發時機：** `calendarBlocks` 或 `selectedResourceIds` 變更時重新計算（`useMemo`）。

**邊界條件：**
- 分母為 0（無選取產線）→ 回傳 `null`，UI 不顯示此指標
- 結果超過 100% → 正常顯示（表示排程已超出正常工時，通常來自彈性係數或加班）

---

### 11.2 警示清單推導（前端）

**決策背景：** 後端 `GET /api/schedule/plans/:planId` 目前不提供 `alerts` 欄位（固定回傳空陣列）。Calendar blocks 已包含 `conflict` 與 `warningIcons` 欄位，足以推導出所有需要提示使用者的警示。

**推導規則：**

| 來源欄位 | 條件 | level | message 格式 |
|---|---|---|---|
| `block.conflict === true` | `block.conflictMessages` 有值 | `red` | 直接取 `conflictMessages[i]` |
| `block.warningIcons[].severity` | `'danger'` | `red` | `${block.title}：${warn.label}` |
| `block.warningIcons[].severity` | `'warning'` | `yellow` | `${block.title}：${warn.label}` |
| `block.warningIcons[].severity` | 其他 | `blue` | `${block.title}：${warn.label}` |

**去重規則：** 同 `message` 字串只保留第一筆（避免多個 block 產生相同訊息）。

**`suggestion` 欄位：** 改為 optional，前端推導的警示不附帶建議行動文字，UI 判斷 `suggestion` 有值才顯示「建議行動：」列。

**觸發時機：** 每次 `calendarBlocks` 更新後重新推導（`useMemo`）。

---

### 11.3 continueHint 移除

`continueHint` 需要排程引擎具備 incremental improvement 能力（能評估「再跑 N 分鐘可改善多少」），當前排程引擎不支援。

**決議：** 從 UI 與 `ScheduleQualityReport` DTO 中移除，待 Phase 4 TimeBudgetController 完成後重新評估是否導入。

---

### 11.4 前端獨立達交稽核（Independent Delivery Audit）— v1.7 New

**決策背景：** 現行 `isLate` / `delayMinutes` / `alertType` 是排程引擎在 `buildSchedule()` 貪婪指派過程中順手算出的副產品，會被 Gap-Filling、Split Lot、隨機 Swap 等 bin-packing 細節影響——這些是「演算法內部怎麼塞工單」的判定，**不適合**直接當作唯一的「這批貨到底準不準時」依據（§4.7 的開發過程中已經實際在這套後端判定裡抓到至少一個 BOM 比對錯誤的 bug）。

因此前端新增一道**完全獨立的稽核計算**：只看排程結果的「事實」（區塊何時完工、做了多少）與業務需求的「事實」（SO 要求何時要多少），不採信、不參照後端自己回報的 `isLate` / `alertType` / `metadata.soAndLines`。兩套判定**並存、互不取代、互不干預**：

- 工單區塊上原有的 `warningIcons`（缺料、後端遲交判定等）維持現狀，照舊顯示。
- 本節新增的稽核結果，顯示在週曆**日期表頭**上，是另一個獨立視角。

#### 11.4.1 計算邏輯

依 BOM 分組，比較「累積產出」與「累積需求」兩條曲線：

```
輸入（皆為與排程引擎判定無關的原始事實）：
  - calendarBlocks：只取 type === 'production'，只用 bomId / qty / endAt
    （不使用 metadata.soAndLines、alertType、isLate 等後端自行附加的判定欄位）
  - inventory：各 BOM 現有庫存（on-hand qty）
  - so 訂單明細：各筆 bomId / qty / requiredShipDate

對每個 BOM：
  CumulativeOutput(t) = OnHandQty(bom)
                       + Σ 該 BOM 所有生產區塊中 endAt <= t 的 qty

  該 BOM 的所有 SO 需求依 requiredShipDate 由早到晚排序，依序累加：
    runningDemand += 這筆需求的 qty
    if CumulativeOutput(這筆的 requiredShipDate) >= runningDemand:
        這筆 → ON_TIME
    else:
        這筆 → LATE
        // 缺口會連帶影響排序在後面的需求，直到後續產出補上缺口為止
```

此計算**不需要**追蹤「哪個生產區塊對應哪張 SO」（不依賴後端的 `soAndLines` 歸屬），只看 BOM 層級的總產出與總需求兩條曲線，因此不受 Split Lot／背靠背等指派細節影響，是一個更穩健、可重複驗證的稽核基準。

#### 11.4.2 UI 設計

- **顯示位置：** `CalendarGrid.tsx` 的日期表頭（目前顯示「29 週一 Mon」的那一列）。
- **顯示規則：** 該日期只要有任何一筆 SO 需求被判定 LATE，且其 `requiredShipDate` 落在當天，就在日期數字旁顯示一個警示 icon；當天所有需求都 ON_TIME 則不顯示。
- **互動：** 點擊日期表頭，彈出子視窗列出當天所有受影響的 SO／BOM 細節（哪張訂單、缺口多少 pcs、原本要求哪天）。
- **與工單區塊警示的關係：** 完全並存，不取代、不互相同步，兩者是同一份排程結果的兩個獨立查驗角度。

#### 11.4.3 實作分層（沿用 Docs/Frontend-React.md 的 MVVM 慣例）

| 層級 | 建議位置 | 職責 |
|---|---|---|
| Model/Service | `features/schedule/deliveryAuditService.ts`（純函式，不呼叫 API） | 接收 calendarBlocks + inventory + so 資料，回傳每日稽核結果 |
| ViewModel | `useScheduleViewModel.ts` 新增 `deliveryAuditByDate`（`useMemo`，依賴 calendarBlocks/inventory/so 資料變更時重新計算） | 組合資料來源，呼叫 deliveryAuditService |
| View | `CalendarGrid.tsx` 日期表頭 + 新增一個彈出子視窗元件 | 顯示 icon、處理點擊互動 |

> 此功能標記為 v1.7，待 §11.4.1 邏輯與 UI 雛形實作後，於本檔更新版本號與實作狀態。

---

> 本規格書版本 v1.6，涵蓋排程系統核心設計（含公司資料隔離、基礎資料沿用、演算法混合策略、MCP Server 工具支援、§4.7 排程引擎升級規劃，以及前端資訊面板指標計算規格）。所有 DTO 欄位與演算法參數可依實作進度調整，建議每次迭代後更新版本號。
