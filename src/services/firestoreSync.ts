import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  limit,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { TimeLog } from '../types';
import { UserProfile } from '../contexts/AuthContext';

export interface CloudDailyReport {
  id: string;
  userId: string;
  workerName: string;
  reportDate: string; // e.g. '2026-11-07'
  totalWorkMinutes: number;
  transitMinutes: number;
  breakMinutes: number;
  totalMinutes: number;
  avgMotionPercentage?: number;
  reportText: string;
  createdAt: number;
}

export interface CloudWorkLog {
  id: string;
  userId: string;
  workerName: string;
  categoryId: string;
  taskName: string;
  startTime: number;
  endTime: number;
  durationMinutes: number;
  memo: string;
  location?: string;
  workNumber?: string;
  motionPercentage?: number;
  tags?: string[];
  coordinates?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
  createdAt: number;
  dateString: string;
}

// Format date into YYYY-MM-DD
export function getDateString(timestamp: number | Date): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Sync a single TimeLog to Firestore
 */
export async function syncWorkLogToCloud(
  log: TimeLog,
  userId: string,
  workerName: string
): Promise<void> {
  const path = 'workLogs';
  try {
    const cloudLog: CloudWorkLog = {
      id: log.id,
      userId,
      workerName: workerName || '未設定',
      categoryId: log.categoryId,
      taskName: log.taskName,
      startTime: log.startTime,
      endTime: log.endTime,
      durationMinutes: log.durationMinutes,
      memo: log.memo || '',
      location: log.location || '',
      workNumber: log.workNumber || '',
      ...(log.motionPercentage !== undefined ? { motionPercentage: log.motionPercentage } : {}),
      ...(log.tags && log.tags.length > 0 ? { tags: log.tags } : {}),
      ...(log.coordinates
        ? {
            coordinates: {
              latitude: log.coordinates.latitude,
              longitude: log.coordinates.longitude,
              ...(log.coordinates.accuracy !== undefined
                ? { accuracy: log.coordinates.accuracy }
                : {}),
            },
          }
        : {}),
      createdAt: Date.now(),
      dateString: getDateString(log.startTime),
    };

    const docRef = doc(db, path, log.id);
    await setDoc(docRef, cloudLog, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Delete a single TimeLog from Firestore
 */
export async function deleteWorkLogFromCloud(logId: string): Promise<void> {
  const path = 'workLogs';
  try {
    const docRef = doc(db, path, logId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Submit / sync a daily report to Firestore
 */
export async function syncDailyReportToCloud(
  report: Omit<CloudDailyReport, 'id' | 'createdAt'>,
  userId: string,
  workerName: string
): Promise<string> {
  const path = 'dailyReports';
  try {
    const reportId = `${userId}_${report.reportDate}_${Date.now()}`;
    const payload: CloudDailyReport = {
      ...report,
      id: reportId,
      userId,
      workerName: workerName || '未設定',
      createdAt: Date.now(),
    };

    const docRef = doc(db, path, reportId);
    await setDoc(docRef, payload, { merge: true });
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return '';
  }
}

/**
 * Admin listener: Subscribe to all workers' daily reports
 */
export function subscribeToAllDailyReports(
  onData: (reports: CloudDailyReport[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'dailyReports';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const reports = snapshot.docs.map((d) => d.data() as CloudDailyReport);
      onData(reports);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/**
 * Admin listener: Subscribe to all workers' work logs
 */
export function subscribeToAllWorkLogs(
  onData: (logs: CloudWorkLog[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'workLogs';
  const q = query(collection(db, path), orderBy('startTime', 'desc'), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const logs = snapshot.docs.map((d) => d.data() as CloudWorkLog);
      onData(logs);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/**
 * Worker dual-sync listener: Subscribe to this worker's own work logs across Web and Native App
 */
export function subscribeToWorkerWorkLogs(
  userId: string,
  onData: (logs: TimeLog[], fromCache: boolean) => void,
  onError?: (err: unknown) => void
) {
  const path = 'workLogs';
  const q = query(
    collection(db, path),
    where('userId', '==', userId),
    limit(300)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const mapped: TimeLog[] = snapshot.docs
        .map((d) => {
          const data = d.data() as CloudWorkLog;
          return {
            id: data.id || d.id,
            categoryId: data.categoryId,
            taskName: data.taskName,
            startTime: data.startTime,
            endTime: data.endTime,
            durationMinutes: data.durationMinutes,
            memo: data.memo || '',
            location: data.location || undefined,
            workNumber: data.workNumber || undefined,
            motionPercentage: data.motionPercentage,
            tags: data.tags,
            coordinates: data.coordinates,
          } as TimeLog;
        })
        .filter((l) => !l.id.startsWith('sample-'))
        .sort((a, b) => b.startTime - a.startTime);

      onData(mapped, snapshot.metadata.fromCache);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Admin query: Fetch all workers' work logs within an explicit startTime timestamp range
 */
export async function fetchWorkLogsByDateRange(
  startMs: number,
  endMs: number
): Promise<CloudWorkLog[]> {
  const path = 'workLogs';
  try {
    const q = query(
      collection(db, path),
      where('startTime', '>=', startMs),
      where('startTime', '<=', endMs),
      orderBy('startTime', 'asc')
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as CloudWorkLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

/**
 * Listener: Subscribe to all registered users / workers (accessible without Google account)
 */
export function subscribeToAllUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'users';
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const users = snapshot.docs.map((d) => d.data() as UserProfile);
      try {
        localStorage.setItem('chronolog_cached_registered_users', JSON.stringify(users));
      } catch {}
      onData(users);
    },
    (error) => {
      if (onError) onError(error);
      // Fallback to local cache if network is unavailable
      try {
        const cached = localStorage.getItem('chronolog_cached_registered_users');
        if (cached) onData(JSON.parse(cached));
      } catch {}
    }
  );
}

/**
 * Admin action: Update worker profile (name, employee number, role)
 */
export async function updateWorkerProfileByAdmin(
  userId: string,
  data: { name: string; workerNumber: string; role?: 'worker' | 'admin'; email?: string }
): Promise<void> {
  const path = 'users';
  try {
    const docRef = doc(db, path, userId);
    await setDoc(
      docRef,
      {
        name: data.name,
        workerNumber: data.workerNumber,
        ...(data.role ? { role: data.role } : {}),
        ...(data.email !== undefined ? { email: data.email } : {}),
        updatedAt: Date.now(),
      },
      { merge: true }
    );
    try {
      const cachedStr = localStorage.getItem('chronolog_cached_registered_users');
      if (cachedStr) {
        const cached: UserProfile[] = JSON.parse(cachedStr);
        const updated = cached.map((u) =>
          u.id === userId
            ? {
                ...u,
                name: data.name,
                workerNumber: data.workerNumber,
                ...(data.role ? { role: data.role } : {}),
                ...(data.email !== undefined ? { email: data.email } : {}),
              }
            : u
        );
        localStorage.setItem('chronolog_cached_registered_users', JSON.stringify(updated));
      }
    } catch {}
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Admin action: Create/register a new worker profile
 */
export async function createWorkerByAdmin(
  data: { name: string; workerNumber: string; role?: 'worker' | 'admin'; email?: string }
): Promise<string> {
  const path = 'users';
  try {
    const newId = `worker_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const docRef = doc(db, path, newId);
    const newProfile: UserProfile = {
      id: newId,
      name: data.name,
      workerNumber: data.workerNumber,
      role: data.role || 'worker',
      email: data.email || '',
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    };
    await setDoc(docRef, newProfile);
    try {
      const cachedStr = localStorage.getItem('chronolog_cached_registered_users');
      const cached: UserProfile[] = cachedStr ? JSON.parse(cachedStr) : [];
      const updated = [...cached.filter((u) => u.id !== newId), newProfile];
      localStorage.setItem('chronolog_cached_registered_users', JSON.stringify(updated));
    } catch {}
    return newId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return '';
  }
}

/**
 * Admin action: Delete a worker profile
 */
export async function deleteWorkerByAdmin(userId: string): Promise<boolean> {
  const path = 'users';
  try {
    const docRef = doc(db, path, userId);
    await deleteDoc(docRef);
    try {
      const cachedStr = localStorage.getItem('chronolog_cached_registered_users');
      if (cachedStr) {
        const cached: UserProfile[] = JSON.parse(cachedStr);
        const updated = cached.filter((u) => u.id !== userId);
        localStorage.setItem('chronolog_cached_registered_users', JSON.stringify(updated));
      }
    } catch {}
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}

