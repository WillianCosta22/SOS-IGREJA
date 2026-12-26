import { z } from 'zod';
import {
  CHURCH_ROLES,
  DIAGNOSTIC_RESULTS,
  JOIN_REQUEST_STATUSES,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DATA_URL_LENGTH,
  DIAGNOSTIC_SESSION_STATUSES,
  OCCURRENCE_STATUSES,
  OPTION_TONES,
  ORIGIN_MODES,
  PROCEDURE_STATUSES,
  SECTOR_CATEGORIES,
  SYNC_ENTITY_TYPES,
  SYNC_OPERATION_TYPES,
} from './constants.js';

export const uuidSchema = z.string().uuid();

const DATA_IMAGE_REGEX = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/;
const HTTPS_URL_REGEX = /^https:\/\/[^\s]{3,2048}$/;

export function isValidImageUrl(value: string): boolean {
  if (HTTPS_URL_REGEX.test(value)) {
    return true;
  }
  if (value.length > MAX_IMAGE_DATA_URL_LENGTH) {
    return false;
  }
  const match = DATA_IMAGE_REGEX.exec(value);
  if (!match) return false;
  const base64Body = match[2] ?? '';
  const estimatedBytes = Math.ceil((base64Body.length * 3) / 4);
  return estimatedBytes <= MAX_IMAGE_BYTES;
}

export const imageUrlSchema = z
  .string()
  .trim()
  .refine(
    isValidImageUrl,
    'Imagem inválida ou acima do limite de 250 KB. Use PNG, JPEG, WebP ou link HTTPS.',
  )
  .nullable();

// --- Auth ---
export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome (mínimo 2 caracteres).').max(120),
  email: z.string().trim().email('Informe um e-mail válido.').max(160).toLowerCase(),
  password: z
    .string()
    .min(8, 'A senha deve ter pelo menos 8 caracteres.')
    .max(128),
  churchName: z.string().trim().min(2).max(160).optional(),
  churchCity: z.string().trim().max(100).optional(),
  churchState: z.string().trim().max(2).optional(),
  churchLogoUrl: imageUrlSchema.optional(),
  avatarUrl: imageUrlSchema.optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.').max(160).toLowerCase(),
  password: z.string().min(1, 'Informe sua senha.').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(16),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.').max(160).toLowerCase(),
});

const emailCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Informe o código de 6 dígitos enviado por e-mail.');

export const verifyEmailSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.').max(160).toLowerCase(),
  code: emailCodeSchema,
});
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const resendVerificationSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.').max(160).toLowerCase(),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.').max(160).toLowerCase(),
  code: emailCodeSchema,
  newPassword: z.string().min(8, 'A nova senha deve ter pelo menos 8 caracteres.').max(128),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    avatarUrl: imageUrlSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.avatarUrl !== undefined, {
    message: 'Informe ao menos um campo para atualizar.',
  });

export const updateAvatarSchema = z.object({
  avatarUrl: imageUrlSchema,
});

// --- Churches & Memberships ---
export const createChurchSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome da igreja.').max(160),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(2).optional().nullable(),
  logoUrl: imageUrlSchema.optional(),
});
export type CreateChurchInput = z.infer<typeof createChurchSchema>;

export const updateChurchSchema = createChurchSchema.partial();

export const addChurchMemberSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  role: z.enum(CHURCH_ROLES).default('volunteer'),
});

export const updateChurchMemberSchema = z.object({
  role: z.enum(CHURCH_ROLES).optional(),
  isActive: z.boolean().optional(),
});

export const churchSearchQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
});

export const createJoinRequestSchema = z.object({
  message: z.string().trim().max(300).optional().nullable(),
});

export const listJoinRequestsQuerySchema = z.object({
  status: z.enum([...JOIN_REQUEST_STATUSES, 'all']).optional(),
});

// --- Catalog ---
export const sectorSchema = z.object({
  id: uuidSchema,
  slug: z.string().min(1).max(80),
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(300),
  category: z.enum(SECTOR_CATEGORIES),
  icon: z.string().min(1).max(50),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
  version: z.number().int().min(1).default(1),
  updatedAt: z.string(),
});
export type SectorDTO = z.infer<typeof sectorSchema>;

