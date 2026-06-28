import React, { useMemo, useState, ViewTransition } from 'react';
import type { CalendarBlock, CalendarBlockWarning, CalendarResource } from '@/types/calendar';

interface CalendarGridProps {
  weekStart: Date;
  blocks: CalendarBlock[];
  resources: CalendarResource[];
  onBlockClick: (block: CalendarBlock) => void;
}

const DAYS = ['週一 Mon', '週二 Tue', '週三 Wed', '週四 Thu', '週五 Fri', '週六 Sat', '週日 Sun'];
const HOURS = Array.from({ length: 13 }, (_, i) => i * 2); // 0, 2, 4 ... 24

const VALID_BLOCK_TYPES = new Set<string>(['production', 'maintenance', 'training', 'downtime', 'setup', 'custom']);

const WARN_ICONS: Record<string, string> = {
  inTransitMaterial: 'local_shipping',
  materialShortage:  'production_quantity_limits',
  deliveryRisk:      'schedule',
  late:              'flag',
  split:             'call_split',
  manual:            'edit',
  locked:            'lock',
  custom:            'info',
};

const WarningIcon: React.FC<{ warn: CalendarBlockWarning; size?: number }> = ({ warn, size = 16 }) => {
  const color =
    warn.severity === 'danger'  ? 'var(--color-danger)'  :
    warn.severity === 'warning' ? 'var(--color-warning)' :
    'var(--text-muted)';
  return (
    <span
      className="material-icons"
      title={warn.label}
      style={{ fontSize: `${size}px`, color, lineHeight: 1, flexShrink: 0, userSelect: 'none' }}
    >
      {WARN_ICONS[warn.type] ?? 'info'}
    </span>
  );
};

const pad = (n: number) => n.toString().padStart(2, '0');

const splitCrossDayBlocks = (blocks: CalendarBlock[]): CalendarBlock[] => {
  const result: CalendarBlock[] = [];
  for (const block of blocks) {
    const start = new Date(block.startAt);
    const end = new Date(block.endAt);
    const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
    const endDay   = new Date(end.getFullYear(),   end.getMonth(),   end.getDate()).getTime();
    if (startDay === endDay) { result.push(block); continue; }

    let segStart = new Date(block.startAt);
    let current  = new Date(startDay);
    while (current.getTime() <= endDay) {
      const isLast  = current.getTime() === endDay;
      const dateStr = `${current.getFullYear()}-${pad(current.getMonth() + 1)}-${pad(current.getDate())}`;
      const segEnd  = isLast ? new Date(block.endAt) : new Date(`${dateStr}T23:59:00`);
      result.push({ ...block, startAt: segStart.toISOString(), endAt: segEnd.toISOString() });
      current.setDate(current.getDate() + 1);
      const nextDate = `${current.getFullYear()}-${pad(current.getMonth() + 1)}-${pad(current.getDate())}`;
      segStart = new Date(`${nextDate}T00:00:00`);
    }
  }
  return result;
};

const getBlocksForDate = (blocks: CalendarBlock[], date: Date): CalendarBlock[] => {
  const dateStr = date.toDateString();
  return blocks.filter((b) => new Date(b.startAt).toDateString() === dateStr);
};

const getMinutesOfDay = (dateString: string): number => {
  const date = new Date(dateString);
  return date.getHours() * 60 + date.getMinutes();
};

