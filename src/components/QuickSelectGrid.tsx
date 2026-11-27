import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CheckCircle,
  Navigation,
  MapPin,
  Hash,
  Sparkles,
} from 'lucide-react';
import { Category, ActiveTask, TimeLog, LocationItem } from '../types';
import { FREQUENT_LOCATION_PRESETS } from '../data/defaultData';
import {
  formatTimeShort,
  formatWorkNumber5,
  formatOutputWorkNumber,
  isFieldOrInspectionTask,
  PRIMARY_QUICK_CODES,
  sortLocationsByPeriod,
  isKnownSpecificWorkNumber,
  WORK_NUMBER_CODES,
} from '../utils/timeFormat';
import { classifyTaskText } from '../utils/textClassifier';
import {
  acquireCurrentCoords,
  getCachedCoords,
  reverseGeocodeLocation,
} from '../utils/gpsTracker';
import { getWorkCodeBadgeMeta } from '../utils/workCodeStyles';
import {
  QuickTaskCell,
  STORAGE_KEY_12CELLS,
  STORAGE_KEY_AUTO_RANKING,
  QUICK_GRID_SYNC_EVENT,
  computeAutoRankedCells,
  loadQuickGridAutoRanking,
  loadQuickGridCells,
} from '../utils/quickGridCells';
import { ConfirmDialog, useConfirmDialog } from './ConfirmDialog';
import {
  QuickFinishedTimeModal,
  PendingFinishedTask,
} from './quickgrid/QuickFinishedTimeModal';
import { QuickCellEditModal } from './quickgrid/QuickCellEditModal';

export type { QuickTaskCell };

interface QuickSelectGridProps {
  categories: Category[];
  activeTask: ActiveTask;
  locations?: LocationItem[];
  logs?: TimeLog[];
  lastWorkNumber?: string;
  selectedWorkNumber?: string;
  onWorkNumberChange?: (val: string, inputElapsedMs?: number) => void;
  onPunchFinishedTask?: (
    finishedTask: {
      categoryId: string;
      taskName: string;
      location?: string;
      coordinates?: { latitude: number; longitude: number; accuracy?: number };
      meterBlocks?: number[];
      workNumber?: string;
      memo?: string;
      startTime?: number;
      endTime?: number;
      durationMinutes?: number;
      motionActiveMinutes?: number;
      motionPercentage?: number;
      motionDetected?: boolean;
      inputElapsedMs?: number;
    },
    nextTask?: {
      categoryId?: string;
      taskName?: string;
      workNumber?: string;
      meterBlocks?: number[];
    }
  ) => void;
  onPunchTask?: (
    categoryId: string,
    taskName: string,
    location?: string,
    coordinates?: { latitude: number; longitude: number; accuracy?: number },
    meterBlocks?: number[],
    workNumber?: string,
    memo?: string,
    timestamp?: number,
    retroactiveMinutes?: number
  ) => void;
  onLocationChange?: (
    location: string,
    coords?: { latitude: number; longitude: number; accuracy?: number },
    inputElapsedMs?: number
  ) => void;
}

