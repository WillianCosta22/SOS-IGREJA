import 'fake-indexeddb/auto';
import { SEED_IDS } from '@sos-igreja/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSessionAuthenticated } from './context/AppContext';
import {
  DEFAULT_PROFILE,
  SosIgrejaDatabase,
  applyLocalDataScopeTransition,
  ensureLocalBootstrap,
  filterRecordsForActiveScope,
  isRecordInActiveScope,
  type LocalDiagnosticSession,
  type LocalOccurrence,
  type LocalProfile,
} from './db/local-db';
import { resetLocalDataIfDifferentUser as resetLocalDataIfDifferentUserRaw } from './utils/auth-session';
import {
  completeDiagnosticSessionLocal,
  computeSectorInsights,
  createOccurrenceLocal,
  interruptDiagnosticSessionLocal,
  recordDiagnosticAnswerLocal,
  startDiagnosticSessionLocal,
} from './db/repositories';
import { getStoredTokens, onAuthExpired, setStoredTokens, tryRefreshAccessToken } from './services/api';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Fluxo obrigatório offline-first (IndexedDB + Dexie)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('executa diagnóstico offline com sessão autenticada persistida, fecha e reabre o banco, retoma e conclui sem perda de dados', async () => {
    const dbName = `sos_test_${Date.now()}`;
    const db1 = new SosIgrejaDatabase(dbName);
    await ensureLocalBootstrap(db1);

    // 1. Verifica catálogo inicial offline
    const sectors = await db1.sectors.toArray();
    expect(sectors).toHaveLength(6);
    const micProc = await db1.procedures.get(SEED_IDS.procedures.microfoneSemSom);
    expect(micProc).toBeTruthy();

    // 2. Perfil autenticado salvo no dispositivo (funciona mesmo offline)
    await db1.profile.put({
      ...DEFAULT_PROFILE,
      displayName: 'Voluntário Teste',
      churchName: 'Igreja Local Teste',
      mode: 'authenticated',
      userId: '80000000-0000-4000-8000-000000000001',
      userEmail: 'voluntario@igreja.org',
      activeChurchId: '90000000-0000-4000-8000-000000000001',
      onboardingCompleted: true,
    });

    // 3. Abrir Sonorização e iniciar Microfone sem som
    const { occurrence, session } = await startDiagnosticSessionLocal(
      { procedure: micProc!, equipmentLabel: 'Microfone sem fio' },
      db1,
    );

    // 4. Responder etapa 1 ("nao" -> vai para etapa_1b_ligar)
    const step1Res = await recordDiagnosticAnswerLocal(
      {
        sessionId: session.id,
        procedure: micProc!,
        stepKey: 'etapa_1_ligado',
        optionKey: 'nao',
      },
      db1,
    );
    expect(step1Res.transition.type).toBe('next_step');
    expect(step1Res.transition.nextStepKey).toBe('etapa_1b_ligar');

    // 5. Pausar diagnóstico e "fechar completamente" o app/navegador
    await interruptDiagnosticSessionLocal(session.id, 'etapa_1b_ligar', db1);
    db1.close();

    // 6. Reabrir completamente offline em uma NOVA instância Dexie
    const db2 = new SosIgrejaDatabase(dbName);
    const reopenedProfile = await ensureLocalBootstrap(db2);
    expect(reopenedProfile.mode).toBe('authenticated');
    expect(reopenedProfile.userId).toBe('80000000-0000-4000-8000-000000000001');

    const reopenedSession = await db2.diagnosticSessions.get(session.id);
    expect(reopenedSession).toBeTruthy();
    expect(reopenedSession?.status).toBe('interrompido');
    expect(reopenedSession?.currentStepKey).toBe('etapa_1b_ligar');

    const savedAnswers = await db2.diagnosticAnswers.where('sessionId').equals(session.id).toArray();
    expect(savedAnswers).toHaveLength(1);
    expect(savedAnswers[0]?.optionKey).toBe('nao');

    // 7. Retomar e finalizar diagnóstico
    const step2Res = await recordDiagnosticAnswerLocal(
      {
        sessionId: session.id,
        procedure: micProc!,
        stepKey: 'etapa_1b_ligar',
        optionKey: 'voltou',
      },
      db2,
    );
    expect(step2Res.transition.type).toBe('resolution_prompt');

    await completeDiagnosticSessionLocal(
      {
        sessionId: session.id,
        result: 'resolvido',
        resultNotes: 'Troca das pilhas do microfone sem fio.',
      },
      db2,
    );

    // 8. Verificar ocorrência e regra estratégica do setor
    const updatedOcc = await db2.occurrences.get(occurrence.id);
    expect(updatedOcc?.status).toBe('resolvido');
    expect(updatedOcc?.resolutionSummary).toContain('pilhas');
    expect(updatedOcc?.originMode).toBe('authenticated');

    // Adiciona uma ocorrência mais recente em andamento para validar distinção
    const pendingOcc = await createOccurrenceLocal(
      {
        sectorId: SEED_IDS.sectors.sonorizacao,
        problemId: SEED_IDS.problems.somBaixo,
        description: 'Volume baixo no retorno',
        status: 'em_andamento',
        occurredAt: new Date(Date.now() + 60_000).toISOString(),
      },
      db2,
    );

    const allOccs = await db2.occurrences.toArray();
    const insights = computeSectorInsights(allOccs, SEED_IDS.sectors.sonorizacao);
    expect(insights.pendingCount).toBe(1);
    expect(insights.lastOccurrence?.id).toBe(pendingOcc.id);
    expect(insights.lastResolvedOccurrence?.id).toBe(occurrence.id);
    expect(insights.lastOccurrence?.id).not.toBe(insights.lastResolvedOccurrence?.id);

    db2.close();
  });

  it('enfileira operações na syncQueue apenas quando autenticado em uma igreja', async () => {
    const dbName = `sos_syncq_${Date.now()}`;
    const testDb = new SosIgrejaDatabase(dbName);
    await ensureLocalBootstrap(testDb);
    await testDb.profile.put({
      ...DEFAULT_PROFILE,
      mode: 'authenticated',
      userId: '80000000-0000-4000-8000-000000000002',
      activeChurchId: '90000000-0000-4000-8000-000000000001',
      onboardingCompleted: true,
    });

    await createOccurrenceLocal(
      {
        sectorId: SEED_IDS.sectors.projecao,
        problemId: SEED_IDS.problems.projetorSemSinal,
        description: 'Sem sinal HDMI',
        status: 'nao_resolvido',
      },
      testDb,
    );

    const queue = await testDb.syncQueue.toArray();
    expect(queue.length).toBeGreaterThanOrEqual(2); // occurrence + event
    expect(queue.every((q) => q.status === 'pending')).toBe(true);
    expect(queue.every((q) => q.idempotencyKey.length > 8)).toBe(true);

    testDb.close();
  });

  it('migra perfil legado de visitante/acesso simplificado para exigir login e valida sessão persistente', async () => {
    const dbName = `sos_legacy_${Date.now()}`;
    const testDb = new SosIgrejaDatabase(dbName);
    await testDb.profile.put({
      ...DEFAULT_PROFILE,
      displayName: 'Visitante Antigo',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      mode: 'simplified' as any,
      onboardingCompleted: true,
    });

    const migrated = await ensureLocalBootstrap(testDb);
    expect(migrated.mode).toBe('none');
    expect(migrated.onboardingCompleted).toBe(false);
    expect(isSessionAuthenticated(migrated, { accessToken: null, refreshToken: null })).toBe(false);

    const authed = {
      ...DEFAULT_PROFILE,
      mode: 'authenticated' as const,
      userId: '80000000-0000-4000-8000-000000000003',
      onboardingCompleted: true,
    };
    expect(isSessionAuthenticated(authed, { accessToken: null, refreshToken: null })).toBe(false);
    expect(isSessionAuthenticated(authed, { accessToken: null, refreshToken: 'rt_saved' })).toBe(true);

    testDb.close();
  });

  it('preserva tokens em falha de rede/503 (Render acordando) e só encerra sessão em 401', async () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    setStoredTokens('expired_access', 'valid_refresh');

    const expiredSpy = vi.fn();
    const unsub = onAuthExpired(expiredSpy);

    // 1. Servidor retornando 503 (cold start / indisponível) NÃO deve deslogar o usuário
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 503 })),
    );
    const res503 = await tryRefreshAccessToken(2000);
    expect(res503).toBeNull();
    expect(getStoredTokens().refreshToken).toBe('valid_refresh');
    expect(expiredSpy).not.toHaveBeenCalled();

    // 2. Falha de rede offline NÃO deve deslogar o usuário
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const resOffline = await tryRefreshAccessToken(2000);
    expect(resOffline).toBeNull();
    expect(getStoredTokens().refreshToken).toBe('valid_refresh');
    expect(expiredSpy).not.toHaveBeenCalled();

    // 3. Resposta 401 explícita DEVE limpar tokens e notificar expiração de sessão
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 401 })),
    );
    const res401 = await tryRefreshAccessToken(2000);
    expect(res401).toBeNull();
    expect(getStoredTokens().refreshToken).toBeNull();
    expect(expiredSpy).toHaveBeenCalledTimes(1);

    unsub();
  });
});

