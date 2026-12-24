import {
  buildInitialCatalogPayload,
  type EquipmentDTO,
  type OccurrenceStatus,
  type OriginMode,
  type ProblemDTO,
  type ProcedureDTO,
  type SectorDTO,
  type SyncEntityType,
  type SyncOperationType,
  type SyncStatus,
  type DiagnosticResult,
  type DiagnosticSessionStatus,
} from '@sos-igreja/shared';
import Dexie, { type Table } from 'dexie';

export interface LocalProfile {
  key: 'current';
  displayName: string;
  churchName: string;
  mode: 'none' | 'authenticated';
  serviceAlertsEnabled: boolean;
  reducedMotion: boolean;
  activeChurchId: string | null;
  activeChurchRole: string | null;
  activeChurchLogoUrl?: string | null;
  userId: string | null;
  userEmail: string | null;
  avatarUrl?: string | null;
  isPlatformAdmin: boolean;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface LocalOccurrence {
  id: string;
  churchId: string | null;
  sectorId: string;
  problemId: string | null;
  customProblemTitle: string | null;
  equipmentId: string | null;
  equipmentLabel: string | null;
  sourceOccurrenceId: string | null;
  originMode: OriginMode;
  description: string;
  status: OccurrenceStatus;
  resolutionSummary: string | null;
  occurredAt: string;
  version: number;
  serverSeq: number;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface LocalDiagnosticSession {
  id: string;
  churchId: string | null;
  occurrenceId: string;
  procedureId: string;
  procedureVersionId: string;
  status: DiagnosticSessionStatus;
  currentStepKey: string;
  result: DiagnosticResult | null;
  resultNotes: string | null;
  startedAt: string;
  completedAt: string | null;
  version: number;
  serverSeq: number;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface LocalDiagnosticAnswer {
  id: string;
  churchId: string | null;
  sessionId: string;
  stepKey: string;
  stepTitle: string;
  questionText: string;
  optionKey: string;
  optionLabel: string;
  isInvalidated: boolean;
  answeredAt: string;
  version: number;
  serverSeq: number;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
}

export interface LocalOccurrenceEvent {
  id: string;
  churchId: string | null;
  occurrenceId: string;
  eventType: string;
  payload: Record<string, unknown>;
  serverSeq: number;
  syncStatus: SyncStatus;
  createdAt: string;
}

export interface LocalSyncQueueItem {
  id: string;
  idempotencyKey: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperationType;
  payload: Record<string, unknown>;
  baseVersion: number | null;
  clientUpdatedAt: string;
  attempts: number;
  status: SyncStatus;
  lastError: string | null;
  nextRetryAt: string | null;
  createdAt: string;
}

export interface LocalSyncConflict {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operationId: string;
  localSnapshot: Record<string, unknown>;
  serverSnapshot: Record<string, unknown>;
  serverVersion: number;
  message: string;
  resolved: boolean;
  createdAt: string;
}

export interface LocalMeta {
  key: string;
  value: string;
}

export class SosIgrejaDatabase extends Dexie {
  profile!: Table<LocalProfile, string>;
  sectors!: Table<SectorDTO, string>;
  equipment!: Table<EquipmentDTO, string>;
  problems!: Table<ProblemDTO, string>;
  procedures!: Table<ProcedureDTO, string>;
  occurrences!: Table<LocalOccurrence, string>;
  diagnosticSessions!: Table<LocalDiagnosticSession, string>;
  diagnosticAnswers!: Table<LocalDiagnosticAnswer, string>;
  occurrenceEvents!: Table<LocalOccurrenceEvent, string>;
  syncQueue!: Table<LocalSyncQueueItem, string>;
  syncConflicts!: Table<LocalSyncConflict, string>;
  meta!: Table<LocalMeta, string>;

  constructor(name = 'sos_igreja_db') {
    super(name);
    this.version(1).stores({
      profile: 'key',
      sectors: 'id, slug, category, sortOrder',
      equipment: 'id, sectorId, name',
      problems: 'id, sectorId, frequencyScore',
      procedures: 'id, sectorId, problemId, version',
      occurrences: 'id, churchId, sectorId, problemId, status, occurredAt, syncStatus, deletedAt',
      diagnosticSessions: 'id, occurrenceId, procedureId, status, updatedAt, syncStatus',
      diagnosticAnswers: 'id, sessionId, stepKey, isInvalidated, answeredAt',
      occurrenceEvents: 'id, occurrenceId, createdAt',
      syncQueue: 'id, idempotencyKey, status, entityType, entityId, createdAt',
      syncConflicts: 'id, entityType, entityId, resolved, createdAt',
      meta: 'key',
    });
  }
}

export const db = new SosIgrejaDatabase();

export const DEFAULT_PROFILE: LocalProfile = {
  key: 'current',
  displayName: '',
  churchName: '',
  mode: 'none',
  serviceAlertsEnabled: true,
  reducedMotion: false,
  activeChurchId: null,
  activeChurchRole: null,
  activeChurchLogoUrl: null,
  userId: null,
  userEmail: null,
  avatarUrl: null,
  isPlatformAdmin: false,
  onboardingCompleted: false,
  updatedAt: new Date().toISOString(),
};

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export async function ensureLocalBootstrap(
  database: SosIgrejaDatabase = db,
): Promise<LocalProfile> {
  let resolvedProfile: LocalProfile = { ...DEFAULT_PROFILE, updatedAt: new Date().toISOString() };

  await database.transaction(
    'rw',
    [database.profile, database.sectors, database.equipment, database.problems, database.procedures, database.meta],
    async () => {
      const existingProfile = await database.profile.get('current');
      if (!existingProfile) {
        await database.profile.put(resolvedProfile);
      } else if ((existingProfile.mode as string) !== 'authenticated' || !existingProfile.userId) {
        // Migra qualquer perfil legado de acesso simplificado/visitante para exigir login
        resolvedProfile = {
          ...DEFAULT_PROFILE,
          serviceAlertsEnabled: existingProfile.serviceAlertsEnabled ?? true,
          reducedMotion: existingProfile.reducedMotion ?? false,
          mode: 'none',
          onboardingCompleted: false,
          updatedAt: new Date().toISOString(),
        };
        await database.profile.put(resolvedProfile);
      } else {
        resolvedProfile = existingProfile;
      }

      const sectorCount = await database.sectors.count();
      if (sectorCount === 0) {
        const seed = buildInitialCatalogPayload();
        await database.sectors.bulkPut(seed.sectors);
        await database.equipment.bulkPut(seed.equipment);
        await database.problems.bulkPut(seed.problems);
        await database.procedures.bulkPut(seed.procedures);
        await database.meta.put({ key: 'catalogUpdatedAt', value: seed.generatedAt });
        await database.meta.put({ key: 'catalogSchemaVersion', value: String(seed.schemaVersion) });
      }
    },
  );

  return resolvedProfile;
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }
  try {
    let persisted = false;
    if (navigator.storage.persisted) {
      persisted = await withTimeout(navigator.storage.persisted(), 2000, false);
    }
    if (!persisted && navigator.storage.persist) {
      persisted = await withTimeout(navigator.storage.persist(), 2000, false);
    }
    let usageBytes: number | undefined;
    let quotaBytes: number | undefined;
    if (navigator.storage.estimate) {
      const est = await withTimeout(navigator.storage.estimate(), 2000, null);
      if (est) {
        usageBytes = est.usage;
        quotaBytes = est.quota;
      }
    }
    return { supported: true, persisted, usageBytes, quotaBytes };
  } catch {
    return { supported: false, persisted: false };
  }
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
