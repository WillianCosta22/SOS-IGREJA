import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Bell,
  CloudUpload,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConnectivityBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db } from '../db/local-db';
import { apiRequest, getStoredTokens, setStoredTokens } from '../services/api';
import { resolveConflictLocal } from '../services/sync';
import { formatDateTimeBr } from '../utils/format';

export function ProfilePage() {
  const {
    profile,
    updateProfile,
    indicator,
    pendingSyncCount,
    unresolvedConflictsCount,
    isSyncing,
    lastSyncAt,
    lastSyncError,
    triggerSync,
    storageStatus,
  } = useApp();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [churchName, setChurchName] = useState(profile.churchName);
  const [savedFeedback, setSavedFeedback] = useState('');
  const [syncMessage, setSyncMessage] = useState('');

  const conflicts = useLiveQuery(
    () => db.syncConflicts.filter((c) => !c.resolved).toArray(),
    [],
    [],
  );

  useEffect(() => {
    setDisplayName(profile.displayName);
    setChurchName(profile.churchName);
  }, [profile.displayName, profile.churchName]);

  const initial = (profile.displayName || profile.userEmail || 'S').charAt(0).toUpperCase();

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await updateProfile({
      displayName: displayName.trim(),
      churchName: profile.mode === 'authenticated' ? profile.churchName : churchName.trim(),
    });
    if (profile.mode === 'authenticated' && displayName.trim().length >= 2) {
      try {
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: JSON.stringify({ name: displayName.trim() }),
        });
      } catch {
        // Offline ok; local name updated
      }
    }
    setSavedFeedback('Alterações salvas com sucesso.');
    setTimeout(() => setSavedFeedback(''), 3000);
  }

  async function handleManualSync() {
    setSyncMessage('');
    const res = await triggerSync(true);
    if (res.status === 'offline') {
      setSyncMessage('Sem conexão no momento. Seus dados continuam salvos localmente.');
    } else if (res.status === 'unauthenticated') {
      setSyncMessage(
        res.catalogUpdated
          ? 'Catálogo atualizado! Faça login para sincronizar ocorrências com uma igreja.'
          : 'Entre em uma conta da igreja para sincronizar ocorrências na nuvem.',
      );
    } else if (res.status === 'ok') {
      setSyncMessage(
        `Sincronização concluída: ${res.pushedCount} enviado(s), ${res.pulledCount} recebido(s)${
          res.conflictsCount > 0 ? `, ${res.conflictsCount} conflito(s)` : ''
        }.`,
      );
    } else {
      setSyncMessage(res.error ?? 'Falha ao sincronizar.');
    }
  }

  async function handleLogout() {
    const { refreshToken } = getStoredTokens();
    if (refreshToken) {
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
        skipAuth: true,
      }).catch(() => undefined);
    }
    setStoredTokens(null, null);
    await updateProfile({
      mode: 'simplified',
      activeChurchId: null,
      activeChurchRole: null,
      userId: null,
      userEmail: null,
      isPlatformAdmin: false,
    });
  }

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="px-4 pt-6 pb-4 lg:px-8 bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto">
          <h1 className="text-xl lg:text-2xl font-bold text-[#0F172A]">Perfil</h1>
          <p className="text-sm text-slate-500 mt-0.5">Suas informações e preferências</p>
        </div>
      </header>

      <div className="px-4 py-5 lg:px-8 max-w-3xl mx-auto space-y-5">
        {/* Identity Card — matching prototype screen 10 */}
        <section className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-[#EAF2FC] text-[#102A4C] font-bold text-2xl flex items-center justify-center shrink-0">
              {initial}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-[#0F172A] truncate">
                {profile.displayName || 'Voluntário'}
              </h2>
              <p className="text-sm text-slate-500 truncate">
                {profile.churchName || 'Igreja não informada'}
              </p>
              {profile.userEmail && (
                <p className="text-xs text-slate-400 truncate">{profile.userEmail}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#0A58CA] text-white">
              <User className="w-3.5 h-3.5" />
              {profile.mode === 'authenticated'
                ? `Conta autenticada (${profile.activeChurchRole ?? 'membro'})`
                : 'Acesso simplificado'}
            </span>
            <ConnectivityBadge indicator={indicator} pendingCount={pendingSyncCount} />
          </div>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="profileName" className="block text-sm font-semibold text-[#0F172A]">
                Nome ou apelido
              </label>
              <input
                id="profileName"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profileChurch" className="block text-sm font-semibold text-[#0F172A]">
                Igreja associada
              </label>
              <input
                id="profileChurch"
                type="text"
                disabled={profile.mode === 'authenticated'}
                value={churchName}
                onChange={(e) => setChurchName(e.target.value)}
                className="w-full h-12 px-4 rounded-xl bg-white disabled:bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
              />
            </div>

            {savedFeedback && (
              <p className="text-xs font-semibold text-[#137333]">{savedFeedback}</p>
            )}

            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Salvar alterações
            </button>

            {profile.mode !== 'authenticated' ? (
              <button
                type="button"
                onClick={() => navigate('/conta')}
                className="w-full h-12 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Entrar ou criar conta
              </button>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/conta')}
                  className="flex-1 h-11 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0F172A] font-semibold text-sm cursor-pointer"
                >
                  Trocar igreja / Migrar dados locais
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-4 h-11 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sair
                </button>
              </div>
            )}
          </form>
        </section>

        {/* Sync Status Card */}
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CloudUpload className="w-5 h-5 text-[#0A58CA]" />
              <h2 className="font-bold text-base text-[#0F172A]">Sincronização</h2>
            </div>
            <span className="text-xs text-slate-500">
              {pendingSyncCount} pendente(s)
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            {lastSyncAt
              ? `Última sincronização: ${formatDateTimeBr(lastSyncAt)}.`
              : 'Nenhuma sincronização com a nuvem concluída ainda.'}{' '}
            A sincronização ocorre apenas com o aplicativo aberto — sem consumo contínuo em segundo plano.
          </p>

          {(syncMessage || lastSyncError) && (
            <p className="text-xs font-medium text-[#102A4C] bg-[#EAF2FC] rounded-xl p-3">
              {syncMessage || lastSyncError}
            </p>
          )}

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void handleManualSync()}
            className="w-full h-11 rounded-xl border border-[#0A58CA]/40 text-[#0A58CA] hover:bg-[#EAF2FC] font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Sincronizando...' : 'Sincronizar agora'}
          </button>
        </section>

        {/* Conflicts Resolver */}
        {unresolvedConflictsCount > 0 && (
          <section className="rounded-2xl bg-amber-50 border border-amber-300 p-5 space-y-3">
            <div className="flex items-center gap-2 text-amber-900 font-bold">
              <AlertTriangle className="w-5 h-5" />
              {unresolvedConflictsCount} conflito(s) de sincronização
            </div>
            <p className="text-xs text-amber-900">
              Alguns registros foram modificados em outro dispositivo. Nenhum dado foi sobrescrito
              silenciosamente. Escolha qual versão deseja manter:
            </p>
            <div className="space-y-3">
              {conflicts.map((c) => (
                <div key={c.id} className="rounded-xl bg-white border border-amber-200 p-3 space-y-2">
                  <div className="text-xs font-bold text-[#0F172A]">
                    {c.entityType} • {c.message}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void resolveConflictLocal(c.id, 'keep_local').then(() => triggerSync(true))
                      }
                      className="flex-1 h-9 rounded-lg bg-[#102A4C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Manter minha versão
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveConflictLocal(c.id, 'accept_server')}
                      className="flex-1 h-9 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Aceitar da nuvem
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interface Preferences — matching prototype screen 10 */}
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
          <h2 className="font-bold text-base text-[#0F172A]">Preferências de interface</h2>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Bell className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-[#0F172A]">Avisos durante o culto</div>
                <p className="text-xs text-slate-500">
                  Lembretes discretos para conferir equipamentos antes do evento.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={profile.serviceAlertsEnabled}
              onClick={() => void updateProfile({ serviceAlertsEnabled: !profile.serviceAlertsEnabled })}
              className={`w-12 h-7 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                profile.serviceAlertsEnabled ? 'bg-[#102A4C]' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  profile.serviceAlertsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-[#0F172A]">Animações reduzidas</div>
                <p className="text-xs text-slate-500">
                  Deixa as transições mais rápidas e diretas.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={profile.reducedMotion}
              onClick={() => void updateProfile({ reducedMotion: !profile.reducedMotion })}
              className={`w-12 h-7 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                profile.reducedMotion ? 'bg-[#102A4C]' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  profile.reducedMotion ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </section>

        {/* Storage status */}
        {storageStatus && (
          <section className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center gap-3 text-xs text-slate-600">
            <HardDrive className="w-5 h-5 text-[#102A4C] shrink-0" />
            <div>
              <div className="font-bold text-[#0F172A]">Armazenamento offline</div>
              <div>
                {storageStatus.persisted
                  ? 'Armazenamento persistente ativo no dispositivo.'
                  : 'Armazenamento local ativo (IndexedDB).'}
              </div>
            </div>
          </section>
        )}

        {/* Admin link (only shown to authorized admins) */}
        {profile.isPlatformAdmin && (
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="w-full h-12 rounded-2xl bg-[#102A4C] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Shield className="w-4 h-4" />
            Abrir painel administrativo
          </button>
        )}
      </div>
    </div>
  );
}
