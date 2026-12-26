import crypto from 'node:crypto';
import { CURATED_WEB_KNOWLEDGE, SEED_EQUIPMENT_CATALOG, SEED_IDS } from '@sos-igreja/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseConnection, runMigrations, type DatabaseConnection } from './db/client.js';
import { seedBootstrapAdmin, seedCatalog } from './db/seed-lib.js';
import { getLastCapturedEmailCode } from './services/mailer.js';
import { setAiFetchForTests } from './services/ai.js';
import { authEmailTokens, users } from './db/schema.js';
import { eq, sql } from 'drizzle-orm';

describe('SOS Igreja API — Integração, Segurança, Multi-Igreja e Sincronização', () => {
  let conn: DatabaseConnection;
  let app: FastifyInstance;

  let tokenChurchA = '';
  let churchAId = '';
  let tokenChurchB = '';
  let churchBId = '';
  let adminToken = '';
  let env!: ReturnType<typeof loadEnv>;

  const promptsSent: string[] = [];
  let geminiMode: 'ok' | '429' = 'ok';

  function geminiResponse(payload: unknown): Response {
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const mockFetch = async (url: string, init: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init.body)) as {
      systemInstruction?: { parts: Array<{ text: string }> };
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    const prompt =
      (body.systemInstruction?.parts ?? []).map((p) => p.text).join('\n') +
      '\n' +
      body.contents.map((c) => c.parts.map((p) => p.text).join('\n')).join('\n');
    promptsSent.push(prompt);
    expect(String(url)).not.toContain('key=');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBeTruthy();
    if (geminiMode === '429') {
      return new Response(JSON.stringify({ error: { code: 429 } }), { status: 429 });
    }
    if (prompt.includes('rewrittenDescription')) {
      return geminiResponse({
        rewrittenDescription: 'Descrição reescrita de forma clara pela IA.',
        rewrittenSolution: prompt.includes('(sem solução registrada)')
          ? null
          : 'Solução reescrita passo a passo pela IA.',
      });
    }
    return geminiResponse({
      summary: 'Provável problema de conexão ou alimentação do microfone.',
      immediateSteps: ['Verifique o cabo.', 'Teste outra entrada da mesa.', 'Troque a pilha.'],
      caution: null,
    });
  };


  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env = loadEnv();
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

  /** Cadastra, confirma o e-mail com o código capturado pelo mailer de teste e devolve a sessão. */
  async function registerAndVerify(payload: Record<string, unknown>) {
    const reg = await app.inject({ method: 'POST', url: '/auth/register', payload });
    expect(reg.statusCode).toBe(201);
    expect(reg.json().requiresEmailVerification).toBe(true);
    expect(reg.json().accessToken).toBeUndefined();
    const email = String(payload.email).toLowerCase();
    const code = getLastCapturedEmailCode(email, 'verify_email');
    expect(code).toMatch(/^\d{6}$/);
    const ver = await app.inject({
      method: 'POST',
      url: '/auth/verify-email',
      payload: { email, code },
    });
    expect(ver.statusCode).toBe(200);
    return ver;
  }

  async function backdateCodes(email: string, seconds: number) {
    const rows = await conn.db.select({ id: users.id }).from(users).where(eq(users.email, email));
    const userId = rows[0]!.id;
    const tokens = await conn.db.select().from(authEmailTokens).where(eq(authEmailTokens.userId, userId));
    for (const t of tokens) {
      await conn.db
        .update(authEmailTokens)
        .set({ createdAt: new Date(t.createdAt.getTime() - seconds * 1000) })
        .where(eq(authEmailTokens.id, t.id));
    }
  }

  it('GET /health retorna ok e banco conectado', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.database.connected).toBe(true);
  });

  it('GET /ping e HEAD /ping respondem 200 sem autenticação', async () => {
    const res = await app.inject({ method: 'GET', url: '/ping' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.service).toBe('sos-igreja-api');
    expect(typeof body.timestamp).toBe('string');

    const head = await app.inject({ method: 'HEAD', url: '/ping' });
    expect(head.statusCode).toBe(200);
    expect(head.body).toBe('');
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
    const regA = await registerAndVerify({
        name: 'Operador A',
        email: 'operador-a@teste.org',
        password: 'Password123!',
        churchName: 'Igreja Alfa',
    });
    expect(regA.statusCode).toBe(200);
    tokenChurchA = regA.json().accessToken;
    churchAId = regA.json().churches[0].id;

    const regB = await registerAndVerify({
        name: 'Operador B',
        email: 'operador-b@teste.org',
        password: 'Password123!',
        churchName: 'Igreja Beta',
    });
    expect(regB.statusCode).toBe(200);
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

  it('Upload, validação e remoção de foto de perfil do usuário e logo da igreja', async () => {
    // 1x1 PNG transparente em base64 (~95 bytes)
    const validPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const oversizedDataUrl = `data:image/jpeg;base64,${'A'.repeat(360000)}`;

    // Rejeita SVG (XSS) e imagem acima de 250 KB
    const badSvg = await app.inject({
      method: 'PATCH',
      url: '/users/me/avatar',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: { avatarUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
    });
    expect(badSvg.statusCode).toBe(400);

    const tooBig = await app.inject({
      method: 'PATCH',
      url: '/users/me/avatar',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: { avatarUrl: oversizedDataUrl },
    });
    expect(tooBig.statusCode).toBe(400);

    // Aceita PNG válido e persiste em GET /users/me
    const okAvatar = await app.inject({
      method: 'PATCH',
      url: '/users/me/avatar',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: { avatarUrl: validPngDataUrl },
    });
    expect(okAvatar.statusCode).toBe(200);
    expect(okAvatar.json().user.avatarUrl).toBe(validPngDataUrl);

    const meRes = await app.inject({
      method: 'GET',
      url: '/users/me',
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.avatarUrl).toBe(validPngDataUrl);

    // Atualiza logo da igreja como owner (Igreja A)
    const okLogo = await app.inject({
      method: 'PATCH',
      url: `/churches/${churchAId}`,
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: { logoUrl: validPngDataUrl },
    });
    expect(okLogo.statusCode).toBe(200);
    expect(okLogo.json().logoUrl).toBe(validPngDataUrl);

    // Usuário de outra igreja (B) recebe 403 ao tentar mudar logo da igreja A
    const forbiddenLogo = await app.inject({
      method: 'PATCH',
      url: `/churches/${churchAId}`,
      headers: { authorization: `Bearer ${tokenChurchB}` },
      payload: { logoUrl: null },
    });
    expect(forbiddenLogo.statusCode).toBe(403);

    // Remover avatar com null funciona
    const removeAvatar = await app.inject({
      method: 'PATCH',
      url: '/users/me',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: { avatarUrl: null },
    });
    expect(removeAvatar.statusCode).toBe(200);
    expect(removeAvatar.json().user.avatarUrl).toBeNull();
  });

  it('Busca de igrejas (com nome e logo), solicitação de entrada, isolamento 403, aprovação e recusa', async () => {
    const validLogo =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // Novo voluntário cadastra-se SEM igreja e com foto de perfil
    const regVol = await registerAndVerify({
        name: 'Voluntário Novo',
        email: 'voluntario-novo@teste.org',
        password: 'Password123!',
        avatarUrl: validLogo,
    });
    expect(regVol.statusCode).toBe(200);
    expect(regVol.json().churches).toHaveLength(0);
    const volToken = regVol.json().accessToken;

    // Pesquisa igrejas na plataforma e vê nome + logo da Igreja Alfa
    const searchRes = await app.inject({
      method: 'GET',
      url: '/churches/search?q=Alfa',
      headers: { authorization: `Bearer ${volToken}` },
    });
    expect(searchRes.statusCode).toBe(200);
    const alfa = searchRes.json().data.find((c: { id: string }) => c.id === churchAId);
    expect(alfa).toBeDefined();
    expect(alfa.name).toBe('Igreja Alfa');
    expect(alfa.logoUrl).toBe(validLogo);
    expect(alfa.relation).toBe('none');

    // Envia solicitação de entrada na Igreja Alfa
    const joinRes = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests`,
      headers: { authorization: `Bearer ${volToken}` },
      payload: { message: 'Sou da equipe de som!' },
    });
    expect(joinRes.statusCode).toBe(201);
    const requestId = joinRes.json().request.id;

    // Duplicata enquanto pendente retorna 409
    const dupRes = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests`,
      headers: { authorization: `Bearer ${volToken}` },
      payload: {},
    });
    expect(dupRes.statusCode).toBe(409);

    // Pesquisa agora indica relation: 'pending' e GET /users/me/join-requests lista o pedido
    const searchAfter = await app.inject({
      method: 'GET',
      url: '/churches/search?q=Alfa',
      headers: { authorization: `Bearer ${volToken}` },
    });
    expect(searchAfter.json().data.find((c: { id: string }) => c.id === churchAId).relation).toBe('pending');

    const myReqs = await app.inject({
      method: 'GET',
      url: '/users/me/join-requests',
      headers: { authorization: `Bearer ${volToken}` },
    });
    expect(myReqs.statusCode).toBe(200);
    expect(myReqs.json().data).toHaveLength(1);
    expect(myReqs.json().data[0].church.logoUrl).toBe(validLogo);

    // Isolamento: usuário de outra igreja (B) e o próprio solicitante recebem 403 ao listar/aprovar
    const listDeniedB = await app.inject({
      method: 'GET',
      url: `/churches/${churchAId}/join-requests`,
      headers: { authorization: `Bearer ${tokenChurchB}` },
    });
    expect(listDeniedB.statusCode).toBe(403);

    const approveDeniedSelf = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests/${requestId}/approve`,
      headers: { authorization: `Bearer ${volToken}` },
    });
    expect(approveDeniedSelf.statusCode).toBe(403);

    // Responsável (owner) da Igreja Alfa vê a solicitação com foto, nome e e-mail do solicitante
    const listOwner = await app.inject({
      method: 'GET',
      url: `/churches/${churchAId}/join-requests?status=pending`,
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    expect(listOwner.statusCode).toBe(200);
    expect(listOwner.json().data).toHaveLength(1);
    expect(listOwner.json().data[0].user.name).toBe('Voluntário Novo');
    expect(listOwner.json().data[0].user.avatarUrl).toBe(validLogo);

    // Owner aprova -> solicitante vira membro 'volunteer' da Igreja Alfa
    const approveRes = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests/${requestId}/approve`,
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().request.status).toBe('approved');
    expect(approveRes.json().membership.role).toBe('volunteer');

    const volChurches = await app.inject({
      method: 'GET',
      url: '/churches',
      headers: { authorization: `Bearer ${volToken}` },
    });
    expect(volChurches.statusCode).toBe(200);
    expect(volChurches.json().data).toHaveLength(1);
    expect(volChurches.json().data[0].id).toBe(churchAId);
    expect(volChurches.json().data[0].logoUrl).toBe(validLogo);

    // Voluntário recém-aprovado NÃO pode listar/aprovar pedidos nem alterar logo (403)
    const volCannotList = await app.inject({
      method: 'GET',
      url: `/churches/${churchAId}/join-requests`,
      headers: { authorization: `Bearer ${volToken}` },
    });
    expect(volCannotList.statusCode).toBe(403);

    const volCannotLogo = await app.inject({
      method: 'PATCH',
      url: `/churches/${churchAId}`,
      headers: { authorization: `Bearer ${volToken}` },
      payload: { logoUrl: null },
    });
    expect(volCannotLogo.statusCode).toBe(403);

    // Fluxo de cancelamento e recusa com segundo usuário
    const regVol2 = await registerAndVerify({
        name: 'Visitante Dois',
        email: 'visitante-dois@teste.org',
        password: 'Password123!',
    });
    const vol2Token = regVol2.json().accessToken;

    // Solicita e cancela o próprio pedido
    const req2a = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests`,
      headers: { authorization: `Bearer ${vol2Token}` },
      payload: {},
    });
    expect(req2a.statusCode).toBe(201);

    const cancel2 = await app.inject({
      method: 'DELETE',
      url: `/churches/${churchAId}/join-requests/me`,
      headers: { authorization: `Bearer ${vol2Token}` },
    });
    expect(cancel2.statusCode).toBe(200);

    // Solicita novamente e o owner recusa
    const req2b = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests`,
      headers: { authorization: `Bearer ${vol2Token}` },
      payload: {},
    });
    expect(req2b.statusCode).toBe(201);
    const req2bId = req2b.json().request.id;

    const rejectRes = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests/${req2bId}/reject`,
      headers: { authorization: `Bearer ${tokenChurchA}` },
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.json().request.status).toBe('rejected');

    // Visitante Dois continua sem igrejas
    const vol2Churches = await app.inject({
      method: 'GET',
      url: '/churches',
      headers: { authorization: `Bearer ${vol2Token}` },
    });
    expect(vol2Churches.json().data).toHaveLength(0);
  });

  it('Solicitação de entrada PENDENTE não dá acesso a ocorrências, diagnósticos nem sincronização da igreja', async () => {
    const ownerOcc = await app.inject({
      method: 'POST',
      url: '/occurrences',
      headers: { authorization: `Bearer ${tokenChurchA}` },
      payload: {
        churchId: churchAId,
        sectorId: SEED_IDS.sectors.sonorizacao,
        problemId: SEED_IDS.problems.microfoneSemSom,
        description: 'Problema interno da Igreja Alfa',
        status: 'em_andamento',
      },
    });
    expect(ownerOcc.statusCode).toBe(201);
    const ownerOccId = ownerOcc.json().id;

    const reg = await registerAndVerify({
      name: 'Pendente Isolamento',
      email: 'pendente-isolamento@teste.org',
      password: 'Password123!',
    });
    const pendingToken = reg.json().accessToken;
    expect(reg.json().churches).toHaveLength(0);

    const join = await app.inject({
      method: 'POST',
      url: `/churches/${churchAId}/join-requests`,
      headers: { authorization: `Bearer ${pendingToken}` },
      payload: {},
    });
    expect(join.statusCode).toBe(201);

    const auth = { authorization: `Bearer ${pendingToken}` };
    const list = await app.inject({ method: 'GET', url: `/occurrences?churchId=${churchAId}`, headers: auth });
    expect(list.statusCode).toBe(403);
    expect(list.json().data).toBeUndefined();

    const get = await app.inject({ method: 'GET', url: `/occurrences/${ownerOccId}`, headers: auth });
    expect(get.statusCode).toBe(403);

    const create = await app.inject({
      method: 'POST',
      url: '/occurrences',
      headers: auth,
      payload: { churchId: churchAId, sectorId: SEED_IDS.sectors.sonorizacao, description: 'x' },
    });
    expect(create.statusCode).toBe(403);

    const pull = await app.inject({
      method: 'GET',
      url: `/sync/pull?churchId=${churchAId}&cursor=0&limit=100`,
      headers: auth,
    });
    expect(pull.statusCode).toBe(403);
    expect(pull.json().occurrences).toBeUndefined();

    const push = await app.inject({
      method: 'POST',
      url: '/sync/push',
      headers: auth,
      payload: {
        churchId: churchAId,
        operations: [
          {
            id: crypto.randomUUID(),
            idempotencyKey: `pending-${crypto.randomUUID()}`,
            entityType: 'occurrence',
            entityId: ownerOccId,
            operation: 'update',
            payload: { status: 'resolvido' },
            clientUpdatedAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(push.statusCode).toBe(403);

    const church = await app.inject({ method: 'GET', url: `/churches/${churchAId}`, headers: auth });
    expect(church.statusCode).toBe(403);

    const migrate = await app.inject({
      method: 'POST',
      url: '/auth/migrate-local',
      headers: auth,
      payload: {
        churchId: churchAId,
        confirmed: true,
        occurrences: [],
        diagnosticSessions: [],
        diagnosticAnswers: [],
        occurrenceEvents: [],
      },
    });
    expect(migrate.statusCode).toBe(403);

    const mine = await app.inject({ method: 'GET', url: '/churches', headers: auth });
    expect(mine.json().data).toHaveLength(0);
  });

  describe('Validação de e-mail e recuperação de senha', () => {
    const wrongCode = (code: string) => (code === '000000' ? '111111' : '000000');

    it('Cadastro exige confirmação: login bloqueado, código confirma e login passa a funcionar', async () => {
      const email = 'novo-usuario@teste.org';
      const reg = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { name: 'Novo Usuário', email, password: 'Password123!' },
      });
      expect(reg.statusCode).toBe(201);
      expect(reg.json().requiresEmailVerification).toBe(true);
      expect(reg.json().email).toBe(email);
      expect(reg.json().accessToken).toBeUndefined();
      expect(reg.json().refreshToken).toBeUndefined();
      expect(JSON.stringify(reg.json())).not.toContain(getLastCapturedEmailCode(email, 'verify_email'));

      const blocked = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'Password123!' },
      });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json().error.code).toBe('EMAIL_NOT_VERIFIED');
      expect(blocked.json().error.details.email).toBe(email);

      // Senha errada continua sendo 401 (não revela estado de confirmação)
      const wrongPass = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'SenhaErrada123' },
      });
      expect(wrongPass.statusCode).toBe(401);

      // E-mail já verificado não pode ser recadastrado
      const code = getLastCapturedEmailCode(email, 'verify_email')!;
      const bad = await app.inject({
        method: 'POST',
        url: '/auth/verify-email',
        payload: { email, code: wrongCode(code) },
      });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error.code).toBe('INVALID_VERIFICATION_CODE');

      const ver = await app.inject({
        method: 'POST',
        url: '/auth/verify-email',
        payload: { email, code },
      });
      expect(ver.statusCode).toBe(200);
      expect(ver.json().accessToken).toBeTruthy();
      expect(ver.json().refreshToken).toBeTruthy();
      expect(ver.json().user.email).toBe(email);

      const me = await app.inject({
        method: 'GET',
        url: '/users/me',
        headers: { authorization: 'Bearer ' + ver.json().accessToken },
      });
      expect(me.statusCode).toBe(200);

      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'Password123!' },
      });
      expect(login.statusCode).toBe(200);
      const me2 = await app.inject({
        method: 'GET',
        url: '/users/me',
        headers: { authorization: 'Bearer ' + login.json().accessToken },
      });
      expect(me2.statusCode).toBe(200);

      const dup = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { name: 'Outro', email, password: 'Password123!' },
      });
      expect(dup.statusCode).toBe(409);

      // Código já usado não pode ser reutilizado
      const reuse = await app.inject({
        method: 'POST',
        url: '/auth/verify-email',
        payload: { email, code },
      });
      expect(reuse.statusCode).toBe(409);
    });

    it('Recadastro de conta não confirmada atualiza dados; reenvio respeita intervalo e invalida código anterior', async () => {
      const email = 'reenvio@teste.org';
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { name: 'Primeiro Nome', email, password: 'Password123!' },
      });
      const firstCode = getLastCapturedEmailCode(email, 'verify_email')!;

      // Reenvio imediato: intervalo de 60s
      const tooSoon = await app.inject({
        method: 'POST',
        url: '/auth/resend-verification',
        payload: { email },
      });
      expect(tooSoon.statusCode).toBe(429);
      expect(tooSoon.json().error.details.retryAfterSeconds).toBeGreaterThan(0);

      // Recadastro dentro do intervalo não dispara novo envio
      const again = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { name: 'Nome Corrigido', email, password: 'OutraSenha123!' },
      });
      expect(again.statusCode).toBe(201);
      expect(getLastCapturedEmailCode(email, 'verify_email')).toBe(firstCode);

      await backdateCodes(email, 61);
      const resent = await app.inject({
        method: 'POST',
        url: '/auth/resend-verification',
        payload: { email },
      });
      expect(resent.statusCode).toBe(200);
      const secondCode = getLastCapturedEmailCode(email, 'verify_email')!;

      if (secondCode !== firstCode) {
        const oldCode = await app.inject({
          method: 'POST',
          url: '/auth/verify-email',
          payload: { email, code: firstCode },
        });
        expect(oldCode.statusCode).toBe(400);
      }

      const ok = await app.inject({
        method: 'POST',
        url: '/auth/verify-email',
        payload: { email, code: secondCode },
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().user.name).toBe('Nome Corrigido');

      // A senha do recadastro é a válida
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'OutraSenha123!' },
      });
      expect(login.statusCode).toBe(200);

      // E-mail desconhecido: resposta genérica
      const unknown = await app.inject({
        method: 'POST',
        url: '/auth/resend-verification',
        payload: { email: 'ninguem@teste.org' },
      });
      expect(unknown.statusCode).toBe(200);
    });

    it('Código de confirmação é invalidado após 5 tentativas incorretas', async () => {
      const email = 'tentativas@teste.org';
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { name: 'Tentativas', email, password: 'Password123!' },
      });
      const code = getLastCapturedEmailCode(email, 'verify_email')!;
      for (let i = 0; i < 4; i += 1) {
        const res = await app.inject({
          method: 'POST',
          url: '/auth/verify-email',
          payload: { email, code: wrongCode(code) },
        });
        expect(res.statusCode).toBe(400);
        expect(res.json().error.code).toBe('INVALID_VERIFICATION_CODE');
      }
      const fifth = await app.inject({
        method: 'POST',
        url: '/auth/verify-email',
        payload: { email, code: wrongCode(code) },
      });
      expect(fifth.statusCode).toBe(400);
      expect(fifth.json().error.code).toBe('TOO_MANY_ATTEMPTS');

      const correctAfter = await app.inject({
        method: 'POST',
        url: '/auth/verify-email',
        payload: { email, code },
      });
      expect(correctAfter.statusCode).toBe(400);
    });

    it('Recuperação de senha: código redefine senha, revoga sessões e a senha antiga deixa de funcionar', async () => {
      const email = 'recuperar@teste.org';
      const session = await registerAndVerify({ name: 'Recuperar', email, password: 'SenhaAntiga123' });
      const oldRefresh = session.json().refreshToken as string;

      const unknown = await app.inject({
        method: 'POST',
        url: '/auth/forgot-password',
        payload: { email: 'ninguem2@teste.org' },
      });
      expect(unknown.statusCode).toBe(200);

      const forgot = await app.inject({
        method: 'POST',
        url: '/auth/forgot-password',
        payload: { email },
      });
      expect(forgot.statusCode).toBe(200);
      expect(forgot.json().message).toBe('Se o e-mail estiver cadastrado, enviamos um código de recuperação.');
      expect(forgot.json().devResetToken).toBeUndefined();
      expect(unknown.json().message).toBe(forgot.json().message);
      const resetCode = getLastCapturedEmailCode(email, 'reset_password')!;
      expect(resetCode).toMatch(/^\d{6}$/);
      expect(JSON.stringify(forgot.json())).not.toContain(resetCode);

      const badReset = await app.inject({
        method: 'POST',
        url: '/auth/reset-password',
        payload: { email, code: wrongCode(resetCode), newPassword: 'SenhaNova12345' },
      });
      expect(badReset.statusCode).toBe(400);

      const shortPass = await app.inject({
        method: 'POST',
        url: '/auth/reset-password',
        payload: { email, code: resetCode, newPassword: 'curta' },
      });
      expect(shortPass.statusCode).toBe(400);

      const reset = await app.inject({
        method: 'POST',
        url: '/auth/reset-password',
        payload: { email, code: resetCode, newPassword: 'SenhaNova12345' },
      });
      expect(reset.statusCode).toBe(200);
      expect(reset.json().message).toBe('Senha redefinida com sucesso. Agora você pode entrar com a nova senha.');

      const refreshOld = await app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: oldRefresh },
      });
      expect(refreshOld.statusCode).toBe(401);

      const oldLogin = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'SenhaAntiga123' },
      });
      expect(oldLogin.statusCode).toBe(401);

      const newLogin = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'SenhaNova12345' },
      });
      expect(newLogin.statusCode).toBe(200);

      // Código de recuperação não pode ser reutilizado
      const reuse = await app.inject({
        method: 'POST',
        url: '/auth/reset-password',
        payload: { email, code: resetCode, newPassword: 'OutraSenha999' },
      });
      expect(reuse.statusCode).toBe(400);
    });

    it('Recuperação de senha também confirma e-mail de conta pendente', async () => {
      const email = 'pendente-reset@teste.org';
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { name: 'Pendente', email, password: 'Password123!' },
      });
      await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email } });
      const resetCode = getLastCapturedEmailCode(email, 'reset_password')!;
      const reset = await app.inject({
        method: 'POST',
        url: '/auth/reset-password',
        payload: { email, code: resetCode, newPassword: 'SenhaNova12345' },
      });
      expect(reset.statusCode).toBe(200);
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'SenhaNova12345' },
      });
      expect(login.statusCode).toBe(200);
    });
  });

  describe('Assistente de IA (Gemini)', () => {
    let bOccId = '';
    let aOccId = '';

    it('prepara histórico das igrejas A e B', async () => {
      const bOcc = await app.inject({
        method: 'POST',
        url: '/occurrences',
        headers: { authorization: 'Bearer ' + tokenChurchB },
        payload: {
          churchId: churchBId,
          sectorId: SEED_IDS.sectors.sonorizacao,
          problemId: SEED_IDS.problems.microfoneSemSom,
          description: 'Microfone sem som no púlpito. Avisar Operador B pelo email operador-b@teste.org ou (71) 98888-7777.',
          status: 'resolvido',
          resolutionSummary: 'Trocamos o cabo XLR do microfone e voltou a funcionar na Igreja Beta.',
        },
      });
      expect(bOcc.statusCode).toBe(201);
      bOccId = bOcc.json().id;

      const aOcc = await app.inject({
        method: 'POST',
        url: '/occurrences',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: {
          churchId: churchAId,
          sectorId: SEED_IDS.sectors.sonorizacao,
          problemId: SEED_IDS.problems.microfoneSemSom,
          description: 'Microfone sem som durante o louvor',
          status: 'resolvido',
          resolutionSummary: 'Reconectamos o receptor do microfone sem fio.',
        },
      });
      expect(aOcc.statusCode).toBe(201);
      aOccId = aOcc.json().id;
    });

    it('POST /ai/suggest sem GEMINI_API_KEY degrada com elegância e retorna ocorrências da própria igreja', async () => {
      env.GEMINI_API_KEY = '';
      const res = await app.inject({
        method: 'POST',
        url: '/ai/suggest',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: { churchId: churchAId, sectorId: SEED_IDS.sectors.sonorizacao, description: 'microfone sem som' },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.aiConfigured).toBe(false);
      expect(body.aiAvailable).toBe(false);
      expect(body.fallbackReason).toContain('não está configurada');
      expect(body.relatedOwnOccurrences.length).toBeGreaterThanOrEqual(1);
      expect(body.relatedOwnOccurrences.every((o: { id: string }) => o.id !== bOccId)).toBe(true);

      const status = await app.inject({ method: 'GET', url: '/ai/status', headers: { authorization: 'Bearer ' + tokenChurchA } });
      expect(status.statusCode).toBe(200);
      expect(status.json().enabled).toBe(false);

      const rw = await app.inject({
        method: 'POST',
        url: '/occurrences/' + aOccId + '/rewrite',
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      expect(rw.statusCode).toBe(503);
      expect(rw.json().error.code).toBe('AI_NOT_CONFIGURED');
    });

    it('POST /ai/suggest usa histórico próprio + comunidade anonimizada (sem vazar dados de outra igreja)', async () => {
      env.GEMINI_API_KEY = 'test-gemini-key';
      setAiFetchForTests(mockFetch);
      promptsSent.length = 0;
      const res = await app.inject({
        method: 'POST',
        url: '/ai/suggest',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: { churchId: churchAId, sectorId: SEED_IDS.sectors.sonorizacao, description: 'microfone sem som no púlpito' },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.aiAvailable).toBe(true);
      expect(body.immediateSteps).toHaveLength(3);
      expect(body.basedOnOwnChurchCount).toBeGreaterThanOrEqual(1);
      expect(body.basedOnCommunityCount).toBeGreaterThanOrEqual(1);
      expect(promptsSent).toHaveLength(1);
      const prompt = promptsSent[0]!;
      expect(prompt).toContain('Reconectamos o receptor');
      expect(prompt).toContain('cabo XLR');
      for (const secret of ['Igreja Beta', 'Beta', 'Operador B', 'operador-b@teste.org', '98888', bOccId, churchBId]) {
        expect(prompt).not.toContain(secret);
      }
      expect(JSON.stringify(body)).not.toContain(bOccId);
      expect(JSON.stringify(body)).not.toContain('Igreja Beta');
    });

    it('POST /ai/suggest com limite 429 do Gemini degrada sem erro 500', async () => {
      geminiMode = '429';
      const res = await app.inject({
        method: 'POST',
        url: '/ai/suggest',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: { churchId: churchAId, description: 'microfone sem som' },
      });
      geminiMode = 'ok';
      expect(res.statusCode).toBe(200);
      expect(res.json().aiAvailable).toBe(false);
      expect(res.json().fallbackReason).toContain('limite');
    });

    it('POST /ai/suggest bloqueia não membros e solicitações pendentes com 403', async () => {
      const other = await app.inject({
        method: 'POST',
        url: '/ai/suggest',
        headers: { authorization: 'Bearer ' + tokenChurchB },
        payload: { churchId: churchAId, description: 'microfone sem som' },
      });
      expect(other.statusCode).toBe(403);

      const reg = await registerAndVerify({
        name: 'Pendente IA',
        email: 'pendente-ia@teste.org',
        password: 'Password123!',
      });
      const pendingToken = reg.json().accessToken;
      const join = await app.inject({
        method: 'POST',
        url: '/churches/' + churchAId + '/join-requests',
        headers: { authorization: 'Bearer ' + pendingToken },
        payload: {},
      });
      expect(join.statusCode).toBe(201);
      const pending = await app.inject({
        method: 'POST',
        url: '/ai/suggest',
        headers: { authorization: 'Bearer ' + pendingToken },
        payload: { churchId: churchAId, description: 'microfone sem som' },
      });
      expect(pending.statusCode).toBe(403);

      const anon = await app.inject({
        method: 'POST',
        url: '/ai/suggest',
        payload: { churchId: churchAId, description: 'microfone sem som' },
      });
      expect(anon.statusCode).toBe(401);
    });

    it('POST /occurrences/:id/rewrite salva versão IA, preserva originais, sincroniza no pull e bloqueia outra igreja', async () => {
      setAiFetchForTests(mockFetch);
      const before = await app.inject({
        method: 'GET',
        url: '/occurrences/' + aOccId,
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      const original = before.json().occurrence;

      const forbidden = await app.inject({
        method: 'POST',
        url: '/occurrences/' + aOccId + '/rewrite',
        headers: { authorization: 'Bearer ' + tokenChurchB },
      });
      expect(forbidden.statusCode).toBe(403);

      const res = await app.inject({
        method: 'POST',
        url: '/occurrences/' + aOccId + '/rewrite',
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      expect(res.statusCode).toBe(200);
      const occ = res.json().occurrence;
      expect(occ.aiRewrittenDescription).toBe('Descrição reescrita de forma clara pela IA.');
      expect(occ.aiRewrittenSolution).toBe('Solução reescrita passo a passo pela IA.');
      expect(occ.aiRewrittenAt).toBeTruthy();
      expect(occ.description).toBe(original.description);
      expect(occ.resolutionSummary).toBe(original.resolutionSummary);
      expect(occ.version).toBe(original.version);

      const pull = await app.inject({
        method: 'GET',
        url: '/sync/pull?churchId=' + churchAId + '&cursor=' + original.serverSeq + '&limit=100',
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      expect(pull.statusCode).toBe(200);
      const pulled = pull.json().occurrences.find((o: { id: string }) => o.id === aOccId);
      expect(pulled).toBeDefined();
      expect(pulled.aiRewrittenDescription).toBe('Descrição reescrita de forma clara pela IA.');
      expect(pulled.description).toBe(original.description);

      // Editar o texto original sem IA ativa descarta a versão IA desatualizada
      setAiFetchForTests(null);
      const edit = await app.inject({
        method: 'PATCH',
        url: '/occurrences/' + aOccId,
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: { description: 'Microfone sem som durante o louvor (revisado)' },
      });
      expect(edit.statusCode).toBe(200);
      expect(edit.json().aiRewrittenDescription).toBeNull();
      expect(edit.json().description).toBe('Microfone sem som durante o louvor (revisado)');
    });
  });

  describe('Catálogo de equipamentos e equipamento da ocorrência', () => {
    let keyboardOccId = '';
    const teclado = () => SEED_EQUIPMENT_CATALOG.find((e) => e.slug === 'teclado-piano-digital')!;

    it('GET /equipment e /equipment-catalog retornam o catálogo dos 6 setores', async () => {
      const res = await app.inject({ method: 'GET', url: '/equipment' });
      expect(res.statusCode).toBe(200);
      const catalog = res.json().catalog as Array<{ name: string; sectorId: string }>;
      expect(catalog.length).toBe(SEED_EQUIPMENT_CATALOG.length);
      expect(catalog.length).toBeGreaterThanOrEqual(45);
      const names = catalog.map((c) => c.name);
      expect(names).toContain('Teclado / Piano digital');
      expect(names).toContain('Violão');
      expect(names.some((n) => n.startsWith('Mesa de som'))).toBe(true);
      for (const sectorId of Object.values(SEED_IDS.sectors)) {
        expect(catalog.some((c) => c.sectorId === sectorId)).toBe(true);
      }
      // Lista legada continua disponível em data
      expect(Array.isArray(res.json().data)).toBe(true);

      const filtered = await app.inject({
        method: 'GET',
        url: '/equipment-catalog?sectorId=' + SEED_IDS.sectors.sonorizacao,
      });
      expect(filtered.statusCode).toBe(200);
      const items = filtered.json().data as Array<{ sectorId: string; name: string }>;
      expect(items.length).toBeGreaterThanOrEqual(15);
      expect(items.every((i) => i.sectorId === SEED_IDS.sectors.sonorizacao)).toBe(true);
    });

    it('cria ocorrência de teclado sem procedimento e sem "Microfone sem som", e sincroniza no pull', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/occurrences',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: {
          churchId: churchAId,
          sectorId: SEED_IDS.sectors.sonorizacao,
          problemId: null,
          customProblemTitle: 'Teclado sem som na caixa',
          equipmentId: teclado().id,
          equipmentName: 'Teclado / Piano digital',
          description: 'Liguei o teclado, porém não está saindo som na caixa.',
        },
      });
      expect(res.statusCode).toBe(201);
      const occ = res.json();
      keyboardOccId = occ.id;
      expect(occ.problemId).toBeNull();
      expect(occ.equipmentName).toBe('Teclado / Piano digital');
      expect(occ.equipmentCatalogId).toBe(teclado().id);
      expect(occ.equipmentId).toBe(teclado().id);
      expect(occ.customProblemTitle).toBe('Teclado sem som na caixa');

      const detail = await app.inject({
        method: 'GET',
        url: '/occurrences/' + keyboardOccId,
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      expect(detail.statusCode).toBe(200);
      expect(detail.json().occurrence.equipmentName).toBe('Teclado / Piano digital');
      expect(detail.json().occurrence.problemId).toBeNull();
      expect(detail.json().sessions).toHaveLength(0);

      const list = await app.inject({
        method: 'GET',
        url: '/occurrences?churchId=' + churchAId + '&search=teclado',
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      expect(list.json().data.some((o: { id: string }) => o.id === keyboardOccId)).toBe(true);

      const pull = await app.inject({
        method: 'GET',
        url: '/sync/pull?churchId=' + churchAId + '&cursor=0&limit=200',
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      const pulled = pull.json().occurrences.find((o: { id: string }) => o.id === keyboardOccId);
      expect(pulled).toBeDefined();
      expect(pulled.equipmentName).toBe('Teclado / Piano digital');
      expect(pulled.problemId).toBeNull();
    });

    it('aceita equipamento personalizado digitado e push de sincronização com catálogo', async () => {
      const custom = await app.inject({
        method: 'POST',
        url: '/occurrences',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: {
          churchId: churchAId,
          sectorId: SEED_IDS.sectors.sonorizacao,
          customProblemTitle: 'Pedestal caiu',
          equipmentName: 'Pedestal girafa',
        },
      });
      expect(custom.statusCode).toBe(201);
      expect(custom.json().equipmentName).toBe('Pedestal girafa');
      expect(custom.json().equipmentCatalogId).toBeNull();

      const pushId = crypto.randomUUID();
      const violao = SEED_EQUIPMENT_CATALOG.find((e) => e.slug === 'violao')!;
      const push = await app.inject({
        method: 'POST',
        url: '/sync/push',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: {
          churchId: churchAId,
          operations: [
            {
              id: crypto.randomUUID(),
              idempotencyKey: 'occ-violao-' + pushId,
              entityType: 'occurrence',
              entityId: pushId,
              operation: 'create',
              payload: {
                sectorId: SEED_IDS.sectors.sonorizacao,
                problemId: null,
                customProblemTitle: 'Violão chiando',
                equipmentCatalogId: violao.id,
                equipmentName: 'Violão',
              },
              baseVersion: null,
              clientUpdatedAt: new Date().toISOString(),
            },
          ],
        },
      });
      expect(push.statusCode).toBe(200);
      expect(push.json().results[0].status).toBe('applied');
      expect(push.json().results[0].serverRecord.equipmentName).toBe('Violão');
    });

    it('POST /ai/suggest envia o equipmentName no prompt do Gemini', async () => {
      env.GEMINI_API_KEY = 'test-gemini-key';
      setAiFetchForTests(mockFetch);
      promptsSent.length = 0;
      const res = await app.inject({
        method: 'POST',
        url: '/ai/suggest',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: {
          churchId: churchAId,
          sectorId: SEED_IDS.sectors.sonorizacao,
          title: 'Sem som na caixa',
          equipmentName: 'Teclado / Piano digital',
          description: 'Liguei o teclado e não sai som.',
        },
      });
      expect(res.statusCode).toBe(200);
      expect(promptsSent).toHaveLength(1);
      expect(promptsSent[0]).toContain('Equipamento / dispositivo: Teclado / Piano digital');
      setAiFetchForTests(null);
    });
  });

  describe('Cancelamento de ocorrências', () => {
    let volunteerToken = '';
    let otherVolunteerToken = '';
    let leaderToken = '';
    let volunteerOccId = '';

    async function addMember(email: string, role: string) {
      const res = await app.inject({
        method: 'POST',
        url: '/churches/' + churchAId + '/members',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: { email, role },
      });
      expect([200, 201]).toContain(res.statusCode);
    }

    async function createOcc(token: string, title: string) {
      const res = await app.inject({
        method: 'POST',
        url: '/occurrences',
        headers: { authorization: 'Bearer ' + token },
        payload: { churchId: churchAId, sectorId: SEED_IDS.sectors.sonorizacao, customProblemTitle: title },
      });
      expect(res.statusCode).toBe(201);
      return res.json().id as string;
    }

    it('prepara voluntários e líder na Igreja Alfa', async () => {
      const v1 = await registerAndVerify({ name: 'Voluntário Um', email: 'voluntario-um@teste.org', password: 'Password123!' });
      volunteerToken = v1.json().accessToken;
      const v2 = await registerAndVerify({ name: 'Voluntário Dois', email: 'voluntario-dois@teste.org', password: 'Password123!' });
      otherVolunteerToken = v2.json().accessToken;
      const l1 = await registerAndVerify({ name: 'Líder Som', email: 'lider-som@teste.org', password: 'Password123!' });
      leaderToken = l1.json().accessToken;
      await addMember('voluntario-um@teste.org', 'volunteer');
      await addMember('voluntario-dois@teste.org', 'volunteer');
      await addMember('lider-som@teste.org', 'leader');
      volunteerOccId = await createOcc(volunteerToken, 'Retorno com chiado');
    });

    it('outro voluntário NÃO pode cancelar ocorrência que não abriu (403)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/occurrences/' + volunteerOccId + '/cancel',
        headers: { authorization: 'Bearer ' + otherVolunteerToken },
        payload: { reason: 'tentativa indevida' },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().message ?? res.json().error?.message).toContain('Apenas quem abriu a ocorrência');

      const patch = await app.inject({
        method: 'PATCH',
        url: '/occurrences/' + volunteerOccId,
        headers: { authorization: 'Bearer ' + otherVolunteerToken },
        payload: { status: 'cancelada' },
      });
      expect(patch.statusCode).toBe(403);

      const detail = await app.inject({
        method: 'GET',
        url: '/occurrences/' + volunteerOccId,
        headers: { authorization: 'Bearer ' + tokenChurchA },
      });
      expect(detail.json().occurrence.status).toBe('em_andamento');
    });

    it('membro de outra igreja não pode cancelar (403)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/occurrences/' + volunteerOccId + '/cancel',
        headers: { authorization: 'Bearer ' + tokenChurchB },
        payload: {},
      });
      expect(res.statusCode).toBe(403);
    });

    it('quem abriu a ocorrência pode cancelá-la', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/occurrences/' + volunteerOccId + '/cancel',
        headers: { authorization: 'Bearer ' + volunteerToken },
        payload: { reason: 'Resolvido antes do culto' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().status).toBe('cancelada');
      expect(res.json().cancellationReason).toBe('Resolvido antes do culto');

      const detail = await app.inject({
        method: 'GET',
        url: '/occurrences/' + volunteerOccId,
        headers: { authorization: 'Bearer ' + volunteerToken },
      });
      expect(detail.json().occurrence.status).toBe('cancelada');
      expect(detail.json().events.some((e: { eventType: string }) => e.eventType === 'occurrence.cancelled')).toBe(true);
    });

    it('líder e responsável do grupo podem cancelar ocorrência de outro membro', async () => {
      const occ1 = await createOcc(volunteerToken, 'Cabo P10 rompido');
      const byLeader = await app.inject({
        method: 'POST',
        url: '/occurrences/' + occ1 + '/cancel',
        headers: { authorization: 'Bearer ' + leaderToken },
        payload: {},
      });
      expect(byLeader.statusCode).toBe(200);
      expect(byLeader.json().status).toBe('cancelada');

      const occ2 = await createOcc(otherVolunteerToken, 'Mesa de som travou');
      const byOwner = await app.inject({
        method: 'POST',
        url: '/occurrences/' + occ2 + '/cancel',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: { reason: 'Duplicada' },
      });
      expect(byOwner.statusCode).toBe(200);
      expect(byOwner.json().status).toBe('cancelada');
    });

    it('cancelamento offline via /sync/push respeita a permissão', async () => {
      const occId = await createOcc(volunteerToken, 'Projetor piscando');
      const pushCancel = (token: string, baseVersion: number) =>
        app.inject({
          method: 'POST',
          url: '/sync/push',
          headers: { authorization: 'Bearer ' + token },
          payload: {
            churchId: churchAId,
            operations: [
              {
                id: crypto.randomUUID(),
                idempotencyKey: 'cancel-' + crypto.randomUUID(),
                entityType: 'occurrence',
                entityId: occId,
                operation: 'update',
                payload: { status: 'cancelada', cancellationReason: 'Não é mais relevante' },
                baseVersion,
                clientUpdatedAt: new Date().toISOString(),
              },
            ],
          },
        });
      const denied = await pushCancel(otherVolunteerToken, 1);
      expect(denied.json().results[0].status).toBe('rejected');
      const allowed = await pushCancel(volunteerToken, 1);
      expect(allowed.json().results[0].status).toBe('applied');
      expect(allowed.json().results[0].serverRecord.status).toBe('cancelada');
    });
  });


  describe('Upgrades #2, #3, #4 e #7 — Trava resolvida, Auto-IA, Match de problemas e Limite de 3 admins', () => {
    it('Item 2: POST /diagnostic-sessions bloqueia iniciar novo diagnóstico em ocorrência já resolvida (400)', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/occurrences',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: {
          churchId: churchAId,
          sectorId: SEED_IDS.sectors.sonorizacao,
          problemId: SEED_IDS.problems.microfoneSemSom,
          description: 'Microfone voltou a funcionar após trocar pilha',
          status: 'resolvido',
          resolutionSummary: 'Trocamos a pilha 9V do transmissor.',
        },
      });
      expect(created.statusCode).toBe(201);
      const resolvedOccId = created.json().id as string;

      const blocked = await app.inject({
        method: 'POST',
        url: '/diagnostic-sessions',
        headers: { authorization: 'Bearer ' + tokenChurchA },
        payload: {
          occurrenceId: resolvedOccId,
          procedureId: SEED_IDS.procedures.microfoneSemSom,
          procedureVersionId: SEED_IDS.versions.microfoneSemSom,
          currentStepKey: 'verificacao_inicial',
        },
      });
      expect(blocked.statusCode).toBe(400);
      expect(blocked.json().error.code).toBe('OCCURRENCE_ALREADY_RESOLVED');
    });

    it('Item 3: POST /occurrences reescreve automaticamente por IA quando ativa e ignora falhas sem bloquear salvamento', async () => {
      const prevKey = env.GEMINI_API_KEY;
      env.GEMINI_API_KEY = 'fake-gemini-key-for-auto-rewrite';
      setAiFetchForTests(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        rewrittenDescription: 'O teclado apresentou ruído intermitente no canal 5 durante o ensaio.',
                        rewrittenSolution: null,
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

      try {
        const created = await app.inject({
          method: 'POST',
          url: '/occurrences',
          headers: { authorization: 'Bearer ' + tokenChurchA },
          payload: {
            churchId: churchAId,
            sectorId: SEED_IDS.sectors.sonorizacao,
            customProblemTitle: 'Ruído no teclado',
            description: 'teclado chiando no canal 5 na hora do ensaio',
            status: 'em_andamento',
          },
        });
        expect(created.statusCode).toBe(201);
        expect(created.json().description).toBe('teclado chiando no canal 5 na hora do ensaio');
        expect(created.json().aiRewrittenDescription).toBe(
          'O teclado apresentou ruído intermitente no canal 5 durante o ensaio.',
        );

        // Se a IA falhar (503), o salvamento ainda funciona normalmente (201)
        setAiFetchForTests(async () => new Response('Service Unavailable', { status: 503 }));
        const resilient = await app.inject({
          method: 'POST',
          url: '/occurrences',
          headers: { authorization: 'Bearer ' + tokenChurchA },
          payload: {
            churchId: churchAId,
            sectorId: SEED_IDS.sectors.sonorizacao,
            customProblemTitle: 'Violão baixo',
            description: 'violao com volume muito baixo na caixa de retorno',
            status: 'em_andamento',
          },
        });
        expect(resilient.statusCode).toBe(201);
        expect(resilient.json().description).toBe('violao com volume muito baixo na caixa de retorno');
        expect(resilient.json().aiRewrittenDescription).toBeNull();
      } finally {
        setAiFetchForTests(null);
        env.GEMINI_API_KEY = prevKey;
      }
    });

    it('Item 4: POST /ai/match-problems casa descrição livre com problemas do catálogo (IA e fallback)', async () => {
      const prevKey = env.GEMINI_API_KEY;
      env.GEMINI_API_KEY = 'fake-gemini-key-for-match';
      setAiFetchForTests(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        matchedProblems: [
                          {
                            problemId: SEED_IDS.problems.microfoneSemSom,
                            reason: 'Sintoma compatível com falha de sinal de áudio no canal.',
                            confidence: 'alta',
                          },
                          {
                            problemId: '00000000-0000-0000-0000-000000000000',
                            reason: 'ID inexistente deve ser filtrado',
                            confidence: 'baixa',
                          },
                        ],
                        summary: 'Verifique cabo, mute do canal e ganho na mesa.',
                        immediateSteps: ['Conferir botão MUTE no canal', 'Testar outro cabo P10/XLR'],
                        caution: null,
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

      try {
        const aiRes = await app.inject({
          method: 'POST',
          url: '/ai/match-problems',
          headers: { authorization: 'Bearer ' + tokenChurchA },
          payload: {
            churchId: churchAId,
            sectorId: SEED_IDS.sectors.sonorizacao,
            description: 'microfone do púlpito não está saindo som nenhum na caixa',
          },
        });
        expect(aiRes.statusCode).toBe(200);
        const body = aiRes.json();
        expect(body.source).toBe('ai');
        expect(body.matchedProblems.length).toBe(1);
        expect(body.matchedProblems[0].problemId).toBe(SEED_IDS.problems.microfoneSemSom);
        expect(body.immediateSteps.length).toBeGreaterThanOrEqual(2);

        // Fallback quando IA está sem chave configurada
        env.GEMINI_API_KEY = '';
        setAiFetchForTests(null);
        const fbRes = await app.inject({
          method: 'POST',
          url: '/ai/match-problems',
          headers: { authorization: 'Bearer ' + tokenChurchA },
          payload: {
            churchId: churchAId,
            sectorId: SEED_IDS.sectors.sonorizacao,
            description: 'microfone sem som no culto',
          },
        });
        expect(fbRes.statusCode).toBe(200);
        expect(fbRes.json().source).toBe('fallback');
        expect(fbRes.json().matchedProblems.length).toBeGreaterThanOrEqual(1);
      } finally {
        setAiFetchForTests(null);
        env.GEMINI_API_KEY = prevKey;
      }
    });

    it('Item 7: promoção a admin até 3 por grupo, bloqueio 409 no 4º e transferência atômica', async () => {
      // Cria igreja dedicada para testar a regra de limite de 3 admins do zero
      const ownerReg = (await registerAndVerify({
        name: 'Owner AdminTest',
        email: 'owner-admintest@test.local',
        password: 'SenhaForte123!',
        churchName: 'Igreja Limite Admins',
      })).json();
      const ownerToken = ownerReg.accessToken as string;
      const churchId = ownerReg.churches[0].id as string;

      const u2 = (await registerAndVerify({ name: 'Membro Dois', email: 'membro2-admintest@test.local', password: 'SenhaForte123!' })).json();
      const u3 = (await registerAndVerify({ name: 'Membro Tres', email: 'membro3-admintest@test.local', password: 'SenhaForte123!' })).json();
      const u4 = (await registerAndVerify({ name: 'Membro Quatro', email: 'membro4-admintest@test.local', password: 'SenhaForte123!' })).json();

      for (const email of ['membro2-admintest@test.local', 'membro3-admintest@test.local', 'membro4-admintest@test.local']) {
        const addRes = await app.inject({
          method: 'POST',
          url: '/churches/' + churchId + '/members',
          headers: { authorization: 'Bearer ' + ownerToken },
          payload: { email, role: 'volunteer' },
        });
        expect(addRes.statusCode).toBe(201);
      }

      // Voluntário não pode promover ninguém (403)
      const forbidden = await app.inject({
        method: 'POST',
        url: '/churches/' + churchId + '/members/' + u3.user.id + '/promote-admin',
        headers: { authorization: 'Bearer ' + u2.accessToken },
        payload: {},
      });
      expect(forbidden.statusCode).toBe(403);

      // Promove 2º admin -> adminCount = 2
      const p2 = await app.inject({
        method: 'POST',
        url: '/churches/' + churchId + '/members/' + u2.user.id + '/promote-admin',
        headers: { authorization: 'Bearer ' + ownerToken },
        payload: {},
      });
      expect(p2.statusCode).toBe(200);
      expect(p2.json().promoted).toBe(true);
      expect(p2.json().transferred).toBe(false);
      expect(p2.json().adminCount).toBe(2);

      // Promove 3º admin -> adminCount = 3
      const p3 = await app.inject({
        method: 'POST',
        url: '/churches/' + churchId + '/members/' + u3.user.id + '/promote-admin',
        headers: { authorization: 'Bearer ' + ownerToken },
        payload: {},
      });
      expect(p3.statusCode).toBe(200);
      expect(p3.json().adminCount).toBe(3);

      // Tentar promover 4º sem transferFromSelf -> 409 MAX_ADMINS_REACHED
      const p4Blocked = await app.inject({
        method: 'POST',
        url: '/churches/' + churchId + '/members/' + u4.user.id + '/promote-admin',
        headers: { authorization: 'Bearer ' + u2.accessToken },
        payload: {},
      });
      expect(p4Blocked.statusCode).toBe(409);
      expect(p4Blocked.json().error.code).toBe('MAX_ADMINS_REACHED');
      expect(p4Blocked.json().error.details.adminCount).toBe(3);
      expect(p4Blocked.json().error.details.maxAdmins).toBe(3);
      expect(p4Blocked.json().error.details.canTransfer).toBe(true);

      // Transferência atômica: u2 transfere sua posição de admin para u4
      const p4Transfer = await app.inject({
        method: 'POST',
        url: '/churches/' + churchId + '/members/' + u4.user.id + '/promote-admin',
        headers: { authorization: 'Bearer ' + u2.accessToken },
        payload: { transferFromSelf: true },
      });
      expect(p4Transfer.statusCode).toBe(200);
      expect(p4Transfer.json().promoted).toBe(true);
      expect(p4Transfer.json().transferred).toBe(true);
      expect(p4Transfer.json().adminCount).toBe(3);
      expect(p4Transfer.json().callerNewRole).toBe('volunteer');

      // Verifica via GET /churches/:id/members
      const membersRes = await app.inject({
        method: 'GET',
        url: '/churches/' + churchId + '/members',
        headers: { authorization: 'Bearer ' + ownerToken },
      });
      expect(membersRes.statusCode).toBe(200);
      expect(membersRes.json().adminCount).toBe(3);
      expect(membersRes.json().maxAdmins).toBe(3);
      const list = membersRes.json().data as Array<{ userId: string; role: string }>;
      expect(list.find((m) => m.userId === u2.user.id)?.role).toBe('volunteer');
      expect(list.find((m) => m.userId === u4.user.id)?.role).toBe('admin');

      // u2 não é mais admin -> não pode promover ninguém (403)
      const u2After = await app.inject({
        method: 'POST',
        url: '/churches/' + churchId + '/members/' + u2.user.id + '/promote-admin',
        headers: { authorization: 'Bearer ' + u2.accessToken },
        payload: {},
      });
      expect(u2After.statusCode).toBe(403);
    });
  });


  describe('Base de conhecimento curada (upgrade #1)', () => {
    it('a migração 0006 cria e popula curated_knowledge_cases com 46 casos de forma idempotente', async () => {
      const mig = await conn.db.execute(sql`SELECT version FROM schema_migrations WHERE version = '0006_curated_knowledge_base.sql'`);
      expect(mig.rows).toHaveLength(1);
      const count = await conn.db.execute(sql`SELECT count(*)::int AS n FROM curated_knowledge_cases`);
      expect(Number((count.rows[0] as { n: number }).n)).toBe(46);
      // Reexecutar o SQL da migração não duplica registros
      const fs = await import('node:fs');
      const path = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'db', 'migrations', '0006_curated_knowledge_base.sql');
      await conn.executeRawSql(fs.readFileSync(file, 'utf-8'));
      const again = await conn.db.execute(sql`SELECT count(*)::int AS n FROM curated_knowledge_cases`);
      expect(Number((again.rows[0] as { n: number }).n)).toBe(46);
    });

    it('GET /knowledge lista, filtra por setor (slug ou id) e busca por texto', async () => {
      const all = await app.inject({ method: 'GET', url: '/knowledge' });
      expect(all.statusCode).toBe(200);
      expect(all.json().data).toHaveLength(46);
      expect(all.json().totalAvailable).toBe(46);
      for (const c of all.json().data as Array<{ steps: string[]; sourceUrl: string }>) {
        expect(c.steps.length).toBeGreaterThan(0);
        expect(c.sourceUrl.startsWith('https://')).toBe(true);
      }

      const bySlug = await app.inject({ method: 'GET', url: '/knowledge?sector=projecao' });
      expect(bySlug.json().data).toHaveLength(8);
      expect((bySlug.json().data as Array<{ sectorSlug: string }>).every((c) => c.sectorSlug === 'projecao')).toBe(true);

      const byId = await app.inject({ method: 'GET', url: '/knowledge?sector=' + SEED_IDS.sectors.redes });
      expect(byId.json().data).toHaveLength(7);

      const search = await app.inject({ method: 'GET', url: '/knowledge?q=' + encodeURIComponent('microfone sem fio cortando') });
      expect(search.statusCode).toBe(200);
      expect(search.json().data.length).toBeGreaterThan(0);
      expect(search.json().data[0].slug).toBe('microfone-sem-fio-falhando-antenas-receptor');

      const none = await app.inject({ method: 'GET', url: '/knowledge?q=xyzzyqwk' });
      expect(none.json().data).toHaveLength(0);
      expect(CURATED_WEB_KNOWLEDGE).toHaveLength(46);
    });

    it('POST /ai/suggest e /ai/match-problems enviam soluções confirmadas da base curada ao Gemini', async () => {
      const prevKey = env.GEMINI_API_KEY;
      env.GEMINI_API_KEY = 'test-gemini-key';
      setAiFetchForTests(mockFetch);
      try {
        promptsSent.length = 0;
        const res = await app.inject({
          method: 'POST',
          url: '/ai/suggest',
          headers: { authorization: 'Bearer ' + tokenChurchA },
          payload: {
            churchId: churchAId,
            sectorId: SEED_IDS.sectors.sonorizacao,
            description: 'microfone sem fio falhando e cortando em alguns pontos do palco',
          },
        });
        expect(res.statusCode).toBe(200);
        expect(promptsSent).toHaveLength(1);
        expect(promptsSent[0]!).toContain('BASE DE CONHECIMENTO CURADA');
        expect(promptsSent[0]!).toContain('Microfone sem fio falhando ou cortando');

        promptsSent.length = 0;
        const match = await app.inject({
          method: 'POST',
          url: '/ai/match-problems',
          headers: { authorization: 'Bearer ' + tokenChurchA },
          payload: {
            churchId: churchAId,
            sectorId: SEED_IDS.sectors.sonorizacao,
            description: 'microfone sem fio falhando e cortando em alguns pontos do palco',
          },
        });
        expect(match.statusCode).toBe(200);
        expect(promptsSent).toHaveLength(1);
        expect(promptsSent[0]!).toContain('BASE DE CONHECIMENTO CURADA');
        expect(promptsSent[0]!).toContain('Solução confirmada');
      } finally {
        env.GEMINI_API_KEY = prevKey;
      }
    });
  });

});
