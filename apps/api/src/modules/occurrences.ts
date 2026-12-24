import {
  createDiagnosticSessionSchema,
  createOccurrenceSchema,
  updateDiagnosticSessionSchema,
  updateOccurrenceSchema,
} from '@sos-igreja/shared';
import { and, asc, desc, eq, ilike, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { DatabaseConnection } from '../db/client.js';
import {
  diagnosticAnswers,
  diagnosticSessions,
  occurrenceEvents,
  occurrences,
} from '../db/schema.js';
import { AppError, requireAuth, requireChurchAccess } from '../utils/authz.js';


/** Se o texto original (descrição ou solução) mudar, a versão aprimorada por IA fica desatualizada e é descartada. */
function staleRewriteReset(
  existing: { description: string; resolutionSummary: string | null },
  input: { description?: string; resolutionSummary?: string | null },
): Record<string, null> {
  const descChanged = input.description !== undefined && input.description !== existing.description;
  const solChanged =
    input.resolutionSummary !== undefined && (input.resolutionSummary ?? null) !== (existing.resolutionSummary ?? null);
  if (!descChanged && !solChanged) return {};
  return { aiRewrittenDescription: null, aiRewrittenSolution: null, aiRewrittenAt: null, aiModel: null };
}

export function registerOccurrenceRoutes(app: FastifyInstance, conn: DatabaseConnection): void {
  const { db } = conn;

  app.get('/occurrences', {
    schema: { tags: ['Ocorrências'], summary: 'Listar ocorrências da igreja autorizada' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const q = request.query as {
      churchId?: string;
      sectorId?: string;
      status?: string;
      search?: string;
      sort?: 'asc' | 'desc';
      limit?: string;
      offset?: string;
    };

    if (!q.churchId) {
      throw new AppError(400, 'MISSING_CHURCH_ID', 'Informe churchId para consultar ocorrências.');
    }
    await requireChurchAccess(db, user, q.churchId);

    const conds = [eq(occurrences.churchId, q.churchId), isNull(occurrences.deletedAt)];
    if (q.sectorId) conds.push(eq(occurrences.sectorId, q.sectorId));
    if (q.status && q.status !== 'todos') conds.push(eq(occurrences.status, q.status));
    if (q.search?.trim()) {
      const pattern = `%${q.search.trim()}%`;
      conds.push(
        or(
          ilike(occurrences.description, pattern),
          ilike(occurrences.customProblemTitle, pattern),
          ilike(occurrences.equipmentLabel, pattern),
        )!,
      );
    }

    const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
    const offset = Math.max(Number(q.offset ?? 0), 0);
    const orderExpr = q.sort === 'asc' ? asc(occurrences.occurredAt) : desc(occurrences.occurredAt);

    const rows = await db
      .select()
      .from(occurrences)
      .where(and(...conds))
      .orderBy(orderExpr)
      .limit(limit)
      .offset(offset);

    return {
      data: rows.map((o) => ({
        ...o,
        occurredAt: o.occurredAt.toISOString(),
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
        deletedAt: o.deletedAt ? o.deletedAt.toISOString() : null,
        aiRewrittenAt: o.aiRewrittenAt ? o.aiRewrittenAt.toISOString() : null,
      })),
      pagination: { limit, offset, count: rows.length },
    };
  });

  app.post('/occurrences', {
    schema: { tags: ['Ocorrências'], summary: 'Criar nova ocorrência em igreja autorizada' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const input = createOccurrenceSchema.parse(request.body);
    if (!input.churchId) {
      throw new AppError(400, 'MISSING_CHURCH_ID', 'Informe churchId para registrar a ocorrência.');
    }
    await requireChurchAccess(db, user, input.churchId);

    const seq = await conn.nextServerSeq();
    const inserted = await db
      .insert(occurrences)
      .values({
        ...(input.id ? { id: input.id } : {}),
        churchId: input.churchId,
        sectorId: input.sectorId,
        problemId: input.problemId ?? null,
        customProblemTitle: input.customProblemTitle ?? null,
        equipmentId: input.equipmentId ?? null,
        equipmentLabel: input.equipmentLabel ?? null,
        createdByUserId: user.sub,
        sourceOccurrenceId: input.sourceOccurrenceId ?? null,
        originMode: input.originMode,
        description: input.description,
        status: input.status,
        resolutionSummary: input.resolutionSummary ?? null,
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
        version: 1,
        serverSeq: seq,
      })
      .returning();

    const occ = inserted[0]!;
    const evtSeq = await conn.nextServerSeq();
    await db.insert(occurrenceEvents).values({
      churchId: input.churchId,
      occurrenceId: occ.id,
      actorUserId: user.sub,
      eventType: 'occurrence.created',
      payload: { status: occ.status, sourceOccurrenceId: occ.sourceOccurrenceId },
      serverSeq: evtSeq,
    });

    reply.code(201).send({
      ...occ,
      occurredAt: occ.occurredAt.toISOString(),
      createdAt: occ.createdAt.toISOString(),
      updatedAt: occ.updatedAt.toISOString(),
    });
  });

  app.get('/occurrences/:id', {
    schema: { tags: ['Ocorrências'], summary: 'Consultar detalhes, sessões e histórico de uma ocorrência' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    const rows = await db
      .select()
      .from(occurrences)
      .where(and(eq(occurrences.id, id), isNull(occurrences.deletedAt)));
    const occ = rows[0];
    if (!occ) throw new AppError(404, 'OCCURRENCE_NOT_FOUND', 'Ocorrência não encontrada.');

    await requireChurchAccess(db, user, occ.churchId);

    const sessions = await db
      .select()
      .from(diagnosticSessions)
      .where(and(eq(diagnosticSessions.occurrenceId, id), isNull(diagnosticSessions.deletedAt)))
      .orderBy(desc(diagnosticSessions.startedAt));

    const answers = await db
      .select()
      .from(diagnosticAnswers)
      .where(eq(diagnosticAnswers.churchId, occ.churchId))
      .orderBy(asc(diagnosticAnswers.answeredAt));

    const sessionIds = new Set(sessions.map((s) => s.id));
    const relatedAnswers = answers.filter((a) => sessionIds.has(a.sessionId));

    const events = await db
      .select()
      .from(occurrenceEvents)
      .where(eq(occurrenceEvents.occurrenceId, id))
      .orderBy(desc(occurrenceEvents.createdAt));

    return {
      occurrence: {
        ...occ,
        occurredAt: occ.occurredAt.toISOString(),
        createdAt: occ.createdAt.toISOString(),
        updatedAt: occ.updatedAt.toISOString(),
        aiRewrittenAt: occ.aiRewrittenAt ? occ.aiRewrittenAt.toISOString() : null,
      },
      sessions: sessions.map((s) => ({
        ...s,
        startedAt: s.startedAt.toISOString(),
        completedAt: s.completedAt ? s.completedAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
      answers: relatedAnswers.map((a) => ({
        ...a,
        answeredAt: a.answeredAt.toISOString(),
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      })),
      events: events.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  });

  app.patch('/occurrences/:id', {
    schema: { tags: ['Ocorrências'], summary: 'Atualizar ocorrência com detecção de conflito por versão' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    const input = updateOccurrenceSchema.parse(request.body);

    const rows = await db
      .select()
      .from(occurrences)
      .where(and(eq(occurrences.id, id), isNull(occurrences.deletedAt)));
    const existing = rows[0];
    if (!existing) throw new AppError(404, 'OCCURRENCE_NOT_FOUND', 'Ocorrência não encontrada.');
    await requireChurchAccess(db, user, existing.churchId);

    if (input.baseVersion !== undefined && input.baseVersion !== existing.version) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Esta ocorrência foi alterada em outro dispositivo.',
        { serverVersion: existing.version, serverRecord: existing },
      );
    }

    const seq = await conn.nextServerSeq();
    const updated = await db
      .update(occurrences)
      .set({
        ...(input.problemId !== undefined ? { problemId: input.problemId } : {}),
        ...(input.customProblemTitle !== undefined ? { customProblemTitle: input.customProblemTitle } : {}),
        ...(input.equipmentId !== undefined ? { equipmentId: input.equipmentId } : {}),
        ...(input.equipmentLabel !== undefined ? { equipmentLabel: input.equipmentLabel } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.resolutionSummary !== undefined ? { resolutionSummary: input.resolutionSummary } : {}),
        ...staleRewriteReset(existing, input),
        version: existing.version + 1,
        serverSeq: seq,
        updatedAt: new Date(),
      })
      .where(eq(occurrences.id, id))
      .returning();

    const occ = updated[0]!;
    const evtSeq = await conn.nextServerSeq();
    await db.insert(occurrenceEvents).values({
      churchId: occ.churchId,
      occurrenceId: occ.id,
      actorUserId: user.sub,
      eventType: 'occurrence.updated',
      payload: {
        previousStatus: existing.status,
        newStatus: occ.status,
        resolutionSummary: occ.resolutionSummary,
      },
      serverSeq: evtSeq,
    });

    return {
      ...occ,
      occurredAt: occ.occurredAt.toISOString(),
      createdAt: occ.createdAt.toISOString(),
      updatedAt: occ.updatedAt.toISOString(),
    };
  });

  // --- Diagnostic Sessions ---
  app.post('/diagnostic-sessions', {
    schema: { tags: ['Diagnósticos'], summary: 'Iniciar sessão de diagnóstico para uma ocorrência' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const input = createDiagnosticSessionSchema.parse(request.body);

    const occRows = await db
      .select()
      .from(occurrences)
      .where(and(eq(occurrences.id, input.occurrenceId), isNull(occurrences.deletedAt)));
    const occ = occRows[0];
    if (!occ) throw new AppError(404, 'OCCURRENCE_NOT_FOUND', 'Ocorrência não encontrada.');
    await requireChurchAccess(db, user, occ.churchId);

    const seq = await conn.nextServerSeq();
    const inserted = await db
      .insert(diagnosticSessions)
      .values({
        ...(input.id ? { id: input.id } : {}),
        churchId: occ.churchId,
        occurrenceId: occ.id,
        procedureId: input.procedureId,
        procedureVersionId: input.procedureVersionId,
        startedByUserId: user.sub,
        status: input.status,
        currentStepKey: input.currentStepKey,
        startedAt: input.startedAt ? new Date(input.startedAt) : new Date(),
        version: 1,
        serverSeq: seq,
      })
      .returning();

    reply.code(201).send({
      ...inserted[0]!,
      startedAt: inserted[0]!.startedAt.toISOString(),
      createdAt: inserted[0]!.createdAt.toISOString(),
      updatedAt: inserted[0]!.updatedAt.toISOString(),
    });
  });

  app.get('/diagnostic-sessions/:id', {
    schema: { tags: ['Diagnósticos'], summary: 'Consultar sessão de diagnóstico e respostas' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    const rows = await db
      .select()
      .from(diagnosticSessions)
      .where(and(eq(diagnosticSessions.id, id), isNull(diagnosticSessions.deletedAt)));
    const session = rows[0];
    if (!session) throw new AppError(404, 'SESSION_NOT_FOUND', 'Sessão não encontrada.');
    await requireChurchAccess(db, user, session.churchId);

    const answers = await db
      .select()
      .from(diagnosticAnswers)
      .where(eq(diagnosticAnswers.sessionId, id))
      .orderBy(asc(diagnosticAnswers.answeredAt));

    return {
      session: {
        ...session,
        startedAt: session.startedAt.toISOString(),
        completedAt: session.completedAt ? session.completedAt.toISOString() : null,
        createdAt: session.createdAt.toISOString(),
        updatedAt: session.updatedAt.toISOString(),
      },
      answers: answers.map((a) => ({
        ...a,
        answeredAt: a.answeredAt.toISOString(),
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      })),
    };
  });

  app.patch('/diagnostic-sessions/:id', {
    schema: { tags: ['Diagnósticos'], summary: 'Atualizar progresso, respostas ou conclusão da sessão' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    const input = updateDiagnosticSessionSchema.parse(request.body);

    const rows = await db
      .select()
      .from(diagnosticSessions)
      .where(and(eq(diagnosticSessions.id, id), isNull(diagnosticSessions.deletedAt)));
    const existing = rows[0];
    if (!existing) throw new AppError(404, 'SESSION_NOT_FOUND', 'Sessão não encontrada.');
    await requireChurchAccess(db, user, existing.churchId);

    if (input.baseVersion !== undefined && input.baseVersion !== existing.version) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Esta sessão de diagnóstico foi atualizada em outro dispositivo.',
        { serverVersion: existing.version, serverRecord: existing },
      );
    }

    const seq = await conn.nextServerSeq();
    const updated = await db
      .update(diagnosticSessions)
      .set({
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.currentStepKey !== undefined ? { currentStepKey: input.currentStepKey } : {}),
        ...(input.result !== undefined ? { result: input.result } : {}),
        ...(input.resultNotes !== undefined ? { resultNotes: input.resultNotes } : {}),
        ...(input.completedAt !== undefined
          ? { completedAt: input.completedAt ? new Date(input.completedAt) : null }
          : {}),
        version: existing.version + 1,
        serverSeq: seq,
        updatedAt: new Date(),
      })
      .where(eq(diagnosticSessions.id, id))
      .returning();

    if (input.answers && input.answers.length > 0) {
      for (const ans of input.answers) {
        const aSeq = await conn.nextServerSeq();
        if (ans.id) {
          const existingAns = await db
            .select({ id: diagnosticAnswers.id })
            .from(diagnosticAnswers)
            .where(eq(diagnosticAnswers.id, ans.id));
          if (existingAns.length > 0) {
            await db
              .update(diagnosticAnswers)
              .set({
                isInvalidated: ans.isInvalidated,
                optionKey: ans.optionKey,
                optionLabel: ans.optionLabel,
                serverSeq: aSeq,
                updatedAt: new Date(),
              })
              .where(eq(diagnosticAnswers.id, ans.id));
            continue;
          }
        }
        await db.insert(diagnosticAnswers).values({
          ...(ans.id ? { id: ans.id } : {}),
          churchId: existing.churchId,
          sessionId: id,
          stepKey: ans.stepKey,
          stepTitle: ans.stepTitle,
          questionText: ans.questionText,
          optionKey: ans.optionKey,
          optionLabel: ans.optionLabel,
          isInvalidated: ans.isInvalidated,
          answeredAt: ans.answeredAt ? new Date(ans.answeredAt) : new Date(),
          version: 1,
          serverSeq: aSeq,
        });
      }
    }

    return {
      session: {
        ...updated[0]!,
        startedAt: updated[0]!.startedAt.toISOString(),
        completedAt: updated[0]!.completedAt ? updated[0]!.completedAt.toISOString() : null,
        createdAt: updated[0]!.createdAt.toISOString(),
        updatedAt: updated[0]!.updatedAt.toISOString(),
      },
    };
  });
}
