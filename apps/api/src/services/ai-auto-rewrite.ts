import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Env } from '../config/env.js';
import type { DatabaseConnection } from '../db/client.js';
import { occurrences, problems, sectors } from '../db/schema.js';
import { DEFAULT_GEMINI_MODEL, GeminiAiService, isAiFetchOverrideSet } from './ai.js';

type OccurrenceRow = typeof occurrences.$inferSelect;

const MIN_TEXT_LENGTH = 8;
const AUTO_REWRITE_TIMEOUT_MS = 7000;

/**
 * Executa reescrita automática por IA ao criar ou atualizar uma ocorrência.
 * Nunca falha nem atrasa demais o salvamento: qualquer erro/timeout é ignorado com segurança,
 * preservando sempre o texto original do usuário intacto.
 */
export async function tryAutoRewriteOccurrence(
  conn: DatabaseConnection,
  env: Env,
  occ: OccurrenceRow,
  logger?: FastifyBaseLogger,
): Promise<OccurrenceRow> {
  const apiKey = env.GEMINI_API_KEY?.trim() ?? '';
  if (!apiKey) return occ;

  // Em testes automatizados, só chama IA se um mock explícito estiver ativo via setAiFetchForTests().
  if (env.NODE_ENV === 'test' && !isAiFetchOverrideSet()) {
    return occ;
  }

  const descLen = occ.description?.trim().length ?? 0;
  const solLen = occ.resolutionSummary?.trim().length ?? 0;
  if (descLen < MIN_TEXT_LENGTH && solLen < MIN_TEXT_LENGTH) {
    return occ;
  }

  try {
    const { db } = conn;
    const [sectorRow] = await db
      .select({ name: sectors.name })
      .from(sectors)
      .where(eq(sectors.id, occ.sectorId));

    let problemTitle: string | null = null;
    if (occ.problemId) {
      const [p] = await db
        .select({ title: problems.title })
        .from(problems)
        .where(eq(problems.id, occ.problemId));
      problemTitle = p?.title ?? null;
    }

    const aiService = new GeminiAiService({
      apiKey,
      model: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
      timeoutMs: AUTO_REWRITE_TIMEOUT_MS,
    });

    const rewrite = await aiService.rewriteOccurrenceText({
      sectorName: sectorRow?.name ?? null,
      title: problemTitle ?? occ.customProblemTitle ?? occ.equipmentName ?? occ.equipmentLabel ?? '',
      equipmentName: occ.equipmentName ?? occ.equipmentLabel ?? null,
      description: occ.description,
      solution: occ.resolutionSummary,
    });

    const seq = await conn.nextServerSeq();
    const updated = await db
      .update(occurrences)
      .set({
        aiRewrittenDescription: rewrite.rewrittenDescription || null,
        aiRewrittenSolution: rewrite.rewrittenSolution,
        aiRewrittenAt: new Date(),
        aiModel: rewrite.model,
        serverSeq: seq,
      })
      .where(eq(occurrences.id, occ.id))
      .returning();

    return updated[0] ?? occ;
  } catch (err) {
    logger?.warn({ err, occurrenceId: occ.id }, 'Auto-reescrita por IA ignorada (seguindo normalmente)');
    return occ;
  }
}
