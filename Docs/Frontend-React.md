# React + TypeScript MVVM 前端設計原則

## 1. 文件目標

本文件定義一套通用的 React + TypeScript 前端開發原則，適用於中小型到可擴展的 Web Application。核心目標：

- 清楚分層，避免 UI、資料存取與業務邏輯混雜
- 建立一致的設計系統與共用元件
- 提升可維護性、可測試性與型別安全
- 支援功能模組逐步擴充
- 避免過度架構化，保留實作彈性

---

## 2. 架構概念：MVVM in React

| MVVM | React 對應 | 主要職責 |
|------|------------|----------|
| Model | API Client、Repository、DTO Mapper、Domain Service | 資料存取、DTO 轉換、純邏輯 |
| ViewModel | Custom Hook | 組合資料、管理 UI 狀態、暴露 View 所需操作 |
| View | Page、Layout、Component | 顯示 UI、處理使用者互動 |

資料流向：

```text
Backend API JSON
  → DTO
  → Model / Mapper
  → Domain Model
  → ViewModel Hook
  → View Component
```

反向操作：

```text
User Interaction
  → View callback
  → ViewModel action
  → Model / Repository
  → API
```

---

## 3. 建議目錄結構

基礎結構：

```text
src/
├── api/              # API client、interceptor、request helpers
├── styles/           # design tokens、global styles、theme exports
├── components/       # 跨功能共用 UI 元件
├── layouts/          # App layout、navigation、shell
├── features/         # 功能模組
├── hooks/            # 跨功能共用 hooks
├── utils/            # 純工具函式
├── types/            # 全域共用型別
└── main.tsx
```

功能模組建議：

```text
features/
└── example/
    ├── types.ts
    ├── exampleModel.ts
    ├── exampleMapper.ts
    ├── exampleService.ts
    ├── useExampleViewModel.ts
    ├── ExamplePage.tsx
    └── components/
```

原則：

- 跨頁面、跨功能會重複使用的 UI 放 `src/components/`
- 只屬於單一功能的 UI 放 `features/{feature}/components/`
- `features/` 內部可依功能大小拆分，避免全域 `models/`、`viewmodels/` 過度膨脹
- 不為小功能硬拆太多檔案；當邏輯開始重複或變複雜時再抽離

---

## 4. 設計系統與樣式原則

### 4.1 開發順序

```text
1. styles/       # design tokens、global styles
2. components/   # 共用 UI 元件
3. layouts/      # 版面骨架
4. features/     # 功能頁面與 ViewModel
```

### 4.2 Design Token

`styles/` 是視覺設計值的唯一來源：

```text
styles/
├── tokens.css    # CSS variables
├── global.css    # reset、base styles、utility classes
├── theme.ts      # TypeScript token exports
└── index.ts
```

規則：

- 顏色、字級、字重、間距、圓角、陰影、動畫時間應使用 Token
- 圖表、canvas、動態 inline style 可從 `theme.ts` 取值
- 視覺設計值避免硬碼在 page 或 component 中
- 演算法、資料轉換、圖表座標等非視覺設計數值，可使用具名常數

範例：

```typescript
import { colors } from '@/styles';

const lineStyle = { color: colors.primary };
```

---

## 5. 共用元件原則

### 5.1 何時抽成共用元件

| 條件 | 建議 |
|------|------|
| 跨頁面使用兩次以上 | 抽成共用元件 |
| 視覺與互動需一致 | 抽成共用元件 |
| 有通用狀態顯示 | 抽成共用元件 |
| 只服務單一功能 | 放在 feature 內部 |

常見共用元件類型：

```text
components/
├── Button/
├── Input/
├── Select/
├── Checkbox/
├── Modal/
├── ConfirmDialog/
├── Toast/
├── LoadingState/
├── EmptyState/
├── ErrorState/
├── StatusBadge/
├── DataTable/
├── Pagination/
└── FormField/
```

### 5.2 共用元件規則

| 規則 | 說明 |
|------|------|
| Props 型別明確 | 匯出 `Props` interface 或 type |
| 不呼叫 API | 資料由外部透過 props 傳入 |
| 不包含業務邏輯 | 只處理 UI 狀態與互動 |
| 支援基本狀態 | loading、disabled、error、empty 視需求支援 |
| 可組合 | 優先使用 composition，而非建立大量特殊 props |
| 可測試 | 重要互動需能用測試穩定查找 |

