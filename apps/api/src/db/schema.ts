import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ---------- Users & Auth ----------
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 160 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    avatarUrl: text('avatar_url'),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('users_email_unique_idx').on(t.email)],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull(),
    userAgent: varchar('user_agent', { length: 255 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('refresh_tokens_hash_idx').on(t.tokenHash),
    index('refresh_tokens_user_idx').on(t.userId),
  ],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('password_reset_hash_idx').on(t.tokenHash)],
);

export const authEmailTokens = pgTable(
  'auth_email_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text('purpose').notNull(),
    tokenHash: text('token_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('auth_email_tokens_user_purpose_created_idx').on(t.userId, t.purpose, t.createdAt.desc()),
  ],
);

// ---------- Multi-tenant Churches ----------
export const churches = pgTable(
  'churches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 160 }).notNull(),
    slug: varchar('slug', { length: 180 }).notNull(),
    city: varchar('city', { length: 100 }),
    state: varchar('state', { length: 2 }),
    logoUrl: text('logo_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('churches_slug_idx').on(t.slug)],
);

export const churchMemberships = pgTable(
  'church_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => churches.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    role: varchar('role', { length: 30 }).notNull().default('volunteer'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('memberships_church_user_unique_idx').on(t.churchId, t.userId),
    index('memberships_user_idx').on(t.userId),
  ],
);

export const churchJoinRequests = pgTable(
  'church_join_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => churches.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    message: varchar('message', { length: 300 }),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('join_requests_church_status_idx').on(t.churchId, t.status),
    index('join_requests_user_idx').on(t.userId),
  ],
);

// ---------- Catalog ----------
export const sectors = pgTable(
  'sectors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 300 }).notNull(),
    category: varchar('category', { length: 30 }).notNull(),
    icon: varchar('icon', { length: 50 }).notNull().default('wrench'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('sectors_slug_idx').on(t.slug)],
);

export const equipment = pgTable(
  'equipment',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sectorId: uuid('sector_id')
      .notNull()
      .references(() => sectors.id, { onDelete: 'restrict' }),
    churchId: uuid('church_id').references(() => churches.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 300 }),
    isCommon: boolean('is_common').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [index('equipment_sector_idx').on(t.sectorId)],
);

export const problems = pgTable(
  'problems',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sectorId: uuid('sector_id')
      .notNull()
      .references(() => sectors.id, { onDelete: 'restrict' }),
    title: varchar('title', { length: 140 }).notNull(),
    description: varchar('description', { length: 400 }).notNull(),
    keywords: jsonb('keywords').$type<string[]>().notNull().default([]),
    frequencyScore: integer('frequency_score').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [index('problems_sector_idx').on(t.sectorId)],
);

export const procedures = pgTable(
  'procedures',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    problemId: uuid('problem_id')
      .notNull()
      .references(() => problems.id, { onDelete: 'restrict' }),
    sectorId: uuid('sector_id')
      .notNull()
      .references(() => sectors.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 160 }).notNull(),
    description: varchar('description', { length: 400 }).notNull(),
    isReviewableDemo: boolean('is_reviewable_demo').notNull().default(true),
    activeVersionId: uuid('active_version_id'),
    isActive: boolean('is_active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('procedures_sector_idx').on(t.sectorId),
    index('procedures_problem_idx').on(t.problemId),
  ],
);

export const procedureVersions = pgTable(
  'procedure_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    procedureId: uuid('procedure_id')
      .notNull()
      .references(() => procedures.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('draft'),
    changelog: varchar('changelog', { length: 400 }),
    startStepKey: varchar('start_step_key', { length: 80 }).notNull(),
    isReviewableDemo: boolean('is_reviewable_demo').notNull().default(true),
    publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'set null' }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('proc_versions_unique_idx').on(t.procedureId, t.versionNumber),
    index('proc_versions_status_idx').on(t.status),
  ],
);

