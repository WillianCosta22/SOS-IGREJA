# Estratégia de Segurança

- **Hashing de senhas**: `crypto.scrypt` com salt aleatório de 16 bytes por usuário e comparação via `crypto.timingSafeEqual`.
- **Tokens**: JWT de acesso de curta duração (15m por padrão) + refresh tokens opacos armazenados **somente como hash SHA-256** em `refresh_tokens`, com **rotação** a cada uso e revogação no logout ou redefinição de senha.
- **Isolamento multi-igreja**: o backend nunca confia cegamente em `churchId` enviado pelo cliente. `requireChurchAccess` valida associação ativa em `church_memberships` e papel permitido (`owner`, `admin`, `leader`, `volunteer`) em toda rota protegida.
- **Administração**: endpoints `/admin/*` exigem `isPlatformAdmin === true` e registram `audit_logs`.
- **Validação de entrada**: Zod em todos os payloads da API.
- **Proteção HTTP**: `@fastify/helmet`, `@fastify/cors` restritivo via `CORS_ORIGIN`, `@fastify/rate-limit` global e mais estrito em `/auth/*`.
- **Logs sem segredos**: redação configurada no Pino para `authorization`, `password`, `newPassword`, `refreshToken` e `token`.
- **HTTPS**: obrigatório em produção (Render + host estático da PWA).
- **Credenciais**: nenhum segredo real no repositório; apenas `.env.example`.
