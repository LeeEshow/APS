import { apiClient } from '@/api/client';
import type { ImportType, ValidateResponse } from './types';

export const importModel = {
  async validate(
    importType: ImportType,
    rows: Record<string, unknown>[],
    fileName?: string,
  ): Promise<ValidateResponse> {
    return apiClient.post('/imports/validate', { importType, fileName, rows });
  },

  async confirm(batchId: string): Promise<{ imported: number }> {
    return apiClient.post(`/imports/${batchId}/confirm`);
  },

  async cancel(batchId: string): Promise<void> {
    await apiClient.delete(`/imports/${batchId}`);
  },
};
