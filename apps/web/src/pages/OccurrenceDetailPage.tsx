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
        <p className="text-[#44464F]">Ocorrência não encontrada neste dispositivo.</p>
        <button
 type="button"
 onClick={() => navigate('/historico')}
 className="px-4 py-2 rounded-[10px] bg-[#001840] text-white text-sm font-semibold cursor-pointer"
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
    <div className="min-h-dvh bg-[#FAF8FD]">
      <header className="flex items-center justify-between gap-3 px-4 py-4 bg-white border-b border-[#E1E2EC] sticky top-0 z-10">
        <div className="flex items-center gap-3 min-w-0">
          <button
 type="button"
 aria-label="Voltar"
 onClick={() => navigate(-1)}
 className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#001840] hover:bg-[#F5F3F7] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#1B1B1F] leading-tight truncate">{title}</h1>
            <p className="text-xs text-[#44464F]">{sector?.name ?? 'Setor'}</p>
          </div>
        </div>
        <button
 type="button"
 aria-label="Editar registro"
 onClick={openEdit}
 className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#001840] hover:bg-[#F5F3F7] cursor-pointer shrink-0"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </header>

      <div className="px-4 py-5 lg:px-8 max-w-2xl mx-auto space-y-5">
        {/* Status & meta */}
        <div className="flex flex-wrap items-center gap-2.5">
          <OccurrenceStatusBadge status={occ.status} />
          {equipmentName && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F5F3F7] text-[#001840]">
              <Wrench className="w-3.5 h-3.5" />
              {equipmentName}
            </span>
          )}
          <span className="text-xs text-[#44464F]">
 Registrada {formatRelativeTime(occ.occurredAt).toLowerCase()}
          </span>
          {occ.syncStatus === 'pending' && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#001840]">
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
 className="rounded-[14px] bg-white border-2 border-[#001840]/30 p-5 space-y-4"
          >
            <h2 className="font-bold text-base text-[#1B1B1F]">Editar registro</h2>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#44464F]">Status</label>
              <select
 value={editStatus}
 onChange={(e) => setEditStatus(e.target.value as OccurrenceStatus)}
 className="w-full h-11 px-3 rounded-[10px] border border-[#E1E2EC] text-sm bg-white"
              >
                {OCCURRENCE_STATUSES.filter((s) => s !== 'cancelada' || occ.status === 'cancelada').map((s) => (
                  <option key={s} value={s}>
                    {OCCURRENCE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#44464F]">Equipamento</label>
              <input
 type="text"
 value={editEquipment}
 onChange={(e) => setEditEquipment(e.target.value)}
 className="w-full h-11 px-3 rounded-[10px] border border-[#E1E2EC] text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#44464F]">Descrição</label>
              <textarea
 rows={3}
 value={editDescription}
 onChange={(e) => setEditDescription(e.target.value)}
 className="w-full p-3 rounded-[10px] border border-[#E1E2EC] text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#44464F]">
 Resumo da solução / resultado
              </label>
              <textarea
 rows={2}
 value={editSummary}
 onChange={(e) => setEditSummary(e.target.value)}
 className="w-full p-3 rounded-[10px] border border-[#E1E2EC] text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
 type="submit"
 className="flex-1 h-11 rounded-[10px] bg-[#001840] text-white font-semibold text-sm cursor-pointer"
              >
 Salvar alterações
              </button>
              <button
 type="button"
 onClick={() => setEditing(false)}
 className="px-4 h-11 rounded-[10px] border border-[#E1E2EC] text-sm font-semibold cursor-pointer"
              >
 Cancelar
              </button>
            </div>
          </form>
        )}

        {/* Record Details Card — matching prototype screen 6 part 1 */}
        <section className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-4">
          <h2 className="text-base font-bold text-[#1B1B1F]">Dados do registro</h2>
          <dl className="grid grid-cols-[120px_1fr] gap-y-2.5 gap-x-3 text-sm">
            <dt className="text-[#44464F]">Problema</dt>
            <dd className="font-bold text-[#1B1B1F]">{title}</dd>

            <dt className="text-[#44464F]">Setor</dt>
            <dd className="font-bold text-[#1B1B1F]">{sector?.name ?? '—'}</dd>

            <dt className="text-[#44464F] inline-flex items-center gap-1">
              <Wrench className="w-3.5 h-3.5" />
 Equipamento
            </dt>
            <dd className="font-bold text-[#1B1B1F]">{equipmentName || 'Não informado'}</dd>

            <dt className="text-[#44464F]">Data</dt>
            <dd className="font-bold text-[#1B1B1F]">{formatDateTimeBr(occ.occurredAt)}</dd>

            <dt className="text-[#44464F]">Origem</dt>
            <dd className="font-medium text-[#1B1B1F]">
              {occ.originMode === 'local' ? 'Acesso simplificado (local)' : 'Conta da igreja'}
            </dd>
          </dl>

        </section>

        {/* Descrição e resultado (com versão aprimorada por IA e "Ver texto original") */}
        <AiOccurrenceTexts occ={occ} />

        {/* Executed steps — matching prototype screen 6 part 1 & 2 */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1B1B1F]">Etapas executadas</h2>
            {invalidatedAnswers.length > 0 && (
              <button
 type="button"
 onClick={() => setShowInvalidated((v) => !v)}
 className="text-xs font-semibold text-[#001840] hover:underline cursor-pointer"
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
 className="rounded-[14px] bg-white border border-[#E1E2EC] p-4 space-y-1"
                >
                  <div className="text-xs text-[#44464F]">{ans.stepTitle}</div>
                  <div className="text-sm font-bold text-[#1B1B1F]">{ans.optionLabel}</div>
                </div>
              ))}
              {showInvalidated &&
 invalidatedAnswers.map((ans) => (
                  <div
 key={ans.id}
 className="rounded-[14px] bg-[#FAF8FD] border border-dashed border-[#C5C6D0] p-4 space-y-1 opacity-80"
                  >
                    <div className="text-xs text-[#44464F]">
                      {ans.stepTitle} (substituída ao alterar resposta)
                    </div>
                    <div className="text-sm font-medium text-[#44464F] line-through">
                      {ans.optionLabel}
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <div className="rounded-[14px] bg-white border border-dashed border-[#C5C6D0] p-4 text-center text-xs text-[#44464F]">
 Nenhuma etapa de diagnóstico executada nesta ocorrência ainda.
            </div>
          )}
        </section>


        {/* Action buttons — matching prototype screen 6 part 2 */}
        <div className="space-y-2.5 pt-1">
          {occ.status === 'resolvido' ? (
            <div className="rounded-[10px] bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-[#137333] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Esta ocorrência já foi resolvida — não é necessário tentar outro método.</span>
            </div>
          ) : (
            <button
 type="button"
 onClick={() => void handleTryAnotherProcedure()}
 className="w-full h-[52px] rounded-[10px] bg-[#001840] hover:bg-[#162D59] text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <LifeBuoy className="w-4 h-4" />
 Tentar outro procedimento
            </button>
          )}

          <button
 type="button"
 onClick={handleUseAsStartingPoint}
 className="w-full h-12 rounded-[10px] bg-white border border-[#E1E2EC] hover:bg-[#FAF8FD] text-[#1B1B1F] font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Wrench className="w-4 h-4" />
 Usar como ponto de partida
          </button>

          <button
 type="button"
 onClick={openEdit}
 className="w-full h-11 rounded-[10px] text-[#1B1B1F] hover:bg-[#F5F3F7] font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
 Editar registro
          </button>
        </div>

        {/* Cancelamento */}
        {occ.status === 'cancelada' && occ.cancellationReason && (
          <div className="rounded-[14px] bg-[#F5F3F7] border border-[#E1E2EC] p-4 text-sm text-[#1B1B1F]">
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
 className="w-full h-11 rounded-[10px] bg-white border border-red-200 text-red-700 hover:bg-red-50 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Ban className="w-4 h-4" />
 Cancelar ocorrência
              </button>
            ) : (
              <div className="rounded-[14px] bg-white border-2 border-red-200 p-4 space-y-3">
                <h2 className="font-bold text-sm text-[#1B1B1F]">Cancelar esta ocorrência?</h2>
                <p className="text-xs text-[#44464F]">
 Ela continuará no histórico marcada como "Cancelada". Funciona mesmo sem internet.
                </p>
                <textarea
 rows={2}
 value={cancelReason}
 onChange={(e) => setCancelReason(e.target.value)}
 placeholder="Motivo (opcional)"
 maxLength={500}
 aria-label="Motivo do cancelamento"
 className="w-full p-3 rounded-[10px] border border-[#E1E2EC] text-sm"
                />
                {cancelError && <p className="text-xs font-semibold text-red-700">{cancelError}</p>}
                <div className="flex gap-2">
                  <button
 type="button"
 disabled={cancelling}
 onClick={() => void handleCancelOccurrence()}
 className="flex-1 h-11 rounded-[10px] bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold text-sm cursor-pointer"
                  >
                    {cancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
                  </button>
                  <button
 type="button"
 onClick={() => setConfirmCancel(false)}
 className="px-4 h-11 rounded-[10px] border border-[#E1E2EC] text-sm font-semibold cursor-pointer"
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
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#44464F]">
 Histórico de alterações
            </h3>
            <div className="space-y-1.5">
              {events.map((evt) => (
                <div
 key={evt.id}
 className="text-xs text-[#44464F] flex items-center justify-between px-3 py-2 rounded-[10px] bg-white border border-[#F5F3F7]"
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
