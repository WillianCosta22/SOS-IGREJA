<div align="center">

# ⛪ SOS Igreja

### Apoio técnico offline-first, com IA, para quem segura o culto quando o som, a live ou o projetor falham.

**PWA instalável · Funciona sem internet · Diagnóstico guiado passo a passo · Google Gemini · Multi-igrejas**

[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Fastify 5](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)](https://fastify.dev/)
[![PWA Offline--First](https://img.shields.io/badge/PWA-Offline--First-5A0FC8?logo=pwa&logoColor=white)](https://web.dev/explore/progressive-web-apps)
[![Google Gemini](https://img.shields.io/badge/IA-Google%20Gemini-8E75B2?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![PostgreSQL / Neon](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)](https://neon.tech/)
[![74 testes passando](https://img.shields.io/badge/testes-74%20passando-2EA44F?logo=vitest&logoColor=white)](#-testes-automatizados)
[![Deploy Live](https://img.shields.io/badge/deploy-live-46E3B7?logo=render&logoColor=black)](https://sos-igreja-web.onrender.com)

**[🚀 Abrir o app em produção](https://sos-igreja-web.onrender.com)** · **[🩺 API / Health](https://sos-igreja-api.onrender.com/health)** · **[📖 Manual do Usuário (RNs, RFs e RNFs)](docs/MANUAL_DO_USUARIO.md)**

</div>

---

## 🎯 Por que o SOS Igreja existe?

No meio do culto, o microfone chia, a transmissão cai, o projetor perde o sinal ou a internet da igreja simplesmente some. Quem está na operação quase sempre é um **voluntário**, muitas vezes sozinho, com a igreja inteira olhando — e sem tempo para procurar tutorial.

O **SOS Igreja** coloca um técnico experiente no bolso desse voluntário:

- 🧭 **Diagnóstico guiado** passo a passo, por setor, com avisos de segurança.
- 🤖 **IA que sugere o que fazer agora**, aprendendo com o histórico da própria igreja e com soluções reais de outras equipes.
- 📴 **Funciona offline**: o culto não para porque o Wi-Fi caiu. Tudo fica salvo no aparelho e sincroniza sozinho quando a conexão volta.

É um produto real, em produção, construído para ajudar a igreja — e também um projeto de portfólio que mostra engenharia **offline-first**, **multi-tenant**, **sincronização confiável** e **IA aplicada com responsabilidade**.

---

## ✨ Principais funcionalidades

### 🧭 Diagnóstico guiado por setor
- **6 setores**: Sonorização, Transmissão, Projeção, Fotografia, Iluminação e Redes e internet.
- Procedimentos versionados com etapas, ramificações condicionais, **avisos de segurança elétrica** e confirmação explícita do resultado.
- Cada setor destaca a **ocorrência em andamento**, a **última registrada** e a **última resolvida**.
- **"Outro problema (descrever para a IA)"**: o voluntário descreve o sintoma com as próprias palavras; a IA encontra os procedimentos do catálogo mais parecidos e sugere passos imediatos. **Sem internet**, a busca continua no catálogo local e na base de soluções salvas no aparelho.

### 📴 Online e offline de verdade (PWA instalável)
- Funciona **100% sem internet** depois da primeira abertura: catálogo, procedimentos, ocorrências, diagnósticos e base de conhecimento ficam no **IndexedDB (Dexie)**.
- **Fila de sincronização automática** com envio em lotes, `idempotencyKey` (sem duplicar registros), *backoff* exponencial, cursor incremental `serverSeq` e resolução de conflitos.
- Sincroniza sozinho quando a conexão volta, sem *polling* contínuo, com indicadores claros: *Conectado*, *Disponível offline*, *Alterações pendentes*, *Sincronizando*, *Sincronizado*.
- **Isolamento estrito dos dados locais** por conta e por igreja: trocar de usuário ou de igreja nunca expõe o histórico de outra pessoa.
- **Sessão persistente no aparelho**: o login continua válido mesmo abrindo o app offline.

### 🤖 Inteligência Artificial aplicada com propósito (Google Gemini)
- **Sugestões imediatas** que cruzam três fontes: o **histórico da própria igreja**, o **histórico anonimizado de outras igrejas** e a **base curada de 46 soluções reais confirmadas**.
- **Reescrita automática** de novos registros e edições: a IA deixa o relato e a solução mais claros, e o texto original continua a um toque em **"Ver texto original"**.
- **Privacidade entre igrejas**: casos de outras igrejas vão para a IA apenas com setor, título, relato e solução — sem IDs e com nomes de igrejas e pessoas removidos.
- **Fallback determinístico**: sem internet, sem chave configurada ou com a cota gratuita esgotada, o app responde com o histórico local e a busca por palavras-chave, sem travar o voluntário.
- A chave do Gemini fica **somente no servidor**; o navegador nunca a vê.

### 📚 Base de conhecimento e catálogo
- **45 equipamentos** catalogados nos 6 setores, com **detecção automática por palavras-chave** a partir do que o voluntário escreve (e sugestão de troca de setor quando o equipamento pertence a outro).
- **46 dicas e soluções confirmadas da comunidade**, coletadas de fóruns e artigos técnicos, cada uma com passo a passo, dicas de prevenção, nível de urgência e **fonte verificável**. Disponíveis offline e usadas como contexto pela IA.

### 🏛️ Multi-igrejas e governança
- Cadastro com **indicador de força da senha** (Fraca / Média / Forte) em tempo real, **verificação de e-mail por código ou link** e **recuperação de senha** (envio por Brevo, Resend ou SMTP).
- **Grupos de igreja** com logo, busca de igrejas, **solicitação de entrada** e **aprovação** pelos responsáveis.
- Gestão de membros com papéis (Responsável, Administrador, Líder, Voluntário) e **limite rígido de 3 administradores por grupo**; ao tentar promover um 4º, o admin pode **transferir a própria vaga** com segurança.
- **Ocorrências resolvidas ficam travadas** (sem "Tentar outro procedimento"), com bloqueio no app e na API; **cancelamento controlado**: só quem abriu ou o responsável/administrador/líder do grupo pode cancelar.
- Histórico com pesquisa, filtros, edição e **"Usar como ponto de partida"** para reaproveitar uma solução anterior.
- **Painel administrativo** com indicadores, igrejas, usuários, catálogo, **editor visual de procedimentos** e auditoria.

---

## 📱 Usabilidade e experiência

- **Mobile-first**: pensado para o celular na mão, durante o culto, sob pressão.
- **Poucos cliques até a solução**: Início → Setor → Problema → passos guiados.
- **Navegação simples** em 4 abas: Início, Setores, Histórico e Perfil. Durante o diagnóstico, a barra inferior some para manter o foco.
- **Instalável na tela inicial** como app (`display: standalone`), com ícones próprios e abertura em tela cheia.
- **Linguagem de voluntário**, não de técnico: mensagens claras, status coloridos e botões grandes.
- **Atualizações sem susto**: o Service Worker avisa quando há nova versão e só aplica quando o usuário decide, sem interromper um diagnóstico em andamento.

---

## 🏗️ Engenharia e arquitetura

Monorepo com **npm workspaces**, TypeScript de ponta a ponta e contratos compartilhados:

```text
sos-igreja/
├── apps/
│   ├── web/          # PWA: React 19 + Vite + Tailwind CSS v4 + Dexie (IndexedDB) + vite-plugin-pwa
│   └── api/          # API REST: Node.js + Fastify 5 + Drizzle ORM + PostgreSQL (Neon) + Gemini
├── packages/
│   ├── shared/       # Schemas Zod, tipos, motor de diagnóstico, catálogos e base curada
│   └── config/       # Configurações TypeScript compartilhadas
├── docs/             # Documentação técnica, manual do usuário e ADRs
└── render.yaml       # Blueprint de deploy da API no Render
```

```mermaid
flowchart LR
    U["📱 Voluntário<br/>(celular)"] --> PWA["PWA React 19<br/>Service Worker"]
    PWA <--> IDB[("IndexedDB<br/>Dexie")]
    PWA -- "sync push/pull<br/>(quando online)" --> API["API Fastify 5"]
    API --> DB[("PostgreSQL<br/>Neon")]
    API -- "chave só no servidor" --> AI["Google Gemini"]
    GA["GitHub Actions<br/>keep-alive /ping"] -.-> API
```

### Stack

| Camada | Tecnologias |
| --- | --- |
| Frontend | React 19, React Router 7, TypeScript 5, Vite 6, Tailwind CSS 4, Lucide |
| Offline / PWA | Dexie 4 (IndexedDB), vite-plugin-pwa (Workbox), Service Worker com `registerType: 'prompt'` |
| Backend | Node.js (≥ 20), Fastify 5, Zod 3, Drizzle ORM, OpenAPI/Swagger em `/docs` |
| Banco de dados | PostgreSQL no Neon (produção) · PGlite para desenvolvimento e testes locais |
| IA | Google Gemini via REST, com fallback de modelo e respostas em JSON validado |
| E-mail | Brevo, Resend ou SMTP (Nodemailer) |
| Testes | Vitest 3 + fake-indexeddb + PGlite |
| Deploy | Render (API e Web) · Neon (banco) · GitHub Actions (keep-alive) |

### ✅ Testes automatizados

**74 testes passando** com `npm run test`:

| Pacote | Testes | O que cobre |
| --- | :---: | --- |
| `packages/shared` | 13 | Motor de diagnóstico, força de senha e base curada de conhecimento |
| `apps/api` | 38 | Rotas, autenticação, isolamento entre igrejas, IA (com *fetch* simulado), sincronização — usando PGlite com as migrações SQL reais |
| `apps/web` | 23 | Fluxos offline ponta a ponta, isolamento local por conta/igreja, equipamentos, cancelamento e conhecimento offline |

### 🔐 Segurança
- **JWT** de curta duração + **refresh token com rotação**; senhas com hash **scrypt** e salt.
- **Isolamento multi-tenant**: todo acesso a dados de igreja passa por verificação de vínculo e papel.
- **Privacidade na IA**: anonimização dos casos de outras igrejas antes de montar o prompt.
- Helmet, CORS restrito, *rate limit* global e limite por usuário nas rotas de IA.
- Respostas privadas da API **nunca são cacheadas** pelo Service Worker (`NetworkOnly`).
- **Keep-alive leve** em `/ping`: um workflow do GitHub Actions chama a rota a cada 10 minutos **sem consultar o banco**, mantendo a API acordada sem gastar as horas gratuitas de compute do Neon.

### 🧠 IA no produto e na engenharia
- **No produto**: sugestões contextualizadas, correspondência de problemas descritos livremente e reescrita de relatos — sempre com **saída estruturada**, validação, *timeout*, preservação do texto original e **degradação graciosa** quando a IA não está disponível.
- **Na engenharia**: o projeto foi desenvolvido com apoio de ferramentas de IA no fluxo de trabalho (planejamento, implementação, revisão e testes), sempre com **verificação por testes automatizados, typecheck e build** antes de cada entrega.

---

## 🚀 Como rodar localmente

**Pré-requisitos:** Node.js 20 ou superior e npm.

```bash
# 1. Clonar
git clone https://github.com/WillianCosta22/SOS-IGREJA.git
cd SOS-IGREJA

# 2. Instalar dependências (workspaces)
npm install

# 3. Configurar variáveis de ambiente
cp .env.example .env
```

> 💡 **Sem PostgreSQL instalado?** Defina `USE_PGLITE=true` no `.env` para usar um PostgreSQL embarcado (PGlite) com as migrações e o seed reais. Para usar a IA, preencha `GEMINI_API_KEY` (chave gratuita em [Google AI Studio](https://aistudio.google.com/apikey)).

```bash
# 4. Compilar o pacote compartilhado, migrar e popular o banco
npm run build:shared
npm run db:migrate
npm run db:seed

# 5. Rodar (em dois terminais)
npm run dev:api   # API em http://localhost:3333 (OpenAPI em /docs)
npm run dev:web   # PWA em http://localhost:5173

# 6. Verificar
npm run typecheck
npm run test
npm run build
```

---

## 📖 Documentação

- **[Manual do Usuário](docs/MANUAL_DO_USUARIO.md)** — público-alvo, funcionamento geral, regras de negócio (RNs), requisitos funcionais (RFs) e não funcionais (RNFs).
- [Arquitetura](docs/arquitetura.md) · [API REST](docs/api.md) · [Banco de dados](docs/banco-de-dados.md)
- [Offline e IndexedDB](docs/offline-e-indexeddb.md) · [Sincronização](docs/sincronizacao.md) · [Segurança](docs/seguranca.md)
- [Fluxos de diagnóstico](docs/fluxos-diagnostico.md) · [Instalação e desenvolvimento](docs/instalacao-e-desenvolvimento.md) · [Deploy](docs/deploy.md)
- Decisões arquiteturais: [docs/adr/](docs/adr/)

---

## 👨‍💻 Autor

Desenvolvido por **[Willian Alves Costa](https://github.com/WillianCosta22)**.

Se este projeto foi útil ou interessante para você, deixe uma ⭐ no repositório!
