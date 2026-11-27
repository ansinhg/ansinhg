import React from 'react';
import { Clock, Check, Edit2, X } from 'lucide-react';
import { Category } from '../../types';
import {
  formatTimeShort,
  formatWorkNumber5,
  formatOutputWorkNumber,
} from '../../utils/timeFormat';

export interface PendingFinishedTask {
  categoryId: string;
  taskName: string;
  detailLabel: string;
  location?: string;
  coordinates?: { latitude: number; longitude: number; accuracy?: number };
  meterBlocks?: number[];
  workNumber?: string;
  memo?: string;
  sourceType: 'cell' | 'text';
  openedAt?: number;
}

interface QuickFinishedTimeModalProps {
  pendingTask: PendingFinishedTask | null;
  categories: Category[];
  activeTaskStartTime: number;
  fallbackLocation: string;
  timeInputMode: 'duration' | 'startTime';
  setTimeInputMode: (mode: 'duration' | 'startTime') => void;
  selectedDurationMinutes: number;
  onUpdateDurationMinutes: (minutes: number) => void;
  customStartTimeStr: string;
  onStartTimeChange: (timeStr: string) => void;
  isEditingDetails: boolean;
  setIsEditingDetails: (v: boolean) => void;
  onChangePendingTask: (next: PendingFinishedTask) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export const QuickFinishedTimeModal: React.FC<QuickFinishedTimeModalProps> = ({
  pendingTask,
  categories,
  activeTaskStartTime,
  fallbackLocation,
  timeInputMode,
  setTimeInputMode,
  selectedDurationMinutes,
  onUpdateDurationMinutes,
  customStartTimeStr,
  onStartTimeChange,
  isEditingDetails,
  setIsEditingDetails,
  onChangePendingTask,
  onClose,
  onConfirm,
}) => {
  if (!pendingTask) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150 p-5 space-y-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <h4 className="text-sm sm:text-base font-bold text-slate-900">
                作業時間の確認・入力
              </h4>
              <p className="text-[11px] text-slate-500">
                いつから開始したか、または大体の経過時間を指定
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
            title="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Selected Task Summary Card */}
        <div className="p-3 bg-emerald-50/60 border border-emerald-200/80 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                今終了した作業
              </span>
              {pendingTask.categoryId && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                  {categories.find((c) => c.id === pendingTask.categoryId)?.name || '作業'}
                </span>
              )}
              {pendingTask.workNumber && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                  No.{formatWorkNumber5(pendingTask.workNumber)}
                </span>
              )}
              {pendingTask.meterBlocks && pendingTask.meterBlocks.length > 0 && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200">
                  [{pendingTask.meterBlocks.join(',')}]
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsEditingDetails(!isEditingDetails)}
              className="text-[11px] font-bold text-blue-700 hover:text-blue-900 underline flex items-center gap-1 cursor-pointer"
            >
              <Edit2 className="w-3 h-3" />
              <span>{isEditingDetails ? '修正を閉じる' : '作業名・分野を修正'}</span>
            </button>
          </div>

          {isEditingDetails ? (
            <div className="p-2.5 bg-white border border-emerald-300 rounded-lg space-y-2 mt-1 animate-in fade-in duration-100">
              <div className="text-[11px] font-bold text-slate-800">
                作業内容・所属分野の修正
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                  作業名
                </label>
                <input
                  type="text"
                  value={pendingTask.taskName}
                  onChange={(e) =>
                    onChangePendingTask({ ...pendingTask, taskName: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                    所属分野
                  </label>
                  <select
                    value={pendingTask.categoryId}
                    onChange={(e) => {
                      const newCat = e.target.value;
                      const nextWorkNum =
                        pendingTask.workNumber === '11011' && newCat !== 'other' && newCat !== 'field'
                          ? formatOutputWorkNumber({
                              taskName: pendingTask.taskName,
                              categoryId: newCat,
                              location: pendingTask.location,
                              memo: pendingTask.memo,
                            })
                          : pendingTask.workNumber;
                      onChangePendingTask({
                        ...pendingTask,
                        categoryId: newCat,
                        workNumber: nextWorkNum,
                      });
                    }}
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                    現場・工区No
                  </label>
                  <input
                    type="text"
                    value={pendingTask.workNumber || ''}
                    onChange={(e) =>
                      onChangePendingTask({ ...pendingTask, workNumber: e.target.value })
                    }
                    onBlur={() => {
                      const trimmed = (pendingTask.workNumber || '').trim();
                      if (trimmed && /^\d+$/.test(trimmed)) {
                        onChangePendingTask({
                          ...pendingTask,
                          workNumber: formatWorkNumber5(trimmed),
                        });
                      }
                    }}
                    placeholder="11011"
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="text-base font-extrabold text-slate-900">
              {pendingTask.taskName}
            </div>
          )}

          <div className="text-[11px] text-slate-500 flex items-center justify-between pt-0.5">
            <span>場所: {pendingTask.location || fallbackLocation || '指定なし'}</span>
            <span>完了: {formatTimeShort(Date.now())} (今)</span>
          </div>
        </div>

        {/* Time Entry Mode Selector */}
        <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTimeInputMode('duration')}
            className={`flex-1 py-1.5 rounded-lg transition-all text-center cursor-pointer ${
              timeInputMode === 'duration'
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ⏱ 大体の経過時間（分）
          </button>
          <button
            type="button"
            onClick={() => setTimeInputMode('startTime')}
            className={`flex-1 py-1.5 rounded-lg transition-all text-center cursor-pointer ${
              timeInputMode === 'startTime'
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            🕒 開始時刻（いつから）
          </button>
        </div>

        {/* Mode 1: Duration */}
        {timeInputMode === 'duration' && (
          <div className="space-y-3">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-center space-y-1">
              <div className="text-xs text-slate-500 font-medium">指定された経過時間</div>
              <div className="text-2xl font-black text-emerald-700 font-mono tracking-tight">
                {selectedDurationMinutes} <span className="text-sm font-bold text-slate-600">分間</span>
              </div>
              <div className="text-[11px] text-slate-500">
                記録される時間帯:{' '}
                <strong className="text-slate-800 font-mono font-semibold">
                  {formatTimeShort(Date.now() - selectedDurationMinutes * 60 * 1000)} 〜 {formatTimeShort(Date.now())}
                </strong>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold text-slate-700 mb-1.5">ワンタップで大体の時間を選択:</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[5, 10, 15, 20, 30, 45, 60, 90, 120].map((mins) => {
                  const isSelected = selectedDurationMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onUpdateDurationMinutes(mins)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold transition-all border cursor-pointer active:scale-95 ${
                        isSelected
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {mins >= 60 ? `${mins}分 (${mins / 60}h)` : `${mins}分`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-1">
              <span className="text-[11px] text-slate-500 font-medium">微調整:</span>
              <div className="flex items-center gap-1">
                {[-10, -5, +5, +10].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => onUpdateDurationMinutes(selectedDurationMinutes + delta)}
                    className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 active:scale-95 cursor-pointer"
                  >
                    {delta > 0 ? `+${delta}分` : `${delta}分`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Start Time */}
        {timeInputMode === 'startTime' && (
          <div className="space-y-3">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
              <label className="text-xs font-bold text-slate-700 block">
                作業開始時刻（いつから）
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={customStartTimeStr}
                  onChange={(e) => onStartTimeChange(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-base font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 flex-1 shadow-2xs"
                />
                <span className="text-xs font-bold text-slate-500">〜 今 ({formatTimeShort(Date.now())})</span>
              </div>
              <div className="text-[11px] text-slate-500">
                計算された作業時間: <strong className="text-emerald-700 font-mono font-bold">{selectedDurationMinutes}分間</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const startDate = new Date(activeTaskStartTime);
                const hh = String(startDate.getHours()).padStart(2, '0');
                const mm = String(startDate.getMinutes()).padStart(2, '0');
                onStartTimeChange(`${hh}:${mm}`);
              }}
              className="w-full py-2 px-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>直前の作業開始時刻（{formatTimeShort(activeTaskStartTime)}）に合わせる</span>
            </button>
          </div>
        )}

        {/* Modal Actions */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>この時間（{selectedDurationMinutes}分間）で完了打刻</span>
          </button>
        </div>
      </div>
    </div>
  );
};
