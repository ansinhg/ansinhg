import React, { useState, useRef, useEffect } from 'react';
import {
  Clock,
  Plus,
  BarChart3,
  ListFilter,
  Sliders,
  MapPin,
  CalendarDays,
  ShieldCheck,
  User,
  Menu,
  ChevronDown,
  Check,
  FileEdit,
  Smartphone,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type AppTab = 'tracker' | 'daily' | 'report-editor' | 'breakdown' | 'logs' | 'locations';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  onOpenManualEntry: () => void;
  onOpenSettings: () => void;
  todayCount: number;
  onOpenAdmin?: () => void;
  onOpenWorkerProfile?: () => void;
  onOpenNativeGuide?: () => void;
  workerDisplayName?: string;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  onOpenManualEntry,
  onOpenSettings,
  todayCount,
  onOpenAdmin,
  onOpenWorkerProfile,
  onOpenNativeGuide,
  workerDisplayName,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };

    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  const navItems: {
    id: AppTab;
    fullLabel: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    description: string;
    badge?: number;
  }[] = [
    {
      id: 'tracker',
      fullLabel: '打刻・作業選択',
      shortLabel: '打刻',
      icon: Clock,
      description: '現在のタスク計測・連続打刻',
    },
    {
      id: 'report-editor',
      fullLabel: '日報出力・訂正',
      shortLabel: '日報訂正',
      icon: FileEdit,
      description: '時系列の時間・場所・5桁番号・メモ修正と日報出力',
    },
    {
      id: 'daily',
      fullLabel: '日別詳細・編集',
      shortLabel: '日別詳細',
      icon: CalendarDays,
      description: '日別のタイムライン確認と修正',
    },
    {
      id: 'breakdown',
      fullLabel: '集計・各分野の内訳',
      shortLabel: '集計・内訳',
      icon: BarChart3,
      description: '分野別・5桁番号別の集計',
    },
    {
      id: 'logs',
      fullLabel: '作業履歴',
      shortLabel: '履歴',
      icon: ListFilter,
      description: '全作業ログの一覧・検索',
      badge: todayCount,
    },
    {
      id: 'locations',
      fullLabel: '場所一覧・編集',
      shortLabel: '場所一覧',
      icon: MapPin,
      description: '作業現場・工区・オフィスの登録',
    },
  ];

  const currentItem = navItems.find((item) => item.id === activeTab) || navItems[0];
  const CurrentIcon = currentItem.icon;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 h-14 sm:h-16">
          {/* Left Zone: Navigation Dropdown Menu (メニューアイコンによるプルダウン) */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              className={`flex items-center gap-2 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer shadow-2xs border ${
                isMenuOpen
                  ? 'bg-blue-50 text-blue-800 border-blue-300 ring-2 ring-blue-500/20'
                  : 'bg-slate-100 hover:bg-slate-200/90 text-slate-800 border-slate-300'
              }`}
              aria-expanded={isMenuOpen}
              aria-haspopup="true"
              aria-label="メニューを開く"
            >
              <Menu className="w-4 h-4 text-slate-700 shrink-0" />
              <div className="flex items-center gap-1.5">
                <CurrentIcon className="w-4 h-4 text-blue-600 shrink-0" />
                {/* ヘッダー上は重ならないように省略表示（大画面ではフル、小画面では省略） */}
                <span className="hidden md:inline whitespace-nowrap">{currentItem.fullLabel}</span>
                <span className="md:hidden whitespace-nowrap">{currentItem.shortLabel}</span>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 shrink-0 ${
                  isMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Dropdown Card */}
            {isMenuOpen && (
              <div className="absolute left-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3.5 py-1.5 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center justify-between border-b border-slate-100">
                  <span>画面切り替え</span>
                  <span className="text-[10px] font-normal text-slate-400">全6画面</span>
                </div>

                <div className="py-1 space-y-0.5">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setIsMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                          isActive
                            ? 'bg-blue-50 text-blue-800 font-extrabold'
                            : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 text-left">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-blue-600 text-white shadow-2xs'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            {/* オープンしたら今まで通りのフル名称 */}
                            <div className="text-xs font-bold text-slate-900">{item.fullLabel}</div>
                            <div className="text-[10px] text-slate-400 font-normal">
                              {item.description}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 pl-2">
                          {item.badge !== undefined && item.badge > 0 && (
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700">
                              {item.badge}
                            </span>
                          )}
                          {isActive && <Check className="w-4 h-4 text-blue-600 stroke-[2.5]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* 分野・作業プリセットの管理設定 (メニュー内に移動) */}
                <div className="pt-1 mt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Sliders className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs text-slate-900 font-bold">分野・作業プリセット設定</div>
                        <div className="text-[10px] text-slate-400 font-normal">
                          作業名・カテゴリ・基準時間の管理
                        </div>
                      </div>
                    </div>
                  </button>
                  {onOpenNativeGuide && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onOpenNativeGuide();
                      }}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                          <Smartphone className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs text-slate-900 font-bold">ネイティブアプリ連携・併用</div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            Android / iOS バックグラウンド測位・Web同期
                          </div>
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Zone: PWA Install, Worker Profile, Admin & Manual Entry */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {/* Worker Profile Button - Always visible on all screens */}
            {onOpenWorkerProfile && (
              <button
                type="button"
                onClick={onOpenWorkerProfile}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer shrink-0"
                title="作業員名の設定・社員番号"
              >
                <User className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="max-w-[75px] sm:max-w-[120px] truncate font-bold text-slate-800">
                  {workerDisplayName || '名前を設定'}
                </span>
              </button>
            )}

            {/* Admin Dashboard Button */}
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 transition-all shadow-2xs active:scale-95 cursor-pointer shrink-0"
                title="管理者ページ（全員の報告・日報一覧・アプリ配布）"
              >
                <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="hidden sm:inline">管理者</span>
              </button>
            )}

            <button
              onClick={onOpenManualEntry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>手動記録</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
