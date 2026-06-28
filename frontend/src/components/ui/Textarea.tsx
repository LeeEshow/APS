import React, { useState, useId } from 'react';

interface TextareaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea: React.FC<TextareaProps> = ({
  label,
  hint,
  error,
  style,
  ...props
}) => {
  const [focused, setFocused] = useState(false);
  const id = useId();

  const borderColor = error
    ? 'var(--color-danger)'
    : focused
    ? 'var(--color-accent)'
    : 'var(--border-strong)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {label && (
        <label
          htmlFor={id}
          style={{
            fontSize: '0.75rem',
            fontWeight: 500,
            color: error ? 'var(--color-danger)' : focused ? 'var(--color-accent)' : 'var(--text-secondary)',
            transition: 'color var(--transition-fast)',
          }}
        >
          {label}
          {props.required && (
            <span style={{ color: 'var(--color-danger)', marginLeft: '2px' }}>*</span>
          )}
        </label>
      )}

      <textarea
        id={id}
        onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
        style={{
          width: '100%',
          padding: '6px 0',
          background: 'transparent',
          border: 'none',
          borderBottom: `1.5px solid ${borderColor}`,
          borderRadius: 0,
          outline: 'none',
          fontSize: '0.9375rem',
          color: 'var(--text-primary)',
          fontFamily: 'var(--font-sans)',
          resize: 'none',
          transition: `border-color var(--transition-fast)`,
          boxSizing: 'border-box',
          ...style,
        }}
        {...props}
      />

      {(hint || error) && (
        <span style={{
          fontSize: '0.75rem',
          color: error ? 'var(--color-danger)' : 'var(--text-muted)',
        }}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
};
