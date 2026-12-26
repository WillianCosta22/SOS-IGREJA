export const SECTOR_CATEGORIES = ['audio', 'video', 'redes', 'ambiente'] as const;
export type SectorCategory = (typeof SECTOR_CATEGORIES)[number];

export const SECTOR_CATEGORY_LABELS: Record<SectorCategory, string> = {
  audio: 'Áudio',
  video: 'Vídeo',
  redes: 'Redes',
  ambiente: 'Ambiente',
};

export const OCCURRENCE_STATUSES = [
  'em_andamento',
  'nao_resolvido',
  'resolvido',
  'em_acompanhamento',
  'ajuda_especializada',
  'cancelada',
] as const;
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number];

export const OCCURRENCE_STATUS_LABELS: Record<OccurrenceStatus, string> = {
  em_andamento: 'Em andamento',
  nao_resolvido: 'Não resolvido',
  resolvido: 'Resolvido',
  em_acompanhamento: 'Em acompanhamento',
  ajuda_especializada: 'Ajuda especializada',
  cancelada: 'Cancelada',
};

/** Perfis que podem cancelar ocorrências abertas por outras pessoas da mesma igreja. */
export const OCCURRENCE_CANCEL_MANAGER_ROLES = ['owner', 'admin', 'leader'] as const;

export const CANCEL_OCCURRENCE_FORBIDDEN_MESSAGE =
  'Apenas quem abriu a ocorrência ou o responsável pelo grupo pode cancelá-la.';

export const PENDING_OCCURRENCE_STATUSES: readonly OccurrenceStatus[] = [
  'em_andamento',
  'nao_resolvido',
  'em_acompanhamento',
  'ajuda_especializada',
];

export const DIAGNOSTIC_SESSION_STATUSES = [
  'em_andamento',
  'interrompido',
  'concluido',
  'encerrado',
] as const;
export type DiagnosticSessionStatus = (typeof DIAGNOSTIC_SESSION_STATUSES)[number];

export const DIAGNOSTIC_RESULTS = [
  'resolvido',
  'nao_resolvido',
  'em_acompanhamento',
  'ajuda_especializada',
] as const;
export type DiagnosticResult = (typeof DIAGNOSTIC_RESULTS)[number];

export const DIAGNOSTIC_RESULT_LABELS: Record<DiagnosticResult, string> = {
  resolvido: 'Resolvido',
  nao_resolvido: 'Não resolvido',
  em_acompanhamento: 'Em acompanhamento',
  ajuda_especializada: 'Necessita de ajuda especializada',
};

export const CHURCH_ROLES = ['owner', 'admin', 'leader', 'volunteer'] as const;
export type ChurchRole = (typeof CHURCH_ROLES)[number];

export const CHURCH_ROLE_LABELS: Record<ChurchRole, string> = {
  owner: 'Responsável',
  admin: 'Administrador',
  leader: 'Líder',
  volunteer: 'Voluntário',
};

export const JOIN_REQUEST_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type JoinRequestStatus = (typeof JOIN_REQUEST_STATUSES)[number];

export const JOIN_REQUEST_STATUS_LABELS: Record<JoinRequestStatus, string> = {
  pending: 'Aguardando aprovação',
  approved: 'Aprovada',
  rejected: 'Recusada',
};

export const MAX_IMAGE_BYTES = 250 * 1024;
export const MAX_IMAGE_DATA_URL_LENGTH = 350_000;

export const PROCEDURE_STATUSES = ['draft', 'published', 'archived'] as const;
export type ProcedureStatus = (typeof PROCEDURE_STATUSES)[number];

export const OPTION_TONES = ['positive', 'negative', 'neutral', 'danger'] as const;
export type OptionTone = (typeof OPTION_TONES)[number];

export const SYNC_ENTITY_TYPES = [
  'occurrence',
  'diagnostic_session',
  'diagnostic_answer',
  'occurrence_event',
] as const;
export type SyncEntityType = (typeof SYNC_ENTITY_TYPES)[number];

export const SYNC_OPERATION_TYPES = ['create', 'update', 'delete'] as const;
export type SyncOperationType = (typeof SYNC_OPERATION_TYPES)[number];

export const SYNC_STATUSES = [
  'pending',
  'syncing',
  'synced',
  'conflict',
  'failed',
] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const ORIGIN_MODES = ['local', 'authenticated'] as const;
export type OriginMode = (typeof ORIGIN_MODES)[number];

export const NETWORK_SYNC_INDICATORS = [
  'conectado',
  'offline',
  'pendente',
  'sincronizando',
  'sincronizado',
  'falha',
] as const;
export type NetworkSyncIndicator = (typeof NETWORK_SYNC_INDICATORS)[number];

export const CATALOG_SCHEMA_VERSION = 1;
export const DEFAULT_SAFETY_NOTICE =
  'ATENÇÃO: Em caso de cheiro de queimado, fumaça, faíscas, choque elétrico, cabo desencapado ou equipamento danificado, interrompa o procedimento imediatamente, desligue a energia se for seguro e procure assistência técnica qualificada. Nunca abra equipamentos energizados.';

export const MAX_CHURCH_ADMINS = 3;
export const CHURCH_ADMIN_ROLES = ['owner', 'admin'] as const;

export const RESOLVED_OCCURRENCE_NO_RETRY_MESSAGE =
  'Esta ocorrência já foi marcada como resolvida e não permite iniciar um novo método de diagnóstico.';
