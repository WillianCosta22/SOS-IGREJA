import {
  OCCURRENCE_STATUS_LABELS,
  detectEquipmentFromText,
  type EquipmentCatalogDTO,
  type OccurrenceStatus,
} from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarClock, Info, Save, Sparkles, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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

const OTHER_EQUIPMENT = '__outro_equipamento__';
const OTHER_PROBLEM = '__outro__';

export function NewOccurrencePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { triggerSync } = useApp();

  const initialProblemParam = searchParams.get('problemId') ?? '';
  const initialEquipmentParam = searchParams.get('equipment') ?? '';

  const [sectorId, setSectorId] = useState(searchParams.get('sectorId') ?? '');
  // Procedimento/problema do catálogo é opcional: por padrão "problema livre".
  const [problemId, setProblemId] = useState(initialProblemParam);
  // Título do problema: obrigatório quando não há problema do catálogo selecionado.
  const [customProblemTitle, setCustomProblemTitle] = useState('');
  const [equipmentChoice, setEquipmentChoice] = useState('');
  const [customEquipment, setCustomEquipment] = useState(initialEquipmentParam);
  const [equipmentTouched, setEquipmentTouched] = useState(Boolean(initialEquipmentParam));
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
  const catalog = useLiveQuery(() => db.equipmentCatalog.orderBy('sortOrder').toArray(), [], []);
  const sectorEquipment = useMemo(
    () => catalog.filter((e) => e.sectorId === sectorId && e.isActive),
    [catalog, sectorId],
  );
  const equipmentGroups = useMemo(() => {
    const groups = new Map<string, EquipmentCatalogDTO[]>();
    for (const item of sectorEquipment) {
      const list = groups.get(item.category) ?? [];
      list.push(item);
      groups.set(item.category, list);
    }
    return [...groups.entries()];
  }, [sectorEquipment]);

  // Equipamento vindo de "usar como ponto de partida": tenta casar com o catálogo.
  useEffect(() => {
    if (!initialEquipmentParam || !sectorId || catalog.length === 0 || equipmentChoice) return;
    const match = catalog.find(
      (e) => e.sectorId === sectorId && e.name.toLowerCase() === initialEquipmentParam.trim().toLowerCase(),
    );
    if (match) {
      setEquipmentChoice(match.id);
      setCustomEquipment('');
    } else {
      setEquipmentChoice(OTHER_EQUIPMENT);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, sectorId]);

  // Se o problema selecionado não pertence ao setor atual, volta para problema livre.
  useEffect(() => {
    if (sectorId && problemId && problemId !== OTHER_PROBLEM && problems.length > 0) {
      if (!problems.some((p) => p.id === problemId)) setProblemId('');
    }
  }, [sectorId, problemId, problems]);

  const selectedProblem = problems.find((p) => p.id === problemId);
  const freeProblem = !problemId || problemId === OTHER_PROBLEM;

  // Detecção inteligente do equipamento a partir do que o usuário digita.
  const detection = useMemo(() => {
    if (!sectorId || catalog.length === 0) return null;
    const text = [customProblemTitle, description, equipmentChoice === OTHER_EQUIPMENT ? customEquipment : '']
      .filter(Boolean)
      .join(' ');
    if (text.trim().length < 3) return null;
    return detectEquipmentFromText(text, catalog, sectorId);
  }, [customProblemTitle, description, customEquipment, equipmentChoice, sectorId, catalog]);

  useEffect(() => {
    if (equipmentTouched || !detection || detection.otherSector) return;
    if (equipmentChoice !== detection.equipment.id) setEquipmentChoice(detection.equipment.id);
  }, [detection, equipmentTouched, equipmentChoice]);

  const selectedEquipment = catalog.find((e) => e.id === equipmentChoice);
  const equipmentName =
    equipmentChoice === OTHER_EQUIPMENT
      ? customEquipment.trim()
      : (selectedEquipment?.name ?? (equipmentChoice === '' ? customEquipment.trim() : ''));
  const problemTitle = freeProblem ? customProblemTitle.trim() : (selectedProblem?.title ?? '');

  const detectedSector =
    detection?.otherSector ? sectors.find((s) => s.id === detection.equipment.sectorId) : undefined;

  function handleSectorChange(next: string) {
    setSectorId(next);
    setProblemId('');
    if (!equipmentTouched) setEquipmentChoice('');
    else if (equipmentChoice !== OTHER_EQUIPMENT) setEquipmentChoice('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!sectorId) {
      setError('Escolha o setor onde o problema aconteceu.');
      return;
    }
    if (freeProblem && !customProblemTitle.trim()) {
      setError('Descreva em poucas palavras qual é o problema. Ex.: Teclado sem som.');
      return;
    }
    if (equipmentChoice === OTHER_EQUIPMENT && !customEquipment.trim()) {
      setError('Digite o nome do equipamento ou escolha um da lista.');
      return;
    }

    setSaving(true);
    try {
      const occurredAtIso = dateTimeLocal
        ? new Date(dateTimeLocal).toISOString()
        : new Date().toISOString();
      const occ = await createOccurrenceLocal({
        sectorId,
        problemId: !freeProblem ? problemId : null,
        customProblemTitle: freeProblem ? customProblemTitle.trim() : selectedProblem?.title ?? null,
        equipmentId: null,
        equipmentCatalogId: selectedEquipment?.id ?? null,
        equipmentName: equipmentName || null,
        equipmentLabel: equipmentName || null,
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
              Escolha o setor, conte qual é o problema e informe o equipamento. O app tenta identificar o
              equipamento pelo que você escreve, e você pode ajustar se precisar.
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
              onChange={(e) => handleSectorChange(e.target.value)}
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

          {/* Problem title (free text) */}
          {freeProblem && (
            <div className="space-y-2">
              <label htmlFor="customTitle" className="block text-sm font-semibold text-[#0F172A]">
                Qual foi o problema?
              </label>
              <input
                id="customTitle"
                type="text"
                value={customProblemTitle}
                onChange={(e) => setCustomProblemTitle(e.target.value)}
                placeholder="Ex.: Teclado sem som na caixa"
                maxLength={160}
                className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
              />
            </div>
          )}

          {/* Equipment */}
          <div className="space-y-2">
            <label htmlFor="equipment" className="block text-sm font-semibold text-[#0F172A]">
              Equipamento / Dispositivo
            </label>
            <div className="relative">
              <Wrench className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="equipment"
                disabled={!sectorId}
                value={equipmentChoice}
                onChange={(e) => {
                  setEquipmentTouched(true);
                  setEquipmentChoice(e.target.value);
                  if (e.target.value !== OTHER_EQUIPMENT) setCustomEquipment('');
                }}
                className="w-full h-12 pl-11 pr-4 rounded-xl bg-white border border-slate-200 text-sm text-[#0F172A] disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
              >
                <option value="">
                  {sectorId ? 'Não sei / não informar' : 'Escolha o setor primeiro'}
                </option>
                {equipmentGroups.map(([category, items]) => (
                  <optgroup key={category} label={category}>
                    {items.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {sectorId && <option value={OTHER_EQUIPMENT}>Outro equipamento (digitar)</option>}
              </select>
            </div>
            {equipmentChoice === OTHER_EQUIPMENT && (
              <input
                id="customEquipment"
                aria-label="Nome do outro equipamento"
                type="text"
                value={customEquipment}
                onChange={(e) => setCustomEquipment(e.target.value)}
                placeholder="Digite o equipamento. Ex.: Pedestal de microfone"
                maxLength={160}
                className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
              />
            )}
            {!equipmentTouched && detection && !detection.otherSector && selectedEquipment && (
              <p className="text-xs text-[#0A58CA] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Equipamento identificado pelo seu relato: <strong>{selectedEquipment.name}</strong>
              </p>
            )}
            {detection?.otherSector && detectedSector && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex flex-wrap items-center gap-2">
                <span>
                  Parece ser <strong>{detection.equipment.name}</strong>, do setor{' '}
                  <strong>{detectedSector.name}</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSectorId(detectedSector.id);
                    setProblemId('');
                    setEquipmentTouched(false);
                    setEquipmentChoice(detection.equipment.id);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
                >
                  Trocar para {detectedSector.name}
                </button>
              </div>
            )}
          </div>

          {/* Procedure / catalog problem (optional) */}
          <div className="space-y-2">
            <label htmlFor="problem" className="block text-sm font-semibold text-[#0F172A]">
              Procedimento de diagnóstico relacionado (opcional)
            </label>
            <select
              id="problem"
              disabled={!sectorId}
              value={freeProblem ? '' : problemId}
              onChange={(e) => setProblemId(e.target.value)}
              className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-sm text-[#0F172A] disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
            >
              <option value="">Nenhum procedimento específico (problema livre)</option>
              {problems.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            {!freeProblem && (
              <div className="space-y-2">
                <label htmlFor="linkedTitle" className="block text-xs font-semibold text-slate-600">
                  Título personalizado (opcional)
                </label>
                <input
                  id="linkedTitle"
                  type="text"
                  value={customProblemTitle}
                  onChange={(e) => setCustomProblemTitle(e.target.value)}
                  placeholder={selectedProblem?.title ?? ''}
                  maxLength={160}
                  className="w-full h-11 px-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
                />
              </div>
            )}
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
            title={problemTitle}
            equipmentName={equipmentName || null}
            description={description}
          />

          {/* Initial status pills */}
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
