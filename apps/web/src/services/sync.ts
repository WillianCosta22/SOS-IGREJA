import type {
  EquipmentCatalogDTO,
  EquipmentDTO,
  ProblemDTO,
  ProcedureDTO,
  SectorDTO,
  SyncEntityType,
  SyncPushResponse,
} from '@sos-igreja/shared';
import type { CuratedKnowledgeCase } from '@sos-igreja/shared';
import {
  db,
  generateUuid,
  type LocalDiagnosticAnswer,
  type LocalDiagnosticSession,
  type LocalOccurrence,
  type LocalOccurrenceEvent,
  type LocalSyncQueueItem,
  type SosIgrejaDatabase,
} from '../db/local-db';
import { apiRequest, getStoredTokens } from './api';

const ENTITY_ORDER: Record<SyncEntityType, number> = {
  occurrence: 1,
  diagnostic_session: 2,
  diagnostic_answer: 3,
  occurrence_event: 4,
};

export interface SyncRunResult {
  status: 'ok' | 'offline' | 'unauthenticated' | 'error';
  pushedCount: number;
  pulledCount: number;
  conflictsCount: number;
  failedCount: number;
  catalogUpdated: boolean;
  error?: string;
}

const MAX_RETRIES = 6;
let activeSyncPromise: Promise<SyncRunResult> | null = null;

