import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { subscribeToAllUsers } from '../services/firestoreSync';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'worker';
  workerNumber?: string;
  lastActiveAt?: number;
  createdAt?: number;
}

interface AuthContextType {
  user: FirebaseUser | null;
  userProfile: UserProfile;
  isAdmin: boolean;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateWorkerProfile: (name: string, workerNumber: string) => Promise<void>;
  selectRegisteredWorker: (worker: UserProfile) => Promise<void>;
  registeredWorkers: UserProfile[];
  workerDisplayName: string;
}

const ADMIN_EMAIL = 'taizo.ansin.hg@gmail.com';
const STORAGE_KEYS = {
  WORKER_ID: 'chronolog_active_worker_id',
  WORKER_NAME: 'chronolog_local_worker_info',
  WORKER_NUMBER: 'chronolog_local_worker_number',
  WORKER_ROLE: 'chronolog_local_worker_role',
  USERS_CACHE: 'chronolog_cached_registered_users',
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [registeredWorkers, setRegisteredWorkers] = useState<UserProfile[]>(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEYS.USERS_CACHE);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  // 以前使用していたアカウント情報を引き出し使用する (Googleアカウントなしでも自動継続)
  // 例題・ダミー名前は勝手に作成しない
  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    try {
      const savedId = localStorage.getItem(STORAGE_KEYS.WORKER_ID);
      const savedName = localStorage.getItem(STORAGE_KEYS.WORKER_NAME);
      const savedNumber = localStorage.getItem(STORAGE_KEYS.WORKER_NUMBER);
      const savedRole = (localStorage.getItem(STORAGE_KEYS.WORKER_ROLE) as 'admin' | 'worker') || 'worker';

      // 過去の自動生成されたダミー値「作業員」は引き継がず空にする
      const cleanName = savedName && savedName.trim() !== '作業員' ? savedName.trim() : '';

      if (cleanName) {
        const id = savedId || `worker_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        if (!savedId) localStorage.setItem(STORAGE_KEYS.WORKER_ID, id);
        return {
          id,
          name: cleanName,
          workerNumber: savedNumber || '',
          role: savedRole,
          email: '',
          lastActiveAt: Date.now(),
          createdAt: Date.now(),
        };
      }
    } catch {}

    // 初回起動時: 例題やダミーデータは勝手に生成しない（未設定として開始）
    const initialId = `worker_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    return {
      id: initialId,
      name: '',
      workerNumber: '',
      role: 'worker',
      email: '',
      lastActiveAt: Date.now(),
      createdAt: Date.now(),
    };
  });

  // Subscribe to all registered users from Firestore so workers can see registered accounts
  useEffect(() => {
    const unsub = subscribeToAllUsers((users) => {
      setRegisteredWorkers(users);
      // If current active worker matches one in Firestore, sync any updates (like employee number changed by admin)
      setUserProfile((curr) => {
        const match = users.find((u) => u.id === curr.id || (u.name === curr.name && u.workerNumber === curr.workerNumber));
        if (match) {
          const synced: UserProfile = {
            ...curr,
            id: match.id,
            name: match.name,
            workerNumber: match.workerNumber || curr.workerNumber,
            role: match.role || curr.role,
          };
          try {
            localStorage.setItem(STORAGE_KEYS.WORKER_ID, synced.id);
            localStorage.setItem(STORAGE_KEYS.WORKER_NAME, synced.name);
            localStorage.setItem(STORAGE_KEYS.WORKER_NUMBER, synced.workerNumber || '');
            localStorage.setItem(STORAGE_KEYS.WORKER_ROLE, synced.role);
          } catch {}
          return synced;
        }
        return curr;
      });
    });

    return () => unsub();
  }, []);

  // Googleアカウントでログインした際に、端末キャッシュを使用せずFirestoreから登録情報（氏名・社員番号）を直接引き継ぐ
  const syncGoogleUserProfileDirectly = async (currentUser: FirebaseUser) => {
    try {
      const isTargetAdmin = currentUser.email === ADMIN_EMAIL;
      const userDocRef = doc(db, 'users', currentUser.uid);
      const snap = await getDoc(userDocRef);

      let resolvedProfile: UserProfile;

      if (snap.exists()) {
        const data = snap.data() as Partial<UserProfile>;
        resolvedProfile = {
          id: currentUser.uid,
          name: data.name || currentUser.displayName || '',
          email: currentUser.email || '',
          role: isTargetAdmin ? 'admin' : (data.role || 'worker'),
          workerNumber: data.workerNumber || '',
          lastActiveAt: Date.now(),
          createdAt: data.createdAt || Date.now(),
        };
        await setDoc(userDocRef, { lastActiveAt: Date.now() }, { merge: true });
      } else {
        // 管理者が事前にメールアドレスで登録していた場合、その氏名・社員番号を引き継ぐ
        let matchedByEmail: UserProfile | null = null;
        if (currentUser.email) {
          try {
            const q = query(collection(db, 'users'), where('email', '==', currentUser.email));
            const querySnap = await getDocs(q);
            if (!querySnap.empty) {
              const d = querySnap.docs[0].data() as UserProfile;
              matchedByEmail = { ...d, id: querySnap.docs[0].id };
            }
          } catch (e) {
            console.warn('Email lookup failed:', e);
          }
        }

        if (matchedByEmail) {
          resolvedProfile = {
            id: currentUser.uid,
            name: matchedByEmail.name || currentUser.displayName || '',
            email: currentUser.email || '',
            role: isTargetAdmin ? 'admin' : (matchedByEmail.role || 'worker'),
            workerNumber: matchedByEmail.workerNumber || '',
            lastActiveAt: Date.now(),
            createdAt: matchedByEmail.createdAt || Date.now(),
          };
        } else {
          resolvedProfile = {
            id: currentUser.uid,
            name: currentUser.displayName || '',
            email: currentUser.email || '',
            role: isTargetAdmin ? 'admin' : 'worker',
            workerNumber: '',
            lastActiveAt: Date.now(),
            createdAt: Date.now(),
          };
        }
        await setDoc(userDocRef, resolvedProfile, { merge: true });
      }

      // キャッシュを一切介さずFirestoreから直接取得したプロファイルを直ちにセット
      setUserProfile(resolvedProfile);

      // 最新のFirestore内容でlocalStorageを更新
      try {
        localStorage.setItem(STORAGE_KEYS.WORKER_ID, resolvedProfile.id);
        localStorage.setItem(STORAGE_KEYS.WORKER_NAME, resolvedProfile.name);
        localStorage.setItem(STORAGE_KEYS.WORKER_NUMBER, resolvedProfile.workerNumber || '');
        localStorage.setItem(STORAGE_KEYS.WORKER_ROLE, resolvedProfile.role);
      } catch {}
    } catch (err) {
      console.error('Direct cloud sync failed for Google user:', err);
    }
  };

  // Track Firebase Auth state (Google Login if used)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        await syncGoogleUserProfileDirectly(currentUser);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    try {
      const res = await signInWithPopup(auth, googleProvider);
      if (res.user) {
        // キャッシュを使用せず即座にクラウドから登録情報を直接引き継ぎ
        await syncGoogleUserProfileDirectly(res.user);
      }
    } catch (err) {
      console.error('Google Sign in failed:', err);
      handleFirestoreError(err, OperationType.GET, 'auth/signIn');
    }
  };

  const signOutUser = async () => {
    try {
      await signOut(auth);
      setUser(null);
      // 利用者情報の引き継ぎをリセットし、別ユーザーとの混在を防止
      const newId = `worker_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const cleanProfile: UserProfile = {
        id: newId,
        name: '',
        workerNumber: '',
        role: 'worker',
        email: '',
        lastActiveAt: Date.now(),
        createdAt: Date.now(),
      };
      setUserProfile(cleanProfile);
      try {
        localStorage.removeItem(STORAGE_KEYS.WORKER_ID);
        localStorage.removeItem(STORAGE_KEYS.WORKER_NAME);
        localStorage.removeItem(STORAGE_KEYS.WORKER_NUMBER);
        localStorage.removeItem(STORAGE_KEYS.WORKER_ROLE);
      } catch {}
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  // Switch to a registered worker profile (以前使用したアカウントまたは管理者登録作業員を選択)
  const selectRegisteredWorker = async (worker: UserProfile) => {
    const updated: UserProfile = {
      ...worker,
      lastActiveAt: Date.now(),
    };
    setUserProfile(updated);
    try {
      localStorage.setItem(STORAGE_KEYS.WORKER_ID, updated.id);
      localStorage.setItem(STORAGE_KEYS.WORKER_NAME, updated.name);
      localStorage.setItem(STORAGE_KEYS.WORKER_NUMBER, updated.workerNumber || '');
      localStorage.setItem(STORAGE_KEYS.WORKER_ROLE, updated.role || 'worker');
    } catch {}

    // Update lastActiveAt in Firestore
    try {
      const userDocRef = doc(db, 'users', updated.id);
      await setDoc(userDocRef, { lastActiveAt: Date.now() }, { merge: true });
    } catch (e) {
      console.warn('Could not sync lastActiveAt to Firestore:', e);
    }
  };

  // Update current worker profile (名前・社員番号の登録変更)
  const updateWorkerProfile = async (name: string, workerNumber: string) => {
    const updated: UserProfile = {
      ...userProfile,
      name: name.trim(),
      workerNumber: workerNumber.trim(),
      lastActiveAt: Date.now(),
    };
    setUserProfile(updated);
    try {
      localStorage.setItem(STORAGE_KEYS.WORKER_ID, updated.id);
      localStorage.setItem(STORAGE_KEYS.WORKER_NAME, updated.name);
      localStorage.setItem(STORAGE_KEYS.WORKER_NUMBER, updated.workerNumber || '');
      localStorage.setItem(STORAGE_KEYS.WORKER_ROLE, updated.role || 'worker');
    } catch {}

    // Persist to Firestore users collection
    try {
      const userDocRef = doc(db, 'users', updated.id);
      await setDoc(userDocRef, updated, { merge: true });
    } catch (err) {
      console.warn('Could not update profile to Firestore:', err);
    }
  };

  // 管理者権限: 管理者アカウントでのGoogleログインを必須とする
  const isAdmin = Boolean(
    user && (user.email === ADMIN_EMAIL || userProfile?.role === 'admin')
  );

  const workerDisplayName = userProfile?.name || user?.displayName || '';

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        isAdmin,
        loading,
        signInWithGoogle,
        signOutUser,
        updateWorkerProfile,
        selectRegisteredWorker,
        registeredWorkers,
        workerDisplayName,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
