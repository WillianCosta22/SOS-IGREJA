import crypto from 'node:crypto';
import {
  forgotPasswordSchema,
  loginSchema,
  migrateLocalDataSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  updateAvatarSchema,
  updateProfileSchema,
} from '@sos-igreja/shared';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Env } from '../config/env.js';
import type { DatabaseConnection } from '../db/client.js';
import {
  auditLogs,
  churches,
  churchMemberships,
  diagnosticAnswers,
  diagnosticSessions,
  occurrenceEvents,
  occurrences,
  passwordResetTokens,
  refreshTokens,
  syncOperations,
  users,
} from '../db/schema.js';
import { AppError, requireAuth, requireChurchAccess } from '../utils/authz.js';
import { generateOpaqueToken, hashPassword, sha256Hex, slugify, verifyPassword } from '../utils/security.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  conn: DatabaseConnection,
  env: Env,
): void {
  const { db } = conn;

  async function issueSessionTokens(
    user: { id: string; email: string; name: string; isPlatformAdmin: boolean },
    userAgent?: string,
  ) {
    const accessToken = app.jwt.sign(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
        isPlatformAdmin: user.isPlatformAdmin,
      },
      { expiresIn: env.JWT_EXPIRES_IN },
    );

    const rawRefresh = generateOpaqueToken(48);
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_EXPIRES_DAYS * 86400 * 1000);
    await db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: sha256Hex(rawRefresh),
      userAgent: userAgent?.slice(0, 250) ?? null,
      expiresAt,
    });

    return { accessToken, refreshToken: rawRefresh, expiresAt: expiresAt.toISOString() };
  }

  async function getUserChurches(userId: string) {
    const rows = await db
      .select({
        id: churches.id,
        name: churches.name,
        slug: churches.slug,
        city: churches.city,
        state: churches.state,
        logoUrl: churches.logoUrl,
        role: churchMemberships.role,
      })
      .from(churchMemberships)
      .innerJoin(churches, eq(churches.id, churchMemberships.churchId))
      .where(
        and(
          eq(churchMemberships.userId, userId),
          eq(churchMemberships.isActive, true),
          isNull(churches.deletedAt),
        ),
      );
    return rows;
  }

  app.post('/auth/register', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Criar nova conta e opcionalmente igreja inicial' },
  }, async (request, reply) => {
    const input = registerSchema.parse(request.body);
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email));
    if (existing.length > 0) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Este e-mail já está cadastrado.');
    }

    const passwordHash = await hashPassword(input.password);
    const createdUsers = await db
      .insert(users)
      .values({
        name: input.name,
        email: input.email,
        passwordHash,
        avatarUrl: input.avatarUrl ?? null,
        isPlatformAdmin: false,
      })
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        isPlatformAdmin: users.isPlatformAdmin,
      });

    const user = createdUsers[0]!;

    if (input.churchName) {
      const baseSlug = slugify(input.churchName) || 'igreja';
      const uniqueSlug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
      const insertedChurch = await db
        .insert(churches)
        .values({
          name: input.churchName,
          slug: uniqueSlug,
          city: input.churchCity ?? null,
          state: input.churchState?.toUpperCase() ?? null,
          logoUrl: input.churchLogoUrl ?? null,
        })
        .returning({ id: churches.id });
      const churchId = insertedChurch[0]!.id;
      await db.insert(churchMemberships).values({
        churchId,
        userId: user.id,
        role: 'owner',
        isActive: true,
      });
    }

    const tokens = await issueSessionTokens(user, request.headers['user-agent']);
    const userChurches = await getUserChurches(user.id);

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: 'user.registered',
      entityType: 'user',
      entityId: user.id,
      metadata: { hasChurch: Boolean(input.churchName) },
    });

    reply.code(201).send({
      user,
      churches: userChurches,
      ...tokens,
    });
  });

  app.post('/auth/login', {
    config: { rateLimit: { max: 25, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Entrar com e-mail e senha' },
  }, async (request) => {
    const input = loginSchema.parse(request.body);
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, input.email), isNull(users.deletedAt)));
    const user = rows[0];
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }

    const ok = await verifyPassword(input.password, user.passwordHash);
    if (!ok) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      isPlatformAdmin: user.isPlatformAdmin,
    };
    const tokens = await issueSessionTokens(safeUser, request.headers['user-agent']);
    const userChurches = await getUserChurches(user.id);

    return {
      user: safeUser,
      churches: userChurches,
      ...tokens,
    };
  });

  app.post('/auth/refresh', {
    schema: { tags: ['Autenticação'], summary: 'Renovar token de acesso usando refresh token' },
  }, async (request) => {
    const { refreshToken } = refreshSchema.parse(request.body);
    const tokenHash = sha256Hex(refreshToken);

    const rows = await db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date()),
        ),
      );
    const stored = rows[0];
    if (!stored) {
      throw new AppError(401, 'INVALID_REFRESH', 'Sessão expirada. Faça login novamente.');
    }

    // Rotate refresh token
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, stored.id));

    const userRows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, stored.userId), isNull(users.deletedAt)));
    const user = userRows[0];
    if (!user) {
      throw new AppError(401, 'INVALID_REFRESH', 'Usuário não encontrado.');
    }

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      isPlatformAdmin: user.isPlatformAdmin,
    };
    const tokens = await issueSessionTokens(safeUser, request.headers['user-agent']);
    const userChurches = await getUserChurches(user.id);

    return { user: safeUser, churches: userChurches, ...tokens };
  });

  app.post('/auth/logout', {
    schema: { tags: ['Autenticação'], summary: 'Encerrar sessão e revogar refresh token' },
  }, async (request) => {
    const parsed = refreshSchema.safeParse(request.body);
    if (parsed.success) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.tokenHash, sha256Hex(parsed.data.refreshToken)));
    }
    return { ok: true };
  });

  app.post('/auth/forgot-password', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Solicitar recuperação de senha' },
  }, async (request) => {
    const { email } = forgotPasswordSchema.parse(request.body);
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)));

    let devResetToken: string | undefined;
    if (rows[0]) {
      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await db.insert(passwordResetTokens).values({
        userId: rows[0].id,
        tokenHash: sha256Hex(rawToken),
        expiresAt,
      });
      if (env.NODE_ENV !== 'production') {
        devResetToken = rawToken;
      }
      // Em produção, envie o link por provedor de e-mail transacional configurado via ambiente.
    }

    return {
      ok: true,
      message:
        'Se este e-mail estiver cadastrado, enviaremos instruções para redefinir sua senha.',
      ...(devResetToken ? { devResetToken } : {}),
    };
  });

  app.post('/auth/reset-password', {
    schema: { tags: ['Autenticação'], summary: 'Redefinir senha com token válido' },
  }, async (request) => {
    const { token, newPassword } = resetPasswordSchema.parse(request.body);
    const hash = sha256Hex(token);
    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, hash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      );
    const reset = rows[0];
    if (!reset) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'Link de recuperação inválido ou expirado.');
    }

    const newHash = await hashPassword(newPassword);
    await db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(users.id, reset.userId));
    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, reset.id));
    // Revoke active refresh tokens on password change
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, reset.userId), isNull(refreshTokens.revokedAt)));

    return { ok: true };
  });

  app.get('/users/me', {
    schema: { tags: ['Usuários'], summary: 'Consultar dados do usuário autenticado e suas igrejas' },
  }, async (request, reply) => {
    const jwtUser = await requireAuth(request, reply);
    const rows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        isPlatformAdmin: users.isPlatformAdmin,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.id, jwtUser.sub), isNull(users.deletedAt)));
    const user = rows[0];
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    const userChurches = await getUserChurches(user.id);
    return {
      user: { ...user, createdAt: user.createdAt.toISOString() },
      churches: userChurches,
    };
  });

  app.patch('/users/me', {
    schema: { tags: ['Usuários'], summary: 'Atualizar perfil e foto do usuário autenticado' },
  }, async (request, reply) => {
    const jwtUser = await requireAuth(request, reply);
    const input = updateProfileSchema.parse(request.body);
    const updated = await db
      .update(users)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, jwtUser.sub))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        isPlatformAdmin: users.isPlatformAdmin,
      });
    if (!updated[0]) throw new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    return { user: updated[0] };
  });

  app.patch('/users/me/avatar', {
    schema: { tags: ['Usuários'], summary: 'Atualizar ou remover foto de perfil do usuário autenticado' },
  }, async (request, reply) => {
    const jwtUser = await requireAuth(request, reply);
    const input = updateAvatarSchema.parse(request.body);
    const updated = await db
      .update(users)
      .set({ avatarUrl: input.avatarUrl, updatedAt: new Date() })
      .where(eq(users.id, jwtUser.sub))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        isPlatformAdmin: users.isPlatformAdmin,
      });
    if (!updated[0]) throw new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    return { user: updated[0] };
  });

  app.post('/auth/migrate-local', {
    schema: {
      tags: ['Autenticação'],
      summary: 'Migrar registros locais do acesso simplificado para uma igreja autorizada',
    },
  }, async (request, reply) => {
    const jwtUser = await requireAuth(request, reply);
    const input = migrateLocalDataSchema.parse(request.body);
    await requireChurchAccess(db, jwtUser, input.churchId);

    let importedOccurrences = 0;
    let importedSessions = 0;
    let importedAnswers = 0;
    let importedEvents = 0;

    for (const rawOcc of input.occurrences) {
      const id = String(rawOcc.id ?? '');
      if (!id) continue;
      const idemKey = `migrate:occurrence:${id}`;
      const existingOp = await db
        .select({ id: syncOperations.id })
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.churchId, input.churchId),
            eq(syncOperations.idempotencyKey, idemKey),
          ),
        );
      if (existingOp.length > 0) continue;

      const seq = await conn.nextServerSeq();
      await db
        .insert(occurrences)
        .values({
          id,
          churchId: input.churchId,
          sectorId: String(rawOcc.sectorId),
          problemId: rawOcc.problemId ? String(rawOcc.problemId) : null,
          customProblemTitle: rawOcc.customProblemTitle ? String(rawOcc.customProblemTitle) : null,
          equipmentId: rawOcc.equipmentId ? String(rawOcc.equipmentId) : null,
          equipmentLabel: rawOcc.equipmentLabel ? String(rawOcc.equipmentLabel) : null,
          createdByUserId: jwtUser.sub,
          sourceOccurrenceId: rawOcc.sourceOccurrenceId ? String(rawOcc.sourceOccurrenceId) : null,
          originMode: 'local',
          description: String(rawOcc.description ?? ''),
          status: String(rawOcc.status ?? 'em_andamento'),
          resolutionSummary: rawOcc.resolutionSummary ? String(rawOcc.resolutionSummary) : null,
          occurredAt: rawOcc.occurredAt ? new Date(String(rawOcc.occurredAt)) : new Date(),
          version: 1,
          serverSeq: seq,
        })
        .onConflictDoNothing({ target: occurrences.id });

      await db.insert(syncOperations).values({
        churchId: input.churchId,
        userId: jwtUser.sub,
        idempotencyKey: idemKey,
        entityType: 'occurrence',
        entityId: id,
        operation: 'create',
        payload: { source: 'local_migration' },
        status: 'applied',
      });
      importedOccurrences += 1;
    }

    for (const rawSess of input.diagnosticSessions) {
      const id = String(rawSess.id ?? '');
      if (!id) continue;
      const idemKey = `migrate:session:${id}`;
      const existingOp = await db
        .select({ id: syncOperations.id })
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.churchId, input.churchId),
            eq(syncOperations.idempotencyKey, idemKey),
          ),
        );
      if (existingOp.length > 0) continue;

      const seq = await conn.nextServerSeq();
      await db
        .insert(diagnosticSessions)
        .values({
          id,
          churchId: input.churchId,
          occurrenceId: String(rawSess.occurrenceId),
          procedureId: String(rawSess.procedureId),
          procedureVersionId: String(rawSess.procedureVersionId),
          startedByUserId: jwtUser.sub,
          status: String(rawSess.status ?? 'em_andamento'),
          currentStepKey: String(rawSess.currentStepKey ?? ''),
          result: rawSess.result ? String(rawSess.result) : null,
          resultNotes: rawSess.resultNotes ? String(rawSess.resultNotes) : null,
          startedAt: rawSess.startedAt ? new Date(String(rawSess.startedAt)) : new Date(),
          completedAt: rawSess.completedAt ? new Date(String(rawSess.completedAt)) : null,
          version: 1,
          serverSeq: seq,
        })
        .onConflictDoNothing({ target: diagnosticSessions.id });

      await db.insert(syncOperations).values({
        churchId: input.churchId,
        userId: jwtUser.sub,
        idempotencyKey: idemKey,
        entityType: 'diagnostic_session',
        entityId: id,
        operation: 'create',
        payload: { source: 'local_migration' },
        status: 'applied',
      });
      importedSessions += 1;
    }

    for (const rawAns of input.diagnosticAnswers) {
      const id = String(rawAns.id ?? '');
      if (!id) continue;
      const idemKey = `migrate:answer:${id}`;
      const existingOp = await db
        .select({ id: syncOperations.id })
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.churchId, input.churchId),
            eq(syncOperations.idempotencyKey, idemKey),
          ),
        );
      if (existingOp.length > 0) continue;

      const seq = await conn.nextServerSeq();
      await db
        .insert(diagnosticAnswers)
        .values({
          id,
          churchId: input.churchId,
          sessionId: String(rawAns.sessionId),
          stepKey: String(rawAns.stepKey),
          stepTitle: String(rawAns.stepTitle ?? rawAns.stepKey),
          questionText: String(rawAns.questionText ?? ''),
          optionKey: String(rawAns.optionKey),
          optionLabel: String(rawAns.optionLabel ?? rawAns.optionKey),
          isInvalidated: Boolean(rawAns.isInvalidated),
          answeredAt: rawAns.answeredAt ? new Date(String(rawAns.answeredAt)) : new Date(),
          version: 1,
          serverSeq: seq,
        })
        .onConflictDoNothing({ target: diagnosticAnswers.id });

      await db.insert(syncOperations).values({
        churchId: input.churchId,
        userId: jwtUser.sub,
        idempotencyKey: idemKey,
        entityType: 'diagnostic_answer',
        entityId: id,
        operation: 'create',
        payload: { source: 'local_migration' },
        status: 'applied',
      });
      importedAnswers += 1;
    }

    for (const rawEvt of input.occurrenceEvents) {
      const id = String(rawEvt.id ?? '');
      if (!id) continue;
      const seq = await conn.nextServerSeq();
      await db
        .insert(occurrenceEvents)
        .values({
          id,
          churchId: input.churchId,
          occurrenceId: String(rawEvt.occurrenceId),
          actorUserId: jwtUser.sub,
          eventType: String(rawEvt.eventType ?? 'local_event'),
          payload: (rawEvt.payload as Record<string, unknown>) ?? {},
          serverSeq: seq,
          createdAt: rawEvt.createdAt ? new Date(String(rawEvt.createdAt)) : new Date(),
        })
        .onConflictDoNothing({ target: occurrenceEvents.id });
      importedEvents += 1;
    }

    await db.insert(auditLogs).values({
      actorUserId: jwtUser.sub,
      churchId: input.churchId,
      action: 'local_data.migrated',
      entityType: 'church',
      entityId: input.churchId,
      metadata: { importedOccurrences, importedSessions, importedAnswers, importedEvents },
    });

    return {
      ok: true,
      imported: {
        occurrences: importedOccurrences,
        diagnosticSessions: importedSessions,
        diagnosticAnswers: importedAnswers,
        occurrenceEvents: importedEvents,
      },
    };
  });
}
