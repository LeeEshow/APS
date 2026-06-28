import React from 'react';
import type { CalendarResource } from '@/types/calendar';
import { Checkbox } from '@/components/ui/Checkbox';

interface ResourceFilterPanelProps {
  resources: CalendarResource[];
  selectedResourceIds: string[];
  onSelectedResourcesChange: (ids: string[]) => void;
}

export const ResourceFilterPanel: React.FC<ResourceFilterPanelProps> = ({
  resources,
  selectedResourceIds,
  onSelectedResourcesChange,
}) => {
  const handleToggle = (id: string) => {
    if (selectedResourceIds.includes(id)) {
      onSelectedResourcesChange(selectedResourceIds.filter((item) => item !== id));
    } else {
      onSelectedResourcesChange([...selectedResourceIds, id]);
    }
  };

  const allSelected = resources.length > 0 && selectedResourceIds.length === resources.length;
  const noneSelected = selectedResourceIds.length === 0;

  return (
    <div style={{
      width: '240px',
      backgroundColor: 'var(--bg-surface)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 'var(--radius-xl)',
      overflow: 'hidden',
      boxShadow: 'var(--shadow-sm)',
    }}>
      {/* Header */}
      <div style={{
        padding: '12px 14px 10px',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '8px',
      }}>
        <div>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3 }}>
            生產線別篩選
          </div>
          <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            選擇要載入排程的產線
          </div>
        </div>

        <div style={{ display: 'flex', gap: '2px', flexShrink: 0, marginTop: '1px' }}>
          <button
            type="button"
            onClick={() => onSelectedResourcesChange(resources.map((r) => r.id))}
            disabled={allSelected}
            style={{
              background: 'none', border: 'none', cursor: allSelected ? 'default' : 'pointer',
              fontSize: '0.6875rem', fontWeight: 500,
              color: allSelected ? 'var(--text-muted)' : 'var(--color-accent)',
              padding: '2px 5px',
              borderRadius: 'var(--radius-sm)',
              transition: 'opacity 80ms ease',
              opacity: allSelected ? 0.45 : 1,
            }}
          >
            全選
          </button>
          <button
            type="button"
            onClick={() => onSelectedResourcesChange([])}
            disabled={noneSelected}
            style={{
              background: 'none', border: 'none', cursor: noneSelected ? 'default' : 'pointer',
              fontSize: '0.6875rem', fontWeight: 500,
              color: noneSelected ? 'var(--text-muted)' : 'var(--text-secondary)',
              padding: '2px 5px',
              borderRadius: 'var(--radius-sm)',
              transition: 'opacity 80ms ease',
              opacity: noneSelected ? 0.45 : 1,
            }}
          >
            全清
          </button>
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)' }} />

      {/* Resource list */}
      <div style={{
        padding: '6px 8px',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        overflowY: 'auto',
        maxHeight: '300px',
      }}>
        {resources.map((res) => {
          const isChecked = selectedResourceIds.includes(res.id);
          return (
            <div
              key={res.id}
              onClick={() => handleToggle(res.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '9px',
                padding: '7px 8px',
                borderRadius: 'var(--radius-md)',
                cursor: 'pointer',
                transition: 'background-color 80ms ease',
                userSelect: 'none',
              }}
            >
              <Checkbox
                checked={isChecked}
                onChange={() => handleToggle(res.id)}
                color={res.color}
              />
              <span style={{
                fontSize: '0.8125rem',
                color: isChecked ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontWeight: isChecked ? 500 : 400,
                lineHeight: 1.2,
                transition: 'color 80ms ease',
              }}>
                {res.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
