import {
  OCCURRENCE_STATUSES,
  OCCURRENCE_STATUS_LABELS,
  type OccurrenceStatus,
} from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  CheckCircle2,
  CloudUpload,
  LifeBuoy,
  Pencil,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { OccurrenceStatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db, isRecordInActiveScope } from '../db/local-db';
import { startDiagnosticSessionLocal, updateOccurrenceLocal } from '../db/repositories';
import { formatDateTimeBr, formatRelativeTime } from '../utils/format';

export function OccurrenceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { triggerSync, profile } = useApp();

  const [editing, setEditing] = useState(false);
  const [editStatus, setEditStatus] = useState<OccurrenceStatus>('em_andamento');
  const [editEquipment, setEditEquipment] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [showInvalidated, setShowInvalidated] = useState(false);

  const storedOcc = useLiveQuery(() => (id ? db.occurrences.get(id) : undefined), [id]);
  // Nunca exibe ocorrência de outra igreja ou sem igreja ativa (ex.: link direto por URL)
  const occ = storedOcc && isRecordInActiveScope(storedOcc, profile) ? storedOcc : undefined;
  const sector = useLiveQuery(
    () => (occ ? db.sectors.get(occ.sectorId) : undefined),
    [occ?.sectorId],
  );
  const problem = useLiveQuery(
    () => (occ?.problemId ? db.problems.get(occ.problemId) : undefined),
    [occ?.problemId],
  );
  const procedures = useLiveQuery(
    () => (occ ? db.procedures.where('sectorId').equals(occ.sectorId).toArray() : []),
    [occ?.sectorId],
    [],
  );
  const sessions = useLiveQuery(
    () =>
      id
        ? db.diagnosticSessions.where('occurrenceId').equals(id).reverse().sortBy('startedAt')
        : [],
    [id],
    [],
  );
  const allAnswers = useLiveQuery(() => db.diagnosticAnswers.toArray(), [], []);
  const events = useLiveQuery(
    () => (id ? db.occurrenceEvents.where('occurrenceId').equals(id).reverse().sortBy('createdAt') : []),
    [id],
    [],
  );

  if (!occ) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-slate-600">Ocorrência não encontrada neste dispositivo.</p>
        <button
          type="button"
          onClick={() => navigate('/historico')}
          className="px-4 py-2 rounded-xl bg-[#102A4C] text-white text-sm font-semibold cursor-pointer"
        >
          Ver histórico
        </button>
      </div>
    );
  }

  const title = problem?.title ?? occ.customProblemTitle ?? 'Ocorrência';
  const sessionIds = new Set(sessions.map((s) => s.id));
  const relatedAnswers = allAnswers
    .filter((a) => sessionIds.has(a.sessionId))
    .sort((a, b) => a.answeredAt.localeCompare(b.answeredAt));
  const activeAnswers = relatedAnswers.filter((a) => !a.isInvalidated);
  const invalidatedAnswers = relatedAnswers.filter((a) => a.isInvalidated);

  function openEdit() {
    setEditStatus(occ!.status);
    setEditEquipment(occ!.equipmentLabel ?? '');
    setEditDescription(occ!.description);
    setEditSummary(occ!.resolutionSummary ?? '');
    setEditing(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    await updateOccurrenceLocal(occ!.id, {
      status: editStatus,
      equipmentLabel: editEquipment.trim() || null,
      description: editDescription.trim(),
      resolutionSummary: editSummary.trim() || null,
    });
    setEditing(false);
    void triggerSync(false);
  }

  async function handleTryAnotherProcedure() {
    const proc =
      (occ!.problemId ? procedures.find((p) => p.problemId === occ!.problemId) : undefined) ??
      procedures[0];
    if (!proc) {
      navigate(`/setores/${occ!.sectorId}`);
      return;
    }
    const { session } = await startDiagnosticSessionLocal({
      procedure: proc,
      existingOccurrenceId: occ!.id,
    });
    navigate(`/diagnostico/${session.id}`);
  }

  function handleUseAsStartingPoint() {
    const params = new URLSearchParams();
    params.set('sectorId', occ!.sectorId);
    if (occ!.problemId) params.set('problemId', occ!.problemId);
    if (occ!.equipmentLabel) params.set('equipment', occ!.equipmentLabel);
    if (occ!.description) params.set('description', occ!.description);
    params.set('sourceId', occ!.id);
    navigate(`/ocorrencias/nova?${params.toString()}`);
  }

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="flex items-center justify-between gap-3 px-4 py-4 bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Voltar"
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#0F172A] leading-tight truncate">{title}</h1>
            <p className="text-xs text-slate-500">{sector?.name ?? 'Setor'}</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Editar registro"
          onClick={openEdit}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer shrink-0"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </header>

      <div className="px-4 py-5 lg:px-8 max-w-2xl mx-auto space-y-5">
        {/* Status & meta */}
        <div className="flex flex-wrap items-center gap-2.5">
          <OccurrenceStatusBadge status={occ.status} />
          <span className="text-xs text-slate-500">
            Registrada {formatRelativeTime(occ.occurredAt).toLowerCase()}
          </span>
          {occ.syncStatus === 'pending' && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A58CA]">
              <CloudUpload className="w-3.5 h-3.5" />
              Pendente de envio
            </span>
          )}
          {occ.syncStatus === 'synced' && occ.churchId && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#137333]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Sincronizado
            </span>
          )}
        </div>

        {/* Inline Edit Form */}
        {editing && (
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="rounded-2xl bg-white border-2 border-[#0A58CA]/30 p-5 space-y-4"
          >
            <h2 className="font-bold text-base text-[#0F172A]">Editar registro</h2>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as OccurrenceStatus)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {OCCURRENCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {OCCURRENCE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">Equipamento</label>
              <input
                type="text"
                value={editEquipment}
                onChange={(e) => setEditEquipment(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">Descrição</label>
              <textarea
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">
                Resumo da solução / resultado
              </label>
              <textarea
                rows={2}
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-[#102A4C] text-white font-semibold text-sm cursor-pointer"
              >
                Salvar alterações
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 h-11 rounded-xl border border-slate-200 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {/* Record Details Card — matching prototype screen 6 part 1 */}
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
          <h2 className="text-base font-bold text-[#0F172A]">Dados do registro</h2>
          <dl className="grid grid-cols-[120px_1fr] gap-y-2.5 gap-x-3 text-sm">
            <dt className="text-slate-500">Problema</dt>
            <dd className="font-bold text-[#0F172A]">{title}</dd>

            <dt className="text-slate-500">Setor</dt>
            <dd className="font-bold text-[#0F172A]">{sector?.name ?? '—'}</dd>

            <dt className="text-slate-500 inline-flex items-center gap-1">
              <Wrench className="w-3.5 h-3.5" />
              Equipamento
            </dt>
            <dd className="font-bold text-[#0F172A]">{occ.equipmentLabel || 'Não informado'}</dd>

            <dt className="text-slate-500">Data</dt>
            <dd className="font-bold text-[#0F172A]">{formatDateTimeBr(occ.occurredAt)}</dd>

            <dt className="text-slate-500">Origem</dt>
            <dd className="font-medium text-slate-700">
              {occ.originMode === 'local' ? 'Acesso simplificado (local)' : 'Conta da igreja'}
            </dd>
          </dl>

          {occ.description && (
            <div className="rounded-xl bg-[#F4F7FB] p-4 space-y-1">
              <div className="text-xs font-bold text-slate-700">Descrição</div>
              <p className="text-sm text-slate-700 leading-relaxed">{occ.description}</p>
            </div>
          )}
        </section>

        {/* Executed steps — matching prototype screen 6 part 1 & 2 */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F172A]">Etapas executadas</h2>
            {invalidatedAnswers.length > 0 && (
              <button
                type="button"
                onClick={() => setShowInvalidated((v) => !v)}
                className="text-xs font-semibold text-[#0A58CA] hover:underline cursor-pointer"
              >
                {showInvalidated ? 'Ocultar alteradas' : `Ver ${invalidatedAnswers.length} alterada(s)`}
              </button>
            )}
          </div>

          {activeAnswers.length > 0 ? (
            <div className="space-y-2.5">
              {activeAnswers.map((ans) => (
                <div
                  key={ans.id}
                  className="rounded-2xl bg-white border border-slate-200 p-4 space-y-1"
                >
                  <div className="text-xs text-slate-500">{ans.stepTitle}</div>
                  <div className="text-sm font-bold text-[#0F172A]">{ans.optionLabel}</div>
                </div>
              ))}
              {showInvalidated &&
                invalidatedAnswers.map((ans) => (
                  <div
                    key={ans.id}
                    className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-4 space-y-1 opacity-80"
                  >
                    <div className="text-xs text-slate-500">
                      {ans.stepTitle} (substituída ao alterar resposta)
                    </div>
                    <div className="text-sm font-medium text-slate-600 line-through">
                      {ans.optionLabel}
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
              Nenhuma etapa de diagnóstico executada nesta ocorrência ainda.
            </div>
          )}
        </section>

        {/* Registered result */}
        {occ.resolutionSummary && (
          <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-2">
            <h2 className="text-base font-bold text-[#0F172A]">Resultado registrado</h2>
            <p className="text-sm text-slate-700 leading-relaxed">{occ.resolutionSummary}</p>
          </section>
        )}

        {/* Action buttons — matching prototype screen 6 part 2 */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleTryAnotherProcedure()}
            className="w-full h-[52px] rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LifeBuoy className="w-4 h-4" />
            Tentar outro procedimento
          </button>

          <button
            type="button"
            onClick={handleUseAsStartingPoint}
            className="w-full h-12 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Wrench className="w-4 h-4" />
            Usar como ponto de partida
          </button>

          <button
            type="button"
            onClick={openEdit}
            className="w-full h-11 rounded-xl text-[#0F172A] hover:bg-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            Editar registro
          </button>
        </div>

        {/* Audit/Event timeline */}
        {events.length > 0 && (
          <section className="space-y-2 pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Histórico de alterações
            </h3>
            <div className="space-y-1.5">
              {events.map((evt) => (
                <div
                  key={evt.id}
                  className="text-xs text-slate-500 flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-slate-100"
                >
                  <span>
                    {evt.eventType === 'occurrence.created'
                      ? 'Ocorrência registrada'
                      : evt.eventType === 'occurrence.cloned_from_previous'
                        ? 'Criada a partir de ocorrência anterior'
                        : evt.eventType === 'diagnostic.completed'
                          ? 'Diagnóstico finalizado'
                          : 'Registro atualizado'}
                  </span>
                  <span>{formatDateTimeBr(evt.createdAt)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