export async function runSmartSync(
  database: SosIgrejaDatabase = db,
  options: { force?: boolean; activeDiagnosticInProgress?: boolean } = {},
): Promise<SyncRunResult> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = executeSync(database, options).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function executeSync(
  database: SosIgrejaDatabase,
  options: { force?: boolean; activeDiagnosticInProgress?: boolean },
): Promise<SyncRunResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline', pushedCount: 0, pulledCount: 0, conflictsCount: 0, failedCount: 0, catalogUpdated: false };
  }

  const profile = await database.profile.get('current');
  const { accessToken } = getStoredTokens();
  if (!profile || profile.mode !== 'authenticated' || !profile.activeChurchId || !accessToken) {
    // Still allow public catalog update check when idle & online
    const catalogUpdated = options.activeDiagnosticInProgress
      ? false
      : await checkCatalogUpdates(database).catch(() => false);
    await refreshEquipmentCatalog(database);
    await refreshCuratedKnowledge(database);
    return {
      status: 'unauthenticated',
      pushedCount: 0,
      pulledCount: 0,
      conflictsCount: 0,
      failedCount: 0,
      catalogUpdated,
    };
  }

  const churchId = profile.activeChurchId;
  let pushedCount = 0;
  let pulledCount = 0;
  let conflictsCount = 0;
  let failedCount = 0;

  try {
    // 1. PUSH pending queue in dependency order and batches of 25
    const now = Date.now();
    const pendingItems = (await database.syncQueue.where('status').anyOf('pending', 'failed').toArray())
      .filter((item) => {
        if (options.force) return true;
        if (item.attempts >= MAX_RETRIES) return false;
        if (item.nextRetryAt && Date.parse(item.nextRetryAt) > now) return false;
        return true;
      })
      .sort((a, b) => {
        const orderDiff = ENTITY_ORDER[a.entityType] - ENTITY_ORDER[b.entityType];
        if (orderDiff !== 0) return orderDiff;
        return a.createdAt.localeCompare(b.createdAt);
      });

    for (let i = 0; i < pendingItems.length; i += 25) {
      const batch = pendingItems.slice(i, i + 25);
      await markBatchSyncing(database, batch);

      try {
        const response = await apiRequest<SyncPushResponse>('/sync/push', {
          method: 'POST',
          body: JSON.stringify({
            churchId,
            operations: batch.map((item) => ({
              id: item.id,
              idempotencyKey: item.idempotencyKey,
              entityType: item.entityType,
              entityId: item.entityId,
              operation: item.operation,
              payload: item.payload,
              baseVersion: item.baseVersion,
              clientUpdatedAt: item.clientUpdatedAt,
            })),
          }),
        });

        await applyPushResults(database, batch, response);

        for (const r of response.results) {
          if (r.status === 'applied' || r.status === 'duplicate') pushedCount += 1;
          else if (r.status === 'conflict') conflictsCount += 1;
          else failedCount += 1;
        }
      } catch (err) {
        // Recoverable network/timeout failure -> exponential backoff
        const message = err instanceof Error ? err.message : 'Falha de comunicação.';
        await markBatchRetry(database, batch, message);
        return {
          status: 'error',
          pushedCount,
          pulledCount,
          conflictsCount,
          failedCount: batch.length,
          catalogUpdated: false,
          error: message,
        };
      }
    }

    // 2. PULL incremental updates using serverSeq cursor
    const cursorMeta = await database.meta.get(`syncCursor:${churchId}`);
    let cursor = Number(cursorMeta?.value ?? 0);
    let hasMore = true;
    let safetyLoops = 0;

    while (hasMore && safetyLoops < 10) {
      safetyLoops += 1;
      const pull = await apiRequest<{
        cursor: number;
        nextCursor: number;
        hasMore: boolean;
        occurrences: Array<Omit<LocalOccurrence, 'syncStatus'>>;
        diagnosticSessions: Array<Omit<LocalDiagnosticSession, 'syncStatus'>>;
        diagnosticAnswers: Array<Omit<LocalDiagnosticAnswer, 'syncStatus'>>;
        occurrenceEvents: Array<Omit<LocalOccurrenceEvent, 'syncStatus'>>;
      }>(`/sync/pull?churchId=${encodeURIComponent(churchId)}&cursor=${cursor}&limit=100`);

      await database.transaction(
        'rw',
        [
          database.occurrences,
          database.diagnosticSessions,
          database.diagnosticAnswers,
          database.occurrenceEvents,
          database.syncQueue,
          database.meta,
        ],
        async () => {
          const pendingEntityIds = new Set(
            (await database.syncQueue.where('status').anyOf('pending', 'syncing', 'conflict').toArray()).map(
              (q) => `${q.entityType}:${q.entityId}`,
            ),
          );

          for (const occ of pull.occurrences) {
            // Never silently overwrite records with unsynced local changes!
            if (pendingEntityIds.has(`occurrence:${occ.id}`)) continue;
            await database.occurrences.put({ ...occ, syncStatus: 'synced' });
            pulledCount += 1;
          }
          for (const sess of pull.diagnosticSessions) {
            if (pendingEntityIds.has(`diagnostic_session:${sess.id}`)) continue;
            await database.diagnosticSessions.put({ ...sess, syncStatus: 'synced' });
            pulledCount += 1;
          }
          for (const ans of pull.diagnosticAnswers) {
            if (pendingEntityIds.has(`diagnostic_answer:${ans.id}`)) continue;
            await database.diagnosticAnswers.put({ ...ans, syncStatus: 'synced' });
            pulledCount += 1;
          }
          for (const evt of pull.occurrenceEvents) {
            await database.occurrenceEvents.put({ ...evt, syncStatus: 'synced' });
            pulledCount += 1;
          }

          // Update cursor ONLY after committing pulled records!
          await database.meta.put({ key: `syncCursor:${churchId}`, value: String(pull.nextCursor) });
        },
      );

      cursor = pull.nextCursor;
      hasMore = pull.hasMore && pull.nextCursor > 0;
    }

    // 3. Controlled catalog updates (never disrupt an active diagnostic)
    const catalogUpdated = options.activeDiagnosticInProgress
      ? false
      : await checkCatalogUpdates(database).catch(() => false);
    await refreshEquipmentCatalog(database);
    await refreshCuratedKnowledge(database);

    await database.meta.put({ key: 'lastSyncAt', value: new Date().toISOString() });

    return {
      status: 'ok',
      pushedCount,
      pulledCount,
      conflictsCount,
      failedCount,
      catalogUpdated,
    };
  } catch (err) {
    return {
      status: 'error',
      pushedCount,
      pulledCount,
      conflictsCount,
      failedCount,
      catalogUpdated: false,
      error: err instanceof Error ? err.message : 'Falha ao sincronizar.',
    };
  }
}

async function markBatchSyncing(database: SosIgrejaDatabase, batch: LocalSyncQueueItem[]) {
  await database.transaction('rw', database.syncQueue, async () => {
    for (const item of batch) {
      await database.syncQueue.update(item.id, { status: 'syncing' });
    }
  });
}

