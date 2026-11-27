import React from 'react';
import { Compass, MapPin } from 'lucide-react';
import { ActiveTask, TimeLog } from '../../types';
import {
  formatTimeShort,
  formatWorkNumber5,
  isAutoMovingLog,
  normalizeStayTaskName,
} from '../../utils/timeFormat';
import { GpsCoords, MovingMonitorStatus, MOVING_DEST_OPTIONS, GpsSource } from '../../utils/gpsTracker';

interface MovingModePanelProps {
  gpsMonitor: {
    status: MovingMonitorStatus;
    error: string | null;
    anchorCoords: GpsCoords | null;
    currentCoords: GpsCoords | null;
    distanceFromAnchor: number;
    movementStartTime: number | null;
    lastUpdatedAt: number | null;
    sourceLabel: GpsSource | null;
    wakeLockActive?: boolean;
    isNativeBackgroundActive?: boolean;
    nativePermissionDenied?: boolean;
    runtimePlatform?: 'android' | 'ios' | 'web';
    openNativeSettings?: () => Promise<boolean>;
    refreshNow?: () => void;
  };
  movingThresholdMeters: number;
  movingDwellMinutes: number;
  movingDestKey: string;
  bannerToast?: string | null;
  onChangeThresholdMeters: (m: number) => void;
  onChangeDwellMinutes: (m: number) => void;
  onChangeDestKey: (key: string) => void;
  onlyMovingModeLogs: boolean;
  onChangeOnlyMovingModeLogs: (checked: boolean) => void;
  movingAutoLogs: TimeLog[];
  displayedTodayLogs: TimeLog[];
  activeTask: ActiveTask;
  onOpenMapModal: (target: {
    locationName?: string;
    coordinates?: GpsCoords | null;
    title?: string;
  }) => void;
}

