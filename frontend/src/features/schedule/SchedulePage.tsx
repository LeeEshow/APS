import React, { useState, startTransition, useEffect, useRef } from 'react';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useScheduleViewModel } from './useScheduleViewModel';
import type { RunSchedulerSettings, SchedulerJobState } from './useScheduleViewModel';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { CalendarToolbar } from './components/CalendarToolbar';
import { ResourceFilterPanel } from './components/ResourceFilterPanel';
import { CalendarGrid } from './components/CalendarGrid';
import { CalendarDetailPopover } from './components/CalendarDetailPopover';
import { ManualBlockEditor } from './components/ManualBlockEditor';
import type { CalendarBlock } from '@/types/calendar';

const useDragScroll = () => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let isDown = false;
    let startY = 0;
    let scrollTop = 0;
    let dragThreshold = false;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'BUTTON' ||
        target.tagName === 'A' ||
        target.closest('button') ||
        target.closest('input')
      ) {
        return;
      }

      isDown = true;
      el.style.cursor = 'grabbing';
      startY = e.pageY - el.offsetTop;
      scrollTop = el.scrollTop;
      dragThreshold = false;
    };

    const handleMouseLeave = () => {
      isDown = false;
      el.style.cursor = 'grab';
    };

    const handleMouseUp = (e: MouseEvent) => {
      isDown = false;
      el.style.cursor = 'grab';
      if (dragThreshold) {
        e.preventDefault();
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      const y = e.pageY - el.offsetTop;
      const walk = (y - startY) * 1.5;
      if (Math.abs(walk) > 5) {
        dragThreshold = true;
        el.scrollTop = scrollTop - walk;
      }
    };

    el.style.cursor = 'grab';
    el.addEventListener('mousedown', handleMouseDown);
    el.addEventListener('mouseleave', handleMouseLeave);
    el.addEventListener('mouseup', handleMouseUp);
    el.addEventListener('mousemove', handleMouseMove, { passive: true });

    return () => {
      el.removeEventListener('mousedown', handleMouseDown);
      el.removeEventListener('mouseleave', handleMouseLeave);
      el.removeEventListener('mouseup', handleMouseUp);
      el.removeEventListener('mousemove', handleMouseMove);
    };
  }, []);

  return ref;
};

const QUALITY_OPTIONS: { value: RunSchedulerSettings['qualityLevel']; label: string }[] = [
  { value: 'Fast',     label: '快速 — ~10 秒，適合初步預覽' },
  { value: 'Standard', label: '標準 — ~30 秒，推薦日常使用' },
  { value: 'Deep',     label: '深度 — ~2 分鐘，最佳排程品質' },
];

const SAFETY_STOCK_OPTIONS: { value: RunSchedulerSettings['safetyStockPolicy']; label: string }[] = [
  { value: 'ReplenishIfCapacity', label: '有餘裕時補充' },
  { value: 'AlwaysReplenish',     label: '永遠補充安全庫存' },
  { value: 'Skip',                label: '略過安全庫存' },
];

const CloseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

interface RunConfirmModalProps {
  isOpen: boolean;
  schedulerJob: SchedulerJobState | null;
  lockedCount: number;
  conflictCount: number;
  weekStart: Date;
  weekEnd: Date;
  onClose: () => void;
  onConfirm: (settings: RunSchedulerSettings) => void;
}

