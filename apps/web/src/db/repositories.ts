import {
  PENDING_OCCURRENCE_STATUSES,
  OCCURRENCE_CANCEL_MANAGER_ROLES,
  CANCEL_OCCURRENCE_FORBIDDEN_MESSAGE,
  recomputeFlowAfterAnswerChange,
  type DiagnosticResult,
  type OccurrenceStatus,
  type ProcedureDTO,
  type SyncEntityType,
  type SyncOperationType,
  RESOLVED_OCCURRENCE_NO_RETRY_MESSAGE,
} from '@sos-igreja/shared';
import {
  activeChurchScope,
  db,
  generateUuid,
  type LocalDiagnosticAnswer,
  type LocalDiagnosticSession,
  type LocalOccurrence,
  type LocalOccurrenceEvent,
  type LocalProfile,
  type SosIgrejaDatabase,
} from './local-db';

export const NO_ACTIVE_CHURCH_MESSAGE =
  'Você precisa fazer parte de uma igreja (com participação aprovada) para registrar ocorrências.';

async function enqueueSyncIfAuthenticated(
  database: SosIgrejaDatabase,
  profile: LocalProfile | undefined,
  params: {
    entityType: SyncEntityType;
    entityId: string;
    operation: SyncOperationType;
    payload: Record<string, unknown>;
    baseVersion: number | null;
    now: string;
  },
) {
  if (!profile || profile.mode !== 'authenticated' || !profile.activeChurchId) {
    return;
  }
  const opId = generateUuid();
  await database.syncQueue.put({
    id: opId,
    idempotencyKey: `${params.entityType}:${params.entityId}:${params.operation}:${opId}`,
    entityType: params.entityType,
    entityId: params.entityId,
    operation: params.operation,
    payload: params.payload,
    baseVersion: params.baseVersion,
    clientUpdatedAt: params.now,
    attempts: 0,
    status: 'pending',
    lastError: null,
    nextRetryAt: null,
    createdAt: params.now,
  });
}

export async function createOccurrenceLocal(
  input: {
    sectorId: string;
    problemId?: string | null;
    customProblemTitle?: string | null;
    equipmentId?: string | null;
    equipmentLabel?: string | null;
    equipmentCatalogId?: string | null;
    equipmentName?: string | null;
    sourceOccurrenceId?: string | null;
    description?: string;
    status?: OccurrenceStatus;
    resolutionSummary?: string | null;
    occurredAt?: string;
  },
  database: SosIgrejaDatabase = db,
): Promise<LocalOccurrence> {
  const now = new Date().toISOString();
  const id = generateUuid();

  return database.transaction(
    'rw',
    [database.profile, database.occurrences, database.occurrenceEvents, database.syncQueue],
    async () => {
      const profile = await database.profile.get('current');
      const isAuth = profile?.mode === 'authenticated' && Boolean(profile.activeChurchId);
      if (!activeChurchScope(profile)) {
        throw new Error(NO_ACTIVE_CHURCH_MESSAGE);
      }

      const occ: LocalOccurrence = {
        id,
        churchId: isAuth ? profile!.activeChurchId : null,
        sectorId: input.sectorId,
        problemId: input.problemId ?? null,
        customProblemTitle: input.customProblemTitle?.trim() || null,
        equipmentId: input.equipmentId ?? null,
        equipmentLabel: input.equipmentLabel?.trim() || input.equipmentName?.trim() || null,
        equipmentCatalogId: input.equipmentCatalogId ?? null,
        equipmentName: input.equipmentName?.trim() || input.equipmentLabel?.trim() || null,
        createdByUserId: profile?.userId ?? null,
        sourceOccurrenceId: input.sourceOccurrenceId ?? null,
        originMode: isAuth ? 'authenticated' : 'local',
        description: input.description?.trim() ?? '',
        status: input.status ?? 'em_andamento',
        resolutionSummary: input.resolutionSummary?.trim() || null,
        occurredAt: input.occurredAt ?? now,
        version: 1,
        serverSeq: 0,
        syncStatus: isAuth ? 'pending' : 'synced',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      const evt: LocalOccurrenceEvent = {
        id: generateUuid(),
        churchId: occ.churchId,
        occurrenceId: occ.id,
        eventType: input.sourceOccurrenceId ? 'occurrence.cloned_from_previous' : 'occurrence.created',
        payload: { status: occ.status, sourceOccurrenceId: occ.sourceOccurrenceId },
        serverSeq: 0,
        syncStatus: isAuth ? 'pending' : 'synced',
        createdAt: now,
      };

      await database.occurrences.put(occ);
      await database.occurrenceEvents.put(evt);

      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence',
        entityId: occ.id,
        operation: 'create',
        payload: { ...occ },
        baseVersion: null,
        now,
      });

      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence_event',
        entityId: evt.id,
        operation: 'create',
        payload: { ...evt },
        baseVersion: null,
        now,
      });

      return occ;
    },
  );
}

