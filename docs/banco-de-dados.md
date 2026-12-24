# Banco de Dados e Modelo de Entidades

O banco principal é **PostgreSQL (Neon)** gerenciado com **Drizzle ORM** e migrações SQL versionadas em `apps/api/src/db/migrations/`.

```mermaid
erDiagram
  users ||--o{ church_memberships : "possui"
  churches ||--o{ church_memberships : "agrupa"
  users ||--o{ refresh_tokens : "mantem"
  users ||--o{ password_reset_tokens : "solicita"

  sectors ||--o{ equipment : "contem"
  sectors ||--o{ problems : "agrupa"
  sectors ||--o{ procedures : "organiza"
  problems ||--o{ procedures : "possui"
  procedures ||--o{ procedure_versions : "versiona"
  procedure_versions ||--o{ procedure_steps : "etapas"
  procedure_steps ||--o{ procedure_options : "opcoes"

  churches ||--o{ occurrences : "isola"
  sectors ||--o{ occurrences : "classifica"
  occurrences ||--o{ diagnostic_sessions : "investiga"
  occurrences ||--o{ occurrence_events : "audita"
  diagnostic_sessions ||--o{ diagnostic_answers : "registra"
  churches ||--o{ sync_operations : "idempotencia"
```

## Decisões de Integridade

- **UUIDs** em todas as chaves primárias para criação distribuída offline sem colisão.
- **Remoção lógica (`deleted_at`)** em entidades de negócio e histórico.
- **Sem `ON DELETE CASCADE` indiscriminado**: chaves estrangeiras usam `RESTRICT` ou `SET NULL` para evitar perda acidental de histórico.
- **Sequência monotônica (`sync_server_seq`)**: coluna `server_seq` em `occurrences`, `diagnostic_sessions`, `diagnostic_answers` e `occurrence_events` garante paginação incremental determinística sem perder registros com o mesmo timestamp.
- **Multi-igreja**: toda tabela de ocorrências, diagnósticos e sincronização contém `church_id` indexado.
