import React, { useState, useMemo, useEffect } from 'react';
import {
  FileEdit,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Save,
  RotateCcw,
  Trash2,
  Plus,
  AlertCircle,
  CheckCircle2,
  X,
  Calendar,
  ChevronDown,
  ChevronUp,
  List,
  LayoutGrid,
} from 'lucide-react';
import { ActiveTask, Category, LocationItem, TaskPreset, TimeLog } from '../types';
import {
  calculateBreakdowns,
  calculateCategoryBaselineRate,
  filterLogsByPeriod,
  formatDateJP,
  formatDurationJP,
  formatOutputWorkNumber,
  generateChronologicalOutputText,
  generateDailyReportText,
  normalizeStayTaskName,
  normalizeStayMemo,
  toHHMM,
  combineDateAndHHMM,
  shiftDateValue,
  copyToClipboard,
} from '../utils/timeFormat';
import { useAuth } from '../contexts/AuthContext';
import { getDateString, syncDailyReportToCloud } from '../services/firestoreSync';
import { LocationMapModal } from './LocationMapModal';
import { ReportPreviewPanel } from './report/ReportPreviewPanel';
import { GpsCoords } from '../utils/gpsTracker';

interface DailyReportEditorPageProps {
  logs: TimeLog[];
  categories: Category[];
  presets: TaskPreset[];
  locations: LocationItem[];
  activeTask?: ActiveTask;
  onSaveLog: (logData: Omit<TimeLog, 'id'>, editId?: string) => void;
  onDeleteLog: (id: string) => void;
}

interface RowDraft {
  startTimeStr: string;
  endTimeStr: string;
  workNumber: string;
  categoryId: string;
  taskName: string;
  location: string;
  memo: string;
}

const QUICK_NUMBER_CHIPS = [
  { code: '11011', label: '不明・見積' },
  { code: '00039', label: '検針' },
  { code: '00055', label: '自社' },
  { code: '00001', label: '事務所' },
  { code: '00051', label: '外回り' },
  { code: '10015', label: '移動' },
  { code: '10011', label: '現地滞在' },
  { code: '10008', label: '休憩' },
  { code: '00056', label: '会議' },
  { code: '00003', label: '準備' },
];

