# Estratégia Offline e IndexedDB

## IndexedDB com Dexie (`sos_igreja_db`)

O armazenamento local utiliza **Dexie 4** com esquema versionado (`version(1)`) e transações `rw` atômicas.

Tabelas locais:

- `profile`: perfil local/autenticado, modo de acesso e preferências de interface.
- `sectors`, `equipment`, `problems`, `procedures`: catálogo offline completo inicializado automaticamente na primeira abertura.
- `occurrences`: ocorrências locais e sincronizadas.
- `diagnosticSessions`: sessões em andamento, interrompidas ou concluídas.
- `diagnosticAnswers`: respostas executadas e respostas invalidadas preservadas para auditoria.
- `occurrenceEvents`: linha do tempo de alterações da ocorrência.
- `syncQueue`: fila persistente de operações pendentes com `idempotencyKey`, `attempts`, `nextRetryAt`, `baseVersion`.
- `syncConflicts`: conflitos detectados sem sobrescrita silenciosa.
- `meta`: versão do catálogo, `catalogUpdatedAt`, `lastSyncAt` e cursor `syncCursor:<churchId>`.

## Service Worker

Configurado via `vite-plugin-pwa` (Workbox):

- **`registerType: 'prompt'`**: atualizações do app **nunca** recarregam ou interrompem um diagnóstico em andamento.
- **Precache**: HTML de entrada, JS, CSS, ícones SVG/PNG e manifest.
- **Rotas privadas em `NetworkOnly`**: `/auth`, `/sync`, `/occurrences`, `/diagnostic-sessions`, `/churches`, `/users` e `/admin` **nunca** são armazenadas no Cache Storage.

## Persistência

Na inicialização, a PWA chama `navigator.storage.persist()` quando disponível e exibe o estado real na aba **Perfil**.
