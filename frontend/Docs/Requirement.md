# Scheduling Frontend — Requirement Notes

## Icon 規範

> **本專案前端所有 Icon 一律使用 [Google Material Icons](https://fonts.google.com/icons?selected=Material+Icons)。**
> 禁止使用自訂 SVG path、emoji 或其他 Icon 庫。

載入方式（`global.css`）：
```css
@import url('https://fonts.googleapis.com/icon?family=Material+Icons');
```

使用方式（React）：
```tsx
<span className="material-icons" style={{ fontSize: '16px' }}>icon_name</span>
```

---

## CalendarGrid Block Status Icons

Icons use [Google Material Icons](https://fonts.google.com/icons?selected=Material+Icons) font (`className="material-icons"`).
Loaded via `global.css`: `@import url('https://fonts.googleapis.com/icon?family=Material+Icons')`

### Warning Icon Mapping (`WARN_ICONS`)

| Warning Type | Material Icon Name | Severity | Description |
|---|---|---|---|
| `inTransitMaterial` | `local_shipping` | warning | 物料在途 |
| `materialShortage` | `production_quantity_limits` | danger | 備料不足 |
| `deliveryRisk` | `schedule` | warning | 遲交風險 |
| `late` | `flag` | warning / danger | 遲交 |
| `split` | `call_split` | info | 工單拆分 |
| `manual` | `edit` | info | 手動排程 |
| `locked` | `lock` | info | 已鎖定 |
| `custom` | `info` | info | 自訂訊息 |

### System-Level Icons (always rendered directly, not via `WARN_ICONS`)

| Condition | Material Icon Name | Color Token | Title |
|---|---|---|---|
| `block.conflict === true` | `warning` | `--color-danger` | 排程衝突 |
| `block.locked === true` | `lock` | `--text-muted` | 已鎖定: `{block.lockReason}` |

### Severity → Color Token

| Severity | CSS Token |
|---|---|
| `danger` | `var(--color-danger)` |
| `warning` | `var(--color-warning)` |
| `info` | `var(--text-muted)` |

### Icon Rendering Rules

- Size: `16px` (`fontSize: '16px'`)
- Position: float **above** the block's top edge (`top: -8px`) via `overflow: visible` on the outer wrapper
- `pointerEvents: none` — clicks pass through to the block button
- **Left side** (`left: 4px`): conflict (`warning`) + all `warningIcons` in array order
- **Right side** (`right: 4px`): lock icon only
- Fallback icon for unknown `warn.type`: `info`
