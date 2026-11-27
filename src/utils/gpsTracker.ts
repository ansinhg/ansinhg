import { useEffect, useRef, useState, useCallback } from 'react';
import {
  isNativeAppPlatform,
  getRuntimePlatform,
  startNativeBackgroundWatcher,
  getNativeCurrentPosition,
  openNativeLocationSettings,
  type RuntimePlatform,
} from './nativeBackgroundGps';

export interface GpsCoords {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export type GpsSource = 'gps' | 'network' | 'ip' | 'cached';

export interface AcquireCoordsResult {
  coords: GpsCoords | null;
  source: GpsSource | null;
  errorMessage?: string;
  errorCode?: number;
  blockedByIframe?: boolean;
}

export type MovingMonitorStatus = 'off' | 'waiting_anchor' | 'anchored' | 'moving';

const CACHED_COORDS_KEY = 'chrono_last_known_coords_v2';
let memoryCachedCoords: { coords: GpsCoords; savedAt: number } | null = null;

// Clean up any legacy v1 cache that may have been poisoned by IP geolocation
try {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('chrono_last_known_coords_v1');
  }
} catch {
  // ignore
}

export function isValidCoords(coords?: GpsCoords | null): coords is GpsCoords {
  if (!coords) return false;
  const { latitude, longitude } = coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return false;
  if (latitude === 0 && longitude === 0) return false;
  return true;
}

export function getCachedCoords(): GpsCoords | null {
  if (memoryCachedCoords && Date.now() - memoryCachedCoords.savedAt < 15 * 60 * 1000) {
    return memoryCachedCoords.coords;
  }
  try {
    const raw = localStorage.getItem(CACHED_COORDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const acc = typeof parsed?.accuracy === 'number' ? parsed.accuracy : undefined;
      const savedAt = typeof parsed?.savedAt === 'number' ? parsed.savedAt : 0;
      if (
        parsed &&
        typeof parsed.latitude === 'number' &&
        typeof parsed.longitude === 'number' &&
        isValidCoords(parsed) &&
        (acc === undefined || acc <= 1500) &&
        Date.now() - savedAt < 30 * 60 * 1000
      ) {
        memoryCachedCoords = {
          coords: {
            latitude: parsed.latitude,
            longitude: parsed.longitude,
            accuracy: parsed.accuracy,
          },
          savedAt: savedAt || Date.now(),
        };
        return memoryCachedCoords.coords;
      }
    }
  } catch {
    // ignore storage read error
  }
  return null;
}

export function saveCachedCoords(coords: GpsCoords, source?: GpsSource) {
  if (!isValidCoords(coords)) return;
  // Never persist coarse IP fallback coordinates into cache
  if (source === 'ip' || (coords.accuracy !== undefined && coords.accuracy > 1500)) {
    return;
  }
  const now = Date.now();
  memoryCachedCoords = { coords, savedAt: now };
  try {
    localStorage.setItem(
      CACHED_COORDS_KEY,
      JSON.stringify({
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        savedAt: now,
      })
    );
  } catch {
    // ignore storage write error
  }
}

/**
 * Haversine formula: returns distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(a: GpsCoords, b: GpsCoords): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return R * c;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 4000
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

function getPositionPromise(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GEOLOCATION_UNSUPPORTED'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function positionToCoords(pos: GeolocationPosition): { coords: GpsCoords; source: GpsSource } | null {
  const coords: GpsCoords = {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
  };
  if (!isValidCoords(coords)) return null;
  const source: GpsSource =
    coords.accuracy !== undefined && coords.accuracy <= 120 ? 'gps' : 'network';
  return { coords, source };
}

async function fetchIpGeolocationFallback(): Promise<GpsCoords | null> {
  const providers: Array<{
    url: string;
    parse: (data: any) => GpsCoords | null;
  }> = [
    {
      url: 'https://ipwho.is/',
      parse: (d) =>
        d && d.success !== false && typeof d.latitude === 'number' && typeof d.longitude === 'number'
          ? { latitude: d.latitude, longitude: d.longitude, accuracy: 2000 }
          : null,
    },
    {
      url: 'https://ipapi.co/json/',
      parse: (d) =>
        d && d.latitude && d.longitude
          ? { latitude: Number(d.latitude), longitude: Number(d.longitude), accuracy: 2500 }
          : null,
    },
    {
      url: 'https://get.geojs.io/v1/ip/geo.json',
      parse: (d) =>
        d && d.latitude && d.longitude
          ? { latitude: Number(d.latitude), longitude: Number(d.longitude), accuracy: 3000 }
          : null,
    },
  ];

  for (const provider of providers) {
    try {
      const res = await fetchWithTimeout(provider.url, {}, 2500);
      if (!res.ok) continue;
      const data = await res.json();
      const coords = provider.parse(data);
      if (coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)) {
        return coords;
      }
    } catch {
      // try next provider
    }
  }
  return null;
}

function getPositionViaWatch(options: PositionOptions, waitMs: number = 6000): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GEOLOCATION_UNSUPPORTED'));
      return;
    }
    let done = false;
    let watchId: number | null = null;
    const cleanup = () => {
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {
          // ignore
        }
        watchId = null;
      }
    };
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      reject({ code: 3, message: 'watchPosition timeout' });
    }, waitMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cleanup();
        resolve(pos);
      },
      (err) => {
        if (done) return;
        if (err.code === 1) {
          done = true;
          clearTimeout(timer);
          cleanup();
          reject(err);
        }
      },
      options
    );
  });
}

async function queryGeolocationPermissionState(): Promise<PermissionState | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return null;
    const res = await Promise.race([
      navigator.permissions.query({ name: 'geolocation' as PermissionName }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
    ]);
    return res && 'state' in res ? res.state : null;
  } catch {
    return null;
  }
}

let inflightHighAcquire: Promise<AcquireCoordsResult> | null = null;
let inflightLowAcquire: Promise<AcquireCoordsResult> | null = null;

/**
 * Multi-layer real geolocation acquisition:
 * 1. Fast non-blocking race between high-accuracy GPS, network/Wi-Fi geolocation, and watchPosition fallback.
 * 2. Deduplicates concurrent requests so multiple components mounting together do not collide on GPS hardware.
 * 3. Optional recent accurate cached coordinates (never coarse IP data centers by default).
 */
