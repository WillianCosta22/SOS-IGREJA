import {
  SEED_EQUIPMENT,
  SEED_EQUIPMENT_CATALOG,
  SEED_PROBLEMS,
  SEED_PROCEDURES,
  SEED_SECTORS,
} from '@sos-igreja/shared';
import { eq } from 'drizzle-orm';
import type { DatabaseConnection } from './client.js';
import {
  equipment,
  equipmentCatalog,
  problems,
  procedureOptions,
  procedures,
  procedureSteps,
  procedureVersions,
  sectors,
  users,
} from './schema.js';
import { hashPassword } from '../utils/security.js';

export async function seedCatalog(conn: DatabaseConnection): Promise<void> {
  const { db } = conn;

  for (const s of SEED_SECTORS) {
    await db
      .insert(sectors)
      .values({
        id: s.id,
        slug: s.slug,
        name: s.name,
        description: s.description,
        category: s.category,
        icon: s.icon,
        sortOrder: s.sortOrder,
        isActive: s.isActive,
        version: s.version,
      })
      .onConflictDoNothing({ target: sectors.id });
  }

  for (const eqItem of SEED_EQUIPMENT) {
    await db
      .insert(equipment)
      .values({
        id: eqItem.id,
        sectorId: eqItem.sectorId,
        churchId: null,
        name: eqItem.name,
        description: eqItem.description ?? null,
        isCommon: eqItem.isCommon,
        isActive: eqItem.isActive,
      })
      .onConflictDoNothing({ target: equipment.id });
  }

  for (const item of SEED_EQUIPMENT_CATALOG) {
    await db
      .insert(equipmentCatalog)
      .values({
        id: item.id,
        sectorId: item.sectorId,
        slug: item.slug,
        name: item.name,
        category: item.category,
        keywords: item.keywords,
        sortOrder: item.sortOrder,
        isActive: item.isActive,
      })
      .onConflictDoNothing({ target: equipmentCatalog.slug });
  }

  for (const p of SEED_PROBLEMS) {
    await db
      .insert(problems)
      .values({
        id: p.id,
        sectorId: p.sectorId,
        title: p.title,
        description: p.description,
        keywords: p.keywords,
        frequencyScore: p.frequencyScore,
        isActive: p.isActive,
        version: p.version,
      })
      .onConflictDoNothing({ target: problems.id });
  }

  for (const proc of SEED_PROCEDURES) {
    const activeVer = proc.activeVersion;
    if (!activeVer) continue;

    await db
      .insert(procedures)
      .values({
        id: proc.id,
        problemId: proc.problemId,
        sectorId: proc.sectorId,
        name: proc.name,
        description: proc.description,
        isReviewableDemo: proc.isReviewableDemo,
        activeVersionId: activeVer.id,
        isActive: proc.isActive,
        version: proc.version,
      })
      .onConflictDoNothing({ target: procedures.id });

    await db
      .insert(procedureVersions)
      .values({
        id: activeVer.id,
        procedureId: proc.id,
        versionNumber: activeVer.versionNumber,
        status: activeVer.status,
        changelog: activeVer.changelog ?? null,
        startStepKey: activeVer.startStepKey,
        isReviewableDemo: activeVer.isReviewableDemo,
        publishedAt: activeVer.publishedAt ? new Date(activeVer.publishedAt) : new Date(),
      })
      .onConflictDoNothing({ target: procedureVersions.id });

    for (const step of activeVer.steps) {
      const existingSteps = await db
        .select({ id: procedureSteps.id })
        .from(procedureSteps)
        .where(eq(procedureSteps.procedureVersionId, activeVer.id));
      const existingCount = existingSteps.length;
      if (existingCount >= activeVer.steps.length) break;

      const inserted = await db
        .insert(procedureSteps)
        .values({
          procedureVersionId: activeVer.id,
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
        .onConflictDoNothing()
        .returning({ id: procedureSteps.id });

      const stepId = inserted[0]?.id;
      if (!stepId) continue;

      for (const opt of step.options) {
        await db
          .insert(procedureOptions)
          .values({
            stepId,
            optionKey: opt.optionKey,
            orderIndex: opt.orderIndex,
            label: opt.label,
            tone: opt.tone,
            nextStepKey: opt.nextStepKey ?? null,
            stopsForSafety: opt.stopsForSafety,
            safetyStopMessage: opt.safetyStopMessage ?? null,
            triggersResolutionPrompt: opt.triggersResolutionPrompt,
          })
          .onConflictDoNothing();
      }
    }
  }
}

export async function seedBootstrapAdmin(
  conn: DatabaseConnection,
  opts: { name?: string; email?: string; password?: string },
): Promise<boolean> {
  if (!opts.email || !opts.password) return false;
  const normalizedEmail = opts.email.trim().toLowerCase();
  const existing = await conn.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail));
  if (existing.length > 0) return false;
  const passwordHash = await hashPassword(opts.password);
  await conn.db.insert(users).values({
    name: opts.name?.trim() || 'Administrador SOS Igreja',
    email: normalizedEmail,
    passwordHash,
    isPlatformAdmin: true,
    emailVerifiedAt: new Date(),
  });
  return true;
}
