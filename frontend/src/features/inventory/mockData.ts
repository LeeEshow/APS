import type { ExpectedReceiptDto, InventorySnapshotDto } from './types';

export const mockSnapshots: InventorySnapshotDto[] = [
  { materialId: 'M001', materialName: '冷軋鋼板 0.8mm', onHandQty: 1200, inTransitQty: 500, snapshotDate: '2026-06-28' },
  { materialId: 'M002', materialName: '六角螺絲 M6×20', onHandQty: 8500, inTransitQty: 2000, snapshotDate: '2026-06-28' },
  { materialId: 'M003', materialName: '半成品底座組件', onHandQty: 45,   inTransitQty: 0,    snapshotDate: '2026-06-28' },
  { materialId: 'M004', materialName: '防鏽噴漆 400ml',  onHandQty: 300,  inTransitQty: 150,  snapshotDate: '2026-06-28' },
];

export const mockReceipts: ExpectedReceiptDto[] = [
  { id: 1, materialId: 'M001', materialName: '冷軋鋼板 0.8mm', qty: 500,  expectedArrivalAt: '2026-07-05T00:00:00.000Z', sourceType: 'PO', sourceRefId: 'PO-20260601-A', status: 'PLANNED' },
  { id: 2, materialId: 'M002', materialName: '六角螺絲 M6×20', qty: 2000, expectedArrivalAt: '2026-07-10T00:00:00.000Z', sourceType: 'PO', sourceRefId: 'PO-20260605-B', status: 'PLANNED' },
  { id: 3, materialId: 'M004', materialName: '防鏽噴漆 400ml',  qty: 150,  expectedArrivalAt: '2026-07-03T00:00:00.000Z', sourceType: 'PO', status: 'PLANNED' },
  { id: 4, materialId: 'M001', materialName: '冷軋鋼板 0.8mm', qty: 800,  expectedArrivalAt: '2026-06-20T00:00:00.000Z', sourceType: 'PO', sourceRefId: 'PO-20260510-A', status: 'ARRIVED' },
];
