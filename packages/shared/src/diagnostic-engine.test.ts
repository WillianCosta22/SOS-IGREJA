import { describe, expect, it } from 'vitest';
import {
  SEED_PROCEDURES,
  computeDiagnosticProgress,
  evaluateTransition,
  getActiveAnswerPath,
  recomputeFlowAfterAnswerChange,
  validateProcedureGraph,
} from './index.js';

describe('Catálogo inicial de procedimentos', () => {
  it('todos os procedimentos iniciais possuem grafos válidos sem links quebrados ou etapas órfãs', () => {
    expect(SEED_PROCEDURES.length).toBeGreaterThanOrEqual(11);
    for (const proc of SEED_PROCEDURES) {
      expect(proc.activeVersion).toBeTruthy();
      const version = proc.activeVersion!;
      const result = validateProcedureGraph(version.startStepKey, version.steps);
      expect(result.issues, `Procedimento inválido: ${proc.name}`).toEqual([]);
      expect(result.valid).toBe(true);
    }
  });
});

describe('Motor de diagnóstico determinístico', () => {
  const micProc = SEED_PROCEDURES.find((p) => p.name === 'Microfone sem som')!.activeVersion!;

  it('direciona para a etapa correta conforme resposta (ramificação)', () => {
    const yes = evaluateTransition(micProc, 'etapa_1_ligado', 'sim');
    expect(yes.type).toBe('next_step');
    expect(yes.nextStepKey).toBe('etapa_2_conexao');

    const no = evaluateTransition(micProc, 'etapa_1_ligado', 'nao');
    expect(no.type).toBe('next_step');
    expect(no.nextStepKey).toBe('etapa_1b_ligar');
  });

  it('aciona parada de segurança imediata em risco elétrico', () => {
    const risk = evaluateTransition(micProc, 'etapa_1_ligado', 'risco');
    expect(risk.type).toBe('safety_stop');
    expect(risk.safetyMessage).toContain('queimado');
  });

  it('invalida respostas subsequentes quando uma resposta anterior é alterada', () => {
    const initial = [
      {
        stepKey: 'etapa_1_ligado',
        stepTitle: 'Verificação inicial',
        questionText: 'O microfone está ligado?',
        optionKey: 'nao',
        optionLabel: 'Não, estava desligado ou sem pilha',
        isInvalidated: false,
        answeredAt: '2026-10-12T10:00:00.000Z',
      },
      {
        stepKey: 'etapa_1b_ligar',
        stepTitle: 'Ligar ou trocar pilhas',
        questionText: 'Após ligar o microfone, voltou?',
        optionKey: 'continua',
        optionLabel: 'Não, continua sem som',
        isInvalidated: false,
        answeredAt: '2026-10-12T10:01:00.000Z',
      },
      {
        stepKey: 'etapa_2_conexao',
        stepTitle: 'Conexão e cabo',
        questionText: 'O cabo está encaixado?',
        optionKey: 'conectado',
        optionLabel: 'Sim',
        isInvalidated: false,
        answeredAt: '2026-10-12T10:02:00.000Z',
      },
    ];

    const recomputed = recomputeFlowAfterAnswerChange(
      micProc,
      initial,
      'etapa_1_ligado',
      'sim',
      '2026-10-12T10:03:00.000Z',
    );

    expect(recomputed.invalidatedCount).toBe(3);
    expect(recomputed.transition.type).toBe('next_step');
    expect(recomputed.transition.nextStepKey).toBe('etapa_2_conexao');

    const active = getActiveAnswerPath(micProc, recomputed.answers);
    expect(active).toHaveLength(1);
    expect(active[0]?.optionKey).toBe('sim');
    // Histórico preservado!
    expect(recomputed.answers.filter((a) => a.isInvalidated)).toHaveLength(3);
  });

  it('calcula progresso coerente ao longo do procedimento', () => {
    const start = computeDiagnosticProgress(micProc, [], 'etapa_1_ligado');
    expect(start.currentStepNumber).toBe(1);
    expect(start.totalSteps).toBe(micProc.steps.length);
    expect(start.percent).toBeGreaterThan(0);

    const end = computeDiagnosticProgress(micProc, [], 'etapa_4_teste');
    expect(end.currentStepNumber).toBe(micProc.steps.length);
    expect(end.percent).toBe(100);
  });

  it('detecta grafos com links quebrados ou etapas inalcançáveis', () => {
    const bad = validateProcedureGraph('s1', [
      {
        stepKey: 's1',
        orderIndex: 0,
        title: 'S1',
        question: 'Q1',
        icon: 'help-circle',
        isTerminal: false,
        options: [
          {
            optionKey: 'o1',
            orderIndex: 0,
            label: 'Ir',
            tone: 'neutral',
            nextStepKey: 'nao_existe',
            stopsForSafety: false,
            triggersResolutionPrompt: false,
          },
        ],
      },
      {
        stepKey: 's2',
        orderIndex: 1,
        title: 'S2',
        question: 'Q2',
        icon: 'help-circle',
        isTerminal: true,
        options: [],
      },
    ]);
    expect(bad.valid).toBe(false);
    expect(bad.issues.some((i) => i.code === 'BROKEN_LINK')).toBe(true);
    expect(bad.issues.some((i) => i.code === 'UNREACHABLE_STEP')).toBe(true);
  });
});
