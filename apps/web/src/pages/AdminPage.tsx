import {
  DEFAULT_SAFETY_NOTICE,
  validateProcedureGraph,
  type ProcedureDTO,
  type ProcedureStepDTO,
  type SectorDTO,
  type ProblemDTO,
} from '@sos-igreja/shared';
import {
  ArrowLeft,
  CheckCircle2,
  Plus,
  ShieldAlert,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../services/api';

interface AdminStats {
  churches: number;
  users: number;
  sectors: number;
  problems: number;
  procedures: number;
  occurrences: number;
  pendingOccurrences: number;
}

export function AdminPage() {
  const { profile } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'stats' | 'churches' | 'users' | 'catalog' | 'editor' | 'audit'>('stats');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [churches, setChurches] = useState<Array<{ id: string; name: string; city?: string; state?: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string; isPlatformAdmin: boolean }>>([]);
  const [sectors, setSectors] = useState<SectorDTO[]>([]);
  const [problems, setProblems] = useState<ProblemDTO[]>([]);
  const [procedures, setProcedures] = useState<ProcedureDTO[]>([]);
  const [logs, setLogs] = useState<Array<{ id: string; action: string; entityType: string; createdAt: string }>>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Quick Church creation
  const [newChurchName, setNewChurchName] = useState('');
  const [newChurchCity, setNewChurchCity] = useState('');

  // Visual Procedure Editor state
  const [procSectorId, setProcSectorId] = useState('');
  const [procProblemId, setProcProblemId] = useState('');
  const [procName, setProcName] = useState('');
  const [procDesc, setProcDesc] = useState('');
  const [publishNow, setPublishNow] = useState(true);
  const [steps, setSteps] = useState<ProcedureStepDTO[]>([
    {
      stepKey: 'etapa_1',
      orderIndex: 0,
      title: 'Verificação inicial',
      question: 'O equipamento está ligado?',
      guidance: 'Verifique a luz indicadora de energia.',
      safetyWarning: DEFAULT_SAFETY_NOTICE,
      icon: 'power',
      isTerminal: true,
      options: [
        {
          optionKey: 'sim',
          orderIndex: 0,
          label: 'Sim, está ligado',
          tone: 'positive',
          nextStepKey: null,
          stopsForSafety: false,
          triggersResolutionPrompt: true,
        },
        {
          optionKey: 'nao',
          orderIndex: 1,
          label: 'Não, está desligado',
          tone: 'negative',
          nextStepKey: null,
          stopsForSafety: false,
          triggersResolutionPrompt: true,
        },
      ],
    },
  ]);

  async function loadAll() {
    setError('');
    try {
      const [sRes, cRes, uRes, secRes, probRes, procRes, aRes] = await Promise.all([
        apiRequest<AdminStats>('/admin/stats'),
        apiRequest<{ data: typeof churches }>('/admin/churches'),
        apiRequest<{ data: typeof users }>('/admin/users'),
        apiRequest<{ data: SectorDTO[] }>('/sectors'),
        apiRequest<{ data: ProblemDTO[] }>('/problems'),
        apiRequest<{ data: ProcedureDTO[] }>('/procedures'),
        apiRequest<{ data: typeof logs }>('/admin/audit-logs'),
      ]);
      setStats(sRes);
      setChurches(cRes.data);
      setUsers(uRes.data);
      setSectors(secRes.data);
      setProblems(probRes.data);
      setProcedures(procRes.data);
      setLogs(aRes.data);
      if (!procSectorId && secRes.data[0]) setProcSectorId(secRes.data[0].id);
      if (!procProblemId && probRes.data[0]) setProcProblemId(probRes.data[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar painel administrativo.');
    }
  }

  useEffect(() => {
    if (profile.isPlatformAdmin) {
      void loadAll();
    }
  }, [profile.isPlatformAdmin]);

  if (!profile.isPlatformAdmin) {
    return (
      <div className="p-8 max-w-md mx-auto text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-red-600 mx-auto" />
        <h1 className="text-xl font-bold text-[#0F172A]">Acesso restrito</h1>
        <p className="text-sm text-slate-600">
          O painel administrativo é restrito a usuários autorizados com permissão de administrador.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="px-5 py-2.5 rounded-xl bg-[#102A4C] text-white font-semibold text-sm cursor-pointer"
        >
          Voltar ao início
        </button>
      </div>
    );
  }

  const graphValidation = validateProcedureGraph(steps[0]?.stepKey ?? 'etapa_1', steps);

  function addStep() {
    const idx = steps.length + 1;
    setSteps((prev) => [
      ...prev,
      {
        stepKey: `etapa_${idx}`,
        orderIndex: prev.length,
        title: `Etapa ${idx}`,
        question: 'Qual é a próxima verificação?',
        guidance: '',
        icon: 'help-circle',
        isTerminal: true,
        options: [
          {
            optionKey: 'ok',
            orderIndex: 0,
            label: 'Sim, resolveu',
            tone: 'positive',
            nextStepKey: null,
            stopsForSafety: false,
            triggersResolutionPrompt: true,
          },
        ],
      },
    ]);
  }

  async function handleCreateChurch(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiRequest('/admin/churches', {
        method: 'POST',
        body: JSON.stringify({ name: newChurchName, city: newChurchCity || undefined }),
      });
      setNewChurchName('');
      setNewChurchCity('');
      setSuccess('Igreja criada com sucesso.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar igreja.');
    }
  }

  async function handleSaveProcedure(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!graphValidation.valid) {
      setError('Corrija os erros do grafo antes de salvar o procedimento.');
      return;
    }
    try {
      await apiRequest('/admin/procedures', {
        method: 'POST',
        body: JSON.stringify({
          sectorId: procSectorId,
          problemId: procProblemId,
          name: procName,
          description: procDesc,
          startStepKey: steps[0]!.stepKey,
          steps,
          publishImmediately: publishNow,
          isReviewableDemo: false,
        }),
      });
      setProcName('');
      setProcDesc('');
      setSuccess('Procedimento salvo no catálogo oficial com auditoria!');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar procedimento.');
    }
  }

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="flex items-center gap-3 px-4 py-4 lg:px-8 bg-white border-b border-slate-200 sticky top-0 z-10">
        <button
          type="button"
          onClick={() => navigate('/perfil')}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold text-[#0F172A]">Painel administrativo</h1>
          <p className="text-xs text-slate-500">Gestão de igrejas, catálogo e editor de procedimentos</p>
        </div>
      </header>

      <div className="px-4 py-5 lg:px-8 space-y-5">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['stats', 'Indicadores'],
              ['churches', 'Igrejas'],
              ['users', 'Usuários'],
              ['catalog', 'Catálogo'],
              ['editor', 'Editor de procedimentos'],
              ['audit', 'Auditoria'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border cursor-pointer ${
                tab === key
                  ? 'bg-[#102A4C] text-white border-[#102A4C]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
        {success && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {success}
          </div>
        )}

        {tab === 'stats' && stats && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              ['Igrejas', stats.churches],
              ['Usuários', stats.users],
              ['Setores', stats.sectors],
              ['Problemas', stats.problems],
              ['Procedimentos', stats.procedures],
              ['Ocorrências', stats.occurrences],
              ['Pendentes', stats.pendingOccurrences],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-2xl bg-white border border-slate-200 p-4">
                <div className="text-xs text-slate-500 font-semibold">{label}</div>
                <div className="text-2xl font-bold text-[#102A4C] mt-1">{value}</div>
              </div>
            ))}
          </div>
        )}

        {tab === 'churches' && (
          <div className="space-y-4">
            <form onSubmit={(e) => void handleCreateChurch(e)} className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                value={newChurchName}
                onChange={(e) => setNewChurchName(e.target.value)}
                placeholder="Nome da nova igreja"
                className="flex-1 h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
              <input
                type="text"
                value={newChurchCity}
                onChange={(e) => setNewChurchCity(e.target.value)}
                placeholder="Cidade (opcional)"
                className="sm:w-48 h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
              <button
                type="submit"
                className="h-11 px-5 rounded-xl bg-[#102A4C] text-white font-semibold text-sm cursor-pointer"
              >
                Cadastrar
              </button>
            </form>
            <div className="space-y-2">
              {churches.map((c) => (
                <div key={c.id} className="rounded-xl bg-white border border-slate-200 p-4 flex justify-between items-center">
                  <div>
                    <div className="font-bold text-sm text-[#0F172A]">{c.name}</div>
                    <div className="text-xs text-slate-500">{c.city || 'Sem cidade informada'}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.id} className="rounded-xl bg-white border border-slate-200 p-4 flex justify-between items-center">
                <div>
                  <div className="font-bold text-sm text-[#0F172A]">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </div>
                {u.isPlatformAdmin && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#102A4C] text-white text-xs font-semibold">
                    Admin
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'catalog' && (
          <div className="space-y-4">
            <h2 className="font-bold text-base text-[#0F172A]">Procedimentos publicados ({procedures.length})</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {procedures.map((p) => (
                <div key={p.id} className="rounded-xl bg-white border border-slate-200 p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sm text-[#0F172A]">{p.name}</div>
                    <span className="text-xs font-semibold text-[#0A58CA]">v{p.version}</span>
                  </div>
                  <p className="text-xs text-slate-500">{p.description}</p>
                  <div className="text-[11px] text-slate-400">
                    {p.activeVersion?.steps.length ?? 0} etapas •{' '}
                    {p.isReviewableDemo ? 'Conteúdo inicial revisável' : 'Oficial publicado'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'editor' && (
          <form onSubmit={(e) => void handleSaveProcedure(e)} className="rounded-2xl bg-white border border-slate-200 p-5 space-y-5">
            <div className="flex items-center gap-2 text-[#102A4C] font-bold">
              <Wrench className="w-5 h-5" />
              Criar procedimento orientado por dados (sem alterar código)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={procSectorId}
                onChange={(e) => setProcSectorId(e.target.value)}
                className="h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={procProblemId}
                onChange={(e) => setProcProblemId(e.target.value)}
                className="h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {problems.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>

            <input
              type="text"
              required
              value={procName}
              onChange={(e) => setProcName(e.target.value)}
              placeholder="Nome do procedimento"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
            />
            <textarea
              required
              rows={2}
              value={procDesc}
              onChange={(e) => setProcDesc(e.target.value)}
              placeholder="Descrição resumida para os voluntários"
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F172A]">Etapas ({steps.length})</h3>
                <button
                  type="button"
                  onClick={addStep}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EAF2FC] text-[#0A58CA] text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar etapa
                </button>
              </div>

              {steps.map((step, sIdx) => (
                <div key={step.stepKey} className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0A58CA]">{step.stepKey}</span>
                    {steps.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSteps((prev) => prev.filter((_, i) => i !== sIdx))}
                        className="text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={step.title}
                    onChange={(e) => {
                      const v = e.target.value;
                      setSteps((prev) => prev.map((st, i) => (i === sIdx ? { ...st, title: v } : st)));
                    }}
                    placeholder="Título da etapa"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
                  />
                  <input
                    type="text"
                    value={step.question}
                    onChange={(e) => {
                      const v = e.target.value;
                      setSteps((prev) => prev.map((st, i) => (i === sIdx ? { ...st, question: v } : st)));
                    }}
                    placeholder="Pergunta apresentada ao voluntário"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
                  />
                  <div className="space-y-2">
                    {step.options.map((opt, oIdx) => (
                      <div key={opt.optionKey} className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={opt.label}
                          onChange={(e) => {
                            const v = e.target.value;
                            setSteps((prev) =>
                              prev.map((st, i) =>
                                i === sIdx
                                  ? {
                                      ...st,
                                      options: st.options.map((o, j) =>
                                        j === oIdx ? { ...o, label: v } : o,
                                      ),
                                    }
                                  : st,
                              ),
                            );
                          }}
                          className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                          placeholder="Texto da opção"
                        />
                        <select
                          value={opt.nextStepKey ?? ''}
                          onChange={(e) => {
                            const v = e.target.value || null;
                            setSteps((prev) =>
                              prev.map((st, i) =>
                                i === sIdx
                                  ? {
                                      ...st,
                                      options: st.options.map((o, j) =>
                                        j === oIdx
                                          ? {
                                              ...o,
                                              nextStepKey: v,
                                              triggersResolutionPrompt: !v,
                                            }
                                          : o,
                                      ),
                                    }
                                  : st,
                              ),
                            );
                          }}
                          className="sm:w-44 h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                        >
                          <option value="">Ir para resultado final</option>
                          {steps
                            .filter((candidate) => candidate.stepKey !== step.stepKey)
                            .map((candidate) => (
                              <option key={candidate.stepKey} value={candidate.stepKey}>
                                → {candidate.stepKey}
                              </option>
                            ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {!graphValidation.valid && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
                <div className="font-bold">Avisos do validador de fluxo:</div>
                {graphValidation.issues.map((issue, idx) => (
                  <div key={idx}>• {issue.message}</div>
                ))}
              </div>
            )}

            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={publishNow}
                onChange={(e) => setPublishNow(e.target.checked)}
                className="w-4 h-4 accent-[#102A4C]"
              />
              Publicar imediatamente para os dispositivos
            </label>

            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white font-semibold text-sm cursor-pointer"
            >
              Salvar procedimento
            </button>
          </form>
        )}

        {tab === 'audit' && (
          <div className="space-y-2">
            {logs.map((l) => (
              <div key={l.id} className="rounded-xl bg-white border border-slate-200 p-3.5 text-xs flex justify-between gap-2">
                <span className="font-semibold text-[#0F172A]">{l.action} ({l.entityType})</span>
                <span className="text-slate-400">{new Date(l.createdAt).toLocaleString('pt-BR')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
