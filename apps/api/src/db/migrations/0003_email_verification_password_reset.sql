-- SOS Igreja — Validação de e-mail no cadastro e recuperação de senha por código

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;

-- Contas já existentes continuam com acesso normal (não ficam bloqueadas pela nova validação)
UPDATE users
  SET email_verified_at = COALESCE(created_at, now())
  WHERE email_verified_at IS NULL;

CREATE TABLE IF NOT EXISTS auth_email_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  token_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_email_tokens_user_purpose_created_idx
  ON auth_email_tokens (user_id, purpose, created_at DESC);

-- Códigos antigos de recuperação por link deixam de ser válidos
UPDATE password_reset_tokens
  SET used_at = now()
  WHERE used_at IS NULL;
