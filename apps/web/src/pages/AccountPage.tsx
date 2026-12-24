import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Building2, CheckCircle2, CloudUpload, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { db } from '../db/local-db';
import { apiRequest, setStoredTokens } from '../services/api';

interface AuthChurch {
  id: string;
  name: string;
  role: string;
}

interface AuthResponse {
  user: { id: string; name: string; email: string; isPlatformAdmin: boolean };
  churches: AuthChurch[];
  accessToken: string;
  refreshToken: string;
}

export function AccountPage() {
  const navigate = useNavigate();
  const { profile, updateProfile, triggerSync } = useApp();

  const [tab, setTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState(profile.displayName);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [churchName, setChurchName] = useState(profile.churchName);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Migration confirmation step
  const [pendingAuth, setPendingAuth] = useState<AuthResponse | null>(null);
  const [selectedChurchId, setSelectedChurchId] = useState('');
  const [newChurchName, setNewChurchName] = useState('');
  const [migrateConfirmed, setMigrateConfirmed] = useState(false);

  const localOnlyOccurrences = useLiveQuery(
    () => db.occurrences.filter((o) => !o.churchId && !o.deletedAt).toArray(),
    [],
    [],
  );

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

      // Mark local records as linked to the confirmed church while keeping originMode='local'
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
      churchName: targetChurch?.name ?? profile.churchName,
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
    setLoading(true);
    try {
      const endpoint = tab === 'login' ? '/auth/login' : '/auth/register';
      const body =
        tab === 'login'
          ? { email, password }
          : { name, email, password, ...(churchName.trim() ? { churchName: churchName.trim() } : {}) };
      const auth = await apiRequest<AuthResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
        skipAuth: true,
      });
      setStoredTokens(auth.accessToken, auth.refreshToken);

      // If user has local simplified records OR multiple/zero churches, show confirmation screen!
      if (localOnlyOccurrences.length > 0 || auth.churches.length !== 1) {
        setPendingAuth(auth);
        setSelectedChurchId(auth.churches[0]?.id ?? '');
      } else {
        await finalizeAuth(auth, auth.churches[0] ?? null, false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuth: true,
      });
      setInfoMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar recuperação.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmChurchAndMigrate() {
    if (!pendingAuth) return;
    setError('');
    setLoading(true);
    try {
      let targetChurch = pendingAuth.churches.find((c) => c.id === selectedChurchId) ?? null;

      if (!targetChurch && newChurchName.trim().length >= 2) {
        const created = await apiRequest<AuthChurch>('/churches', {
          method: 'POST',
          body: JSON.stringify({ name: newChurchName.trim() }),
        });
        targetChurch = { id: created.id, name: created.name, role: 'owner' };
      }

      if (!targetChurch) {
        setError('Selecione uma igreja ou crie uma nova para continuar.');
        return;
      }

      await finalizeAuth(pendingAuth, targetChurch, migrateConfirmed && localOnlyOccurrences.length > 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao associar igreja.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="flex items-center gap-3 px-4 py-4 bg-white border-b border-slate-200 sticky top-0 z-10">
        <button
          type="button"
          aria-label="Voltar"
          onClick={() => navigate(-1)}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold text-[#0F172A] leading-tight">Conta da igreja</h1>
          <p className="text-xs text-slate-500">Autenticação segura e sincronização em equipe</p>
        </div>
      </header>

      <div className="w-full max-w-md mx-auto px-4 py-6 space-y-5">
        {!pendingAuth ? (
          <>
            <div className="grid grid-cols-3 p-1 bg-slate-200/70 rounded-2xl text-xs font-bold">
              {(['login', 'register', 'forgot'] as const).map((t) => (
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
                  {t === 'login' ? 'Entrar' : t === 'register' ? 'Criar conta' : 'Recuperar'}
                </button>
              ))}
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

            {tab !== 'forgot' ? (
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
                </div>

                {tab === 'register' && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[#0F172A]">
                      Nome da igreja (opcional para criar agora)
                    </label>
                    <input
                      type="text"
                      value={churchName}
                      onChange={(e) => setChurchName(e.target.value)}
                      placeholder="Ex.: Igreja Batista Central"
                      className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                    />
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
              </form>
            ) : (
              <form
                onSubmit={(e) => void handleForgot(e)}
                className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
              >
                <p className="text-sm text-slate-600 leading-relaxed">
                  Informe seu e-mail cadastrado para solicitar a redefinição de senha.
                </p>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@suaigreja.org"
                  className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#0A58CA] text-white font-semibold text-sm cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Enviando...' : 'Solicitar recuperação'}
                </button>
              </form>
            )}

            <div className="rounded-2xl bg-[#EAF2FC] border border-[#C7DCF7] p-4 flex items-start gap-3 text-xs text-slate-700 leading-relaxed">
              <ShieldCheck className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
              <span>
                Os dados da sua igreja ficam isolados de outras organizações. Caso você tenha
                registros do acesso simplificado neste aparelho, pediremos sua confirmação antes de
                associá-los a uma igreja.
              </span>
            </div>
          </>
        ) : (
          /* Confirmation step for church selection & optional local record migration */
          <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-5 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#E6F4EA] text-[#137333] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-bold text-base text-[#0F172A]">Bem-vindo, {pendingAuth.user.name}</h2>
                <p className="text-xs text-slate-500">Confirme qual igreja você deseja acessar</p>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            {pendingAuth.churches.length > 0 && (
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-slate-500">Suas igrejas</label>
                {pendingAuth.churches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedChurchId(c.id)}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-center gap-3 cursor-pointer ${
                      selectedChurchId === c.id
                        ? 'border-2 border-[#0A58CA] bg-[#EAF2FC]/60'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <Building2 className="w-5 h-5 text-[#102A4C]" />
                    <div>
                      <div className="text-sm font-bold text-[#0F172A]">{c.name}</div>
                      <div className="text-xs text-slate-500">Papel: {c.role}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase text-slate-500">
                {pendingAuth.churches.length > 0 ? 'Ou criar outra igreja' : 'Criar nova igreja'}
              </label>
              <input
                type="text"
                value={newChurchName}
                onChange={(e) => {
                  setNewChurchName(e.target.value);
                  if (e.target.value.trim()) setSelectedChurchId('');
                }}
                placeholder="Nome da igreja"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            {localOnlyOccurrences.length > 0 && (
              <label className="flex items-start gap-3 p-4 rounded-xl bg-[#FDF6E7] border border-[#F3DFB5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={migrateConfirmed}
                  onChange={(e) => setMigrateConfirmed(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#102A4C]"
                />
                <div className="text-xs text-[#4A2E00] leading-relaxed">
                  <strong className="inline-flex items-center gap-1 font-bold">
                    <CloudUpload className="w-3.5 h-3.5" />
                    Encontramos {localOnlyOccurrences.length} ocorrência(s) local(is)
                  </strong>
                  <p className="mt-1">
                    Confirmo que desejo associar e enviar esses registros do acesso simplificado
                    para a igreja selecionada acima (preservando a origem local).
                  </p>
                </div>
              </label>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleConfirmChurchAndMigrate()}
              className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-sm cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Confirmando...' : 'Confirmar e entrar'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
