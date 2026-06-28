import type { CalendarBlock } from '@/types/calendar';
import type { ScheduleResult, ScheduleAlert, LineUtilization, ScheduleQualityReport } from './types';

// DTO Interfaces
export interface CalendarBlockDto {
  id: string;
  resourceId: string;
  startAt: string;
  endAt: string;
  type: string;
  title: string;
  subtitle?: string;
  status?: string;
  locked?: boolean;
  lockReason?: string;
  source?: string;
  conflict?: boolean;
  conflictMessages?: string[];
  setupPosition?: string;
  setupMinutes?: number;
  warningIcons?: Array<{
    type: string;
    label: string;
    severity: string;
  }>;
  metadata?: Record<string, any>;
}

export interface ScheduleQualityReportDto {
  deliveryRatePct: number;
  deliveryRateTargetPct: number;
  deliveryRateImprovablePct: number;
  setupCount: number;
  setupCountLowerBound: number;
  utilizationPct: number;
  continueHint?: string;
}

export interface LineUtilizationDto {
  lineId: string;
  productionPct: number;
  setupPct: number;
  maintenancePct: number;
  idlePct: number;
}

export interface ScheduleAlertDto {
  level: string; // Red, Yellow, Orange, Blue
  type: string;
  woId?: string;
  bomId?: string;
  message: string;
  suggestion: string;
}

export interface ScheduleResultDto {
  planId: string;
  jobId: string;
  generatedAt: string;
  strategyUsed: string;
  qualityReport: ScheduleQualityReportDto;
  alerts: ScheduleAlertDto[];
  utilizations: LineUtilizationDto[];
}

// Mappers
export const scheduleMapper = {
  toCalendarBlock(dto: CalendarBlockDto): CalendarBlock {
    return {
      id: dto.id,
      resourceId: dto.resourceId,
      startAt: dto.startAt,
      endAt: dto.endAt,
      type: (dto.type.toLowerCase() as any) || 'production',
      title: dto.title,
      subtitle: dto.subtitle,
      status: (dto.status?.toLowerCase() as any) || 'normal',
      locked: dto.locked ?? false,
      lockReason: dto.lockReason,
      source: (dto.source?.toLowerCase() as any) || 'auto',
      conflict: dto.conflict ?? false,
      conflictMessages: dto.conflictMessages,
      setupPosition: (dto.setupPosition?.toLowerCase() as any) || 'hidden',
      setupMinutes: dto.setupMinutes,
      warningIcons: dto.warningIcons?.map((warn) => ({
        type: warn.type as any,
        label: warn.label,
        severity: (warn.severity.toLowerCase() as any) || 'info',
      })),
      metadata: dto.metadata,
    };
  },

  toQualityReport(dto: ScheduleQualityReportDto): ScheduleQualityReport {
    return {
      deliveryRatePct: dto.deliveryRatePct,
      deliveryRateTargetPct: dto.deliveryRateTargetPct,
      deliveryRateImprovablePct: dto.deliveryRateImprovablePct,
      setupCount: dto.setupCount,
      setupCountLowerBound: dto.setupCountLowerBound,
      setupCountGap: dto.setupCount - dto.setupCountLowerBound,
      utilizationPct: dto.utilizationPct,
    };
  },

  toLineUtilization(dto: LineUtilizationDto): LineUtilization {
    return {
      lineId: dto.lineId,
      productionPct: dto.productionPct,
      setupPct: dto.setupPct,
      maintenancePct: dto.maintenancePct,
      idlePct: dto.idlePct,
    };
  },

  toScheduleAlert(dto: ScheduleAlertDto): ScheduleAlert {
    return {
      level: (dto.level.toLowerCase() as any) || 'blue',
      type: (dto.type.charAt(0).toLowerCase() + dto.type.slice(1)) as any,
      woId: dto.woId,
      bomId: dto.bomId,
      message: dto.message,
      suggestion: dto.suggestion,
    };
  },

  toScheduleResult(dto: ScheduleResultDto): ScheduleResult {
    return {
      planId: dto.planId,
      jobId: dto.jobId,
      generatedAt: dto.generatedAt,
      strategyUsed: dto.strategyUsed,
      qualityReport: this.toQualityReport(dto.qualityReport),
      alerts: dto.alerts.map((a) => this.toScheduleAlert(a)),
      utilizations: dto.utilizations.map((u) => this.toLineUtilization(u)),
    };
  },
};
