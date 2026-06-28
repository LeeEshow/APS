import React from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';

interface CalendarToolbarProps {
  weekStart: Date;
  weekEnd: Date;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onToday: () => void;
  onRunSchedulerClick?: () => void;
  onCreateManualBlock?: () => void;
  onClearScheduleClick?: () => void;
  isLoading?: boolean;
  canClearSchedule?: boolean;
  
  // 新增：版本切換與日誌檢視
  currentPlanId?: string;
  plansList?: Array<{ planId: string; version: number; status: string; generatedAt: string }>;
  onPlanChange?: (planId: string) => void;
  onViewLogsClick?: () => void;
  onCreatePlan?: () => void;
  onDeletePlan?: () => void;
}

interface IconButtonProps {
  onClick?: () => void;
  title: string;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  children: React.ReactNode;
}

const IconButton: React.FC<IconButtonProps> = ({ onClick, title, disabled = false, variant = 'secondary', children }) => {
  const [hovered, setHovered] = React.useState(false);

  const getStyle = (): React.CSSProperties => {
    const baseStyle: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '34px',
      height: '34px',
      borderRadius: 'var(--radius-lg)',
      border: '1px solid var(--border-subtle)',
      backgroundColor: 'var(--bg-surface)',
      color: 'var(--text-secondary)',
      cursor: 'pointer',
      boxShadow: 'var(--shadow-sm)',
      transition: 'transform 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease',
      padding: 0,
      outline: 'none',
      opacity: disabled ? 0.4 : 1,
      pointerEvents: disabled ? 'none' : 'auto',
      boxSizing: 'border-box',
    };

    if (disabled) return baseStyle;

    if (variant === 'primary') {
      return {
        ...baseStyle,
        border: 'none',
        background: hovered 
          ? 'linear-gradient(135deg, var(--color-accent-dark) 0%, var(--color-accent-dark) 100%)'
          : 'linear-gradient(135deg, var(--color-accent) 0%, var(--color-accent-dark) 100%)',
        color: 'var(--text-on-accent)',
        boxShadow: hovered ? '0 4px 12px rgba(37, 99, 235, 0.45)' : '0 2px 8px rgba(37, 99, 235, 0.35)',
        transform: hovered ? 'translateY(-1px)' : 'none',
      };
    }

    if (variant === 'danger') {
      return {
        ...baseStyle,
        color: hovered ? 'var(--color-danger)' : 'var(--text-secondary)',
        borderColor: hovered ? 'rgba(220, 38, 38, 0.4)' : 'var(--border-subtle)',
        backgroundColor: hovered ? 'var(--color-danger-bg)' : 'var(--bg-surface)',
        transform: hovered ? 'translateY(-1px)' : 'none',
      };
    }

    // Default secondary variant
    return {
      ...baseStyle,
      color: hovered ? 'var(--color-accent)' : 'var(--text-secondary)',
      borderColor: hovered ? 'var(--color-accent)' : 'var(--border-subtle)',
      backgroundColor: hovered ? 'var(--color-accent-light)' : 'var(--bg-surface)',
      transform: hovered ? 'translateY(-1px)' : 'none',
    };
  };

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={getStyle()}
    >
      {children}
    </button>
  );
};