export const MovingModePanel: React.FC<MovingModePanelProps> = ({
  gpsMonitor,
  movingThresholdMeters,
  movingDwellMinutes,
  movingDestKey,
  bannerToast,
  onChangeThresholdMeters,
  onChangeDwellMinutes,
  onChangeDestKey,
  onlyMovingModeLogs,
  onChangeOnlyMovingModeLogs,
  movingAutoLogs,
  displayedTodayLogs,
  activeTask,
  onOpenMapModal,
}) => {
  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
        gpsMonitor.status === 'moving'
          ? 'bg-violet-50/90 border-violet-300'
          : 'bg-sky-50/70 border-sky-200'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <Compass
            className={`w-4 h-4 shrink-0 ${
              gpsMonitor.status === 'moving'
                ? 'text-violet-600 animate-spin-slow'
                : 'text-sky-600'
            }`}
          />
          <span className="text-xs font-bold text-slate-800">移動モード</span>
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
              gpsMonitor.status === 'moving'
                ? 'bg-violet-100 text-violet-800 border-violet-300'
                : gpsMonitor.status === 'anchored'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {gpsMonitor.status === 'waiting_anchor' && '現在地を測位中...'}
            {gpsMonitor.status === 'anchored' &&
              `待機中（移動 ${Math.round(gpsMonitor.distanceFromAnchor)}m）`}
            {gpsMonitor.status === 'moving' &&
              `移動記録中（${gpsMonitor.movementStartTime ? formatTimeShort(gpsMonitor.movementStartTime) : ''}〜）`}
          </span>
          {gpsMonitor.isNativeBackgroundActive && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
              バックグラウンド常時測位稼働中
            </span>
          )}
          {gpsMonitor.wakeLockActive && !gpsMonitor.isNativeBackgroundActive && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
              画面スリープ抑止中
            </span>
          )}
        </div>
        {gpsMonitor.refreshNow && !gpsMonitor.currentCoords && (
          <button
            type="button"
            onClick={() => gpsMonitor.refreshNow?.()}
            className="px-2 py-0.5 text-[10px] font-bold text-sky-700 bg-white hover:bg-sky-100 border border-sky-300 rounded cursor-pointer"
          >
            再測位
          </button>
        )}
      </div>

      {gpsMonitor.isNativeBackgroundActive ? (
        <div className="mt-2 px-2.5 py-1.5 bg-emerald-50/90 border border-emerald-200 rounded text-[10px] text-emerald-900 leading-relaxed">
          ネイティブ背景測位サービスで監視中です。画面ロック中や他アプリ切替中も移動・到着を自動記録し、Web版ともリアルタイム同期します。
        </div>
      ) : (
        <div className="mt-2 px-2.5 py-1.5 bg-amber-50/85 border border-amber-200/90 rounded text-[10px] text-amber-900 leading-relaxed">
          Web版で動作中：画面表示中は自動スリープ抑止で連続測位し、バックグラウンドからの画面復帰時にも移動区間を補完します。画面ロック中の連続追跡は同アカウント同期のネイティブアプリ版（メニュー「ネイティブアプリ連携・併用」）と併用できます。
        </div>
      )}

      <div className="mt-2.5 pt-2 border-t border-slate-200/80 space-y-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
            <span>移動検知:</span>
            <select
              value={movingThresholdMeters}
              onChange={(e) => onChangeThresholdMeters(Number(e.target.value))}
              className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[11px] font-bold text-slate-800 cursor-pointer"
            >
              <option value={100}>100m以上</option>
              <option value={500}>500m以上</option>
              <option value={1000}>1km以上</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
            <span>到着判定:</span>
            <select
              value={movingDwellMinutes}
              onChange={(e) => onChangeDwellMinutes(Number(e.target.value))}
              className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[11px] font-bold text-slate-800 cursor-pointer"
            >
              <option value={2}>停止2分</option>
              <option value={5}>停止5分</option>
              <option value={10}>停止10分</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
            <span>到着後の業務:</span>
            <select
              value={movingDestKey}
              onChange={(e) => onChangeDestKey(e.target.value)}
              className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[11px] font-bold text-slate-800 cursor-pointer"
            >
              {MOVING_DEST_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {gpsMonitor.error && (
          <div className="px-2.5 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 rounded font-medium flex items-center justify-between gap-2 flex-wrap">
            <span>{gpsMonitor.error}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {gpsMonitor.nativePermissionDenied && gpsMonitor.openNativeSettings && (
                <button
                  type="button"
                  onClick={() => void gpsMonitor.openNativeSettings?.()}
                  className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold cursor-pointer"
                >
                  端末設定を開く
                </button>
              )}
              {gpsMonitor.refreshNow && (
                <button
                  type="button"
                  onClick={() => gpsMonitor.refreshNow?.()}
                  className="px-2 py-0.5 bg-white hover:bg-rose-100 border border-rose-300 text-rose-800 rounded text-[10px] font-bold cursor-pointer"
                >
                  再試行
                </button>
              )}
              {typeof window !== 'undefined' &&
                (() => {
                  try {
                    return window.self !== window.top;
                  } catch {
                    return true;
                  }
                })() && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-0.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-bold"
                  >
                    別タブで開く
                  </a>
                )}
            </div>
          </div>
        )}

        {bannerToast && (
          <div className="text-sky-800 bg-sky-100/70 border border-sky-200 rounded px-2.5 py-1 font-bold">
            {bannerToast}
          </div>
        )}
      </div>

      <div className="mt-2.5 pt-2 border-t border-slate-200/80 text-[11px]">
        <div className="bg-white/85 rounded-lg border border-slate-200/90 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] font-bold text-slate-600">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-800">
              <input
                type="checkbox"
                checked={onlyMovingModeLogs}
                onChange={(e) => onChangeOnlyMovingModeLogs(e.target.checked)}
                className="w-3.5 h-3.5 accent-sky-600 rounded cursor-pointer"
              />
              <span>GPS自動検知「移動モード」の打刻記録（本日分）のみ表示</span>
            </label>
            <span className="font-mono text-slate-500">
              {onlyMovingModeLogs
                ? `移動モード ${movingAutoLogs.length}件`
                : `時系列全件 ${displayedTodayLogs.length}件（移動モード ${movingAutoLogs.length}件）`}
            </span>
          </div>

          {displayedTodayLogs.length > 0 ? (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {displayedTodayLogs.map((l) => {
                const isAuto = isAutoMovingLog(l);
                const displayName = normalizeStayTaskName(l.taskName, l.memo);
                return (
                  <div
                    key={l.id}
                    className={`flex items-center justify-between gap-2 text-[11px] rounded px-2 py-1 border ${
                      isAuto
                        ? 'bg-sky-50/70 border-sky-200 text-slate-800'
                        : 'bg-slate-50 border-slate-200/80 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="font-mono text-slate-500 shrink-0">
                        {formatTimeShort(l.startTime)}〜{formatTimeShort(l.endTime)}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded border shrink-0 ${
                          isAuto
                            ? 'bg-sky-100 text-sky-800 border-sky-300'
                            : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        {isAuto ? '移動モード' : '通常打刻'}
                      </span>
                      <span className="font-bold text-slate-900">{displayName}</span>
                      {l.workNumber && (
                        <span className="font-mono text-[10px] text-emerald-700">
                          [No.{formatWorkNumber5(l.workNumber)}]
                        </span>
                      )}
                      {l.location && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenMapModal({
                              locationName: l.location,
                              coordinates: l.coordinates,
                              title: `${displayName} の位置確認`,
                            })
                          }
                          className="inline-flex items-center gap-0.5 text-blue-600 hover:underline truncate max-w-[180px] cursor-pointer text-left"
                          title="タップしてマップで確認"
                        >
                          <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                          <span className="truncate">{l.location.replace(/^📍/, '')}</span>
                        </button>
                      )}
                    </div>
                    <span className="font-mono font-bold text-slate-600 shrink-0">
                      {l.durationMinutes}分
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            !activeTask.tags?.includes('gps-auto-moving') && (
              <div className="text-[11px] text-slate-500 py-0.5">記録はありません</div>
            )
          )}

          {(!onlyMovingModeLogs || activeTask.tags?.includes('gps-auto-moving')) &&
            !activeTask.taskName.includes('選択中') &&
            !activeTask.taskName.includes('退勤') && (
              <div className="flex items-center justify-between gap-2 text-[11px] bg-violet-50 border border-violet-200 text-violet-900 rounded px-2 py-1">
                <span className="font-bold truncate flex items-center gap-1.5">
                  <span className="font-mono">{formatTimeShort(activeTask.startTime)}〜</span>
                  <span className="text-[10px] px-1.5 py-0.2 bg-violet-200 text-violet-900 rounded">
                    {activeTask.tags?.includes('gps-auto-moving') ? '移動モード' : '通常打刻'}
                  </span>
                  <span>{normalizeStayTaskName(activeTask.taskName, activeTask.memo)}</span>
                  {activeTask.location && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenMapModal({
                          locationName: activeTask.location,
                          coordinates: activeTask.coordinates,
                          title: '現在実行中の作業場所（マップ確認）',
                        })
                      }
                      className="inline-flex items-center gap-0.5 text-blue-700 hover:underline cursor-pointer"
                      title="タップしてマップで確認"
                    >
                      <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                      <span>{activeTask.location.replace(/^📍/, '')}</span>
                    </button>
                  )}
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.2 bg-violet-200 text-violet-900 rounded shrink-0">
                  計測中
                </span>
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
