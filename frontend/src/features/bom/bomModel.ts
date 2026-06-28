import { apiClient } from '@/api/client';
import type { BomDto, MaterialDto } from './types';
import { mockBoms, mockMaterials } from './mockData';

export const bomModel = {
  async getBoms(): Promise<BomDto[]> {
    try {
      return await apiClient.get<BomDto[]>('/bom');
    } catch {
      return mockBoms;
    }
  },

  async getMaterials(): Promise<MaterialDto[]> {
    try {
      return await apiClient.get<MaterialDto[]>('/materials');
    } catch {
      return mockMaterials;
    }
  },

  async deleteBom(bomId: string): Promise<void> {
    await apiClient.delete<void>(`/bom/${bomId}`);
  },

  async deleteMaterial(materialId: string): Promise<void> {
    await apiClient.delete<void>(`/materials/${materialId}`);
  },
};
