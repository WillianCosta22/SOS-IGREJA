import 'fake-indexeddb/auto';
import { SEED_IDS } from '@sos-igreja/shared';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, SosIgrejaDatabase, ensureLocalBootstrap } from './db/local-db';
import {
  completeDiagnosticSessionLocal,
  computeSectorInsights,
  createOccurrenceLocal,
  interruptDiagnosticSessionLocal,
  recordDiagnosticAnswerLocal,
  startDiagnosticSessionLocal,
} from './db/repositories';

describe('Fluxo obrigatório offline-first (IndexedDB + Dexie)', () => {
  it('executa diagnóstico offline, fecha e reabre o banco, retoma e conclui sem perda de dados', async () => {
    const dbName = `sos_test_${Date.now()}`;
    const db1 = new SosIgrejaDatabase(dbName);
    await ensureLocalBootstrap(db1);

    // 1. Verifica catálogo inicial offline
    const sectors = await db1.sectors.toArray();
    expect(sectors).toHaveLength(6);
    const micProc = await db1.procedures.get(SEED_IDS.procedures.microfoneSemSom);
    expect(micProc).toBeTruthy();

    // 2. Entrar pelo acesso simplificado
    await db1.profile.put({
      ...DEFAULT_PROFILE,
      displayName: 'Voluntário Teste',
      churchName: 'Igreja Local Teste',
      mode: 'simplified',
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
    await ensureLocalBootstrap(db2);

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
});
