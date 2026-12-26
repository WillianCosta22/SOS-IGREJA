import {
  aiMatchProblemsSchema,
  aiSuggestSchema,
  type AiRelatedOccurrence,
  type AiSuggestionResponse,
} from '@sos-igreja/shared';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Env } from '../config/env.js';
import type { DatabaseConnection } from '../db/client.js';
import { churches, occurrences, problems, procedures, sectors, users } from '../db/schema.js';
import { AiServiceError, DEFAULT_GEMINI_MODEL, GeminiAiService, type CatalogProblemCandidate, type HistoryCase } from '../services/ai.js';
import { AppError, requireAuth, requireChurchAccess } from '../utils/authz.js';
import { loadCuratedKnowledge, topCuratedKnowledgeForPrompt } from '../services/knowledge.js';

const STOPWORDS = new Set([
  'para', 'pela', 'pelo', 'pelos', 'pelas', 'como', 'quando', 'onde', 'esta', 'este', 'isso', 'esse', 'essa',
  'está', 'estão', 'mais', 'menos', 'muito', 'muita', 'também', 'depois', 'antes', 'durante', 'porque', 'pois',
  'sobre', 'entre', 'sem', 'com', 'não', 'nao', 'que', 'uma', 'umas', 'uns', 'dos', 'das', 'nos', 'nas', 'por',
  'foi', 'ser', 'tem', 'tinha', 'ficou', 'fica', 'aos', 'num', 'numa', 'ele', 'ela', 'eles', 'elas', 'meu',
  'minha', 'nosso', 'nossa', 'hoje', 'ontem', 'culto', 'igreja', 'problema', 'aconteceu',
]);

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function keywordsOf(...texts: Array<string | null | undefined>): string[] {
  const words = normalize(texts.filter(Boolean).join(' '))
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return [...new Set(words)].slice(0, 12);
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,3}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4}\b/g;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Remove e-mails, telefones, UUIDs e nomes conhecidos (igrejas/pessoas) de um texto. */
export function sanitizeText(text: string | null | undefined, namesToRedact: string[] = []): string {
  if (!text) return '';
  let out = text
    .replace(EMAIL_RE, '[e-mail removido]')
    .replace(UUID_RE, '[id removido]')
    .replace(PHONE_RE, '[telefone removido]');
  const generic = ['igreja', 'batista', 'assembleia', 'comunidade', 'presbiteriana', 'deus', 'ministerio'];
  for (const name of namesToRedact) {
    const trimmed = name.trim();
    if (trimmed.length < 3) continue;
    out = out.replace(new RegExp(escapeRegExp(trimmed), 'gi'), '[nome removido]');
    for (const part of trimmed.split(/\s+/)) {
      if (part.length >= 4 && !generic.includes(normalize(part))) {
        out = out.replace(new RegExp('\\b' + escapeRegExp(part) + '\\b', 'gi'), '[nome removido]');
      }
    }
  }
  return out.trim();
}

interface CandidateRow {
  id: string;
  churchId: string;
  sectorId: string;
  sectorName: string | null;
  problemTitle: string | null;
  customProblemTitle: string | null;
  equipmentLabel: string | null;
  equipmentName: string | null;
  description: string;
  status: string;
  resolutionSummary: string | null;
  occurredAt: Date;
  churchName: string;
}

function titleOf(r: CandidateRow): string {
  return r.problemTitle ?? r.customProblemTitle ?? r.equipmentName ?? r.equipmentLabel ?? 'Ocorrência';
}

function scoreCandidate(r: CandidateRow, sectorId: string | null, keywords: string[]): number {
  let score = 0;
  if (sectorId && r.sectorId === sectorId) score += 3;
  const haystack = normalize([titleOf(r), r.equipmentName ?? '', r.equipmentLabel ?? '', r.description, r.resolutionSummary ?? ''].join(' '));
  for (const kw of keywords) {
    if (haystack.includes(kw)) score += 2;
  }
  if (r.status === 'resolvido') score += 2;
  if (r.resolutionSummary && r.resolutionSummary.trim()) score += 1;
  return score;
}

