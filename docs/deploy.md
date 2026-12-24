# Guia de Deploy (Neon + Render + Hospedagem Estática PWA)

> Nenhuma credencial real ou deploy externo foi executado automaticamente por ausência de tokens de produção neste ambiente. Siga os passos abaixo quando estiver pronto para publicar.

## 1. Banco de Dados — Neon PostgreSQL

1. Crie uma conta em [neon.tech](https://neon.tech) e crie um novo projeto PostgreSQL (`sos-igreja`).
2. Copie a **Connection String** (com `sslmode=require`).
3. Não exponha essa URL no frontend nem no repositório Git.

## 2. Backend — Render

O repositório já inclui o arquivo `render.yaml`.

1. No Render, selecione **New → Blueprint** (ou **Web Service**) e conecte o repositório.
2. Configure as variáveis de ambiente:
   - `NODE_ENV=production`
   - `USE_PGLITE=false`
   - `DATABASE_URL=<connection string do Neon>`
   - `JWT_SECRET=<chave aleatória segura com >= 32 caracteres>`
   - `CORS_ORIGIN=https://seu-dominio-pwa.com`
   - `APP_PUBLIC_URL=https://seu-dominio-pwa.com`
3. Comando de build:
   ```bash
   npm ci && npm run build:shared && npm run build:api
   ```
4. Comando de início (aplica migrações antes de subir a API):
   ```bash
   npm run db:migrate && node apps/api/dist/server.js
   ```
5. Health check: `/health`.
6. Execute o seed uma vez pelo shell do serviço no Render (com `ADMIN_EMAIL` e `ADMIN_PASSWORD` configurados temporariamente):
   ```bash
   npm run db:seed
   ```

## 3. Frontend PWA (Cloudflare Pages, Vercel, Netlify ou Render Static Site)

1. Diretório de build: `apps/web/dist`.
2. Variável de ambiente de build:
   - `VITE_API_URL=https://sua-api.onrender.com`
3. Comando de build:
   ```bash
   npm ci && npm run build:shared && npm run build:web
   ```
4. Configure **rewrite SPA** para que todas as rotas (`/setores`, `/historico`, `/diagnostico/*`, `/admin`, etc.) retornem `/index.html` com status `200`.
5. Garanta **HTTPS** ativo (requisito obrigatório para Service Worker e instalação da PWA no Android).
6. Nunca defina `Cache-Control: immutable` para `sw.js`, `manifest.webmanifest` ou `index.html` (use `no-cache` para permitir atualizações seguras da PWA).
