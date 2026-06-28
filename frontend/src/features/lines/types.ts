export interface MaintenanceSchedule {
  id: string;
  lineId: string;
  maintenanceType: 'PERIODIC' | 'ONE_TIME';
  recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'NONE';
  dayOfWeek?: number;     // 0=Sun,1=Mon...6=Sat — valid when recurrence='WEEKLY'
  startTime: string;      // HH:mm:ss
  durationMin: number;
  effectiveDate: string;  // YYYY-MM-DD
  expiryDate?: string;    // YYYY-MM-DD, undefined = permanent
  isActive: boolean;
}

export interface ProductionLine {
  lineId: string;
  lineName: string;
  lineType: string;
  displayColor: string;           // Hex e.g. '#5c7c99'
  dailyAvailableHours: number;
  setupTimeMin: number;
  minLotSize: number;
  flexibilityPct: number;
  isActive: boolean;
  maintenances: MaintenanceSchedule[];
}

export interface LineFormValues {
  lineId: string;   // required for POST /api/lines; ignored on PUT (already in URL)
  lineName: string;
  lineType: string;
  displayColor: string;
  dailyAvailableHours: number;
  setupTimeMin: number;
  minLotSize: number;
  flexibilityPct: number;
  isActive: boolean;
}

export interface MaintenanceFormValues {
  maintenanceType: 'PERIODIC' | 'ONE_TIME';
  recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'NONE';
  dayOfWeek: number;
  startTime: string;     // HH:mm
  durationMin: number;
  effectiveDate: string; // YYYY-MM-DD
  expiryDate: string;    // YYYY-MM-DD, '' = permanent
}
