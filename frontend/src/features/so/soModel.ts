import { apiClient } from '@/api/client';
import type { SoDto, SoCreateFormValues } from './types';
import { mockSos } from './mockData';

export const soModel = {
  async getSos(): Promise<SoDto[]> {
    try {
      return await apiClient.get<SoDto[]>('/so');
    } catch {
      return mockSos;
    }
  },

  async createSo(values: SoCreateFormValues): Promise<SoDto> {
    return apiClient.post<SoDto>('/so', {
      soId: values.soId,
      customerId: values.customerId,
      customerName: values.customerName,
      soDate: values.soDate,
      lines: [{
        lineNo: 1,
        bomId: values.bomId,
        requiredQty: values.requiredQty,
        requiredShipDate: values.requiredShipDate,
      }],
    });
  },
};