---

## 6. Types：DTO 與 Domain Model

前端應區分後端傳輸格式與畫面使用格式。

```typescript
export interface ProductDTO {
  product_id: string;
  unit_price: number;
  is_active?: boolean;
}

export interface Product {
  productId: string;
  unitPrice: number;
  isActive: boolean;
}
```

規則：

- DTO 對應 API 回傳格式，可保留 `snake_case`
- Domain Model 使用前端慣用的 `camelCase`
- DTO → Domain 轉換集中在 mapper 或 model 層
- View 與 ViewModel 優先使用 Domain Model
- 不在 component 中直接讀取 DTO 欄位

---

## 7. Model 層

Model 層負責資料存取與純資料轉換。

```typescript
import { apiClient } from '@/api/client';
import type { Product, ProductDTO } from './types';

const fromDTO = (dto: ProductDTO): Product => ({
  productId: dto.product_id,
  unitPrice: dto.unit_price,
  isActive: dto.is_active ?? true,
});

export const productModel = {
  async list(): Promise<Product[]> {
    const res = await apiClient.get<ProductDTO[]>('/products');
    return res.data.map(fromDTO);
  },
};
```

職責：

- 呼叫 API
- 將 DTO 轉成 Domain Model
- 封裝 request / response 細節
- 提供純函式或 service 給 ViewModel 使用

禁止：

- 使用 React Hooks
- 管理 React state
- 回傳未轉換的 DTO 給 View
- 操作 DOM 或 JSX

---

## 8. ViewModel 層

ViewModel 以 Custom Hook 實作，負責將 Model 組合成 View 可直接使用的狀態與操作。

```typescript
import { useCallback, useEffect, useState } from 'react';
import { productModel } from './productModel';
import type { Product } from './types';

export const useProductsViewModel = () => {
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      setItems(await productModel.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    items,
    loading,
    error,
    totalCount: items.length,
    reload,
  };
};
```

職責：

- 呼叫 Model
- 管理畫面需要的 loading / error / selected / filter 等 UI state
- 組合多個資料來源
- 暴露 event handler 給 View

禁止：

- 撰寫 JSX
- 操作 DOM
- 寫入樣式
- 放置應由後端或 domain service 負責的核心業務規則

---

## 9. View 層

View 包含 Page、Layout 與 Component，負責呈現與使用者互動。

```tsx
import { DataTable } from '@/components/DataTable';
import { LoadingState } from '@/components/LoadingState';
import { useProductsViewModel } from './useProductsViewModel';

export const ProductListPage = () => {
  const vm = useProductsViewModel();

  if (vm.loading) return <LoadingState />;

  return (
    <DataTable
      data={vm.items}
      rowKey="productId"
      columns={[
        { key: 'productId', label: 'ID' },
        { key: 'unitPrice', label: 'Price', align: 'right' },
      ]}
    />
  );
};
```

規則：

- View 不直接呼叫 API
- View 不做 DTO 轉換
- View 不放跨資料業務計算
- View 可處理展示層邏輯，例如是否顯示某個按鈕、展開/收合、欄位渲染

---

## 10. API 與錯誤處理

API client 應集中管理 base URL、timeout、認證 header、錯誤格式與攔截器。

```typescript
export interface ApiErrorResponse {
  code: string;
  message: string;
  details?: Record<string, string[]>;
}
```

建議規則：

- `401`：導向登入或刷新 token
- `403`：顯示權限不足
- `404`：顯示資料不存在
- `409`：顯示資料衝突
- `422`：顯示欄位驗證錯誤
- `500`：顯示系統錯誤並保留追蹤資訊

API 層不應只 `console.error`。錯誤應轉成前端可預期的格式，再交給 ViewModel 或全域錯誤處理器。

---

## 11. Server State 與 Client State

建議區分三種狀態：

| 類型 | 例子 | 建議位置 |
|------|------|----------|
| Server State | API 查詢結果、分頁資料、遠端狀態 | TanStack Query / SWR / ViewModel |
| Local UI State | modal 開關、selected row、表單暫存 | `useState` / `useReducer` |
| App State | 登入者、theme、layout 狀態 | Context / 輕量 global store |

原則：

