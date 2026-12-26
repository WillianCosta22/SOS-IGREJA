import type { ProcedureDTO, ProcedureStepDTO, ProcedureVersionDTO } from '@sos-igreja/shared';
import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { DatabaseConnection } from '../db/client.js';
import {
  equipmentCatalog,
  equipment,
  problems,
  procedureOptions,
  procedures,
  procedureSteps,
  procedureVersions,
  sectors,
} from '../db/schema.js';
import { AppError } from '../utils/authz.js';
import { curatedKnowledgeQuerySchema } from '@sos-igreja/shared';
import { filterCuratedKnowledge, loadCuratedKnowledge, resolveSectorSlug } from '../services/knowledge.js';

export async function loadProcedureVersionsWithDetails(
  db: DatabaseConnection['db'],
  versionIds: string[],
): Promise<Map<string, ProcedureVersionDTO>> {
  const result = new Map<string, ProcedureVersionDTO>();
  if (versionIds.length === 0) return result;

  const versions = await db
    .select()
    .from(procedureVersions)
    .where(inArray(procedureVersions.id, versionIds));

  const steps = await db
    .select()
    .from(procedureSteps)
    .where(inArray(procedureSteps.procedureVersionId, versionIds))
    .orderBy(asc(procedureSteps.orderIndex));

  const stepIds = steps.map((s) => s.id);
  const options =
    stepIds.length > 0
      ? await db
          .select()
          .from(procedureOptions)
          .where(inArray(procedureOptions.stepId, stepIds))
          .orderBy(asc(procedureOptions.orderIndex))
      : [];

  const optionsByStep = new Map<string, typeof options>();
  for (const opt of options) {
    const arr = optionsByStep.get(opt.stepId) ?? [];
    arr.push(opt);
    optionsByStep.set(opt.stepId, arr);
  }

  const stepsByVersion = new Map<string, ProcedureStepDTO[]>();
  for (const s of steps) {
    const stepOptions = (optionsByStep.get(s.id) ?? []).map((o) => ({
      optionKey: o.optionKey,
      orderIndex: o.orderIndex,
      label: o.label,
      tone: o.tone as ProcedureStepDTO['options'][number]['tone'],
      nextStepKey: o.nextStepKey,
      stopsForSafety: o.stopsForSafety,
      safetyStopMessage: o.safetyStopMessage,
      triggersResolutionPrompt: o.triggersResolutionPrompt,
    }));
    const list = stepsByVersion.get(s.procedureVersionId) ?? [];
    list.push({
      stepKey: s.stepKey,
      orderIndex: s.orderIndex,
      title: s.title,
      question: s.question,
      guidance: s.guidance,
      tipTitle: s.tipTitle,
      tipText: s.tipText,
      safetyWarning: s.safetyWarning,
      icon: s.icon,
      isTerminal: s.isTerminal,
      terminalGuidance: s.terminalGuidance,
      options: stepOptions,
    });
    stepsByVersion.set(s.procedureVersionId, list);
  }

  for (const v of versions) {
    result.set(v.id, {
      id: v.id,
      procedureId: v.procedureId,
      versionNumber: v.versionNumber,
      status: v.status as ProcedureVersionDTO['status'],
      changelog: v.changelog,
      startStepKey: v.startStepKey,
      isReviewableDemo: v.isReviewableDemo,
      publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
      steps: stepsByVersion.get(v.id) ?? [],
    });
  }

  return result;
}

