# Fluxos de Diagnóstico e Segurança Operacional

O motor de diagnóstico (`packages/shared/src/diagnostic-engine.ts`) é **orientado por dados** e **determinístico**.

## Funcionamento

1. Cada procedimento possui uma ou mais versões (`procedure_versions`).
2. Cada versão define `startStepKey` e um conjunto de `steps`, cada qual com `options`.
3. Cada opção define:
   - `nextStepKey`: próxima etapa condicional.
   - `stopsForSafety`: interrompe imediatamente em caso de risco (ex.: faísca, cheiro de queimado, choque elétrico, cabo danificado).
   - `triggersResolutionPrompt`: leva à pergunta explícita de confirmação ("O problema foi resolvido?").
4. **Alteração de resposta**: ao voltar e alterar uma etapa anterior, `recomputeFlowAfterAnswerChange` recalcula o ramo e marca respostas antigas não mais alcançáveis com `isInvalidated: true` (sem apagá-las do histórico!).
5. **Validador de grafo (`validateProcedureGraph`)**: detecta etapas inalcançáveis, chaves duplicadas, etapa inicial ausente e links quebrados. Utilizado tanto nos testes quanto no painel administrativo.

## Conteúdo Inicial Revisável

O catálogo inicial contém **6 setores** e **13 procedimentos completos** com etapas e ramificações reais, marcados com `isReviewableDemo: true` para revisão futura pelas equipes técnicas.
