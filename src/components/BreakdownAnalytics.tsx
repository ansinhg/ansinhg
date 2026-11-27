import React, { useState, useMemo } from 'react';
import {
  Calendar,
  PieChart,
  Clock,
  ChevronDown,
  ChevronUp,
  Download,
  Share2,
  TrendingUp,
  Search,
  Plus,
  Check,
  Layers,
  Smartphone,
  Sparkles,
  X,
  ArrowUpDown,
  Hash,
} from 'lucide-react';
import { Category, TimeFilterPeriod, TimeLog } from '../types';
import {
  calculateBreakdowns,
  calculateTaskContentAggregates,
  filterLogsByPeriod,
  formatDurationJP,
  formatDateJP,
  formatTimeShort,
  exportToCSV,
  sortCategoriesForDate,
  formatOutputWorkNumber,
  STANDARD_WORK_CODES,
  toDateInputValue,
  downloadCsvString,
} from '../utils/timeFormat';
import { classifyTaskText } from '../utils/textClassifier';
import { getWorkCodeBadgeMeta } from '../utils/workCodeStyles';

interface BreakdownAnalyticsProps {
  logs: TimeLog[];
  categories: Category[];
  onOpenReportModal: () => void;
  onAddManualLog?: (log: Omit<TimeLog, 'id'>) => void;
}