const RunConfirmModal: React.FC<RunConfirmModalProps> = ({
  isOpen, schedulerJob, lockedCount, conflictCount, weekStart, weekEnd, onClose, onConfirm,
}) => {
  const [qualityLevel, setQualityLevel] = useLocalStorage<RunSchedulerSettings['qualityLevel']>('scheduling:runQualityLevel', 'Standard');
  const [safetyStockPolicy, setSafetyStockPolicy] = useLocalStorage<RunSchedulerSettings['safetyStockPolicy']>('scheduling:runSafetyStockPolicy', 'ReplenishIfCapacity');

  // 排程起始時間持久化 — 以 datetime-local 字串存放
  // 當週別切換時，保留使用者設定的時刻（HH:mm），只更新日期部分
  const [startDateTimeLocal, setStartDateTimeLocal] = useLocalStorage<string>(
    'scheduling:runStartDateTime',
    (() => {
      const y = weekStart.getFullYear();
      const m = String(weekStart.getMonth() + 1).padStart(2, '0');
      const d = String(weekStart.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}T00:00`;
    })()
  );

  // 當 weekStart 改變（使用者切換週別），把日期部分同步更新，保留 HH:mm
  React.useEffect(() => {
    const timePart = startDateTimeLocal.includes('T') ? startDateTimeLocal.split('T')[1] : '00:00';
    const y = weekStart.getFullYear();
    const m = String(weekStart.getMonth() + 1).padStart(2, '0');
    const d = String(weekStart.getDate()).padStart(2, '0');
    setStartDateTimeLocal(`${y}-${m}-${d}T${timePart}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart.toISOString().slice(0, 10)]);

  if (!isOpen && schedulerJob === null) return null;

  const isRunning = schedulerJob !== null;
  const isFailed = schedulerJob?.status === 'FAILED';
  const isCompleted = schedulerJob?.status === 'COMPLETED';
  const fmt = (d: Date) => d.toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' });
  const dateRangeLabel = `${fmt(weekStart)} — ${fmt(weekEnd)}`;

  const infoRowStyle: React.CSSProperties = {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    fontSize: '0.8125rem',
  };

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'var(--modal-scrim)',
      backdropFilter: 'blur(6px)',
      WebkitBackdropFilter: 'blur(6px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 100,
    }}>
      <div style={{
        width: '440px',
        backgroundColor: 'var(--modal-bg-body)',
        border: '1px solid var(--modal-border)',
        borderRadius: 'var(--radius-2xl)',
        boxShadow: '0 24px 48px -8px rgba(0,0,0,0.15), 0 8px 16px -4px rgba(0,0,0,0.08)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}>
        {/* Header */}
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderBottom: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          backgroundColor: 'var(--modal-bg-header)',
        }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--modal-text-title)', letterSpacing: '-0.01em' }}>
            {isRunning ? '排程執行中' : '重新排程確認'}
          </h3>
          {!isRunning && (
            <Button variant="ghost" size="sm" type="button" onClick={onClose}
              style={{ width: '28px', height: '28px', padding: 0, color: 'var(--text-muted)' }}
            >
              <CloseIcon />
            </Button>
          )}
        </div>

        {/* Body */}
        <div style={{
          padding: 'var(--spacing-5)',
          display: 'flex', flexDirection: 'column', gap: 'var(--spacing-4)',
          backgroundColor: 'var(--modal-bg-body)',
        }}>
          {/* Confirm mode */}
          {!isRunning && (
            <>
              {/* Summary */}
              <div style={{
                backgroundColor: 'var(--modal-bg-header)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--spacing-3) var(--spacing-4)',
                display: 'flex', flexDirection: 'column', gap: 'var(--spacing-2)',
              }}>
                <div style={infoRowStyle}>
                  <span style={{ color: 'var(--text-secondary)' }}>排程範圍</span>
                  <span style={{ fontWeight: 600, color: 'var(--modal-text-title)' }}>{dateRangeLabel}</span>
                </div>
                <div style={infoRowStyle}>
                  <span style={{ color: 'var(--text-secondary)' }}>已鎖定 Block</span>
                  <span style={{ fontWeight: 600, color: 'var(--color-accent)' }}>{lockedCount} 個（將保留）</span>
                </div>
                <div style={infoRowStyle}>
                  <span style={{ color: 'var(--text-secondary)' }}>衝突 Block</span>
                  <span style={{ fontWeight: 600, color: conflictCount > 0 ? 'var(--color-danger)' : 'var(--color-success)' }}>
                    {conflictCount > 0 ? `${conflictCount} 個` : '無'}
                  </span>
                </div>
              </div>

              <Select
                label="排程品質"
                value={qualityLevel}
                onChange={(v) => setQualityLevel(v as RunSchedulerSettings['qualityLevel'])}
                options={QUALITY_OPTIONS}
              />

              <Select
                label="安全庫存策略"
                value={safetyStockPolicy}
                onChange={(v) => setSafetyStockPolicy(v as RunSchedulerSettings['safetyStockPolicy'])}
                options={SAFETY_STOCK_OPTIONS}
              />

              {/* 排程起始時間 — 使用與手動排程相同的 Input 元件風格 */}
              <Input
                type="datetime-local"
                label="排程起始時間"
                hint="排程演算法將從此時間點開始安排生產，通常設為當天上班開始時間"
                value={startDateTimeLocal}
                onChange={(e) => setStartDateTimeLocal(e.target.value)}
              />
            </>
          )}

          {/* Progress mode */}
          {isRunning && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{
                  fontSize: '0.875rem',
                  color: isCompleted ? 'var(--color-success)' : isFailed ? 'var(--color-danger)' : 'var(--text-secondary)',
                  transition: 'color 0.3s ease',
                }}>
                  {schedulerJob.currentPhase}
                </span>
                <span style={{
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  color: isCompleted ? 'var(--color-success)' : isFailed ? 'var(--color-danger)' : 'var(--color-accent)',
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  {schedulerJob.progressPct}%
                </span>
              </div>

              <div style={{ backgroundColor: 'var(--modal-bg-header)', borderRadius: 'var(--radius-full)', height: '8px', overflow: 'hidden' }}>
                <div style={{
                  height: '100%',
                  width: `${schedulerJob.progressPct}%`,
                  backgroundColor: isFailed
                    ? 'var(--color-danger)'
                    : isCompleted
                    ? 'var(--color-success)'
                    : 'var(--color-accent)',
                  borderRadius: 'var(--radius-full)',
                  transition: 'width 0.6s cubic-bezier(0.4,0,0.2,1), background-color 0.3s ease',
                }} />
              </div>

              {isFailed && (
                <div style={{
                  fontSize: '0.8125rem',
                  color: 'var(--color-danger)',
                  padding: '6px 10px',
                  backgroundColor: 'var(--modal-bg-header)',
                  borderRadius: 'var(--radius-md)',
                  borderLeft: '3px solid var(--color-danger)',
                }}>
                  <strong>排程失敗：</strong>{schedulerJob.error || '未知錯誤'}
                </div>
              )}

              {isCompleted && (
                <div style={{ fontSize: '0.875rem', color: 'var(--color-success)', textAlign: 'center', fontWeight: 600 }}>
                  ✓ 排程完成，正在載入結果…
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer */}
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderTop: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'flex-end', gap: 'var(--spacing-2)',
          backgroundColor: 'var(--modal-bg-footer)',
        }}>
          {!isRunning && (
            <>
              <Button variant="secondary" size="md" type="button" onClick={onClose}>
                取消
              </Button>
              <Button variant="primary" size="md" type="button"
                onClick={() => onConfirm({
                  qualityLevel,
                  safetyStockPolicy,
                  startDateTime: startDateTimeLocal ? `${startDateTimeLocal}:00` : undefined,
                })}
              >
                開始排程
              </Button>
            </>
          )}
          {isFailed && (
            <Button variant="secondary" size="md" type="button" onClick={onClose}>
              關閉
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

interface ClearScheduleModalProps {
  isOpen: boolean;
  isClearing: boolean;
  error: string | null;
  productionCount: number;
  onClose: () => void;
  onConfirm: () => void;
}

const ClearScheduleModal: React.FC<ClearScheduleModalProps> = ({
  isOpen, isClearing, error, productionCount, onClose, onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'var(--modal-scrim)',
      backdropFilter: 'blur(6px)',
      WebkitBackdropFilter: 'blur(6px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 100,
    }}>
      <div style={{
        width: '400px',
        backgroundColor: 'var(--modal-bg-body)',
        border: '1px solid var(--modal-border)',
        borderRadius: 'var(--radius-2xl)',
        boxShadow: '0 24px 48px -8px rgba(0,0,0,0.15), 0 8px 16px -4px rgba(0,0,0,0.08)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderBottom: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          backgroundColor: 'var(--modal-bg-header)',
        }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--modal-text-title)', letterSpacing: '-0.01em' }}>
            清除目前排程
          </h3>
          {!isClearing && (
            <Button variant="ghost" size="sm" type="button" onClick={onClose}
              style={{ width: '28px', height: '28px', padding: 0, color: 'var(--text-muted)' }}
            >
              <CloseIcon />
            </Button>
          )}
        </div>

        <div style={{
          padding: 'var(--spacing-5)',
          display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)',
          backgroundColor: 'var(--modal-bg-body)',
        }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            這會移除目前計畫中所有由<strong style={{ color: 'var(--text-primary)' }}>自動排程</strong>產生的工單區塊（共 <strong style={{ color: 'var(--color-danger)' }}>{productionCount}</strong> 個），手動新增的保養／停機區塊不受影響。此操作無法復原。
          </p>

          {error && (
            <div style={{
              fontSize: '0.8125rem',
              color: 'var(--color-danger)',
              padding: '6px 10px',
              backgroundColor: 'var(--modal-bg-header)',
              borderRadius: 'var(--radius-md)',
              borderLeft: '3px solid var(--color-danger)',
            }}>
              {error}
            </div>
          )}
        </div>

        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderTop: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'flex-end', gap: 'var(--spacing-2)',
          backgroundColor: 'var(--modal-bg-footer)',
        }}>
          <Button variant="secondary" size="md" type="button" onClick={onClose} disabled={isClearing}>
            取消
          </Button>
          <Button variant="danger" size="md" type="button" onClick={onConfirm} disabled={isClearing}>
            {isClearing ? '清除中...' : '確認清除'}
          </Button>
        </div>
      </div>
    </div>
  );
};

