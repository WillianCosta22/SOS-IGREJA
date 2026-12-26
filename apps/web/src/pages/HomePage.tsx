import {
  computeDiagnosticProgress,
  occurrenceDisplayTitle,
  occurrenceEquipmentName,
} from '@sos-igreja/shared';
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
import { DynamicIcon } from '../components/Icons';
import { ConnectivityBadge, OccurrenceStatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db, filterRecordsForActiveScope } from '../db/local-db';
import { apiRequest } from '../services/api';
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

  const greetingName =
    profile.displayName.trim() || profile.userEmail?.split('@')[0] || 'voluntário';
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
    <div className="px-5 pt-6 pb-4 lg:px-10 lg:pt-9 space-y-8">
      {/* Header */}
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {profile.churchName && (
              <div className="flex items-center gap-2 min-w-0">
                {profile.activeChurchLogoUrl && (
                  <img
                    src={profile.activeChurchLogoUrl}
                    alt={profile.churchName}
                    className="w-5 h-5 rounded-[6px] object-cover border border-[#E1E2EC] shrink-0"
                  />
                )}
                <span className="text-xs sm:text-sm text-[#44464F] font-medium truncate">
                  {profile.churchName}
                  <span className="hidden lg:inline"> • Equipe Técnica</span>
                </span>
              </div>
            )}
            <div className="lg:hidden">
              <ConnectivityBadge
                indicator={indicator}
                pendingCount={pendingSyncCount}
                onClick={() => void triggerSync(true)}
              />
            </div>
          </div>

          <h1 className="font-display text-[26px] lg:text-[34px] font-bold text-[#1B1B1F] tracking-[-0.02em] leading-tight truncate">
            <span className="lg:hidden">Olá, {greetingName}</span>
            <span className="hidden lg:inline">Bem-vindo, {greetingName}</span>
          </h1>
        </div>

        <button
          type="button"
          aria-label="Abrir perfil"
          onClick={() => navigate('/perfil')}
          className="w-10 h-10 rounded-[10px] bg-white border border-[#E1E2EC] flex items-center justify-center text-[#1B1B1F] hover:bg-[#F5F3F7] shrink-0 cursor-pointer transition-colors overflow-hidden"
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
      </header>

      {/* Alerts / Contextual Banners */}
      {(pendingJoinCount > 0 ||
        (profile.mode === 'authenticated' && !profile.activeChurchId) ||
        !isOnline) && (
        <div className="space-y-3">
          {pendingJoinCount > 0 && (
            <button
              type="button"
              onClick={() => navigate('/perfil#solicitacoes')}
              className="w-full text-left rounded-[12px] bg-[#EEF2FB] border border-[#C5C6D0] p-4 flex items-center justify-between gap-3 hover:bg-[#E4EBF9] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-[10px] bg-[#001840] text-white flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#001840]">
                    {pendingJoinCount === 1
                      ? '1 solicitação de entrada pendente'
                      : `${pendingJoinCount} solicitações de entrada pendentes`}
                  </div>
                  <p className="text-xs text-[#44464F] truncate">
                    Toque para aprovar ou recusar novos membros da igreja.
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#001840] shrink-0" />
            </button>
          )}

          {profile.mode === 'authenticated' && !profile.activeChurchId && (
            <button
              type="button"
              onClick={() => navigate('/conta')}
              className="w-full text-left rounded-[12px] bg-white border border-[#E1E2EC] p-4 flex items-center justify-between gap-3 hover:border-[#001840]/40 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-[10px] bg-[#F5F3F7] text-[#001840] flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#1B1B1F]">
                    Entre ou crie o grupo da sua igreja
                  </div>
                  <p className="text-xs text-[#44464F]">
                    Pesquise sua igreja para pedir aprovação ou crie um novo grupo.
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#44464F] shrink-0" />
            </button>
          )}

          {!isOnline && (
            <div className="rounded-[12px] bg-[#FEF3C7] border border-[#F3DFB5] p-4 flex items-start gap-3">
              <WifiOff className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
              <p className="text-sm text-[#78350F] leading-relaxed">
                <strong className="font-semibold">Modo offline:</strong> você pode consultar
                orientações, fazer diagnósticos e registrar ocorrências neste dispositivo.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Editorial Focal Hero Card */}
      <section className="rounded-[14px] hero-gradient-shift text-white p-6 lg:p-8 space-y-5">
        <div className="space-y-2 max-w-xl">
          <h2 className="font-display text-[22px] lg:text-[26px] font-bold tracking-[-0.015em] leading-snug">
            O que está acontecendo?
          </h2>
          <p className="text-sm text-white/85 leading-relaxed">
            Encontre uma solução guiada por setor ou registre uma ocorrência para a equipe técnica.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => navigate('/setores')}
            className="h-11 px-5 rounded-[10px] bg-white text-[#001840] hover:bg-[#F5F3F7] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>Encontrar solução</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/ocorrencias/nova')}
            className="h-11 px-5 rounded-[10px] bg-white/10 hover:bg-white/20 border border-white/30 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ClipboardPlus className="w-4 h-4" />
            <span>Registrar ocorrência</span>
          </button>
        </div>
      </section>

      {/* Main 2-column Desktop Grid: Recent Problems + Continue Where I Left Off */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Recent Occurrences */}
        <section className="lg:col-span-7 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg lg:text-xl font-semibold text-[#1B1B1F]">
              Problemas recentes
            </h2>
            <button
              type="button"
              onClick={() => navigate('/historico')}
              className="text-xs font-semibold text-[#001840] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Ver histórico
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentOccurrences.length > 0 ? (
            <div className="space-y-2.5">
              {recentOccurrences.map((occ) => {
                const sector = sectors.find((s) => s.id === occ.sectorId);
                const problem = problems.find((p) => p.id === occ.problemId);
                const title = occurrenceDisplayTitle(occ, problem?.title);
                const equipmentName = occurrenceEquipmentName(occ);
                return (
                  <button
                    key={occ.id}
                    type="button"
                    onClick={() => navigate(`/ocorrencias/${occ.id}`)}
                    className="w-full text-left rounded-[10px] bg-white border border-[#E1E2EC] hover:border-[#001840]/40 p-4 flex items-start justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-2">
                      <div>
                        <h3 className="font-display font-semibold text-[15px] text-[#1B1B1F] truncate">
                          {title}
                        </h3>
                        <p className="text-xs text-[#44464F] mt-0.5">
                          {sector?.name ?? 'Setor'} • {formatRelativeTime(occ.occurredAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <OccurrenceStatusBadge status={occ.status} />
                        {equipmentName && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F5F3F7] text-[#44464F]">
                            {equipmentName}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#757780] shrink-0 mt-1" />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-[10px] bg-white border border-dashed border-[#C5C6D0] p-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[#1B1B1F]">Nenhuma ocorrência recente</p>
              <p className="text-xs text-[#44464F]">
                Quando um problema for registrado ou diagnosticado, ele aparecerá aqui.
              </p>
            </div>
          )}
        </section>

        {/* Continue Where I Left Off */}
        <section className="lg:col-span-5 space-y-3.5">
          <h2 className="font-display text-lg lg:text-xl font-semibold text-[#1B1B1F]">
            Continuar de onde parei
          </h2>

          {interruptedInfo ? (
            <article className="rounded-[10px] bg-white border border-[#E1E2EC] p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="font-display font-semibold text-[16px] text-[#1B1B1F] leading-snug">
                  {interruptedInfo.procedureName}
                </h3>
                <p className="text-xs text-[#44464F]">
                  {interruptedInfo.sectorName
                    ? `${interruptedInfo.sectorName} • Diagnóstico pausado`
                    : 'Diagnóstico pausado'}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#44464F]">Progresso salvo</span>
                  <span className="font-mono font-medium text-[#1B1B1F] tabular-nums">
                    Etapa {interruptedInfo.progress.currentStepNumber} de{' '}
                    {interruptedInfo.progress.totalSteps}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#E9E7EC] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#162D59] transition-all"
                    style={{ width: `${Math.max(8, interruptedInfo.progress.percent)}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate(`/diagnostico/${interruptedInfo.session.id}`)}
                className="w-full h-10 px-4 rounded-[10px] bg-[#F5F3F7] hover:bg-[#EFEDF2] text-[#001840] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ListChecks className="w-4 h-4" />
                <span>Continuar diagnóstico</span>
              </button>
            </article>
          ) : (
            <div className="rounded-[10px] bg-white border border-dashed border-[#C5C6D0] p-6 text-center space-y-2">
              <p className="text-sm font-semibold text-[#1B1B1F]">Nenhum diagnóstico pausado</p>
              <p className="text-xs text-[#44464F] leading-relaxed">
                Se você precisar sair no meio de um atendimento, o progresso fica salvo aqui para
                retomar do ponto exato.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Quick-Access Main Sectors */}
      {sectors.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg lg:text-xl font-semibold text-[#1B1B1F]">
              Setores principais
            </h2>
            <button
              type="button"
              onClick={() => navigate('/setores')}
              className="text-xs font-semibold text-[#001840] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Ver todos
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {sectors.map((sector) => (
              <button
                key={sector.id}
                type="button"
                onClick={() => navigate(`/setores/${sector.id}`)}
                className="text-left rounded-[10px] bg-white border border-[#E1E2EC] hover:border-[#001840]/40 p-3.5 flex items-center gap-3 transition-colors cursor-pointer group"
              >
                <div className="w-9 h-9 rounded-[8px] bg-[#F5F3F7] text-[#001840] flex items-center justify-center shrink-0 group-hover:bg-[#001840] group-hover:text-white transition-colors">
                  <DynamicIcon name={sector.icon} className="w-[18px] h-[18px]" />
                </div>
                <div className="min-w-0">
                  <div className="font-display font-semibold text-sm text-[#1B1B1F] truncate">
                    {sector.name}
                  </div>
                  <div className="text-[11px] text-[#44464F] truncate">{sector.description}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
