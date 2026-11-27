import React, { useState, useEffect } from 'react';
import { X, Sparkles } from 'lucide-react';
import { Category, TaskPreset, TimeLog, LocationItem } from '../types';
import { formatDurationJP, sortCategoriesForDate, formatWorkNumber5, formatOutputWorkNumber, calculateCategoryBaselineRate, PRIMARY_QUICK_CODES } from '../utils/timeFormat';
import { classifyTaskText } from '../utils/textClassifier';
import { acquireCurrentCoords, reverseGeocodeLocation } from '../utils/gpsTracker';

interface ManualEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (log: Omit<TimeLog, 'id'>, editId?: string) => void;
  categories: Category[];
  presets: TaskPreset[];
  locations?: LocationItem[];
  editingLog?: TimeLog | null;
}

export const ManualEntryModal: React.FC<ManualEntryModalProps> = ({
  isOpen,
  onClose,
  onSave,
  categories,
  presets,
  locations = [],
  editingLog,
}) => {
  const [dateStr, setDateStr] = useState<string>('');
  const [startTimeStr, setStartTimeStr] = useState<string>('09:00');
  const [endTimeStr, setEndTimeStr] = useState<string>('10:00');
  const [categoryId, setCategoryId] = useState<string>('');
  const [taskName, setTaskName] = useState<string>('');
  const [isAutoClassifyEnabled, setIsAutoClassifyEnabled] = useState<boolean>(true);
  const [location, setLocation] = useState<string>('本社オフィス');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | undefined>(undefined);
  const [isFetchingGPS, setIsFetchingGPS] = useState(false);
  const [memo, setMemo] = useState<string>('');
  const [meterBlocks, setMeterBlocks] = useState<number[]>([]);
  const [workNumber, setWorkNumber] = useState<string>('');
  const [motionDetected, setMotionDetected] = useState<boolean>(true);
  const [motionPercentage, setMotionPercentage] = useState<number>(85);

  useEffect(() => {
    if (editingLog) {
      const d = new Date(editingLog.startTime);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      setDateStr(`${yyyy}-${mm}-${dd}`);

      const sH = String(d.getHours()).padStart(2, '0');
      const sM = String(d.getMinutes()).padStart(2, '0');
      setStartTimeStr(`${sH}:${sM}`);

      const endD = new Date(editingLog.endTime);
      const eH = String(endD.getHours()).padStart(2, '0');
      const eM = String(endD.getMinutes()).padStart(2, '0');
      setEndTimeStr(`${eH}:${eM}`);

      setCategoryId(editingLog.categoryId);
      setTaskName(editingLog.taskName);
      setLocation(editingLog.location || '');
      setCoords(editingLog.coordinates);
      setMemo(editingLog.memo || '');
      setMeterBlocks(editingLog.meterBlocks || []);
      setWorkNumber(editingLog.workNumber ? formatWorkNumber5(editingLog.workNumber) : '');
      setMotionDetected(editingLog.motionDetected ?? true);
      setMotionPercentage(editingLog.motionPercentage ?? 85);
      setIsAutoClassifyEnabled(false);
    } else {
      const initCatId = categories[0]?.id || 'office';
      const initBaseline = calculateCategoryBaselineRate(initCatId);
      setIsAutoClassifyEnabled(true);
      setMotionDetected(true);
      setMotionPercentage(initBaseline);
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      setDateStr(`${yyyy}-${mm}-${dd}`);

      const prevHour = new Date(now.getTime() - 60 * 60 * 1000);
      setStartTimeStr(
        `${String(prevHour.getHours()).padStart(2, '0')}:${String(
          prevHour.getMinutes()
        ).padStart(2, '0')}`
      );
      setEndTimeStr(
        `${String(now.getHours()).padStart(2, '0')}:${String(
          now.getMinutes()
        ).padStart(2, '0')}`
      );

      if (categories.length > 0) {
        setCategoryId(categories[0].id);
        const catPresets = presets.filter((p) => p.categoryId === categories[0].id);
        if (catPresets.length > 0) {
          setTaskName(catPresets[0].name);
        }
      }
      const defLoc = locations.find((l) => l.isDefault)?.name || (locations[0]?.name) || '本社オフィス';
      setLocation(defLoc);
      setCoords(undefined);
      setMemo('');
      setMeterBlocks([]);
      setWorkNumber('');
    }
  }, [editingLog, categories, presets, locations, isOpen]);

  if (!isOpen) return null;

  // Calculate duration preview
  const calculateDuration = () => {
    if (!dateStr || !startTimeStr || !endTimeStr) return 0;
    const [year, month, day] = dateStr.split('-').map(Number);
    const [sH, sM] = startTimeStr.split(':').map(Number);
    const [eH, eM] = endTimeStr.split(':').map(Number);

    const start = new Date(year, month - 1, day, sH, sM).getTime();
    const end = new Date(year, month - 1, day, eH, eM).getTime();
    const diffMins = Math.max(0, Math.round((end - start) / (60 * 1000)));
    return diffMins;
  };

  const durationMinutes = calculateDuration();

  const handleSelectPreset = (name: string) => {
    setTaskName(name);
  };

  const handleCategoryChange = (newCatId: string) => {
    setCategoryId(newCatId);
    if (newCatId === 'transit') {
      if (!workNumber || ['11011', '00051', '00001'].includes(workNumber)) {
        setWorkNumber('10015');
      }
    } else if (workNumber === '10015') {
      setWorkNumber('');
    } else if (workNumber === '11011' && newCatId !== 'other' && newCatId !== 'field') {
      setWorkNumber('');
    }
    const catPresets = presets.filter((p) => p.categoryId === newCatId);
    let chosenTaskName = taskName;
    if (catPresets.length > 0) {
      chosenTaskName = catPresets[0].name;
      setTaskName(chosenTaskName);
    }
    const dynamicBaseline = calculateCategoryBaselineRate(newCatId, chosenTaskName);
    setMotionPercentage(dynamicBaseline);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskName.trim()) return;

    const [year, month, day] = dateStr.split('-').map(Number);
    const [sH, sM] = startTimeStr.split(':').map(Number);
    const [eH, eM] = endTimeStr.split(':').map(Number);

    const start = new Date(year, month - 1, day, sH, sM).getTime();
    const end = new Date(year, month - 1, day, eH, eM).getTime();
    const finalDuration = Math.max(1, Math.round((end - start) / (60 * 1000)));
    const motionMins = motionDetected ? Math.round(finalDuration * (motionPercentage / 100)) : 0;

    onSave(
      {
        categoryId,
        taskName: taskName.trim(),
        startTime: start,
        endTime: Math.max(start + 60000, end),
        durationMinutes: finalDuration,
        location: location.trim(),
        coordinates: coords,
        meterBlocks: categoryId === 'meter' && meterBlocks.length > 0 ? meterBlocks : undefined,
        workNumber: workNumber.trim() ? formatWorkNumber5(workNumber.trim()) : undefined,
        memo: memo.trim(),
        motionActiveMinutes: motionMins,
        motionPercentage: motionDetected ? motionPercentage : 0,
        motionDetected: motionDetected,
      },
      editingLog?.id
    );

    onClose();
  };

  const handleFetchGPS = async () => {
    setIsFetchingGPS(true);
    try {
      const res = await acquireCurrentCoords({
        preferHighAccuracy: true,
        allowCachedFallback: true,
        allowIpFallback: true,
      });
      if (!res.coords) return;
      setCoords({ latitude: res.coords.latitude, longitude: res.coords.longitude });
      const addr = await reverseGeocodeLocation(res.coords.latitude, res.coords.longitude);
      if (addr && addr !== '不明') {
        setLocation(addr);
      } else {
        const label = `緯度${res.coords.latitude.toFixed(4)}, 経度${res.coords.longitude.toFixed(4)}`;
        setLocation(location.trim() ? `${location.trim()} (${label})` : label);
      }
    } finally {
      setIsFetchingGPS(false);
    }
  };

  const categoryPresets = presets.filter((p) => p.categoryId === categoryId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/40 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150 transform scale-[0.75] origin-center my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
          <h3 className="text-base font-bold text-slate-900">
            {editingLog ? '作業記録の編集' : '作業記録の手動追加'}
          </h3>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Date */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              実施日付
            </label>
            <div className="relative">
              <input
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Time range */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                開始時刻
              </label>
              <input
                type="time"
                required
                value={startTimeStr}
                onChange={(e) => setStartTimeStr(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 font-mono-numbers"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                終了時刻
              </label>
              <input
                type="time"
                required
                value={endTimeStr}
                onChange={(e) => setEndTimeStr(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 font-mono-numbers"
              />
            </div>
          </div>

          {/* Calculated Duration pill */}
          <div className="flex items-center justify-between px-3 py-2 bg-blue-50/70 border border-blue-100 rounded-lg text-xs">
            <span className="text-slate-600 font-medium">計算された所要時間:</span>
            <span className="font-bold text-blue-700 font-mono-numbers">
              {formatDurationJP(durationMinutes)} ({durationMinutes}分)
            </span>
          </div>

          {/* 📱 スマホ動作検知（稼働中として記録） */}
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={motionDetected}
                  onChange={(e) => setMotionDetected(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                  <span>📱 スマホ動作検知（稼働中として記録）</span>
                </span>
              </label>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                motionDetected
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-slate-200 text-slate-600'
              }`}>
                {motionDetected ? `${motionPercentage}% 稼働` : '静止・非稼働'}
              </span>
            </div>

            {motionDetected && (
              <div className="flex items-center gap-2 pl-6 pt-1 text-[11px] text-slate-500">
                <span>稼働率:</span>
                {[50, 75, 85, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setMotionPercentage(pct)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      motionPercentage === pct
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <span className="ml-auto font-mono text-slate-700">
                  実働: 約{Math.round(durationMinutes * (motionPercentage / 100))}分
                </span>
              </div>
            )}
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              作業分野 (カテゴリー)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {sortCategoriesForDate(categories).map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => handleCategoryChange(c.id)}
                  className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                    categoryId === c.id
                      ? 'border-blue-600 bg-blue-50/80 text-blue-900 font-bold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="truncate">{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Task Name & Auto Classification */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">
                作業内容 (テキスト入力でカテゴリを自動解析)
              </label>
              <button
                type="button"
                onClick={() => {
                  const next = !isAutoClassifyEnabled;
                  setIsAutoClassifyEnabled(next);
                  if (next && taskName.trim()) {
                    const result = classifyTaskText(taskName, categories);
                    setCategoryId(result.categoryId);
                  }
                }}
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded cursor-pointer transition-colors ${
                  isAutoClassifyEnabled
                    ? 'bg-blue-100 text-blue-800 border border-blue-300'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                <Sparkles className="w-3 h-3 text-blue-600" />
                <span>自動分類: {isAutoClassifyEnabled ? '有効' : '手動固定'}</span>
              </button>
            </div>

            <input
              type="text"
              required
              value={taskName}
              onChange={(e) => {
                const val = e.target.value;
                setTaskName(val);
                if (isAutoClassifyEnabled && val.trim()) {
                  const result = classifyTaskText(val, categories);
                  setCategoryId(result.categoryId);
                }
              }}
              placeholder="例: 会議、開発、学習、休憩、現場配管作業、検針..."
              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 font-medium"
            />

            {/* Live Auto-Classification Status Badge */}
            {taskName.trim() && (
              <div className="mt-1.5 flex items-center justify-between text-xs p-2 rounded-lg border transition-all">
                {(() => {
                  const result = classifyTaskText(taskName, categories);
                  if (result.isOther) {
                    return (
                      <div className="flex items-center gap-2 text-slate-600 bg-slate-50 w-full">
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-bold">
                          その他（未分類）
                        </span>
                        <span className="text-[11px]">
                          合致するカテゴリが見つからないため「その他」に設定されました（後から割り振れます）
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div className="flex items-center gap-2 text-blue-900 bg-blue-50/70 w-full">
                      <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        自動判定: {result.categoryName}
                      </span>
                      <span className="text-[11px] text-blue-800">
                        {result.reason}
                      </span>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Quick preset chips */}
            {categoryPresets.length > 0 && (
              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-slate-400">候補:</span>
                {categoryPresets.map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => {
                      handleSelectPreset(p.name);
                      if (isAutoClassifyEnabled) {
                        const result = classifyTaskText(p.name, categories);
                        setCategoryId(result.categoryId);
                      }
                    }}
                    className="text-[11px] px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Special Option: 検針の1〜11ブロック選択（1ブロック表現） */}
          {categoryId === 'meter' && taskName === '検針' && (
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-sky-900">
                  検針ブロック選択（1〜11・複数選択可）:
                </span>
                <span className="text-[11px] font-mono text-sky-700 bg-sky-100 px-1.5 py-0.2 rounded font-bold">
                  {meterBlocks.length > 0 ? `[ブロック: ${[...meterBlocks].sort((a,b)=>a-b).join(', ')}]` : '未選択'}
                </span>
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-11 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((num) => {
                  const isChecked = meterBlocks.includes(num);
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        setMeterBlocks((prev) =>
                          prev.includes(num)
                            ? prev.filter((n) => n !== num)
                            : [...prev, num].sort((a, b) => a - b)
                        );
                      }}
                      className={`h-8 rounded font-mono font-bold text-xs flex items-center justify-center transition-colors ${
                        isChecked
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'bg-white border border-sky-300 text-sky-900 hover:bg-sky-100'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Special Option: 作業番号（5桁・常に編集・指定可能） */}
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-blue-900">
                作業番号（5桁・数字入力または主要5区分から選択）:
              </span>
              <span className="text-[11px] font-mono text-blue-800 bg-blue-100 px-1.5 py-0.2 rounded font-bold">
                No. {formatOutputWorkNumber({ taskName, categoryId, location, memo, workNumber })}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                type="text"
                inputMode="numeric"
                maxLength={5}
                value={workNumber}
                onChange={(e) => setWorkNumber(e.target.value.replace(/\D/g, '').slice(0, 5))}
                onBlur={() => {
                  if (workNumber.trim()) setWorkNumber(formatWorkNumber5(workNumber));
                }}
                id="manual-worknum-input"
                placeholder={formatOutputWorkNumber({ taskName, categoryId, location, memo })}
                className="w-24 text-xs px-2.5 py-1 bg-white border border-blue-300 rounded font-mono font-bold focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => {
                  if (workNumber.trim()) setWorkNumber(formatWorkNumber5(workNumber));
                }}
                className="text-[10px] text-blue-700 font-bold bg-white px-1.5 py-1 border border-blue-200 rounded hover:bg-blue-100"
              >
                5桁整形
              </button>
              <div className="flex items-center gap-1 flex-wrap">
                {PRIMARY_QUICK_CODES.map((item) => {
                  const isCustomActive = item.isCustom && (!!workNumber && !['00039', '00055', '00001', '00051'].includes(formatWorkNumber5(workNumber)));
                  const isFixedActive = !item.isCustom && formatWorkNumber5(workNumber) === item.code;
                  const isSelected = isCustomActive || isFixedActive;

                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        if (item.isCustom) {
                          // ユーザー要件: 現場入力において番号不明の場合11011とする
                          const isFixed = ['00039', '00055', '00001', '00051', '10008'].includes(formatWorkNumber5(workNumber));
                          if (!workNumber.trim() || isFixed) {
                            setWorkNumber('11011');
                          }
                          const inputEl = document.getElementById('manual-worknum-input') as HTMLInputElement | null;
                          if (inputEl) {
                            inputEl.focus();
                            inputEl.select?.();
                          }
                        } else {
                          setWorkNumber(item.code);
                        }
                      }}
                      className={`px-2 py-0.5 text-xs rounded font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                          : 'bg-white border-blue-200 text-blue-900 hover:bg-blue-100'
                      }`}
                    >
                      <span>{item.label}</span>
                      {!item.isCustom && <span className="font-mono text-[10px] opacity-80">({item.code})</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Location (場所の記録) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                作業場所 (場所の記録)
              </label>
              <button
                type="button"
                onClick={handleFetchGPS}
                disabled={isFetchingGPS}
                className="text-[11px] text-blue-600 hover:text-blue-800 font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{isFetchingGPS ? 'GPS測位中...' : '現在地GPSを取得'}</span>
              </button>
            </div>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="例: 顧客先A社、第1工区現場、中央区検針地区、本社"
              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 font-medium text-slate-900"
            />
            {locations.length > 0 && (
              <div className="flex items-center gap-1 flex-wrap pt-0.5">
                <span className="text-[10px] text-slate-400">登録場所:</span>
                {locations.slice(0, 7).map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setLocation(loc.name)}
                    className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                      location === loc.name
                        ? 'bg-blue-100 text-blue-800 border-blue-300 font-bold'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {loc.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Memo */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              詳細メモ (任意)
            </label>
            <textarea
              rows={2}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="作業の成果、議論内容、PR番号などをメモ..."
              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 resize-none"
            />
          </div>

          {/* Submit buttons */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs"
            >
              {editingLog ? '更新を保存' : '記録を追加'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
