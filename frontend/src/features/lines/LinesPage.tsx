import React from 'react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { useLinesViewModel } from './useLinesViewModel';
import type { MaintenanceSchedule } from './types';

// ─── Display helpers ─────────────────────────────────────────────────────────

const DAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

const DOW_OPTIONS = DAY_LABELS.map((l, i) => ({ value: String(i), label: `週${l}` }));

const MAINT_TYPE_OPTIONS = [
  { value: 'PERIODIC', label: '週期性保養' },
  { value: 'ONE_TIME', label: '單次保養' },
];

const RECURRENCE_OPTIONS = [
  { value: 'DAILY', label: '每日' },
  { value: 'WEEKLY', label: '每週' },
  { value: 'MONTHLY', label: '每月' },
];

function formatMaintSchedule(m: MaintenanceSchedule): string {
  if (m.maintenanceType === 'ONE_TIME') {
    return m.effectiveDate;
  }
  if (m.recurrence === 'WEEKLY' && m.dayOfWeek !== undefined) {
    return `每週${DAY_LABELS[m.dayOfWeek]}`;
  }
  if (m.recurrence === 'DAILY') return '每日';
  if (m.recurrence === 'MONTHLY') return '每月';
  return '-';
}

// ─── Components ──────────────────────────────────────────────────────────────

const SectionCard: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{
    backgroundColor: 'var(--bg-surface)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 'var(--radius-xl)',
    ...style,
  }}>
    {children}
  </div>
);

const SectionHeader: React.FC<{ title: string; action?: React.ReactNode }> = ({ title, action }) => (
  <div style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 20px',
    borderBottom: '1px solid var(--border-subtle)',
  }}>
    <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>{title}</span>
    {action}
  </div>
);

// ─── New Line Modal ───────────────────────────────────────────────────────────

const DEFAULT_NEW_LINE: import('./types').LineFormValues = {
  lineId: '',
  lineName: '',
  lineType: '',
  displayColor: '#5c7c99',
  dailyAvailableHours: 20,
  setupTimeMin: 30,
  minLotSize: 50,
  flexibilityPct: 10,
  isActive: true,
};

interface NewLineModalProps {
  isSaving: boolean;
  onSave: (form: import('./types').LineFormValues) => void;
  onClose: () => void;
}

const NewLineModal: React.FC<NewLineModalProps> = ({ isSaving, onSave, onClose }) => {
  const [form, setForm] = React.useState({ ...DEFAULT_NEW_LINE });
  const update = <K extends keyof import('./types').LineFormValues>(field: K, value: import('./types').LineFormValues[K]) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); onSave(form); };

  return (
    <div style={{
      position: 'fixed', inset: 0,
      backgroundColor: 'var(--modal-scrim)',
      backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 200,
    }}>
      <form onSubmit={handleSubmit} style={{
        width: 520,
        backgroundColor: 'var(--modal-bg-body)',
        border: '1px solid var(--modal-border)',
        borderRadius: 'var(--radius-2xl)',
        boxShadow: '0 24px 48px -8px rgba(0,0,0,0.15), 0 8px 16px -4px rgba(0,0,0,0.08)',
        overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 20px', borderBottom: '1px solid var(--modal-border)',
          backgroundColor: 'var(--modal-bg-header)',
        }}>
          <span style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--modal-text-title)' }}>新增產線</span>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}
            style={{ width: 28, height: 28, padding: 0, color: 'var(--text-muted)' }}>
            <span className="material-icons" style={{ fontSize: 16 }}>close</span>
          </Button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Input
            label="產線 ID"
            value={form.lineId}
            onChange={(e) => update('lineId', e.target.value)}
            required
            placeholder="例如：LINE-04"
            hint="建立後不可修改，需全系統唯一"
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Input
              label="產線名稱"
              value={form.lineName}
              onChange={(e) => update('lineName', e.target.value)}
              required
              placeholder="例如：產線 4"
            />
            <Input
              label="製程類型"
              value={form.lineType}
              onChange={(e) => update('lineType', e.target.value)}
              placeholder="例如：SMT / ASSEMBLY"
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'end' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>週曆顯示顏色</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 6, borderBottom: '1.5px solid var(--border-strong)' }}>
                <input type="color" value={form.displayColor} onChange={(e) => update('displayColor', e.target.value)}
                  style={{ width: 28, height: 28, border: 'none', borderRadius: 6, cursor: 'pointer', padding: 1, background: 'transparent' }} />
                <span style={{ fontSize: '0.875rem', color: 'var(--text-primary)', fontFamily: 'var(--font-mono, monospace)', letterSpacing: '0.04em' }}>
                  {form.displayColor}
                </span>
                <div style={{ marginLeft: 'auto', width: 20, height: 20, borderRadius: 4, backgroundColor: form.displayColor, border: '1px solid rgba(0,0,0,0.1)' }} />
              </div>
            </div>
            <Input
              label="每日可用工時（小時）"
              type="number" min={1} max={24} step={0.5}
              value={form.dailyAvailableHours}
              onChange={(e) => update('dailyAvailableHours', Number(e.target.value))}
              required
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Input label="換線時間（分鐘）" type="number" min={0}
              value={form.setupTimeMin} onChange={(e) => update('setupTimeMin', Number(e.target.value))} required />
            <Input label="最小生產批量（pcs）" type="number" min={1}
              value={form.minLotSize} onChange={(e) => update('minLotSize', Number(e.target.value))} required />
            <Input label="產能彈性係數（%）" type="number" min={0} max={100}
              value={form.flexibilityPct} onChange={(e) => update('flexibilityPct', Number(e.target.value))} required />
          </div>
        </div>

        {/* Footer */}
        <div style={{
          display: 'flex', justifyContent: 'flex-end', gap: 8,
          padding: '12px 20px', borderTop: '1px solid var(--modal-border)',
          backgroundColor: 'var(--modal-bg-footer)',
        }}>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>取消</Button>
          <Button type="submit" variant="primary" size="sm"
            disabled={isSaving || !form.lineId.trim() || !form.lineName.trim()}>
            {isSaving ? '建立中…' : '新增'}
          </Button>
        </div>
      </form>
    </div>
  );
};

