# ADR-003: Sincronização Idempotente por Fila e Cursor Monotônico

- **Status**: Aceito
- **Contexto**: Retransmissões após perda de resposta podem duplicar ocorrências; polling contínuo gasta bateria e dados móveis; timestamps iguais podem pular registros na paginação.
- **Decisão**: Usar fila persistente no IndexedDB com `idempotencyKey` único por igreja validado na tabela `sync_operations` no PostgreSQL, envio ordenado por dependência em lotes, backoff exponencial e cursor monotônico `server_seq` alimentado por sequence PostgreSQL (`sync_server_seq`). Conflitos por `baseVersion` são preservados sem sobrescrita silenciosa.
- **Consequências**: Garante consistência eventual segura sem depender de Background Sync nem polling.