export async function updateOccurrenceLocal(
  id: string,
  patch: Partial<{
    problemId: string | null;
    customProblemTitle: string | null;
    equipmentLabel: string | null;
    equipmentCatalogId: string | null;
    equipmentName: string | null;
    description: string;
    status: OccurrenceStatus;
    resolutionSummary: string | null;
  }>,
  database: SosIgrejaDatabase = db,
): Promise<LocalOccurrence> {
  const now = new Date().toISOString();

  return database.transaction(
    'rw',
    [database.profile, database.occurrences, database.occurrenceEvents, database.syncQueue],
    async () => {
      const existing = await database.occurrences.get(id);
      const profile = await database.profile.get('current');
      const scope = activeChurchScope(profile);
      if (!existing || !scope || existing.churchId !== scope) {
        throw new Error('Ocorrência não encontrada localmente.');
      }

      const isAuth = profile?.mode === 'authenticated' && Boolean(profile.activeChurchId);
      const baseVersion = existing.version;

      const textChanged =
        (patch.description !== undefined && patch.description !== existing.description) ||
        (patch.resolutionSummary !== undefined &&
          (patch.resolutionSummary ?? null) !== (existing.resolutionSummary ?? null));
      const updated: LocalOccurrence = {
        ...existing,
        ...patch,
        // Texto original alterado: a versão aprimorada por IA fica desatualizada (igual ao servidor).
        ...(textChanged
          ? { aiRewrittenDescription: null, aiRewrittenSolution: null, aiRewrittenAt: null, aiModel: null }
          : {}),
        version: existing.version + 1,
        syncStatus: isAuth ? 'pending' : existing.syncStatus,
        updatedAt: now,
      };

      const evt: LocalOccurrenceEvent = {
        id: generateUuid(),
        churchId: updated.churchId,
        occurrenceId: updated.id,
        eventType: 'occurrence.updated',
        payload: { previousStatus: existing.status, newStatus: updated.status },
        serverSeq: 0,
        syncStatus: isAuth ? 'pending' : 'synced',
        createdAt: now,
      };

      await database.occurrences.put(updated);
      await database.occurrenceEvents.put(evt);

      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence',
        entityId: updated.id,
        operation: 'update',
        payload: { ...updated },
        baseVersion,
        now,
      });

      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence_event',
        entityId: evt.id,
        operation: 'create',
        payload: { ...evt },
        baseVersion: null,
        now,
      });

      return updated;
    },
  );
}

export async function startDiagnosticSessionLocal(
  params: {
    procedure: ProcedureDTO;
    existingOccurrenceId?: string;
    equipmentLabel?: string | null;
    description?: string;
  },
  database: SosIgrejaDatabase = db,
): Promise<{ occurrence: LocalOccurrence; session: LocalDiagnosticSession }> {
  const activeVersion = params.procedure.activeVersion;
  if (!activeVersion) {
    throw new Error('Este procedimento ainda não possui uma versão publicada.');
  }

  const startProfile = await database.profile.get('current');
  const startScope = activeChurchScope(startProfile);
  if (!startScope) {
    throw new Error(NO_ACTIVE_CHURCH_MESSAGE);
  }

  let occurrence: LocalOccurrence;
  if (params.existingOccurrenceId) {
    const found = await database.occurrences.get(params.existingOccurrenceId);
    if (!found || found.churchId !== startScope) throw new Error('Ocorrência não encontrada.');
    if (found.status === 'resolvido') {
      throw new Error(RESOLVED_OCCURRENCE_NO_RETRY_MESSAGE);
    }
    occurrence = found;
  } else {
    occurrence = await createOccurrenceLocal(
      {
        sectorId: params.procedure.sectorId,
        problemId: params.procedure.problemId,
        customProblemTitle: params.procedure.name,
        equipmentLabel: params.equipmentLabel ?? null,
        description: params.description ?? '',
        status: 'em_andamento',
      },
      database,
    );
  }

  const now = new Date().toISOString();
  const sessionId = generateUuid();

  const session = await database.transaction(
    'rw',
    [database.profile, database.diagnosticSessions, database.syncQueue],
    async () => {
      const profile = await database.profile.get('current');
      const isAuth = profile?.mode === 'authenticated' && Boolean(profile.activeChurchId);

      const newSession: LocalDiagnosticSession = {
        id: sessionId,
        churchId: isAuth ? profile!.activeChurchId : occurrence.churchId,
        occurrenceId: occurrence.id,
        procedureId: params.procedure.id,
        procedureVersionId: activeVersion.id,
        status: 'em_andamento',
        currentStepKey: activeVersion.startStepKey,
        result: null,
        resultNotes: null,
        startedAt: now,
        completedAt: null,
        version: 1,
        serverSeq: 0,
        syncStatus: isAuth ? 'pending' : 'synced',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      await database.diagnosticSessions.put(newSession);
      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'diagnostic_session',
        entityId: newSession.id,
        operation: 'create',
        payload: { ...newSession },
        baseVersion: null,
        now,
      });

      return newSession;
    },
  );

  return { occurrence, session };
}

