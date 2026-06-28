import React, { useState, useEffect } from 'react';
import type { CalendarBlock, CalendarResource } from '@/types/calendar';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';

interface ShortageDetail {
  materialId: string;
  materialName: string;
  qtyRequired: number;
  onHandBefore: number;
  receiptAccumulated: number;
  shortfallQty: number;
}

interface CalendarDetailPopoverProps {
  block: CalendarBlock | null;
  resource?: CalendarResource;
  onClose: () => void;
  onLockToggle: (blockId: string, locked: boolean, reason?: string) => void;
  onEditManualBlock?: (block: CalendarBlock) => void;
  onDeleteManualBlock?: (blockId: string) => void;
}

export const CalendarDetailPopover: React.FC<CalendarDetailPopoverProps> = ({
  block,
  resource,
  onClose,
  onLockToggle,
  onEditManualBlock,
  onDeleteManualBlock,
}) => {
  const [remarks, setRemarks] = useState(block?.lockReason || '');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  useEffect(() => {
    setRemarks(block?.lockReason || '');
  }, [block?.lockReason]);

  if (!block) return null;

  const b = block;
  const shortageDetails = (b.metadata?.shortageDetails as ShortageDetail[] | undefined) || [];

  const formatDate = (dateString: string) => {
    const d = new Date(dateString);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const getDurationText = (start: string, end: string) => {
    const startMs = new Date(start).getTime();
    const endMs = new Date(end).getTime();
    const diffMins = Math.round((endMs - startMs) / 60000);
    if (isNaN(diffMins)) return '';
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    if (hours > 0) {
      return `${hours} 小時${mins > 0 ? ` ${mins} 分鐘` : ''}`;
    }
    return `${mins} 分鐘`;
  };

  const handleSaveRemarks = () => {
    onLockToggle(b.id, b.locked ?? false, remarks || undefined);
    onClose();
  };

  const SCHEDULE_TYPE_LABELS: Record<string, string> = {
    production: '自動生產排程',
    maintenance: '保養排程',
    training: '訓練排程',
    downtime: '停機排程',
    setup: '換線排程',
    idle: '閒置排程',
    custom: '自訂排程',
  };
  const typeLabel = SCHEDULE_TYPE_LABELS[b.type] || '非生產 / 手動 Block';
  const typeBgVar = b.type === 'production' ? '--block-production-bg' : '--block-custom-bg';
  const typeColorVar = b.type === 'production' ? '--block-production-text' : '--block-custom-text';

  const isProduction = b.type === 'production';
  const bomId = (b.metadata?.bomId as string | undefined) || undefined;
  let bomName = '';
  let qtyVal = '';
  if (b.subtitle) {
    const parts = b.subtitle.split('|');
    if (parts.length >= 2) {
      bomName = parts[0].trim();
      qtyVal = parts[1].trim();
    } else {
      bomName = b.subtitle.trim();
    }
  }

  // 工單 ID 內含後端的 planId/woId 時間戳記，顯示用，把長數字（時間戳記）只留後 4 碼，滑鼠移上去看完整 ID
  const shortId = b.id.replace(/\d{8,}/g, (m) => `…${m.slice(-4)}`);

  const productionItems = [
    { label: '排程類型', value: typeLabel, badge: true },
    { label: '工單 ID', value: shortId, isMono: true, title: b.id },
    { label: '工單名稱', value: b.title },
    ...(bomId ? [{ label: 'BOM ID', value: bomId, isMono: true }] : []),
    ...(bomName ? [{ label: isProduction ? 'BOM 品名' : '備註說明', value: bomName }] : []),
    ...(qtyVal ? [{ label: '生產數量 (Qty)', value: qtyVal, isHighlight: true }] : []),
  ];

  const scheduleItems = [
    ...(resource ? [{ label: '線別', value: resource.label }] : []),
    { label: '預計開始', value: formatDate(b.startAt), isMono: true },
    { label: '預計完工', value: formatDate(b.endAt), isMono: true },
    { label: '預期工時', value: getDurationText(b.startAt, b.endAt) },
    { label: '換線準備', value: b.setupMinutes ? `${b.setupMinutes} 分鐘` : '無 (免換線)' },
    {
      label: '鎖定狀態',
      value: b.locked ? '已鎖定' : '未鎖定',
      isLock: true
    }
  ];

  const renderItemValue = (item: any) => {
    if (item.badge) {
      return (
        <span style={{
          display: 'inline-block',
          fontSize: '0.6875rem',
          fontWeight: 600,
          padding: '2px 7px',
          borderRadius: 'var(--radius-full)',
          letterSpacing: '0.06em',
          backgroundColor: `var(${typeBgVar})`,
          color: `var(${typeColorVar})`,
        }}>
          {item.value}
        </span>
      );
    }
    if (item.isMono) {
      return (
        <strong title={item.title} style={{
          fontSize: '0.875rem',
          color: 'var(--modal-text-title)',
          fontFamily: 'var(--font-mono)',
          fontWeight: 600,
          cursor: item.title ? 'help' : undefined,
        }}>
          {item.value}
        </strong>
      );
    }
    if (item.isHighlight) {
      return (
        <strong style={{
          fontSize: '0.875rem',
          color: 'var(--color-accent)',
          fontWeight: 700
        }}>
          {item.value}
        </strong>
      );
    }
    if (item.isLock) {
      return (
        <strong style={{
          fontSize: '0.875rem',
          color: b.locked ? 'var(--color-accent)' : 'var(--text-muted)',
          fontWeight: 600
        }}>
          {item.value}
        </strong>
      );
    }
    return (
      <span style={{
        fontSize: '0.875rem',
        color: 'var(--modal-text-title)',
        fontWeight: 500
      }}>
        {item.value}
      </span>
    );
  };

  return (
      <div style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'var(--modal-scrim)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100
      }}>
        <div style={{
          width: '650px',
          backgroundColor: 'var(--modal-bg-body)',
          border: '1px solid var(--modal-border)',
          borderRadius: 'var(--radius-2xl)',
          boxShadow: '0 24px 48px -8px rgba(0,0,0,0.15), 0 8px 16px -4px rgba(0,0,0,0.08)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column'
        }}>

          {/* Header */}
          <div style={{
            padding: 'var(--spacing-4) var(--spacing-5)',
            borderBottom: '1px solid var(--modal-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: 'var(--modal-bg-header)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)' }}>
              {resource && (
                <span style={{
                  width: '10px', height: '10px',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: resource.color,
                  flexShrink: 0
                }} />
              )}
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--modal-text-title)', letterSpacing: '-0.01em' }}>
                排程詳細資訊
              </h3>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {/* Lock Icon Button */}
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => onLockToggle(b.id, !(b.locked ?? false), b.lockReason)}
                style={{
                  width: '28px',
                  height: '28px',
                  padding: 0,
                  color: b.locked ? 'var(--color-accent)' : 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title={b.locked ? '點擊解鎖排程' : '點擊鎖定排程'}
              >
                <span className="material-icons" style={{ fontSize: '18px' }}>
                  {b.locked ? 'lock' : 'lock_open'}
                </span>
              </Button>

              {/* Close Button */}
              <Button variant="ghost" size="sm" type="button" onClick={onClose}
                style={{ width: '28px', height: '28px', padding: 0, color: 'var(--text-muted)' }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </Button>
            </div>
          </div>

          {/* Body */}
          <div style={{
            padding: 'var(--spacing-5)',
            display: 'flex', flexDirection: 'column',
            gap: 'var(--spacing-4)',
            backgroundColor: 'var(--modal-bg-body)'
          }}>

            {/* Split 2-Column Info Sections */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 'var(--spacing-6)',
              borderBottom: '1px solid var(--modal-border)',
              paddingBottom: 'var(--spacing-3)'
            }}>
              {/* Left Column: Production Info */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                <h4 style={{
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                  marginBottom: 'var(--spacing-2)',
                  borderBottom: '1px dashed var(--modal-border)',
                  paddingBottom: '6px',
                  letterSpacing: '0.03em'
                }}>
                  工單生產資訊
                </h4>
                {productionItems.map((item) => (
                  <div key={item.label} style={{
                    display: 'grid',
                    gridTemplateColumns: '110px 1fr',
                    alignItems: 'center',
                    padding: '5px 0',
                  }}>
                    <span style={{
                      fontSize: '0.8125rem',
                      color: 'var(--text-muted)',
                      fontWeight: 500
                    }}>
                      {item.label}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      {renderItemValue(item)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Right Column: Schedule Info */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                <h4 style={{
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                  marginBottom: 'var(--spacing-2)',
                  borderBottom: '1px dashed var(--modal-border)',
                  paddingBottom: '6px',
                  letterSpacing: '0.03em'
                }}>
                  排程狀態資訊
                </h4>
                {scheduleItems.map((item) => (
                  <div key={item.label} style={{
                    display: 'grid',
                    gridTemplateColumns: '80px 1fr',
                    alignItems: 'center',
                    padding: '5px 0',
                  }}>
                    <span style={{
                      fontSize: '0.8125rem',
                      color: 'var(--text-muted)',
                      fontWeight: 500
                    }}>
                      {item.label}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      {renderItemValue(item)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Schedule Remarks Section (Directly displayed and editable) */}
            <div style={{
              paddingBottom: 'var(--spacing-4)'
            }}>
              <Textarea
                label="備註"
                placeholder="請輸入排程備註或特定備料注意事項..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                rows={2}
                style={{ width: '100%', fontSize: '0.875rem' }}
              />
            </div>

            {/* Warnings */}
            {(b.conflict || (b.warningIcons && b.warningIcons.length > 0)) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-2)' }}>
                <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-danger)' }}>
                  警示與衝突
                </span>
                {b.conflictMessages?.map((msg, i) => (
                  <div key={i} style={{ fontSize: '0.8125rem', color: 'var(--color-danger)' }}>
                    · {msg}
                  </div>
                ))}
                {b.warningIcons?.map((warn, i) => (
                  <div key={i} style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                    · <strong style={{ color: warn.severity === 'danger' ? 'var(--color-danger)' : 'var(--color-warning)' }}>
                      [{warn.label.split('：')[0]}]
                    </strong> {warn.label.split('：')[1] || warn.label}
                  </div>
                ))}

                {/* 缺料明細：缺什麼料、缺多少 */}
                {shortageDetails.length > 0 && (
                  <div style={{
                    marginTop: 'var(--spacing-1)',
                    border: '1px solid var(--modal-border)',
                    borderRadius: 'var(--radius-md)',
                    overflow: 'hidden',
                  }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                      <thead>
                        <tr style={{ backgroundColor: 'var(--modal-bg-header)' }}>
                          {['料號', '需求量', '現有庫存', '在途可及時到貨', '仍缺口'].map((h) => (
                            <th key={h} style={{ padding: '6px 10px', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600 }}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {shortageDetails.map((s) => (
                          <tr key={s.materialId} style={{ borderTop: '1px solid var(--modal-border)' }}>
                            <td style={{ padding: '6px 10px', color: 'var(--modal-text-title)' }}>
                              {s.materialName}（{s.materialId}）
                            </td>
                            <td style={{ padding: '6px 10px', color: 'var(--modal-text-title)', fontFamily: 'var(--font-mono)' }}>{s.qtyRequired}</td>
                            <td style={{ padding: '6px 10px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>{s.onHandBefore}</td>
                            <td style={{ padding: '6px 10px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>{s.receiptAccumulated}</td>
                            <td style={{ padding: '6px 10px', color: 'var(--color-danger)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{s.shortfallQty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div style={{
            padding: 'var(--spacing-4) var(--spacing-5)',
            borderTop: '1px solid var(--modal-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: 'var(--modal-bg-footer)'
          }}>
            {/* Manual block actions */}
            {b.source === 'manual' && (
              <div style={{ display: 'flex', gap: 'var(--spacing-2)', alignItems: 'center' }}>
                {!isConfirmingDelete ? (
                  <>
                    {onEditManualBlock && (
                      <Button variant="secondary" size="sm" type="button"
                        onClick={() => { onEditManualBlock(b); onClose(); }}
                      >
                        編輯
                      </Button>
                    )}
                    {onDeleteManualBlock && (
                      <Button variant="danger" size="sm" type="button"
                        onClick={() => setIsConfirmingDelete(true)}
                      >
                        刪除
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: '0.8125rem', color: 'var(--color-danger)' }}>確認刪除此 Block？</span>
                    <Button variant="ghost" size="sm" type="button"
                      onClick={() => setIsConfirmingDelete(false)}
                    >
                      取消
                    </Button>
                    <Button variant="danger" size="sm" type="button"
                      onClick={() => { onDeleteManualBlock!(b.id); onClose(); }}
                    >
                      確認刪除
                    </Button>
                  </>
                )}
              </div>
            )}
            {b.source !== 'manual' && <div />}

            <div style={{ display: 'flex', gap: 'var(--spacing-2)' }}>
              <Button variant="secondary" size="md" type="button" onClick={onClose}>
                關閉
              </Button>
              <Button variant="primary" size="md" type="button" onClick={handleSaveRemarks}>
                儲存
              </Button>
            </div>
          </div>

        </div>
      </div>
  );
};
