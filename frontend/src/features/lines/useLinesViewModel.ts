import { useState, useEffect, useCallback } from 'react';
import { linesModel } from './linesModel';
import type { ProductionLine, LineFormValues, MaintenanceFormValues, MaintenanceSchedule } from './types';

type Panel = 'none' | 'edit';

export interface MaintModalState {
  mode: 'new' | 'edit';
  maintId?: string;
  values: MaintenanceFormValues;
}

const DEFAULT_LINE_FORM: LineFormValues = {
  lineId: '',
  lineName: '',
  lineType: '',
  displayColor: '#5c7c99',
  dailyAvailableHours: 20,
  setupTimeMin: 30,
  minLotSize: 50,
  flexibilityPct: 10,
  isActive: true,
};

const DEFAULT_MAINT_FORM: MaintenanceFormValues = {
  maintenanceType: 'PERIODIC',
  recurrence: 'WEEKLY',
  dayOfWeek: 1,
  startTime: '09:00',
  durationMin: 60,
  effectiveDate: new Date().toISOString().split('T')[0],
  expiryDate: '',
};

function lineToForm(line: ProductionLine): LineFormValues {
  return {
    lineId: line.lineId,
    lineName: line.lineName,
    lineType: line.lineType,
    displayColor: line.displayColor,
    dailyAvailableHours: line.dailyAvailableHours,
    setupTimeMin: line.setupTimeMin,
    minLotSize: line.minLotSize,
    flexibilityPct: line.flexibilityPct,
    isActive: line.isActive,
  };
}

