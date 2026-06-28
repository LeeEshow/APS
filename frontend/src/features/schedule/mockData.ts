import type { CalendarResource, CalendarBlock } from '@/types/calendar';
import type { ScheduleResult } from './types';

export const mockResources: CalendarResource[] = [
  { id: 'LINE-01', label: '產線 1 (LINE-01)', color: '#5c7c99' }, // Muted Steel Blue
  { id: 'LINE-02', label: '產線 2 (LINE-02)', color: '#6b8272' }, // Muted Sage Green
  { id: 'LINE-03', label: '產線 3 (LINE-03)', color: '#a18572' }, // Muted Sandy Bronze
];

// Helper to construct Iso datetimes for current week
const getOffsetDateString = (dayOfWeekIndex: number, hour: number, minute: number): string => {
  const current = new Date();
  const day = current.getDay();
  // Adjust to Monday = 0
  const distance = (dayOfWeekIndex - (day === 0 ? 6 : day - 1));
  const target = new Date(current.setDate(current.getDate() + distance));
  target.setHours(hour, minute, 0, 0);
  
  // Format to local ISO string
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}:00`;
};

export const getMockCalendarBlocks = (): CalendarBlock[] => [
  {
    id: 'WO-A001-1',
    resourceId: 'LINE-01',
    startAt: getOffsetDateString(0, 8, 0), // Monday 8:00
    endAt: getOffsetDateString(0, 16, 0),   // Monday 16:00
    type: 'production',
    title: 'WO-A001-1',
    subtitle: '主板 A1 | 500 pcs',
    status: 'normal',
    locked: true,
    lockReason: '已確認排產',
    source: 'auto',
    setupPosition: 'start',
    setupMinutes: 30,
    metadata: { bomId: 'BOM-A001', qty: 500 },
  },
  {
    id: 'WO-B001-1',
    resourceId: 'LINE-01',
    startAt: getOffsetDateString(0, 16, 30), // Monday 16:30
    endAt: getOffsetDateString(0, 23, 0),    // Monday 23:00
    type: 'production',
    title: 'WO-B001-1',
    subtitle: '控制板 B1 | 300 pcs',
    status: 'warning',
    source: 'auto',
    setupPosition: 'start',
    setupMinutes: 30,
    warningIcons: [
      { type: 'inTransitMaterial', label: '物料在途：BOM-B001 預計週一 12:00 到貨', severity: 'warning' }
    ],
    metadata: { bomId: 'BOM-B001', qty: 300 },
  },
  {
    id: 'MAINT-01',
    resourceId: 'LINE-03',
    startAt: getOffsetDateString(1, 9, 0),  // Tuesday 9:00
    endAt: getOffsetDateString(1, 12, 0),  // Tuesday 12:00
    type: 'maintenance',
    title: '定期例行保養',
    subtitle: '工程二組負責',
    locked: true,
    lockReason: '年度行事曆設定',
    source: 'auto',
  },
  {
    id: 'WO-C001-1',
    resourceId: 'LINE-02',
    startAt: getOffsetDateString(1, 8, 0),  // Tuesday 8:00
    endAt: getOffsetDateString(1, 18, 0),  // Tuesday 18:00
    type: 'production',
    title: 'WO-C001-1',
    subtitle: '電源板 C1 | 200 pcs',
    status: 'danger',
    source: 'auto',
    setupPosition: 'start',
    setupMinutes: 30,
    conflict: true,
    conflictMessages: ['物料不足：缺主料 C001 200pcs，預計週四到料'],
    warningIcons: [
      { type: 'materialShortage', label: '備料不足：電源板 C1 缺件', severity: 'danger' },
      { type: 'late', label: '遲交風險：預計遲交 120 分鐘', severity: 'warning' }
    ],
    metadata: { bomId: 'BOM-C001', qty: 200 },
  },
  {
    id: 'MAN-BLOCK-01',
    resourceId: 'LINE-02',
    startAt: getOffsetDateString(1, 14, 0), // Tuesday 14:00 (Creates a manual conflict)
    endAt: getOffsetDateString(1, 17, 0),
    type: 'training',
    title: '新手操作員培訓',
    subtitle: '指導員: 張組長',
    locked: false,
    source: 'manual',
    conflict: true,
    conflictMessages: ['與自動工單 WO-C001-1 時段重疊'],
  },
  {
    id: 'WO-A002-1',
    resourceId: 'LINE-03',
    startAt: getOffsetDateString(2, 8, 0),  // Wednesday 8:00
    endAt: getOffsetDateString(2, 17, 0),  // Wednesday 17:00
    type: 'production',
    title: 'WO-A002-1',
    subtitle: '主板 A2 | 400 pcs',
    status: 'normal',
    source: 'auto',
    setupPosition: 'start',
    setupMinutes: 30,
    metadata: { bomId: 'BOM-A002', qty: 400 },
  },
];

export const mockScheduleResult: ScheduleResult = {
  planId: 'PLAN-2026-001',
  jobId: 'JOB-999',
  generatedAt: new Date().toISOString(),
  strategyUsed: 'Heuristic + ILP Refinement',
  qualityReport: {
    deliveryRatePct: 93.5,
    deliveryRateTargetPct: 100.0,
    deliveryRateImprovablePct: 4.5,
    setupCount: 5,
    setupCountLowerBound: 3,
    setupCountGap: 2,
    utilizationPct: 82.4,
  },
  alerts: [
    {
      level: 'red',
      type: 'materialShortage',
      woId: 'WO-C001-1',
      bomId: 'BOM-C001',
      message: '電源板 C1 備料嚴重不足，缺件 200pcs。',
      suggestion: '建議協商採購提早交期，或先調整此工單順序。',
    },
    {
      level: 'yellow',
      type: 'deliveryRisk',
      woId: 'WO-B001-1',
      bomId: 'BOM-B001',
      message: '工單 WO-B001-1 緩衝時間不足 1 天，存在遲交風險。',
      suggestion: '確認產線 1 週一無突發停機，否則需拆單。',
    },
  ],
  utilizations: [
    { lineId: 'LINE-01', productionPct: 75.0, setupPct: 8.3, maintenancePct: 0.0, idlePct: 16.7 },
    { lineId: 'LINE-02', productionPct: 80.0, setupPct: 4.2, maintenancePct: 12.5, idlePct: 3.3 },
    { lineId: 'LINE-03', productionPct: 62.5, setupPct: 4.2, maintenancePct: 0.0, idlePct: 33.3 },
  ],
};
