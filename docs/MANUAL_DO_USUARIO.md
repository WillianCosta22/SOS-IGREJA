# Manual do Usuário e Especificação Funcional/Técnica — SOS Igreja

> **Apoio técnico offline-first para equipes de igreja.**

| Item | Informação |
| --- | --- |
| **Produto** | SOS Igreja — PWA de apoio técnico para voluntários e equipes de igrejas |
| **Versão do manual** | 1.1 |
| **Estado do código de referência** | commit \`c4264e0\` — *feat: add curated knowledge base with 46 confirmed community solutions (offline, API and AI prompts)* |
| **Data de referência** | 26/12/2026 |
| **Aplicativo em produção** | <https://sos-igreja-web.onrender.com> |
| **API em produção** | <https://sos-igreja-api.onrender.com> (documentação OpenAPI/Swagger em \`/docs\`) |
| **Repositório** | <https://github.com/WillianCosta22/SOS-IGREJA> |
| **Localização no repositório** | \`docs/MANUAL_DO_USUARIO.md\` |

> **Nota editorial de manutenção contínua:** este manual é um documento vivo. **Toda nova alteração feita no software SOS Igreja (funcionalidade, regra, tela, rota, limite ou comportamento) deve ser refletida neste manual na mesma entrega**, atualizando as seções afetadas, as tabelas de RN/RF/RNF quando aplicável e o *Registro de Alterações* no final. Todo o conteúdo abaixo foi conferido diretamente no código-fonte do commit \`c4264e0\` (pacotes \`packages/shared\`, \`apps/api\` e \`apps/web\`).

---

## Sumário

1. [Visão Geral do Produto e Público-Alvo](#1-visão-geral-do-produto-e-público-alvo)
   - 1.1 [Propósito](#11-propósito)
   - 1.2 [Público-alvo](#12-público-alvo)
   - 1.3 [Papéis do sistema](#13-papéis-do-sistema)
   - 1.4 [Arquitetura em resumo](#14-arquitetura-em-resumo)
   - 1.5 [Mapa de telas do aplicativo](#15-mapa-de-telas-do-aplicativo)
2. [Funcionamento Geral do Software (Guia Passo a Passo)](#2-funcionamento-geral-do-software-guia-passo-a-passo)
   - 2.1 [Acesso, cadastro e conta](#21-acesso-cadastro-e-conta)
   - 2.2 [Grupos de igreja e administração](#22-grupos-de-igreja-e-administração)
   - 2.3 [Navegação online, offline (PWA) e sincronização](#23-navegação-online-offline-pwa-e-sincronização)
   - 2.4 [Diagnóstico guiado e diagnóstico livre com IA ("Outro problema")](#24-diagnóstico-guiado-e-diagnóstico-livre-com-ia-outro-problema)
   - 2.5 [Base de conhecimento (46 soluções confirmadas) e catálogo de equipamentos (45 itens)](#25-base-de-conhecimento-46-soluções-confirmadas-e-catálogo-de-equipamentos-45-itens)
   - 2.6 [Gestão de ocorrências e IA integrada](#26-gestão-de-ocorrências-e-ia-integrada)
   - 2.7 [Painel administrativo da plataforma](#27-painel-administrativo-da-plataforma)
3. [Regras de Negócio (RNs)](#3-regras-de-negócio-rns)
4. [Requisitos Funcionais (RFs)](#4-requisitos-funcionais-rfs)
5. [Requisitos Não Funcionais (RNFs)](#5-requisitos-não-funcionais-rnfs)
6. [Referência Técnica](#6-referência-técnica)
   - 6.1 [Rotas da API](#61-rotas-da-api)
   - 6.2 [Modelo de dados](#62-modelo-de-dados)
   - 6.3 [Limites e parâmetros](#63-limites-e-parâmetros)
   - 6.4 [Observações de comportamento verificadas no código](#64-observações-de-comportamento-verificadas-no-código)
7. [Glossário](#7-glossário)
8. [Registro de Alterações do Manual (Changelog)](#8-registro-de-alterações-do-manual-changelog)

---

## 1. Visão Geral do Produto e Público-Alvo

### 1.1 Propósito

O **SOS Igreja** é uma plataforma **offline-first** de apoio técnico para as equipes que operam som, transmissão, projeção, fotografia, iluminação e rede nas igrejas. Durante um culto, um problema técnico precisa ser resolvido em minutos — muitas vezes por voluntários sem formação técnica e, com frequência, em locais com internet instável ou inexistente.

O SOS Igreja resolve isso oferecendo:

- **Diagnósticos guiados** passo a passo por setor, com avisos e paradas de segurança elétrica;
- **Registro e histórico de ocorrências** por igreja, com status, solução aplicada e etapas executadas;
- **Catálogo de 45 equipamentos/dispositivos** por setor, com identificação automática do equipamento citado no relato;
- **Base de conhecimento com 46 soluções confirmadas da comunidade**, com fonte verificável;
- **Assistente de IA (Google Gemini)** que sugere soluções imediatas, encontra procedimentos parecidos para problemas descritos livremente e reescreve os textos das ocorrências de forma mais clara — sempre preservando o texto original;
- **Funcionamento offline real** (PWA + IndexedDB) com **sincronização automática** quando a conexão volta;
- **Organização multi-igreja**, com grupos, aprovação de entrada de membros e administradores.

### 1.2 Público-alvo

| Perfil | Necessidade principal | Como o SOS Igreja ajuda |
| --- | --- | --- |
| **Voluntários de mídia, som e técnica** | Resolver rapidamente falhas durante o culto, mesmo sem internet e sem conhecimento técnico avançado. | Diagnóstico guiado com perguntas simples, dicas rápidas, soluções confirmadas da comunidade e sugestões da IA. |
| **Líderes de setor** | Acompanhar problemas recorrentes do seu setor e aprovar novos membros da equipe. | Histórico por setor (ocorrência em andamento, última ocorrência e última resolvida), aprovação/recusa de solicitações de entrada e cancelamento de ocorrências. |
| **Responsáveis e administradores do grupo da igreja** | Organizar a equipe, controlar quem entra no grupo e manter a identidade da igreja. | Gestão de membros e administradores (até 3 admins), logo da igreja, aprovação de solicitações e cancelamento de ocorrências. |
| **Administrador da plataforma** | Manter o catálogo oficial de setores, problemas e procedimentos. | Painel administrativo (\`/admin\`) com indicadores, igrejas, usuários, editor de procedimentos com validador de fluxo e auditoria. |

### 1.3 Papéis do sistema

Os papéis dentro de um grupo de igreja são armazenados em \`church_memberships.role\` e definidos em \`CHURCH_ROLES\`:

| Papel (código) | Nome exibido | Como é obtido | Principais permissões |
| --- | --- | --- | --- |
| \`owner\` | **Responsável** (a interface também usa "responsável (root)") | Quem cria o grupo/igreja. | Tudo o que o administrador faz; conta como administrador no limite de 3; ao transferir sua posição sendo o único \`owner\`, o novo administrador recebe o papel \`owner\`. |
| \`admin\` | **Administrador** | Promovido por um \`owner\`/\`admin\` pela tela de perfil ("Tornar admin"). | Aprovar/recusar solicitações de entrada, editar dados/logo da igreja, associar membros e alterar papéis (API), promover administradores, cancelar ocorrências de outras pessoas do grupo. |
| \`leader\` | **Líder** | Atribuído via API de membros por \`owner\`/\`admin\`. | Aprovar/recusar solicitações de entrada, editar dados/logo da igreja, ver e-mails dos membros, cancelar ocorrências de outras pessoas do grupo. **Não** gerencia administradores. |
| \`volunteer\` | **Voluntário** | Papel padrão de quem tem a solicitação de entrada aprovada. | Usar diagnósticos, registrar/editar ocorrências, consultar histórico e base de conhecimento, cancelar as ocorrências que ele mesmo abriu. |

Além dos papéis por igreja, existe o indicador **administrador da plataforma** (\`users.is_platform_admin\`), que dá acesso ao painel \`/admin\` e às rotas \`/admin/*\` da API e pode acessar dados de igrejas mesmo sem vínculo.

**Contagem de administradores:** o limite de 3 administradores por grupo considera os papéis \`owner\` + \`admin\` (constante \`CHURCH_ADMIN_ROLES\`).

### 1.4 Arquitetura em resumo

| Camada | Tecnologias | Responsabilidade |
| --- | --- | --- |
| **Aplicativo (PWA)** | React 19, TypeScript, Vite, Tailwind CSS v4, Dexie (IndexedDB), vite-plugin-pwa/Workbox | Interface mobile-first, banco local offline, fila de sincronização, Service Worker. |
| **API REST** | Node.js (≥ 20), TypeScript, Fastify, Drizzle ORM, Zod | Autenticação, igrejas e membros, catálogo, ocorrências, sincronização, IA e administração. |
| **Banco de dados** | PostgreSQL (Neon) em produção; PGlite para desenvolvimento/testes | Persistência central, migrações SQL versionadas (\`0001\` a \`0006\`). |
| **Pacote compartilhado** | \`@sos-igreja/shared\` | Constantes, schemas Zod, motor de diagnóstico, catálogo inicial, catálogo de equipamentos, base curada e avaliação de força de senha. |
| **Serviços externos** | Brevo (e-mail transacional; alternativas Resend/SMTP), Google Gemini (IA) | Códigos de verificação/recuperação e recursos de IA. |
| **Hospedagem** | Render (API e Web), GitHub Actions (keep-alive) | Deploy e manutenção da API acordada. |

### 1.5 Mapa de telas do aplicativo

| Rota | Tela | Acesso |
| --- | --- | --- |
| \`/boas-vindas\` | Boas-vindas ("Apoio técnico para equipes de igreja") com acesso a entrar/criar conta | Pública |
| \`/conta\` | Entrar / Criar conta; após login, central **Grupos / Igrejas** (minhas igrejas, buscar, criar) | Pública (ou logado para gerenciar grupos) |
| \`/verificar-email\` | Confirmação de e-mail por código de 6 dígitos ou link | Pública |
| \`/esqueci-senha\` | Solicitar código de recuperação de senha | Pública |
| \`/redefinir-senha\` | Redefinir senha com código de 6 dígitos | Pública |
| \`/acesso-simplificado\` | Rota legada — redireciona para \`/conta\` (não há modo visitante) | — |
| \`/\` | **Início**: saudação, "O que está acontecendo?", setores principais, diagnósticos interrompidos, problemas recentes | Login obrigatório |
| \`/setores\` | **Setores da igreja**: busca e filtro por categoria | Login obrigatório |
| \`/setores/:id\` | Detalhe do setor: diagnóstico, "Outro problema", ocorrências do setor, soluções confirmadas, histórico do setor | Login obrigatório |
| \`/diagnostico/:sessionId\` | **Diagnóstico guiado** (sem barra de navegação inferior, para foco durante o culto) | Login obrigatório |
| \`/ocorrencias/nova\` | **Registrar ocorrência** (aceita parâmetros \`sectorId\`, \`problemId\`, \`equipment\`, \`description\`, \`sourceId\`) | Login obrigatório |
| \`/ocorrencias/:id\` | Detalhe da ocorrência: dados, textos com IA, etapas executadas, ações e histórico de alterações | Login obrigatório |
| \`/historico\` | **Histórico de ocorrências**: busca, filtros por setor e status, ordenação | Login obrigatório |
| \`/perfil\` | **Perfil**: dados, foto, grupo atual, solicitações, membros/admins, sincronização, conflitos, preferências | Login obrigatório |
| \`/admin\` | **Painel administrativo** da plataforma | Somente administrador da plataforma |

A navegação principal (barra inferior no celular / lateral em telas maiores) tem quatro itens: **Início**, **Setores**, **Histórico** e **Perfil**. Qualquer rota desconhecida redireciona para \`/\`.

---

## 2. Funcionamento Geral do Software (Guia Passo a Passo)

### 2.1 Acesso, cadastro e conta

#### 2.1.1 Login obrigatório (sem modo visitante)

O SOS Igreja **exige uma conta autenticada** para usar o aplicativo. Não existe modo visitante nem "acesso simplificado": a rota antiga \`/acesso-simplificado\` redireciona para \`/conta\`, e perfis legados de visitante salvos no dispositivo são convertidos para "sem sessão", exigindo login. Todas as telas internas são protegidas por \`RequireAuth\`; sem sessão, o usuário é levado a \`/conta\`.

#### 2.1.2 Criar conta

1. Abra <https://sos-igreja-web.onrender.com> e escolha **Criar conta** (ou acesse \`/conta?tab=register\`).
2. Informe **Nome completo**, **E-mail** e **Senha** (mínimo de 8 caracteres). Opcionalmente informe o **nome da igreja** para já criar o grupo (nesse caso você se torna o responsável).
3. Enquanto digita a senha, o **indicador de força de senha** mostra **Fraca**, **Média** ou **Forte**, com uma recomendação. O indicador é **apenas informativo**: uma senha fraca gera aviso, mas **não impede** o cadastro (a única exigência bloqueante é ter pelo menos 8 caracteres).
4. Toque em **Criar conta gratuita**. A conta é criada como *pendente de confirmação* e o sistema envia um e-mail com um **código de 6 dígitos** e um link de confirmação.
5. Se o e-mail já tiver uma conta criada mas **nunca confirmada**, um novo cadastro com o mesmo e-mail atualiza os dados e reenvia o código. Se o e-mail já estiver confirmado, o cadastro é recusado ("Este e-mail já está cadastrado.").

#### 2.1.3 Verificação de e-mail

- Na tela **Confirmar e-mail** (\`/verificar-email\`), digite o código de 6 dígitos recebido. Você também pode tocar no link do e-mail, que abre a tela já com e-mail e código preenchidos.
- O código **vale por 30 minutos**, só pode ser usado uma vez, e um novo código invalida o anterior.
- São permitidas até **5 tentativas incorretas**; depois disso o código é invalidado e é preciso solicitar um novo.
- **Reenviar código** respeita um intervalo mínimo de **60 segundos** entre envios.
- Após confirmar, a sessão é iniciada automaticamente.
- Tentar entrar com uma conta ainda não confirmada mostra o aviso "Confirme seu e-mail para continuar." com o botão **Confirmar meu e-mail**.

#### 2.1.4 Entrar

1. Em \`/conta\`, aba **Entrar**, informe e-mail e senha e toque em **Entrar na conta**.
2. Se você pertence a exatamente uma igreja e não há registros locais antigos sem igreja, entra direto no **Início**. Caso contrário, abre a central **Grupos / Igrejas** para escolher, buscar ou criar a igreja.

#### 2.1.5 Recuperar e redefinir a senha

1. Em **Esqueci minha senha** (\`/esqueci-senha\`), informe o e-mail e toque em **Enviar código de recuperação**. A resposta é sempre genérica ("Se o e-mail estiver cadastrado, enviamos um código de recuperação."), para não revelar se um e-mail existe.
2. Em **Redefinir senha** (\`/redefinir-senha\`), informe o código de 6 dígitos (ou use o link do e-mail), a nova senha (mínimo 8 caracteres, com indicador de força) e a confirmação da nova senha.
3. Ao redefinir, **todas as sessões existentes são encerradas** (refresh tokens revogados) e, se o e-mail ainda não estava confirmado, ele passa a ser considerado confirmado (pois o usuário provou acesso à caixa de e-mail).

Os e-mails transacionais são enviados pelo provedor configurado no servidor (Brevo por padrão quando há \`BREVO_API_KEY\`; também há suporte a Resend e SMTP).

#### 2.1.6 Sessão persistente no dispositivo

- Os tokens de sessão ficam salvos no \`localStorage\` do navegador. O token de acesso dura **15 minutos** e é renovado automaticamente pelo *refresh token*, que dura **30 dias** e é rotacionado a cada renovação.
- A sessão **permanece no dispositivo até o logout explícito** (botão **Sair** no Perfil). Falhas de rede ou falta de internet **não** derrubam a sessão; o app só encerra a sessão quando o servidor rejeita explicitamente o refresh token.
- Ao sair, o app limpa primeiro os dados locais (resposta imediata mesmo offline) e depois revoga o refresh token no servidor, se houver conexão.

#### 2.1.7 Perfil e foto

Na tela **Perfil** você pode:

- Alterar a **foto de perfil** (comprimida automaticamente no navegador para até 256×256 px, em WebP/JPEG; arquivos de entrada de até 10 MB; imagem final de até 250 KB) ou removê-la;
- Alterar o **nome ou apelido** e tocar em **Salvar alterações**;
- Usar **Trocar ou buscar igreja** (ou **Buscar ou criar igreja**, se ainda não tiver grupo) e **Sair** — botões com o mesmo formato, altura e alinhamento;
- Ajustar preferências: **Avisos durante o culto** e **Animações reduzidas** (desativa animações contínuas, como o gradiente do card principal e as transições da roleta de setores, em conjunto com `prefers-reduced-motion`);
- Ver o estado do **Armazenamento offline** (IndexedDB / armazenamento persistente).

### 2.2 Grupos de igreja e administração

#### 2.2.1 Criar um grupo de igreja

1. Na central **Grupos / Igrejas** (\`/conta\`), abra a aba de criação.
2. Informe **Nome da igreja** (mínimo 2 caracteres), **Cidade** e **UF** (opcionais) e, se quiser, a **Logo da igreja (opcional)**, que "aparecerá na busca de grupos para os demais membros".
3. Toque em **Criar igreja como responsável**. Quem cria o grupo se torna o **responsável (root)** — papel \`owner\`.

#### 2.2.2 Buscar e solicitar entrada em um grupo existente

1. Na aba de busca, pesquise por **nome ou cidade** (até 30 resultados, em ordem alfabética).
2. Cada igreja mostra sua relação com você: já é membro, solicitação pendente ou nenhuma.
3. Toque para solicitar entrada. A solicitação fica com status **Aguardando aprovação** (\`pending\`). Não é possível ter duas solicitações pendentes para a mesma igreja nem solicitar entrada em igreja da qual você já faz parte.
4. Em **Minhas solicitações** você acompanha o status (**Aguardando aprovação**, **Aprovada**, **Recusada**) e pode cancelar uma solicitação pendente.

#### 2.2.3 Aprovar ou recusar solicitações

- Responsável, administradores e líderes veem a seção **Solicitações de entrada** no **Perfil**, com contador, e também um aviso no **Início** (ex.: "1 solicitação de entrada pendente").
- **Aprovar** adiciona a pessoa ao grupo como **Voluntário** (ou reativa um vínculo anterior). **Recusar** marca a solicitação como recusada. Uma solicitação já analisada não pode ser analisada de novo.
- Essas ações exigem internet.

#### 2.2.4 Trocar de igreja

- No **Perfil**, use **Trocar ou buscar igreja** ou **Gerenciar grupos** para voltar à central de grupos, escolher outra igreja da qual você é membro, buscar outra ou criar uma nova.
- Ao trocar de igreja, os dados locais de ocorrências, diagnósticos e fila de sincronização da igreja anterior são removidos do dispositivo e os dados da nova igreja são baixados na sincronização.

#### 2.2.5 Membros e administradores (limite de 3 admins)

A seção **Membros e administradores do grupo** aparece no Perfil para responsável e administradores e mostra "**X de 3 admins**".

1. Para promover um membro, toque em **Tornar admin**. Se houver menos de 3 administradores, a promoção é feita e aparece "*(nome)* agora é administrador do grupo.".
2. Se o grupo **já tem 3 administradores**, aparece o aviso **"Limite de 3 administradores atingido"**: *"Este grupo já atingiu o limite máximo de 3 administradores. Se você continuar, sua posição de administrador será transferida para (nome) e você passará a ser membro comum."*
3. Ao confirmar **Transferir minha posição de admin**, a troca acontece em uma única transação: quem transferiu passa a **Voluntário** e o membro escolhido passa a **Administrador** (ou **Responsável**, se quem transferiu era o único \`owner\`). O total continua sendo 3.
4. A gestão de membros exige internet.

#### 2.2.6 Logo da igreja

Responsável, administradores e líderes podem alterar ou remover a **Logo da igreja** no Perfil (requer internet). A logo aparece na listagem e na busca de igrejas.

### 2.3 Navegação online, offline (PWA) e sincronização

#### 2.3.1 Instalar o aplicativo

O SOS Igreja é um **PWA** (nome "SOS Igreja — Apoio Técnico", modo \`standalone\`, orientação retrato, ícones 192, 512, maskable e apple-touch-icon). Para instalar:

- **Android / Chrome / Edge:** abra o app no navegador e use a opção **Instalar aplicativo** / **Adicionar à tela inicial** do menu do navegador.
- **iPhone / iPad (Safari):** use **Compartilhar → Adicionar à Tela de Início**.
- **Computador (Chrome/Edge):** use o ícone de instalação na barra de endereços.

O app precisa ter sido aberto online pelo menos uma vez para que os arquivos sejam guardados pelo Service Worker. Depois disso, abre e funciona sem internet.

#### 2.3.2 O que funciona offline

Depois do primeiro acesso online e com a sessão já iniciada no dispositivo, funcionam **sem internet**:

| Recurso | Offline |
| --- | --- |
| Catálogo de setores (6), problemas (13) e procedimentos guiados | Sim — gravado no IndexedDB na primeira abertura |
| Catálogo de 45 equipamentos/dispositivos | Sim |
| Base de 46 soluções confirmadas da comunidade | Sim |
| Diagnóstico guiado (iniciar, responder, voltar, salvar e sair, concluir) | Sim |
| Busca local de procedimentos parecidos em "Outro problema" | Sim (fallback local por palavras-chave) |
| Criar, editar e cancelar ocorrências | Sim — salvo localmente e colocado na fila de sincronização |
| Histórico e detalhes de ocorrências da igreja ativa | Sim |
| Login/cadastro/verificação de e-mail, busca de igrejas, solicitações, gestão de membros | Não — exigem internet |
| Recursos de IA (sugestões, análise de "Outro problema" com IA, reescrita de texto) | Não — exigem internet (o app informa isso) |

#### 2.3.3 Sincronização

- Tudo o que é criado ou alterado offline entra em uma **fila de sincronização** local.
- A sincronização acontece **automaticamente** ao abrir o app online, quando a conexão volta (evento \`online\`) e após salvar/alterar registros; também pode ser feita manualmente em **Perfil → Sincronizar agora**. Ela ocorre **apenas com o aplicativo aberto**, sem consumo contínuo em segundo plano.
- **Envio (push):** operações em ordem de dependência (ocorrência → sessão → resposta → evento), em lotes de até 25, com chave de idempotência (reenvios não duplicam registros). Falhas de rede usam espera exponencial (até 5 minutos) e no máximo 6 tentativas automáticas.
- **Recebimento (pull):** alterações incrementais da igreja usando um cursor (\`serverSeq\`), sem sobrescrever registros com alterações locais ainda não enviadas.
- **Conflitos:** se um registro foi alterado em outro dispositivo, nada é sobrescrito silenciosamente. O Perfil mostra os conflitos e permite escolher **Manter minha versão** ou **Aceitar da nuvem**.
- **Indicadores de conexão/sincronização:** *Conectado*, *Disponível offline*, *Alterações pendentes*, *Sincronizando*, *Sincronizado* e *Falha ao sincronizar*.
- O catálogo, o catálogo de equipamentos e a base curada são atualizados durante a sincronização, **exceto** enquanto um diagnóstico está em andamento (para não atrapalhar o voluntário no culto).

#### 2.3.4 Isolamento dos dados locais

O IndexedDB (\`sos_igreja_db\`) guarda dados de uma única combinação **usuário + igreja ativa**:

- Ao **sair** da conta, ocorrências, diagnósticos, respostas, eventos, fila e conflitos locais são apagados (o catálogo é mantido).
- Ao **entrar com outra conta** no mesmo dispositivo, os dados locais da conta anterior são apagados antes de gravar a nova sessão.
- Ao **trocar de igreja**, os dados da igreja anterior são removidos.
- Sem igreja ativa (aguardando aprovação, sem grupo ou deslogado), nenhuma ocorrência local é exibida.
- As leituras das telas também filtram os registros pela igreja ativa.

### 2.4 Diagnóstico guiado e diagnóstico livre com IA ("Outro problema")

#### 2.4.1 Setores

O catálogo inicial tem **6 setores**:

| Setor | Slug | Categoria | Descrição |
| --- | --- | --- | --- |
| Sonorização | \`sonorizacao\` | Áudio | Microfones, mesa de som, caixas e cabos. |
| Transmissão | \`transmissao\` | Vídeo | Câmeras, transmissão ao vivo, OBS e áudio da live. |
| Projeção | \`projecao\` | Vídeo | Projetores, telas, computadores e apresentações. |
| Fotografia | \`fotografia\` | Ambiente | Câmeras, lentes, cartões de memória e foco. |
| Iluminação | \`iluminacao\` | Ambiente | Refletores LED, mesa DMX, cabos e cenas. |
| Redes e internet | \`redes-e-internet\` | Redes | Roteador, Wi-Fi, switch e cabos de rede. |

A tela **Setores** permite buscar (ex.: "microfone, câmera, projetor") e filtrar por categoria (Áudio, Vídeo, Redes, Ambiente). No **desktop**, os setores são exibidos em grade editorial (2×3) com contagem de ocorrências e alerta de itens em aberto; no **celular**, a navegação padrão utiliza uma **roleta vertical interativa** (com deslize por toque, botões *Anterior/Próximo* e teclado) que alterna automaticamente para lista direta quando o usuário digita uma busca.

#### 2.4.2 Problemas frequentes (13)

Microfone sem som; Som baixo; Microfonia; Caixa de som sem funcionamento; Transmissão sem áudio; Transmissão sem imagem; Câmera sem sinal; OBS sem transmitir; Projetor sem sinal; Computador sem imagem na tela; Problemas de conexão; Foto escura ou desfocada; Refletor sem acender ou piscando.

#### 2.4.3 Fluxo do diagnóstico guiado

1. Abra um setor e toque em **Iniciar diagnóstico** (ou escolha um problema em **Problemas frequentes**).
2. Em **Qual problema está acontecendo?**, escolha o problema. Uma nova ocorrência é criada com status **Em andamento** e a sessão de diagnóstico começa.
3. Cada etapa mostra uma pergunta, orientação, dica rápida ("Teste rápido") e/ou aviso de segurança, com opções de resposta.
4. Conforme a resposta, o fluxo segue para a próxima etapa, chega à pergunta de resultado ou faz uma **parada de segurança** (ex.: "Cheiro de queimado, faísca ou cabo danificado"), exibindo a orientação de segurança padrão: interromper o procedimento, desligar a energia se for seguro e procurar assistência técnica qualificada.
5. É possível **Voltar à etapa anterior**. Se uma resposta anterior for alterada, as etapas seguintes são recalculadas e as respostas que deixaram de valer ficam marcadas como *alteradas* (preservadas no histórico, visíveis em "Ver N alterada(s)").
6. **Salvar e sair** (ou "Salvar e sair para continuar depois") marca a sessão como **interrompida**; ela aparece no Início em "Continuar de onde parei" e pode ser retomada exatamente na etapa em que parou, inclusive offline.
7. Ao final, **O problema foi resolvido?** oferece: **Sim, voltou a funcionar** (\`resolvido\`), **Não, o problema continua** (\`nao_resolvido\`), **Deixar em acompanhamento** (\`em_acompanhamento\`) e **Preciso de ajuda técnica** (\`ajuda_especializada\`), com campo de observações. O resultado vira o status da ocorrência.

Status de uma sessão de diagnóstico: \`em_andamento\`, \`interrompido\`, \`concluido\`, \`encerrado\`.

#### 2.4.4 Regra estratégica do setor

No detalhe do setor, o app separa visualmente:

- **Ocorrência em andamento** (prioritária, com **Retomar diagnóstico** / **Retomar ocorrência** e **Ver registro completo**);
- **Última ocorrência** registrada no setor;
- **Última ocorrência resolvida** (quando diferente da última registrada);
- **Histórico deste setor** (até 10 registros recentes).

#### 2.4.5 "Outro problema (descrever para a IA)"

1. No seletor de problema do setor, escolha **Outro problema (descrever para a IA)**.
2. Descreva o problema com suas palavras (mínimo **5** e máximo **1500** caracteres), por exemplo: *"o som do teclado tá chiando quando ligo no canal 5"*.
3. Toque em **Analisar com IA e buscar procedimentos parecidos**.
4. O resultado mostra:
   - **Procedimentos parecidos no sistema**, com setor e nível de correspondência (**Alta correspondência**, **Média correspondência**, **Relacionado**) e o botão **Iniciar este diagnóstico**;
   - **Sugestão imediata da IA** (quando a IA respondeu) ou **Análise rápida** (fallback), com resumo, passos imediatos e eventual cuidado;
   - **Soluções confirmadas da comunidade parecidas** (até 3 casos da base curada local, também offline);
   - **Registrar ocorrência com esta descrição**, que abre o formulário de nova ocorrência já preenchido.
5. **Online:** a API (\`POST /ai/match-problems\`) envia à IA os problemas do setor selecionado e os melhores de outros setores (até 25 candidatos), junto com o histórico da própria igreja, o histórico anonimizado de outras igrejas (somente ocorrências resolvidas) e até 3 casos curados. Os IDs devolvidos pela IA são validados contra o catálogo real.
6. **Offline, sem igreja ativa ou com IA indisponível:** o app usa a busca local por palavras-chave no catálogo (até 3 procedimentos) e exibe as soluções confirmadas parecidas.

### 2.5 Base de conhecimento (46 soluções confirmadas) e catálogo de equipamentos (45 itens)

#### 2.5.1 Dicas e soluções confirmadas da comunidade

Cada página de setor tem a seção **"Dicas e soluções confirmadas da comunidade"**, com o texto *"Problemas reais relatados por equipes técnicas, todos com solução confirmada. Disponível offline."* e um contador de soluções do setor.

| Setor | Soluções confirmadas |
| --- | --- |
| Sonorização | 8 |
| Transmissão | 8 |
| Projeção | 8 |
| Fotografia | 8 |
| Iluminação | 7 |
| Redes e internet | 7 |
| **Total** | **46** |

- São exibidas as 4 primeiras; o botão **Ver todas as N soluções** expande a lista.
- O campo **Filtrar soluções deste setor** busca por palavras no título, resumo, palavras-chave, equipamentos, passos e dicas (todas as palavras digitadas precisam aparecer).
- Cada cartão abre para mostrar o resumo do problema, a **Solução confirmada** passo a passo, **Dicas e prevenção**, o nível de urgência (**Urgente no culto**, **Atenção**, **Pode aguardar**) e o link **Fonte:** com o nome da fonte verificável (ex.: OBS Forums, Holyrics, ChurchTechToday, Sweetwater, ENTTEC Support, fóruns e comunidades técnicas).
- A base vem embutida no app (disponível offline desde a primeira abertura) e é atualizada pela API (\`GET /knowledge\`) quando há internet; se a tabela do banco ainda não existir ou estiver vazia, a API usa a base embutida.
- Os casos curados também enriquecem os prompts da IA (até 3 casos mais relevantes por consulta).

#### 2.5.2 Catálogo de equipamentos e dispositivos (45 itens)

| Setor | Itens | Exemplos |
| --- | --- | --- |
| Sonorização | 15 | Microfone sem fio, Microfone com fio, Mesa de som, Teclado / Piano digital, Violão, Guitarra / Pedaleira, Contrabaixo, Bateria, Direct Box, Caixa de som / Sistema PA, Retorno / IEM, Amplificador, Interface de áudio, Cabos de áudio, Medusa / Snake |
| Transmissão | 7 | Câmera / Filmadora da live, Placa de captura, Software de transmissão (OBS Studio / vMix), Computador de transmissão, Switcher de vídeo, Áudio da transmissão, Cabos de vídeo |
| Projeção | 6 | Projetor / Datashow, Painel de LED / Telão, TV de retorno, Computador de projeção, Software de projeção (Holyrics / ProPresenter / EasyWorship), Conversor / Divisor / Cabo HDMI |
| Fotografia | 6 | Câmera fotográfica, Lente, Cartão de memória, Bateria / Carregador, Flash / Iluminador, Tripé / Gimbal |
| Iluminação | 6 | Refletor LED, Moving Head, Mesa DMX, Cabo DMX / Splitter, Barra / Fita de LED, Dimmer / Fonte |
| Redes e internet | 5 | Roteador Wi-Fi, Switch de rede, Modem / Link de internet, Cabo de rede (RJ45), Access Point / Repetidor |
| **Total** | **45** | |

**Detecção automática de equipamento:** ao registrar uma ocorrência, o app analisa o título, a descrição e o equipamento digitado e identifica o equipamento pelas palavras-chave do catálogo, preferindo o setor selecionado e escolhendo a palavra-chave mais específica. Se identificar, mostra *"Equipamento identificado pelo seu relato: …"*. Se o equipamento pertencer a outro setor, sugere **Trocar para (setor)**. A escolha manual do usuário sempre prevalece.

### 2.6 Gestão de ocorrências e IA integrada

#### 2.6.1 Registrar uma ocorrência

Em **Registrar ocorrência** (\`/ocorrencias/nova\`):

1. **Setor** — "Onde aconteceu?".
2. **Qual foi o problema?** — título livre obrigatório quando não há procedimento do catálogo (até 160 caracteres).
3. **Equipamento / Dispositivo** — lista do catálogo do setor agrupada por categoria, **Não sei / não informar** ou **Outro equipamento (digitar)**.
4. **Procedimento de diagnóstico relacionado (opcional)** e **Título personalizado (opcional)**.
5. **Descrição livre (opcional)** (até 2000 caracteres).
6. **Assistente IA — Sugestão imediata** (ver 2.6.5).
7. **Status inicial**: **Em andamento**, **Não resolvido**, **Resolvido** ou **Em acompanhamento**.
8. **Data e hora**.
9. **Salvar ocorrência** — "Salvo localmente mesmo sem internet".

É necessário fazer parte de uma igreja com participação aprovada para registrar ocorrências.

#### 2.6.2 Status das ocorrências

| Status (código) | Nome exibido | Observação |
| --- | --- | --- |
| \`em_andamento\` | Em andamento | Status padrão ao criar. Conta como pendente. |
| \`nao_resolvido\` | Não resolvido | Conta como pendente. |
| \`resolvido\` | Resolvido | Bloqueia "Tentar outro procedimento". |
| \`em_acompanhamento\` | Em acompanhamento | Conta como pendente. |
| \`ajuda_especializada\` | Ajuda especializada | Conta como pendente. |
| \`cancelada\` | Cancelada | Definida pelo cancelamento; continua no histórico. |

> Não existe status "aberta": ocorrências novas começam como **Em andamento**.

#### 2.6.3 Detalhe da ocorrência

A tela mostra status, equipamento, situação de sincronização (**Pendente de envio** / **Sincronizado**), **Dados do registro** (problema, setor, equipamento, data, origem), **Descrição** e **Resultado registrado** (com versão aprimorada por IA), **Etapas executadas** do diagnóstico e **Histórico de alterações** (ocorrência registrada, criada a partir de ocorrência anterior, diagnóstico finalizado, ocorrência cancelada, registro atualizado).

Ações disponíveis:

- **Tentar outro procedimento** — inicia um novo diagnóstico na mesma ocorrência, usando o procedimento ligado ao problema dela; se a ocorrência for livre (sem problema do catálogo), leva ao setor para escolher. **Não aparece quando a ocorrência está resolvida**; nesse caso é exibido *"Esta ocorrência já foi resolvida — não é necessário tentar outro método."* O bloqueio também é aplicado no banco local e na API.
- **Usar como ponto de partida** — cria uma nova ocorrência independente pré-preenchida com setor, problema, equipamento e descrição.
- **Editar registro** — altera status (a opção "Cancelada" não aparece na edição, salvo se já estiver cancelada), equipamento, descrição e resumo da solução.
- **Cancelar ocorrência** — pede confirmação e aceita **motivo opcional** (até 500 caracteres). Funciona offline.

#### 2.6.4 Cancelamento

- Podem cancelar: **quem abriu a ocorrência**, o **responsável**, **administradores** e **líderes** do grupo, e o administrador da plataforma.
- Voluntários não podem cancelar ocorrências abertas por outras pessoas; a mensagem exibida é *"Apenas quem abriu a ocorrência ou o responsável pelo grupo pode cancelá-la."*
- Registros antigos sem autor conhecido só podem ser cancelados por responsável/administrador/líder.
- O cancelamento registra data, autor e motivo, gera evento no histórico e é revalidado no servidor (inclusive quando enviado pela sincronização; se recusado, o app restaura a versão do servidor).
- Cancelar uma ocorrência já cancelada não produz efeito adicional.

#### 2.6.5 Assistente de IA — sugestão imediata

No formulário de nova ocorrência, o painel **Assistente IA — Sugestão imediata** permite tocar em **Sugerir solução com IA** (requer internet, igreja ativa e pelo menos 5 caracteres entre título e descrição). A resposta traz causa provável, **O que tentar agora**, cuidados e **Ocorrências parecidas da sua igreja**.

A IA considera:

- até **5** ocorrências parecidas da **própria igreja**;
- até **5** ocorrências parecidas de **outras igrejas**, **anonimizadas** (somente setor, título, relato e solução; e-mails, telefones, IDs e nomes de igrejas/pessoas são removidos);
- até **3** casos da **base curada**.

Se a IA não estiver configurada, atingir limite, demorar ou falhar, o painel mostra o histórico da própria igreja como alternativa.

#### 2.6.6 Reescrita de textos por IA

- Ao **criar** uma ocorrência no servidor, ou ao **editar** a descrição/solução, a IA reescreve automaticamente os textos (quando há chave configurada e pelo menos 8 caracteres em um dos textos), com tempo limite de 7 segundos. Falhas são ignoradas e o salvamento segue normalmente.
- Ao abrir uma ocorrência já sincronizada que ainda não tem versão de IA, o app também solicita a reescrita automaticamente.
- A versão aprimorada é exibida **por padrão**, com o selo **Texto aprimorado por IA**. O botão **Ver texto original** mostra exatamente o que foi escrito; **Ver versão aprimorada** volta à versão da IA.
- Os botões **Melhorar texto com IA** / **Gerar nova versão com IA** permitem gerar manualmente.
- O texto original **nunca é substituído**: a versão da IA fica em campos separados. Se o texto original for alterado, a versão da IA é descartada e gerada novamente.
- A reescrita não altera a versão do registro, evitando conflitos com edições offline pendentes.

#### 2.6.7 Histórico

**Histórico de ocorrências** permite buscar por problema ou equipamento, filtrar por setor e por status, e ordenar por **Mais recentes primeiro** ou **Mais antigas primeiro**. Mostra apenas registros da igreja ativa.

### 2.7 Painel administrativo da plataforma

Disponível em \`/admin\` apenas para usuários com \`is_platform_admin\` (link **Abrir painel administrativo** no Perfil). Permite ver indicadores, igrejas, usuários, ocorrências e logs de auditoria, criar igrejas, setores, problemas e equipamentos, e usar o **editor de procedimentos** com versões, publicação e **validador de grafo** de ramificações. Demais usuários veem **Acesso restrito**.

---

## 3. Regras de Negócio (RNs)

| Código | Regra | Onde é aplicada |
| --- | --- | --- |
| **RN01** | O uso do aplicativo exige conta autenticada; não há modo visitante/acesso simplificado. Rotas internas redirecionam para \`/conta\` e a rota legada \`/acesso-simplificado\` também. | Web (\`App.tsx\`, \`local-db.ts\`) |
| **RN02** | A senha deve ter de **8 a 128 caracteres**. | API/Web (schemas Zod) |
| **RN03** | O indicador de força de senha (Fraca/Média/Forte) é **informativo e não bloqueia** cadastro nem redefinição. | Web (\`password-strength.ts\`) |
| **RN04** | Uma conta só pode entrar depois de **confirmar o e-mail**; login não confirmado retorna \`EMAIL_NOT_VERIFIED\`. | API (\`auth.ts\`) |
| **RN05** | Códigos de e-mail (verificação e recuperação) têm **6 dígitos**, valem **30 minutos**, são de uso único, aceitam no máximo **5 tentativas** e exigem **60 segundos** entre reenvios; um novo código invalida os anteriores. São armazenados como HMAC, nunca em texto puro. | API (\`auth.ts\`) |
| **RN06** | Recadastrar um e-mail com conta ainda não confirmada atualiza os dados e reenvia o código; e-mail já confirmado é recusado (409). | API (\`auth.ts\`) |
| **RN07** | Pedidos de recuperação e reenvio respondem de forma genérica, sem revelar se o e-mail existe. | API (\`auth.ts\`) |
| **RN08** | Redefinir a senha revoga todas as sessões do usuário e confirma o e-mail, se ainda não confirmado. | API (\`auth.ts\`) |
| **RN09** | A sessão permanece no dispositivo até logout explícito ou rejeição explícita do refresh token pelo servidor; falhas de rede/offline não encerram a sessão. Token de acesso: 15 min; refresh token: 30 dias, rotacionado. | Web (\`api.ts\`), API |
| **RN10** | Senhas são armazenadas com **scrypt** e salt aleatório; refresh tokens são armazenados como hash SHA-256. | API (\`security.ts\`) |
| **RN11** | Quem cria uma igreja torna-se **responsável** (\`owner\`). | API (\`churches.ts\`, \`auth.ts\`) |
| **RN12** | Entrar em um grupo existente depende de **solicitação aprovada** por responsável, administrador ou líder; o aprovado entra como **voluntário** (ou tem vínculo anterior reativado). | API (\`churches.ts\`) |
| **RN13** | Não é permitido solicitar entrada em igreja da qual já se é membro, nem manter duas solicitações pendentes para a mesma igreja; o solicitante pode cancelar sua solicitação pendente; solicitação já analisada não pode ser reanalisada. | API (\`churches.ts\`) |
| **RN14** | Cada grupo pode ter no máximo **3 administradores**, contando \`owner\` + \`admin\`. Ao tentar promover o 4º sem confirmação, a API responde 409 \`MAX_ADMINS_REACHED\` com \`canTransfer: true\`, e a interface oferece a transferência. | API, Web (\`ProfilePage.tsx\`) |
| **RN15** | A transferência de posição de administrador é **atômica** (transação): quem transfere vira \`volunteer\` e o membro promovido vira \`admin\` — ou \`owner\`, se quem transferiu era o único \`owner\`. Só um administrador atual do grupo pode transferir a própria posição. | API (\`churches.ts\`) |
| **RN16** | Somente \`owner\` e \`admin\` (ou admin da plataforma) gerenciam administradores; \`owner\`, \`admin\` e \`leader\` aprovam solicitações e editam dados/logo da igreja. | API, Web |
| **RN17** | E-mails dos membros só são exibidos para \`owner\`, \`admin\`, \`leader\` e admin da plataforma. | API (\`churches.ts\`) |
| **RN18** | Todo acesso a dados de igreja no servidor exige vínculo ativo com a igreja (ou admin da plataforma); caso contrário retorna 403 \`FORBIDDEN_CHURCH\`. | API (\`authz.ts\`) |
| **RN19** | Registrar ocorrências exige pertencer a uma igreja com participação aprovada (igreja ativa). | Web (\`repositories.ts\`) |
| **RN20** | Dados locais de ocorrências, diagnósticos e sincronização são isolados por **usuário + igreja ativa**: logout, troca de conta e troca de igreja limpam os dados locais; sem igreja ativa nada é exibido. | Web (\`local-db.ts\`, \`auth-session.ts\`) |
| **RN21** | Uma ocorrência nova começa com status \`em_andamento\`, salvo escolha de outro status inicial (Em andamento, Não resolvido, Resolvido, Em acompanhamento). | Web, API |
| **RN22** | Os status válidos de ocorrência são \`em_andamento\`, \`nao_resolvido\`, \`resolvido\`, \`em_acompanhamento\`, \`ajuda_especializada\` e \`cancelada\`. | Shared (\`constants.ts\`) |
| **RN23** | Ocorrência com status \`resolvido\` **não permite iniciar novo diagnóstico** ("Tentar outro procedimento"): o botão é ocultado, o banco local recusa e a API responde 400 \`OCCURRENCE_ALREADY_RESOLVED\`. | Web, API |
| **RN24** | Podem cancelar uma ocorrência: quem a abriu, \`owner\`, \`admin\`, \`leader\` do grupo e admin da plataforma. A regra vale na interface, no banco local, na API e na sincronização. | Shared, Web, API |
| **RN25** | O cancelamento não apaga a ocorrência: ela permanece no histórico como **Cancelada**, com motivo opcional (até 500 caracteres), data e autor. | Web, API |
| **RN26** | "Tentar outro procedimento" e "Retomar" usam apenas o procedimento ligado ao problema da ocorrência; ocorrências livres nunca recebem automaticamente o primeiro procedimento do setor. | Web |
| **RN27** | A reescrita por IA **nunca substitui** o texto original; a versão aprimorada é guardada em campos separados e exibida por padrão, com **Ver texto original** disponível. | API, Web |
| **RN28** | A reescrita automática ocorre ao criar a ocorrência no servidor e ao alterar descrição/solução, apenas se houver chave de IA e ao menos 8 caracteres de texto; falha ou tempo acima de 7 s é ignorado sem impedir o salvamento. | API (\`ai-auto-rewrite.ts\`) |
| **RN29** | Alterar a descrição ou a solução original descarta a versão aprimorada por IA (fica desatualizada). A reescrita não incrementa a versão do registro. | API, Web |
| **RN30** | Dados de outras igrejas enviados à IA são **anonimizados**: apenas setor, título, relato e solução, com remoção de e-mails, telefones, UUIDs e nomes de igrejas e pessoas. Na correspondência de "Outro problema", só ocorrências resolvidas de outras igrejas são usadas. | API (\`ai.ts\`) |
| **RN31** | Sem internet, sem IA configurada ou com IA indisponível, o sistema usa alternativas locais/históricas (busca por palavras-chave no catálogo, histórico da própria igreja, base curada) e o registro continua possível. | Web, API |
| **RN32** | IDs de problemas devolvidos pela IA são validados contra o catálogo real; IDs inexistentes ou repetidos são descartados e, se nada sobrar, usa-se o resultado por palavras-chave. | API (\`ai.ts\`) |
| **RN33** | A descrição em "Outro problema" deve ter de 5 a 1500 caracteres; sugestões da IA exigem ao menos 5 caracteres entre título e descrição. | Shared |
| **RN34** | Cada usuário pode fazer até **15 solicitações de IA por minuto**; a API geral limita 120 requisições por minuto por padrão, com limites menores nas rotas de autenticação. | API |
| **RN35** | A sincronização é idempotente (chave de idempotência por operação) e detecta conflitos por versão (\`baseVersion\`); conflitos nunca sobrescrevem dados silenciosamente e são resolvidos pelo usuário. | API, Web |
| **RN36** | A sincronização rejeita registros que pertencem a outra igreja ("Registro pertence a outra igreja."). | API (\`sync.ts\`) |
| **RN37** | O pull nunca sobrescreve registros locais com alterações pendentes, em envio ou em conflito. | Web (\`sync.ts\`) |
| **RN38** | Atualizações de catálogo não são aplicadas enquanto um diagnóstico está em andamento; atualizações do app (Service Worker) são aplicadas por confirmação do usuário (\`registerType: 'prompt'\`). | Web |
| **RN39** | Respostas privadas da API nunca são armazenadas no cache do Service Worker (\`NetworkOnly\`). | Web (\`vite.config.ts\`) |
| **RN40** | O keep-alive \`GET/HEAD /ping\` **não consulta o banco**, permitindo que o Neon hiberne e economize horas de computação; \`/health\` consulta o banco. | API (\`app.ts\`) |
| **RN41** | Imagens (foto/logo) devem ser PNG, JPEG ou WebP em data URL de até **250 KB**, ou link HTTPS; no navegador são comprimidas para até 256×256 px (arquivo original até 10 MB). | Shared, Web |
| **RN42** | No detalhe do setor, a ocorrência em andamento (prioritária), a última ocorrência registrada e a última ocorrência resolvida são tratadas como informações distintas. | Web (\`repositories.ts\`) |
| **RN43** | Ao alterar uma resposta anterior do diagnóstico, as respostas posteriores que deixam de valer são marcadas como invalidadas, preservando o histórico. | Shared (\`diagnostic-engine.ts\`) |
| **RN44** | Opções marcadas como parada de segurança interrompem o diagnóstico e exibem a orientação de segurança. | Shared |
| **RN45** | A migração de registros locais antigos sem igreja para uma igreja exige confirmação explícita (\`confirmed: true\`) e vínculo com a igreja de destino. | API (\`auth.ts\`) |
| **RN46** | Identificadores de equipamento desconhecidos nunca impedem a gravação/sincronização da ocorrência; o nome legível é preservado. | API (\`equipment.ts\`) |
| **RN47** | Toda nova alteração no software deve ser registrada neste manual do usuário. | Processo de manutenção |

---

## 4. Requisitos Funcionais (RFs)

### 4.1 Autenticação e Perfil

| Código | Requisito |
| --- | --- |
| **RF01** | Permitir criar conta com nome, e-mail e senha, opcionalmente criando a igreja inicial. |
| **RF02** | Exibir indicador de força de senha em tempo real no cadastro e na redefinição de senha. |
| **RF03** | Enviar código de 6 dígitos e link por e-mail para confirmar o cadastro. |
| **RF04** | Permitir confirmar o e-mail digitando o código ou pelo link recebido. |
| **RF05** | Permitir reenviar o código de confirmação respeitando o intervalo mínimo. |
| **RF06** | Permitir login com e-mail e senha, bloqueando contas não confirmadas e oferecendo atalho para confirmar. |
| **RF07** | Permitir solicitar recuperação de senha e redefinir a senha com código de 6 dígitos. |
| **RF08** | Manter a sessão no dispositivo e renovar tokens automaticamente até logout explícito. |
| **RF09** | Permitir logout, revogando o refresh token e limpando os dados locais da conta. |
| **RF10** | Permitir consultar e atualizar nome e foto de perfil, inclusive remover a foto. |
| **RF11** | Permitir preferências de interface: avisos durante o culto e animações reduzidas. |

### 4.2 Multi-Igrejas e Governança

| Código | Requisito |
| --- | --- |
| **RF12** | Permitir criar igreja com nome, cidade, UF e logo. |
| **RF13** | Listar as igrejas às quais o usuário pertence e permitir escolher a igreja ativa. |
| **RF14** | Permitir pesquisar igrejas por nome ou cidade, mostrando a relação do usuário com cada uma. |
| **RF15** | Permitir solicitar entrada em uma igreja, acompanhar e cancelar a própria solicitação. |
| **RF16** | Permitir que responsável, administradores e líderes listem, aprovem e recusem solicitações de entrada. |
| **RF17** | Avisar no Início e no Perfil sobre solicitações de entrada pendentes. |
| **RF18** | Permitir trocar de igreja ativa. |
| **RF19** | Permitir editar dados e logo da igreja (responsável, administrador, líder). |
| **RF20** | Listar membros do grupo com papel e contagem de administradores ("X de 3 admins"). |
| **RF21** | Permitir promover membro a administrador, respeitando o limite de 3. |
| **RF22** | Oferecer transferência da própria posição de administrador quando o limite de 3 for atingido. |
| **RF23** | Permitir (via API) associar usuário existente por e-mail e alterar papel/atividade de membro (owner/admin). |
| **RF24** | Permitir migrar registros locais antigos sem igreja para uma igreja autorizada, com confirmação explícita. |

### 4.3 Setores, Equipamentos e Base Curada

| Código | Requisito |
| --- | --- |
| **RF25** | Listar os 6 setores com busca e filtro por categoria. |
| **RF26** | Exibir no setor os equipamentos comuns, problemas frequentes com busca e histórico do setor. |
| **RF27** | Exibir separadamente ocorrência em andamento, última ocorrência e última resolvida do setor. |
| **RF28** | Disponibilizar catálogo de 45 equipamentos/dispositivos por setor, offline. |
| **RF29** | Detectar automaticamente o equipamento citado no relato e sugerir troca de setor quando aplicável. |
| **RF30** | Permitir escolher equipamento do catálogo, informar "Outro equipamento" ou não informar. |
| **RF31** | Exibir a seção "Dicas e soluções confirmadas da comunidade" por setor, com as 46 soluções. |
| **RF32** | Permitir filtrar as soluções confirmadas do setor e expandir/recolher a lista. |
| **RF33** | Exibir em cada solução: resumo, passos, dicas, urgência e link da fonte. |
| **RF34** | Atualizar catálogo, equipamentos e base curada a partir da API quando online, mantendo a versão local em caso de falha. |

### 4.4 Diagnóstico Guiado e IA

| Código | Requisito |
| --- | --- |
| **RF35** | Iniciar diagnóstico guiado a partir de um problema do setor, criando a ocorrência associada. |
| **RF36** | Conduzir o diagnóstico por etapas com perguntas, orientações, dicas e avisos de segurança. |
| **RF37** | Interromper o diagnóstico em opções de parada de segurança. |
| **RF38** | Permitir voltar à etapa anterior e recalcular o fluxo ao alterar respostas, preservando respostas substituídas. |
| **RF39** | Permitir salvar e sair, mantendo o diagnóstico interrompido para retomada posterior. |
| **RF40** | Registrar o resultado do diagnóstico (resolvido, não resolvido, em acompanhamento, ajuda especializada) com observações. |
| **RF41** | Oferecer "Outro problema (descrever para a IA)" no seletor de problemas do setor. |
| **RF42** | Encontrar procedimentos parecidos para a descrição livre, com nível de correspondência e opção de iniciar o diagnóstico. |
| **RF43** | Exibir sugestão imediata/análise rápida e soluções confirmadas parecidas no resultado de "Outro problema". |
| **RF44** | Permitir registrar ocorrência com a descrição usada em "Outro problema". |
| **RF45** | Oferecer "Sugerir solução com IA" no registro de ocorrência, com base no histórico próprio, histórico anonimizado de outras igrejas e base curada. |
| **RF46** | Informar se a integração com IA está configurada (\`GET /ai/status\`). |

### 4.5 Ocorrências e Histórico

| Código | Requisito |
| --- | --- |
| **RF47** | Registrar ocorrência com setor, problema, equipamento, descrição, status inicial e data/hora, inclusive offline. |
| **RF48** | Criar ocorrência a partir de outra ("Usar como ponto de partida"). |
| **RF49** | Exibir detalhes da ocorrência, etapas executadas e histórico de alterações. |
| **RF50** | Editar status, equipamento, descrição e resumo da solução. |
| **RF51** | Permitir "Tentar outro procedimento" em ocorrências não resolvidas e ocultá-lo quando resolvidas. |
| **RF52** | Permitir cancelar ocorrência (autor ou responsável/admin/líder), com motivo opcional, inclusive offline. |
| **RF53** | Reescrever automaticamente por IA descrição e solução, preservando o original. |
| **RF54** | Alternar entre versão aprimorada e texto original ("Ver texto original" / "Ver versão aprimorada") e gerar nova versão manualmente. |
| **RF55** | Listar o histórico com busca, filtro por setor e status e ordenação por data. |

### 4.6 Offline-First e Sincronização

| Código | Requisito |
| --- | --- |
| **RF56** | Funcionar como PWA instalável e abrir offline após o primeiro acesso. |
| **RF57** | Armazenar catálogo, equipamentos, base curada, ocorrências e diagnósticos no IndexedDB. |
| **RF58** | Enfileirar criações/alterações offline para sincronização posterior. |
| **RF59** | Sincronizar automaticamente ao abrir online, ao reconectar e após alterações, e manualmente pelo Perfil. |
| **RF60** | Exibir indicador de conexão/sincronização e contagem de pendências. |
| **RF61** | Detectar conflitos de sincronização e permitir "Manter minha versão" ou "Aceitar da nuvem". |
| **RF62** | Isolar dados locais por usuário e igreja ativa. |
| **RF63** | Informar o estado do armazenamento offline no Perfil e solicitar armazenamento persistente. |
| **RF64** | Avisar quando houver nova versão do aplicativo disponível, sem interromper o uso. |

### 4.7 Administração da Plataforma

| Código | Requisito |
| --- | --- |
| **RF65** | Disponibilizar painel administrativo restrito ao administrador da plataforma com indicadores, igrejas, usuários, ocorrências e auditoria. |
| **RF66** | Permitir ao administrador da plataforma criar setores, problemas, equipamentos e procedimentos, versionar e publicar procedimentos com validação do grafo. |
| **RF67** | Expor keep-alive leve (\`/ping\`) e verificação de saúde (\`/health\`). |

---

## 5. Requisitos Não Funcionais (RNFs)

| Código | Categoria | Requisito / critério verificado |
| --- | --- | --- |
| **RNF01** | Usabilidade / Mobile-first | Interface em português, pensada primeiro para celular (barra inferior com 4 itens, botões grandes de 44–52 px), adaptando-se a telas maiores; diagnóstico em tela cheia sem navegação inferior. |
| **RNF02** | Usabilidade | Linguagem simples para voluntários, dicas rápidas, indicadores visuais de status e feedback de ações (mensagens de sucesso/erro). |
| **RNF03** | Acessibilidade | Controles com rótulos acessíveis (\`aria-label\`, \`aria-expanded\`, \`role="switch"\`), opção de animações reduzidas. |
| **RNF04** | Disponibilidade offline / PWA | Manifest com \`display: standalone\`, Service Worker Workbox com pré-cache dos arquivos do app e \`navigateFallback\` para \`/index.html\`; catálogo, 45 equipamentos e 46 soluções disponíveis offline desde a primeira abertura. |
| **RNF05** | Inicialização resiliente | A abertura do app não fica presa esperando rede ou armazenamento: o bootstrap local tem limite de 4 s e a interface é liberada. |
| **RNF06** | Segurança | Senhas com scrypt; JWT de acesso (15 min) + refresh token opaco (30 dias) rotacionado e armazenado como hash; códigos de e-mail com HMAC. |
| **RNF07** | Segurança | Cabeçalhos de segurança via Helmet, CORS restrito às origens configuradas, limite de corpo de 2 MB, rate limiting global e por rota. |
| **RNF08** | Segurança | Em produção, \`DATABASE_URL\` é obrigatória, PGlite é proibido e \`JWT_SECRET\` precisa ter ao menos 32 caracteres e não ser o valor de desenvolvimento. |
| **RNF09** | Privacidade | Isolamento multi-igreja no servidor e no dispositivo; dados de outras igrejas anonimizados antes de irem à IA; respostas privadas da API fora do cache do Service Worker; chaves de IA e e-mail ficam apenas no servidor. |
| **RNF10** | Desempenho | Sincronização incremental por cursor, envio em lotes, sem polling contínuo nem sincronização em segundo plano. |
| **RNF11** | Desempenho / Custo | Keep-alive \`/ping\` sem consulta ao banco, chamado a cada 10 minutos pelo GitHub Actions, evitando consumo das horas gratuitas do Neon. |
| **RNF12** | Confiabilidade | Fila de sincronização persistente com idempotência, backoff exponencial (até 5 min) e até 6 tentativas; conflitos preservados para decisão do usuário. |
| **RNF13** | Tolerância a falhas da IA | Timeout de 20 s nas chamadas de IA (7 s na reescrita automática); fallback para histórico/catálogo/base curada; falha da reescrita automática nunca impede salvar. |
| **RNF14** | Portabilidade / Compatibilidade | PWA executável em navegadores modernos de Android, iOS e desktop; build com alvo ES2022; API Node.js ≥ 20. |
| **RNF15** | Testabilidade | **74 testes automatizados** com Vitest: 13 no pacote compartilhado (motor de diagnóstico 6, base curada 4, força de senha 3), 38 na API e 23 no app web (offline e2e 12, equipamentos/cancelamento 7, base curada 4). |
| **RNF16** | Manutenibilidade | Monorepo TypeScript com npm workspaces (\`apps/api\`, \`apps/web\`, \`packages/shared\`, \`packages/config\`), schemas Zod compartilhados, migrações SQL versionadas, ADRs e documentação em \`docs/\`. |
| **RNF17** | Auditabilidade | Registro de auditoria (\`audit_logs\`) para cadastro, verificação, redefinição, criação de igreja, membros, promoções/transferências, solicitações e migração; histórico de eventos por ocorrência. |
| **RNF18** | Integridade de dados | Controle de versão por registro (\`version\`) e sequência do servidor (\`serverSeq\`) para sincronização e detecção de conflitos; exclusões lógicas (\`deletedAt\`). |
| **RNF19** | Manutenção da documentação | O manual do usuário deve ser atualizado a cada nova alteração do software. |

---

## 6. Referência Técnica

### 6.1 Rotas da API

| Método | Rota | Descrição | Autenticação |
| --- | --- | --- | --- |
| GET | \`/health\` | Saúde da API e conexão com o banco | Pública |
| GET/HEAD | \`/ping\` | Keep-alive leve, sem consultar o banco | Pública |
| POST | \`/auth/register\` | Criar conta (pendente de verificação) | Pública |
| POST | \`/auth/login\` | Entrar | Pública |
| POST | \`/auth/refresh\` | Renovar tokens (rotação) | Refresh token |
| POST | \`/auth/logout\` | Revogar refresh token | Refresh token |
| POST | \`/auth/verify-email\` | Confirmar e-mail com código | Pública |
| POST | \`/auth/resend-verification\` | Reenviar código de confirmação | Pública |
| POST | \`/auth/forgot-password\` | Solicitar código de recuperação | Pública |
| POST | \`/auth/reset-password\` | Redefinir senha com código | Pública |
| POST | \`/auth/migrate-local\` | Migrar registros locais antigos para uma igreja | Login |
| GET | \`/users/me\` | Dados do usuário e suas igrejas | Login |
| PATCH | \`/users/me\` | Atualizar nome/foto | Login |
| PATCH | \`/users/me/avatar\` | Atualizar/remover foto | Login |
| GET | \`/users/me/join-requests\` | Solicitações de entrada enviadas pelo usuário | Login |
| GET | \`/churches\` | Igrejas do usuário | Login |
| GET | \`/churches/search\` | Pesquisar igrejas (até 30) | Login |
| POST | \`/churches\` | Criar igreja (vira owner) | Login |
| GET | \`/churches/:id\` | Detalhes da igreja | Membro |
| PATCH | \`/churches/:id\` | Atualizar dados/logo | owner/admin/leader |
| GET | \`/churches/:id/members\` | Membros e contagem de admins | Membro |
| POST | \`/churches/:id/members\` | Associar usuário por e-mail | owner/admin |
| PATCH | \`/churches/:id/members/:memberId\` | Alterar papel/atividade | owner/admin |
| POST | \`/churches/:churchId/members/:userId/promote-admin\` | Promover a admin (máx. 3, com transferência) | owner/admin |
| POST | \`/churches/:churchId/join-requests\` | Solicitar entrada | Login |
| DELETE | \`/churches/:churchId/join-requests/me\` | Cancelar própria solicitação pendente | Login |
| GET | \`/churches/:churchId/join-requests\` | Listar solicitações | owner/admin/leader |
| POST | \`/churches/:churchId/join-requests/:requestId/approve\` | Aprovar solicitação | owner/admin/leader |
| POST | \`/churches/:churchId/join-requests/:requestId/reject\` | Recusar solicitação | owner/admin/leader |
| GET | \`/sectors\`, \`/sectors/:id\`, \`/sectors/:id/problems\` | Setores e problemas | Pública |
| GET | \`/problems\` | Problemas do catálogo | Pública |
| GET | \`/equipment\` | Equipamentos comuns + catálogo | Pública |
| GET | \`/equipment-catalog\` | Catálogo de 45 equipamentos | Pública |
| GET | \`/knowledge\` | Base curada (filtro \`sector\`, busca \`q\`) | Pública |
| GET | \`/procedures\`, \`/procedures/:id\`, \`/procedures/updates\` | Procedimentos e atualizações incrementais | Pública |
| GET | \`/occurrences\` | Listar ocorrências da igreja (filtros) | Membro |
| POST | \`/occurrences\` | Criar ocorrência (+ reescrita automática) | Membro |
| GET | \`/occurrences/:id\` | Detalhe, sessões, respostas e eventos | Membro |
| PATCH | \`/occurrences/:id\` | Atualizar (conflito por versão) | Membro |
| POST | \`/occurrences/:id/cancel\` | Cancelar ocorrência | Autor ou owner/admin/leader |
| POST | \`/occurrences/:id/rewrite\` | Gerar versão aprimorada por IA | Membro |
| POST | \`/diagnostic-sessions\` | Iniciar sessão (bloqueia ocorrência resolvida) | Membro |
| GET/PATCH | \`/diagnostic-sessions/:id\` | Consultar/atualizar sessão | Membro |
| POST | \`/sync/push\` | Enviar lote (1 a 100 operações) | Membro |
| GET | \`/sync/pull\` | Baixar alterações incrementais | Membro |
| GET | \`/ai/status\` | IA configurada? | Login |
| POST | \`/ai/suggest\` | Sugestão imediata com IA | Membro |
| POST | \`/ai/match-problems\` | "Outro problema": procedimentos parecidos + passos | Membro |
| GET/POST/PATCH | \`/admin/*\` | Estatísticas, igrejas, usuários, ocorrências, setores, problemas, equipamentos, procedimentos, versões, publicação, auditoria | Admin da plataforma |

### 6.2 Modelo de dados

**Servidor (PostgreSQL):** \`users\`, \`refresh_tokens\`, \`password_reset_tokens\`, \`auth_email_tokens\`, \`churches\`, \`church_memberships\`, \`church_join_requests\`, \`sectors\`, \`equipment\`, \`problems\`, \`procedures\`, \`procedure_versions\`, \`procedure_steps\`, \`procedure_options\`, \`occurrences\`, \`diagnostic_sessions\`, \`diagnostic_answers\`, \`occurrence_events\`, \`sync_operations\`, \`audit_logs\`, \`equipment_catalog\`, \`curated_knowledge_cases\`.

**Dispositivo (IndexedDB \`sos_igreja_db\`):** \`profile\`, \`sectors\`, \`equipment\`, \`equipmentCatalog\`, \`curatedKnowledge\`, \`problems\`, \`procedures\`, \`occurrences\`, \`diagnosticSessions\`, \`diagnosticAnswers\`, \`occurrenceEvents\`, \`syncQueue\`, \`syncConflicts\`, \`meta\`.

### 6.3 Limites e parâmetros

| Parâmetro | Valor |
| --- | --- |
| Senha | 8 a 128 caracteres |
| Código de e-mail | 6 dígitos, 30 minutos, 5 tentativas, 60 s entre reenvios |
| Token de acesso / refresh token | 15 minutos / 30 dias |
| Administradores por grupo | máximo 3 (\`owner\` + \`admin\`) |
| Busca de igrejas | até 30 resultados; termo até 100 caracteres |
| Mensagem de solicitação de entrada | até 300 caracteres |
| Descrição da ocorrência | até 2000 caracteres |
| Título livre do problema / nome do equipamento | até 160 caracteres |
| Resumo da solução | até 1000 caracteres |
| Motivo do cancelamento | até 500 caracteres |
| "Outro problema" | 5 a 1500 caracteres |
| Imagem | até 250 KB (data URL até 350.000 caracteres) ou HTTPS; compressão 256×256 px; original até 10 MB |
| Sync push | 1 a 100 operações por lote (app envia lotes de 25) |
| Sync pull | limite padrão 100, máximo 200 |
| Tentativas automáticas de sincronização | até 6, backoff até 5 minutos |
| IA | 15 solicitações por usuário por minuto; timeout 20 s (7 s na reescrita automática); modelo padrão \`gemini-3.5-flash-lite\` |
| Rate limit geral | 120 requisições por minuto (padrão) |
| Keep-alive | a cada 10 minutos (GitHub Actions) |

### 6.4 Observações de comportamento verificadas no código

Estas observações registram com precisão o comportamento atual e evitam interpretações além do que está implementado:

1. **Limite de 3 administradores:** é aplicado na rota de promoção \`POST /churches/:churchId/members/:userId/promote-admin\`, que é a usada pela interface. As rotas administrativas mais antigas \`POST /churches/:id/members\` e \`PATCH /churches/:id/members/:memberId\` aceitam definir papéis e não fazem essa verificação; elas não são usadas pela interface atual.
2. **Trava de ocorrência resolvida:** é aplicada no banco local do app (inclusive offline), na interface e na rota \`POST /diagnostic-sessions\`. O envio de sessões pela sincronização (\`POST /sync/push\`) não repete essa verificação.
3. **"Tentar outro procedimento" em ocorrência cancelada:** a ocultação do botão vale apenas para o status \`resolvido\`; uma ocorrência cancelada ainda exibe o botão.
4. **Papel \`leader\`:** existe no sistema e tem permissões próprias, mas a interface atual só oferece a promoção a administrador; a atribuição de líder é feita pelas rotas de membros da API.
5. **README atual do repositório:** ainda menciona "acesso simplificado" e ausência de IA, informações anteriores às mudanças atuais; este manual reflete o código do commit \`c4264e0\`.

---

## 7. Glossário

| Termo | Significado |
| --- | --- |
| **Ocorrência** | Registro de um problema técnico em um setor da igreja, com status, descrição, equipamento e solução. |
| **Diagnóstico guiado** | Sequência de perguntas e verificações que leva o voluntário à causa provável e à solução. |
| **Sessão de diagnóstico** | Uma execução de um procedimento guiado vinculada a uma ocorrência. |
| **Grupo / Igreja** | Espaço de uma igreja na plataforma, com membros, papéis e ocorrências próprias. |
| **PWA** | Progressive Web App: aplicativo web instalável que funciona offline. |
| **IndexedDB** | Banco de dados local do navegador usado para guardar dados offline. |
| **Sincronização** | Processo de enviar alterações locais ao servidor e baixar alterações da igreja. |
| **Conflito** | Situação em que o mesmo registro foi alterado em dispositivos diferentes antes da sincronização. |
| **Base curada** | Conjunto de 46 soluções confirmadas da comunidade, com fonte verificável. |
| **Keep-alive** | Chamada periódica que mantém a API acordada na hospedagem gratuita. |

---

## 8. Registro de Alterações do Manual (Changelog)

> Atualize esta tabela a cada nova entrega: data, commit, resumo da alteração e seções do manual afetadas.

| Data | Versão do manual | Commit | Alteração | Seções afetadas |
| --- | --- | --- | --- | --- |
| 23/12/2026 | — | \`9bc82b7\` | MVP inicial: PWA offline-first, API, motor de diagnóstico, Neon. | Base do produto |
| 24/12/2026 | — | \`3ba8277\` | Fallback da API em rede local e \`/api\` como NetworkOnly no PWA. | 2.3, RNF04 |
| 24/12/2026 | — | \`95862b8\` | Fotos de perfil, logos de igreja, busca de igrejas e aprovação de entrada. | 2.1.7, 2.2 |
| 24/12/2026 | — | \`492d5f9\` | Migrações compiladas em produção. | 1.4 |
| 24/12/2026 | — | \`c0e026e\` | Correção de travamento offline do PWA, login obrigatório e sessão persistente. | 2.1.1, 2.1.6 |
| 24/12/2026 | — | \`22f5cf5\` | Verificação de e-mail no cadastro e recuperação de senha por código. | 2.1.3, 2.1.5 |
| 24/12/2026 | — | \`89fb991\` | Isolamento do histórico local por igreja ativa e usuário. | 2.3.4 |
| 24/12/2026 | — | \`7c74712\` | Sugestões de solução com Gemini e reescrita de textos com alternância para o original. | 2.6.5, 2.6.6 |
| 24/12/2026 | — | \`b630a1f\` | Rota \`/ping\` de keep-alive e agendador no GitHub Actions. | RN40, RNF11 |
| 24/12/2026 | — | \`f4be5c7\` | Catálogo de equipamentos, correção de identificação de microfone e cancelamento de ocorrências. | 2.5.2, 2.6.4 |
| 26/12/2026 | — | \`08f4a0f\` | Trava de diagnóstico em ocorrência resolvida, reescrita automática por IA, "Outro problema" com IA, força de senha e limite/transferência de 3 admins. | 2.1.2, 2.2.5, 2.4.5, 2.6.3, 2.6.6 |
| 26/12/2026 | **1.0** | \`c4264e0\` | Base de conhecimento curada com 46 soluções confirmadas (offline, API e prompts da IA). **Criação deste manual** com baseline completo: visão geral, público-alvo, guia de uso, 47 RNs, 67 RFs e 19 RNFs. | Todas |
| 26/12/2026 | **1.1** | *(neste commit)* | Redesign visual completo **Editorial Tech Support** (Google Stitch) em todo o app: paleta `#FAF8FD`/`#001840`, fontes Red Hat Display + Commissioner + Red Hat Mono, sidebar desktop e barra inferior mobile, hero com gradiente animado, roleta vertical de setores no mobile, layouts em 2 colunas no desktop (Início, Histórico e Perfil) e harmonização de todas as telas secundárias preservando 100% das funcionalidades. | 2.1, 2.4.1, 5, 8 |
| 26/12/2026 | **1.1** | *(neste commit)* | Ajuste de respiro visual da tela Início no mobile, alinhado ao mockup do Stitch: mais espaço vazio acima e abaixo do card principal, card mais enxuto, lista compacta de problemas recentes em um único cartão e bloco “Continuar de onde parei” compacto. | 2.1, 8 |
| | | | *(próxima alteração — preencher)* | |

---

*SOS Igreja — Manual do Usuário e Especificação Funcional/Técnica. Documento mantido junto com o código; toda nova alteração do software deve ser incluída aqui.*
