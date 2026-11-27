import React, { useEffect, useState } from 'react';
import { X, MapPin, Navigation, Edit2, ZoomIn, ZoomOut, Loader2, RefreshCw } from 'lucide-react';
import {
  GpsCoords,
  isValidCoords,
  acquireCurrentCoords,
  reverseGeocodeLocation,
  forwardGeocodeLocation,
} from '../utils/gpsTracker';

interface LocationMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  locationName?: string;
  coordinates?: GpsCoords | null;
  title?: string;
  onEditLocation?: () => void;
  onUpdateCoords?: (locationName: string, coords: GpsCoords) => void;
}

export const LocationMapModal: React.FC<LocationMapModalProps> = ({
  isOpen,
  onClose,
  locationName,
  coordinates,
  title = '位置・マップ確認',
  onEditLocation,
  onUpdateCoords,
}) => {
  const [zoomSpan, setZoomSpan] = useState<number>(0.004); // ~400m bbox half-span
  const [resolvedCoords, setResolvedCoords] = useState<GpsCoords | null>(
    isValidCoords(coordinates) ? coordinates : null
  );
  const [resolvedAddress, setResolvedAddress] = useState<string>(locationName || '');
  const [isLoadingCoords, setIsLoadingCoords] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFetchFreshGps = async () => {
    setIsLoadingCoords(true);
    setErrorMsg(null);
    try {
      const res = await acquireCurrentCoords({
        preferHighAccuracy: true,
        allowCachedFallback: false,
        allowIpFallback: false,
      });
      if (!res.coords) {
        setErrorMsg(res.errorMessage || '現在地を取得できませんでした。');
        return;
      }
      setResolvedCoords(res.coords);
      const addr = await reverseGeocodeLocation(res.coords.latitude, res.coords.longitude);
      const finalName = addr !== '不明' ? addr : (locationName || '現在地');
      setResolvedAddress(finalName);
      if (onUpdateCoords) {
        onUpdateCoords(finalName, res.coords);
      }
    } finally {
      setIsLoadingCoords(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setZoomSpan(0.004);
    setResolvedAddress(locationName || '');

    if (isValidCoords(coordinates)) {
      setResolvedCoords(coordinates);
      // Resolve readable street address if name is generic or missing
      if (!locationName || locationName === '不明' || locationName === '移動中' || locationName === '現在地取得中...') {
        reverseGeocodeLocation(coordinates.latitude, coordinates.longitude).then((addr) => {
          if (addr && addr !== '不明') {
            setResolvedAddress(addr);
            if (onUpdateCoords) {
              onUpdateCoords(addr, coordinates);
            }
          }
        });
      }
      return;
    }

    setResolvedCoords(null);
    const shouldAutoFetchGps =
      !!onUpdateCoords &&
      (!locationName ||
        locationName === '不明' ||
        locationName === '移動中' ||
        locationName === '現在地取得中...' ||
        locationName === '現在地確認中...' ||
        title.includes('現在地'));

    if (shouldAutoFetchGps) {
      void handleFetchFreshGps();
      return;
    }

    if (locationName && locationName !== '不明' && locationName !== '移動中') {
      setIsLoadingCoords(true);
      forwardGeocodeLocation(locationName)
        .then((coords) => {
          if (coords) {
            setResolvedCoords(coords);
          } else {
            setErrorMsg('住所・場所名からマップ座標を特定できませんでした。「現在地を再測位」でGPS座標を取得できます。');
          }
        })
        .finally(() => setIsLoadingCoords(false));
    }
  }, [isOpen, coordinates, locationName]);

  if (!isOpen) return null;

  const embedUrl = resolvedCoords
    ? (() => {
        const lat = resolvedCoords.latitude;
        const lon = resolvedCoords.longitude;
        const minLon = (lon - zoomSpan * 1.35).toFixed(6);
        const minLat = (lat - zoomSpan).toFixed(6);
        const maxLon = (lon + zoomSpan * 1.35).toFixed(6);
        const maxLat = (lat + zoomSpan).toFixed(6);
        return `https://www.openstreetmap.org/export/embed.html?bbox=${minLon}%2C${minLat}%2C${maxLon}%2C${maxLat}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lon.toFixed(6)}`;
      })()
    : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPin className="w-5 h-5 text-rose-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">{title}</h3>
              <p className="text-xs text-slate-300 truncate">
                {resolvedAddress || locationName || '未設定の場所'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto">
          {/* Metadata strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
            <div className="space-y-0.5">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>{resolvedAddress || locationName || '場所未設定'}</span>
              </div>
              {resolvedCoords ? (
                <div className="text-[11px] font-mono text-slate-500">
                  緯度: {resolvedCoords.latitude.toFixed(6)} / 経度: {resolvedCoords.longitude.toFixed(6)}
                  {resolvedCoords.accuracy !== undefined && (
                    <span className="ml-2 text-slate-600 font-semibold">
                      (誤差約 {Math.round(resolvedCoords.accuracy)}m)
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-amber-700 font-medium">
                  GPS座標が未記録です
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {resolvedCoords && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoomSpan((z) => Math.max(0.0008, z / 1.7))}
                    className="p-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                    title="拡大"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomSpan((z) => Math.min(0.15, z * 1.7))}
                    className="p-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                    title="縮小"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {/* Map Viewport */}
          <div className="relative w-full h-72 sm:h-80 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
            {isLoadingCoords ? (
              <div className="flex flex-col items-center gap-2 text-slate-500 text-xs font-medium">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                <span>位置座標を確認中...</span>
              </div>
            ) : embedUrl ? (
              <iframe
                title="位置確認マップ"
                src={embedUrl}
                className="w-full h-full border-0"
                loading="lazy"
              />
            ) : (
              <div className="text-center px-6 space-y-2">
                <MapPin className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-600 font-medium">
                  この記録には表示できる地図座標がありません。
                </p>
                {onUpdateCoords && (
                  <button
                    type="button"
                    onClick={handleFetchFreshGps}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>現在地GPSを取得して表示</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {onUpdateCoords && (
              <button
                type="button"
                onClick={handleFetchFreshGps}
                disabled={isLoadingCoords}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCoords ? 'animate-spin' : ''}`} />
                <span>現在地を再測位</span>
              </button>
            )}
            {onEditLocation && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditLocation();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>場所名を変更・編集</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer ml-auto"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
