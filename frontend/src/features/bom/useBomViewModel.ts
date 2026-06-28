import { useCallback, useEffect, useMemo, useState } from 'react';
import { bomModel } from './bomModel';
import type { BomDto, MaterialDto } from './types';

export type BomTab = 'material' | 'bom';
export type ImportTarget = 'MATERIAL' | 'BOM' | null;

export function useBomViewModel() {
  const [tab, setTab] = useState<BomTab>('material');
  const [materials, setMaterials] = useState<MaterialDto[]>([]);
  const [boms, setBoms] = useState<BomDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [materialSearch, setMaterialSearch] = useState('');
  const [bomSearch, setBomSearch] = useState('');
  const [expandedBomIds, setExpandedBomIds] = useState<Set<string>>(new Set());
  const [importTarget, setImportTarget] = useState<ImportTarget>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [mats, bs] = await Promise.all([bomModel.getMaterials(), bomModel.getBoms()]);
      setMaterials(mats);
      setBoms(bs);
    } catch {
      setError('載入資料失敗，請重試');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const filteredMaterials = useMemo(() => {
    const q = materialSearch.toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) => m.materialId.toLowerCase().includes(q) || m.materialName.toLowerCase().includes(q),
    );
  }, [materials, materialSearch]);

  const filteredBoms = useMemo(() => {
    const q = bomSearch.toLowerCase();
    if (!q) return boms;
    return boms.filter(
      (b) => b.bomId.toLowerCase().includes(q) || b.bomName.toLowerCase().includes(q),
    );
  }, [boms, bomSearch]);

  // material lookup map for component name resolution
  const materialMap = useMemo(
    () => new Map(materials.map((m) => [m.materialId, m])),
    [materials],
  );

  const toggleExpand = useCallback((bomId: string) => {
    setExpandedBomIds((prev) => {
      const next = new Set(prev);
      if (next.has(bomId)) next.delete(bomId);
      else next.add(bomId);
      return next;
    });
  }, []);

  const onImportSuccess = useCallback((_imported: number) => {
    setImportTarget(null);
    loadData();
  }, [loadData]);

  return {
    tab, setTab,
    materialSearch, setMaterialSearch,
    bomSearch, setBomSearch,
    materials: filteredMaterials,
    boms: filteredBoms,
    materialMap,
    isLoading,
    error,
    expandedBomIds,
    toggleExpand,
    importTarget,
    setImportTarget,
    onImportSuccess,
    reload: loadData,
  };
}
