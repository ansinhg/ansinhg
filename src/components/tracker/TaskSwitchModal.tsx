import React, { useMemo, useState } from 'react';
import {
  Clock,
  Hash,
  FileEdit,
  SlidersHorizontal,
  Grid3X3,
  Sparkles,
  Compass,
  FolderKanban,
  Navigation,
  Briefcase,
  ArrowRight,
  X,
} from 'lucide-react';
import { ActiveTask, Category, LocationItem, TimeLog } from '../../types';
import { formatTimeWithSeconds, formatWorkNumber5 } from '../../utils/timeFormat';
import { classifyTaskText } from '../../utils/textClassifier';
import { QuickSelectGrid } from '../QuickSelectGrid';

interface TaskSwitchModalProps {
  isOpen: boolean;
  currentTime: Date;
  activeTask: ActiveTask;
  categories: Category[];
  locations: LocationItem[];
  logs: TimeLog[];
  lastWorkNumber: string;
  currentWorkIdentifier: string;
  setCurrentWorkIdentifier: (val: string) => void;
  selectedBlocks: number[];
  onToggleBlockNumber: (num: number) => void;
  isMeterPeriod: boolean;
  onToggleSimulateMeterPeriod: () => void;
  onClose: () => void;
  onSelectTaskAtCurrentMoment: (
    catId: string,
    tName: string,
    loc?: string,
    coords?: { latitude: number; longitude: number; accuracy?: number },
    mBlocks?: number[],
    wNum?: string,
    memo?: string,
    retroactiveMinutes?: number
  ) => void;
  onPunchFinishedTask: (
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
  ) => void;
  onDirectTextPunch: (text: string) => void;
  onUpdateActiveWorkNumber?: (val: string) => void;
  onUpdateActiveLocation: (
    location: string,
    coordinates?: { latitude: number; longitude: number; accuracy?: number }
  ) => void;
}

