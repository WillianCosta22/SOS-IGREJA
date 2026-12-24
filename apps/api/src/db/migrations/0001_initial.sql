-- SOS Igreja — Migração inicial (PostgreSQL / Neon)
-- Sequência monotônica para sincronização incremental segura (pull cursor)
CREATE SEQUENCE IF NOT EXISTS sync_server_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL,
  email varchar(160) NOT NULL,
  password_hash text NOT NULL,
  is_platform_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_idx ON users (email);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_hash varchar(128) NOT NULL,
  user_agent varchar(255),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS refresh_tokens_hash_idx ON refresh_tokens (token_hash);
CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_hash varchar(128) NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS password_reset_hash_idx ON password_reset_tokens (token_hash);

CREATE TABLE IF NOT EXISTS churches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(160) NOT NULL,
  slug varchar(180) NOT NULL,
  city varchar(100),
  state varchar(2),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS churches_slug_idx ON churches (slug);

CREATE TABLE IF NOT EXISTS church_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role varchar(30) NOT NULL DEFAULT 'volunteer',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS memberships_church_user_unique_idx ON church_memberships (church_id, user_id);
CREATE INDEX IF NOT EXISTS memberships_user_idx ON church_memberships (user_id);

CREATE TABLE IF NOT EXISTS sectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug varchar(80) NOT NULL,
  name varchar(100) NOT NULL,
  description varchar(300) NOT NULL,
  category varchar(30) NOT NULL,
  icon varchar(50) NOT NULL DEFAULT 'wrench',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS sectors_slug_idx ON sectors (slug);

CREATE TABLE IF NOT EXISTS equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_id uuid NOT NULL REFERENCES sectors(id) ON DELETE RESTRICT,
  church_id uuid REFERENCES churches(id) ON DELETE RESTRICT,
  name varchar(120) NOT NULL,
  description varchar(300),
  is_common boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS equipment_sector_idx ON equipment (sector_id);

CREATE TABLE IF NOT EXISTS problems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_id uuid NOT NULL REFERENCES sectors(id) ON DELETE RESTRICT,
  title varchar(140) NOT NULL,
  description varchar(400) NOT NULL,
  keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
  frequency_score integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS problems_sector_idx ON problems (sector_id);

CREATE TABLE IF NOT EXISTS procedures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id uuid NOT NULL REFERENCES problems(id) ON DELETE RESTRICT,
  sector_id uuid NOT NULL REFERENCES sectors(id) ON DELETE RESTRICT,
  name varchar(160) NOT NULL,
  description varchar(400) NOT NULL,
  is_reviewable_demo boolean NOT NULL DEFAULT true,
  active_version_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS procedures_sector_idx ON procedures (sector_id);
CREATE INDEX IF NOT EXISTS procedures_problem_idx ON procedures (problem_id);

CREATE TABLE IF NOT EXISTS procedure_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  procedure_id uuid NOT NULL REFERENCES procedures(id) ON DELETE RESTRICT,
  version_number integer NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'draft',
  changelog varchar(400),
  start_step_key varchar(80) NOT NULL,
  is_reviewable_demo boolean NOT NULL DEFAULT true,
  published_by uuid REFERENCES users(id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS proc_versions_unique_idx ON procedure_versions (procedure_id, version_number);
CREATE INDEX IF NOT EXISTS proc_versions_status_idx ON procedure_versions (status);

CREATE TABLE IF NOT EXISTS procedure_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  procedure_version_id uuid NOT NULL REFERENCES procedure_versions(id) ON DELETE RESTRICT,
  step_key varchar(80) NOT NULL,
  order_index integer NOT NULL DEFAULT 0,
  title varchar(140) NOT NULL,
  question varchar(300) NOT NULL,
  guidance varchar(600),
  tip_title varchar(100),
  tip_text varchar(500),
  safety_warning varchar(600),
  icon varchar(50) NOT NULL DEFAULT 'help-circle',
  is_terminal boolean NOT NULL DEFAULT false,
  terminal_guidance varchar(600)
);
CREATE UNIQUE INDEX IF NOT EXISTS proc_steps_ver_key_idx ON procedure_steps (procedure_version_id, step_key);
CREATE INDEX IF NOT EXISTS proc_steps_version_idx ON procedure_steps (procedure_version_id);

