import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

function loadDotenvFiles() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, '../../../..');
  const candidates = [
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
    path.join(repoRoot, '.env.local'),
    path.join(repoRoot, '.env'),
  ];
  const seen = new Set<string>();
  for (const file of candidates) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (fs.existsSync(file)) {
      dotenv.config({ path: file, override: false });
    }
  }
}

loadDotenvFiles();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3333),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().optional().default(''),
  DATABASE_URL_UNPOOLED: z.string().optional().default(''),
  NEON_BRANCH: z.string().optional().default(''),
  NEON_BRANCH_ID: z.string().optional().default(''),
  USE_PGLITE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  PGLITE_DATA_DIR: z.string().optional().default('.pglite-data'),
  JWT_SECRET: z
    .string()
    .min(16)
    .default('dev-only-change-this-secret-to-32-chars-minimum'),
  JWT_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(120),
  RATE_LIMIT_TIME_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  APP_PUBLIC_URL: z.string().default('http://localhost:5173'),
  ADMIN_NAME: z.string().optional().default(''),
  ADMIN_EMAIL: z.string().optional().default(''),
  ADMIN_PASSWORD: z.string().optional().default(''),
  // Envio de e-mails transacionais (validação de e-mail e recuperação de senha)
  EMAIL_PROVIDER: z.string().optional().default(''),
  EMAIL_FROM: z.string().optional().default(''),
  EMAIL_FROM_NAME: z.string().optional().default('SOS Igreja'),
  BREVO_API_KEY: z.string().optional().default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? undefined : v === 'true' || v === '1')),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  // Assistente de IA (Google Gemini — plano gratuito)
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-3.5-flash-lite'),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const parsed = envSchema.parse(process.env);
  if (parsed.NODE_ENV === 'production') {
    if (!parsed.DATABASE_URL) {
      throw new Error('DATABASE_URL é obrigatória em ambiente de produção.');
    }
    if (parsed.USE_PGLITE) {
      throw new Error('USE_PGLITE não pode ser habilitado em produção.');
    }
    if (parsed.JWT_SECRET.startsWith('dev-only-') || parsed.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET segura (mínimo 32 caracteres) é obrigatória em produção.');
    }
  }
  return parsed;
}