export async function acquireCurrentCoords(options?: {
  preferHighAccuracy?: boolean;
  allowCachedFallback?: boolean;
  allowIpFallback?: boolean;
}): Promise<AcquireCoordsResult> {
  const preferHigh = options?.preferHighAccuracy ?? true;
  const allowCached = options?.allowCachedFallback ?? false;
  const allowIp = options?.allowIpFallback ?? false;

  if (!allowCached && !allowIp) {
    if (preferHigh && inflightHighAcquire) return inflightHighAcquire;
    if (!preferHigh && inflightLowAcquire) return inflightLowAcquire;
  }

  const runAcquire = async (): Promise<AcquireCoordsResult> => {
    let lastGeoError: GeolocationPositionError | null = null;
    let geoUnsupported = false;

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      if (!preferHigh) {
        // Fast path: accept OS cached / Wi-Fi / network position first, then high accuracy, then watchPosition
        try {
          const pos = await getPositionPromise({
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: 120000,
          });
          const converted = positionToCoords(pos);
          if (converted) {
            saveCachedCoords(converted.coords, converted.source);
            return converted;
          }
        } catch (err1: any) {
          lastGeoError = err1;
          if (err1?.code !== 1) {
            try {
              const pos2 = await getPositionPromise({
                enableHighAccuracy: true,
                timeout: 9000,
                maximumAge: 30000,
              });
              const converted = positionToCoords(pos2);
              if (converted) {
                saveCachedCoords(converted.coords, converted.source);
                return converted;
              }
            } catch (err2: any) {
              lastGeoError = err2;
              if (err2?.code !== 1) {
                try {
                  const pos3 = await getPositionViaWatch(
                    { enableHighAccuracy: false, maximumAge: 120000, timeout: 8000 },
                    5500
                  );
                  const converted = positionToCoords(pos3);
                  if (converted) {
                    saveCachedCoords(converted.coords, converted.source);
                    return converted;
                  }
                } catch (err3: any) {
                  lastGeoError = err3;
                }
              }
            }
          }
        }
      } else {
        // High-accuracy preferred path: start GPS immediately, and if still waiting after 1500ms
        // (or on failure), race network/Wi-Fi geolocation in parallel so UI never stalls.
        const result = await new Promise<{ coords: GpsCoords; source: GpsSource } | null>((resolve) => {
          let settled = false;
          let highDone = false;
          let lowStarted = false;
          let lowDone = false;
          let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

          const finishIfReady = (res: { coords: GpsCoords; source: GpsSource } | null) => {
            if (settled) return;
            if (res) {
              settled = true;
              if (fallbackTimer) clearTimeout(fallbackTimer);
              resolve(res);
            } else if (highDone && (!lowStarted || lowDone)) {
              settled = true;
              if (fallbackTimer) clearTimeout(fallbackTimer);
              resolve(null);
            }
          };

          const startLowFallback = () => {
            if (settled || lowStarted) return;
            lowStarted = true;
            getPositionPromise({
              enableHighAccuracy: false,
              timeout: 10000,
              maximumAge: 120000,
            })
              .then((pos2) => {
                lowDone = true;
                const converted = positionToCoords(pos2);
                if (converted) {
                  saveCachedCoords(converted.coords, converted.source);
                }
                finishIfReady(converted);
              })
              .catch((err2: any) => {
                lowDone = true;
                lastGeoError = err2;
                finishIfReady(null);
              });
          };

          fallbackTimer = setTimeout(startLowFallback, 1500);

          getPositionPromise({
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 10000,
          })
            .then((pos1) => {
              highDone = true;
              const converted = positionToCoords(pos1);
              if (converted) {
                saveCachedCoords(converted.coords, converted.source);
                finishIfReady(converted);
              } else {
                startLowFallback();
              }
            })
            .catch((err1: any) => {
              highDone = true;
              lastGeoError = err1;
              if (err1?.code === 1) {
                // Still try low fallback once in case only highAccuracy is blocked, unless it's a policy denial
                const msg = String(err1?.message || '').toLowerCase();
                if (msg.includes('policy')) {
                  if (fallbackTimer) clearTimeout(fallbackTimer);
                  settled = true;
                  resolve(null);
                  return;
                }
              }
              startLowFallback();
            });
        });

        if (result) {
          return result;
        }

        // Last-resort live watchPosition attempt if both getCurrentPosition calls timed out or were unavailable
        const currentGeoErr = lastGeoError as { code?: number; message?: string } | null;
        if (!currentGeoErr || currentGeoErr.code !== 1) {
          try {
            const watchPos = await getPositionViaWatch(
              { enableHighAccuracy: false, maximumAge: 120000, timeout: 8000 },
              5000
            );
            const converted = positionToCoords(watchPos);
            if (converted) {
              saveCachedCoords(converted.coords, converted.source);
              return converted;
            }
          } catch (watchErr: any) {
            lastGeoError = watchErr;
          }
        }
      }
    } else {
      geoUnsupported = true;
    }

    if (isNativeAppPlatform()) {
      const nativeCoords = await getNativeCurrentPosition(5500);
      if (nativeCoords && isValidCoords(nativeCoords)) {
        const src: GpsSource =
          nativeCoords.accuracy !== undefined && nativeCoords.accuracy <= 120 ? 'gps' : 'network';
        saveCachedCoords(nativeCoords, src);
        return { coords: nativeCoords, source: src };
      }
    }

    if (allowIp) {
      const ipCoords = await fetchIpGeolocationFallback();
      if (ipCoords && isValidCoords(ipCoords)) {
        return { coords: ipCoords, source: 'ip' };
      }
    }

    if (allowCached) {
      const cached = getCachedCoords();
      if (cached && isValidCoords(cached)) {
        return { coords: cached, source: 'cached' };
      }
    }

    const inIframe =
      typeof window !== 'undefined' &&
      (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

    const permState = await queryGeolocationPermissionState();
    const finalGeoErr = lastGeoError as { code?: number; message?: string } | null;
    const rawMsg = String(finalGeoErr?.message || '');
    const isPolicyBlock =
      finalGeoErr?.code === 1 &&
      (inIframe || rawMsg.toLowerCase().includes('policy') || permState === 'granted');

    let errorMessage = '現在地を取得できませんでした。通信状態や端末の位置情報設定をご確認ください。';
    if (geoUnsupported) {
      errorMessage = 'このブラウザ・環境では位置情報機能を利用できません。';
    } else if (isPolicyBlock) {
      errorMessage =
        '埋め込み画面（iframe）のセキュリティ制限により位置情報がブロックされています。「別タブで直接開く」から開くと端末の位置情報を読み込めます。';
    } else if (finalGeoErr?.code === 1) {
      errorMessage =
        '位置情報の利用がブラウザ側で拒否されています。URL欄のサイト設定から位置情報を「許可」にして再読み込みしてください。';
    } else if (finalGeoErr?.code === 2) {
      errorMessage =
        '端末から現在地を測位できませんでした（屋内・電波状況、またはOSの「正確な位置情報」設定をご確認ください）。';
    } else if (finalGeoErr?.code === 3) {
      errorMessage = '位置情報の取得がタイムアウトしました。再度お試しください。';
    }

    return {
      coords: null,
      source: null,
      errorMessage,
      errorCode: finalGeoErr?.code,
      blockedByIframe: Boolean(isPolicyBlock),
    };
  };

  if (!allowCached && !allowIp) {
    const promise = runAcquire().finally(() => {
      if (preferHigh) inflightHighAcquire = null;
      else inflightLowAcquire = null;
    });
    if (preferHigh) inflightHighAcquire = promise;
    else inflightLowAcquire = promise;
    return promise;
  }

  return runAcquire();
}

