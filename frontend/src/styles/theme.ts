/**
 * TypeScript Design Token exports.
 * Useful for inline styles, charts (e.g. Chart.js / Recharts), or canvas rendering.
 * Reading directly from CSS variables dynamically.
 */

export const colors = {
  get primary() {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim() || '#2563EB';
  },
  get primaryDark() {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-accent-dark').trim() || '#1D4ED8';
  },
  get success() {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-success').trim() || '#16A34A';
  },
  get warning() {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-warning').trim() || '#D97706';
  },
  get danger() {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-danger').trim() || '#DC2626';
  },
  get info() {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-info').trim() || '#2563EB';
  },
  get bgApp() {
    return getComputedStyle(document.documentElement).getPropertyValue('--bg-app').trim() || '#F4F4F5';
  },
  get bgSurface() {
    return getComputedStyle(document.documentElement).getPropertyValue('--bg-surface').trim() || '#FFFFFF';
  },
  get textPrimary() {
    return getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#18181B';
  },
  get textSecondary() {
    return getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim() || '#52525B';
  },
  get textMuted() {
    return getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#A1A1AA';
  },
};

export const spacing = {
  xs: '0.25rem',  // --spacing-1
  sm: '0.5rem',   // --spacing-2
  md: '0.75rem',  // --spacing-3
  lg: '1rem',     // --spacing-4
  xl: '1.25rem',  // --spacing-5
  xxl: '1.5rem',  // --spacing-6
  xxxl: '2rem',   // --spacing-8
};

export const radius = {
  sm: '0.25rem',
  md: '0.375rem',
  lg: '0.5rem',
  xl: '0.75rem',
  full: '9999px',
};
