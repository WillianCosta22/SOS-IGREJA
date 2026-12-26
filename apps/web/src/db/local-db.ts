import {
  buildInitialCatalogPayload,
  type EquipmentDTO,
  type EquipmentCatalogDTO,
  CURATED_WEB_KNOWLEDGE,
  type CuratedKnowledgeCase,
  SEED_EQUIPMENT_CATALOG,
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
  /** Equipamento do catálogo (equipment_catalog) escolhido ou detectado. */
  equipmentCatalogId?: string | null;
  /** Nome legível do equipamento (catálogo ou digitado). */
  equipmentName?: string | null;
  createdByUserId?: string | null;
  cancellationReason?: string | null;
  cancelledAt?: string | null;
  cancelledByUserId?: string | null;
  sourceOccurrenceId: string | null;
  originMode: OriginMode;
  description: string;
  status: OccurrenceStatus;
  resolutionSummary: string | null;
  /** Versões aprimoradas pela IA (os textos originais acima nunca são substituídos). */
  aiRewrittenDescription?: string | null;
  aiRewrittenSolution?: string | null;
  aiRewrittenAt?: string | null;
  aiModel?: string | null;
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
  equipmentCatalog!: Table<EquipmentCatalogDTO, string>;
  curatedKnowledge!: Table<CuratedKnowledgeCase, string>;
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
    this.version(2).stores({
      equipmentCatalog: 'id, sectorId, slug, category, sortOrder',
    });
    this.version(3).stores({
      curatedKnowledge: 'id, slug, sectorSlug, sortOrder',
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
    [
      database.profile,
      database.sectors,
      database.equipment,
      database.equipmentCatalog,
      database.curatedKnowledge,
      database.problems,
      database.procedures,
      database.meta,
    ],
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

      // Catálogo de equipamentos disponível offline (dispositivos já instalados também recebem)
      const equipmentCatalogCount = await database.equipmentCatalog.count();
      if (equipmentCatalogCount === 0) {
        await database.equipmentCatalog.bulkPut(SEED_EQUIPMENT_CATALOG);
      }

      // Base de conhecimento curada (soluções confirmadas) disponível offline já na primeira abertura
      const curatedCount = await database.curatedKnowledge.count();
      if (curatedCount === 0) {
        await database.curatedKnowledge.bulkPut(CURATED_WEB_KNOWLEDGE);
      }
    },
  );

  // Dispositivos já em uso: remove ocorrências/diagnósticos que não pertencem à igreja
  // ativa atual (ex.: sobras de outra conta ou de sessão sem igreja aprovada).
  try {
    await enforceLocalDataScope(resolvedProfile, database);
  } catch {
    // Falha de limpeza não deve impedir a abertura do app; as leituras continuam filtradas.
  }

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

// ---------------------------------------------------------------------------
// Isolamento de dados por usuário/igreja no dispositivo
// ---------------------------------------------------------------------------

/** Igreja ativa do perfil, ou null quando não há sessão com igreja aprovada. */
export function activeChurchScope(
  profile: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'> | null | undefined,
): string | null {
  if (!profile || profile.mode !== 'authenticated' || !profile.userId) return null;
  return profile.activeChurchId || null;
}

/**
 * Um registro local só pode ser exibido se pertencer à igreja ativa do usuário autenticado.
 * Sem igreja ativa (aguardando aprovação, sem grupo, deslogado) nada é exibido.
 */
export function isRecordInActiveScope(
  record: { churchId: string | null } | null | undefined,
  profile: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'> | null | undefined,
): boolean {
  const scope = activeChurchScope(profile);
  return Boolean(scope && record && record.churchId === scope);
}

export function filterRecordsForActiveScope<T extends { churchId: string | null }>(
  records: T[],
  profile: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'> | null | undefined,
): T[] {
  const scope = activeChurchScope(profile);
  if (!scope) return [];
  return records.filter((r) => r.churchId === scope);
}

const SCOPED_TABLES = (database: SosIgrejaDatabase) => [
  database.occurrences,
  database.diagnosticSessions,
  database.diagnosticAnswers,
  database.occurrenceEvents,
  database.syncQueue,
  database.syncConflicts,
  database.meta,
];

async function clearSyncMeta(database: SosIgrejaDatabase, keepChurchId: string | null) {
  const keys = (await database.meta.toArray())
    .map((m) => m.key)
    .filter(
      (k) =>
        k === 'lastSyncAt' ||
        (k.startsWith('syncCursor:') && k !== `syncCursor:${keepChurchId ?? ''}`),
    );
  if (keys.length) await database.meta.bulkDelete(keys);
}

/** Apaga TODOS os dados de ocorrências/diagnósticos/sincronização do dispositivo (mantém catálogo). */
export async function clearChurchScopedLocalData(database: SosIgrejaDatabase = db): Promise<void> {
  await database.transaction('rw', SCOPED_TABLES(database), async () => {
    await database.occurrences.clear();
    await database.diagnosticSessions.clear();
    await database.diagnosticAnswers.clear();
    await database.occurrenceEvents.clear();
    await database.syncQueue.clear();
    await database.syncConflicts.clear();
    await clearSyncMeta(database, null);
  });
}

function payloadChurchId(payload: Record<string, unknown> | undefined): string | null | undefined {
  if (!payload) return undefined;
  const direct = payload.churchId;
  return typeof direct === 'string' || direct === null ? (direct as string | null) : undefined;
}

/**
 * Mantém no dispositivo apenas registros da igreja informada (ou apaga tudo se null).
 * Usado para limpar sobras de outra conta/igreja ou de sessões antigas sem igreja.
 */
export async function pruneLocalDataOutsideChurch(
  churchId: string | null,
  database: SosIgrejaDatabase = db,
): Promise<void> {
  if (!churchId) {
    await clearChurchScopedLocalData(database);
    return;
  }
  await database.transaction('rw', SCOPED_TABLES(database), async () => {
    const removedOccIds = new Set(
      (await database.occurrences.toArray()).filter((o) => o.churchId !== churchId).map((o) => o.id),
    );
    const removedSessionIds = new Set(
      (await database.diagnosticSessions.toArray())
        .filter((s) => s.churchId !== churchId || removedOccIds.has(s.occurrenceId))
        .map((s) => s.id),
    );
    await database.occurrences.bulkDelete([...removedOccIds]);
    await database.diagnosticSessions.bulkDelete([...removedSessionIds]);
    const removedAnswerIds = (await database.diagnosticAnswers.toArray())
      .filter((a) => a.churchId !== churchId || removedSessionIds.has(a.sessionId))
      .map((a) => a.id);
    await database.diagnosticAnswers.bulkDelete(removedAnswerIds);
    const removedEventIds = (await database.occurrenceEvents.toArray())
      .filter((e) => e.churchId !== churchId || removedOccIds.has(e.occurrenceId))
      .map((e) => e.id);
    await database.occurrenceEvents.bulkDelete(removedEventIds);

    const keptOccIds = new Set((await database.occurrences.toArray()).map((o) => o.id));
    const keptSessionIds = new Set((await database.diagnosticSessions.toArray()).map((s) => s.id));
    const keptAnswerIds = new Set((await database.diagnosticAnswers.toArray()).map((a) => a.id));
    const keptEventIds = new Set((await database.occurrenceEvents.toArray()).map((e) => e.id));
    const keptByType: Record<string, Set<string>> = {
      occurrence: keptOccIds,
      diagnostic_session: keptSessionIds,
      diagnostic_answer: keptAnswerIds,
      occurrence_event: keptEventIds,
    };
    const removedQueueIds = (await database.syncQueue.toArray())
      .filter((q) => {
        const pc = payloadChurchId(q.payload);
        if (pc !== undefined && pc !== churchId) return true;
        const kept = keptByType[q.entityType];
        return kept ? !kept.has(q.entityId) && pc !== churchId : false;
      })
      .map((q) => q.id);
    await database.syncQueue.bulkDelete(removedQueueIds);

    const removedConflictIds = (await database.syncConflicts.toArray())
      .filter((c) => {
        const pc = payloadChurchId(c.localSnapshot) ?? payloadChurchId(c.serverSnapshot);
        if (pc !== undefined) return pc !== churchId;
        const kept = keptByType[c.entityType];
        return kept ? !kept.has(c.entityId) : false;
      })
      .map((c) => c.id);
    await database.syncConflicts.bulkDelete(removedConflictIds);

    await clearSyncMeta(database, churchId);
  });
}

/** Ajusta os dados locais ao escopo (usuário + igreja ativa) atual do perfil. */
export async function enforceLocalDataScope(
  profile: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'> | null | undefined,
  database: SosIgrejaDatabase = db,
): Promise<void> {
  await pruneLocalDataOutsideChurch(activeChurchScope(profile), database);
}

/**
 * Decide se a troca de perfil exige limpar os dados locais de ocorrências.
 * - logout / sem igreja ativa: sempre limpa;
 * - troca de usuário: limpa;
 * - troca de uma igreja para outra: limpa;
 * - mesmo usuário entrando em uma igreja (null -> igreja): apenas remove sobras de outras igrejas.
 */
export function scopeChangeRequiresFullClear(
  previous: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'> | null | undefined,
  next: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'>,
): boolean {
  const nextScope = activeChurchScope(next);
  if (!nextScope) return true;
  const prevUser = previous?.userId ?? null;
  if (prevUser && prevUser !== next.userId) return true;
  const prevScope = previous?.activeChurchId ?? null;
  if (prevScope && prevScope !== nextScope) return true;
  return false;
}

/**
 * Aplica o isolamento ao mudar o perfil (login, verificação de e-mail, troca de igreja, logout).
 */
export async function applyLocalDataScopeTransition(
  previous: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'> | null | undefined,
  next: Pick<LocalProfile, 'mode' | 'userId' | 'activeChurchId'>,
  database: SosIgrejaDatabase = db,
): Promise<void> {
  if (scopeChangeRequiresFullClear(previous, next)) {
    await clearChurchScopedLocalData(database);
    return;
  }
  await pruneLocalDataOutsideChurch(activeChurchScope(next), database);
}