async function markBatchRetry(database: SosIgrejaDatabase, batch: LocalSyncQueueItem[], errorMsg: string) {
  await database.transaction('rw', database.syncQueue, async () => {
    for (const item of batch) {
      const attempts = item.attempts + 1;
      const backoffMs = Math.min(5 * 60 * 1000, 2000 * Math.pow(2, attempts));
      await database.syncQueue.update(item.id, {
        status: 'failed',
        attempts,
        lastError: errorMsg,
        nextRetryAt: new Date(Date.now() + backoffMs).toISOString(),
      });
    }
  });
}

async function applyPushResults(
  database: SosIgrejaDatabase,
  batch: LocalSyncQueueItem[],
  response: SyncPushResponse,
) {
  const itemById = new Map(batch.map((i) => [i.id, i]));
  await database.transaction(
    'rw',
    [
      database.syncQueue,
      database.syncConflicts,
      database.occurrences,
      database.diagnosticSessions,
      database.diagnosticAnswers,
      database.occurrenceEvents,
    ],
    async () => {
      for (const r of response.results) {
        const item = itemById.get(r.operationId);
        if (!item) continue;

        if (r.status === 'applied' || r.status === 'duplicate') {
          await database.syncQueue.delete(item.id);
          const serverVer = r.serverVersion;
          const serverSeq = r.serverSeq;
          if (item.entityType === 'occurrence') {
            await database.occurrences.update(item.entityId, {
              syncStatus: 'synced',
              ...(serverVer ? { version: serverVer } : {}),
              ...(serverSeq ? { serverSeq } : {}),
            });
          } else if (item.entityType === 'diagnostic_session') {
            await database.diagnosticSessions.update(item.entityId, {
              syncStatus: 'synced',
              ...(serverVer ? { version: serverVer } : {}),
              ...(serverSeq ? { serverSeq } : {}),
            });
          } else if (item.entityType === 'diagnostic_answer') {
            await database.diagnosticAnswers.update(item.entityId, {
              syncStatus: 'synced',
              ...(serverVer ? { version: serverVer } : {}),
              ...(serverSeq ? { serverSeq } : {}),
            });
          } else if (item.entityType === 'occurrence_event') {
            await database.occurrenceEvents.update(item.entityId, { syncStatus: 'synced' });
          }
        } else if (r.status === 'conflict') {
          await database.syncQueue.update(item.id, { status: 'conflict', lastError: r.error ?? 'Conflito' });
          if (item.entityType === 'occurrence') {
            await database.occurrences.update(item.entityId, { syncStatus: 'conflict' });
          } else if (item.entityType === 'diagnostic_session') {
            await database.diagnosticSessions.update(item.entityId, { syncStatus: 'conflict' });
          }
          await database.syncConflicts.put({
            id: generateUuid(),
            entityType: item.entityType,
            entityId: item.entityId,
            operationId: item.id,
            localSnapshot: item.payload,
            serverSnapshot: r.serverRecord ?? {},
            serverVersion: r.serverVersion ?? 1,
            message: r.error ?? 'Este registro foi alterado em outro dispositivo.',
            resolved: false,
            createdAt: new Date().toISOString(),
          });
        } else {
          await database.syncQueue.update(item.id, {
            status: 'failed',
            attempts: MAX_RETRIES,
            lastError: r.error ?? 'Operação rejeitada pelo servidor.',
          });
          // Operação recusada (ex.: cancelamento sem permissão): restaura a versão do servidor.
          if (r.serverRecord && item.entityType === 'occurrence' && (r.serverRecord as { id?: string }).id) {
            await database.occurrences.put({
              ...(r.serverRecord as unknown as LocalOccurrence),
              syncStatus: 'synced',
            });
          }
        }
      }
    },
  );
}