export async function recordDiagnosticAnswerLocal(
  params: {
    sessionId: string;
    procedure: ProcedureDTO;
    stepKey: string;
    optionKey: string;
  },
  database: SosIgrejaDatabase = db,
) {
  const version = params.procedure.activeVersion;
  if (!version) throw new Error('Versão ativa do procedimento não encontrada.');
  const now = new Date().toISOString();

  return database.transaction(
    'rw',
    [database.profile, database.diagnosticSessions, database.diagnosticAnswers, database.syncQueue],
    async () => {
      const session = await database.diagnosticSessions.get(params.sessionId);
      if (!session) throw new Error('Sessão de diagnóstico não encontrada.');
      const existingAnswers = await database.diagnosticAnswers
        .where('sessionId')
        .equals(params.sessionId)
        .toArray();
      existingAnswers.sort((a, b) => a.answeredAt.localeCompare(b.answeredAt));

      const profile = await database.profile.get('current');
      const isAuth = profile?.mode === 'authenticated' && Boolean(profile.activeChurchId);

      const recomputed = recomputeFlowAfterAnswerChange(
        version,
        existingAnswers.map((a) => ({
          stepKey: a.stepKey,
          stepTitle: a.stepTitle,
          questionText: a.questionText,
          optionKey: a.optionKey,
          optionLabel: a.optionLabel,
          isInvalidated: a.isInvalidated,
          answeredAt: a.answeredAt,
        })),
        params.stepKey,
        params.optionKey,
        now,
      );

      // Mark newly invalidated existing answers in DB
      for (let i = 0; i < existingAnswers.length; i++) {
        const prev = existingAnswers[i]!;
        const nextState = recomputed.answers[i]!;
        if (prev.isInvalidated !== nextState.isInvalidated) {
          const updAns: LocalDiagnosticAnswer = {
            ...prev,
            isInvalidated: true,
            version: prev.version + 1,
            syncStatus: isAuth ? 'pending' : prev.syncStatus,
            updatedAt: now,
          };
          await database.diagnosticAnswers.put(updAns);
          await enqueueSyncIfAuthenticated(database, profile, {
            entityType: 'diagnostic_answer',
            entityId: updAns.id,
            operation: 'update',
            payload: { ...updAns },
            baseVersion: prev.version,
            now,
          });
        }
      }

      // Insert the newly added answer
      const added = recomputed.answers[recomputed.answers.length - 1]!;
      const newAnswer: LocalDiagnosticAnswer = {
        id: generateUuid(),
        churchId: session.churchId,
        sessionId: session.id,
        stepKey: added.stepKey,
        stepTitle: added.stepTitle,
        questionText: added.questionText,
        optionKey: added.optionKey,
        optionLabel: added.optionLabel,
        isInvalidated: false,
        answeredAt: now,
        version: 1,
        serverSeq: 0,
        syncStatus: isAuth ? 'pending' : 'synced',
        createdAt: now,
        updatedAt: now,
      };
      await database.diagnosticAnswers.put(newAnswer);
      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'diagnostic_answer',
        entityId: newAnswer.id,
        operation: 'create',
        payload: { ...newAnswer },
        baseVersion: null,
        now,
      });

      const baseVersion = session.version;
      const updatedSession: LocalDiagnosticSession = {
        ...session,
        currentStepKey:
          recomputed.transition.type === 'next_step' && recomputed.transition.nextStepKey
            ? recomputed.transition.nextStepKey
            : params.stepKey,
        status: 'em_andamento',
        version: session.version + 1,
        syncStatus: isAuth ? 'pending' : session.syncStatus,
        updatedAt: now,
      };
      await database.diagnosticSessions.put(updatedSession);
      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'diagnostic_session',
        entityId: updatedSession.id,
        operation: 'update',
        payload: { ...updatedSession },
        baseVersion,
        now,
      });

      return {
        session: updatedSession,
        transition: recomputed.transition,
        invalidatedCount: recomputed.invalidatedCount,
      };
    },
  );
}

