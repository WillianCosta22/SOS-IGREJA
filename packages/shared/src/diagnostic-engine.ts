import type { ProcedureOptionDTO, ProcedureStepDTO, ProcedureVersionDTO } from './schemas.js';

export interface EngineAnswerRecord {
  stepKey: string;
  stepTitle: string;
  questionText: string;
  optionKey: string;
  optionLabel: string;
  isInvalidated: boolean;
  answeredAt: string;
}

export interface TransitionEvaluation {
  type: 'next_step' | 'safety_stop' | 'resolution_prompt' | 'end';
  nextStepKey?: string;
  safetyMessage?: string;
  selectedOption: ProcedureOptionDTO;
}

export function getStepByKey(
  version: ProcedureVersionDTO,
  stepKey: string,
): ProcedureStepDTO | undefined {
  return version.steps.find((step) => step.stepKey === stepKey);
}

export function evaluateTransition(
  version: ProcedureVersionDTO,
  currentStepKey: string,
  selectedOptionKey: string,
): TransitionEvaluation {
  const step = getStepByKey(version, currentStepKey);
  if (!step) {
    throw new Error(`Etapa não encontrada no procedimento: ${currentStepKey}`);
  }
  const option = step.options.find((opt) => opt.optionKey === selectedOptionKey);
  if (!option) {
    throw new Error(`Opção não encontrada na etapa ${currentStepKey}: ${selectedOptionKey}`);
  }

  if (option.stopsForSafety) {
    return {
      type: 'safety_stop',
      safetyMessage:
        option.safetyStopMessage ||
        'Interrompa o procedimento imediatamente e procure assistência técnica qualificada.',
      selectedOption: option,
    };
  }

  if (option.triggersResolutionPrompt) {
    return {
      type: 'resolution_prompt',
      selectedOption: option,
    };
  }

  if (option.nextStepKey) {
    const nextExists = version.steps.some((s) => s.stepKey === option.nextStepKey);
    if (!nextExists) {
      return {
        type: 'resolution_prompt',
        selectedOption: option,
      };
    }
    return {
      type: 'next_step',
      nextStepKey: option.nextStepKey,
      selectedOption: option,
    };
  }

  return {
    type: step.isTerminal ? 'resolution_prompt' : 'end',
    selectedOption: option,
  };
}

/**
 * Recomputes the active diagnostic path when a user changes an earlier answer.
 * Any previously recorded answer that is no longer reachable from the changed branch
 * is preserved with `isInvalidated: true` so audit/history is never silently lost.
 */
export function recomputeFlowAfterAnswerChange(
  version: ProcedureVersionDTO,
  existingAnswers: EngineAnswerRecord[],
  changedStepKey: string,
  newOptionKey: string,
  nowIso: string = new Date().toISOString(),
): {
  answers: EngineAnswerRecord[];
  transition: TransitionEvaluation;
  invalidatedCount: number;
} {
  const changedStep = getStepByKey(version, changedStepKey);
  if (!changedStep) {
    throw new Error(`Etapa não encontrada: ${changedStepKey}`);
  }
  const newOption = changedStep.options.find((opt) => opt.optionKey === newOptionKey);
  if (!newOption) {
    throw new Error(`Opção não encontrada: ${newOptionKey}`);
  }

  const transition = evaluateTransition(version, changedStepKey, newOptionKey);

  // Keep active answers up to (not including) the changed step by walking from startStepKey
  const activeBefore = new Set<string>();
  const latestByStep = new Map<string, EngineAnswerRecord>();
  for (const ans of existingAnswers) {
    if (!ans.isInvalidated) {
      latestByStep.set(ans.stepKey, ans);
    }
  }

  let cursor: string | undefined = version.startStepKey;
  const visited = new Set<string>();
  while (cursor && cursor !== changedStepKey && !visited.has(cursor)) {
    visited.add(cursor);
    const ans = latestByStep.get(cursor);
    if (!ans) break;
    activeBefore.add(cursor);
    try {
      const stepEval = evaluateTransition(version, cursor, ans.optionKey);
      cursor = stepEval.type === 'next_step' ? stepEval.nextStepKey : undefined;
    } catch {
      cursor = undefined;
    }
  }

  // Mark obsolete answers as invalidated (preserve history)
  let invalidatedCount = 0;
  const updatedAnswers: EngineAnswerRecord[] = existingAnswers.map((ans) => {
    if (ans.isInvalidated) return ans;
    if (activeBefore.has(ans.stepKey)) return ans;
    invalidatedCount += 1;
    return {
      ...ans,
      isInvalidated: true,
    };
  });

  // Append the new active answer for changedStepKey
  updatedAnswers.push({
    stepKey: changedStep.stepKey,
    stepTitle: changedStep.title,
    questionText: changedStep.question,
    optionKey: newOption.optionKey,
    optionLabel: newOption.label,
    isInvalidated: false,
    answeredAt: nowIso,
  });

  return {
    answers: updatedAnswers,
    transition,
    invalidatedCount,
  };
}

/**
 * Returns the ordered active path of answers starting at `startStepKey`.
 */