export async function resolveConflictLocal(
  conflictId: string,
  resolution: 'keep_local' | 'accept_server',
  database: SosIgrejaDatabase = db,
): Promise<void> {
  const conflict = await database.syncConflicts.get(conflictId);
  if (!conflict) return;
  const now = new Date().toISOString();

  await database.transaction(
    'rw',
    [database.syncConflicts, database.syncQueue, database.occurrences, database.diagnosticSessions],
    async () => {
      if (resolution === 'accept_server') {
        await database.syncQueue.delete(conflict.operationId);
        if (conflict.entityType === 'occurrence' && conflict.serverSnapshot.id) {
          await database.occurrences.put({
            ...(conflict.serverSnapshot as unknown as LocalOccurrence),
            syncStatus: 'synced',
          });
        } else if (conflict.entityType === 'diagnostic_session' && conflict.serverSnapshot.id) {
          await database.diagnosticSessions.put({
            ...(conflict.serverSnapshot as unknown as LocalDiagnosticSession),
            syncStatus: 'synced',
          });
        }
      } else {
        // Re-enqueue local version using the latest serverVersion as baseVersion
        await database.syncQueue.update(conflict.operationId, {
          status: 'pending',
          baseVersion: conflict.serverVersion,
          attempts: 0,
          nextRetryAt: null,
          lastError: null,
          idempotencyKey: `${conflict.entityType}:${conflict.entityId}:resolve:${generateUuid()}`,
          clientUpdatedAt: now,
        });
        if (conflict.entityType === 'occurrence') {
          await database.occurrences.update(conflict.entityId, { syncStatus: 'pending' });
        } else if (conflict.entityType === 'diagnostic_session') {
          await database.diagnosticSessions.update(conflict.entityId, { syncStatus: 'pending' });
        }
      }
      await database.syncConflicts.update(conflictId, { resolved: true });
    },
  );
}

export async function checkCatalogUpdates(database: SosIgrejaDatabase = db): Promise<boolean> {
  const meta = await database.meta.get('catalogUpdatedAt');
  const since = meta?.value ?? '1970-01-01T00:00:00.000Z';
  const res = await apiRequest<{
    serverTime: string;
    hasUpdates: boolean;
    sectors: SectorDTO[];
    equipment: EquipmentDTO[];
    problems: ProblemDTO[];
    procedures: ProcedureDTO[];
  }>(`/procedures/updates?since=${encodeURIComponent(since)}`, { skipAuth: true });

  if (!res.hasUpdates) return false;

  await database.transaction(
    'rw',
    [database.sectors, database.equipment, database.problems, database.procedures, database.meta],
    async () => {
      if (res.sectors.length) await database.sectors.bulkPut(res.sectors);
      if (res.equipment.length) await database.equipment.bulkPut(res.equipment);
      if (res.problems.length) await database.problems.bulkPut(res.problems);
      if (res.procedures.length) await database.procedures.bulkPut(res.procedures);
      await database.meta.put({ key: 'catalogUpdatedAt', value: res.serverTime });
    },
  );
  return true;
}

/** Atualiza o catálogo de equipamentos/dispositivos a partir da API (mantém o catálogo local se falhar). */
export async function refreshEquipmentCatalog(database: SosIgrejaDatabase = db): Promise<boolean> {
  try {
    const res = await apiRequest<{ catalog?: EquipmentCatalogDTO[]; data?: EquipmentCatalogDTO[] }>(
      '/equipment-catalog',
      { skipAuth: true },
    );
    const items = res.catalog ?? res.data ?? [];
    if (!Array.isArray(items) || items.length === 0) return false;
    await database.equipmentCatalog.bulkPut(items);
    return true;
  } catch {
    return false;
  }
}

/** Atualiza a base de conhecimento curada a partir da API (mantém a base local se falhar ou estiver offline). */
export async function refreshCuratedKnowledge(database: SosIgrejaDatabase = db): Promise<boolean> {
  try {
    const res = await apiRequest<{ data?: CuratedKnowledgeCase[] }>('/knowledge', { skipAuth: true });
    const items = res.data ?? [];
    if (!Array.isArray(items) || items.length === 0) return false;
    const valid = items.filter(
      (c) => c && typeof c.id === 'string' && typeof c.slug === 'string' && Array.isArray(c.steps) && c.steps.length > 0,
    );
    if (valid.length === 0) return false;
    await database.transaction('rw', database.curatedKnowledge, async () => {
      await database.curatedKnowledge.clear();
      await database.curatedKnowledge.bulkPut(valid);
    });
    await database.meta.put({ key: 'curatedKnowledgeUpdatedAt', value: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}
