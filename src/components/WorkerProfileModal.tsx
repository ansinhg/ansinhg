import React, { useState, useEffect } from 'react';
import { X, User, Check, LogIn, LogOut, ShieldCheck, Users, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useAuth, UserProfile } from '../contexts/AuthContext';

interface WorkerProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAdmin?: () => void;
}

export const WorkerProfileModal: React.FC<WorkerProfileModalProps> = ({
  isOpen,
  onClose,
  onOpenAdmin,
}) => {
  const {
    user,
    userProfile,
    signInWithGoogle,
    signOutUser,
    updateWorkerProfile,
    selectRegisteredWorker,
    registeredWorkers,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<'select' | 'edit'>('select');
  const [name, setName] = useState(userProfile.name || '');
  const [workerNumber, setWorkerNumber] = useState(userProfile.workerNumber || '');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(userProfile.name || '');
      setWorkerNumber(userProfile.workerNumber || '');
      if (registeredWorkers.length === 0 || !userProfile.name) {
        setActiveTab('edit');
      }
    }
  }, [isOpen, userProfile, registeredWorkers.length]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await updateWorkerProfile(name.trim(), workerNumber.trim());
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 700);
  };

  const handleSelectWorker = async (worker: UserProfile) => {
    await selectRegisteredWorker(worker);
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-linear-to-r from-slate-900 via-blue-950 to-slate-900 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/90 text-white flex items-center justify-center shadow-md border border-white/20">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">作業者アカウント設定</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  Google不要・自動引継
                </span>
              </div>
              <p className="text-xs text-blue-200/80">打刻・日報提出時の作業者名と社員番号</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Current Active Worker Card */}
          <div className="p-4 bg-linear-to-br from-blue-50/70 to-indigo-50/50 rounded-2xl border border-blue-200/80 shadow-2xs space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                現在使用中のアカウント (自動保持)
              </span>
              <span className="text-[10px] font-mono text-blue-700 bg-blue-100 px-2 py-0.5 rounded font-semibold">
                次回起動時も自動反映
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white font-black flex items-center justify-center text-lg shadow-sm">
                  {userProfile.name ? userProfile.name.slice(0, 1) : <User className="w-6 h-6" />}
                </div>
                <div>
                  <div className="text-lg font-black text-slate-900 tracking-tight">
                    {userProfile.name || '名前未設定'}
                  </div>
                  <div className="text-xs font-mono font-bold text-blue-900">
                    {userProfile.workerNumber ? `社員番号: No.${userProfile.workerNumber}` : '社員番号: 未設定'}
                  </div>
                </div>
              </div>

              {saved && (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-3 py-1 rounded-lg border border-emerald-300 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  保存・切替完了
                </span>
              )}
            </div>
          </div>

          {/* Mode Switch Tabs */}
          <div className="flex items-center p-1 bg-slate-100 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('select')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'select'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>登録済みの作業者から選ぶ ({registeredWorkers.length}名)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'edit'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5 text-indigo-600" />
              <span>名前・番号を直接入力・変更</span>
            </button>
          </div>

          {/* Tab 1: Registered Worker Picker */}
          {activeTab === 'select' && (
            <div className="space-y-3">
              <div className="text-xs font-bold text-slate-600 flex items-center justify-between">
                <span>管理者が登録した作業員一覧</span>
                <span className="text-[11px] text-slate-400 font-normal">タップして直ちに切り替え</span>
              </div>

              {registeredWorkers.length === 0 ? (
                <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-2">
                  <p className="text-xs text-slate-600 font-bold">登録済み作業員はまだいません</p>
                  <p className="text-[11px] text-slate-500">
                    「名前・番号を直接入力」タブからあなたのお名前・社員番号を登録するか、管理者に登録してもらってください。
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('edit')}
                    className="mt-2 px-3 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 cursor-pointer"
                  >
                    直接入力画面へ切り替える
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto pr-1">
                  {registeredWorkers.map((worker) => {
                    const isSelected = worker.id === userProfile.id || (worker.name === userProfile.name && worker.workerNumber === userProfile.workerNumber);
                    return (
                      <button
                        key={worker.id}
                        type="button"
                        onClick={() => handleSelectWorker(worker)}
                        className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/80 border-blue-400 shadow-2xs ring-2 ring-blue-500/20'
                            : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl font-bold flex items-center justify-center text-xs ${
                              isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {worker.name.slice(0, 1)}
                          </div>
                          <div>
                            <div className="text-sm font-bold text-slate-900">{worker.name}</div>
                            <div className="text-xs font-mono font-semibold text-slate-500">
                              社員番号: No.{worker.workerNumber || '00001'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isSelected ? (
                            <span className="text-xs font-bold text-blue-700 bg-blue-100 px-2.5 py-1 rounded-lg flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" />
                              選択中
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-slate-600 group-hover:text-slate-900 flex items-center gap-1">
                              <span>切替</span>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Direct Name & Number Form */}
          {activeTab === 'edit' && (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  作業者氏名 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例: 佐藤 太郎"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  社員番号 / 作業員コード (5桁数字等)
                </label>
                <input
                  type="text"
                  value={workerNumber}
                  onChange={(e) => setWorkerNumber(e.target.value)}
                  placeholder="例: 00012"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 leading-relaxed">
                💡 Googleアカウントは不要です。ここで登録した氏名・社員番号はこの端末に自動保存され、次回起動時も自動的に引き継がれて打刻・日報に反映されます。
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-xs cursor-pointer active:scale-95"
                >
                  {saved ? (
                    <>
                      <Check className="w-4 h-4" />
                      保存完了
                    </>
                  ) : (
                    'この情報で利用する'
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Optional Google Login / Admin section */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
              <span>Googleアカウント連携（登録情報の直接引き継ぎ）</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Googleアカウントでログインすると、登録された氏名・社員番号を端末キャッシュを使わずに直接引き継いで使用できます。
            </p>

            {user ? (
              <div className="flex items-center justify-between p-3 bg-blue-50/60 border border-blue-200 rounded-xl">
                <div className="text-xs truncate">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-900">{user.displayName || user.email}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">
                      直接引き継ぎ中
                    </span>
                  </div>
                  <div className="text-slate-500 text-[11px] font-mono truncate">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-white rounded-lg transition-colors cursor-pointer border border-slate-200"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  ログアウト
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-50 hover:bg-blue-100 text-blue-900 text-xs font-bold rounded-xl transition-all cursor-pointer border border-blue-200 shadow-2xs"
              >
                <LogIn className="w-4 h-4 text-blue-600" />
                <span>Googleアカウントでログインして登録情報を引き継ぐ</span>
              </button>
            )}

            {onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <span>管理者ページを開く（日報一覧・社員番号管理）</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
