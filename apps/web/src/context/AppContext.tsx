import type { NetworkSyncIndicator } from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_PROFILE,
  applyLocalDataScopeTransition,
  clearChurchScopedLocalData,
  db,
  ensureLocalBootstrap,
  requestPersistentStorage,
  type LocalProfile,
} from '../db/local-db';
import {
  apiRequest,
  getStoredTokens,
  onAuthExpired,
  refreshSessionInBackground,
  setStoredTokens,
} from '../services/api';
import { runSmartSync, type SyncRunResult } from '../services/sync';

export function isSessionAuthenticated(
  profile: LocalProfile,
  tokens: { accessToken: string | null; refreshToken: string | null } = getStoredTokens(),
): boolean {
  return (
    profile.mode === 'authenticated' &&
    Boolean(profile.userId) &&
    Boolean(tokens.refreshToken || tokens.accessToken)
  );
}

interface AppContextValue {
  ready: boolean;
  profile: LocalProfile;
  isAuthenticated: boolean;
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
  logout: () => Promise<void>;
  triggerSync: (force?: boolean) => Promise<SyncRunResult>;
  storageStatus: { supported: boolean; persisted: boolean; usageBytes?: number; quotaBytes?: number } | null;
}

const AppContext = createContext<AppContextValue | null>(null);

const BOOTSTRAP_TIMEOUT_MS = 4000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [initialProfile, setInitialProfile] = useState<LocalProfile | null>(null);
  const [authRevision, setAuthRevision] = useState(0);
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

  const profile = profileRow ?? initialProfile ?? DEFAULT_PROFILE;
  // authRevision força reavaliação quando tokens do localStorage mudam (login/logout/401)
  const isAuthenticated = authRevision >= 0 && isSessionAuthenticated(profile);

  const clearLocalSession = useCallback(async () => {
    setStoredTokens(null, null);
    const current = (await db.profile.get('current').catch(() => null)) ?? DEFAULT_PROFILE;
    const cleared: LocalProfile = {
      ...DEFAULT_PROFILE,
      serviceAlertsEnabled: current.serviceAlertsEnabled,
      reducedMotion: current.reducedMotion,
      mode: 'none',
      onboardingCompleted: false,
      updatedAt: new Date().toISOString(),
    };
    // Remove ocorrências, diagnósticos e fila de sincronização da conta que saiu
    await clearChurchScopedLocalData(db).catch(() => undefined);
    await db.profile.put(cleared).catch(() => undefined);
    setInitialProfile(cleared);
    setAuthRevision((v) => v + 1);
  }, []);

  const logout = useCallback(async () => {
    const { refreshToken } = getStoredTokens();
    // Limpa localmente primeiro para resposta imediata mesmo offline
    await clearLocalSession();
    if (refreshToken && (typeof navigator === 'undefined' || navigator.onLine)) {
      void apiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
        skipAuth: true,
        timeoutMs: 8000,
      }).catch(() => undefined);
    }
  }, [clearLocalSession]);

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

  // Escuta expiração explícita (401/403 no /auth/refresh) para encerrar sessão inválida
  useEffect(() => {
    return onAuthExpired(() => {
      void clearLocalSession();
    });
  }, [clearLocalSession]);

  // Bootstrap local IndexedDB catalog once on app start — NUNCA bloqueia em rede ou navigator.storage.persist()!
  useEffect(() => {
    let mounted = true;

    const bootstrapWithTimeout = Promise.race<LocalProfile | null>([
      ensureLocalBootstrap(db),
      new Promise<null>((resolve) => {
        setTimeout(() => {
          console.warn('Bootstrap local excedeu o tempo limite; liberando interface.');
          resolve(null);
        }, BOOTSTRAP_TIMEOUT_MS);
      }),
    ]);

    (async () => {
      let loadedProfile: LocalProfile | null = null;
      try {
        loadedProfile = await bootstrapWithTimeout;
        if (mounted && loadedProfile) {
          setInitialProfile(loadedProfile);
        }
      } catch (err) {
        console.error('Erro ao inicializar banco local:', err);
      } finally {
        if (mounted) {
          setReady(true);
        }
      }

      // Storage persistence e sync rodam SEMPRE em segundo plano após liberar a UI
      void requestPersistentStorage()
        .then((persist) => {
          if (mounted) setStorageStatus(persist);
        })
        .catch(() => undefined);

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        void (async () => {
          if (loadedProfile && isSessionAuthenticated(loadedProfile)) {
            await refreshSessionInBackground();
          }
          await runSmartSync(db, { activeDiagnosticInProgress: false });
        })().catch(() => undefined);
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
      void refreshSessionInBackground().then(() => triggerSync(false));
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
    const next: LocalProfile = {
      ...current,
      ...patch,
      key: 'current',
      updatedAt: new Date().toISOString(),
    };
    // Login, verificação de e-mail ou troca de igreja/usuário: garante que nenhum
    // registro de outra conta ou igreja permaneça visível neste dispositivo.
    const scopeChanged =
      (current.userId ?? null) !== (next.userId ?? null) ||
      (current.activeChurchId ?? null) !== (next.activeChurchId ?? null) ||
      current.mode !== next.mode;
    if (scopeChanged) {
      await applyLocalDataScopeTransition(current, next, db).catch(() => undefined);
    }
    await db.profile.put(next);
    setInitialProfile(next);
    setAuthRevision((v) => v + 1);
  }, []);

  const indicator: NetworkSyncIndicator = (() => {
    if (!isOnline) return 'offline';
    if (isSyncing) return 'sincronizando';
    if (lastSyncError || unresolvedConflictsCount > 0) return 'falha';
    if (pendingSyncCount > 0) return 'pendente';
    if (isAuthenticated && lastSyncMeta?.value) return 'sincronizado';
    return 'conectado';
  })();

  return (
    <AppContext.Provider
      value={{
        ready,
        profile,
        isAuthenticated,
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
        logout,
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