export const DailyReportEditorPage: React.FC<DailyReportEditorPageProps> = ({
  logs,
  categories,
  presets,
  locations,
  activeTask,
  onSaveLog,
  onDeleteLog,
}) => {
  const { user, userProfile, workerDisplayName } = useAuth();
  const todayStr = useMemo(() => getDateString(Date.now()), []);

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [calendarMonth, setCalendarMonth] = useState<string>(() => todayStr.slice(0, 7));
  const [isCalendarOpen, setIsCalendarOpen] = useState<boolean>(true);
  const [timelineEditMode, setTimelineEditMode] = useState<'line' | 'card'>('line');
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [outputMode, setOutputMode] = useState<'report' | 'chronological'>('report');
  const [includeActiveTask, setIncludeActiveTask] = useState<boolean>(true);
  const [isManualTextMode, setIsManualTextMode] = useState<boolean>(false);
  const [manualText, setManualText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [syncedToAdmin, setSyncedToAdmin] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [activeWorkNumberLogId, setActiveWorkNumberLogId] = useState<string | null>(null);
  const [isAddingWorkNumberFocused, setIsAddingWorkNumberFocused] = useState<boolean>(false);
  const [mapTarget, setMapTarget] = useState<{
    log?: TimeLog;
    locationName: string;
    coordinates?: GpsCoords | null;
    title: string;
  } | null>(null);

  // Add new chronological log inline state
  const [isAddingRow, setIsAddingRow] = useState<boolean>(false);
  const [newStartStr, setNewStartStr] = useState<string>('09:00');
  const [newEndStr, setNewEndStr] = useState<string>('10:00');
  const [newWorkNumber, setNewWorkNumber] = useState<string>('00051');
  const [newCategoryId, setNewCategoryId] = useState<string>('field');
  const [newTaskName, setNewTaskName] = useState<string>('');
  const [newLocation, setNewLocation] = useState<string>('');
  const [newMemo, setNewMemo] = useState<string>('');

  // Clear stale drafts & sync calendar month when switching date
  useEffect(() => {
    setDrafts({});
    setIsManualTextMode(false);
    setActiveWorkNumberLogId(null);
    if (selectedDate && selectedDate.length >= 7) {
      setCalendarMonth(selectedDate.slice(0, 7));
    }
  }, [selectedDate]);

  // Map YYYY-MM-DD -> count & totalMinutes across all logs
  const dateCountMap = useMemo(() => {
    const map = new Map<string, { count: number; totalMinutes: number }>();
    logs.forEach((l) => {
      const ds = getDateString(l.startTime);
      const prev = map.get(ds) || { count: 0, totalMinutes: 0 };
      map.set(ds, {
        count: prev.count + 1,
        totalMinutes: prev.totalMinutes + (l.durationMinutes || 0),
      });
    });
    return map;
  }, [logs]);

  // Calendar grid data for calendarMonth (YYYY-MM)
  const calendarGrid = useMemo(() => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const year = y || new Date().getFullYear();
    const monthIndex = (m || 1) - 1; // 0-indexed
    const firstWeekday = new Date(year, monthIndex, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    const cells: {
      dateStr: string | null;
      dayNum: number | null;
      weekday: number;
      count: number;
    }[] = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null, weekday: i, count: 0 });
    }

    let recordedDaysCount = 0;
    let recordedLogsTotal = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const info = dateCountMap.get(ds);
      const count = info?.count || 0;
      if (count > 0) {
        recordedDaysCount += 1;
        recordedLogsTotal += count;
      }
      cells.push({
        dateStr: ds,
        dayNum: d,
        weekday: (firstWeekday + d - 1) % 7,
        count,
      });
    }

    return {
      year,
      monthNum: monthIndex + 1,
      cells,
      recordedDaysCount,
      recordedLogsTotal,
    };
  }, [calendarMonth, dateCountMap]);

  const shiftCalendarMonth = (deltaMonths: number) => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1 + deltaMonths, 1);
    const nextYm = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setCalendarMonth(nextYm);
  };

  // Logs for selectedDate sorted strictly chronologically (ascending)
  const dayLogs = useMemo(() => {
    return filterLogsByPeriod(logs, 'custom', selectedDate).sort(
      (a, b) => a.startTime - b.startTime
    );
  }, [logs, selectedDate]);

  // Merge inline edits into a live preview array of TimeLog items
  const previewDayLogs = useMemo(() => {
    const merged = dayLogs.map((log): TimeLog => {
      const d = drafts[log.id];
      if (!d) return log;
      const startMs = combineDateAndHHMM(selectedDate, d.startTimeStr);
      let endMs = combineDateAndHHMM(selectedDate, d.endTimeStr);
      if (endMs <= startMs) {
        endMs += 24 * 60 * 60 * 1000;
      }
      const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));
      const trimmedNum = d.workNumber.trim();
      return {
        ...log,
        startTime: startMs,
        endTime: endMs,
        durationMinutes,
        workNumber: trimmedNum || undefined,
        categoryId: d.categoryId,
        taskName: d.taskName.trim() || log.taskName,
        location: d.location.trim(),
        memo: d.memo,
      };
    });

    // Append active task if selectedDate is today and toggle is on
    if (
      includeActiveTask &&
      selectedDate === todayStr &&
      activeTask &&
      !activeTask.taskName.includes('退勤') &&
      !merged.some((l) => l.id === 'active-ongoing-report')
    ) {
      const now = Date.now();
      const duration = Math.max(1, Math.round((now - activeTask.startTime) / 60000));
      const baselineRate = calculateCategoryBaselineRate(activeTask.categoryId, activeTask.taskName);
      const isPlaceholder = activeTask.taskName.includes('選択中');
      const cleanName = isPlaceholder ? '作業中' : activeTask.taskName;
      merged.push({
        id: 'active-ongoing-report',
        categoryId: activeTask.categoryId,
        taskName: `${cleanName} (現在計測中)`,
        startTime: activeTask.startTime,
        endTime: now,
        durationMinutes: duration,
        location: activeTask.location || '本社オフィス',
        coordinates: activeTask.coordinates,
        meterBlocks: activeTask.meterBlocks,
        workNumber: activeTask.workNumber,
        memo: activeTask.memo,
        motionActiveMinutes: Math.max(1, Math.round(duration * (baselineRate / 100))),
        motionPercentage: baselineRate,
        motionDetected: true,
      });
    }

    return merged.sort((a, b) => a.startTime - b.startTime);
  }, [dayLogs, drafts, selectedDate, includeActiveTask, todayStr, activeTask]);

  const dirtyIds = useMemo(() => Object.keys(drafts), [drafts]);

  const reportDateObj = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [selectedDate]);

  const summary = useMemo(() => {
    return calculateBreakdowns(previewDayLogs, categories);
  }, [previewDayLogs, categories]);

  const generatedReportText = useMemo(() => {
    return outputMode === 'chronological'
      ? generateChronologicalOutputText(previewDayLogs, categories, reportDateObj)
      : generateDailyReportText(previewDayLogs, categories, reportDateObj);
  }, [outputMode, previewDayLogs, categories, reportDateObj]);

  const effectiveReportText = isManualTextMode ? manualText : generatedReportText;

  const shiftDate = (deltaDays: number) => {
    setSelectedDate(shiftDateValue(selectedDate, deltaDays));
  };

  const getRowDraft = (log: TimeLog): RowDraft => {
    if (drafts[log.id]) return drafts[log.id];
    return {
      startTimeStr: toHHMM(log.startTime),
      endTimeStr: toHHMM(log.endTime),
      workNumber: log.workNumber || '',
      categoryId: log.categoryId,
      taskName: normalizeStayTaskName(log.taskName, log.memo),
      location: log.location || '',
      memo: normalizeStayMemo(log.memo),
    };
  };

  const updateRowDraft = (log: TimeLog, patch: Partial<RowDraft>) => {
    setDrafts((prev) => {
      const base = prev[log.id] || getRowDraft(log);
      const next: RowDraft = { ...base, ...patch };
      // If user reassigns category away from 'other'/'field' and code was auto '11011', clear it so new category resolves cleanly
      if (
        patch.categoryId &&
        patch.categoryId !== 'other' &&
        patch.categoryId !== 'field' &&
        base.workNumber === '11011' &&
        patch.workNumber === undefined
      ) {
        next.workNumber = '';
      }
      return { ...prev, [log.id]: next };
    });
  };

  const commitRow = (log: TimeLog) => {
    const d = drafts[log.id];
    if (!d) return;
    const startMs = combineDateAndHHMM(selectedDate, d.startTimeStr);
    let endMs = combineDateAndHHMM(selectedDate, d.endTimeStr);
    if (endMs <= startMs) {
      endMs += 24 * 60 * 60 * 1000;
    }
    const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));
    const trimmedNum = d.workNumber.trim();
    const resolvedWorkNumber =
      trimmedNum === ''
        ? undefined
        : trimmedNum;

    onSaveLog(
      {
        categoryId: d.categoryId,
        taskName: d.taskName.trim() || log.taskName,
        startTime: startMs,
        endTime: endMs,
        durationMinutes,
        location: d.location.trim(),
        coordinates: log.coordinates,
        meterBlocks: log.meterBlocks,
        workNumber: resolvedWorkNumber,
        memo: d.memo,
        motionActiveMinutes: log.motionActiveMinutes,
        motionPercentage: log.motionPercentage,
        motionDetected: log.motionDetected,
      },
      log.id
    );

    setDrafts((prev) => {
      const next = { ...prev };
      delete next[log.id];
      return next;
    });

    setSavedNotice('修正内容を保存しました');
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const commitAllDrafts = () => {
    dirtyIds.forEach((id) => {
      const target = dayLogs.find((l) => l.id === id);
      if (target) commitRow(target);
    });
  };

  const revertRow = (id: string) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleOpenAddRow = () => {
    if (dayLogs.length > 0) {
      const last = dayLogs[dayLogs.length - 1];
      const nextEnd = new Date(last.endTime + 30 * 60000);
      setNewStartStr(toHHMM(last.endTime));
      setNewEndStr(toHHMM(nextEnd.getTime()));
    } else {
      setNewStartStr('09:00');
      setNewEndStr('10:00');
    }
    setNewWorkNumber('00051');
    setNewCategoryId('field');
    setNewTaskName('');
    setNewLocation(locations[0]?.name || '');
    setNewMemo('');
    setIsAddingRow(true);
  };

  const handleAddChronologicalRow = (e: React.FormEvent) => {
    e.preventDefault();
    const startMs = combineDateAndHHMM(selectedDate, newStartStr);
    let endMs = combineDateAndHHMM(selectedDate, newEndStr);
    if (endMs <= startMs) {
      endMs += 24 * 60 * 60 * 1000;
    }
    const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));
    const cat = categories.find((c) => c.id === newCategoryId);
    const finalTaskName = newTaskName.trim() || cat?.name || '作業記録';
    const rate = calculateCategoryBaselineRate(newCategoryId, finalTaskName);

    onSaveLog({
      categoryId: newCategoryId,
      taskName: finalTaskName,
      startTime: startMs,
      endTime: endMs,
      durationMinutes,
      location: newLocation.trim(),
      workNumber: newWorkNumber.trim() || undefined,
      memo: newMemo.trim(),
      motionPercentage: rate,
      motionActiveMinutes: Math.max(1, Math.round(durationMinutes * (rate / 100))),
      motionDetected: newCategoryId !== 'break',
    });

    setIsAddingRow(false);
    setSavedNotice('時系列に新しい記録を追加しました');
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const handleSyncToAdmin = async () => {
    try {
      const uid =
        user?.uid ||
        userProfile?.id ||
        localStorage.getItem('chronolog_active_worker_id') ||
        localStorage.getItem('chronolog_worker_uid') ||
        'anonymous_worker';

      await syncDailyReportToCloud(
        {
          userId: uid,
          workerName: workerDisplayName,
          reportDate: selectedDate,
          totalWorkMinutes: summary.workMinutes,
          transitMinutes: summary.transitMinutes,
          breakMinutes: summary.breakMinutes,
          totalMinutes: summary.totalMinutes,
          reportText: effectiveReportText,
        },
        uid,
        workerDisplayName
      );
      setSyncedToAdmin(true);
      setTimeout(() => setSyncedToAdmin(false), 2500);
    } catch (err) {
      console.error('Failed to sync edited report:', err);
    }
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(effectiveReportText);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const emailSubject =
    outputMode === 'chronological'
      ? `【時系列業務出力】${formatDateJP(reportDateObj)}`
      : `【業務日報】${formatDateJP(reportDateObj)}`;
  const emailHref = `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(
    effectiveReportText
  )}`;
  const lineHref = `https://line.me/R/msg/text/?${encodeURIComponent(effectiveReportText)}`;

  return (
    <div className="space-y-4">
      {/* Top Page Header, Monthly Calendar & Compact Summary */}
      <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
              <FileEdit className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                日報出力・訂正（時系列編集）
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savedNotice}
              </span>
            )}
            {dirtyIds.length > 0 && (
              <button
                type="button"
                onClick={commitAllDrafts}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs transition-all cursor-pointer active:scale-95"
              >
                <Save className="w-3.5 h-3.5" />
                <span>一括保存 ({dirtyIds.length}件)</span>
              </button>
            )}
          </div>
        </div>

        {/* Date Controls & Calendar Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              className="px-2 py-1 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200 cursor-pointer flex items-center gap-0.5"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>前日</span>
            </button>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-2.5 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />

            <button
              type="button"
              onClick={() => shiftDate(1)}
              className="px-2 py-1 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200 cursor-pointer flex items-center gap-0.5"
            >
              <span>翌日</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg border cursor-pointer transition-colors ${
                selectedDate === todayStr
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              本日
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsCalendarOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            <span>月別カレンダー</span>
            {isCalendarOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            )}
          </button>
        </div>

        {/* Monthly Calendar showing recorded days clearly */}
        {isCalendarOpen && (
          <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-2.5 sm:p-3 space-y-2">
            {/* Month Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftCalendarMonth(-1)}
                  className="p-1 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                  title="前の月"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="month"
                  value={calendarMonth}
                  onChange={(e) => {
                    if (e.target.value) setCalendarMonth(e.target.value);
                  }}
                  className="px-2 py-0.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => shiftCalendarMonth(1)}
                  className="p-1 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                  title="次の月"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarMonth(todayStr.slice(0, 7))}
                  className="px-2 py-0.5 text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                >
                  今月
                </button>
              </div>

              <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-400 inline-block" />
                  <span>記録あり ({calendarGrid.recordedDaysCount}日 / {calendarGrid.recordedLogsTotal}件)</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block" />
                  <span>選択中</span>
                </span>
              </div>
            </div>

            {/* 7-column Calendar Grid */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {['日', '月', '火', '水', '木', '金', '土'].map((w, wi) => (
                <div
                  key={w}
                  className={`text-[10px] font-bold py-0.5 ${
                    wi === 0 ? 'text-rose-500' : wi === 6 ? 'text-sky-600' : 'text-slate-400'
                  }`}
                >
                  {w}
                </div>
              ))}

              {calendarGrid.cells.map((cell, idx) => {
                if (!cell.dateStr || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="h-9 sm:h-10" />;
                }
                const isSelected = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === todayStr;
                const hasLogs = cell.count > 0;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr!)}
                    className={`h-9 sm:h-10 rounded-lg border flex flex-col items-center justify-center leading-none transition-all cursor-pointer relative ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : hasLogs
                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-emerald-300 font-bold'
                        : 'bg-white hover:bg-slate-100 text-slate-400 border-slate-200/70'
                    } ${isToday && !isSelected ? 'ring-1 ring-blue-500' : ''}`}
                    title={
                      hasLogs
                        ? `${cell.dateStr}: ${cell.count}件の記録`
                        : `${cell.dateStr}: 記録なし`
                    }
                  >
                    <span
                      className={`text-[11px] font-mono ${
                        isSelected
                          ? 'font-extrabold text-white'
                          : hasLogs
                          ? 'font-bold text-emerald-950'
                          : cell.weekday === 0
                          ? 'text-rose-400'
                          : cell.weekday === 6
                          ? 'text-sky-500'
                          : 'text-slate-400'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {hasLogs && (
                      <span
                        className={`text-[9px] font-mono mt-0.5 ${
                          isSelected ? 'text-emerald-300 font-bold' : 'text-emerald-700 font-bold'
                        }`}
                      >
                        {cell.count}件
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Compact Evaluation / Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
            <span>
              対象: <strong className="font-mono text-slate-900">{previewDayLogs.length}件</strong>
            </span>
            <span>
              実働:{' '}
              <strong className="font-mono text-slate-900">
                {formatDurationJP(summary.workMinutes)}
              </strong>
            </span>
            <span>
              移動:{' '}
              <strong className="font-mono text-slate-700">
                {formatDurationJP(summary.transitMinutes)}
              </strong>
            </span>
            <span>
              休憩:{' '}
              <strong className="font-mono text-slate-700">
                {formatDurationJP(summary.breakMinutes)}
              </strong>
            </span>
          </div>
          <div className="text-slate-600">
            総拘束:{' '}
            <strong className="font-mono text-slate-900">
              {formatDurationJP(summary.totalMinutes)}
            </strong>
          </div>
        </div>
      </div>

      {/* Shared Datalists for Location and Task Name Autocomplete */}
      <datalist id="report-editor-tasks">
        {presets.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
      <datalist id="report-editor-locations">
        {locations.map((loc) => (
          <option key={loc.id} value={loc.name} />
        ))}
      </datalist>

      {/* Main Split Layout: Chronological Editable Timeline (left/top) + Output Preview (right/bottom) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Chronological Rows Editor (7 cols on xl) */}
        <div className="xl:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-extrabold text-slate-900">
                {formatDateJP(reportDateObj)} の時系列記録 ({dayLogs.length}件)
              </h3>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* 編集モード切替: 1行タイム編集 / 詳細カード */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTimelineEditMode('line')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                    timelineEditMode === 'line'
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>1行編集</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTimelineEditMode('card')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                    timelineEditMode === 'card'
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>カード編集</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleOpenAddRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-2xs cursor-pointer active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>行を追加</span>
              </button>
            </div>
          </div>

          {dirtyIds.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
              <span className="flex items-center gap-1.5 font-bold">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                未保存の編集が {dirtyIds.length} 件あります（出力プレビューには即時反映済みです）
              </span>
              <button
                type="button"
                onClick={commitAllDrafts}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg cursor-pointer shrink-0"
              >
                一括保存
              </button>
            </div>
          )}

          {/* Inline Add New Chronological Log Form */}
          {isAddingRow && (
            <form
              onSubmit={handleAddChronologicalRow}
              className="bg-blue-50/60 border-2 border-blue-300 rounded-2xl p-4 space-y-3 animate-in fade-in"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-blue-900 flex items-center gap-1.5">
                  <Plus className="w-4 h-4" />
                  新規時系列記録を追加 ({selectedDate})
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingRow(false)}
                  className="p-1 text-slate-500 hover:text-slate-700 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Row 1: 開始時刻・終了時刻・5桁番号 横並び */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">開始時刻</label>
                  <input
                    type="time"
                    required
                    value={newStartStr}
                    onChange={(e) => setNewStartStr(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">終了時刻</label>
                  <input
                    type="time"
                    required
                    value={newEndStr}
                    onChange={(e) => setNewEndStr(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">5桁番号</label>
                  <input
                    type="text"
                    value={newWorkNumber}
                    onFocus={() => setIsAddingWorkNumberFocused(true)}
                    onBlur={() => setIsAddingWorkNumberFocused(false)}
                    onChange={(e) => setNewWorkNumber(e.target.value)}
                    placeholder="例: 15522"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-800"
                  />
                </div>
              </div>

              {/* クイックは5桁番号を編集するときだけ表示 */}
              {isAddingWorkNumberFocused && (
                <div className="flex items-center gap-1 flex-wrap bg-white/90 p-2 rounded-xl border border-blue-200 animate-in fade-in duration-100">
                  <span className="text-[10px] font-bold text-slate-500 mr-1">
                    番号クイック入力:
                  </span>
                  {QUICK_NUMBER_CHIPS.map((chip) => (
                    <button
                      key={chip.code}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setNewWorkNumber(chip.code)}
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded border cursor-pointer transition-colors ${
                        newWorkNumber === chip.code
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {chip.code} {chip.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setIsAddingWorkNumberFocused(false)}
                    className="ml-auto px-2 py-0.5 text-[10px] font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    閉じる
                  </button>
                </div>
              )}

              {/* Row 2: 分類、作業内容を1:3に横並び */}
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div className="col-span-1">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">分類</label>
                  <select
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-slate-800"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-3">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">作業内容</label>
                  <input
                    type="text"
                    list="report-editor-tasks"
                    value={newTaskName}
                    onChange={(e) => setNewTaskName(e.target.value)}
                    placeholder="例: 現場点検、見積もり作成..."
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800"
                  />
                </div>
              </div>

              {/* Row 3 (最下部): メモ・場所を3:1で配置 */}
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div className="col-span-3">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">メモ・作業詳細</label>
                  <input
                    type="text"
                    value={newMemo}
                    onChange={(e) => setNewMemo(e.target.value)}
                    placeholder="日報に出力するメモ内容を入力..."
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800"
                  />
                </div>
                <div className="col-span-1">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">場所</label>
                  <input
                    type="text"
                    list="report-editor-locations"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="場所..."
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddingRow(false)}
                  className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>記録を追加</span>
                </button>
              </div>
            </form>
          )}

          {/* Chronological Editable Rows */}
          {dayLogs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <Clock className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-700">
                {selectedDate} の作業記録はありません
              </div>
              <p className="text-xs text-slate-400">
                日付を切り替えるか、「この日に時系列行を追加」ボタンから手入力で日報行を追加できます。
              </p>
            </div>
          ) : timelineEditMode === 'line' ? (
            /* 1行編集モード: 開始時間〜終了時間 番号 内容 場所 を一行で時系列編集 */
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-2xs">
              <div className="min-w-[640px]">
                {/* Column Header */}
                <div className="grid grid-cols-[185px_78px_1fr_130px_76px] gap-1.5 px-3 py-2 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500">
                  <div>開始時間 〜 終了時間</div>
                  <div>番号</div>
                  <div>内容</div>
                  <div>場所</div>
                  <div className="text-right">操作</div>
                </div>

                <div className="divide-y divide-slate-100">
                  {dayLogs.map((log, idx) => {
                    const draft = getRowDraft(log);
                    const isDirty = Boolean(drafts[log.id]);
                    const startMs = combineDateAndHHMM(selectedDate, draft.startTimeStr);
                    let endMs = combineDateAndHHMM(selectedDate, draft.endTimeStr);
                    if (endMs <= startMs) endMs += 24 * 60 * 60 * 1000;
                    const mins = Math.max(1, Math.round((endMs - startMs) / 60000));
                    const resolvedNum = formatOutputWorkNumber(
                      {
                        taskName: draft.taskName,
                        categoryId: draft.categoryId,
                        location: draft.location,
                        workNumber: draft.workNumber.trim() || undefined,
                        memo: draft.memo,
                      },
                      idx + 1
                    );

                    return (
                      <div
                        key={log.id}
                        className={`px-3 py-1.5 transition-colors ${
                          isDirty ? 'bg-amber-50/50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="grid grid-cols-[185px_78px_1fr_130px_76px] gap-1.5 items-center text-xs">
                          {/* 開始時間〜終了時間 */}
                          <div className="flex items-center gap-1">
                            <input
                              type="time"
                              value={draft.startTimeStr}
                              onChange={(e) =>
                                updateRowDraft(log, { startTimeStr: e.target.value })
                              }
                              className="w-[78px] px-1 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded font-mono text-[11px] font-semibold text-slate-800 focus:outline-none"
                            />
                            <span className="text-slate-400 text-[10px]">〜</span>
                            <input
                              type="time"
                              value={draft.endTimeStr}
                              onChange={(e) =>
                                updateRowDraft(log, { endTimeStr: e.target.value })
                              }
                              className="w-[78px] px-1 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded font-mono text-[11px] font-semibold text-slate-800 focus:outline-none"
                            />
                          </div>

                          {/* 番号 */}
                          <div>
                            <input
                              type="text"
                              value={draft.workNumber}
                              onFocus={() => setActiveWorkNumberLogId(log.id)}
                              onBlur={() =>
                                setActiveWorkNumberLogId((curr) =>
                                  curr === log.id ? null : curr
                                )
                              }
                              onChange={(e) =>
                                updateRowDraft(log, { workNumber: e.target.value })
                              }
                              placeholder={resolvedNum}
                              className={`w-full px-1.5 py-1 border rounded font-mono text-[11px] font-semibold text-slate-800 focus:outline-none ${
                                activeWorkNumberLogId === log.id
                                  ? 'bg-blue-50/50 border-blue-400'
                                  : 'bg-white border-slate-200 focus:border-blue-400'
                              }`}
                              title={`出力番号: No.${resolvedNum} (${mins}分)`}
                            />
                          </div>

                          {/* 内容 */}
                          <div>
                            <input
                              type="text"
                              list="report-editor-tasks"
                              value={draft.taskName}
                              onChange={(e) =>
                                updateRowDraft(log, { taskName: e.target.value })
                              }
                              className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded text-xs font-medium text-slate-900 focus:outline-none"
                              title={draft.memo ? `メモ: ${draft.memo}` : undefined}
                            />
                          </div>

                          {/* 場所 */}
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              list="report-editor-locations"
                              value={draft.location}
                              onChange={(e) =>
                                updateRowDraft(log, { location: e.target.value })
                              }
                              placeholder="場所..."
                              className="w-full min-w-0 px-1.5 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded text-[11px] font-medium text-slate-700 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setMapTarget({
                                  log,
                                  locationName: draft.location || '座標記録あり',
                                  coordinates: log.coordinates,
                                  title: `${draft.startTimeStr}〜${draft.endTimeStr} ${draft.taskName}`,
                                })
                              }
                              disabled={!draft.location.trim() && !log.coordinates}
                              className="p-1 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded disabled:opacity-30 cursor-pointer shrink-0 transition-colors"
                              title="タップしてマップで確認"
                            >
                              <MapPin className="w-3 h-3" />
                            </button>
                          </div>

                          {/* 操作 */}
                          <div className="flex items-center justify-end gap-0.5">
                            {isDirty ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => commitRow(log)}
                                  className="p-1 text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer"
                                  title="変更を保存"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => revertRow(log.id)}
                                  className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-200 rounded cursor-pointer"
                                  title="変更を戻す"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px] font-mono text-slate-400 pr-1">
                                {mins}m
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteLog(log.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              title="削除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* クイックは5桁番号を編集するときだけ表示 */}
                        {activeWorkNumberLogId === log.id && (
                          <div className="flex items-center gap-1 flex-wrap bg-slate-50 p-1.5 mt-1.5 rounded-lg border border-slate-200 animate-in fade-in duration-100">
                            <span className="text-[10px] font-semibold text-slate-500 mr-1">
                              クイック:
                            </span>
                            {QUICK_NUMBER_CHIPS.map((chip) => (
                              <button
                                key={chip.code}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => updateRowDraft(log, { workNumber: chip.code })}
                                className={`px-2 py-0.5 text-[10px] font-mono font-semibold rounded border cursor-pointer transition-colors ${
                                  draft.workNumber === chip.code
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {chip.code} {chip.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => setActiveWorkNumberLogId(null)}
                              className="ml-auto px-2 py-0.5 text-[10px] font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                            >
                              閉じる
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {dayLogs.map((log, idx) => {
                const draft = getRowDraft(log);
                const isDirty = Boolean(drafts[log.id]);
                const cat = categories.find((c) => c.id === draft.categoryId);

                const startMs = combineDateAndHHMM(selectedDate, draft.startTimeStr);
                let endMs = combineDateAndHHMM(selectedDate, draft.endTimeStr);
                if (endMs <= startMs) endMs += 24 * 60 * 60 * 1000;
                const mins = Math.max(1, Math.round((endMs - startMs) / 60000));

                const resolvedNum = formatOutputWorkNumber(
                  {
                    taskName: draft.taskName,
                    categoryId: draft.categoryId,
                    location: draft.location,
                    workNumber: draft.workNumber.trim() || undefined,
                    memo: draft.memo,
                  },
                  idx + 1
                );

                return (
                  <div
                    key={log.id}
                    className={`bg-white rounded-xl border p-3 transition-all space-y-2 ${
                      isDirty
                        ? 'border-amber-400 ring-1 ring-amber-400/30'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {/* Top Row Header: quiet & compact */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-mono font-bold text-slate-400">
                          #{idx + 1}
                        </span>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: cat?.color || '#94a3b8' }}
                        />
                        <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                          No.{resolvedNum}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">
                          {mins}分
                        </span>
                        {isDirty && (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            未保存
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {isDirty && (
                          <>
                            <button
                              type="button"
                              onClick={() => revertRow(log.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                              title="変更を破棄"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>戻す</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => commitRow(log)}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer"
                            >
                              <Save className="w-3 h-3" />
                              <span>保存</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteLog(log.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                          title="この記録を削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Row Fields Grid */}
                    <div className="space-y-2 text-xs">
                      {/* 1段目: 開始時刻・終了時刻・5桁番号を横並び */}
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 block mb-0.5">
                            開始時刻
                          </label>
                          <input
                            type="time"
                            value={draft.startTimeStr}
                            onChange={(e) =>
                              updateRowDraft(log, { startTimeStr: e.target.value })
                            }
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded-md font-mono font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500/20"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 block mb-0.5">
                            終了時刻
                          </label>
                          <input
                            type="time"
                            value={draft.endTimeStr}
                            onChange={(e) =>
                              updateRowDraft(log, { endTimeStr: e.target.value })
                            }
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded-md font-mono font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500/20"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 block mb-0.5">
                            5桁番号
                          </label>
                          <input
                            type="text"
                            value={draft.workNumber}
                            onFocus={() => setActiveWorkNumberLogId(log.id)}
                            onBlur={() =>
                              setActiveWorkNumberLogId((curr) =>
                                curr === log.id ? null : curr
                              )
                            }
                            onChange={(e) =>
                              updateRowDraft(log, { workNumber: e.target.value })
                            }
                            placeholder={resolvedNum}
                            className={`w-full px-2 py-1 border rounded-md font-mono font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500/20 ${
                              activeWorkNumberLogId === log.id
                                ? 'bg-blue-50/30 border-blue-400'
                                : 'bg-white border-slate-200 focus:border-blue-400'
                            }`}
                          />
                        </div>
                      </div>

                      {/* クイックは5桁番号を編集するときだけ表示 */}
                      {activeWorkNumberLogId === log.id && (
                        <div className="flex items-center gap-1 flex-wrap bg-slate-50 p-1.5 rounded-lg border border-slate-200 animate-in fade-in duration-100">
                          <span className="text-[10px] font-semibold text-slate-500 mr-1">
                            クイック:
                          </span>
                          {QUICK_NUMBER_CHIPS.map((chip) => (
                            <button
                              key={chip.code}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => updateRowDraft(log, { workNumber: chip.code })}
                              className={`px-2 py-0.5 text-[10px] font-mono font-semibold rounded border cursor-pointer transition-colors ${
                                draft.workNumber === chip.code
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {chip.code} {chip.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setActiveWorkNumberLogId(null)}
                            className="ml-auto px-2 py-0.5 text-[10px] font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                          >
                            閉じる
                          </button>
                        </div>
                      )}

                      {/* 2段目: 分類、作業内容を1:3程度に横並び */}
                      <div className="grid grid-cols-4 gap-2">
                        <div className="col-span-1">
                          <label className="text-[10px] font-medium text-slate-400 block mb-0.5">
                            分類
                          </label>
                          <select
                            value={draft.categoryId}
                            onChange={(e) =>
                              updateRowDraft(log, { categoryId: e.target.value })
                            }
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded-md font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500/20 cursor-pointer"
                          >
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-3">
                          <label className="text-[10px] font-medium text-slate-400 block mb-0.5">
                            作業内容
                          </label>
                          <input
                            type="text"
                            list="report-editor-tasks"
                            value={draft.taskName}
                            onChange={(e) =>
                              updateRowDraft(log, { taskName: e.target.value })
                            }
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded-md font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500/20"
                          />
                        </div>
                      </div>

                      {/* 3段目（最下部）: メモ・備考(3)と場所(1)を3:1で配置 */}
                      <div className="grid grid-cols-4 gap-2">
                        <div className="col-span-3">
                          <label className="text-[10px] font-medium text-slate-400 block mb-0.5">
                            メモ・備考
                          </label>
                          <input
                            type="text"
                            value={draft.memo}
                            onChange={(e) => updateRowDraft(log, { memo: e.target.value })}
                            placeholder="メモを入力..."
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded-md text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500/20"
                          />
                        </div>
                        <div className="col-span-1">
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="text-[10px] font-medium text-slate-400">
                              場所
                            </label>
                            {(draft.location.trim() || log.coordinates) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setMapTarget({
                                    log,
                                    locationName: draft.location || '座標記録あり',
                                    coordinates: log.coordinates,
                                    title: `${draft.startTimeStr}〜${draft.endTimeStr} ${draft.taskName}`,
                                  })
                                }
                                className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                                title="マップで確認"
                              >
                                <MapPin className="w-2.5 h-2.5" />
                                <span>マップ</span>
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            list="report-editor-locations"
                            value={draft.location}
                            onChange={(e) =>
                              updateRowDraft(log, { location: e.target.value })
                            }
                            placeholder="場所..."
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-blue-400 rounded-md font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500/20"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Real-time Report Output Preview & Export Panel (5 cols on xl) */}
        <ReportPreviewPanel
          selectedDate={selectedDate}
          todayStr={todayStr}
          activeTask={activeTask}
          includeActiveTask={includeActiveTask}
          setIncludeActiveTask={setIncludeActiveTask}
          outputMode={outputMode}
          setOutputMode={setOutputMode}
          isManualTextMode={isManualTextMode}
          setIsManualTextMode={setIsManualTextMode}
          manualText={manualText}
          setManualText={setManualText}
          generatedReportText={generatedReportText}
          effectiveReportText={effectiveReportText}
          copied={copied}
          syncedToAdmin={syncedToAdmin}
          lineHref={lineHref}
          emailHref={emailHref}
          onCopy={handleCopy}
          onSyncToAdmin={handleSyncToAdmin}
        />
      </div>

      <LocationMapModal
        isOpen={Boolean(mapTarget)}
        onClose={() => setMapTarget(null)}
        locationName={mapTarget?.locationName}
        coordinates={mapTarget?.coordinates}
        title={mapTarget?.title || '位置・マップ確認'}
        onUpdateCoords={
          mapTarget?.log
            ? (newLocName, newCoords) => {
                const targetLog = mapTarget.log!;
                const currentDraft = getRowDraft(targetLog);
                const updatedLoc = newLocName || currentDraft.location;
                updateRowDraft(targetLog, { location: updatedLoc });
                const { id: _id, ...rest } = targetLog;
                onSaveLog(
                  {
                    ...rest,
                    location: updatedLoc,
                    coordinates: newCoords,
                  },
                  targetLog.id
                );
                setMapTarget((prev) =>
                  prev
                    ? {
                        ...prev,
                        locationName: updatedLoc,
                        coordinates: newCoords,
                      }
                    : null
                );
              }
            : undefined
        }
      />
    </div>
  );
};