export async function interruptDiagnosticSessionLocal(
  sessionId: string,
  currentStepKey: string,
  database: SosIgrejaDatabase = db,
): Promise<void> {
  const now = new Date().toISOString();
  await database.transaction(
    'rw',
    [database.profile, database.diagnosticSessions, database.syncQueue],
    async () => {
      const session = await database.diagnosticSessions.get(sessionId);
      if (!session || session.status === 'concluido') return;
      const profile = await database.profile.get('current');
      const isAuth = profile?.mode === 'authenticated' && Boolean(profile.activeChurchId);
      const updated: LocalDiagnosticSession = {
        ...session,
        currentStepKey,
        status: 'interrompido',
        version: session.version + 1,
        syncStatus: isAuth ? 'pending' : session.syncStatus,
        updatedAt: now,
      };
      await database.diagnosticSessions.put(updated);
      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'diagnostic_session',
        entityId: updated.id,
        operation: 'update',
        payload: { ...updated },
        baseVersion: session.version,
        now,
      });
    },
  );
}

export async function completeDiagnosticSessionLocal(
  params: {
    sessionId: string;
    result: DiagnosticResult;
    resultNotes: string;
    resolutionSummary?: string;
  },
  database: SosIgrejaDatabase = db,
): Promise<{ session: LocalDiagnosticSession; occurrence: LocalOccurrence }> {
  const now = new Date().toISOString();

  return database.transaction(
    'rw',
    [
      database.profile,
      database.diagnosticSessions,
      database.occurrences,
      database.occurrenceEvents,
      database.syncQueue,
    ],
    async () => {
      const session = await database.diagnosticSessions.get(params.sessionId);
      if (!session) throw new Error('Sessão não encontrada.');
      const occ = await database.occurrences.get(session.occurrenceId);
      if (!occ) throw new Error('Ocorrência associada não encontrada.');

      const profile = await database.profile.get('current');
      const isAuth = profile?.mode === 'authenticated' && Boolean(profile.activeChurchId);

      const updatedSession: LocalDiagnosticSession = {
        ...session,
        status: 'concluido',
        result: params.result,
        resultNotes: params.resultNotes.trim() || null,
        completedAt: now,
        version: session.version + 1,
        syncStatus: isAuth ? 'pending' : session.syncStatus,
        updatedAt: now,
      };

      const occStatus: OccurrenceStatus = params.result;
      const updatedOcc: LocalOccurrence = {
        ...occ,
        status: occStatus,
        resolutionSummary:
          params.resolutionSummary?.trim() || params.resultNotes.trim() || occ.resolutionSummary,
        version: occ.version + 1,
        syncStatus: isAuth ? 'pending' : occ.syncStatus,
        updatedAt: now,
      };

      const evt: LocalOccurrenceEvent = {
        id: generateUuid(),
        churchId: occ.churchId,
        occurrenceId: occ.id,
        eventType: 'diagnostic.completed',
        payload: { sessionId: session.id, result: params.result, notes: params.resultNotes },
        serverSeq: 0,
        syncStatus: isAuth ? 'pending' : 'synced',
        createdAt: now,
      };

      await database.diagnosticSessions.put(updatedSession);
      await database.occurrences.put(updatedOcc);
      await database.occurrenceEvents.put(evt);

      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'diagnostic_session',
        entityId: updatedSession.id,
        operation: 'update',
        payload: { ...updatedSession },
        baseVersion: session.version,
        now,
      });

      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence',
        entityId: updatedOcc.id,
        operation: 'update',
        payload: { ...updatedOcc },
        baseVersion: occ.version,
        now,
      });

      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence_event',
        entityId: evt.id,
        operation: 'create',
        payload: { ...evt },
        baseVersion: null,
        now,
      });

      return { session: updatedSession, occurrence: updatedOcc };
    },
  );
}

