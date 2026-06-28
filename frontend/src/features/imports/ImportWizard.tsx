import React, { useCallback, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Button } from '@/components/ui/Button';
import { FIELD_DEFS } from './fieldDefs';
import { importModel } from './importModel';
import type {
  ColumnMapping,
  FieldDef,
  FieldType,
  ImportType,
  ParsedFile,
  ValidateResponse,
} from './types';

// ─── Utils ───────────────────────────────────────────────────────────────────

function normalize(s: string) {
  return s.toLowerCase().replace(/[\s_\-]/g, '').replace(/[^a-z0-9一-鿿]/g, '');
}

function autoDetect(header: string, defs: FieldDef[]): string | null {
  const h = normalize(header);
  for (const def of defs) {
    if (normalize(def.key) === h) return def.key;
    if (normalize(def.label) === h) return def.key;
    if (h.includes(normalize(def.label)) && normalize(def.label).length > 1) return def.key;
    if (normalize(def.label).includes(h) && h.length > 1) return def.key;
  }
  return null;
}

function convertValue(raw: string, type: FieldType): unknown {
  const s = raw.trim();
  if (s === '') return undefined;
  if (type === 'number') {
    const n = Number(s.replace(/,/g, ''));
    return isNaN(n) ? s : n;
  }
  return s;
}

function transformRows(
  allRows: Record<string, string>[],
  mapping: ColumnMapping,
  defs: FieldDef[],
): Record<string, unknown>[] {
  return allRows.map((row) => {
    const dto: Record<string, unknown> = {};
    for (const [userCol, dtoKey] of Object.entries(mapping)) {
      if (!dtoKey) continue;
      const def = defs.find((d) => d.key === dtoKey);
      const converted = convertValue(row[userCol] ?? '', def?.type ?? 'string');
      if (converted !== undefined) dto[dtoKey] = converted;
    }
    return dto;
  });
}

function parseXlsx(file: File): Promise<ParsedFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const wb = XLSX.read(data, { type: 'array', cellDates: false });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json<string[]>(sheet, {
          header: 1,
          raw: false,
          dateNF: 'YYYY-MM-DD',
          defval: '',
        }) as string[][];

        if (raw.length < 2) {
          reject(new Error('檔案至少需要標題列與一列資料'));
          return;
        }

        const headers = raw[0].map((h) => String(h ?? '').trim()).filter(Boolean);
        const dataRows = raw
          .slice(1)
          .filter((row) => row.some((c) => c !== '' && c !== null && c !== undefined));

        const previewRows = dataRows
          .slice(0, 5)
          .map((row) => headers.map((_, i) => String(row[i] ?? '')));

        const allRows = dataRows.map((row) => {
          const obj: Record<string, string> = {};
          headers.forEach((h, i) => { obj[h] = String(row[i] ?? '').trim(); });
          return obj;
        });

        resolve({ fileName: file.name, headers, previewRows, allRows });
      } catch {
        reject(new Error('檔案解析失敗，請確認格式是否正確'));
      }
    };
    reader.onerror = () => reject(new Error('檔案讀取失敗'));
    reader.readAsArrayBuffer(file);
  });
}

// ─── Step Indicator ──────────────────────────────────────────────────────────

const STEP_LABELS = ['上傳檔案', '欄位對應', '確認匯入'];

const StepIndicator: React.FC<{ current: number }> = ({ current }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
    {STEP_LABELS.map((label, i) => {
      const step = i + 1;
      const done = step < current;
      const active = step === current;
      return (
        <React.Fragment key={step}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div style={{
              width: 28, height: 28, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '0.75rem', fontWeight: 600,
              backgroundColor: done || active ? 'var(--color-accent)' : 'var(--modal-bg-header)',
              color: done || active ? '#fff' : 'var(--text-muted)',
              border: done || active ? 'none' : '1px solid var(--border-subtle)',
            }}>
              {done
                ? <span className="material-icons" style={{ fontSize: 14 }}>check</span>
                : step}
            </div>
            <span style={{
              fontSize: '0.6875rem', fontWeight: active ? 600 : 400,
              color: active ? 'var(--color-accent)' : 'var(--text-muted)',
              whiteSpace: 'nowrap',
            }}>{label}</span>
          </div>
          {i < STEP_LABELS.length - 1 && (
            <div style={{
              width: 48, height: 1, marginBottom: 18,
              backgroundColor: done ? 'var(--color-accent)' : 'var(--border-subtle)',
            }} />
          )}
        </React.Fragment>
      );
    })}
  </div>
);

// ─── Step 1: Upload ───────────────────────────────────────────────────────────

