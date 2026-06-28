import React, { useState, useEffect } from 'react';
import type { CalendarResource, CalendarBlock, CalendarBlockType } from '@/types/calendar';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';

type SubmitValues = {
  resourceId: string;
  date: string;
  startTime: string;
  endTime?: string;
  type: CalendarBlockType;
  bomId?: string;
  quantity?: number;
  title: string;
  note?: string;
  locked: boolean;
  lockReason?: string;
};

interface ManualBlockEditorProps {
  isOpen: boolean;
  onClose: () => void;
  resources: CalendarResource[];
  onSubmit: (values: SubmitValues) => void;
  initialBlock?: CalendarBlock;
  onUpdate?: (blockId: string, values: SubmitValues) => void;
}

// Mock BOM list for duration preview calculations (matching Requirement.md §7.1)
const mockBoms = [
  { bomId: 'BOM-A001', bomName: '主板 A1', cycleTimeSec: 45, minLotSize: 50 },
  { bomId: 'BOM-A002', bomName: '主板 A2', cycleTimeSec: 60, minLotSize: 50 },
  { bomId: 'BOM-B001', bomName: '控制板 B1', cycleTimeSec: 30, minLotSize: 30 },
  { bomId: 'BOM-C001', bomName: '電源板 C1', cycleTimeSec: 90, minLotSize: 50 },
  { bomId: 'BOM-D001', bomName: '擴充板 D1', cycleTimeSec: 120, minLotSize: 20 },
];

