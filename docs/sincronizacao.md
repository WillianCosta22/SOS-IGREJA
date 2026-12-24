# Estratégia de Sincronização Inteligente

A sincronização foi projetada para baixo consumo de bateria/dados, confiabilidade em conexões instáveis e ausência de processos em segundo plano.

## Momentos de Disparo

1. Na abertura da PWA (quando houver conexão).
2. Ao clicar manualmente em **Sincronizar agora** ou no badge de conectividade.
3. Após mutações relevantes (ex.: criar/editar ocorrência, responder etapa, concluir diagnóstico), quando online.
4. No evento `online` do navegador enquanto o aplicativo está aberto.

> Não há polling contínuo nem dependência de Background Sync.

## Envio (`POST /sync/push`)

- Ordenado por dependência: `occurrence` → `diagnostic_session` → `diagnostic_answer` → `occurrence_event`.
- Enviado em lotes de até 25 operações.
- Cada operação possui um `idempotencyKey` único por igreja; reenvios após perda de resposta retornam `status: 'duplicate'` sem duplicar registros no PostgreSQL.
- Falhas recuperáveis usam retry com backoff exponencial (até 6 tentativas automáticas antes de exigir ação manual).
- Nenhuma operação sai da fila antes da confirmação explícita do backend.

## Download Incremental (`GET /sync/pull`)

- Utiliza cursor monotônico `serverSeq`.
- Registros com alterações locais pendentes ou em conflito **nunca** são sobrescritos silenciosamente durante o pull.
- O cursor local só é atualizado após o commit bem-sucedido da transação Dexie.

## Conflitos

- Quando `baseVersion < serverVersion`, o backend retorna `status: 'conflict'` com o snapshot do servidor.
- O app salva o conflito em `syncConflicts` e exibe resolução explícita na aba **Perfil**:
  - **Manter minha versão** (reenvia usando a nova `serverVersion`).
  - **Aceitar da nuvem**.
