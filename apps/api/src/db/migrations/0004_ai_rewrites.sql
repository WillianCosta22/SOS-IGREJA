-- SOS Igreja — Textos de ocorrências aprimorados pela IA (Gemini)
-- Os textos originais escritos pelos usuários (description / resolution_summary) NUNCA são sobrescritos.

ALTER TABLE occurrences
  ADD COLUMN IF NOT EXISTS ai_rewritten_description text,
  ADD COLUMN IF NOT EXISTS ai_rewritten_solution text,
  ADD COLUMN IF NOT EXISTS ai_rewritten_at timestamptz,
  ADD COLUMN IF NOT EXISTS ai_model text;