export const ManualBlockEditor: React.FC<ManualBlockEditorProps> = ({
  isOpen,
  onClose,
  resources,
  onSubmit,
  initialBlock,
  onUpdate,
}) => {
  const [resourceId, setResourceId] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('09:00');
  const [type, setType] = useState<CalendarBlockType>('maintenance');
  
  // Production specific fields
  const [bomId, setBomId] = useState('');
  const [quantity, setQuantity] = useState<number>(50);

  // General fields
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [locked, setLocked] = useState(true);
  const [lockReason, setLockReason] = useState('手動計畫排產');
  const [mounted, setMounted] = useState(false);

  // Preview estimation fields
  const [estimatedDuration, setEstimatedDuration] = useState<number>(0);
  const [estimatedEndAt, setEstimatedEndAt] = useState<string>('');

  // Init: pre-fill from initialBlock (edit mode) or reset to defaults (create mode)
  useEffect(() => {
    if (!isOpen) return;
    setMounted(true);

    if (initialBlock) {
      setResourceId(initialBlock.resourceId);
      setDate(initialBlock.startAt.substring(0, 10));
      setStartTime(initialBlock.startAt.substring(11, 16));
      setEndTime(initialBlock.endAt.substring(11, 16));
      setType(initialBlock.type);
      setTitle(initialBlock.title);
      setNote(initialBlock.type !== 'production' ? (initialBlock.subtitle ?? '') : '');
      setLocked(initialBlock.locked ?? false);
      setLockReason(initialBlock.lockReason ?? '手動計畫排產');
      if (initialBlock.type === 'production' && initialBlock.metadata) {
        setBomId(String(initialBlock.metadata.bomId ?? mockBoms[0]?.bomId ?? ''));
        setQuantity(Number(initialBlock.metadata.qty ?? 50));
      } else {
        setBomId(mockBoms[0]?.bomId ?? '');
      }
    } else {
      setResourceId(resources[0]?.id ?? '');
      setDate(new Date().toISOString().split('T')[0]);
      setStartTime('08:00');
      setEndTime('09:00');
      setType('maintenance');
      setTitle('');
      setNote('');
      setLocked(true);
      setLockReason('手動計畫排產');
      setBomId(mockBoms[0]?.bomId ?? '');
      setQuantity(50);
    }
  }, [isOpen, initialBlock, resources]);

  // Dynamic setup values from selected resource
  const selectedResource = resources.find((r) => r.id === resourceId);
  const setupMinutes = selectedResource?.setupTimeMin ?? 30;
  const flexPct = (selectedResource?.flexibilityPct ?? 10) / 100;

  // Recalculate duration preview if production parameters change
  useEffect(() => {
    if (type !== 'production' || !bomId || !quantity) {
      setEstimatedDuration(0);
      setEstimatedEndAt('');
      return;
    }

    const selectedBom = mockBoms.find((b) => b.bomId === bomId);
    if (!selectedBom) return;

    const productionMinutes = Math.ceil((quantity * selectedBom.cycleTimeSec) / 60);
    const flexMinutes = Math.ceil(productionMinutes * flexPct);
    const totalDuration = productionMinutes + setupMinutes + flexMinutes;
    setEstimatedDuration(totalDuration);

    if (date && startTime) {
      const start = new Date(`${date}T${startTime}:00`);
      const end = new Date(start.getTime() + totalDuration * 60 * 1000);
      const pad = (n: number) => n.toString().padStart(2, '0');
      setEstimatedEndAt(`${pad(end.getHours())}:${pad(end.getMinutes())}`);
    }
  }, [type, bomId, quantity, date, startTime, setupMinutes, flexPct]);

  if (!mounted) return null;

  const isEditMode = !!initialBlock;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (type === 'production') {
      const selectedBom = mockBoms.find((b) => b.bomId === bomId);
      const minQty = selectedBom ? selectedBom.minLotSize : 10;
      if (quantity < minQty) {
        alert(`BOM 最小批量限制為: ${minQty} pcs`);
        return;
      }
    }

    const calculatedEndTime = type === 'production' && estimatedEndAt ? estimatedEndAt : endTime;
    const values: SubmitValues = {
      resourceId,
      date,
      startTime,
      endTime: calculatedEndTime,
      type,
      bomId: type === 'production' ? bomId : undefined,
      quantity: type === 'production' ? quantity : undefined,
      title: title || `${type === 'production' ? '生產工單' : '手動 Block'} - ${resourceId}`,
      note,
      locked,
      lockReason: locked ? lockReason : undefined,
    };

    if (isEditMode && onUpdate) {
      onUpdate(initialBlock.id, values);
    } else {
      onSubmit(values);
    }

    setTitle('');
    setNote('');
    onClose();
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'var(--modal-scrim)',
      backdropFilter: 'blur(6px)',
      WebkitBackdropFilter: 'blur(6px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100
    }}>
      <form
        onSubmit={handleSubmit}
        style={{
          width: '680px',
          backgroundColor: 'var(--modal-bg-body)',
          border: '1px solid var(--modal-border)',
          borderRadius: 'var(--radius-2xl)',
          boxShadow: '0 24px 48px -8px rgba(0, 0, 0, 0.15), 0 8px 16px -4px rgba(0, 0, 0, 0.08)',
          overflow: 'visible',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {/* Header */}
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderBottom: '1px solid var(--modal-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: 'var(--modal-bg-header)',
          borderTopLeftRadius: 'var(--radius-2xl)',
          borderTopRightRadius: 'var(--radius-2xl)'
        }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--modal-text-title)', letterSpacing: '-0.01em' }}>
            {isEditMode ? '編輯手動排程 Block' : '新增手動排程 Block'}
          </h3>
          <Button variant="ghost" size="sm" type="button" onClick={onClose}
            style={{ width: '28px', height: '28px', padding: 0, color: 'var(--text-muted)' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </Button>
        </div>

        {/* Body */}
        <div style={{
          padding: 'var(--spacing-5)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--spacing-4)',
          maxHeight: '70vh',
          overflowY: 'auto',
          backgroundColor: 'var(--modal-bg-body)'
        }}>
          {/* Resource & Date */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--spacing-3)' }}>
            <Select
              label="選擇生產線"
              value={resourceId}
              onChange={setResourceId}
              options={resources.map((r) => ({ value: r.id, label: r.label }))}
              required
            />

            <Input
              label="排產日期"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          {/* Block Type */}
          <Select
            label="事件類型"
            value={type}
            onChange={(v) => setType(v as CalendarBlockType)}
            options={[
              { value: 'production',  label: '自動生產工單 (Production)' },
              { value: 'maintenance', label: '機台歲修保養 (Maintenance)' },
              { value: 'training',    label: '教育訓練時間 (Training)' },
              { value: 'downtime',    label: '故障停機 (Downtime)' },
              { value: 'custom',      label: '其他自訂時間 (Custom)' },
            ]}
          />

          {/* Time pickers */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--spacing-3)' }}>
            <Input
              label="開始時間"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />

            {type !== 'production' ? (
              <Input
                label="結束時間"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>預估完工時間</span>
                <div style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-app)',
                  color: 'var(--text-primary)',
                  fontWeight: 700
                }}>
                  約 {estimatedEndAt || '--:--'}
                </div>
              </div>
            )}
          </div>

          {/* Production parameters (Conditional fields) */}
          {type === 'production' && (
            <div style={{
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: 'var(--spacing-4)',
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--spacing-3)'
            }}>
              <h4 style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                生產細節設定
              </h4>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 'var(--spacing-3)' }}>
                <Select
                  label="選擇成品 BOM"
                  value={bomId}
                  onChange={setBomId}
                  options={mockBoms.map((b) => ({ value: b.bomId, label: `${b.bomName} (${b.bomId})` }))}
                />

                <Input
                  label="排產數量 (pcs)"
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  min={1}
                />
              </div>

              {estimatedDuration > 0 && (
                <div style={{
                  fontSize: '0.75rem',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  padding: '4px 0'
                }}>
                  <div>• 生產工時：約 {Math.ceil((quantity * (mockBoms.find(b => b.bomId === bomId)?.cycleTimeSec || 0)) / 60)} 分鐘</div>
                  <div>• 換線工時：{setupMinutes} 分鐘（依產線設定）</div>
                  <div>• 產能彈性：外加 {Math.round(flexPct * 100)}% 緩衝（依產線設定）</div>
                  <div style={{ fontWeight: 700, borderTop: '1px dashed var(--border-subtle)', paddingTop: '6px', marginTop: '4px', color: 'var(--text-primary)' }}>
                    總計預估占用：{estimatedDuration} 分鐘 ({Math.floor(estimatedDuration / 60)} 小時 {estimatedDuration % 60} 分鐘)
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Title & Notes */}
          <Input
            label="標題"
            type="text"
            placeholder="給予此 Block 一個標題 (選填)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <Textarea
            label="備註說明"
            placeholder="輸入備註或特定備料注意事項"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
          />

          {/* Lock configuration */}
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--spacing-2)',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 'var(--spacing-3)'
          }}>
            <Checkbox
              checked={locked}
              onChange={setLocked}
              label={<span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>立即鎖定時段 (防止自動重排移動)</span>}
            />
            
            {locked && (
              <Input
                label="鎖定原因"
                type="text"
                placeholder="如：現場維修排程"
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
                required={locked}
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: 'var(--spacing-4) var(--spacing-5)',
          borderTop: '1px solid var(--modal-border)',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 'var(--spacing-2)',
          backgroundColor: 'var(--modal-bg-footer)',
          borderBottomLeftRadius: 'var(--radius-2xl)',
          borderBottomRightRadius: 'var(--radius-2xl)'
        }}>
          <Button variant="secondary" size="md" type="button" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" size="md" type="submit">
            {isEditMode ? '儲存變更' : '建立排程 Block'}
          </Button>
        </div>
      </form>
    </div>
  );
};
export default ManualBlockEditor;
