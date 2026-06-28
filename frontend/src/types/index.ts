/**
 * General Type Definitions for the Scheduling System.
 * Matches DTO models from Schedule-DTO.md and Requirement.md.
 */

export interface Company {
  companyId: string;
  companyName: string;
  ownerUserId: string;
  status: 'ACTIVE' | 'SUSPENDED';
}

export interface AppUser {
  userId: string;
  companyId: string;
  email: string;
  displayName: string;
  role: 'OWNER' | 'ADMIN' | 'USER' | 'VIEWER';
  isActive: boolean;
}

export interface BomComponent {
  componentMaterialId: string;
  qtyPerUnit: number;
  unit: string;
  level: number;
}

export interface Bom {
  bomId: string;
  bomName: string;
  description?: string;
  safetyStockQty: number;
  minLotSize: number;
  cycleTimeSec: number;
  unit: string;
  isActive: boolean;
  components?: BomComponent[];
}

export interface Material {
  materialId: string;
  materialName: string;
  materialType: 'RAW' | 'WIP' | 'FINISH';
  unit: string;
  leadTimeDays: number;
  minOrderQty: number;
  description?: string;
  isActive: boolean;
}

export interface Inventory {
  materialId: string;
  materialName: string;
  warehouseId: string;
  onHandQty: number;
  reservedQty: number;
  inTransitQty: number;
  availableQty: number;
  snapshotDate: string;
}

export interface MaterialReceiptPlan {
  id: string;
  materialId: string;
  warehouseId: string;
  qty: number;
  expectedArrivalAt: string;
  sourceType: 'PO' | 'WIP' | 'MANUAL';
  sourceRefId?: string;
  status: 'PLANNED' | 'ARRIVED' | 'CANCELLED';
}

export interface SoLineItem {
  lineNo: number;
  bomId: string;
  bomName: string;
  requiredQty: number;
  shippedQty: number;
  requiredShipDate: string;
  requiredShipTime: string;
  deadlineAt: string;
  status: 'PENDING' | 'SCHEDULED' | 'SHIPPED';
  note?: string;
}

export interface SoHeader {
  soId: string;
  customerId: string;
  customerName: string;
  soDate: string;
  status: 'OPEN' | 'PARTIAL' | 'CLOSED' | 'CANCELLED';
  note?: string;
  lineItems: SoLineItem[];
}

export interface MaintenanceSchedule {
  id: string;
  maintenanceType: 'PERIODIC' | 'ONE_TIME';
  recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'NONE';
  dayOfWeek?: number;
  startTime: string;
  durationMin: number;
  effectiveDate: string;
  expiryDate?: string;
}

export interface ProductionLine {
  lineId: string;
  lineName: string;
  lineType: string;
  dailyAvailableHours: number;
  setupTimeMin: number;
  minLotSize: number;
  flexibilityPct: number;
  isActive: boolean;
  maintenances: MaintenanceSchedule[];
  displayColor?: string; // Color used for display on calendar
}