const reverseGeocodeCache: { coords: GpsCoords; address: string; at: number }[] = [];

/**
 * Reverse geocode GPS coordinates via Nominatim + BigDataCloud in parallel for speed & reliability.
 * Preserves project rule: if lookup returns みなべ町芳養清川線 / fails, return '不明'.
 */
export async function reverseGeocodeLocation(lat: number, lon: number): Promise<string> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) {
    return '不明';
  }

  const now = Date.now();
  const targetCoords = { latitude: lat, longitude: lon };
  const hit = reverseGeocodeCache.find(
    (entry) =>
      now - entry.at < 120_000 &&
      haversineDistanceMeters(entry.coords, targetCoords) < 40
  );
  if (hit) {
    return hit.address;
  }

  const sanitizeCombined = (combined: string): string => {
    const cleaned = combined.trim();
    if (
      !cleaned ||
      cleaned.includes('芳養清川線') ||
      cleaned.includes('清川線') ||
      cleaned.includes('みなべ町芳養清川線')
    ) {
      return '不明';
    }
    return cleaned;
  };

  const dedupeJoin = (parts: Array<string | undefined>): string => {
    const result: string[] = [];
    for (const raw of parts) {
      const part = (raw || '').trim();
      if (!part) continue;
      if (result.some((prev) => prev.includes(part) || part === prev)) continue;
      result.push(part);
    }
    return result.join('');
  };

  const queryNominatim = async (): Promise<string> => {
    try {
      const revRes = await fetchWithTimeout(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
        { headers: { 'Accept-Language': 'ja' } },
        2800
      );
      if (revRes.ok) {
        const revData = await revRes.json();
        const addr = revData.address;
        if (addr) {
          const city = addr.city || addr.town || addr.village || addr.ward || addr.county || '';
          const district = addr.city_district || '';
          const suburb = addr.suburb || addr.quarter || addr.neighbourhood || addr.hamlet || '';
          const road = addr.road || addr.building || '';
          const combined = dedupeJoin([city, district, suburb, road]);
          return sanitizeCombined(combined);
        }
      }
    } catch {
      // fallback handled by parallel BigDataCloud call
    }
    return '不明';
  };

  const queryBigDataCloud = async (): Promise<string> => {
    try {
      const bdcRes = await fetchWithTimeout(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ja`,
        {},
        3200
      );
      if (bdcRes.ok) {
        const bdcData = await bdcRes.json();
        const pref = bdcData.principalSubdivision || '';
        const city = bdcData.city || '';
        const locality = bdcData.locality && bdcData.locality !== city ? bdcData.locality : '';
        const combined = dedupeJoin([pref, city, locality]);
        return sanitizeCombined(combined);
      }
    } catch {
      // ignore
    }
    return '不明';
  };

  const [nominatimAddr, bdcAddr] = await Promise.all([queryNominatim(), queryBigDataCloud()]);
  const best = nominatimAddr !== '不明' ? nominatimAddr : bdcAddr;

  if (best !== '不明') {
    reverseGeocodeCache.unshift({ coords: targetCoords, address: best, at: Date.now() });
    if (reverseGeocodeCache.length > 15) reverseGeocodeCache.pop();
  }

  return best;
}

/**
 * Forward geocode a Japanese place name/address via Nominatim for map lookup when coordinates are missing.
 */
export async function forwardGeocodeLocation(query: string): Promise<GpsCoords | null> {
  const cleaned = query.replace(/^📍/, '').trim();
  if (!cleaned || cleaned === '不明' || cleaned === '移動中') return null;

  try {
    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/search?format=json&countrycodes=jp&limit=1&q=${encodeURIComponent(cleaned)}`,
      { headers: { 'Accept-Language': 'ja' } },
      4000
    );
    if (!res.ok) return null;
    const list = await res.json();
    if (Array.isArray(list) && list.length > 0) {
      const lat = Number(list[0].lat);
      const lon = Number(list[0].lon);
      if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
        return { latitude: lat, longitude: lon };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export const MOVING_DEST_OPTIONS: Array<{
  key: string;
  categoryId: string;
  taskName: string;
  workNumber?: string;
  label: string;
}> = [
  { key: 'field:現地滞在作業', categoryId: 'field', taskName: '現地滞在作業', workNumber: '10011', label: '現地滞在作業 (No.10011)' },
  { key: 'field:作業', categoryId: 'field', taskName: '作業', label: '現場作業' },
  {
    key: 'inspection:点検・保守巡回',
    categoryId: 'inspection',
    taskName: '点検・保守巡回',
    workNumber: '00040',
    label: '点検・保守巡回 (No.00040)',
  },
  { key: 'meter:検針', categoryId: 'meter', taskName: '検針', workNumber: '00039', label: '検針 (No.00039)' },
  {
    key: 'sales:顧客先打ち合わせ',
    categoryId: 'sales',
    taskName: '顧客先打ち合わせ',
    workNumber: '00051',
    label: '顧客先打合せ (No.00051)',
  },
  { key: 'sales:見積もり', categoryId: 'sales', taskName: '見積もり', workNumber: '11011', label: '見積もり (No.11011)' },
  { key: 'office:事務作業', categoryId: 'office', taskName: '事務作業', workNumber: '00001', label: '事務作業 (No.00001)' },
];

const MONITOR_STATE_STORAGE_KEY = 'chrono_gps_monitor_state_v1';

interface PersistedMonitorState {
  status: MovingMonitorStatus;
  anchorCoords: GpsCoords | null;
  currentCoords: GpsCoords | null;
  lastAnchoredAt: number;
  movementStartTime: number | null;
  lastMoveCoords: GpsCoords | null;
  lastMoveTime: number | null;
  maxDistFromAnchor: number;
  hasMoved: boolean;
  lastPositionAt: number;
  savedAt: number;
}

function savePersistedMonitorState(state: PersistedMonitorState): void {
  try {
    localStorage.setItem(MONITOR_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function loadPersistedMonitorState(): PersistedMonitorState | null {
  try {
    const raw = localStorage.getItem(MONITOR_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedMonitorState;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > 12 * 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearPersistedMonitorState(): void {
  try {
    localStorage.removeItem(MONITOR_STATE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

interface UseGpsTransitMonitorOptions {
  enabled: boolean;
  isMovingTaskActive?: boolean;
  movingStartedAt?: number;
  thresholdMeters: number;
  dwellMs: number;
  onDepartureDetected: (departureTime: number, coords: GpsCoords) => void;
  onArrivalDetected: (arrivalTime: number, coords: GpsCoords) => void;
  onStationaryStayDetected?: (startedAt: number, coords: GpsCoords) => void;
  onCoordsUpdate?: (coords: GpsCoords, source: GpsSource) => void;
}

export function useGpsTransitMonitor({
  enabled,
  isMovingTaskActive = false,
  movingStartedAt,
  thresholdMeters,
  dwellMs,
  onDepartureDetected,
  onArrivalDetected,
  onStationaryStayDetected,
  onCoordsUpdate,
}: UseGpsTransitMonitorOptions) {
  const [status, setStatus] = useState<MovingMonitorStatus>(
    enabled ? (isMovingTaskActive ? 'moving' : 'waiting_anchor') : 'off'
  );
  const [error, setError] = useState<string | null>(null);
  const [anchorCoords, setAnchorCoords] = useState<GpsCoords | null>(null);
  const [currentCoords, setCurrentCoords] = useState<GpsCoords | null>(null);
  const [distanceFromAnchor, setDistanceFromAnchor] = useState<number>(0);
  const [hasMoved, setHasMoved] = useState<boolean>(false);
  const [movementStartTime, setMovementStartTime] = useState<number | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [sourceLabel, setSourceLabel] = useState<GpsSource | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [isNativeBackgroundActive, setIsNativeBackgroundActive] = useState<boolean>(false);
  const [nativePermissionDenied, setNativePermissionDenied] = useState<boolean>(false);
  const runtimePlatform: RuntimePlatform = getRuntimePlatform();

  const statusRef = useRef<MovingMonitorStatus>(status);
  const anchorCoordsRef = useRef<GpsCoords | null>(null);
  const anchorSourceRef = useRef<GpsSource | null>(null);
  const currentCoordsRef = useRef<GpsCoords | null>(null);
  const lastAnchoredAtRef = useRef<number>(Date.now());
  const movementStartTimeRef = useRef<number | null>(null);
  const lastMoveCoordsRef = useRef<GpsCoords | null>(null);
  const lastMoveTimeRef = useRef<number | null>(null);
  const maxDistFromAnchorRef = useRef<number>(0);
  const hasMovedRef = useRef<boolean>(false);
  const consecutiveFarCountRef = useRef<number>(0);
  const lastPositionAtRef = useRef<number>(0);
  const lastResumedAtRef = useRef<number>(0);
  const awaitingPostResumeFixRef = useRef<boolean>(false);

  const thresholdRef = useRef(thresholdMeters);
  const dwellRef = useRef(dwellMs);
  const isMovingTaskActiveRef = useRef(isMovingTaskActive);
  const movingStartedAtRef = useRef(movingStartedAt);
  const prevIsMovingTaskActiveRef = useRef(isMovingTaskActive);
  const onDepartureRef = useRef(onDepartureDetected);
  const onArrivalRef = useRef(onArrivalDetected);
  const onStationaryStayRef = useRef(onStationaryStayDetected);
  const onCoordsUpdateRef = useRef(onCoordsUpdate);

  thresholdRef.current = thresholdMeters;
  dwellRef.current = dwellMs;
  isMovingTaskActiveRef.current = isMovingTaskActive;
  movingStartedAtRef.current = movingStartedAt;

  const persistSnapshot = useCallback(() => {
    savePersistedMonitorState({
      status: statusRef.current,
      anchorCoords: anchorCoordsRef.current,
      currentCoords: currentCoordsRef.current,
      lastAnchoredAt: lastAnchoredAtRef.current,
      movementStartTime: movementStartTimeRef.current,
      lastMoveCoords: lastMoveCoordsRef.current,
      lastMoveTime: lastMoveTimeRef.current,
      maxDistFromAnchor: maxDistFromAnchorRef.current,
      hasMoved: hasMovedRef.current,
      lastPositionAt: lastPositionAtRef.current,
      savedAt: Date.now(),
    });
  }, []);

  useEffect(() => {
    onDepartureRef.current = onDepartureDetected;
  }, [onDepartureDetected]);

  useEffect(() => {
    onArrivalRef.current = onArrivalDetected;
  }, [onArrivalDetected]);

  useEffect(() => {
    onStationaryStayRef.current = onStationaryStayDetected;
  }, [onStationaryStayDetected]);

  useEffect(() => {
    onCoordsUpdateRef.current = onCoordsUpdate;
  }, [onCoordsUpdate]);

  const setMonitorStatus = useCallback((next: MovingMonitorStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const finalizeArrival = useCallback(
    (arrivalTime: number, coords: GpsCoords) => {
      anchorCoordsRef.current = coords;
      setAnchorCoords(coords);
      currentCoordsRef.current = coords;
      setCurrentCoords(coords);
      setDistanceFromAnchor(0);
      maxDistFromAnchorRef.current = 0;
      hasMovedRef.current = false;
      setHasMoved(false);
      lastAnchoredAtRef.current = arrivalTime;
      consecutiveFarCountRef.current = 0;
      movementStartTimeRef.current = null;
      setMovementStartTime(null);
      lastMoveCoordsRef.current = null;
      lastMoveTimeRef.current = null;
      setMonitorStatus('anchored');
      persistSnapshot();
      onArrivalRef.current(arrivalTime, coords);
    },
    [setMonitorStatus, persistSnapshot]
  );

  const finalizeStationaryStay = useCallback(
    (startedAt: number, coords: GpsCoords) => {
      anchorCoordsRef.current = coords;
      setAnchorCoords(coords);
      currentCoordsRef.current = coords;
      setCurrentCoords(coords);
      setDistanceFromAnchor(0);
      maxDistFromAnchorRef.current = 0;
      hasMovedRef.current = false;
      setHasMoved(false);
      lastAnchoredAtRef.current = Date.now();
      consecutiveFarCountRef.current = 0;
      movementStartTimeRef.current = null;
      setMovementStartTime(null);
      lastMoveCoordsRef.current = null;
      lastMoveTimeRef.current = null;
      setMonitorStatus('anchored');
      persistSnapshot();
      onStationaryStayRef.current?.(startedAt, coords);
    },
    [setMonitorStatus, persistSnapshot]
  );

  const evaluateDwellAt = useCallback(
    (now: number) => {
      if (statusRef.current !== 'moving') return;
      if (awaitingPostResumeFixRef.current && now - lastResumedAtRef.current < 15_000) {
        return;
      }
      const lastMoveAt = lastMoveTimeRef.current;
      const startedAt = movementStartTimeRef.current;
      if (!lastMoveAt && !startedAt) return;
      const idleBase = lastMoveAt || startedAt || now;
      if (now - idleBase >= dwellRef.current) {
        const arrivalCoords = lastMoveCoordsRef.current || currentCoordsRef.current;
        const minAutoArrivalDist = Math.min(thresholdRef.current, 60);
        const movedDist =
          arrivalCoords && anchorCoordsRef.current
            ? haversineDistanceMeters(anchorCoordsRef.current, arrivalCoords)
            : 0;
        const netMaxDist = Math.max(maxDistFromAnchorRef.current, movedDist);

        if (arrivalCoords && netMaxDist >= minAutoArrivalDist) {
          finalizeArrival(idleBase, arrivalCoords);
        } else if (
          anchorCoordsRef.current &&
          currentCoordsRef.current &&
          startedAt &&
          now - startedAt >= dwellRef.current
        ) {
          finalizeStationaryStay(startedAt, currentCoordsRef.current);
        }
      }
    },
    [finalizeArrival, finalizeStationaryStay]
  );

  const processCoords = useCallback(
    (coords: GpsCoords, source: GpsSource, producedAtMs?: number) => {
      if (!isValidCoords(coords) || source === 'ip') return;
      const now =
        typeof producedAtMs === 'number' && producedAtMs > 0 ? producedAtMs : Date.now();
      const prevPositionAt = lastPositionAtRef.current;
      awaitingPostResumeFixRef.current = false;
      setError(null);
      setNativePermissionDenied(false);
      saveCachedCoords(coords, source);
      // Discard low-accuracy noisy cell/IP spikes when we already have a reasonable fix
      if (
        anchorCoordsRef.current &&
        coords.accuracy !== undefined &&
        coords.accuracy > 350 &&
        (anchorCoordsRef.current.accuracy === undefined || anchorCoordsRef.current.accuracy <= 200)
      ) {
        return;
      }

      lastPositionAtRef.current = now;
      currentCoordsRef.current = coords;
      setCurrentCoords(coords);
      setLastUpdatedAt(now);
      setSourceLabel(source);
      onCoordsUpdateRef.current?.(coords, source);

      if (statusRef.current === 'moving') {
        if (!anchorCoordsRef.current) {
          anchorCoordsRef.current = coords;
          anchorSourceRef.current = source;
          setAnchorCoords(coords);
          lastAnchoredAtRef.current = now;
        }
        const distAnchor = haversineDistanceMeters(anchorCoordsRef.current, coords);
        setDistanceFromAnchor(distAnchor);
        if (distAnchor > maxDistFromAnchorRef.current) {
          maxDistFromAnchorRef.current = distAnchor;
          if (distAnchor >= Math.min(thresholdRef.current, 60)) {
            hasMovedRef.current = true;
            setHasMoved(true);
          }
        }

        if (!lastMoveCoordsRef.current) {
          lastMoveCoordsRef.current = coords;
          lastMoveTimeRef.current = now;
          persistSnapshot();
          return;
        }
        // 精度の低い屋内/Wi-Fi揺らぎでは静止タイマーを延長しない
        if (coords.accuracy !== undefined && coords.accuracy > 200) {
          evaluateDwellAt(now);
          persistSnapshot();
          return;
        }
        const stepDist = haversineDistanceMeters(lastMoveCoordsRef.current, coords);
        const jitterFloor = Math.max(80, Math.min(180, (coords.accuracy || 40) * 1.5));
        if (stepDist >= jitterFloor) {
          lastMoveCoordsRef.current = coords;
          lastMoveTimeRef.current = now;
        } else {
          // Evaluate arrival directly inside native/location callback so background Doze cannot miss dwell completion
          evaluateDwellAt(now);
        }
        persistSnapshot();
        return;
      }

      if (!anchorCoordsRef.current || statusRef.current === 'waiting_anchor') {
        anchorCoordsRef.current = coords;
        anchorSourceRef.current = source;
        setAnchorCoords(coords);
        setDistanceFromAnchor(0);
        maxDistFromAnchorRef.current = 0;
        hasMovedRef.current = false;
        setHasMoved(false);
        lastAnchoredAtRef.current = now;
        consecutiveFarCountRef.current = 0;
        setMonitorStatus('anchored');
        persistSnapshot();
        return;
      }

      // If initial anchor was coarse (>150m) and we now have a precise GPS lock, upgrade anchor smoothly
      if (
        statusRef.current === 'anchored' &&
        anchorCoordsRef.current.accuracy !== undefined &&
        anchorCoordsRef.current.accuracy > 150 &&
        coords.accuracy !== undefined &&
        coords.accuracy <= 65
      ) {
        anchorCoordsRef.current = coords;
        anchorSourceRef.current = source;
        setAnchorCoords(coords);
        setDistanceFromAnchor(0);
        maxDistFromAnchorRef.current = 0;
        hasMovedRef.current = false;
        setHasMoved(false);
        lastAnchoredAtRef.current = now;
        consecutiveFarCountRef.current = 0;
        persistSnapshot();
        return;
      }

      const distFromAnchor = haversineDistanceMeters(anchorCoordsRef.current, coords);
      setDistanceFromAnchor(distFromAnchor);

      if (statusRef.current === 'anchored') {
        const stillBand = Math.min(35, thresholdRef.current * 0.25);
        if (distFromAnchor <= stillBand) {
          lastAnchoredAtRef.current = now;
          consecutiveFarCountRef.current = 0;
        }

        // 精度が低い測位(220m超)では「移動」と誤認させない
        if (coords.accuracy !== undefined && coords.accuracy > 220) {
          persistSnapshot();
          return;
        }

        const accAllowance = coords.accuracy ? Math.min(coords.accuracy * 0.85, 180) : 15;
        const effectiveDist = Math.max(0, distFromAnchor - accAllowance);

        if (effectiveDist >= thresholdRef.current) {
          consecutiveFarCountRef.current += 1;
          const resumedAfterBackgroundGap =
            prevPositionAt > 0 &&
            now - prevPositionAt >= 15_000 &&
            (coords.accuracy === undefined || coords.accuracy <= 150);
          const requiredCount = resumedAfterBackgroundGap
            ? 1
            : coords.accuracy !== undefined && coords.accuracy > 100
            ? 3
            : 2;
          const isUltraConfJump =
            (coords.accuracy === undefined || coords.accuracy <= 40) &&
            effectiveDist >= Math.max(300, thresholdRef.current * 2.5);

          if (consecutiveFarCountRef.current >= requiredCount || isUltraConfJump) {
            const recentAnchorDelta = now - lastAnchoredAtRef.current;
            const departureTime =
              recentAnchorDelta > 0 && recentAnchorDelta <= 90_000
                ? lastAnchoredAtRef.current
                : now;

            consecutiveFarCountRef.current = 0;
            maxDistFromAnchorRef.current = distFromAnchor;
            hasMovedRef.current = true;
            setHasMoved(true);
            movementStartTimeRef.current = departureTime;
            setMovementStartTime(departureTime);
            lastMoveCoordsRef.current = coords;
            lastMoveTimeRef.current = now;
            setMonitorStatus('moving');
            persistSnapshot();
            onDepartureRef.current(departureTime, coords);
            return;
          }
        } else {
          consecutiveFarCountRef.current = 0;
        }
        persistSnapshot();
        return;
      }
    },
    [setMonitorStatus, persistSnapshot]
  );

  const processPosition = useCallback(
    (pos: GeolocationPosition) => {
      const coords: GpsCoords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
      if (!isValidCoords(coords)) return;
      const source: GpsSource =
        pos.coords.accuracy !== undefined && pos.coords.accuracy <= 120 ? 'gps' : 'network';
      processCoords(coords, source);
    },
    [processCoords]
  );

  useEffect(() => {
    if (!enabled) {
      setMonitorStatus('off');
      setError(null);
      setWakeLockActive(false);
      setIsNativeBackgroundActive(false);
      setNativePermissionDenied(false);
      clearPersistedMonitorState();
      anchorCoordsRef.current = null;
      anchorSourceRef.current = null;
      setAnchorCoords(null);
      movementStartTimeRef.current = null;
      setMovementStartTime(null);
      lastMoveCoordsRef.current = null;
      lastMoveTimeRef.current = null;
      consecutiveFarCountRef.current = 0;
      maxDistFromAnchorRef.current = 0;
      hasMovedRef.current = false;
      setHasMoved(false);
      lastPositionAtRef.current = 0;
      lastResumedAtRef.current = 0;
      awaitingPostResumeFixRef.current = false;
      setDistanceFromAnchor(0);
      setLastUpdatedAt(null);
      setSourceLabel(null);
      return;
    }

    let cancelled = false;
    let highWatchId: number | null = null;
    let lowWatchId: number | null = null;
    let nativeWatcherHandle: { stop: () => Promise<void> } | null = null;
    let wakeLockSentinel: { release?: () => Promise<void>; addEventListener?: (t: string, cb: () => void) => void } | null = null;

    const requestScreenWakeLock = async () => {
      if (cancelled || typeof document === 'undefined' || document.visibilityState !== 'visible') return;
      const nav = navigator as unknown as {
        wakeLock?: {
          request: (type: 'screen') => Promise<{
            release?: () => Promise<void>;
            addEventListener?: (t: string, cb: () => void) => void;
          }>;
        };
      };
      if (!nav?.wakeLock || typeof nav.wakeLock.request !== 'function') return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          void sentinel?.release?.();
          return;
        }
        wakeLockSentinel = sentinel;
        setWakeLockActive(true);
        sentinel?.addEventListener?.('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    const persisted = loadPersistedMonitorState();

    setError(null);
    if (persisted && isValidCoords(persisted.anchorCoords)) {
      anchorCoordsRef.current = persisted.anchorCoords;
      setAnchorCoords(persisted.anchorCoords);
      if (isValidCoords(persisted.currentCoords)) {
        currentCoordsRef.current = persisted.currentCoords;
        setCurrentCoords(persisted.currentCoords);
        setDistanceFromAnchor(haversineDistanceMeters(persisted.anchorCoords, persisted.currentCoords));
      }
      maxDistFromAnchorRef.current = persisted.maxDistFromAnchor || 0;
      hasMovedRef.current = Boolean(persisted.hasMoved);
      setHasMoved(Boolean(persisted.hasMoved));
      lastAnchoredAtRef.current = persisted.lastAnchoredAt || Date.now();
      lastPositionAtRef.current = persisted.lastPositionAt || 0;
    } else {
      maxDistFromAnchorRef.current = 0;
      hasMovedRef.current = false;
      setHasMoved(false);
    }

    if (isMovingTaskActiveRef.current) {
      const startAt = movingStartedAtRef.current || persisted?.movementStartTime || Date.now();
      movementStartTimeRef.current = startAt;
      setMovementStartTime(startAt);
      lastMoveTimeRef.current = persisted?.lastMoveTime || Date.now();
      lastMoveCoordsRef.current =
        (isValidCoords(persisted?.lastMoveCoords) ? persisted?.lastMoveCoords : null) ||
        currentCoordsRef.current;
      setMonitorStatus('moving');
      if (lastPositionAtRef.current > 0) {
        awaitingPostResumeFixRef.current = true;
        lastResumedAtRef.current = Date.now();
      }
    } else if (persisted && isValidCoords(persisted.anchorCoords)) {
      setMonitorStatus('anchored');
    } else {
      setMonitorStatus('waiting_anchor');
    }

    void requestScreenWakeLock();

    const fetchLatestForMonitor = () => {
      acquireCurrentCoords({ preferHighAccuracy: true, allowCachedFallback: false, allowIpFallback: false }).then((res) => {
        if (cancelled) return;
        if (res.coords && res.source) {
          processCoords(res.coords, res.source);
        } else {
          awaitingPostResumeFixRef.current = false;
          if (res.errorMessage && !currentCoordsRef.current) {
            setError(res.errorMessage);
          }
        }
      });
    };

    // Immediately establish baseline anchor or recover position after resume/reload
    fetchLatestForMonitor();

    let lowWatchDelayTimer: ReturnType<typeof setTimeout> | null = null;

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const startLowAccuracyWatch = () => {
        if (cancelled || lowWatchId !== null) return;
        lowWatchId = navigator.geolocation.watchPosition(
          processPosition,
          () => {
            // Rely on backup polling if continuous watch stalls
          },
          { enableHighAccuracy: false, maximumAge: 30000, timeout: 15000 }
        );
      };

      highWatchId = navigator.geolocation.watchPosition(
        processPosition,
        (err) => {
          if (cancelled) return;
          if (err.code === 2 || err.code === 3) {
            startLowAccuracyWatch();
          } else if (err.code === 1 && !anchorCoordsRef.current && !currentCoordsRef.current) {
            const inIframe = (() => {
              try {
                return window.self !== window.top;
              } catch {
                return true;
              }
            })();
            setError(
              inIframe
                ? '埋め込み画面（iframe）の制限により位置情報がブロックされています。「別タブで直接開く」から開くと読み込めます。'
                : '位置情報の利用がブラウザで拒否されています。サイト設定をご確認ください。'
            );
          }
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
      );

      // Don't wait 10-15s for high-accuracy watchPosition timeout if indoors/desktop; start low-accuracy watch after 2.5s
      lowWatchDelayTimer = setTimeout(() => {
        if (!cancelled && lastPositionAtRef.current === 0) {
          startLowAccuracyWatch();
        }
      }, 2500);
    }

    // Native OS Foreground Service / Background CLLocationManager watcher when running inside Capacitor Android/iOS app
    if (isNativeAppPlatform()) {
      void startNativeBackgroundWatcher({
        onLocation: (coords, producedAtMs) => {
          if (cancelled) return;
          setIsNativeBackgroundActive(true);
          const source: GpsSource =
            coords.accuracy !== undefined && coords.accuracy <= 120 ? 'gps' : 'network';
          processCoords(coords, source, producedAtMs);
        },
        onError: (msg, code) => {
          if (cancelled) return;
          setIsNativeBackgroundActive(false);
          if (code === 'NOT_AUTHORIZED') {
            setNativePermissionDenied(true);
          }
          setError(msg);
        },
      }).then((handle) => {
        if (cancelled) {
          void handle.stop();
        } else {
          nativeWatcherHandle = handle;
          setIsNativeBackgroundActive(true);
        }
      });
    }

    // Immediate GPS recovery when returning from background / screen unlock
    const handleForegroundResume = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        persistSnapshot();
        return;
      }
      const now = Date.now();
      if (now - lastResumedAtRef.current < 2000) return;
      lastResumedAtRef.current = now;
      awaitingPostResumeFixRef.current = true;
      void requestScreenWakeLock();
      fetchLatestForMonitor();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleForegroundResume);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', handleForegroundResume);
      window.addEventListener('focus', handleForegroundResume);
    }

    // Continuous backup polling (15s) if watchPosition hasn't pushed fresh coords recently
    const continuousPollTimer = setInterval(() => {
      if (cancelled) return;
      if (Date.now() - lastPositionAtRef.current < 14000) return;
      fetchLatestForMonitor();
    }, 15000);

    // Dwell timer: checks if worker actually moved away from origin and stayed stationary at destination for dwellMs,
    // OR stayed stationary without moving at all (converts unmoved stay to 現地滞在作業 10011)
    const dwellTimer = setInterval(() => {
      evaluateDwellAt(Date.now());
    }, 5000);

    return () => {
      cancelled = true;
      if (lowWatchDelayTimer) clearTimeout(lowWatchDelayTimer);
      if (nativeWatcherHandle) {
        void nativeWatcherHandle.stop();
      }
      setIsNativeBackgroundActive(false);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleForegroundResume);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pageshow', handleForegroundResume);
        window.removeEventListener('focus', handleForegroundResume);
      }
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        if (highWatchId !== null) navigator.geolocation.clearWatch(highWatchId);
        if (lowWatchId !== null) navigator.geolocation.clearWatch(lowWatchId);
      }
      if (wakeLockSentinel) {
        void wakeLockSentinel.release?.();
      }
      setWakeLockActive(false);
      clearInterval(continuousPollTimer);
      clearInterval(dwellTimer);
    };
  }, [enabled, processPosition, processCoords, evaluateDwellAt, setMonitorStatus, persistSnapshot]);

  // Keep monitor synced if user switches out of transit task manually while Moving Mode remains ON
  useEffect(() => {
    const wasMovingTask = prevIsMovingTaskActiveRef.current;
    prevIsMovingTaskActiveRef.current = isMovingTaskActive;
    if (!enabled) return;

    if (wasMovingTask && !isMovingTaskActive && statusRef.current === 'moving') {
      const now = Date.now();
      if (currentCoordsRef.current) {
        anchorCoordsRef.current = currentCoordsRef.current;
        setAnchorCoords(currentCoordsRef.current);
      }
      setDistanceFromAnchor(0);
      maxDistFromAnchorRef.current = 0;
      hasMovedRef.current = false;
      setHasMoved(false);
      lastAnchoredAtRef.current = now;
      movementStartTimeRef.current = null;
      setMovementStartTime(null);
      lastMoveCoordsRef.current = null;
      lastMoveTimeRef.current = null;
      consecutiveFarCountRef.current = 0;
      setMonitorStatus(anchorCoordsRef.current ? 'anchored' : 'waiting_anchor');
      persistSnapshot();
    }
  }, [enabled, isMovingTaskActive, setMonitorStatus, persistSnapshot]);

  const refreshMonitorLocation = useCallback(async () => {
    if (!enabled) return;
    setError(null);
    const res = await acquireCurrentCoords({
      preferHighAccuracy: true,
      allowCachedFallback: false,
      allowIpFallback: false,
    });
    if (res.coords && res.source) {
      processCoords(res.coords, res.source);
    } else if (res.errorMessage) {
      setError(res.errorMessage);
    }
  }, [enabled, processCoords]);

  return {
    status,
    error,
    anchorCoords,
    currentCoords,
    distanceFromAnchor,
    hasMoved,
    movementStartTime,
    lastUpdatedAt,
    sourceLabel,
    wakeLockActive,
    isNativeBackgroundActive,
    nativePermissionDenied,
    runtimePlatform,
    openNativeSettings: openNativeLocationSettings,
    refreshNow: refreshMonitorLocation,
  };
}
