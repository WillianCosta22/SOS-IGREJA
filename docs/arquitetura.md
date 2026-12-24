# Arquitetura Geral — SOS Igreja

## Visão

O **SOS Igreja** segue uma arquitetura **offline-first** em monorepo com separação clara entre camadas:

```mermaid
flowchart LR
  User["Voluntário / Admin (Android PWA / Desktop)"] --> Web["apps/web (React + Vite + PWA + Dexie)"]
  Web <--> IDB[("IndexedDB (Dexie)")]
  Web <--> SW["Service Worker (Workbox App Shell)"]
  Web -->|"HTTPS REST + JWT (apenas com app aberto)"| API["apps/api (Fastify + Zod + Drizzle)"]
  API <--> DB[("Neon PostgreSQL")]
  Shared["packages/shared (Schemas, Engine, Seed)"] -.-> Web
  Shared -.-> API
```

## Princípios

1. **O frontend nunca acessa o PostgreSQL diretamente.** Todas as operações remotas passam pela API Fastify.
2. **Offline como requisito central.** O catálogo inicial é carregado no IndexedDB na primeira abertura, permitindo diagnósticos e ocorrências sem rede.
3. **Sem processos contínuos em segundo plano.** Sem polling, sem workers persistentes e sem dependência obrigatória de Background Sync.
4. **Pacote compartilhado (`@sos-igreja/shared`).** Tipos, contratos Zod, motor determinístico de diagnóstico e validador de grafo são reutilizados no frontend e no backend.
5. **Preparação para IA futura.** O catálogo de conhecimento, o motor determinístico, a API e a interface são desacoplados. Futuras integrações com IA deverão ocorrer exclusivamente no backend, identificando recomendações como geradas por IA e sem substituir alertas de segurança.
