-- SOS Igreja — Etapas 1 e 2: foto de perfil, logo da igreja e solicitações de entrada

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar_url text;

ALTER TABLE churches
  ADD COLUMN IF NOT EXISTS logo_url text;

CREATE TABLE IF NOT EXISTS church_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status varchar(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  message varchar(300),
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS join_requests_church_status_idx
  ON church_join_requests (church_id, status);

CREATE INDEX IF NOT EXISTS join_requests_user_idx
  ON church_join_requests (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS join_requests_pending_unique_idx
  ON church_join_requests (church_id, user_id)
  WHERE status = 'pending';
