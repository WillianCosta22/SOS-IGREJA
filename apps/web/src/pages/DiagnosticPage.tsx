import {
 occurrenceDisplayTitle,
 DIAGNOSTIC_RESULTS,
 DIAGNOSTIC_RESULT_LABELS,
 computeDiagnosticProgress,
 getPreviousStepKey,
 getStepByKey,
 type DiagnosticResult,
} from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
 AlertTriangle,
 ArrowLeft,
 CheckCircle2,
 ChevronLeft,
 ChevronRight,
 HelpCircle,
 Lightbulb,
 Power,
 ShieldAlert,
 XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DynamicIcon } from '../components/Icons';
import { useApp } from '../context/AppContext';
import { db, isRecordInActiveScope } from '../db/local-db';
import {
 completeDiagnosticSessionLocal,
 interruptDiagnosticSessionLocal,
 recordDiagnosticAnswerLocal,
} from '../db/repositories';

export function DiagnosticPage() {
 const { sessionId } = useParams<{ sessionId: string }>();
 const navigate = useNavigate();
 const { setActiveDiagnosticInProgress, triggerSync, profile } = useApp();

 const [currentStepKey, setCurrentStepKey] = useState<string>('');
 const [selectedOptionKey, setSelectedOptionKey] = useState<string>('');
 const [phase, setPhase] = useState<'step' | 'safety_stop' | 'resolution'>('step');
 const [safetyMessage, setSafetyMessage] = useState('');
 const [resolutionNotes, setResolutionNotes] = useState('');
 const [invalidatedBanner, setInvalidatedBanner] = useState<number>(0);
 const [submitting, setSubmitting] = useState(false);

 const storedSession = useLiveQuery(
    () => (sessionId ? db.diagnosticSessions.get(sessionId) : undefined),
    [sessionId],
  );
  // Sessão de outra igreja (ou usuário sem igreja ativa) nunca é aberta
 const session =
 storedSession && isRecordInActiveScope(storedSession, profile) ? storedSession : undefined;
 const procedure = useLiveQuery(
    () => (session ? db.procedures.get(session.procedureId) : undefined),
    [session?.procedureId],
  );
 const diagOccurrence = useLiveQuery(
    () => (session ? db.occurrences.get(session.occurrenceId) : undefined),
    [session?.occurrenceId],
  );
 const sector = useLiveQuery(
    () => (procedure ? db.sectors.get(procedure.sectorId) : undefined),
    [procedure?.sectorId],
  );
 const answers = useLiveQuery(
    () =>
 sessionId
        ? db.diagnosticAnswers.where('sessionId').equals(sessionId).sortBy('answeredAt')
        : [],
    [sessionId],
    [],
  );

  // Mark active diagnostic so catalog/SW updates don't disrupt the volunteer mid-service!
 useEffect(() => {
 setActiveDiagnosticInProgress(true);
 return () => setActiveDiagnosticInProgress(false);
  }, [setActiveDiagnosticInProgress]);

  // Restore exact step on reopen (e.g. after closing browser offline)
 useEffect(() => {
 if (session && !currentStepKey) {
 setCurrentStepKey(session.currentStepKey);
 const existingAns = [...answers]
        .reverse()
        .find((a) => !a.isInvalidated && a.stepKey === session.currentStepKey);
 if (existingAns) {
 setSelectedOptionKey(existingAns.optionKey);
      }
    }
  }, [session, answers, currentStepKey]);

 if (!session || !procedure || !procedure.activeVersion) {
 return (
      <div className="p-6 text-center space-y-3">
        <p className="text-[#44464F]">Carregando diagnóstico...</p>
      </div>
    );
  }

 const version = procedure.activeVersion;
 const activeStep = getStepByKey(version, currentStepKey || version.startStepKey);
 const progress = computeDiagnosticProgress(version, answers, currentStepKey || version.startStepKey);
 const previousStepKey = getPreviousStepKey(version, answers, currentStepKey);

 async function handleSaveAndExit() {
 if (session && currentStepKey) {
 await interruptDiagnosticSessionLocal(session.id, currentStepKey);
 void triggerSync(false);
    }
 navigate('/');
  }

 async function handleContinue() {
 if (!session || !procedure || !activeStep || !selectedOptionKey || submitting) return;
 setSubmitting(true);
 setInvalidatedBanner(0);
 try {
 const res = await recordDiagnosticAnswerLocal({
 sessionId: session.id,
 procedure,
 stepKey: activeStep.stepKey,
 optionKey: selectedOptionKey,
      });

 if (res.invalidatedCount > 1) {
 setInvalidatedBanner(res.invalidatedCount - 1);
      }

 if (res.transition.type === 'safety_stop') {
 setSafetyMessage(res.transition.safetyMessage ?? '');
 setPhase('safety_stop');
 setSelectedOptionKey('');
      } else if (
 res.transition.type === 'resolution_prompt' ||
 res.transition.type === 'end'
      ) {
 setPhase('resolution');
 setSelectedOptionKey('');
      } else if (res.transition.type === 'next_step' && res.transition.nextStepKey) {
 const nextKey = res.transition.nextStepKey;
 setCurrentStepKey(nextKey);
 const existingAns = [...answers]
          .reverse()
          .find((a) => !a.isInvalidated && a.stepKey === nextKey);
 setSelectedOptionKey(existingAns?.optionKey ?? '');
      }
 void triggerSync(false);
    } finally {
 setSubmitting(false);
    }
  }

 function handleBackToPreviousStep() {
 if (phase === 'resolution' || phase === 'safety_stop') {
 setPhase('step');
 return;
    }
 if (previousStepKey) {
 setCurrentStepKey(previousStepKey);
 const prevAns = [...answers]
        .reverse()
        .find((a) => !a.isInvalidated && a.stepKey === previousStepKey);
 setSelectedOptionKey(prevAns?.optionKey ?? '');
    } else {
 void handleSaveAndExit();
    }
  }

 async function handleFinishResult(result: DiagnosticResult) {
 if (!session || submitting) return;
 setSubmitting(true);
 try {
 await completeDiagnosticSessionLocal({
 sessionId: session.id,
 result,
 resultNotes: resolutionNotes,
 resolutionSummary:
 resolutionNotes.trim() ||
          (result === 'resolvido'
            ? 'Problema resolvido após execução das etapas do diagnóstico guiado.'
            : DIAGNOSTIC_RESULT_LABELS[result]),
      });
 setActiveDiagnosticInProgress(false);
 void triggerSync(false);
 navigate(`/ocorrencias/${session.occurrenceId}`, { replace: true });
    } finally {
 setSubmitting(false);
    }
  }

 function optionIcon(tone: string) {
 switch (tone) {
 case 'positive':
 return <CheckCircle2 className="w-5 h-5 text-[#198754] shrink-0" />;
 case 'negative':
 return <Power className="w-5 h-5 text-[#DC2626] shrink-0" />;
 case 'danger':
 return <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0" />;
 default:
 return <HelpCircle className="w-5 h-5 text-[#001840] shrink-0" />;
    }
  }

 function optionBorder(tone: string, selected: boolean) {
 if (selected) {
 return 'border-2 border-[#001840] bg-[#F5F3F7]/60 ';
    }
 switch (tone) {
 case 'positive':
 return 'border border-emerald-200 bg-white hover:border-emerald-400';
 case 'negative':
 return 'border border-red-200 bg-white hover:border-red-400';
 case 'danger':
 return 'border border-red-300 bg-red-50/60 hover:border-red-500';
 default:
 return 'border border-[#E1E2EC] bg-white hover:border-[#001840]/50';
    }
  }

 return (
    <div className="min-h-dvh bg-[#FAF8FD] flex flex-col">
      {/* Top Bar */}
      <header className="flex items-center gap-3 px-4 py-4 bg-white border-b border-[#E1E2EC] sticky top-0 z-10">
        <button
 type="button"
 aria-label="Voltar"
 onClick={handleBackToPreviousStep}
 className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#001840] hover:bg-[#F5F3F7] cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#1B1B1F] leading-tight truncate">
            {diagOccurrence && diagOccurrence.problemId !== procedure.problemId
              ? occurrenceDisplayTitle(diagOccurrence)
              : procedure.name}
          </h1>
          <p className="text-xs text-[#44464F]">{sector?.name ?? 'Diagnóstico guiado'}</p>
        </div>
      </header>

      <div className="w-full max-w-md mx-auto flex-1 px-4 py-5 space-y-5">
        {phase === 'step' && activeStep && (
          <>
            {/* Progress Bar — matching WhatsApp 1 & 2 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#44464F] font-medium">Diagnóstico guiado</span>
                <span className="font-bold text-[#1B1B1F]">
 Etapa {progress.currentStepNumber} de {progress.totalSteps}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#E9E7EC]/80 overflow-hidden">
                <div
 className="h-full rounded-full bg-[#001840] transition-all duration-300"
 style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>

            {invalidatedBanner > 0 && (
              <div className="rounded-[10px] bg-[#F5F3F7] border border-[#BFDBFE] p-3 text-xs text-[#001840]">
 Como você alterou uma resposta anterior, {invalidatedBanner}{' '}
                {invalidatedBanner === 1 ? 'etapa seguinte foi recalculada' : 'etapas seguintes foram recalculadas'}{' '}
 para manter o diagnóstico preciso (o histórico anterior continua preservado).
              </div>
            )}

            {/* Question Card */}
            <div className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-3">
              <div className="w-12 h-12 rounded-[14px] bg-[#F5F3F7] text-[#001840] flex items-center justify-center">
                <DynamicIcon name={activeStep.icon} className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-[#1B1B1F] leading-snug">
                {activeStep.question}
              </h2>
              {activeStep.guidance && (
                <p className="text-sm text-[#44464F] leading-relaxed">{activeStep.guidance}</p>
              )}
            </div>

            {/* Optional Tip Box — matching WhatsApp 2 ("Teste rápido") */}
            {activeStep.tipText && (
              <div className="rounded-[14px] bg-[#F5F3F7] border border-[#C7DCF7] p-4 flex items-start gap-3">
                <Lightbulb className="w-5 h-5 text-[#001840] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-[#001840]">
                    {activeStep.tipTitle || 'Dica rápida'}
                  </div>
                  <p className="text-sm text-[#1B1B1F] leading-relaxed">{activeStep.tipText}</p>
                </div>
              </div>
            )}

            {/* Safety Warning */}
            {activeStep.safetyWarning && (
              <div className="rounded-[14px] bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                  {activeStep.safetyWarning}
                </p>
              </div>
            )}

            {/* Options */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold tracking-wide text-[#44464F] uppercase">
 Escolha uma alternativa
              </div>
              {activeStep.options.map((opt) => {
 const selected = selectedOptionKey === opt.optionKey;
 return (
                  <button
 key={opt.optionKey}
 type="button"
 onClick={() => setSelectedOptionKey(opt.optionKey)}
 className={`w-full min-h-[56px] px-4 py-3.5 rounded-[14px] flex items-center gap-3 text-left transition cursor-pointer ${optionBorder(
 opt.tone,
 selected,
                    )}`}
                  >
                    {optionIcon(opt.tone)}
                    <span className="text-[15px] font-semibold text-[#1B1B1F] leading-snug">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Action buttons */}
            <div className="space-y-2.5 pt-2">
              <button
 type="button"
 disabled={!selectedOptionKey || submitting}
 onClick={() => void handleContinue()}
 className="w-full h-[52px] rounded-[10px] bg-[#001840] hover:bg-[#162D59] disabled:bg-[#8BB3E8] text-white font-semibold text-base flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {submitting ? 'Salvando...' : 'Continuar'}
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
 type="button"
 onClick={handleBackToPreviousStep}
 className="w-full h-12 rounded-[10px] bg-white border border-[#E1E2EC] hover:bg-[#FAF8FD] text-[#1B1B1F] font-semibold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                {previousStepKey ? 'Voltar à etapa anterior' : 'Salvar e sair'}
              </button>

              {previousStepKey && (
                <button
 type="button"
 onClick={() => void handleSaveAndExit()}
 className="w-full h-10 rounded-[10px] text-[#44464F] hover:text-[#001840] font-semibold text-sm transition cursor-pointer"
                >
 Salvar e sair para continuar depois
                </button>
              )}
            </div>
          </>
        )}

        {/* Safety Stop Screen */}
        {phase === 'safety_stop' && (
          <div className="space-y-5 py-4">
            <div className="rounded-3xl bg-red-50 border-2 border-red-300 p-6 space-y-4">
              <div className="w-14 h-14 rounded-[14px] bg-red-100 text-red-700 flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-bold text-red-900">
 Interrompa o procedimento imediatamente
              </h2>
              <p className="text-sm text-red-900 leading-relaxed">{safetyMessage}</p>
            </div>

            <div className="space-y-2.5">
              <button
 type="button"
 onClick={() => void handleFinishResult('ajuda_especializada')}
 className="w-full h-12 rounded-[10px] bg-[#C81E1E] hover:bg-red-800 text-white font-semibold text-sm cursor-pointer"
              >
 Registrar necessidade de ajuda especializada
              </button>
              <button
 type="button"
 onClick={() => setPhase('step')}
 className="w-full h-12 rounded-[10px] bg-white border border-[#E1E2EC] text-[#1B1B1F] font-semibold text-sm cursor-pointer"
              >
 Voltar à etapa anterior
              </button>
            </div>
          </div>
        )}

        {/* Final Resolution Confirmation — matching WhatsApp 3 */}
        {phase === 'resolution' && (
          <div className="space-y-5 py-2">
            <div className="space-y-1.5">
              <div className="text-xs font-bold tracking-wide text-[#001840] uppercase">
                Última pergunta
              </div>
              <h2 className="text-2xl font-bold text-[#1B1B1F]">O problema foi resolvido?</h2>
              <p className="text-sm text-[#44464F] leading-relaxed">
 Confirme com quem está usando o equipamento antes de responder.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="notes" className="block text-sm font-semibold text-[#1B1B1F]">
 Observação ou solução aplicada (opcional)
              </label>
              <textarea
 id="notes"
 rows={3}
 value={resolutionNotes}
 onChange={(e) => setResolutionNotes(e.target.value)}
 placeholder="Ex.: bateria trocada e canal da mesa ajustado."
 className="w-full p-3.5 rounded-[10px] bg-white border border-[#E1E2EC] text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/30 focus:border-[#001840]"
              />
            </div>

            <div className="space-y-3">
              {DIAGNOSTIC_RESULTS.map((resultKey) => {
 const label =
 resultKey === 'resolvido'
                    ? 'Sim, voltou a funcionar'
                    : resultKey === 'nao_resolvido'
                      ? 'Não, o problema continua'
                      : resultKey === 'ajuda_especializada'
                        ? 'Preciso de ajuda técnica'
                        : 'Deixar em acompanhamento';
 const icon =
 resultKey === 'resolvido' ? (
                    <CheckCircle2 className="w-5 h-5 text-[#198754] shrink-0" />
                  ) : resultKey === 'nao_resolvido' ? (
                    <XCircle className="w-5 h-5 text-[#DC2626] shrink-0" />
                  ) : (
                    <HelpCircle className="w-5 h-5 text-[#001840] shrink-0" />
                  );
 const border =
 resultKey === 'resolvido'
                    ? 'border-emerald-200 hover:border-emerald-500'
                    : resultKey === 'nao_resolvido'
                      ? 'border-red-200 hover:border-red-500'
                      : 'border-[#E1E2EC] hover:border-[#001840]';

 return (
                  <button
 key={resultKey}
 type="button"
 disabled={submitting}
 onClick={() => void handleFinishResult(resultKey)}
 className={`w-full min-h-[58px] px-4 py-3.5 rounded-[14px] bg-white border ${border} flex items-center gap-3 text-left font-semibold text-[15px] text-[#1B1B1F] transition cursor-pointer`}
                  >
                    {icon}
                    {label}
                  </button>
                );
              })}
            </div>

            <button
 type="button"
 onClick={() => setPhase('step')}
 className="w-full h-11 rounded-[10px] text-[#44464F] hover:text-[#001840] font-semibold text-sm cursor-pointer"
            >
              ← Voltar à última etapa
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
