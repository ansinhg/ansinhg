import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Clock,
  MapPin,
  Navigation,
  Edit2,
  LogOut,
  Check,
  Layers,
  Hash,
  FolderKanban,
  Compass,
  X,
  ArrowRight,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { ActiveTask, Category, LocationItem, TimeLog } from '../types';
import {
  formatElapsedSeconds,
  formatTimeShort,
  formatTimeWithSeconds,
  isMeterReadingDay,
  formatWorkNumber5,
  formatOutputWorkNumber,
  PRIMARY_QUICK_CODES,
  isFieldOrInspectionTask,
  calculateCategoryBaselineRate,
  normalizeStayTaskName,
  normalizeStayMemo,
  isAutoMovingLog,
  sortLocationsByPeriod,
  isKnownSpecificWorkNumber,
  WORK_NUMBER_CODES,
} from '../utils/timeFormat';
import { getWorkCodeBadgeMeta } from '../utils/workCodeStyles';
import { classifyTaskText } from '../utils/textClassifier';
import { QuickSelectGrid } from './QuickSelectGrid';
import { LocationMapModal } from './LocationMapModal';
import { MovingModePanel } from './tracker/MovingModePanel';
import { TaskSwitchModal } from './tracker/TaskSwitchModal';
import { useDeviceMotionTracker } from '../utils/motionTracker';
import {
  GpsCoords,
  GpsSource,
  MovingMonitorStatus,
  acquireCurrentCoords,
  isValidCoords,
} from '../utils/gpsTracker';

export interface MovingModeController {
  enabled: boolean;
  onToggle: () => void;
  thresholdMeters: number;
  onChangeThresholdMeters: (m: number) => void;
  dwellMinutes: number;
  onChangeDwellMinutes: (m: number) => void;
  destKey: string;
  onChangeDestKey: (key: string) => void;
  bannerToast: string | null;
  monitor: {
    status: MovingMonitorStatus;
    error: string | null;
    anchorCoords: GpsCoords | null;
    currentCoords: GpsCoords | null;
    distanceFromAnchor: number;
    movementStartTime: number | null;
    lastUpdatedAt: number | null;
    sourceLabel: GpsSource | null;
    hasMoved?: boolean;
    wakeLockActive?: boolean;
    isNativeBackgroundActive?: boolean;
    nativePermissionDenied?: boolean;
    runtimePlatform?: 'android' | 'ios' | 'web';
    openNativeSettings?: () => Promise<boolean>;
    refreshNow?: () => void;
  };
}

interface ActiveTrackerProps {
  activeTask: ActiveTask;
  categories: Category[];
  locations?: LocationItem[];
  logs?: TimeLog[];
  lastWorkNumber?: string;
  gpsStatus?: 'idle' | 'loading' | 'ready' | 'error';
  gpsError?: string | null;
  gpsBlockedByIframe?: boolean;
  onRequestRefreshLocation?: () => void;
  onPunchTask: (
    categoryId: string,
    taskName: string,
    location?: string,
    coordinates?: { latitude: number; longitude: number; accuracy?: number },
    meterBlocks?: number[],
    workNumber?: string,
    memo?: string,
    timestamp?: number,
    retroactiveMinutes?: number,
    motionActiveMinutes?: number,
    motionPercentage?: number,
    motionDetected?: boolean
  ) => void;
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
  onContinuousCoordsUpdate?: (coords: GpsCoords) => void;
  movingModeController?: MovingModeController;
  onUpdateActiveMemo: (memo: string) => void;
  onUpdateActiveLocation: (
    location: string,
    coordinates?: { latitude: number; longitude: number; accuracy?: number },
    inputElapsedMs?: number
  ) => void;
  onUpdateActiveWorkNumber?: (workNumber: string, inputElapsedMs?: number) => void;
  onFinishDay: () => void;
  onOpenLocationManager?: () => void;
  onOpenReportModal?: () => void;
}