const UploadStep: React.FC<{
  onParsed: (f: ParsedFile) => void;
  onError: (msg: string) => void;
}> = ({ onParsed, onError }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);

  const handleFile = useCallback(async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xlsx' && ext !== 'csv') {
      onError('僅支援 .xlsx 或 .csv 格式');
      return;
    }
    setParsing(true);
    try {
      const parsed = await parseXlsx(file);
      onParsed(parsed);
    } catch (e: any) {
      onError(e.message ?? '解析失敗');
    } finally {
      setParsing(false);
    }
  }, [onParsed, onError]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <div style={{
      flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '40px 24px',
    }}>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        style={{
          width: '100%', maxWidth: 480, padding: '48px 32px',
          border: `2px dashed ${dragging ? 'var(--color-accent)' : 'var(--border-subtle)'}`,
          borderRadius: 'var(--radius-2xl)',
          backgroundColor: dragging ? 'var(--color-accent-light)' : 'var(--modal-bg-header)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
          cursor: parsing ? 'wait' : 'pointer',
          transition: 'border-color 150ms, background-color 150ms',
        }}
      >
        <span className="material-icons" style={{
          fontSize: 48, color: dragging ? 'var(--color-accent)' : 'var(--text-muted)',
        }}>
          upload_file
        </span>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
            {parsing ? '解析中…' : '拖曳或點擊上傳'}
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            僅支援 .xlsx、.csv 格式
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.csv"
          style={{ display: 'none' }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
        />
      </div>
    </div>
  );
};

// ─── Step 2: Column Mapping ───────────────────────────────────────────────────

