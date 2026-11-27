import { useState, useEffect, useRef, useCallback } from 'react';
import { calculateCategoryBaselineRate, calculateIntensityOperatingRate } from './timeFormat';

export interface MotionTrackerState {
  isSupported: boolean;
  permissionGranted: boolean;
  isMoving: boolean; // 現在スマホが動いているか
  motionIntensity: number; // 0 - 100 動作強度
  activeSeconds: number; // 計測中の実稼働秒数
  totalSeconds: number; // 計測中の総秒数
  motionPercentage: number; // 稼働率 0-100% (稼働強度の累積 ÷ 時間)
  isSimulating: boolean; // シミュレーション稼働中か
  lastEventTime: number | null;
}

export function isDeviceMotionSupported(): boolean {
  return typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
}

export async function requestDeviceMotionPermission(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  // iOS 13+ requires explicit user gesture to request permission
  const DME = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<'granted' | 'denied'> } }).DeviceMotionEvent;
  if (DME && typeof DME.requestPermission === 'function') {
    try {
      const response = await DME.requestPermission();
      return response === 'granted';
    } catch (err) {
      console.warn('DeviceMotionEvent permission error:', err);
      return false;
    }
  }

  // Android and modern non-iOS browsers allow devicemotion directly
  return true;
}

export function useDeviceMotionTracker(
  isTracking: boolean = true,
  initialActiveSeconds: number = 0,
  categoryId?: string,
  taskName?: string
) {
  const [isSupported, setIsSupported] = useState<boolean>(false);
  const [permissionGranted, setPermissionGranted] = useState<boolean>(false);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [motionIntensity, setMotionIntensity] = useState<number>(0);
  const [activeSeconds, setActiveSeconds] = useState<number>(initialActiveSeconds);
  const [totalSeconds, setTotalSeconds] = useState<number>(0);
  const [isSimulating, setIsSimulating] = useState<boolean>(true);
  const [lastEventTime, setLastEventTime] = useState<number | null>(null);

  const categoryIdRef = useRef<string | undefined>(categoryId);
  const taskNameRef = useRef<string | undefined>(taskName);
  categoryIdRef.current = categoryId;
  taskNameRef.current = taskName;

  const baselineRate = calculateCategoryBaselineRate(categoryId, taskName);
  const initialIntensityAccum = initialActiveSeconds > 0 ? initialActiveSeconds * baselineRate : 0;

  const [cumulativeIntensity, setCumulativeIntensity] = useState<number>(initialIntensityAccum);
  const cumulativeIntensityRef = useRef<number>(initialIntensityAccum);
  const currentIntensityRef = useRef<number>(0);

  const lastMotionTimestamp = useRef<number>(Date.now());
  const isMovingRef = useRef<boolean>(true);
  const isSimulatingRef = useRef<boolean>(true);
  isSimulatingRef.current = isSimulating;

  // Check support on mount
  useEffect(() => {
    const supported = isDeviceMotionSupported();
    setIsSupported(supported);
    // Auto-check if permission is already available or does not need iOS prompt
    const DME = (window as unknown as { DeviceMotionEvent?: { requestPermission?: unknown } }).DeviceMotionEvent;
    if (DME && typeof (DME as { requestPermission?: unknown }).requestPermission !== 'function') {
      setPermissionGranted(true);
    }
  }, []);

  // Request permission wrapper
  const requestPermission = useCallback(async () => {
    const granted = await requestDeviceMotionPermission();
    setPermissionGranted(granted);
    return granted;
  }, []);

  // Toggle simulation for environments without accelerometer or manual override
  const toggleSimulation = useCallback(() => {
    setIsSimulating((prev) => !prev);
  }, []);

  const setSimulationState = useCallback((active: boolean) => {
    setIsSimulating(active);
  }, []);

  // Setup motion listener
  useEffect(() => {
    if (!isTracking) return;

    let previousGravityMagnitude = 9.80665;

    const handleMotionEvent = (event: DeviceMotionEvent) => {
      const now = Date.now();
      let detectedIntensity = 0;
      let movingDetected = false;

      // 1. Try linear acceleration without gravity
      if (event.acceleration && (event.acceleration.x !== null || event.acceleration.y !== null || event.acceleration.z !== null)) {
        const x = event.acceleration.x || 0;
        const y = event.acceleration.y || 0;
        const z = event.acceleration.z || 0;
        const mag = Math.sqrt(x * x + y * y + z * z);
        detectedIntensity = Math.min(100, Math.round(mag * 20));
        if (mag > 0.45) {
          movingDetected = true;
        }
      }
      // 2. Fallback to acceleration including gravity
      else if (event.accelerationIncludingGravity) {
        const x = event.accelerationIncludingGravity.x || 0;
        const y = event.accelerationIncludingGravity.y || 0;
        const z = event.accelerationIncludingGravity.z || 0;
        const currentMag = Math.sqrt(x * x + y * y + z * z);
        const delta = Math.abs(currentMag - previousGravityMagnitude);
        previousGravityMagnitude = currentMag;
        detectedIntensity = Math.min(100, Math.round(delta * 25));
        if (delta > 0.55 || Math.abs(currentMag - 9.8) > 1.1) {
          movingDetected = true;
        }
      }

      // 3. Fallback to rotation rate
      if (!movingDetected && event.rotationRate) {
        const alpha = Math.abs(event.rotationRate.alpha || 0);
        const beta = Math.abs(event.rotationRate.beta || 0);
        const gamma = Math.abs(event.rotationRate.gamma || 0);
        const rotMag = Math.sqrt(alpha * alpha + beta * beta + gamma * gamma);
        if (rotMag > 15) {
          movingDetected = true;
          detectedIntensity = Math.max(detectedIntensity, Math.min(100, Math.round(rotMag * 1.5)));
        }
      }

      setLastEventTime(now);
      currentIntensityRef.current = detectedIntensity;
      setMotionIntensity(detectedIntensity);

      if (movingDetected) {
        lastMotionTimestamp.current = now;
        if (!isMovingRef.current) {
          isMovingRef.current = true;
          setIsMoving(true);
        }
      }
    };

    window.addEventListener('devicemotion', handleMotionEvent);

    // ユーザー要件: 稼働率の計算は稼働強度の累積と時間にて計算する
    // 毎秒稼働強度を累積し、経過秒数で割ることで「その作業区間の累計平均稼働率」を厳密に計算
    const secondTimer = setInterval(() => {
      const now = Date.now();
      setTotalSeconds((t) => t + 1);

      const hasRealMotionRecently = now - lastMotionTimestamp.current < 2500 && currentIntensityRef.current > 0;
      const targetBaseline = calculateCategoryBaselineRate(categoryIdRef.current, taskNameRef.current);

      let tickIntensity = 0;

      if (hasRealMotionRecently) {
        // 実機加速度センサーによる実測強度
        tickIntensity = currentIntensityRef.current;
        isMovingRef.current = tickIntensity >= 20;
        setIsMoving(tickIntensity >= 20);
        if (tickIntensity >= 20) {
          setActiveSeconds((s) => s + 1);
        }
      } else if (isSimulatingRef.current) {
        // 加速度センサー非搭載環境・シミュレーション時の実態即時計算
        // 人間の自然な作業リズム: 85%の時間は活動、15%の時間は静止・着座
        const isPauseTick = Math.random() < 0.15;
        if (isPauseTick) {
          tickIntensity = Math.floor(Math.random() * 10); // 一時停止 0〜9%
          isMovingRef.current = false;
          setIsMoving(false);
        } else {
          // カテゴリ基準値に自然な揺らぎを加えた動作強度
          const jitter = Math.floor(Math.random() * 16) - 8;
          tickIntensity = Math.min(96, Math.max(15, targetBaseline + jitter));
          isMovingRef.current = true;
          setIsMoving(true);
          setActiveSeconds((s) => s + 1);
        }
      } else {
        // 静置・非稼働状態
        tickIntensity = 0;
        isMovingRef.current = false;
        setIsMoving(false);
      }

      setMotionIntensity(tickIntensity);
      cumulativeIntensityRef.current += tickIntensity;
      setCumulativeIntensity(cumulativeIntensityRef.current);
    }, 1000);

    return () => {
      window.removeEventListener('devicemotion', handleMotionEvent);
      clearInterval(secondTimer);
    };
  }, [isTracking]);

  // 稼働強度の累積と時間にて稼働率（0-100%）を算出（100%固定バグを根絶）
  const motionPercentage = calculateIntensityOperatingRate(
    cumulativeIntensity,
    totalSeconds,
    categoryId,
    taskName
  );

  const resetTracker = useCallback(() => {
    setActiveSeconds(0);
    setTotalSeconds(0);
    cumulativeIntensityRef.current = 0;
    setCumulativeIntensity(0);
    currentIntensityRef.current = 0;
    setIsMoving(false);
    setMotionIntensity(0);
  }, []);

  return {
    isSupported,
    permissionGranted,
    isMoving,
    motionIntensity,
    activeSeconds,
    totalSeconds,
    cumulativeIntensity,
    motionPercentage,
    isSimulating,
    lastEventTime,
    requestPermission,
    toggleSimulation,
    setSimulationState,
    resetTracker,
  };
}
