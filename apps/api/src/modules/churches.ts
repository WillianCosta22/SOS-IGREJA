import crypto from 'node:crypto';
import {
  CHURCH_ADMIN_ROLES,
  MAX_CHURCH_ADMINS,
  addChurchMemberSchema,
  promoteChurchAdminSchema,
  churchSearchQuerySchema,
  createChurchSchema,
  createJoinRequestSchema,
  listJoinRequestsQuerySchema,
  updateChurchMemberSchema,
  updateChurchSchema,
} from '@sos-igreja/shared';
import { and, asc, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { DatabaseConnection } from '../db/client.js';
import { auditLogs, churches, churchJoinRequests, churchMemberships, users } from '../db/schema.js';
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
        logoUrl: churches.logoUrl,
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

  app.get('/churches/search', {
    schema: {
      tags: ['Igrejas'],
      summary: 'Pesquisar igrejas cadastradas na plataforma (nome, cidade, logo e vínculo atual)',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { q } = churchSearchQuerySchema.parse(request.query ?? {});
    const trimmed = q.trim();

    const baseWhere = isNull(churches.deletedAt);
    const whereClause = trimmed
      ? and(
          baseWhere,
          or(ilike(churches.name, `%${trimmed}%`), ilike(churches.city, `%${trimmed}%`)),
        )
      : baseWhere;

    const [churchRows, membershipRows, pendingRows] = await Promise.all([
      db
        .select({
          id: churches.id,
          name: churches.name,
          slug: churches.slug,
          city: churches.city,
          state: churches.state,
          logoUrl: churches.logoUrl,
        })
        .from(churches)
        .where(whereClause)
        .orderBy(asc(churches.name))
        .limit(30),
      db
        .select({
          churchId: churchMemberships.churchId,
          role: churchMemberships.role,
        })
        .from(churchMemberships)
        .where(and(eq(churchMemberships.userId, user.sub), eq(churchMemberships.isActive, true))),
      db
        .select({
          id: churchJoinRequests.id,
          churchId: churchJoinRequests.churchId,
        })
        .from(churchJoinRequests)
        .where(and(eq(churchJoinRequests.userId, user.sub), eq(churchJoinRequests.status, 'pending'))),
    ]);

    const memberMap = new Map(membershipRows.map((m) => [m.churchId, m.role]));
    const pendingMap = new Map(pendingRows.map((p) => [p.churchId, p.id]));

    return {
      data: churchRows.map((c) => {
        const memberRole = memberMap.get(c.id) ?? null;
        const pendingRequestId = pendingMap.get(c.id) ?? null;
        const relation: 'member' | 'pending' | 'none' = memberRole
          ? 'member'
          : pendingRequestId
            ? 'pending'
            : 'none';
        return {
          ...c,
          relation,
          role: memberRole,
          pendingRequestId,
        };
      }),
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
        logoUrl: input.logoUrl ?? null,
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
    schema: { tags: ['Igrejas'], summary: 'Atualizar dados e logo da igreja (owner/admin/leader)' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    await requireChurchAccess(db, user, id, ['owner', 'admin', 'leader']);
    const input = updateChurchSchema.parse(request.body);

    const updated = await db
      .update(churches)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state?.toUpperCase() ?? null } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(churches.id, id), isNull(churches.deletedAt)))
      .returning();
    const church = updated[0];
    if (!church) throw new AppError(404, 'CHURCH_NOT_FOUND', 'Igreja não encontrada.');
    return {
      ...church,
      createdAt: church.createdAt.toISOString(),
      updatedAt: church.updatedAt.toISOString(),
    };
  });

  const ADMIN_ROLE_SET = new Set<string>(CHURCH_ADMIN_ROLES);
  const ROLE_SORT_ORDER: Record<string, number> = { owner: 0, admin: 1, leader: 2, volunteer: 3 };

  app.get('/churches/:id/members', {
    schema: { tags: ['Igrejas'], summary: 'Listar membros ativos e contagem de administradores da igreja' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { id } = request.params as { id: string };
    const access = await requireChurchAccess(db, user, id);
    const canSeeEmail =
      access.role === 'platform_admin' ||
      access.role === 'owner' ||
      access.role === 'admin' ||
      access.role === 'leader';

    const rows = await db
      .select({
        id: churchMemberships.id,
        userId: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        role: churchMemberships.role,
        isActive: churchMemberships.isActive,
        createdAt: churchMemberships.createdAt,
      })
      .from(churchMemberships)
      .innerJoin(users, eq(users.id, churchMemberships.userId))
      .where(and(eq(churchMemberships.churchId, id), eq(churchMemberships.isActive, true)));

    const sorted = [...rows].sort((a, b) => {
      const ra = ROLE_SORT_ORDER[a.role] ?? 9;
      const rb = ROLE_SORT_ORDER[b.role] ?? 9;
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name, 'pt-BR');
    });

    const adminCount = sorted.filter((r) => ADMIN_ROLE_SET.has(r.role)).length;

    return {
      data: sorted.map((r) => ({
        id: r.id,
        userId: r.userId,
        name: r.name,
        ...(canSeeEmail ? { email: r.email } : {}),
        avatarUrl: r.avatarUrl,
        role: r.role,
        isActive: r.isActive,
        createdAt: r.createdAt.toISOString(),
      })),
      adminCount,
      maxAdmins: MAX_CHURCH_ADMINS,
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
      .select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl })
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
      return {
        member: { ...updated[0], name: target.name, email: target.email, avatarUrl: target.avatarUrl },
      };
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

    reply.code(201).send({
      member: { ...inserted[0], name: target.name, email: target.email, avatarUrl: target.avatarUrl },
    });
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

  app.post('/churches/:churchId/members/:userId/promote-admin', {
    schema: {
      tags: ['Igrejas'],
      summary: 'Promover membro a administrador do grupo (máximo 3; permite transferir sua própria posição)',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { churchId, userId: targetUserId } = request.params as { churchId: string; userId: string };
    await requireChurchAccess(db, user, churchId, ['owner', 'admin']);
    const input = promoteChurchAdminSchema.parse(request.body ?? {});

    const result = await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(churchMemberships)
        .where(
          and(
            eq(churchMemberships.churchId, churchId),
            eq(churchMemberships.userId, targetUserId),
            eq(churchMemberships.isActive, true),
          ),
        );
      const target = targetRows[0];
      if (!target) {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Membro ativo não encontrado neste grupo.');
      }
      if (ADMIN_ROLE_SET.has(target.role)) {
        throw new AppError(400, 'ALREADY_ADMIN', 'Este membro já é administrador do grupo.');
      }

      const activeAdmins = await tx
        .select({
          id: churchMemberships.id,
          userId: churchMemberships.userId,
          role: churchMemberships.role,
        })
        .from(churchMemberships)
        .where(
          and(
            eq(churchMemberships.churchId, churchId),
            eq(churchMemberships.isActive, true),
            inArray(churchMemberships.role, [...CHURCH_ADMIN_ROLES]),
          ),
        );
      const adminCount = activeAdmins.length;
      const now = new Date();

      if (adminCount < MAX_CHURCH_ADMINS) {
        await tx
          .update(churchMemberships)
          .set({ role: 'admin', updatedAt: now })
          .where(eq(churchMemberships.id, target.id));

        await tx.insert(auditLogs).values({
          actorUserId: user.sub,
          churchId,
          action: 'church_member.promoted_admin',
          entityType: 'church_membership',
          entityId: target.id,
          metadata: { targetUserId, newRole: 'admin' },
        });

        return {
          promoted: true,
          transferred: false,
          targetRole: 'admin' as const,
          adminCount: adminCount + 1,
          maxAdmins: MAX_CHURCH_ADMINS,
        };
      }

      if (!input.transferFromSelf) {
        throw new AppError(
          409,
          'MAX_ADMINS_REACHED',
          `Cada grupo pode ter no máximo ${MAX_CHURCH_ADMINS} administradores. Se desejar continuar, você transferirá sua posição de administrador para este membro.`,
          { adminCount, maxAdmins: MAX_CHURCH_ADMINS, canTransfer: true },
        );
      }

      const callerAdmin = activeAdmins.find((a) => a.userId === user.sub);
      if (!callerAdmin) {
        throw new AppError(
          400,
          'CANNOT_TRANSFER_WITHOUT_ADMIN_ROLE',
          'Apenas um administrador atual deste grupo pode transferir sua própria posição.',
        );
      }

      // Se quem transfere for o único 'owner', transfere o papel 'owner' para o novo admin.
      const otherOwners = activeAdmins.filter((a) => a.role === 'owner' && a.userId !== user.sub);
      const newTargetRole = callerAdmin.role === 'owner' && otherOwners.length === 0 ? 'owner' : 'admin';

      await tx
        .update(churchMemberships)
        .set({ role: 'volunteer', updatedAt: now })
        .where(eq(churchMemberships.id, callerAdmin.id));

      await tx
        .update(churchMemberships)
        .set({ role: newTargetRole, updatedAt: now })
        .where(eq(churchMemberships.id, target.id));

      await tx.insert(auditLogs).values({
        actorUserId: user.sub,
        churchId,
        action: 'church_member.transferred_admin',
        entityType: 'church_membership',
        entityId: target.id,
        metadata: {
          fromUserId: user.sub,
          toUserId: targetUserId,
          targetNewRole: newTargetRole,
          callerNewRole: 'volunteer',
        },
      });

      return {
        promoted: true,
        transferred: true,
        targetRole: newTargetRole,
        callerNewRole: 'volunteer' as const,
        adminCount,
        maxAdmins: MAX_CHURCH_ADMINS,
      };
    });

    return result;
  });

  // ---------- Join Requests (Solicitações de entrada) ----------

  app.post('/churches/:churchId/join-requests', {
    schema: { tags: ['Igrejas'], summary: 'Solicitar entrada em uma igreja' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { churchId } = request.params as { churchId: string };
    const input = createJoinRequestSchema.parse(request.body ?? {});

    const churchRows = await db
      .select({
        id: churches.id,
        name: churches.name,
        city: churches.city,
        state: churches.state,
        logoUrl: churches.logoUrl,
      })
      .from(churches)
      .where(and(eq(churches.id, churchId), isNull(churches.deletedAt)));
    const church = churchRows[0];
    if (!church) throw new AppError(404, 'CHURCH_NOT_FOUND', 'Igreja não encontrada.');

    const existingMembership = await db
      .select({ id: churchMemberships.id })
      .from(churchMemberships)
      .where(
        and(
          eq(churchMemberships.churchId, churchId),
          eq(churchMemberships.userId, user.sub),
          eq(churchMemberships.isActive, true),
        ),
      );
    if (existingMembership.length > 0) {
      throw new AppError(409, 'ALREADY_MEMBER', 'Você já faz parte desta igreja.');
    }

    const existingPending = await db
      .select({ id: churchJoinRequests.id })
      .from(churchJoinRequests)
      .where(
        and(
          eq(churchJoinRequests.churchId, churchId),
          eq(churchJoinRequests.userId, user.sub),
          eq(churchJoinRequests.status, 'pending'),
        ),
      );
    if (existingPending.length > 0) {
      throw new AppError(
        409,
        'JOIN_REQUEST_ALREADY_PENDING',
        'Você já possui uma solicitação pendente para esta igreja.',
      );
    }

    const inserted = await db
      .insert(churchJoinRequests)
      .values({
        churchId,
        userId: user.sub,
        status: 'pending',
        message: input.message ?? null,
      })
      .returning();
    const created = inserted[0]!;

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      churchId,
      action: 'church_join_request.created',
      entityType: 'church_join_request',
      entityId: created.id,
      metadata: { churchName: church.name },
    });

    reply.code(201).send({
      request: {
        ...created,
        reviewedAt: created.reviewedAt ? created.reviewedAt.toISOString() : null,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
      church,
    });
  });

  app.get('/users/me/join-requests', {
    schema: { tags: ['Usuários'], summary: 'Listar solicitações de entrada enviadas pelo usuário' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const rows = await db
      .select({
        id: churchJoinRequests.id,
        churchId: churchJoinRequests.churchId,
        status: churchJoinRequests.status,
        message: churchJoinRequests.message,
        reviewedAt: churchJoinRequests.reviewedAt,
        createdAt: churchJoinRequests.createdAt,
        updatedAt: churchJoinRequests.updatedAt,
        churchName: churches.name,
        churchCity: churches.city,
        churchState: churches.state,
        churchLogoUrl: churches.logoUrl,
      })
      .from(churchJoinRequests)
      .innerJoin(churches, eq(churches.id, churchJoinRequests.churchId))
      .where(and(eq(churchJoinRequests.userId, user.sub), isNull(churches.deletedAt)))
      .orderBy(desc(churchJoinRequests.createdAt));

    return {
      data: rows.map((r) => ({
        id: r.id,
        churchId: r.churchId,
        status: r.status,
        message: r.message,
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        church: {
          id: r.churchId,
          name: r.churchName,
          city: r.churchCity,
          state: r.churchState,
          logoUrl: r.churchLogoUrl,
        },
      })),
    };
  });

  app.delete('/churches/:churchId/join-requests/me', {
    schema: { tags: ['Igrejas'], summary: 'Cancelar própria solicitação pendente de entrada' },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { churchId } = request.params as { churchId: string };

    const deleted = await db
      .delete(churchJoinRequests)
      .where(
        and(
          eq(churchJoinRequests.churchId, churchId),
          eq(churchJoinRequests.userId, user.sub),
          eq(churchJoinRequests.status, 'pending'),
        ),
      )
      .returning({ id: churchJoinRequests.id });

    if (!deleted[0]) {
      throw new AppError(
        404,
        'JOIN_REQUEST_NOT_FOUND',
        'Nenhuma solicitação pendente encontrada para esta igreja.',
      );
    }

    return { ok: true };
  });

  app.get('/churches/:churchId/join-requests', {
    schema: {
      tags: ['Igrejas'],
      summary: 'Listar solicitações de entrada de uma igreja (owner/admin/leader)',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { churchId } = request.params as { churchId: string };
    await requireChurchAccess(db, user, churchId, ['owner', 'admin', 'leader']);

    const { status } = listJoinRequestsQuerySchema.parse(request.query ?? {});
    const whereClause =
      status && status !== 'all'
        ? and(eq(churchJoinRequests.churchId, churchId), eq(churchJoinRequests.status, status))
        : eq(churchJoinRequests.churchId, churchId);

    const rows = await db
      .select({
        id: churchJoinRequests.id,
        churchId: churchJoinRequests.churchId,
        userId: churchJoinRequests.userId,
        status: churchJoinRequests.status,
        message: churchJoinRequests.message,
        reviewedBy: churchJoinRequests.reviewedBy,
        reviewedAt: churchJoinRequests.reviewedAt,
        createdAt: churchJoinRequests.createdAt,
        updatedAt: churchJoinRequests.updatedAt,
        userName: users.name,
        userEmail: users.email,
        userAvatarUrl: users.avatarUrl,
      })
      .from(churchJoinRequests)
      .innerJoin(users, eq(users.id, churchJoinRequests.userId))
      .where(whereClause)
      .orderBy(desc(churchJoinRequests.createdAt));

    const sorted = [...rows].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    return {
      data: sorted.map((r) => ({
        id: r.id,
        churchId: r.churchId,
        userId: r.userId,
        status: r.status,
        message: r.message,
        reviewedBy: r.reviewedBy,
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        user: {
          id: r.userId,
          name: r.userName,
          email: r.userEmail,
          avatarUrl: r.userAvatarUrl,
        },
      })),
    };
  });

  app.post('/churches/:churchId/join-requests/:requestId/approve', {
    schema: {
      tags: ['Igrejas'],
      summary: 'Aprovar solicitação de entrada e adicionar membro à igreja (owner/admin/leader)',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { churchId, requestId } = request.params as { churchId: string; requestId: string };
    await requireChurchAccess(db, user, churchId, ['owner', 'admin', 'leader']);

    const reqRows = await db
      .select()
      .from(churchJoinRequests)
      .where(and(eq(churchJoinRequests.id, requestId), eq(churchJoinRequests.churchId, churchId)));
    const joinReq = reqRows[0];
    if (!joinReq) {
      throw new AppError(404, 'JOIN_REQUEST_NOT_FOUND', 'Solicitação de entrada não encontrada.');
    }
    if (joinReq.status !== 'pending') {
      throw new AppError(
        409,
        'JOIN_REQUEST_NOT_PENDING',
        'Esta solicitação já foi analisada anteriormente.',
      );
    }

    const now = new Date();
    const updatedReqRows = await db
      .update(churchJoinRequests)
      .set({
        status: 'approved',
        reviewedBy: user.sub,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(churchJoinRequests.id, requestId))
      .returning();
    const updatedReq = updatedReqRows[0]!;

    const existingMembership = await db
      .select()
      .from(churchMemberships)
      .where(
        and(eq(churchMemberships.churchId, churchId), eq(churchMemberships.userId, joinReq.userId)),
      );

    let membership;
    if (existingMembership[0]) {
      const reactivated = await db
        .update(churchMemberships)
        .set({ isActive: true, updatedAt: now })
        .where(eq(churchMemberships.id, existingMembership[0].id))
        .returning();
      membership = reactivated[0]!;
    } else {
      const inserted = await db
        .insert(churchMemberships)
        .values({
          churchId,
          userId: joinReq.userId,
          role: 'volunteer',
          isActive: true,
        })
        .returning();
      membership = inserted[0]!;
    }

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      churchId,
      action: 'church_join_request.approved',
      entityType: 'church_join_request',
      entityId: requestId,
      metadata: { targetUserId: joinReq.userId, membershipId: membership.id },
    });

    return {
      request: {
        ...updatedReq,
        reviewedAt: updatedReq.reviewedAt ? updatedReq.reviewedAt.toISOString() : null,
        createdAt: updatedReq.createdAt.toISOString(),
        updatedAt: updatedReq.updatedAt.toISOString(),
      },
      membership: {
        ...membership,
        createdAt: membership.createdAt.toISOString(),
        updatedAt: membership.updatedAt.toISOString(),
      },
    };
  });

  app.post('/churches/:churchId/join-requests/:requestId/reject', {
    schema: {
      tags: ['Igrejas'],
      summary: 'Recusar solicitação de entrada na igreja (owner/admin/leader)',
    },
  }, async (request, reply) => {
    const user = await requireAuth(request, reply);
    const { churchId, requestId } = request.params as { churchId: string; requestId: string };
    await requireChurchAccess(db, user, churchId, ['owner', 'admin', 'leader']);

    const reqRows = await db
      .select()
      .from(churchJoinRequests)
      .where(and(eq(churchJoinRequests.id, requestId), eq(churchJoinRequests.churchId, churchId)));
    const joinReq = reqRows[0];
    if (!joinReq) {
      throw new AppError(404, 'JOIN_REQUEST_NOT_FOUND', 'Solicitação de entrada não encontrada.');
    }
    if (joinReq.status !== 'pending') {
      throw new AppError(
        409,
        'JOIN_REQUEST_NOT_PENDING',
        'Esta solicitação já foi analisada anteriormente.',
      );
    }

    const now = new Date();
    const updatedReqRows = await db
      .update(churchJoinRequests)
      .set({
        status: 'rejected',
        reviewedBy: user.sub,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(churchJoinRequests.id, requestId))
      .returning();
    const updatedReq = updatedReqRows[0]!;

    await db.insert(auditLogs).values({
      actorUserId: user.sub,
      churchId,
      action: 'church_join_request.rejected',
      entityType: 'church_join_request',
      entityId: requestId,
      metadata: { targetUserId: joinReq.userId },
    });

    return {
      request: {
        ...updatedReq,
        reviewedAt: updatedReq.reviewedAt ? updatedReq.reviewedAt.toISOString() : null,
        createdAt: updatedReq.createdAt.toISOString(),
        updatedAt: updatedReq.updatedAt.toISOString(),
      },
    };
  });
}
