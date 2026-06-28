export type SoLineStatus = 'PENDING' | 'SCHEDULED' | 'SHIPPED';
export type SoStatus = 'OPEN' | 'PARTIAL' | 'CLOSED' | 'CANCELLED';

export interface SoLineItemDto {
  lineNo: number;
  bomId: string;
  bomName?: string;
  requiredQty: number;
  shippedQty: number;
  requiredShipDate: string;  // YYYY-MM-DD
  requiredShipTime?: string;
  deadlineAt: string;
  status: SoLineStatus;
}

export interface SoDto {
  soId: string;
  customerId: string;
  customerName: string;
  soDate: string;  // YYYY-MM-DD
  status: SoStatus;
  note?: string;
  lines: SoLineItemDto[];
}

export interface SoCreateFormValues {
  soId: string;
  customerId: string;
  customerName: string;
  soDate: string;
  bomId: string;
  requiredQty: number;
  requiredShipDate: string;
}
