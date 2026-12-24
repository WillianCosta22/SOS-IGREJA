import { occurrenceDisplayTitle, occurrenceEquipmentName } from '@sos-igreja/shared';
import { computeDiagnosticProgress } from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  Building2,
  ChevronRight,
  ClipboardPlus,
  ListChecks,
  User,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../services/api';
import { DynamicIcon } from '../components/Icons';
import { ConnectivityBadge, OccurrenceStatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db, filterRecordsForActiveScope } from '../db/local-db';
import { formatRelativeTime } from '../utils/format';

const LEADER_ROLES = new Set(['owner', 'admin', 'leader']);

export function HomePage() {
  const { profile, indicator, isOnline, pendingSyncCount, triggerSync } = useApp();
  const navigate = useNavigate();
  const [pendingJoinCount, setPendingJoinCount] = useState(0);

  const canReviewJoinRequests =
    profile.mode === 'authenticated' &&
    Boolean(profile.activeChurchId) &&
    (LEADER_ROLES.has(profile.activeChurchRole ?? '') || profile.isPlatformAdmin);

  useEffect(() => {
    if (!canReviewJoinRequests || !profile.activeChurchId || !isOnline) {
      setPendingJoinCount(0);
      return;
    }
    let cancelled = false;
    apiRequest<{ data: Array<{ id: string }> }>(
      `/churches/${profile.activeChurchId}/join-requests?status=pending`,
    )
      .then((res) => {
        if (!cancelled) setPendingJoinCount(res.data.length);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canReviewJoinRequests, profile.activeChurchId, isOnline]);

  const sectors = useLiveQuery(() => db.sectors.orderBy('sortOrder').toArray(), [], []);
  const problems = useLiveQuery(() => db.problems.toArray(), [], []);
  const procedures = useLiveQuery(() => db.procedures.toArray(), [], []);
  // Somente registros da igreja ativa do usuário autenticado (sem igreja aprovada => vazio)
  const allOccurrences = useLiveQuery(
    () => db.occurrences.filter((o) => !o.deletedAt).reverse().sortBy('occurredAt'),
    [],
    [],
  );
  const occurrences = useMemo(
    () => filterRecordsForActiveScope(allOccurrences, profile),
    [allOccurrences, profile],
  );
  const allInterruptedSessions = useLiveQuery(
    () =>
      db.diagnosticSessions
        .where('status')
        .anyOf('em_andamento', 'interrompido')
        .toArray(),
    [],
    [],
  );
  const interruptedSessions = useMemo(
    () => filterRecordsForActiveScope(allInterruptedSessions, profile),
    [allInterruptedSessions, profile],
  );
  const allAnswers = useLiveQuery(() => db.diagnosticAnswers.toArray(), [], []);

  const greetingName = profile.displayName.trim() || profile.userEmail?.split('@')[0] || 'voluntário';
  const latestInterrupted = [...interruptedSessions].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  )[0];

  const interruptedOccurrence = useLiveQuery(
    () => (latestInterrupted ? db.occurrences.get(latestInterrupted.occurrenceId) : undefined),
    [latestInterrupted?.occurrenceId],
  );

  const interruptedInfo = (() => {
    if (!latestInterrupted) return null;
    const proc = procedures.find((p) => p.id === latestInterrupted.procedureId);
    const sector = proc ? sectors.find((s) => s.id === proc.sectorId) : undefined;
    const version = proc?.activeVersion;
    const sessionAnswers = allAnswers.filter((a) => a.sessionId === latestInterrupted.id);
    const progress = version
      ? computeDiagnosticProgress(version, sessionAnswers, latestInterrupted.currentStepKey)
      : { currentStepNumber: 1, totalSteps: 4, percent: 25 };
    return {
      session: latestInterrupted,
      procedureName:
        interruptedOccurrence && (!proc || interruptedOccurrence.problemId !== proc.problemId)
          ? occurrenceDisplayTitle(interruptedOccurrence)
          : (proc?.name ?? 'Diagnóstico'),
      sectorName: sector?.name ?? '',
      progress,
    };
  })();

  const recentOccurrences = [...occurrences]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 4);

  return (
    <div className="px-4 pt-6 pb-4 lg:px-8 lg:pt-8 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <p className="text-sm text-slate-500">Olá, tudo bem?</p>
          <h1 className="text-2xl lg:text-3xl font-bold text-[#0F172A] tracking-tight truncate">
            Bem-vindo, {greetingName}
          </h1>
          {profile.churchName && (
            <div className="flex items-center gap-2 pt-0.5">
              {profile.activeChurchLogoUrl && (
                <img
                  src={profile.activeChurchLogoUrl}
                  alt={profile.churchName}
                  className="w-5 h-5 rounded-md object-cover border border-slate-200 shrink-0"
                />
              )}
              <p className="text-sm text-slate-500 truncate">{profile.churchName}</p>
            </div>
          )}
          <div className="pt-2">
            <ConnectivityBadge
              indicator={indicator}
              pendingCount={pendingSyncCount}
              onClick={() => void triggerSync(true)}
            />
          </div>
        </div>
        <button
          type="button"
          aria-label="Abrir perfil"
          onClick={() => navigate('/perfil')}
          className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#102A4C] hover:bg-slate-50 shrink-0 cursor-pointer shadow-xs overflow-hidden"
        >
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={greetingName}
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="w-5 h-5" />
          )}
        </button>
      </div>

      {/* Pending Join Requests Banner for Church Root/Leader */}
      {pendingJoinCount > 0 && (
        <button
          type="button"
          onClick={() => navigate('/perfil#solicitacoes')}
          className="w-full text-left rounded-2xl bg-[#EAF2FC] border border-[#BFDBFE] p-4 flex items-center justify-between gap-3 hover:bg-[#dfeafa] transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0A58CA] text-white flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#102A4C]">
                {pendingJoinCount === 1
                  ? '1 solicitação de entrada pendente'
                  : `${pendingJoinCount} solicitações de entrada pendentes`}
              </div>
              <p className="text-xs text-slate-600 truncate">
                Toque para aprovar ou recusar novos membros da igreja.
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#0A58CA] shrink-0" />
        </button>
      )}

      {/* Prompt to join or create a church when authenticated without group */}
      {profile.mode === 'authenticated' && !profile.activeChurchId && (
        <button
          type="button"
          onClick={() => navigate('/conta')}
          className="w-full text-left rounded-2xl bg-white border border-slate-200 p-4 flex items-center justify-between gap-3 hover:border-[#0A58CA]/40 transition cursor-pointer shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EAF2FC] text-[#102A4C] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F172A]">
                Entre ou crie o grupo da sua igreja
              </div>
              <p className="text-xs text-slate-500">
                Pesquise sua igreja para pedir aprovação ou crie um novo grupo.
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
        </button>
      )}

      {/* Offline alert banner — matching prototype screen 4 */}
      {!isOnline && (
        <div className="rounded-2xl bg-[#FDF6E7] border border-[#F3DFB5] p-4 flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-[#B4690E] shrink-0 mt-0.5" />
          <p className="text-sm text-[#4A2E00] leading-relaxed">
            <strong className="font-semibold">Modo offline:</strong> você pode consultar orientações,
            fazer diagnósticos e registrar ocorrências neste dispositivo.
          </p>
        </div>
      )}

      {/* Main grid: desktop splits Hero + Resume nicely */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Hero Action Card */}
        <section className="lg:col-span-7 hero-gradient rounded-3xl p-6 text-white shadow-md space-y-5">
          <div className="space-y-2">
            <h2 className="text-xl lg:text-2xl font-bold">O que está acontecendo?</h2>
            <p className="text-sm text-blue-100 leading-relaxed">
              Escolha um setor para encontrar orientações e resolver o problema.
            </p>
          </div>
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => navigate('/setores')}
              className="w-full h-12 rounded-2xl bg-[#EEF3F9] hover:bg-white text-[#102A4C] font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              Encontrar uma solução
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/ocorrencias/nova')}
              className="w-full h-12 rounded-2xl border border-white/40 hover:bg-white/10 text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <ClipboardPlus className="w-4 h-4" />
              Registrar uma ocorrência
            </button>
          </div>
        </section>

        {/* Resume interrupted diagnostic */}
        <section className="lg:col-span-5 space-y-3">
          <h2 className="text-base font-bold text-[#0F172A]">Continuar de onde parei</h2>
          {interruptedInfo ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#EAF2FC] text-[#0A58CA] flex items-center justify-center shrink-0">
                  <ListChecks className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-[#0F172A] truncate">
                    {interruptedInfo.procedureName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {interruptedInfo.sectorName} — etapa atual{' '}
                    {interruptedInfo.progress.currentStepNumber} de{' '}
                    {interruptedInfo.progress.totalSteps}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Diagnóstico interrompido</span>
                  <span className="font-bold text-[#0F172A]">
                    Etapa {interruptedInfo.progress.currentStepNumber} de{' '}
                    {interruptedInfo.progress.totalSteps}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0A58CA] transition-all"
                    style={{ width: `${interruptedInfo.progress.percent}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate(`/diagnostico/${interruptedInfo.session.id}`)}
                className="w-full h-11 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-sm transition cursor-pointer"
              >
                Continuar diagnóstico
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-5 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-700">Nenhum diagnóstico interrompido</p>
              <p className="text-xs text-slate-500">
                Quando você pausar uma investigação, poderá retomá-la daqui mesmo sem internet.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Quick access sectors */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0F172A]">Setores principais</h2>
          <button
            type="button"
            onClick={() => navigate('/setores')}
            className="text-sm font-semibold text-[#0A58CA] hover:underline cursor-pointer"
          >
            Ver todos os setores
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {sectors.slice(0, 6).map((sector) => (
            <button
              key={sector.id}
              type="button"
              onClick={() => navigate(`/setores/${sector.id}`)}
              className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-[#0A58CA]/50 hover:shadow-sm transition cursor-pointer flex flex-col gap-3"
            >
              <div className="w-11 h-11 rounded-xl bg-[#EAF2FC] text-[#102A4C] flex items-center justify-center">
                <DynamicIcon name={sector.icon} className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm text-[#0F172A] leading-tight">{sector.name}</div>
                <div className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                  {sector.description}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent occurrences */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0F172A]">Problemas recentes</h2>
          {recentOccurrences.length > 0 && (
            <button
              type="button"
              onClick={() => navigate('/historico')}
              className="text-sm font-semibold text-[#0A58CA] hover:underline cursor-pointer"
            >
              Ver histórico
            </button>
          )}
        </div>

        {recentOccurrences.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recentOccurrences.map((occ) => {
              const sector = sectors.find((s) => s.id === occ.sectorId);
              const prob = problems.find((p) => p.id === occ.problemId);
              const title = occurrenceDisplayTitle(occ, prob?.title);
              const equipmentName = occurrenceEquipmentName(occ);
              return (
                <button
                  key={occ.id}
                  type="button"
                  onClick={() => navigate(`/ocorrencias/${occ.id}`)}
                  className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-[#0A58CA]/40 transition cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="space-y-2 min-w-0">
                    <div>
                      <h3 className="font-bold text-sm text-[#0F172A] truncate">{title}</h3>
                      <p className="text-xs text-slate-500">
                        {sector?.name ?? 'Setor'} • {formatRelativeTime(occ.occurredAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <OccurrenceStatusBadge status={occ.status} />
                      {equipmentName && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EAF2FC] text-[#0A58CA]">
                          {equipmentName}
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0 mt-1" />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">Nenhuma ocorrência registrada ainda</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Inicie um diagnóstico ou registre uma ocorrência para acompanhar o histórico da sua equipe.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