/** Verifica localmente se o usuário atual pode cancelar a ocorrência (a API revalida no servidor). */
export function canCancelOccurrenceLocal(
  occ: Pick<LocalOccurrence, 'createdByUserId'>,
  profile: Pick<LocalProfile, 'userId' | 'activeChurchRole' | 'isPlatformAdmin'> | null | undefined,
): boolean {
  if (!profile || !profile.userId) return false;
  if (profile.isPlatformAdmin) return true;
  if (occ.createdByUserId && occ.createdByUserId === profile.userId) return true;
  // Sem autor conhecido (registro antigo): apenas responsáveis/administradores/líderes.
  return (OCCURRENCE_CANCEL_MANAGER_ROLES as readonly string[]).includes(profile.activeChurchRole ?? '');
}

/** Cancela a ocorrência localmente (funciona offline) e enfileira a sincronização. */
export async function cancelOccurrenceLocal(
  id: string,
  reason?: string | null,
  database: SosIgrejaDatabase = db,
): Promise<LocalOccurrence> {
  const now = new Date().toISOString();
  return database.transaction(
    'rw',
    [database.profile, database.occurrences, database.occurrenceEvents, database.syncQueue],
    async () => {
      const existing = await database.occurrences.get(id);
      const profile = await database.profile.get('current');
      const scope = activeChurchScope(profile);
      if (!existing || !scope || existing.churchId !== scope) {
        throw new Error('Ocorrência não encontrada localmente.');
      }
      if (!canCancelOccurrenceLocal(existing, profile)) {
        throw new Error(CANCEL_OCCURRENCE_FORBIDDEN_MESSAGE);
      }
      if (existing.status === 'cancelada') return existing;

      const isAuth = profile?.mode === 'authenticated' && Boolean(profile.activeChurchId);
      const cleanReason = reason?.trim() || null;
      const updated: LocalOccurrence = {
        ...existing,
        status: 'cancelada',
        cancellationReason: cleanReason,
        cancelledAt: now,
        cancelledByUserId: profile?.userId ?? null,
        version: existing.version + 1,
        syncStatus: isAuth ? 'pending' : existing.syncStatus,
        updatedAt: now,
      };
      const evt: LocalOccurrenceEvent = {
        id: generateUuid(),
        churchId: updated.churchId,
        occurrenceId: updated.id,
        eventType: 'occurrence.cancelled',
        payload: { previousStatus: existing.status, newStatus: 'cancelada', reason: cleanReason },
        serverSeq: 0,
        syncStatus: isAuth ? 'pending' : 'synced',
        createdAt: now,
      };
      await database.occurrences.put(updated);
      await database.occurrenceEvents.put(evt);
      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence',
        entityId: updated.id,
        operation: 'update',
        payload: { ...updated },
        baseVersion: existing.version,
        now,
      });
      await enqueueSyncIfAuthenticated(database, profile, {
        entityType: 'occurrence_event',
        entityId: evt.id,
        operation: 'create',
        payload: { ...evt },
        baseVersion: null,
        now,
      });
      return updated;
    },
  );
}

/**
 * Strategic rule:
 * - `lastOccurrence`: most recently registered occurrence for the sector (regardless of status).
 * - `lastResolvedOccurrence`: most recently resolved occurrence (kept distinct!).
 * - `pendingOccurrences`: open/pending occurrences shown separately with priority.
 */
export function computeSectorInsights(occurrences: LocalOccurrence[], sectorId: string) {
  const sectorOccs = occurrences
    .filter((o) => o.sectorId === sectorId && !o.deletedAt)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  const pendingOccurrences = sectorOccs.filter((o) =>
    PENDING_OCCURRENCE_STATUSES.includes(o.status),
  );
  const lastOccurrence = sectorOccs[0] ?? null;
  const lastResolvedOccurrence = sectorOccs.find((o) => o.status === 'resolvido') ?? null;

  return {
    totalCount: sectorOccs.length,
    pendingCount: pendingOccurrences.length,
    pendingOccurrences,
    lastOccurrence,
    lastResolvedOccurrence,
    recentHistory: sectorOccs.slice(0, 10),
  };
}
