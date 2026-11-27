import React from 'react';
import { X, Smartphone, Globe, RefreshCw, ShieldCheck, CheckCircle2, Terminal } from 'lucide-react';
import { isNativeAppPlatform, getRuntimePlatform } from '../utils/nativeBackgroundGps';

interface NativeAppGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NativeAppGuideModal: React.FC<NativeAppGuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const isNative = isNativeAppPlatform();
  const platform = getRuntimePlatform();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">ネイティブアプリ × Web版 併用ガイド</h3>
              <p className="text-[11px] text-slate-300">
                現在の動作環境:{' '}
                {isNative
                  ? platform === 'android'
                    ? 'Android ネイティブアプリ'
                    : 'iOS ネイティブアプリ'
                  : 'Webブラウザ / PWA'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5">
            <div className="font-bold text-emerald-950 flex items-center gap-1.5">
              <RefreshCw className="w-4 h-4 text-emerald-600" />
              <span>Web版とネイティブアプリはリアルタイム同期で併用可能</span>
            </div>
            <p className="text-emerald-900">
              両方で同じ作業者名（またはGoogleアカウント）を選択すると、移動中のネイティブアプリで自動記録した移動(10015)・現地滞在作業(10011)ログがそのままリアルタイムにPC/タブレットのWeb版へ反映され、日報確認・修正を併用できます。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-600" />
                <span>現場スマホ（ネイティブアプリ）</span>
              </div>
              <ul className="space-y-1 text-[11px] text-slate-600">
                <li className="flex items-start gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Androidフォアグラウンドサービス / iOSバックグラウンド測位で画面ロック中も連続記録</span>
                </li>
                <li className="flex items-start gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>ナビ・電話など他アプリ起動中も移動・到着を自動判定してクラウド送信</span>
                </li>
              </ul>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-blue-600" />
                <span>Webブラウザ / PC（Web版）</span>
              </div>
              <ul className="space-y-1 text-[11px] text-slate-600">
                <li className="flex items-start gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <span>インストール不要で事務所PC・タブレットから即アクセス</span>
                </li>
                <li className="flex items-start gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <span>アプリで記録された本日の打刻ログをリアルタイム閲覧・日報修正・CSV出力</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="p-3.5 bg-slate-900 text-slate-100 rounded-xl space-y-2">
            <div className="font-bold text-white flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-sky-400" />
              <span>Android (APK) / iOS ネイティブビルド手順</span>
            </div>
            <p className="text-[11px] text-slate-300">
              本プロジェクトには <code className="text-sky-300 font-mono">android/</code>・
              <code className="text-sky-300 font-mono">ios/</code> ネイティブプロジェクトと権限設定（常に位置情報を許可・バックグラウンドサービス）を組み込み済みです。
            </p>
            <div className="bg-black/40 rounded-lg p-2.5 font-mono text-[11px] text-emerald-300 space-y-1 overflow-x-auto">
              <div>npm run cap:sync</div>
              <div># Android Studioで開いてAPK出力:</div>
              <div>npm run android:open</div>
              <div># Xcodeで開いてiOS実機ビルド (Mac):</div>
              <div>npm run ios:open</div>
            </div>
            <p className="text-[11px] text-slate-400">
              ※GitHub連携時は <code className="text-slate-200 font-mono">.github/workflows/build-android-apk.yml</code> により自動でデバッグAPKが生成されます。インストール後は初回起動時に端末の位置情報権限を「常に許可」に設定してください。
            </p>
          </div>

          <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-start gap-2 text-[11px] text-blue-900">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <span>
              同一作業者でのクラウド共有には、画面上部の作業者名ボタン（またはGoogleログイン）からWeb版とアプリ版で同じ作業者を選択してください。
            </span>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
