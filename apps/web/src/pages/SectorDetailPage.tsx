import { occurrenceDisplayTitle } from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ChevronRight,
  ChevronsRight,
  History,
  Info,
  PlayCircle,
  Search,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DynamicIcon } from '../components/Icons';
import { OccurrenceStatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db, filterRecordsForActiveScope } from '../db/local-db';
import { computeSectorInsights, startDiagnosticSessionLocal } from '../db/repositories';
import { formatRelativeTime } from '../utils/format';

export function SectorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile } = useApp();
  const [problemSearch, setProblemSearch] = useState('');
  const [showPicker, setShowPicker] = useState(false);

  const sector = useLiveQuery(() => (id ? db.sectors.get(id) : undefined), [id]);
  const equipment = useLiveQuery(
    () => (id ? db.equipment.where('sectorId').equals(id).toArray() : []),
    [id],
    [],
  );
  const problems = useLiveQuery(
    () => (id ? db.problems.where('sectorId').equals(id).toArray() : []),
    [id],
    [],
  );
  const procedures = useLiveQuery(
    () => (id ? db.procedures.where('sectorId').equals(id).toArray() : []),
    [id],
    [],
  );
  const sectorOccurrences = useLiveQuery(
    () => (id ? db.occurrences.where('sectorId').equals(id).toArray() : []),
    [id],
    [],
  );
  const occurrences = useMemo(
    () => filterRecordsForActiveScope(sectorOccurrences, profile),
    [sectorOccurrences, profile],
  );
  const allSessions = useLiveQuery(() => db.diagnosticSessions.toArray(), [], []);
  const sessions = useMemo(
    () => filterRecordsForActiveScope(allSessions, profile),
    [allSessions, profile],
  );

  const insights = useMemo(
    () => (id ? computeSectorInsights(occurrences, id) : null),
    [occurrences, id],
  );

  const filteredProblems = useMemo(() => {
    const sorted = [...problems].sort((a, b) => b.frequencyScore - a.frequencyScore);
    const term = problemSearch.trim().toLowerCase();
    if (!term) return sorted;
    return sorted.filter(
      (p) =>
        p.title.toLowerCase().includes(term) ||
        p.description.toLowerCase().includes(term) ||
        p.keywords.some((k) => k.toLowerCase().includes(term)),
    );
  }, [problems, problemSearch]);

  if (!sector) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-slate-600">Setor não encontrado.</p>
        <button
          type="button"
          onClick={() => navigate('/setores')}
          className="px-4 py-2 rounded-xl bg-[#102A4C] text-white text-sm font-semibold cursor-pointer"
        >
          Voltar para setores
        </button>
      </div>
    );
  }

  const getProblemTitle = (problemId: string | null, fallback: string | null) =>
    occurrenceDisplayTitle({ customProblemTitle: fallback }, problems.find((p) => p.id === problemId)?.title);

  const getActiveSessionForOcc = (occId: string) =>
    sessions
      .filter((s) => s.occurrenceId === occId && (s.status === 'em_andamento' || s.status === 'interrompido'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  async function handleStartProcedure(problemId: string, existingOccId?: string) {
    const proc = procedures.find((p) => p.problemId === problemId);
    if (!proc) {
      navigate(`/ocorrencias/nova?sectorId=${sector!.id}&problemId=${problemId}`);
      return;
    }
    const { session } = await startDiagnosticSessionLocal({
      procedure: proc,
      existingOccurrenceId: existingOccId,
    });
    navigate(`/diagnostico/${session.id}`);
  }

  async function handleResumePending(occId: string, problemId: string | null) {
    const existingSession = getActiveSessionForOcc(occId);
    if (existingSession) {
      navigate(`/diagnostico/${existingSession.id}`);
      return;
    }
    // Nunca inicia o primeiro procedimento do setor (ex.: "Microfone sem som") para uma ocorrência livre.
    const proc = problemId ? procedures.find((p) => p.problemId === problemId) : undefined;
    if (proc) {
      const { session } = await startDiagnosticSessionLocal({
        procedure: proc,
        existingOccurrenceId: occId,
      });
      navigate(`/diagnostico/${session.id}`);
    } else {
      navigate(`/ocorrencias/${occId}`);
    }
  }

  const primaryPending = insights?.pendingOccurrences[0] ?? null;
  const lastOcc = insights?.lastOccurrence ?? null;
  const lastResolved = insights?.lastResolvedOccurrence ?? null;
  const isLastSameAsPending = Boolean(lastOcc && primaryPending && lastOcc.id === primaryPending.id);

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 py-4 bg-white border-b border-slate-200 sticky top-0 z-10">
        <button
          type="button"
          aria-label="Voltar para setores"
          onClick={() => navigate('/setores')}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold text-[#0F172A] leading-tight">{sector.name}</h1>
          <p className="text-xs text-slate-500">Orientações deste setor</p>
        </div>
      </header>

      <div className="px-4 py-5 lg:px-8 space-y-5">
        {/* Sector Summary Card — matching prototype screen 8 */}
        <section className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#EAF2FC] text-[#102A4C] flex items-center justify-center shrink-0">
              <DynamicIcon name={sector.icon} className="w-7 h-7" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-lg font-bold text-[#0F172A]">{sector.name}</h2>
              <p className="text-sm text-slate-500 leading-snug">{sector.description}</p>
            </div>
          </div>

          {equipment.length > 0 && (
            <p className="text-xs text-slate-500 leading-relaxed">
              <strong className="text-slate-700 font-semibold">Equipamentos comuns:</strong>{' '}
              {equipment.map((e) => e.name).join(', ')}.
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowPicker((v) => !v)}
            className="w-full h-12 rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Wrench className="w-4 h-4" />
            Iniciar diagnóstico
          </button>

          {showPicker && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-xs font-semibold text-slate-600">Qual problema está acontecendo?</p>
              <div className="space-y-2">
                {filteredProblems.map((prob) => (
                  <button
                    key={prob.id}
                    type="button"
                    onClick={() => void handleStartProcedure(prob.id)}
                    className="w-full flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 hover:border-[#0A58CA] hover:bg-[#EAF2FC]/40 text-left text-sm font-semibold text-[#102A4C] cursor-pointer"
                  >
                    <span>{prob.title}</span>
                    <ChevronRight className="w-4 h-4 text-[#0A58CA] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Priority Card: Pending / In-Progress Occurrence */}
        {primaryPending && (
          <section className="rounded-2xl bg-[#FDF6E7] border border-[#F3DFB5] p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <OccurrenceStatusBadge status={primaryPending.status} />
              <span className="text-xs text-slate-600">
                Registrada {formatRelativeTime(primaryPending.occurredAt).toLowerCase()}
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-bold tracking-wide text-slate-600 uppercase">
                Ocorrência em andamento
              </div>
              <h3 className="text-lg font-bold text-[#0F172A]">
                {getProblemTitle(primaryPending.problemId, primaryPending.customProblemTitle)}
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed">
                {primaryPending.description ||
                  'Esta ocorrência ainda está aberta. Um novo diagnóstico será registrado nela.'}
              </p>
              {isLastSameAsPending && (
                <p className="text-xs text-slate-600 pt-1">
                  Esta também é a ocorrência mais recente registrada neste setor.
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  void handleResumePending(primaryPending.id, primaryPending.problemId)
                }
                className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <PlayCircle className="w-4 h-4" />
                {getActiveSessionForOcc(primaryPending.id)
                  ? 'Retomar diagnóstico'
                  : 'Retomar ocorrência'}
              </button>
              <button
                type="button"
                onClick={() => navigate(`/ocorrencias/${primaryPending.id}`)}
                className="w-full h-11 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <ChevronsRight className="w-4 h-4" />
                Ver registro completo
              </button>
            </div>
          </section>
        )}

        {/* Strategic rule: Last Registered Occurrence (kept DISTINCT from pending and last resolved!) */}
        {lastOcc && !isLastSameAsPending && (
          <section className="rounded-2xl bg-[#F0F6FE] border border-[#C7DCF7] p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-[#0A58CA] uppercase">
              <History className="w-4 h-4" />
              Última ocorrência
            </div>
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-[#0F172A]">
                  {getProblemTitle(lastOcc.problemId, lastOcc.customProblemTitle)}
                </h3>
                <OccurrenceStatusBadge status={lastOcc.status} />
              </div>
              <p className="text-xs text-slate-600">
                Registrada {formatRelativeTime(lastOcc.occurredAt).toLowerCase()}.
              </p>
              {lastOcc.resolutionSummary && (
                <p className="text-sm text-slate-700 leading-relaxed pt-1">
                  <strong>Solução registrada:</strong> {lastOcc.resolutionSummary}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate(`/ocorrencias/${lastOcc.id}`)}
              className="text-sm font-semibold text-[#0A58CA] hover:underline cursor-pointer"
            >
              Ver detalhes da ocorrência →
            </button>
          </section>
        )}

        {/* Also show last RESOLVED occurrence if distinct from lastOcc */}
        {lastResolved && lastResolved.id !== lastOcc?.id && (
          <section className="rounded-2xl bg-white border border-emerald-200 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#137333] uppercase">
                Última ocorrência resolvida
              </span>
              <span className="text-xs text-slate-500">
                {formatRelativeTime(lastResolved.occurredAt)}
              </span>
            </div>
            <div className="font-bold text-sm text-[#0F172A]">
              {getProblemTitle(lastResolved.problemId, lastResolved.customProblemTitle)}
            </div>
            {lastResolved.resolutionSummary && (
              <p className="text-xs text-slate-600 leading-relaxed">
                {lastResolved.resolutionSummary}
              </p>
            )}
          </section>
        )}

        {/* Empty state when sector has NO history */}
        {!primaryPending && !lastOcc && (
          <section className="rounded-2xl bg-white border border-dashed border-slate-300 p-5 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-700">
              Nenhuma ocorrência registrada neste setor
            </p>
            <p className="text-xs text-slate-500">
              Quando um problema for resolvido ou registrado aqui, ele aparecerá como referência rápida.
            </p>
          </section>
        )}

        {/* Frequent Problems — matching WhatsApp 4 */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#0A58CA]" />
            <h2 className="text-base font-bold text-[#0F172A]">Problemas frequentes</h2>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={problemSearch}
              onChange={(e) => setProblemSearch(e.target.value)}
              placeholder="Buscar problema neste setor..."
              className="w-full h-11 pl-11 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
            />
          </div>

          <div className="space-y-2.5">
            {filteredProblems.map((prob) => {
              const hasProc = procedures.some((p) => p.problemId === prob.id);
              return (
                <button
                  key={prob.id}
                  type="button"
                  onClick={() => void handleStartProcedure(prob.id)}
                  className="w-full rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-[#0A58CA]/50 hover:shadow-xs transition cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-bold text-sm text-[#0F172A]">{prob.title}</h3>
                    <p className="text-xs text-slate-500 line-clamp-2">{prob.description}</p>
                    {hasProc && (
                      <span className="inline-block text-[11px] font-semibold text-[#0A58CA] pt-0.5">
                        Diagnóstico guiado • conteúdo revisável
                      </span>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        </section>

        {/* Sector History */}
        {insights && insights.recentHistory.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="text-base font-bold text-[#0F172A]">Histórico deste setor</h2>
            <div className="space-y-2.5">
              {insights.recentHistory.map((occ) => (
                <button
                  key={occ.id}
                  type="button"
                  onClick={() => navigate(`/ocorrencias/${occ.id}`)}
                  className="w-full rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-[#0A58CA]/40 transition cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="font-bold text-sm text-[#0F172A] truncate">
                      {getProblemTitle(occ.problemId, occ.customProblemTitle)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <OccurrenceStatusBadge status={occ.status} />
                      <span className="text-xs text-slate-500">
                        {formatRelativeTime(occ.occurredAt)}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