export const procedureSteps = pgTable(
  'procedure_steps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    procedureVersionId: uuid('procedure_version_id')
      .notNull()
      .references(() => procedureVersions.id, { onDelete: 'restrict' }),
    stepKey: varchar('step_key', { length: 80 }).notNull(),
    orderIndex: integer('order_index').notNull().default(0),
    title: varchar('title', { length: 140 }).notNull(),
    question: varchar('question', { length: 300 }).notNull(),
    guidance: varchar('guidance', { length: 600 }),
    tipTitle: varchar('tip_title', { length: 100 }),
    tipText: varchar('tip_text', { length: 500 }),
    safetyWarning: varchar('safety_warning', { length: 600 }),
    icon: varchar('icon', { length: 50 }).notNull().default('help-circle'),
    isTerminal: boolean('is_terminal').notNull().default(false),
    terminalGuidance: varchar('terminal_guidance', { length: 600 }),
  },
  (t) => [
    uniqueIndex('proc_steps_ver_key_idx').on(t.procedureVersionId, t.stepKey),
    index('proc_steps_version_idx').on(t.procedureVersionId),
  ],
);

export const procedureOptions = pgTable(
  'procedure_options',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    stepId: uuid('step_id')
      .notNull()
      .references(() => procedureSteps.id, { onDelete: 'restrict' }),
    optionKey: varchar('option_key', { length: 80 }).notNull(),
    orderIndex: integer('order_index').notNull().default(0),
    label: varchar('label', { length: 200 }).notNull(),
    tone: varchar('tone', { length: 20 }).notNull().default('neutral'),
    nextStepKey: varchar('next_step_key', { length: 80 }),
    stopsForSafety: boolean('stops_for_safety').notNull().default(false),
    safetyStopMessage: varchar('safety_stop_message', { length: 600 }),
    triggersResolutionPrompt: boolean('triggers_resolution_prompt').notNull().default(false),
  },
  (t) => [
    uniqueIndex('proc_options_step_key_idx').on(t.stepId, t.optionKey),
    index('proc_options_step_idx').on(t.stepId),
  ],
);

