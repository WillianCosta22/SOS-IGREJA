import {
  CHURCH_ROLE_LABELS,
  JOIN_REQUEST_STATUS_LABELS,
  type ChurchRole,
  type JoinRequestStatus,
} from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  CloudUpload,
  Plus,
  Search,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ImageUploadField } from '../components/ImageUploadField';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { useApp } from '../context/AppContext';
import { db } from '../db/local-db';
import {
  apiRequest,
  getEmailNotVerifiedAddress,
  getStoredTokens,
  setStoredTokens,
} from '../services/api';
import { Link } from 'react-router-dom';
import { resetLocalDataIfDifferentUser } from '../utils/auth-session';

interface AuthChurch {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  logoUrl?: string | null;
  role: string;
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  isPlatformAdmin: boolean;
}

interface AuthResponse {
  user: AuthUser;
  churches: AuthChurch[];
  accessToken?: string;
  refreshToken?: string;
}

interface SearchChurchItem {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  logoUrl: string | null;
  relation: 'member' | 'pending' | 'none';
  role: string | null;
  pendingRequestId: string | null;
}

interface MyJoinRequestItem {
  id: string;
  churchId: string;
  status: JoinRequestStatus;
  message: string | null;
  createdAt: string;
  church: {
    id: string;
    name: string;
    city: string | null;
    state: string | null;
    logoUrl: string | null;
  };
}

function ChurchLogoThumb({ logoUrl, name }: { logoUrl?: string | null; name: string }) {
  return (
    <div className="w-11 h-11 rounded-xl bg-[#EAF2FC] border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
      {logoUrl ? (
        <img src={logoUrl} alt={name} className="w-full h-full object-cover" />
      ) : (
        <Building2 className="w-5 h-5 text-[#102A4C]" />
      )}
    </div>
  );
}

