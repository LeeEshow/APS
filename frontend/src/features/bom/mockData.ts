import type { BomDto, MaterialDto } from './types';

export const mockMaterials: MaterialDto[] = [
  {
    materialId: 'M001',
    materialName: '冷軋鋼板 0.8mm',
    materialType: 'RAW',
    unit: 'KG',
    leadTimeDays: 7,
    minOrderQty: 500,
    description: '冷軋鋼板，規格 0.8mm',
  },
  {
    materialId: 'M002',
    materialName: '六角螺絲 M6×20',
    materialType: 'RAW',
    unit: '個',
    leadTimeDays: 3,
    minOrderQty: 1000,
  },
  {
    materialId: 'M003',
    materialName: '半成品底座組件',
    materialType: 'WIP',
    unit: 'PCS',
    leadTimeDays: 0,
    minOrderQty: 1,
    description: '由 M001 + M002 組成',
  },
];

export const mockBoms: BomDto[] = [
  {
    bomId: 'B001',
    bomName: '標準機箱 A',
    cycleTimeSec: 1800,
    unit: 'PCS',
    safetyStockQty: 10,
    minLotSize: 50,
    isActive: true,
    components: [
      { componentMaterialId: 'M001', qtyPerUnit: 2.5, unit: 'KG', level: 1 },
      { componentMaterialId: 'M002', qtyPerUnit: 8, unit: '個', level: 1 },
      { componentMaterialId: 'M003', qtyPerUnit: 1, unit: 'PCS', level: 1 },
    ],
  },
  {
    bomId: 'B002',
    bomName: '精密機箱 B',
    cycleTimeSec: 3600,
    unit: 'PCS',
    safetyStockQty: 5,
    minLotSize: 20,
    isActive: true,
    components: [
      { componentMaterialId: 'M001', qtyPerUnit: 3.8, unit: 'KG', level: 1 },
      { componentMaterialId: 'M002', qtyPerUnit: 12, unit: '個', level: 1 },
    ],
  },
];