export const TaskSwitchModal: React.FC<TaskSwitchModalProps> = ({
  isOpen,
  currentTime,
  activeTask,
  categories,
  locations,
  logs,
  lastWorkNumber,
  currentWorkIdentifier,
  setCurrentWorkIdentifier,
  selectedBlocks,
  onToggleBlockNumber,
  isMeterPeriod,
  onToggleSimulateMeterPeriod,
  onClose,
  onSelectTaskAtCurrentMoment,
  onPunchFinishedTask,
  onDirectTextPunch,
  onUpdateActiveWorkNumber,
  onUpdateActiveLocation,
}) => {
  const [activeModalTab, setActiveModalTab] = useState<'systems' | 'quick12'>('systems');
  const [isFreeTextEntry, setIsFreeTextEntry] = useState<boolean>(
    Boolean(activeTask.workNumber && !/^\d+$/.test(activeTask.workNumber.trim()))
  );
  const [customTextInput, setCustomTextInput] = useState<string>('');

  const taskSystems = useMemo(() => {
    const meterSystem = {
      id: 'sys-meter',
      name: '検針系統',
      icon: <Compass className="w-3.5 h-3.5 text-sky-600" />,
      tasks: [
        { name: '検針', categoryId: 'meter', desc: '1〜11ブロック選択' },
        { name: '検針準備及び処理', categoryId: 'meter', desc: 'データ同期・伝票' },
      ],
    };

    const otherSystems = [
      {
        id: 'sys-field',
        name: '現場・点検系統 (すべて5桁数字 / 持たない場合自由記入)',
        icon: <FolderKanban className="w-3.5 h-3.5 text-blue-600" />,
        tasks: [
          { name: '作業', categoryId: 'field', desc: '施工作業・施工番号' },
          { name: '書類作成', categoryId: 'field', desc: '現場日報・安全書類・工事写真' },
          { name: '現場会議', categoryId: 'field', desc: '朝礼・KY・現場協議' },
          { name: '点検・保守巡回', categoryId: 'inspection', desc: '定期巡回・設備点検' },
          { name: '工事・施工', categoryId: 'field', desc: '配管・部材施工' },
        ],
      },
      {
        id: 'sys-transit-break',
        name: '移動・休憩系統',
        icon: <Navigation className="w-3.5 h-3.5 text-purple-600" />,
        tasks: [
          { name: '移動', categoryId: 'transit', desc: '現場間・顧客先移動' },
          { name: '休憩', categoryId: 'break', desc: '休憩（統一）' },
        ],
      },
      {
        id: 'sys-sales-office',
        name: '営業・事務系統',
        icon: <Briefcase className="w-3.5 h-3.5 text-emerald-600" />,
        tasks: [
          { name: '書類作成', categoryId: 'office', desc: '事務書類・契約・報告書作成' },
          { name: '社内会議', categoryId: 'office', desc: '社内定例・オフィス会議' },
          { name: 'メール作成', categoryId: 'office', desc: '連絡・問い合わせ返信' },
          { name: '顧客先打ち合わせ', categoryId: 'sales', desc: '対面打合せ・協議' },
          { name: '見積もり', categoryId: 'sales', desc: '見積書作成・精算' },
        ],
      },
    ];

    return isMeterPeriod ? [meterSystem, ...otherSystems] : [...otherSystems, meterSystem];
  }, [isMeterPeriod]);

  if (!isOpen) return null;

  const submitCustomText = () => {
    if (!customTextInput.trim()) return;
    onDirectTextPunch(customTextInput);
    setCustomTextInput('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-linear-to-r from-blue-700 to-indigo-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center backdrop-blur-xs border border-white/20">
              <Clock className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold tracking-tight">作業切替のタイム打刻</h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-white/20 text-white">
                  打刻時刻: {formatTimeWithSeconds(currentTime)}
                </span>
              </div>
              <p className="text-xs text-blue-100 mt-0.5">
                項目をタップすると、<strong>その瞬間の時間を取得</strong>
                して前タスクを終了し、新タスクへ直ちに切り替わります。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-blue-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
            title="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5-digit work number selector bar */}
        <div className="px-5 py-3 bg-blue-50/90 border-b border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
              <Hash className="w-4 h-4 text-blue-700" />
              <span>現場・点検系統の番号指定:</span>
            </div>

            <div className="flex items-center bg-white border-2 border-blue-400 rounded-lg px-2 py-1 shadow-2xs focus-within:ring-2 focus-within:ring-blue-500">
              {!isFreeTextEntry && (
                <span className="text-xs font-bold font-mono text-blue-700 mr-1">No.</span>
              )}
              <input
                type="text"
                value={currentWorkIdentifier}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!isFreeTextEntry && /^\d*$/.test(val)) {
                    setCurrentWorkIdentifier(val.slice(0, 5));
                  } else {
                    setCurrentWorkIdentifier(val);
                  }
                }}
                onBlur={() => {
                  if (!isFreeTextEntry && currentWorkIdentifier && /^\d+$/.test(currentWorkIdentifier)) {
                    setCurrentWorkIdentifier(formatWorkNumber5(currentWorkIdentifier));
                  }
                }}
                placeholder={isFreeTextEntry ? '自由記入（例: 緊急点検）' : '15425'}
                className="w-36 text-sm font-mono font-black text-slate-900 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !isFreeTextEntry;
                setIsFreeTextEntry(next);
                setCurrentWorkIdentifier(next ? '緊急点検' : '15425');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                isFreeTextEntry
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-blue-100 text-blue-900 border-blue-300'
              }`}
              title="5桁数字モードと自由記入モードを切り替え"
            >
              <FileEdit className="w-3.5 h-3.5" />
              <span>{isFreeTextEntry ? '自由記入中 (切替)' : '5桁数字中 (切替)'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-xs flex-wrap">
            <span className="text-[11px] text-slate-500">クイック選択:</span>
            <button
              type="button"
              onClick={() => {
                setIsFreeTextEntry(false);
                setCurrentWorkIdentifier('15425');
              }}
              className="px-2 py-1 bg-white hover:bg-blue-100 border border-blue-300 rounded text-blue-900 font-mono font-bold text-xs shadow-2xs cursor-pointer"
            >
              No.15425
            </button>
            <button
              type="button"
              onClick={() => {
                setIsFreeTextEntry(false);
                setCurrentWorkIdentifier(formatWorkNumber5(lastWorkNumber || '00001'));
              }}
              className="px-2 py-1 bg-white hover:bg-blue-100 border border-blue-200 rounded text-blue-900 font-mono font-bold text-xs shadow-2xs cursor-pointer"
            >
              直近 No.{formatWorkNumber5(lastWorkNumber || '00001')}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsFreeTextEntry(false);
                const p = parseInt(currentWorkIdentifier.replace(/\D/g, '') || '1', 10);
                setCurrentWorkIdentifier(formatWorkNumber5(p + 1));
              }}
              className="px-2 py-1 bg-white hover:bg-blue-100 border border-blue-200 rounded text-blue-900 font-mono font-bold text-xs shadow-2xs cursor-pointer"
            >
              +1
            </button>
            <button
              type="button"
              onClick={() => {
                setIsFreeTextEntry(true);
                setCurrentWorkIdentifier('持たない(一般巡回)');
              }}
              className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded text-amber-900 text-xs shadow-2xs cursor-pointer font-bold"
            >
              自由記入: 一般巡回
            </button>
          </div>
        </div>

        {/* Selection Mode Switcher Tabs */}
        <div className="px-5 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveModalTab('systems')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeModalTab === 'systems'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>系統別選択</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModalTab('quick12')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeModalTab === 'quick12'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>今終了した作業</span>
            </button>
          </div>

          <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
            現在実行中: {activeTask.taskName}
          </span>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>テキスト入力（自動カテゴリ分類）</span>
              </span>
              <span className="text-[11px] text-slate-400">
                会議・開発・学習・休憩などを自動認識
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customTextInput}
                onChange={(e) => setCustomTextInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitCustomText();
                }}
                placeholder="例: プロジェクト会議、バグ修正、技術書学習、ランチ休憩..."
                className="flex-1 text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />
              <button
                type="button"
                onClick={submitCustomText}
                disabled={!customTextInput.trim()}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                この作業に切替
              </button>
            </div>
            {customTextInput.trim() && (
              <div className="text-[11px] pt-0.5">
                {(() => {
                  const res = classifyTaskText(customTextInput, categories);
                  return res.isOther ? (
                    <span className="text-slate-600 bg-slate-200 px-2 py-0.5 rounded font-bold">
                      その他（未分類）として記録（後から割り振れます）
                    </span>
                  ) : (
                    <span className="text-blue-800 bg-blue-100 px-2 py-0.5 rounded font-bold">
                      自動分類: {res.categoryName} ({res.reason})
                    </span>
                  );
                })()}
              </div>
            )}
          </div>

          {activeModalTab === 'systems' && (
            <div className="space-y-4">
              <div className="p-2.5 bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">
                  {isMeterPeriod
                    ? '★ 検針期間 (15〜22日): 「検針」を最上位に表示'
                    : `通常期間 (${currentTime.getDate()}日): 「検針」は最下位に配置`}
                </span>
                <button
                  type="button"
                  onClick={onToggleSimulateMeterPeriod}
                  className="text-[11px] text-blue-700 hover:underline font-bold cursor-pointer"
                >
                  {isMeterPeriod ? '通常期表示をテスト' : '検針期(15〜22日)表示をテスト'}
                </button>
              </div>

              <div className="space-y-3">
                {taskSystems.map((sys) => (
                  <div
                    key={sys.id}
                    className={`bg-white rounded-xl border p-3 shadow-2xs space-y-2 ${
                      sys.id === 'sys-meter' && isMeterPeriod
                        ? 'border-sky-300 ring-2 ring-sky-400/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        {sys.icon}
                        <span>{sys.name}</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {sys.tasks.map((task) => (
                        <button
                          key={task.name}
                          type="button"
                          onClick={() => {
                            if (task.name === '検針') {
                              onSelectTaskAtCurrentMoment(
                                'meter',
                                '検針',
                                undefined,
                                undefined,
                                selectedBlocks,
                                undefined,
                                `検針ブロック [${selectedBlocks.join(',')}]`
                              );
                            } else if (sys.id === 'sys-field') {
                              onSelectTaskAtCurrentMoment(
                                task.categoryId,
                                task.name,
                                undefined,
                                undefined,
                                undefined,
                                currentWorkIdentifier,
                                `${task.name} [${currentWorkIdentifier}]`
                              );
                            } else {
                              onSelectTaskAtCurrentMoment(
                                task.categoryId,
                                task.name,
                                undefined,
                                undefined,
                                undefined,
                                undefined,
                                task.desc
                              );
                            }
                          }}
                          className="p-2.5 rounded-lg border border-slate-200 hover:border-blue-600 hover:bg-blue-50 text-left transition-all flex flex-col justify-between min-h-[60px] cursor-pointer group active:scale-95"
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-xs font-bold text-slate-900 group-hover:text-blue-900 truncate">
                              {task.name}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                          <span className="text-[10px] text-slate-400 group-hover:text-slate-600 truncate">
                            {task.desc}
                          </span>
                        </button>
                      ))}
                    </div>

                    {sys.id === 'sys-meter' && (
                      <div className="pt-2 border-t border-sky-100 space-y-1.5 bg-sky-50/70 p-2 rounded-lg text-xs">
                        <span className="font-bold text-sky-900">
                          検針ブロック選択 (1〜11): [{selectedBlocks.join(',')}]
                        </span>
                        <div className="grid grid-cols-11 gap-1">
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => onToggleBlockNumber(n)}
                              className={`h-7 rounded text-xs font-mono font-bold transition-colors cursor-pointer ${
                                selectedBlocks.includes(n)
                                  ? 'bg-sky-600 text-white shadow-2xs'
                                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-sky-100'
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeModalTab === 'quick12' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-600">
                現場・点検系統の作業には上記指定の
                <strong className="text-blue-900 mx-1">
                  {/^\d+$/.test(currentWorkIdentifier)
                    ? `No.${formatWorkNumber5(currentWorkIdentifier)}`
                    : `[${currentWorkIdentifier}]`}
                </strong>
                が反映され、タップで<strong>その瞬間の時間を取得</strong>して即座に記録されます。
              </div>

              <QuickSelectGrid
                categories={categories}
                activeTask={activeTask}
                locations={locations}
                logs={logs}
                lastWorkNumber={lastWorkNumber}
                selectedWorkNumber={currentWorkIdentifier}
                onWorkNumberChange={(val) => {
                  setCurrentWorkIdentifier(val);
                  if (onUpdateActiveWorkNumber) onUpdateActiveWorkNumber(val);
                }}
                onPunchFinishedTask={onPunchFinishedTask}
                onPunchTask={(catId, tName, loc, coords, mBlocks, wNum, memo, _customTime, retroMins) => {
                  onSelectTaskAtCurrentMoment(
                    catId,
                    tName,
                    loc,
                    coords,
                    mBlocks,
                    wNum || currentWorkIdentifier,
                    memo,
                    retroMins
                  );
                }}
                onLocationChange={(loc, c) => onUpdateActiveLocation(loc, c)}
              />
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs shrink-0">
          <span className="text-slate-500 font-mono">
            選択時の打刻時刻: {formatTimeWithSeconds(currentTime)}
          </span>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            キャンセルして戻る
          </button>
        </div>
      </div>
    </div>
  );
};
