# SOS Igreja

Plataforma **offline-first** de apoio técnico para voluntários, operadores e equipes de igrejas, entregue como **Progressive Web App (PWA)** priorizando smartphones Android, acompanhada de **API REST independente** (Node.js + TypeScript + Fastify + Drizzle ORM) e banco **PostgreSQL (Neon)**.

---

## Principais Funcionalidades

- **Acesso simplificado (sem cadastro)**: uso imediato offline com nome e igreja opcionais, armazenados somente no dispositivo.
- **Conta da igreja (autenticação real)**: cadastro, login, rotação de refresh token, recuperação de senha, papéis (`owner`, `admin`, `leader`, `volunteer`) e isolamento estrito entre igrejas.
- **Migração confirmada**: transferência opcional dos registros locais para uma igreja autenticada, preservando `originMode: 'local'`.
- **Catálogo por setores**: Sonorização, Transmissão, Projeção, Fotografia, Iluminação e Redes e internet, com pesquisa e filtros por categoria.
- **Regra estratégica do setor**: separação visual clara entre **ocorrência em andamento** (prioritária), **última ocorrência registrada** e **última ocorrência resolvida**.
- **Motor de diagnóstico guiado orientado por dados**: interpreta procedimentos versionados com etapas, ramificações condicionais, avisos/paradas de segurança elétrica, recálculo de fluxo ao alterar respostas (preservando histórico) e confirmação explícita do resultado.
- **Ocorrências e histórico**: registro offline, múltiplas sessões de diagnóstico por ocorrência, edição, clonagem independente ("Usar como ponto de partida"), pesquisa, filtros e ordenação.
- **Offline-first real**: IndexedDB com Dexie (transações e migrações versionadas), Service Worker (Workbox `registerType: 'prompt'`, sem interromper diagnósticos em andamento e sem cachear respostas privadas da API) e solicitação de armazenamento persistente.
- **Sincronização inteligente (sem polling contínuo)**: fila persistente em IndexedDB, envio em lotes com `idempotencyKey`, backoff exponencial, cursor incremental (`serverSeq`), detecção e resolução manual de conflitos e indicadores reais (`Conectado`, `Disponível offline`, `Alterações pendentes`, `Sincronizando`, `Sincronizado`, `Falha ao sincronizar`).
- **Painel administrativo restrito**: indicadores, igrejas, usuários, catálogo, **editor visual de procedimentos** com validador de grafo de ramificações e auditoria.
- **Preparação para IA futura**: arquitetura desacoplada (sem IA implementada nesta versão e sem chaves no navegador).

---

## Estrutura do Monorepo

```text
├── apps/
│   ├── api/            # Backend Node.js + TypeScript + Fastify + Drizzle + PostgreSQL
│   └── web/            # Frontend React 19 + TypeScript + Vite + PWA + Dexie + Tailwind v4
├── packages/
│   ├── config/         # Configurações TypeScript compartilhadas
│   └── shared/         # Schemas Zod, tipos, motor de diagnóstico e catálogo inicial
├── docs/               # Documentação técnica e ADRs
├── Prototipo - imagens/# Referência visual oficial (Base44)
├── .env.example        # Exemplo de variáveis de ambiente (sem credenciais reais)
├── render.yaml         # Blueprint de deploy da API no Render
└── package.json        # Workspaces npm
```

---

## Início Rápido (Desenvolvimento Local)

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar variáveis de ambiente

Copie `.env.example` para `.env` na raiz (e/ou em `apps/api/.env` e `apps/web/.env`):

```bash
cp .env.example .env
```

> **Sem PostgreSQL local?** Defina `USE_PGLITE=true` no `.env` apenas para desenvolvimento/testes locais. O backend aplicará as migrações reais SQL e o seed automaticamente em um PostgreSQL embarcado (PGlite). Em produção (`NODE_ENV=production`), `DATABASE_URL` apontando para o **Neon PostgreSQL** é obrigatória.

### 3. Compilar pacote compartilhado, migrar e executar seed

```bash
npm run build:shared
npm run db:migrate
npm run db:seed
```

### 4. Executar API e PWA

Em dois terminais:

```bash
npm run dev:api   # API em http://localhost:3333 (OpenAPI em /docs)
npm run dev:web   # PWA em http://localhost:5173
```

### 5. Executar testes e verificações

```bash
npm run typecheck
npm run test
npm run build
```

---

## Documentação Técnica

- [Arquitetura Geral](docs/arquitetura.md)
- [Banco de Dados e Entidades](docs/banco-de-dados.md)
- [Documentação da API REST](docs/api.md)
- [Estratégia Offline e IndexedDB](docs/offline-e-indexeddb.md)
- [Estratégia de Sincronização](docs/sincronizacao.md)
- [Estratégia de Segurança](docs/seguranca.md)
- [Fluxos de Diagnóstico](docs/fluxos-diagnostico.md)
- [Guia de Instalação e Desenvolvimento](docs/instalacao-e-desenvolvimento.md)
- [Guia de Deploy (Neon + Render + Frontend)](docs/deploy.md)
- [Limitações Conhecidas](docs/limitacoes-conhecidas.md)
- Decisões Arquiteturais (ADRs): [docs/adr/](docs/adr/)
