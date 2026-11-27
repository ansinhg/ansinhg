import React, { useState, useEffect, useMemo } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  Copy,
  Check,
  Download,
} from 'lucide-react';
import { UserProfile, useAuth } from '../../contexts/AuthContext';
import {
  CloudWorkLog,
  fetchWorkLogsByDateRange,
  getDateString,
} from '../../services/firestoreSync';
import {
  toSlashDate,
  toHHMM,
  formatOutputWorkNumber,
  normalizeStayTaskName,
  normalizeStayMemo,
  downloadCsvString,
  copyToClipboard,
} from '../../utils/timeFormat';

interface AdminCsvExportTabProps {
  logs: CloudWorkLog[];
  users: UserProfile[];
  isAdmin: boolean;
}

const escapeCsvField = (val: string | number): string => {
  const s = String(val ?? '');
  if (s === '') return '';
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const AdminCsvExportTab: React.FC<AdminCsvExportTabProps> = ({
  logs,
  users,
  isAdmin,
}) => {
  const { user, userProfile } = useAuth();
  const todayStr = useMemo(() => getDateString(Date.now()), []);

  const [csvStartDate, setCsvStartDate] = useState<string>(todayStr);
  const [csvStartTime, setCsvStartTime] = useState<string>('00:00');
  const [csvEndDate, setCsvEndDate] = useState<string>(todayStr);
  const [csvEndTime, setCsvEndTime] = useState<string>('23:59');
  const [csvWorkerFilter, setCsvWorkerFilter] = useState<string>('all');
  const [csvIncludeHeader, setCsvIncludeHeader] = useState<boolean>(true);
  const [csvImporterNumber, setCsvImporterNumber] = useState<string>(() => {
    try {
      return localStorage.getItem('chronolog_admin_importer_number') || '';
    } catch {
      return '';
    }
  });
  const [csvFetchedLogs, setCsvFetchedLogs] = useState<CloudWorkLog[] | null>(null);
  const [isFetchingCsv, setIsFetchingCsv] = useState<boolean>(false);
  const [copiedCsv, setCopiedCsv] = useState<boolean>(false);

  // Auto-populate admin importer number from logged-in admin user profile if empty
  useEffect(() => {
    if (csvImporterNumber.trim()) return;
    const matchedAdminUser = users.find(
      (u) =>
        (user?.uid && u.id === user.uid) ||
        (user?.email && u.email?.toLowerCase() === user.email.toLowerCase())
    );
    const candidate = matchedAdminUser?.workerNumber || userProfile?.workerNumber || '';
    if (candidate) {
      setCsvImporterNumber(candidate);
    }
  }, [users, user, userProfile, csvImporterNumber]);

  useEffect(() => {
    try {
      localStorage.setItem('chronolog_admin_importer_number', csvImporterNumber);
    } catch {
      // ignore
    }
  }, [csvImporterNumber]);

  const csvRangeBounds = useMemo(() => {
    const parseBoundary = (dateStr: string, timeStr: string, isEnd: boolean) => {
      const [y, m, d] = (dateStr || todayStr).split('-').map(Number);
      const [hh, mm] = (timeStr || (isEnd ? '23:59' : '00:00')).split(':').map(Number);
      return new Date(
        y,
        (m || 1) - 1,
        d || 1,
        isNaN(hh) ? (isEnd ? 23 : 0) : hh,
        isNaN(mm) ? (isEnd ? 59 : 0) : mm,
        isEnd ? 59 : 0,
        isEnd ? 999 : 0
      ).getTime();
    };
    return {
      startMs: parseBoundary(csvStartDate, csvStartTime, false),
      endMs: parseBoundary(csvEndDate, csvEndTime, true),
    };
  }, [csvStartDate, csvStartTime, csvEndDate, csvEndTime, todayStr]);

  const loadCsvRangeLogs = async () => {
    if (!isAdmin) return;
    setIsFetchingCsv(true);
    try {
      const fetched = await fetchWorkLogsByDateRange(
        csvRangeBounds.startMs,
        csvRangeBounds.endMs
      );
      setCsvFetchedLogs(fetched);
    } catch (err) {
      console.error('Failed to fetch CSV range logs:', err);
    } finally {
      setIsFetchingCsv(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadCsvRangeLogs();
    }
  }, [csvRangeBounds.startMs, csvRangeBounds.endMs, isAdmin]);

  const csvSourceLogs = useMemo(() => {
    const base = csvFetchedLogs !== null ? csvFetchedLogs : logs;
    const { startMs, endMs } = csvRangeBounds;
    return base
      .filter((l) => {
        if (l.startTime < startMs || l.startTime > endMs) return false;
        if (csvWorkerFilter !== 'all' && l.userId !== csvWorkerFilter) return false;
        return true;
      })
      .slice()
      .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  }, [csvFetchedLogs, logs, csvRangeBounds, csvWorkerFilter]);

  const csvRowsData = useMemo(() => {
    const importerCode = csvImporterNumber.trim();
    return csvSourceLogs.map((log, index) => {
      const seqId = String(index + 1);
      const workMgmtNum = formatOutputWorkNumber(log, index + 1);
      const matchedWorker = users.find(
        (u) => u.id === log.userId || (log.workerName && u.name === log.workerName)
      );
      const workerCode = matchedWorker?.workerNumber || '';
      const execDate = toSlashDate(log.startTime);
      const startTimeStr = toHHMM(log.startTime);
      const endTimeStr = toHHMM(log.endTime);

      const normalizedTaskName = normalizeStayTaskName(log.taskName, log.memo);
      const cleanMemo = normalizeStayMemo(
        (log.memo || '').replace(/【今終了打刻(?:・テキスト入力)?】/g, '').trim()
      );
      const contentStr =
        cleanMemo && cleanMemo !== normalizedTaskName
          ? `${normalizedTaskName} (${cleanMemo})`
          : normalizedTaskName || cleanMemo;

      const inputTs = log.createdAt || log.endTime || log.startTime;
      const inputDate = toSlashDate(inputTs);
      const inputTime = toHHMM(inputTs);

      return {
        rawLog: log,
        workerName: log.workerName || matchedWorker?.name || '未設定',
        cells: [
          seqId,
          workMgmtNum,
          workerCode,
          execDate,
          startTimeStr,
          endTimeStr,
          contentStr,
          '',
          '',
          '',
          '',
          '',
          '',
          inputDate,
          inputTime,
          importerCode,
        ],
      };
    });
  }, [csvSourceLogs, users, csvImporterNumber]);

  const csvOutputString = useMemo(() => {
    const headerCells = [
      '作業時間ID',
      '5桁作業管理番号',
      '担当者番号',
      '作業実行日',
      '開始時間',
      '終了時間',
      '作業内容',
      '',
      '',
      '',
      '',
      '',
      '',
      '作業内容入力日',
      '作業入力時間',
      '作業入力者',
    ];
    const dataLines = csvRowsData.map((r) => r.cells.map(escapeCsvField).join(','));
    if (csvIncludeHeader) {
      return [headerCells.map(escapeCsvField).join(','), ...dataLines].join('\r\n');
    }
    return dataLines.join('\r\n');
  }, [csvRowsData, csvIncludeHeader]);

  const applyCsvPreset = (
    preset: 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month'
  ) => {
    const now = new Date();
    if (preset === 'today') {
      const ds = getDateString(now);
      setCsvStartDate(ds);
      setCsvStartTime('00:00');
      setCsvEndDate(ds);
      setCsvEndTime('23:59');
    } else if (preset === 'yesterday') {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const ds = getDateString(y);
      setCsvStartDate(ds);
      setCsvStartTime('00:00');
      setCsvEndDate(ds);
      setCsvEndTime('23:59');
    } else if (preset === 'this_week') {
      const dayOfWeek = now.getDay();
      const diffToMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon);
      setCsvStartDate(getDateString(mon));
      setCsvStartTime('00:00');
      setCsvEndDate(getDateString(now));
      setCsvEndTime('23:59');
    } else if (preset === 'this_month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      setCsvStartDate(getDateString(first));
      setCsvStartTime('00:00');
      setCsvEndDate(getDateString(now));
      setCsvEndTime('23:59');
    } else if (preset === 'last_month') {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      setCsvStartDate(getDateString(first));
      setCsvStartTime('00:00');
      setCsvEndDate(getDateString(last));
      setCsvEndTime('23:59');
    }
  };

  const handleDownloadCsv = () => {
    const safeStart = csvStartDate.replace(/-/g, '');
    const safeEnd = csvEndDate.replace(/-/g, '');
    downloadCsvString(csvOutputString, `work_logs_${safeStart}_${safeEnd}.csv`);
  };

  const handleCopyCsv = async () => {
    const ok = await copyToClipboard(csvOutputString);
    if (ok) {
      setCopiedCsv(true);
      setTimeout(() => setCopiedCsv(false), 2200);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              日時範囲指定 CSV出力（全作業者対象）
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              指定した開始日時〜終了日時の作業記録を、取り込み指定フォーマット（16列・空欄6列含む）でCSV出力します。
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'today', label: '本日' },
                { id: 'yesterday', label: '昨日' },
                { id: 'this_week', label: '今週' },
                { id: 'this_month', label: '今月' },
                { id: 'last_month', label: '先月' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyCsvPreset(p.id)}
                className="px-2.5 py-1 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={loadCsvRangeLogs}
              disabled={isFetchingCsv}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetchingCsv ? 'animate-spin' : ''}`} />
              <span>再取得</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              開始日時（From）
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={csvStartDate}
                onChange={(e) => setCsvStartDate(e.target.value)}
                className="flex-1 px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800"
              />
              <input
                type="time"
                value={csvStartTime}
                onChange={(e) => setCsvStartTime(e.target.value)}
                className="w-24 px-2 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800"
              />
            </div>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              終了日時（To）
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={csvEndDate}
                onChange={(e) => setCsvEndDate(e.target.value)}
                className="flex-1 px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800"
              />
              <input
                type="time"
                value={csvEndTime}
                onChange={(e) => setCsvEndTime(e.target.value)}
                className="w-24 px-2 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800"
              />
            </div>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">対象作業者</label>
            <select
              value={csvWorkerFilter}
              onChange={(e) => setCsvWorkerFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
            >
              <option value="all">すべての作業者（一括出力）</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} (番号: {u.workerNumber || '未設定'})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              作業入力者（取り込み管理者の番号）
            </label>
            <input
              type="text"
              value={csvImporterNumber}
              onChange={(e) => setCsvImporterNumber(e.target.value)}
              placeholder="例: 00001"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-4 flex-wrap text-xs">
            <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={csvIncludeHeader}
                onChange={(e) => setCsvIncludeHeader(e.target.checked)}
                className="rounded text-emerald-600"
              />
              <span>1行目にヘッダー行を出力する</span>
            </label>
            <span className="text-slate-500">
              出力対象:{' '}
              <strong className="text-slate-900 font-mono">{csvRowsData.length}件</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCsv}
              disabled={csvRowsData.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl cursor-pointer disabled:opacity-40"
            >
              {copiedCsv ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>コピー完了</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>CSVテキストをコピー</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={csvRowsData.length === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs cursor-pointer active:scale-95 disabled:opacity-40"
            >
              <Download className="w-4 h-4" />
              <span>CSVファイルをダウンロード</span>
            </button>
          </div>
        </div>
      </div>

      {/* 16-column Table Preview */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            CSV出力プレビュー（並び順: 作業時間ID, 5桁管理番号, 担当者番号, 実行日, 開始, 終了, 作業内容, 空欄×6列, 入力日, 入力時間, 入力者）
          </span>
          {isFetchingCsv && <span className="text-[11px] font-bold text-blue-600">取得中...</span>}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold whitespace-nowrap">
                <th className="py-2.5 px-3">ID(連番)</th>
                <th className="py-2.5 px-3">5桁管理番号</th>
                <th className="py-2.5 px-3">担当者番号</th>
                <th className="py-2.5 px-3">作業実行日</th>
                <th className="py-2.5 px-3">開始</th>
                <th className="py-2.5 px-3">終了</th>
                <th className="py-2.5 px-4">作業内容（メモ）</th>
                <th className="py-2.5 px-2 text-center text-slate-400">空欄×6列</th>
                <th className="py-2.5 px-3">入力日</th>
                <th className="py-2.5 px-3">入力時間</th>
                <th className="py-2.5 px-3">作業入力者</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {csvRowsData.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-400">
                    指定された日時範囲に該当する作業ログがありません
                  </td>
                </tr>
              ) : (
                csvRowsData.map((row) => (
                  <tr key={row.rawLog.id} className="hover:bg-emerald-50/40">
                    <td className="py-2 px-3 font-mono font-bold text-slate-700">
                      {row.cells[0]}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-emerald-700">
                      {row.cells[1]}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {row.cells[2] || (
                        <span className="text-slate-400 text-[10px]">
                          未設定 ({row.workerName})
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {row.cells[3]}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700">{row.cells[4]}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">{row.cells[5]}</td>
                    <td className="py-2 px-4 text-slate-900 font-semibold">{row.cells[6]}</td>
                    <td className="py-2 px-2 text-center font-mono text-[10px] text-slate-400">
                      ,,,,,,,
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                      {row.cells[13]}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-600">{row.cells[14]}</td>
                    <td className="py-2 px-3 font-mono font-bold text-slate-700">
                      {row.cells[15] || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Raw CSV Text Preview */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-2">
        <div className="text-xs font-bold text-slate-700">
          CSVテキスト生データ確認（そのままコピー／インポート可）
        </div>
        <textarea
          readOnly
          rows={8}
          value={csvOutputString}
          className="w-full text-[11px] p-3 bg-slate-950 text-emerald-200 rounded-xl font-mono leading-relaxed border border-slate-800 focus:outline-none select-all"
        />
      </div>
    </div>
  );
};