async function resetLocalDataIfDifferentUser(userId: string, database: SosIgrejaDatabase) {
  return resetLocalDataIfDifferentUserRaw(userId, database);
}

describe('Isolamento de dados por igreja/usuário no dispositivo', () => {
  const USER_A = '80000000-0000-4000-8000-00000000000a';
  const USER_B = '80000000-0000-4000-8000-00000000000b';
  const CHURCH_1 = '90000000-0000-4000-8000-000000000001';
  const CHURCH_2 = '90000000-0000-4000-8000-000000000002';

  function occ(id: string, churchId: string | null): LocalOccurrence {
    const now = new Date().toISOString();
    return {
      id,
      churchId,
      sectorId: SEED_IDS.sectors.sonorizacao,
      problemId: null,
      customProblemTitle: 'Problema ' + id,
      equipmentId: null,
      equipmentLabel: null,
      sourceOccurrenceId: null,
      originMode: churchId ? 'authenticated' : 'local',
      description: '',
      status: 'em_andamento',
      resolutionSummary: null,
      occurredAt: now,
      version: 1,
      serverSeq: 0,
      syncStatus: 'synced',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
  }

  function sess(id: string, occurrenceId: string, churchId: string | null): LocalDiagnosticSession {
    const now = new Date().toISOString();
    return {
      id,
      churchId,
      occurrenceId,
      procedureId: SEED_IDS.procedures.microfoneSemSom,
      procedureVersionId: 'v1',
      status: 'interrompido',
      currentStepKey: 'etapa_1_ligado',
      result: null,
      resultNotes: null,
      startedAt: now,
      completedAt: null,
      version: 1,
      serverSeq: 0,
      syncStatus: 'synced',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
  }

  async function seedChurch1Data(testDb: SosIgrejaDatabase) {
    await testDb.occurrences.bulkPut([occ('a1', CHURCH_1), occ('a2', CHURCH_1), occ('legacy', null)]);
    await testDb.diagnosticSessions.bulkPut([sess('s1', 'a1', CHURCH_1), sess('s0', 'legacy', null)]);
    await testDb.meta.put({ key: `syncCursor:${CHURCH_1}`, value: '42' });
    await testDb.meta.put({ key: 'lastSyncAt', value: new Date().toISOString() });
  }

  const profileA: LocalProfile = {
    ...DEFAULT_PROFILE,
    mode: 'authenticated',
    userId: USER_A,
    activeChurchId: CHURCH_1,
    onboardingCompleted: true,
  };

  it('logout limpa ocorrências, diagnósticos e metadados de sync, mantendo o catálogo', async () => {
    const testDb = new SosIgrejaDatabase(`sos_iso_logout_${Date.now()}`);
    await ensureLocalBootstrap(testDb);
    await testDb.profile.put(profileA);
    await seedChurch1Data(testDb);

    // logout => perfil volta para 'none'
    const loggedOut: LocalProfile = { ...DEFAULT_PROFILE, mode: 'none' };
    await applyLocalDataScopeTransition(profileA, loggedOut, testDb);
    await testDb.profile.put(loggedOut);

    expect(await testDb.occurrences.count()).toBe(0);
    expect(await testDb.diagnosticSessions.count()).toBe(0);
    expect(await testDb.meta.get(`syncCursor:${CHURCH_1}`)).toBeUndefined();
    expect(await testDb.sectors.count()).toBe(6);
    testDb.close();
  });

  it('usuário A (igreja 1) sai e usuário B sem igreja aprovada/solicitação pendente entra: vê 0 ocorrências', async () => {
    const testDb = new SosIgrejaDatabase(`sos_iso_switch_${Date.now()}`);
    await ensureLocalBootstrap(testDb);
    // Estado legado: A usou o app antes da correção e os dados ficaram no dispositivo após sair
    await testDb.profile.put({ ...DEFAULT_PROFILE, mode: 'none' });
    await seedChurch1Data(testDb);

    // B faz login/verifica e-mail: conta diferente da anterior => limpa
    expect(await resetLocalDataIfDifferentUser(USER_B, testDb)).toBe(true);
    const profileB: LocalProfile = {
      ...DEFAULT_PROFILE,
      mode: 'authenticated',
      userId: USER_B,
      activeChurchId: null, // solicitação pendente, ainda não aprovado
      onboardingCompleted: true,
    };
    await applyLocalDataScopeTransition(await testDb.profile.get('current'), profileB, testDb);
    await testDb.profile.put(profileB);

    const visibleOccs = filterRecordsForActiveScope(await testDb.occurrences.toArray(), profileB);
    const visibleSessions = filterRecordsForActiveScope(
      await testDb.diagnosticSessions.toArray(),
      profileB,
    );
    expect(visibleOccs).toHaveLength(0);
    expect(visibleSessions).toHaveLength(0);
    expect(await testDb.occurrences.count()).toBe(0);
    testDb.close();
  });

  it('dispositivo já afetado: ao abrir o app, perfil sem igreja ativa remove sobras de outra conta', async () => {
    const testDb = new SosIgrejaDatabase(`sos_iso_boot_${Date.now()}`);
    await testDb.profile.put({
      ...DEFAULT_PROFILE,
      mode: 'authenticated',
      userId: USER_B,
      activeChurchId: null,
      onboardingCompleted: true,
    });
    await seedChurch1Data(testDb);

    const loaded = await ensureLocalBootstrap(testDb);
    expect(loaded.userId).toBe(USER_B);
    expect(await testDb.occurrences.count()).toBe(0);
    expect(await testDb.diagnosticSessions.count()).toBe(0);
    expect(filterRecordsForActiveScope([occ('a1', CHURCH_1)], loaded)).toHaveLength(0);
    testDb.close();
  });

  it('leituras são filtradas pela igreja ativa mesmo se sobrar dado de outra igreja', async () => {
    const rows = [occ('a1', CHURCH_1), occ('b1', CHURCH_2), occ('legacy', null)];
    expect(filterRecordsForActiveScope(rows, profileA).map((o) => o.id)).toEqual(['a1']);
    expect(
      filterRecordsForActiveScope(rows, { ...profileA, activeChurchId: CHURCH_2 }).map((o) => o.id),
    ).toEqual(['b1']);
    expect(filterRecordsForActiveScope(rows, { ...profileA, activeChurchId: null })).toHaveLength(0);
    expect(filterRecordsForActiveScope(rows, { ...profileA, mode: 'none' })).toHaveLength(0);
    expect(isRecordInActiveScope(occ('b1', CHURCH_2), profileA)).toBe(false);
    expect(isRecordInActiveScope(occ('a1', CHURCH_1), profileA)).toBe(true);
  });

  it('trocar a igreja ativa da igreja 1 para a igreja 2 (ou null) não vaza dados da igreja 1', async () => {
    const testDb = new SosIgrejaDatabase(`sos_iso_church_${Date.now()}`);
    await ensureLocalBootstrap(testDb);
    await testDb.profile.put(profileA);
    await seedChurch1Data(testDb);

    const toChurch2: LocalProfile = { ...profileA, activeChurchId: CHURCH_2 };
    await applyLocalDataScopeTransition(profileA, toChurch2, testDb);
    expect(await testDb.occurrences.count()).toBe(0);
    expect(await testDb.diagnosticSessions.count()).toBe(0);
    expect(await testDb.meta.get(`syncCursor:${CHURCH_1}`)).toBeUndefined();

    await seedChurch1Data(testDb);
    const toNull: LocalProfile = { ...profileA, activeChurchId: null };
    await applyLocalDataScopeTransition(profileA, toNull, testDb);
    expect(await testDb.occurrences.count()).toBe(0);
    testDb.close();
  });

  it('mesmo usuário aprovado em uma igreja (null -> igreja) mantém apenas dados dessa igreja', async () => {
    const testDb = new SosIgrejaDatabase(`sos_iso_approve_${Date.now()}`);
    await ensureLocalBootstrap(testDb);
    const pending: LocalProfile = { ...profileA, activeChurchId: null };
    await testDb.profile.put(pending);
    await testDb.occurrences.bulkPut([occ('a1', CHURCH_1), occ('b1', CHURCH_2), occ('legacy', null)]);

    await applyLocalDataScopeTransition(pending, profileA, testDb);
    const ids = (await testDb.occurrences.toArray()).map((o: LocalOccurrence) => o.id);
    expect(ids).toEqual(['a1']);
    testDb.close();
  });

  it('mesmo usuário reabrindo sessão não perde seus dados offline', async () => {
    const testDb = new SosIgrejaDatabase(`sos_iso_same_${Date.now()}`);
    await ensureLocalBootstrap(testDb);
    await testDb.profile.put(profileA);
    await testDb.occurrences.bulkPut([occ('a1', CHURCH_1), occ('a2', CHURCH_1)]);
    expect(await resetLocalDataIfDifferentUser(USER_A, testDb)).toBe(false);
    const loaded = await ensureLocalBootstrap(testDb);
    expect(filterRecordsForActiveScope(await testDb.occurrences.toArray(), loaded)).toHaveLength(2);
    testDb.close();
  });

  it('não permite registrar ocorrência sem igreja ativa aprovada', async () => {
    const testDb = new SosIgrejaDatabase(`sos_iso_create_${Date.now()}`);
    await ensureLocalBootstrap(testDb);
    await testDb.profile.put({ ...profileA, userId: USER_B, activeChurchId: null });
    await expect(
      createOccurrenceLocal({ sectorId: SEED_IDS.sectors.sonorizacao, description: 'x' }, testDb),
    ).rejects.toThrow(/igreja/);
    expect(await testDb.occurrences.count()).toBe(0);
    testDb.close();
  });
});