export const CalendarToolbar: React.FC<CalendarToolbarProps> = ({
  weekStart,
  weekEnd,
  onPreviousWeek,
  onNextWeek,
  onToday,
  onRunSchedulerClick,
  onCreateManualBlock,
  onClearScheduleClick,
  isLoading = false,
  canClearSchedule = true,
  currentPlanId,
  plansList = [],
  onPlanChange,
  onViewLogsClick,
  onCreatePlan,
  onDeletePlan,
}) => {
  const formatDate = (date: Date) => {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };

  const portalTarget = typeof document !== 'undefined' ? document.getElementById('header-portal') : null;

  const toolbarContent = (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
      gap: 'var(--spacing-4)',
      boxSizing: 'border-box',
    }}>
      {/* Left side: Date Navigation and display */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-3)', flexShrink: 0, marginLeft: 'var(--spacing-4)' }}>
        {/* Navigation Button Group */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          backgroundColor: 'var(--bg-app)',
          padding: '2px',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border-subtle)',
        }}>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={onPreviousWeek}
            style={{ width: '32px', height: '32px', padding: 0, borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}
            title="上一週"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={onToday}
            style={{ fontSize: '0.8125rem', fontWeight: 600, height: '32px', padding: '0 12px', borderRadius: 'var(--radius-md)', color: 'var(--text-primary)' }}
          >
            今天
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={onNextWeek}
            style={{ width: '32px', height: '32px', padding: 0, borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}
            title="下一週"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </Button>
        </div>

        {/* Date Display Pill */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          padding: '6px 14px',
          backgroundColor: 'transparent',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-full)',
          fontSize: '0.875rem',
          fontWeight: 600,
          color: 'var(--text-muted)',
          fontFamily: 'var(--font-mono)',
        }}>
          {formatDate(weekStart)}
          <span style={{ color: 'var(--text-muted)', margin: '0 8px', fontWeight: 400 }}>至</span>
          {formatDate(weekEnd)}
        </div>

        {/* Separator */}
        {onPlanChange && (
          <div style={{ width: 1, height: 20, backgroundColor: 'var(--border-subtle)', margin: '0 var(--spacing-2)', flexShrink: 0 }} />
        )}

        {/* 歷史排程紀錄選單 */}
        {onPlanChange && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0,
          }}>
            <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500, whiteSpace: 'nowrap', lineHeight: 1 }}>排程版本:</span>
            {plansList.length > 0 ? (
              <div style={{ width: '160px', flexShrink: 0 }}>
                <Select
                  size="sm"
                  value={currentPlanId || ''}
                  onChange={onPlanChange}
                  options={plansList.map((p) => {
                    const dateStr = new Date(p.generatedAt).toLocaleString('zh-TW', {
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return { value: p.planId, label: `V${p.version} (${dateStr})` };
                  })}
                  placeholder="選擇版本"
                />
              </div>
            ) : (
              <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', fontStyle: 'italic', lineHeight: 1 }}>無排程計畫</span>
            )}
            {onCreatePlan && (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={onCreatePlan}
                style={{ width: '28px', height: '28px', padding: 0, minWidth: 'auto', borderRadius: 'var(--radius-md)', color: 'var(--color-accent)' }}
                title="新建排程計畫版本"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </Button>
            )}
            {onDeletePlan && plansList.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={onDeletePlan}
                style={{ width: '28px', height: '28px', padding: 0, minWidth: 'auto', borderRadius: 'var(--radius-md)', color: 'var(--color-danger)', marginLeft: '2px' }}
                title="刪除此排程計畫版本"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Right side: Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-3)', flexShrink: 0 }}>
        {/* 檢視排程運算日誌按鈕 */}
        {onViewLogsClick && (
          <IconButton
            variant="secondary"
            title="運算日誌"
            onClick={onViewLogsClick}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="8" y1="6" x2="21" y2="6" />
              <line x1="8" y1="12" x2="21" y2="12" />
              <line x1="8" y1="18" x2="21" y2="18" />
              <line x1="3" y1="6" x2="3.01" y2="6" />
              <line x1="3" y1="12" x2="3.01" y2="12" />
              <line x1="3" y1="18" x2="3.01" y2="18" />
            </svg>
          </IconButton>
        )}

        {onClearScheduleClick && (
          <IconButton
            variant="danger"
            title={canClearSchedule ? '清除目前排程的自動工單' : '已確認發佈的排程無法清除'}
            disabled={!canClearSchedule}
            onClick={onClearScheduleClick}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <line x1="10" y1="14" x2="14" y2="18" />
              <line x1="14" y1="14" x2="10" y2="18" />
            </svg>
          </IconButton>
        )}

        {onCreateManualBlock && (
          <IconButton
            variant="secondary"
            title="手動新增排程"
            onClick={onCreateManualBlock}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <line x1="12" y1="14" x2="12" y2="20" />
              <line x1="9" y1="17" x2="15" y2="17" />
            </svg>
          </IconButton>
        )}

        {onRunSchedulerClick && (
          <IconButton
            variant="primary"
            title={isLoading ? '計算中...' : '自動排程'}
            disabled={isLoading}
            onClick={onRunSchedulerClick}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: isLoading ? 'spin 1.5s linear infinite' : 'none' }}>
              {isLoading ? (
                <>
                  <line x1="12" y1="2" x2="12" y2="6" />
                  <line x1="12" y1="18" x2="12" y2="22" />
                  <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
                  <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
                  <line x1="2" y1="12" x2="6" y2="12" />
                  <line x1="18" y1="12" x2="22" y2="12" />
                  <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
                  <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
                </>
              ) : (
                <>
                  <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>
                  <path d="m5 3 1 2.5L8.5 6 6 7 5 9.5 4 7 1.5 6 4 5z" opacity="0.8" fill="currentColor" stroke="none" />
                  <path d="m19 17 1 2.5 2.5.5-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" opacity="0.8" fill="currentColor" stroke="none" />
                </>
              )}
            </svg>
          </IconButton>
        )}
      </div>
    </div>
  );

  return portalTarget ? createPortal(toolbarContent, portalTarget) : toolbarContent;
};
