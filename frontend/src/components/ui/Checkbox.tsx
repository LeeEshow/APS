import React, { useId } from 'react';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  color?: string;
  disabled?: boolean;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  color = 'var(--color-accent)',
  disabled = false,
}) => {
  const id = useId();

  return (
    <label
      htmlFor={id}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.45 : 1,
        userSelect: 'none',
      }}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        style={{ display: 'none' }}
      />

      {/* Visual checkbox */}
      <div style={{
        width: '15px',
        height: '15px',
        borderRadius: '4px',
        flexShrink: 0,
        border: checked ? 'none' : '1.5px solid var(--border-strong)',
        backgroundColor: checked ? color : 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'background-color 80ms ease, border-color 80ms ease',
      }}>
        {checked ? (
          <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
            <path d="M1 3.5L3.5 6L8 1" stroke="white" strokeWidth="1.75"
              strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <div style={{
            width: '5px', height: '5px',
            borderRadius: '50%',
            backgroundColor: color,
            opacity: 0.4,
          }} />
        )}
      </div>

      {label && (
        <span style={{ fontSize: '0.875rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>
          {label}
        </span>
      )}
    </label>
  );
};
