import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useSoViewModel } from './useSoViewModel';
import type { SoCreateFormValues, SoDto, SoStatus } from './types';

const ImportWizard = lazy(() => import('@/features/imports/ImportWizard'));

// ─── Status helpers ───────────────────────────────────────────────────────────

const SO_STATUS_LABEL: Record<SoStatus, string> = {
  OPEN:      '未完成',
  PARTIAL:   '部分出貨',
  CLOSED:    '已完成',
  CANCELLED: '已取消',
};

const SO_STATUS: Record<SoStatus, { bg: string; color: string }> = {
  OPEN:      { bg: 'var(--color-accent-light)', color: 'var(--color-accent)' },
  PARTIAL:   { bg: 'var(--color-warning-bg)',   color: 'var(--color-warning)' },
  CLOSED:    { bg: 'var(--color-neutral-100)',  color: 'var(--color-neutral-500)' },
  CANCELLED: { bg: 'var(--color-danger-bg)',    color: 'var(--color-danger)' },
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
  searchInput: {
    flex: 1,
    maxWidth: 320,
    padding: '5px 10px',
    borderRadius: 6,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-app)',
    color: 'var(--text-primary)',
    fontSize: 13,
    outline: 'none',
  } as React.CSSProperties,
  tableWrapper: { overflow: 'auto', flex: 1 },
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 13 },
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
  expandBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '0 4px',
    color: 'var(--text-muted)',
    display: 'flex',
    alignItems: 'center',
  } as React.CSSProperties,
  lineItemTd: {
    padding: '7px 14px 7px 44px',
    borderBottom: '1px solid var(--border-subtle)',
    color: 'var(--text-secondary)',
    fontSize: 12,
    verticalAlign: 'middle' as const,
  },
  emptyState: {
    padding: '48px 24px',
    textAlign: 'center' as const,
    color: 'var(--text-muted)',
    fontSize: 14,
  },
  // Modal
  scrim: {
    position: 'fixed' as const,
    inset: 0,
    zIndex: 1000,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--modal-scrim)',
    backdropFilter: 'blur(6px)',
  },
  modal: {
    width: 480,
    maxWidth: 'calc(100vw - 40px)',
    borderRadius: 12,
    border: '1px solid var(--modal-border)',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column' as const,
    boxShadow: '0 16px 48px rgba(0,0,0,0.12)',
  },
  modalHeader: {
    background: 'var(--modal-bg-header)',
    borderBottom: '1px solid var(--modal-border)',
    padding: '16px 20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalBody: { background: 'var(--modal-bg-body)', padding: '20px 20px 4px' },
  modalFooter: {
    background: 'var(--modal-bg-footer)',
    borderTop: '1px solid var(--modal-border)',
    padding: '12px 20px',
    display: 'flex',
    justifyContent: 'flex-end',
    gap: 8,
  },
  fieldLabel: {
    display: 'block',
    fontSize: 11,
    fontWeight: 500,
    color: 'var(--text-muted)',
    marginBottom: 4,
    letterSpacing: '0.04em',
    textTransform: 'uppercase' as const,
  },
  fieldInput: {
    width: '100%',
    background: 'none',
    border: 'none',
    borderBottom: '1px solid var(--border-strong)',
    padding: '6px 0',
    fontSize: 14,
    color: 'var(--text-primary)',
    outline: 'none',
    boxSizing: 'border-box' as const,
  } as React.CSSProperties,
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: SoStatus }) {
  const s = SO_STATUS[status] ?? { bg: 'var(--color-neutral-100)', color: 'var(--color-neutral-500)' };
  return <Badge bg={s.bg} color={s.color}>{SO_STATUS_LABEL[status] ?? status}</Badge>;
}

