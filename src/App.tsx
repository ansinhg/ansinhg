import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Header, AppTab } from './components/Header';
import { ActiveTracker } from './components/ActiveTracker';
import { BreakdownAnalytics } from './components/BreakdownAnalytics';
import { LogTimeline } from './components/LogTimeline';
import { LocationManager } from './components/LocationManager';
import { DailyTimelineEditor } from './components/DailyTimelineEditor';
import { DailyReportEditorPage } from './components/DailyReportEditorPage';
import { ManualEntryModal } from './components/ManualEntryModal';
import { DailyReportModal } from './components/DailyReportModal';
import { SettingsModal } from './components/SettingsModal';
import { AdminDashboard } from './components/AdminDashboard';
import { WorkerProfileModal } from './components/WorkerProfileModal';
import { LocationMapModal } from './components/LocationMapModal';
import { ConfirmDialog, useConfirmDialog } from './components/ConfirmDialog';
import { OfflineIndicator } from './components/PWAInstallButton';
import { NativeAppGuideModal } from './components/NativeAppGuideModal';
import { useAuth } from './contexts/AuthContext';
import {
  syncWorkLogToCloud,
  deleteWorkLogFromCloud,
  subscribeToWorkerWorkLogs,
} from './services/firestoreSync';
import { ActiveTask, Category, TaskPreset, TimeLog, LocationItem } from './types';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRESETS,
  DEFAULT_LOCATIONS,
} from './data/defaultData';
import {
  filterLogsByPeriod,
  formatWorkNumber5,
  formatTimeShort,
  isFieldOrInspectionTask,
  calculateCategoryBaselineRate,
  withOngoingActiveLog,
  isAutoMovingLog,
  isKnownSpecificWorkNumber,
  toHHMM,
} from './utils/timeFormat';
import {
  acquireCurrentCoords,
  getCachedCoords,
  isValidCoords,
  reverseGeocodeLocation,
  haversineDistanceMeters,
  useGpsTransitMonitor,
  MOVING_DEST_OPTIONS,
  GpsCoords,
} from './utils/gpsTracker';

const STORAGE_KEYS = {
  CATEGORIES: 'chronolog_categories_v4',
  PRESETS: 'chronolog_presets_v4',
  LOGS: 'chronolog_logs_v4',
  ACTIVE_TASK: 'chronolog_active_task_v4',
  LOCATIONS: 'chronolog_locations_v5',
};

