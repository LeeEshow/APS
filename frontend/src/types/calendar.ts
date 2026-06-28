/**
 * Calendar Specific Type Definitions.
 * Based on Schedule-DTO.md and Frontend-Tasks.md.
 */

export interface CalendarResource {
  id: string;
  label: string;
  color: string;
  dailyAvailableHours?: number;
  setupTimeMin?: number;
  flexibilityPct?: number;
  sortOrder?: number;
}

export type CalendarBlockType = 'production' | 'maintenance' | 'training' | 'downtime' | 'setup' | 'idle' | 'custom';

export type CalendarBlockSource = 'auto' | 'manual';

export interface CalendarBlockWarning {
  type: 'inTransitMaterial' | 'materialShortage' | 'deliveryRisk' | 'late' | 'split' | 'manual' | 'locked' | 'custom';
  label: string;
  severity: 'info' | 'warning' | 'danger';
}

export interface CalendarBlock {
  id: string; // WoId or BlockId
  resourceId: string; // LineId
  startAt: string;
  endAt: string;
  type: CalendarBlockType;
  title: string;
  subtitle?: string;
  status?: 'normal' | 'warning' | 'danger' | 'muted';
  locked?: boolean;
  lockReason?: string;
  source?: CalendarBlockSource;
  conflict?: boolean;
  conflictMessages?: string[];
  setupPosition?: 'start' | 'end' | 'hidden';
  setupMinutes?: number;
  warningIcons?: CalendarBlockWarning[];
  metadata?: Record<string, unknown>;
}

export interface ManualCalendarBlockFormValues {
  resourceId: string;
  date: string;
  startTime: string;
  endTime?: string;
  type: CalendarBlockType;
  bomId?: string;
  quantity?: number;
  title: string;
  note?: string;
  locked: boolean;
  lockReason?: string;
}
