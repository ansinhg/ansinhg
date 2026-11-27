import React from 'react';
import {
  FileText,
  ListOrdered,
  Copy,
  Check,
  CloudUpload,
  Mail,
} from 'lucide-react';
import { ActiveTask } from '../../types';

interface ReportPreviewPanelProps {
  selectedDate: string;
  todayStr: string;
  activeTask?: ActiveTask;
  includeActiveTask: boolean;
  setIncludeActiveTask: (v: boolean) => void;
  outputMode: 'report' | 'chronological';
  setOutputMode: (mode: 'report' | 'chronological') => void;
  isManualTextMode: boolean;
  setIsManualTextMode: (v: boolean) => void;
  manualText: string;
  setManualText: (v: string) => void;
  generatedReportText: string;
  effectiveReportText: string;
  copied: boolean;
  syncedToAdmin: boolean;
  lineHref: string;
  emailHref: string;
  onCopy: () => void;
  onSyncToAdmin: () => void;
}

export const ReportPreviewPanel: React.FC<ReportPreviewPanelProps> = ({
  selectedDate,
  todayStr,
  activeTask,
  includeActiveTask,
  setIncludeActiveTask,
  outputMode,
  setOutputMode,
  isManualTextMode,
  setIsManualTextMode,
  setManualText,
  generatedReportText,
  effectiveReportText,
  copied,
  syncedToAdmin,
  lineHref,
  emailHref,
  onCopy,
  onSyncToAdmin,
}) => {
  return (
    <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4 xl:sticky xl:top-20">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-blue-600" />
          日報出力プレビュー・送信
        </h3>
        {selectedDate === todayStr && activeTask && !activeTask.taskName.includes('退勤') && (
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={includeActiveTask}
              onChange={(e) => setIncludeActiveTask(e.target.checked)}
              className="rounded text-blue-600"
            />
            <span>現在計測中を含める</span>
          </label>
        )}
      </div>

      {/* Output Format Switcher */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
        <button
          type="button"
          onClick={() => {
            setOutputMode('report');
            setIsManualTextMode(false);
          }}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            outputMode === 'report'
              ? 'bg-white text-blue-700 shadow-2xs border border-blue-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>業務日報（内訳＋時系列）</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOutputMode('chronological');
            setIsManualTextMode(false);
          }}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            outputMode === 'chronological'
              ? 'bg-white text-blue-700 shadow-2xs border border-blue-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ListOrdered className="w-3.5 h-3.5" />
          <span>時系列のみ出力</span>
        </button>
      </div>

      {/* Direct Text Override Switch */}
      <div className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
        <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isManualTextMode}
            onChange={(e) => {
              const checked = e.target.checked;
              if (checked) {
                setManualText(generatedReportText);
              }
              setIsManualTextMode(checked);
            }}
            className="rounded text-blue-600"
          />
          <span>出力テキストを直接手動微調整する</span>
        </label>
        {isManualTextMode && (
          <button
            type="button"
            onClick={() => {
              setIsManualTextMode(false);
              setManualText(generatedReportText);
            }}
            className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
          >
            自動生成に戻す
          </button>
        )}
      </div>

      <textarea
        readOnly={!isManualTextMode}
        value={effectiveReportText}
        onChange={(e) => setManualText(e.target.value)}
        rows={17}
        className={`w-full text-xs p-3.5 rounded-xl font-mono leading-relaxed focus:outline-none border selection:bg-blue-600 ${
          isManualTextMode
            ? 'bg-slate-900 text-amber-100 border-amber-500/60 ring-2 ring-amber-500/20'
            : 'bg-slate-950 text-slate-100 border-slate-800'
        }`}
      />

      {/* Action Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onCopy}
          className="flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs cursor-pointer active:scale-98"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" />
              <span>コピー完了！</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>日報をコピー</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onSyncToAdmin}
          className={`flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-bold rounded-xl shadow-xs cursor-pointer active:scale-98 transition-all ${
            syncedToAdmin
              ? 'bg-emerald-600 text-white'
              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
          }`}
        >
          {syncedToAdmin ? (
            <>
              <Check className="w-4 h-4" />
              <span>管理者へ提出完了！</span>
            </>
          ) : (
            <>
              <CloudUpload className="w-4 h-4" />
              <span>管理者へ日報提出</span>
            </>
          )}
        </button>

        <a
          href={lineHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-xl shadow-xs cursor-pointer no-underline"
        >
          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
            <path d="M12 2C6.48 2 2 5.82 2 10.53c0 2.93 1.77 5.51 4.5 6.99-.2.74-.71 2.7-0.81 3.12-.13.53.19.52.4.38.16-.11 2.21-1.53 3.1-2.14.9.15 1.84.23 2.81.23 5.52 0 10-3.82 10-8.58S17.52 2 12 2z" />
          </svg>
          <span>LINEで送る</span>
        </a>

        <a
          href={emailHref}
          className="flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl shadow-xs cursor-pointer no-underline"
        >
          <Mail className="w-4 h-4 text-slate-600" />
          <span>メールで送る</span>
        </a>
      </div>
    </div>
  );
};
