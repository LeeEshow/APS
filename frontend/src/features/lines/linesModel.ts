import { apiClient } from '@/api/client';
import { linesMapper } from './linesMapper';
import type { ProductionLine, LineFormValues, MaintenanceFormValues } from './types';
import { mockLines } from './mockData';

export const linesModel = {
  async getLines(showInactive = false): Promise<ProductionLine[]> {
    try {
      const url = showInactive ? '/lines?showInactive=true' : '/lines';
      const dtos = await apiClient.get<any[]>(url);
      return dtos.map((dto) => linesMapper.toProductionLine(dto));
    } catch {
      return showInactive ? mockLines : mockLines.filter((l) => l.isActive);
    }
  },

  async getLine(lineId: string): Promise<ProductionLine> {
    try {
      const dto = await apiClient.get<any>(`/lines/${lineId}`);
      return linesMapper.toProductionLine(dto);
    } catch {
      const mock = mockLines.find((l) => l.lineId === lineId);
      if (!mock) throw new Error(`Line ${lineId} not found`);
      return { ...mock };
    }
  },

  async createLine(values: LineFormValues): Promise<ProductionLine> {
    const dto = await apiClient.post<any>('/lines', values);
    return linesMapper.toProductionLine(dto);
  },

  async updateLine(lineId: string, values: Partial<LineFormValues>): Promise<ProductionLine> {
    const dto = await apiClient.put<any>(`/lines/${lineId}`, values);
    return linesMapper.toProductionLine(dto);
  },

  async deleteLine(lineId: string): Promise<void> {
    await apiClient.delete<void>(`/lines/${lineId}`);
  },

  async reactivateLine(lineId: string): Promise<ProductionLine> {
    const dto = await apiClient.put<any>(`/lines/${lineId}`, { isActive: true });
    return linesMapper.toProductionLine(dto);
  },

  async deleteLinePermanent(lineId: string): Promise<{ deleted: boolean; hasHistoricalData: boolean }> {
    return apiClient.delete<{ deleted: boolean; hasHistoricalData: boolean }>(`/lines/${lineId}/permanent`);
  },

  async createMaintenance(lineId: string, values: MaintenanceFormValues): Promise<void> {
    await apiClient.post<void>(`/lines/${lineId}/maintenance`, {
      ...values,
      startTime: `${values.startTime}:00`,
      expiryDate: values.expiryDate || undefined,
      dayOfWeek: values.maintenanceType === 'PERIODIC' && values.recurrence === 'WEEKLY'
        ? values.dayOfWeek : undefined,
    });
  },

  async updateMaintenance(lineId: string, maintenanceId: string, values: MaintenanceFormValues): Promise<void> {
    await apiClient.put<void>(`/lines/${lineId}/maintenance/${maintenanceId}`, {
      ...values,
      startTime: `${values.startTime}:00`,
      expiryDate: values.expiryDate || undefined,
      dayOfWeek: values.maintenanceType === 'PERIODIC' && values.recurrence === 'WEEKLY'
        ? values.dayOfWeek : undefined,
    });
  },

  async deleteMaintenance(lineId: string, maintenanceId: string): Promise<void> {
    await apiClient.delete<void>(`/lines/${lineId}/maintenance/${maintenanceId}`);
  },
};
