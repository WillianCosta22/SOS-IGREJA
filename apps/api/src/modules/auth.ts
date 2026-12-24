import crypto from 'node:crypto';
import {
  forgotPasswordSchema,
  loginSchema,
  migrateLocalDataSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  updateAvatarSchema,
  updateProfileSchema,
} from '@sos-igreja/shared';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Env } from '../config/env.js';
import type { DatabaseConnection } from '../db/client.js';
import {
  auditLogs,
  authEmailTokens,
  churches,
  churchMemberships,
  diagnosticAnswers,
  diagnosticSessions,
  occurrenceEvents,
  occurrences,
  refreshTokens,
  syncOperations,
  users,
} from '../db/schema.js';
import { AppError, requireAuth, requireChurchAccess } from '../utils/authz.js';
import { generateOpaqueToken, hashPassword, sha256Hex, slugify, verifyPassword } from '../utils/security.js';
import {
  buildAuthEmail,
  captureEmailForTests,
  sendEmail,
  type EmailPurpose,
} from '../services/mailer.js';

const EMAIL_CODE_TTL_MINUTES = 30;
const EMAIL_CODE_MAX_ATTEMPTS = 5;
const EMAIL_RESEND_COOLDOWN_SECONDS = 60;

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

  type EmailTokenUser = { id: string; email: string; name: string };

  function hashEmailCode(userId: string, purpose: EmailPurpose, code: string): string {
    return crypto
      .createHmac('sha256', env.JWT_SECRET)
      .update(`${purpose}:${userId}:${code}`)
      .digest('hex');
  }

  function generateNumericCode(): string {
    return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  }

  async function invalidateUnusedCodes(userId: string, purpose: EmailPurpose) {
    await db
      .update(authEmailTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(authEmailTokens.userId, userId),
          eq(authEmailTokens.purpose, purpose),
          isNull(authEmailTokens.usedAt),
        ),
      );
  }

  /** Segundos restantes do intervalo mínimo entre envios (0 = pode enviar). */
  async function resendCooldownRemaining(userId: string, purpose: EmailPurpose): Promise<number> {
    const rows = await db
      .select({ createdAt: authEmailTokens.createdAt })
      .from(authEmailTokens)
      .where(and(eq(authEmailTokens.userId, userId), eq(authEmailTokens.purpose, purpose)))
      .orderBy(desc(authEmailTokens.createdAt))
      .limit(1);
    const last = rows[0]?.createdAt;
    if (!last) return 0;
    const elapsed = (Date.now() - last.getTime()) / 1000;
    return elapsed >= EMAIL_RESEND_COOLDOWN_SECONDS
      ? 0
      : Math.ceil(EMAIL_RESEND_COOLDOWN_SECONDS - elapsed);
  }

  /** Gera um novo código de 6 dígitos, invalida os anteriores e envia o e-mail. */
  async function issueAndSendEmailCode(
    user: EmailTokenUser,
    purpose: EmailPurpose,
    log: FastifyInstance['log'],
  ): Promise<boolean> {
    const code = generateNumericCode();
    await invalidateUnusedCodes(user.id, purpose);
    await db.insert(authEmailTokens).values({
      userId: user.id,
      purpose,
      tokenHash: hashEmailCode(user.id, purpose, code),
      expiresAt: new Date(Date.now() + EMAIL_CODE_TTL_MINUTES * 60 * 1000),
    });
    const message = buildAuthEmail({
      purpose,
      name: user.name,
      email: user.email,
      code,
      appPublicUrl: env.APP_PUBLIC_URL,
      minutes: EMAIL_CODE_TTL_MINUTES,
    });
    captureEmailForTests(env, user.email, purpose, code, message.subject);
    const result = await sendEmail(env, message, log);
    return result.delivered;
  }

  type CodeCheckResult =
    | { ok: true; tokenId: string }
    | { ok: false; reason: 'invalid' | 'too_many_attempts' };

  async function checkEmailCode(
    userId: string,
    purpose: EmailPurpose,
    code: string,
  ): Promise<CodeCheckResult> {
    const rows = await db
      .select()
      .from(authEmailTokens)
      .where(
        and(
          eq(authEmailTokens.userId, userId),
          eq(authEmailTokens.purpose, purpose),
          isNull(authEmailTokens.usedAt),
        ),
      )
      .orderBy(desc(authEmailTokens.createdAt))
      .limit(1);
    const token = rows[0];
    if (!token || token.expiresAt.getTime() <= Date.now()) {
      return { ok: false, reason: 'invalid' };
    }
    if (token.attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      await db
        .update(authEmailTokens)
        .set({ usedAt: new Date() })
        .where(eq(authEmailTokens.id, token.id));
      return { ok: false, reason: 'too_many_attempts' };
    }
    const expected = Buffer.from(token.tokenHash, 'hex');
    const actual = Buffer.from(hashEmailCode(userId, purpose, code), 'hex');
    const matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    if (!matches) {
      const attempts = token.attempts + 1;
      const exhausted = attempts >= EMAIL_CODE_MAX_ATTEMPTS;
      await db
        .update(authEmailTokens)
        .set({ attempts, ...(exhausted ? { usedAt: new Date() } : {}) })
        .where(eq(authEmailTokens.id, token.id));
      return { ok: false, reason: exhausted ? 'too_many_attempts' : 'invalid' };
    }
    return { ok: true, tokenId: token.id };
  }

  function codeError(result: { reason: 'invalid' | 'too_many_attempts' }, kind: EmailPurpose) {
    if (result.reason === 'too_many_attempts') {
      return new AppError(
        400,
        'TOO_MANY_ATTEMPTS',
        'Muitas tentativas incorretas. Solicite um novo código.',
      );
    }
    return new AppError(
      400,
      kind === 'verify_email' ? 'INVALID_VERIFICATION_CODE' : 'INVALID_RESET_CODE',
      'Código inválido ou expirado. Confira o código ou solicite um novo.',
    );
  }

  app.post('/auth/register', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Criar nova conta e opcionalmente igreja inicial' },
  }, async (request, reply) => {
    const input = registerSchema.parse(request.body);
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.email, input.email));
    const existing = existingRows[0];
    if (existing && (existing.emailVerifiedAt || existing.deletedAt)) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Este e-mail já está cadastrado.');
    }

    const passwordHash = await hashPassword(input.password);
    let user: EmailTokenUser;

    if (existing) {
      // Conta criada antes, mas nunca confirmada: atualiza os dados e reenvia o código.
      const updated = await db
        .update(users)
        .set({
          name: input.name,
          passwordHash,
          ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning({ id: users.id, name: users.name, email: users.email });
      user = updated[0]!;
    } else {
      const createdUsers = await db
        .insert(users)
        .values({
          name: input.name,
          email: input.email,
          passwordHash,
          avatarUrl: input.avatarUrl ?? null,
          isPlatformAdmin: false,
          emailVerifiedAt: null,
        })
        .returning({ id: users.id, name: users.name, email: users.email });
      user = createdUsers[0]!;
    }

    if (input.churchName) {
      const owned = await getUserChurches(user.id);
      if (owned.length === 0) {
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
    }

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: existing ? 'user.registration_restarted' : 'user.registered',
      entityType: 'user',
      entityId: user.id,
      metadata: { hasChurch: Boolean(input.churchName) },
    });

    // Respeita o intervalo mínimo entre envios para a mesma conta.
    const cooldown = existing ? await resendCooldownRemaining(user.id, 'verify_email') : 0;
    let emailDelivered = false;
    if (cooldown === 0) {
      emailDelivered = await issueAndSendEmailCode(user, 'verify_email', request.log);
    }

    reply.code(201).send({
      requiresEmailVerification: true,
      email: user.email,
      emailDelivered,
      message: emailDelivered
        ? 'Conta criada! Enviamos um código de 6 dígitos para o seu e-mail. Confirme para ativar sua conta.'
        : 'Conta criada! Confirme seu e-mail com o código de 6 dígitos. Se o e-mail não chegar, toque em "Reenviar código".',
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

    if (!user.emailVerifiedAt) {
      throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Confirme seu e-mail para continuar.', {
        email: user.email,
      });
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
    if (!user.emailVerifiedAt) {
      throw new AppError(401, 'INVALID_REFRESH', 'Sessão expirada. Faça login novamente.');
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

  app.post('/auth/verify-email', {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Confirmar e-mail com código de 6 dígitos' },
  }, async (request) => {
    const input = verifyEmailSchema.parse(request.body);
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, input.email), isNull(users.deletedAt)));
    const user = rows[0];
    if (!user) {
      throw new AppError(400, 'INVALID_VERIFICATION_CODE', 'Código inválido ou expirado. Confira o código ou solicite um novo.');
    }

    if (user.emailVerifiedAt) {
      throw new AppError(409, 'EMAIL_ALREADY_VERIFIED', 'Este e-mail já foi confirmado. Entre com seu e-mail e senha.');
    }

    const check = await checkEmailCode(user.id, 'verify_email', input.code);
    if (!check.ok) throw codeError(check, 'verify_email');

    const now = new Date();
    await db
      .update(users)
      .set({ emailVerifiedAt: now, updatedAt: now })
      .where(eq(users.id, user.id));
    await db
      .update(authEmailTokens)
      .set({ usedAt: now })
      .where(eq(authEmailTokens.id, check.tokenId));

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: 'user.email_verified',
      entityType: 'user',
      entityId: user.id,
      metadata: {},
    });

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

  app.post('/auth/resend-verification', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Reenviar código de confirmação de e-mail' },
  }, async (request) => {
    const { email } = resendVerificationSchema.parse(request.body);
    const generic = {
      ok: true,
      message: 'Se houver uma conta pendente de confirmação com este e-mail, enviamos um novo código.',
    };
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)));
    const user = rows[0];
    if (!user || user.emailVerifiedAt) return generic;

    const cooldown = await resendCooldownRemaining(user.id, 'verify_email');
    if (cooldown > 0) {
      throw new AppError(
        429,
        'RESEND_COOLDOWN',
        `Aguarde ${cooldown} segundo${cooldown === 1 ? '' : 's'} para pedir um novo código.`,
        { retryAfterSeconds: cooldown },
      );
    }

    const emailDelivered = await issueAndSendEmailCode(user, 'verify_email', request.log);
    return { ...generic, emailDelivered };
  });

  app.post('/auth/forgot-password', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Solicitar código de recuperação de senha' },
  }, async (request) => {
    const { email } = forgotPasswordSchema.parse(request.body);
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)));
    const user = rows[0];

    if (user) {
      const cooldown = await resendCooldownRemaining(user.id, 'reset_password');
      if (cooldown === 0) {
        await issueAndSendEmailCode(user, 'reset_password', request.log);
      }
    }

    return {
      ok: true,
      message: 'Se o e-mail estiver cadastrado, enviamos um código de recuperação.',
    };
  });

  app.post('/auth/reset-password', {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: { tags: ['Autenticação'], summary: 'Redefinir senha com código de 6 dígitos' },
  }, async (request) => {
    const { email, code, newPassword } = resetPasswordSchema.parse(request.body);
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)));
    const user = rows[0];
    if (!user) {
      throw new AppError(400, 'INVALID_RESET_CODE', 'Código inválido ou expirado. Confira o código ou solicite um novo.');
    }

    const check = await checkEmailCode(user.id, 'reset_password', code);
    if (!check.ok) throw codeError(check, 'reset_password');

    const now = new Date();
    const newHash = await hashPassword(newPassword);
    await db
      .update(users)
      .set({
        passwordHash: newHash,
        // Quem provou acesso à caixa de e-mail também confirma o e-mail.
        emailVerifiedAt: user.emailVerifiedAt ?? now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));
    await db
      .update(authEmailTokens)
      .set({ usedAt: now })
      .where(eq(authEmailTokens.id, check.tokenId));
    await invalidateUnusedCodes(user.id, 'reset_password');
    // Revoga todas as sessões existentes após troca de senha
    await db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokens.userId, user.id), isNull(refreshTokens.revokedAt)));

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: 'user.password_reset',
      entityType: 'user',
      entityId: user.id,
      metadata: {},
    });

    return { ok: true, message: 'Senha redefinida com sucesso. Agora você pode entrar com a nova senha.' };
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
