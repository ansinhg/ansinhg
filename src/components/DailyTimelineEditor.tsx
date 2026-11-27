import React, { useState, useMemo } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Check,
  X,
  MapPin,
  Hash,
  Layers,
  FileText,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  ListOrdered,
  ChevronDown,
} from 'lucide-react';
import { Category, TimeLog, LocationItem, TaskPreset } from '../types';
import {
  formatTimeShort,
  formatDurationJP,
  formatWorkNumber5,
  formatOutputWorkNumber,
  generateDailyReportText,
  generateChronologicalOutputText,
  calculateCategoryBaselineRate,
  normalizeStayTaskName,
  normalizeStayMemo,
  toDateInputValue,
  copyToClipboard,
} from '../utils/timeFormat';
import { classifyTaskText } from '../utils/textClassifier';
import { LocationMapModal } from './LocationMapModal';

interface DailyTimelineEditorProps {
  logs: TimeLog[];
  categories: Category[];
  presets: TaskPreset[];
  locations: LocationItem[];
  onSaveLog: (logData: Omit<TimeLog, 'id'>, editId?: string) => void;
  onDeleteLog: (id: string) => void;
  onReassignCategory?: (id: string, newCategoryId: string) => void;
}

export const DailyTimelineEditor: React.FC<DailyTimelineEditorProps> = ({
  logs,
  categories,
  presets,
  locations,
  onSaveLog,
  onDeleteLog,
  onReassignCategory,
}) => {
  const getTodayStr = () => toDateInputValue();

  const [selectedDateStr, setSelectedDateStr] = useState<string>(getTodayStr());
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [copiedDayReport, setCopiedDayReport] = useState(false);
  const [copiedChronological, setCopiedChronological] = useState(false);
  const [reassigningCardId, setReassigningCardId] = useState<string | null>(null);
  const [autoClassifyEdit, setAutoClassifyEdit] = useState<boolean>(true);
  const [mapTargetLog, setMapTargetLog] = useState<TimeLog | null>(null);

  // Edit form states
  const [editStartTimeStr, setEditStartTimeStr] = useState<string>('09:00');
  const [editEndTimeStr, setEditEndTimeStr] = useState<string>('10:00');
  const [editCategoryId, setEditCategoryId] = useState<string>('office');
  const [editTaskName, setEditTaskName] = useState<string>('業務');
  const [editLocation, setEditLocation] = useState<string>('');
  const [editWorkNumber, setEditWorkNumber] = useState<string>('');
  const [editMeterBlocks, setEditMeterBlocks] = useState<number[]>([]);
  const [editMemo, setEditMemo] = useState<string>('');

  // Category map
  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  // Unique list of dates present in logs for quick pill navigation
  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const log of logs) {
      const d = new Date(log.startTime);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      set.add(`${y}-${m}-${day}`);
    }
    // Also include today and selectedDate
    set.add(getTodayStr());
    set.add(selectedDateStr);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [logs, selectedDateStr]);

  // Logs filtered and sorted chronologically (ascending by startTime) for the selected day
  const dayLogs = useMemo(() => {
    return logs
      .filter((log) => {
        const d = new Date(log.startTime);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}` === selectedDateStr;
      })
      .sort((a, b) => a.startTime - b.startTime);
  }, [logs, selectedDateStr]);

  // KPI Calculations for the selected day
  const dayStats = useMemo(() => {
    let totalMinutes = 0;
    let workMinutes = 0;
    let transitMinutes = 0;
    let breakMinutes = 0;
    let earliestStart = Infinity;
    let latestEnd = 0;

    const catTotals: Record<string, number> = {};

    dayLogs.forEach((l) => {
      totalMinutes += l.durationMinutes;
      earliestStart = Math.min(earliestStart, l.startTime);
      latestEnd = Math.max(latestEnd, l.endTime);

      catTotals[l.categoryId] = (catTotals[l.categoryId] || 0) + l.durationMinutes;

      if (l.categoryId === 'transit') {
        transitMinutes += l.durationMinutes;
      } else if (l.categoryId === 'break') {
        breakMinutes += l.durationMinutes;
      } else {
        workMinutes += l.durationMinutes;
      }
    });

    const spanMinutes =
      earliestStart !== Infinity && latestEnd > earliestStart
        ? Math.round((latestEnd - earliestStart) / (60 * 1000))
        : totalMinutes;

    return {
      count: dayLogs.length,
      totalMinutes,
      workMinutes,
      transitMinutes,
      breakMinutes,
      spanMinutes,
      earliestStart: earliestStart !== Infinity ? earliestStart : null,
      latestEnd: latestEnd > 0 ? latestEnd : null,
      catTotals,
    };
  }, [dayLogs]);

  // Date Navigation
  const handleShiftDate = (days: number) => {
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    date.setDate(date.getDate() + days);
    const newY = date.getFullYear();
    const newM = String(date.getMonth() + 1).padStart(2, '0');
    const newD = String(date.getDate()).padStart(2, '0');
    setSelectedDateStr(`${newY}-${newM}-${newD}`);
    setEditingLogId(null);
    setIsAddingNew(false);
  };

  // Helper to format date in Japanese
  const formatJapaneseDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const dayOfWeek = ['日', '月', '火', '水', '木', '金', '土'][date.getDay()];
    return `${y}年${m}月${d}日(${dayOfWeek})`;
  };

  // Open inline editor for an existing log
  const startEditLog = (log: TimeLog) => {
    const sDate = new Date(log.startTime);
    const eDate = new Date(log.endTime);

    const sHours = String(sDate.getHours()).padStart(2, '0');
    const sMins = String(sDate.getMinutes()).padStart(2, '0');
    const eHours = String(eDate.getHours()).padStart(2, '0');
    const eMins = String(eDate.getMinutes()).padStart(2, '0');

    setEditStartTimeStr(`${sHours}:${sMins}`);
    setEditEndTimeStr(`${eHours}:${eMins}`);
    setEditCategoryId(log.categoryId);
    setEditTaskName(log.taskName);
    setEditLocation(log.location || '本社オフィス');
    setEditWorkNumber(log.workNumber ? formatWorkNumber5(log.workNumber) : '');
    setEditMeterBlocks(log.meterBlocks || [1, 2, 3]);
    setEditMemo(log.memo || '');
    setEditingLogId(log.id);
    setIsAddingNew(false);
  };

  // Start new log insertion for this day
  const startNewLog = () => {
    // If there are existing logs, default start time to the end time of the last log
    let sTime = '09:00';
    let eTime = '10:00';
    if (dayLogs.length > 0) {
      const last = dayLogs[dayLogs.length - 1];
      const eDate = new Date(last.endTime);
      sTime = `${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;
      const nextEndDate = new Date(last.endTime + 60 * 60 * 1000);
      eTime = `${String(nextEndDate.getHours()).padStart(2, '0')}:${String(nextEndDate.getMinutes()).padStart(2, '0')}`;
    }

    setEditStartTimeStr(sTime);
    setEditEndTimeStr(eTime);
    setEditCategoryId('field');
    setEditTaskName('作業');
    setEditLocation(locations[0]?.name || '第1工区現場');
    setEditWorkNumber('');
    setEditMeterBlocks([1, 2, 3]);
    setEditMemo('');
    setEditingLogId(null);
    setIsAddingNew(true);
  };

  // Quick adjust time buttons (+/- 5 min, +/- 15 min)
  const adjustTime = (type: 'start' | 'end', deltaMinutes: number) => {
    const timeStr = type === 'start' ? editStartTimeStr : editEndTimeStr;
    const [h, m] = timeStr.split(':').map(Number);
    let total = h * 60 + m + deltaMinutes;
    if (total < 0) total = 0;
    if (total >= 24 * 60) total = 24 * 60 - 1;

    const newH = String(Math.floor(total / 60)).padStart(2, '0');
    const newM = String(total % 60).padStart(2, '0');
    const res = `${newH}:${newM}`;

    if (type === 'start') {
      setEditStartTimeStr(res);
    } else {
      setEditEndTimeStr(res);
    }
  };

  // Meter blocks toggle (1〜11)
  const toggleMeterBlock = (num: number) => {
    setEditMeterBlocks((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num].sort((a, b) => a - b)
    );
  };

  // Save the currently edited or new log
  const handleSaveCurrentEdit = () => {
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    const [sH, sM] = editStartTimeStr.split(':').map(Number);
    const [eH, eM] = editEndTimeStr.split(':').map(Number);

    const startDate = new Date(y, m - 1, d, sH, sM, 0, 0);
    let endDate = new Date(y, m - 1, d, eH, eM, 0, 0);

    // If end is before start, assume cross midnight
    if (endDate.getTime() <= startDate.getTime()) {
      endDate = new Date(endDate.getTime() + 24 * 60 * 60 * 1000);
    }

    const durationMinutes = Math.max(
      1,
      Math.round((endDate.getTime() - startDate.getTime()) / (60 * 1000))
    );

    const baselineRate = calculateCategoryBaselineRate(editCategoryId, editTaskName.trim());
    const logData: Omit<TimeLog, 'id'> = {
      categoryId: editCategoryId,
      taskName: editTaskName.trim() || '作業',
      startTime: startDate.getTime(),
      endTime: endDate.getTime(),
      durationMinutes,
      location: editLocation.trim(),
      memo: editMemo.trim(),
      workNumber: editWorkNumber.trim() ? formatWorkNumber5(editWorkNumber.trim()) : undefined,
      meterBlocks:
        editCategoryId === 'meter' && editTaskName === '検針'
          ? (editMeterBlocks.length > 0 ? editMeterBlocks : [1, 2, 3])
          : undefined,
      motionPercentage: baselineRate,
      motionActiveMinutes: Math.max(1, Math.round(durationMinutes * (baselineRate / 100))),
      motionDetected: true,
    };

    if (editingLogId) {
      onSaveLog(logData, editingLogId);
      setEditingLogId(null);
    } else if (isAddingNew) {
      onSaveLog(logData);
      setIsAddingNew(false);
    }
  };

  // Duplicate a log
  const handleDuplicateLog = (log: TimeLog) => {
    const duplicated: Omit<TimeLog, 'id'> = {
      ...log,
      startTime: log.endTime,
      endTime: log.endTime + (log.endTime - log.startTime),
      memo: log.memo ? `${log.memo} (複製)` : '複製記録',
    };
    onSaveLog(duplicated);
  };

  // Copy daily report for this day
  const handleCopyDayReport = async () => {
    const text = generateDailyReportText(dayLogs, categories);
    if (await copyToClipboard(text)) {
      setCopiedDayReport(true);
      setTimeout(() => setCopiedDayReport(false), 2500);
    }
  };

  // Copy pure chronological ledger (5-digit / 39 meter, time, content)
  const handleCopyChronologicalLedger = async () => {
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    const targetDate = new Date(y, m - 1, d);
    const text = generateChronologicalOutputText(dayLogs, categories, targetDate);
    if (await copyToClipboard(text)) {
      setCopiedChronological(true);
      setTimeout(() => setCopiedChronological(false), 2000);
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Date Navigation & Control Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Left: Date selector controls */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => handleShiftDate(-1)}
                className="p-1.5 hover:bg-white text-slate-700 hover:text-slate-900 rounded-md transition-colors cursor-pointer"
                title="前日へ"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDateStr(getTodayStr())}
                className="px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-white rounded-md transition-colors cursor-pointer"
              >
                本日
              </button>
              <button
                type="button"
                onClick={() => handleShiftDate(1)}
                className="p-1.5 hover:bg-white text-slate-700 hover:text-slate-900 rounded-md transition-colors cursor-pointer"
                title="翌日へ"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Native Date Input */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
              <input
                type="date"
                value={selectedDateStr}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDateStr(e.target.value);
                    setEditingLogId(null);
                    setIsAddingNew(false);
                  }
                }}
                className="text-xs font-bold font-mono text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              />
            </div>

            <span className="text-sm font-bold text-slate-900">
              {formatJapaneseDate(selectedDateStr)}
            </span>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startNewLog}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>この日に作業を追加</span>
            </button>

            <button
              type="button"
              onClick={handleCopyChronologicalLedger}
              disabled={dayLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              title="5桁番号(検針:00039)・時間・内容を順に時系列テキストでコピー"
            >
              {copiedChronological ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">時系列コピー完了</span>
                </>
              ) : (
                <>
                  <ListOrdered className="w-3.5 h-3.5 text-blue-600" />
                  <span>時系列台帳コピー</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyDayReport}
              disabled={dayLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {copiedDayReport ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">日報コピー完了</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5" />
                  <span>日報テキスト</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Available Dates Quick Pills Strip */}
        {availableDates.length > 1 && (
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto text-[11px]">
            <span className="text-slate-400 font-medium whitespace-nowrap">日付履歴:</span>
            {availableDates.slice(0, 8).map((dStr) => {
              const isSel = dStr === selectedDateStr;
              const count = logs.filter((l) => {
                const ld = new Date(l.startTime);
                const y = ld.getFullYear();
                const m = String(ld.getMonth() + 1).padStart(2, '0');
                const day = String(ld.getDate()).padStart(2, '0');
                return `${y}-${m}-${day}` === dStr;
              }).length;

              const isToday = dStr === getTodayStr();

              return (
                <button
                  key={dStr}
                  type="button"
                  onClick={() => {
                    setSelectedDateStr(dStr);
                    setEditingLogId(null);
                    setIsAddingNew(false);
                  }}
                  className={`px-2 py-0.5 rounded font-mono font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isSel
                      ? 'bg-blue-600 text-white font-bold'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {dStr.slice(5)} {isToday ? '(本日)' : ''} ({count}件)
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Day Summary KPI Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center sm:text-left">
          <div className="p-2 bg-slate-50 rounded-lg border border-slate-100">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              記録件数
            </span>
            <span className="text-base font-bold text-slate-900 font-mono">
              {dayStats.count} <span className="text-xs font-normal text-slate-500">件</span>
            </span>
          </div>

          <div className="p-2 bg-blue-50/70 rounded-lg border border-blue-100">
            <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider block">
              実働時間 (作業・検針)
            </span>
            <span className="text-base font-bold text-blue-900 font-mono">
              {formatDurationJP(dayStats.workMinutes)}
            </span>
          </div>

          <div className="p-2 bg-amber-50/70 rounded-lg border border-amber-100">
            <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">
              移動時間
            </span>
            <span className="text-base font-bold text-amber-900 font-mono">
              {formatDurationJP(dayStats.transitMinutes)}
            </span>
          </div>

          <div className="p-2 bg-emerald-50/70 rounded-lg border border-emerald-100">
            <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
              休憩時間
            </span>
            <span className="text-base font-bold text-emerald-900 font-mono">
              {formatDurationJP(dayStats.breakMinutes)}
            </span>
          </div>

          <div className="p-2 bg-indigo-50/70 rounded-lg border border-indigo-100 col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block">
              総拘束時間
            </span>
            <span className="text-base font-bold text-indigo-900 font-mono">
              {formatDurationJP(dayStats.spanMinutes)}
            </span>
          </div>
        </div>

        {/* Visual Timeline Bar if logs exist */}
        {dayLogs.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-slate-100">
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
              <span>時間帯分布: {formatTimeShort(dayStats.earliestStart || 0)} 〜 {formatTimeShort(dayStats.latestEnd || 0)}</span>
              <span>合計 {formatDurationJP(dayStats.totalMinutes)}</span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-100 flex overflow-hidden">
              {dayLogs.map((log) => {
                const cat = categoryMap.get(log.categoryId);
                const widthPercent = (log.durationMinutes / (dayStats.totalMinutes || 1)) * 100;
                return (
                  <div
                    key={log.id}
                    title={`${log.taskName} (${log.durationMinutes}分)`}
                    style={{
                      width: `${widthPercent}%`,
                      backgroundColor: cat?.color || '#94a3b8',
                    }}
                    className="h-full border-r border-white/40 last:border-r-0 hover:opacity-85 transition-opacity cursor-pointer"
                    onClick={() => startEditLog(log)}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Inline Add / Edit Panel Form */}
      {(isAddingNew || editingLogId) && (
        <div className="bg-blue-50/60 rounded-xl border-2 border-blue-400 p-4 shadow-sm animate-in fade-in duration-150 space-y-3">
          <div className="flex items-center justify-between border-b border-blue-200/60 pb-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
              <h3 className="text-sm font-bold text-blue-900">
                {isAddingNew ? '新規作業の時系列挿入' : '作業内容・時刻の直接編集'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingLogId(null);
                setIsAddingNew(false);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Time Picker & Quick Adjustment */}
          <div className="bg-white rounded-lg p-3 border border-blue-200 shadow-2xs space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2 text-xs font-bold text-slate-700">
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-blue-600" />
                <span>開始・終了時刻</span>
              </div>
              <span className="text-blue-700 font-mono">
                {(() => {
                  const [sH, sM] = editStartTimeStr.split(':').map(Number);
                  const [eH, eM] = editEndTimeStr.split(':').map(Number);
                  let diff = eH * 60 + eM - (sH * 60 + sM);
                  if (diff < 0) diff += 24 * 60;
                  return `計算所要: 約${diff}分`;
                })()}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Start Time */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 block">開始時刻</label>
                <div className="flex items-center gap-1">
                  <input
                    type="time"
                    value={editStartTimeStr}
                    onChange={(e) => setEditStartTimeStr(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono font-bold border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => adjustTime('start', -5)}
                    className="px-1.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                  >
                    -5分
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustTime('start', 5)}
                    className="px-1.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                  >
                    +5分
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustTime('start', 15)}
                    className="px-1.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                  >
                    +15分
                  </button>
                </div>
              </div>

              {/* End Time */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 block">終了時刻</label>
                <div className="flex items-center gap-1">
                  <input
                    type="time"
                    value={editEndTimeStr}
                    onChange={(e) => setEditEndTimeStr(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono font-bold border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => adjustTime('end', -5)}
                    className="px-1.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                  >
                    -5分
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustTime('end', 5)}
                    className="px-1.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                  >
                    +5分
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustTime('end', 15)}
                    className="px-1.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                  >
                    +15分
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Category & Task Name & 5-Digit Work Number */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Category */}
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">分野 (カテゴリ)</label>
              <select
                value={editCategoryId}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setEditCategoryId(nextCat);
                  if (editWorkNumber === '11011' && nextCat !== 'other' && nextCat !== 'field') {
                    setEditWorkNumber('');
                  }
                  const firstPreset = presets.find((p) => p.categoryId === nextCat);
                  if (firstPreset) setEditTaskName(firstPreset.name);
                }}
                className="w-full text-xs font-bold border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Task Name with Auto Classifier */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-700">
                  作業名 (テキスト解析)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoClassifyEdit;
                    setAutoClassifyEdit(next);
                    if (next && editTaskName.trim()) {
                      const res = classifyTaskText(editTaskName, categories);
                      setEditCategoryId(res.categoryId);
                    }
                  }}
                  className={`inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded cursor-pointer ${
                    autoClassifyEdit
                      ? 'bg-blue-100 text-blue-800 border border-blue-300'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5 text-blue-600" />
                  <span>自動分類: {autoClassifyEdit ? 'ON' : '手動'}</span>
                </button>
              </div>
              <input
                type="text"
                value={editTaskName}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditTaskName(val);
                  if (autoClassifyEdit && val.trim()) {
                    const res = classifyTaskText(val, categories);
                    setEditCategoryId(res.categoryId);
                  }
                }}
                placeholder="作業名（例: 会議、開発、学習、休憩、配管工事）"
                className="w-full text-xs font-bold border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {editTaskName.trim() && (
                <div className="mt-1">
                  {(() => {
                    const res = classifyTaskText(editTaskName, categories);
                    return res.isOther ? (
                      <span className="text-[10px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                        判定: その他（未分類）後から割り振れます
                      </span>
                    ) : (
                      <span className="text-[10px] text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 flex items-center gap-1 font-medium">
                        <Sparkles className="w-2.5 h-2.5 text-blue-600" />
                        自動判定: {res.categoryName}
                      </span>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* 5-Digit Work Number (常に編集・上書き可能) */}
            <div>
              <label className="text-[11px] font-bold text-blue-900 block mb-1">
                作業番号 (5桁数字・未入力時は自動判定)
              </label>
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-blue-700 font-mono">No.</span>
                <input
                  type="text"
                  maxLength={5}
                  value={editWorkNumber}
                  onChange={(e) => {
                    const num = e.target.value.replace(/\D/g, '');
                    setEditWorkNumber(num);
                  }}
                  onBlur={() => {
                    if (editWorkNumber.trim()) {
                      setEditWorkNumber(formatWorkNumber5(editWorkNumber));
                    }
                  }}
                  className="w-full text-xs font-mono font-bold border border-blue-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  placeholder={formatOutputWorkNumber({
                    taskName: editTaskName,
                    categoryId: editCategoryId,
                    location: editLocation,
                    memo: editMemo,
                  })}
                />
              </div>
            </div>
          </div>

          {/* Meter Blocks (1〜11) if Meter Reading */}
          {editCategoryId === 'meter' && editTaskName === '検針' && (
            <div className="bg-sky-50/70 p-2.5 rounded-lg border border-sky-200">
              <span className="text-[11px] font-bold text-sky-900 block mb-1">
                検針ブロック選択 (1〜11):
              </span>
              <div className="flex items-center gap-1 flex-wrap">
                {Array.from({ length: 11 }, (_, i) => i + 1).map((num) => {
                  const isChecked = editMeterBlocks.includes(num);
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => toggleMeterBlock(num)}
                      className={`w-7 h-7 text-xs font-bold font-mono rounded-md transition-colors ${
                        isChecked
                          ? 'bg-sky-600 text-white shadow-2xs'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Location & Memo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">場所</label>
              <input
                type="text"
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                list="location-options"
                placeholder="場所・現場名"
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <datalist id="location-options">
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">メモ</label>
              <input
                type="text"
                value={editMemo}
                onChange={(e) => setEditMemo(e.target.value)}
                placeholder="メモ・補足事項"
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Submit / Cancel Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-blue-200/60">
            <button
              type="button"
              onClick={() => {
                setEditingLogId(null);
                setIsAddingNew(false);
              }}
              className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              キャンセル
            </button>

            <button
              type="button"
              onClick={handleSaveCurrentEdit}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{editingLogId ? '更新を保存' : 'タイムラインに追加'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Chronological Detailed Timeline List */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-slate-900 tracking-tight">
              時系列詳細結果 ({dayLogs.length}件)
            </h3>
            <span className="text-[11px] text-slate-400">
              ※時刻順に整列・ワンクリックで直接編集可能
            </span>
          </div>

          {dayLogs.length === 0 && (
            <span className="text-xs text-amber-600 font-medium">
              この日の作業記録はまだありません
            </span>
          )}
        </div>

        {dayLogs.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-700">
                {formatJapaneseDate(selectedDateStr)} の記録がありません
              </p>
              <p className="text-xs text-slate-400 mt-1">
                「この日に作業を追加」ボタンから過去の記録を手動登録できます。
              </p>
            </div>
            <button
              type="button"
              onClick={startNewLog}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>この日に作業を追加</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {dayLogs.map((log, index) => {
              const cat = categoryMap.get(log.categoryId);
              const isEditing = editingLogId === log.id;

              // Check time gap with next log
              const nextLog = dayLogs[index + 1];
              let gapMinutes = 0;
              if (nextLog) {
                gapMinutes = Math.round((nextLog.startTime - log.endTime) / (60 * 1000));
              }

              return (
                <React.Fragment key={log.id}>
                  <div
                    className={`p-3 sm:p-4 transition-colors ${
                      isEditing ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      {/* Left: Number, Time, and Task Description */}
                      <div className="flex items-start gap-3">
                        {/* 5-Digit Number (検針:00039, 自社:00055, ミーティング:00056, 事務所:00001, 外回り:00051) */}
                        {(() => {
                          const outputNum = formatOutputWorkNumber(log, index + 1);
                          let badgeBg = 'bg-slate-100 text-slate-800 border-slate-300';
                          let label = '作業';

                          if (outputNum === '00039') {
                            badgeBg = 'bg-sky-100 text-sky-900 border-sky-300 shadow-2xs';
                            label = '検針';
                          } else if (outputNum === '00055') {
                            badgeBg = 'bg-indigo-100 text-indigo-900 border-indigo-300 shadow-2xs';
                            label = '自社';
                          } else if (outputNum === '00056') {
                            badgeBg = 'bg-purple-100 text-purple-900 border-purple-300 shadow-2xs';
                            label = '会議';
                          } else if (outputNum === '00001') {
                            badgeBg = 'bg-amber-100 text-amber-900 border-amber-300 shadow-2xs';
                            label = '事務所';
                          } else if (outputNum === '00053') {
                            badgeBg = 'bg-amber-100 text-amber-900 border-amber-300 shadow-2xs';
                            label = '入力';
                          } else if (outputNum === '10008') {
                            badgeBg = 'bg-teal-100 text-teal-900 border-teal-300 shadow-2xs';
                            label = '休憩';
                          } else if (outputNum === '11011') {
                            badgeBg = 'bg-amber-100 text-amber-900 border-amber-300 shadow-2xs';
                            label = log.taskName.includes('見積') ? '見積もり' : '不明';
                          } else if (outputNum === '00003') {
                            badgeBg = 'bg-cyan-100 text-cyan-900 border-cyan-300 shadow-2xs';
                            label = '準備';
                          } else if (outputNum === '00049') {
                            badgeBg = 'bg-rose-100 text-rose-900 border-rose-300 shadow-2xs';
                            label = '緊急対応';
                          } else if (outputNum === '00040') {
                            badgeBg = 'bg-emerald-100 text-emerald-900 border-emerald-300 shadow-2xs';
                            label = '保安・保守';
                          } else if (outputNum === '00050') {
                            badgeBg = 'bg-slate-200 text-slate-900 border-slate-400 shadow-2xs';
                            label = '現場番号内容不明';
                          } else if (outputNum === '00057') {
                            badgeBg = 'bg-blue-100 text-blue-900 border-blue-300 shadow-2xs';
                            label = 'PCA入力';
                          } else if (outputNum === '00100') {
                            badgeBg = 'bg-violet-100 text-violet-900 border-violet-300 shadow-2xs';
                            label = '研修';
                          } else if (outputNum === '10019') {
                            badgeBg = 'bg-slate-100 text-slate-900 border-slate-300 shadow-2xs';
                            label = '社内IT';
                          } else if (outputNum === '10015') {
                            badgeBg = 'bg-violet-100 text-violet-900 border-violet-300 shadow-2xs';
                            label = '移動';
                          } else if (outputNum === '10011') {
                            badgeBg = 'bg-blue-100 text-blue-900 border-blue-300 shadow-2xs';
                            label = '現地滞在';
                          } else if (outputNum === '00051') {
                            badgeBg = 'bg-emerald-100 text-emerald-900 border-emerald-300 shadow-2xs';
                            label = '外回り';
                          }

                          return (
                            <div className="shrink-0 flex flex-col items-center gap-0.5 min-w-[54px]">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded font-mono font-black text-xs border ${badgeBg}`}
                                title={`${label}: ${outputNum}`}
                              >
                                {outputNum}
                              </span>
                              <span className="text-[10px] font-bold text-slate-500">{label}</span>
                            </div>
                          );
                        })()}

                        {/* Time block */}
                        <div className="shrink-0 text-left sm:text-right min-w-[100px]">
                          <div className="text-xs font-mono font-bold text-slate-900">
                            {formatTimeShort(log.startTime)} - {formatTimeShort(log.endTime)}
                          </div>
                          <span className="inline-block text-[11px] font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded mt-0.5">
                            {log.durationMinutes}分 ({formatDurationJP(log.durationMinutes)})
                          </span>
                          {log.motionPercentage !== undefined && (
                            <div className="mt-0.5">
                              <span
                                className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded ${
                                  log.motionPercentage >= 50
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                                title={`スマホ動作検知: 実稼働${log.motionActiveMinutes ?? Math.round(log.durationMinutes * (log.motionPercentage / 100))}分 (${log.motionPercentage}%)`}
                              >
                                📱 {log.motionPercentage}%稼働
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Category Indicator & Details */}
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {/* Category Badge or Reassignment Dropdown for Other */}
                            {log.categoryId === 'other' || !cat ? (
                              <div className="relative inline-block">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReassigningCardId(reassigningCardId === log.id ? null : log.id)
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-bold text-[11px] border border-amber-300 cursor-pointer shadow-2xs transition-colors"
                                  title="未分類です。カテゴリを割り振れます"
                                >
                                  <AlertTriangle className="w-3 h-3 text-amber-600" />
                                  <span>その他 (割り振る)</span>
                                  <ChevronDown className="w-2.5 h-2.5" />
                                </button>

                                {reassigningCardId === log.id && (
                                  <div className="absolute left-0 top-full mt-1 z-40 bg-white rounded-xl border border-slate-200 shadow-xl p-2 w-52 space-y-1 animate-in fade-in zoom-in-95">
                                    <div className="text-[10px] font-bold text-slate-500 px-2 py-0.5 border-b border-slate-100">
                                      カテゴリを選択して割り振る
                                    </div>
                                    <div className="max-h-48 overflow-y-auto space-y-0.5">
                                      {categories
                                        .filter((c) => c.id !== 'other')
                                        .map((c) => (
                                          <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => {
                                              if (onReassignCategory) {
                                                onReassignCategory(log.id, c.id);
                                              }
                                              setReassigningCardId(null);
                                            }}
                                            className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left rounded hover:bg-slate-100 transition-colors cursor-pointer"
                                          >
                                            <span
                                              className="w-2.5 h-2.5 rounded-full shrink-0"
                                              style={{ backgroundColor: c.color }}
                                            />
                                            <span className="font-semibold text-slate-800">
                                              {c.name}
                                            </span>
                                          </button>
                                        ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: cat?.color || '#94a3b8' }}
                                />
                                <span className="text-xs font-bold text-slate-500">
                                  {cat?.name || '作業'}
                                </span>
                              </>
                            )}

                            <span className="text-sm font-bold text-slate-900">
                              {normalizeStayTaskName(log.taskName, log.memo)}
                            </span>

                            {/* 5-Digit Work Number */}
                            {log.workNumber && (
                              <span className="inline-flex items-center gap-0.5 text-xs font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded-md">
                                <Hash className="w-3 h-3 text-emerald-600" />
                                <span>No.{formatWorkNumber5(log.workNumber)}</span>
                              </span>
                            )}

                            {/* Meter Blocks */}
                            {log.meterBlocks && log.meterBlocks.length > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-xs font-mono font-bold text-sky-800 bg-sky-50 border border-sky-300 px-2 py-0.5 rounded-md">
                                <Layers className="w-3 h-3 text-sky-600" />
                                <span>[{log.meterBlocks.join(',')}]</span>
                              </span>
                            )}
                          </div>

                          {/* Location & Memo */}
                          <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                            {(log.location || log.coordinates) && (
                              <button
                                type="button"
                                onClick={() => setMapTargetLog(log)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-rose-50 text-blue-700 font-semibold transition-colors cursor-pointer"
                                title="タップしてマップで位置を確認"
                              >
                                <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                                <span className="underline underline-offset-2">
                                  {log.location || '座標記録あり'}
                                </span>
                              </button>
                            )}
                            {log.memo && (
                              <span className="text-slate-600 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                                {normalizeStayMemo(log.memo)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Actions */}
                      <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditLog(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-md transition-colors cursor-pointer"
                          title="この記録を編集"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>編集</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDuplicateLog(log)}
                          className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                          title="この作業を直後に複製"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteLog(log.id)}
                          className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                          title="削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Visual Gap Notice between tasks if > 0 or overlap */}
                  {gapMinutes !== 0 && nextLog && (
                    <div className="px-4 py-1 bg-slate-50 text-[10px] font-mono flex items-center justify-between border-t border-b border-dashed border-slate-200">
                      {gapMinutes > 0 ? (
                        <span className="text-slate-500">
                          ⏱ 空き時間: {gapMinutes}分（次の作業 {formatTimeShort(nextLog.startTime)} まで）
                        </span>
                      ) : (
                        <span className="text-amber-700 font-bold flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 text-amber-500" />
                          <span>時刻の重複: {-gapMinutes}分 重なっています</span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          // Quick insert fill in gap
                          const sH = String(new Date(log.endTime).getHours()).padStart(2, '0');
                          const sM = String(new Date(log.endTime).getMinutes()).padStart(2, '0');
                          const eH = String(new Date(nextLog.startTime).getHours()).padStart(2, '0');
                          const eM = String(new Date(nextLog.startTime).getMinutes()).padStart(2, '0');
                          setEditStartTimeStr(`${sH}:${sM}`);
                          setEditEndTimeStr(`${eH}:${eM}`);
                          setEditCategoryId('transit');
                          setEditTaskName('移動');
                          setEditLocation('移動中');
                          setIsAddingNew(true);
                          setEditingLogId(null);
                        }}
                        className="text-blue-600 hover:underline font-bold"
                      >
                        {gapMinutes > 0 ? '＋ この隙間に記録を挿入' : '時刻を調整'}
                      </button>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>

      <LocationMapModal
        isOpen={Boolean(mapTargetLog)}
        onClose={() => setMapTargetLog(null)}
        locationName={mapTargetLog?.location}
        coordinates={mapTargetLog?.coordinates}
        title={
          mapTargetLog
            ? `${formatTimeShort(mapTargetLog.startTime)}〜${formatTimeShort(mapTargetLog.endTime)} ${normalizeStayTaskName(mapTargetLog.taskName, mapTargetLog.memo)}`
            : '位置・マップ確認'
        }
        onEditLocation={
          mapTargetLog
            ? () => {
                const target = mapTargetLog;
                setMapTargetLog(null);
                startEditLog(target);
              }
            : undefined
        }
        onUpdateCoords={
          mapTargetLog
            ? (newLocName, newCoords) => {
                const target = mapTargetLog;
                const { id: _id, ...rest } = target;
                onSaveLog(
                  {
                    ...rest,
                    location: newLocName || target.location,
                    coordinates: newCoords,
                  },
                  target.id
                );
                setMapTargetLog({
                  ...target,
                  location: newLocName || target.location,
                  coordinates: newCoords,
                });
              }
            : undefined
        }
      />
    </div>
  );
};
