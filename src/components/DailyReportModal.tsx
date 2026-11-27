import React, { useState, useMemo } from 'react';
import { X, Copy, Check, FileText, ListOrdered, Mail, CloudUpload, FileEdit } from 'lucide-react';
import { Category, TimeFilterPeriod, TimeLog, ActiveTask } from '../types';
import {
  filterLogsByPeriod,
  generateDailyReportText,
  generateChronologicalOutputText,
  formatDateJP,
  calculateBreakdowns,
  withOngoingActiveLog,
  toDateInputValue,
  copyToClipboard,
} from '../utils/timeFormat';
import { useAuth } from '../contexts/AuthContext';
import { syncDailyReportToCloud, getDateString } from '../services/firestoreSync';

interface DailyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  logs: TimeLog[];
  categories: Category[];
  activeTask?: ActiveTask;
  onOpenReportEditor?: () => void;
}

export const DailyReportModal: React.FC<DailyReportModalProps> = ({
  isOpen,
  onClose,
  logs,
  categories,
  activeTask,
  onOpenReportEditor,
}) => {
  const { user, userProfile, workerDisplayName } = useAuth();
  const [syncedToAdmin, setSyncedToAdmin] = useState(false);
  const [reportPeriod, setReportPeriod] = useState<TimeFilterPeriod>('today');
  const [customDate, setCustomDate] = useState<string>(() => toDateInputValue());
  const [outputMode, setOutputMode] = useState<'chronological' | 'report'>('report');
  const [copied, setCopied] = useState(false);

  // リアルタイムの計測中タスク（途中経過）を常に反映
  const effectiveLogs = useMemo(() => {
    return withOngoingActiveLog(logs, activeTask);
  }, [logs, activeTask, isOpen]);

  // Filter logs for this report
  const targetLogs = useMemo(() => {
    return filterLogsByPeriod(effectiveLogs, reportPeriod, customDate);
  }, [effectiveLogs, reportPeriod, customDate]);

  // Target report date object
  const reportDate = useMemo(() => {
    let d = new Date();
    if (reportPeriod === 'yesterday') {
      d = new Date(Date.now() - 24 * 60 * 60 * 1000);
    } else if (reportPeriod === 'custom' && customDate) {
      const [y, m, day] = customDate.split('-').map(Number);
      d = new Date(y, m - 1, day);
    }
    return d;
  }, [reportPeriod, customDate]);

  // Generate standard report text (summary + chronological)
  const fullReportText = useMemo(() => {
    return generateDailyReportText(targetLogs, categories, reportDate);
  }, [targetLogs, categories, reportDate]);

  // Generate pure chronological ledger output (5-digit / 39 meter, time, content)
  const chronologicalText = useMemo(() => {
    return generateChronologicalOutputText(targetLogs, categories, reportDate);
  }, [targetLogs, categories, reportDate]);

  const activeText = outputMode === 'chronological' ? chronologicalText : fullReportText;

  const emailSubject = useMemo(() => {
    return outputMode === 'chronological'
      ? `【時系列業務出力】${formatDateJP(reportDate)}`
      : `【業務日報】${formatDateJP(reportDate)}`;
  }, [outputMode, reportDate]);

  const emailHref = useMemo(() => {
    return `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(activeText)}`;
  }, [emailSubject, activeText]);

  const lineHref = useMemo(() => {
    return `https://line.me/R/msg/text/?${encodeURIComponent(activeText)}`;
  }, [activeText]);

  const handleSyncToAdmin = async () => {
    try {
      const { totalMinutes, workMinutes, transitMinutes, breakMinutes } = calculateBreakdowns(targetLogs, categories);
      const uid = user?.uid || userProfile?.id || (localStorage.getItem('chronolog_active_worker_id') || localStorage.getItem('chronolog_worker_uid') || 'anonymous_worker');
      await syncDailyReportToCloud({
        userId: uid,
        workerName: workerDisplayName,
        reportDate: getDateString(reportDate),
        totalWorkMinutes: workMinutes,
        transitMinutes,
        breakMinutes,
        totalMinutes,
        reportText: activeText,
      }, uid, workerDisplayName);
      setSyncedToAdmin(true);
      setTimeout(() => setSyncedToAdmin(false), 2500);
    } catch (err) {
      console.error('Failed to sync report to admin', err);
    }
  };

  const handleCopy = async () => {
    if (await copyToClipboard(activeText)) {
      setCopied(true);
      handleSyncToAdmin();
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // 全フック実行後に早期リターン（Reactフック規則の遵守）
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden animate-in zoom-in-95 duration-150 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-linear-to-r from-slate-50 to-blue-50/40">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                業務出力・日報テキスト生成
              </h3>
              <p className="text-xs text-slate-500">
                5桁番号・時間・内容を順に時系列出力
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenReportEditor && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenReportEditor();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>時系列訂正ページを開く</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 space-y-4 flex-1 overflow-y-auto">
          {/* Format Mode Switcher Tabs */}
          <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setOutputMode('chronological')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                outputMode === 'chronological'
                  ? 'bg-white text-blue-700 shadow-xs border border-blue-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
              <span>時系列出力（指定5桁番号・時間・内容）</span>
            </button>
            <button
              type="button"
              onClick={() => setOutputMode('report')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                outputMode === 'report'
                  ? 'bg-white text-blue-700 shadow-xs border border-blue-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>業務日報フォーマット（実働内訳＋時系列）</span>
            </button>
          </div>

          {/* Period selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-slate-600">対象期間:</span>
              {[
                { id: 'today', label: '本日' },
                { id: 'yesterday', label: '昨日' },
                { id: 'this_week', label: '今週' },
                { id: 'custom', label: '日付指定' },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => setReportPeriod(item.id as TimeFilterPeriod)}
                  className={`px-3 py-1 font-semibold rounded-md transition-colors cursor-pointer ${
                    reportPeriod === item.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}

              {reportPeriod === 'custom' && (
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="px-2 py-0.5 bg-white border border-slate-300 rounded text-xs ml-1"
                />
              )}
            </div>

            <span className="text-slate-500 font-mono-numbers">
              対象件数: <strong className="text-slate-800">{targetLogs.length}件</strong>
            </span>
          </div>


          {/* Generated Text Area */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              {outputMode === 'chronological' ? '時系列出力プレビュー' : '日報出力プレビュー'}
            </label>
            <textarea
              readOnly
              value={activeText}
              rows={14}
              className="w-full text-xs p-3.5 bg-slate-950 text-slate-100 rounded-xl font-mono leading-relaxed focus:outline-none border border-slate-800 selection:bg-blue-600 select-all"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-500 min-h-[20px]">
            {copied && (
              <span className="text-emerald-600 font-bold flex items-center gap-1.5 animate-in fade-in">
                <Check className="w-4 h-4" /> クリップボードにコピーしました！
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            <button
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              閉じる
            </button>
            <button
              type="button"
              onClick={handleSyncToAdmin}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-all shadow-xs cursor-pointer active:scale-95 ${
                syncedToAdmin
                  ? 'bg-emerald-600 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
              title="管理者ダッシュボードへ日報を送信・保存"
            >
              {syncedToAdmin ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>提出完了！</span>
                </>
              ) : (
                <>
                  <CloudUpload className="w-4 h-4" />
                  <span>管理者へ提出</span>
                </>
              )}
            </button>
            <a
              href={lineHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg transition-all shadow-xs cursor-pointer active:scale-95 no-underline"
              title="LINEで送信"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                <path d="M12 2C6.48 2 2 5.82 2 10.53c0 2.93 1.77 5.51 4.5 6.99-.2.74-.71 2.7-0.81 3.12-.13.53.19.52.4.38.16-.11 2.21-1.53 3.1-2.14.9.15 1.84.23 2.81.23 5.52 0 10-3.82 10-8.58S17.52 2 12 2z" />
              </svg>
              <span>LINEで送る</span>
            </a>
            <a
              href={emailHref}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-all shadow-xs cursor-pointer active:scale-95 no-underline"
              title="メールで送信"
            >
              <Mail className="w-4 h-4 text-slate-600" />
              <span>メールで送る</span>
            </a>
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs cursor-pointer active:scale-95"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>コピー完了</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>クリップボードにコピー</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