export default function App() {
  // Load initial states from localStorage with automatic merging of new default categories
  const [categories, setCategories] = useState<Category[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CATEGORIES);
      if (stored) {
        const parsed: Category[] = JSON.parse(stored);
        const existingIds = new Set(parsed.map((c) => c.id));
        const missing = DEFAULT_CATEGORIES.filter((c) => !existingIds.has(c.id));
        return missing.length > 0 ? [...parsed, ...missing] : parsed;
      }
      return DEFAULT_CATEGORIES;
    } catch {
      return DEFAULT_CATEGORIES;
    }
  });

  const [presets, setPresets] = useState<TaskPreset[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.PRESETS);
      if (stored) {
        const parsed: TaskPreset[] = JSON.parse(stored);
        const existingIds = new Set(parsed.map((p) => p.id));
        const missing = DEFAULT_PRESETS.filter((p) => !existingIds.has(p.id));
        return missing.length > 0 ? [...parsed, ...missing] : parsed;
      }
      return DEFAULT_PRESETS;
    } catch {
      return DEFAULT_PRESETS;
    }
  });

  const [locations, setLocations] = useState<LocationItem[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.LOCATIONS);
      return stored ? JSON.parse(stored) : DEFAULT_LOCATIONS;
    } catch {
      return DEFAULT_LOCATIONS;
    }
  });

  const [logs, setLogs] = useState<TimeLog[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.LOGS);
      if (stored) {
        const parsed: TimeLog[] = JSON.parse(stored);
        // 例題・サンプルデータ(sample-*)は混乱を防ぐため除外
        return parsed
          .filter((l) => !l.id?.startsWith('sample-'))
          .map((l) =>
            l.memo?.includes('次の大きな移動まで継続')
              ? {
                  ...l,
                  taskName: '現地滞在作業',
                  memo: l.memo
                    .replace(/移動先から開始（([^）]*?)・次の大きな移動まで継続）/g, '現地滞在作業（$1）')
                    .replace(/・?次の大きな移動まで継続/g, '現地滞在作業'),
                }
              : l
          );
      }
      return [];
    } catch {
      return [];
    }
  });

  // Active task is ALWAYS running (中断しない・計測中なし)
  // 例題・サンプルのタスク内容や場所は勝手に作成しない
  const [activeTask, setActiveTask] = useState<ActiveTask>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.ACTIVE_TASK);
      if (stored) {
        const parsed = JSON.parse(stored);
        // 過去のサンプルダミーデータが残っている場合はクリーンな状態にリセット
        if (parsed.memo === '定期検針実施中' || parsed.location === '中央区第1検針地区') {
          return {
            categoryId: 'office',
            taskName: '業務開始（作業選択待ち）',
            startTime: Date.now(),
            location: '',
            memo: '',
          };
        }
        return parsed;
      }
    } catch {
      // fallback
    }
    // Clean initial task: 例題やダミーは勝手に作成しない
    return {
      categoryId: 'office',
      taskName: '業務開始（作業選択待ち）',
      startTime: Date.now(),
      location: '',
      memo: '',
    };
  });

  // Navigation tab state
  const [activeTab, setActiveTab] = useState<AppTab>('tracker');

  // Modals state
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<TimeLog | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isWorkerProfileOpen, setIsWorkerProfileOpen] = useState(false);
  const [isNativeGuideOpen, setIsNativeGuideOpen] = useState(false);
  const [mapPreviewTarget, setMapPreviewTarget] = useState<{
    locationName?: string;
    coordinates?: { latitude: number; longitude: number; accuracy?: number } | null;
    title?: string;
  } | null>(null);

  // View mode: 'app' (worker punch app) or 'admin' (admin dashboard)
  const [viewMode, setViewMode] = useState<'app' | 'admin'>('app');
  const { user, userProfile, workerDisplayName } = useAuth();
  const { openConfirm, dialogProps } = useConfirmDialog();
  const cloudKnownIdsRef = useRef<Set<string>>(new Set());
  const recentlyDeletedIdsRef = useRef<Map<string, number>>(new Map());

  const activeWorkerUid = useMemo(() => {
    if (user?.uid) return user.uid;
    if (userProfile?.id) return userProfile.id;
    let local = localStorage.getItem('chronolog_active_worker_id') || localStorage.getItem('chronolog_worker_uid');
    if (!local) {
      local = `worker_${Math.random().toString(36).substring(2, 9)}`;
      localStorage.setItem('chronolog_worker_uid', local);
    }
    return local;
  }, [user?.uid, userProfile?.id]);

  const getWorkerUid = () => activeWorkerUid;

  const handleRecordCompletedLog = (completedLog: TimeLog) => {
    setLogs((prev) => [completedLog, ...prev]);
    syncWorkLogToCloud(completedLog, getWorkerUid(), workerDisplayName);
  };

  // Real-time dual sync: merge logs recorded on Native App / other browser tabs for this worker
  useEffect(() => {
    if (!activeWorkerUid) return;
    cloudKnownIdsRef.current = new Set();

    const unsub = subscribeToWorkerWorkLogs(activeWorkerUid, (cloudLogs, fromCache) => {
      const now = Date.now();
      for (const [id, deletedAt] of recentlyDeletedIdsRef.current.entries()) {
        if (now - deletedAt > 15_000) {
          recentlyDeletedIdsRef.current.delete(id);
        }
      }

      const incomingMap = new Map<string, TimeLog>();
      for (const cl of cloudLogs) {
        if (!recentlyDeletedIdsRef.current.has(cl.id)) {
          incomingMap.set(cl.id, cl);
        }
      }

      setLogs((prev) => {
        const mergedMap = new Map<string, TimeLog>();
        for (const [id, item] of incomingMap.entries()) {
          mergedMap.set(id, item);
        }
        for (const localLog of prev) {
          if (recentlyDeletedIdsRef.current.has(localLog.id)) continue;
          if (mergedMap.has(localLog.id)) continue;
          // Keep unsynced local-only logs unless we know it was previously in cloud and deleted from another device
          const wasKnownInCloud = !fromCache && cloudKnownIdsRef.current.has(localLog.id);
          if (!wasKnownInCloud) {
            mergedMap.set(localLog.id, localLog);
          }
        }
        return Array.from(mergedMap.values()).sort((a, b) => b.startTime - a.startTime);
      });

      if (!fromCache) {
        cloudKnownIdsRef.current = new Set(cloudLogs.map((c) => c.id));
      }
    });

    return () => unsub();
  }, [activeWorkerUid]);

  const createInput00053Log = (
    startTime: number,
    endTime: number,
    durationMinutes: number,
    location: string,
    coordinates: TimeLog['coordinates'],
    memo: string
  ): TimeLog => ({
    id: `log-${endTime}-input-${Math.random().toString(36).substring(2, 6)}`,
    categoryId: 'office',
    taskName: '入力',
    startTime,
    endTime,
    durationMinutes,
    location,
    coordinates,
    workNumber: '00053',
    memo,
    motionActiveMinutes: durationMinutes,
    motionPercentage: 50,
    motionDetected: true,
  });

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(categories));
    } catch (e) {
      console.warn(e);
    }
  }, [categories]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PRESETS, JSON.stringify(presets));
    } catch (e) {
      console.warn(e);
    }
  }, [presets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.LOCATIONS, JSON.stringify(locations));
    } catch (e) {
      console.warn(e);
    }
  }, [locations]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(logs));
    } catch (e) {
      console.warn(e);
    }
  }, [logs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_TASK, JSON.stringify(activeTask));
    } catch (e) {
      console.warn(e);
    }
  }, [activeTask]);

  // Today log count for badge
  const todayLogs = filterLogsByPeriod(logs, 'today');

  // Most recent known site/project workNumber from previous logs (汎用番号00001等は除外)
  const lastWorkNumber = useMemo(() => {
    const fieldLog = logs.find(
      (l) =>
        (l.categoryId === 'field' || l.categoryId === 'inspection' || l.taskName.includes('作業')) &&
        isKnownSpecificWorkNumber(l.workNumber)
    );
    return fieldLog?.workNumber ? formatWorkNumber5(fieldLog.workNumber) : '11011';
  }, [logs]);

  // Location management handlers
  const handleAddLocation = (loc: Omit<LocationItem, 'id'>) => {
    const newLoc: LocationItem = {
      ...loc,
      id: `loc-${Date.now()}`,
    };
    if (newLoc.isDefault) {
      setLocations((prev) => [newLoc, ...prev.map((l) => ({ ...l, isDefault: false }))]);
    } else {
      setLocations((prev) => [...prev, newLoc]);
    }
  };

  const handleUpdateLocation = (id: string, updated: Partial<LocationItem>) => {
    setLocations((prev) =>
      prev.map((l) => {
        if (l.id === id) {
          return { ...l, ...updated };
        }
        if (updated.isDefault) {
          return { ...l, isDefault: false };
        }
        return l;
      })
    );
  };

  const handleDeleteLocation = (id: string) => {
    setLocations((prev) => prev.filter((l) => l.id !== id));
  };

  const handleReorderLocations = (newOrder: LocationItem[]) => {
    setLocations(newOrder);
  };

  const handleSetDefaultLocation = (id: string) => {
    setLocations((prev) =>
      prev.map((l) => ({ ...l, isDefault: l.id === id }))
    );
  };

  const handleResetDefaultLocations = () => {
    setLocations(DEFAULT_LOCATIONS);
  };

  // Real-time active task inclusion in reports & analytics so nothing is omitted
  const logsForReport = useMemo(
    () => withOngoingActiveLog(logs, activeTask, 'active-ongoing-report'),
    [logs, activeTask]
  );

  // Cache recent reverse-geocoded point and pre-move location/workNumber
  const lastGeocodeCacheRef = useRef<{ coords: GpsCoords; address: string; at: number } | null>(null);
  const preMoveWorkNumberRef = useRef<string | undefined>(undefined);
  const preMoveLocationRef = useRef<string | undefined>(undefined);

  const resolveFastLocationLabel = useCallback((coords?: GpsCoords | null): string => {
    const cachedGeo = lastGeocodeCacheRef.current;
    if (
      coords &&
      isValidCoords(coords) &&
      cachedGeo &&
      Date.now() - cachedGeo.at < 300_000 &&
      haversineDistanceMeters(cachedGeo.coords, coords) < 80 &&
      cachedGeo.address !== '不明'
    ) {
      return cachedGeo.address;
    }
    if (
      activeTask.location &&
      activeTask.location !== '移動中' &&
      activeTask.location !== '不明' &&
      activeTask.location !== '現在地取得中...' &&
      activeTask.location !== '現在地確認中...'
    ) {
      return activeTask.location;
    }
    if (
      preMoveLocationRef.current &&
      preMoveLocationRef.current !== '移動中' &&
      preMoveLocationRef.current !== '不明'
    ) {
      return preMoveLocationRef.current;
    }
    return '不明';
  }, [activeTask.location]);

  const [gpsLoadState, setGpsLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [gpsLoadError, setGpsLoadError] = useState<string | null>(null);
  const [gpsBlockedByIframe, setGpsBlockedByIframe] = useState<boolean>(false);
  const activeLocationRef = useRef<string>(activeTask.location || '');
  activeLocationRef.current = activeTask.location || '';
  const activeCoordsRef = useRef<GpsCoords | null | undefined>(activeTask.coordinates);
  activeCoordsRef.current = activeTask.coordinates;
  const activeTaskNameRef = useRef<string>(activeTask.taskName || '');
  activeTaskNameRef.current = activeTask.taskName || '';

  const isAutoReplaceableLocation = (loc?: string | null, isStandbyNoCoords: boolean = false): boolean => {
    const val = (loc || '').trim();
    if (isStandbyNoCoords && val === '本社オフィス') return true;
    return (
      !val ||
      val === '不明' ||
      val === '現在地取得中...' ||
      val === '現在地確認中...' ||
      val.startsWith('📍')
    );
  };

  const handleSyncContinuousCoords = useCallback((coords: GpsCoords) => {
    if (!isValidCoords(coords)) return;
    setGpsLoadState('ready');
    setGpsLoadError(null);
    setGpsBlockedByIframe(false);

    const hadValidCoordsBefore = isValidCoords(activeCoordsRef.current);
    const currentLoc = activeLocationRef.current;
    const currentTaskName = activeTaskNameRef.current;
    const isStandbyNoCoords =
      !hadValidCoordsBefore &&
      (currentTaskName.includes('選択待ち') || currentTaskName.includes('退勤'));

    setActiveTask((prev) => ({
      ...prev,
      coordinates: coords,
    }));

    if (!isAutoReplaceableLocation(currentLoc, isStandbyNoCoords) || currentLoc === '移動中') {
      return;
    }

    const cachedGeo = lastGeocodeCacheRef.current;
    if (
      cachedGeo &&
      Date.now() - cachedGeo.at < 180_000 &&
      haversineDistanceMeters(cachedGeo.coords, coords) < 60 &&
      cachedGeo.address !== '不明'
    ) {
      setActiveTask((prev) => {
        const standby =
          !hadValidCoordsBefore &&
          (prev.taskName.includes('選択待ち') || prev.taskName.includes('退勤'));
        return isAutoReplaceableLocation(prev.location, standby) && prev.location !== '移動中'
          ? { ...prev, coordinates: coords, location: cachedGeo.address }
          : prev;
      });
      return;
    }

    void reverseGeocodeLocation(coords.latitude, coords.longitude).then((addr) => {
      if (!addr || addr === '不明') return;
      lastGeocodeCacheRef.current = { coords, address: addr, at: Date.now() };
      setActiveTask((prev) => {
        const standby =
          !hadValidCoordsBefore &&
          (prev.taskName.includes('選択待ち') || prev.taskName.includes('退勤'));
        return isAutoReplaceableLocation(prev.location, standby) && prev.location !== '移動中'
          ? { ...prev, location: addr }
          : prev;
      });
    });
  }, []);

  const refreshCurrentLocationNow = useCallback(async () => {
    setGpsLoadState('loading');
    setGpsLoadError(null);
    const res = await acquireCurrentCoords({
      preferHighAccuracy: true,
      allowCachedFallback: true,
      allowIpFallback: false,
    });
    if (res.coords && isValidCoords(res.coords)) {
      handleSyncContinuousCoords(res.coords);
    } else {
      setGpsLoadState('error');
      setGpsBlockedByIframe(Boolean(res.blockedByIframe));
      setGpsLoadError(
        res.errorMessage || '現在地を取得できませんでした。位置情報設定をご確認ください。'
      );
    }
  }, [handleSyncContinuousCoords]);

  useEffect(() => {
    void refreshCurrentLocationNow();
  }, [refreshCurrentLocationNow]);

  /**
   * 打刻時に位置情報を常時読み込み、完了ログおよび稼働中タスクへ座標・住所を反映する
   */
  const refreshLocationAtPunch = useCallback(
    async (
      targetLogId?: string,
      allowUpdateLocationName: boolean = true,
      fallbackCoords?: GpsCoords | null
    ) => {
      const defaultLoc = locations.find((l) => l.isDefault)?.name || (locations[0]?.name) || '本社オフィス';
      const res = await acquireCurrentCoords({
        preferHighAccuracy: true,
        allowCachedFallback: false,
        allowIpFallback: false,
      });
      const candidateCoords =
        res.coords && res.source !== 'ip'
          ? res.coords
          : isValidCoords(fallbackCoords)
          ? fallbackCoords
          : getCachedCoords();
      if (!candidateCoords || !isValidCoords(candidateCoords)) {
        if (res.errorMessage) {
          setGpsLoadState('error');
          setGpsLoadError(res.errorMessage);
        }
        setActiveTask((prev) =>
          prev.location === '現在地取得中...' || prev.location === '現在地確認中...'
            ? { ...prev, location: defaultLoc }
            : prev
        );
        return;
      }

      setGpsLoadState('ready');
      setGpsLoadError(null);
      const freshCoords = candidateCoords;
      const cachedGeo = lastGeocodeCacheRef.current;
      let resolvedAddr = '不明';

      if (
        cachedGeo &&
        Date.now() - cachedGeo.at < 120_000 &&
        haversineDistanceMeters(cachedGeo.coords, freshCoords) < 40
      ) {
        resolvedAddr = cachedGeo.address;
      } else {
        resolvedAddr = await reverseGeocodeLocation(freshCoords.latitude, freshCoords.longitude);
        if (resolvedAddr !== '不明') {
          lastGeocodeCacheRef.current = {
            coords: freshCoords,
            address: resolvedAddr,
            at: Date.now(),
          };
        }
      }

      setActiveTask((prev) => {
        const isAutoLoc = isAutoReplaceableLocation(prev.location);
        const nextLoc =
          allowUpdateLocationName &&
          isAutoLoc &&
          prev.location !== '移動中' &&
          resolvedAddr &&
          resolvedAddr !== '不明'
            ? resolvedAddr
            : prev.location === '現在地取得中...' || prev.location === '現在地確認中...'
            ? defaultLoc
            : prev.location;
        return {
          ...prev,
          coordinates: freshCoords,
          location: nextLoc,
        };
      });

      if (targetLogId) {
        setLogs((prev) =>
          prev.map((l) => {
            if (l.id !== targetLogId) return l;
            const isAutoLogLoc = isAutoReplaceableLocation(l.location);
            const nextLoc =
              allowUpdateLocationName &&
              isAutoLogLoc &&
              l.location !== '移動中' &&
              resolvedAddr &&
              resolvedAddr !== '不明'
                ? resolvedAddr
                : l.location === '現在地取得中...' || l.location === '現在地確認中...'
                ? defaultLoc
                : l.location;
            const updated: TimeLog = {
              ...l,
              coordinates: freshCoords,
              location: nextLoc,
            };
            syncWorkLogToCloud(updated, getWorkerUid(), workerDisplayName);
            return updated;
          })
        );
      }
    },
    [locations, workerDisplayName]
  );


  /**
   * 3. Direct Punch Handler: One-tap stamp & immediate assignment
   * ユーザー要件:
   * - 選択した時間をさかのぼって記録する (例: 30分を選択して移動を押した場合は30分前から移動していたこととして記録)
   * - 現場・点検系統はすべて5桁の数字を持つ、持たない場合自由記入にて残す
   * - スマホの動きを検知してその時間稼働していたかを記録
   */
  const handlePunchTask = (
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
  ) => {
    const now = timestamp || Date.now();
    // 30分を選択して移動を押した場合は30分前から移動していたこととして記録する
    const retroactiveMs = (retroactiveMinutes && retroactiveMinutes > 0) ? retroactiveMinutes * 60 * 1000 : 0;
    const newStartTime = now - retroactiveMs;

    // Finish previous task up to newStartTime (30分前)
    if (!activeTask.taskName.includes('選択中')) {
      const prevStartTime = activeTask.startTime;
      const prevEndTime = newStartTime;

      const duration = Math.max(
        1,
        Math.round((prevEndTime - prevStartTime) / (60 * 1000))
      );

      const adjustedPrevStartTime = prevStartTime < prevEndTime ? prevStartTime : prevEndTime - 60000;

      // Calculate motion detection statistics (稼働強度の累積と時間による算出)
      const baselineRate = calculateCategoryBaselineRate(activeTask.categoryId, activeTask.taskName);
      const motionPct = motionPercentage !== undefined && motionPercentage > 0
        ? motionPercentage
        : baselineRate;
      const motionMins = motionActiveMinutes !== undefined
        ? motionActiveMinutes
        : Math.max(1, Math.round(duration * (motionPct / 100)));
      const isMotion = motionDetected !== undefined ? motionDetected : (motionPct >= 20);

      const immediateCoords = coordinates || activeTask.coordinates || getCachedCoords() || undefined;
      const completedLog: TimeLog = {
        id: `log-${now}-${Math.random().toString(36).substring(2, 6)}`,
        categoryId: activeTask.categoryId,
        taskName: activeTask.taskName,
        startTime: adjustedPrevStartTime,
        endTime: prevEndTime,
        durationMinutes: duration,
        location: activeTask.location || location,
        coordinates: immediateCoords,
        meterBlocks: activeTask.meterBlocks,
        workNumber: activeTask.workNumber,
        memo: activeTask.memo,
        tags: activeTask.tags,
        motionActiveMinutes: motionMins,
        motionPercentage: motionPct,
        motionDetected: isMotion,
      };
      handleRecordCompletedLog(completedLog);

      // ユーザー要件: 移動は10015、現地滞在作業は10011（または判明している番号）、現場・点検は5桁（不明時は11011）
      const isFieldOrInspection = isFieldOrInspectionTask(categoryId, taskName);
      const explicitWorkNum = workNumber && workNumber.trim() ? formatWorkNumber5(workNumber.trim()) : undefined;

      const finalWorkNum =
        explicitWorkNum !== undefined
          ? explicitWorkNum
          : categoryId === 'transit' || taskName === '移動'
          ? '10015'
          : taskName.includes('現地滞在')
          ? '10011'
          : isFieldOrInspection
          ? (lastWorkNumber || '11011')
          : undefined;

      const retroNote = retroactiveMinutes ? `${retroactiveMinutes}分さかのぼり記録` : '';
      const finalMemo = memo ? `${memo}${retroNote ? ` (${retroNote})` : ''}` : retroNote;
      const canCarryLoc =
        !isAutoReplaceableLocation(activeTask.location) &&
        activeTask.location !== '移動中' &&
        !activeTask.taskName.includes('退勤');
      const nextLoc = location || (canCarryLoc ? activeTask.location : '');

      setActiveTask({
        categoryId,
        taskName,
        startTime: newStartTime, // 30分前から開始していたこととして記録
        location: nextLoc,
        coordinates: immediateCoords,
        meterBlocks: categoryId === 'meter' && taskName === '検針' ? (meterBlocks || [1, 2, 3]) : undefined,
        workNumber: finalWorkNum,
        memo: finalMemo,
        motionActiveSeconds: 0,
        motionTrackingEnabled: true,
      });

      void refreshLocationAtPunch(completedLog.id, !location);
      return;
    }

    const immediateCoords = coordinates || activeTask.coordinates || getCachedCoords() || undefined;

    // ユーザー要件: 移動は10015、現地滞在作業は10011（または判明している番号）、現場・点検は5桁（不明時は11011）
    const isFieldOrInspection = isFieldOrInspectionTask(categoryId, taskName);
    const explicitWorkNum = workNumber && workNumber.trim() ? formatWorkNumber5(workNumber.trim()) : undefined;

    const finalWorkNum =
      explicitWorkNum !== undefined
        ? explicitWorkNum
        : categoryId === 'transit' || taskName === '移動'
        ? '10015'
        : taskName.includes('現地滞在')
        ? '10011'
        : isFieldOrInspection
        ? (lastWorkNumber || '11011')
        : undefined;

    const retroNote = retroactiveMinutes ? `${retroactiveMinutes}分さかのぼり記録` : '';
    const finalMemo = memo ? `${memo}${retroNote ? ` (${retroNote})` : ''}` : retroNote;
    const canCarryLoc =
      !isAutoReplaceableLocation(activeTask.location) &&
      activeTask.location !== '移動中' &&
      !activeTask.taskName.includes('退勤');
    const nextLoc = location || (canCarryLoc ? activeTask.location : '');

    setActiveTask({
      categoryId,
      taskName,
      startTime: newStartTime, // 30分前から開始していたこととして記録
      location: nextLoc,
      coordinates: immediateCoords,
      meterBlocks: categoryId === 'meter' && taskName === '検針' ? (meterBlocks || [1, 2, 3]) : undefined,
      workNumber: finalWorkNum,
      memo: finalMemo,
      motionActiveSeconds: 0,
      motionTrackingEnabled: true,
    });

    void refreshLocationAtPunch(undefined, !location);
  };

  /**
   * 4. 12コマ盤: 【今終了した作業】を打刻
   * ユーザー要件:
   * - 今終了した作業に指定
   * - 稼働率は稼働強度の累積と時間にて計算する（100%固定バグを解消）
   */
  const handlePunchFinishedTask = (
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
  ) => {
    const now = finishedTask.endTime || Date.now();
    const prevStartTime = finishedTask.startTime || (finishedTask.durationMinutes ? now - finishedTask.durationMinutes * 60 * 1000 : activeTask.startTime);
    const durationMinutes = finishedTask.durationMinutes || Math.max(1, Math.round((now - prevStartTime) / (60 * 1000)));

    // 区間累計平均稼働率 (稼働強度の累積と時間にて算出)
    const baselineRate = calculateCategoryBaselineRate(finishedTask.categoryId, finishedTask.taskName);
    const intervalOperatingRate = finishedTask.motionPercentage !== undefined && finishedTask.motionPercentage > 0
      ? finishedTask.motionPercentage
      : baselineRate;

    const activeMins = finishedTask.motionActiveMinutes !== undefined
      ? finishedTask.motionActiveMinutes
      : Math.max(1, Math.round(durationMinutes * (intervalOperatingRate / 100)));

    const isFieldOrInsp = isFieldOrInspectionTask(finishedTask.categoryId, finishedTask.taskName);
    const explicitWorkNum =
      finishedTask.workNumber && finishedTask.workNumber.trim()
        ? formatWorkNumber5(finishedTask.workNumber.trim())
        : undefined;

    const finalWorkNum =
      explicitWorkNum !== undefined
        ? explicitWorkNum
        : isFieldOrInsp
        ? (lastWorkNumber || '11011')
        : undefined;

    const immediateCoords =
      finishedTask.coordinates || activeTask.coordinates || getCachedCoords() || undefined;

    const completedLog: TimeLog = {
      id: `log-${now}-${Math.random().toString(36).substring(2, 6)}`,
      categoryId: finishedTask.categoryId,
      taskName: finishedTask.taskName,
      startTime: prevStartTime,
      endTime: now,
      durationMinutes,
      location: finishedTask.location || activeTask.location || (locations[0]?.name) || '本社オフィス',
      coordinates: immediateCoords,
      meterBlocks: finishedTask.meterBlocks || (finishedTask.categoryId === 'meter' ? [1, 2, 3] : undefined),
      workNumber: finalWorkNum,
      memo: finishedTask.memo || activeTask.memo || '',
      tags: activeTask.tags,
      motionActiveMinutes: activeMins,
      motionPercentage: intervalOperatingRate,
      motionDetected: true,
    };

    handleRecordCompletedLog(completedLog);

    // ユーザー要件: 場所の記入や5桁数字記入等する際は入力時間とし入力00053として時間を計測し自動反映し報告に記載する。追加作業を伴わず計測打刻
    if (finishedTask.inputElapsedMs && finishedTask.inputElapsedMs >= 3000) {
      const inputDurationMins = Math.max(1, Math.round(finishedTask.inputElapsedMs / (60 * 1000)));
      handleRecordCompletedLog(
        createInput00053Log(
          now,
          now + inputDurationMins * 60 * 1000,
          inputDurationMins,
          finishedTask.location || activeTask.location || '本社オフィス',
          immediateCoords,
          '場所・5桁数字の記入入力'
        )
      );
    }

    // 次に開始する作業 (表示順はあとです)
    const nextCat = nextTask?.categoryId || 'field';
    const nextName = nextTask?.taskName || '作業中';
    const nextWorkNum = nextTask?.workNumber || finalWorkNum;
    const nextStartTime = finishedTask.inputElapsedMs && finishedTask.inputElapsedMs >= 3000
      ? now + Math.max(1, Math.round(finishedTask.inputElapsedMs / (60 * 1000))) * 60 * 1000
      : now;

    setActiveTask({
      categoryId: nextCat,
      taskName: nextName,
      startTime: nextStartTime,
      location: finishedTask.location || activeTask.location,
      coordinates: immediateCoords,
      meterBlocks: nextTask?.meterBlocks,
      workNumber: nextWorkNum,
      memo: '',
      motionActiveSeconds: 0,
      motionTrackingEnabled: true,
    });

    void refreshLocationAtPunch(completedLog.id, !finishedTask.location);
  };

  /**
   * 移動モード: GPSに大きな動きがあった場合、その開始時刻で「移動(10015)」を自動開始する
   */
  const handleAutoGpsMovingStart = (
    departureTime: number,
    coords: { latitude: number; longitude: number; accuracy?: number }
  ) => {
    const safeStart = departureTime || Date.now();
    if (isKnownSpecificWorkNumber(activeTask.workNumber)) {
      preMoveWorkNumberRef.current = activeTask.workNumber;
    } else if (activeTask.categoryId !== 'transit') {
      preMoveWorkNumberRef.current = undefined;
    }
    if (
      activeTask.location &&
      activeTask.location !== '移動中' &&
      activeTask.location !== '不明' &&
      activeTask.location !== '現在地取得中...'
    ) {
      preMoveLocationRef.current = activeTask.location;
    }

    if (activeTask.categoryId === 'transit') {
      setActiveTask((prev) => ({
        ...prev,
        workNumber:
          prev.workNumber && prev.workNumber !== '00051' ? prev.workNumber : '10015',
        coordinates: isValidCoords(coords) ? coords : prev.coordinates,
        tags: Array.from(new Set([...(prev.tags || []), 'gps-auto-moving'])),
        memo: prev.memo || '移動モード（移動計測中）',
      }));
      return;
    }

    if (
      !activeTask.taskName.includes('選択中') &&
      !activeTask.taskName.includes('選択待ち')
    ) {
      const prevStart = activeTask.startTime;
      const adjustedPrevStart = prevStart < safeStart ? prevStart : safeStart - 60000;
      const duration = Math.max(1, Math.round((safeStart - adjustedPrevStart) / 60000));
      const baselineRate = calculateCategoryBaselineRate(activeTask.categoryId, activeTask.taskName);
      const motionMins = Math.max(1, Math.round(duration * (baselineRate / 100)));

      const completedLog: TimeLog = {
        id: `log-${safeStart}-${Math.random().toString(36).substring(2, 6)}`,
        categoryId: activeTask.categoryId,
        taskName: activeTask.taskName,
        startTime: adjustedPrevStart,
        endTime: safeStart,
        durationMinutes: duration,
        location: activeTask.location || locations.find((l) => l.isDefault)?.name || '本社オフィス',
        coordinates: activeTask.coordinates,
        meterBlocks: activeTask.meterBlocks,
        workNumber: activeTask.workNumber,
        memo: activeTask.memo,
        tags: activeTask.tags,
        motionActiveMinutes: motionMins,
        motionPercentage: baselineRate,
        motionDetected: baselineRate >= 20,
      };
      handleRecordCompletedLog(completedLog);
    }

    setActiveTask({
      categoryId: 'transit',
      taskName: '移動',
      startTime: safeStart,
      location: '移動中',
      coordinates: coords,
      workNumber: '10015',
      memo: '移動モード（移動開始）',
      tags: ['gps-auto-moving'],
      motionActiveSeconds: 0,
      motionTrackingEnabled: true,
    });
  };

  /**
   * 移動モード: 到着地点を自動記録して移動(10015)を確定し、現地滞在作業(10011または判明番号)を開始する
   */
  const handleAutoGpsArrival = (
    arrivalTime: number,
    arrivalCoords: { latitude: number; longitude: number; accuracy?: number },
    arrivedLocation: string,
    nextWork: { categoryId: string; taskName: string; workNumber?: string },
    treatUnmovedAsStay: boolean = false
  ): string | undefined => {
    const safeArrival = arrivalTime > activeTask.startTime ? arrivalTime : Date.now();
    const isTransit = activeTask.categoryId === 'transit';
    let createdLogId: string | undefined;

    const knownStayWorkNum = isKnownSpecificWorkNumber(preMoveWorkNumberRef.current)
      ? preMoveWorkNumberRef.current
      : undefined;

    const resolveNextWorkNumber = (): string | undefined => {
      if (nextWork.taskName.includes('現地滞在')) {
        return knownStayWorkNum || '10011';
      }
      const explicitNum =
        nextWork.workNumber && nextWork.workNumber.trim()
          ? formatWorkNumber5(nextWork.workNumber.trim())
          : undefined;
      if (explicitNum !== undefined) return explicitNum;
      if (isFieldOrInspectionTask(nextWork.categoryId, nextWork.taskName)) {
        return knownStayWorkNum || lastWorkNumber || '11011';
      }
      if (nextWork.categoryId === 'meter') return '00039';
      return undefined;
    };

    const resolvedStayNum = resolveNextWorkNumber();

    if (
      !activeTask.taskName.includes('選択中') &&
      !activeTask.taskName.includes('選択待ち')
    ) {
      const adjustedStart = activeTask.startTime < safeArrival ? activeTask.startTime : safeArrival - 60000;
      const duration = Math.max(1, Math.round((safeArrival - adjustedStart) / 60000));
      const logCatId = treatUnmovedAsStay && isTransit ? nextWork.categoryId : activeTask.categoryId;
      const logTaskName = treatUnmovedAsStay && isTransit ? nextWork.taskName : activeTask.taskName;
      const baselineRate = calculateCategoryBaselineRate(logCatId, logTaskName);
      const motionMins = Math.max(1, Math.round(duration * (baselineRate / 100)));
      createdLogId = `log-${safeArrival}-${Math.random().toString(36).substring(2, 6)}`;

      const transitWorkNum =
        activeTask.workNumber && activeTask.workNumber !== '00051'
          ? activeTask.workNumber
          : '10015';

      const completedLog: TimeLog = {
        id: createdLogId,
        categoryId: logCatId,
        taskName: logTaskName,
        startTime: adjustedStart,
        endTime: safeArrival,
        durationMinutes: duration,
        location: isTransit ? arrivedLocation : (activeTask.location || arrivedLocation),
        coordinates: arrivalCoords,
        meterBlocks: activeTask.meterBlocks,
        workNumber:
          treatUnmovedAsStay && isTransit
            ? resolvedStayNum || '10011'
            : isTransit
            ? transitWorkNum
            : activeTask.workNumber,
        memo:
          treatUnmovedAsStay && isTransit
            ? arrivedLocation !== '不明' && arrivedLocation !== '現在地取得中...'
              ? `現地滞在作業（${arrivedLocation}）`
              : '現地滞在作業'
            : isTransit
            ? arrivedLocation !== '不明' && arrivedLocation !== '現在地取得中...'
              ? `到着地点: ${arrivedLocation}（移動モード自動記録）`
              : '移動モード記録'
            : activeTask.memo,
        tags: ['gps-auto-moving'],
        motionActiveMinutes: motionMins,
        motionPercentage: baselineRate,
        motionDetected: baselineRate >= 20,
      };
      handleRecordCompletedLog(completedLog);
    }

    setActiveTask({
      categoryId: nextWork.categoryId,
      taskName: nextWork.taskName,
      startTime: safeArrival,
      location: arrivedLocation,
      coordinates: arrivalCoords,
      meterBlocks: nextWork.categoryId === 'meter' ? [1, 2, 3] : undefined,
      workNumber: resolvedStayNum,
      memo:
        arrivedLocation && arrivedLocation !== '不明' && arrivedLocation !== '現在地取得中...'
          ? `現地滞在作業（${arrivedLocation}）`
          : '現地滞在作業',
      tags: ['gps-auto-moving'],
      motionActiveSeconds: 0,
      motionTrackingEnabled: true,
    });
    return createdLogId;
  };

  /**
   * 移動モード: 実際に閾値以上の移動が発生せず同地点にとどまっている場合、
   * 偽の「移動(10015)」を記録せず「現地滞在作業(10011または判明番号)」へ切替える
   */
  const handleStationaryStayDetected = (startedAt: number, coords: GpsCoords) => {
    const fastLabel = resolveFastLocationLabel(coords);
    const stayWorkNum = isKnownSpecificWorkNumber(preMoveWorkNumberRef.current)
      ? preMoveWorkNumberRef.current
      : '10011';
    const selectedDest =
      MOVING_DEST_OPTIONS.find((opt) => opt.key === movingDestKey) || MOVING_DEST_OPTIONS[0];
    const stayTaskName = selectedDest.taskName || '現地滞在作業';
    const stayCatId = selectedDest.categoryId || 'field';

    setActiveTask((prev) => ({
      ...prev,
      categoryId: stayCatId,
      taskName: stayTaskName,
      startTime: prev.categoryId === 'transit' ? prev.startTime : startedAt,
      location: fastLabel,
      coordinates: isValidCoords(coords) ? coords : prev.coordinates,
      workNumber: stayTaskName.includes('現地滞在')
        ? stayWorkNum
        : selectedDest.workNumber || stayWorkNum,
      memo:
        fastLabel !== '不明'
          ? `現地滞在作業（${fastLabel}）`
          : '現地滞在作業',
      tags: ['gps-auto-moving'],
    }));

    if (fastLabel === '不明' && isValidCoords(coords)) {
      void reverseGeocodeLocation(coords.latitude, coords.longitude).then((addr) => {
        if (!addr || addr === '不明') return;
        lastGeocodeCacheRef.current = { coords, address: addr, at: Date.now() };
        setActiveTask((prev) => ({
          ...prev,
          location: prev.location === '不明' ? addr : prev.location,
          memo: prev.memo === '現地滞在作業' ? `現地滞在作業（${addr}）` : prev.memo,
        }));
      });
    }

    setMovingBannerToast(
      `移動なしの滞在を確認：「${stayTaskName} (No.${stayWorkNum})」へ切替えました`
    );
    setTimeout(() => setMovingBannerToast(null), 5000);
  };

  // App-level persistent Moving Mode (どのタブへ移動してもGPS監視が継続する)
  const [movingModeEnabled, setMovingModeEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('chrono_moving_mode_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const [movingThresholdMeters, setMovingThresholdMeters] = useState<number>(() => {
    try {
      const val = Number(localStorage.getItem('chrono_moving_threshold_m'));
      return [100, 500, 1000].includes(val) ? val : 100;
    } catch {
      return 100;
    }
  });
  const [movingDwellMinutes, setMovingDwellMinutes] = useState<number>(() => {
    try {
      const val = Number(localStorage.getItem('chrono_moving_dwell_min'));
      return [2, 5, 10].includes(val) ? val : 2;
    } catch {
      return 2;
    }
  });
  const [movingDestKey, setMovingDestKey] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('chrono_moving_dest_preset');
      if (!saved || saved === 'field:作業') return 'field:現地滞在作業';
      return saved;
    } catch {
      return 'field:現地滞在作業';
    }
  });
  const [movingBannerToast, setMovingBannerToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('chrono_moving_mode_enabled', String(movingModeEnabled));
      localStorage.setItem('chrono_moving_threshold_m', String(movingThresholdMeters));
      localStorage.setItem('chrono_moving_dwell_min', String(movingDwellMinutes));
      localStorage.setItem('chrono_moving_dest_preset', movingDestKey);
    } catch {
      // ignore storage quota errors
    }
  }, [
    movingModeEnabled,
    movingThresholdMeters,
    movingDwellMinutes,
    movingDestKey,
  ]);

  const isMovingTaskActive =
    activeTask.categoryId === 'transit' && Boolean(activeTask.tags?.includes('gps-auto-moving'));

  const gpsMonitor = useGpsTransitMonitor({
    enabled: movingModeEnabled,
    isMovingTaskActive,
    movingStartedAt: activeTask.startTime,
    thresholdMeters: movingThresholdMeters,
    dwellMs: Math.round(movingDwellMinutes * 60 * 1000),
    onCoordsUpdate: (coords) => {
      handleSyncContinuousCoords(coords);
    },
    onDepartureDetected: (departureTime: number, coords: GpsCoords) => {
      handleAutoGpsMovingStart(departureTime, coords);
      const timeLabel = formatTimeShort(departureTime);
      setMovingBannerToast(`GPS移動検知（${timeLabel}）：移動(10015)を自動記録開始しました`);
      setTimeout(() => setMovingBannerToast(null), 5000);
    },
    onArrivalDetected: async (arrivalTime: number, coords: GpsCoords) => {
      const resolvedAddr = await reverseGeocodeLocation(coords.latitude, coords.longitude);
      if (resolvedAddr && resolvedAddr !== '不明') {
        lastGeocodeCacheRef.current = { coords, address: resolvedAddr, at: Date.now() };
      }
      const selectedDest =
        MOVING_DEST_OPTIONS.find((opt) => opt.key === movingDestKey) || MOVING_DEST_OPTIONS[0];
      handleAutoGpsArrival(arrivalTime, coords, resolvedAddr, {
        categoryId: selectedDest.categoryId,
        taskName: selectedDest.taskName,
        workNumber: selectedDest.workNumber,
      });
      const timeLabel = formatTimeShort(arrivalTime);
      setMovingBannerToast(
        `到着検知（${timeLabel}）: 「${resolvedAddr}」から「${selectedDest.taskName}」を開始しました`
      );
      setTimeout(() => setMovingBannerToast(null), 6000);
    },
    onStationaryStayDetected: handleStationaryStayDetected,
  });

  const handleToggleMovingMode = () => {
    if (movingModeEnabled) {
      // オフにした瞬間に即座にログを確定・保存し、到着地GPSはバックグラウンドで補完する
      const now = Date.now();
      const provedStationary =
        isValidCoords(gpsMonitor.anchorCoords) &&
        isValidCoords(gpsMonitor.currentCoords) &&
        !gpsMonitor.hasMoved;
      const bestCoords =
        gpsMonitor.currentCoords ||
        activeTask.coordinates ||
        getCachedCoords() || { latitude: 0, longitude: 0 };

      setMovingModeEnabled(false);

      if (activeTask.categoryId === 'transit') {
        const selectedDest =
          MOVING_DEST_OPTIONS.find((opt) => opt.key === movingDestKey) || MOVING_DEST_OPTIONS[0];
        const initialLabel = resolveFastLocationLabel(bestCoords);
        const completedLogId = handleAutoGpsArrival(
          now,
          bestCoords,
          initialLabel,
          {
            categoryId: selectedDest.categoryId,
            taskName: selectedDest.taskName,
            workNumber: selectedDest.workNumber,
          },
          provedStationary
        );
        void refreshLocationAtPunch(completedLogId, true, bestCoords);
      }
    } else {
      // オンにした瞬間に即座に開始する（動かずとどまった場合は自動/終了時に現地滞在作業10011へ変換）
      const now = Date.now();
      const cached = getCachedCoords();
      const initialCoords =
        (isValidCoords(activeTask.coordinates) ? activeTask.coordinates : null) ||
        (isValidCoords(cached) ? cached : null) ||
        undefined;
      handleAutoGpsMovingStart(now, initialCoords || { latitude: 0, longitude: 0 });
      if (!initialCoords) {
        setActiveTask((prev) => ({ ...prev, coordinates: undefined }));
      }
      setMovingModeEnabled(true);
      void refreshLocationAtPunch(undefined, false, initialCoords);
    }
  };

  // Handler: Update active task 現場・点検番号 (5桁または自由記入)
  // ユーザー要件: 場所の記入や5桁数字記入等する際は入力時間とし入力00053として時間を計測し自動反映し報告に記載する。追加作業を伴わず計測打刻
  const handleUpdateActiveWorkNumber = (workNum: string, inputElapsedMs?: number) => {
    const formatted = formatWorkNumber5(workNum);
    const now = Date.now();

    if (inputElapsedMs && inputElapsedMs >= 3000) {
      const inputDurationMins = Math.max(1, Math.round(inputElapsedMs / (60 * 1000)));
      handleRecordCompletedLog(
        createInput00053Log(
          now - inputDurationMins * 60 * 1000,
          now,
          inputDurationMins,
          activeTask.location || '本社オフィス',
          activeTask.coordinates,
          `5桁番号(No.${formatted})の記入入力`
        )
      );
    }

    setActiveTask((prev) => ({
      ...prev,
      workNumber: formatted,
      startTime: inputElapsedMs && inputElapsedMs >= 3000 ? now : prev.startTime,
    }));
  };

  // Handler: Update active task memo
  const handleUpdateActiveMemo = (memo: string) => {
    setActiveTask((prev) => ({ ...prev, memo }));
  };

  // Handler: Update active task location
  // ユーザー要件: 場所の記入や5桁数字記入等する際は入力時間とし入力00053として時間を計測し自動反映し報告に記載する。追加作業を伴わず計測打刻
  const handleUpdateActiveLocation = (
    location: string,
    coordinates?: { latitude: number; longitude: number; accuracy?: number },
    inputElapsedMs?: number
  ) => {
    const now = Date.now();

    if (inputElapsedMs && inputElapsedMs >= 3000) {
      const inputDurationMins = Math.max(1, Math.round(inputElapsedMs / (60 * 1000)));
      handleRecordCompletedLog(
        createInput00053Log(
          now - inputDurationMins * 60 * 1000,
          now,
          inputDurationMins,
          location,
          coordinates,
          `場所(${location})の記入入力`
        )
      );
    }

    setActiveTask((prev) => ({
      ...prev,
      location,
      coordinates: coordinates || prev.coordinates,
      startTime: inputElapsedMs && inputElapsedMs >= 3000 ? now : prev.startTime,
    }));
  };

  // Handler: Finish Day (退勤)
  const handleFinishDay = () => {
    const now = Date.now();
    const duration = Math.max(
      1,
      Math.round((now - activeTask.startTime) / (60 * 1000))
    );
    const immediateCoords = activeTask.coordinates || getCachedCoords() || undefined;

    const completedLog: TimeLog = {
      id: `log-${now}-${Math.random().toString(36).substring(2, 6)}`,
      categoryId: activeTask.categoryId,
      taskName: activeTask.taskName,
      startTime: activeTask.startTime,
      endTime: now,
      durationMinutes: duration,
      location: activeTask.location,
      coordinates: immediateCoords,
      meterBlocks: activeTask.meterBlocks,
      workNumber: activeTask.workNumber,
      memo: activeTask.memo,
      tags: activeTask.tags,
    };

    handleRecordCompletedLog(completedLog);

    // Switch to Standby / 退勤
    setActiveTask({
      categoryId: 'office',
      taskName: '業務終了・退勤済',
      startTime: now,
      location: activeTask.location || '',
      coordinates: immediateCoords,
      memo: '本日の打刻完了',
    });

    void refreshLocationAtPunch(completedLog.id, true, immediateCoords);

    // Automatically open Daily Report modal
    setIsReportModalOpen(true);
  };

  // Handler: Add or edit log from manual modal
  const handleSaveLog = (logData: Omit<TimeLog, 'id'>, editId?: string) => {
    if (editId) {
      const updatedLog: TimeLog = { ...logData, id: editId };
      setLogs((prev) =>
        prev.map((l) => (l.id === editId ? updatedLog : l))
      );
      syncWorkLogToCloud(updatedLog, getWorkerUid(), workerDisplayName);
    } else {
      const newLog: TimeLog = {
        ...logData,
        id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      };
      handleRecordCompletedLog(newLog);
    }
  };

  // Handler: Delete log
  const handleDeleteLog = (id: string) => {
    openConfirm(
      {
        title: '作業記録の削除',
        message: 'この作業記録を削除しますか？',
        confirmLabel: '削除する',
        tone: 'danger',
      },
      () => {
        recentlyDeletedIdsRef.current.set(id, Date.now());
        setLogs((prev) => prev.filter((l) => l.id !== id));
        deleteWorkLogFromCloud(id);
      }
    );
  };

  // Handler: Update memo on existing log
  const handleUpdateLogMemo = (id: string, newMemo: string) => {
    let updatedTarget: TimeLog | undefined;
    setLogs((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        updatedTarget = { ...l, memo: newMemo };
        return updatedTarget;
      })
    );
    if (updatedTarget) {
      syncWorkLogToCloud(updatedTarget, getWorkerUid(), workerDisplayName);
    }
  };

  // Handler: Reassign category on existing log (未分類・その他からの振り分け)
  const handleReassignLogCategory = (id: string, newCategoryId: string) => {
    let updatedTarget: TimeLog | undefined;
    setLogs((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        updatedTarget = {
          ...l,
          categoryId: newCategoryId,
          workNumber: l.workNumber === '11011' && newCategoryId !== 'other' ? undefined : l.workNumber,
        };
        return updatedTarget;
      })
    );
    if (updatedTarget) {
      syncWorkLogToCloud(updatedTarget, getWorkerUid(), workerDisplayName);
    }
  };

  // Handler: Reset default categories & presets
  const handleResetDefaults = () => {
    openConfirm(
      {
        title: '初期設定に戻す',
        message: '分野カテゴリーと作業プリセットを初期設定に戻しますか？',
        confirmLabel: '戻す',
        tone: 'danger',
      },
      () => {
        setCategories(DEFAULT_CATEGORIES);
        setPresets(DEFAULT_PRESETS);
      }
    );
  };

  // Handler: Clear all logs
  const handleClearAllLogs = () => {
    openConfirm(
      {
        title: '全作業ログの消去',
        message: 'すべての作業ログを消去しますか？（この操作は元に戻せません）',
        confirmLabel: 'すべて消去',
        tone: 'danger',
      },
      () => {
        setLogs([]);
      }
    );
  };

  // Switch to Admin Dashboard if admin mode is active
  if (viewMode === 'admin') {
    return <AdminDashboard onBackToApp={() => setViewMode('app')} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-800 antialiased selection:bg-blue-100 selection:text-blue-900">
      {/* Top Header Contract */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenManualEntry={() => {
          setEditingLog(null);
          setIsManualModalOpen(true);
        }}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        todayCount={todayLogs.length}
        onOpenAdmin={() => setViewMode('admin')}
        onOpenWorkerProfile={() => setIsWorkerProfileOpen(true)}
        onOpenNativeGuide={() => setIsNativeGuideOpen(true)}
        workerDisplayName={workerDisplayName}
      />

      {/* Main Viewport Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {movingBannerToast && activeTab !== 'tracker' && (
          <div className="px-4 py-2.5 bg-sky-600 text-white rounded-xl shadow-sm text-xs font-bold flex items-center justify-between gap-2 animate-in fade-in">
            <span>{movingBannerToast}</span>
            <button
              type="button"
              onClick={() => setActiveTab('tracker')}
              className="px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded text-[11px] font-bold cursor-pointer"
            >
              打刻画面へ
            </button>
          </div>
        )}

        {/* Tab 1: 打刻・作業選択 (Tracker & Continuous Direct Punches) */}
        {activeTab === 'tracker' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Active Real-time Continuous Tracker Card with 300pt Master Punch Button */}
            <ActiveTracker
              activeTask={activeTask}
              categories={categories}
              locations={locations}
              logs={logs}
              lastWorkNumber={lastWorkNumber}
              gpsStatus={gpsLoadState}
              gpsError={gpsLoadError}
              gpsBlockedByIframe={gpsBlockedByIframe}
              onRequestRefreshLocation={refreshCurrentLocationNow}
              onPunchTask={handlePunchTask}
              onPunchFinishedTask={handlePunchFinishedTask}
              onContinuousCoordsUpdate={handleSyncContinuousCoords}
              movingModeController={{
                enabled: movingModeEnabled,
                onToggle: handleToggleMovingMode,
                thresholdMeters: movingThresholdMeters,
                onChangeThresholdMeters: setMovingThresholdMeters,
                dwellMinutes: movingDwellMinutes,
                onChangeDwellMinutes: setMovingDwellMinutes,
                destKey: movingDestKey,
                onChangeDestKey: setMovingDestKey,
                bannerToast: movingBannerToast,
                monitor: gpsMonitor,
              }}
              onUpdateActiveMemo={handleUpdateActiveMemo}
              onUpdateActiveLocation={handleUpdateActiveLocation}
              onUpdateActiveWorkNumber={handleUpdateActiveWorkNumber}
              onFinishDay={handleFinishDay}
              onOpenLocationManager={() => setActiveTab('locations')}
              onOpenReportModal={() => setIsReportModalOpen(true)}
            />

            {/* Recent Stamped Logs Strip */}
            <div className="pt-2">
              <div className="flex items-center justify-between pb-3">
                <span className="text-xs font-bold text-slate-700">
                  直前の使用歴（直近3件）
                </span>
                <button
                  onClick={() => setActiveTab('logs')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                >
                  すべての作業履歴を見る →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {logs.slice(0, 3).map((log) => {
                  const cat = categories.find((c) => c.id === log.categoryId);
                  const isAutoMoving = isAutoMovingLog(log);
                  return (
                    <div
                      key={log.id}
                      className="bg-white p-3 rounded-lg border border-slate-200 text-xs shadow-2xs flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="font-mono-numbers">
                          {toHHMM(log.startTime)} - {toHHMM(log.endTime)}
                        </span>
                        <span className="font-bold text-slate-800 font-mono-numbers">
                          {log.durationMinutes}分
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat?.color || '#94a3b8' }}
                        />
                        <span className="font-bold text-slate-900 truncate">
                          {log.taskName}
                        </span>
                        {isAutoMoving ? (
                          <span className="text-[10px] bg-sky-100 text-sky-800 font-bold px-1.5 py-0.2 rounded border border-sky-300">
                            移動モード自動
                          </span>
                        ) : (
                          <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-1.5 py-0.2 rounded border border-slate-200">
                            通常打刻
                          </span>
                        )}
                        {log.meterBlocks && log.meterBlocks.length > 0 && (
                          <span className="text-[10px] bg-sky-100 text-sky-800 font-bold px-1.5 py-0.2 rounded border border-sky-300 font-mono">
                            [{log.meterBlocks.join(',')}]
                          </span>
                        )}
                        {log.workNumber && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.2 rounded border border-emerald-300 font-mono">
                            [No.{formatWorkNumber5(log.workNumber)}]
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 bg-slate-100 px-1 rounded">
                          {cat?.name}
                        </span>
                      </div>

                      {log.location && (
                        <button
                          type="button"
                          onClick={() =>
                            setMapPreviewTarget({
                              locationName: log.location,
                              coordinates: log.coordinates,
                              title: `${log.taskName} の位置確認`,
                            })
                          }
                          className="mt-1.5 text-[11px] text-blue-600 hover:text-blue-800 hover:underline truncate flex items-center gap-1 cursor-pointer text-left"
                          title="タップしてマップで確認"
                        >
                          <span>📍</span>
                          <span className="truncate">{log.location}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab: 日別詳細・時系列編集 */}
        {activeTab === 'daily' && (
          <div className="animate-in fade-in duration-200">
            <DailyTimelineEditor
              logs={logs}
              categories={categories}
              presets={presets}
              locations={locations}
              onSaveLog={handleSaveLog}
              onDeleteLog={handleDeleteLog}
              onReassignCategory={handleReassignLogCategory}
            />
          </div>
        )}

        {/* Tab: 日報出力・訂正ページ (時系列編集＆リアルタイム出力) */}
        {activeTab === 'report-editor' && (
          <div className="animate-in fade-in duration-200">
            <DailyReportEditorPage
              logs={logs}
              categories={categories}
              presets={presets}
              locations={locations}
              activeTask={activeTask}
              onSaveLog={handleSaveLog}
              onDeleteLog={handleDeleteLog}
            />
          </div>
        )}

        {/* Tab 2: 各分野の内訳 (Breakdown & Analytics) */}
        {activeTab === 'breakdown' && (
          <div className="animate-in fade-in duration-200">
            <BreakdownAnalytics
              logs={logsForReport}
              categories={categories}
              onOpenReportModal={() => setIsReportModalOpen(true)}
              onAddManualLog={handleSaveLog}
            />
          </div>
        )}

        {/* Tab 3: 作業履歴 (Full Log Timeline Table) */}
        {activeTab === 'logs' && (
          <div className="animate-in fade-in duration-200">
            <LogTimeline
              logs={logs}
              categories={categories}
              onEditLog={(log) => {
                setEditingLog(log);
                setIsManualModalOpen(true);
              }}
              onDeleteLog={handleDeleteLog}
              onUpdateMemo={handleUpdateLogMemo}
              onReassignCategory={handleReassignLogCategory}
              onOpenManualEntry={() => {
                setEditingLog(null);
                setIsManualModalOpen(true);
              }}
              onOpenReportModal={() => setIsReportModalOpen(true)}
              onClearAllLogs={handleClearAllLogs}
            />
          </div>
        )}

        {/* Tab 4: 場所一覧・個別編集 (Dedicated Location Manager Page) */}
        {activeTab === 'locations' && (
          <div className="animate-in fade-in duration-200">
            <LocationManager
              locations={locations}
              logs={logs}
              onAddLocation={handleAddLocation}
              onUpdateLocation={handleUpdateLocation}
              onDeleteLocation={handleDeleteLocation}
              onReorderLocations={handleReorderLocations}
              onSetDefaultLocation={handleSetDefaultLocation}
              onResetDefaultLocations={handleResetDefaultLocations}
              onSelectLocationForTracker={(locName) => {
                handleUpdateActiveLocation(locName);
                setActiveTab('tracker');
              }}
            />
          </div>
        )}
      </main>

      {/* Manual Entry / Edit Modal */}
      <ManualEntryModal
        isOpen={isManualModalOpen}
        onClose={() => {
          setIsManualModalOpen(false);
          setEditingLog(null);
        }}
        onSave={handleSaveLog}
        categories={categories}
        presets={presets}
        locations={locations}
        editingLog={editingLog}
      />

      {/* Daily Report Generator Modal */}
      <DailyReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        logs={logsForReport}
        categories={categories}
        activeTask={activeTask}
        onOpenReportEditor={() => setActiveTab('report-editor')}
      />

      {/* Settings Modal (Categories & Presets Management) */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        categories={categories}
        presets={presets}
        onUpdateCategories={setCategories}
        onUpdatePresets={setPresets}
        onResetDefaults={handleResetDefaults}
      />

      {/* Worker Profile Modal */}
      <WorkerProfileModal
        isOpen={isWorkerProfileOpen}
        onClose={() => setIsWorkerProfileOpen(false)}
        onOpenAdmin={() => setViewMode('admin')}
      />

      {/* In-App Map Confirmation Modal */}
      <LocationMapModal
        isOpen={!!mapPreviewTarget}
        onClose={() => setMapPreviewTarget(null)}
        locationName={mapPreviewTarget?.locationName}
        coordinates={mapPreviewTarget?.coordinates}
        title={mapPreviewTarget?.title}
      />

      {/* Native & Web Dual-Use Guide Modal */}
      <NativeAppGuideModal
        isOpen={isNativeGuideOpen}
        onClose={() => setIsNativeGuideOpen(false)}
      />

      <ConfirmDialog {...dialogProps} />
      <OfflineIndicator />
    </div>
  );
}
