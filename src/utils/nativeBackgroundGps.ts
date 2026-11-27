import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  BackgroundGeolocationPlugin,
  Location as NativeBgLocation,
  CallbackError,
} from '@capacitor-community/background-geolocation';
import type { GpsCoords } from './gpsTracker';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

export type RuntimePlatform = 'android' | 'ios' | 'web';

export function isNativeAppPlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getRuntimePlatform(): RuntimePlatform {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'android' || p === 'ios') return p;
    return 'web';
  } catch {
    return 'web';
  }
}

export async function openNativeLocationSettings(): Promise<boolean> {
  if (!isNativeAppPlatform()) return false;
  try {
    await BackgroundGeolocation.openSettings();
    return true;
  } catch {
    return false;
  }
}

export interface NativeWatcherHandle {
  stop: () => Promise<void>;
}

/**
 * Starts OS-level persistent background location tracking via Android Foreground Service
 * and iOS CLLocationManager (allowsBackgroundLocationUpdates).
 * Continues firing callbacks even when screen is locked or switched to other apps.
 */
export async function startNativeBackgroundWatcher(callbacks: {
  onLocation: (coords: GpsCoords, producedAtMs: number) => void;
  onError: (message: string, code?: string) => void;
}): Promise<NativeWatcherHandle> {
  if (!isNativeAppPlatform()) {
    return { stop: async () => {} };
  }

  let watcherId: string | null = null;
  let stopped = false;

  try {
    watcherId = await BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: 'A.hg.log 移動モード監視中',
        backgroundMessage: '画面ロック中も移動・到着をバックグラウンドで自動記録しています',
        requestPermissions: true,
        stale: false,
        distanceFilter: 15,
      },
      (position?: NativeBgLocation, error?: CallbackError) => {
        if (stopped) return;
        if (error) {
          if (error.code === 'NOT_AUTHORIZED') {
            callbacks.onError(
              'バックグラウンド位置情報の権限（「常に許可」）が未許可です。端末のアプリ設定から位置情報を「常に許可」に変更してください。',
              error.code
            );
          } else {
            callbacks.onError(
              error.message || 'ネイティブGPS測位でエラーが発生しました。',
              error.code
            );
          }
          return;
        }
        if (position && Number.isFinite(position.latitude) && Number.isFinite(position.longitude)) {
          if (position.latitude === 0 && position.longitude === 0) return;
          callbacks.onLocation(
            {
              latitude: position.latitude,
              longitude: position.longitude,
              accuracy: Number.isFinite(position.accuracy) ? position.accuracy : undefined,
            },
            typeof position.time === 'number' && position.time > 0 ? position.time : Date.now()
          );
        }
      }
    );

    if (stopped && watcherId) {
      await BackgroundGeolocation.removeWatcher({ id: watcherId }).catch(() => {});
      watcherId = null;
    }
  } catch (err: any) {
    if (!stopped) {
      callbacks.onError(
        err?.message || 'バックグラウンド測位サービスの開始に失敗しました。'
      );
    }
  }

  return {
    stop: async () => {
      stopped = true;
      if (watcherId) {
        const idToRemove = watcherId;
        watcherId = null;
        await BackgroundGeolocation.removeWatcher({ id: idToRemove }).catch(() => {});
      }
    },
  };
}

/**
 * Single-shot native location lookup fallback when running inside Capacitor native container.
 */
export function getNativeCurrentPosition(timeoutMs: number = 6000): Promise<GpsCoords | null> {
  if (!isNativeAppPlatform()) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    let watcherId: string | null = null;
    let latest: GpsCoords | null = null;

    const cleanup = () => {
      if (watcherId) {
        const idToRemove = watcherId;
        watcherId = null;
        void BackgroundGeolocation.removeWatcher({ id: idToRemove }).catch(() => {});
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(latest);
    }, timeoutMs);

    BackgroundGeolocation.addWatcher(
      {
        requestPermissions: true,
        stale: true,
        distanceFilter: 0,
      },
      (position) => {
        if (settled) return;
        if (position && Number.isFinite(position.latitude) && Number.isFinite(position.longitude)) {
          if (position.latitude === 0 && position.longitude === 0) return;
          latest = {
            latitude: position.latitude,
            longitude: position.longitude,
            accuracy: Number.isFinite(position.accuracy) ? position.accuracy : undefined,
          };
          // Resolve right away if reasonably fresh & accurate
          if (!position.accuracy || position.accuracy <= 120) {
            settled = true;
            clearTimeout(timer);
            cleanup();
            resolve(latest);
          }
        }
      }
    )
      .then((id) => {
        if (settled) {
          void BackgroundGeolocation.removeWatcher({ id }).catch(() => {});
        } else {
          watcherId = id;
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });
}
