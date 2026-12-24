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
