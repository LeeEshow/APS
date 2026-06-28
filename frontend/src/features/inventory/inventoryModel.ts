import { apiClient } from '@/api/client';
import type { ExpectedReceiptDto, InventorySnapshotDto, ReceiptFormValues } from './types';
import { mockReceipts, mockSnapshots } from './mockData';

export const inventoryModel = {
  async getSnapshots(): Promise<InventorySnapshotDto[]> {
    try {
      return await apiClient.get<InventorySnapshotDto[]>('/inventory');
    } catch {
      return mockSnapshots;
    }
  },

  async getReceipts(): Promise<ExpectedReceiptDto[]> {
    try {
      return await apiClient.get<ExpectedReceiptDto[]>('/inventory/receipts');
    } catch {
      return mockReceipts;
    }
  },

  async createReceipt(values: ReceiptFormValues): Promise<ExpectedReceiptDto> {
    return apiClient.post<ExpectedReceiptDto>('/inventory/receipts', {
      materialId: values.materialId,
      qty: values.qty,
      expectedArrivalAt: values.expectedArrivalAt + 'T00:00:00.000Z',
      sourceType: values.sourceType,
      sourceRefId: values.sourceRefId || undefined,
    });
  },

  async updateReceipt(id: number, values: ReceiptFormValues): Promise<ExpectedReceiptDto> {
    return apiClient.put<ExpectedReceiptDto>(`/inventory/receipts/${id}`, {
      qty: values.qty,
      expectedArrivalAt: values.expectedArrivalAt + 'T00:00:00.000Z',
      sourceType: values.sourceType,
      sourceRefId: values.sourceRefId || undefined,
    });
  },

  async cancelReceipt(id: number): Promise<ExpectedReceiptDto> {
    return apiClient.put<ExpectedReceiptDto>(`/inventory/receipts/${id}`, { status: 'CANCELLED' });
  },
};
