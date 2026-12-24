import crypto from 'node:crypto';
import { SEED_IDS } from '@sos-igreja/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseConnection, runMigrations, type DatabaseConnection } from './db/client.js';
import { seedBootstrapAdmin, seedCatalog } from './db/seed-lib.js';

describe('SOS Igreja API — Integração, Segurança, Multi-Igreja e Sincronização', () => {
  let conn: DatabaseConnection;
  let app: FastifyInstance;

  let tokenChurchA = '';
  let churchAId = '';
  let tokenChurchB = '';
  let churchBId = '';
  let adminToken = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const env = loadEnv();
    conn = await createDatabaseConnection({ usePglite: true, pgliteDataDir: ':memory:' });
    await runMigrations(conn);
    await seedCatalog(conn);
    await seedBootstrapAdmin(conn, {
      name: 'Admin Teste',
      email: 'admin@sosigreja.test',
      password: 'AdminStrongPassword123!',
    });
    app = await buildApp(conn, env);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await conn.close();
  });

  it('GET /health retorna ok e banco conectado', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.database.connected).toBe(true);
  });

  it('GET /sectors e /procedures retornam catálogo inicial com etapas e ramificações', async () => {
    const sRes = await app.inject({ method: 'GET', url: '/sectors' });
    expect(sRes.statusCode).toBe(200);
    expect(sRes.json().data).toHaveLength(6);

    const pRes = await app.inject({ method: 'GET', url: '/procedures' });
    expect(pRes.statusCode).toBe(200);
    const procs = pRes.json().data;
    expect(procs.length).toBeGreaterThanOrEqual(13);
    const mic = procs.find((p: { name: string }) => p.name === 'Microfone sem som');
    expect(mic.activeVersion.steps.length).toBeGreaterThanOrEqual(4);
  });

  it('Cadastro e login de duas igrejas independentes (A e B)', async () => {
    const regA = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Operador A',
        email: 'operador-a@teste.org',
        password: 'Password123!',
        churchName: 'Igreja Alfa',
      },
    });
    expect(regA.statusCode).toBe(201);
    tokenChurchA = regA.json().accessToken;
    churchAId = regA.json().churches[0].id;

    const regB = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Operador B',
        email: 'operador-b@teste.org',
        password: 'Password123!',
        churchName: 'Igreja Beta',
      },
    });
    expect(regB.statusCode).toBe(201);
    tokenChurchB = regB.json().accessToken;
    churchBId = regB.json().churches[0].id;
    expect(churchAId).not.toBe(churchBId);

    // Refresh token rotation
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: regA.json().refreshToken },
    });
    expect(refreshRes.statusCode).toBe(200);
    expect(refreshRes.json().accessToken).toBeTruthy();

    // Old refresh token must be revoked!
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: regA.json().refreshToken },
    });
    expect(reuseRes.statusCode).toBe(401);
  });

  it('Isolamento multi-igreja: Igreja B NÃO acessa ocorrências da Igreja A', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/occurrences',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: {
        churchId: churchAId,
        sectorId: SEED_IDS.sectors.sonorizacao,
        problemId: SEED_IDS.problems.microfoneSemSom,
        equipmentLabel: 'Microfone sem fio',
        description: 'Parou no culto de domingo',
        status: 'em_andamento',
      },
    });
    expect(created.statusCode).toBe(201);
    const occId = created.json().id;

    const bList = await app.inject({
      method: 'GET',
      url: `/occurrences?churchId=${churchAId}`,
      headers: { authorization: `Bearer ${tokenChurchB}` },
    });
    expect(bList.statusCode).toBe(403);

    const bGet = await app.inject({
      method: 'GET',
      url: `/occurrences/${occId}`,
      headers: { authorization: `Bearer ${tokenChurchB}` },
    });
    expect(bGet.statusCode).toBe(403);

    const bPush = await app.inject({
      method: 'POST',
      url: '/sync/push',
      headers: { authorization: `Bearer ${tokenChurchB}` },
      payload: {
        churchId: churchAId,
        operations: [
          {
            id: crypto.randomUUID(),
            idempotencyKey: 'hack-attempt-123',
            entityType: 'occurrence',
            entityId: occId,
            operation: 'update',
            payload: { status: 'resolvido' },
            clientUpdatedAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(bPush.statusCode).toBe(403);
  });

  it('Sincronização push idempotente, detecção de conflito e pull incremental', async () => {
    const occId = crypto.randomUUID();
    const idemKey = `occ-create-${occId}`;
    const sessId = crypto.randomUUID();
    const ansId = crypto.randomUUID();

    const pushPayload = {
      churchId: churchAId,
      operations: [
        {
          id: crypto.randomUUID(),
          idempotencyKey: idemKey,
          entityType: 'occurrence',
          entityId: occId,
          operation: 'create',
          payload: {
            sectorId: SEED_IDS.sectors.sonorizacao,
            problemId: SEED_IDS.problems.microfoneSemSom,
            equipmentLabel: 'Microfone do púlpito',
            description: 'Criado offline no acesso simplificado',
            status: 'resolvido',
            originMode: 'local',
            resolutionSummary: 'Pilha trocada e canal ajustado.',
            occurredAt: new Date().toISOString(),
          },
          clientUpdatedAt: new Date().toISOString(),
        },
        {
          id: crypto.randomUUID(),
          idempotencyKey: `sess-create-${sessId}`,
          entityType: 'diagnostic_session',
          entityId: sessId,
          operation: 'create',
          payload: {
            occurrenceId: occId,
            procedureId: SEED_IDS.procedures.microfoneSemSom,
            procedureVersionId: SEED_IDS.versions.microfoneSemSom,
            status: 'concluido',
            currentStepKey: 'etapa_4_teste',
            result: 'resolvido',
            startedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
          },
          clientUpdatedAt: new Date().toISOString(),
        },
        {
          id: crypto.randomUUID(),
          idempotencyKey: `ans-create-${ansId}`,
          entityType: 'diagnostic_answer',
          entityId: ansId,
          operation: 'create',
          payload: {
            sessionId: sessId,
            stepKey: 'etapa_1_ligado',
            stepTitle: 'Verificação inicial',
            questionText: 'O microfone está ligado?',
            optionKey: 'nao',
            optionLabel: 'Não, estava desligado ou sem pilha',
            isInvalidated: false,
            answeredAt: new Date().toISOString(),
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
    };

    // First push
    const first = await app.inject({
      method: 'POST',
      url: '/sync/push',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: pushPayload,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().results.every((r: { status: string }) => r.status === 'applied')).toBe(true);

    // Retry EXACT same payload (simulating lost network response)
    const retry = await app.inject({
      method: 'POST',
      url: '/sync/push',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: pushPayload,
    });
    expect(retry.statusCode).toBe(200);
    expect(retry.json().results.every((r: { status: string }) => r.status === 'duplicate')).toBe(true);

    // Confirm occurrence exists ONLY ONCE
    const listA = await app.inject({
      method: 'GET',
      url: `/occurrences?churchId=${churchAId}`,
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    const matches = listA.json().data.filter((o: { id: string }) => o.id === occId);
    expect(matches).toHaveLength(1);
    expect(matches[0].originMode).toBe('local');

    // Update to version 2
    const updateOk = await app.inject({
      method: 'POST',
      url: '/sync/push',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: {
        churchId: churchAId,
        operations: [
          {
            id: crypto.randomUUID(),
            idempotencyKey: `occ-upd-v2-${crypto.randomUUID()}`,
            entityType: 'occurrence',
            entityId: occId,
            operation: 'update',
            baseVersion: 1,
            payload: { description: 'Atualizado na nuvem' },
            clientUpdatedAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(updateOk.json().results[0].status).toBe('applied');
    expect(updateOk.json().results[0].serverVersion).toBe(2);

    // Stale client pushes with baseVersion: 1 -> CONFLICT (no silent overwrite!)
    const conflictRes = await app.inject({
      method: 'POST',
      url: '/sync/push',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: {
        churchId: churchAId,
        operations: [
          {
            id: crypto.randomUUID(),
            idempotencyKey: `occ-conflict-${crypto.randomUUID()}`,
            entityType: 'occurrence',
            entityId: occId,
            operation: 'update',
            baseVersion: 1,
            payload: { description: 'Tentativa desatualizada' },
            clientUpdatedAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(conflictRes.json().results[0].status).toBe('conflict');

    // Incremental pull
    const pull1 = await app.inject({
      method: 'GET',
      url: `/sync/pull?churchId=${churchAId}&cursor=0`,
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    expect(pull1.statusCode).toBe(200);
    expect(pull1.json().occurrences.length).toBeGreaterThanOrEqual(2);
    const nextCursor = pull1.json().nextCursor;

    const pull2 = await app.inject({
      method: 'GET',
      url: `/sync/pull?churchId=${churchAId}&cursor=${nextCursor}`,
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    expect(pull2.json().occurrences).toHaveLength(0);
  });

  it('Painel administrativo bloqueia usuários comuns e permite admin autenticado', async () => {
    const denied = await app.inject({
      method: 'GET',
      url: '/admin/stats',
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    expect(denied.statusCode).toBe(403);

    const adminLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'admin@sosigreja.test', password: 'AdminStrongPassword123!' },
    });
    expect(adminLogin.statusCode).toBe(200);
    adminToken = adminLogin.json().accessToken;

    const stats = await app.inject({
      method: 'GET',
      url: '/admin/stats',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json().sectors).toBe(6);
    expect(stats.json().churches).toBe(2);
  });
});
