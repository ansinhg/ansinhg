import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  QrCode,
  Copy,
  Check,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import { copyToClipboard } from '../../utils/timeFormat';

export const AdminDistributionTab: React.FC = () => {
  const [urlMode, setUrlMode] = useState<'shared' | 'current'>('shared');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const sharedAppUrl =
    'https://ais-pre-653l2ubzqpqmu2dxbjlvxo-185442198885.asia-southeast1.run.app';
  const currentDevUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://ais-dev-653l2ubzqpqmu2dxbjlvxo-185442198885.asia-southeast1.run.app';
  const activeDistributionUrl = urlMode === 'shared' ? sharedAppUrl : currentDevUrl;

  useEffect(() => {
    QRCode.toDataURL(activeDistributionUrl, {
      width: 260,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch((err) => console.error('Failed to generate QR code:', err));
  }, [activeDistributionUrl]);

  const handleCopyUrl = async () => {
    const ok = await copyToClipboard(activeDistributionUrl);
    if (ok) {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 text-amber-900 shadow-xs">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-2 flex-1 text-xs">
            <div className="font-bold text-sm text-amber-950 flex items-center gap-2">
              <span>「見当たりません」と出る場合の解決方法（AI Studioの仕様）</span>
            </div>
            <p className="leading-relaxed text-amber-900">
              共有用URL（
              <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded text-[11px] text-amber-950">
                ais-pre-...
              </code>
              ）は、
              <strong>Google AI Studio画面右上にある青い「Share（共有）」ボタン</strong>
              からプロジェクトを共有設定（公開）するまで、Cloud
              Run上で未デプロイ状態のため「見当たりません（404 Not Found）」と表示されます。
            </p>
            <div className="bg-white/80 rounded-xl p-3 border border-amber-200/80 space-y-1.5">
              <div className="font-bold text-amber-950">【共有URLを有効にする手順】:</div>
              <ol className="list-decimal list-inside space-y-1 pl-1 text-[11px] text-amber-900 font-medium">
                <li>
                  画面右上上部にある青い <strong>「Share」</strong>
                  （または共有）ボタンをクリックします。
                </li>
                <li>
                  共有リンクの設定で <strong>「Anyone with the link」</strong>
                  （リンクを知っている全員に共有）を選択して保存します。
                </li>
                <li>
                  これで共有環境が有効化され、現場の作業員スマホからQRコードを読み取っても「見当たりません」にならず開けるようになります！
                </li>
              </ol>
            </div>
            <div className="text-[11px] text-amber-800">
              💡 <strong>今すぐご自身のスマホでテストしたい場合:</strong>{' '}
              下記の「URL切り替え」で「② 現在のURL（開発・管理者用）」を選択すると、管理者のGoogleアカウントでログイン中の端末から即座に動作確認できます。
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs flex flex-col items-center text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <QrCode className="w-6 h-6" />
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900">スマホ配布用QRコード</h3>
            <p className="text-xs text-slate-500 mt-1">
              カメラで読み取ると、即座に作業打刻アプリが開きます。
            </p>
          </div>

          <div className="w-full bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setUrlMode('shared')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                urlMode === 'shared'
                  ? 'bg-white text-emerald-800 shadow-xs border border-slate-200/60'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ① 共有用URL (Share公開用)
            </button>
            <button
              type="button"
              onClick={() => setUrlMode('current')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                urlMode === 'current'
                  ? 'bg-white text-blue-800 shadow-xs border border-slate-200/60'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ② 現在のURL (即時確認用)
            </button>
          </div>

          <div className="p-3 bg-white border-2 border-slate-900/10 rounded-2xl shadow-inner">
            {qrCodeDataUrl ? (
              <img src={qrCodeDataUrl} alt="配布用QRコード" className="w-56 h-56 rounded-lg" />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center text-slate-400 text-xs">
                QRコード生成中...
              </div>
            )}
          </div>

          <div className="w-full space-y-2">
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 break-all select-all text-left">
              <div className="text-[10px] text-slate-400 font-sans font-bold mb-0.5">
                {urlMode === 'shared' ? '共有用公開アドレス:' : '現在の動作環境アドレス:'}
              </div>
              {activeDistributionUrl}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleCopyUrl}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer active:scale-98"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>コピー完了!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>URLをコピー</span>
                  </>
                )}
              </button>

              <a
                href={activeDistributionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer active:scale-98 no-underline"
              >
                <ExternalLink className="w-4 h-4" />
                <span>別タブで開く</span>
              </a>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-blue-600" />
              作業員スマホへのアプリ追加・配布手順（Web版 / ネイティブ版併用）
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Web版（PWA）としてブラウザ／ホーム画面から即利用できるほか、画面ロック中も移動モードを連続記録するAndroid／iOSネイティブアプリ版と同一アカウント・リアルタイム同期で併用できます。
            </p>
          </div>

          <div className="space-y-3">
            <div className="p-3.5 bg-blue-50/60 rounded-xl border border-blue-200/80 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                  0
                </span>
                <span>管理者がAI Studioで「Share」ボタンを押して公開</span>
              </div>
              <p className="text-xs text-blue-900 leading-relaxed pl-7">
                画面右上の「Share」ボタンより共有設定を行うことで、共有URL（ais-pre-...）が外部スマホへ正式に公開されます。
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                  1
                </span>
                <span>URLの共有またはQRコード読み取り</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed pl-7">
                上記の配布URLを作業員へLINE・社内チャットで送るか、現場でQRコードを読み取ってもらいます。
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                  2
                </span>
                <span>「ホーム画面に追加」してアイコン化</span>
              </div>
              <div className="pl-7 space-y-2 text-xs text-slate-600">
                <div>
                  <strong className="text-slate-800">【iPhone (Safari) の場合】:</strong>
                  <p className="text-[11px] text-slate-500">
                    画面下部中央の「共有アイコン（四角から上矢印）」をタップ ➔ 「
                    <strong>ホーム画面に追加</strong>」を選択。
                  </p>
                </div>
                <div>
                  <strong className="text-slate-800">【Android (Chrome) の場合】:</strong>
                  <p className="text-[11px] text-slate-500">
                    画面右上「︙（メニュー）」をタップ ➔ 「<strong>ホーム画面に追加</strong>
                    」または「<strong>アプリをインストール</strong>」を選択。
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                  3
                </span>
                <span>作業員名・社員番号の入力</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed pl-7">
                作業員がアプリを開いて自分の氏名（社員番号）を入力・打刻すると、作業ログと日報がクラウドへ自動送信され、管理者が当ダッシュボードで即座に閲覧できます。
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
