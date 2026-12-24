import {
  syncPullQuerySchema,
  syncPushSchema,
  type SyncPushResultItem,
} from '@sos-igreja/shared';
import { and, asc, eq, gt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { DatabaseConnection } from '../db/client.js';
import {
  diagnosticAnswers,
  diagnosticSessions,
  occurrenceEvents,
  occurrences,
  syncOperations,
} from '../db/schema.js';
import { requireAuth, requireChurchAccess } from '../utils/authz.js';

export function registerSyncRoutes(app: FastifyInstance, conn: DatabaseConnection): void {
  const { db } = conn;

  app.post('/sync/push', {
    schema: {
      tags: ['Sincronização'],
      summary: 'Enviar lote de operações offline com idempotência e detecção de conflitos',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const input = syncPushSchema.parse(request.body);
    await requireChurchAccess(db, user, input.churchId);

    const results: SyncPushResultItem[] = [];

    for (const op of input.operations) {
      // 1. Check idempotency key first (duplicate protection on lost responses/retries)
      const prevOp = await db
        .select()
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.churchId, input.churchId),
            eq(syncOperations.idempotencyKey, op.idempotencyKey),
          ),
        );

      if (prevOp[0]) {
        results.push({
          operationId: op.id,
          idempotencyKey: op.idempotencyKey,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'duplicate',
          ...(prevOp[0].result as Partial<SyncPushResultItem>),
        });
        continue;
      }

      try {
        const p = op.payload;

        if (op.entityType === 'occurrence') {
          const existingRows = await db
            .select()
            .from(occurrences)
            .where(eq(occurrences.id, op.entityId));
          const existing = existingRows[0];

          // Prevent cross-church hijack!
          if (existing && existing.churchId !== input.churchId) {
            results.push({
              operationId: op.id,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'rejected',
              error: 'Registro pertence a outra igreja.',
            });
            continue;
          }

          if (op.operation === 'create' && !existing) {
            const seq = await conn.nextServerSeq();
            const inserted = await db
              .insert(occurrences)
              .values({
                id: op.entityId,
                churchId: input.churchId,
                sectorId: String(p.sectorId),
                problemId: p.problemId ? String(p.problemId) : null,
                customProblemTitle: p.customProblemTitle ? String(p.customProblemTitle) : null,
                equipmentId: p.equipmentId ? String(p.equipmentId) : null,
                equipmentLabel: p.equipmentLabel ? String(p.equipmentLabel) : null,
                createdByUserId: user.sub,
                sourceOccurrenceId: p.sourceOccurrenceId ? String(p.sourceOccurrenceId) : null,
                originMode: p.originMode === 'local' ? 'local' : 'authenticated',
                description: String(p.description ?? ''),
                status: String(p.status ?? 'em_andamento'),
                resolutionSummary: p.resolutionSummary ? String(p.resolutionSummary) : null,
                occurredAt: p.occurredAt ? new Date(String(p.occurredAt)) : new Date(),
                version: 1,
                serverSeq: seq,
              })
              .returning();
            const resObj = { serverVersion: 1, serverSeq: seq };
            await db.insert(syncOperations).values({
              churchId: input.churchId,
              userId: user.sub,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              operation: op.operation,
              payload: p,
              status: 'applied',
              result: resObj,
            });
            results.push({
              operationId: op.id,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'applied',
              ...resObj,
              serverRecord: inserted[0]
                ? {
                    ...inserted[0],
                    occurredAt: inserted[0].occurredAt.toISOString(),
                    createdAt: inserted[0].createdAt.toISOString(),
                    updatedAt: inserted[0].updatedAt.toISOString(),
                  }
                : undefined,
            });
            continue;
          }

          if (existing) {
            if (
              op.operation === 'update' &&
              op.baseVersion != null &&
              existing.version > op.baseVersion
            ) {
              results.push({
                operationId: op.id,
                idempotencyKey: op.idempotencyKey,
                entityType: op.entityType,
                entityId: op.entityId,
                status: 'conflict',
                serverVersion: existing.version,
                serverSeq: existing.serverSeq,
                serverRecord: {
                  ...existing,
                  occurredAt: existing.occurredAt.toISOString(),
                  createdAt: existing.createdAt.toISOString(),
                  updatedAt: existing.updatedAt.toISOString(),
                },
                error: 'Conflito de versão: o registro foi alterado em outro dispositivo.',
              });
              continue;
            }

            if (op.operation === 'create') {
              // Already exists in same church -> treat idempotently
              const resObj = { serverVersion: existing.version, serverSeq: existing.serverSeq };
              await db.insert(syncOperations).values({
                churchId: input.churchId,
                userId: user.sub,
                idempotencyKey: op.idempotencyKey,
                entityType: op.entityType,
                entityId: op.entityId,
                operation: op.operation,
                payload: p,
                status: 'duplicate',
                result: resObj,
              });
              results.push({
                operationId: op.id,
                idempotencyKey: op.idempotencyKey,
                entityType: op.entityType,
                entityId: op.entityId,
                status: 'duplicate',
                ...resObj,
              });
              continue;
            }

            const seq = await conn.nextServerSeq();
            const newVersion = existing.version + 1;
            const updated = await db
              .update(occurrences)
              .set({
                ...(p.problemId !== undefined ? { problemId: p.problemId ? String(p.problemId) : null } : {}),
                ...(p.customProblemTitle !== undefined
                  ? { customProblemTitle: p.customProblemTitle ? String(p.customProblemTitle) : null }
                  : {}),
                ...(p.equipmentLabel !== undefined
                  ? { equipmentLabel: p.equipmentLabel ? String(p.equipmentLabel) : null }
                  : {}),
                ...(p.description !== undefined ? { description: String(p.description) } : {}),
                ...(p.status !== undefined ? { status: String(p.status) } : {}),
                ...(p.resolutionSummary !== undefined
                  ? { resolutionSummary: p.resolutionSummary ? String(p.resolutionSummary) : null }
                  : {}),
                ...(op.operation === 'delete' ? { deletedAt: new Date() } : {}),
                ...((p.description !== undefined && String(p.description) !== existing.description) ||
                (p.resolutionSummary !== undefined &&
                  (p.resolutionSummary ? String(p.resolutionSummary) : null) !== (existing.resolutionSummary ?? null))
                  ? { aiRewrittenDescription: null, aiRewrittenSolution: null, aiRewrittenAt: null, aiModel: null }
                  : {}),
                version: newVersion,
                serverSeq: seq,
                updatedAt: new Date(),
              })
              .where(eq(occurrences.id, op.entityId))
              .returning();

            const resObj = { serverVersion: newVersion, serverSeq: seq };
            await db.insert(syncOperations).values({
              churchId: input.churchId,
              userId: user.sub,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              operation: op.operation,
              payload: p,
              status: 'applied',
              result: resObj,
            });
            results.push({
              operationId: op.id,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'applied',
              ...resObj,
              serverRecord: updated[0]
                ? {
                    ...updated[0],
                    occurredAt: updated[0].occurredAt.toISOString(),
                    createdAt: updated[0].createdAt.toISOString(),
                    updatedAt: updated[0].updatedAt.toISOString(),
                  }
                : undefined,
            });
            continue;
          }
        }

        if (op.entityType === 'diagnostic_session') {
          const existingRows = await db
            .select()
            .from(diagnosticSessions)
            .where(eq(diagnosticSessions.id, op.entityId));
          const existing = existingRows[0];

          if (existing && existing.churchId !== input.churchId) {
            results.push({
              operationId: op.id,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'rejected',
              error: 'Sessão pertence a outra igreja.',
            });
            continue;
          }

          if (!existing) {
            const seq = await conn.nextServerSeq();
            await db.insert(diagnosticSessions).values({
              id: op.entityId,
              churchId: input.churchId,
              occurrenceId: String(p.occurrenceId),
              procedureId: String(p.procedureId),
              procedureVersionId: String(p.procedureVersionId),
              startedByUserId: user.sub,
              status: String(p.status ?? 'em_andamento'),
              currentStepKey: String(p.currentStepKey ?? ''),
              result: p.result ? String(p.result) : null,
              resultNotes: p.resultNotes ? String(p.resultNotes) : null,
              startedAt: p.startedAt ? new Date(String(p.startedAt)) : new Date(),
              completedAt: p.completedAt ? new Date(String(p.completedAt)) : null,
              version: 1,
              serverSeq: seq,
            });
            const resObj = { serverVersion: 1, serverSeq: seq };
            await db.insert(syncOperations).values({
              churchId: input.churchId,
              userId: user.sub,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              operation: op.operation,
              payload: p,
              status: 'applied',
              result: resObj,
            });
            results.push({
              operationId: op.id,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'applied',
              ...resObj,
            });
            continue;
          }

          if (
            op.operation === 'update' &&
            op.baseVersion != null &&
            existing.version > op.baseVersion
          ) {
            results.push({
              operationId: op.id,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'conflict',
              serverVersion: existing.version,
              serverSeq: existing.serverSeq,
              serverRecord: {
                ...existing,
                startedAt: existing.startedAt.toISOString(),
                completedAt: existing.completedAt ? existing.completedAt.toISOString() : null,
                createdAt: existing.createdAt.toISOString(),
                updatedAt: existing.updatedAt.toISOString(),
              },
              error: 'Conflito de versão na sessão de diagnóstico.',
            });
            continue;
          }

          const seq = await conn.nextServerSeq();
          const newVersion = existing.version + 1;
          await db
            .update(diagnosticSessions)
            .set({
              ...(p.status !== undefined ? { status: String(p.status) } : {}),
              ...(p.currentStepKey !== undefined ? { currentStepKey: String(p.currentStepKey) } : {}),
              ...(p.result !== undefined ? { result: p.result ? String(p.result) : null } : {}),
              ...(p.resultNotes !== undefined
                ? { resultNotes: p.resultNotes ? String(p.resultNotes) : null }
                : {}),
              ...(p.completedAt !== undefined
                ? { completedAt: p.completedAt ? new Date(String(p.completedAt)) : null }
                : {}),
              version: newVersion,
              serverSeq: seq,
              updatedAt: new Date(),
            })
            .where(eq(diagnosticSessions.id, op.entityId));

          const resObj = { serverVersion: newVersion, serverSeq: seq };
          await db.insert(syncOperations).values({
            churchId: input.churchId,
            userId: user.sub,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            operation: op.operation,
            payload: p,
            status: 'applied',
            result: resObj,
          });
          results.push({
            operationId: op.id,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'applied',
            ...resObj,
          });
          continue;
        }

        if (op.entityType === 'diagnostic_answer') {
          const existingRows = await db
            .select()
            .from(diagnosticAnswers)
            .where(eq(diagnosticAnswers.id, op.entityId));
          const existing = existingRows[0];

          if (existing && existing.churchId !== input.churchId) {
            results.push({
              operationId: op.id,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'rejected',
              error: 'Resposta pertence a outra igreja.',
            });
            continue;
          }

          const seq = await conn.nextServerSeq();
          if (!existing) {
            await db.insert(diagnosticAnswers).values({
              id: op.entityId,
              churchId: input.churchId,
              sessionId: String(p.sessionId),
              stepKey: String(p.stepKey),
              stepTitle: String(p.stepTitle ?? p.stepKey),
              questionText: String(p.questionText ?? ''),
              optionKey: String(p.optionKey),
              optionLabel: String(p.optionLabel ?? p.optionKey),
              isInvalidated: Boolean(p.isInvalidated),
              answeredAt: p.answeredAt ? new Date(String(p.answeredAt)) : new Date(),
              version: 1,
              serverSeq: seq,
            });
          } else {
            await db
              .update(diagnosticAnswers)
              .set({
                isInvalidated: Boolean(p.isInvalidated),
                version: existing.version + 1,
                serverSeq: seq,
                updatedAt: new Date(),
              })
              .where(eq(diagnosticAnswers.id, op.entityId));
          }

          const resObj = { serverVersion: (existing?.version ?? 0) + 1, serverSeq: seq };
          await db.insert(syncOperations).values({
            churchId: input.churchId,
            userId: user.sub,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            operation: op.operation,
            payload: p,
            status: 'applied',
            result: resObj,
          });
          results.push({
            operationId: op.id,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'applied',
            ...resObj,
          });
          continue;
        }

        if (op.entityType === 'occurrence_event') {
          const seq = await conn.nextServerSeq();
          await db
            .insert(occurrenceEvents)
            .values({
              id: op.entityId,
              churchId: input.churchId,
              occurrenceId: String(p.occurrenceId),
              actorUserId: user.sub,
              eventType: String(p.eventType ?? 'event'),
              payload: (p.payload as Record<string, unknown>) ?? {},
              serverSeq: seq,
              createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
            })
            .onConflictDoNothing({ target: occurrenceEvents.id });

          const resObj = { serverVersion: 1, serverSeq: seq };
          await db.insert(syncOperations).values({
            churchId: input.churchId,
            userId: user.sub,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            operation: op.operation,
            payload: p,
            status: 'applied',
            result: resObj,
          });
          results.push({
            operationId: op.id,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'applied',
            ...resObj,
          });
          continue;
        }

        results.push({
          operationId: op.id,
          idempotencyKey: op.idempotencyKey,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'rejected',
          error: 'Operação não suportada.',
        });
      } catch (err) {
        results.push({
          operationId: op.id,
          idempotencyKey: op.idempotencyKey,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'rejected',
          error: err instanceof Error ? err.message : 'Erro ao processar operação.',
        });
      }
    }

    return { results, serverTime: new Date().toISOString() };
  });

  app.get('/sync/pull', {
    schema: {
      tags: ['Sincronização'],
      summary: 'Baixar alterações incrementais da igreja desde o último cursor (serverSeq)',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const q = syncPullQuerySchema.parse(request.query);
    await requireChurchAccess(db, user, q.churchId);

    const occRows = await db
      .select()
      .from(occurrences)
      .where(and(eq(occurrences.churchId, q.churchId), gt(occurrences.serverSeq, q.cursor)))
      .orderBy(asc(occurrences.serverSeq))
      .limit(q.limit);

    const sessRows = await db
      .select()
      .from(diagnosticSessions)
      .where(
        and(eq(diagnosticSessions.churchId, q.churchId), gt(diagnosticSessions.serverSeq, q.cursor)),
      )
      .orderBy(asc(diagnosticSessions.serverSeq))
      .limit(q.limit);

    const ansRows = await db
      .select()
      .from(diagnosticAnswers)
      .where(
        and(eq(diagnosticAnswers.churchId, q.churchId), gt(diagnosticAnswers.serverSeq, q.cursor)),
      )
      .orderBy(asc(diagnosticAnswers.serverSeq))
      .limit(q.limit);

    const evtRows = await db
      .select()
      .from(occurrenceEvents)
      .where(
        and(eq(occurrenceEvents.churchId, q.churchId), gt(occurrenceEvents.serverSeq, q.cursor)),
      )
      .orderBy(asc(occurrenceEvents.serverSeq))
      .limit(q.limit);

    const maxSeq = Math.max(
      q.cursor,
      ...occRows.map((r) => Number(r.serverSeq)),
      ...sessRows.map((r) => Number(r.serverSeq)),
      ...ansRows.map((r) => Number(r.serverSeq)),
      ...evtRows.map((r) => Number(r.serverSeq)),
    );

    const hasMore =
      occRows.length === q.limit ||
      sessRows.length === q.limit ||
      ansRows.length === q.limit ||
      evtRows.length === q.limit;

    return {
      cursor: q.cursor,
      nextCursor: maxSeq,
      hasMore,
      serverTime: new Date().toISOString(),
      occurrences: occRows.map((r) => ({
        ...r,
        serverSeq: Number(r.serverSeq),
        occurredAt: r.occurredAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
        aiRewrittenAt: r.aiRewrittenAt ? r.aiRewrittenAt.toISOString() : null,
      })),
      diagnosticSessions: sessRows.map((r) => ({
        ...r,
        serverSeq: Number(r.serverSeq),
        startedAt: r.startedAt.toISOString(),
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
      })),
      diagnosticAnswers: ansRows.map((r) => ({
        ...r,
        serverSeq: Number(r.serverSeq),
        answeredAt: r.answeredAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      occurrenceEvents: evtRows.map((r) => ({
        ...r,
        serverSeq: Number(r.serverSeq),
        createdAt: r.createdAt.toISOString(),
      })),
    };
  });
}