export const equipmentSchema = z.object({
  id: uuidSchema,
  sectorId: uuidSchema,
  churchId: uuidSchema.nullable().optional(),
  name: z.string().min(1).max(120),
  description: z.string().max(300).nullable().optional(),
  isCommon: z.boolean().default(true),
  isActive: z.boolean().default(true),
  updatedAt: z.string(),
});
export type EquipmentDTO = z.infer<typeof equipmentSchema>;

export const problemSchema = z.object({
  id: uuidSchema,
  sectorId: uuidSchema,
  title: z.string().min(1).max(140),
  description: z.string().min(1).max(400),
  keywords: z.array(z.string()).default([]),
  frequencyScore: z.number().int().default(0),
  isActive: z.boolean().default(true),
  version: z.number().int().min(1).default(1),
  updatedAt: z.string(),
});
export type ProblemDTO = z.infer<typeof problemSchema>;

export const procedureOptionSchema = z.object({
  optionKey: z.string().min(1).max(80),
  orderIndex: z.number().int().min(0),
  label: z.string().min(1).max(200),
  tone: z.enum(OPTION_TONES).default('neutral'),
  nextStepKey: z.string().max(80).nullable().optional(),
  stopsForSafety: z.boolean().default(false),
  safetyStopMessage: z.string().max(600).nullable().optional(),
  triggersResolutionPrompt: z.boolean().default(false),
});
export type ProcedureOptionDTO = z.infer<typeof procedureOptionSchema>;

export const procedureStepSchema = z.object({
  stepKey: z.string().min(1).max(80),
  orderIndex: z.number().int().min(0),
  title: z.string().min(1).max(140),
  question: z.string().min(1).max(300),
  guidance: z.string().max(600).nullable().optional(),
  tipTitle: z.string().max(100).nullable().optional(),
  tipText: z.string().max(500).nullable().optional(),
  safetyWarning: z.string().max(600).nullable().optional(),
  icon: z.string().max(50).default('help-circle'),
  isTerminal: z.boolean().default(false),
  terminalGuidance: z.string().max(600).nullable().optional(),
  options: z.array(procedureOptionSchema).default([]),
});
export type ProcedureStepDTO = z.infer<typeof procedureStepSchema>;

export const procedureVersionSchema = z.object({
  id: uuidSchema,
  procedureId: uuidSchema,
  versionNumber: z.number().int().min(1),
  status: z.enum(PROCEDURE_STATUSES),
  changelog: z.string().max(400).nullable().optional(),
  startStepKey: z.string().min(1).max(80),
  isReviewableDemo: z.boolean().default(true),
  publishedAt: z.string().nullable().optional(),
  steps: z.array(procedureStepSchema),
});
export type ProcedureVersionDTO = z.infer<typeof procedureVersionSchema>;

export const procedureSchema = z.object({
  id: uuidSchema,
  problemId: uuidSchema,
  sectorId: uuidSchema,
  name: z.string().min(1).max(160),
  description: z.string().min(1).max(400),
  isReviewableDemo: z.boolean().default(true),
  relatedEquipmentIds: z.array(uuidSchema).default([]),
  isActive: z.boolean().default(true),
  version: z.number().int().min(1).default(1),
  activeVersion: procedureVersionSchema.nullable().optional(),
  updatedAt: z.string(),
});
export type ProcedureDTO = z.infer<typeof procedureSchema>;

// --- Occurrences & Diagnostics ---
export const createOccurrenceSchema = z.object({
  id: uuidSchema.optional(),
  churchId: uuidSchema.optional(),
  sectorId: uuidSchema,
  problemId: uuidSchema.nullable().optional(),
  customProblemTitle: z.string().trim().max(160).nullable().optional(),
  equipmentId: uuidSchema.nullable().optional(),
  equipmentLabel: z.string().trim().max(160).nullable().optional(),
  /** Equipamento do catálogo (equipment_catalog). */
  equipmentCatalogId: uuidSchema.nullable().optional(),
  /** Nome do equipamento escolhido no catálogo ou digitado pelo usuário. */
  equipmentName: z.string().trim().max(160).nullable().optional(),
  sourceOccurrenceId: uuidSchema.nullable().optional(),
  originMode: z.enum(ORIGIN_MODES).default('authenticated'),
  description: z.string().trim().max(2000).default(''),
  status: z.enum(OCCURRENCE_STATUSES).default('em_andamento'),
  resolutionSummary: z.string().trim().max(1000).nullable().optional(),
  occurredAt: z.string().optional(),
});
export type CreateOccurrenceInput = z.infer<typeof createOccurrenceSchema>;

