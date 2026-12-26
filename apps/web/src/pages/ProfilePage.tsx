import { CHURCH_ADMIN_ROLES, CHURCH_ROLE_LABELS, MAX_CHURCH_ADMINS, type ChurchRole } from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Bell,
  Building2,
  Check,
  CloudUpload,
  HardDrive,
  LogOut,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImageUploadField } from '../components/ImageUploadField';
import { ConnectivityBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db } from '../db/local-db';
import {
  ApiError,
  apiRequest,
  listChurchMembers,
  promoteChurchMemberToAdmin,
  type ChurchMemberDTO,
} from '../services/api';
import { resolveConflictLocal } from '../services/sync';
import { formatDateTimeBr } from '../utils/format';

interface MeResponse {
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    isPlatformAdmin: boolean;
  };
  churches: Array<{
    id: string;
    name: string;
    city: string | null;
    state: string | null;
    logoUrl: string | null;
    role: string;
  }>;
}

interface PendingJoinRequest {
  id: string;
  churchId: string;
  userId: string;
  status: string;
  message: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  };
}

const LEADER_ROLES = new Set(['owner', 'admin', 'leader']);
const ADMIN_ROLES = new Set<string>(CHURCH_ADMIN_ROLES);

export function ProfilePage() {
  const {
    profile,
    updateProfile,
    logout,
    indicator,
    isOnline,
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
  const [savedFeedback, setSavedFeedback] = useState('');
  const [logoFeedback, setLogoFeedback] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const [joinRequests, setJoinRequests] = useState<PendingJoinRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestActionId, setRequestActionId] = useState<string | null>(null);
  const [requestFeedback, setRequestFeedback] = useState('');
  const [members, setMembers] = useState<ChurchMemberDTO[]>([]);
  const [adminCount, setAdminCount] = useState(0);
  const [maxAdmins, setMaxAdmins] = useState(MAX_CHURCH_ADMINS);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [promotingUserId, setPromotingUserId] = useState<string | null>(null);
  const [transferCandidate, setTransferCandidate] = useState<ChurchMemberDTO | null>(null);
  const [memberFeedback, setMemberFeedback] = useState('');
  const [memberError, setMemberError] = useState('');

  const conflicts = useLiveQuery(
    () => db.syncConflicts.filter((c) => !c.resolved).toArray(),
    [],
    [],
  );

  useEffect(() => {
    setDisplayName(profile.displayName);
  }, [profile.displayName, profile.churchName]);

  const canManageChurch =
    profile.mode === 'authenticated' &&
    Boolean(profile.activeChurchId) &&
    (LEADER_ROLES.has(profile.activeChurchRole ?? '') || profile.isPlatformAdmin);

  const canManageAdmins =
    profile.mode === 'authenticated' &&
    Boolean(profile.activeChurchId) &&
    (ADMIN_ROLES.has(profile.activeChurchRole ?? '') || profile.isPlatformAdmin);

  const loadChurchMembers = useCallback(async () => {
    if (!canManageAdmins || !profile.activeChurchId || !isOnline) {
      setMembers([]);
      return;
    }
    setLoadingMembers(true);
    try {
      const res = await listChurchMembers(profile.activeChurchId);
      setMembers(res.data);
      setAdminCount(res.adminCount);
      setMaxAdmins(res.maxAdmins);
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingMembers(false);
    }
  }, [canManageAdmins, profile.activeChurchId, isOnline]);

  const loadPendingRequests = useCallback(async () => {
    if (!canManageChurch || !profile.activeChurchId || !isOnline) {
      setJoinRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const res = await apiRequest<{ data: PendingJoinRequest[] }>(
        `/churches/${profile.activeChurchId}/join-requests?status=pending`,
      );
      setJoinRequests(res.data);
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingRequests(false);
    }
  }, [canManageChurch, profile.activeChurchId, isOnline]);

  // Keep user avatar, active church logo, and role fresh when online
  useEffect(() => {
    if (profile.mode !== 'authenticated' || !isOnline) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await apiRequest<MeResponse>('/users/me');
        if (cancelled) return;
        const activeChurch =
          me.churches.find((c) => c.id === profile.activeChurchId) ??
          (!profile.activeChurchId && me.churches.length > 0 ? me.churches[0] : null);

        await updateProfile({
          displayName: me.user.name,
          userEmail: me.user.email,
          avatarUrl: me.user.avatarUrl ?? null,
          isPlatformAdmin: me.user.isPlatformAdmin,
          ...(activeChurch
            ? {
                activeChurchId: activeChurch.id,
                churchName: activeChurch.name,
                activeChurchRole: activeChurch.role,
                activeChurchLogoUrl: activeChurch.logoUrl ?? null,
              }
            : {}),
        });
      } catch {
        // Offline / token refresh handled by apiRequest
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile.mode, profile.activeChurchId, isOnline, updateProfile]);

  useEffect(() => {
    void loadPendingRequests();
  }, [loadPendingRequests]);

  useEffect(() => {
    void loadChurchMembers();
  }, [loadChurchMembers]);

  async function refreshMeAndMembers() {
    try {
      const me = await apiRequest<MeResponse>('/users/me');
      const activeChurch = me.churches.find((c) => c.id === profile.activeChurchId);
      if (activeChurch) {
        await updateProfile({
          activeChurchRole: activeChurch.role,
          churchName: activeChurch.name,
          activeChurchLogoUrl: activeChurch.logoUrl ?? null,
        });
      }
    } catch {
      // ignore
    }
    await loadChurchMembers();
  }

  async function handlePromoteMember(member: ChurchMemberDTO, transferFromSelf: boolean) {
    if (!profile.activeChurchId) return;
    setMemberError('');
    setMemberFeedback('');

    // Se já atingiu o limite de 3 admins e ainda não confirmou transferência, abre aviso de transferência.
    if (!transferFromSelf && adminCount >= maxAdmins) {
      setTransferCandidate(member);
      return;
    }

    setPromotingUserId(member.userId);
    try {
      const res = await promoteChurchMemberToAdmin(
        profile.activeChurchId,
        member.userId,
        transferFromSelf,
      );
      setTransferCandidate(null);
      if (res.transferred) {
        setMemberFeedback(
          `Sua posição de administrador foi transferida para ${member.name}. Você agora é voluntário neste grupo.`,
        );
      } else {
        setMemberFeedback(`${member.name} agora é administrador do grupo.`);
      }
      await refreshMeAndMembers();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MAX_ADMINS_REACHED') {
        setTransferCandidate(member);
      } else {
        setMemberError(
          err instanceof ApiError ? err.message : 'Não foi possível promover este membro agora.',
        );
      }
    } finally {
      setPromotingUserId(null);
    }
  }

  async function handleAvatarChange(nextAvatar: string | null) {
    if (profile.mode === 'authenticated') {
      const res = await apiRequest<{ user: { avatarUrl: string | null } }>('/users/me/avatar', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: nextAvatar }),
      });
      await updateProfile({ avatarUrl: res.user.avatarUrl ?? null });
    } else {
      await updateProfile({ avatarUrl: nextAvatar });
    }
    setSavedFeedback(nextAvatar ? 'Foto de perfil atualizada.' : 'Foto de perfil removida.');
    setTimeout(() => setSavedFeedback(''), 3000);
  }

  async function handleChurchLogoChange(nextLogo: string | null) {
    if (!profile.activeChurchId) return;
    const res = await apiRequest<{ logoUrl: string | null }>(`/churches/${profile.activeChurchId}`, {
      method: 'PATCH',
      body: JSON.stringify({ logoUrl: nextLogo }),
    });
    await updateProfile({ activeChurchLogoUrl: res.logoUrl ?? null });
    setLogoFeedback(nextLogo ? 'Logo da igreja atualizada.' : 'Logo da igreja removida.');
    setTimeout(() => setLogoFeedback(''), 3000);
  }

  async function handleReviewRequest(requestId: string, decision: 'approve' | 'reject') {
    if (!profile.activeChurchId) return;
    setRequestActionId(requestId);
    setRequestFeedback('');
    try {
      await apiRequest(`/churches/${profile.activeChurchId}/join-requests/${requestId}/${decision}`, {
        method: 'POST',
      });
      setJoinRequests((prev) => prev.filter((r) => r.id !== requestId));
      setRequestFeedback(
        decision === 'approve'
          ? 'Solicitação aprovada! O usuário agora faz parte da igreja.'
          : 'Solicitação recusada.',
      );
      setTimeout(() => setRequestFeedback(''), 4000);
    } catch (err) {
      setRequestFeedback(err instanceof Error ? err.message : 'Erro ao processar solicitação.');
    } finally {
      setRequestActionId(null);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await updateProfile({
      displayName: displayName.trim(),
      churchName: profile.churchName,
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
    await logout();
    navigate('/conta', { replace: true });
  }

  const roleLabel =
    profile.activeChurchRole && profile.activeChurchRole in CHURCH_ROLE_LABELS
      ? CHURCH_ROLE_LABELS[profile.activeChurchRole as ChurchRole]
      : profile.activeChurchRole ?? 'sem grupo';

  return (
    <div className="px-5 pt-6 pb-4 lg:px-10 lg:pt-9 space-y-6">
      {/* Header */}
      <header className="space-y-1">
        <h1 className="font-display text-[26px] lg:text-[32px] font-bold text-[#1B1B1F] tracking-[-0.02em]">
          Perfil
        </h1>
        <p className="text-sm text-[#44464F]">
          Suas informações, foto, grupo da igreja, equipe e preferências
        </p>
      </header>

      {/* Editorial 2-column Desktop / Stacked Mobile Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Identity Card */}
        <section className="lg:col-span-5 rounded-[14px] bg-white border border-[#E1E2EC] p-5 lg:p-6 space-y-5">
          <div className="space-y-3">
            <ImageUploadField
              variant="avatar"
              value={profile.avatarUrl}
              fallbackText={profile.displayName || profile.userEmail || 'S'}
              onChange={handleAvatarChange}
              helperText="Foto comprimida automaticamente (até 256×256px)."
            />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#1B1B1F] truncate">
                {profile.displayName || 'Voluntário'}
              </h2>
              <p className="text-sm text-[#44464F] truncate">
                {profile.churchName || 'Nenhuma igreja vinculada'}
              </p>
              {profile.userEmail && (
                <p className="text-xs text-[#757780] truncate mt-0.5">{profile.userEmail}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#001840] text-white">
              <User className="w-3.5 h-3.5" />
              {profile.mode === 'authenticated'
                ? `Conta autenticada (${roleLabel})`
                : 'Acesso simplificado'}
            </span>
            <ConnectivityBadge indicator={indicator} pendingCount={pendingSyncCount} />
          </div>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <label htmlFor="profileName" className="block text-xs font-semibold text-[#1B1B1F]">
                Nome ou apelido
              </label>
              <input
                id="profileName"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-[10px] bg-[#FAF8FD] border border-[#E1E2EC] text-sm text-[#1B1B1F] focus:outline-none focus:ring-2 focus:ring-[#001840]/15 focus:border-[#001840] focus:bg-white"
              />
            </div>

            {savedFeedback && (
              <p className="text-xs font-semibold text-[#14532D] bg-[#DCFCE7] rounded-[8px] px-3 py-2">
                {savedFeedback}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-11 rounded-[10px] bg-[#001840] hover:bg-[#162D59] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Salvar alterações
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/conta')}
                className="w-full h-11 px-3.5 rounded-[10px] bg-white border border-[#E1E2EC] hover:bg-[#F5F3F7] text-[#1B1B1F] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {profile.activeChurchId ? 'Trocar ou buscar igreja' : 'Buscar ou criar igreja'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full h-11 px-3.5 rounded-[10px] bg-white border border-[#FFDAD6] text-[#BA1A1A] hover:bg-[#FFDAD6]/40 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sair</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Church, Requests, Admins, Sync, Preferences & Storage */}
        <div className="lg:col-span-7 space-y-5">
          {/* Active Church Card */}
          {profile.mode === 'authenticated' && (
            <section className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[#001840]" />
                  <h2 className="font-display font-semibold text-base text-[#1B1B1F]">
                    Grupo / Igreja atual
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/conta')}
                  className="text-xs font-semibold text-[#001840] hover:underline cursor-pointer"
                >
                  Gerenciar grupos
                </button>
              </div>

              {profile.activeChurchId ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-[10px] bg-[#F5F3F7] border border-[#E1E2EC] flex items-center justify-center overflow-hidden shrink-0">
                      {profile.activeChurchLogoUrl ? (
                        <img
                          src={profile.activeChurchLogoUrl}
                          alt={profile.churchName || 'Logo da igreja'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Building2 className="w-5 h-5 text-[#001840]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-base font-bold text-[#1B1B1F] truncate">
                        {profile.churchName}
                      </div>
                      <div className="text-xs text-[#44464F]">Seu papel: {roleLabel}</div>
                    </div>
                  </div>

                  {canManageChurch && (
                    <div className="pt-3 border-t border-[#F5F3F7] space-y-2">
                      <ImageUploadField
                        variant="logo"
                        compact
                        label="Logo da igreja"
                        value={profile.activeChurchLogoUrl}
                        fallbackText={profile.churchName}
                        onChange={handleChurchLogoChange}
                        disabled={!isOnline}
                        helperText="Esta logo aparece na listagem e busca de igrejas da plataforma."
                      />
                      {logoFeedback && (
                        <p className="text-xs font-semibold text-[#14532D]">{logoFeedback}</p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-[10px] bg-[#F5F3F7] border border-[#E1E2EC] p-4 space-y-3">
                  <p className="text-sm text-[#44464F]">
                    Você ainda não faz parte de um grupo de igreja. Pesquise sua igreja para pedir
                    entrada ou crie um novo grupo como responsável.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/conta')}
                    className="h-10 px-4 rounded-[10px] bg-[#001840] hover:bg-[#162D59] text-white font-semibold text-xs cursor-pointer transition-colors"
                  >
                    Buscar ou criar igreja
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Pending Join Requests Approval Section */}
          {canManageChurch && (
            <section
              id="solicitacoes"
              className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-[#001840]" />
                  <h2 className="font-display font-semibold text-base text-[#1B1B1F]">
                    Solicitações de entrada
                  </h2>
                  {joinRequests.length > 0 && (
                    <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-[#001840] text-white text-xs font-bold font-mono tabular-nums">
                      {joinRequests.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={loadingRequests || !isOnline}
                  onClick={() => void loadPendingRequests()}
                  className="text-xs font-semibold text-[#001840] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRequests ? 'animate-spin' : ''}`} />
                  Atualizar
                </button>
              </div>

              {requestFeedback && (
                <p className="text-xs font-semibold text-[#001840] bg-[#EEF2FB] rounded-[10px] p-3">
                  {requestFeedback}
                </p>
              )}

              {!isOnline ? (
                <p className="text-xs text-[#44464F]">
                  Conecte-se à internet para visualizar e aprovar solicitações de entrada.
                </p>
              ) : joinRequests.length === 0 ? (
                <p className="text-sm text-[#44464F]">Nenhuma solicitação pendente no momento.</p>
              ) : (
                <div className="space-y-3">
                  {joinRequests.map((req) => {
                    const busy = requestActionId === req.id;
                    const reqInitial = (req.user.name || req.user.email || 'U')
                      .charAt(0)
                      .toUpperCase();
                    return (
                      <div
                        key={req.id}
                        className="rounded-[10px] bg-[#FAF8FD] border border-[#E1E2EC] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#EFEDF2] text-[#001840] font-bold text-sm flex items-center justify-center overflow-hidden shrink-0">
                            {req.user.avatarUrl ? (
                              <img
                                src={req.user.avatarUrl}
                                alt={req.user.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              reqInitial
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#1B1B1F] truncate">
                              {req.user.name}
                            </div>
                            <div className="text-xs text-[#44464F] truncate">{req.user.email}</div>
                            {req.message && (
                              <p className="text-xs text-[#44464F] mt-1 line-clamp-2">
                                "{req.message}"
                              </p>
                            )}
                            <div className="text-[11px] text-[#757780] mt-0.5 font-mono">
                              Solicitado em {formatDateTimeBr(req.createdAt)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewRequest(req.id, 'approve')}
                            className="flex-1 sm:flex-none h-9 px-3.5 rounded-[8px] bg-[#15803D] hover:bg-[#14532D] text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Aprovar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewRequest(req.id, 'reject')}
                            className="flex-1 sm:flex-none h-9 px-3.5 rounded-[8px] border border-[#FFDAD6] bg-white text-[#BA1A1A] hover:bg-[#FFDAD6]/40 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" />
                            Recusar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Members & Admins (max 3 admins + transfer flow) */}
          {canManageAdmins && (
            <section className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#001840]" />
                  <h2 className="font-display font-semibold text-base text-[#1B1B1F]">
                    Membros e administradores do grupo
                  </h2>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold font-mono tabular-nums bg-[#F5F3F7] text-[#001840]">
                  {adminCount} de {maxAdmins} admins
                </span>
              </div>

              <p className="text-xs text-[#44464F] leading-relaxed">
                Administradores podem aprovar novos membros, editar a logo da igreja, cancelar
                ocorrências e gerenciar a equipe. Cada grupo pode ter no máximo {maxAdmins}{' '}
                administradores.
              </p>

              {memberFeedback && (
                <p className="text-xs font-semibold text-[#14532D] bg-[#DCFCE7] rounded-[10px] p-3">
                  {memberFeedback}
                </p>
              )}
              {memberError && (
                <p className="text-xs font-semibold text-[#93000A] bg-[#FFDAD6] rounded-[10px] p-3">
                  {memberError}
                </p>
              )}

              {transferCandidate && (
                <div className="rounded-[10px] bg-[#FEF3C7] border border-[#F59E0B] p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h3 className="font-display text-sm font-bold text-[#78350F]">
                        Limite de {maxAdmins} administradores atingido
                      </h3>
                      <p className="text-xs text-[#78350F] leading-relaxed">
                        Este grupo já atingiu o limite máximo de {maxAdmins} administradores. Se
                        você continuar, sua posição de administrador será transferida para{' '}
                        <strong>{transferCandidate.name}</strong> e você passará a ser membro comum.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      disabled={promotingUserId === transferCandidate.userId}
                      onClick={() => void handlePromoteMember(transferCandidate, true)}
                      className="flex-1 h-10 px-4 rounded-[10px] bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white font-semibold text-xs cursor-pointer"
                    >
                      {promotingUserId === transferCandidate.userId
                        ? 'Transferindo...'
                        : 'Transferir minha posição de admin'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTransferCandidate(null)}
                      className="h-10 px-4 rounded-[10px] bg-white border border-[#E1E2EC] hover:bg-[#F5F3F7] text-xs font-semibold text-[#1B1B1F] cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {!isOnline ? (
                <p className="text-xs text-[#44464F]">
                  Conecte-se à internet para gerenciar os membros e administradores do grupo.
                </p>
              ) : loadingMembers && members.length === 0 ? (
                <p className="text-xs text-[#44464F]">Carregando membros...</p>
              ) : members.length === 0 ? (
                <p className="text-xs text-[#44464F]">Nenhum membro encontrado neste grupo.</p>
              ) : (
                <div className="space-y-2.5">
                  {members.map((m) => {
                    const isAdminMember = ADMIN_ROLES.has(m.role);
                    const isSelf = m.userId === profile.userId;
                    const mRoleLabel =
                      m.role in CHURCH_ROLE_LABELS
                        ? CHURCH_ROLE_LABELS[m.role as ChurchRole]
                        : m.role;
                    const busy = promotingUserId === m.userId;
                    return (
                      <div
                        key={m.id}
                        className="rounded-[10px] bg-[#FAF8FD] border border-[#E1E2EC] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#EFEDF2] border border-[#E1E2EC] flex items-center justify-center overflow-hidden shrink-0">
                            {m.avatarUrl ? (
                              <img
                                src={m.avatarUrl}
                                alt={m.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-xs font-bold text-[#001840]">
                                {m.name.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#1B1B1F] truncate">
                                {m.name}
                                {isSelf ? ' (você)' : ''}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  isAdminMember
                                    ? 'bg-[#001840] text-white'
                                    : 'bg-[#EFEDF2] text-[#44464F]'
                                }`}
                              >
                                {isAdminMember ? `Admin (${mRoleLabel})` : mRoleLabel}
                              </span>
                            </div>
                            {m.email && (
                              <div className="text-xs text-[#44464F] truncate">{m.email}</div>
                            )}
                          </div>
                        </div>

                        {!isAdminMember && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePromoteMember(m, false)}
                            className="h-9 px-3.5 rounded-[8px] bg-white border border-[#C5C6D0] hover:bg-[#F5F3F7] text-[#001840] font-semibold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            {busy ? 'Promovendo...' : 'Tornar admin'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Sync Status Card */}
          <section className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudUpload className="w-5 h-5 text-[#001840]" />
                <h2 className="font-display font-semibold text-base text-[#1B1B1F]">
                  Sincronização
                </h2>
              </div>
              <span className="font-mono text-xs text-[#44464F] tabular-nums">
                {pendingSyncCount} pendente(s)
              </span>
            </div>

            <p className="text-xs text-[#44464F] leading-relaxed">
              {lastSyncAt
                ? `Última sincronização: ${formatDateTimeBr(lastSyncAt)}.`
                : 'Nenhuma sincronização com a nuvem concluída ainda.'}{' '}
              A sincronização ocorre apenas com o aplicativo aberto — sem consumo contínuo em
              segundo plano.
            </p>

            {(syncMessage || lastSyncError) && (
              <p className="text-xs font-medium text-[#001840] bg-[#EEF2FB] rounded-[10px] p-3">
                {syncMessage || lastSyncError}
              </p>
            )}

            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void handleManualSync()}
              className="w-full h-11 rounded-[10px] bg-[#F5F3F7] hover:bg-[#EFEDF2] text-[#001840] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Sincronizando...' : 'Sincronizar agora'}
            </button>
          </section>

          {/* Conflicts Resolver */}
          {unresolvedConflictsCount > 0 && (
            <section className="rounded-[14px] bg-[#FEF3C7] border border-[#F59E0B] p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#78350F] font-display font-bold">
                <AlertTriangle className="w-5 h-5" />
                {unresolvedConflictsCount} conflito(s) de sincronização
              </div>
              <p className="text-xs text-[#78350F]">
                Alguns registros foram modificados em outro dispositivo. Nenhum dado foi sobrescrito
                silenciosamente. Escolha qual versão deseja manter:
              </p>
              <div className="space-y-3">
                {conflicts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-[10px] bg-white border border-[#F3DFB5] p-3 space-y-2"
                  >
                    <div className="text-xs font-semibold text-[#1B1B1F]">
                      {c.entityType} • {c.message}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void resolveConflictLocal(c.id, 'keep_local').then(() => triggerSync(true))
                        }
                        className="flex-1 h-9 rounded-[8px] bg-[#001840] text-white text-xs font-semibold cursor-pointer"
                      >
                        Manter minha versão
                      </button>
                      <button
                        type="button"
                        onClick={() => void resolveConflictLocal(c.id, 'accept_server')}
                        className="flex-1 h-9 rounded-[8px] border border-[#E1E2EC] text-xs font-semibold text-[#1B1B1F] cursor-pointer"
                      >
                        Aceitar da nuvem
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Interface Preferences */}
          <section className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-4">
            <h2 className="font-display font-semibold text-base text-[#1B1B1F]">
              Preferências de interface
            </h2>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Bell className="w-5 h-5 text-[#001840] shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-[#1B1B1F]">Avisos durante o culto</div>
                  <p className="text-xs text-[#44464F]">
                    Lembretes discretos para conferir equipamentos antes do evento.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.serviceAlertsEnabled}
                onClick={() =>
                  void updateProfile({ serviceAlertsEnabled: !profile.serviceAlertsEnabled })
                }
                className={`w-12 h-7 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                  profile.serviceAlertsEnabled ? 'bg-[#001840]' : 'bg-[#E3E2E6]'
                }`}
              >
                <span
                  className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    profile.serviceAlertsEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#F5F3F7]">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#001840] shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-[#1B1B1F]">Animações reduzidas</div>
                  <p className="text-xs text-[#44464F]">
                    Desativa animações contínuas e deixa as transições mais diretas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.reducedMotion}
                onClick={() => void updateProfile({ reducedMotion: !profile.reducedMotion })}
                className={`w-12 h-7 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                  profile.reducedMotion ? 'bg-[#001840]' : 'bg-[#E3E2E6]'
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
            <section className="rounded-[14px] bg-white border border-[#E1E2EC] p-4 flex items-center gap-3 text-xs text-[#44464F]">
              <HardDrive className="w-5 h-5 text-[#001840] shrink-0" />
              <div>
                <div className="font-semibold text-[#1B1B1F]">Armazenamento offline</div>
                <div>
                  {storageStatus.persisted
                    ? 'Armazenamento persistente ativo no dispositivo.'
                    : 'Armazenamento local ativo (IndexedDB).'}
                </div>
              </div>
            </section>
          )}

          {/* Admin link */}
          {profile.isPlatformAdmin && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="w-full h-11 rounded-[10px] bg-[#001840] hover:bg-[#162D59] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Shield className="w-4 h-4" />
              Abrir painel administrativo
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
