import {
  occurrenceDisplayTitle,
  occurrenceEquipmentName,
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
  Ban,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AiOccurrenceTexts } from '../components/AiOccurrenceTexts';
import { OccurrenceStatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db, isRecordInActiveScope } from '../db/local-db';
import {
  cancelOccurrenceLocal,
  canCancelOccurrenceLocal,
  startDiagnosticSessionLocal,
  updateOccurrenceLocal,
} from '../db/repositories';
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
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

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

  const title = occurrenceDisplayTitle(occ, problem?.title);
  const equipmentName = occurrenceEquipmentName(occ);
  const sessionIds = new Set(sessions.map((s) => s.id));
  const relatedAnswers = allAnswers
    .filter((a) => sessionIds.has(a.sessionId))
    .sort((a, b) => a.answeredAt.localeCompare(b.answeredAt));
  const activeAnswers = relatedAnswers.filter((a) => !a.isInvalidated);
  const invalidatedAnswers = relatedAnswers.filter((a) => a.isInvalidated);

  function openEdit() {
    setEditStatus(occ!.status);
    setEditEquipment(occurrenceEquipmentName(occ!) ?? '');
    setEditDescription(occ!.description);
    setEditSummary(occ!.resolutionSummary ?? '');
    setEditing(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    await updateOccurrenceLocal(occ!.id, {
      status: editStatus,
      equipmentLabel: editEquipment.trim() || null,
      equipmentName: editEquipment.trim() || null,
      description: editDescription.trim(),
      resolutionSummary: editSummary.trim() || null,
    });
    setEditing(false);
    void triggerSync(false);
  }

  async function handleTryAnotherProcedure() {
    // Só inicia o procedimento ligado ao problema da ocorrência. Ocorrências livres (sem problema
    // do catálogo) nunca recebem o primeiro procedimento do setor, que em Sonorização é "Microfone sem som".
    const proc = occ!.problemId ? procedures.find((p) => p.problemId === occ!.problemId) : undefined;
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

  async function handleCancelOccurrence() {
    setCancelling(true);
    setCancelError('');
    try {
      await cancelOccurrenceLocal(occ!.id, cancelReason);
      setConfirmCancel(false);
      setCancelReason('');
      void triggerSync(false);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Não foi possível cancelar a ocorrência.');
    } finally {
      setCancelling(false);
    }
  }

  function handleUseAsStartingPoint() {
    const params = new URLSearchParams();
    params.set('sectorId', occ!.sectorId);
    if (occ!.problemId) params.set('problemId', occ!.problemId);
    const eqName = occurrenceEquipmentName(occ!);
    if (eqName) params.set('equipment', eqName);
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
          {equipmentName && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EAF2FC] text-[#0A58CA]">
              <Wrench className="w-3.5 h-3.5" />
              {equipmentName}
            </span>
          )}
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
                {OCCURRENCE_STATUSES.filter((s) => s !== 'cancelada' || occ.status === 'cancelada').map((s) => (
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
            <dd className="font-bold text-[#0F172A]">{equipmentName || 'Não informado'}</dd>

            <dt className="text-slate-500">Data</dt>
            <dd className="font-bold text-[#0F172A]">{formatDateTimeBr(occ.occurredAt)}</dd>

            <dt className="text-slate-500">Origem</dt>
            <dd className="font-medium text-slate-700">
              {occ.originMode === 'local' ? 'Acesso simplificado (local)' : 'Conta da igreja'}
            </dd>
          </dl>

        </section>

        {/* Descrição e resultado (com versão aprimorada por IA e "Ver texto original") */}
        <AiOccurrenceTexts occ={occ} />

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


        {/* Action buttons — matching prototype screen 6 part 2 */}
        <div className="space-y-2.5 pt-1">
          {occ.status === 'resolvido' ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-[#137333] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Esta ocorrência já foi resolvida — não é necessário tentar outro método.</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleTryAnotherProcedure()}
              className="w-full h-[52px] rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <LifeBuoy className="w-4 h-4" />
              Tentar outro procedimento
            </button>
          )}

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

        {/* Cancelamento */}
        {occ.status === 'cancelada' && occ.cancellationReason && (
          <div className="rounded-2xl bg-slate-100 border border-slate-200 p-4 text-sm text-slate-700">
            <span className="font-semibold">Motivo do cancelamento: </span>
            {occ.cancellationReason}
          </div>
        )}
        {occ.status !== 'cancelada' && canCancelOccurrenceLocal(occ, profile) && (
          <section className="pt-1">
            {!confirmCancel ? (
              <button
                type="button"
                onClick={() => {
                  setCancelError('');
                  setConfirmCancel(true);
                }}
                className="w-full h-11 rounded-xl bg-white border border-red-200 text-red-700 hover:bg-red-50 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Ban className="w-4 h-4" />
                Cancelar ocorrência
              </button>
            ) : (
              <div className="rounded-2xl bg-white border-2 border-red-200 p-4 space-y-3">
                <h2 className="font-bold text-sm text-[#0F172A]">Cancelar esta ocorrência?</h2>
                <p className="text-xs text-slate-600">
                  Ela continuará no histórico marcada como "Cancelada". Funciona mesmo sem internet.
                </p>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Motivo (opcional)"
                  maxLength={500}
                  aria-label="Motivo do cancelamento"
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                />
                {cancelError && <p className="text-xs font-semibold text-red-700">{cancelError}</p>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleCancelOccurrence()}
                    className="flex-1 h-11 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold text-sm cursor-pointer"
                  >
                    {cancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="px-4 h-11 rounded-xl border border-slate-200 text-sm font-semibold cursor-pointer"
                  >
                    Voltar
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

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
                          : evt.eventType === 'occurrence.cancelled'
                          ? 'Ocorrência cancelada' +
                            (typeof evt.payload?.reason === 'string' && evt.payload.reason
                              ? ': ' + evt.payload.reason
                              : '')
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
