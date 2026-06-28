export * from '@/types/calendar';

export interface ScheduleQualityReport {
  deliveryRatePct: number;
  deliveryRateTargetPct: number;
  deliveryRateImprovablePct: number;
  setupCount: number;
  setupCountLowerBound: number;
  setupCountGap: number;
  utilizationPct: number;
}

export interface LineUtilization {
  lineId: string;
  productionPct: number;
  setupPct: number;
  maintenancePct: number;
  idlePct: number;
}

export interface ScheduleAlert {
  level: 'red' | 'yellow' | 'orange' | 'blue';
  type: string;
  woId?: string;
  bomId?: string;
  message: string;
  suggestion?: string;
}

export interface ScheduleResult {
  planId: string;
  jobId: string;
  generatedAt: string;
  strategyUsed: string;
  qualityReport: ScheduleQualityReport;
  alerts: ScheduleAlert[];
  utilizations: LineUtilization[];
}
