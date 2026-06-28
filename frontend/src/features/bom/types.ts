export interface BomComponentDto {
  componentMaterialId: string;
  qtyPerUnit: number;
  unit: string;
  level: number;
}

export interface BomDto {
  bomId: string;
  bomName: string;
  description?: string;
  safetyStockQty: number;
  minLotSize: number;
  cycleTimeSec: number;
  unit: string;
  isActive: boolean;
  components: BomComponentDto[];
}

export interface MaterialDto {
  materialId: string;
  materialName: string;
  materialType: 'RAW' | 'WIP' | 'FINISH';
  unit: string;
  leadTimeDays: number;
  minOrderQty: number;
  description?: string;
}
