# Limitações Conhecidas

1. **Recuperação de senha por e-mail**: a API gera token seguro (`password_reset_tokens`) com validade de 1 hora e hash SHA-256, mas o envio real de e-mail depende de integração com provedor transacional externo (ex.: Resend, Postmark ou SES) e credenciais de produção. Em desenvolvimento (`NODE_ENV !== 'production'`), o campo `devResetToken` é retornado para testes.
2. **Deploy externo**: não foi executado automaticamente por não haver credenciais de Neon, Render ou hospedagem estática neste ambiente.
3. **Verificação física em smartphone Android**: a PWA foi construída com manifest, ícones (`192`, `512`, `maskable`, `apple-touch-icon`), `display: standalone`, viewport responsivo e Service Worker Workbox; entretanto, a validação de instalação em um aparelho Android físico e em modo avião real deve ser executada após hospedar em HTTPS.
4. **PostgreSQL local ausente neste ambiente**: os testes automatizados da API utilizam **PGlite** (PostgreSQL real em WASM) executando as mesmas migrações SQL reais e consultas Drizzle ORM. Recomenda-se repetir a execução de `npm run db:migrate && npm run db:seed` contra o banco Neon definitivo antes de abrir para usuários.
5. **Inteligência Artificial**: intencionalmente não implementada nesta versão, conforme requisitos.
6. **Alertas de vulnerabilidade no `npm audit`**: os avisos reportados em subdependências de ferramentas de build (`glob` etc.) vêm do ecossistema de desenvolvimento e devem ser monitorados periodicamente.
