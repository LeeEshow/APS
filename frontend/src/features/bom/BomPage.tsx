import React, { Suspense, lazy } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useBomViewModel } from './useBomViewModel';
import type { BomDto, MaterialDto } from './types';

const ImportWizard = lazy(() => import('@/features/imports/ImportWizard'));

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatCycleTime(sec: number): string {
  if (sec >= 3600) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return m > 0 ? `${h} 時 ${m} 分` : `${h} 小時`;
  }
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s > 0 ? `${m} 分 ${s} 秒` : `${m} 分鐘`;
  }
  return `${sec} 秒`;
}

const MATERIAL_TYPE_LABEL: Record<string, string> = { RAW: '原物料', WIP: '在製品', FINISH: '成品' };
const MATERIAL_TYPE: Record<string, { bg: string; color: string }> = {
  RAW:    { bg: 'var(--color-accent-light)', color: 'var(--color-accent)' },
  WIP:    { bg: 'var(--color-warning-bg)',   color: 'var(--color-warning)' },
  FINISH: { bg: 'var(--color-success-bg)',   color: 'var(--color-success)' },
};

// ─── Styles ──────────────────────────────────────────────────────────────────

const S = {
  page: {
    padding: '16px 20px',
    animation: 'fadeIn 0.2s ease-out',
    height: '100%',
    boxSizing: 'border-box' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 12,
  },
  card: {
    backgroundColor: 'var(--bg-surface)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 'var(--radius-xl)',
    overflow: 'hidden',
    flex: 1,
    display: 'flex',
    flexDirection: 'column' as const,
    minHeight: 0,
  },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '12px 16px',
    borderBottom: '1px solid var(--border-subtle)',
    flexShrink: 0,
  },
  tabBtn: (active: boolean): React.CSSProperties => ({
    padding: '5px 14px',
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 500,
    border: 'none',
    cursor: 'pointer',
    background: active ? 'var(--color-primary-500)' : 'transparent',
    color: active ? '#fff' : 'var(--text-secondary)',
    transition: 'background 0.15s, color 0.15s',
  }),
  searchInput: {
    flex: 1,
    padding: '5px 10px',
    borderRadius: 6,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-page)',
    color: 'var(--text-primary)',
    fontSize: 13,
    outline: 'none',
  } as React.CSSProperties,
  tableWrapper: {
    overflow: 'auto',
    flex: 1,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: 13,
  },
  th: {
    padding: '8px 14px',
    textAlign: 'left' as const,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.04em',
    color: 'var(--text-muted)',
    textTransform: 'uppercase' as const,
    borderBottom: '1px solid var(--border-subtle)',
    whiteSpace: 'nowrap' as const,
    position: 'sticky' as const,
    top: 0,
    background: 'var(--bg-surface)',
    zIndex: 1,
  },
  td: {
    padding: '10px 14px',
    borderBottom: '1px solid var(--border-subtle)',
    color: 'var(--text-primary)',
    verticalAlign: 'middle' as const,
  },
  tdMuted: {
    padding: '10px 14px',
    borderBottom: '1px solid var(--border-subtle)',
    color: 'var(--text-secondary)',
    verticalAlign: 'middle' as const,
  },
  emptyState: {
    padding: '48px 24px',
    textAlign: 'center' as const,
    color: 'var(--text-muted)',
    fontSize: 14,
  },
  expandBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '0 4px',
    color: 'var(--text-muted)',
    fontSize: 12,
    display: 'flex',
    alignItems: 'center',
  } as React.CSSProperties,
  componentRow: {
    background: 'var(--bg-page)',
  },
  componentTd: {
    padding: '7px 14px 7px 44px',
    borderBottom: '1px solid var(--border-subtle)',
    color: 'var(--text-secondary)',
    fontSize: 12,
    verticalAlign: 'middle' as const,
  },
  infoNote: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '7px 16px',
    background: 'var(--color-primary-500)11',
    borderBottom: '1px solid var(--border-subtle)',
    fontSize: 12,
    color: 'var(--color-primary-500)',
    flexShrink: 0,
  } as React.CSSProperties,
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function MaterialTable({ materials }: { materials: MaterialDto[] }) {
  if (materials.length === 0) {
    return <div style={S.emptyState}>尚無物料資料。請使用「匯入物料」上傳 Excel 檔案。</div>;
  }
  return (
    <div style={S.tableWrapper}>
      <table style={S.table}>
        <thead>
          <tr>
            <th style={S.th}>料號</th>
            <th style={S.th}>名稱</th>
            <th style={S.th}>類型</th>
            <th style={S.th}>單位</th>
            <th style={{ ...S.th, textAlign: 'right' }}>前置天數</th>
            <th style={{ ...S.th, textAlign: 'right' }}>最小採購量</th>
            <th style={S.th}>規格描述</th>
          </tr>
        </thead>
        <tbody>
          {materials.map((m) => (
            <tr key={m.materialId}>
              <td style={{ ...S.td, fontFamily: 'monospace', fontWeight: 600 }}>{m.materialId}</td>
              <td style={S.td}>{m.materialName}</td>
              <td style={S.td}>
                <Badge
                  bg={(MATERIAL_TYPE[m.materialType] ?? MATERIAL_TYPE.RAW).bg}
                  color={(MATERIAL_TYPE[m.materialType] ?? MATERIAL_TYPE.RAW).color}
                >
                  {MATERIAL_TYPE_LABEL[m.materialType] ?? m.materialType}
                </Badge>
              </td>
              <td style={S.tdMuted}>{m.unit}</td>
              <td style={{ ...S.tdMuted, textAlign: 'right' }}>{m.leadTimeDays} 天</td>
              <td style={{ ...S.tdMuted, textAlign: 'right' }}>{m.minOrderQty.toLocaleString()}</td>
              <td style={S.tdMuted}>{m.description ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BomTable({
  boms,
  materialMap,
  expandedBomIds,
  toggleExpand,
}: {
  boms: BomDto[];
  materialMap: Map<string, MaterialDto>;
  expandedBomIds: Set<string>;
  toggleExpand: (id: string) => void;
}) {
  if (boms.length === 0) {
    return <div style={S.emptyState}>尚無 BOM 資料。請使用「匯入 BOM」上傳 Excel 檔案。</div>;
  }
  return (
    <div style={S.tableWrapper}>
      <table style={S.table}>
        <thead>
          <tr>
            <th style={{ ...S.th, width: 32 }} />
            <th style={S.th}>成品料號</th>
            <th style={S.th}>成品名稱</th>
            <th style={{ ...S.th, textAlign: 'right' }}>生產週期</th>
            <th style={S.th}>單位</th>
            <th style={{ ...S.th, textAlign: 'right' }}>最小批量</th>
            <th style={{ ...S.th, textAlign: 'right' }}>安全庫存</th>
            <th style={{ ...S.th, textAlign: 'right' }}>子件數</th>
          </tr>
        </thead>
        <tbody>
          {boms.map((b) => {
            const expanded = expandedBomIds.has(b.bomId);
            return (
              <React.Fragment key={b.bomId}>
                <tr
                  style={{ cursor: 'pointer' }}
                  onClick={() => toggleExpand(b.bomId)}
                >
                  <td style={{ ...S.td, padding: '10px 4px 10px 12px' }}>
                    <button style={S.expandBtn} tabIndex={-1}>
                      <span
                        className="material-icons"
                        style={{
                          fontSize: 16,
                          transition: 'transform 0.15s',
                          transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
                          display: 'block',
                        }}
                      >
                        chevron_right
                      </span>
                    </button>
                  </td>
                  <td style={{ ...S.td, fontFamily: 'monospace', fontWeight: 600 }}>{b.bomId}</td>
                  <td style={S.td}>{b.bomName}</td>
                  <td style={{ ...S.tdMuted, textAlign: 'right' }}>{formatCycleTime(b.cycleTimeSec)}</td>
                  <td style={S.tdMuted}>{b.unit}</td>
                  <td style={{ ...S.tdMuted, textAlign: 'right' }}>{b.minLotSize.toLocaleString()}</td>
                  <td style={{ ...S.tdMuted, textAlign: 'right' }}>{b.safetyStockQty.toLocaleString()}</td>
                  <td style={{ ...S.tdMuted, textAlign: 'right' }}>{b.components.length}</td>
                </tr>
                {expanded && b.components.map((c, i) => {
                  const mat = materialMap.get(c.componentMaterialId);
                  return (
                    <tr key={i} style={S.componentRow}>
                      <td style={S.componentTd} />
                      <td style={{ ...S.componentTd, fontFamily: 'monospace' }}>
                        {c.componentMaterialId}
                      </td>
                      <td style={S.componentTd} colSpan={2}>
                        {mat?.materialName ?? '—'}
                        {mat && (
                          <Badge
                            bg={(MATERIAL_TYPE[mat.materialType] ?? MATERIAL_TYPE.RAW).bg}
                            color={(MATERIAL_TYPE[mat.materialType] ?? MATERIAL_TYPE.RAW).color}
                            style={{ marginLeft: 6 }}
                          >
                            {MATERIAL_TYPE_LABEL[mat.materialType]}
                          </Badge>
                        )}
                      </td>
                      <td style={{ ...S.componentTd, textAlign: 'right' }}>
                        × {c.qtyPerUnit} {c.unit}
                      </td>
                      <td style={S.componentTd}>Lv.{c.level}</td>
                      <td style={S.componentTd} colSpan={2} />
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LoadingState() {
  return (
    <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
      <span className="material-icons" style={{ fontSize: 24, animation: 'spin 1s linear infinite', display: 'block', marginBottom: 8 }}>
        autorenew
      </span>
      載入中…
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-danger)', fontSize: 14 }}>
      <span className="material-icons" style={{ display: 'block', marginBottom: 8 }}>error_outline</span>
      {message}
      <br />
      <Button variant="secondary" size="sm" onClick={onRetry} style={{ marginTop: 12 }}>
        重試
      </Button>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function BomPage() {
  const vm = useBomViewModel();

  return (
    <div style={S.page}>
      <div style={S.card}>
        {/* Toolbar */}
        <div style={S.toolbar}>
          <button style={S.tabBtn(vm.tab === 'material')} onClick={() => vm.setTab('material')}>
            物料清單
          </button>
          <button style={S.tabBtn(vm.tab === 'bom')} onClick={() => vm.setTab('bom')}>
            BOM 清單
          </button>

          <div style={{ flex: 1 }} />

          {vm.tab === 'material' ? (
            <>
              <input
                style={S.searchInput}
                placeholder="搜尋料號 / 名稱…"
                value={vm.materialSearch}
                onChange={(e) => vm.setMaterialSearch(e.target.value)}
              />
              <Button variant="secondary" size="sm" onClick={() => vm.setImportTarget('MATERIAL')}
                style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span className="material-icons" style={{ fontSize: 16 }}>upload_file</span>
                匯入物料
              </Button>
            </>
          ) : (
            <>
              <input
                style={S.searchInput}
                placeholder="搜尋成品料號 / 名稱…"
                value={vm.bomSearch}
                onChange={(e) => vm.setBomSearch(e.target.value)}
              />
              <Button variant="secondary" size="sm" onClick={() => vm.setImportTarget('BOM')}
                style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span className="material-icons" style={{ fontSize: 16 }}>upload_file</span>
                匯入 BOM
              </Button>
            </>
          )}
        </div>

        {/* BOM import note */}
        {vm.tab === 'bom' && (
          <div style={S.infoNote}>
            <span className="material-icons" style={{ fontSize: 15 }}>info</span>
            匯入 BOM 前，請先確認物料主檔已匯入完成（子件料號必須存在於物料清單中）。
          </div>
        )}

        {/* Content */}
        {vm.isLoading ? (
          <LoadingState />
        ) : vm.error ? (
          <ErrorState message={vm.error} onRetry={vm.reload} />
        ) : vm.tab === 'material' ? (
          <MaterialTable materials={vm.materials} />
        ) : (
          <BomTable
            boms={vm.boms}
            materialMap={vm.materialMap}
            expandedBomIds={vm.expandedBomIds}
            toggleExpand={vm.toggleExpand}
          />
        )}
      </div>

      {/* Import Wizard */}
      {vm.importTarget && (
        <Suspense fallback={null}>
          <ImportWizard
            importType={vm.importTarget}
            title={vm.importTarget === 'MATERIAL' ? '匯入物料主檔' : '匯入 BOM 清單'}
            onClose={() => vm.setImportTarget(null)}
            onSuccess={vm.onImportSuccess}
          />
        </Suspense>
      )}
    </div>
  );
}

export default BomPage;