export const BreakdownAnalytics: React.FC<BreakdownAnalyticsProps> = ({
  logs,
  categories,
  onOpenReportModal,
  onAddManualLog,
}) => {
  const [viewMode, setViewMode] = useState<'tasks' | 'categories'>('tasks');
  const [period, setPeriod] = useState<TimeFilterPeriod>('today');
  const [customDate, setCustomDate] = useState<string>(() => toDateInputValue());
  const [taskSearchQuery, setTaskSearchQuery] = useState<string>('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [taskSortBy, setTaskSortBy] = useState<'duration_desc' | 'duration_asc' | 'count_desc' | 'name_asc'>('duration_desc');
  const [expandedTaskName, setExpandedTaskName] = useState<string | null>(null);
  const [isQuickEntryOpen, setIsQuickEntryOpen] = useState<boolean>(false);
  const [entryTaskName, setEntryTaskName] = useState<string>('コーディング');
  const [entryDate, setEntryDate] = useState<string>(() => toDateInputValue());
  const [entryStartTime, setEntryStartTime] = useState<string>('09:00');
  const [entryEndTime, setEntryEndTime] = useState<string>('10:30');
  const [entryCategoryId, setEntryCategoryId] = useState<string>('dev');
  const [entryLocation, setEntryLocation] = useState<string>('本社オフィス');
  const [entryMemo, setEntryMemo] = useState<string>('');
  const [entryMotionDetected, setEntryMotionDetected] = useState<boolean>(true);
  const [entryMotionPercentage, setEntryMotionPercentage] = useState<number>(85);
  const [entrySuccessToast, setEntrySuccessToast] = useState<string | null>(null);

  // Categories Hover/Expansion for Category View
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  // 1. Filter logs by selected date period
  const filteredLogs = useMemo(() => {
    return filterLogsByPeriod(logs, period, customDate);
  }, [logs, period, customDate]);

  // 2. Automated Task Content Aggregation (作業内容別 合計作業時間 & スマホ稼働時間)
  const taskAggregatesData = useMemo(() => {
    const data = calculateTaskContentAggregates(
      filteredLogs,
      categories,
      taskSearchQuery,
      selectedCategoryFilter
    );

    // Apply sorting
    const sorted = [...data.aggregates].sort((a, b) => {
      if (taskSortBy === 'duration_desc') return b.totalMinutes - a.totalMinutes;
      if (taskSortBy === 'duration_asc') return a.totalMinutes - b.totalMinutes;
      if (taskSortBy === 'count_desc') return b.count - a.count;
      if (taskSortBy === 'name_asc') return a.taskName.localeCompare(b.taskName, 'ja');
      return 0;
    });

    return {
      ...data,
      aggregates: sorted,
    };
  }, [filteredLogs, categories, taskSearchQuery, selectedCategoryFilter, taskSortBy]);

  // 3. Category Breakdown for Donut Chart
  const { totalMinutes, workMinutes, transitMinutes, breakMinutes, breakdowns, topTasks } = useMemo(() => {
    return calculateBreakdowns(filteredLogs, categories);
  }, [filteredLogs, categories]);

  // 移動は業務であり休憩と合算しない（実働 + 移動 = 合計業務時間）
  const workAndTransitMinutes = useMemo(() => {
    return Math.max(0, totalMinutes - breakMinutes);
  }, [totalMinutes, breakMinutes]);

  // 5桁のナンバー別カウント集計（業務コード分析）
  const workNumberAggregates = useMemo(() => {
    const map = new Map<
      string,
      {
        code: string;
        label: string;
        count: number;
        totalMinutes: number;
        motionMinutes: number;
      }
    >();

    filteredLogs.forEach((log) => {
      const code = formatOutputWorkNumber(log);
      const standard = STANDARD_WORK_CODES.find((s) => s.code === code);
      const label = standard
        ? standard.label
        : /^\d{5}$/.test(code)
        ? `工区 No.${code}`
        : '現場 / 作業';

      const existing = map.get(code) || {
        code,
        label,
        count: 0,
        totalMinutes: 0,
        motionMinutes: 0,
      };

      const duration = log.durationMinutes || 0;
      existing.count += 1;
      existing.totalMinutes += duration;

      const motionMins =
        log.motionActiveMinutes !== undefined
          ? log.motionActiveMinutes
          : log.motionPercentage !== undefined
          ? Math.round(duration * (log.motionPercentage / 100))
          : 0;
      existing.motionMinutes += motionMins;

      map.set(code, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalMinutes - a.totalMinutes);
  }, [filteredLogs]);

  // Donut chart path calculations
  const donutSegments = useMemo(() => {
    if (totalMinutes === 0) return [];

    let accumulatedAngle = 0;
    return breakdowns
      .filter((b) => b.totalMinutes > 0)
      .map((b) => {
        const angle = (b.totalMinutes / totalMinutes) * 360;
        const startAngle = accumulatedAngle;
        const endAngle = accumulatedAngle + angle;
        accumulatedAngle += angle;

        const radius = 68;
        const cx = 90;
        const cy = 90;

        const startRad = ((startAngle - 90) * Math.PI) / 180;
        const endRad = ((endAngle - 90) * Math.PI) / 180;

        const x1 = cx + radius * Math.cos(startRad);
        const y1 = cy + radius * Math.sin(startRad);
        const x2 = cx + radius * Math.cos(endRad);
        const y2 = cy + radius * Math.sin(endRad);

        const largeArc = angle > 180 ? 1 : 0;
        const pathData =
          angle >= 359.99
            ? `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius}`
            : `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;

        return {
          categoryId: b.category.id,
          name: b.category.name,
          color: b.category.color,
          percentage: b.percentage,
          minutes: b.totalMinutes,
          pathData,
        };
      });
  }, [breakdowns, totalMinutes]);

  const activeCategoryDetail = useMemo(() => {
    if (!hoveredCategory) return null;
    return breakdowns.find((b) => b.category.id === hoveredCategory) || null;
  }, [hoveredCategory, breakdowns]);

  // Calculate inline duration preview
  const calculatedInlineMinutes = useMemo(() => {
    if (!entryStartTime || !entryEndTime) return 0;
    const [sH, sM] = entryStartTime.split(':').map(Number);
    const [eH, eM] = entryEndTime.split(':').map(Number);
    const mins = (eH * 60 + eM) - (sH * 60 + sM);
    return Math.max(0, mins);
  }, [entryStartTime, entryEndTime]);

  // Handle Quick Inline Task Submit
  const handleQuickEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryTaskName.trim()) return;

    const [year, month, day] = entryDate.split('-').map(Number);
    const [sH, sM] = entryStartTime.split(':').map(Number);
    const [eH, eM] = entryEndTime.split(':').map(Number);

    const start = new Date(year, month - 1, day, sH, sM).getTime();
    const end = new Date(year, month - 1, day, eH, eM).getTime();
    const duration = Math.max(1, Math.round((end - start) / (60 * 1000)));

    const motionMins = entryMotionDetected ? Math.round(duration * (entryMotionPercentage / 100)) : 0;

    if (onAddManualLog) {
      onAddManualLog({
        categoryId: entryCategoryId,
        taskName: entryTaskName.trim(),
        startTime: start,
        endTime: Math.max(start + 60000, end),
        durationMinutes: duration,
        location: entryLocation.trim() || '本社オフィス',
        memo: entryMemo.trim(),
        motionActiveMinutes: motionMins,
        motionPercentage: entryMotionDetected ? entryMotionPercentage : 0,
        motionDetected: entryMotionDetected,
      });

      setEntrySuccessToast(`「${entryTaskName}」(${formatDurationJP(duration)}) を登録しました`);
      setTimeout(() => setEntrySuccessToast(null), 3500);
      setEntryMemo('');
    }
  };

  // Popular task chips for quick auto-fill
  const popularTaskChips = [
    { name: 'コーディング', catId: 'dev' },
    { name: 'ミーティング', catId: 'meeting' },
    { name: '休憩', catId: 'break' },
    { name: '検針', catId: 'meter' },
    { name: '現場作業', catId: 'field' },
    { name: '学習', catId: 'study' },
    { name: '点検・保守巡回', catId: 'inspection' },
    { name: '移動', catId: 'transit' },
    { name: '見積もり', catId: 'sales' },
  ];

  const handleDownloadCSV = () => {
    const csvContent = exportToCSV(filteredLogs, categories);
    downloadCsvString(csvContent, `chronolog_${period}_${Date.now()}.csv`);
  };

  return (
    <div className="space-y-6">
      {/* View Switcher Bar & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('tasks')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              viewMode === 'tasks'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-4 h-4 text-blue-600" />
            <span>各作業内容別の合計時間集計</span>
            <span className="px-1.5 py-0.2 bg-blue-100 text-blue-800 text-[10px] rounded-full font-mono">
              {taskAggregatesData.uniqueTaskCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('categories')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              viewMode === 'categories'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PieChart className="w-4 h-4 text-purple-600" />
            <span>分野・カテゴリー別内訳</span>
          </button>
        </div>

        {/* Quick manual entry toggle button */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsQuickEntryOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
              isQuickEntryOpen
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Plus className={`w-4 h-4 transition-transform ${isQuickEntryOpen ? 'rotate-45' : ''}`} />
            <span>{isQuickEntryOpen ? '入力欄を閉じる' : '開始・終了時刻を入力して追加'}</span>
          </button>
        </div>
      </div>

      {/* Quick Start / End Time Inline Input Card */}
      {isQuickEntryOpen && (
        <div className="bg-linear-to-br from-blue-50/50 via-white to-indigo-50/30 rounded-2xl border-2 border-blue-200 p-4 sm:p-5 shadow-sm space-y-4 animate-in fade-in zoom-in-98 duration-150">
          <div className="flex items-center justify-between border-b border-blue-100 pb-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-blue-600 text-white">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  作業の開始時刻・終了時刻を入力して登録
                </h3>
                <p className="text-[11px] text-slate-500">
                  コーディング、ミーティング、休憩などの作業時間と、スマホ動作検知状況を即座に記録・自動集計します
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsQuickEntryOpen(false)}
              className="text-slate-400 hover:text-slate-600 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {entrySuccessToast && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold rounded-xl flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{entrySuccessToast}</span>
            </div>
          )}

          {/* Popular task presets shortcut chips */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-600">よく使う作業内容をクイック選択:</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {popularTaskChips.map((chip) => (
                <button
                  key={chip.name}
                  type="button"
                  onClick={() => {
                    setEntryTaskName(chip.name);
                    setEntryCategoryId(chip.catId);
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                    entryTaskName === chip.name
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs font-bold'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {chip.name}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleQuickEntrySubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Task Name */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  作業内容 (タスク名)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={entryTaskName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEntryTaskName(val);
                      if (val.trim()) {
                        const classified = classifyTaskText(val, categories);
                        setEntryCategoryId(classified.categoryId);
                      }
                    }}
                    placeholder="例: コーディング, ミーティング, 休憩, 検針..."
                    className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="absolute right-2.5 top-2.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                  </div>
                </div>
              </div>

              {/* Date */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  日付
                </label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono-numbers"
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  カテゴリー (自動判定)
                </label>
                <select
                  value={entryCategoryId}
                  onChange={(e) => setEntryCategoryId(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {sortCategoriesForDate(categories).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Start Time */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  開始時刻
                </label>
                <input
                  type="time"
                  required
                  value={entryStartTime}
                  onChange={(e) => setEntryStartTime(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono-numbers"
                />
              </div>

              {/* End Time */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  終了時刻
                </label>
                <input
                  type="time"
                  required
                  value={entryEndTime}
                  onChange={(e) => setEntryEndTime(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono-numbers"
                />
              </div>

              {/* Location */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  場所
                </label>
                <input
                  type="text"
                  value={entryLocation}
                  onChange={(e) => setEntryLocation(e.target.value)}
                  placeholder="本社オフィス / 現場"
                  className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Calculated Duration Display */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  自動計算された所要時間
                </label>
                <div className="w-full text-xs font-bold text-blue-800 px-3 py-2 bg-blue-100/70 border border-blue-200 rounded-xl flex items-center justify-between font-mono-numbers">
                  <span>所要時間:</span>
                  <span>{formatDurationJP(calculatedInlineMinutes)} ({calculatedInlineMinutes}分)</span>
                </div>
              </div>
            </div>

            {/* Smartphone Motion Detection toggle card */}
            <div className="p-3 bg-white/80 rounded-xl border border-blue-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={entryMotionDetected}
                  onChange={(e) => setEntryMotionDetected(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                />
                <div className="flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-bold text-slate-800">
                    スマホ動作検知（この時間稼働していたかを記録）
                  </span>
                </div>
              </label>

              {entryMotionDetected && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500 text-[11px]">稼働率:</span>
                  {[50, 75, 85, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setEntryMotionPercentage(pct)}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        entryMotionPercentage === pct
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                  <span className="font-mono font-bold text-blue-700 ml-1">
                    実働: 約{Math.round(calculatedInlineMinutes * (entryMotionPercentage / 100))}分
                  </span>
                </div>
              )}
            </div>

            {/* Submit button */}
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={!entryTaskName.trim() || calculatedInlineMinutes <= 0}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>この作業時間を登録して集計に反映</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Control bar: Period Selector & Filters & Actions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Period selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>集計期間:</span>
            </span>

            {[
              { id: 'today', label: '本日' },
              { id: 'yesterday', label: '昨日' },
              { id: 'this_week', label: '今週' },
              { id: 'this_month', label: '今月' },
              { id: 'all', label: '全期間' },
              { id: 'custom', label: '日付指定' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setPeriod(item.id as TimeFilterPeriod)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  period === item.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}

            {period === 'custom' && (
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="text-xs px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono-numbers"
              />
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadCSV}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>CSV出力</span>
            </button>
            <button
              onClick={onOpenReportModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-blue-600" />
              <span>日報テキスト</span>
            </button>
          </div>
        </div>

        {/* Task Content Filter Bar (Only active in Tasks view, or available everywhere) */}
        {viewMode === 'tasks' && (
          <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-1 items-center gap-2 flex-wrap">
              {/* Search by task content */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={taskSearchQuery}
                  onChange={(e) => setTaskSearchQuery(e.target.value)}
                  placeholder="作業内容で絞り込み (例: コーディング, ミーティング, 休憩...)"
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                />
                {taskSearchQuery && (
                  <button
                    onClick={() => setTaskSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Category selector filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">分類:</span>
                <select
                  value={selectedCategoryFilter}
                  onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                  className="text-xs px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white"
                >
                  <option value="all">すべてのカテゴリー</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sort by dropdown */}
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={taskSortBy}
                  onChange={(e) => setTaskSortBy(e.target.value as any)}
                  className="text-xs px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white font-medium"
                >
                  <option value="duration_desc">合計時間 (多い順)</option>
                  <option value="duration_asc">合計時間 (少ない順)</option>
                  <option value="count_desc">実施回数 (多い順)</option>
                  <option value="name_asc">作業名 (50音順)</option>
                </select>
              </div>
            </div>

            {/* Quick Keyword Chips */}
            <div className="flex items-center gap-1 flex-wrap text-[11px]">
              <span className="text-slate-400 font-medium">クイック絞込:</span>
              {['すべて', 'コーディング', 'ミーティング', '休憩', '検針', '現場作業', '学習'].map((kw) => {
                const isActive = kw === 'すべて' ? !taskSearchQuery : taskSearchQuery === kw;
                return (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => setTaskSearchQuery(kw === 'すべて' ? '' : kw)}
                    className={`px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white border-blue-600 font-bold'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {kw}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* KPI Cards Grid (4 columns: 合計業務時間、5桁番号別カウント、稼働率算定時間、休憩時間) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. 集計合計時間（移動は業務であり休憩と合算しない） */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-bold text-slate-600 flex items-center justify-between">
            <span>対象期間の合計業務時間</span>
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-slate-900 font-mono-numbers">
              {formatDurationJP(workAndTransitMinutes)}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            実働: {formatDurationJP(workMinutes)} + 移動: {formatDurationJP(transitMinutes)} (業務計上)
          </div>
        </div>

        {/* 2. 5桁番号別カウント（業務コード分析） */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-bold text-slate-600 flex items-center justify-between">
            <span>5桁番号別カウント</span>
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-indigo-700 font-mono-numbers">
              {filteredLogs.length}
            </span>
            <span className="text-xs text-slate-500 font-medium">件 ({workNumberAggregates.length}分類)</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500 truncate">
            {workNumberAggregates.slice(0, 3).map((w) => `${w.code}: ${w.count}件`).join(' / ')}
          </div>
        </div>

        {/* 3. 稼働率算定時間 (スマホ動作・実稼働から表記変更) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-bold text-slate-600 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
              <span>稼働率算定時間</span>
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-emerald-700 font-mono-numbers">
              {formatDurationJP(taskAggregatesData.totalMotionMinutes)}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            平均稼働率: <strong className="text-emerald-800 font-mono font-bold">{taskAggregatesData.overallMotionPercentage}%</strong> (区間累計)
          </div>
        </div>

        {/* 4. 休憩時間（移動は業務であり休憩と合計しない） */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-bold text-slate-600 flex items-center justify-between">
            <span>休憩時間</span>
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-slate-700 font-mono-numbers">
              {formatDurationJP(breakMinutes)}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            ※移動 ({formatDurationJP(transitMinutes)}) は業務時間に合算計上
          </div>
        </div>
      </div>

      {/* 5桁番号別 集計・カウント分析（業務コード） */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Hash className="w-4 h-4 text-indigo-600" />
            <h4 className="text-xs sm:text-sm font-bold text-slate-900">
              5桁番号別 集計・カウント分析（業務コード別）
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-500">
            全{workNumberAggregates.length}分類
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {workNumberAggregates.map((wn) => {
            const { badgeClass } = getWorkCodeBadgeMeta(wn.code, wn.label);

            return (
              <div
                key={wn.code}
                className={`p-3 rounded-xl border ${badgeClass} flex flex-col justify-between space-y-1.5`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs text-slate-900">No.{wn.code}</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-700">
                    {wn.count}件
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-800 truncate">{wn.label}</div>
                <div className="text-xs font-mono font-black text-slate-900">
                  {formatDurationJP(wn.totalMinutes)}
                </div>
                <div className="text-[10px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-200/50">
                  <span>稼働率算定時間:</span>
                  <span className="font-mono font-bold text-slate-700">{formatDurationJP(wn.motionMinutes)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* VIEW 1: 各作業内容ごとの合計時間集計 (Task Content Aggregates View) */}
      {viewMode === 'tasks' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-blue-600" />
                  <span>各作業内容別の合計作業時間（自動計算）</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  入力された開始時刻・終了時刻から各作業（コーディング、ミーティング、休憩など）の合計時間、実施回数、スマホ稼働検知率を自動集計しています
                </p>
              </div>

              <div className="text-xs text-slate-500">
                表示中: <strong className="text-slate-800 font-mono">{taskAggregatesData.aggregates.length}</strong> 件の作業内容
              </div>
            </div>

            {/* Task aggregate cards list */}
            <div className="space-y-3">
              {taskAggregatesData.aggregates.map((item) => {
                const isExpanded = expandedTaskName === item.taskName;
                return (
                  <div
                    key={item.taskName}
                    className="border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-all bg-white hover:shadow-xs space-y-3"
                  >
                    {/* Top Row: Task Name, Category Badge, and Total Time */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs"
                          style={{ backgroundColor: item.categoryColor }}
                        />
                        <h4 className="text-base font-black text-slate-900 tracking-tight">
                          {item.taskName}
                        </h4>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          {item.categoryName}
                        </span>
                        <span className="text-xs text-slate-500 font-medium">
                          実施: <strong className="text-slate-800 font-mono">{item.count}回</strong> (平均: {formatDurationJP(item.avgMinutes)})
                        </span>
                      </div>

                      {/* Total Duration Highlighting */}
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs text-slate-400 font-bold">合計作業時間:</span>
                        <span className="text-xl sm:text-2xl font-black text-blue-700 font-mono-numbers">
                          {item.formattedDuration}
                        </span>
                        <span className="text-xs font-bold text-slate-500 font-mono">
                          ({item.totalMinutes}分 / {item.percentage}%)
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar of Task Share */}
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(3, item.percentage)}%`,
                          backgroundColor: item.categoryColor,
                        }}
                      />
                    </div>

                    {/* Bottom Row: Smartphone Motion Detection Stat & History Toggle */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs">
                      {/* Smartphone Motion Sensor Stats */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <div
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${
                            item.motionPercentage >= 50
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                          <span>
                            稼働率算定時間 {formatDurationJP(item.motionActiveMinutes)}
                          </span>
                          <span className="font-mono font-bold bg-white/70 px-1.5 py-0.2 rounded border border-emerald-300">区間累計平均稼働率: {item.motionPercentage}%</span>
                        </div>

                        {item.motionPercentage >= 50 ? (
                          <span className="text-[11px] text-emerald-700 font-medium">
                            🟢 活発な身体・端末移動あり
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            🟡 静止状態（デスクワーク・机上等）
                          </span>
                        )}
                      </div>

                      {/* Expand / Collapse Individual Logs */}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTaskName(isExpanded ? null : item.taskName)
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        <span>{isExpanded ? '作業記録一覧を閉じる' : `個別の作業記録を見る (${item.count}件)`}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {/* Expanded detail accordion: List of each time log for this task */}
                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-2 bg-slate-50/70 p-3 rounded-xl animate-in fade-in">
                        <div className="text-[11px] font-bold text-slate-600 flex items-center justify-between">
                          <span>「{item.taskName}」の実施履歴一覧</span>
                          <span>開始〜終了時刻 / 所要時間 / 稼働率算定時間</span>
                        </div>
                        <div className="divide-y divide-slate-200/60">
                          {item.logs.map((log) => (
                            <div
                              key={log.id}
                              className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-slate-500 font-mono text-[11px]">
                                  {formatDateJP(log.startTime)}
                                </span>
                                <span className="font-bold text-slate-800 font-mono">
                                  {formatTimeShort(log.startTime)} 〜 {formatTimeShort(log.endTime)}
                                </span>
                                {log.location && (
                                  <span className="text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                                    📍 {log.location}
                                  </span>
                                )}
                                {log.memo && (
                                  <span className="text-slate-500 italic text-[11px] truncate max-w-xs">
                                    "{log.memo}"
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 justify-end">
                                <span className="font-bold text-blue-700 font-mono">
                                  {formatDurationJP(log.durationMinutes)}
                                </span>
                                {log.motionPercentage !== undefined && (
                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                      log.motionPercentage >= 50
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-200 text-slate-700'
                                    }`}
                                  >
                                    📱 {log.motionPercentage}%稼働
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {taskAggregatesData.aggregates.length === 0 && (
                <div className="py-12 text-center text-slate-400 text-sm space-y-2">
                  <p>該当する作業内容の記録がありません</p>
                  <p className="text-xs text-slate-400">
                    上の「開始・終了時刻を入力して追加」または打刻画面から作業を記録してください
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: 分野・カテゴリー別内訳 & 円グラフ (Category Breakdown View) */}
      {viewMode === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Donut Chart & Category Details (7 cols) */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <PieChart className="w-5 h-5 text-purple-600" />
                <span>作業分野別の時間内訳と構成比</span>
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                総時間: {formatDurationJP(totalMinutes)}
              </span>
            </div>

            {/* Donut chart + center indicator */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-8 py-2">
              <div className="relative w-44 h-44 shrink-0">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 180 180">
                  {donutSegments.length === 0 ? (
                    <circle
                      cx="90"
                      cy="90"
                      r="68"
                      fill="transparent"
                      stroke="#f1f5f9"
                      strokeWidth="24"
                    />
                  ) : (
                    donutSegments.map((seg) => (
                      <path
                        key={seg.categoryId}
                        d={seg.pathData}
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth="24"
                        className="transition-all duration-200 cursor-pointer hover:opacity-80"
                        onMouseEnter={() => setHoveredCategory(seg.categoryId)}
                        onMouseLeave={() => setHoveredCategory(null)}
                      />
                    ))
                  )}
                </svg>

                {/* Donut hole center text */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                  {activeCategoryDetail ? (
                    <>
                      <span className="text-[10px] font-bold text-slate-400">
                        {activeCategoryDetail.category.name}
                      </span>
                      <span className="text-xl font-black text-slate-900 font-mono-numbers">
                        {activeCategoryDetail.percentage.toFixed(0)}%
                      </span>
                      <span className="text-[11px] text-slate-500 font-mono">
                        {formatDurationJP(activeCategoryDetail.totalMinutes)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        総稼働時間
                      </span>
                      <span className="text-lg font-black text-slate-900 font-mono-numbers">
                        {formatDurationJP(totalMinutes)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Legend with interactive highlight */}
              <div className="flex-1 w-full space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {breakdowns.map((b) => (
                  <div
                    key={b.category.id}
                    onMouseEnter={() => setHoveredCategory(b.category.id)}
                    onMouseLeave={() => setHoveredCategory(null)}
                    className={`flex items-center justify-between p-2 rounded-lg text-xs transition-colors cursor-pointer ${
                      hoveredCategory === b.category.id ? 'bg-slate-100 font-bold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: b.category.color }}
                      />
                      <span className="text-slate-800 font-medium truncate">{b.category.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-slate-600">{formatDurationJP(b.totalMinutes)}</span>
                      <span className="font-mono font-bold text-slate-900 w-9 text-right">
                        {b.percentage.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Category breakdown accordion list */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-700">カテゴリー別の詳細内訳:</div>
              {breakdowns
                .filter((b) => b.totalMinutes > 0)
                .map((b) => {
                  const isExp = expandedCategoryId === b.category.id;
                  return (
                    <div
                      key={b.category.id}
                      className="border border-slate-200 rounded-xl p-3 bg-white space-y-2"
                    >
                      <div
                        onClick={() => setExpandedCategoryId(isExp ? null : b.category.id)}
                        className="flex items-center justify-between cursor-pointer select-none"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: b.category.color }}
                          />
                          <span className="font-bold text-slate-900 text-xs">{b.category.name}</span>
                          <span className="text-[11px] text-slate-500 font-mono">
                            ({b.logCount}件の記録)
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold font-mono text-slate-800 text-xs">
                            {formatDurationJP(b.totalMinutes)} ({b.percentage.toFixed(0)}%)
                          </span>
                          {isExp ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </div>
                      </div>

                      {isExp && (
                        <div className="pt-2 border-t border-slate-100 space-y-1.5 pl-4">
                          {b.taskBreakdown.map((t) => (
                            <div
                              key={t.taskName}
                              className="flex items-center justify-between text-xs text-slate-600"
                            >
                              <span>{t.taskName}</span>
                              <span className="font-mono">
                                {formatDurationJP(t.minutes)} ({t.count}回 / {t.percentage.toFixed(0)}%)
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Right: Top Tasks Ranking (5 cols) */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-blue-600" />
                <span>作業時間ランキング</span>
              </h3>
            </div>

            <div className="space-y-3">
              {topTasks.slice(0, 8).map((task, idx) => (
                <div key={task.taskName} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 truncate pr-2">
                      <span className="font-mono font-bold text-slate-400 text-[10px] w-4">
                        #{idx + 1}
                      </span>
                      <span className="font-bold text-slate-800 truncate">{task.taskName}</span>
                      <span className="text-[10px] text-slate-400 truncate">({task.categoryName})</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-slate-600">{formatDurationJP(task.minutes)}</span>
                      <span className="font-bold text-slate-900 w-10 text-right font-mono">
                        {task.percentage.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${task.percentage}%`,
                        backgroundColor: task.categoryColor,
                      }}
                    />
                  </div>
                </div>
              ))}

              {topTasks.length === 0 && (
                <div className="py-8 text-center text-slate-400 text-xs">
                  集計対象の作業ログがありません
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
