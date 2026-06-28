# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start dev server (Vite HMR)
npm run build      # Type-check then bundle (tsc -b && vite build)
npm run lint       # Oxlint static analysis
npx tsc --noEmit   # Type-check only, no output
```

There is no test framework configured — no unit or integration test commands exist yet.

## Stack

- **React 19 canary** — `ViewTransition`, `startTransition`, `lazy` are used throughout. The `ViewTransition` component is not yet in stable React types; its props are patched via `src/types/react-view-transitions.d.ts`.
- **Vite 8 + TypeScript 6** — `@` is a path alias for `src/` (configured in `vite.config.ts`).
- **Oxlint** — replaces ESLint. Config in `.oxlintrc.json`; enforces `react/rules-of-hooks` and `react/only-export-components`.
- **No router** — navigation is tab-based state in `App.tsx` using `useState` + `startTransition`. Each tab's page component is loaded with `React.lazy`, **except `SchedulePage` which is eagerly imported** (it's the default/landing tab).

## Features (tabs)

| Tab ID | Page | Purpose |
|---|---|---|
| `schedule` | `SchedulePage.tsx` | Weekly calendar view of production work orders |
| `bom` | `BomPage.tsx` | Bill of Materials — products and their raw material components |
| `inventory` | `InventoryPage.tsx` | On-hand, reserved, and in-transit stock |
| `so` | `SoPage.tsx` | Sales order headers and line items |
| `lines` | `LinesPage.tsx` | Production line config and maintenance schedules |

`ImportWizard` (`src/features/imports/`) is not a tab — it is embedded within other pages as an in-page wizard for bulk Excel upload.

## Architecture

### Data flow: three-layer pattern

Every API-backed feature follows: **Model → Mapper → ViewModel → Page**.

| Layer | File | Responsibility |
|---|---|---|
| Model | `scheduleModel.ts` | Raw API calls via `apiClient`. Knows endpoint URLs and request shapes. |
| Mapper | `scheduleMapper.ts` | Converts DTOs (backend shape) to domain types (`CalendarBlock`, etc.). Normalises casing, fills defaults. |
| ViewModel | `useScheduleViewModel.ts` | All component state, derived values, and action handlers. Returns a flat object consumed by the page. |
| Page | `SchedulePage.tsx` | Renders only — reads from ViewModel, no business logic. |

When adding a new feature: create a `*Model.ts`, `*Mapper.ts`, `use*ViewModel.ts`, and a `*Page.tsx` under `src/features/<name>/`.

**Exception — `ImportWizard`:** The import wizard (`src/features/imports/ImportWizard.tsx`) combines parsing, column-mapping UI, validation, and confirmation in a single component. It does not follow the four-layer pattern; this is intentional for the multi-step wizard flow.

### Mock-data fallback pattern

Every `scheduleModel` call is wrapped in try/catch. On failure (API unreachable), the catch block loads from `mockData.ts` in the same feature folder. This means the app runs without a backend. **Do not remove these fallbacks** — they are intentional for offline/demo use.

The ViewModel also applies **optimistic updates** for actions like block locking: if the backend call fails, the local state is patched immediately so the UI remains usable offline.

### API client

`src/api/client.ts` — native `fetch` wrapper. Base URL from `VITE_API_BASE_URL` env var (defaults to `/api`). Reads `auth_token` from `localStorage` and attaches as `Bearer` header. Throws typed `ApiError` on non-2xx. On 401, clears `auth_token` from localStorage.

### Styling

All styling uses **inline styles with CSS custom properties** (`var(--color-primary-500)`, `var(--spacing-4)`, etc.). There are no CSS Modules, no Tailwind, no component library. The full token set is defined in `src/styles/index.ts` (injected into `:root`). When you need a token value in JavaScript (for charts or canvas), use `src/styles/theme.ts` which reads CSS variables at runtime.

Icon glyphs are rendered via **Google Material Icons** (`className="material-icons"`), loaded via CDN in `index.html`.

### Header portal

`AppLayout` renders `<div id="header-portal">` in the top-right of the app header. Page-level components use `ReactDOM.createPortal` targeting `#header-portal` to inject toolbar controls (date nav, run-scheduler button, etc.) into the header bar without prop-drilling through AppLayout. When adding toolbar actions to a page, portal into `#header-portal`.

### Persisted UI state

`src/hooks/useLocalStorage.ts` — thin wrapper around `useState` with lazy init and a write-on-change effect. Keys are namespaced: `scheduling:selectedResourceIds`, `scheduling:sidebarCollapsed`. When adding new persisted keys, follow the `scheduling:<name>` convention.

### CalendarGrid layout algorithm

`CalendarGrid.tsx` implements an overlap-clustering lane-assignment algorithm (module-level `getPositionedBlocks`). It groups blocks that overlap in time into clusters, then assigns each block to the first lane with no collision. Blocks are positioned absolutely as percentages of the 1440-minute day height. Do not change the algorithm without understanding the cluster/lane logic.

### Scheduler job polling

`useScheduleViewModel` polls `scheduleModel.getJobStatus(jobId)` every **2 seconds** after `runScheduler` returns a `jobId`. Polling stops on `COMPLETED` or `FAILED`. The interval ref is cleaned up on unmount. When `COMPLETED`, the ViewModel fetches fresh calendar blocks and plan result, then clears the job state.

### Type locations

- `src/types/calendar.ts` — `CalendarBlock`, `CalendarResource`, `CalendarBlockType`, etc. (calendar-specific domain types)
- `src/types/index.ts` — shared domain types: `Bom`, `Material`, `Inventory`, `SoHeader`, `ProductionLine`, etc.
- `src/features/schedule/types.ts` — re-exports everything from `@/types/calendar`, plus `ScheduleResult`, `ScheduleAlert`, `LineUtilization`
- Feature-local `types.ts` files contain DTOs and types used only within that feature

### Environment variable

`VITE_API_BASE_URL` — set in `.env.local` to point to the backend. Not required; defaults to `/api` (proxied by Vite or served by the backend's static hosting in production).
