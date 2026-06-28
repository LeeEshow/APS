import { useCallback, useEffect, useMemo, useState } from 'react';
import { inventoryModel } from './inventoryModel';
import type { ExpectedReceiptDto, InventorySnapshotDto, ReceiptFormValues } from './types';

export type InvTab = 'snapshot' | 'receipt';
export type ImportTarget = 'INVENTORY' | 'RECEIPT' | null;

const BLANK_FORM: ReceiptFormValues = {
  materialId: '',
  qty: 0,
  expectedArrivalAt: '',
  sourceType: 'PO',
  sourceRefId: '',
};

export function useInventoryViewModel() {
  const [tab, setTab] = useState<InvTab>('snapshot');
  const [snapshots, setSnapshots] = useState<InventorySnapshotDto[]>([]);
  const [receipts, setReceipts] = useState<ExpectedReceiptDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [importTarget, setImportTarget] = useState<ImportTarget>(null);

  // Receipt modal (shared for add & edit)
  const [receiptModal, setReceiptModal] = useState<{ open: boolean; editing: ExpectedReceiptDto | null }>({
    open: false,
    editing: null,
  });
  const [formValues, setFormValues] = useState<ReceiptFormValues>(BLANK_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Inline cancel confirmation
  const [cancelConfirmId, setCancelConfirmId] = useState<number | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [snaps, recs] = await Promise.all([
        inventoryModel.getSnapshots(),
        inventoryModel.getReceipts(),
      ]);
      setSnapshots(snaps);
      setReceipts(recs);
    } catch {
      setError('載入資料失敗，請重試');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const filteredSnapshots = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return snapshots;
    return snapshots.filter(
      (s) => s.materialId.toLowerCase().includes(q) || (s.materialName ?? '').toLowerCase().includes(q),
    );
  }, [snapshots, search]);

  const filteredReceipts = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return receipts;
    return receipts.filter(
      (r) =>
        r.materialId.toLowerCase().includes(q) ||
        (r.materialName ?? '').toLowerCase().includes(q) ||
        (r.sourceRefId ?? '').toLowerCase().includes(q),
    );
  }, [receipts, search]);

  const openAddModal = useCallback(() => {
    setFormValues(BLANK_FORM);
    setSubmitError(null);
    setReceiptModal({ open: true, editing: null });
  }, []);

  const openEditModal = useCallback((receipt: ExpectedReceiptDto) => {
    setFormValues({
      materialId: receipt.materialId,
      qty: receipt.qty,
      expectedArrivalAt: receipt.expectedArrivalAt.substring(0, 10),
      sourceType: receipt.sourceType,
      sourceRefId: receipt.sourceRefId ?? '',
    });
    setSubmitError(null);
    setReceiptModal({ open: true, editing: receipt });
  }, []);

  const closeModal = useCallback(() => {
    setReceiptModal({ open: false, editing: null });
  }, []);

  const patchForm = useCallback((patch: Partial<ReceiptFormValues>) => {
    setFormValues((prev) => ({ ...prev, ...patch }));
  }, []);

  const submitReceipt = useCallback(async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      if (receiptModal.editing) {
        const updated = await inventoryModel.updateReceipt(receiptModal.editing.id, formValues);
        setReceipts((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      } else {
        const created = await inventoryModel.createReceipt(formValues);
        setReceipts((prev) => [created, ...prev]);
      }
      setReceiptModal({ open: false, editing: null });
    } catch {
      setSubmitError(receiptModal.editing ? '更新失敗，請重試' : '新增失敗，請重試');
    } finally {
      setIsSubmitting(false);
    }
  }, [receiptModal, formValues]);

  const confirmCancel = useCallback(async (receiptId: number) => {
    setIsCancelling(true);
    try {
      await inventoryModel.cancelReceipt(receiptId);
      setReceipts((prev) =>
        prev.map((r) => (r.id === receiptId ? { ...r, status: 'CANCELLED' as const } : r)),
      );
    } catch {
      // Silently ignore on network failure; list will refresh on next load
    } finally {
      setIsCancelling(false);
      setCancelConfirmId(null);
    }
  }, []);

  const onImportSuccess = useCallback((_imported: number) => {
    setImportTarget(null);
    loadData();
  }, [loadData]);

  return {
    tab, setTab,
    search, setSearch,
    snapshots: filteredSnapshots,
    receipts: filteredReceipts,
    isLoading, error,
    importTarget, setImportTarget,
    receiptModal, openAddModal, openEditModal, closeModal,
    formValues, patchForm,
    isSubmitting, submitError, submitReceipt,
    cancelConfirmId, setCancelConfirmId,
    isCancelling, confirmCancel,
    onImportSuccess,
    reload: loadData,
  };
}