export function AccountPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { profile, isAuthenticated, isOnline, updateProfile, triggerSync } = useApp();

  const initialTabParam = searchParams.get('tab');
  const [tab, setTab] = useState<'login' | 'register'>(
    initialTabParam === 'register' ? 'register' : 'login',
  );
  const [name, setName] = useState(profile.displayName);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [churchName, setChurchName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState(
    searchParams.get('senha') === 'redefinida'
      ? 'Senha redefinida com sucesso. Agora você pode entrar com a nova senha.'
      : '',
  );
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState('');

  // Authenticated church hub state
  const [pendingAuth, setPendingAuth] = useState<AuthResponse | null>(null);
  const [offlineHubFallback, setOfflineHubFallback] = useState(false);
  const [hubTab, setHubTab] = useState<'mine' | 'search' | 'create'>('mine');
  const [selectedChurchId, setSelectedChurchId] = useState('');
  const [migrateConfirmed, setMigrateConfirmed] = useState(false);

  // Create church form
  const [newChurchName, setNewChurchName] = useState('');
  const [newChurchCity, setNewChurchCity] = useState('');
  const [newChurchState, setNewChurchState] = useState('');
  const [newChurchLogoUrl, setNewChurchLogoUrl] = useState<string | null>(null);

  // Search churches & join requests
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchChurchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [myRequests, setMyRequests] = useState<MyJoinRequestItem[]>([]);
  const [requestBusyChurchId, setRequestBusyChurchId] = useState<string | null>(null);

  const localOnlyOccurrences = useLiveQuery(
    () => db.occurrences.filter((o) => !o.churchId && !o.deletedAt).toArray(),
    [],
    [],
  );

  const loadSearchChurches = useCallback(async (q: string) => {
    setSearching(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const res = await apiRequest<{ data: SearchChurchItem[] }>(`/churches/search${qs}`);
      setSearchResults(res.data);
    } catch {
      // Ignore search failure offline
    } finally {
      setSearching(false);
    }
  }, []);

  const loadMyRequests = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: MyJoinRequestItem[] }>('/users/me/join-requests');
      setMyRequests(res.data);
    } catch {
      // Ignore offline
    }
  }, []);

  // If user is already authenticated when opening /conta, load church hub directly
  useEffect(() => {
    const { accessToken, refreshToken } = getStoredTokens();
    if (!isAuthenticated || (!accessToken && !refreshToken) || pendingAuth) return;
    if (!isOnline) {
      setOfflineHubFallback(true);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setOfflineHubFallback(false);
      try {
        const me = await apiRequest<{ user: AuthUser; churches: AuthChurch[] }>('/users/me');
        if (cancelled) return;
        setPendingAuth({ user: me.user, churches: me.churches });
        setSelectedChurchId(profile.activeChurchId ?? me.churches[0]?.id ?? '');
        setHubTab(me.churches.length > 0 ? 'mine' : 'search');
        void loadMyRequests();
        void loadSearchChurches('');
      } catch {
        if (!cancelled) setOfflineHubFallback(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isOnline, profile.activeChurchId, pendingAuth, loadMyRequests, loadSearchChurches]);

  async function finalizeAuth(
    auth: AuthResponse,
    targetChurch: AuthChurch | null,
    shouldMigrateLocal: boolean,
  ) {
    if (shouldMigrateLocal && targetChurch && localOnlyOccurrences.length > 0) {
      const occIds = new Set(localOnlyOccurrences.map((o) => o.id));
      const sessions = await db.diagnosticSessions.filter((s) => occIds.has(s.occurrenceId)).toArray();
      const sessIds = new Set(sessions.map((s) => s.id));
      const answers = await db.diagnosticAnswers.filter((a) => sessIds.has(a.sessionId)).toArray();
      const events = await db.occurrenceEvents.filter((e) => occIds.has(e.occurrenceId)).toArray();

      await apiRequest('/auth/migrate-local', {
        method: 'POST',
        body: JSON.stringify({
          churchId: targetChurch.id,
          confirmed: true,
          occurrences: localOnlyOccurrences,
          diagnosticSessions: sessions,
          diagnosticAnswers: answers,
          occurrenceEvents: events,
        }),
      });

      await db.transaction(
        'rw',
        [db.occurrences, db.diagnosticSessions, db.diagnosticAnswers, db.occurrenceEvents],
        async () => {
          for (const o of localOnlyOccurrences) {
            await db.occurrences.update(o.id, { churchId: targetChurch.id, syncStatus: 'synced' });
          }
          for (const s of sessions) {
            await db.diagnosticSessions.update(s.id, { churchId: targetChurch.id, syncStatus: 'synced' });
          }
          for (const a of answers) {
            await db.diagnosticAnswers.update(a.id, { churchId: targetChurch.id, syncStatus: 'synced' });
          }
          for (const e of events) {
            await db.occurrenceEvents.update(e.id, { churchId: targetChurch.id, syncStatus: 'synced' });
          }
        },
      );
    }

    await updateProfile({
      displayName: auth.user.name,
      avatarUrl: auth.user.avatarUrl ?? null,
      churchName: targetChurch?.name ?? '',
      activeChurchLogoUrl: targetChurch?.logoUrl ?? null,
      mode: 'authenticated',
      activeChurchId: targetChurch?.id ?? null,
      activeChurchRole: targetChurch?.role ?? null,
      userId: auth.user.id,
      userEmail: auth.user.email,
      isPlatformAdmin: auth.user.isPlatformAdmin,
      onboardingCompleted: true,
    });

    void triggerSync(true);
    navigate('/', { replace: true });
  }

  async function handleLoginOrRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setPendingVerificationEmail('');
    setLoading(true);
    try {
      const endpoint = tab === 'login' ? '/auth/login' : '/auth/register';
      const body =
        tab === 'login'
          ? { email, password }
          : { name, email, password, ...(churchName.trim() ? { churchName: churchName.trim() } : {}) };

      if (tab === 'register') {
        const pending = await apiRequest<{ requiresEmailVerification?: boolean; email?: string }>(
          endpoint,
          { method: 'POST', body: JSON.stringify(body), skipAuth: true },
        );
        const targetEmail = (pending.email ?? email).trim().toLowerCase();
        navigate('/verificar-email?email=' + encodeURIComponent(targetEmail));
        return;
      }

      const auth = await apiRequest<AuthResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
        skipAuth: true,
      });
      if (auth.accessToken && auth.refreshToken) {
        setStoredTokens(auth.accessToken, auth.refreshToken);
      }
      await resetLocalDataIfDifferentUser(auth.user.id);

      if (localOnlyOccurrences.length > 0 || auth.churches.length !== 1) {
        setPendingAuth(auth);
        setSelectedChurchId(auth.churches[0]?.id ?? '');
        setHubTab(auth.churches.length > 0 ? 'mine' : 'search');
        void loadMyRequests();
        void loadSearchChurches('');
      } else {
        await finalizeAuth(auth, auth.churches[0] ?? null, false);
      }
    } catch (err) {
      const notVerifiedEmail = getEmailNotVerifiedAddress(err);
      if (notVerifiedEmail !== null) {
        const targetEmail = (notVerifiedEmail || email).trim().toLowerCase();
        setPendingVerificationEmail(targetEmail);
        setError('Confirme seu e-mail para continuar. Enviamos um código de 6 dígitos para você.');
        return;
      }
      setError(err instanceof Error ? err.message : 'Erro ao autenticar.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectExistingChurch() {
    if (!pendingAuth) return;
    setError('');
    const targetChurch = pendingAuth.churches.find((c) => c.id === selectedChurchId) ?? null;
    if (!targetChurch) {
      setError('Selecione uma das suas igrejas para continuar.');
      return;
    }
    setLoading(true);
    try {
      await finalizeAuth(
        pendingAuth,
        targetChurch,
        migrateConfirmed && localOnlyOccurrences.length > 0,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao selecionar igreja.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateChurch(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingAuth) return;
    if (newChurchName.trim().length < 2) {
      setError('Informe o nome da igreja (mínimo 2 caracteres).');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const created = await apiRequest<AuthChurch>('/churches', {
        method: 'POST',
        body: JSON.stringify({
          name: newChurchName.trim(),
          city: newChurchCity.trim() || null,
          state: newChurchState.trim().toUpperCase() || null,
          logoUrl: newChurchLogoUrl,
        }),
      });
      const targetChurch: AuthChurch = {
        id: created.id,
        name: created.name,
        city: created.city ?? null,
        state: created.state ?? null,
        logoUrl: created.logoUrl ?? null,
        role: 'owner',
      };
      await finalizeAuth(
        pendingAuth,
        targetChurch,
        migrateConfirmed && localOnlyOccurrences.length > 0,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar igreja.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestJoin(churchId: string) {
    setError('');
    setInfoMsg('');
    setRequestBusyChurchId(churchId);
    try {
      await apiRequest(`/churches/${churchId}/join-requests`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setInfoMsg('Solicitação enviada! O responsável da igreja receberá o pedido para aprovação.');
      await Promise.all([loadSearchChurches(searchQuery), loadMyRequests()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar solicitação.');
    } finally {
      setRequestBusyChurchId(null);
    }
  }

  async function handleCancelRequest(churchId: string) {
    setError('');
    setInfoMsg('');
    setRequestBusyChurchId(churchId);
    try {
      await apiRequest(`/churches/${churchId}/join-requests/me`, {
        method: 'DELETE',
      });
      setInfoMsg('Solicitação cancelada.');
      await Promise.all([loadSearchChurches(searchQuery), loadMyRequests()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível cancelar solicitação.');
    } finally {
      setRequestBusyChurchId(null);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="flex items-center gap-3 px-4 py-4 bg-white border-b border-slate-200 sticky top-0 z-10">
        {isAuthenticated && (
          <button
            type="button"
            aria-label="Voltar"
            onClick={() => navigate('/')}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <div>
          <h1 className="text-lg font-bold text-[#0F172A] leading-tight">
            {pendingAuth ? 'Grupos / Igrejas' : 'Conta da igreja'}
          </h1>
          <p className="text-xs text-slate-500">
            {pendingAuth
              ? 'Escolha sua igreja, pesquise um grupo ou crie o seu'
              : 'Autenticação segura e sincronização em equipe'}
          </p>
        </div>
      </header>

      <div className="w-full max-w-md mx-auto px-4 py-6 space-y-5">
        {!pendingAuth && offlineHubFallback && isAuthenticated ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="space-y-1">
              <div className="text-base font-bold text-[#0F172A]">
                Conectado como {profile.displayName || profile.userEmail}
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Seu login continua salvo neste dispositivo. Para trocar, buscar ou criar igrejas,
                conecte-se à internet e tente novamente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/', { replace: true })}
              className="w-full h-11 rounded-xl bg-[#102A4C] text-white font-semibold text-sm cursor-pointer"
            >
              Voltar ao início
            </button>
          </div>
        ) : !pendingAuth ? (
          <>
            <div className="grid grid-cols-2 p-1 bg-slate-200/70 rounded-2xl text-xs font-bold">
              {(['login', 'register'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t);
                    setError('');
                    setInfoMsg('');
                  }}
                  className={`py-2.5 rounded-xl transition cursor-pointer ${
                    tab === t ? 'bg-white text-[#102A4C] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t === 'login' ? 'Entrar' : 'Criar conta'}
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 font-medium space-y-2">
                <p>{error}</p>
                {pendingVerificationEmail && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate('/verificar-email?email=' + encodeURIComponent(pendingVerificationEmail))
                    }
                    className="h-9 px-3 rounded-lg bg-[#102A4C] text-white text-xs font-bold cursor-pointer"
                  >
                    Confirmar meu e-mail
                  </button>
                )}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-xl bg-[#EAF2FC] border border-[#BFDBFE] p-3 text-sm text-[#102A4C] font-medium">
                {infoMsg}
              </div>
            )}

            {(
              <>
              <form
                onSubmit={(e) => void handleLoginOrRegister(e)}
                className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
              >
                {tab === 'register' && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[#0F172A]">Nome completo</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Seu nome"
                      className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#0F172A]">E-mail</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@suaigreja.org"
                    className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#0F172A]">Senha</label>
                  <input
                    type="password"
                    required
                    minLength={tab === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === 'register' ? 'Mínimo 8 caracteres' : 'Sua senha'}
                    className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                  />
                  {tab === 'register' && <PasswordStrengthMeter password={password} />}
                </div>

                {tab === 'register' && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[#0F172A]">
                      Nome da igreja (opcional)
                    </label>
                    <input
                      type="text"
                      value={churchName}
                      onChange={(e) => setChurchName(e.target.value)}
                      placeholder="Deixe vazio para buscar sua igreja depois"
                      className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                    />
                    <p className="text-xs text-slate-500">
                      Se sua igreja já existe na plataforma, deixe em branco para pesquisar e pedir
                      entrada após o cadastro.
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-base transition cursor-pointer disabled:opacity-60"
                >
                  {loading
                    ? 'Aguarde...'
                    : tab === 'login'
                      ? 'Entrar na conta'
                      : 'Criar conta gratuita'}
                </button>

                {tab === 'login' && (
                  <div className="text-center">
                    <Link
                      to={'/esqueci-senha' + (email.trim() ? '?email=' + encodeURIComponent(email.trim().toLowerCase()) : '')}
                      className="text-sm font-semibold text-[#0A58CA] hover:underline"
                    >
                      Esqueci minha senha
                    </Link>
                  </div>
                )}
              </form>
              </>
            )}

            <div className="rounded-2xl bg-white border border-slate-200 p-4 flex items-start gap-3 text-xs text-slate-600">
              <ShieldCheck className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Seu login fica salvo neste dispositivo (inclusive offline) até você clicar em Sair. Cada igreja possui dados isolados e você só sincroniza com igrejas das quais faz
                parte e após aprovação do responsável.
              </p>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[#137333] font-bold text-sm px-1">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span className="truncate">Conectado como {pendingAuth.user.name}</span>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 font-medium">
                {error}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-xl bg-[#EAF2FC] border border-[#BFDBFE] p-3 text-sm text-[#102A4C] font-medium">
                {infoMsg}
              </div>
            )}

            {/* Hub Navigation Tabs */}
            <div className="grid grid-cols-3 p-1 bg-slate-200/70 rounded-2xl text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setHubTab('mine');
                  setError('');
                }}
                className={`py-2.5 rounded-xl transition cursor-pointer ${
                  hubTab === 'mine' ? 'bg-white text-[#102A4C] shadow-xs' : 'text-slate-600'
                }`}
              >
                Minhas ({pendingAuth.churches.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setHubTab('search');
                  setError('');
                  void loadSearchChurches(searchQuery);
                }}
                className={`py-2.5 rounded-xl transition cursor-pointer ${
                  hubTab === 'search' ? 'bg-white text-[#102A4C] shadow-xs' : 'text-slate-600'
                }`}
              >
                Buscar igreja
              </button>
              <button
                type="button"
                onClick={() => {
                  setHubTab('create');
                  setError('');
                }}
                className={`py-2.5 rounded-xl transition cursor-pointer ${
                  hubTab === 'create' ? 'bg-white text-[#102A4C] shadow-xs' : 'text-slate-600'
                }`}
              >
                Criar grupo
              </button>
            </div>

            {/* Optional Local Data Migration Banner */}
            {localOnlyOccurrences.length > 0 && (
              <div className="rounded-2xl bg-[#EAF2FC] border border-[#BFDBFE] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#102A4C]">
                  <CloudUpload className="w-4 h-4" />
                  {localOnlyOccurrences.length} registro(s) local(is) encontrado(s)
                </div>
                <label className="flex items-start gap-2.5 text-xs text-[#102A4C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={migrateConfirmed}
                    onChange={(e) => setMigrateConfirmed(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded"
                  />
                  <span>
                    Migrar esses registros locais para a igreja que eu selecionar ou criar agora.
                  </span>
                </label>
              </div>
            )}

            {/* Tab 1: My Churches */}
            {hubTab === 'mine' && (
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
                {pendingAuth.churches.length > 0 ? (
                  <>
                    <p className="text-xs font-semibold text-slate-500">
                      Selecione a igreja ativa neste dispositivo:
                    </p>
                    <div className="space-y-2">
                      {pendingAuth.churches.map((c) => {
                        const roleText =
                          c.role in CHURCH_ROLE_LABELS
                            ? CHURCH_ROLE_LABELS[c.role as ChurchRole]
                            : c.role;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedChurchId(c.id)}
                            className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition cursor-pointer ${
                              selectedChurchId === c.id
                                ? 'border-[#0A58CA] bg-[#EAF2FC]'
                                : 'border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <ChurchLogoThumb logoUrl={c.logoUrl} name={c.name} />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-[#0F172A] truncate">
                                {c.name}
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                {roleText}
                                {c.city ? ` • ${c.city}${c.state ? `/${c.state}` : ''}` : ''}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={loading || !selectedChurchId}
                      onClick={() => void handleSelectExistingChurch()}
                      className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-sm cursor-pointer disabled:opacity-60"
                    >
                      {loading ? 'Aplicando...' : 'Entrar nesta igreja'}
                    </button>
                  </>
                ) : (
                  <div className="space-y-3 text-center py-2">
                    <p className="text-sm text-slate-600">
                      Você ainda não faz parte de nenhuma igreja.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setHubTab('search');
                          void loadSearchChurches(searchQuery);
                        }}
                        className="flex-1 h-11 rounded-xl bg-[#102A4C] text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Search className="w-4 h-4" />
                        Pesquisar igreja
                      </button>
                      <button
                        type="button"
                        onClick={() => setHubTab('create')}
                        className="flex-1 h-11 rounded-xl border border-slate-200 text-[#0F172A] font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Criar minha igreja
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Search Churches */}
            {hubTab === 'search' && (
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadSearchChurches(searchQuery);
                  }}
                  className="flex gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar por nome ou cidade..."
                      className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching}
                    className="h-11 px-4 rounded-xl bg-[#102A4C] text-white font-semibold text-xs cursor-pointer disabled:opacity-60"
                  >
                    {searching ? '...' : 'Buscar'}
                  </button>
                </form>

                {searchResults.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-4">
                    {searching
                      ? 'Buscando igrejas...'
                      : 'Nenhuma igreja encontrada com esse termo.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {searchResults.map((c) => {
                      const busy = requestBusyChurchId === c.id;
                      return (
                        <div
                          key={c.id}
                          className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ChurchLogoThumb logoUrl={c.logoUrl} name={c.name} />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#0F172A] truncate">
                                {c.name}
                              </div>
                              {c.city && (
                                <div className="text-xs text-slate-500 truncate">
                                  {c.city}
                                  {c.state ? `/${c.state}` : ''}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0">
                            {c.relation === 'member' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Membro
                              </span>
                            ) : c.relation === 'pending' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleCancelRequest(c.id)}
                                className="h-9 px-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Clock className="w-3.5 h-3.5" />
                                Cancelar
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRequestJoin(c.id)}
                                className="h-9 px-3 rounded-xl bg-[#0A58CA] hover:bg-[#0847a3] text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Solicitar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Create New Church */}
            {hubTab === 'create' && (
              <form
                onSubmit={(e) => void handleCreateChurch(e)}
                className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ao criar um grupo, você se torna o <strong>responsável (root)</strong> da igreja e
                  poderá aprovar ou recusar novos membros.
                </p>

                <ImageUploadField
                  variant="logo"
                  compact
                  label="Logo da igreja (opcional)"
                  value={newChurchLogoUrl}
                  fallbackText={newChurchName || 'I'}
                  onChange={(url) => setNewChurchLogoUrl(url)}
                  helperText="Aparecerá na busca de grupos para os demais membros."
                />

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#0F172A]">Nome da igreja</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newChurchName}
                    onChange={(e) => setNewChurchName(e.target.value)}
                    placeholder="Ex.: Igreja Batista Central"
                    className="w-full h-11 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1.5">
                    <label className="text-xs font-semibold text-[#0F172A]">Cidade (opcional)</label>
                    <input
                      type="text"
                      value={newChurchCity}
                      onChange={(e) => setNewChurchCity(e.target.value)}
                      placeholder="Ex.: Salvador"
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#0F172A]">UF</label>
                    <input
                      type="text"
                      maxLength={2}
                      value={newChurchState}
                      onChange={(e) => setNewChurchState(e.target.value.toUpperCase())}
                      placeholder="BA"
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-sm cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Criando igreja...' : 'Criar igreja como responsável'}
                </button>
              </form>
            )}

            {/* User's Join Requests History */}
            {myRequests.length > 0 && (
              <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs">
                <h2 className="text-sm font-bold text-[#0F172A]">Minhas solicitações</h2>
                <div className="space-y-2">
                  {myRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ChurchLogoThumb logoUrl={req.church.logoUrl} name={req.church.name} />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0F172A] truncate">
                            {req.church.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {JOIN_REQUEST_STATUS_LABELS[req.status] ?? req.status}
                          </div>
                        </div>
                      </div>
                      {req.status === 'pending' ? (
                        <button
                          type="button"
                          disabled={requestBusyChurchId === req.churchId}
                          onClick={() => void handleCancelRequest(req.churchId)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer shrink-0"
                        >
                          Cancelar
                        </button>
                      ) : req.status === 'rejected' ? (
                        <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#137333] shrink-0" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Allow continuing without a church while waiting for approval */}
            {pendingAuth.churches.length === 0 && (
              <button
                type="button"
                onClick={() => void finalizeAuth(pendingAuth, null, false)}
                className="w-full h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                Continuar sem igreja por enquanto
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
