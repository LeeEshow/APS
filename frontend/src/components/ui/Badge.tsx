import React from 'react';

interface BadgeProps {
  bg: string;
  color: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

export const Badge: React.FC<BadgeProps> = ({ bg, color, children, style }) => (
  <span
    style={{
      display: 'inline-block',
      padding: '2px 7px',
      borderRadius: 'var(--radius-full)',
      fontSize: 11,
      fontWeight: 600,
      letterSpacing: '0.06em',
      whiteSpace: 'nowrap',
      background: bg,
      color,
      ...style,
    }}
  >
    {children}
  </span>
);
