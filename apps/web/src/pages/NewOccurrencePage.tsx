import { OCCURRENCE_STATUS_LABELS, type OccurrenceStatus } from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarClock, Info, Save, Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AiSuggestionPanel } from '../components/AiSuggestionPanel';
import { useApp } from '../context/AppContext';
import { db } from '../db/local-db';
import { createOccurrenceLocal } from '../db/repositories';
import { toDatetimeLocalValue } from '../utils/format';

const INITIAL_STATUS_OPTIONS: OccurrenceStatus[] = [
  'em_andamento',
  'nao_resolvido',
  'resolvido',
  'em_acompanhamento',
];

export function NewOccurrencePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { triggerSync } = useApp();

  const [sectorId, setSectorId] = useState(searchParams.get('sectorId') ?? '');
  const [problemId, setProblemId] = useState(searchParams.get('problemId') ?? '');
  const [customProblemTitle, setCustomProblemTitle] = useState('');
  const [equipmentLabel, setEquipmentLabel] = useState(searchParams.get('equipment') ?? '');
  const [description, setDescription] = useState(searchParams.get('description') ?? '');
  const [status, setStatus] = useState<OccurrenceStatus>('em_andamento');
  const [dateTimeLocal, setDateTimeLocal] = useState(toDatetimeLocalValue());
  const [sourceOccurrenceId] = useState(searchParams.get('sourceId') || null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const sectors = useLiveQuery(() => db.sectors.orderBy('sortOrder').toArray(), [], []);
  const problems = useLiveQuery(
    () => (sectorId ? db.problems.where('sectorId').equals(sectorId).toArray() : []),
    [sectorId],
    [],
  );
  const equipment = useLiveQuery(
    () => (sectorId ? db.equipment.where('sectorId').equals(sectorId).toArray() : []),
    [sectorId],
    [],
  );

  // Reset problem only when user manually switches sector
  useEffect(() => {
    if (sectorId && problemId && problems.length > 0 && !problems.some((p) => p.id === problemId)) {
      if (problemId !== '__outro__') setProblemId('');
    }
  }, [sectorId, problemId, problems]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!sectorId) {
      setError('Escolha o setor onde o problema aconteceu.');
      return;
    }
    if (!problemId && !customProblemTitle.trim()) {
      setError('Selecione um problema identificado ou descreva qual é o problema.');
      return;
    }

    setSaving(true);
    try {
      const occurredAtIso = dateTimeLocal
        ? new Date(dateTimeLocal).toISOString()
        : new Date().toISOString();
      const occ = await createOccurrenceLocal({
        sectorId,
        problemId: problemId && problemId !== '__outro__' ? problemId : null,
        customProblemTitle:
          problemId === '__outro__' ? customProblemTitle.trim() : undefined,
        equipmentLabel,
        description,
        status,
        occurredAt: occurredAtIso,
        sourceOccurrenceId,
      });
      void triggerSync(false);
      navigate(`/ocorrencias/${occ.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a ocorrência.');
    } finally {
      setSaving(false);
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
          <h1 className="text-lg font-bold text-[#0F172A] leading-tight">
            {sourceOccurrenceId ? 'Nova ocorrência baseada em anterior' : 'Registrar ocorrência'}
          </h1>
          <p className="text-xs text-slate-500">Salvo localmente mesmo sem internet</p>
        </div>
      </header>

      <div className="px-4 py-5 lg:px-8 max-w-2xl mx-auto space-y-5">
        <div className="rounded-2xl bg-[#EAF2FC] border border-[#C7DCF7] p-4 flex items-start gap-3">
          <Info className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[#102A4C]">Registro simples</h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              Escolha o setor e o problema mais parecido. Se não tiver certeza, registre como está:
              a equipe pode ajustar depois.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 font-medium">
              {error}
            </div>
          )}

          {/* Sector */}
          <div className="space-y-2">
            <label htmlFor="sector" className="block text-sm font-semibold text-[#0F172A]">
              Setor
            </label>
            <select
              id="sector"
              value={sectorId}
              onChange={(e) => setSectorId(e.target.value)}
              className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
            >
              <option value="">Onde aconteceu?</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Problem */}
          <div className="space-y-2">
            <label htmlFor="problem" className="block text-sm font-semibold text-[#0F172A]">
              Problema identificado
            </label>
            <select
              id="problem"
              disabled={!sectorId}
              value={problemId}
              onChange={(e) => setProblemId(e.target.value)}
              className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-sm text-[#0F172A] disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
            >
              <option value="">
                {sectorId ? 'Selecione o problema' : 'Escolha o setor primeiro'}
              </option>
              {problems.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
              {sectorId && <option value="__outro__">Outro problema não listado</option>}
            </select>
          </div>

          {problemId === '__outro__' && (
            <div className="space-y-2">
              <label htmlFor="customTitle" className="block text-sm font-semibold text-[#0F172A]">
                Qual foi o problema?
              </label>
              <input
                id="customTitle"
                type="text"
                value={customProblemTitle}
                onChange={(e) => setCustomProblemTitle(e.target.value)}
                placeholder="Ex.: Cabo HDMI quebrado no púlpito"
                className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
              />
            </div>
          )}

          {/* Equipment */}
          <div className="space-y-2">
            <label htmlFor="equipment" className="block text-sm font-semibold text-[#0F172A]">
              Equipamento relacionado (opcional)
            </label>
            <div className="relative">
              <Wrench className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="equipment"
                list="sector-equipment-list"
                type="text"
                value={equipmentLabel}
                onChange={(e) => setEquipmentLabel(e.target.value)}
                placeholder="Ex.: microfone sem fio"
                className="w-full h-12 pl-11 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
              />
              <datalist id="sector-equipment-list">
                {equipment.map((eq) => (
                  <option key={eq.id} value={eq.name} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <label htmlFor="description" className="block text-sm font-semibold text-[#0F172A]">
              Descrição livre (opcional)
            </label>
            <textarea
              id="description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Conte com suas palavras o que aconteceu."
              className="w-full p-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
            />
          </div>

          {/* Assistente IA */}
          <AiSuggestionPanel
            sectorId={sectorId}
            title={
              problemId === '__outro__'
                ? customProblemTitle
                : (problems.find((p) => p.id === problemId)?.title ?? '')
            }
            description={[equipmentLabel.trim() ? 'Equipamento: ' + equipmentLabel.trim() : '', description]
              .filter(Boolean)
              .join('. ')}
          />

          {/* Initial status pills — matching prototype screen 5 part 2 */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold text-[#0F172A]">Status inicial</span>
            <div className="flex flex-wrap gap-2">
              {INITIAL_STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setStatus(opt)}
                  className={`px-4 py-2 rounded-full text-sm font-semibold border transition cursor-pointer ${
                    status === opt
                      ? 'bg-[#102A4C] text-white border-[#102A4C]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {OCCURRENCE_STATUS_LABELS[opt]}
                </button>
              ))}
            </div>
          </div>

          {/* Date and time */}
          <div className="space-y-2">
            <label htmlFor="occurredAt" className="block text-sm font-semibold text-[#0F172A]">
              Data e hora
            </label>
            <div className="relative">
              <CalendarClock className="w-4 h-4 text-[#0A58CA] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="occurredAt"
                type="datetime-local"
                value={dateTimeLocal}
                onChange={(e) => setDateTimeLocal(e.target.value)}
                className="w-full h-12 pl-11 pr-4 rounded-xl bg-[#EAF2FC] border border-[#C7DCF7] text-sm font-semibold text-[#102A4C] focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full h-[52px] rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Salvando...' : 'Salvar ocorrência'}
            </button>

            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-full h-11 rounded-xl text-[#0F172A] hover:bg-slate-100 font-semibold text-sm transition cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