function SoTable({
  sos,
  expandedSoIds,
  toggleExpand,
}: {
  sos: SoDto[];
  expandedSoIds: Set<string>;
  toggleExpand: (soId: string) => void;
}) {
  if (sos.length === 0) {
    return (
      <div style={S.emptyState}>
        尚無訂單資料。請手動新增或使用「匯入 SO」上傳 Excel 檔案。
      </div>
    );
  }

  return (
    <div style={S.tableWrapper}>
      <table style={S.table}>
        <thead>
          <tr>
            <th style={{ ...S.th, width: 32 }} />
            <th style={S.th}>訂單號</th>
            <th style={S.th}>客戶</th>
            <th style={S.th}>下單日期</th>
            <th style={{ ...S.th, textAlign: 'right' }}>品項數</th>
            <th style={S.th}>最早出貨日</th>
            <th style={S.th}>狀態</th>
          </tr>
        </thead>
        <tbody>
          {sos.map((so) => {
            const expanded = expandedSoIds.has(so.soId);
            const earliestDate = so.lines.length > 0
              ? so.lines.reduce(
                  (min, li) => (li.requiredShipDate < min ? li.requiredShipDate : min),
                  so.lines[0].requiredShipDate,
                )
              : '—';

            return (
              <React.Fragment key={so.soId}>
                <tr style={{ cursor: 'pointer' }} onClick={() => toggleExpand(so.soId)}>
                  <td style={{ ...S.td, padding: '10px 4px 10px 12px' }}>
                    <button style={S.expandBtn} tabIndex={-1} aria-label={expanded ? '收合' : '展開'}>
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
                  <td style={{ ...S.td, fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{so.soId}</td>
                  <td style={S.td}>{so.customerName || '—'}</td>
                  <td style={S.tdMuted}>{so.soDate}</td>
                  <td style={{ ...S.tdMuted, textAlign: 'right' }}>{so.lines.length}</td>
                  <td style={S.tdMuted}>{earliestDate}</td>
                  <td style={S.td}><StatusBadge status={so.status} /></td>
                </tr>
                {expanded && so.lines.map((li) => (
                  <tr key={li.lineNo} style={{ background: 'var(--bg-app)' }}>
                    <td style={S.lineItemTd} />
                    <td style={{ ...S.lineItemTd, fontFamily: 'var(--font-mono)' }}>#{li.lineNo}</td>
                    <td style={S.lineItemTd} colSpan={2}>
                      {li.bomId}
                      {li.bomName && <span style={{ color: 'var(--text-muted)', marginLeft: 6 }}>· {li.bomName}</span>}
                    </td>
                    <td style={{ ...S.lineItemTd, textAlign: 'right' }}>{li.requiredQty.toLocaleString()}</td>
                    <td style={S.lineItemTd}>{li.requiredShipDate}</td>
                    <td style={S.lineItemTd} />
                  </tr>
                ))}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AddSoModal({
  values,
  patchForm,
  isSubmitting,
  submitError,
  onClose,
  onSubmit,
}: {
  values: SoCreateFormValues;
  patchForm: (patch: Partial<SoCreateFormValues>) => void;
  isSubmitting: boolean;
  submitError: string | null;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { firstInputRef.current?.focus(); }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const isValid =
    values.soId.trim() !== '' &&
    values.customerId.trim() !== '' &&
    values.soDate !== '' &&
    values.bomId.trim() !== '' &&
    values.requiredQty > 0 &&
    values.requiredShipDate !== '';

  return (
    <div style={S.scrim} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={S.modal}>
        {/* Header */}
        <div style={S.modalHeader}>
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--modal-text-title)' }}>
            新增出貨需求單
          </span>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}
            aria-label="關閉"
          >
            <span className="material-icons" style={{ fontSize: 20 }}>close</span>
          </button>
        </div>

        {/* Body */}
        <div style={S.modalBody}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>訂單號 *</label>
              <input
                ref={firstInputRef}
                style={S.fieldInput}
                value={values.soId}
                onChange={(e) => patchForm({ soId: e.target.value })}
                placeholder="例：SO-2026-001"
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>客戶 ID *</label>
              <input
                style={S.fieldInput}
                value={values.customerId}
                onChange={(e) => patchForm({ customerId: e.target.value })}
                placeholder="例：C001"
              />
            </div>
            <div style={{ marginBottom: 20, gridColumn: '1 / -1' }}>
              <label style={S.fieldLabel}>客戶名稱</label>
              <input
                style={S.fieldInput}
                value={values.customerName}
                onChange={(e) => patchForm({ customerName: e.target.value })}
                placeholder="客戶公司名稱"
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>下單日期 *</label>
              <input
                type="date"
                style={S.fieldInput}
                value={values.soDate}
                onChange={(e) => patchForm({ soDate: e.target.value })}
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>成品料號 *</label>
              <input
                style={S.fieldInput}
                value={values.bomId}
                onChange={(e) => patchForm({ bomId: e.target.value })}
                placeholder="例：B001"
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>需求數量 *</label>
              <input
                type="number"
                min={1}
                style={S.fieldInput}
                value={values.requiredQty || ''}
                onChange={(e) => patchForm({ requiredQty: Number(e.target.value) })}
                placeholder="0"
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>最晚出貨日 *</label>
              <input
                type="date"
                style={S.fieldInput}
                value={values.requiredShipDate}
                onChange={(e) => patchForm({ requiredShipDate: e.target.value })}
              />
            </div>
          </div>

          {submitError && (
            <p style={{ color: 'var(--color-danger)', fontSize: 13, marginBottom: 12 }}>
              {submitError}
            </p>
          )}
        </div>

        {/* Footer */}
        <div style={S.modalFooter}>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>
            取消
          </Button>
          <Button variant="primary" size="sm" onClick={onSubmit} disabled={!isValid || isSubmitting}>
            {isSubmitting ? '新增中…' : '確認新增'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
      <span
        className="material-icons"
        style={{ fontSize: 24, animation: 'spin 1s linear infinite', display: 'block', marginBottom: 8 }}
      >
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

function SoPage() {
  const vm = useSoViewModel();

  return (
    <div style={S.page}>
      <div style={S.card}>
        {/* Toolbar */}
        <div style={S.toolbar}>
          <input
            style={S.searchInput}
            placeholder="搜尋訂單號 / 客戶 / 料號…"
            value={vm.search}
            onChange={(e) => vm.setSearch(e.target.value)}
          />
          <div style={{ flex: 1 }} />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => vm.setImportOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 4 }}
          >
            <span className="material-icons" style={{ fontSize: 16 }}>upload_file</span>
            匯入 SO
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={vm.openAddModal}
            style={{ display: 'flex', alignItems: 'center', gap: 4 }}
          >
            <span className="material-icons" style={{ fontSize: 16 }}>add</span>
            新增訂單
          </Button>
        </div>

        {/* Content */}
        {vm.isLoading ? (
          <LoadingState />
        ) : vm.error ? (
          <ErrorState message={vm.error} onRetry={vm.reload} />
        ) : (
          <SoTable
            sos={vm.sos}
            expandedSoIds={vm.expandedSoIds}
            toggleExpand={vm.toggleExpand}
          />
        )}
      </div>

      {/* Add Modal */}
      {vm.addModalOpen && (
        <AddSoModal
          values={vm.formValues}
          patchForm={vm.patchForm}
          isSubmitting={vm.isSubmitting}
          submitError={vm.submitError}
          onClose={vm.closeAddModal}
          onSubmit={vm.submitNewSo}
        />
      )}

      {/* Import Wizard */}
      {vm.importOpen && (
        <Suspense fallback={null}>
          <ImportWizard
            importType="SO"
            title="匯入出貨需求單 (SO)"
            onClose={() => vm.setImportOpen(false)}
            onSuccess={vm.onImportSuccess}
          />
        </Suspense>
      )}
    </div>
  );
}

export default SoPage;