export function getActiveAnswerPath(
  version: ProcedureVersionDTO,
  answers: EngineAnswerRecord[],
): EngineAnswerRecord[] {
  const latestActive = new Map<string, EngineAnswerRecord>();
  for (const ans of answers) {
    if (!ans.isInvalidated) {
      latestActive.set(ans.stepKey, ans);
    }
  }

  const ordered: EngineAnswerRecord[] = [];
  const visited = new Set<string>();
  let cursor: string | undefined = version.startStepKey;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const ans = latestActive.get(cursor);
    if (!ans) break;
    ordered.push(ans);
    try {
      const stepEval = evaluateTransition(version, cursor, ans.optionKey);
      cursor = stepEval.type === 'next_step' ? stepEval.nextStepKey : undefined;
    } catch {
      break;
    }
  }
  return ordered;
}

export function getPreviousStepKey(
  version: ProcedureVersionDTO,
  answers: EngineAnswerRecord[],
  currentStepKey: string,
): string | null {
  const path = getActiveAnswerPath(version, answers);
  if (path.length === 0) return null;
  const idx = path.findIndex((a) => a.stepKey === currentStepKey);
  if (idx > 0) return path[idx - 1]?.stepKey ?? null;
  if (idx === 0) return null;
  return path[path.length - 1]?.stepKey ?? null;
}

export function computeDiagnosticProgress(
  version: ProcedureVersionDTO,
  answers: EngineAnswerRecord[],
  currentStepKey: string,
): { currentStepNumber: number; totalSteps: number; percent: number } {
  const totalSteps = Math.max(version.steps.length, 1);
  const currentStep = getStepByKey(version, currentStepKey);
  if (!currentStep) {
    const activeCount = getActiveAnswerPath(version, answers).length;
    const clamped = Math.min(Math.max(activeCount, 1), totalSteps);
    return {
      currentStepNumber: clamped,
      totalSteps,
      percent: Math.round((clamped / totalSteps) * 100),
    };
  }
  const activePath = getActiveAnswerPath(version, answers);
  const stepOrderNum = currentStep.orderIndex + 1;
  const pathBasedNum = activePath.length + (activePath.some((a) => a.stepKey === currentStepKey) ? 0 : 1);
  const currentStepNumber = Math.min(Math.max(stepOrderNum, pathBasedNum, 1), totalSteps);
  return {
    currentStepNumber,
    totalSteps,
    percent: Math.min(100, Math.round((currentStepNumber / totalSteps) * 100)),
  };
}

export interface ProcedureValidationIssue {
  code: string;
  message: string;
  stepKey?: string;
}

/**
 * Validates a procedure step graph for broken links, unreachable steps, and missing start step.
 */
export function validateProcedureGraph(
  startStepKey: string,
  steps: ProcedureStepDTO[],
): { valid: boolean; issues: ProcedureValidationIssue[] } {
  const issues: ProcedureValidationIssue[] = [];
  if (steps.length === 0) {
    issues.push({ code: 'EMPTY_STEPS', message: 'O procedimento precisa ter ao menos uma etapa.' });
    return { valid: false, issues };
  }

  const keySet = new Set<string>();
  for (const step of steps) {
    if (keySet.has(step.stepKey)) {
      issues.push({
        code: 'DUPLICATE_STEP_KEY',
        message: `Chave de etapa duplicada: ${step.stepKey}`,
        stepKey: step.stepKey,
      });
    }
    keySet.add(step.stepKey);
  }

  if (!keySet.has(startStepKey)) {
    issues.push({
      code: 'MISSING_START_STEP',
      message: `Etapa inicial "${startStepKey}" não existe nas etapas.`,
      stepKey: startStepKey,
    });
  }

  for (const step of steps) {
    if (step.options.length === 0 && !step.isTerminal) {
      issues.push({
        code: 'STEP_WITHOUT_OPTIONS',
        message: `A etapa "${step.title}" não possui opções de resposta nem está marcada como final.`,
        stepKey: step.stepKey,
      });
    }
    for (const opt of step.options) {
      if (opt.nextStepKey && !keySet.has(opt.nextStepKey)) {
        issues.push({
          code: 'BROKEN_LINK',
          message: `Opção "${opt.label}" na etapa "${step.title}" aponta para etapa inexistente "${opt.nextStepKey}".`,
          stepKey: step.stepKey,
        });
      }
    }
  }

  // BFS reachability
  if (keySet.has(startStepKey)) {
    const reachable = new Set<string>();
    const queue = [startStepKey];
    while (queue.length > 0) {
      const k = queue.shift()!;
      if (reachable.has(k)) continue;
      reachable.add(k);
      const step = steps.find((s) => s.stepKey === k);
      if (!step) continue;
      for (const opt of step.options) {
        if (opt.nextStepKey && keySet.has(opt.nextStepKey) && !reachable.has(opt.nextStepKey)) {
          queue.push(opt.nextStepKey);
        }
      }
    }
    for (const step of steps) {
      if (!reachable.has(step.stepKey)) {
        issues.push({
          code: 'UNREACHABLE_STEP',
          message: `A etapa "${step.title}" (${step.stepKey}) não é alcançável a partir da etapa inicial.`,
          stepKey: step.stepKey,
        });
      }
    }
  }

  return { valid: issues.length === 0, issues };
}
