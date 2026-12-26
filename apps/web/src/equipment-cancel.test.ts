import 'fake-indexeddb/auto';
import {
  SEED_EQUIPMENT_CATALOG,
  SEED_IDS,
  detectEquipmentFromText,
  occurrenceDisplayTitle,
  occurrenceEquipmentName,
} from '@sos-igreja/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PROFILE,
  SosIgrejaDatabase,
  ensureLocalBootstrap,
  type LocalProfile,
} from './db/local-db';
import {
  cancelOccurrenceLocal,
  canCancelOccurrenceLocal,
  createOccurrenceLocal,
  startDiagnosticSessionLocal,
} from './db/repositories';

const SONO = SEED_IDS.sectors.sonorizacao;
const USER = '80000000-0000-4000-8000-0000000000c1';
const OTHER = '80000000-0000-4000-8000-0000000000c2';
const CHURCH = '90000000-0000-4000-8000-0000000000c1';

let counter = 0;
const opened: SosIgrejaDatabase[] = [];
async function freshDb(): Promise<SosIgrejaDatabase> {
  const database = new SosIgrejaDatabase('equip_test_' + ++counter + '_' + Date.now());
  opened.push(database);
  await ensureLocalBootstrap(database);
  const profile: LocalProfile = {
    ...DEFAULT_PROFILE,
    mode: 'authenticated',
    userId: USER,
    activeChurchId: CHURCH,
    activeChurchRole: 'volunteer',
    onboardingCompleted: true,
  };
  await database.profile.put(profile);
  return database;
}

afterEach(async () => {
  for (const d of opened.splice(0)) {
    d.close();
    await d.delete();
  }
});

describe('Catálogo de equipamentos e detecção automática', () => {
  it('catálogo offline tem equipamentos de todos os 6 setores', async () => {
    const database = await freshDb();
    const items = await database.equipmentCatalog.toArray();
    expect(items.length).toBe(SEED_EQUIPMENT_CATALOG.length);
    for (const sectorId of Object.values(SEED_IDS.sectors)) {
      expect(items.some((i) => i.sectorId === sectorId)).toBe(true);
    }
    const names = items.map((i) => i.name);
    expect(names).toContain('Teclado / Piano digital');
    expect(names).toContain('Violão');
    expect(names).toContain('Mesa de som (Console / Mixer)');
  });

  it('detecta o equipamento pelo texto digitado', () => {
    expect(detectEquipmentFromText('teclado sem som', SEED_EQUIPMENT_CATALOG, SONO)?.equipment.name).toBe(
      'Teclado / Piano digital',
    );
    expect(
      detectEquipmentFromText('Liguei o teclado, porém não está saindo som na caixa da igreja', SEED_EQUIPMENT_CATALOG, SONO)
        ?.equipment.name,
    ).toBe('Teclado / Piano digital');
    expect(detectEquipmentFromText('violão chiando', SEED_EQUIPMENT_CATALOG, SONO)?.equipment.name).toBe('Violão');
    expect(detectEquipmentFromText('mesa de som travou', SEED_EQUIPMENT_CATALOG, SONO)?.equipment.name).toBe(
      'Mesa de som (Console / Mixer)',
    );
    expect(detectEquipmentFromText('microfone sem fio falhando', SEED_EQUIPMENT_CATALOG, SONO)?.equipment.name).toBe(
      'Microfone sem fio (bastão / lapela / headset)',
    );
    const projetor = detectEquipmentFromText('projetor sem imagem', SEED_EQUIPMENT_CATALOG, SONO);
    expect(projetor?.equipment.name).toBe('Projetor / Datashow');
    expect(projetor?.otherSector).toBe(true);
    expect(detectEquipmentFromText('algo estranho aconteceu', SEED_EQUIPMENT_CATALOG, SONO)).toBeNull();
  });

  it('ocorrência de teclado guarda o equipamento e NÃO recebe "Microfone sem som"', async () => {
    const database = await freshDb();
    const teclado = SEED_EQUIPMENT_CATALOG.find((e) => e.slug === 'teclado-piano-digital')!;
    const detected = detectEquipmentFromText('Teclado sem som', SEED_EQUIPMENT_CATALOG, SONO)!;
    const occ = await createOccurrenceLocal(
      {
        sectorId: SONO,
        problemId: null,
        customProblemTitle: 'Teclado sem som',
        equipmentCatalogId: detected.equipment.id,
        equipmentName: detected.equipment.name,
        description: 'Liguei o teclado e não sai som na caixa.',
      },
      database,
    );
    const stored = (await database.occurrences.get(occ.id))!;
    expect(stored.problemId).toBeNull();
    expect(stored.equipmentCatalogId).toBe(teclado.id);
    expect(stored.equipmentName).toBe('Teclado / Piano digital');
    expect(stored.createdByUserId).toBe(USER);
    expect(occurrenceDisplayTitle(stored)).toBe('Teclado sem som');
    expect(occurrenceEquipmentName(stored)).toBe('Teclado / Piano digital');
    expect(JSON.stringify(stored)).not.toContain('Microfone');

    const queued = await database.syncQueue.where('entityId').equals(occ.id).toArray();
    const createOp = queued.find((q) => q.entityType === 'occurrence')!;
    expect(createOp.payload.equipmentName).toBe('Teclado / Piano digital');
    expect(createOp.payload.problemId).toBeNull();
  });

  it('ocorrência antiga com equipmentLabel "Teclado" continua exibindo o equipamento', () => {
    expect(occurrenceEquipmentName({ equipmentLabel: 'Teclado' })).toBe('Teclado');
    expect(
      occurrenceDisplayTitle({ customProblemTitle: 'Instrumento não está saindo som na caixa', equipmentLabel: 'Teclado' }),
    ).toBe('Instrumento não está saindo som na caixa');
  });
});

