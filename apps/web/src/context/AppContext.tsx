import type { NetworkSyncIndicator } from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_PROFILE,
  db,
  ensureLocalBootstrap,
  requestPersistentStorage,
  type LocalProfile,
} from '../db/local-db';
import { runSmartSync, type SyncRunResult } from '../services/sync';

interface AppContextValue {
  ready: boolean;
  profile: LocalProfile;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncError: string | null;
  lastSyncAt: string | null;
  pendingSyncCount: number;
  unresolvedConflictsCount: number;
  indicator: NetworkSyncIndicator;
  activeDiagnosticInProgress: boolean;
  setActiveDiagnosticInProgress: (value: boolean) => void;
  updateProfile: (patch: Partial<LocalProfile>) => Promise<void>;
  triggerSync: (force?: boolean) => Promise<SyncRunResult>;
  storageStatus: { supported: boolean; persisted: boolean; usageBytes?: number; quotaBytes?: number } | null;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [activeDiagnosticInProgress, setActiveDiagnosticInProgress] = useState(false);
  const [storageStatus, setStorageStatus] = useState<AppContextValue['storageStatus']>(null);

  const profileRow = useLiveQuery(() => db.profile.get('current'), []);
  const pendingSyncCount = useLiveQuery(
    () => db.syncQueue.where('status').anyOf('pending', 'syncing', 'failed').count(),
    [],
    0,
  );
  const unresolvedConflictsCount = useLiveQuery(
    () => db.syncConflicts.filter((c) => !c.resolved).count(),
    [],
    0,
  );
  const lastSyncMeta = useLiveQuery(() => db.meta.get('lastSyncAt'), []);

  const profile = profileRow ?? DEFAULT_PROFILE;

  const triggerSync = useCallback(
    async (force = false): Promise<SyncRunResult> => {
      setIsSyncing(true);
      setLastSyncError(null);
      try {
        const result = await runSmartSync(db, { force, activeDiagnosticInProgress });
        if (result.status === 'error' && result.error) {
          setLastSyncError(result.error);
        }
        return result;
      } finally {
        setIsSyncing(false);
      }
    },
    [activeDiagnosticInProgress],
  );

  // Bootstrap local IndexedDB catalog & persistent storage once on app start
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await ensureLocalBootstrap(db);
        const persist = await requestPersistentStorage();
        if (mounted) {
          setStorageStatus(persist);
          setReady(true);
        }
        // Single sync attempt on app open when online (NO continuous polling!)
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          void runSmartSync(db, { activeDiagnosticInProgress: false });
        }
      } catch (err) {
        console.error('Erro ao inicializar banco local:', err);
        if (mounted) setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Listen to browser online/offline events while app is open (no polling, no background worker)
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void triggerSync(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [triggerSync]);

  // Apply reduced motion preference
  useEffect(() => {
    if (profile.reducedMotion) {
      document.documentElement.classList.add('reduced-motion');
    } else {
      document.documentElement.classList.remove('reduced-motion');
    }
  }, [profile.reducedMotion]);

  const updateProfile = useCallback(async (patch: Partial<LocalProfile>) => {
    const current = (await db.profile.get('current')) ?? DEFAULT_PROFILE;
    await db.profile.put({
      ...current,
      ...patch,
      key: 'current',
      updatedAt: new Date().toISOString(),
    });
  }, []);

  const indicator: NetworkSyncIndicator = (() => {
    if (!isOnline) return 'offline';
    if (isSyncing) return 'sincronizando';
    if (lastSyncError || unresolvedConflictsCount > 0) return 'falha';
    if (pendingSyncCount > 0) return 'pendente';
    if (profile.mode === 'authenticated' && lastSyncMeta?.value) return 'sincronizado';
    return 'conectado';
  })();

  return (
    <AppContext.Provider
      value={{
        ready,
        profile,
        isOnline,
        isSyncing,
        lastSyncError,
        lastSyncAt: lastSyncMeta?.value ?? null,
        pendingSyncCount,
        unresolvedConflictsCount,
        indicator,
        activeDiagnosticInProgress,
        setActiveDiagnosticInProgress,
        updateProfile,
        triggerSync,
        storageStatus,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
