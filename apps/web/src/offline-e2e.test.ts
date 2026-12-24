import 'fake-indexeddb/auto';
import { SEED_IDS } from '@sos-igreja/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSessionAuthenticated } from './context/AppContext';
import { DEFAULT_PROFILE, SosIgrejaDatabase, ensureLocalBootstrap } from './db/local-db';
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
      activeChurchId: null,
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
    expect(updatedOcc?.originMode).toBe('local');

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
