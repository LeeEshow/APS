import type { ProductionLine, MaintenanceSchedule } from './types';

// Raw API response shape — backend does NOT return lineId inside maintenance items
interface MaintenanceScheduleResponseDto {
  id: string | number;
  maintenanceType: 'PERIODIC' | 'ONE_TIME';
  recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'NONE';
  dayOfWeek?: number;
  startTime: string;
  durationMin: number;
  effectiveDate: string;
  expiryDate?: string;
  isActive?: boolean;
}

interface ProductionLineDto {
  lineId: string;
  lineName: string;
  lineType: string;
  displayColor: string;
  dailyAvailableHours: number;
  setupTimeMin: number;
  minLotSize: number;
  flexibilityPct: number;
  isActive: boolean;
  maintenances: MaintenanceScheduleResponseDto[];
}

function toMaintenance(dto: MaintenanceScheduleResponseDto, lineId: string): MaintenanceSchedule {
  return {
    id: String(dto.id),
    lineId,
    maintenanceType: dto.maintenanceType,
    recurrence: dto.recurrence,
    dayOfWeek: dto.dayOfWeek,
    startTime: dto.startTime,
    durationMin: dto.durationMin,
    effectiveDate: dto.effectiveDate,
    expiryDate: dto.expiryDate,
    isActive: dto.isActive ?? true,
  };
}

function toProductionLine(dto: ProductionLineDto): ProductionLine {
  return {
    lineId: dto.lineId,
    lineName: dto.lineName,
    lineType: dto.lineType,
    displayColor: dto.displayColor || '#5c7c99',
    dailyAvailableHours: dto.dailyAvailableHours,
    setupTimeMin: dto.setupTimeMin,
    minLotSize: dto.minLotSize,
    flexibilityPct: dto.flexibilityPct,
    isActive: dto.isActive,
    maintenances: (dto.maintenances ?? []).map((m) => toMaintenance(m, dto.lineId)),
  };
}

export const linesMapper = { toProductionLine, toMaintenance };
