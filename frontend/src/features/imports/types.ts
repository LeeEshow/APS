export type ImportType = 'MATERIAL' | 'BOM' | 'SO' | 'INVENTORY' | 'RECEIPT';
export type FieldType = 'string' | 'number' | 'date' | 'enum';

export interface FieldDef {
  key: string;
  label: string;
  required: boolean;
  type: FieldType;
  enumValues?: string[];
}

export interface ParsedFile {
  fileName: string;
  headers: string[];
  previewRows: string[][];
  allRows: Record<string, string>[];
}

// userHeader → dtoFieldKey | null
export type ColumnMapping = Record<string, string | null>;

export interface ValidationError {
  rowNo: number;
  fieldName: string;
  message: string;
  value?: string;
}

export interface ValidateResponse {
  batchId: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  status: 'VALIDATED' | 'FAILED';
  errors: ValidationError[];
}
