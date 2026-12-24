# ADR-002: Arquitetura Offline-First com Dexie e Service Worker Prompt

- **Status**: Aceito
- **Contexto**: Voluntários precisam diagnosticar problemas em templos sem sinal de internet ou em modo avião, e não podem perder o progresso caso fechem o app ou recebam uma atualização durante o culto.
- **Decisão**: Usar **IndexedDB via Dexie 4** com transações atômicas e esquema versionado, catálogo inicial embutido no pacote compartilhado para funcionamento já na primeira abertura e `vite-plugin-pwa` com **`registerType: 'prompt'`**, bloqueando atualização automática enquanto houver diagnóstico ativo.
- **Consequências**: Respostas privadas da API ficam fora do Cache Storage (`NetworkOnly`) e o app permanece totalmente utilizável offline.
