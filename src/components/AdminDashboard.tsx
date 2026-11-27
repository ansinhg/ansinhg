import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  FileText,
  Clock,
  QrCode,
  Copy,
  Check,
  Search,
  Filter,
  Calendar,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  ArrowLeft,
  Send,
  Edit3,
  Plus,
  User,
  Eye,
  Trash2,
  FileSpreadsheet,
  MapPin,
} from 'lucide-react';
import { LocationMapModal } from './LocationMapModal';
import { ConfirmDialog, useConfirmDialog } from './ConfirmDialog';
import { AdminCsvExportTab } from './admin/AdminCsvExportTab';
import { AdminDistributionTab } from './admin/AdminDistributionTab';
import { AdminWorkerModal } from './admin/AdminWorkerModal';
import { useAuth, UserProfile } from '../contexts/AuthContext';
import {
  CloudDailyReport,
  CloudWorkLog,
  subscribeToAllDailyReports,
  subscribeToAllWorkLogs,
  subscribeToAllUsers,
  updateWorkerProfileByAdmin,
  createWorkerByAdmin,
  deleteWorkerByAdmin,
  getDateString,
} from '../services/firestoreSync';
import {
  formatDateJP,
  formatDurationJP,
  formatOutputWorkNumber,
  normalizeStayTaskName,
  normalizeStayMemo,
  copyToClipboard,
  toHHMM,
} from '../utils/timeFormat';

