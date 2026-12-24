# ADR-004: Isolamento Multi-Igreja e Autenticação

- **Status**: Aceito
- **Contexto**: Múltiplas igrejas compartilharão a mesma API e banco Neon PostgreSQL sem que uma organização possa visualizar ou alterar registros de outra.
- **Decisão**: Todas as tabelas organizacionais possuem `church_id` indexado. A função `requireChurchAccess` verifica associação ativa em `church_memberships` para o usuário do JWT em toda rota. Senhas usam `crypto.scrypt` com salt aleatório; refresh tokens são opacos, armazenados como hash SHA-256 e rotacionados a cada uso.
- **Consequências**: Mesmo que um cliente malicioso envie um `churchId` de outra organização, o servidor responde `403 FORBIDDEN_CHURCH`.
