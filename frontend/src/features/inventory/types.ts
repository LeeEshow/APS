export interface InventorySnapshotDto {
  materialId: string;
  materialName?: string;
  materialType?: string;
  unit?: string;
  warehouseId?: string;
  onHandQty: number;
  reservedQty?: number;
  inTransitQty: number;
  snapshotDate: string;  // YYYY-MM-DD
}

export type ReceiptStatus = 'PLANNED' | 'ARRIVED' | 'CANCELLED';

export interface ExpectedReceiptDto {
  id: number;
  materialId: string;
  materialName?: string;
  unit?: string;
  warehouseId?: string;
  qty: number;
  expectedArrivalAt: string;  // ISO-8601
  sourceType: string;
  sourceRefId?: string;
  status: ReceiptStatus;
}

export interface ReceiptFormValues {
  materialId: string;
  qty: number;
  expectedArrivalAt: string;  // date string YYYY-MM-DD (model appends time when posting)
  sourceType: string;
  sourceRefId: string;
}