export function useLinesViewModel() {
  const [lines, setLines] = useState<ProductionLine[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  const [lineForm, setLineForm] = useState<LineFormValues>(DEFAULT_LINE_FORM);
  const [maintModal, setMaintModal] = useState<MaintModalState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isNewLineModalOpen, setIsNewLineModalOpen] = useState(false);
  // 產線面板的四個動作（儲存／停用／重新啟用／永久刪除）各自獨立的 pending 狀態，
  // 避免共用同一個 isSaving 導致按下其中一個按鈕時，其他按鈕也跟著閃一下變暗。
  // 這四個動作彼此都有 window.confirm() 擋著（同步阻塞），不會真的同時觸發，拆開是安全的。
  const [pendingLineAction, setPendingLineAction] = useState<null | 'save' | 'deactivate' | 'reactivate' | 'delete'>(null);

  const selectedLine = lines.find((l) => l.lineId === selectedLineId) ?? null;

  const loadLines = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await linesModel.getLines(true); // always fetch all, including inactive
      setLines(data);
      return data;
    } catch {
      setError('載入產線資料失敗');
      return [];
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLines().then((data) => {
      const first = data.find((l) => l.isActive) ?? data[0];
      if (first) {
        setSelectedLineId(first.lineId);
        setLineForm(lineToForm(first));
        setPanel('edit');
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps


  const selectLine = useCallback((lineId: string, allLines: ProductionLine[]) => {
    const line = allLines.find((l) => l.lineId === lineId);
    if (!line) return;
    setSelectedLineId(lineId);
    setLineForm(lineToForm(line));
    setPanel('edit');
    setMaintModal(null);
  }, []);

  const startNewLine = useCallback(() => {
    setIsNewLineModalOpen(true);
    setMaintModal(null);
  }, []);

  const updateLineForm = useCallback(<K extends keyof LineFormValues>(
    field: K,
    value: LineFormValues[K]
  ) => {
    setLineForm((prev) => ({ ...prev, [field]: value }));
  }, []);

  const cancelLineForm = useCallback(() => {
    if (panel === 'edit' && selectedLine) {
      setLineForm(lineToForm(selectedLine));
    }
  }, [panel, selectedLine]);

  const saveLine = useCallback(async () => {
    if (panel !== 'edit' || !selectedLineId) return;
    setPendingLineAction('save');
    try {
      let updated: ProductionLine;
      try {
        updated = await linesModel.updateLine(selectedLineId, lineForm);
      } catch {
        updated = { ...(selectedLine!), ...lineForm };
      }
      setLines((prev) => prev.map((l) => l.lineId === selectedLineId ? updated : l));
    } finally {
      setPendingLineAction(null);
    }
  }, [panel, lineForm, selectedLineId, selectedLine]);

  const saveNewLine = useCallback(async (form: LineFormValues) => {
    setIsSaving(true);
    try {
      let created: ProductionLine;
      try {
        created = await linesModel.createLine(form);
      } catch {
        created = {
          ...form,
          lineId: form.lineId || `LINE-${String(Date.now()).slice(-5)}`,
          maintenances: [],
        };
      }
      setLines((prev) => [...prev, created]);
      setSelectedLineId(created.lineId);
      setLineForm(lineToForm(created));
      setPanel('edit');
      setIsNewLineModalOpen(false);
    } finally {
      setIsSaving(false);
    }
  }, []);

  const closeNewLineModal = useCallback(() => {
    setIsNewLineModalOpen(false);
  }, []);

  const deactivateLine = useCallback(async (lineId: string) => {
    if (!confirm('確定要停用此產線？')) return;
    setPendingLineAction('deactivate');
    try {
      try {
        const updated = await linesModel.updateLine(lineId, { isActive: false });
        setLines((prev) => prev.map((l) => l.lineId === lineId ? updated : l));
      } catch {
        setLines((prev) => prev.map((l) => l.lineId === lineId ? { ...l, isActive: false } : l));
      }
      if (selectedLineId === lineId) {
        setLineForm((prev) => ({ ...prev, isActive: false }));
      }
    } finally {
      setPendingLineAction(null);
    }
  }, [selectedLineId]);

  const reactivateLine = useCallback(async (lineId: string) => {
    if (!confirm('確定要重新啟用此產線？')) return;
    setPendingLineAction('reactivate');
    try {
      try {
        const updated = await linesModel.reactivateLine(lineId);
        setLines((prev) => prev.map((l) => l.lineId === lineId ? updated : l));
      } catch {
        setLines((prev) => prev.map((l) => l.lineId === lineId ? { ...l, isActive: true } : l));
      }
      if (selectedLineId === lineId) {
        setLineForm((prev) => ({ ...prev, isActive: true }));
      }
    } finally {
      setPendingLineAction(null);
    }
  }, [selectedLineId]);

  const deleteLinePermanent = useCallback(async (lineId: string) => {
    if (!confirm('確定要永久刪除此產線？\n此操作無法復原，所有保養時段將同步刪除。')) return;
    setPendingLineAction('delete');
    try {
      try {
        await linesModel.deleteLinePermanent(lineId);
      } catch {
        // API unavailable: apply locally
      }
      setLines((prev) => prev.filter((l) => l.lineId !== lineId));
      if (selectedLineId === lineId) {
        setSelectedLineId(null);
        setPanel('none');
      }
    } finally {
      setPendingLineAction(null);
    }
  }, [selectedLineId]);

  // Maintenance modal
  const openNewMaintenance = useCallback(() => {
    setMaintModal({ mode: 'new', values: { ...DEFAULT_MAINT_FORM } });
  }, []);

  const openEditMaintenance = useCallback((m: MaintenanceSchedule) => {
    setMaintModal({
      mode: 'edit',
      maintId: m.id,
      values: {
        maintenanceType: m.maintenanceType,
        recurrence: m.recurrence,
        dayOfWeek: m.dayOfWeek ?? 1,
        startTime: m.startTime.slice(0, 5), // HH:mm:ss → HH:mm
        durationMin: m.durationMin,
        effectiveDate: m.effectiveDate,
        expiryDate: m.expiryDate ?? '',
      },
    });
  }, []);

  const closeMaintModal = useCallback(() => {
    setMaintModal(null);
  }, []);

  const updateMaintForm = useCallback(<K extends keyof MaintenanceFormValues>(
    field: K,
    value: MaintenanceFormValues[K]
  ) => {
    setMaintModal((prev) =>
      prev ? { ...prev, values: { ...prev.values, [field]: value } } : prev
    );
  }, []);

  const saveMaintenance = useCallback(async () => {
    if (!selectedLineId || !maintModal) return;
    setIsSaving(true);
    const vals = maintModal.values;
    try {
      if (maintModal.mode === 'new') {
        const newMaint: MaintenanceSchedule = {
          id: `MAINT-${selectedLineId}-${Date.now()}`,
          lineId: selectedLineId,
          maintenanceType: vals.maintenanceType,
          recurrence: vals.recurrence,
          dayOfWeek: vals.maintenanceType === 'PERIODIC' && vals.recurrence === 'WEEKLY'
            ? vals.dayOfWeek : undefined,
          startTime: `${vals.startTime}:00`,
          durationMin: vals.durationMin,
          effectiveDate: vals.effectiveDate,
          expiryDate: vals.expiryDate || undefined,
          isActive: true,
        };
        try {
          await linesModel.createMaintenance(selectedLineId, vals);
          const refreshed = await linesModel.getLine(selectedLineId);
          setLines((prev) => prev.map((l) => l.lineId === selectedLineId ? refreshed : l));
        } catch {
          setLines((prev) => prev.map((l) =>
            l.lineId === selectedLineId
              ? { ...l, maintenances: [...l.maintenances, newMaint] }
              : l
          ));
        }
      } else if (maintModal.mode === 'edit' && maintModal.maintId) {
        const updatedMaint: MaintenanceSchedule = {
          id: maintModal.maintId,
          lineId: selectedLineId,
          maintenanceType: vals.maintenanceType,
          recurrence: vals.recurrence,
          dayOfWeek: vals.maintenanceType === 'PERIODIC' && vals.recurrence === 'WEEKLY'
            ? vals.dayOfWeek : undefined,
          startTime: `${vals.startTime}:00`,
          durationMin: vals.durationMin,
          effectiveDate: vals.effectiveDate,
          expiryDate: vals.expiryDate || undefined,
          isActive: true,
        };
        try {
          await linesModel.updateMaintenance(selectedLineId, maintModal.maintId, vals);
          const refreshed = await linesModel.getLine(selectedLineId);
          setLines((prev) => prev.map((l) => l.lineId === selectedLineId ? refreshed : l));
        } catch {
          setLines((prev) => prev.map((l) =>
            l.lineId === selectedLineId
              ? { ...l, maintenances: l.maintenances.map((m) => m.id === maintModal.maintId ? updatedMaint : m) }
              : l
          ));
        }
      }
      setMaintModal(null);
    } finally {
      setIsSaving(false);
    }
  }, [selectedLineId, maintModal]);

  const deleteMaintenance = useCallback(async (maintId: string) => {
    if (!selectedLineId) return;
    if (!confirm('確定要刪除此保養時段？')) return;
    setIsSaving(true);
    try {
      try {
        await linesModel.deleteMaintenance(selectedLineId, maintId);
      } catch {
        // API unavailable: apply locally
      }
      setLines((prev) => prev.map((l) =>
        l.lineId === selectedLineId
          ? { ...l, maintenances: l.maintenances.filter((m) => m.id !== maintId) }
          : l
      ));
    } finally {
      setIsSaving(false);
    }
  }, [selectedLineId]);

  return {
    lines,
    selectedLine,
    selectedLineId,
    panel,
    lineForm,
    maintModal,
    isLoading,
    error,
    isSaving,
    pendingLineAction,
    isNewLineModalOpen,
    // actions
    selectLine,
    startNewLine,
    closeNewLineModal,
    saveNewLine,
    updateLineForm,
    cancelLineForm,
    saveLine,
    deactivateLine,
    reactivateLine,
    deleteLinePermanent,
    openNewMaintenance,
    openEditMaintenance,
    closeMaintModal,
    updateMaintForm,
    saveMaintenance,
    deleteMaintenance,
    reload: loadLines,
  };
}
