import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { scheduleModel } from './scheduleModel';
import { apiClient } from '@/api/client';
import type { JobStatusDto } from './scheduleModel';
import type { CalendarResource, CalendarBlock } from '@/types/calendar';
import type { ScheduleResult, ScheduleAlert } from './types';
import { mockResources } from './mockData';

const getWeekRange = (date: Date) => {
  const current = new Date(date);
  const day = current.getDay();
  const distanceToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(current.setDate(current.getDate() + distanceToMonday));
  monday.setHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  return { weekStart: monday, weekEnd: sunday };
};

// 取本地日期字串 (YYYY-MM-DD)，避免 toISOString() 在非 UTC 時區取到前一天
const toLocalDateStr = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export interface RunSchedulerSettings {
  qualityLevel: 'Fast' | 'Standard' | 'Deep';
  safetyStockPolicy: 'ReplenishIfCapacity' | 'AlwaysReplenish' | 'Skip';
  startDateTime?: string; // ISO-8601 可選精確起始時間，e.g. '2026-06-29T08:00:00'
}

export interface SchedulerJobState {
  jobId: string;
  status: JobStatusDto['status'];
  progressPct: number;
  currentPhase: string;
  error?: string;
}

export const useScheduleViewModel = () => {
  const [planId, setPlanId] = useLocalStorage<string>('scheduling:activePlanId', '');
  const [planStatus, setPlanStatus] = useState<string | null>(null);

  // 週曆顯示週別 — 以 ISO 日期字串持久化，恢復時轉回 Date
  const [activeDateStr, setActiveDateStr] = useLocalStorage<string>(
    'scheduling:activeDate',
    new Date().toISOString().slice(0, 10)
  );
  const activeDate = useMemo(() => {
    const d = new Date(activeDateStr);
    return isNaN(d.getTime()) ? new Date() : d;
  }, [activeDateStr]);
  const setActiveDate = useCallback((updater: Date | ((prev: Date) => Date)) => {
    setActiveDateStr(prev => {
      const prevDate = new Date(prev);
      const next = typeof updater === 'function' ? updater(prevDate) : updater;
      return next.toISOString().slice(0, 10);
    });
  }, [setActiveDateStr]);
  const [resources, setResources] = useState<CalendarResource[]>([]);
  const [selectedResourceIds, setSelectedResourceIds] = useLocalStorage<string[]>('scheduling:selectedResourceIds', []);
  const [calendarBlocks, setCalendarBlocks] = useState<CalendarBlock[]>([]);
  const [scheduleResult, setScheduleResult] = useState<ScheduleResult | null>(null);

  const [executionLog, setExecutionLog] = useState<any[] | null>(null);
  const [plansList, setPlansList] = useState<any[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Run confirm modal + job progress
  const [runConfirmOpen, setRunConfirmOpen] = useState(false);
  const [schedulerJob, setSchedulerJob] = useState<SchedulerJobState | null>(null);

  // Clear schedule confirm modal
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);

  // Delete plan confirm modal
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { weekStart, weekEnd } = useMemo(() => getWeekRange(activeDate), [activeDate]);

  // 產能利用率：前端推算（§11.1）
  const computedUtilizationPct = useMemo(() => {
    const selected = resources.filter((r) => selectedResourceIds.includes(r.id));
    if (selected.length === 0) return null;
    const totalAvailableMin = selected.reduce((sum, r) => sum + (r.dailyAvailableHours ?? 8) * 7 * 60, 0);
    if (totalAvailableMin === 0) return null;
    const totalProductionMin = calendarBlocks
      .filter((b) => b.type === 'production' && selectedResourceIds.includes(b.resourceId))
      .reduce((sum, b) => sum + (new Date(b.endAt).getTime() - new Date(b.startAt).getTime()) / 60000, 0);
    return Math.round((totalProductionMin / totalAvailableMin) * 1000) / 10;
  }, [calendarBlocks, resources, selectedResourceIds]);

  // 警示清單：從 calendarBlocks 推導（§11.2）
  const derivedAlerts = useMemo((): ScheduleAlert[] => {
    const seen = new Set<string>();
    const alerts: ScheduleAlert[] = [];
    const add = (a: ScheduleAlert) => {
      if (!seen.has(a.message)) { seen.add(a.message); alerts.push(a); }
    };
    calendarBlocks.forEach((b) => {
      if (!selectedResourceIds.includes(b.resourceId)) return;
      if (b.conflict && b.conflictMessages?.length) {
        b.conflictMessages.forEach((msg) => add({ level: 'red', type: 'conflict', woId: b.id, message: msg }));
      }
      b.warningIcons?.forEach((w) => {
        const level = w.severity === 'danger' ? 'red' : w.severity === 'warning' ? 'yellow' : 'blue';
        add({ level, type: w.type, woId: b.id, message: `${b.title}：${w.label}` });
      });
    });
    return alerts;
  }, [calendarBlocks, selectedResourceIds]);

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  useEffect(() => () => { stopPolling(); }, [stopPolling]);

  // Load Resources
  const loadResources = useCallback(async () => {
    try {
      const data = await scheduleModel.getResources();
      setResources(data);
      setSelectedResourceIds((prev) => prev.length === 0 ? data.map((r) => r.id) : prev);
    } catch {
      setResources(mockResources);
      setSelectedResourceIds((prev) => prev.length === 0 ? mockResources.map((r) => r.id) : prev);
    }
  }, []);

  // Load plans list
  const loadPlansList = useCallback(async () => {
    try {
      const plans = await apiClient.get<any[]>('/schedule/plans');
      setPlansList(plans);
      return plans;
    } catch {
      return [];
    }
  }, []);

  // Load latest plan from backend and update planId
  const loadLatestPlan = useCallback(async () => {
    await loadPlansList();
    const latest = await scheduleModel.getLatestPlan();
    if (latest?.planId) {
      setPlanId((current: string) => {
        if (current) return current;
        return latest.planId;
      });
    }
  }, [loadPlansList]);

  // Keep planStatus in sync with active planId
  useEffect(() => {
    const activePlan = plansList.find(p => p.planId === planId);
    if (activePlan) {
      setPlanStatus(activePlan.status);
    } else {
      setPlanStatus(null);
    }
  }, [planId, plansList]);

  // Load Calendar Blocks
  const loadCalendarBlocks = useCallback(async () => {
    if (!planId) {
      setCalendarBlocks([]);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const data = await scheduleModel.getCalendarBlocks(planId, {
        weekStart: toLocalDateStr(weekStart),
        weekEnd: toLocalDateStr(weekEnd),
      });
      setCalendarBlocks(data);
    } catch {
      setCalendarBlocks([]);
    } finally {
      setIsLoading(false);
    }
  }, [planId, weekStart, weekEnd]);

  // Load Quality Report
  const loadScheduleResult = useCallback(async () => {
    if (!planId) {
      setScheduleResult(null);
      setExecutionLog(null);
      return;
    }
    const result = await scheduleModel.getPlanResult(planId);
    setScheduleResult(result);
    setExecutionLog(result?.executionLog ?? null);
  }, [planId]);

  // Init
  useEffect(() => {
    loadResources();
    loadLatestPlan();
  }, [loadResources, loadLatestPlan]);

  useEffect(() => {
    loadCalendarBlocks();
  }, [loadCalendarBlocks]);

  useEffect(() => {
    loadScheduleResult();
    loadPlansList();
  }, [loadScheduleResult, loadPlansList]);

  // Actions — Navigation
  const handlePreviousWeek = useCallback(() => {
    setActiveDate((prev) => { const d = new Date(prev); d.setDate(d.getDate() - 7); return d; });
  }, []);

  const handleNextWeek = useCallback(() => {
    setActiveDate((prev) => { const d = new Date(prev); d.setDate(d.getDate() + 7); return d; });
  }, []);

  const handleToday = useCallback(() => { setActiveDate(new Date()); }, []);

  // Actions — Block Lock (dispatches to WO locks or manual-block PUT based on source)
  const handleToggleBlockLock = useCallback(async (blockId: string, locked: boolean, reason?: string) => {
    const block = calendarBlocks.find((b) => b.id === blockId);
    try {
      if (block?.source === 'manual') {
        await scheduleModel.updateManualBlock(planId, blockId, { locked, lockReason: reason });
      } else {
        await scheduleModel.toggleWorkOrderLock(planId, blockId, locked, reason);
      }
      await loadCalendarBlocks();
    } catch {
      // Optimistic fallback when backend unreachable
      setCalendarBlocks((prev) =>
        prev.map((b) =>
          b.id === blockId
            ? { ...b, locked, lockReason: reason }
            : b
        )
      );
    }
  }, [planId, calendarBlocks, loadCalendarBlocks]);

  // Actions — Scheduler Run Confirm
  const openRunConfirm = useCallback(() => setRunConfirmOpen(true), []);
  const closeRunConfirm = useCallback(() => {
    if (!isScheduling) setRunConfirmOpen(false);
  }, [isScheduling]);

  const confirmRunScheduler = useCallback(async (settings: RunSchedulerSettings) => {
    setIsScheduling(true);
    setSchedulerJob({ jobId: '', status: 'QUEUED', progressPct: 0, currentPhase: '提交中…' });

    // Capture current values before async ops (avoid stale closure in interval)
    const wStart = toLocalDateStr(weekStart);
    const wEnd = toLocalDateStr(weekEnd);
    const lineIds = [...selectedResourceIds];

    try {
      const { jobId } = await scheduleModel.runScheduler({
        startDate: wStart,
        endDate: wEnd,
        lineIds,
        qualityLevel: settings.qualityLevel,
        safetyStockPolicy: settings.safetyStockPolicy,
        startDateTime: settings.startDateTime || undefined,
        planId: planId || undefined,
      });

      setSchedulerJob({ jobId, status: 'RUNNING', progressPct: 0, currentPhase: '前處理' });

      pollIntervalRef.current = setInterval(async () => {
        try {
          const s = await scheduleModel.getJobStatus(jobId);
          setSchedulerJob({ jobId: s.jobId, status: s.status, progressPct: s.progressPct, currentPhase: s.currentPhase, error: s.error });

          if (s.status === 'COMPLETED') {
            stopPolling();
            const newPlanId = s.planId ?? planId;
            setPlanId(newPlanId);
            setPlanStatus('DRAFT');
            // 先把進度條推到 100% 讓使用者看到，1.5s 後再關閉 modal
            setSchedulerJob({ jobId, status: 'COMPLETED', progressPct: 100, currentPhase: '排程完成！' });
            try {
              await loadPlansList(); // 重新載入排程清單
              const [blocks, result] = await Promise.all([
                scheduleModel.getCalendarBlocks(newPlanId, { weekStart: wStart, weekEnd: wEnd }),
                scheduleModel.getPlanResult(newPlanId),
              ]);
              setCalendarBlocks(blocks);
              setScheduleResult(result);
            } catch {}
            setTimeout(() => {
              setIsScheduling(false);
              setRunConfirmOpen(false);
              setSchedulerJob(null);
            }, 1500);

          } else if (s.status === 'FAILED') {
            stopPolling();
            setIsScheduling(false);
          }
        } catch {
          stopPolling();
          setIsScheduling(false);
          setSchedulerJob((prev) => prev ? { ...prev, status: 'FAILED', error: '連線失敗，請重試' } : null);
        }
      }, 800);

    } catch (err: any) {
      setIsScheduling(false);
      setSchedulerJob({ jobId: '', status: 'FAILED', progressPct: 0, currentPhase: '失敗', error: err?.message || '排程啟動失敗' });
    }
  }, [planId, weekStart, weekEnd, selectedResourceIds, stopPolling]);

  // Actions — Clear Schedule (removes scheduler-generated PRODUCTION work orders from a DRAFT plan)
  const openClearConfirm = useCallback(() => { setClearError(null); setClearConfirmOpen(true); }, []);
  const closeClearConfirm = useCallback(() => {
    if (!isClearing) setClearConfirmOpen(false);
  }, [isClearing]);

  const confirmClearSchedule = useCallback(async () => {
    setIsClearing(true);
    setClearError(null);
    try {
      await scheduleModel.clearSchedule(planId);
      await loadCalendarBlocks();
      setClearConfirmOpen(false);
    } catch (err: any) {
      setClearError(err?.message || '清除排程失敗');
    } finally {
      setIsClearing(false);
    }
  }, [planId, loadCalendarBlocks]);

  // Actions — Delete Plan (removes the entire plan version)
  const openDeleteConfirm = useCallback(() => { setDeleteError(null); setDeleteConfirmOpen(true); }, []);
  const closeDeleteConfirm = useCallback(() => {
    if (!isDeleting) setDeleteConfirmOpen(false);
  }, [isDeleting]);

  const confirmDeletePlan = useCallback(async () => {
    if (!planId) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await scheduleModel.deletePlan(planId);
      setDeleteConfirmOpen(false);
      const list = await loadPlansList();
      if (list && list.length > 0) {
        setPlanId(list[0].planId);
      } else {
        setPlanId('');
      }
    } catch (err: any) {
      setDeleteError(err?.message || '刪除計畫版本失敗');
    } finally {
      setIsDeleting(false);
    }
  }, [planId, loadPlansList, setPlanId]);

  // Actions — Update Manual Block
  const handleUpdateManualBlock = useCallback(async (blockId: string, values: any) => {
    const startAt = `${values.date}T${values.startTime}:00`;
    const endAt = values.endTime ? `${values.date}T${values.endTime}:00` : startAt;
    try {
      await scheduleModel.updateManualBlock(planId, blockId, {
        startAt,
        endAt,
        title: values.title,
        note: values.note,
        locked: values.locked,
        lockReason: values.locked ? (values.lockReason || 'Manual Lock') : undefined,
      });
      await loadCalendarBlocks();
    } catch {
      setCalendarBlocks((prev) =>
        prev.map((b) =>
          b.id === blockId
            ? { ...b, startAt, endAt, title: values.title, locked: values.locked, lockReason: values.locked ? values.lockReason : undefined }
            : b
        )
      );
    }
  }, [planId, loadCalendarBlocks]);

  // Actions — Delete Manual Block
  const handleDeleteManualBlock = useCallback(async (blockId: string) => {
    try {
      await scheduleModel.deleteManualBlock(planId, blockId);
      await loadCalendarBlocks();
    } catch {
      // Optimistic removal on failure
      setCalendarBlocks((prev) => prev.filter((b) => b.id !== blockId));
    }
  }, [planId, loadCalendarBlocks]);

  // Actions — Manual Block
  const handleCreateManualBlock = useCallback(async (values: any) => {
    const startAt = `${values.date}T${values.startTime}:00`;
    const endAt = values.endTime ? `${values.date}T${values.endTime}:00` : startAt;

    const apiPayload = {
      lineId: values.resourceId,
      type: values.type,
      startAt,
      endAt,
      bomId: values.bomId,
      qty: values.quantity,
      title: values.title,
      note: values.note,
      locked: values.locked,
      lockReason: values.lockReason,
    };

    try {
      await scheduleModel.createManualBlock(planId, apiPayload);
      await loadCalendarBlocks();
    } catch {
      // Offline: add locally
      const newBlock: CalendarBlock = {
        id: `MANUAL-${Math.random().toString(36).substring(2, 9)}`,
        resourceId: values.resourceId,
        startAt, endAt,
        type: values.type,
        title: values.title,
        subtitle: values.type === 'production' ? `手動生產: ${values.bomId} | ${values.quantity} pcs` : values.note,
        locked: values.locked,
        lockReason: values.lockReason,
        source: 'manual',
        conflict: false,
      };
      setCalendarBlocks((prev) => [...prev, newBlock]);
    }
  }, [planId, loadCalendarBlocks]);

  // 新建排程計畫版本
  const handleCreatePlan = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const newPlan = await scheduleModel.createPlan();
      setPlanId(newPlan.planId);
      setPlanStatus('DRAFT');
      await loadPlansList();
      // 重新載入行事曆（此時週曆上無新計畫的自動排程工單，但會載入複製過去的非生產 Block）
      const blocks = await scheduleModel.getCalendarBlocks(newPlan.planId, {
        weekStart: toLocalDateStr(weekStart),
        weekEnd: toLocalDateStr(weekEnd),
      });
      setCalendarBlocks(blocks);
      setScheduleResult(null);
      setExecutionLog(null);
    } catch (err: any) {
      setError(err?.message || '新建計畫版本失敗');
    } finally {
      setIsLoading(false);
    }
  }, [loadPlansList, weekStart, weekEnd]);

  const hasProductionBlocks = useMemo(() => {
    return calendarBlocks.some((b) => b.type === 'production' && selectedResourceIds.includes(b.resourceId));
  }, [calendarBlocks, selectedResourceIds]);

  return {
    planId, setPlanId, planStatus,
    activeDate, setActiveDate,
    weekStart, weekEnd,

    resources,
    selectedResourceIds, setSelectedResourceIds,

    calendarBlocks,
    isLoading, isScheduling, error,

    qualityReport: (scheduleResult?.qualityReport && hasProductionBlocks)
      ? { ...scheduleResult.qualityReport, utilizationPct: computedUtilizationPct ?? scheduleResult.qualityReport.utilizationPct }
      : null,
    alerts: hasProductionBlocks ? derivedAlerts : [],
    utilizations: hasProductionBlocks ? (scheduleResult?.utilizations ?? []) : [],

    // Run scheduler
    runConfirmOpen, openRunConfirm, closeRunConfirm,
    schedulerJob, confirmRunScheduler,

    // Clear schedule
    clearConfirmOpen, openClearConfirm, closeClearConfirm,
    isClearing, clearError, confirmClearSchedule,

    // Delete plan
    deleteConfirmOpen, openDeleteConfirm, closeDeleteConfirm,
    isDeleting, deleteError, confirmDeletePlan,

    executionLog,
    plansList,
    loadPlansList,

    // Actions
    createPlan: handleCreatePlan,
    goToPreviousWeek: handlePreviousWeek,
    goToNextWeek: handleNextWeek,
    goToToday: handleToday,
    toggleBlockLock: handleToggleBlockLock,
    createManualBlock: handleCreateManualBlock,
    updateManualBlock: handleUpdateManualBlock,
    deleteManualBlock: handleDeleteManualBlock,
    reload: loadCalendarBlocks,
  };
};
