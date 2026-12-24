# ADR-005: Motor de Diagnóstico Orientado por Dados e Preparação para IA

- **Status**: Aceito
- **Contexto**: Os fluxos de diagnóstico não devem ser hardcoded em telas isoladas e o sistema precisa estar pronto para receber IA futuramente sem refatoração profunda.
- **Decisão**: Implementar o motor determinístico puro em `packages/shared/src/diagnostic-engine.ts` interpretando versões publicadas de procedimentos com validação de grafo (`validateProcedureGraph`) e recálculo seguro ao alterar respostas. IA **não** é implementada neste MVP.
- **Consequências**: Administradores podem criar e publicar procedimentos via painel administrativo; uma futura camada de IA poderá ser adicionada somente no backend para interpretar relatos e sugerir procedimentos existentes.