const MappingStep: React.FC<{
  parsed: ParsedFile;
  fieldDefs: FieldDef[];
  mapping: ColumnMapping;
  onMappingChange: (m: ColumnMapping) => void;
}> = ({ parsed, fieldDefs, mapping, onMappingChange }) => {
  const usedKeys = new Set(Object.values(mapping).filter(Boolean));

  const setMapping = (header: string, key: string | null) => {
    onMappingChange({ ...mapping, [header]: key });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      {/* Preview table */}
      <div>
        <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
          資料預覽（前 {parsed.previewRows.length} 行）
        </div>
        <div style={{ overflowX: 'auto', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-subtle)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
            <thead>
              <tr style={{ backgroundColor: 'var(--modal-bg-header)' }}>
                {parsed.headers.map((h) => (
                  <th key={h} style={{
                    padding: '8px 12px', textAlign: 'left', fontWeight: 500,
                    color: 'var(--text-secondary)', whiteSpace: 'nowrap',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parsed.previewRows.map((row, ri) => (
                <tr key={ri} style={{ borderBottom: ri < parsed.previewRows.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
                  {row.map((cell, ci) => (
                    <td key={ci} style={{ padding: '6px 12px', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                      {cell || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mapping table */}
      <div>
        <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
          欄位對應設定
          <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--text-muted)', marginLeft: 8 }}>
            （帶 * 為必填）
          </span>
        </div>
        <div style={{ borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ backgroundColor: 'var(--modal-bg-header)' }}>
                {['您的欄位', '範例資料', '對應至系統欄位'].map((h) => (
                  <th key={h} style={{
                    padding: '8px 16px', textAlign: 'left', fontWeight: 500,
                    color: 'var(--text-secondary)', fontSize: '0.75rem',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parsed.headers.map((header, i) => {
                const selected = mapping[header] ?? null;
                const sample = parsed.previewRows[0]?.[i] ?? '';
                return (
                  <tr key={header} style={{ borderBottom: i < parsed.headers.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
                    <td style={{ padding: '8px 16px', fontWeight: 500, color: 'var(--text-primary)' }}>
                      {header}
                    </td>
                    <td style={{ padding: '8px 16px', color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
                      {sample || '—'}
                    </td>
                    <td style={{ padding: '6px 16px' }}>
                      <select
                        value={selected ?? ''}
                        onChange={(e) => setMapping(header, e.target.value || null)}
                        style={{
                          width: '100%', padding: '5px 8px',
                          backgroundColor: 'var(--modal-bg-body)',
                          border: `1px solid ${selected ? 'var(--color-accent)' : 'var(--border-subtle)'}`,
                          borderRadius: 'var(--radius-md)',
                          color: selected ? 'var(--text-primary)' : 'var(--text-muted)',
                          fontSize: '0.8125rem', cursor: 'pointer',
                          outline: 'none',
                        }}
                      >
                        <option value="">— 不匯入 —</option>
                        {fieldDefs.map((def) => (
                          <option
                            key={def.key}
                            value={def.key}
                            disabled={usedKeys.has(def.key) && selected !== def.key}
                          >
                            {def.required ? '* ' : ''}{def.label}（{def.key}）
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Required fields not yet mapped */}
        {(() => {
          const mappedKeys = new Set(Object.values(mapping).filter(Boolean));
          const missing = fieldDefs.filter((d) => d.required && !mappedKeys.has(d.key));
          if (missing.length === 0) return null;
          return (
            <div style={{
              marginTop: 10, padding: '8px 12px',
              backgroundColor: 'rgba(220,38,38,0.06)',
              border: '1px solid rgba(220,38,38,0.2)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.8125rem', color: 'var(--color-danger)',
            }}>
              尚未對應的必填欄位：{missing.map((d) => d.label).join('、')}
            </div>
          );
        })()}
      </div>
    </div>
  );
};

// ─── Step 3: Validate & Confirm ───────────────────────────────────────────────

const ValidateStep: React.FC<{
  result: ValidateResponse | null;
  isLoading: boolean;
  confirmed: boolean;
  importedCount: number;
  onConfirm: () => void;
}> = ({ result, isLoading, confirmed, importedCount, onConfirm }) => {
  if (isLoading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--text-muted)' }}>
        <span className="material-icons" style={{ fontSize: 24, animation: 'spin 1s linear infinite' }}>autorenew</span>
        驗證中…
      </div>
    );
  }

  if (confirmed) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <span className="material-icons" style={{ fontSize: 56, color: 'var(--color-success)' }}>check_circle</span>
        <div style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
          匯入完成
        </div>
        <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
          已成功寫入 {importedCount} 筆資料
        </div>
      </div>
    );
  }

  if (!result) return null;

  const allPassed = result.errorRows === 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      {/* Summary */}
      <div style={{
        display: 'flex', gap: 12,
        padding: '14px 20px',
        backgroundColor: allPassed ? 'rgba(34,197,94,0.06)' : 'rgba(220,38,38,0.06)',
        border: `1px solid ${allPassed ? 'rgba(34,197,94,0.25)' : 'rgba(220,38,38,0.2)'}`,
        borderRadius: 'var(--radius-xl)',
        alignItems: 'center',
      }}>
        <span className="material-icons" style={{ fontSize: 28, color: allPassed ? 'var(--color-success)' : 'var(--color-danger)' }}>
          {allPassed ? 'check_circle' : 'error'}
        </span>
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--text-primary)' }}>
            {allPassed ? '驗證通過，可確認匯入' : `發現 ${result.errorRows} 筆錯誤，請修正後重新上傳`}
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: 2 }}>
            共 {result.totalRows} 筆 ／ 有效 {result.validRows} 筆 ／ 錯誤 {result.errorRows} 筆
          </div>
        </div>
        {allPassed && (
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={onConfirm}
            style={{ marginLeft: 'auto' }}
          >
            確認匯入
          </Button>
        )}
      </div>

      {/* Error table */}
      {result.errors.length > 0 && (
        <div>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
            錯誤明細
          </div>
          <div style={{ borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--modal-bg-header)' }}>
                  {['列號', '欄位', '原始值', '錯誤原因'].map((h) => (
                    <th key={h} style={{
                      padding: '7px 12px', textAlign: 'left', fontWeight: 500,
                      color: 'var(--text-secondary)', fontSize: '0.75rem',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.errors.map((err, i) => (
                  <tr key={i} style={{ borderBottom: i < result.errors.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
                    <td style={{ padding: '6px 12px', color: 'var(--color-danger)', fontWeight: 600 }}>#{err.rowNo}</td>
                    <td style={{ padding: '6px 12px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono, monospace)', fontSize: '0.75rem' }}>{err.fieldName}</td>
                    <td style={{ padding: '6px 12px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono, monospace)', fontSize: '0.75rem' }}>{err.value ?? '—'}</td>
                    <td style={{ padding: '6px 12px', color: 'var(--text-primary)' }}>{err.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── ImportWizard ─────────────────────────────────────────────────────────────

export interface ImportWizardProps {
  importType: ImportType;
  title: string;
  onClose: () => void;
  onSuccess: (imported: number) => void;
}

type Step = 1 | 2 | 3;

export const ImportWizard: React.FC<ImportWizardProps> = ({ importType, title, onClose, onSuccess }) => {
  const fieldDefs = FIELD_DEFS[importType];
  const [step, setStep] = useState<Step>(1);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedFile, setParsedFile] = useState<ParsedFile | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [validateResult, setValidateResult] = useState<ValidateResponse | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [importedCount, setImportedCount] = useState(0);

  const handleParsed = useCallback((file: ParsedFile) => {
    setParsedFile(file);
    setParseError(null);
    // Auto-detect mapping
    const initial: ColumnMapping = {};
    for (const h of file.headers) {
      initial[h] = autoDetect(h, fieldDefs);
    }
    setMapping(initial);
    setStep(2);
  }, [fieldDefs]);

  const mappingValid = (() => {
    const mapped = new Set(Object.values(mapping).filter(Boolean));
    return fieldDefs.filter((d) => d.required).every((d) => mapped.has(d.key));
  })();

  const handleGoToValidate = useCallback(async () => {
    if (!parsedFile || !mappingValid) return;
    setStep(3);
    setIsValidating(true);
    setValidateResult(null);
    try {
      const rows = transformRows(parsedFile.allRows, mapping, fieldDefs);
      const result = await importModel.validate(importType, rows, parsedFile.fileName);
      setBatchId(result.batchId);
      setValidateResult(result);
    } catch {
      setValidateResult({
        batchId: '',
        totalRows: parsedFile.allRows.length,
        validRows: 0,
        errorRows: parsedFile.allRows.length,
        status: 'FAILED',
        errors: [{ rowNo: 0, fieldName: '', message: '伺服器連線失敗，請稍後再試' }],
      });
    } finally {
      setIsValidating(false);
    }
  }, [parsedFile, mapping, mappingValid, fieldDefs, importType]);

  const handleConfirm = useCallback(async () => {
    if (!batchId) return;
    try {
      const res = await importModel.confirm(batchId);
      setImportedCount(res.imported);
      setConfirmed(true);
      onSuccess(res.imported);
    } catch {
      // no-op: keep dialog open
    }
  }, [batchId, onSuccess]);

  const handleBack = useCallback(() => {
    if (step === 2) {
      setStep(1);
      setParsedFile(null);
      setMapping({});
    } else if (step === 3) {
      // Back to step 1 for re-upload
      setStep(1);
      setParsedFile(null);
      setMapping({});
      setValidateResult(null);
      setBatchId(null);
    }
  }, [step]);

  return (
    <div style={{
      position: 'fixed', inset: 0,
      backgroundColor: 'var(--bg-app)',
      display: 'flex', flexDirection: 'column',
      zIndex: 300,
    }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center',
        padding: '0 24px',
        height: 56,
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
        flexShrink: 0,
        gap: 16,
      }}>
        <span style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', flex: 1 }}>
          {title}
        </span>
        <StepIndicator current={step} />
        <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}
            style={{ width: 32, height: 32, padding: 0 }}>
            <span className="material-icons" style={{ fontSize: 18 }}>close</span>
          </Button>
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {step === 1 && (
          <>
            <UploadStep onParsed={handleParsed} onError={setParseError} />
            {parseError && (
              <div style={{
                margin: '0 24px 16px', padding: '8px 14px',
                backgroundColor: 'rgba(220,38,38,0.06)',
                border: '1px solid rgba(220,38,38,0.2)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.875rem', color: 'var(--color-danger)',
              }}>
                {parseError}
              </div>
            )}
          </>
        )}
        {step === 2 && parsedFile && (
          <MappingStep
            parsed={parsedFile}
            fieldDefs={fieldDefs}
            mapping={mapping}
            onMappingChange={setMapping}
          />
        )}
        {step === 3 && (
          <ValidateStep
            result={validateResult}
            isLoading={isValidating}
            confirmed={confirmed}
            importedCount={importedCount}
            onConfirm={handleConfirm}
          />
        )}
      </div>

      {/* Footer */}
      {!confirmed && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '12px 24px',
          borderTop: '1px solid var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          flexShrink: 0,
        }}>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            取消
          </Button>
          <div style={{ display: 'flex', gap: 8 }}>
            {step > 1 && !isValidating && (
              <Button type="button" variant="secondary" size="sm" onClick={handleBack}>
                ← 重新上傳
              </Button>
            )}
            {step === 2 && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!mappingValid}
                onClick={handleGoToValidate}
              >
                下一步 →
              </Button>
            )}
          </div>
        </div>
      )}
      {confirmed && (
        <div style={{
          display: 'flex', justifyContent: 'flex-end',
          padding: '12px 24px',
          borderTop: '1px solid var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          flexShrink: 0,
        }}>
          <Button type="button" variant="primary" size="sm" onClick={onClose}>
            關閉
          </Button>
        </div>
      )}
    </div>
  );
};

export default ImportWizard;