describe('Cancelamento de ocorrência offline', () => {
  it('autor cancela offline, registra evento e enfileira sincronização', async () => {
    const database = await freshDb();
    const occ = await createOccurrenceLocal({ sectorId: SONO, customProblemTitle: 'Retorno chiando' }, database);
    const cancelled = await cancelOccurrenceLocal(occ.id, 'Não é mais relevante', database);
    expect(cancelled.status).toBe('cancelada');
    expect(cancelled.cancellationReason).toBe('Não é mais relevante');
    const events = await database.occurrenceEvents.where('occurrenceId').equals(occ.id).toArray();
    expect(events.some((e) => e.eventType === 'occurrence.cancelled')).toBe(true);
    const ops = await database.syncQueue.where('entityId').equals(occ.id).toArray();
    expect(ops.some((o) => o.operation === 'update' && o.payload.status === 'cancelada')).toBe(true);
  });

  it('voluntário não cancela ocorrência de outra pessoa; líder/responsável pode', async () => {
    const database = await freshDb();
    const occ = await createOccurrenceLocal({ sectorId: SONO, customProblemTitle: 'Cabo rompido' }, database);
    await database.occurrences.update(occ.id, { createdByUserId: OTHER });
    const stored = (await database.occurrences.get(occ.id))!;
    const volunteer: LocalProfile = { ...DEFAULT_PROFILE, mode: 'authenticated', userId: USER, activeChurchId: CHURCH, activeChurchRole: 'volunteer' };
    expect(canCancelOccurrenceLocal(stored, volunteer)).toBe(false);
    await expect(cancelOccurrenceLocal(occ.id, null, database)).rejects.toThrow(/Apenas quem abriu/);
    expect(canCancelOccurrenceLocal(stored, { ...volunteer, activeChurchRole: 'leader' })).toBe(true);
    expect(canCancelOccurrenceLocal(stored, { ...volunteer, activeChurchRole: 'owner' })).toBe(true);
    expect(canCancelOccurrenceLocal(stored, { ...volunteer, isPlatformAdmin: true })).toBe(true);
    await database.profile.put({ ...volunteer, activeChurchRole: 'leader' });
    const cancelled = await cancelOccurrenceLocal(occ.id, null, database);
    expect(cancelled.status).toBe('cancelada');
  });

  it('bloqueia iniciar novo diagnóstico em ocorrência já marcada como resolvida', async () => {
    const database = await freshDb();
    const occ = await createOccurrenceLocal(
      {
        sectorId: SONO,
        problemId: SEED_IDS.problems.microfoneSemSom,
        description: 'Problema já resolvido',
        status: 'resolvido',
      },
      database,
    );
    const proc = await database.procedures.get(SEED_IDS.procedures.microfoneSemSom);
    expect(proc).toBeDefined();
    await expect(
      startDiagnosticSessionLocal(
        { procedure: proc!, existingOccurrenceId: occ.id },
        database,
      ),
    ).rejects.toThrow(/resolvida/i);
  });

});
