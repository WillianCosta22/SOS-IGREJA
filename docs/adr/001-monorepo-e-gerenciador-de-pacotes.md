# ADR-001: Estrutura Monorepo e Gerenciador de Pacotes

- **Status**: Aceito
- **Contexto**: O projeto precisa compartilhar schemas Zod, tipos, motor de diagnóstico e seed inicial entre PWA (`apps/web`) e API (`apps/api`). O prompt sugere preferencialmente `pnpm workspaces`, mas neste ambiente Windows o binário global `pnpm` não está instalado.
- **Decisão**: Organizar o monorepo em `apps/web`, `apps/api`, `packages/shared` e `packages/config` utilizando **npm workspaces** (nativo do Node.js/npm v11 já instalado).
- **Consequências**: Zero dependência de gerenciador extra em qualquer máquina Windows/Linux/Render; build previsível com `npm ci && npm run build`.
