import { apiClient } from '@/api/client';
import { scheduleMapper } from './scheduleMapper';
import type { CalendarBlockDto, ScheduleResultDto } from './scheduleMapper';
import type { CalendarBlock, CalendarResource } from '@/types/calendar';
import type { ScheduleResult } from './types';

export interface JobStatusDto {
  jobId: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  progressPct: number;
  currentPhase: string;
  planId?: string;
  error?: string;
}

export const scheduleModel = {
  /**
   * Fetches active resources (production lines) for the calendar.
   */
  async getResources(): Promise<CalendarResource[]> {
    const lines = await apiClient.get<any[]>('/lines');
    // Map lines to CalendarResources
    return lines.map((line) => ({
      id: line.lineId,
      label: line.lineName,
      color: line.displayColor || '#6366f1',
      dailyAvailableHours: line.dailyAvailableHours ?? 8,
      setupTimeMin: line.setupTimeMin ?? 30,
      flexibilityPct: line.flexibilityPct ?? 10,
    }));
  },

  /**
   * Fetches aggregated calendar blocks (Auto WorkOrders, Maintenance, Manual Blocks).
   */
  async getCalendarBlocks(
    planId: string,
    params: { weekStart: string; weekEnd: string; lineIds?: string[] }
  ): Promise<CalendarBlock[]> {
    const query = new URLSearchParams({
      weekStart: params.weekStart,
      weekEnd: params.weekEnd,
    });
    if (params.lineIds && params.lineIds.length > 0) {
      query.append('lineIds', params.lineIds.join(','));
    }

    const dtos = await apiClient.get<CalendarBlockDto[]>(
      `/schedule/plans/${planId}/calendar-blocks?${query.toString()}`
    );
    return dtos.map((dto) => scheduleMapper.toCalendarBlock(dto));
  },

  /**
   * Fetches the latest available schedule plan (most recently created).
   */
  async getLatestPlan(): Promise<{ planId: string; status: string; generatedAt: string } | null> {
    try {
      const plans = await apiClient.get<any[]>('/schedule/plans');
      return plans.length > 0 ? plans[0] : null;
    } catch {
      return null;
    }
  },

  /**
   * Fetches quality report for a specific plan. Alerts and utilizations are not
   * yet provided by the backend, so they default to empty arrays.
   */
  async getPlanResult(planId: string): Promise<(ScheduleResult & { executionLog?: any[] | null }) | null> {
    try {
      const dto = await apiClient.get<any>(`/schedule/plans/${planId}`);
      return {
        planId: dto.planId,
        jobId: dto.jobId,
        generatedAt: dto.generatedAt,
        strategyUsed: dto.strategyUsed,
        qualityReport: scheduleMapper.toQualityReport(dto.qualityReport),
        alerts: [],
        utilizations: [],
        executionLog: dto.executionLog,
      };
    } catch {
      return null;
    }
  },

  /**
   * Polls background job status.
   */
  async getJobStatus(jobId: string): Promise<JobStatusDto> {
    try {
      return await apiClient.get<JobStatusDto>(`/schedule/jobs/${jobId}/status`);
    } catch {
      // Mock fallback: simulate progress based on elapsed time encoded in jobId
      const startedAt = parseInt(jobId.replace('MOCK-', ''), 10);
      const elapsed = isNaN(startedAt) ? 99999 : Date.now() - startedAt;
      if (elapsed < 2000) return { jobId, status: 'RUNNING', progressPct: 20, currentPhase: '前處理' };
      if (elapsed < 4000) return { jobId, status: 'RUNNING', progressPct: 55, currentPhase: '求解中' };
      if (elapsed < 6000) return { jobId, status: 'RUNNING', progressPct: 85, currentPhase: '後處理' };
      return { jobId, status: 'COMPLETED', progressPct: 100, currentPhase: '完成', planId: 'PLAN-2026-001' };
    }
  },

  /**
   * @deprecated Use getPlanResult(planId) instead.
   */
  async getScheduleResult(jobId: string): Promise<ScheduleResult> {
    const dto = await apiClient.get<ScheduleResultDto>(`/schedule/${jobId}/result`);
    return scheduleMapper.toScheduleResult(dto);
  },

  /**
   * Submits a request to run the scheduling engine.
   */
  async runScheduler(requestData: {
    startDate: string;
    endDate: string;
    startDateTime?: string;  // ISO-8601 精確起始時間（可選），若省略則從 startDate 00:00 開始
    lineIds: string[];
    weights?: Record<string, number>;
    qualityLevel: 'Fast' | 'Standard' | 'Deep';
    safetyStockPolicy: 'ReplenishIfCapacity' | 'AlwaysReplenish' | 'Skip';
    planId?: string;
  }): Promise<{ jobId: string; status: string }> {
    try {
      return await apiClient.post<{ jobId: string; status: string }>('/schedule/run', requestData);
    } catch {
      return { jobId: `MOCK-${Date.now()}`, status: 'QUEUED' };
    }
  },

  /**
   * Creates a new empty schedule plan version draft.
   */
  async createPlan(): Promise<{ planId: string; version: number; status: string; generatedAt: string }> {
    return apiClient.post<{ planId: string; version: number; status: string; generatedAt: string }>('/schedule/plans');
  },

  /**
   * Confirms a schedule plan draft.
   */
  async confirmPlan(planId: string): Promise<void> {
    return apiClient.post<void>(`/schedule/plans/${planId}/confirm`);
  },

  async toggleWorkOrderLock(planId: string, woId: string, locked: boolean, reason?: string): Promise<void> {
    return apiClient.post<void>(`/schedule/plans/${planId}/locks`, {
      woId,
      locked,
      lockReason: reason !== undefined ? reason : null,
    });
  },

  /**
   * Updates a manual block, including lock state changes.
   */
  async updateManualBlock(
    planId: string,
    blockId: string,
    patch: { locked?: boolean; lockReason?: string; startAt?: string; endAt?: string; title?: string; note?: string }
  ): Promise<void> {
    return apiClient.put<void>(`/schedule/plans/${planId}/manual-blocks/${blockId}`, patch);
  },

  /**
   * Creates a manually inserted block on a plan.
   */
  async createManualBlock(planId: string, values: any): Promise<any> {
    return apiClient.post<any>(`/schedule/plans/${planId}/manual-blocks`, values);
  },

  /**
   * Deletes a manual block from a plan.
   */
  async deleteManualBlock(planId: string, blockId: string): Promise<void> {
    return apiClient.delete<void>(`/schedule/plans/${planId}/manual-blocks/${blockId}`);
  },

  /**
   * Clears all scheduler-generated PRODUCTION work orders from a DRAFT plan.
   * Manually created blocks (maintenance/downtime) are left untouched.
   * Throws an ApiError with status 409 if the plan is not in DRAFT status.
   */
  async clearSchedule(planId: string): Promise<{ planId: string; clearedCount: number }> {
    return apiClient.delete<{ planId: string; clearedCount: number }>(`/schedule/plans/${planId}/work-orders`);
  },

  /**
   * Deletes an entire schedule plan version (blocking if confirmed).
   */
  async deletePlan(planId: string): Promise<void> {
    return apiClient.delete<void>(`/schedule/plans/${planId}`);
  },
};
