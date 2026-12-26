import type { AiStatusResponse, AiSuggestionResponse } from '@sos-igreja/shared';
// Resolve a URL base da API:
// 1. VITE_API_URL (produção/deploy) sempre tem prioridade.
// 2. Sem VITE_API_URL, usa o mesmo host pelo qual o app foi aberto (ex.: http://192.168.x.x:5173 no celular),
//    apontando para a porta 3333 — assim "localhost" não aponta para o próprio smartphone.
function resolveApiBase(): string {
  const configured = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:3333`;
  }
  return 'http://localhost:3333';
}

const API_BASE = resolveApiBase();

const ACCESS_TOKEN_KEY = 'sos_igreja_access_token';
const REFRESH_TOKEN_KEY = 'sos_igreja_refresh_token';

const authExpiredListeners = new Set<() => void>();

export function onAuthExpired(listener: () => void): () => void {
  authExpiredListeners.add(listener);
  return () => {
    authExpiredListeners.delete(listener);
  };
}

function notifyAuthExpired() {
  for (const listener of authExpiredListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function getStoredTokens() {
  try {
    return {
      accessToken: localStorage.getItem(ACCESS_TOKEN_KEY),
      refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY),
    };
  } catch {
    return { accessToken: null, refreshToken: null };
  }
}

export function setStoredTokens(accessToken: string | null, refreshToken: string | null) {
  try {
    if (accessToken) localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    else localStorage.removeItem(ACCESS_TOKEN_KEY);
    if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    else localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // Ignore storage errors in restricted modes
  }
}

export function isAccessTokenExpiringSoon(token: string | null, bufferSeconds = 300): boolean {
  if (!token) return true;
  try {
    const parts = token.split('.');
    const payloadPart = parts[1];
    if (!payloadPart) return true;
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp !== 'number') return true;
    return payload.exp * 1000 <= Date.now() + bufferSeconds * 1000;
  } catch {
    return true;
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshPromise: Promise<string | null> | null = null;

export async function tryRefreshAccessToken(timeoutMs = 25000): Promise<string | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          // Somente desloga quando o servidor rejeita explicitamente o refresh token!
          // Nunca apaga a sessão em 502/503/504 (Render acordando) ou queda de rede.
          setStoredTokens(null, null);
          notifyAuthExpired();
          return null;
        }
        if (!res.ok) {
          return null;
        }
        const data = (await res.json()) as { accessToken: string; refreshToken: string };
        setStoredTokens(data.accessToken, data.refreshToken);
        return data.accessToken;
      } catch {
        // Offline ou timeout: preserva os tokens salvos no dispositivo
        return null;
      } finally {
        clearTimeout(timer);
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function refreshSessionInBackground(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const { accessToken, refreshToken } = getStoredTokens();
  if (!refreshToken) return;
  if (!isAccessTokenExpiringSoon(accessToken)) return;
  await tryRefreshAccessToken().catch(() => null);
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number; skipAuth?: boolean } = {},
): Promise<T> {
  const { timeoutMs = 25000, skipAuth = false, ...fetchOpts } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = new Headers(fetchOpts.headers);
  if (fetchOpts.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!skipAuth) {
    const { accessToken } = getStoredTokens();
    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }
  }

  try {
    let res = await fetch(`${API_BASE}${path}`, {
      ...fetchOpts,
      headers,
      signal: controller.signal,
    });

    if (res.status === 401 && !skipAuth && getStoredTokens().refreshToken) {
      const newToken = await tryRefreshAccessToken();
      if (newToken) {
        headers.set('Authorization', `Bearer ${newToken}`);
        res = await fetch(`${API_BASE}${path}`, {
          ...fetchOpts,
          headers,
          signal: controller.signal,
        });
      }
    }

    if (!res.ok) {
      let body: { error?: { code?: string; message?: string; details?: unknown } } = {};
      try {
        body = await res.json();
      } catch {
        // non-JSON response
      }
      throw new ApiError(
        res.status,
        body.error?.code ?? 'HTTP_ERROR',
        body.error?.message ?? `Erro na requisição (${res.status}).`,
        body.error?.details,
      );
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(0, 'TIMEOUT', 'Tempo limite esgotado ao comunicar com o servidor.');
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Sem conexão com o servidor no momento.');
  } finally {
    clearTimeout(timer);
  }
}

export { API_BASE };

// ---------- Validação de e-mail e recuperação de senha ----------

export interface AuthChurchSummary {
  id: string;
  name: string;
  slug?: string;
  city?: string | null;
  state?: string | null;
  logoUrl?: string | null;
  role: string;
}

export interface AuthUserSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  isPlatformAdmin: boolean;
}

export interface AuthSessionResponse {
  user: AuthUserSummary;
  churches: AuthChurchSummary[];
  accessToken: string;
  refreshToken: string;
  expiresAt?: string;
}

export interface RegisterPendingResponse {
  requiresEmailVerification: true;
  email: string;
  emailDelivered: boolean;
  message: string;
}

export function registerAccount(input: {
  name: string;
  email: string;
  password: string;
  churchName?: string;
}): Promise<RegisterPendingResponse> {
  return apiRequest<RegisterPendingResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
    skipAuth: true,
  });
}

export function loginAccount(email: string, password: string): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
    skipAuth: true,
  });
}

export function verifyEmail(email: string, code: string): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
    skipAuth: true,
  });
}

export function resendVerification(
  email: string,
): Promise<{ ok: true; message: string; emailDelivered?: boolean }> {
  return apiRequest('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipAuth: true,
  });
}

export function forgotPassword(email: string): Promise<{ ok: true; message: string }> {
  return apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipAuth: true,
  });
}

export function resetPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<{ ok: true; message: string }> {
  return apiRequest('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, code, newPassword }),
    skipAuth: true,
  });
}

/** Lê retryAfterSeconds dos detalhes de um erro 429 da API. */
export function getRetryAfterSeconds(err: unknown): number | null {
  if (err instanceof ApiError && err.details && typeof err.details === 'object') {
    const value = (err.details as { retryAfterSeconds?: unknown }).retryAfterSeconds;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

/** Lê o e-mail informado pela API quando o login exige confirmação de e-mail. */
export function getEmailNotVerifiedAddress(err: unknown): string | null {
  if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
    const details = err.details as { email?: unknown } | undefined;
    return typeof details?.email === 'string' ? details.email : '';
  }
  return null;
}

// ---------- Assistente de IA (Gemini) ----------

export function getAiStatus(): Promise<AiStatusResponse> {
  return apiRequest<AiStatusResponse>('/ai/status');
}

export function requestAiSuggestion(input: {
  churchId: string;
  sectorId?: string | null;
  title?: string | null;
  description: string;
  equipmentName?: string | null;
}): Promise<AiSuggestionResponse> {
  return apiRequest<AiSuggestionResponse>('/ai/suggest', {
    method: 'POST',
    body: JSON.stringify(input),
    timeoutMs: 45000,
  });
}

export function rewriteOccurrenceWithAi(occurrenceId: string): Promise<{ occurrence: RemoteOccurrenceAiFields & Record<string, unknown> }> {
  return apiRequest('/occurrences/' + encodeURIComponent(occurrenceId) + '/rewrite', {
    method: 'POST',
    timeoutMs: 45000,
  });
}

export interface RemoteOccurrenceAiFields {
  id: string;
  aiRewrittenDescription?: string | null;
  aiRewrittenSolution?: string | null;
  aiRewrittenAt?: string | null;
  aiModel?: string | null;
}

export interface AiMatchedProblem {
  problemId: string;
  procedureId: string | null;
  title: string;
  sectorId: string;
  sectorName: string;
  reason: string;
  confidence: 'alta' | 'media' | 'baixa';
}

export interface AiMatchProblemsResponse {
  matchedProblems: AiMatchedProblem[];
  summary: string;
  immediateSteps: string[];
  caution: string | null;
  source: 'ai' | 'fallback';
  model: string | null;
  fallbackReason: string | null;
}

export function matchProblemsWithAi(input: {
  churchId: string;
  sectorId: string;
  description: string;
}): Promise<AiMatchProblemsResponse> {
  return apiRequest<AiMatchProblemsResponse>('/ai/match-problems', {
    method: 'POST',
    body: JSON.stringify(input),
    timeoutMs: 45000,
  });
}

// ---------- Membros e administradores da igreja ----------

export interface ChurchMemberDTO {
  id: string;
  userId: string;
  name: string;
  email?: string;
  avatarUrl: string | null;
  role: string;
  isActive: boolean;
  createdAt: string;
}

export interface ChurchMembersResponse {
  data: ChurchMemberDTO[];
  adminCount: number;
  maxAdmins: number;
}

export interface PromoteChurchAdminResponse {
  promoted: boolean;
  transferred: boolean;
  targetRole: string;
  callerNewRole?: string;
  adminCount: number;
  maxAdmins: number;
}

export function listChurchMembers(churchId: string): Promise<ChurchMembersResponse> {
  return apiRequest<ChurchMembersResponse>('/churches/' + encodeURIComponent(churchId) + '/members');
}

export function promoteChurchMemberToAdmin(
  churchId: string,
  userId: string,
  transferFromSelf = false,
): Promise<PromoteChurchAdminResponse> {
  return apiRequest<PromoteChurchAdminResponse>(
    '/churches/' + encodeURIComponent(churchId) + '/members/' + encodeURIComponent(userId) + '/promote-admin',
    {
      method: 'POST',
      body: JSON.stringify({ transferFromSelf }),
    },
  );
}
