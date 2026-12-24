import crypto from 'node:crypto';
import {
  addChurchMemberSchema,
  createChurchSchema,
  updateChurchMemberSchema,
  updateChurchSchema,
} from '@sos-igreja/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { DatabaseConnection } from '../db/client.js';
import { auditLogs, churches, churchMemberships, users } from '../db/schema.js';
import { AppError, requireAuth, requireChurchAccess } from '../utils/authz.js';
import { slugify } from '../utils/security.js';

export function registerChurchRoutes(app: FastifyInstance, conn: DatabaseConnection): void {
  const { db } = conn;

  app.get('/churches', {
    schema: { tags: ['Igrejas'], summary: 'Listar igrejas às quais o usuário pertence' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const rows = await db
      .select({
        id: churches.id,
        name: churches.name,
        slug: churches.slug,
        city: churches.city,
        state: churches.state,
        role: churchMemberships.role,
        createdAt: churches.createdAt,
        updatedAt: churches.updatedAt,
      })
      .from(churchMemberships)
      .innerJoin(churches, eq(churches.id, churchMemberships.churchId))
      .where(
        and(
          eq(churchMemberships.userId, user.sub),
          eq(churchMemberships.isActive, true),
          isNull(churches.deletedAt),
        ),
      );
    return {
      data: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    };
  });

  app.post('/churches', {
    schema: { tags: ['Igrejas'], summary: 'Criar nova igreja (usuário se torna owner)' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const input = createChurchSchema.parse(request.body);
    const slug = `${slugify(input.name) || 'igreja'}-${crypto.randomBytes(3).toString('hex')}`;

    const inserted = await db
      .insert(churches)
      .values({
        name: input.name,
        slug,
        city: input.city ?? null,
        state: input.state?.toUpperCase() ?? null,
      })
      .returning();
    const church = inserted[0]!;

    await db.insert(churchMemberships).values({
      churchId: church.id,
      userId: user.sub,
      role: 'owner',
      isActive: true,
    });

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      churchId: church.id,
      action: 'church.created',
      entityType: 'church',
      entityId: church.id,
      metadata: { name: church.name },
    });

    reply.code(201).send({
      ...church,
      role: 'owner',
      createdAt: church.createdAt.toISOString(),
      updatedAt: church.updatedAt.toISOString(),
    });
  });

  app.get('/churches/:id', {
    schema: { tags: ['Igrejas'], summary: 'Consultar detalhes de uma igreja autorizada' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    const { role } = await requireChurchAccess(db, user, id);

    const rows = await db
      .select()
      .from(churches)
      .where(and(eq(churches.id, id), isNull(churches.deletedAt)));
    const church = rows[0];
    if (!church) throw new AppError(404, 'CHURCH_NOT_FOUND', 'Igreja não encontrada.');

    return {
      ...church,
      role,
      createdAt: church.createdAt.toISOString(),
      updatedAt: church.updatedAt.toISOString(),
    };
  });

  app.patch('/churches/:id', {
    schema: { tags: ['Igrejas'], summary: 'Atualizar dados da igreja (owner/admin)' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    await requireChurchAccess(db, user, id, ['owner', 'admin']);
    const input = updateChurchSchema.parse(request.body);

    const updated = await db
      .update(churches)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state?.toUpperCase() ?? null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(churches.id, id), isNull(churches.deletedAt)))
      .returning();
    if (!updated[0]) throw new AppError(404, 'CHURCH_NOT_FOUND', 'Igreja não encontrada.');
    return updated[0];
  });

  app.get('/churches/:id/members', {
    schema: { tags: ['Igrejas'], summary: 'Listar membros de uma igreja autorizada' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    await requireChurchAccess(db, user, id, ['owner', 'admin', 'leader']);

    const rows = await db
      .select({
        id: churchMemberships.id,
        userId: users.id,
        name: users.name,
        email: users.email,
        role: churchMemberships.role,
        isActive: churchMemberships.isActive,
        createdAt: churchMemberships.createdAt,
      })
      .from(churchMemberships)
      .innerJoin(users, eq(users.id, churchMemberships.userId))
      .where(eq(churchMemberships.churchId, id));

    return {
      data: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    };
  });

  app.post('/churches/:id/members', {
    schema: { tags: ['Igrejas'], summary: 'Associar usuário existente à igreja (owner/admin)' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    await requireChurchAccess(db, user, id, ['owner', 'admin']);
    const input = addChurchMemberSchema.parse(request.body);

    const targetRows = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(and(eq(users.email, input.email), isNull(users.deletedAt)));
    const target = targetRows[0];
    if (!target) {
      throw new AppError(
        404,
        'USER_NOT_FOUND',
        'Nenhum usuário cadastrado com este e-mail. Peça para a pessoa criar uma conta primeiro.',
      );
    }

    const existing = await db
      .select()
      .from(churchMemberships)
      .where(and(eq(churchMemberships.churchId, id), eq(churchMemberships.userId, target.id)));

    if (existing[0]) {
      const updated = await db
        .update(churchMemberships)
        .set({ role: input.role, isActive: true, updatedAt: new Date() })
        .where(eq(churchMemberships.id, existing[0].id))
        .returning();
      return { member: { ...updated[0], name: target.name, email: target.email } };
    }

    const inserted = await db
      .insert(churchMemberships)
      .values({ churchId: id, userId: target.id, role: input.role, isActive: true })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      churchId: id,
      action: 'church_member.added',
      entityType: 'church_membership',
      entityId: inserted[0]!.id,
      metadata: { targetUserId: target.id, role: input.role },
    });

    reply.code(201).send({ member: { ...inserted[0], name: target.name, email: target.email } });
  });

  app.patch('/churches/:id/members/:memberId', {
    schema: { tags: ['Igrejas'], summary: 'Alterar papel ou status de um membro (owner/admin)' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id, memberId } = request.params as { id: string; memberId: string };
    await requireChurchAccess(db, user, id, ['owner', 'admin']);
    const input = updateChurchMemberSchema.parse(request.body);

    const updated = await db
      .update(churchMemberships)
      .set({
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(churchMemberships.id, memberId), eq(churchMemberships.churchId, id)))
      .returning();

    if (!updated[0]) throw new AppError(404, 'MEMBER_NOT_FOUND', 'Membro não encontrado.');
    return { member: updated[0] };
  });
}
