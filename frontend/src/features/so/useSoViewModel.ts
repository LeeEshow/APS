import { useCallback, useEffect, useMemo, useState } from 'react';
import { soModel } from './soModel';
import type { SoDto, SoCreateFormValues } from './types';

const BLANK_FORM: SoCreateFormValues = {
  soId: '',
  customerId: '',
  customerName: '',
  soDate: '',
  bomId: '',
  requiredQty: 0,
  requiredShipDate: '',
};

export function useSoViewModel() {
  const [sos, setSos] = useState<SoDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedSoIds, setExpandedSoIds] = useState<Set<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [formValues, setFormValues] = useState<SoCreateFormValues>(BLANK_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setSos(await soModel.getSos());
    } catch {
      setError('載入資料失敗，請重試');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const filteredSos = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return sos;
    return sos.filter(
      (so) =>
        so.soId.toLowerCase().includes(q) ||
        so.customerName.toLowerCase().includes(q) ||
        so.lines.some(
          (li) => li.bomId.toLowerCase().includes(q) || (li.bomName ?? '').toLowerCase().includes(q),
        ),
    );
  }, [sos, search]);

  const toggleExpand = useCallback((soId: string) => {
    setExpandedSoIds((prev) => {
      const next = new Set(prev);
      if (next.has(soId)) next.delete(soId);
      else next.add(soId);
      return next;
    });
  }, []);

  const openAddModal = useCallback(() => {
    setFormValues(BLANK_FORM);
    setSubmitError(null);
    setAddModalOpen(true);
  }, []);

  const patchForm = useCallback((patch: Partial<SoCreateFormValues>) => {
    setFormValues((prev) => ({ ...prev, ...patch }));
  }, []);

  const submitNewSo = useCallback(async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const created = await soModel.createSo(formValues);
      setSos((prev) => [created, ...prev]);
      setAddModalOpen(false);
    } catch {
      setSubmitError('新增訂單失敗，請重試');
    } finally {
      setIsSubmitting(false);
    }
  }, [formValues]);

  const onImportSuccess = useCallback((_imported: number) => {
    setImportOpen(false);
    loadData();
  }, [loadData]);

  return {
    sos: filteredSos,
    isLoading,
    error,
    search, setSearch,
    expandedSoIds, toggleExpand,
    importOpen, setImportOpen,
    addModalOpen, openAddModal, closeAddModal: () => setAddModalOpen(false),
    formValues, patchForm,
    isSubmitting, submitError,
    submitNewSo,
    onImportSuccess,
    reload: loadData,
  };
}
