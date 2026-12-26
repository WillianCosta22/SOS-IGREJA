import { occurrenceDisplayTitle, searchCuratedKnowledge, type CuratedKnowledgeCase } from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  ChevronsRight,
  History,
  Info,
  Loader2,
  PlayCircle,
  PlusCircle,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DynamicIcon } from '../components/Icons';
import { CuratedKnowledgeCard, CuratedKnowledgeSection } from '../components/CuratedKnowledgeSection';
import { OccurrenceStatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db, filterRecordsForActiveScope } from '../db/local-db';
import { computeSectorInsights, startDiagnosticSessionLocal } from '../db/repositories';
import { ApiError, matchProblemsWithAi, type AiMatchProblemsResponse } from '../services/api';
import { formatRelativeTime } from '../utils/format';

export function SectorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile, isOnline } = useApp();
  const [problemSearch, setProblemSearch] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [showOtherForm, setShowOtherForm] = useState(false);
  const [otherDescription, setOtherDescription] = useState('');
  const [matchingAi, setMatchingAi] = useState(false);
  const [matchError, setMatchError] = useState('');
  const [matchResult, setMatchResult] = useState<AiMatchProblemsResponse | null>(null);
  const [curatedMatches, setCuratedMatches] = useState<CuratedKnowledgeCase[]>([]);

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
  const allSectors = useLiveQuery(() => db.sectors.toArray(), [], []);
  const allProblems = useLiveQuery(() => db.problems.toArray(), [], []);
  const allProcedures = useLiveQuery(() => db.procedures.toArray(), [], []);
  const sectorOccurrences = useLiveQuery(
    () => (id ? db.occurrences.where('sectorId').equals(id).toArray() : []),
    [id],
    [],
  );
  const occurrences = useMemo(
    () => filterRecordsForActiveScope(sectorOccurrences, profile),
    [sectorOccurrences, profile],
  );
  const curatedCases = useLiveQuery(() => db.curatedKnowledge.toArray(), [], []);
  const sectorCuratedCases = useMemo(
    () => (sector ? curatedCases.filter((c) => c.sectorSlug === sector.slug) : []),
    [curatedCases, sector],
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

  async function handleStartProcedure(problemId: string, existingOccId?: string, targetSectorId?: string) {
    const proc =
      procedures.find((p) => p.problemId === problemId) ??
      allProcedures.find((p) => p.problemId === problemId);
    if (!proc) {
      navigate(`/ocorrencias/nova?sectorId=${targetSectorId ?? sector!.id}&problemId=${problemId}`);
      return;
    }
    const { session } = await startDiagnosticSessionLocal({
      procedure: proc,
      existingOccurrenceId: existingOccId,
    });
    navigate(`/diagnostico/${session.id}`);
  }

  function runOfflineMatch(desc: string): AiMatchProblemsResponse {
    const norm = (s: string) =>
      s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const tokens = norm(desc)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    const sectorNameMap = new Map(allSectors.map((s) => [s.id, s.name]));
    const procMap = new Map(allProcedures.map((pr) => [pr.problemId, pr.id]));
    const scored = allProblems
      .map((p) => {
        const hay = norm([p.title, p.description, ...p.keywords].join(' '));
        let score = p.sectorId === sector!.id ? 2 : 0;
        for (const t of tokens) {
          if (hay.includes(t)) score += 3;
        }
        return { p, score };
      })
      .filter((x) => x.score >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    return {
      matchedProblems: scored.map(({ p, score }) => ({
        problemId: p.id,
        procedureId: procMap.get(p.id) ?? null,
        title: p.title,
        sectorId: p.sectorId,
        sectorName: sectorNameMap.get(p.sectorId) ?? sector!.name,
        reason:
          p.sectorId === sector!.id
            ? 'Palavras-chave semelhantes neste setor.'
            : `Problema semelhante encontrado no setor ${sectorNameMap.get(p.sectorId) ?? 'outro setor'}.`,
        confidence: score >= 8 ? 'alta' : score >= 5 ? 'media' : 'baixa',
      })),
      summary:
        scored.length > 0
          ? 'Modo offline: encontramos procedimentos parecidos no catálogo local.'
          : 'Modo offline: não encontramos um procedimento exato. Você pode registrar a ocorrência diretamente.',
      immediateSteps: [],
      caution: null,
      source: 'fallback',
      model: null,
      fallbackReason: 'Sem conexão com a internet no momento.',
    };
  }

  async function handleMatchOtherProblem() {
    const trimmed = otherDescription.trim();
    if (trimmed.length < 5) {
      setMatchError('Descreva o problema com pelo menos 5 caracteres.');
      return;
    }
    setMatchError('');
    setMatchingAi(true);
    // Soluções confirmadas da base curada local (funciona offline e complementa a IA)
    setCuratedMatches(searchCuratedKnowledge(trimmed, sector!.slug, curatedCases, { limit: 3 }));
    try {
      if (isOnline && profile.activeChurchId) {
        const res = await matchProblemsWithAi({
          churchId: profile.activeChurchId,
          sectorId: sector!.id,
          description: trimmed,
        });
        setMatchResult(res);
      } else {
        setMatchResult(runOfflineMatch(trimmed));
      }
    } catch (err) {
      setMatchResult(runOfflineMatch(trimmed));
      if (err instanceof ApiError) {
        setMatchError(err.message);
      }
    } finally {
      setMatchingAi(false);
    }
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

                <button
                  type="button"
                  onClick={() => {
                    setShowOtherForm((v) => !v);
                    setMatchError('');
                  }}
                  className={`w-full flex items-center justify-between gap-2 p-3 rounded-xl border text-left text-sm font-semibold transition cursor-pointer ${
                    showOtherForm
                      ? 'border-[#0A58CA] bg-[#EAF2FC] text-[#0A58CA]'
                      : 'border-dashed border-[#0A58CA]/50 bg-[#F7FAFF] hover:border-[#0A58CA] hover:bg-[#EAF2FC]/50 text-[#0A58CA]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    Outro problema (descrever para a IA)
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              </div>

              {showOtherForm && (
                <div className="mt-2 rounded-xl bg-[#F7FAFF] border border-[#C7DCF7] p-4 space-y-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="other-problem-desc"
                      className="block text-xs font-bold text-[#102A4C]"
                    >
                      Descreva o problema que está acontecendo
                    </label>
                    <textarea
                      id="other-problem-desc"
                      rows={3}
                      value={otherDescription}
                      onChange={(e) => setOtherDescription(e.target.value)}
                      placeholder="Ex.: o som do teclado tá chiando quando ligo no canal 5"
                      className="w-full p-3 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                    />
                  </div>

                  {matchError && (
                    <p className="text-xs font-semibold text-red-700">{matchError}</p>
                  )}

                  <button
                    type="button"
                    disabled={matchingAi}
                    onClick={() => void handleMatchOtherProblem()}
                    className="w-full h-11 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    {matchingAi ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {matchingAi
                      ? 'Analisando com IA...'
                      : 'Analisar com IA e buscar procedimentos parecidos'}
                  </button>

                  {matchResult && (
                    <div className="pt-2 border-t border-[#C7DCF7] space-y-3">
                      {matchResult.matchedProblems.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-bold uppercase tracking-wide text-[#0A58CA]">
                            Procedimentos parecidos no sistema
                          </p>
                          {matchResult.matchedProblems.map((m) => (
                            <div
                              key={m.problemId}
                              className="rounded-xl bg-white border border-slate-200 p-3 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-[#0F172A]">{m.title}</div>
                                  <div className="text-[11px] text-slate-500">
                                    Setor: {m.sectorName}
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                    m.confidence === 'alta'
                                      ? 'bg-emerald-100 text-[#137333]'
                                      : m.confidence === 'media'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {m.confidence === 'alta'
                                    ? 'Alta correspondência'
                                    : m.confidence === 'media'
                                      ? 'Média correspondência'
                                      : 'Relacionado'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 leading-snug">{m.reason}</p>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleStartProcedure(m.problemId, undefined, m.sectorId)
                                }
                                className="w-full h-9 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Wrench className="w-3.5 h-3.5" />
                                Iniciar este diagnóstico
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#102A4C]">
                          <Sparkles className="w-3.5 h-3.5 text-[#0A58CA]" />
                          {matchResult.source === 'ai' ? 'Sugestão imediata da IA' : 'Análise rápida'}
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          {matchResult.summary}
                        </p>
                        {matchResult.immediateSteps.length > 0 && (
                          <ol className="list-decimal list-inside space-y-1 text-xs text-slate-700">
                            {matchResult.immediateSteps.map((step, idx) => (
                              <li key={idx} className="leading-snug">
                                {step}
                              </li>
                            ))}
                          </ol>
                        )}
                        {matchResult.caution && (
                          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-800 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            <span>{matchResult.caution}</span>
                          </div>
                        )}
                      </div>

                      {curatedMatches.length > 0 && (
                        <div className="rounded-xl bg-white border border-emerald-200 p-3 space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#137333]">
                            <Wrench className="w-3.5 h-3.5" />
                            Soluções confirmadas da comunidade parecidas
                          </div>
                          <div className="space-y-2">
                            {curatedMatches.map((item) => (
                              <CuratedKnowledgeCard key={item.id} item={item} compact />
                            ))}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/ocorrencias/nova?sectorId=${encodeURIComponent(sector.id)}&description=${encodeURIComponent(otherDescription.trim())}`,
                          )
                        }
                        className="w-full h-10 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#102A4C] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4" />
                        Registrar ocorrência com esta descrição
                      </button>
                    </div>
                  )}
                </div>
              )}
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

        {/* Base de conhecimento curada: soluções confirmadas da comunidade */}
        <CuratedKnowledgeSection cases={sectorCuratedCases} />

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