interface DeletePlanModalProps {
  isOpen: boolean;
  isDeleting: boolean;
  error: string | null;
  planVersion: number | string;
  onClose: () => void;
  onConfirm: () => void;
}

const DeletePlanModal: React.FC<DeletePlanModalProps> = ({
  isOpen, isDeleting, error, planVersion, onClose, onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'var(--modal-scrim)',
      backdropFilter: 'blur(6px)',
      WebkitBackdropFilter: 'blur(6px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 100,
    }}>
      <div style={{
        width: '400px',
        backgroundColor: 'var(--modal-bg-body)',
        border: '1px solid var(--modal-border)',
        borderRadius: 'var(--radius-2xl)',
        boxShadow: '0 24px 48px -8px rgba(0,0,0,0.15), 0 8px 16px -4px rgba(0,0,0,0.08)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderBottom: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          backgroundColor: 'var(--modal-bg-header)',
        }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--modal-text-title)', letterSpacing: '-0.01em' }}>
            刪除排程計畫版本
          </h3>
          {!isDeleting && (
            <Button variant="ghost" size="sm" type="button" onClick={onClose}
              style={{ width: '28px', height: '28px', padding: 0, color: 'var(--text-muted)' }}
            >
              <CloseIcon />
            </Button>
          )}
        </div>

        <div style={{
          padding: 'var(--spacing-5)',
          display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)',
          backgroundColor: 'var(--modal-bg-body)',
        }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            您確定要刪除整個 <strong style={{ color: 'var(--text-primary)' }}>計畫版本 V{planVersion}</strong> 嗎？
            這會永久抹除該版本的所有關聯工單、鎖定記錄以及運算日誌。此操作無法復原。
          </p>

          {error && (
            <div style={{
              fontSize: '0.8125rem',
              color: 'var(--color-danger)',
              padding: '6px 10px',
              backgroundColor: 'var(--modal-bg-header)',
              borderRadius: 'var(--radius-md)',
              borderLeft: '3px solid var(--color-danger)',
            }}>
              {error}
            </div>
          )}
        </div>

        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderTop: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'flex-end', gap: 'var(--spacing-2)',
          backgroundColor: 'var(--modal-bg-footer)',
        }}>
          <Button variant="secondary" size="md" type="button" onClick={onClose} disabled={isDeleting}>
            取消
          </Button>
          <Button variant="danger" size="md" type="button" onClick={onConfirm} disabled={isDeleting}>
            {isDeleting ? '刪除中...' : '確認刪除'}
          </Button>
        </div>
      </div>
    </div>
  );
};