// Layout Algorithm: Overlap Clustering and Lane Assignment
const getPositionedBlocks = (
  dayBlocks: CalendarBlock[]
): Array<{ block: CalendarBlock; top: number; height: number; left: number; width: number; laneIndex: number; totalLanes: number }> => {
  if (dayBlocks.length === 0) return [];

  const parsed = dayBlocks.map((b) => {
    const startMin = getMinutesOfDay(b.startAt);
    let endMin = getMinutesOfDay(b.endAt);
    // If it's a cross-day segment ending at 23:59, round it up to 24:00 (1440 minutes) to fill the visual gap
    if (endMin === 1439) {
      endMin = 1440;
    }
    const duration = Math.max(30, endMin - startMin);
    return { block: b, startMin, endMin, duration };
  });

  parsed.sort((a, b) => a.startMin - b.startMin || b.duration - a.duration);

  const clusters: Array<typeof parsed> = [];
  let currentCluster: typeof parsed = [];
  let clusterMaxEnd = -1;

  for (const item of parsed) {
    if (currentCluster.length === 0) {
      currentCluster.push(item);
      clusterMaxEnd = item.endMin;
    } else if (item.startMin < clusterMaxEnd) {
      currentCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const positioned: Array<{ block: CalendarBlock; top: number; height: number; left: number; width: number; laneIndex: number; totalLanes: number }> = [];

  for (const cluster of clusters) {
    const lanes: Array<Array<{ startMin: number; endMin: number }>> = [];
    const blockLanes: number[] = [];

    for (const item of cluster) {
      let assignedLane = -1;
      for (let i = 0; i < lanes.length; i++) {
        const hasOverlap = lanes[i].some(
          (placed) => !(item.endMin <= placed.startMin || item.startMin >= placed.endMin)
        );
        if (!hasOverlap) {
          assignedLane = i;
          lanes[i].push(item);
          break;
        }
      }
      if (assignedLane === -1) {
        assignedLane = lanes.length;
        lanes.push([item]);
      }
      blockLanes.push(assignedLane);
    }

    const totalLanes = lanes.length;

    cluster.forEach((item, idx) => {
      const laneIndex = blockLanes[idx];
      const top = (item.startMin / 1440) * 100;
      const height = (item.duration / 1440) * 100;
      const width = 100 / totalLanes;
      const left = laneIndex * width;
      positioned.push({ block: item.block, top, height, left, width, laneIndex, totalLanes });
    });
  }

  return positioned;
};

export const CalendarGrid: React.FC<CalendarGridProps> = ({
  weekStart,
  blocks,
  resources,
  onBlockClick,
}) => {
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const processedBlocks = useMemo(() => splitCrossDayBlocks(blocks), [blocks]);

  const weekDates = useMemo(() => {
    const dates: Date[] = [];
    const base = new Date(weekStart);
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      dates.push(d);
    }
    return dates;
  }, [weekStart]);

  const resourceMap = useMemo(
    () => new Map(resources.map((r) => [r.id, r])),
    [resources]
  );

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: 'var(--bg-surface)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 'var(--radius-xl)',
      boxShadow: 'var(--shadow-md)',
      overflow: 'hidden',
      flex: 1,
      minWidth: 0
    }}>
      <div
        className="grid-scroll-viewport"
        style={{ flex: 1, position: 'relative', minHeight: 0 }}
      >
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          minWidth: '850px',
          minHeight: '650px',
          height: '100%',
          position: 'relative'
        }}>
          {/* Sticky Grid Headers */}
          <div style={{
            display: 'flex',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            position: 'sticky',
            top: 0,
            zIndex: 6
          }}>
            <div style={{
              width: '60px',
              flexShrink: 0,
              borderRight: '1px solid var(--border-subtle)',
              borderTop: '3px solid transparent'
            }} />

            {DAYS.map((dayLabel, index) => {
              const date = weekDates[index];
              const isToday = date.toDateString() === new Date().toDateString();

              return (
                <div
                  key={dayLabel}
                  style={{
                    flex: 1,
                    padding: '8px var(--spacing-2)',
                    textAlign: 'center',
                    borderRight: index < 6 ? '1px solid var(--border-subtle)' : 'none',
                    borderTop: `3px solid ${isToday ? 'var(--color-accent)' : 'transparent'}`,
                    backgroundColor: isToday ? 'var(--accent-bg)' : 'transparent',
                    transition: 'all var(--transition-fast)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <span style={{
                    fontSize: '1.0625rem',
                    fontWeight: 800,
                    color: isToday ? 'var(--color-accent)' : 'var(--text-primary)',
                  }}>
                    {date.getDate()}
                  </span>
                  <span style={{
                    fontSize: '0.8125rem',
                    fontWeight: isToday ? 700 : 500,
                    color: isToday ? 'var(--color-accent)' : 'var(--text-secondary)',
                  }}>
                    {dayLabel}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Grid Body */}
          <div style={{
            flex: 1,
            display: 'flex',
            position: 'relative',
            padding: 0,
            boxSizing: 'border-box'
          }}>
            {/* Time ruler */}
            <div style={{
              width: '60px',
              flexShrink: 0,
              borderRight: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              position: 'sticky',
              left: 0,
              zIndex: 4
            }}>
              {HOURS.map((h) => {
                const isBoundary = h === 0 || h === 24;
                const isLabelHighlight = h === 0 || h === 12;
                return (
                  <div
                    key={h}
                    style={{
                      position: 'absolute',
                      top: h === 0 ? '4px' : h === 24 ? 'auto' : `${(h * 60 / 1440) * 100}%`,
                      bottom: h === 24 ? '4px' : 'auto',
                      right: '8px',
                      transform: isBoundary ? 'none' : 'translateY(-50%)',
                      fontSize: isLabelHighlight ? '0.8125rem' : '0.75rem',
                      color: isLabelHighlight ? 'var(--text-secondary)' : 'var(--text-muted)',
                      fontWeight: isLabelHighlight ? 700 : 500
                    }}
                  >
                    {`${h}:00`}
                  </div>
                );
              })}
            </div>

            {/* Hour background lines */}
            <div style={{
              position: 'absolute',
              top: 0,
              left: '60px',
              right: 0,
              height: '100%',
              pointerEvents: 'none'
            }}>
              {HOURS.map((h) => {
                const isBoundary = h === 0 || h === 24;
                return (
                  <div
                    key={h}
                    style={{
                      position: 'absolute',
                      // 24:00 線緊貼容器底緣時，sub-pixel 捨入誤差會讓它被 overflow:hidden 截掉，往內收 1px 避免被切
                      top: h === 24 ? 'calc(100% - 1px)' : `${(h * 60 / 1440) * 100}%`,
                      left: 0,
                      right: 0,
                      borderTop: isBoundary
                        ? '1px solid var(--border-strong)'
                        : '1px dashed var(--border-subtle)',
                      zIndex: isBoundary ? 2 : 0
                    }}
                  />
                );
              })}
            </div>

            {/* Day columns */}
            <div style={{ display: 'flex', flex: 1 }}>
              {weekDates.map((date, index) => {
                const dayBlocks = getBlocksForDate(processedBlocks, date);
                const positioned = getPositionedBlocks(dayBlocks);
                const isToday = date.toDateString() === new Date().toDateString();

                return (
                  <div
                    key={date.toISOString()}
                    style={{
                      flex: 1,
                      height: '100%',
                      position: 'relative',
                      borderRight: index < 6 ? '1px solid var(--border-subtle)' : 'none',
                      backgroundColor: isToday ? 'rgba(37, 99, 235, 0.02)' : 'transparent'
                    }}
                  >
                    {/* Top boundary ticks (0:00) */}
                    <div style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '4px',
                      pointerEvents: 'none',
                      borderLeft: '1.5px solid var(--border-strong)',
                      borderRight: index < 6 ? '1.5px solid var(--border-strong)' : 'none',
                      zIndex: 3
                    }} />

                    {/* Bottom boundary ticks (24:00) — 往內收 1px 避免 sub-pixel 捨入被 overflow:hidden 截掉 */}
                    <div style={{
                      position: 'absolute',
                      bottom: '1px',
                      left: 0,
                      width: '100%',
                      height: '4px',
                      pointerEvents: 'none',
                      borderLeft: '1.5px solid var(--border-strong)',
                      borderRight: index < 6 ? '1.5px solid var(--border-strong)' : 'none',
                      zIndex: 3
                    }} />
                    {positioned.map(({ block: segment, top, height, left, width, laneIndex, totalLanes }) => {
                      const block = blocks.find((b) => b.id === segment.id) ?? segment;
                      const resource = resourceMap.get(block.resourceId);
                      const isLocked = block.locked;
                      const isConflict = block.conflict;
                      // 用 segment 時長（當天裁切後）而非原始 block 時長，確保 setup stripe 比例正確
                      const blockDuration = Math.max(30,
                        (new Date(segment.endAt).getTime() - new Date(segment.startAt).getTime()) / 60000
                      );

                      const typeKey = VALID_BLOCK_TYPES.has(block.type.toLowerCase()) ? block.type.toLowerCase() : 'custom';
                      const isProductionBlock = typeKey === 'production';
                      // 生產工單顯示工單號碼（比名稱好辨識、不會重複）；非生產區塊（保養/停機等）維持顯示名稱（比 ID 好辨識）
                      const displayTitle = isProductionBlock ? block.id : block.title;
                      const bomName = block.subtitle?.split(' | ')[0]?.trim();
                      const bomId = (block.metadata as any)?.bomId as string | undefined;
                      const qty = (block.metadata as any)?.qty as number | undefined;

                      const leftBorderColor = isConflict
                        ? 'var(--color-danger)'
                        : (isProductionBlock && resource?.color
                            ? resource.color
                            : `var(--block-${typeKey}-text)`);

                      // setup stripe 只在工單的第一個 segment（startAt 與原始 block 同天）顯示
                      const isFirstSegment = new Date(segment.startAt).toDateString() === new Date(block.startAt).toDateString();
                      const isLastSegment = new Date(segment.endAt).toDateString() === new Date(block.endAt).toDateString();
                      const setupMinutes = isFirstSegment && block.setupPosition === 'start' && block.setupMinutes
                        ? block.setupMinutes : 0;
                      const contentDuration = blockDuration - setupMinutes;
                      const showTitle = contentDuration >= 55;
                      const showSubtitle = contentDuration >= 100;

                      const blockLeft  = laneIndex === 0 ? '3px' : 0;
                      const blockRight = laneIndex === totalLanes - 1 ? '3px' : 0;

                      const isHovered = hoveredBlockId === block.id;

                      // Make multi-day blocks look continuous (remove rounded corners on continued edges, add dashed border at break)
                      const borderRadius = isFirstSegment && isLastSegment
                        ? 'var(--radius-md)'
                        : isFirstSegment
                           ? 'var(--radius-md) var(--radius-md) 0 0'
                           : isLastSegment
                             ? '0 0 var(--radius-md) var(--radius-md)'
                             : '0';

                      // Continuous border design: no borders on the day-break edges, even on hover
                      // 非生產類型 (保養/停機等) 的 hover 外框較細，避免搶過生產工單的視覺權重
                      const hoverBorderWidth = typeKey === 'production' ? '3px' : '1.5px';
                      const borderTop = isFirstSegment
                        ? `${isHovered ? hoverBorderWidth : '3px'} solid ${isHovered ? leftBorderColor : 'var(--border-subtle)'}`
                        : 'none';
                      const borderBottom = isLastSegment
                        ? `${isHovered ? hoverBorderWidth : '3px'} solid ${isHovered ? leftBorderColor : 'var(--border-subtle)'}`
                        : 'none';
                      const borderRight = `${isHovered ? hoverBorderWidth : '3px'} solid ${isHovered ? leftBorderColor : 'var(--border-subtle)'}`;
                      const borderLeft = `${isHovered ? hoverBorderWidth : '3px'} solid ${isHovered ? leftBorderColor : 'var(--border-subtle)'}`;

                      return (
                        <ViewTransition key={`${segment.id}-${segment.startAt}`} default="cal-block-resize" enter="cal-block-in" exit="cal-block-out">
                          {/* Outer wrapper allows icons to overflow upward beyond the block's top edge */}
                          <div style={{
                            position: 'absolute',
                            top: `${top}%`,
                            height: `${height}%`,
                            left: `${left}%`,
                            width: `${width}%`,
                            overflow: 'visible',
                            zIndex: isHovered ? 10 : 1,
                          }}>
                            <button
                              type="button"
                              onClick={() => onBlockClick(block)}
                              onMouseEnter={() => setHoveredBlockId(block.id)}
                              onMouseLeave={() => setHoveredBlockId(null)}
                              style={{
                                position: 'absolute',
                                top: 0,
                                right: blockRight,
                                bottom: 0,
                                left: blockLeft,
                                background: isProductionBlock && resource?.color
                                  ? (isHovered ? `${resource.color}4D` : `${resource.color}33`)
                                  : `var(--block-${typeKey}-bg)`,
                                border: 'none',
                                borderTop,
                                borderBottom,
                                borderRight,
                                borderLeft,
                                borderRadius,
                                padding: 0,
                                cursor: 'pointer',
                                textAlign: 'left',
                                boxShadow: isHovered ? 'var(--shadow-md)' : 'var(--shadow-sm)',
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden',
                                transform: 'none',
                                transition: 'box-shadow var(--transition-fast), background var(--transition-fast), border-color var(--transition-fast)'
                              }}
                            >
                              {/* Setup time zone — occupies its share, pushes content below */}
                              {setupMinutes > 0 && (
                                <div style={{
                                  height: `${(setupMinutes / blockDuration) * 100}%`,
                                  flexShrink: 0,
                                  background: 'repeating-linear-gradient(45deg, rgba(148, 163, 184, 0.1), rgba(148, 163, 184, 0.1) 5px, transparent 5px, transparent 10px)',
                                  borderBottom: '1px dashed var(--border-strong)',
                                }} />
                              )}

                              {/* Text content - Only show on the first day segment */}
                              {isFirstSegment && (
                                <div style={{
                                  flex: 1,
                                  padding: '5px 6px 5px 8px',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '1px',
                                  overflow: 'hidden',
                                  minHeight: 0,
                                }}>
                                  {showTitle && (
                                    <div style={{
                                      fontSize: '0.75rem',
                                      fontWeight: 600,
                                      color: 'var(--text-primary)',
                                      fontFamily: isProductionBlock ? 'var(--font-mono)' : undefined,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                      lineHeight: 1.2,
                                      flexShrink: 0,
                                    }}>
                                      {displayTitle}
                                    </div>
                                  )}

                                  {showSubtitle && isProductionBlock && (
                                    <>
                                      {bomName && (
                                        <div style={{ fontSize: '0.6875rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.2, flexShrink: 0 }}>
                                          {bomName}
                                        </div>
                                      )}
                                      {bomId && (
                                        <div style={{ fontSize: '0.6875rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.2, flexShrink: 0 }}>
                                          {bomId}
                                        </div>
                                      )}
                                      {qty !== undefined && (
                                        <div style={{ fontSize: '0.6875rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.2, flexShrink: 0 }}>
                                          {qty} pcs
                                        </div>
                                      )}
                                    </>
                                  )}

                                  {showSubtitle && !isProductionBlock && block.subtitle && block.subtitle.split(' | ').map((part, i) => (
                                    <div key={i} style={{
                                      fontSize: '0.6875rem',
                                      color: 'var(--text-secondary)',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                      lineHeight: 1.2,
                                      flexShrink: 0,
                                    }}>
                                      {part}
                                    </div>
                                  ))}

                                  {/* 警示 Icon：跟著內容排列，寬度不夠時自動換行 */}
                                  {(isConflict || !!block.warningIcons?.length) && (
                                    <div style={{
                                      display: 'flex',
                                      flexWrap: 'wrap',
                                      gap: '3px',
                                      alignItems: 'center',
                                      marginTop: '2px',
                                      flexShrink: 0,
                                    }}>
                                      {isConflict && (
                                        <span
                                          className="material-icons"
                                          title="排程衝突"
                                          style={{ fontSize: '14px', color: 'var(--color-danger)', lineHeight: 1, flexShrink: 0, userSelect: 'none' }}
                                        >
                                          warning
                                        </span>
                                      )}
                                      {block.warningIcons?.map((warn, i) => (
                                        <WarningIcon key={i} warn={warn} size={14} />
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </button>
                            {/* Right icon: lock only */}
                            {isFirstSegment && isLocked && (
                              <span
                                className="material-icons"
                                title={`已鎖定: ${block.lockReason ?? ''}`}
                                style={{
                                  position: 'absolute',
                                  top: '-8px',
                                  right: '4px',
                                  fontSize: '16px',
                                  color: 'var(--text-muted)',
                                  lineHeight: 1,
                                  flexShrink: 0,
                                  userSelect: 'none',
                                  pointerEvents: 'none',
                                  zIndex: 2,
                                }}
                              >
                                lock
                              </span>
                            )}
                          </div>
                        </ViewTransition>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