export function registerCatalogRoutes(app: FastifyInstance, conn: DatabaseConnection): void {
  const { db } = conn;

  app.get('/sectors', {
    schema: { tags: ['Catálogo'], summary: 'Listar setores ativos' },
  }, async (request) => {
    const q = request.query as { category?: string; search?: string };
    const rows = await db
      .select()
      .from(sectors)
      .where(and(isNull(sectors.deletedAt), eq(sectors.isActive, true)))
      .orderBy(asc(sectors.sortOrder), asc(sectors.name));

    let filtered = rows;
    if (q.category && q.category !== 'todos') {
      filtered = filtered.filter((s) => s.category === q.category);
    }
    if (q.search?.trim()) {
      const term = q.search.trim().toLowerCase();
      filtered = filtered.filter(
        (s) => s.name.toLowerCase().includes(term) || s.description.toLowerCase().includes(term),
      );
    }

    return {
      data: filtered.map((s) => ({
        id: s.id,
        slug: s.slug,
        name: s.name,
        description: s.description,
        category: s.category,
        icon: s.icon,
        sortOrder: s.sortOrder,
        isActive: s.isActive,
        version: s.version,
        updatedAt: s.updatedAt.toISOString(),
      })),
    };
  });

  app.get('/sectors/:id', {
    schema: { tags: ['Catálogo'], summary: 'Detalhes de um setor' },
  }, async (request) => {
    const { id } = request.params as { id: string };
    const rows = await db
      .select()
      .from(sectors)
      .where(and(eq(sectors.id, id), isNull(sectors.deletedAt)));
    const s = rows[0];
    if (!s) throw new AppError(404, 'SECTOR_NOT_FOUND', 'Setor não encontrado.');

    const sectorEquipment = await db
      .select()
      .from(equipment)
      .where(and(eq(equipment.sectorId, id), isNull(equipment.deletedAt), eq(equipment.isActive, true)));

    const sectorProblems = await db
      .select()
      .from(problems)
      .where(and(eq(problems.sectorId, id), isNull(problems.deletedAt), eq(problems.isActive, true)));

    return {
      sector: {
        ...s,
        updatedAt: s.updatedAt.toISOString(),
      },
      equipment: sectorEquipment.map((e) => ({ ...e, updatedAt: e.updatedAt.toISOString() })),
      problems: sectorProblems.map((p) => ({ ...p, updatedAt: p.updatedAt.toISOString() })),
    };
  });

  app.get('/sectors/:id/problems', {
    schema: { tags: ['Catálogo'], summary: 'Listar problemas de um setor' },
  }, async (request) => {
    const { id } = request.params as { id: string };
    const rows = await db
      .select()
      .from(problems)
      .where(and(eq(problems.sectorId, id), isNull(problems.deletedAt), eq(problems.isActive, true)));
    return {
      data: rows.map((p) => ({
        ...p,
        updatedAt: p.updatedAt.toISOString(),
      })),
    };
  });

  app.get('/problems', {
    schema: { tags: ['Catálogo'], summary: 'Listar problemas do catálogo' },
  }, async (request) => {
    const q = request.query as { sectorId?: string; search?: string };
    const conds = [isNull(problems.deletedAt), eq(problems.isActive, true)];
    if (q.sectorId) conds.push(eq(problems.sectorId, q.sectorId));
    const rows = await db
      .select()
      .from(problems)
      .where(and(...conds));

    let filtered = rows;
    if (q.search?.trim()) {
      const term = q.search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          p.description.toLowerCase().includes(term) ||
          p.keywords.some((k) => k.toLowerCase().includes(term)),
      );
    }

    return {
      data: filtered.map((p) => ({
        ...p,
        updatedAt: p.updatedAt.toISOString(),
      })),
    };
  });

  app.get('/equipment', {
    schema: { tags: ['Catálogo'], summary: 'Listar equipamentos comuns' },
  }, async (request) => {
    const q = request.query as { sectorId?: string };
    const conds = [isNull(equipment.deletedAt), eq(equipment.isActive, true), isNull(equipment.churchId)];
    if (q.sectorId) conds.push(eq(equipment.sectorId, q.sectorId));
    const rows = await db.select().from(equipment).where(and(...conds));
    const catConds = [eq(equipmentCatalog.isActive, true)];
    if (q.sectorId) catConds.push(eq(equipmentCatalog.sectorId, q.sectorId));
    const catalogRows = await db
      .select()
      .from(equipmentCatalog)
      .where(and(...catConds))
      .orderBy(asc(equipmentCatalog.sortOrder), asc(equipmentCatalog.name));
    return {
      data: rows.map((e) => ({
        ...e,
        updatedAt: e.updatedAt.toISOString(),
      })),
      // Catálogo completo de equipamentos/dispositivos por setor (tabela equipment_catalog)
      catalog: catalogRows.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    };
  });

  app.get('/equipment-catalog', {
    schema: { tags: ['Catálogo'], summary: 'Listar o catálogo de equipamentos e dispositivos por setor' },
  }, async (request) => {
    const q = request.query as { sectorId?: string };
    const conds = [eq(equipmentCatalog.isActive, true)];
    if (q.sectorId) conds.push(eq(equipmentCatalog.sectorId, q.sectorId));
    const rows = await db
      .select()
      .from(equipmentCatalog)
      .where(and(...conds))
      .orderBy(asc(equipmentCatalog.sortOrder), asc(equipmentCatalog.name));
    return {
      data: rows.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    };
  });


  app.get('/knowledge', {
    schema: { tags: ['Catálogo'], summary: 'Base de conhecimento curada: problemas reais com solução confirmada (filtro por setor e busca)' },
  }, async (request) => {
    const q = curatedKnowledgeQuerySchema.parse(request.query ?? {});
    const all = await loadCuratedKnowledge(db);
    const sectorSlug = await resolveSectorSlug(db, q.sector);
    const data = filterCuratedKnowledge(all, sectorSlug, q.q);
    return {
      data,
      total: data.length,
      totalAvailable: all.length,
      sector: sectorSlug,
      query: q.q ?? null,
    };
  });

  app.get('/procedures', {
    schema: { tags: ['Catálogo'], summary: 'Listar procedimentos publicados com suas etapas' },
  }, async (request) => {
    const q = request.query as { sectorId?: string; problemId?: string; includeSteps?: string };
    const conds = [isNull(procedures.deletedAt), eq(procedures.isActive, true)];
    if (q.sectorId) conds.push(eq(procedures.sectorId, q.sectorId));
    if (q.problemId) conds.push(eq(procedures.problemId, q.problemId));

    const rows = await db.select().from(procedures).where(and(...conds));
    const activeIds = rows
      .map((p) => p.activeVersionId)
      .filter((id): id is string => Boolean(id));
    const includeSteps = q.includeSteps !== 'false';
    const versionsMap = includeSteps
      ? await loadProcedureVersionsWithDetails(db, activeIds)
      : new Map<string, ProcedureVersionDTO>();

    const data: ProcedureDTO[] = rows.map((p) => ({
      id: p.id,
      problemId: p.problemId,
      sectorId: p.sectorId,
      name: p.name,
      description: p.description,
      isReviewableDemo: p.isReviewableDemo,
      relatedEquipmentIds: [],
      isActive: p.isActive,
      version: p.version,
      activeVersion: p.activeVersionId ? (versionsMap.get(p.activeVersionId) ?? null) : null,
      updatedAt: p.updatedAt.toISOString(),
    }));

    return { data };
  });

  app.get('/procedures/updates', {
    schema: { tags: ['Catálogo'], summary: 'Baixar atualizações incrementais do catálogo' },
  }, async (request) => {
    const q = request.query as { since?: string };
    const sinceDate = q.since && !Number.isNaN(Date.parse(q.since)) ? new Date(q.since) : new Date(0);

    const updatedSectors = await db
      .select()
      .from(sectors)
      .where(and(gt(sectors.updatedAt, sinceDate), isNull(sectors.deletedAt)));
    const updatedProblems = await db
      .select()
      .from(problems)
      .where(and(gt(problems.updatedAt, sinceDate), isNull(problems.deletedAt)));
    const updatedEquipment = await db
      .select()
      .from(equipment)
      .where(and(gt(equipment.updatedAt, sinceDate), isNull(equipment.deletedAt), isNull(equipment.churchId)));
    const updatedProcedures = await db
      .select()
      .from(procedures)
      .where(and(gt(procedures.updatedAt, sinceDate), isNull(procedures.deletedAt)));

    const versionIds = updatedProcedures
      .map((p) => p.activeVersionId)
      .filter((id): id is string => Boolean(id));
    const versionsMap = await loadProcedureVersionsWithDetails(db, versionIds);

    const nowRow = await db.execute(sql`SELECT now()::text AS server_time`);
    const serverTime =
      (nowRow.rows as Array<{ server_time?: string }>)[0]?.server_time ?? new Date().toISOString();

    return {
      since: sinceDate.toISOString(),
      serverTime: new Date(serverTime).toISOString(),
      hasUpdates:
        updatedSectors.length > 0 ||
        updatedProblems.length > 0 ||
        updatedEquipment.length > 0 ||
        updatedProcedures.length > 0,
      sectors: updatedSectors.map((s) => ({ ...s, updatedAt: s.updatedAt.toISOString() })),
      equipment: updatedEquipment.map((e) => ({ ...e, updatedAt: e.updatedAt.toISOString() })),
      problems: updatedProblems.map((p) => ({ ...p, updatedAt: p.updatedAt.toISOString() })),
      procedures: updatedProcedures.map((p) => ({
        id: p.id,
        problemId: p.problemId,
        sectorId: p.sectorId,
        name: p.name,
        description: p.description,
        isReviewableDemo: p.isReviewableDemo,
        relatedEquipmentIds: [],
        isActive: p.isActive,
        version: p.version,
        activeVersion: p.activeVersionId ? (versionsMap.get(p.activeVersionId) ?? null) : null,
        updatedAt: p.updatedAt.toISOString(),
      })),
    };
  });

  app.get('/procedures/:id', {
    schema: { tags: ['Catálogo'], summary: 'Detalhes de um procedimento publicado' },
  }, async (request) => {
    const { id } = request.params as { id: string };
    const rows = await db
      .select()
      .from(procedures)
      .where(and(eq(procedures.id, id), isNull(procedures.deletedAt)));
    const p = rows[0];
    if (!p) throw new AppError(404, 'PROCEDURE_NOT_FOUND', 'Procedimento não encontrado.');

    const versionsMap = p.activeVersionId
      ? await loadProcedureVersionsWithDetails(db, [p.activeVersionId])
      : new Map<string, ProcedureVersionDTO>();

    return {
      id: p.id,
      problemId: p.problemId,
      sectorId: p.sectorId,
      name: p.name,
      description: p.description,
      isReviewableDemo: p.isReviewableDemo,
      relatedEquipmentIds: [],
      isActive: p.isActive,
      version: p.version,
      activeVersion: p.activeVersionId ? (versionsMap.get(p.activeVersionId) ?? null) : null,
      updatedAt: p.updatedAt.toISOString(),
    };
  });
}