export const QuickSelectGrid: React.FC<QuickSelectGridProps> = ({
  categories,
  activeTask,
  locations = [],
  logs = [],
  lastWorkNumber = '11011',
  selectedWorkNumber,
  onWorkNumberChange,
  onPunchFinishedTask,
  onPunchTask,
  onLocationChange,
}) => {
  const { openConfirm, dialogProps } = useConfirmDialog();
  const [punchFeedback, setPunchFeedback] = useState<string | null>(null);

  const [localWorkNumber, setLocalWorkNumber] = useState<string>(
    selectedWorkNumber || formatWorkNumber5(activeTask.workNumber || lastWorkNumber || '11011')
  );

  useEffect(() => {
    if (selectedWorkNumber && document.activeElement?.id !== 'quick-field-worknum-input') {
      setLocalWorkNumber(selectedWorkNumber);
    }
  }, [selectedWorkNumber]);

  const effectiveWorkNumber = selectedWorkNumber || localWorkNumber;

  const [currentLocation, setCurrentLocation] = useState<string>(
    activeTask.location || locations[0]?.name || '本社オフィス'
  );
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; accuracy?: number } | undefined>(
    activeTask.coordinates
  );
  const [isFetchingGPS, setIsFetchingGPS] = useState(false);

  useEffect(() => {
    if (activeTask.location) setCurrentLocation(activeTask.location);
    if (activeTask.coordinates) setCoords(activeTask.coordinates);
  }, [activeTask.location, activeTask.coordinates]);

  const availableLocationOptions = useMemo(() => {
    const baseList =
      locations.length > 0
        ? sortLocationsByPeriod(locations).map((l) => ({ name: l.name, label: l.displayLabel }))
        : FREQUENT_LOCATION_PRESETS.map((name) => ({ name, label: name }));

    if (currentLocation && !baseList.some((b) => b.name === currentLocation)) {
      return [{ name: currentLocation, label: currentLocation }, ...baseList];
    }
    return baseList;
  }, [locations, currentLocation]);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const [isAutoRanking, setIsAutoRanking] = useState<boolean>(loadQuickGridAutoRanking);
  const [cells, setCells] = useState<QuickTaskCell[]>(() => {
    const autoRank = loadQuickGridAutoRanking();
    if (autoRank) {
      return computeAutoRankedCells(logs || [], effectiveWorkNumber, lastWorkNumber);
    }
    return loadQuickGridCells(logs || [], effectiveWorkNumber, lastWorkNumber);
  });

  // Persist + broadcast changes so inline and modal QuickSelectGrid instances stay synchronized
  const broadcastSync = (nextCells: QuickTaskCell[], nextAutoRanking: boolean) => {
    try {
      localStorage.setItem(STORAGE_KEY_AUTO_RANKING, JSON.stringify(nextAutoRanking));
      localStorage.setItem(STORAGE_KEY_12CELLS, JSON.stringify(nextCells));
      window.dispatchEvent(
        new CustomEvent(QUICK_GRID_SYNC_EVENT, {
          detail: { cells: nextCells, isAutoRanking: nextAutoRanking },
        })
      );
    } catch {}
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ cells: QuickTaskCell[]; isAutoRanking: boolean }>).detail;
      if (!detail) return;
      setIsAutoRanking(detail.isAutoRanking);
      setCells(detail.cells);
    };
    window.addEventListener(QUICK_GRID_SYNC_EVENT, handler);
    return () => window.removeEventListener(QUICK_GRID_SYNC_EVENT, handler);
  }, []);

  useEffect(() => {
    if (isAutoRanking) {
      const ranked = computeAutoRankedCells(logs || [], effectiveWorkNumber, lastWorkNumber);
      setCells(ranked);
      try {
        localStorage.setItem(STORAGE_KEY_12CELLS, JSON.stringify(ranked));
      } catch {}
    }
  }, [logs, effectiveWorkNumber, lastWorkNumber, isAutoRanking]);

  // Edit modal state
  const [editingCell, setEditingCell] = useState<QuickTaskCell | null>(null);
  const [draftTaskName, setDraftTaskName] = useState('');
  const [draftCategoryId, setDraftCategoryId] = useState('');
  const [draftDetailLabel, setDraftDetailLabel] = useState('');
  const [draftWorkNumber, setDraftWorkNumber] = useState('');
  const [draftMeterBlocks, setDraftMeterBlocks] = useState<number[]>([1, 2, 3]);

  // Time confirmation modal state
  const [pendingFinishedTask, setPendingFinishedTask] = useState<PendingFinishedTask | null>(null);
  const workNumInputStart = useRef<number | null>(null);
  const locSelectStart = useRef<number | null>(null);

  const [timeInputMode, setTimeInputMode] = useState<'duration' | 'startTime'>('duration');
  const [selectedDurationMinutes, setSelectedDurationMinutes] = useState<number>(30);
  const [customStartTimeStr, setCustomStartTimeStr] = useState<string>('');

  const updateDurationMinutes = (minutes: number) => {
    const validMins = Math.max(1, Math.min(720, minutes));
    setSelectedDurationMinutes(validMins);
    const startDate = new Date(Date.now() - validMins * 60 * 1000);
    setCustomStartTimeStr(
      `${String(startDate.getHours()).padStart(2, '0')}:${String(startDate.getMinutes()).padStart(2, '0')}`
    );
  };

  const handleStartTimeChange = (timeStr: string) => {
    setCustomStartTimeStr(timeStr);
    if (!timeStr) return;
    const [hStr, mStr] = timeStr.split(':');
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (!isNaN(h) && !isNaN(m)) {
      const now = new Date();
      const startDate = new Date();
      startDate.setHours(h, m, 0, 0);
      let diffMs = now.getTime() - startDate.getTime();
      if (diffMs < 0) diffMs += 24 * 60 * 60 * 1000;
      setSelectedDurationMinutes(Math.max(1, Math.round(diffMs / (60 * 1000))));
    }
  };

  // Touch & mouse long-press detection
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressTriggeredRef = useRef<boolean>(false);
  const pressStartPosRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isScrollingOrMovedRef = useRef<boolean>(false);
  const lastTouchTimeRef = useRef<number>(0);

  const [customTextInput, setCustomTextInput] = useState<string>('');
  const [textCategoryOverride, setTextCategoryOverride] = useState<string | null>(null);
  const [isEditingTaskDetails, setIsEditingTaskDetails] = useState<boolean>(false);

  const openEditModal = (cell: QuickTaskCell) => {
    setEditingCell(cell);
    setDraftTaskName(cell.taskName);
    setDraftCategoryId(cell.categoryId);
    setDraftDetailLabel(cell.detailLabel);
    setDraftWorkNumber(cell.workNumber || '');
    setDraftMeterBlocks(cell.meterBlocks || [1, 2, 3]);
  };

  const handleTouchStart = (cell: QuickTaskCell, clientX: number, clientY: number) => {
    lastTouchTimeRef.current = Date.now();
    isLongPressTriggeredRef.current = false;
    isScrollingOrMovedRef.current = false;
    pressStartPosRef.current = { x: clientX, y: clientY, time: Date.now() };
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      if (!isScrollingOrMovedRef.current) {
        isLongPressTriggeredRef.current = true;
        openEditModal(cell);
      }
    }, 600);
  };

  const handleTouchMove = (clientX: number, clientY: number) => {
    if (!pressStartPosRef.current) return;
    const dx = Math.abs(clientX - pressStartPosRef.current.x);
    const dy = Math.abs(clientY - pressStartPosRef.current.y);
    if (dx > 8 || dy > 8) {
      isScrollingOrMovedRef.current = true;
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
  };

  const handleTouchEnd = (cell: QuickTaskCell) => {
    lastTouchTimeRef.current = Date.now();
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const startPos = pressStartPosRef.current;
    pressStartPosRef.current = null;
    if (isScrollingOrMovedRef.current || isLongPressTriggeredRef.current) {
      isScrollingOrMovedRef.current = false;
      isLongPressTriggeredRef.current = false;
      return;
    }
    if (startPos && Date.now() - startPos.time < 700) {
      handlePunchFinishedCell(cell);
    }
  };

  const handleTouchCancel = () => {
    isScrollingOrMovedRef.current = true;
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressStartPosRef.current = null;
  };

  const handleMouseDown = (cell: QuickTaskCell, e: React.MouseEvent) => {
    if (Date.now() - lastTouchTimeRef.current < 700 || e.button !== 0) return;
    isLongPressTriggeredRef.current = false;
    isScrollingOrMovedRef.current = false;
    pressStartPosRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      if (!isScrollingOrMovedRef.current) {
        isLongPressTriggeredRef.current = true;
        openEditModal(cell);
      }
    }, 600);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchTimeRef.current < 700 || !pressStartPosRef.current) return;
    const dx = Math.abs(e.clientX - pressStartPosRef.current.x);
    const dy = Math.abs(e.clientY - pressStartPosRef.current.y);
    if (dx > 8 || dy > 8) {
      isScrollingOrMovedRef.current = true;
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
  };

  const handleMouseUp = (cell: QuickTaskCell, e: React.MouseEvent) => {
    if (Date.now() - lastTouchTimeRef.current < 700 || e.button !== 0) return;
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressStartPosRef.current = null;
    if (isScrollingOrMovedRef.current || isLongPressTriggeredRef.current) {
      isScrollingOrMovedRef.current = false;
      isLongPressTriggeredRef.current = false;
      return;
    }
    handlePunchFinishedCell(cell);
  };

  const showTimedFeedback = (msg: string, ms = 2500) => {
    setPunchFeedback(msg);
    setTimeout(() => setPunchFeedback(null), ms);
  };

  const handleSaveCellEdit = () => {
    if (!editingCell) return;
    const isMeter = draftCategoryId === 'meter' || draftTaskName.includes('検針');
    const updated: QuickTaskCell = {
      ...editingCell,
      taskName: draftTaskName.trim() || '未設定',
      categoryId: draftCategoryId,
      detailLabel: draftDetailLabel.trim() || draftTaskName.trim() || '未設定',
      workNumber: draftWorkNumber.trim() ? formatWorkNumber5(draftWorkNumber.trim()) : undefined,
      meterBlocks: isMeter ? draftMeterBlocks : undefined,
    };
    const nextCells = cells.map((c) => (c.id === editingCell.id ? updated : c));
    setIsAutoRanking(false);
    setCells(nextCells);
    broadcastSync(nextCells, false);
    setEditingCell(null);
    showTimedFeedback(`コマ「${updated.detailLabel}」の設定を保存しました（固定配置中）`);
  };

  const handleDeleteCell = () => {
    if (!editingCell) return;
    const cleared: QuickTaskCell = {
      ...editingCell,
      taskName: '（空きコマ）',
      detailLabel: '（未設定）',
      categoryId: 'other',
      workNumber: undefined,
      meterBlocks: undefined,
    };
    const nextCells = cells.map((c) => (c.id === editingCell.id ? cleared : c));
    setIsAutoRanking(false);
    setCells(nextCells);
    broadcastSync(nextCells, false);
    setEditingCell(null);
    showTimedFeedback('コマを初期化（空きコマ）にしました');
  };

  const handleResetAllCells = () => {
    openConfirm(
      {
        title: '自動配置にリセット',
        message: '配置を最近・頻出順の自動配置にリセットしますか？',
        confirmLabel: 'リセットする',
        tone: 'primary',
      },
      () => {
        const ranked = computeAutoRankedCells(logs || [], effectiveWorkNumber, lastWorkNumber);
        setIsAutoRanking(true);
        setCells(ranked);
        broadcastSync(ranked, true);
        setEditingCell(null);
        showTimedFeedback('配置を最近・頻出順の自動配置にリセットしました');
      }
    );
  };

  const handlePunchFinishedCell = (cell: QuickTaskCell) => {
    if (cell.taskName === '（空きコマ）' || cell.detailLabel === '（未設定）') {
      openEditModal(cell);
      return;
    }

    const isFieldOrInsp = isFieldOrInspectionTask(cell.categoryId, cell.taskName);
    const finalWorkNumber =
      cell.categoryId === 'transit' || cell.taskName === '移動'
        ? isKnownSpecificWorkNumber(cell.workNumber)
          ? formatWorkNumber5(cell.workNumber)
          : WORK_NUMBER_CODES.TRANSIT
        : cell.taskName.includes('現地滞在')
        ? isKnownSpecificWorkNumber(effectiveWorkNumber)
          ? formatWorkNumber5(effectiveWorkNumber)
          : isKnownSpecificWorkNumber(cell.workNumber)
          ? formatWorkNumber5(cell.workNumber)
          : WORK_NUMBER_CODES.STAY_ON_SITE
        : isFieldOrInsp
        ? effectiveWorkNumber
          ? formatWorkNumber5(effectiveWorkNumber)
          : cell.workNumber || '11011'
        : cell.workNumber;

    const elapsedSinceActive = Math.round((Date.now() - activeTask.startTime) / (60 * 1000));
    const initialMinutes =
      elapsedSinceActive > 0 && elapsedSinceActive <= 360
        ? elapsedSinceActive
        : cell.suggestedMinutes || 30;

    updateDurationMinutes(initialMinutes);
    setTimeInputMode('duration');
    setIsEditingTaskDetails(false);

    setPendingFinishedTask({
      categoryId: cell.categoryId,
      taskName: cell.taskName,
      detailLabel: cell.detailLabel,
      location: cell.location || currentLocation,
      coordinates: coords || activeTask.coordinates || getCachedCoords() || undefined,
      meterBlocks: cell.meterBlocks,
      workNumber: finalWorkNumber,
      memo: cell.detailLabel !== cell.taskName ? cell.detailLabel : '',
      sourceType: 'cell',
      openedAt: Date.now(),
    });
  };

  const handleDirectTextPunch = () => {
    if (!customTextInput.trim()) return;
    const taskName = customTextInput.trim();
    const res = classifyTaskText(taskName, categories);
    const catId = textCategoryOverride || res.categoryId;

    const isMeter = catId === 'meter' || taskName.includes('検針');
    const meterBlocks = isMeter ? [1, 2, 3] : undefined;
    const isFieldOrInsp = isFieldOrInspectionTask(catId, taskName);
    const hasExplicit5 = /(?:^|[^\d])\d{5}(?:[^\d]|$)/.test(taskName);

    const finalWorkNumber =
      catId === 'transit' || taskName === '移動'
        ? formatOutputWorkNumber({ taskName, categoryId: catId })
        : taskName.includes('現地滞在')
        ? isKnownSpecificWorkNumber(effectiveWorkNumber) && !hasExplicit5
          ? formatWorkNumber5(effectiveWorkNumber)
          : formatOutputWorkNumber({ taskName, categoryId: catId })
        : isFieldOrInsp && !hasExplicit5 && effectiveWorkNumber
        ? formatWorkNumber5(effectiveWorkNumber)
        : formatOutputWorkNumber({ taskName, categoryId: catId });

    const elapsedSinceActive = Math.round((Date.now() - activeTask.startTime) / (60 * 1000));
    const initialMinutes = elapsedSinceActive > 0 && elapsedSinceActive <= 360 ? elapsedSinceActive : 30;

    updateDurationMinutes(initialMinutes);
    setTimeInputMode('duration');
    setIsEditingTaskDetails(false);

    setPendingFinishedTask({
      categoryId: catId,
      taskName,
      detailLabel: taskName,
      location: currentLocation,
      coordinates: coords || activeTask.coordinates || getCachedCoords() || undefined,
      meterBlocks,
      workNumber: finalWorkNumber,
      memo: '',
      sourceType: 'text',
      openedAt: Date.now(),
    });
  };

  const handleConfirmFinishedTimePunch = () => {
    if (!pendingFinishedTask) return;

    const now = Date.now();
    let durationMins = selectedDurationMinutes;
    let startTime = now - durationMins * 60 * 1000;

    if (timeInputMode === 'startTime' && customStartTimeStr) {
      const [hStr, mStr] = customStartTimeStr.split(':');
      const h = parseInt(hStr, 10);
      const m = parseInt(mStr, 10);
      if (!isNaN(h) && !isNaN(m)) {
        const customDate = new Date();
        customDate.setHours(h, m, 0, 0);
        let calcStart = customDate.getTime();
        if (calcStart > now) calcStart = now - 5 * 60 * 1000;
        startTime = calcStart;
        durationMins = Math.max(1, Math.round((now - startTime) / (60 * 1000)));
      }
    }

    const inputElapsedMs = pendingFinishedTask.openedAt ? Date.now() - pendingFinishedTask.openedAt : undefined;
    const normalizedWorkNumber = pendingFinishedTask.workNumber?.trim()
      ? formatWorkNumber5(pendingFinishedTask.workNumber.trim())
      : undefined;

    if (onPunchFinishedTask) {
      onPunchFinishedTask({
        categoryId: pendingFinishedTask.categoryId,
        taskName: pendingFinishedTask.taskName,
        location: pendingFinishedTask.location,
        coordinates: pendingFinishedTask.coordinates,
        meterBlocks: pendingFinishedTask.meterBlocks,
        workNumber: normalizedWorkNumber,
        memo: pendingFinishedTask.memo,
        startTime,
        endTime: now,
        durationMinutes: durationMins,
        inputElapsedMs,
      });
    } else if (onPunchTask) {
      onPunchTask(
        pendingFinishedTask.categoryId,
        pendingFinishedTask.taskName,
        pendingFinishedTask.location,
        pendingFinishedTask.coordinates,
        pendingFinishedTask.meterBlocks,
        normalizedWorkNumber,
        pendingFinishedTask.memo,
        now
      );
    }

    if (pendingFinishedTask.sourceType === 'text') {
      setCustomTextInput('');
    }

    const detailText = normalizedWorkNumber ? ` [No.${normalizedWorkNumber}]` : '';
    showTimedFeedback(`「${pendingFinishedTask.taskName}${detailText}」（${durationMins}分間）を記録完了！`, 3000);
    setPendingFinishedTask(null);
  };

  const handleFetchGPS = async () => {
    setIsFetchingGPS(true);
    setPunchFeedback('現在地を取得中...');
    try {
      const res = await acquireCurrentCoords({
        preferHighAccuracy: true,
        allowCachedFallback: false,
        allowIpFallback: false,
      });
      if (!res.coords) {
        showTimedFeedback(res.errorMessage || '現在地を取得できませんでした。', 4000);
        return;
      }
      const { latitude: lat, longitude: lon, accuracy: acc } = res.coords;
      setCoords({ latitude: lat, longitude: lon, accuracy: acc });
      const resolvedAddress = await reverseGeocodeLocation(lat, lon);
      setCurrentLocation(resolvedAddress);
      if (onLocationChange) {
        onLocationChange(resolvedAddress, { latitude: lat, longitude: lon, accuracy: acc });
      }
      showTimedFeedback(`現在地を取得しました: ${resolvedAddress}`, 3500);
    } catch {
      showTimedFeedback('現在地の取得に失敗しました。', 3000);
    } finally {
      setIsFetchingGPS(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border-2 border-emerald-400/80 p-4 sm:p-5 shadow-xs space-y-3.5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              【今終了した作業】
            </h3>
            <button
              type="button"
              onClick={() => {
                const nextState = !isAutoRanking;
                setIsAutoRanking(nextState);
                if (nextState) {
                  const ranked = computeAutoRankedCells(logs || [], effectiveWorkNumber, lastWorkNumber);
                  setCells(ranked);
                  broadcastSync(ranked, true);
                  showTimedFeedback('最近・頻出順の自動配置を適用しました');
                } else {
                  broadcastSync(cells, false);
                }
              }}
              title="最近・頻出の作業順に自動並び替え"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                isAutoRanking
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
              }`}
            >
              <Sparkles className="w-3 h-3 text-emerald-600" />
              <span>{isAutoRanking ? '自動最適化中 (最近・頻出順)' : '手動固定配置 (クリックで自動化)'}</span>
            </button>
            <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
              長押しで編集・削除
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            タップで作業時間（いつから・経過時間）を入力。コマを<strong>長押し（約0.5秒）</strong>で編集・削除できます
          </p>
        </div>

        {punchFeedback ? (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold rounded-lg animate-in fade-in shrink-0">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{punchFeedback}</span>
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 flex items-center gap-1 shrink-0 font-medium bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200">
            <span>直前区間:</span>
            <strong className="text-slate-800 font-mono">{formatTimeShort(activeTask.startTime)} 〜 今</strong>
          </div>
        )}
      </div>

      {/* Control Utility Strip */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 sm:p-3 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold text-slate-700 shrink-0">主要5区分:</span>
          {PRIMARY_QUICK_CODES.map((btn) => {
            const isCustomActive = btn.isCustom && !['00039', '00055', '00001', '00051'].includes(effectiveWorkNumber);
            const isFixedActive = !btn.isCustom && effectiveWorkNumber === btn.code;
            const isSelected = isCustomActive || isFixedActive;

            return (
              <button
                key={btn.code}
                type="button"
                onClick={() => {
                  if (btn.isCustom) {
                    const isFixed = ['00039', '00055', '00001', '00051', '10008'].includes(localWorkNumber);
                    const targetNum = !localWorkNumber.trim() || isFixed ? '11011' : localWorkNumber;
                    setLocalWorkNumber(targetNum);
                    if (onWorkNumberChange) onWorkNumberChange(targetNum);
                    const inputEl = document.getElementById('quick-field-worknum-input') as HTMLInputElement | null;
                    if (inputEl) {
                      inputEl.focus();
                      inputEl.select?.();
                    }
                  } else {
                    setLocalWorkNumber(btn.code);
                    if (onWorkNumberChange) onWorkNumberChange(btn.code);
                  }
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer shadow-2xs ${
                  isSelected
                    ? 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-300'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                }`}
                title={btn.isCustom ? '現場入力 (任意の5桁現場番号を入力・番号不明時は11011)' : `No.${btn.code} (${btn.label})`}
              >
                <span>{btn.label}</span>
                {!btn.isCustom && <span className="font-mono text-[10px] opacity-80 font-normal">No.{btn.code}</span>}
                {btn.isCustom && isCustomActive && (
                  <span className="font-mono text-[10px] font-bold opacity-95">(No.{effectiveWorkNumber})</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-slate-200/60">
          <div className="flex items-center gap-1.5 bg-white border border-blue-300 rounded-lg px-2.5 py-1 shadow-2xs">
            <Hash className="w-3.5 h-3.5 text-blue-700 shrink-0" />
            <span className="text-[11px] font-bold text-blue-900 shrink-0">現場入力 (5桁No):</span>
            <input
              id="quick-field-worknum-input"
              type="text"
              value={localWorkNumber}
              onFocus={() => {
                workNumInputStart.current = Date.now();
              }}
              onChange={(e) => {
                const val = e.target.value;
                setLocalWorkNumber(val);
                if (onWorkNumberChange && /^\d{5}$/.test(val.trim())) {
                  onWorkNumberChange(val.trim());
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              onBlur={() => {
                const target = localWorkNumber.trim() ? localWorkNumber : '11011';
                const elapsed = workNumInputStart.current ? Date.now() - workNumInputStart.current : undefined;
                workNumInputStart.current = null;
                const padded = formatWorkNumber5(target);
                setLocalWorkNumber(padded);
                if (onWorkNumberChange) onWorkNumberChange(padded, elapsed);
              }}
              placeholder="11011"
              className="w-20 text-xs font-mono font-bold text-slate-900 bg-transparent focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span className="text-[11px] font-semibold text-slate-600 hidden sm:inline">場所:</span>
            <select
              value={currentLocation}
              onFocus={() => {
                locSelectStart.current = Date.now();
              }}
              onChange={(e) => {
                const elapsed = locSelectStart.current ? Date.now() - locSelectStart.current : undefined;
                locSelectStart.current = null;
                const val = e.target.value;
                setCurrentLocation(val);
                if (onLocationChange) onLocationChange(val, coords, elapsed);
              }}
              className="text-xs font-medium bg-white border border-slate-200 rounded-lg px-2 py-1 max-w-[150px] truncate focus:outline-none shadow-2xs cursor-pointer"
            >
              {availableLocationOptions.map((loc) => (
                <option key={loc.name} value={loc.name}>
                  {loc.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleFetchGPS}
              disabled={isFetchingGPS}
              title={coords ? `GPS測位済み (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}) - クリックで再取得` : 'GPS現在地を取得'}
              className={`p-1.5 border rounded-lg cursor-pointer disabled:opacity-50 shadow-2xs transition-all flex items-center gap-1 ${
                coords
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-300 hover:bg-emerald-100'
                  : 'text-blue-600 hover:bg-blue-50 border-blue-200 bg-white'
              }`}
            >
              <Navigation className={`w-3.5 h-3.5 ${isFetchingGPS ? 'animate-spin' : coords ? 'text-emerald-600' : ''}`} />
              {coords && <span className="text-[10px] font-bold text-emerald-800 hidden sm:inline">GPS済</span>}
            </button>
          </div>
        </div>
      </div>

      {/* 12-Cell Grid */}
      <div className="grid grid-cols-3 grid-rows-4 gap-2 sm:gap-2.5 select-none">
        {cells.map((cell) => {
          const cat = categoryMap.get(cell.categoryId);
          const isField = cell.categoryId === 'field' || cell.taskName.includes('作業');
          const displayWorkNum = isField
            ? effectiveWorkNumber
              ? formatWorkNumber5(effectiveWorkNumber)
              : cell.workNumber
            : cell.workNumber;

          const standardCode = formatOutputWorkNumber({
            taskName: cell.taskName,
            categoryId: cell.categoryId,
            workNumber: displayWorkNum,
          });
          const { badgeClass } = getWorkCodeBadgeMeta(standardCode, cell.taskName);
          const isUnset = cell.taskName === '（空きコマ）';

          return (
            <div
              key={cell.id}
              onTouchStart={(e) => {
                const t = e.touches[0];
                handleTouchStart(cell, t.clientX, t.clientY);
              }}
              onTouchMove={(e) => {
                const t = e.touches[0];
                handleTouchMove(t.clientX, t.clientY);
              }}
              onTouchEnd={() => handleTouchEnd(cell)}
              onTouchCancel={handleTouchCancel}
              onMouseDown={(e) => handleMouseDown(cell, e)}
              onMouseMove={handleMouseMove}
              onMouseUp={(e) => handleMouseUp(cell, e)}
              onMouseLeave={handleTouchCancel}
              className={`group relative p-2.5 sm:p-3 rounded-xl border text-left transition-all duration-150 flex flex-col justify-between min-h-[82px] sm:min-h-[88px] cursor-pointer shadow-2xs hover:shadow-xs active:scale-[0.98] touch-pan-y ${
                isUnset
                  ? 'border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100 text-slate-400'
                  : 'border-slate-200/90 hover:border-emerald-500 bg-white hover:bg-emerald-50/30 text-slate-900'
              }`}
              title="タップ: 直前作業として打刻 / 長押し: 編集・削除"
            >
              <div className="flex items-center justify-between gap-1 w-full">
                <div className="flex items-center gap-1 min-w-0 flex-wrap">
                  {!isUnset && (
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shadow-2xs ${badgeClass}`}>
                      No.{standardCode}
                    </span>
                  )}
                  {cell.meterBlocks && cell.meterBlocks.length > 0 && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-sky-100 text-sky-900 border border-sky-300">
                      [{cell.meterBlocks.join(',')}]
                    </span>
                  )}
                </div>
              </div>

              <div className="my-1 sm:my-1.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                    style={{ backgroundColor: isUnset ? '#cbd5e1' : cat?.color || '#3b82f6' }}
                  />
                  <span className="text-xs sm:text-sm font-black text-slate-900 group-hover:text-emerald-950 tracking-tight leading-snug line-clamp-1">
                    {cell.detailLabel}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 w-full pt-1 border-t border-slate-100">
                <span className="text-[10px] text-slate-400 truncate">
                  {cell.subDescription || cat?.name || '作業'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Free-text auto-classified entry */}
      <div className="pt-3 border-t border-emerald-100 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <h4 className="text-xs font-bold text-slate-800">
              作業内容テキスト入力（自動分類）
            </h4>
          </div>
          <span className="text-[10px] text-slate-400">
            キーワードから自動判定し直前作業として完了打刻
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={customTextInput}
              onChange={(e) => setCustomTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleDirectTextPunch();
              }}
              placeholder="作業内容を入力（例: 開発チーム定例会議、現場KYミーティング、配管補修、資格学習、昼食休憩...）"
              className="w-full text-xs font-medium px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500 shadow-2xs"
            />
          </div>

          <button
            type="button"
            onClick={handleDirectTextPunch}
            disabled={!customTextInput.trim()}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold rounded-xl transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95"
          >
            <span>今終了した作業として入力</span>
          </button>
        </div>

        {customTextInput.trim() && (
          <div className="p-2.5 rounded-lg border text-xs transition-all bg-emerald-50/50 border-emerald-200 space-y-1.5">
            {(() => {
              const res = classifyTaskText(customTextInput, categories);
              const effectiveCatId = textCategoryOverride || res.categoryId;
              const effectiveCat = categories.find((c) => c.id === effectiveCatId);

              return (
                <div>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-bold text-[10px] flex items-center gap-1 shrink-0">
                        <Sparkles className="w-2.5 h-2.5" />
                        判定分野: {effectiveCat?.name || res.categoryName}
                      </span>
                      {textCategoryOverride && (
                        <span className="text-[10px] text-blue-700 bg-blue-100 px-1 rounded font-bold">
                          手動指定中
                        </span>
                      )}
                      <span className="text-[11px] text-emerald-900">
                        {textCategoryOverride ? '手動で選択された分野が適用されます' : res.reason}
                      </span>
                    </div>

                    {textCategoryOverride && (
                      <button
                        type="button"
                        onClick={() => setTextCategoryOverride(null)}
                        className="text-[10px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
                      >
                        自動判定に戻す
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 flex-wrap pt-1.5 border-t border-emerald-200/60 mt-1">
                    <span className="text-[10px] text-slate-600 font-bold">分野を修正:</span>
                    {categories.map((c) => {
                      const isSelected = effectiveCatId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setTextCategoryOverride(c.id)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      <QuickFinishedTimeModal
        pendingTask={pendingFinishedTask}
        categories={categories}
        activeTaskStartTime={activeTask.startTime}
        fallbackLocation={currentLocation}
        timeInputMode={timeInputMode}
        setTimeInputMode={setTimeInputMode}
        selectedDurationMinutes={selectedDurationMinutes}
        onUpdateDurationMinutes={updateDurationMinutes}
        customStartTimeStr={customStartTimeStr}
        onStartTimeChange={handleStartTimeChange}
        isEditingDetails={isEditingTaskDetails}
        setIsEditingDetails={setIsEditingTaskDetails}
        onChangePendingTask={setPendingFinishedTask}
        onClose={() => setPendingFinishedTask(null)}
        onConfirm={handleConfirmFinishedTimePunch}
      />

      <QuickCellEditModal
        editingCell={editingCell}
        categories={categories}
        draftDetailLabel={draftDetailLabel}
        setDraftDetailLabel={setDraftDetailLabel}
        draftTaskName={draftTaskName}
        setDraftTaskName={setDraftTaskName}
        draftCategoryId={draftCategoryId}
        setDraftCategoryId={setDraftCategoryId}
        draftWorkNumber={draftWorkNumber}
        setDraftWorkNumber={setDraftWorkNumber}
        draftMeterBlocks={draftMeterBlocks}
        setDraftMeterBlocks={setDraftMeterBlocks}
        onClose={() => setEditingCell(null)}
        onSave={handleSaveCellEdit}
        onDelete={handleDeleteCell}
        onResetAll={handleResetAllCells}
      />

      <ConfirmDialog {...dialogProps} />
    </div>
  );
};
