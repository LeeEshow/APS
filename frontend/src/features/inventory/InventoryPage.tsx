import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useInventoryViewModel } from './useInventoryViewModel';
import type { ExpectedReceiptDto, InventorySnapshotDto, ReceiptFormValues, ReceiptStatus } from './types';

const ImportWizard = lazy(() => import('@/features/imports/ImportWizard'));

// ─── Status helpers ───────────────────────────────────────────────────────────

const RECEIPT_STATUS_LABEL: Record<ReceiptStatus, string> = {
  PLANNED:   '待到貨',
  ARRIVED:   '已到貨',
  CANCELLED: '已取消',
};

const RECEIPT_STATUS: Record<ReceiptStatus, { bg: string; color: string }> = {
  PLANNED:   { bg: 'var(--color-accent-light)', color: 'var(--color-accent)' },
  ARRIVED:   { bg: 'var(--color-success-bg)',   color: 'var(--color-success)' },
  CANCELLED: { bg: 'var(--color-neutral-100)',  color: 'var(--color-neutral-500)' },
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
    background: active ? 'var(--color-accent)' : 'transparent',
    color: active ? '#fff' : 'var(--text-secondary)',
    transition: 'background 0.15s, color 0.15s',
  }),
  searchInput: {
    flex: 1,
    maxWidth: 280,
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
    width: 440,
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

function StatusBadge({ status }: { status: ReceiptStatus }) {
  const s = RECEIPT_STATUS[status] ?? { bg: 'var(--color-neutral-100)', color: 'var(--color-neutral-500)' };
  return <Badge bg={s.bg} color={s.color}>{RECEIPT_STATUS_LABEL[status] ?? status}</Badge>;
}

function SnapshotTable({ snapshots }: { snapshots: InventorySnapshotDto[] }) {
  if (snapshots.length === 0) {
    return (
      <div style={S.emptyState}>
        尚無庫存快照。請使用「匯入庫存」上傳 Excel 檔案。
      </div>
    );
  }
  return (
    <div style={S.tableWrapper}>
      <table style={S.table}>
        <thead>
          <tr>
            <th style={S.th}>料號</th>
            <th style={S.th}>物料名稱</th>
            <th style={{ ...S.th, textAlign: 'right' }}>現貨量</th>
            <th style={{ ...S.th, textAlign: 'right' }}>在途量</th>
            <th style={{ ...S.th, textAlign: 'right' }}>可用量</th>
            <th style={S.th}>快照日期</th>
          </tr>
        </thead>
        <tbody>
          {snapshots.map((s) => (
            <tr key={s.materialId}>
              <td style={{ ...S.td, fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{s.materialId}</td>
              <td style={S.td}>{s.materialName ?? '—'}</td>
              <td style={{ ...S.tdMuted, textAlign: 'right' }}>{s.onHandQty.toLocaleString()}</td>
              <td style={{ ...S.tdMuted, textAlign: 'right' }}>
                {s.inTransitQty > 0 ? (
                  <span style={{ color: 'var(--color-accent)' }}>+{s.inTransitQty.toLocaleString()}</span>
                ) : '—'}
              </td>
              <td style={{ ...S.td, textAlign: 'right', fontWeight: 600 }}>
                {(s.onHandQty + s.inTransitQty).toLocaleString()}
              </td>
              <td style={S.tdMuted}>{s.snapshotDate}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReceiptTable({
  receipts,
  cancelConfirmId,
  isCancelling,
  onEdit,
  onRequestCancel,
  onConfirmCancel,
  onDismissCancel,
}: {
  receipts: ExpectedReceiptDto[];
  cancelConfirmId: number | null;
  isCancelling: boolean;
  onEdit: (r: ExpectedReceiptDto) => void;
  onRequestCancel: (id: number) => void;
  onConfirmCancel: (id: number) => void;
  onDismissCancel: () => void;
}) {
  if (receipts.length === 0) {
    return (
      <div style={S.emptyState}>
        尚無預計入庫記錄。請手動新增或使用「匯入到貨」上傳 Excel 檔案。
      </div>
    );
  }

  return (
    <div style={S.tableWrapper}>
      <table style={S.table}>
        <thead>
          <tr>
            <th style={S.th}>料號</th>
            <th style={S.th}>物料名稱</th>
            <th style={S.th}>來源單號</th>
            <th style={{ ...S.th, textAlign: 'right' }}>預計數量</th>
            <th style={S.th}>預計到貨日</th>
            <th style={S.th}>狀態</th>
            <th style={{ ...S.th, width: 140 }} />
          </tr>
        </thead>
        <tbody>
          {receipts.map((r) => {
            const isConfirming = cancelConfirmId === r.id;
            const isActionable = r.status === 'PLANNED';

            return (
              <tr key={r.id}>
                <td style={{ ...S.td, fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{r.materialId}</td>
                <td style={S.td}>{r.materialName ?? '—'}</td>
                <td style={S.tdMuted}>{r.sourceRefId ?? '—'}</td>
                <td style={{ ...S.tdMuted, textAlign: 'right' }}>{r.qty.toLocaleString()}</td>
                <td style={S.tdMuted}>{r.expectedArrivalAt.substring(0, 10)}</td>
                <td style={S.td}><StatusBadge status={r.status} /></td>
                <td style={{ ...S.td, padding: '6px 14px' }}>
                  {isConfirming ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                      <span style={{ color: 'var(--color-danger)', whiteSpace: 'nowrap' }}>確認取消？</span>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => onConfirmCancel(r.id)}
                        disabled={isCancelling}
                        style={{ fontSize: 12, padding: '2px 8px' }}
                      >
                        是
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={onDismissCancel}
                        disabled={isCancelling}
                        style={{ fontSize: 12, padding: '2px 8px' }}
                      >
                        否
                      </Button>
                    </div>
                  ) : isActionable ? (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onEdit(r)}
                        style={{ fontSize: 12, padding: '2px 8px', display: 'flex', alignItems: 'center', gap: 2 }}
                      >
                        <span className="material-icons" style={{ fontSize: 14 }}>edit</span>
                        更新
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onRequestCancel(r.id)}
                        style={{ fontSize: 12, padding: '2px 8px', color: 'var(--color-danger)', display: 'flex', alignItems: 'center', gap: 2 }}
                      >
                        <span className="material-icons" style={{ fontSize: 14 }}>cancel</span>
                        取消
                      </Button>
                    </div>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ReceiptModal({
  isEditing,
  values,
  patchForm,
  isSubmitting,
  submitError,
  onClose,
  onSubmit,
}: {
  isEditing: boolean;
  values: ReceiptFormValues;
  patchForm: (patch: Partial<ReceiptFormValues>) => void;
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
    values.materialId.trim() !== '' &&
    values.qty > 0 &&
    values.expectedArrivalAt !== '' &&
    values.sourceType !== '';

  return (
    <div style={S.scrim} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={S.modal}>
        {/* Header */}
        <div style={S.modalHeader}>
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--modal-text-title)' }}>
            {isEditing ? '更新預計入庫' : '新增預計入庫'}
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
            <div style={{ marginBottom: 20, gridColumn: '1 / -1' }}>
              <label style={S.fieldLabel}>料號 *</label>
              <input
                ref={firstInputRef}
                style={{ ...S.fieldInput, opacity: isEditing ? 0.5 : 1 }}
                value={values.materialId}
                onChange={(e) => patchForm({ materialId: e.target.value })}
                placeholder="例：M001"
                readOnly={isEditing}
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>來源類型 *</label>
              <select
                style={{ ...S.fieldInput, appearance: 'none' as const }}
                value={values.sourceType}
                onChange={(e) => patchForm({ sourceType: e.target.value })}
              >
                <option value="PO">採購單 (PO)</option>
                <option value="WIP">在製品 (WIP)</option>
                <option value="MANUAL">手動 (MANUAL)</option>
              </select>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>來源單號</label>
              <input
                style={S.fieldInput}
                value={values.sourceRefId}
                onChange={(e) => patchForm({ sourceRefId: e.target.value })}
                placeholder="留空則不填"
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>預計數量 *</label>
              <input
                type="number"
                min={1}
                style={S.fieldInput}
                value={values.qty || ''}
                onChange={(e) => patchForm({ qty: Number(e.target.value) })}
                placeholder="0"
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={S.fieldLabel}>預計到貨日 *</label>
              <input
                type="date"
                style={S.fieldInput}
                value={values.expectedArrivalAt}
                onChange={(e) => patchForm({ expectedArrivalAt: e.target.value })}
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
            {isSubmitting ? (isEditing ? '更新中…' : '新增中…') : (isEditing ? '確認更新' : '確認新增')}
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

function InventoryPage() {
  const vm = useInventoryViewModel();

  return (
    <div style={S.page}>
      <div style={S.card}>
        {/* Toolbar */}
        <div style={S.toolbar}>
          <button style={S.tabBtn(vm.tab === 'snapshot')} onClick={() => vm.setTab('snapshot')}>
            庫存快照
          </button>
          <button style={S.tabBtn(vm.tab === 'receipt')} onClick={() => vm.setTab('receipt')}>
            預計入庫
          </button>

          <div style={{ flex: 1 }} />

          <input
            style={S.searchInput}
            placeholder="搜尋料號 / 名稱…"
            value={vm.search}
            onChange={(e) => vm.setSearch(e.target.value)}
          />

          {vm.tab === 'snapshot' ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => vm.setImportTarget('INVENTORY')}
              style={{ display: 'flex', alignItems: 'center', gap: 4 }}
            >
              <span className="material-icons" style={{ fontSize: 16 }}>upload_file</span>
              匯入庫存
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => vm.setImportTarget('RECEIPT')}
                style={{ display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <span className="material-icons" style={{ fontSize: 16 }}>upload_file</span>
                匯入到貨
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={vm.openAddModal}
                style={{ display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <span className="material-icons" style={{ fontSize: 16 }}>add</span>
                新增入庫
              </Button>
            </>
          )}
        </div>

        {/* Content */}
        {vm.isLoading ? (
          <LoadingState />
        ) : vm.error ? (
          <ErrorState message={vm.error} onRetry={vm.reload} />
        ) : vm.tab === 'snapshot' ? (
          <SnapshotTable snapshots={vm.snapshots} />
        ) : (
          <ReceiptTable
            receipts={vm.receipts}
            cancelConfirmId={vm.cancelConfirmId}
            isCancelling={vm.isCancelling}
            onEdit={vm.openEditModal}
            onRequestCancel={vm.setCancelConfirmId}
            onConfirmCancel={vm.confirmCancel}
            onDismissCancel={() => vm.setCancelConfirmId(null)}
          />
        )}
      </div>

      {/* Receipt Modal (add / edit) */}
      {vm.receiptModal.open && (
        <ReceiptModal
          isEditing={vm.receiptModal.editing !== null}
          values={vm.formValues}
          patchForm={vm.patchForm}
          isSubmitting={vm.isSubmitting}
          submitError={vm.submitError}
          onClose={vm.closeModal}
          onSubmit={vm.submitReceipt}
        />
      )}

      {/* Import Wizard */}
      {vm.importTarget && (
        <Suspense fallback={null}>
          <ImportWizard
            importType={vm.importTarget}
            title={vm.importTarget === 'INVENTORY' ? '匯入庫存快照' : '匯入預計到貨'}
            onClose={() => vm.setImportTarget(null)}
            onSuccess={vm.onImportSuccess}
          />
        </Suspense>
      )}
    </div>
  );
}

export default InventoryPage;