CREATE TABLE IF NOT EXISTS procedure_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id uuid NOT NULL REFERENCES procedure_steps(id) ON DELETE RESTRICT,
  option_key varchar(80) NOT NULL,
  order_index integer NOT NULL DEFAULT 0,
  label varchar(200) NOT NULL,
  tone varchar(20) NOT NULL DEFAULT 'neutral',
  next_step_key varchar(80),
  stops_for_safety boolean NOT NULL DEFAULT false,
  safety_stop_message varchar(600),
  triggers_resolution_prompt boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS proc_options_step_key_idx ON procedure_options (step_id, option_key);
CREATE INDEX IF NOT EXISTS proc_options_step_idx ON procedure_options (step_id);

CREATE TABLE IF NOT EXISTS occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
  sector_id uuid NOT NULL REFERENCES sectors(id) ON DELETE RESTRICT,
  problem_id uuid REFERENCES problems(id) ON DELETE SET NULL,
  custom_problem_title varchar(160),
  equipment_id uuid REFERENCES equipment(id) ON DELETE SET NULL,
  equipment_label varchar(160),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  source_occurrence_id uuid,
  origin_mode varchar(20) NOT NULL DEFAULT 'authenticated',
  description text NOT NULL DEFAULT '',
  status varchar(30) NOT NULL DEFAULT 'em_andamento',
  resolution_summary text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  server_seq bigint NOT NULL DEFAULT nextval('sync_server_seq'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS occurrences_church_idx ON occurrences (church_id);
CREATE INDEX IF NOT EXISTS occurrences_church_sector_idx ON occurrences (church_id, sector_id);
CREATE INDEX IF NOT EXISTS occurrences_church_seq_idx ON occurrences (church_id, server_seq);
CREATE INDEX IF NOT EXISTS occurrences_status_idx ON occurrences (status);

CREATE TABLE IF NOT EXISTS diagnostic_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
  occurrence_id uuid NOT NULL REFERENCES occurrences(id) ON DELETE RESTRICT,
  procedure_id uuid NOT NULL REFERENCES procedures(id) ON DELETE RESTRICT,
  procedure_version_id uuid NOT NULL REFERENCES procedure_versions(id) ON DELETE RESTRICT,
  started_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  status varchar(30) NOT NULL DEFAULT 'em_andamento',
  current_step_key varchar(80) NOT NULL,
  result varchar(40),
  result_notes text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  server_seq bigint NOT NULL DEFAULT nextval('sync_server_seq'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS diag_sessions_church_idx ON diagnostic_sessions (church_id);
CREATE INDEX IF NOT EXISTS diag_sessions_occurrence_idx ON diagnostic_sessions (occurrence_id);
CREATE INDEX IF NOT EXISTS diag_sessions_church_seq_idx ON diagnostic_sessions (church_id, server_seq);

CREATE TABLE IF NOT EXISTS diagnostic_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE RESTRICT,
  step_key varchar(80) NOT NULL,
  step_title varchar(160) NOT NULL,
  question_text varchar(400) NOT NULL,
  option_key varchar(80) NOT NULL,
  option_label varchar(240) NOT NULL,
  is_invalidated boolean NOT NULL DEFAULT false,
  answered_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  server_seq bigint NOT NULL DEFAULT nextval('sync_server_seq'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS diag_answers_session_idx ON diagnostic_answers (session_id);
CREATE INDEX IF NOT EXISTS diag_answers_church_seq_idx ON diagnostic_answers (church_id, server_seq);

CREATE TABLE IF NOT EXISTS occurrence_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
  occurrence_id uuid NOT NULL REFERENCES occurrences(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event_type varchar(60) NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  server_seq bigint NOT NULL DEFAULT nextval('sync_server_seq'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS occ_events_occurrence_idx ON occurrence_events (occurrence_id);
CREATE INDEX IF NOT EXISTS occ_events_church_seq_idx ON occurrence_events (church_id, server_seq);

CREATE TABLE IF NOT EXISTS sync_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  idempotency_key varchar(120) NOT NULL,
  entity_type varchar(40) NOT NULL,
  entity_id uuid NOT NULL,
  operation varchar(20) NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(20) NOT NULL DEFAULT 'applied',
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sync_ops_church_idem_unique_idx ON sync_operations (church_id, idempotency_key);
CREATE INDEX IF NOT EXISTS sync_ops_entity_idx ON sync_operations (entity_type, entity_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  church_id uuid REFERENCES churches(id) ON DELETE SET NULL,
  action varchar(80) NOT NULL,
  entity_type varchar(50) NOT NULL,
  entity_id varchar(80),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version varchar(120) PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