export const updateOccurrenceSchema = z.object({
  problemId: uuidSchema.nullable().optional(),
  customProblemTitle: z.string().trim().max(160).nullable().optional(),
  equipmentId: uuidSchema.nullable().optional(),
  equipmentLabel: z.string().trim().max(160).nullable().optional(),
  equipmentCatalogId: uuidSchema.nullable().optional(),
  equipmentName: z.string().trim().max(160).nullable().optional(),
  cancellationReason: z.string().trim().max(500).nullable().optional(),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(OCCURRENCE_STATUSES).optional(),
  resolutionSummary: z.string().trim().max(1000).nullable().optional(),
  baseVersion: z.number().int().min(1).optional(),
});
export type UpdateOccurrenceInput = z.infer<typeof updateOccurrenceSchema>;

// --- Assistente de IA (Gemini) ---
export const aiSuggestSchema = z
  .object({
    churchId: uuidSchema,
    sectorId: uuidSchema.nullable().optional(),
    title: z.string().trim().max(300).nullable().optional(),
    description: z.string().trim().max(2000).default(''),
    equipmentName: z.string().trim().max(160).nullable().optional(),
  })
  .refine((v) => (v.description?.length ?? 0) >= 5 || (v.title?.length ?? 0) >= 5, {
    message: 'Descreva o problema com pelo menos 5 caracteres para receber sugestões.',
    path: ['description'],
  });
export type AiSuggestInput = z.infer<typeof aiSuggestSchema>;

export interface AiRelatedOccurrence {
  id: string;
  title: string;
  sectorName: string | null;
  status: string;
  description: string;
  resolutionSummary: string | null;
  occurredAt: string;
}

export interface AiSuggestionResponse {
  aiConfigured: boolean;
  aiAvailable: boolean;
  fallbackReason: string | null;
  model: string | null;
  summary: string;
  immediateSteps: string[];
  caution: string | null;
  basedOnOwnChurchCount: number;
  basedOnCommunityCount: number;
  relatedOwnOccurrences: AiRelatedOccurrence[];
}

export interface AiStatusResponse {
  enabled: boolean;
  provider: 'gemini';
  model: string;
}

export const diagnosticAnswerInputSchema = z.object({
  id: uuidSchema.optional(),
  stepKey: z.string().min(1).max(80),
  stepTitle: z.string().min(1).max(160),
  questionText: z.string().min(1).max(400),
  optionKey: z.string().min(1).max(80),
  optionLabel: z.string().min(1).max(240),
  isInvalidated: z.boolean().default(false),
  answeredAt: z.string().optional(),
});
export type DiagnosticAnswerInput = z.infer<typeof diagnosticAnswerInputSchema>;

export const createDiagnosticSessionSchema = z.object({
  id: uuidSchema.optional(),
  churchId: uuidSchema.optional(),
  occurrenceId: uuidSchema,
  procedureId: uuidSchema,
  procedureVersionId: uuidSchema,
  currentStepKey: z.string().min(1).max(80),
  status: z.enum(DIAGNOSTIC_SESSION_STATUSES).default('em_andamento'),
  startedAt: z.string().optional(),
});
export type CreateDiagnosticSessionInput = z.infer<typeof createDiagnosticSessionSchema>;

export const updateDiagnosticSessionSchema = z.object({
  status: z.enum(DIAGNOSTIC_SESSION_STATUSES).optional(),
  currentStepKey: z.string().min(1).max(80).optional(),
  result: z.enum(DIAGNOSTIC_RESULTS).nullable().optional(),
  resultNotes: z.string().trim().max(1500).nullable().optional(),
  completedAt: z.string().nullable().optional(),
  answers: z.array(diagnosticAnswerInputSchema).optional(),
  baseVersion: z.number().int().min(1).optional(),
});
export type UpdateDiagnosticSessionInput = z.infer<typeof updateDiagnosticSessionSchema>;