function rankCandidates(rows: CandidateRow[], sectorId: string | null, keywords: string[], limit: number): CandidateRow[] {
  return rows
    .map((r) => ({ r, score: scoreCandidate(r, sectorId, keywords) }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score || b.r.occurredAt.getTime() - a.r.occurredAt.getTime())
    .slice(0, limit)
    .map((x) => x.r);
}

const userHits = new Map<string, number[]>();
const AI_RATE_LIMIT_MAX = 15;
const AI_RATE_LIMIT_WINDOW_MS = 60_000;

function checkUserRateLimit(userId: string): void {
  const now = Date.now();
  const hits = (userHits.get(userId) ?? []).filter((t) => now - t < AI_RATE_LIMIT_WINDOW_MS);
  if (hits.length >= AI_RATE_LIMIT_MAX) {
    throw new AppError(429, 'AI_RATE_LIMIT', 'Muitas solicitações à IA em pouco tempo. Aguarde um minuto e tente novamente.');
  }
  hits.push(now);
  userHits.set(userId, hits);
}

function fallbackReasonText(reason: string): string {
  switch (reason) {
    case 'not_configured':
      return 'A integração com a IA ainda não está configurada no servidor.';
    case 'rate_limited':
      return 'O limite gratuito de uso da IA foi atingido no momento. Tente novamente em alguns minutos.';
    case 'timeout':
      return 'A IA demorou demais para responder. Tente novamente em instantes.';
    default:
      return 'A IA está indisponível no momento. Mostramos o que encontramos no histórico.';
  }
}

export function registerAiRoutes(app: FastifyInstance, conn: DatabaseConnection, env: Env): void {
  const { db } = conn;
  // Lê a chave/modelo do ambiente a cada chamada.
  const ai = {
    get enabled() {
      return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim());
    },
    get currentModel() {
      return env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
    },
    service() {
      return new GeminiAiService({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL });
    },
  };

  async function loadCandidates(churchCondition: ReturnType<typeof eq>): Promise<CandidateRow[]> {
    const rows = await db
      .select({
        id: occurrences.id,
        churchId: occurrences.churchId,
        sectorId: occurrences.sectorId,
        sectorName: sectors.name,
        problemTitle: problems.title,
        customProblemTitle: occurrences.customProblemTitle,
        equipmentLabel: occurrences.equipmentLabel,
        equipmentName: occurrences.equipmentName,
        description: occurrences.description,
        status: occurrences.status,
        resolutionSummary: occurrences.resolutionSummary,
        occurredAt: occurrences.occurredAt,
        churchName: churches.name,
      })
      .from(occurrences)
      .leftJoin(sectors, eq(sectors.id, occurrences.sectorId))
      .leftJoin(problems, eq(problems.id, occurrences.problemId))
      .innerJoin(churches, eq(churches.id, occurrences.churchId))
      .where(and(churchCondition, isNull(occurrences.deletedAt)))
      .orderBy(desc(occurrences.occurredAt))
      .limit(400);
    return rows as CandidateRow[];
  }

  app.get('/ai/status', {
    schema: { tags: ['Assistente IA'], summary: 'Informar se a integração com a IA (Gemini) está configurada' },
  }, async (request, reply) => {
    await requireAuth(request, reply);
    return { enabled: ai.enabled, provider: 'gemini', model: ai.currentModel };
  });

  app.post('/ai/suggest', {
    schema: { tags: ['Assistente IA'], summary: 'Sugerir soluções imediatas com IA a partir do histórico' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const input = aiSuggestSchema.parse(request.body);
    await requireChurchAccess(db, user, input.churchId);
    if (env.NODE_ENV !== 'test') checkUserRateLimit(user.sub);

    const sectorId = input.sectorId ?? null;
    let sectorName: string | null = null;
    let sectorSlug: string | null = null;
    if (sectorId) {
      const s = await db.select({ name: sectors.name, slug: sectors.slug }).from(sectors).where(eq(sectors.id, sectorId));
      sectorName = s[0]?.name ?? null;
      sectorSlug = s[0]?.slug ?? null;
    }

    const title = (input.title ?? '').trim();
    const description = (input.description ?? '').trim();
    const equipmentName = (input.equipmentName ?? '').trim();
    const keywords = keywordsOf(title, description, equipmentName, sectorName);

    const ownRows = rankCandidates(await loadCandidates(eq(occurrences.churchId, input.churchId)), sectorId, keywords, 5);
    const communityRows = rankCandidates(await loadCandidates(ne(occurrences.churchId, input.churchId)), sectorId, keywords, 5);

    const ownChurchHistory: HistoryCase[] = ownRows.map((r) => ({
      sectorName: r.sectorName,
      title: titleOf(r),
      description: r.description,
      solution: r.resolutionSummary,
    }));

    // Anonimização estrita: somente setor, título, relato e solução, sem IDs, igrejas, pessoas, e-mails ou telefones.
    let communityHistory: HistoryCase[] = [];
    if (communityRows.length > 0) {
      const namesToRedact = new Set<string>();
      const allChurches = await db.select({ id: churches.id, name: churches.name }).from(churches);
      for (const c of allChurches) if (c.id !== input.churchId) namesToRedact.add(c.name);
      const allUsers = await db.select({ name: users.name }).from(users);
      for (const u of allUsers) namesToRedact.add(u.name);
      const names = [...namesToRedact];
      communityHistory = communityRows.map((r) => ({
        sectorName: r.sectorName,
        title: sanitizeText(titleOf(r), names),
        description: sanitizeText(r.description, names),
        solution: r.resolutionSummary ? sanitizeText(r.resolutionSummary, names) : null,
      }));
    }

    const relatedOwnOccurrences: AiRelatedOccurrence[] = ownRows.map((r) => ({
      id: r.id,
      title: titleOf(r),
      sectorName: r.sectorName,
      status: r.status,
      description: r.description,
      resolutionSummary: r.resolutionSummary,
      occurredAt: r.occurredAt.toISOString(),
    }));

    const fallback = (reason: string): AiSuggestionResponse => {
      const withSolution = ownRows.filter((r) => r.resolutionSummary && r.resolutionSummary.trim());
      return {
        aiConfigured: ai.enabled,
        aiAvailable: false,
        fallbackReason: fallbackReasonText(reason),
        model: null,
        summary:
          withSolution.length > 0
            ? 'Encontramos ocorrências parecidas já registradas pela sua igreja. Veja abaixo como elas foram resolvidas.'
            : ownRows.length > 0
              ? 'Encontramos ocorrências parecidas no histórico da sua igreja.'
              : 'Não encontramos ocorrências parecidas no histórico da sua igreja ainda.',
        immediateSteps: withSolution.slice(0, 5).map((r) => titleOf(r) + ': ' + r.resolutionSummary!.trim()),
        caution: null,
        basedOnOwnChurchCount: ownRows.length,
        basedOnCommunityCount: communityRows.length,
        relatedOwnOccurrences,
      };
    };

    const curatedForSuggest = topCuratedKnowledgeForPrompt(
      await loadCuratedKnowledge(db),
      [title, description, equipmentName].filter(Boolean).join(' '),
      sectorSlug,
      3,
    );

    if (!ai.enabled) return fallback('not_configured');

    try {
      const suggestion = await ai.service().generateTroubleshootingSuggestion({
        sectorName,
        title,
        equipmentName: equipmentName || null,
        description,
        ownChurchHistory,
        anonymizedCommunityHistory: communityHistory,
        curatedKnowledge: curatedForSuggest,
      });
      const response: AiSuggestionResponse = {
        aiConfigured: true,
        aiAvailable: true,
        fallbackReason: null,
        model: suggestion.model,
        summary: suggestion.summary,
        immediateSteps: suggestion.immediateSteps,
        caution: suggestion.caution,
        basedOnOwnChurchCount: ownRows.length,
        basedOnCommunityCount: communityRows.length,
        relatedOwnOccurrences,
      };
      return response;
    } catch (err) {
      const reason = err instanceof AiServiceError ? err.reason : 'error';
      request.log.warn(
        { reason, status: err instanceof AiServiceError ? err.status : undefined },
        'IA indisponível em /ai/suggest',
      );
      return fallback(reason);
    }
  });

  app.post('/occurrences/:id/rewrite', {
    schema: { tags: ['Assistente IA'], summary: 'Gerar versão aprimorada por IA dos textos da ocorrência (originais preservados)' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      throw new AppError(404, 'OCCURRENCE_NOT_FOUND', 'Ocorrência não encontrada.');
    }
    const rows = await db
      .select()
      .from(occurrences)
      .where(and(eq(occurrences.id, id), isNull(occurrences.deletedAt)));
    const occ = rows[0];
    if (!occ) throw new AppError(404, 'OCCURRENCE_NOT_FOUND', 'Ocorrência não encontrada.');
    await requireChurchAccess(db, user, occ.churchId);
    if (env.NODE_ENV !== 'test') checkUserRateLimit(user.sub);

    if (!ai.enabled) {
      throw new AppError(503, 'AI_NOT_CONFIGURED', 'A integração com a IA ainda não está configurada no servidor.');
    }

    const [sectorRow] = await db.select({ name: sectors.name }).from(sectors).where(eq(sectors.id, occ.sectorId));
    let problemTitle: string | null = null;
    if (occ.problemId) {
      const [p] = await db.select({ title: problems.title }).from(problems).where(eq(problems.id, occ.problemId));
      problemTitle = p?.title ?? null;
    }

    let rewrite;
    try {
      rewrite = await ai.service().rewriteOccurrenceText({
        sectorName: sectorRow?.name ?? null,
        title: problemTitle ?? occ.customProblemTitle ?? occ.equipmentName ?? occ.equipmentLabel ?? '',
        equipmentName: occ.equipmentName ?? occ.equipmentLabel ?? null,
        description: occ.description,
        solution: occ.resolutionSummary,
      });
    } catch (err) {
      const reason = err instanceof AiServiceError ? err.reason : 'error';
      request.log.warn({ reason }, 'IA indisponível em /occurrences/:id/rewrite');
      if (reason === 'rate_limited') {
        throw new AppError(429, 'AI_RATE_LIMITED', fallbackReasonText(reason));
      }
      throw new AppError(503, 'AI_UNAVAILABLE', fallbackReasonText(reason));
    }

    const seq = await conn.nextServerSeq();
    // Atualiza apenas os campos de IA e o serverSeq (para chegar aos outros dispositivos pelo /sync/pull).
    // A versão não muda, para não gerar conflitos com edições offline pendentes.
    const updated = await db
      .update(occurrences)
      .set({
        aiRewrittenDescription: rewrite.rewrittenDescription || null,
        aiRewrittenSolution: rewrite.rewrittenSolution,
        aiRewrittenAt: new Date(),
        aiModel: rewrite.model,
        serverSeq: seq,
      })
      .where(eq(occurrences.id, id))
      .returning();
    const out = updated[0]!;
    return {
      occurrence: {
        ...out,
        occurredAt: out.occurredAt.toISOString(),
        createdAt: out.createdAt.toISOString(),
        updatedAt: out.updatedAt.toISOString(),
        deletedAt: out.deletedAt ? out.deletedAt.toISOString() : null,
        aiRewrittenAt: out.aiRewrittenAt ? out.aiRewrittenAt.toISOString() : null,
      },
    };
  });

  app.post('/ai/match-problems', {
    schema: {
      tags: ['IA'],
      summary: 'Analisar descrição livre do usuário, casar com problemas parecidos do catálogo e sugerir passos imediatos',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    checkUserRateLimit(user.sub);
    const input = aiMatchProblemsSchema.parse(request.body);
    await requireChurchAccess(db, user, input.churchId);

    const [sectorRows, problemRows, procedureRows, ownRows, commRows, userNames] = await Promise.all([
      db.select({ id: sectors.id, name: sectors.name, slug: sectors.slug }).from(sectors).where(eq(sectors.isActive, true)),
      db
        .select({
          id: problems.id,
          sectorId: problems.sectorId,
          title: problems.title,
          description: problems.description,
          keywords: problems.keywords,
          frequencyScore: problems.frequencyScore,
        })
        .from(problems)
        .where(eq(problems.isActive, true)),
      db
        .select({
          id: procedures.id,
          problemId: procedures.problemId,
        })
        .from(procedures)
        .where(and(eq(procedures.isActive, true), isNull(procedures.deletedAt))),
      db
        .select({
          id: occurrences.id,
          churchId: occurrences.churchId,
          sectorId: occurrences.sectorId,
          sectorName: sectors.name,
          problemTitle: problems.title,
          customProblemTitle: occurrences.customProblemTitle,
          equipmentLabel: occurrences.equipmentLabel,
          equipmentName: occurrences.equipmentName,
          description: occurrences.description,
          status: occurrences.status,
          resolutionSummary: occurrences.resolutionSummary,
          occurredAt: occurrences.occurredAt,
          churchName: churches.name,
        })
        .from(occurrences)
        .innerJoin(churches, eq(churches.id, occurrences.churchId))
        .leftJoin(sectors, eq(sectors.id, occurrences.sectorId))
        .leftJoin(problems, eq(problems.id, occurrences.problemId))
        .where(
          and(
            eq(occurrences.churchId, input.churchId),
            isNull(occurrences.deletedAt),
            ne(occurrences.status, 'cancelada'),
          ),
        )
        .orderBy(desc(occurrences.occurredAt))
        .limit(80),
      db
        .select({
          id: occurrences.id,
          churchId: occurrences.churchId,
          sectorId: occurrences.sectorId,
          sectorName: sectors.name,
          problemTitle: problems.title,
          customProblemTitle: occurrences.customProblemTitle,
          equipmentLabel: occurrences.equipmentLabel,
          equipmentName: occurrences.equipmentName,
          description: occurrences.description,
          status: occurrences.status,
          resolutionSummary: occurrences.resolutionSummary,
          occurredAt: occurrences.occurredAt,
          churchName: churches.name,
        })
        .from(occurrences)
        .innerJoin(churches, eq(churches.id, occurrences.churchId))
        .leftJoin(sectors, eq(sectors.id, occurrences.sectorId))
        .leftJoin(problems, eq(problems.id, occurrences.problemId))
        .where(
          and(
            ne(occurrences.churchId, input.churchId),
            eq(occurrences.status, 'resolvido'),
            isNull(occurrences.deletedAt),
          ),
        )
        .orderBy(desc(occurrences.occurredAt))
        .limit(80),
      db.select({ name: users.name }).from(users).limit(150),
    ]);

    const sectorMap = new Map(sectorRows.map((s) => [s.id, s.name]));
    const sectorSlugMap = new Map(sectorRows.map((s) => [s.id, s.slug]));
    const procByProblem = new Map<string, string>();
    for (const pr of procedureRows) {
      if (!procByProblem.has(pr.problemId)) procByProblem.set(pr.problemId, pr.id);
    }

    const descTokens = normalize(input.description)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
    const keywords = keywordsOf(input.description);

    const scoredProblems = problemRows
      .map((p) => {
        const hay = normalize([p.title, p.description, ...(p.keywords ?? [])].join(' '));
        let score = 0;
        if (p.sectorId === input.sectorId) score += 2;
        for (const tk of descTokens) {
          if (hay.includes(tk)) score += 3;
        }
        for (const kw of p.keywords ?? []) {
          const nkw = normalize(kw);
          if (nkw.length >= 3 && normalize(input.description).includes(nkw)) score += 4;
        }
        return {
          problem: p,
          score,
          sectorName: sectorMap.get(p.sectorId) ?? 'Setor',
          procedureId: procByProblem.get(p.id) ?? null,
        };
      })
      .sort((a, b) => b.score - a.score || b.problem.frequencyScore - a.problem.frequencyScore);

    const catalogById = new Map(scoredProblems.map((x) => [x.problem.id, x]));

    // Candidatos enviados à IA: todos do setor selecionado + melhores de outros setores (até 25).
    const sameSector = scoredProblems.filter((x) => x.problem.sectorId === input.sectorId);
    const otherTop = scoredProblems.filter((x) => x.problem.sectorId !== input.sectorId).slice(0, 12);
    const aiCandidates: CatalogProblemCandidate[] = [...sameSector, ...otherTop].slice(0, 25).map((x) => ({
      problemId: x.problem.id,
      procedureId: x.procedureId,
      title: x.problem.title,
      description: x.problem.description,
      sectorId: x.problem.sectorId,
      sectorName: x.sectorName,
    }));

    const fallbackMatches = scoredProblems
      .filter((x) => x.score >= 3)
      .slice(0, 3)
      .map((x) => ({
        problemId: x.problem.id,
        procedureId: x.procedureId,
        title: x.problem.title,
        sectorId: x.problem.sectorId,
        sectorName: x.sectorName,
        reason:
          x.problem.sectorId === input.sectorId
            ? 'Palavras-chave semelhantes neste setor.'
            : `Problema semelhante encontrado no setor ${x.sectorName}.`,
        confidence: (x.score >= 8 ? 'alta' : x.score >= 5 ? 'media' : 'baixa') as 'alta' | 'media' | 'baixa',
      }));

    const topOwn = rankCandidates(ownRows, input.sectorId, keywords, 4);
    const topComm = rankCandidates(commRows, input.sectorId, keywords, 4);
    const allNamesToRedact = [
      ...new Set([...commRows.map((r) => r.churchName), ...userNames.map((u) => u.name)]),
    ];
    const toOwnCase = (r: CandidateRow): HistoryCase => ({
      sectorName: r.sectorName,
      title: titleOf(r),
      description: sanitizeText(r.description),
      solution: r.resolutionSummary ? sanitizeText(r.resolutionSummary) : null,
    });
    const toAnonCase = (r: CandidateRow): HistoryCase => ({
      sectorName: r.sectorName,
      title: sanitizeText(titleOf(r), allNamesToRedact),
      description: sanitizeText(r.description, allNamesToRedact),
      solution: r.resolutionSummary ? sanitizeText(r.resolutionSummary, allNamesToRedact) : null,
    });

    const curatedForMatch = topCuratedKnowledgeForPrompt(
      await loadCuratedKnowledge(db),
      input.description,
      sectorSlugMap.get(input.sectorId) ?? null,
      3,
    );

    if (!ai.enabled) {
      return {
        matchedProblems: fallbackMatches,
        summary:
          fallbackMatches.length > 0
            ? 'Encontramos procedimentos parecidos no catálogo com base na sua descrição.'
            : 'Não encontramos um procedimento exato no catálogo, mas você pode registrar esta ocorrência diretamente.',
        immediateSteps: [],
        caution: null,
        source: 'fallback' as const,
        model: null,
        fallbackReason: fallbackReasonText('not_configured'),
      };
    }

    try {
      const result = await ai.service().matchProblemsAndSuggest({
        sectorName: sectorMap.get(input.sectorId) ?? null,
        description: input.description,
        candidates: aiCandidates,
        ownChurchHistory: topOwn.map(toOwnCase),
        anonymizedCommunityHistory: topComm.map(toAnonCase),
        curatedKnowledge: curatedForMatch,
      });

      // Valida todos os IDs retornados pela IA contra o catálogo real do banco.
      const seen = new Set<string>();
      const validMatches = result.matchedProblems
        .map((m) => {
          const found = catalogById.get(m.problemId);
          if (!found || seen.has(m.problemId)) return null;
          seen.add(m.problemId);
          return {
            problemId: found.problem.id,
            procedureId: found.procedureId,
            title: found.problem.title,
            sectorId: found.problem.sectorId,
            sectorName: found.sectorName,
            reason: m.reason,
            confidence: m.confidence,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return {
        matchedProblems: validMatches.length > 0 ? validMatches : fallbackMatches,
        summary: result.summary,
        immediateSteps: result.immediateSteps,
        caution: result.caution,
        source: 'ai' as const,
        model: result.model,
        fallbackReason: null,
      };
    } catch (err) {
      const reason = err instanceof AiServiceError ? err.reason : 'error';
      request.log.warn({ reason }, 'IA indisponível em /ai/match-problems; retornando fallback local');
      return {
        matchedProblems: fallbackMatches,
        summary:
          fallbackMatches.length > 0
            ? 'A IA está indisponível agora, mas encontramos procedimentos parecidos no catálogo.'
            : 'A IA está indisponível no momento. Você pode registrar a ocorrência com esta descrição.',
        immediateSteps: [],
        caution: null,
        source: 'fallback' as const,
        model: null,
        fallbackReason: fallbackReasonText(reason),
      };
    }
  });
}
