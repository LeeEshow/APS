import React, { useState, useId, useRef, useEffect } from 'react';

interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  label?: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md';
}

export const Select: React.FC<SelectProps> = ({
  label,
  hint,
  error,
  value,
  onChange,
  options,
  placeholder,
  required,
  disabled,
  size = 'md',
}) => {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleSelect = (optValue: string) => {
    onChange(optValue);
    setOpen(false);
    setFocused(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen((o) => !o); }
    if (e.key === 'Escape') { setOpen(false); setFocused(false); }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const idx = options.findIndex((o) => o.value === value);
      if (idx < options.length - 1) onChange(options[idx + 1].value);
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = options.findIndex((o) => o.value === value);
      if (idx > 0) onChange(options[idx - 1].value);
    }
  };

  const borderColor = error
    ? 'var(--color-danger)'
    : focused || open
    ? 'var(--color-accent)'
    : 'var(--border-strong)';

  const labelColor = error
    ? 'var(--color-danger)'
    : focused || open
    ? 'var(--color-accent)'
    : 'var(--text-secondary)';

  return (
    <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: '4px', position: 'relative' }}>
      {label && (
        <label
          htmlFor={id}
          style={{
            fontSize: '0.75rem',
            fontWeight: 500,
            color: labelColor,
            transition: 'color var(--transition-fast)',
            userSelect: 'none',
          }}
        >
          {label}
          {required && <span style={{ color: 'var(--color-danger)', marginLeft: '2px' }}>*</span>}
        </label>
      )}

      {/* Trigger */}
      <div
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onFocus={() => setFocused(true)}
        onBlur={() => { if (!open) setFocused(false); }}
        onClick={() => { if (!disabled) setOpen((o) => !o); }}
        onKeyDown={handleKeyDown}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: size === 'sm' ? '4px 0' : '6px 0',
          borderBottom: `1.5px solid ${borderColor}`,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.4 : 1,
          transition: 'border-color var(--transition-fast)',
          userSelect: 'none',
          outline: 'none',
        }}
      >
        <span style={{
          fontSize: size === 'sm' ? '0.8125rem' : '0.9375rem',
          color: selected ? 'var(--text-primary)' : 'var(--text-muted)',
          fontFamily: 'var(--font-sans)',
          lineHeight: size === 'sm' ? 1 : undefined,
        }}>
          {selected?.label ?? placeholder ?? '請選擇'}
        </span>

        <svg
          width="14" height="14" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round"
          style={{
            color: open ? 'var(--color-accent)' : 'var(--text-muted)',
            transition: `transform var(--transition-fast), color var(--transition-fast)`,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            flexShrink: 0,
          }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>

      {/* Dropdown panel */}
      {open && (
        <ul
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 200,
            margin: 0,
            padding: '4px 0',
            listStyle: 'none',
            backgroundColor: 'var(--modal-bg-header)',
            border: '1px solid var(--modal-border)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: '0 8px 24px -4px rgba(0,0,0,0.1), 0 4px 8px -2px rgba(0,0,0,0.06)',
            overflow: 'hidden',
          }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(opt.value)}
                className="select-option"
                style={{
                  color: isSelected ? 'var(--color-accent)' : 'var(--text-primary)',
                }}
              >
                {opt.label}
                {isSelected && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                    style={{ color: 'var(--color-accent)', flexShrink: 0 }}
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {(hint || error) && (
        <span style={{ fontSize: '0.75rem', color: error ? 'var(--color-danger)' : 'var(--text-muted)' }}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
};