// ─── Maintenance Modal ────────────────────────────────────────────────────────

interface MaintModalProps {
  mode: 'new' | 'edit';
  values: {
    maintenanceType: 'PERIODIC' | 'ONE_TIME';
    recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'NONE';
    dayOfWeek: number;
    startTime: string;
    durationMin: number;
    effectiveDate: string;
    expiryDate: string;
  };
  isSaving: boolean;
  onUpdate: <K extends 'maintenanceType' | 'recurrence' | 'dayOfWeek' | 'startTime' | 'durationMin' | 'effectiveDate' | 'expiryDate'>(
    field: K,
    value: any
  ) => void;
  onSave: () => void;
  onClose: () => void;
}

const MaintenanceModal: React.FC<MaintModalProps> = ({ mode, values, isSaving, onUpdate, onSave, onClose }) => {
  const isPeriodic = values.maintenanceType === 'PERIODIC';
  const isWeekly = values.recurrence === 'WEEKLY';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave();
  };

  return (
    <div style={{
      position: 'fixed', inset: 0,
      backgroundColor: 'var(--modal-scrim)',
      backdropFilter: 'blur(4px)',
      WebkitBackdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 200,
    }}>
      <form
        onSubmit={handleSubmit}
        style={{
          width: '480px',
          backgroundColor: 'var(--modal-bg-body)',
          border: '1px solid var(--modal-border)',
          borderRadius: 'var(--radius-2xl)',
          boxShadow: '0 24px 48px -8px rgba(0,0,0,0.15), 0 8px 16px -4px rgba(0,0,0,0.08)',
          overflow: 'visible',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 20px',
          borderBottom: '1px solid var(--modal-border)',
          backgroundColor: 'var(--modal-bg-header)',
          borderTopLeftRadius: 'var(--radius-2xl)',
          borderTopRightRadius: 'var(--radius-2xl)',
        }}>
          <span style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--modal-text-title)' }}>
            {mode === 'new' ? '新增保養時段' : '編輯保養時段'}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}
            style={{ width: 28, height: 28, padding: 0, color: 'var(--text-muted)' }}>
            <span className="material-icons" style={{ fontSize: 16 }}>close</span>
          </Button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 20, backgroundColor: 'var(--modal-bg-body)' }}>
          <Select
            label="保養類型"
            value={values.maintenanceType}
            onChange={(v) => {
              onUpdate('maintenanceType', v as 'PERIODIC' | 'ONE_TIME');
              if (v === 'PERIODIC') onUpdate('recurrence', 'WEEKLY');
              else onUpdate('recurrence', 'NONE');
            }}
            options={MAINT_TYPE_OPTIONS}
            required
          />

          {isPeriodic && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <Select
                label="週期"
                value={values.recurrence}
                onChange={(v) => onUpdate('recurrence', v as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                options={RECURRENCE_OPTIONS}
                required
              />
              {isWeekly && (
                <Select
                  label="星期"
                  value={String(values.dayOfWeek)}
                  onChange={(v) => onUpdate('dayOfWeek', Number(v))}
                  options={DOW_OPTIONS}
                  required
                />
              )}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Input
              label="開始時間"
              type="time"
              value={values.startTime}
              onChange={(e) => onUpdate('startTime', e.target.value)}
              required
            />
            <Input
              label="持續時間（分鐘）"
              type="number"
              min={1}
              value={values.durationMin}
              onChange={(e) => onUpdate('durationMin', Number(e.target.value))}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Input
              label="生效日期"
              type="date"
              value={values.effectiveDate}
              onChange={(e) => onUpdate('effectiveDate', e.target.value)}
              required
            />
            <Input
              label="失效日期（空白 = 永久）"
              type="date"
              value={values.expiryDate}
              onChange={(e) => onUpdate('expiryDate', e.target.value)}
            />
          </div>
        </div>

        {/* Footer */}
        <div style={{
          display: 'flex', justifyContent: 'flex-end', gap: 8,
          padding: '12px 20px',
          borderTop: '1px solid var(--modal-border)',
          backgroundColor: 'var(--modal-bg-footer)',
          borderBottomLeftRadius: 'var(--radius-2xl)',
          borderBottomRightRadius: 'var(--radius-2xl)',
        }}>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>取消</Button>
          <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
            {isSaving ? '儲存中…' : '儲存'}
          </Button>
        </div>
      </form>
    </div>
  );
};

// ─── LinesPage ────────────────────────────────────────────────────────────────

export const LinesPage: React.FC = () => {
  const vm = useLinesViewModel();

  const handleSelectLine = (lineId: string) => {
    vm.selectLine(lineId, vm.lines);
  };

  // ── Maintenance table row ─────────────────────────────────────────────────
  const renderMaintenanceRow = (m: MaintenanceSchedule) => (
    <tr key={m.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
      <td style={tdStyle}>
        <span style={{
          display: 'inline-block',
          padding: '2px 8px',
          borderRadius: 'var(--radius-full)',
          fontSize: '0.75rem',
          fontWeight: 500,
          backgroundColor: m.maintenanceType === 'PERIODIC' ? 'var(--color-accent-light)' : 'var(--color-neutral-100)',
          color: m.maintenanceType === 'PERIODIC' ? 'var(--color-accent)' : 'var(--text-secondary)',
        }}>
          {m.maintenanceType === 'PERIODIC' ? '週期性' : '單次'}
        </span>
      </td>
      <td style={tdStyle}>{formatMaintSchedule(m)}</td>
      <td style={tdStyle}>{m.startTime.slice(0, 5)}</td>
      <td style={tdStyle}>{m.durationMin} 分</td>
      <td style={tdStyle}>{m.effectiveDate}</td>
      <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
        <button
          type="button"
          onClick={() => vm.openEditMaintenance(m)}
          style={iconBtnStyle}
          title="編輯"
        >
          <span className="material-icons" style={{ fontSize: 16 }}>edit</span>
        </button>
        <button
          type="button"
          onClick={() => vm.deleteMaintenance(m.id)}
          style={{ ...iconBtnStyle, color: 'var(--color-danger)' }}
          title="刪除"
        >
          <span className="material-icons" style={{ fontSize: 16 }}>delete</span>
        </button>
      </td>
    </tr>
  );

  // ── Right panel: line form ────────────────────────────────────────────────
  const renderLineForm = () => {
    const line = vm.selectedLine;
    if (!line) return null;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Line settings card */}
        <SectionCard>
          <SectionHeader
            title="產線設定"
            action={
              <div style={{ display: 'flex', gap: 6 }}>
                {line.isActive ? (
                  <Button type="button" variant="secondary" size="sm"
                    onClick={() => vm.deactivateLine(line.lineId)} disabled={vm.pendingLineAction === 'deactivate'}
                    style={{ fontSize: '0.75rem' }}>停用</Button>
                ) : (
                  <Button type="button" variant="secondary" size="sm"
                    onClick={() => vm.reactivateLine(line.lineId)} disabled={vm.pendingLineAction === 'reactivate'}
                    style={{ fontSize: '0.75rem' }}>重新啟用</Button>
                )}
                <Button type="button" variant="danger" size="sm"
                  onClick={() => vm.deleteLinePermanent(line.lineId)} disabled={vm.pendingLineAction === 'delete'}
                  style={{ fontSize: '0.75rem' }}>永久刪除</Button>
              </div>
            }
          />

          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Row 1: name + type */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
              <Input
                label="產線名稱"
                value={vm.lineForm.lineName}
                onChange={(e) => vm.updateLineForm('lineName', e.target.value)}
                required
                placeholder="例如：產線 4"
              />
              <Input
                label="製程類型"
                value={vm.lineForm.lineType}
                onChange={(e) => vm.updateLineForm('lineType', e.target.value)}
                placeholder="例如：SMT / ASSEMBLY"
              />
            </div>

            {/* Row 2: color + daily hours */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'end' }}>
              {/* Color picker */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                  週曆顯示顏色
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 6, borderBottom: '1.5px solid var(--border-strong)' }}>
                  <input
                    type="color"
                    value={vm.lineForm.displayColor}
                    onChange={(e) => vm.updateLineForm('displayColor', e.target.value)}
                    style={{
                      width: 28, height: 28, border: 'none', borderRadius: 6,
                      cursor: 'pointer', padding: 1, background: 'transparent',
                    }}
                    title="選擇顏色"
                  />
                  <span style={{ fontSize: '0.875rem', color: 'var(--text-primary)', fontFamily: 'var(--font-mono, monospace)', letterSpacing: '0.04em' }}>
                    {vm.lineForm.displayColor}
                  </span>
                  {/* Preview swatch */}
                  <div style={{
                    marginLeft: 'auto', width: 20, height: 20,
                    borderRadius: 4, backgroundColor: vm.lineForm.displayColor,
                    border: '1px solid rgba(0,0,0,0.1)',
                  }} />
                </div>
              </div>

              <Input
                label="每日可用工時（小時）"
                type="number"
                min={1}
                max={24}
                step={0.5}
                value={vm.lineForm.dailyAvailableHours}
                onChange={(e) => vm.updateLineForm('dailyAvailableHours', Number(e.target.value))}
                required
              />
            </div>

            {/* Row 3: setup time + min lot + flexibility */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 20 }}>
              <Input
                label="換線時間（分鐘）"
                type="number"
                min={0}
                value={vm.lineForm.setupTimeMin}
                onChange={(e) => vm.updateLineForm('setupTimeMin', Number(e.target.value))}
                required
              />
              <Input
                label="最小生產批量（pcs）"
                type="number"
                min={1}
                value={vm.lineForm.minLotSize}
                onChange={(e) => vm.updateLineForm('minLotSize', Number(e.target.value))}
                required
              />
              <Input
                label="產能彈性係數（%）"
                type="number"
                min={0}
                max={100}
                step={1}
                value={vm.lineForm.flexibilityPct}
                onChange={(e) => vm.updateLineForm('flexibilityPct', Number(e.target.value))}
                required
              />
            </div>

            {/* Row 4: action buttons */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingTop: 4, gap: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button type="button" variant="secondary" size="sm" onClick={vm.cancelLineForm}>
                  取消
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={vm.pendingLineAction === 'save' || !vm.lineForm.lineName.trim()}
                  onClick={vm.saveLine}
                >
                  {vm.pendingLineAction === 'save' ? '儲存中…' : '儲存設定'}
                </Button>
              </div>
            </div>
          </div>
        </SectionCard>

        {/* Maintenance section */}
        {line && (
          <SectionCard>
            <SectionHeader
              title="保養時段"
              action={
                <Button type="button" variant="ghost" size="sm" onClick={vm.openNewMaintenance}
                  style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span className="material-icons" style={{ fontSize: 16 }}>add</span>
                  新增
                </Button>
              }
            />
            {line.maintenances.length === 0 ? (
              <div style={{
                padding: '32px 20px', textAlign: 'center',
                color: 'var(--text-muted)', fontSize: '0.875rem',
              }}>
                尚無保養時段設定
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      {['類型', '排程', '開始時間', '時長', '生效日期', '操作'].map((h) => (
                        <th key={h} style={thStyle}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {line.maintenances.map(renderMaintenanceRow)}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}
      </div>
    );
  };

  // ── Empty state ───────────────────────────────────────────────────────────
  const renderEmptyState = () => (
    <div style={{
      flex: 1, display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      color: 'var(--text-muted)', gap: 12,
    }}>
      <span className="material-icons" style={{ fontSize: 40, opacity: 0.4 }}>precision_manufacturing</span>
      <span style={{ fontSize: '0.875rem' }}>請從左側選擇產線，或點擊「新增產線」</span>
    </div>
  );

  // ── Loading / error ───────────────────────────────────────────────────────
  if (vm.isLoading) {
    return (
      <div className="feature-page" style={{ padding: 16 }}>
        <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>載入中…</div>
      </div>
    );
  }

  if (vm.error) {
    return (
      <div className="feature-page" style={{ padding: 16 }}>
        <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{vm.error}</div>
      </div>
    );
  }

  // ── Main layout ───────────────────────────────────────────────────────────
  return (
    <div
      className="feature-page"
      style={{ padding: 16, display: 'flex', flexDirection: 'column', height: '100%', gap: 0, animation: 'fadeIn 0.2s ease-out' }}
    >
      {/* Two-panel layout */}
      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
        {/* ── Left panel: line list ── */}
        <SectionCard style={{ width: 220, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <SectionHeader title="產線" />
          <ul style={{ listStyle: 'none', overflowY: 'auto', flex: 1 }}>
            {vm.lines.map((line) => {
              const isSelected = vm.selectedLineId === line.lineId && vm.panel === 'edit';
              return (
                <li key={line.lineId}>
                  <button
                    type="button"
                    onClick={() => handleSelectLine(line.lineId)}
                    style={{
                      width: '100%', border: 'none', background: 'none', textAlign: 'left',
                      padding: '10px 16px', cursor: 'pointer',
                      borderLeft: isSelected ? `3px solid ${line.displayColor}` : '3px solid transparent',
                      backgroundColor: isSelected ? 'var(--bg-surface-active)' : 'transparent',
                      transition: 'background-color var(--transition-fast)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{
                        width: 10, height: 10, borderRadius: '50%', flexShrink: 0,
                        backgroundColor: line.displayColor,
                        opacity: line.isActive ? 1 : 0.35,
                      }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: '0.875rem', fontWeight: isSelected ? 600 : 400,
                          color: line.isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        }}>
                          {line.lineName}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 1 }}>
                          {line.lineType || '—'}
                          {!line.isActive && (
                            <span style={{ marginLeft: 6, color: 'var(--color-neutral-400)' }}>已停用</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border-subtle)' }}>
            <Button type="button" variant="ghost" size="sm" onClick={vm.startNewLine}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: '0.8125rem' }}>
              <span className="material-icons" style={{ fontSize: 16 }}>add</span>
              新增產線
            </Button>
          </div>
        </SectionCard>

        {/* ── Right panel ── */}
        <div style={{ flex: '0 1 720px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {vm.panel === 'edit' ? renderLineForm() : renderEmptyState()}
        </div>
      </div>

      {/* New line modal */}
      {vm.isNewLineModalOpen && (
        <NewLineModal
          isSaving={vm.isSaving}
          onSave={vm.saveNewLine}
          onClose={vm.closeNewLineModal}
        />
      )}

      {/* Maintenance modal */}
      {vm.maintModal && (
        <MaintenanceModal
          mode={vm.maintModal.mode}
          values={vm.maintModal.values}
          isSaving={vm.isSaving}
          onUpdate={vm.updateMaintForm}
          onSave={vm.saveMaintenance}
          onClose={vm.closeMaintModal}
        />
      )}
    </div>
  );
};

// ─── Shared table styles ──────────────────────────────────────────────────────

const thStyle: React.CSSProperties = {
  padding: '8px 16px',
  textAlign: 'left',
  fontSize: '0.75rem',
  fontWeight: 500,
  color: 'var(--text-secondary)',
  whiteSpace: 'nowrap',
};

const tdStyle: React.CSSProperties = {
  padding: '10px 16px',
  color: 'var(--text-primary)',
  fontSize: '0.875rem',
};

const iconBtnStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  padding: '4px',
  color: 'var(--text-secondary)',
  borderRadius: 'var(--radius-md)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'color var(--transition-fast)',
};

export default LinesPage;
