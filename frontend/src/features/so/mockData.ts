import type { SoDto } from './types';

export const mockSos: SoDto[] = [
  {
    soId: 'SO-2026-001',
    customerId: 'C001',
    customerName: '大立光電',
    soDate: '2026-06-01',
    status: 'PARTIAL',
    lines: [
      { lineNo: 1, bomId: 'B001', bomName: '標準機箱 A', requiredQty: 200, shippedQty: 100, requiredShipDate: '2026-07-15', deadlineAt: '2026-07-15T23:59:59Z', status: 'SCHEDULED' },
      { lineNo: 2, bomId: 'B002', bomName: '精密機箱 B', requiredQty: 50,  shippedQty: 0,   requiredShipDate: '2026-07-20', deadlineAt: '2026-07-20T23:59:59Z', status: 'PENDING' },
    ],
  },
  {
    soId: 'SO-2026-002',
    customerId: 'C002',
    customerName: '台灣積體電路',
    soDate: '2026-06-10',
    status: 'OPEN',
    lines: [
      { lineNo: 1, bomId: 'B001', bomName: '標準機箱 A', requiredQty: 500, shippedQty: 0, requiredShipDate: '2026-08-01', deadlineAt: '2026-08-01T23:59:59Z', status: 'PENDING' },
    ],
  },
  {
    soId: 'SO-2026-003',
    customerId: 'C003',
    customerName: '鴻海精密',
    soDate: '2026-05-20',
    status: 'CLOSED',
    lines: [
      { lineNo: 1, bomId: 'B002', bomName: '精密機箱 B', requiredQty: 100, shippedQty: 100, requiredShipDate: '2026-06-30', deadlineAt: '2026-06-30T23:59:59Z', status: 'SHIPPED' },
    ],
  },
  {
    soId: 'SO-2026-004',
    customerId: 'C004',
    customerName: '聯發科技',
    soDate: '2026-06-15',
    status: 'OPEN',
    lines: [
      { lineNo: 1, bomId: 'B001', bomName: '標準機箱 A', requiredQty: 300, shippedQty: 0, requiredShipDate: '2026-07-31', deadlineAt: '2026-07-31T23:59:59Z', status: 'PENDING' },
      { lineNo: 2, bomId: 'B002', bomName: '精密機箱 B', requiredQty: 80,  shippedQty: 0, requiredShipDate: '2026-08-10', deadlineAt: '2026-08-10T23:59:59Z', status: 'PENDING' },
    ],
  },
];