export const ActiveTracker: React.FC<ActiveTrackerProps> = ({
  activeTask,
  categories,
  locations = [],
  logs = [],
  lastWorkNumber = '11011',
  gpsStatus = 'idle',
  gpsError = null,
  gpsBlockedByIframe = false,
  onRequestRefreshLocation,
  onPunchTask,
  onPunchFinishedTask,
  onContinuousCoordsUpdate,
  movingModeController,
  onUpdateActiveMemo,
  onUpdateActiveLocation,
  onUpdateActiveWorkNumber,
  onFinishDay,
  onOpenLocationManager,
  onOpenReportModal,
}) => {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isEditingMemo, setIsEditingMemo] = useState(false);
  const [memoInput, setMemoInput] = useState(activeTask.memo || '');
  const [isEditingLocation, setIsEditingLocation] = useState(false);
  const [locationInput, setLocationInput] = useState(activeTask.location || '');
  const [punchToast, setPunchToast] = useState<string | null>(null);
  const [mapModalTarget, setMapModalTarget] = useState<{
    locationName?: string;
    coordinates?: GpsCoords | null;
    title?: string;
    allowEditActive?: boolean;
  } | null>(null);

  // Modal state for item selection (下部に常に表示しない)
  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState(false);

  // Meter blocks state
  const [selectedBlocks, setSelectedBlocks] = useState<number[]>(
    activeTask.meterBlocks && activeTask.meterBlocks.length > 0
      ? activeTask.meterBlocks
      : [1, 2, 3]
  );

  const [currentWorkIdentifier, setCurrentWorkIdentifier] = useState<string>(
    activeTask.workNumber ? activeTask.workNumber : (lastWorkNumber || '11011')
  );

  // Inline work number editing on active running task
  const [isActiveWorkNumEditing, setIsActiveWorkNumEditing] = useState(false);
  const [activeWorkNumDraft, setActiveWorkNumDraft] = useState<string>(
    activeTask.workNumber ? activeTask.workNumber : '11011'
  );

  // ユーザー要件: 場所の記入や5桁数字記入等する際は入力時間とし入力00001として時間を計測し自動反映
  const locationEditStartTime = useRef<number | null>(null);
  const workNumEditStartTime = useRef<number | null>(null);

  // Period priority rule (15〜22日検針最上位)
  const [simulatedDayOverride, setSimulatedDayOverride] = useState<number | null>(null);
  const isMeterPeriod = isMeterReadingDay(currentTime, simulatedDayOverride);

  // Clock tick
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const movingModeEnabled = movingModeController?.enabled ?? false;
  const movingThresholdMeters = movingModeController?.thresholdMeters ?? 100;
  const movingDwellMinutes = movingModeController?.dwellMinutes ?? 2;
  const movingDestKey = movingModeController?.destKey ?? 'field:現地滞在作業';
  const gpsMonitor = movingModeController?.monitor;

  const [onlyMovingModeLogs, setOnlyMovingModeLogs] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('chrono_only_moving_logs_filter');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('chrono_only_moving_logs_filter', String(onlyMovingModeLogs));
    } catch {
      // ignore
    }
  }, [onlyMovingModeLogs]);

  // 本日の打刻記録（時系列昇順：チェックボックスで移動モードのみ / 通常打刻含む全件を切替）
  const todayLogsChronological = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return (logs || [])
      .filter((l) => l.startTime >= todayStart.getTime())
      .sort((a, b) => a.startTime - b.startTime);
  }, [logs]);

  const movingAutoLogs = useMemo(
    () => todayLogsChronological.filter((l) => isAutoMovingLog(l)),
    [todayLogsChronological]
  );

  const displayedTodayLogs = useMemo(
    () => (onlyMovingModeLogs ? movingAutoLogs : todayLogsChronological),
    [onlyMovingModeLogs, movingAutoLogs, todayLogsChronological]
  );

  // Smartphone motion tracker (稼働強度の累積と時間にて計算)
  const motionTracker = useDeviceMotionTracker(
    true,
    activeTask.motionActiveSeconds || 0,
    activeTask.categoryId,
    activeTask.taskName
  );

  // Elapsed timer tick
  useEffect(() => {
    const updateElapsed = () => {
      const now = Date.now();
      const diff = Math.max(0, Math.floor((now - activeTask.startTime) / 1000));
      setElapsedSeconds(diff);
    };

    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  }, [activeTask.startTime]);

  // Sync inputs when active task changes
  useEffect(() => {
    setMemoInput(activeTask.memo || '');
    setLocationInput(activeTask.location || '');
    if (activeTask.meterBlocks && activeTask.meterBlocks.length > 0) {
      setSelectedBlocks(activeTask.meterBlocks);
    }
    if (activeTask.workNumber) {
      setCurrentWorkIdentifier(activeTask.workNumber);
      setActiveWorkNumDraft(activeTask.workNumber);
    } else {
      setActiveWorkNumDraft('');
    }
  }, [activeTask]);

  const activeCategory = categories.find((c) => c.id === activeTask.categoryId);

  const prioritizedLocations = useMemo(
    () => sortLocationsByPeriod(locations, isMeterPeriod),
    [locations, isMeterPeriod]
  );

  // 切替時のタイム打刻を押した際に項目の表示 + 位置情報をバックグラウンド再読込
  const handleOpenSwitchModal = () => {
    setIsSwitchModalOpen(true);
    if (onRequestRefreshLocation) {
      onRequestRefreshLocation();
      return;
    }
    void acquireCurrentCoords({ preferHighAccuracy: false, allowCachedFallback: true }).then(
      (res) => {
        if (res.coords) {
          onContinuousCoordsUpdate?.(res.coords);
        }
      }
    );
  };

  // ユーザー要件: 表示してあるものを選択したときにはその時の時間を取得する
  // 「30分を選択して移動を押した場合は30分前から移動していたこととして記録する」
  // 「スマホの動きを検知してその時間稼働していたかを記録」
  const handleSelectTaskAtCurrentMoment = (
    catId: string,
    tName: string,
    loc?: string,
    coords?: { latitude: number; longitude: number; accuracy?: number },
    mBlocks?: number[],
    wNum?: string,
    memo?: string,
    retroactiveMinutes?: number
  ) => {
    const punchMoment = Date.now(); // その時の時間を取得
    const punchTimeStr = formatTimeWithSeconds(new Date(punchMoment));

    // 現場・点検系統はすべて5桁の数字を持つ、または明示的に指定された番号は保持する
    const isTargetFieldOrInspection = isFieldOrInspectionTask(catId, tName);
    let finalWorkIdentifier: string | undefined = undefined;

    if (wNum && wNum.trim()) {
      finalWorkIdentifier = formatWorkNumber5(wNum.trim());
    } else if (isTargetFieldOrInspection) {
      const candidate = (currentWorkIdentifier || '11011').trim();
      finalWorkIdentifier = formatWorkNumber5(candidate);
    }

    // Motion sensing stats: ユーザー要件 稼働率は稼働強度の累積と時間にて計算（100%固定を解消）
    const intervalSecs = Math.max(1, elapsedSeconds);
    const baselineRate = calculateCategoryBaselineRate(catId, tName);
    const motionPct = motionTracker.motionPercentage > 0
      ? motionTracker.motionPercentage
      : baselineRate;
    const motionActiveMins = Math.max(1, Math.round((intervalSecs / 60) * (motionPct / 100)));
    const motionDetected = motionPct >= 20 || motionTracker.isMoving;

    const resolvedCurrentLoc =
      activeTask.location &&
      activeTask.location !== '不明' &&
      activeTask.location !== '現在地取得中...' &&
      activeTask.location !== '現在地確認中...'
        ? activeTask.location
        : undefined;

    onPunchTask(
      catId,
      tName,
      loc || resolvedCurrentLoc,
      coords || activeTask.coordinates,
      mBlocks,
      finalWorkIdentifier,
      memo || '',
      punchMoment,
      retroactiveMinutes,
      motionActiveMins,
      motionPct,
      motionDetected
    );

    // Reset tracker for next interval
    motionTracker.resetTracker();

    // Close the item display view (下部に常に表示しない)
    setIsSwitchModalOpen(false);

    // Show confirmation toast
    let detailBadge = '';
    if (finalWorkIdentifier) {
      detailBadge = /^\d+$/.test(finalWorkIdentifier)
        ? ` [No.${finalWorkIdentifier}]`
        : ` [${finalWorkIdentifier}]`;
    } else if (mBlocks) {
      detailBadge = ` [${mBlocks.join(',')}]`;
    }

    const retroText = retroactiveMinutes ? ` (${retroactiveMinutes}分前からさかのぼり)` : '';
    setPunchToast(`${punchTimeStr} に「${tName}${detailBadge}」へ打刻切替完了${retroText} (区間稼働率: ${motionPct}%)`);
    setTimeout(() => setPunchToast(null), 3500);
  };

  /**
   * ユーザー要件:
   * 「今終了した作業を打刻」
   * 「稼働率は稼働強度の累積と時間にて計算する」
   * 「場所の記入や5桁数字を記入等する際は入力時間とし入力00001として時間を計測し自動反映し報告に記載する これによる追加の作業を伴わず計測打刻とする」
   */
  const handlePunchFinishedTaskInternal = (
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
      inputElapsedMs?: number;
    },
    nextTask?: {
      categoryId?: string;
      taskName?: string;
      workNumber?: string;
      meterBlocks?: number[];
    }
  ) => {
    const punchMoment = finishedTask.endTime || Date.now();
    const punchTimeStr = formatTimeWithSeconds(new Date(punchMoment));
    const targetDurationMinutes = finishedTask.durationMinutes || Math.max(1, Math.round(((finishedTask.endTime || punchMoment) - (finishedTask.startTime || activeTask.startTime)) / (60 * 1000)));
    const intervalSecs = targetDurationMinutes * 60;
    const baselineRate = calculateCategoryBaselineRate(finishedTask.categoryId, finishedTask.taskName);
    const motionPct = motionTracker.motionPercentage > 0
      ? motionTracker.motionPercentage
      : baselineRate;
    const motionActiveMins = Math.max(1, Math.round((intervalSecs / 60) * (motionPct / 100)));

    if (onPunchFinishedTask) {
      onPunchFinishedTask(
        {
          ...finishedTask,
          startTime: finishedTask.startTime,
          endTime: punchMoment,
          durationMinutes: targetDurationMinutes,
          motionActiveMinutes: motionActiveMins,
          motionPercentage: motionPct,
          motionDetected: true,
          inputElapsedMs: finishedTask.inputElapsedMs,
        },
        nextTask
      );
    } else {
      onPunchTask(
        finishedTask.categoryId,
        finishedTask.taskName,
        finishedTask.location || activeTask.location || (locations[0]?.name) || '本社オフィス',
        finishedTask.coordinates || activeTask.coordinates,
        finishedTask.meterBlocks,
        finishedTask.workNumber,
        finishedTask.memo,
        punchMoment,
        undefined,
        motionActiveMins,
        motionPct,
        true
      );
    }

    motionTracker.resetTracker();
    setIsSwitchModalOpen(false);

    setPunchToast(`${punchTimeStr} に「${finishedTask.taskName}」(${targetDurationMinutes}分間) を今終了した作業として打刻完了`);
    setTimeout(() => setPunchToast(null), 3500);
  };

  const handleSaveMemo = () => {
    onUpdateActiveMemo(memoInput);
    setIsEditingMemo(false);
  };

  const handleSaveLocation = () => {
    const elapsed = locationEditStartTime.current ? Date.now() - locationEditStartTime.current : undefined;
    locationEditStartTime.current = null;
    onUpdateActiveLocation(locationInput, undefined, elapsed);
    setIsEditingLocation(false);
  };

  const handleSaveActiveWorkNumber = () => {
    const elapsed = workNumEditStartTime.current ? Date.now() - workNumEditStartTime.current : undefined;
    workNumEditStartTime.current = null;
    const target = activeWorkNumDraft.trim() || '11011';
    const formatted = formatWorkNumber5(target);
    setActiveWorkNumDraft(formatted);
    setCurrentWorkIdentifier(formatted);
    if (onUpdateActiveWorkNumber) {
      onUpdateActiveWorkNumber(formatted, elapsed);
    }
    setIsActiveWorkNumEditing(false);
    const badge = /^\d+$/.test(formatted) ? `No.${formatted}` : formatted;
    setPunchToast(`現場・点検番号を「${badge}」に更新しました`);
    setTimeout(() => setPunchToast(null), 2500);
  };

  // Meter blocks handlers
  const handleToggleBlockNumber = (num: number) => {
    let next: number[];
    if (selectedBlocks.includes(num)) {
      next = selectedBlocks.filter((n) => n !== num);
      if (next.length === 0) next = [num];
    } else {
      next = [...selectedBlocks, num].sort((a, b) => a - b);
    }
    setSelectedBlocks(next);
  };

  // ユーザーが入力した作業内容のテキストを解析し、自動分類して即時打刻
  const handleDirectTextPunch = (rawText: string) => {
    if (!rawText.trim()) return;
    const res = classifyTaskText(rawText, categories);
    const taskName = rawText.trim();
    const catId = res.categoryId;

    const isMeter = catId === 'meter' || taskName.includes('検針');
    const meterBlocks = isMeter ? [1, 2, 3] : undefined;
    const isFieldOrInsp = isFieldOrInspectionTask(catId, taskName);
    const match5 = taskName.match(/(?:^|[^\d])(\d{5})(?:[^\d]|$)/);
    const workNum = match5
      ? match5[1]
      : catId === 'transit' || taskName === '移動'
      ? WORK_NUMBER_CODES.TRANSIT
      : taskName.includes('現地滞在')
      ? isKnownSpecificWorkNumber(currentWorkIdentifier)
        ? formatWorkNumber5(currentWorkIdentifier)
        : isKnownSpecificWorkNumber(lastWorkNumber)
        ? formatWorkNumber5(lastWorkNumber)
        : WORK_NUMBER_CODES.STAY_ON_SITE
      : isFieldOrInsp
      ? formatWorkNumber5(currentWorkIdentifier || lastWorkNumber || '11011')
      : undefined;

    const motionActiveMins = Math.round(motionTracker.activeSeconds / 60);
    const motionPct = motionTracker.totalSeconds > 0
      ? Math.min(100, Math.round((motionTracker.activeSeconds / motionTracker.totalSeconds) * 100))
      : 80;
    const motionDetected = motionTracker.activeSeconds >= 3 || motionTracker.isMoving;

    onPunchTask(
      catId,
      taskName,
      activeTask.location,
      activeTask.coordinates,
      meterBlocks,
      workNum,
      activeTask.memo,
      undefined,
      undefined,
      motionActiveMins,
      motionPct,
      motionDetected
    );

    motionTracker.resetTracker();

    setPunchToast(`「${taskName}」(${res.categoryName}) へ切り替えました`);
    setTimeout(() => setPunchToast(null), 3500);
    setIsSwitchModalOpen(false);
  };

  const weekdays = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'];
  const formattedDate = `${currentTime.getFullYear()}年${currentTime.getMonth() + 1}月${currentTime.getDate()}日 (${weekdays[currentTime.getDay()]})`;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-6">
      {/* 1. タイム打刻300□ ヘッダー最上部配置 (ユーザー要件: タイム打刻300□をヘッダー最上部に配置を変える / UI性を高める) */}
      <div className="flex flex-col items-center justify-center p-5 sm:p-7 bg-linear-to-b from-slate-900 via-blue-950 to-slate-900 rounded-3xl border-2 border-blue-400/40 shadow-xl relative overflow-hidden">
        {/* Subtle radial light effect */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-blue-500/20 via-transparent to-transparent pointer-events-none" />

        {/* Top Header metadata strip */}
        <div className="w-full flex items-start justify-between text-blue-200/90 text-xs pb-3.5 border-b border-white/10 mb-4 flex-wrap gap-2 relative z-10">
          <div className="flex flex-col items-start gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-xs" />
              <span className="font-bold text-white tracking-wide">{formattedDate}</span>
              <span className="text-blue-300 font-mono hidden sm:inline">連続タイムスタンプ稼働中</span>
            </div>

            {/* 移動モード オン/オフボタン (日付の下に配置) */}
            <button
              type="button"
              onClick={() => movingModeController?.onToggle()}
              aria-pressed={movingModeEnabled}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer shadow-xs ${
                movingModeEnabled
                  ? gpsMonitor?.status === 'moving'
                    ? 'bg-violet-500 text-white border-violet-300 hover:bg-violet-600 ring-2 ring-violet-300/40'
                    : 'bg-sky-500 text-white border-sky-300 hover:bg-sky-600 ring-2 ring-sky-300/30'
                  : 'bg-white/10 text-blue-100 border-white/25 hover:bg-white/20'
              }`}
            >
              <Compass
                className={`w-3.5 h-3.5 shrink-0 ${
                  movingModeEnabled && gpsMonitor?.status === 'moving' ? 'animate-spin-slow' : ''
                }`}
              />
              <span>
                移動モード: {movingModeEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {punchToast && (
              <span className="text-emerald-300 font-bold bg-emerald-950/90 px-3 py-1 rounded-lg border border-emerald-500/50 text-xs animate-in fade-in flex items-center gap-1 shadow-xs">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{punchToast}</span>
              </span>
            )}
            <button
              onClick={onFinishDay}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors cursor-pointer border border-white/10"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>業務終了・退勤</span>
            </button>
          </div>
        </div>

        {/* MASTER PUNCH BUTTON */}
        <button
          onClick={handleOpenSwitchModal}
          aria-label="タイム打刻（タップして系統別作業切替）"
          style={{ width: '300px', height: '300px' }}
          className="group relative rounded-3xl bg-linear-to-b from-blue-600 via-blue-700 to-indigo-800 text-white p-6 shadow-2xl hover:shadow-blue-500/40 hover:scale-[1.02] active:scale-[0.97] transition-all duration-150 flex flex-col items-center justify-between select-none cursor-pointer border-4 border-blue-400/50 ring-4 ring-blue-500/30 shrink-0"
        >
          {/* Top: Live Clock */}
          <div className="w-full flex items-center justify-between text-blue-100 text-xs font-mono">
            <span className="flex items-center gap-1 font-semibold">
              <Clock className="w-3.5 h-3.5 text-blue-300" />
              <span>現在時刻 JST</span>
            </span>
            <span className="font-bold tracking-wider">{formatTimeWithSeconds(currentTime)}</span>
          </div>

          {/* Center */}
          <div className="flex flex-col items-center justify-center my-auto text-center space-y-2.5">
            <div className="w-20 h-20 rounded-2xl bg-white/15 flex items-center justify-center backdrop-blur-xs group-hover:scale-110 group-active:scale-95 transition-transform shadow-inner border border-white/25">
              <Clock className="w-11 h-11 text-white stroke-[2.2]" />
            </div>

            <div className="text-4xl font-mono font-black tracking-wider text-white drop-shadow-md">
              {formatTimeShort(currentTime)}
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-100 bg-white/15 px-3.5 py-1 rounded-full backdrop-blur-xs border border-white/20 shadow-xs">
              <span>タイム打刻</span>
            </div>
          </div>

          {/* Bottom of 300□: Action Prompt */}
          <div className="w-full bg-black/35 backdrop-blur-xs rounded-xl px-3 py-2 flex items-center justify-center gap-1.5 text-xs text-blue-100 font-bold border border-white/15 group-hover:bg-black/50 transition-colors">
            <span>タップして次の作業へ</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>

        <span className="text-xs font-bold text-blue-200 mt-3 text-center">
          ▲ ここをタップすると現在時刻を取得し、直前作業を完了して系統別選択へ移行します
        </span>
      </div>

      {/* 2. 現在の実行中タスク状況カード (稼働率は裏で動いて表示はしず、結果にだけ反映) */}
      <div className="p-4 sm:p-5 bg-linear-to-br from-slate-50 to-blue-50/40 rounded-2xl border border-slate-200 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full shrink-0 shadow-2xs"
              style={{ backgroundColor: activeCategory?.color || '#3b82f6' }}
            />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              現在の実行中タスク ({activeCategory?.name || '作業'})
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              {normalizeStayTaskName(activeTask.taskName, activeTask.memo)}
            </h2>

            {/* 5桁作業分類番号（検針:00039, 自社:00055, ミーティング:00056, 事務所:00001, 外回り:00051） */}
            <div className="inline-flex items-center gap-1.5 relative">
              {(() => {
                const activeCode = formatOutputWorkNumber(activeTask);
                const codeMeta = getWorkCodeBadgeMeta(activeCode, activeTask.taskName);
                const codeBadge = `${codeMeta.badgeClass} shadow-2xs`;
                const codeLabel = codeMeta.label || '作業';

                return (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isActiveWorkNumEditing) {
                          workNumEditStartTime.current = Date.now();
                          setActiveWorkNumDraft(activeTask.workNumber || activeCode);
                        }
                        setIsActiveWorkNumEditing(!isActiveWorkNumEditing);
                      }}
                      className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono font-bold text-sm border shadow-2xs cursor-pointer transition-colors ${codeBadge}`}
                      title="クリックして5桁番号を切り替え (主要5区分: 現場入力 / 00039 検針 / 00055 自社 / 00001 事務所 / 00051 外回り)"
                    >
                      <Hash className="w-3.5 h-3.5 opacity-70" />
                      <span>No.{activeCode}</span>
                      <span className="text-[11px] font-sans font-semibold opacity-80">({codeLabel})</span>
                      <Edit2 className="w-3 h-3 opacity-60 group-hover:opacity-100 ml-0.5" />
                    </button>

                    {isActiveWorkNumEditing && (
                      <div className="absolute left-0 top-full mt-1.5 z-40 bg-white rounded-xl border border-slate-200 shadow-xl p-3 w-72 space-y-2 animate-in fade-in zoom-in-95">
                        <div className="text-[11px] font-bold text-slate-600 border-b border-slate-100 pb-1.5 flex items-center justify-between">
                          <span>主要5区分から選択</span>
                          <button
                            type="button"
                            onClick={() => setIsActiveWorkNumEditing(false)}
                            className="text-slate-400 hover:text-slate-600 p-0.5"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-1">
                          {PRIMARY_QUICK_CODES.map((sc) => {
                            const isCustomActive = sc.isCustom && (!['00039', '00055', '00001', '00051', '10008', '00053', '10015', '10011'].includes(activeCode));
                            const isFixedActive = !sc.isCustom && activeCode === sc.code;
                            const isSelected = isCustomActive || isFixedActive;

                            return (
                              <button
                                key={sc.code}
                                type="button"
                                onClick={() => {
                                  if (sc.isCustom) {
                                    // ユーザー要件: 現場入力（任意の5桁番号・工区No入力欄へ直ちにフォーカス）において番号不明の場合11011とする
                                    const isFixed = ['00039', '00055', '00001', '00051', '10008', '10015', '10011'].includes(activeCode);
                                    if (!activeWorkNumDraft.trim() || isFixed) {
                                      setActiveWorkNumDraft('11011');
                                    }
                                    const inputEl = document.getElementById('active-tracker-worknum-input') as HTMLInputElement | null;
                                    if (inputEl) {
                                      inputEl.focus();
                                      inputEl.select?.();
                                    }
                                  } else {
                                    const elapsed = workNumEditStartTime.current ? Date.now() - workNumEditStartTime.current : undefined;
                                    workNumEditStartTime.current = null;
                                    if (onUpdateActiveWorkNumber) onUpdateActiveWorkNumber(sc.code, elapsed);
                                    setIsActiveWorkNumEditing(false);
                                  }
                                }}
                                className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-blue-50 border-blue-300 text-blue-900 font-bold'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold">{sc.label}</span>
                                  {sc.isCustom && isCustomActive && (
                                    <span className="font-mono text-[11px] text-blue-700 font-bold">(No.{activeCode})</span>
                                  )}
                                </div>
                                {!sc.isCustom && (
                                  <span className="font-mono font-bold text-slate-700">No.{sc.code}</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <div className="pt-2 border-t border-slate-100 space-y-1">
                          <label className="text-[10px] font-bold text-slate-600 block">
                            現場入力（任意の5桁現場・工区No・番号不明時は11011）
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              id="active-tracker-worknum-input"
                              type="text"
                              value={activeWorkNumDraft}
                              onFocus={() => {
                                if (!workNumEditStartTime.current) workNumEditStartTime.current = Date.now();
                              }}
                              onChange={(e) => setActiveWorkNumDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleSaveActiveWorkNumber();
                                  setIsActiveWorkNumEditing(false);
                                }
                              }}
                              placeholder="例: 11011"
                              className="flex-1 text-xs font-mono font-bold px-2 py-1 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                handleSaveActiveWorkNumber();
                                setIsActiveWorkNumEditing(false);
                              }}
                              className="px-2.5 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded shadow-2xs cursor-pointer"
                            >
                              適用
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Meter blocks if meter task */}
            {activeTask.meterBlocks && activeTask.meterBlocks.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-100 text-sky-900 font-mono font-bold text-sm border border-sky-300 shadow-2xs">
                <Layers className="w-3.5 h-3.5 text-sky-700" />
                <span>[{[...activeTask.meterBlocks].sort((a, b) => a - b).join(',')}]</span>
              </span>
            )}
          </div>

          {/* If active task is 'other' (unclassified), show 1-click reassignment row */}
          {activeTask.categoryId === 'other' && (
            <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl space-y-1.5 animate-in fade-in">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>この作業は現在「その他（未分類）」です。いつでもカテゴリを割り振れます：</span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {categories
                  .filter((c) => c.id !== 'other')
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        const preservedWorkNum =
                          activeTask.workNumber === '11011' && c.id !== 'other' && c.id !== 'field'
                            ? undefined
                            : activeTask.workNumber;
                        onPunchTask(
                          c.id,
                          activeTask.taskName,
                          activeTask.location,
                          activeTask.coordinates,
                          activeTask.meterBlocks,
                          preservedWorkNum,
                          activeTask.memo,
                          undefined,
                          undefined
                        );
                        setPunchToast(`カテゴリを「${c.name}」に割り振りました`);
                        setTimeout(() => setPunchToast(null), 3000);
                      }}
                      className="px-2 py-0.5 bg-white hover:bg-amber-100 border border-amber-200 rounded-md text-[11px] font-bold text-slate-800 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                      <span>{c.name}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Running Timer + Location + Memo in clean horizontal layout */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Running Timer */}
          <div className="flex items-center gap-3 px-4 py-3 bg-white rounded-xl border border-slate-200 shadow-2xs">
            <Clock className="w-5 h-5 text-blue-600 animate-spin-slow shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-bold block uppercase">
                経過時間
              </span>
              <span className="text-xl sm:text-2xl font-mono font-black text-slate-900 tracking-wider">
                {formatElapsedSeconds(elapsedSeconds)}
              </span>
            </div>
            <div className="pl-3 border-l border-slate-100 text-xs text-slate-500 font-mono ml-auto">
              開始: {formatTimeShort(activeTask.startTime)}
            </div>
          </div>

          {/* Location row */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 bg-white rounded-xl border border-slate-200 shadow-2xs text-xs">
            {isEditingLocation ? (
              <div className="w-full space-y-2">
                <div className="flex items-center gap-1.5 w-full flex-wrap sm:flex-nowrap">
                  <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                  <select
                    onChange={(e) => {
                      if (e.target.value) setLocationInput(e.target.value);
                    }}
                    defaultValue=""
                    className="px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800 max-w-[155px] truncate focus:outline-none cursor-pointer"
                  >
                    <option value="" disabled>場所リストから選択...</option>
                    {prioritizedLocations.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.displayLabel}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={locationInput}
                    onChange={(e) => setLocationInput(e.target.value)}
                    placeholder="または直接入力..."
                    className="flex-1 min-w-[110px] px-2 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:border-blue-400"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveLocation();
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 pl-5">
                  {onOpenLocationManager ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingLocation(false);
                        onOpenLocationManager();
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                    >
                      <FolderKanban className="w-3 h-3" />
                      <span>場所一覧を編集・管理</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsEditingLocation(false)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveLocation}
                      className="px-3 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer"
                    >
                      保存
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-full space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeTask.location && gpsStatus === 'error' && onRequestRefreshLocation) {
                        onRequestRefreshLocation();
                        return;
                      }
                      locationEditStartTime.current = Date.now();
                      setIsEditingLocation(true);
                    }}
                    className="flex items-center gap-2 truncate cursor-pointer group text-left min-w-0"
                    title={
                      gpsError && !activeTask.location && !isValidCoords(activeTask.coordinates)
                        ? gpsError
                        : 'タップして場所を編集'
                    }
                  >
                    <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                    <span className="font-bold text-slate-700 shrink-0">場所:</span>
                    <span
                      className={`font-bold truncate group-hover:text-blue-600 group-hover:underline ${
                        activeTask.location
                          ? 'text-slate-900'
                          : gpsStatus === 'error'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {activeTask.location ||
                        (isValidCoords(activeTask.coordinates)
                          ? `現在地 (${activeTask.coordinates.latitude.toFixed(4)}, ${activeTask.coordinates.longitude.toFixed(4)})`
                          : gpsStatus === 'loading'
                          ? '現在地を取得中...'
                          : gpsStatus === 'error'
                          ? '現在地未取得（タップで再取得）'
                          : '現在地を取得中...')}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        locationEditStartTime.current = Date.now();
                        setIsEditingLocation(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
                      title="場所を編集・一覧から選択"
                    >
                      <Edit2 className="w-3 h-3 text-slate-500" />
                      <span>編集</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isValidCoords(activeTask.coordinates) && onRequestRefreshLocation) {
                          onRequestRefreshLocation();
                        }
                        setMapModalTarget({
                          locationName: activeTask.location || '',
                          coordinates: activeTask.coordinates,
                          title: '現在地・マップ確認',
                          allowEditActive: true,
                        });
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border rounded-md transition-colors cursor-pointer ${
                        isValidCoords(activeTask.coordinates)
                          ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                          : 'text-blue-700 bg-blue-50 hover:bg-blue-100 border-blue-200'
                      }`}
                      title={
                        isValidCoords(activeTask.coordinates)
                          ? `GPS測位済み（誤差約${Math.round(activeTask.coordinates.accuracy || 0)}m）- マップ確認・再測位`
                          : gpsError || 'マップで確認・GPS現在地を取得'
                      }
                    >
                      <Navigation className={`w-3 h-3 ${gpsStatus === 'loading' ? 'animate-spin' : ''}`} />
                      <span>{gpsStatus === 'loading' ? '取得中...' : 'GPS・マップ'}</span>
                    </button>
                  </div>
                </div>

                {gpsStatus === 'error' && gpsError && !isValidCoords(activeTask.coordinates) && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                    <span className="leading-snug">{gpsError}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onRequestRefreshLocation && (
                        <button
                          type="button"
                          onClick={onRequestRefreshLocation}
                          className="px-2 py-0.5 bg-white hover:bg-amber-100 border border-amber-300 rounded font-bold text-amber-900 cursor-pointer"
                        >
                          再取得
                        </button>
                      )}
                      {(gpsBlockedByIframe ||
                        (typeof window !== 'undefined' &&
                          (() => {
                            try {
                              return window.self !== window.top;
                            } catch {
                              return true;
                            }
                          })())) && (
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-0.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold whitespace-nowrap"
                        >
                          別タブで開く
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 移動モード (オン時のみ表示：オフ/停止中は非表示) */}
        {movingModeEnabled && gpsMonitor && (
          <MovingModePanel
            gpsMonitor={gpsMonitor}
            movingThresholdMeters={movingThresholdMeters}
            movingDwellMinutes={movingDwellMinutes}
            movingDestKey={movingDestKey}
            bannerToast={movingModeController?.bannerToast}
            onChangeThresholdMeters={(m) => movingModeController?.onChangeThresholdMeters(m)}
            onChangeDwellMinutes={(m) => movingModeController?.onChangeDwellMinutes(m)}
            onChangeDestKey={(k) => movingModeController?.onChangeDestKey(k)}
            onlyMovingModeLogs={onlyMovingModeLogs}
            onChangeOnlyMovingModeLogs={setOnlyMovingModeLogs}
            movingAutoLogs={movingAutoLogs}
            displayedTodayLogs={displayedTodayLogs}
            activeTask={activeTask}
            onOpenMapModal={(target) => setMapModalTarget(target)}
          />
        )}

        {/* Memo editor */}
        <div className="flex items-center gap-2 pt-1 text-xs">
          {isEditingMemo ? (
            <div className="flex items-center gap-1.5 w-full">
              <input
                type="text"
                value={memoInput}
                onChange={(e) => setMemoInput(e.target.value)}
                placeholder="行動メモ・補足を入力"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveMemo();
                }}
              />
              <button
                onClick={handleSaveMemo}
                className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                保存
              </button>
            </div>
          ) : (
            <div
              onClick={() => setIsEditingMemo(true)}
              className="group flex items-center gap-1.5 text-slate-600 hover:text-slate-900 cursor-pointer text-xs"
            >
              <Edit2 className="w-3 h-3 text-slate-400 group-hover:text-slate-600" />
              <span className="font-medium">
                {activeTask.memo ? `メモ: ${normalizeStayMemo(activeTask.memo)}` : 'メモを追加（クリック）'}
              </span>
            </div>
          )}
        </div>

        {/* ユーザー要件: 青色ボタン日報テキスト 右寄せにて配置（補足表記なし） */}
        {onOpenReportModal && (
          <div className="pt-2 mt-1 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={onOpenReportModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 rounded-lg shadow-2xs transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>日報テキスト</span>
            </button>
          </div>
        )}
      </div>

      {/* ユーザー要件: 12コマ即時打刻盤を今終了した作業にしてください */}
      <QuickSelectGrid
        categories={categories}
        activeTask={activeTask}
        locations={locations}
        logs={logs}
        lastWorkNumber={lastWorkNumber}
        selectedWorkNumber={currentWorkIdentifier}
        onWorkNumberChange={(val, inputElapsedMs) => {
          setCurrentWorkIdentifier(val);
          if (onUpdateActiveWorkNumber) onUpdateActiveWorkNumber(val, inputElapsedMs);
        }}
        onPunchFinishedTask={handlePunchFinishedTaskInternal}
        onPunchTask={(catId, tName, loc, coords, mBlocks, wNum, memo, _customTime, retroMins) => {
          handleSelectTaskAtCurrentMoment(catId, tName, loc, coords, mBlocks, wNum || currentWorkIdentifier, memo, retroMins);
        }}
        onLocationChange={(loc, c, inputElapsedMs) => onUpdateActiveLocation(loc, c, inputElapsedMs)}
      />

      <TaskSwitchModal
        isOpen={isSwitchModalOpen}
        currentTime={currentTime}
        activeTask={activeTask}
        categories={categories}
        locations={locations}
        logs={logs}
        lastWorkNumber={lastWorkNumber}
        currentWorkIdentifier={currentWorkIdentifier}
        setCurrentWorkIdentifier={setCurrentWorkIdentifier}
        selectedBlocks={selectedBlocks}
        onToggleBlockNumber={handleToggleBlockNumber}
        isMeterPeriod={isMeterPeriod}
        onToggleSimulateMeterPeriod={() => setSimulatedDayOverride(isMeterPeriod ? 5 : 18)}
        onClose={() => setIsSwitchModalOpen(false)}
        onSelectTaskAtCurrentMoment={handleSelectTaskAtCurrentMoment}
        onPunchFinishedTask={handlePunchFinishedTaskInternal}
        onDirectTextPunch={handleDirectTextPunch}
        onUpdateActiveWorkNumber={onUpdateActiveWorkNumber}
        onUpdateActiveLocation={onUpdateActiveLocation}
      />

      <LocationMapModal
        isOpen={!!mapModalTarget}
        onClose={() => setMapModalTarget(null)}
        locationName={mapModalTarget?.locationName}
        coordinates={mapModalTarget?.coordinates}
        title={mapModalTarget?.title}
        onEditLocation={
          mapModalTarget?.allowEditActive
            ? () => {
                locationEditStartTime.current = Date.now();
                setIsEditingLocation(true);
              }
            : undefined
        }
        onUpdateCoords={
          mapModalTarget?.allowEditActive
            ? (locName, coords) => {
                setLocationInput(locName);
                onUpdateActiveLocation(locName, coords);
                setPunchToast(
                  locName === '不明'
                    ? '現在地GPSを取得・反映しました'
                    : `現在地を反映しました: ${locName}`
                );
                setTimeout(() => setPunchToast(null), 2800);
              }
            : undefined
        }
      />
    </div>
  );
};
