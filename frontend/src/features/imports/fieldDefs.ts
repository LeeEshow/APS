import type { FieldDef, ImportType } from './types';

export const FIELD_DEFS: Record<ImportType, FieldDef[]> = {
  MATERIAL: [
    { key: 'materialId',   label: '料號',     required: true,  type: 'string' },
    { key: 'materialName', label: '物料名稱', required: true,  type: 'string' },
    { key: 'materialType', label: '物料類型', required: true,  type: 'enum', enumValues: ['RAW', 'WIP', 'FINISH'] },
    { key: 'unit',         label: '計量單位', required: true,  type: 'string' },
    { key: 'leadTimeDays', label: '前置天數', required: true,  type: 'number' },
    { key: 'minOrderQty',  label: '最小採購量', required: true, type: 'number' },
    { key: 'description',  label: '規格描述', required: false, type: 'string' },
  ],
  BOM: [
    { key: 'bomId',               label: '成品料號',    required: true,  type: 'string' },
    { key: 'bomName',             label: '成品名稱',    required: true,  type: 'string' },
    { key: 'cycleTimeSec',        label: '生產週期(秒)', required: true, type: 'number' },
    { key: 'unit',                label: '成品單位',    required: false, type: 'string' },
    { key: 'safetyStockQty',      label: '安全庫存量',  required: false, type: 'number' },
    { key: 'minLotSize',          label: '最小批量',    required: false, type: 'number' },
    { key: 'componentMaterialId', label: '子件料號',    required: true,  type: 'string' },
    { key: 'componentUnit',       label: '子件單位',    required: true,  type: 'string' },
    { key: 'qtyPerUnit',          label: '用量',        required: true,  type: 'number' },
    { key: 'level',               label: 'BOM 層級',   required: false, type: 'number' },
  ],
  SO: [
    { key: 'soId',         label: '訂單號',    required: true,  type: 'string' },
    { key: 'customerName', label: '客戶名稱',  required: false, type: 'string' },
    { key: 'orderDate',    label: '下單日期',  required: true,  type: 'date' },
    { key: 'lineNo',       label: '品項行號',  required: true,  type: 'number' },
    { key: 'bomId',        label: '成品料號',  required: true,  type: 'string' },
    { key: 'qty',          label: '需求數量',  required: true,  type: 'number' },
    { key: 'requiredDate', label: '最晚出貨日', required: true, type: 'date' },
    { key: 'priority',     label: '優先權',    required: false, type: 'number' },
  ],
  INVENTORY: [
    { key: 'materialId',   label: '料號',     required: true, type: 'string' },
    { key: 'onHandQty',    label: '現有庫存量', required: true, type: 'number' },
    { key: 'snapshotDate', label: '快照日期', required: true, type: 'date' },
  ],
  RECEIPT: [
    { key: 'materialId',   label: '料號',       required: true,  type: 'string' },
    { key: 'expectedQty',  label: '預計到貨量', required: true,  type: 'number' },
    { key: 'expectedDate', label: '預計到貨日', required: true,  type: 'date' },
    { key: 'poNumber',     label: '採購單號',   required: false, type: 'string' },
  ],
};
