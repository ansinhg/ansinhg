import React, { useState, useMemo } from 'react';
import {
  Clock,
  Search,
  Trash2,
  Edit2,
  Download,
  Share2,
  Plus,
  Check,
  X,
  ListOrdered,
  AlertTriangle,
  ChevronDown,
} from 'lucide-react';
import { Category, TimeFilterPeriod, TimeLog } from '../types';
import {
  filterLogsByPeriod,
  formatDateJP,
  formatDurationJP,
  formatTimeShort,
  exportToCSV,
  formatWorkNumber5,
  formatOutputWorkNumber,
  generateChronologicalOutputText,
  normalizeStayTaskName,
  isAutoMovingLog,
  toDateInputValue,
  downloadCsvString,
  copyToClipboard,
} from '../utils/timeFormat';
import { LocationMapModal } from './LocationMapModal';

interface LogTimelineProps {
  logs: TimeLog[];
  categories: Category[];
  onEditLog: (log: TimeLog) => void;
  onDeleteLog: (id: string) => void;
  onUpdateMemo: (id: string, newMemo: string) => void;
  onReassignCategory?: (id: string, newCategoryId: string) => void;
  onOpenManualEntry: () => void;
  onOpenReportModal: () => void;
  onClearAllLogs: () => void;
}

export const LogTimeline: React.FC<LogTimelineProps> = ({
  logs,
  categories,
  onEditLog,
  onDeleteLog,
  onUpdateMemo,
  onReassignCategory,
  onOpenManualEntry,
  onOpenReportModal,
  onClearAllLogs,
}) => {
  const [period, setPeriod] = useState<TimeFilterPeriod>('today');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [editingMemoId, setEditingMemoId] = useState<string | null>(null);
  const [tempMemo, setTempMemo] = useState<string>('');
  const [customDate, setCustomDate] = useState<string>(() => toDateInputValue());
  const [reassigningLogId, setReassigningLogId] = useState<string | null>(null);
  const [copiedChronological, setCopiedChronological] = useState(false);
  const [onlyMovingLogs, setOnlyMovingLogs] = useState(false);
  const [sortAscending, setSortAscending] = useState(true);
  const [mapPreviewLog, setMapPreviewLog] = useState<TimeLog | null>(null);

  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  // Count unclassified (other) logs
  const unclassifiedLogsCount = useMemo(() => {
    return logs.filter((l) => l.categoryId === 'other').length;
  }, [logs]);

  // Filtered logs
  const filteredLogs = useMemo(() => {
    let result = filterLogsByPeriod(logs, period, customDate);

    if (onlyMovingLogs) {
      result = result.filter((l) => isAutoMovingLog(l));
    }

    if (selectedCatId !== 'all') {
      result = result.filter((l) => l.categoryId === selectedCatId);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (l) =>
          l.taskName.toLowerCase().includes(q) ||
          (l.memo && l.memo.toLowerCase().includes(q)) ||
          (l.location && l.location.toLowerCase().includes(q))
      );
    }

    return result.sort((a, b) =>
      sortAscending ? a.startTime - b.startTime : b.startTime - a.startTime
    );
  }, [logs, period, customDate, onlyMovingLogs, selectedCatId, searchQuery, sortAscending]);

  const totalFilteredMinutes = useMemo(() => {
    return filteredLogs.reduce((sum, l) => sum + (l.durationMinutes || 0), 0);
  }, [filteredLogs]);

  const avgFilteredMotionPercentage = useMemo(() => {
    const withMotion = filteredLogs.filter((l) => l.motionPercentage !== undefined);
    if (withMotion.length === 0) return 80;
    return Math.round(withMotion.reduce((acc, l) => acc + (l.motionPercentage || 0), 0) / withMotion.length);
  }, [filteredLogs]);

  const handleStartEditMemo = (log: TimeLog) => {
    setEditingMemoId(log.id);
    setTempMemo(log.memo || '');
  };

  const handleSaveMemo = (id: string) => {
    onUpdateMemo(id, tempMemo);
    setEditingMemoId(null);
  };

  const handleDownloadCSV = () => {
    const csv = exportToCSV(filteredLogs, categories);
    downloadCsvString(csv, `chronolog_logs_${Date.now()}.csv`);
  };

  // Quick copy chronological output (5-digit / 39 meter, time, content)
  const handleCopyChronologicalText = async () => {
    const text = generateChronologicalOutputText(filteredLogs, categories, new Date());
    if (await copyToClipboard(text)) {
      setCopiedChronological(true);
      setTimeout(() => setCopiedChronological(false), 2000);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
      {/* Top Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              作業タイムスタンプ履歴
            </h2>
            <span className="text-xs font-semibold px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md font-mono-numbers">
              {filteredLogs.length}件
            </span>
            <span className="text-xs text-slate-500 font-mono-numbers">
              (合計: {formatDurationJP(totalFilteredMinutes)})
            </span>
            <span className="text-xs font-bold px-2 py-0.5 bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-md font-mono">
              📱 累計平均稼働率: {avgFilteredMotionPercentage}%
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            5桁番号（検針:00039）・時間・内容・区間累計平均稼働率を順に管理。未分類の作業は後から簡単に割り振れます
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={onOpenManualEntry}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>手動追加 (自動分類)</span>
          </button>
          <button
            onClick={handleCopyChronologicalText}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            title="5桁番号(検針:00039)・時間・内容を順に時系列テキストでコピー"
          >
            {copiedChronological ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-bold">時系列コピー完了</span>
              </>
            ) : (
              <>
                <ListOrdered className="w-3.5 h-3.5 text-blue-600" />
                <span>時系列出力コピー</span>
              </>
            )}
          </button>
          <button
            onClick={handleDownloadCSV}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>CSV出力</span>
          </button>
          <button
            onClick={onOpenReportModal}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 text-slate-600" />
            <span>日報・台帳作成</span>
          </button>
        </div>
      </div>

      {/* Unclassified "Other" Alert Banner */}
      {unclassifiedLogsCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <span className="font-bold">未分類（その他）の作業が {unclassifiedLogsCount} 件あります</span>
              <span className="text-amber-700 ml-1.5 hidden md:inline">
                各作業のカテゴリボタンをクリックすると、定義済みカテゴリへワンクリックで割り振れます。
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {selectedCatId !== 'other' ? (
              <button
                type="button"
                onClick={() => setSelectedCatId('other')}
                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[11px] shadow-2xs transition-colors cursor-pointer"
              >
                未分類のみ絞り込み
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSelectedCatId('all')}
                className="px-2.5 py-1 bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 rounded-lg font-bold text-[11px] transition-colors cursor-pointer"
              >
                全分野表示に戻す
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filters Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        {/* Period Selector Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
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
              className={`px-2.5 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                period === item.id
                  ? 'bg-slate-900 text-white shadow-2xs'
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
              className="px-2 py-1 bg-slate-50 border border-slate-300 rounded text-xs"
            />
          )}
        </div>

        {/* Category & Search & Moving Mode Checkbox */}
        <div className="flex items-center gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-sky-50 border border-sky-200 rounded-lg text-xs font-bold text-sky-900 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyMovingLogs}
              onChange={(e) => setOnlyMovingLogs(e.target.checked)}
              className="w-3.5 h-3.5 accent-sky-600 rounded cursor-pointer"
            />
            <span>移動モード記録のみ</span>
          </label>

          <button
            type="button"
            onClick={() => setSortAscending((prev) => !prev)}
            className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
            title="表示順を切り替え"
          >
            {sortAscending ? '時系列順 (早→遅)' : '新着順 (遅→早)'}
          </button>

          <select
            value={selectedCatId}
            onChange={(e) => setSelectedCatId(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium cursor-pointer"
          >
            <option value="all">全分野 ({logs.length})</option>
            {categories.map((c) => {
              const count = logs.filter((l) => l.categoryId === c.id).length;
              return (
                <option key={c.id} value={c.id}>
                  {c.name} ({count})
                </option>
              );
            })}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="作業・メモ検索..."
              className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 w-32 sm:w-44"
            />
          </div>
        </div>
      </div>

      {/* Table Container */}
      <div className="overflow-x-auto -mx-5 sm:-mx-6 border-y border-slate-100">
        <div className="inline-block min-w-full align-middle">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead>
              <tr className="bg-slate-50/75 text-slate-600 font-semibold border-b border-slate-200">
                <th className="py-2.5 px-3 whitespace-nowrap">
                  番号 (5桁/検針:00039)
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap">時間</th>
                <th className="py-2.5 px-3 whitespace-nowrap">分野 (カテゴリ)</th>
                <th className="py-2.5 px-3 whitespace-nowrap">作業内容</th>
                <th className="py-2.5 px-3 whitespace-nowrap">場所</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">所要時間 / 稼働率 (区間累計平均)</th>
                <th className="py-2.5 px-3 whitespace-nowrap">メモ</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.map((log, index) => {
                const cat = categoryMap.get(log.categoryId);
                const isEditingThisMemo = editingMemoId === log.id;
                const isReassigning = reassigningLogId === log.id;
                const isOther = log.categoryId === 'other' || !cat;
                const isMeter = log.categoryId === 'meter' || log.taskName.includes('検針');
                const outputNumber = formatOutputWorkNumber(log, filteredLogs.length - index);

                return (
                  <tr
                    key={log.id}
                    className={`hover:bg-slate-50/80 transition-colors group ${
                      isOther ? 'bg-amber-50/20' : ''
                    }`}
                  >
                    {/* Output Number: 5 digits (00039 for meter) */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded font-mono font-black text-xs border ${
                          isMeter
                            ? 'bg-sky-100 text-sky-900 border-sky-300'
                            : 'bg-slate-100 text-slate-800 border-slate-300'
                        }`}
                        title={isMeter ? '検針: 00039' : '5桁の番号'}
                      >
                        {outputNumber}
                      </span>
                    </td>

                    {/* Time */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-bold text-slate-900 font-mono-numbers">
                        {formatTimeShort(log.startTime)} - {formatTimeShort(log.endTime)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateJP(log.startTime)}
                      </div>
                    </td>

                    {/* Category with Reassignment Popover for "other" */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="relative inline-block">
                        {isOther ? (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setReassigningLogId(isReassigning ? null : log.id)
                              }
                              className="inline-flex items-center gap-1.5 px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-md font-bold text-xs border border-amber-300 shadow-2xs transition-colors cursor-pointer"
                              title="未分類です。クリックしてカテゴリを割り振れます"
                            >
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              <span>その他 (割り振る)</span>
                              <ChevronDown className="w-3 h-3" />
                            </button>

                            {/* Dropdown for quick category assignment */}
                            {isReassigning && (
                              <div className="absolute left-0 top-full mt-1.5 z-40 bg-white rounded-xl border border-slate-200 shadow-xl p-2 w-56 space-y-1 animate-in fade-in zoom-in-95">
                                <div className="text-[11px] font-bold text-slate-500 px-2 py-1 border-b border-slate-100">
                                  カテゴリを選択して割り振る
                                </div>
                                <div className="max-h-56 overflow-y-auto space-y-0.5">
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
                                          setReassigningLogId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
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
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: cat?.color || '#94a3b8' }}
                            />
                            <span className="font-semibold text-slate-700">
                              {cat?.name || '未分類'}
                            </span>
                            {/* Change button for any category */}
                            <button
                              type="button"
                              onClick={() =>
                                setReassigningLogId(isReassigning ? null : log.id)
                              }
                              className="text-slate-400 hover:text-slate-600 p-0.5"
                              title="カテゴリを変更"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>

                            {isReassigning && (
                              <div className="absolute left-0 top-full mt-1.5 z-40 bg-white rounded-xl border border-slate-200 shadow-xl p-2 w-56 space-y-1 animate-in fade-in zoom-in-95">
                                <div className="text-[11px] font-bold text-slate-500 px-2 py-1 border-b border-slate-100">
                                  カテゴリを変更
                                </div>
                                <div className="max-h-56 overflow-y-auto space-y-0.5">
                                  {categories.map((c) => (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() => {
                                        if (onReassignCategory) {
                                          onReassignCategory(log.id, c.id);
                                        }
                                        setReassigningLogId(null);
                                      }}
                                      className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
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
                        )}
                      </div>
                    </td>

                    {/* Task Name & Details */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900">
                          {normalizeStayTaskName(log.taskName, log.memo)}
                        </span>
                        {/* GPS Moving Mode Auto Tag vs Normal Stamp */}
                        {isAutoMovingLog(log) ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold text-[11px] border border-sky-300">
                            [移動モード自動]
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold text-[11px] border border-slate-200">
                            [通常打刻]
                          </span>
                        )}
                        {/* Meter Blocks as 1 block */}
                        {log.meterBlocks && log.meterBlocks.length > 0 && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold text-[11px] font-mono border border-sky-300">
                            [ブロック: {log.meterBlocks.join(', ')}]
                          </span>
                        )}
                        {/* Work Number */}
                        {log.workNumber && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px] font-mono border border-emerald-300">
                            [No.{formatWorkNumber5(log.workNumber)}]
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Location (Tap to view on map) */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      {log.location ? (
                        <button
                          type="button"
                          onClick={() => setMapPreviewLog(log)}
                          className="flex items-center gap-1 text-blue-700 hover:text-blue-900 hover:underline cursor-pointer text-left"
                          title="タップしてマップで位置を確認"
                        >
                          <span className="text-rose-500">📍</span>
                          <span className="font-medium">{log.location.replace(/^📍/, '')}</span>
                          {log.coordinates && (
                            <span
                              className="text-[10px] text-slate-400 font-mono-numbers"
                              title={`GPS: 緯度 ${log.coordinates.latitude.toFixed(4)}, 経度 ${log.coordinates.longitude.toFixed(4)}`}
                            >
                              [マップ]
                            </span>
                          )}
                        </button>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>

                    {/* Duration & Operating Rate (区間累計平均) */}
                    <td className="py-3 px-3 whitespace-nowrap text-right">
                      <div className="font-bold text-slate-900 font-mono-numbers">
                        {formatDurationJP(log.durationMinutes)}
                        <span className="text-[10px] text-slate-500 ml-1 font-mono-numbers">
                          ({log.durationMinutes}分)
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-end">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md font-mono ${
                            (log.motionPercentage ?? 80) >= 50
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-2xs'
                              : 'bg-slate-100 text-slate-700 border border-slate-300'
                          }`}
                          title={`スマホ動作検知: 区間実稼働${log.motionActiveMinutes ?? Math.round(log.durationMinutes * ((log.motionPercentage ?? 80) / 100))}分 / 拘束${log.durationMinutes}分 (区間累計平均稼働率: ${log.motionPercentage ?? 80}%)`}
                        >
                          <span>📱 区間平均: {log.motionPercentage ?? 80}%</span>
                        </span>
                      </div>
                    </td>

                    {/* Memo */}
                    <td className="py-3 px-3 max-w-xs sm:max-w-md">
                      {isEditingThisMemo ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={tempMemo}
                            onChange={(e) => setTempMemo(e.target.value)}
                            className="w-full px-2 py-1 bg-white border border-blue-400 rounded text-xs focus:outline-none"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveMemo(log.id);
                              if (e.key === 'Escape') setEditingMemoId(null);
                            }}
                          />
                          <button
                            onClick={() => handleSaveMemo(log.id)}
                            className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingMemoId(null)}
                            className="p-1 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div
                          onClick={() => handleStartEditMemo(log)}
                          className="cursor-pointer text-slate-600 hover:text-slate-900 truncate group-hover:underline flex items-center gap-1"
                          title="クリックしてメモを編集"
                        >
                          <span className={log.memo ? '' : 'text-slate-400 italic'}>
                            {log.memo || 'メモを追加...'}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-3 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => onEditLog(log)}
                          title="編集"
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteLog(log.id)}
                          title="削除"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Clock className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <p className="font-medium text-slate-600 text-sm">
                      表示条件に一致する作業記録がありません
                    </p>
                    <p className="text-xs mt-1">
                      打刻を行うか、フィルター設定を確認してください
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom helper actions */}
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
        <div className="flex items-center gap-3">
          <button
            onClick={onClearAllLogs}
            className="text-red-500 hover:text-red-700 transition-colors cursor-pointer"
          >
            全ログを消去
          </button>
        </div>

        <div>
          <span>
            全データは安全に自動保存されます
          </span>
        </div>
      </div>

      <LocationMapModal
        isOpen={!!mapPreviewLog}
        onClose={() => setMapPreviewLog(null)}
        locationName={mapPreviewLog?.location}
        coordinates={mapPreviewLog?.coordinates}
        title={
          mapPreviewLog
            ? `${normalizeStayTaskName(mapPreviewLog.taskName, mapPreviewLog.memo)} の位置確認`
            : '位置確認'
        }
      />
    </div>
  );
};
