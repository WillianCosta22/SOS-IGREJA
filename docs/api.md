# Documentação da API REST

A especificação interativa OpenAPI (Swagger UI) é servida automaticamente pelo backend em:

- **Interface Swagger**: `GET /docs`
- **JSON OpenAPI**: `GET /docs/json`

## Grupos de Endpoints

| Grupo | Método & Rota | Descrição |
| :--- | :--- | :--- |
| Saúde | `GET /health` | Status da API e conectividade real com PostgreSQL |
| Auth | `POST /auth/register` | Cadastro de conta (e igreja inicial opcional) |
| Auth | `POST /auth/login` | Login com retorno de JWT e refresh token |
| Auth | `POST /auth/refresh` | Rotação segura de refresh token |
| Auth | `POST /auth/logout` | Revogação do refresh token |
| Auth | `POST /auth/forgot-password` | Solicitação de recuperação de senha |
| Auth | `POST /auth/reset-password` | Redefinição com token único e revogação de sessões |
| Auth | `POST /auth/migrate-local` | Migração confirmada de registros locais para igreja autorizada |
| Usuários | `GET /users/me`, `PATCH /users/me` | Perfil e lista de igrejas do usuário autenticado |
| Igrejas | `GET /churches`, `POST /churches`, `GET /churches/:id`, `PATCH /churches/:id` | Gestão multi-igreja |
| Membros | `GET /churches/:id/members`, `POST /churches/:id/members`, `PATCH /churches/:id/members/:memberId` | Gestão de permissões na igreja |
| Catálogo | `GET /sectors`, `GET /sectors/:id`, `GET /sectors/:id/problems` | Setores, equipamentos e problemas |
| Catálogo | `GET /problems`, `GET /equipment` | Consulta filtrável do catálogo |
| Catálogo | `GET /procedures`, `GET /procedures/:id`, `GET /procedures/updates?since=...` | Procedimentos publicados e atualização incremental |
| Ocorrências | `GET /occurrences`, `POST /occurrences`, `GET /occurrences/:id`, `PATCH /occurrences/:id` | CRUD com filtro por igreja e detecção de conflito (`baseVersion`) |
| Diagnósticos | `POST /diagnostic-sessions`, `GET /diagnostic-sessions/:id`, `PATCH /diagnostic-sessions/:id` | Sessões de diagnóstico e respostas |
| Sync | `POST /sync/push` | Envio em lote com idempotência e conflitos |
| Sync | `GET /sync/pull?churchId=...&cursor=...` | Download incremental via `serverSeq` |
| Admin | `GET /admin/stats`, `/admin/churches`, `/admin/users`, `/admin/occurrences`, `/admin/sectors`, `/admin/problems`, `/admin/equipment`, `/admin/procedures`, `/admin/procedures/:id/versions`, `/admin/procedures/:id/versions/:versionId/publish`, `/admin/audit-logs` | Gestão restrita a administradores da plataforma |