interface LogsViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  planId: string;
  executionLog: any[] | null;
}

const LogsViewerModal: React.FC<LogsViewerModalProps> = ({ isOpen, onClose, planId, executionLog }) => {
  const [filterPhase, setFilterPhase] = useState<string>('ALL');

  if (!isOpen) return null;

  const phases = ['ALL', 'PREPROCESS', 'RESOLVING', 'SOLVER', 'ASSIGNMENT'];

  const filteredLogs = executionLog
    ? executionLog.filter((log) => filterPhase === 'ALL' || log.phase === filterPhase)
    : [];

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 1000,
      backdropFilter: 'blur(4px)',
      animation: 'fadeIn 0.2s ease-out',
    }}>
      <div style={{
        backgroundColor: 'var(--modal-bg-body)',
        border: '1px solid var(--modal-border)',
        borderRadius: 'var(--radius-xl)',
        width: '800px',
        maxWidth: '90%',
        height: '600px',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: 'var(--shadow-2xl)',
        overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderBottom: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          backgroundColor: 'var(--modal-bg-header)',
        }}>
          <div>
            <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--modal-text-title)' }}>
              自動排程運算日誌
            </h3>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>計畫版本：{planId}</span>
          </div>
          <Button variant="ghost" size="sm" type="button" onClick={onClose}
            style={{ width: '28px', height: '28px', padding: 0, color: 'var(--text-muted)' }}
          >
            <CloseIcon />
          </Button>
        </div>

        {/* Phase Filter Tabs */}
        <div style={{
          padding: '8px 16px',
          borderBottom: '1px solid var(--modal-border)',
          display: 'flex',
          gap: '8px',
          backgroundColor: 'var(--bg-app)',
        }}>
          {phases.map((phase) => (
            <button
              key={phase}
              type="button"
              onClick={() => setFilterPhase(phase)}
              style={{
                fontSize: '0.75rem',
                padding: '6px 12px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                backgroundColor: filterPhase === phase ? 'var(--color-accent)' : 'transparent',
                color: filterPhase === phase ? '#fff' : 'var(--text-secondary)',
                fontWeight: filterPhase === phase ? 600 : 500,
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
            >
              {phase === 'ALL' ? '全部日誌' : phase}
            </button>
          ))}
        </div>

        {/* Logs Table / Content */}
        <div style={{
          flex: 1,
          padding: 'var(--spacing-4) var(--spacing-5)',
          overflowY: 'auto',
          backgroundColor: 'var(--bg-app)',
          fontFamily: 'var(--font-mono)',
          fontSize: '0.75rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}>
          {filteredLogs.length === 0 ? (
            <div style={{ margin: 'auto', color: 'var(--text-muted)' }}>
              目前無此階段的運算日誌記錄
            </div>
          ) : (
            filteredLogs.map((log, idx) => {
              const timeStr = new Date(log.timestamp).toLocaleTimeString('zh-TW', { hour12: false });
              return (
                <div
                  key={idx}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, color: 'var(--color-accent)' }}>
                      [{log.phase}] <span style={{ color: log.level === 'ERROR' ? 'var(--color-danger)' : 'var(--text-primary)' }}>{log.message}</span>
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>{timeStr}</span>
                  </div>
                  {log.detail && Object.keys(log.detail).length > 0 && (
                    <pre style={{
                      margin: '4px 0 0 0',
                      padding: '6px',
                      backgroundColor: 'var(--bg-app)',
                      borderRadius: 'var(--radius-sm)',
                      overflowX: 'auto',
                      fontSize: '0.7rem',
                      color: 'var(--text-secondary)',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-all',
                    }}>
                      {JSON.stringify(log.detail, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderTop: '1px solid var(--modal-border)',
          display: 'flex', justifyContent: 'flex-end',
          backgroundColor: 'var(--modal-bg-footer)',
        }}>
          <Button variant="secondary" size="md" type="button" onClick={onClose}>
            關閉
          </Button>
        </div>
      </div>
    </div>
  );
};

export const SchedulePage: React.FC = () => {
  const vm = useScheduleViewModel();
  const sidebarRef = useDragScroll();
  const [selectedBlock, setSelectedBlock] = useState<CalendarBlock | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<CalendarBlock | null>(null);
  const [isLogsOpen, setIsLogsOpen] = useState(false);

  const handleBlockClick = (block: CalendarBlock) => {
    startTransition(() => {
      setSelectedBlock(block);
    });
  };

  const handleClosePopover = () => {
    startTransition(() => {
      setSelectedBlock(null);
    });
  };

  const handleLockToggle = (blockId: string, locked: boolean, reason?: string) => {
    vm.toggleBlockLock(blockId, locked, reason);
    // Sync popover view state
    if (selectedBlock && selectedBlock.id === blockId) {
      setSelectedBlock((prev) =>
        prev
          ? {
              ...prev,
              locked,
              lockReason: reason !== undefined ? reason : prev.lockReason,
            }
          : null
      );
    }
  };

  const selectedResource = selectedBlock
    ? vm.resources.find((r) => r.id === selectedBlock.resourceId)
    : undefined;

  const lockedCount = vm.calendarBlocks.filter((b) => b.locked).length;
  const conflictCount = vm.calendarBlocks.filter((b) => b.conflict).length;

  const sidebarContent = (
    <>
      <ResourceFilterPanel
        resources={vm.resources}
        selectedResourceIds={vm.selectedResourceIds}
        onSelectedResourcesChange={(ids) => startTransition(() => vm.setSelectedResourceIds(ids))}
      />

      {/* Quick Stats Panel */}
      {vm.qualityReport && (
        <div style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          padding: 'var(--spacing-4)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--spacing-3)'
        }}>
          <h4 style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)', textTransform: 'uppercase' }}>
            當前排程指標
          </h4>

          {/* Delivery Rate */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>預估達交率：</span>
            <span style={{
              fontSize: '0.875rem',
              fontWeight: 700,
              color: vm.qualityReport.deliveryRatePct >= 95 ? 'var(--color-success)' : 'var(--color-warning)'
            }}>
              {vm.qualityReport.deliveryRatePct}%
            </span>
          </div>

          {/* Setup count */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>換線次數 (Gap)：</span>
            <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {vm.qualityReport.setupCount} 次
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '4px' }}>
                (Gap: +{vm.qualityReport.setupCountGap})
              </span>
            </span>
          </div>

          {/* Utilization rate */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>平均產能利用率：</span>
            <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {vm.qualityReport.utilizationPct}%
            </span>
          </div>

        </div>
      )}

      {/* Alerts List Panel */}
      {vm.alerts && vm.alerts.length > 0 && (
        <div style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          padding: 'var(--spacing-4)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--spacing-3)'
        }}>
          <h3 style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            產線警示與欠料清單
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
            {vm.alerts.map((alert, i) => (
              <div
                key={i}
                style={{
                  borderLeft: `4px solid ${
                    alert.level === 'red'
                      ? 'var(--color-danger)'
                      : alert.level === 'yellow'
                      ? 'var(--color-warning)'
                      : 'var(--color-info)'
                  }`,
                  backgroundColor: 'var(--bg-app)',
                  padding: '8px 12px',
                  borderRadius: '0 var(--radius-md) var(--radius-md) 0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px'
                }}
              >
                <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {alert.message}
                </div>
                {alert.suggestion && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    <strong>建議行動：</strong> {alert.suggestion}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      <CalendarToolbar
        weekStart={vm.weekStart}
        weekEnd={vm.weekEnd}
        onPreviousWeek={() => startTransition(() => vm.goToPreviousWeek())}
        onNextWeek={() => startTransition(() => vm.goToNextWeek())}
        onToday={() => startTransition(() => vm.goToToday())}
        onRunSchedulerClick={() => vm.openRunConfirm()}
        onCreateManualBlock={() => startTransition(() => setIsEditorOpen(true))}
        onClearScheduleClick={() => vm.openClearConfirm()}
        canClearSchedule={vm.planStatus !== 'CONFIRMED'}
        isLoading={vm.isScheduling}
        currentPlanId={vm.planId}
        plansList={vm.plansList}
        onPlanChange={(newPlanId) => startTransition(() => {
          vm.setPlanId(newPlanId);
        })}
        onViewLogsClick={() => setIsLogsOpen(true)}
        onCreatePlan={() => startTransition(() => {
          vm.createPlan();
        })}
        onDeletePlan={() => vm.openDeleteConfirm()}
      />

      {/* Main Workspace Layout */}
      <div style={{
        display: 'flex',
        gap: 'var(--spacing-4)',
        alignItems: 'stretch',
        height: '100%',
        animation: 'fadeIn 0.3s ease-out',
        minHeight: 0
      }}>
        {/* Left Side Controls (Line filters & Quality metrics) */}
        <div
          ref={sidebarRef}
          className="no-scrollbar"
          style={{
            width: '240px',
            flexShrink: 0,
            height: '100%',
            overflowY: 'auto',
            boxSizing: 'border-box',
            userSelect: 'none',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-4)' }}>
            {sidebarContent}
          </div>
        </div>

        {/* Right Calendar Area */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
          {vm.isLoading && vm.calendarBlocks.length === 0 ? (
            <div style={{
              height: '400px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-xl)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)'
            }}>
              正在載入最新生產排程...
            </div>
          ) : (
            <CalendarGrid
              weekStart={vm.weekStart}
              blocks={vm.calendarBlocks.filter(b => vm.selectedResourceIds.includes(b.resourceId))}
              resources={vm.resources}
              onBlockClick={handleBlockClick}
            />
          )}
        </div>
      </div>

      {/* Popover Detail Modal */}
      {selectedBlock && (
        <CalendarDetailPopover
          block={selectedBlock}
          resource={selectedResource}
          onClose={handleClosePopover}
          onLockToggle={handleLockToggle}
          onEditManualBlock={(block) => {
            handleClosePopover();
            setEditingBlock(block);
            startTransition(() => setIsEditorOpen(true));
          }}
          onDeleteManualBlock={(blockId) => {
            handleClosePopover();
            vm.deleteManualBlock(blockId);
          }}
        />
      )}

      {/* Manual Block Creation / Edit Modal */}
      {isEditorOpen && (
        <ManualBlockEditor
          isOpen={isEditorOpen}
          onClose={() => startTransition(() => { setIsEditorOpen(false); setEditingBlock(null); })}
          resources={vm.resources}
          onSubmit={vm.createManualBlock}
          initialBlock={editingBlock ?? undefined}
          onUpdate={vm.updateManualBlock}
        />
      )}

      {/* Run Confirm / Job Progress Modal */}
      <RunConfirmModal
        isOpen={vm.runConfirmOpen}
        schedulerJob={vm.schedulerJob}
        lockedCount={lockedCount}
        conflictCount={conflictCount}
        weekStart={vm.weekStart}
        weekEnd={vm.weekEnd}
        onClose={vm.closeRunConfirm}
        onConfirm={vm.confirmRunScheduler}
      />

      {/* Clear Schedule Confirm Modal */}
      <ClearScheduleModal
        isOpen={vm.clearConfirmOpen}
        isClearing={vm.isClearing}
        error={vm.clearError}
        productionCount={vm.calendarBlocks.filter((b) => b.type === 'production' && b.source === 'auto').length}
        onClose={vm.closeClearConfirm}
        onConfirm={vm.confirmClearSchedule}
      />

      {/* Delete Plan Confirm Modal */}
      <DeletePlanModal
        isOpen={vm.deleteConfirmOpen}
        isDeleting={vm.isDeleting}
        error={vm.deleteError}
        planVersion={vm.plansList.find((p) => p.planId === vm.planId)?.version ?? ''}
        onClose={vm.closeDeleteConfirm}
        onConfirm={vm.confirmDeletePlan}
      />

      {/* Schedule Execution Logs Viewer Modal */}
      <LogsViewerModal
        isOpen={isLogsOpen}
        onClose={() => setIsLogsOpen(false)}
        planId={vm.planId}
        executionLog={vm.executionLog}
      />
    </>
  );
};
export default SchedulePage;
