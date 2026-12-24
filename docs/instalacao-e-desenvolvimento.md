# Guia de Instalação e Desenvolvimento

## Pré-requisitos

- **Node.js** `>= 20.0.0` (verificado com Node `v24.15.0`)
- **npm** `>= 10.x` (verificado com npm `11.12.1`)
- **PostgreSQL** (Neon em produção ou instância local). Para rodar sem PostgreSQL instalado, use `USE_PGLITE=true`.

## Passo a Passo

1. Instale dependências:
   ```bash
   npm install
   ```
2. Crie um arquivo `.env` a partir de `.env.example` e ajuste as variáveis conforme seu ambiente.
3. Compile o pacote compartilhado:
   ```bash
   npm run build:shared
   ```
4. Aplique migrações e carregue o catálogo inicial:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. Inicie backend e frontend em terminais separados:
   ```bash
   npm run dev:api
   npm run dev:web
   ```
   - PWA: `http://localhost:5173`
   - API: `http://localhost:3333`
   - Saúde: `http://localhost:3333/health`
   - Swagger/OpenAPI: `http://localhost:3333/docs`

## Primeiro Usuário Administrador

Não há credenciais administrativas fixas no código. Para criar o primeiro administrador da plataforma, defina temporariamente no ambiente antes de rodar `npm run db:seed`:

```bash
ADMIN_NAME="Seu Nome"
ADMIN_EMAIL="admin@suaigreja.org"
ADMIN_PASSWORD="UmaSenhaForteComMaisDe12Caracteres!"
```
