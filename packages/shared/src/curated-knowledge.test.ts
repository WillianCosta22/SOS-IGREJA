import { describe, expect, it } from 'vitest';
import {
  CURATED_WEB_KNOWLEDGE,
  curatedKnowledgeCaseSchema,
  findTopCuratedKnowledgeForPrompt,
  getCuratedKnowledgeBySector,
  searchCuratedKnowledge,
} from './curated-knowledge.js';

const EXPECTED: Record<string, number> = {
  sonorizacao: 8,
  transmissao: 8,
  projecao: 8,
  fotografia: 8,
  iluminacao: 7,
  'redes-e-internet': 7,
};

describe('Base de conhecimento curada (upgrade #1)', () => {
  it('contém 46 casos válidos distribuídos nos 6 setores', () => {
    expect(CURATED_WEB_KNOWLEDGE).toHaveLength(46);
    for (const [sector, count] of Object.entries(EXPECTED)) {
      expect(getCuratedKnowledgeBySector(sector)).toHaveLength(count);
    }
    for (const item of CURATED_WEB_KNOWLEDGE) {
      expect(curatedKnowledgeCaseSchema.safeParse(item).success).toBe(true);
    }
  });

  it('todos os casos têm solução confirmada, fonte https e identificadores únicos', () => {
    const slugs = new Set<string>();
    const ids = new Set<string>();
    for (const item of CURATED_WEB_KNOWLEDGE) {
      expect(item.steps.length).toBeGreaterThan(0);
      expect(item.steps.every((s) => s.trim().length > 0)).toBe(true);
      expect(item.sourceUrl.startsWith('https://')).toBe(true);
      expect(item.sourceName.trim().length).toBeGreaterThan(0);
      slugs.add(item.slug);
      ids.add(item.id);
    }
    expect(slugs.size).toBe(46);
    expect(ids.size).toBe(46);
  });

  it('a busca encontra soluções pelo sintoma, ignorando acentos, e respeita o setor', () => {
    const results = searchCuratedKnowledge('microfone sem fio cortando', 'sonorizacao');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]!.slug).toBe('microfone-sem-fio-falhando-antenas-receptor');

    const proj = searchCuratedKnowledge('projetor', 'projecao');
    expect(proj.length).toBeGreaterThan(0);
    expect(proj.every((c) => c.sectorSlug === 'projecao')).toBe(true);

    expect(searchCuratedKnowledge('', 'iluminacao')).toHaveLength(7);
    expect(searchCuratedKnowledge('xyzzyqwk')).toHaveLength(0);
  });

  it('seleciona os melhores casos para o prompt da IA', () => {
    const top = findTopCuratedKnowledgeForPrompt('o microfone sem fio fica falhando no palco', 'sonorizacao', 3);
    expect(top.length).toBeGreaterThan(0);
    expect(top.length).toBeLessThanOrEqual(3);
    expect(top[0]!.sectorSlug).toBe('sonorizacao');
  });
});