interface AdminDashboardProps {
  onBackToApp: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onBackToApp }) => {
  const { user, isAdmin, signInWithGoogle, signOutUser } = useAuth();
  const { openConfirm, dialogProps } = useConfirmDialog();

  const [activeTab, setActiveTab] = useState<'reports' | 'csv' | 'workers' | 'distribution'>('reports');
  const [reports, setReports] = useState<CloudDailyReport[]>([]);
  const [logs, setLogs] = useState<CloudWorkLog[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  // Filter states: 人 (Worker) & 日にち (Date)
  const todayStr = useMemo(() => getDateString(Date.now()), []);
  const yesterdayStr = useMemo(() => getDateString(Date.now() - 24 * 60 * 60 * 1000), []);

  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('all');
  const [dateFilterMode, setDateFilterMode] = useState<'all' | 'today' | 'yesterday' | 'custom'>('today');
  const [customDate, setCustomDate] = useState<string>(todayStr);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected report detail modal
  const [activeReportDetail, setActiveReportDetail] = useState<CloudDailyReport | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [mapTarget, setMapTarget] = useState<{ locationName: string; title: string } | null>(null);

  const [editingWorker, setEditingWorker] = useState<UserProfile | null>(null);
  const [workerNameInput, setWorkerNameInput] = useState('');
  const [workerNumberInput, setWorkerNumberInput] = useState('');
  const [workerEmailInput, setWorkerEmailInput] = useState('');
  const [workerRoleInput, setWorkerRoleInput] = useState<'worker' | 'admin'>('worker');
  const [isAddingNewWorker, setIsAddingNewWorker] = useState(false);
  const [isSavingWorker, setIsSavingWorker] = useState(false);
  const [workerSaveSuccess, setWorkerSaveSuccess] = useState(false);

  // Subscribe to Firestore collections
  useEffect(() => {
    if (!isAdmin) return;

    const unsubReports = subscribeToAllDailyReports((data) => setReports(data));
    const unsubLogs = subscribeToAllWorkLogs((data) => setLogs(data));
    const unsubUsers = subscribeToAllUsers((data) => setUsers(data));

    return () => {
      unsubReports();
      unsubLogs();
      unsubUsers();
    };
  }, [isAdmin]);

  // Effective selected date string
  const activeDateString = useMemo(() => {
    if (dateFilterMode === 'today') return todayStr;
    if (dateFilterMode === 'yesterday') return yesterdayStr;
    if (dateFilterMode === 'custom') return customDate;
    return null; // 'all'
  }, [dateFilterMode, todayStr, yesterdayStr, customDate]);

  // Filtered reports by Person (人) and Date (日にち) and Search
  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (selectedWorkerId !== 'all' && r.userId !== selectedWorkerId) return false;
      if (activeDateString && r.reportDate !== activeDateString) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = r.workerName?.toLowerCase().includes(q);
        const matchText = r.reportText?.toLowerCase().includes(q);
        if (!matchName && !matchText) return false;
      }
      return true;
    });
  }, [reports, selectedWorkerId, activeDateString, searchQuery]);

  // Filtered logs by Person (人) and Date (日にち) and Search
  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (selectedWorkerId !== 'all' && l.userId !== selectedWorkerId) return false;
      if (activeDateString && l.dateString !== activeDateString) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = l.workerName?.toLowerCase().includes(q);
        const matchTask = l.taskName?.toLowerCase().includes(q);
        const matchLoc = l.location?.toLowerCase().includes(q);
        const matchNum = l.workNumber?.toLowerCase().includes(q);
        if (!matchName && !matchTask && !matchLoc && !matchNum) return false;
      }
      return true;
    });
  }, [logs, selectedWorkerId, activeDateString, searchQuery]);

  // Generate synthetic report if worker has logs on selected date but hasn't submitted a formal report
  const synthesizedReport = useMemo(() => {
    if (selectedWorkerId === 'all' || !activeDateString) return null;
    // Check if there is already a submitted report
    const existing = reports.find((r) => r.userId === selectedWorkerId && r.reportDate === activeDateString);
    if (existing) return existing;

    // Build synthesized report from logs
    const workerLogsForDate = logs
      .filter((l) => l.userId === selectedWorkerId && l.dateString === activeDateString)
      .sort((a, b) => a.startTime - b.startTime);

    if (workerLogsForDate.length === 0) return null;

    const worker = users.find((u) => u.id === selectedWorkerId);
    const workerName = worker?.name || workerLogsForDate[0]?.workerName || '名前未設定';

    const totalMins = workerLogsForDate.reduce((sum, l) => sum + (l.durationMinutes || 0), 0);
    const breakMins = workerLogsForDate
      .filter((l) => l.categoryId === 'break' || l.taskName.includes('休憩'))
      .reduce((sum, l) => sum + (l.durationMinutes || 0), 0);
    const transitMins = workerLogsForDate
      .filter((l) => l.categoryId === 'transit' || l.taskName.includes('移動'))
      .reduce((sum, l) => sum + (l.durationMinutes || 0), 0);
    const workMins = Math.max(0, totalMins - breakMins - transitMins);

    const logsWithMotion = workerLogsForDate.filter((l) => l.motionPercentage !== undefined);
    const avgMotion = logsWithMotion.length > 0
      ? Math.round(logsWithMotion.reduce((sum, l) => sum + (l.motionPercentage || 0), 0) / logsWithMotion.length)
      : 80;

    const [y, m, d] = activeDateString.split('-').map(Number);
    const reportDateObj = new Date(y, m - 1, d);

    // Build chronological lines
    const logLines = workerLogsForDate.map((l, idx) => {
      const sStr = toHHMM(l.startTime);
      const eStr = toHHMM(l.endTime);
      const num = formatOutputWorkNumber(l, idx + 1);
      const loc = l.location ? ` @[${l.location}]` : '';
      const motion = l.motionPercentage !== undefined ? ` [稼働率: ${l.motionPercentage}%]` : '';
      const memo = l.memo ? ` - ${l.memo}` : '';
      return `  ${num}  ${sStr}〜${eStr}  ${l.taskName}${loc}${motion}${memo} (${l.durationMinutes}分)`;
    });

    const reportText = [
      `【業務日報】${formatDateJP(reportDateObj)}`,
      `作業者: ${workerName} (社員番号: ${worker?.workerNumber || '未設定'})`,
      `----------------------------------------`,
      `■ 実働時間: ${formatDurationJP(workMins)}`,
      `■ 移動時間: ${formatDurationJP(transitMins)}`,
      `■ 休憩時間: ${formatDurationJP(breakMins)}`,
      `■ 総拘束時間: ${formatDurationJP(totalMins)}`,
      `■ センサー区間累計平均稼働率: ${avgMotion}%`,
      ``,
      `■ 時系列作業・場所ログ:`,
      ...logLines,
      `----------------------------------------`,
      `自動集計日時: ${new Date().toLocaleTimeString('ja-JP')}`,
    ].join('\n');

    const synth: CloudDailyReport = {
      id: `synth_${selectedWorkerId}_${activeDateString}`,
      userId: selectedWorkerId,
      workerName,
      reportDate: activeDateString,
      totalWorkMinutes: workMins,
      transitMinutes: transitMins,
      breakMinutes: breakMins,
      totalMinutes: totalMins,
      avgMotionPercentage: avgMotion,
      reportText,
      createdAt: Date.now(),
    };

    return synth;
  }, [reports, logs, selectedWorkerId, activeDateString, users]);



  // Open worker edit modal
  const handleOpenEditWorker = (worker: UserProfile) => {
    setEditingWorker(worker);
    setWorkerNameInput(worker.name || '');
    setWorkerNumberInput(worker.workerNumber || '');
    setWorkerEmailInput(worker.email || '');
    setWorkerRoleInput(worker.role || 'worker');
    setIsAddingNewWorker(false);
  };

  // Open new worker modal
  const handleOpenNewWorker = () => {
    setEditingWorker(null);
    setWorkerNameInput('');
    setWorkerNumberInput('');
    setWorkerEmailInput('');
    setWorkerRoleInput('worker');
    setIsAddingNewWorker(true);
  };

  // Save worker profile changes
  const handleSaveWorkerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workerNameInput.trim()) return;

    setIsSavingWorker(true);
    const trimmedEmail = workerEmailInput.trim().toLowerCase();
    try {
      if (isAddingNewWorker) {
        const createdId = await createWorkerByAdmin({
          name: workerNameInput.trim(),
          workerNumber: workerNumberInput.trim() || '00001',
          role: workerRoleInput,
          email: trimmedEmail,
        });
        const newWorkerObj: UserProfile = {
          id: createdId || `worker_${Date.now()}`,
          name: workerNameInput.trim(),
          workerNumber: workerNumberInput.trim() || '00001',
          role: workerRoleInput,
          email: trimmedEmail,
          createdAt: Date.now(),
          lastActiveAt: Date.now(),
        };
        setUsers((prev) => [...prev.filter((u) => u.id !== newWorkerObj.id), newWorkerObj]);
      } else if (editingWorker) {
        await updateWorkerProfileByAdmin(editingWorker.id, {
          name: workerNameInput.trim(),
          workerNumber: workerNumberInput.trim() || '00001',
          role: workerRoleInput,
          email: trimmedEmail,
        });
        setUsers((prev) =>
          prev.map((u) =>
            u.id === editingWorker.id
              ? {
                  ...u,
                  name: workerNameInput.trim(),
                  workerNumber: workerNumberInput.trim() || '00001',
                  role: workerRoleInput,
                  email: trimmedEmail,
                }
              : u
          )
        );
      }
      setWorkerSaveSuccess(true);
      setTimeout(() => {
        setWorkerSaveSuccess(false);
        setEditingWorker(null);
        setIsAddingNewWorker(false);
      }, 700);
    } catch (err) {
      console.error('Failed to save worker profile:', err);
    } finally {
      setIsSavingWorker(false);
    }
  };

  const handleDeleteWorker = (worker: UserProfile) => {
    openConfirm(
      {
        title: '作業員の削除',
        message: `作業員「${worker.name} (社員番号: ${worker.workerNumber || '未設定'})」を削除しますか？`,
        confirmLabel: '削除する',
        tone: 'danger',
      },
      async () => {
        try {
          await deleteWorkerByAdmin(worker.id);
          setUsers((prev) => prev.filter((u) => u.id !== worker.id));
        } catch (err) {
          console.error('Failed to delete worker:', err);
        }
      }
    );
  };

  // Copy helper
  const handleCopyText = async (text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    }
  };

  // Unauthenticated screen: 管理者ページにはログインが必要。管理者メールアドレスは非公開にする
  if (!isAdmin) {
    const handleSwitchAccount = async () => {
      await signOutUser();
      await signInWithGoogle();
    };

    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-800 border border-slate-700 rounded-3xl p-6 sm:p-8 shadow-2xl text-center space-y-5 animate-in zoom-in-95 duration-150">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">
              {user ? '管理者権限がありません' : '管理者認証が必要です'}
            </h2>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              全作業員の報告一覧・利用状況の閲覧および社員番号の新規登録・変更には、管理者権限が必要です。
            </p>
          </div>

          {user && (
            <div className="p-3.5 bg-slate-900/80 rounded-2xl text-left border border-slate-700 text-xs text-slate-300 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                現在ログイン中:
              </div>
              <div className="font-semibold text-white break-all">{user.email || user.displayName}</div>
              <div className="text-[11px] text-rose-400 font-medium pt-1">
                ※ このアカウントには管理者権限が付与されていません。権限を持つ管理者アカウントでログインしてください。
              </div>
            </div>
          )}

          <div className="space-y-3 pt-1">
            {user ? (
              <div className="space-y-2">
                <button
                  onClick={handleSwitchAccount}
                  className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>別のアカウントで管理者ログイン</span>
                </button>
                <button
                  onClick={signOutUser}
                  className="w-full py-2 px-3 text-xs text-slate-400 hover:text-white rounded-lg hover:bg-slate-700/50 transition-colors cursor-pointer"
                >
                  ログアウト
                </button>
              </div>
            ) : (
              <button
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Googleアカウントで管理者ログイン</span>
              </button>
            )}

            <button
              onClick={onBackToApp}
              className="w-full flex items-center justify-center gap-2 pt-2 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>作業者画面に戻る</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedWorkerObj = users.find((u) => u.id === selectedWorkerId);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col text-slate-900 font-sans">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-slate-900 text-white border-b border-slate-800 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBackToApp}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="作業画面に戻る"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 text-[10px] font-extrabold bg-blue-600 text-white rounded-md tracking-wider uppercase">
                  Admin
                </span>
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  管理者ダッシュボード
                </h1>
              </div>
              <p className="text-xs text-slate-400">
                作業員の報告書閲覧・人/日検索・社員番号登録・アプリ配布
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('distribution')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'distribution'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/30'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>アプリ配布・QRコード</span>
            </button>

            <button
              onClick={onBackToApp}
              className="px-3.5 py-1.5 text-xs font-bold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              作業画面へ
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 w-full flex-1 space-y-5">
        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 rounded-xl">
            <button
              onClick={() => setActiveTab('reports')}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                activeTab === 'reports'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4 text-blue-600" />
              <span>報告書・ログ閲覧</span>
            </button>

            <button
              onClick={() => setActiveTab('csv')}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                activeTab === 'csv'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>CSV出力（日時範囲）</span>
            </button>

            <button
              onClick={() => setActiveTab('workers')}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                activeTab === 'workers'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4 text-indigo-600" />
              <span>作業員・社員番号管理 ({users.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('distribution')}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                activeTab === 'distribution'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <QrCode className="w-4 h-4 text-emerald-600" />
              <span>アプリ配布ガイド</span>
            </button>
          </div>

          <div className="text-xs text-slate-500 font-medium">
            全登録作業員: <strong className="text-slate-800">{users.length}名</strong> | クラウド総ログ:{' '}
            <strong className="text-slate-800">{logs.length}件</strong>
          </div>
        </div>

        {/* Tab 1: 報告書・日報閲覧 (Search by Person and Date) */}
        {activeTab === 'reports' && (
          <div className="space-y-4">
            {/* Search & Selection Filter Box: 人 (Person) & 日にち (Date) */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Filter className="w-4 h-4 text-blue-600" />
                  人（作業員）と日にち（日付）で報告書を検索・選択
                </span>
                {activeDateString && (
                  <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                    選択中: {activeDateString}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                {/* 1. 人（作業者）で選択 */}
                <div className="md:col-span-4 space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-slate-500" />
                    人（作業者）で選択:
                  </label>
                  <select
                    value={selectedWorkerId}
                    onChange={(e) => setSelectedWorkerId(e.target.value)}
                    className="w-full bg-slate-50 hover:bg-white border border-slate-300 rounded-xl text-xs font-bold px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer"
                  >
                    <option value="all">全作業員（全員の報告を表示）</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} (社員番号: {u.workerNumber || '未設定'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. 日にち（日付）で選択 */}
                <div className="md:col-span-5 space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    日にち（日付）で選択:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 shrink-0">
                      {(['today', 'yesterday', 'custom', 'all'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setDateFilterMode(mode)}
                          className={`px-2 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                            dateFilterMode === mode
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {mode === 'today'
                            ? '本日'
                            : mode === 'yesterday'
                            ? '昨日'
                            : mode === 'custom'
                            ? '日付指定'
                            : '全期間'}
                        </button>
                      ))}
                    </div>

                    {dateFilterMode === 'custom' && (
                      <input
                        type="date"
                        value={customDate}
                        onChange={(e) => setCustomDate(e.target.value)}
                        className="bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold px-2 py-1 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    )}
                  </div>
                </div>

                {/* 3. キーワード検索 */}
                <div className="md:col-span-3 space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                    <Search className="w-3.5 h-3.5 text-slate-500" />
                    キーワード検索:
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="作業内容・工区・メモ..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-slate-50 hover:bg-white border border-slate-300 rounded-xl text-xs px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 text-xs"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* If a specific worker is selected with a date, display the Direct Report Preview Card */}
            {synthesizedReport && (
              <div className="bg-linear-to-br from-blue-900 via-slate-900 to-slate-950 text-white rounded-2xl p-5 sm:p-6 shadow-lg border border-blue-800/40 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-500 text-white rounded">
                        報告書詳細
                      </span>
                      <h3 className="text-base sm:text-lg font-bold text-white">
                        {synthesizedReport.workerName} さんの報告書
                      </h3>
                    </div>
                    <p className="text-xs text-blue-200 mt-0.5">
                      対象日: {synthesizedReport.reportDate} | 社員番号:{' '}
                      {selectedWorkerObj?.workerNumber || '未設定'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyText(synthesizedReport.reportText)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-all shadow-xs cursor-pointer active:scale-95"
                    >
                      {copiedText ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>コピー完了</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>日報をコピー</span>
                        </>
                      )}
                    </button>
                    <a
                      href={`https://line.me/R/msg/text/?${encodeURIComponent(synthesizedReport.reportText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg transition-all shadow-xs cursor-pointer active:scale-95 no-underline"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>LINE</span>
                    </a>
                  </div>
                </div>

                {/* Report Key Metrics Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 text-center border border-white/10">
                    <div className="text-[10px] text-blue-200">実働時間</div>
                    <div className="text-base font-black text-white font-mono-numbers">
                      {formatDurationJP(synthesizedReport.totalWorkMinutes)}
                    </div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 text-center border border-white/10">
                    <div className="text-[10px] text-blue-200">移動時間</div>
                    <div className="text-base font-black text-white font-mono-numbers">
                      {formatDurationJP(synthesizedReport.transitMinutes)}
                    </div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 text-center border border-white/10">
                    <div className="text-[10px] text-blue-200">休憩時間</div>
                    <div className="text-base font-black text-white font-mono-numbers">
                      {formatDurationJP(synthesizedReport.breakMinutes)}
                    </div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 text-center border border-white/10">
                    <div className="text-[10px] text-blue-200">総拘束時間</div>
                    <div className="text-base font-black text-blue-300 font-mono-numbers">
                      {formatDurationJP(synthesizedReport.totalMinutes)}
                    </div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 text-center border border-white/10">
                    <div className="text-[10px] text-blue-200">平均稼働率</div>
                    <div className="text-base font-black text-amber-300 font-mono-numbers">
                      {synthesizedReport.avgMotionPercentage}%
                    </div>
                  </div>
                </div>

                {/* Report Full Text Area */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-blue-200 block">
                    報告書の内容（日報テキスト全文）:
                  </label>
                  <textarea
                    readOnly
                    rows={12}
                    value={synthesizedReport.reportText}
                    className="w-full text-xs p-3.5 bg-black/60 text-slate-100 rounded-xl font-mono leading-relaxed border border-white/10 focus:outline-none selection:bg-blue-600 select-all"
                  />
                </div>
              </div>
            )}

            {/* List of Reports / Logs based on Filter */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-700">
                  該当する報告書・日報一覧 ({filteredReports.length}件)
                </h4>
                <span className="text-xs text-slate-500">
                  カードをクリックすると詳細全文を開きます
                </span>
              </div>

              {filteredReports.length === 0 ? (
                <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 space-y-2">
                  <FileText className="w-9 h-9 text-slate-300 mx-auto" />
                  <div className="text-xs font-bold text-slate-700">
                    指定された条件の報告書はありません
                  </div>
                  <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                    作業員または日付の選択を変更するか、下の「時系列作業ログ一覧」からその日の打刻記録を確認してください。
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredReports.map((report) => (
                    <div
                      key={report.id}
                      onClick={() => setActiveReportDetail(report)}
                      className="bg-white rounded-xl border border-slate-200/90 hover:border-blue-500 p-4 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-blue-600" />
                            {report.workerName}
                          </span>
                          <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                            {report.reportDate}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 p-2 bg-slate-50 rounded-lg text-center mb-2.5">
                          <div>
                            <div className="text-[10px] text-slate-500">実働</div>
                            <div className="text-xs font-bold text-slate-800">
                              {formatDurationJP(report.totalWorkMinutes)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">移動</div>
                            <div className="text-xs font-bold text-slate-800">
                              {formatDurationJP(report.transitMinutes)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">拘束計</div>
                            <div className="text-xs font-bold text-blue-700">
                              {formatDurationJP(report.totalMinutes)}
                            </div>
                          </div>
                        </div>

                        <div className="line-clamp-4 text-[11px] font-mono text-slate-200 bg-slate-950 p-2.5 rounded-lg leading-relaxed select-none">
                          {report.reportText}
                        </div>
                      </div>

                      <div className="pt-2.5 mt-2 border-t border-slate-100 flex items-center justify-between text-xs text-blue-600 font-bold group-hover:translate-x-0.5 transition-transform">
                        <span>報告書の内容を確認</span>
                        <ChevronRight className="w-4 h-4" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Also show associated Raw Work Logs Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-bold text-slate-900">
                    時系列作業ログ一覧（指定条件の打刻記録: {filteredLogs.length}件）
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                      <th className="py-2.5 px-4">作業員</th>
                      <th className="py-2.5 px-3">日付</th>
                      <th className="py-2.5 px-3">5桁番号</th>
                      <th className="py-2.5 px-3">時間</th>
                      <th className="py-2.5 px-3">作業時間</th>
                      <th className="py-2.5 px-4">作業内容</th>
                      <th className="py-2.5 px-3">場所 / 工区</th>
                      <th className="py-2.5 px-3 text-center">稼働率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLogs.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-slate-400">
                          該当する作業ログはありません
                        </td>
                      </tr>
                    ) : (
                      filteredLogs.map((log) => {
                        const sStr = toHHMM(log.startTime);
                        const eStr = toHHMM(log.endTime);
                        return (
                          <tr key={log.id} className="hover:bg-blue-50/40 transition-colors">
                            <td className="py-2 px-4 font-bold text-slate-900 whitespace-nowrap">
                              {log.workerName}
                            </td>
                            <td className="py-2 px-3 text-slate-500 font-mono whitespace-nowrap">
                              {log.dateString}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-slate-800">
                              {formatOutputWorkNumber(log)}
                            </td>
                            <td className="py-2 px-3 text-slate-600 font-mono whitespace-nowrap">
                              {sStr}〜{eStr}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700">
                              {log.durationMinutes}分
                            </td>
                            <td className="py-2 px-4 font-semibold text-slate-800">
                              {normalizeStayTaskName(log.taskName, log.memo)}
                              {log.memo && (
                                <span className="text-slate-400 font-normal ml-1.5">
                                  ({normalizeStayMemo(log.memo)})
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-500">
                              {log.location ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMapTarget({
                                      locationName: log.location!,
                                      title: `${log.workerName} (${sStr}〜${eStr})`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-blue-700 hover:underline font-semibold cursor-pointer"
                                  title="タップしてマップで確認"
                                >
                                  <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                                  <span>{log.location}</span>
                                </button>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="py-2 px-3 text-center">
                              {log.motionPercentage !== undefined ? (
                                <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                  {log.motionPercentage}%
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 1.5: CSV出力（日時範囲・全作業者一括） */}
        {activeTab === 'csv' && (
          <AdminCsvExportTab logs={logs} users={users} isAdmin={isAdmin} />
        )}

        {/* Tab 2: 作業員・社員番号管理 (Worker Management & Employee ID Edit) */}
        {activeTab === 'workers' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  作業員・社員番号の登録・変更
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  管理者はここから各作業員の氏名、社員番号（作業員コード）、権限を自由に変更・登録できます。
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenNewWorker}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-xs cursor-pointer active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>作業員を新規登録</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {users.length === 0 ? (
                <div className="col-span-full bg-white rounded-2xl p-10 text-center border border-slate-200 space-y-2">
                  <Users className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-600 font-bold">まだ登録された作業員がいません</p>
                  <p className="text-[11px] text-slate-400">
                    上の「作業員を新規登録」ボタンから作業員を追加するか、配布URLから作業員にアクセスしてもらいましょう。
                  </p>
                </div>
              ) : (
                users.map((worker) => (
                  <div
                    key={worker.id}
                    className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 font-bold flex items-center justify-center text-sm border border-blue-200">
                            {worker.name.slice(0, 1)}
                          </div>
                          <div>
                            <div className="text-sm font-bold text-slate-900">{worker.name}</div>
                            <div className="text-xs text-slate-500 font-mono">
                              社員番号:{' '}
                              <strong className="text-slate-800 font-bold">
                                {worker.workerNumber || '未設定'}
                              </strong>
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            worker.role === 'admin'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {worker.role === 'admin' ? '管理者' : '作業員'}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500 space-y-1 pt-2 border-t border-slate-100">
                        <div className="flex justify-between">
                          <span>メール:</span>
                          <span className="text-slate-700 font-mono text-[11px] truncate max-w-[170px]">
                            {worker.email || '-'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>最終活動:</span>
                          <span className="text-slate-700">
                            {worker.lastActiveAt
                              ? new Date(worker.lastActiveAt).toLocaleString('ja-JP')
                              : '-'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedWorkerId(worker.id);
                          setActiveTab('reports');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>報告書を見る</span>
                      </button>

                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => handleOpenEditWorker(worker)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                          <span>変更</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWorker(worker)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors cursor-pointer"
                          title="作業員を削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">削除</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 3: アプリ配布ガイド & QRコード */}
        {activeTab === 'distribution' && <AdminDistributionTab />}
      </main>

      <AdminWorkerModal
        isOpen={Boolean(editingWorker || isAddingNewWorker)}
        isAddingNewWorker={isAddingNewWorker}
        workerNameInput={workerNameInput}
        setWorkerNameInput={setWorkerNameInput}
        workerNumberInput={workerNumberInput}
        setWorkerNumberInput={setWorkerNumberInput}
        workerEmailInput={workerEmailInput}
        setWorkerEmailInput={setWorkerEmailInput}
        workerRoleInput={workerRoleInput}
        setWorkerRoleInput={setWorkerRoleInput}
        isSavingWorker={isSavingWorker}
        workerSaveSuccess={workerSaveSuccess}
        onClose={() => {
          setEditingWorker(null);
          setIsAddingNewWorker(false);
        }}
        onSubmit={handleSaveWorkerProfile}
      />

      {/* Report Detail Modal */}
      {activeReportDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {activeReportDetail.workerName} さんの報告書
                </h3>
                <p className="text-xs text-slate-500">
                  対象日: {activeReportDetail.reportDate} | 提出日時:{' '}
                  {new Date(activeReportDetail.createdAt).toLocaleString('ja-JP')}
                </p>
              </div>
              <button
                onClick={() => setActiveReportDetail(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 flex-1 overflow-y-auto">
              <div className="grid grid-cols-4 gap-2 p-3 bg-slate-100 rounded-xl text-center">
                <div>
                  <div className="text-[10px] text-slate-500">実働時間</div>
                  <div className="text-xs font-bold text-slate-800">
                    {formatDurationJP(activeReportDetail.totalWorkMinutes)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">移動時間</div>
                  <div className="text-xs font-bold text-slate-800">
                    {formatDurationJP(activeReportDetail.transitMinutes)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">休憩時間</div>
                  <div className="text-xs font-bold text-slate-800">
                    {formatDurationJP(activeReportDetail.breakMinutes)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">総拘束時間</div>
                  <div className="text-xs font-bold text-blue-700">
                    {formatDurationJP(activeReportDetail.totalMinutes)}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  報告書の内容（日報テキスト全文）
                </label>
                <textarea
                  readOnly
                  rows={14}
                  value={activeReportDetail.reportText}
                  className="w-full text-xs p-3.5 bg-slate-950 text-slate-100 rounded-xl font-mono leading-relaxed focus:outline-none border border-slate-800 selection:bg-blue-600 select-all"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <div>
                {copiedText && (
                  <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                    <Check className="w-4 h-4" /> コピー完了
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveReportDetail(null)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  閉じる
                </button>
                <a
                  href={`https://line.me/R/msg/text/?${encodeURIComponent(activeReportDetail.reportText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg cursor-pointer no-underline"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>LINEで転送</span>
                </a>
                <button
                  onClick={() => handleCopyText(activeReportDetail.reportText)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>テキストをコピー</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <LocationMapModal
        isOpen={Boolean(mapTarget)}
        onClose={() => setMapTarget(null)}
        locationName={mapTarget?.locationName}
        title={mapTarget?.title || '位置・マップ確認'}
      />

      <ConfirmDialog {...dialogProps} />
    </div>
  );
};
