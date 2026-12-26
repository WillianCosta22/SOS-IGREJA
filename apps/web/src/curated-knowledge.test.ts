import 'fake-indexeddb/auto';
import { CURATED_WEB_KNOWLEDGE, searchCuratedKnowledge } from '@sos-igreja/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { SosIgrejaDatabase, ensureLocalBootstrap } from './db/local-db';
import { refreshCuratedKnowledge } from './services/sync';

let counter = 0;
const opened: SosIgrejaDatabase[] = [];
async function freshDb(): Promise<SosIgrejaDatabase> {
  const database = new SosIgrejaDatabase('knowledge_test_' + ++counter + '_' + Date.now());
  opened.push(database);
  return database;
}

afterEach(async () => {
  for (const d of opened.splice(0)) {
    d.close();
    await d.delete();
  }
});

describe('Base de conhecimento curada offline (IndexedDB)', () => {
  it('semeia os 46 casos na primeira abertura, sem rede', async () => {
    const database = await freshDb();
    await ensureLocalBootstrap(database);
    expect(await database.curatedKnowledge.count()).toBe(46);
    const sono = await database.curatedKnowledge.where('sectorSlug').equals('sonorizacao').toArray();
    expect(sono).toHaveLength(8);
    for (const slug of ['transmissao', 'projecao', 'fotografia']) {
      expect(await database.curatedKnowledge.where('sectorSlug').equals(slug).count()).toBe(8);
    }
    for (const slug of ['iluminacao', 'redes-e-internet']) {
      expect(await database.curatedKnowledge.where('sectorSlug').equals(slug).count()).toBe(7);
    }
  });

  it('repõe a base se ela estiver vazia em um dispositivo já instalado', async () => {
    const database = await freshDb();
    await ensureLocalBootstrap(database);
    await database.curatedKnowledge.clear();
    await ensureLocalBootstrap(database);
    expect(await database.curatedKnowledge.count()).toBe(46);
  });

  it('permite buscar soluções confirmadas localmente (fallback offline do "Outro problema")', async () => {
    const database = await freshDb();
    await ensureLocalBootstrap(database);
    const local = await database.curatedKnowledge.toArray();
    const matches = searchCuratedKnowledge('microfone sem fio falhando', 'sonorizacao', local, { limit: 3 });
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]!.steps.length).toBeGreaterThan(0);
    expect(matches[0]!.sourceUrl.startsWith('https://')).toBe(true);
  });

  it('a atualização online mantém a base local quando a API está indisponível', async () => {
    const database = await freshDb();
    await ensureLocalBootstrap(database);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    try {
      expect(await refreshCuratedKnowledge(database)).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
    expect(await database.curatedKnowledge.count()).toBe(CURATED_WEB_KNOWLEDGE.length);
  });
});