// --- Sync ---
export const syncOperationItemSchema = z.object({
  id: uuidSchema,
  idempotencyKey: z.string().min(8).max(120),
  entityType: z.enum(SYNC_ENTITY_TYPES),
  entityId: uuidSchema,
  operation: z.enum(SYNC_OPERATION_TYPES),
  payload: z.record(z.unknown()),
  baseVersion: z.number().int().min(1).nullable().optional(),
  clientUpdatedAt: z.string(),
});
export type SyncOperationItem = z.infer<typeof syncOperationItemSchema>;

export const syncPushSchema = z.object({
  churchId: uuidSchema,
  operations: z.array(syncOperationItemSchema).min(1).max(100),
});
export type SyncPushInput = z.infer<typeof syncPushSchema>;

export const syncPullQuerySchema = z.object({
  churchId: uuidSchema,
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export interface SyncPushResultItem {
  operationId: string;
  idempotencyKey: string;
  entityType: string;
  entityId: string;
  status: 'applied' | 'duplicate' | 'conflict' | 'rejected';
  serverVersion?: number;
  serverSeq?: number;
  serverRecord?: Record<string, unknown>;
  error?: string;
}

export interface SyncPushResponse {
  results: SyncPushResultItem[];
  serverTime: string;
}

// --- Migrate Local Records ---
export const migrateLocalDataSchema = z.object({
  churchId: uuidSchema,
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Confirme explicitamente a igreja de destino antes de migrar.' }),
  }),
  occurrences: z.array(z.record(z.unknown())).default([]),
  diagnosticSessions: z.array(z.record(z.unknown())).default([]),
  diagnosticAnswers: z.array(z.record(z.unknown())).default([]),
  occurrenceEvents: z.array(z.record(z.unknown())).default([]),
});
export type MigrateLocalDataInput = z.infer<typeof migrateLocalDataSchema>;

// --- Admin ---
export const adminCreateSectorSchema = z.object({
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().min(2).max(300),
  category: z.enum(SECTOR_CATEGORIES),
  icon: z.string().trim().min(1).max(50).default('wrench'),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

export const adminCreateProblemSchema = z.object({
  sectorId: uuidSchema,
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(2).max(400),
  keywords: z.array(z.string().trim().min(1).max(40)).default([]),
  frequencyScore: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

export const adminCreateEquipmentSchema = z.object({
  sectorId: uuidSchema,
  churchId: uuidSchema.nullable().optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).nullable().optional(),
  isCommon: z.boolean().default(true),
});

export const adminCreateProcedureSchema = z.object({
  problemId: uuidSchema,
  sectorId: uuidSchema,
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(400),
  isReviewableDemo: z.boolean().default(false),
  startStepKey: z.string().min(1).max(80),
  changelog: z.string().max(400).optional(),
  steps: z.array(procedureStepSchema).min(1),
  publishImmediately: z.boolean().default(false),
});

export const adminCreateProcedureVersionSchema = z.object({
  startStepKey: z.string().min(1).max(80),
  changelog: z.string().max(400).optional(),
  steps: z.array(procedureStepSchema).min(1),
  isReviewableDemo: z.boolean().default(false),
});

// --- Catalog Response ---
export interface CatalogPayload {
  schemaVersion: number;
  generatedAt: string;
  sectors: SectorDTO[];
  equipment: EquipmentDTO[];
  problems: ProblemDTO[];
  procedures: ProcedureDTO[];
}

export const cancelOccurrenceSchema = z.object({
  reason: z.string().trim().max(500).nullable().optional(),
});
export type CancelOccurrenceInput = z.infer<typeof cancelOccurrenceSchema>;

export const promoteChurchAdminSchema = z.object({
  transferFromSelf: z.boolean().optional().default(false),
});
export type PromoteChurchAdminInput = z.infer<typeof promoteChurchAdminSchema>;

export const aiMatchProblemsSchema = z.object({
  churchId: uuidSchema,
  sectorId: uuidSchema,
  description: z
    .string()
    .trim()
    .min(5, 'Descreva o problema com pelo menos 5 caracteres.')
    .max(1500, 'A descrição pode ter no máximo 1500 caracteres.'),
});
export type AiMatchProblemsInput = z.infer<typeof aiMatchProblemsSchema>;
