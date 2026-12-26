import {
  CURATED_WEB_KNOWLEDGE,
  searchCuratedKnowledgeScored,
  type CuratedKnowledgeCase,
  type CuratedKnowledgeSectorSlug,
  type CuratedKnowledgeSeverity,
} from '@sos-igreja/shared';
import { asc, eq } from 'drizzle-orm';
import type { DatabaseConnection } from '../db/client.js';
import { curatedKnowledgeCases, sectors } from '../db/schema.js';

export interface CuratedKnowledgeDTO extends CuratedKnowledgeCase {
  sectorId: string;
}

type Db = DatabaseConnection['db'];

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Carrega a base curada do banco. Se a tabela ainda não existir ou estiver vazia,
 * usa o catálogo embutido do pacote compartilhado (mesmos IDs e conteúdo).
 */
export async function loadCuratedKnowledge(db: Db): Promise<CuratedKnowledgeDTO[]> {
  try {
    const rows = await db
      .select({
        id: curatedKnowledgeCases.id,
        slug: curatedKnowledgeCases.slug,
        sectorId: curatedKnowledgeCases.sectorId,
        sectorSlug: sectors.slug,
        title: curatedKnowledgeCases.title,
        problemSummary: curatedKnowledgeCases.problemSummary,
        steps: curatedKnowledgeCases.steps,
        tips: curatedKnowledgeCases.tips,
        equipmentKeywords: curatedKnowledgeCases.equipmentKeywords,
        keywords: curatedKnowledgeCases.keywords,
        severity: curatedKnowledgeCases.severity,
        sourceName: curatedKnowledgeCases.sourceName,
        sourceUrl: curatedKnowledgeCases.sourceUrl,
        sortOrder: curatedKnowledgeCases.sortOrder,
      })
      .from(curatedKnowledgeCases)
      .innerJoin(sectors, eq(sectors.id, curatedKnowledgeCases.sectorId))
      .where(eq(curatedKnowledgeCases.isActive, true))
      .orderBy(asc(curatedKnowledgeCases.sortOrder));
    if (rows.length > 0) {
      return rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        sectorId: r.sectorId,
        sectorSlug: r.sectorSlug as CuratedKnowledgeSectorSlug,
        title: r.title,
        problemSummary: r.problemSummary,
        steps: asStringArray(r.steps),
        tips: asStringArray(r.tips),
        equipmentKeywords: asStringArray(r.equipmentKeywords),
        keywords: r.keywords,
        severity: (['alta', 'media', 'baixa'].includes(r.severity) ? r.severity : 'media') as CuratedKnowledgeSeverity,
        sourceName: r.sourceName,
        sourceUrl: r.sourceUrl,
        sortOrder: r.sortOrder,
      }));
    }
  } catch {
    // Tabela ausente (migração ainda não aplicada): segue com o catálogo embutido.
  }
  const sectorRows = await db.select({ id: sectors.id, slug: sectors.slug }).from(sectors).catch(() => []);
  const idBySlug = new Map(sectorRows.map((s) => [s.slug, s.id]));
  return CURATED_WEB_KNOWLEDGE.map((c) => ({ ...c, sectorId: idBySlug.get(c.sectorSlug) ?? '' }));
}

/** Resolve o parâmetro "sector" (slug ou UUID do setor) para o slug do setor. */
export async function resolveSectorSlug(db: Db, sector: string | undefined | null): Promise<string | null> {
  const value = (sector ?? '').trim();
  if (!value) return null;
  if (/^[0-9a-f-]{36}$/i.test(value)) {
    const rows = await db.select({ slug: sectors.slug }).from(sectors).where(eq(sectors.id, value)).catch(() => []);
    return rows[0]?.slug ?? '__setor_inexistente__';
  }
  return value.toLowerCase();
}

export function filterCuratedKnowledge<T extends CuratedKnowledgeCase>(
  cases: readonly T[],
  sectorSlug: string | null,
  query: string | undefined | null,
): T[] {
  const q = (query ?? '').trim();
  if (!q) {
    const list = sectorSlug ? cases.filter((c) => c.sectorSlug === sectorSlug) : [...cases];
    return list.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  const bySlug = new Map(cases.map((c) => [c.slug, c]));
  return searchCuratedKnowledgeScored(q, sectorSlug, cases, { restrictToSector: Boolean(sectorSlug) })
    .map((x) => bySlug.get(x.item.slug)!)
    .filter(Boolean);
}

/** Melhores casos curados (com correspondência real) para enriquecer os prompts da IA. */
export function topCuratedKnowledgeForPrompt<T extends CuratedKnowledgeCase>(
  cases: readonly T[],
  query: string,
  sectorSlug: string | null,
  limit = 3,
): T[] {
  const bySlug = new Map(cases.map((c) => [c.slug, c]));
  return searchCuratedKnowledgeScored(query, sectorSlug, cases)
    .filter((x) => x.score >= 4)
    .slice(0, limit)
    .map((x) => bySlug.get(x.item.slug)!)
    .filter(Boolean);
}