// ---------- Occurrences & Diagnostic History ----------
export const occurrences = pgTable(
  'occurrences',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => churches.id, { onDelete: 'restrict' }),
    sectorId: uuid('sector_id')
      .notNull()
      .references(() => sectors.id, { onDelete: 'restrict' }),
    problemId: uuid('problem_id').references(() => problems.id, { onDelete: 'set null' }),
    customProblemTitle: varchar('custom_problem_title', { length: 160 }),
    equipmentId: uuid('equipment_id').references(() => equipment.id, { onDelete: 'set null' }),
    equipmentLabel: varchar('equipment_label', { length: 160 }),
    // Catálogo de equipamentos (0005). O campo legado equipment_id continua apontando para a tabela equipment.
    equipmentCatalogId: uuid('equipment_catalog_id').references(() => equipmentCatalog.id, { onDelete: 'set null' }),
    equipmentName: text('equipment_name'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    sourceOccurrenceId: uuid('source_occurrence_id'),
    originMode: varchar('origin_mode', { length: 20 }).notNull().default('authenticated'),
    description: text('description').notNull().default(''),
    status: varchar('status', { length: 30 }).notNull().default('em_andamento'),
    resolutionSummary: text('resolution_summary'),
    cancellationReason: text('cancellation_reason'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    // Versões aprimoradas pela IA (nunca substituem os textos originais acima)
    aiRewrittenDescription: text('ai_rewritten_description'),
    aiRewrittenSolution: text('ai_rewritten_solution'),
    aiRewrittenAt: timestamp('ai_rewritten_at', { withTimezone: true }),
    aiModel: text('ai_model'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').notNull().default(1),
    serverSeq: bigint('server_seq', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('occurrences_church_idx').on(t.churchId),
    index('occurrences_church_sector_idx').on(t.churchId, t.sectorId),
    index('occurrences_church_seq_idx').on(t.churchId, t.serverSeq),
    index('occurrences_status_idx').on(t.status),
  ],
);

export const diagnosticSessions = pgTable(
  'diagnostic_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => churches.id, { onDelete: 'restrict' }),
    occurrenceId: uuid('occurrence_id')
      .notNull()
      .references(() => occurrences.id, { onDelete: 'restrict' }),
    procedureId: uuid('procedure_id')
      .notNull()
      .references(() => procedures.id, { onDelete: 'restrict' }),
    procedureVersionId: uuid('procedure_version_id')
      .notNull()
      .references(() => procedureVersions.id, { onDelete: 'restrict' }),
    startedByUserId: uuid('started_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 30 }).notNull().default('em_andamento'),
    currentStepKey: varchar('current_step_key', { length: 80 }).notNull(),
    result: varchar('result', { length: 40 }),
    resultNotes: text('result_notes'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    serverSeq: bigint('server_seq', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('diag_sessions_church_idx').on(t.churchId),
    index('diag_sessions_occurrence_idx').on(t.occurrenceId),
    index('diag_sessions_church_seq_idx').on(t.churchId, t.serverSeq),
  ],
);

export const diagnosticAnswers = pgTable(
  'diagnostic_answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => churches.id, { onDelete: 'restrict' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => diagnosticSessions.id, { onDelete: 'restrict' }),
    stepKey: varchar('step_key', { length: 80 }).notNull(),
    stepTitle: varchar('step_title', { length: 160 }).notNull(),
    questionText: varchar('question_text', { length: 400 }).notNull(),
    optionKey: varchar('option_key', { length: 80 }).notNull(),
    optionLabel: varchar('option_label', { length: 240 }).notNull(),
    isInvalidated: boolean('is_invalidated').notNull().default(false),
    answeredAt: timestamp('answered_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').notNull().default(1),
    serverSeq: bigint('server_seq', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('diag_answers_session_idx').on(t.sessionId),
    index('diag_answers_church_seq_idx').on(t.churchId, t.serverSeq),
  ],
);

export const occurrenceEvents = pgTable(
  'occurrence_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => churches.id, { onDelete: 'restrict' }),
    occurrenceId: uuid('occurrence_id')
      .notNull()
      .references(() => occurrences.id, { onDelete: 'restrict' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    eventType: varchar('event_type', { length: 60 }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    serverSeq: bigint('server_seq', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('occ_events_occurrence_idx').on(t.occurrenceId),
    index('occ_events_church_seq_idx').on(t.churchId, t.serverSeq),
  ],
);

// ---------- Sync Idempotency & Audit ----------
export const syncOperations = pgTable(
  'sync_operations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => churches.id, { onDelete: 'restrict' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    operation: varchar('operation', { length: 20 }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    status: varchar('status', { length: 20 }).notNull().default('applied'),
    result: jsonb('result').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('sync_ops_church_idem_unique_idx').on(t.churchId, t.idempotencyKey),
    index('sync_ops_entity_idx').on(t.entityType, t.entityId),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    churchId: uuid('church_id').references(() => churches.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 80 }).notNull(),
    entityType: varchar('entity_type', { length: 50 }).notNull(),
    entityId: varchar('entity_id', { length: 80 }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('audit_logs_created_idx').on(t.createdAt)],
);

// ---------- Catálogo de equipamentos/dispositivos por setor (0005) ----------
export const equipmentCatalog = pgTable(
  'equipment_catalog',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sectorId: uuid('sector_id')
      .notNull()
      .references(() => sectors.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    keywords: text('keywords').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('equipment_catalog_slug_idx').on(t.slug), index('equipment_catalog_sector_idx').on(t.sectorId, t.sortOrder)],
);

// ---------- Base de conhecimento curada (0006) ----------
export const curatedKnowledgeCases = pgTable(
  'curated_knowledge_cases',
  {
    id: uuid('id').primaryKey(),
    slug: text('slug').notNull(),
    sectorId: uuid('sector_id')
      .notNull()
      .references(() => sectors.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    problemSummary: text('problem_summary').notNull(),
    steps: jsonb('steps').$type<string[]>().notNull().default([]),
    tips: jsonb('tips').$type<string[]>().notNull().default([]),
    equipmentKeywords: jsonb('equipment_keywords').$type<string[]>().notNull().default([]),
    keywords: text('keywords').notNull().default(''),
    severity: text('severity').notNull().default('media'),
    sourceName: text('source_name').notNull(),
    sourceUrl: text('source_url').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('curated_knowledge_cases_slug_idx').on(t.slug),
    index('curated_knowledge_cases_sector_idx').on(t.sectorId, t.sortOrder),
  ],
);