- 遠端資料若需要 cache、retry、refetch、polling，建議使用 server-state library
- 不把所有狀態都塞進 global store
- 不將可由 props 或 URL 推導的狀態重複存一份
- URL query 適合保存搜尋、篩選、分頁等可分享狀態

---

## 12. 表單與驗證

表單建議採用集中化策略：

- 表單狀態：React Hook Form 或同級工具
- Schema 驗證：Zod、Yup 或同級工具
- API 驗證錯誤：統一轉成欄位錯誤顯示
- 表單元件：透過共用 `FormField`、`Input`、`Select`、`Checkbox` 組合

原則：

- 不在每個頁面手寫重複驗證邏輯
- 前端驗證改善體驗，後端驗證仍是最終依據
- 表單 submit action 放在 ViewModel 或 feature action
- 表單初始值與 DTO mapping 不散落在 JSX 裡

---

## 13. 效能原則

React 效能優化應優先處理資料請求與 bundle 大小，再處理細部 re-render。

### 13.1 資料請求

- 可並行的 API 使用 `Promise.all`
- 避免 component 階層造成 request waterfall
- 查詢結果需要重複使用時，使用 cache / dedup 機制
- polling 或即時更新需有停止條件與錯誤退避策略

### 13.2 Bundle

- 避免過大的 barrel import
- 大型圖表、編輯器、地圖、報表等重型元件使用 lazy loading
- 第三方套件引入前需評估大小與替代方案

### 13.3 Render

- 大型列表使用 virtualization
- 昂貴計算使用 memoization 或移到 Model / Service
- 不在 component 內定義 component
- effect dependencies 優先使用 primitive value
- 頻繁輸入搭配 debounce、deferred value 或 transition

---

## 14. 可及性與 UX

通用要求：

- 可互動元素必須可 keyboard 操作
- icon-only button 需提供 accessible label
- 表單欄位需有 label、錯誤訊息與提示關聯
- Modal / Dialog 需處理 focus trap 與 ESC 關閉策略
- loading、empty、error 狀態需有明確 UI
- 顏色不可作為唯一狀態提示
- 文字與背景需符合基本對比要求

---

## 15. 測試原則

建議分層測試：

| 類型 | 測試內容 |
|------|----------|
| Unit Test | mapper、utils、domain service |
| Hook Test | ViewModel 狀態與 action |
| Component Test | 共用元件互動與狀態 |
| Integration Test | feature page 的主要流程 |
| E2E Test | 登入、查詢、建立、編輯、刪除等核心路徑 |

原則：

- 優先測試使用者行為，而非實作細節
- DTO mapper 與重要計算邏輯需有單元測試
- API 使用 mock server 或 request mocking
- 測試選擇器避免依賴脆弱的 CSS class

---

## 16. Import 與命名規範

建議：

- 使用 path alias，例如 `@/components/Button`
- 跨功能引用走公開出口，避免引用其他 feature 的內部檔案
- 避免建立過大的全域 barrel file
- 型別使用 `import type`
- 檔名與主要 export 名稱一致

範例：

```typescript
import type { Product } from './types';
import { Button } from '@/components/Button';
```

---

## 17. 常見錯誤

分層錯誤：

- Component 直接呼叫 API
- ViewModel 做大量 DTO mapping
- Model 使用 React Hook
- DTO 與 Domain Model 混用
- 業務規則散落在 JSX

樣式錯誤：

- 在頁面硬碼色碼、字級、間距
- 每個頁面自行實作按鈕、表格、Modal
- 圖表或動態樣式不使用 theme token

狀態錯誤：

- 所有狀態都放 global store
- server state 手寫大量重複 loading / error / retry
- useEffect 內放可由事件直接觸發的邏輯
- 將 derived state 重複存入 state

效能錯誤：

- 大型列表未做 virtualization
- 重型套件直接進入首屏 bundle
- 可並行 API 被順序 await
- component 內定義 component 導致重建

---

## 18. 結論

本原則以 React + TypeScript 的 MVVM 思維為基礎。實作時應優先追求清楚邊界與一致風格，再依專案規模逐步引入 server-state library、form library、global store 或更細的 feature module。

核心精神：

```text
View 負責顯示
ViewModel 負責畫面狀態與操作
Model 負責資料存取與轉換
Styles 與 Components 負責一致的 UI 基礎
```
