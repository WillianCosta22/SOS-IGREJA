import type { ChurchRole } from '@sos-igreja/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Database } from '../db/client.js';
import { churchMemberships } from '../db/schema.js';

export interface JwtUserPayload {
  sub: string;
  email: string;
  name: string;
  isPlatformAdmin: boolean;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<JwtUserPayload> {
  try {
    await request.jwtVerify();
  } catch {
    reply.code(401).send({
      error: { code: 'UNAUTHORIZED', message: 'Sessão inválida ou expirada. Faça login novamente.' },
    });
    throw new AppError(401, 'UNAUTHORIZED', 'Sessão inválida ou expirada.');
  }
  return request.user as JwtUserPayload;
}

export async function requireChurchAccess(
  db: import('../db/client.js').Database,
  user: JwtUserPayload,
  churchId: string,
  allowedRoles?: ChurchRole[],
): Promise<{ role: ChurchRole | 'platform_admin' }> {
  const rows = await db
    .select({ role: churchMemberships.role, isActive: churchMemberships.isActive })
    .from(churchMemberships)
    .where(
      and(
        eq(churchMemberships.churchId, churchId),
        eq(churchMemberships.userId, user.sub),
        eq(churchMemberships.isActive, true),
      ),
    );

  const membership = rows[0];
  if (membership) {
    const role = membership.role as ChurchRole;
    if (allowedRoles && !allowedRoles.includes(role) && !user.isPlatformAdmin) {
      throw new AppError(
        403,
        'FORBIDDEN_ROLE',
        'Você não possui permissão suficiente nesta igreja para realizar esta ação.',
      );
    }
    return { role };
  }

  if (user.isPlatformAdmin) {
    return { role: 'platform_admin' };
  }

  throw new AppError(
    403,
    'FORBIDDEN_CHURCH',
    'Acesso negado: você não pertence à igreja informada.',
  );
}

export function requirePlatformAdmin(user: JwtUserPayload): void {
  if (!user.isPlatformAdmin) {
    throw new AppError(
      403,
      'FORBIDDEN_ADMIN',
      'Acesso restrito a administradores da plataforma.',
    );
  }
}

export async function listUserChurchIds(
  db: import('../db/client.js').Database,
  userId: string,
): Promise<Array<{ churchId: string; role: ChurchRole }>> {
  const rows = await db
    .select({ churchId: churchMemberships.churchId, role: churchMemberships.role })
    .from(churchMemberships)
    .where(and(eq(churchMemberships.userId, userId), eq(churchMemberships.isActive, true)));
  return rows.map((r) => ({ churchId: r.churchId, role: r.role as ChurchRole }));
}
