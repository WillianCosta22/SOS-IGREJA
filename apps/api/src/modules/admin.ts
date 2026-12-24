import {
  adminCreateEquipmentSchema,
  adminCreateProblemSchema,
  adminCreateProcedureSchema,
  adminCreateProcedureVersionSchema,
  adminCreateSectorSchema,
  createChurchSchema,
  validateProcedureGraph,
} from '@sos-igreja/shared';
import crypto from 'node:crypto';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { DatabaseConnection } from '../db/client.js';
import {
  auditLogs,
  churches,
  churchMemberships,
  equipment,
  occurrences,
  problems,
  procedureOptions,
  procedures,
  procedureSteps,
  procedureVersions,
  sectors,
  users,
} from '../db/schema.js';
import { AppError, requireAuth, requirePlatformAdmin } from '../utils/authz.js';
import { slugify } from '../utils/security.js';
import { loadProcedureVersionsWithDetails } from './catalog.js';

export function registerAdminRoutes(app: FastifyInstance, conn: DatabaseConnection): void {
  const { db } = conn;

  app.get('/admin/stats', {
    schema: { tags: ['Administração'], summary: 'Indicadores gerais da plataforma' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);

    const [churchCount] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(churches)
      .where(isNull(churches.deletedAt));
    const [userCount] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(users)
      .where(isNull(users.deletedAt));
    const [sectorCount] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(sectors)
      .where(isNull(sectors.deletedAt));
    const [problemCount] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(problems)
      .where(isNull(problems.deletedAt));
    const [procedureCount] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(procedures)
      .where(isNull(procedures.deletedAt));
    const [occurrenceCount] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(occurrences)
      .where(isNull(occurrences.deletedAt));
    const [pendingCount] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(occurrences)
      .where(and(isNull(occurrences.deletedAt), eq(occurrences.status, 'em_andamento')));

    return {
      churches: churchCount?.c ?? 0,
      users: userCount?.c ?? 0,
      sectors: sectorCount?.c ?? 0,
      problems: problemCount?.c ?? 0,
      procedures: procedureCount?.c ?? 0,
      occurrences: occurrenceCount?.c ?? 0,
      pendingOccurrences: pendingCount?.c ?? 0,
    };
  });

  app.get('/admin/churches', {
    schema: { tags: ['Administração'], summary: 'Listar todas as igrejas' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const rows = await db
      .select()
      .from(churches)
      .where(isNull(churches.deletedAt))
      .orderBy(desc(churches.createdAt));
    return { data: rows };
  });

  app.post('/admin/churches', {
    schema: { tags: ['Administração'], summary: 'Criar igreja pelo painel administrativo' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const input = createChurchSchema.parse(request.body);
    const slug = `${slugify(input.name) || 'igreja'}-${crypto.randomBytes(3).toString('hex')}`;
    const inserted = await db
      .insert(churches)
      .values({ name: input.name, slug, city: input.city ?? null, state: input.state ?? null })
      .returning();
    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      churchId: inserted[0]!.id,
      action: 'admin.church.created',
      entityType: 'church',
      entityId: inserted[0]!.id,
      metadata: { name: input.name },
    });
    reply.code(201).send(inserted[0]);
  });

  app.get('/admin/users', {
    schema: { tags: ['Administração'], summary: 'Listar usuários da plataforma' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const rows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        isPlatformAdmin: users.isPlatformAdmin,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(isNull(users.deletedAt))
      .orderBy(desc(users.createdAt));

    const memberships = await db.select().from(churchMemberships);
    return {
      data: rows.map((u) => ({
        ...u,
        createdAt: u.createdAt.toISOString(),
        memberships: memberships.filter((m) => m.userId === u.id),
      })),
    };
  });

  app.get('/admin/occurrences', {
    schema: { tags: ['Administração'], summary: 'Consultar ocorrências recentes entre igrejas' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const rows = await db
      .select()
      .from(occurrences)
      .where(isNull(occurrences.deletedAt))
      .orderBy(desc(occurrences.occurredAt))
      .limit(100);
    return { data: rows };
  });

  app.post('/admin/sectors', {
    schema: { tags: ['Administração'], summary: 'Criar setor no catálogo oficial' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const input = adminCreateSectorSchema.parse(request.body);
    const inserted = await db.insert(sectors).values(input).returning();
    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      action: 'admin.sector.created',
      entityType: 'sector',
      entityId: inserted[0]!.id,
      metadata: { name: input.name },
    });
    reply.code(201).send(inserted[0]);
  });

  app.patch('/admin/sectors/:id', {
    schema: { tags: ['Administração'], summary: 'Atualizar setor no catálogo oficial' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const { id } = request.params as { id: string };
    const input = adminCreateSectorSchema.partial().parse(request.body);
    const existing = await db.select().from(sectors).where(eq(sectors.id, id));
    if (!existing[0]) throw new AppError(404, 'SECTOR_NOT_FOUND', 'Setor não encontrado.');
    const updated = await db
      .update(sectors)
      .set({ ...input, version: existing[0].version + 1, updatedAt: new Date() })
      .where(eq(sectors.id, id))
      .returning();
    return updated[0];
  });

  app.post('/admin/problems', {
    schema: { tags: ['Administração'], summary: 'Criar problema no catálogo oficial' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const input = adminCreateProblemSchema.parse(request.body);
    const inserted = await db.insert(problems).values(input).returning();
    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      action: 'admin.problem.created',
      entityType: 'problem',
      entityId: inserted[0]!.id,
      metadata: { title: input.title },
    });
    reply.code(201).send(inserted[0]);
  });

  app.post('/admin/equipment', {
    schema: { tags: ['Administração'], summary: 'Criar equipamento no catálogo' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const input = adminCreateEquipmentSchema.parse(request.body);
    const inserted = await db.insert(equipment).values(input).returning();
    reply.code(201).send(inserted[0]);
  });

  app.post('/admin/procedures', {
    schema: { tags: ['Administração'], summary: 'Criar novo procedimento com etapas e ramificações' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const input = adminCreateProcedureSchema.parse(request.body);

    const validation = validateProcedureGraph(input.startStepKey, input.steps);
    if (!validation.valid) {
      throw new AppError(
        400,
        'INVALID_PROCEDURE_GRAPH',
        'O fluxo do procedimento contém erros estruturais.',
        validation.issues,
      );
    }

    const insertedProc = await db
      .insert(procedures)
      .values({
        problemId: input.problemId,
        sectorId: input.sectorId,
        name: input.name,
        description: input.description,
        isReviewableDemo: input.isReviewableDemo,
        isActive: true,
        version: 1,
      })
      .returning();
    const proc = insertedProc[0]!;

    const status = input.publishImmediately ? 'published' : 'draft';
    const insertedVer = await db
      .insert(procedureVersions)
      .values({
        procedureId: proc.id,
        versionNumber: 1,
        status,
        changelog: input.changelog ?? 'Versão inicial criada pelo painel administrativo.',
        startStepKey: input.startStepKey,
        isReviewableDemo: input.isReviewableDemo,
        publishedBy: input.publishImmediately ? user.sub : null,
        publishedAt: input.publishImmediately ? new Date() : null,
      })
      .returning();
    const ver = insertedVer[0]!;

    for (const step of input.steps) {
      const sRows = await db
        .insert(procedureSteps)
        .values({
          procedureVersionId: ver.id,
          stepKey: step.stepKey,
          orderIndex: step.orderIndex,
          title: step.title,
          question: step.question,
          guidance: step.guidance ?? null,
          tipTitle: step.tipTitle ?? null,
          tipText: step.tipText ?? null,
          safetyWarning: step.safetyWarning ?? null,
          icon: step.icon,
          isTerminal: step.isTerminal,
          terminalGuidance: step.terminalGuidance ?? null,
        })
        .returning({ id: procedureSteps.id });
      const stepId = sRows[0]!.id;

      for (const opt of step.options) {
        await db.insert(procedureOptions).values({
          stepId,
          optionKey: opt.optionKey,
          orderIndex: opt.orderIndex,
          label: opt.label,
          tone: opt.tone,
          nextStepKey: opt.nextStepKey ?? null,
          stopsForSafety: opt.stopsForSafety,
          safetyStopMessage: opt.safetyStopMessage ?? null,
          triggersResolutionPrompt: opt.triggersResolutionPrompt,
        });
      }
    }

    if (input.publishImmediately) {
      await db
        .update(procedures)
        .set({ activeVersionId: ver.id, updatedAt: new Date() })
        .where(eq(procedures.id, proc.id));
    }

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      action: 'admin.procedure.created',
      entityType: 'procedure',
      entityId: proc.id,
      metadata: { name: proc.name, status },
    });

    const versionsMap = await loadProcedureVersionsWithDetails(db, [ver.id]);
    reply.code(201).send({
      ...proc,
      activeVersionId: input.publishImmediately ? ver.id : null,
      version: versionsMap.get(ver.id),
    });
  });

  app.post('/admin/procedures/:id/versions', {
    schema: { tags: ['Administração'], summary: 'Criar nova versão (rascunho) de procedimento' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const { id } = request.params as { id: string };
    const input = adminCreateProcedureVersionSchema.parse(request.body);

    const procRows = await db.select().from(procedures).where(eq(procedures.id, id));
    if (!procRows[0]) throw new AppError(404, 'PROCEDURE_NOT_FOUND', 'Procedimento não encontrado.');

    const validation = validateProcedureGraph(input.startStepKey, input.steps);
    if (!validation.valid) {
      throw new AppError(
        400,
        'INVALID_PROCEDURE_GRAPH',
        'O fluxo da nova versão contém erros estruturais.',
        validation.issues,
      );
    }

    const existingVers = await db
      .select({ versionNumber: procedureVersions.versionNumber })
      .from(procedureVersions)
      .where(eq(procedureVersions.procedureId, id));
    const nextNumber = Math.max(0, ...existingVers.map((v) => v.versionNumber)) + 1;

    const insertedVer = await db
      .insert(procedureVersions)
      .values({
        procedureId: id,
        versionNumber: nextNumber,
        status: 'draft',
        changelog: input.changelog ?? `Versão ${nextNumber}`,
        startStepKey: input.startStepKey,
        isReviewableDemo: input.isReviewableDemo,
      })
      .returning();
    const ver = insertedVer[0]!;

    for (const step of input.steps) {
      const sRows = await db
        .insert(procedureSteps)
        .values({
          procedureVersionId: ver.id,
          stepKey: step.stepKey,
          orderIndex: step.orderIndex,
          title: step.title,
          question: step.question,
          guidance: step.guidance ?? null,
          tipTitle: step.tipTitle ?? null,
          tipText: step.tipText ?? null,
          safetyWarning: step.safetyWarning ?? null,
          icon: step.icon,
          isTerminal: step.isTerminal,
          terminalGuidance: step.terminalGuidance ?? null,
        })
        .returning({ id: procedureSteps.id });
      const stepId = sRows[0]!.id;

      for (const opt of step.options) {
        await db.insert(procedureOptions).values({
          stepId,
          optionKey: opt.optionKey,
          orderIndex: opt.orderIndex,
          label: opt.label,
          tone: opt.tone,
          nextStepKey: opt.nextStepKey ?? null,
          stopsForSafety: opt.stopsForSafety,
          safetyStopMessage: opt.safetyStopMessage ?? null,
          triggersResolutionPrompt: opt.triggersResolutionPrompt,
        });
      }
    }

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      action: 'admin.procedure_version.created',
      entityType: 'procedure_version',
      entityId: ver.id,
      metadata: { procedureId: id, versionNumber: nextNumber },
    });

    reply.code(201).send(ver);
  });

  app.post('/admin/procedures/:id/versions/:versionId/publish', {
    schema: { tags: ['Administração'], summary: 'Publicar versão de procedimento para os dispositivos' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const { id, versionId } = request.params as { id: string; versionId: string };

    const procRows = await db.select().from(procedures).where(eq(procedures.id, id));
    const proc = procRows[0];
    if (!proc) throw new AppError(404, 'PROCEDURE_NOT_FOUND', 'Procedimento não encontrado.');

    const verRows = await db
      .select()
      .from(procedureVersions)
      .where(and(eq(procedureVersions.id, versionId), eq(procedureVersions.procedureId, id)));
    const ver = verRows[0];
    if (!ver) throw new AppError(404, 'VERSION_NOT_FOUND', 'Versão não encontrada.');

    if (proc.activeVersionId && proc.activeVersionId !== ver.id) {
      await db
        .update(procedureVersions)
        .set({ status: 'archived', updatedAt: new Date() })
        .where(eq(procedureVersions.id, proc.activeVersionId));
    }

    await db
      .update(procedureVersions)
      .set({
        status: 'published',
        publishedBy: user.sub,
        publishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(procedureVersions.id, ver.id));

    await db
      .update(procedures)
      .set({
        activeVersionId: ver.id,
        version: proc.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(procedures.id, id));

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      action: 'admin.procedure_version.published',
      entityType: 'procedure_version',
      entityId: ver.id,
      metadata: { procedureId: id, versionNumber: ver.versionNumber },
    });

    return { ok: true, activeVersionId: ver.id, procedureVersion: proc.version + 1 };
  });

  app.get('/admin/audit-logs', {
    schema: { tags: ['Administração'], summary: 'Consultar registros de auditoria administrativa' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    requirePlatformAdmin(user);
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    return { data: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) };
  });
}
