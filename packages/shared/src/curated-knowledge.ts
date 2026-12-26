import { z } from 'zod';

/**
 * Base de conhecimento curada do SOS Igreja (upgrade #1).
 * 46 problemas técnicos reais relatados em fóruns, artigos e comunidades (PT-BR e inglês),
 * todos com solução confirmada e fonte verificável. Disponível offline desde a primeira abertura.
 */

export type CuratedKnowledgeSectorSlug =
  | 'sonorizacao'
  | 'transmissao'
  | 'projecao'
  | 'fotografia'
  | 'iluminacao'
  | 'redes-e-internet';

export type CuratedKnowledgeSeverity = 'alta' | 'media' | 'baixa';

export interface CuratedKnowledgeCase {
  /** ID determinístico (igual no banco e no IndexedDB). */
  id: string;
  slug: string;
  sectorSlug: CuratedKnowledgeSectorSlug;
  title: string;
  /** Resumo do problema / sintomas relatados. */
  problemSummary: string;
  /** Solução confirmada, passo a passo. */
  steps: string[];
  /** Dicas rápidas / prevenção. */
  tips: string[];
  equipmentKeywords: string[];
  /** Palavras-chave separadas por vírgula (minúsculas, sem acento). */
  keywords: string;
  severity: CuratedKnowledgeSeverity;
  sourceName: string;
  sourceUrl: string;
  sortOrder: number;
}

export const curatedKnowledgeCaseSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  sectorSlug: z.enum(['sonorizacao', 'transmissao', 'projecao', 'fotografia', 'iluminacao', 'redes-e-internet']),
  title: z.string().min(1),
  problemSummary: z.string().min(1),
  steps: z.array(z.string().min(1)).min(1),
  tips: z.array(z.string()),
  equipmentKeywords: z.array(z.string()),
  keywords: z.string(),
  severity: z.enum(['alta', 'media', 'baixa']),
  sourceName: z.string().min(1),
  sourceUrl: z.string().url().startsWith('https://'),
  sortOrder: z.number().int(),
});

export const curatedKnowledgeQuerySchema = z.object({
  sector: z.string().trim().max(120).optional(),
  q: z.string().trim().max(300).optional(),
});

export const CURATED_WEB_KNOWLEDGE: CuratedKnowledgeCase[] = [
  {
    id: '70000000-0000-4000-8000-000000000001',
    slug: "microfone-sem-fio-falhando-antenas-receptor",
    sectorSlug: "sonorizacao",
    title: "Microfone sem fio falhando ou cortando em alguns pontos do palco",
    problemSummary: "O microfone sem fio do pastor ou dos cantores corta o áudio, chia ou some em pontos específicos do altar e volta sozinho.",
    steps: [
      "Verifique as antenas do receptor: tire-as de baixo da mesa ou de trás de outros equipamentos e deixe-as à vista.",
      "Não deixe as duas antenas em pé na vertical; incline-as em ângulos diferentes (em V), pois assim captam o sinal em mais de um plano.",
      "Se possível, leve o receptor para perto do palco (por exemplo, num rack na lateral do altar), reduzindo a distância até os microfones.",
      "Garanta linha de visada entre as antenas e onde o pastor anda; mesas, paredes de equipamentos e cases bloqueiam o sinal.",
      "Faça a busca automática de frequência (scan) com todos os equipamentos sem fio e o ambiente ligados como no culto, e sincronize cada microfone.",
      "Se nada resolver, avalie antenas externas tipo pá (paddle) com distribuidor de antenas.",
    ],
    tips: [
      "Troque as pilhas antes do culto; pilha fraca também causa cortes.",
      "Antenas ativas precisam de alimentação pelo cabo coaxial; confira se o receptor ou distribuidor fornece essa energia.",
    ],
    equipmentKeywords: ["microfone sem fio", "receptor", "antena", "bodypack"],
    keywords: "microfone sem fio,falhando,cortando,dropout,antena,receptor,linha de visada,uhf,interferencia",
    severity: "alta",
    sourceName: "Church Training Academy - How to Fix Wireless Mic Dropouts at Church: 5 Fixes from Free to Last Resort",
    sourceUrl: "https://www.churchtrainingacademy.com/worship-tech-fix-wireless-mic-drop-outs/",
    sortOrder: 1,
  },
  {
    id: '70000000-0000-4000-8000-000000000002',
    slug: "microfone-sem-fio-interferencia-trocar-frequencia",
    sectorSlug: "sonorizacao",
    title: "Microfone sem fio da igreja para de funcionar do nada (interferência de frequência)",
    problemSummary: "O receptor continua recebendo o sinal, mas o áudio some de repente e volta depois; pode ser interferência de outro transmissor ou igreja vizinha na mesma frequência.",
    steps: [
      "Confira se o problema acontece nos dois microfones ao mesmo tempo; isso indica causa externa comum, como interferência.",
      "Verifique se há outra igreja, evento ou transmissor próximo usando a mesma frequência.",
      "Se o sistema permitir, troque a frequência/canal dos microfones e teste durante um culto inteiro.",
      "Teste o conjunto em outro local; se lá funcionar, a causa está no ambiente da igreja.",
      "Confira também o compartimento de pilhas: molas frouxas fazem a pilha perder contato quando a pessoa se mexe.",
      "Se o microfone for de frequência fixa e a interferência continuar, use um microfone com fio como alternativa.",
    ],
    tips: [
      "Prefira sistemas sem fio multicanal, que permitem mudar de frequência quando aparece interferência.",
    ],
    equipmentKeywords: ["microfone sem fio", "receptor", "transmissor"],
    keywords: "microfone sem fio,interferencia,frequencia,canal,igreja vizinha,radio,chiado,karsect,uhf",
    severity: "alta",
    sourceName: "Som ao Vivo - Microfone sem fio dando problema (resolvido trocando a frequência)",
    sourceUrl: "https://somaovivo.org/forum/threads/microfone-sem-fio-dando-problema.8484/",
    sortOrder: 2,
  },
  {
    id: '70000000-0000-4000-8000-000000000003',
    slug: "microfone-sem-fio-dropouts-chiado-antena-telhado",
    sectorSlug: "sonorizacao",
    title: "Microfones sem fio com cortes e chiado aleatório por causa do telhado metálico",
    problemSummary: "Um ou mais microfones sem fio cortam e apresentam chiado sem motivo aparente, mesmo com sistema true diversity e linha de visada.",
    steps: [
      "Observe se o chiado vem e vai sem relação com o uso; pode ser interferência externa de frequências comerciais da região.",
      "Recalibre os receptores para blocos de frequência livres dessa interferência.",
      "Verifique se o rack de receptores está perto de um telhado ou estrutura metálica, que pode confundir o sistema de diversidade.",
      "Instale um distribuidor de antenas e troque as antenas traseiras por antenas tipo pá (paddle) direcionadas ao palco.",
      "Teste todos os microfones andando pelo altar e pela plateia.",
    ],
    tips: [
      "Estruturas metálicas próximas das antenas atrapalham a recepção mesmo quando há linha de visada.",
    ],
    equipmentKeywords: ["microfone sem fio", "antena", "distribuidor de antenas", "receptor"],
    keywords: "microfone sem fio,chiado,sizzle,dropout,telhado metalico,diversidade,antena paddle,distribuidor de antenas",
    severity: "media",
    sourceName: "Sanctuary Audio/Video - Solved! Wireless microphones drop out and sizzle randomly",
    sourceUrl: "https://sanctuaryaudiovideo.com/wireless-microphones-drop-out-and-sizzle/",
    sortOrder: 3,
  },
  {
    id: '70000000-0000-4000-8000-000000000004',
    slug: "teclado-violao-zumbido-ground-loop-di",
    sectorSlug: "sonorizacao",
    title: "Zumbido (hum) no teclado, violão ou notebook ligado na mesa",
    problemSummary: "Ruído grave contínuo (60 Hz no Brasil) vindo de teclado, violão, contrabaixo ou notebook conectado à mesa de som, geralmente por loop de terra.",
    steps: [
      "Descubra qual equipamento gera o zumbido desligando os canais um por um.",
      "Ligue o instrumento à mesa através de um Direct Box (DI) e acione a chave Ground Lift (GND/LIFT).",
      "Se o DI não tiver Ground Lift, use um transformador isolador 1:1 na linha.",
      "Ligue os equipamentos de áudio na mesma tomada/régua ou no mesmo circuito, evitando fases diferentes.",
      "Verifique se o aterramento da igreja está correto e não foi ligado ao neutro de forma improvisada.",
      "Mantenha cabos de áudio longe de cabos de energia e de dimmers de iluminação.",
    ],
    tips: [
      "Nunca remova o pino de terra da tomada para tirar o zumbido; isso é perigoso.",
      "No Brasil o zumbido de rede é em 60 Hz.",
    ],
    equipmentKeywords: ["teclado", "violao", "direct box", "mesa de som", "notebook"],
    keywords: "zumbido,hum,60hz,ground loop,loop de terra,aterramento,teclado,violao,direct box,di,ground lift",
    severity: "media",
    sourceName: "ChurchTechToday - How To Stop Buzz And Hum In Church Sound",
    sourceUrl: "https://churchtechtoday.com/how-to-stop-buzz-and-hum-in-church-sound/",
    sortOrder: 4,
  },
  {
    id: '70000000-0000-4000-8000-000000000005',
    slug: "zumbido-notebook-placa-audio-aterramento-cabine",
    sectorSlug: "sonorizacao",
    title: "Zumbido e estalos quando o notebook ou a placa de áudio do tecladista é ligado",
    problemSummary: "Ao ligar a placa de áudio/notebook do tecladista na mesa, aparecem zumbido e estalos nos fones de retorno; o ruído some quando o notebook fica só na bateria.",
    steps: [
      "Teste o notebook só na bateria: se o zumbido sumir, a causa é o terra da fonte/tomada (loop de terra).",
      "Confira a chave seletora de tensão (127 V/220 V) dos equipamentos do rack, como o amplificador de fones.",
      "Verifique cabos e conexões e teste com e sem Direct Box.",
      "Confira o aterramento da instalação elétrica da igreja.",
      "Se o aterramento existente não resolver, providencie com um eletricista um aterramento adequado e independente para a cabine de som.",
    ],
    tips: [
      "No caso relatado no fórum, um aterramento independente na cabine eliminou o zumbido.",
    ],
    equipmentKeywords: ["notebook", "placa de audio", "teclado", "amplificador de fones", "powerplay"],
    keywords: "zumbido,estalos,notebook,placa de audio,aterramento,loop de terra,retorno,fone,powerplay,tensao",
    severity: "media",
    sourceName: "Som ao Vivo - Zumbido no Powerplay por conta da placa M-AUDIO (resolvido)",
    sourceUrl: "https://somaovivo.org/forum/threads/zumbido-no-powerplay-por-conta-da-placa-m-audio.1393/",
    sortOrder: 5,
  },
  {
    id: '70000000-0000-4000-8000-000000000006',
    slug: "microfonia-feedback-pulpito-retorno",
    sectorSlug: "sonorizacao",
    title: "Microfonia (apito) no microfone do púlpito ou nos retornos de palco",
    problemSummary: "Apito agudo que aparece quando o microfone capta o som das caixas de PA ou dos retornos e o sistema realimenta o sinal.",
    steps: [
      "Na hora do apito, abaixe o fader do canal que está microfonando ou o volume geral, sem mexer primeiro no ganho.",
      "Identifique o microfone culpado: geralmente o mais perto de uma caixa ou o mais aberto.",
      "Reposicione: microfone nunca deve ficar na frente das caixas; caixas de PA devem ficar à frente e apontadas para a congregação.",
      "Coloque o retorno de chão na zona de rejeição do microfone (atrás dele, no caso de cardioide).",
      "Aproxime o microfone da boca; lapelas devem ficar altas no peito, a uns 15-20 cm da boca.",
      "Se ainda apitar, use o EQ: corte cerca de -6 dB e varra a frequência média até achar a que está apitando, depois volte para uns -3 dB se possível.",
      "Reduza o ganho de entrada excessivo e compense no fader.",
    ],
    tips: [
      "Oriente cantores a não segurar o microfone cobrindo a grade (globo), pois isso deixa o microfone mais aberto e favorece a microfonia.",
      "Em mesas digitais, use o EQ paramétrico e o RTA para cortar a frequência que começa a apitar.",
    ],
    equipmentKeywords: ["microfone", "pulpito", "retorno de palco", "caixa de som", "mesa de som", "lapela"],
    keywords: "microfonia,feedback,apito,retorno,pulpito,equalizador,ganho,lapela,posicionamento",
    severity: "alta",
    sourceName: "ChurchTechToday - 3 Steps To Stop Church Sound Feedback Fast",
    sourceUrl: "https://churchtechtoday.com/3-steps-stop-feedback-fast/",
    sortOrder: 6,
  },
  {
    id: '70000000-0000-4000-8000-000000000007',
    slug: "x32-sem-som-saidas-roteamento-xlr",
    sectorSlug: "sonorizacao",
    title: "Mesa digital Behringer X32 sem som nas caixas do PA",
    problemSummary: "A X32 mostra sinal nos canais, mas nada sai nas caixas; muitas vezes o roteamento das saídas XLR está apontando para as entradas locais em vez do Main L/R.",
    steps: [
      "Bata de leve no microfone e veja se o medidor do canal se mexe; se não, teste outro microfone ou cabo.",
      "Confirme que o canal está roteado para o Main L/R e que não está mutado.",
      "Verifique se o canal não está preso a um DCA ou grupo de mute abaixado/mutado.",
      "Confira se os faders principais L e R estão em 0 dB e não no fim.",
      "Na X32, abra Routing > XLR Out e veja o que está atribuído às saídas físicas; se estiver 'Local 1-4 / 5-8', as saídas estão repetindo entradas. Atribua as saídas que recebem Main L/R (em Out 1-16).",
      "Confira cabos de saída, amplificador ou caixa ativa ligados e com volume.",
    ],
    tips: [
      "Salve uma cena padrão do culto e exporte o show para um pendrive; assim fica fácil voltar à configuração correta.",
    ],
    equipmentKeywords: ["mesa digital", "behringer x32", "m32", "caixa de som", "amplificador"],
    keywords: "x32,m32,sem som,roteamento,routing,saida xlr,main lr,fader principal,mute,dca",
    severity: "alta",
    sourceName: "The Unofficial Behringer Forums - Outputs (X32 sem som por roteamento das saídas XLR)",
    sourceUrl: "https://behringer.world/viewtopic.php?t=345",
    sortOrder: 7,
  },
  {
    id: '70000000-0000-4000-8000-000000000008',
    slug: "microfone-condensador-sem-sinal-phantom-48v",
    sectorSlug: "sonorizacao",
    title: "Microfone condensador (ou Direct Box ativo) sem sinal mesmo com 48V ligado",
    problemSummary: "Microfone condensador de coral, overhead ou púlpito, ou DI ativo, não dá sinal; a luz de 48V acesa não garante que a alimentação esteja chegando.",
    steps: [
      "Veja no manual se o microfone usa phantom 48V, fonte externa ou pilha.",
      "Confirme que o 48V está ligado no canal certo (em algumas mesas o 48V é por grupo de canais).",
      "Use cabo XLR-XLR direto na entrada de microfone; adaptadores XLR para P10 podem impedir a alimentação.",
      "Antes de mexer em cabos ou no 48V, abaixe o volume dos retornos e caixas para evitar estalos.",
      "Troque por um cabo XLR balanceado que você sabe que funciona com condensador.",
      "Teste um microfone dinâmico no mesmo canal e depois leve o condensador para outro canal com 48V para descobrir se o defeito é do microfone, do cabo ou do canal.",
    ],
    tips: [
      "Ligue o phantom só depois de conectar os microfones e desligue antes de desconectar, principalmente se houver in-ears.",
    ],
    equipmentKeywords: ["microfone condensador", "phantom power", "48v", "direct box ativo", "cabo xlr"],
    keywords: "condensador,phantom,48v,sem sinal,cabo xlr,adaptador,direct box ativo,coral",
    severity: "media",
    sourceName: "Steel Country - Condenser Microphone Has No Signal with 48V On: A Safe Troubleshooting Order",
    sourceUrl: "https://www.steelcountrylive.com/blog/condenser-microphone-has-no-signal-with-48v-on-a-safe-troubleshooting-order",
    sortOrder: 8,
  },
  {
    id: '70000000-0000-4000-8000-000000000009',
    slug: "obs-audio-dessincronizado-video-sync-offset",
    sectorSlug: "transmissao",
    title: "Áudio da transmissão atrasado ou adiantado em relação ao vídeo no OBS",
    problemSummary: "Na live, a boca do pregador mexe antes ou depois da voz; quando a diferença é constante, dá para corrigir com o Sync Offset do OBS.",
    steps: [
      "Assista à transmissão em outro aparelho (celular) e veja se o áudio está atrasado ou adiantado e se a diferença é constante.",
      "No OBS, clique com o botão direito no Mixer de áudio e abra Propriedades avançadas de áudio.",
      "No campo Sync Offset (Deslocamento de sincronia) da fonte de áudio, informe o valor em milissegundos; valores negativos também são aceitos.",
      "Faça uma gravação curta de teste e confira em um player externo, porque o fone de monitoramento do OBS não mostra o deslocamento.",
      "Ajuste aos poucos até a voz coincidir com a boca.",
      "Se a diferença for de segundos ou aumentar com o tempo, investigue a origem do vídeo (câmera por rede/RTSP tem muito buffer) em vez de só compensar.",
    ],
    tips: [
      "Padronize todas as fontes em 30 fps; misturar 25/30/60 fps é causa comum de travadas e deriva de áudio.",
    ],
    equipmentKeywords: ["obs", "camera", "mesa de som", "interface de audio", "computador de transmissao"],
    keywords: "obs,sincronia,dessincronizado,atraso,delay,sync offset,audio,video,lip sync",
    severity: "media",
    sourceName: "OBS Forums - Audio not in sync with video (resolvido com -10 ms)",
    sourceUrl: "https://obsproject.com/forum/threads/audio-not-in-sync-with-video.145401/",
    sortOrder: 9,
  },
  {
    id: '70000000-0000-4000-8000-000000000010',
    slug: "transmissao-audio-ruim-diferente-mesa-placa-som",
    sectorSlug: "transmissao",
    title: "Áudio da live no YouTube ruim ou diferente do som da mesa",
    problemSummary: "O som que sai da mesa parece bom, mas na transmissão fica ruim ou distorcido, principalmente quando o coral canta; pode ser a placa/interface de som USB mal configurada.",
    steps: [
      "Compare o som na saída da mesa com o som que chega ao computador e com o que sai na live para achar onde muda.",
      "Confira a configuração da placa/interface USB (níveis de entrada, ganho, modo linha/instrumento) no painel do fabricante.",
      "Verifique se o nível que sai da mesa não está alto demais para a entrada da interface (nível profissional +4 dBu contra -10 dBV de equipamentos domésticos).",
      "No OBS, observe o medidor: os picos devem ficar entre -12 e -6 dB, sem encostar no vermelho.",
      "Prefira uma saída auxiliar/bus dedicada para a transmissão em vez da saída principal do PA.",
    ],
    tips: [
      "Grave um trecho de teste antes do culto e ouça com fone.",
    ],
    equipmentKeywords: ["mesa de som", "interface de audio", "placa de som usb", "obs", "computador de transmissao"],
    keywords: "transmissao,live,audio ruim,distorcido,placa de som,interface,usb,obs,youtube,coral",
    severity: "alta",
    sourceName: "OBS Forums - Mixer and OBS studio (Church Livestream) (resolvido configurando a placa de som)",
    sourceUrl: "https://obsproject.com/forum/threads/mixer-and-obs-studio-church-livestream.181643/",
    sortOrder: 10,
  },
  {
    id: '70000000-0000-4000-8000-000000000011',
    slug: "obs-audio-apenas-um-lado-mono",
    sectorSlug: "transmissao",
    title: "Áudio da transmissão ou gravação saindo só de um lado (esquerda)",
    problemSummary: "Microfone ou áudio da mesa chega ao OBS em apenas um canal e quem assiste com fone ouve só de um lado.",
    steps: [
      "No OBS, abra Editar > Propriedades avançadas de áudio (ou pela engrenagem do Mixer de áudio).",
      "Marque a opção Mono apenas na fonte que está saindo de um lado, para o som ir para os dois lados.",
      "Evite marcar Mono nas configurações globais de áudio do OBS, pois isso força tudo em mono, inclusive fontes que devem ser estéreo.",
      "Confira os cabos: uma saída balanceada (XLR ou P10 TRS) ligada em entrada estéreo desbalanceada pode mandar o sinal para um lado só ou cancelar quando o aparelho soma em mono.",
      "Grave um teste e ouça com fone dos dois lados.",
    ],
    tips: [
      "Para ligar saída mono balanceada em entrada estéreo, use adaptador/cabo que distribua o mesmo sinal para L e R.",
    ],
    equipmentKeywords: ["obs", "microfone", "interface de audio", "mesa de som"],
    keywords: "obs,mono,um lado,esquerda,canal,downmix,propriedades avancadas de audio,balanceado",
    severity: "media",
    sourceName: "OBS Forums - Audio only coming from left ear?",
    sourceUrl: "https://obsproject.com/forum/threads/audio-only-coming-from-left-ear.141651/",
    sortOrder: 11,
  },
  {
    id: '70000000-0000-4000-8000-000000000012',
    slug: "placa-captura-tela-preta-obs-resolucao",
    sectorSlug: "transmissao",
    title: "Placa de captura USB com tela preta ou sem imagem no OBS",
    problemSummary: "A câmera chega pela placa de captura, mas o OBS mostra tela preta, barras coloridas ou 'sem sinal'.",
    steps: [
      "Feche o OBS e abra o app Câmera do Windows; se também estiver preto, o problema é sinal, cabo, driver ou placa, não o OBS.",
      "Feche outros programas que possam estar usando a placa (app do fabricante, Zoom, Teams, outra instância do OBS).",
      "No Windows, confira em Configurações > Privacidade e segurança > Câmera se apps da área de trabalho podem acessar a câmera.",
      "Nas propriedades da fonte Dispositivo de captura de vídeo, mude Tipo de resolução/FPS para Personalizado e escolha a resolução e o FPS que a câmera realmente envia (ex.: 1920x1080 a 30 fps).",
      "Teste os formatos de vídeo disponíveis (YUY2, MJPEG, NV12) e use Desativar/Ativar após cada mudança.",
      "Com várias placas USB, ligue-as em portas USB 3.0 direto no computador, de lados diferentes, sem hub.",
      "Confira cabo HDMI, entrada selecionada e se a fonte não usa proteção HDCP.",
    ],
    tips: [
      "Barras coloridas geralmente indicam que a placa funciona, mas não está recebendo sinal da câmera.",
    ],
    equipmentKeywords: ["placa de captura", "obs", "camera", "cabo hdmi", "usb"],
    keywords: "placa de captura,capture card,tela preta,sem sinal,obs,resolucao,fps,usb 3.0,hdcp,permissao camera",
    severity: "alta",
    sourceName: "OBS Forums - The video capture card isn't showing an image in OBS",
    sourceUrl: "https://obsproject.com/forum/threads/the-video-capture-card-isnt-showing-an-image-in-obs.196502/",
    sortOrder: 12,
  },
  {
    id: '70000000-0000-4000-8000-000000000013',
    slug: "obs-sobrecarga-codificacao-quadros-pulados",
    sectorSlug: "transmissao",
    title: "OBS com 'sobrecarga de codificação' (encoding overloaded) e travadas na live",
    problemSummary: "Durante a transmissão o OBS avisa sobrecarga do codificador, pula quadros e a imagem trava para quem assiste.",
    steps: [
      "Veja na barra de status do OBS se há quadros pulados por sobrecarga de codificação (diferente de quadros perdidos por rede).",
      "Dê mais prioridade ao OBS: execute como administrador e aumente a prioridade do processo nas configurações avançadas do OBS e do Windows.",
      "Se usar codificação por software (x264), considere o codificador da placa de vídeo (NVENC, AMF ou Quick Sync).",
      "Reduza FPS ou resolução de saída se o computador for fraco.",
      "Desative o Agendamento de GPU acelerado por hardware (HAGS) do Windows como teste e reinicie.",
      "Feche programas pesados antes do culto e mantenha o uso de CPU abaixo de 80%.",
    ],
    tips: [
      "Faça o teste num ensaio transmitindo de forma privada.",
    ],
    equipmentKeywords: ["obs", "computador de transmissao", "placa de video", "codificador"],
    keywords: "obs,encoding overloaded,sobrecarga,codificador,quadros pulados,dropped frames,prioridade,hags,x264,nvenc",
    severity: "media",
    sourceName: "OBS Forums - Encoding Overload Issues For Streaming (resolvido pelo autor)",
    sourceUrl: "https://obsproject.com/forum/threads/encoding-overload-issues-for-streaming.197080/",
    sortOrder: 13,
  },
  {
    id: '70000000-0000-4000-8000-000000000014',
    slug: "youtube-live-bitrate-oscilando-quedas",
    sectorSlug: "transmissao",
    title: "Live do YouTube com bitrate oscilando, quedas e desconexões",
    problemSummary: "A transmissão para o YouTube passa por períodos de bitrate instável e quadros perdidos, deixando a live impossível de assistir.",
    steps: [
      "Confirme que o computador está ligado por cabo de rede e teste a velocidade de upload.",
      "Use bitrate de cerca de metade do upload disponível, em modo CBR, com intervalo de keyframe de 2 segundos.",
      "No OBS, em Configurações > Transmissão, teste trocar o serviço YouTube - RTMPS por YouTube HLS, que um usuário relatou como a única solução após meses tentando.",
      "Outra alternativa relatada: usar o serviço Personalizado e informar o servidor e a chave de transmissão do YouTube.",
      "Acompanhe a saúde da transmissão no YouTube Studio durante um teste longo.",
    ],
    tips: [
      "Quadros perdidos por rede indicam problema na internet ou no equipamento de rede, não no OBS.",
    ],
    equipmentKeywords: ["obs", "youtube", "computador de transmissao", "roteador", "internet"],
    keywords: "youtube,bitrate,oscilando,queda,desconexao,rtmp,rtmps,hls,obs,internet,upload",
    severity: "alta",
    sourceName: "OBS Forums - Youtube Live Stream Bitrate Fluctuations",
    sourceUrl: "https://obsproject.com/forum/threads/youtube-live-stream-bitrate-fluctuations.185836/",
    sortOrder: 14,
  },
  {
    id: '70000000-0000-4000-8000-000000000015',
    slug: "camera-hdmi-sinal-caindo-tela-preta",
    sectorSlug: "transmissao",
    title: "Sinal HDMI da câmera caindo ou ficando preto na transmissão",
    problemSummary: "A imagem da câmera some por instantes ou fica preta e volta, geralmente por cabo HDMI ruim, longo demais, mal encaixado ou diferença de resolução.",
    steps: [
      "Troque o cabo HDMI por um de boa qualidade e bem encaixado nas duas pontas.",
      "Confira se o cabo não está dobrado em ângulo fechado perto dos conectores.",
      "Verifique se câmera e switcher/placa estão na mesma resolução e taxa de quadros (ex.: 1080p30).",
      "Para cabos longos (acima de uns 15 m), use repetidor HDMI, HDMI de fibra óptica ou conversores HDMI-SDI-HDMI.",
      "Se houver tela preta por HDCP e a câmera permitir, desative o HDCP.",
      "Teste com um cabo curto para confirmar se o problema é o comprimento.",
    ],
    tips: [
      "Em igrejas, cabos HDMI acima de 10 m costumam pedir extensor via CAT6 ou fibra óptica.",
    ],
    equipmentKeywords: ["camera", "cabo hdmi", "switcher", "atem", "placa de captura"],
    keywords: "hdmi,sinal caindo,tela preta,camera,cabo longo,sdi,repetidor,hdcp,resolucao,atem",
    severity: "alta",
    sourceName: "WorshipMetrics - HDMI Signal Dropping or Going Black in Church AV Setup",
    sourceUrl: "https://worshipmetrics.com/kb/troubleshooting/hdmi-signal-dropping-church-setup/",
    sortOrder: 15,
  },
  {
    id: '70000000-0000-4000-8000-000000000016',
    slug: "live-som-ruim-mix-sala-mix-transmissao",
    sectorSlug: "transmissao",
    title: "Som da live ruim: banda alta demais, pastor baixo e muito reverb",
    problemSummary: "A transmissão usa a mesma mixagem do PA da igreja e online fica com instrumentos altos, voz pouco clara e excesso de reverberação.",
    steps: [
      "Crie uma mixagem separada para a transmissão usando uma saída auxiliar ou bus da mesa.",
      "Na X32, envie os canais para um Bus, ajuste essa mixagem para quem ouve online e roteie o Bus para o computador ou placa de captura.",
      "Reduza bastante o retorno de reverb na mixagem da transmissão.",
      "Priorize a clareza da voz do pastor: filtro passa-altas perto de 100 Hz, leve presença entre 3 e 5 kHz e compressor.",
      "Diminua bumbo e baixo e corte graves dos overheads na mixagem da live.",
      "Confira os níveis em toda a cadeia até o OBS (picos entre -12 e -6 dBFS) e use áudio de pelo menos 128 kbps.",
    ],
    tips: [
      "Use cabo de rede no computador da transmissão em vez de Wi-Fi.",
    ],
    equipmentKeywords: ["mesa de som", "mesa digital", "obs", "atem", "transmissao"],
    keywords: "live,transmissao,mix,aux,bus,reverb,pastor,voz,grave,ganho,obs",
    severity: "media",
    sourceName: "Crazy Amazing Designs - Why Your Church Livestream Audio Sounds Bad (And How to Fix It)",
    sourceUrl: "https://www.crazyamazingdesigns.com/knowledge-base/why-church-livestream-audio-sounds-bad/",
    sortOrder: 16,
  },
  {
    id: '70000000-0000-4000-8000-000000000017',
    slug: "projetor-mostra-area-de-trabalho-em-vez-da-letra",
    sectorSlug: "projecao",
    title: "Projetor mostra a área de trabalho ou a tela do operador em vez da letra",
    problemSummary: "O projetor está ligado, mas mostra o desktop ou a tela de controle do Holyrics/ProPresenter, porque o Windows/macOS está duplicando a tela em vez de estender.",
    steps: [
      "Confira se o projetor está ligado e na entrada correta (ex.: HDMI 1).",
      "No Windows, pressione Windows + P e escolha Estender.",
      "No macOS, em Ajustes do Sistema > Telas, pare o espelhamento e use a tela externa como estendida.",
      "Mantenha o monitor do operador como tela principal, não o projetor.",
      "No software de projeção, confira em qual tela a saída pública está configurada.",
      "Se o projetor não aparecer, use Detectar nas configurações de vídeo e teste outro cabo ou adaptador.",
    ],
    tips: [
      "O Holyrics orienta usar o modo de tela estendida para operar no monitor sem mostrar o que está sendo feito na projeção.",
    ],
    equipmentKeywords: ["projetor", "notebook", "holyrics", "propresenter", "cabo hdmi"],
    keywords: "projetor,area de trabalho,desktop,duplicar,estender,windows+p,tela principal,holyrics,propresenter",
    severity: "alta",
    sourceName: "Crazy Amazing Designs - Extend Displays for ProPresenter on Mac and Windows (Not Mirror)",
    sourceUrl: "https://www.crazyamazingdesigns.com/knowledge-base/extend-display-propresenter-mac-windows/",
    sortOrder: 17,
  },
  {
    id: '70000000-0000-4000-8000-000000000018',
    slug: "holyrics-video-tela-preta-codec-av1",
    sectorSlug: "projecao",
    title: "Vídeo com tela preta no Holyrics",
    problemSummary: "Arquivos de vídeo abrem no VLC, mas ficam com tela preta no Holyrics; vídeos em AV1 ou com estrutura de MP4 problemática podem causar isso.",
    steps: [
      "Verifique se o vídeo usa codec AV1 (pode ser visto nas propriedades/informações do arquivo).",
      "Converta o vídeo para H.264 com áudio AAC em MP4, por exemplo com ffmpeg: ffmpeg -i entrada.webm -c:v libx264 -preset fast -crf 22 -pix_fmt yuv420p -c:a aac -movflags +faststart saida.mp4.",
      "Se o vídeo de fundo continuar preto atrás da letra, gere uma cópia sem áudio e com o MP4 regravado: ffmpeg -i entrada.mp4 -map 0:v:0 -c:v copy -an -movflags +faststart fundo.mp4.",
      "Teste o vídeo convertido no Holyrics antes do culto.",
      "Mantenha uma pasta com os vídeos já convertidos para o formato compatível.",
    ],
    tips: [
      "Se o computador for lento, prefira temas com imagem em vez de vídeo de fundo.",
    ],
    equipmentKeywords: ["holyrics", "video", "notebook", "projetor"],
    keywords: "holyrics,video,tela preta,av1,h264,mp4,fundo,ffmpeg,converter",
    severity: "media",
    sourceName: "DEV Community - Holyrics no Debian 13: como resolvi vídeos com tela preta",
    sourceUrl: "https://dev.to/fllaviacorreia/holyrics-no-debian-13-como-resolvi-videos-com-tela-preta-e-organizei-as-janelas-no-kde-k6f",
    sortOrder: 18,
  },
  {
    id: '70000000-0000-4000-8000-000000000019',
    slug: "holyrics-tv-retorno-palco-configurar",
    sectorSlug: "projecao",
    title: "TV de retorno do palco sem funcionar ou sem mostrar vídeos no Holyrics",
    problemSummary: "A tela de retorno (stage view) para músicos e pregador não aparece, ou não exibe os vídeos que passam na projeção.",
    steps: [
      "Confira as saídas de vídeo: para retorno independente, o PC precisa de 3 saídas (monitor, projetor e retorno); no notebook, 2 (projetor e retorno).",
      "Com todos os cabos ligados, configure o Windows com as telas em modo estendido.",
      "O Holyrics identifica as telas automaticamente e permite usar o retorno.",
      "Para mostrar vídeos no retorno, habilite a opção correspondente: no mini player do VLC, menu Ver (Vídeo); para vídeo de fundo de tema, Arquivo > Configurações > Avançado.",
      "Se não houver saída extra, use um notebook ou smart TV como retorno pelo plugin Holyrics: inicie o servidor e abra no navegador do aparelho o link de stage view, na mesma rede.",
    ],
    tips: [
      "Por padrão, por desempenho, os vídeos são exibidos só na tela pública.",
    ],
    equipmentKeywords: ["tv de retorno", "holyrics", "notebook", "monitor", "projetor"],
    keywords: "retorno,stage view,tv de retorno,holyrics,tela estendida,saidas de video,video,vlc",
    severity: "media",
    sourceName: "Holyrics - FAQ (stage view / return monitor)",
    sourceUrl: "https://holyrics.com.br/faq",
    sortOrder: 19,
  },
  {
    id: '70000000-0000-4000-8000-000000000020',
    slug: "holyrics-celular-nao-conecta-mesma-rede",
    sectorSlug: "projecao",
    title: "Celular ou outro computador não conecta ao Holyrics pela rede",
    problemSummary: "O app do celular mostra falha de conexão ou 'Holyrics não encontrado na rede', ou o link de acesso do plugin não abre em outro aparelho.",
    steps: [
      "Confirme que o celular/computador e o computador do Holyrics estão na mesma rede Wi-Fi.",
      "No Holyrics, confira se o servidor do plugin está iniciado.",
      "No app, use o botão de resolver e siga as orientações.",
      "Se o teste de PING falhar, verifique firewall do sistema, antivírus, firewall do roteador e a opção de isolamento de clientes (client isolation) do Wi-Fi.",
      "Libere o Holyrics no firewall do Windows e teste de novo.",
    ],
    tips: [
      "Redes de visitantes com isolamento de clientes impedem que os aparelhos se encontrem.",
    ],
    equipmentKeywords: ["holyrics", "celular", "roteador", "wi-fi", "notebook"],
    keywords: "holyrics,celular,conexao,rede,wi-fi,firewall,isolamento de clientes,plugin,servidor",
    severity: "baixa",
    sourceName: "Holyrics - FAQ (conexão do app móvel e plugin)",
    sourceUrl: "https://holyrics.com.br/faq",
    sortOrder: 20,
  },
  {
    id: '70000000-0000-4000-8000-000000000021',
    slug: "projecao-escura-desfocada-projetor",
    sectorSlug: "projecao",
    title: "Projeção escura ou desfocada no telão",
    problemSummary: "A letra no telão fica escura, apagada ou fora de foco durante o culto.",
    steps: [
      "Verifique o brilho do projetor (modo de imagem e lâmpada) e troque a lâmpada se estiver no fim da vida útil.",
      "Ajuste o modo de imagem do projetor para um modo mais claro.",
      "Reduza a luz ambiente que bate direto na tela.",
      "Confira se a tela é adequada (ganho entre 1.0 e 1.2).",
      "Se estiver desfocado, ajuste o foco manualmente, confira a distância do projetor e limpe a lente.",
    ],
    tips: [
      "Projetores não conseguem deixar a tela mais escura que a luz ambiente; evite luz direta sobre a tela.",
    ],
    equipmentKeywords: ["projetor", "tela de projecao", "lente"],
    keywords: "projecao,escura,desfocada,foco,lumens,brilho,tela,lampada,luz ambiente",
    severity: "media",
    sourceName: "Projeto Holyrics - Perguntas Frequentes sobre Projeção",
    sourceUrl: "https://projetoholyrics.github.io/",
    sortOrder: 21,
  },
  {
    id: '70000000-0000-4000-8000-000000000022',
    slug: "projetor-superaquecendo-desligando",
    sectorSlug: "projecao",
    title: "Projetor superaquecendo e desligando no meio do culto",
    problemSummary: "O projetor esquenta, a luz de temperatura acende e ele desliga sozinho depois de algum tempo ligado.",
    steps: [
      "Desligue, tire da tomada e deixe esfriar.",
      "Retire e limpe o filtro de ar e as entradas de ventilação; troque o filtro se estiver escurecido.",
      "Deixe espaço livre ao redor das entradas e saídas de ar; não use o projetor dentro de armário fechado.",
      "Evite superfícies macias que tampem a entrada de ar inferior.",
      "Se o ambiente estiver quente, use ventilação ou ar-condicionado e evite sol direto no projetor.",
      "Use o modo Eco da lâmpada para reduzir o calor.",
    ],
    tips: [
      "A Epson recomenda limpar o filtro a cada 100 horas de uso, ou antes em ambientes com poeira.",
    ],
    equipmentKeywords: ["projetor", "filtro de ar", "suporte de projetor"],
    keywords: "projetor,superaquecendo,desligando,filtro de ar,ventilacao,temperatura,modo eco,poeira",
    severity: "alta",
    sourceName: "The Product Analyst - Projector Overheating and Shutting Off? How to Fix It",
    sourceUrl: "https://theproductanalyst.com/projectors/projector-overheating-shutting-off/",
    sortOrder: 22,
  },
  {
    id: '70000000-0000-4000-8000-000000000023',
    slug: "easyworship-atraso-troca-slides",
    sectorSlug: "projecao",
    title: "Atraso ao trocar slides no EasyWorship",
    problemSummary: "Ao avançar os slides durante o culto, o EasyWorship demora para mudar a projeção.",
    steps: [
      "Feche o EasyWorship.",
      "Instale a versão 7.1.4.2 indicada pelo suporte do EasyWorship para esse problema.",
      "Abra o EasyWorship e passe alguns slides para confirmar que a troca ficou normal.",
      "Depois reinstale a versão mais recente do EasyWorship.",
      "Teste novamente a troca de slides e, se continuar, contate o suporte do EasyWorship.",
    ],
    tips: [
      "Computador com SSD e pelo menos 8 GB de RAM ajuda a evitar travamentos na projeção.",
    ],
    equipmentKeywords: ["easyworship", "computador de projecao", "projetor"],
    keywords: "easyworship,atraso,lag,slides,lentidao,versao,atualizacao",
    severity: "media",
    sourceName: "EasyWorship Support - Lag Between Slides",
    sourceUrl: "https://support.easyworship.com/support/solutions/articles/24000096532-lag-between-slides",
    sortOrder: 23,
  },
  {
    id: '70000000-0000-4000-8000-000000000024',
    slug: "extensor-hdmi-projetor-piscando-sem-sinal",
    sectorSlug: "projecao",
    title: "Projetor piscando ou perdendo sinal com extensor HDMI por cabo de rede",
    problemSummary: "A imagem do projetor pisca e vai perdendo o sinal aos poucos até ficar 'Sem sinal', quando o HDMI é enviado por extensor sobre cabo Ethernet.",
    steps: [
      "Mexa de leve no cabo onde ele entra no transmissor e no receptor; se as luzes de sinal apagarem, os conectores precisam ser refeitos.",
      "Refaça a terminação com tomada keystone e use patch cord pronto entre a tomada e o extensor.",
      "Teste outro cabo de rede fora do forro para descartar interferência de cabos de energia.",
      "Troque temporariamente o transmissor/receptor para ver se o defeito é do extensor.",
      "Considere trocar o conjunto por HDMI de fibra óptica (atenção: funciona só em um sentido) ou HDBaseT de boa qualidade.",
      "Observe se ligar outros equipamentos, como caixas amplificadas, provoca piscadas, o que indica interferência elétrica.",
    ],
    tips: [
      "Conversores e extensores baratos costumam falhar antes dos cabos.",
    ],
    equipmentKeywords: ["projetor", "extensor hdmi", "cabo de rede", "splitter hdmi", "conversor"],
    keywords: "extensor hdmi,cat6,piscando,sem sinal,projetor,conector rj45,fibra optica,hdbaset",
    severity: "media",
    sourceName: "r/churchtech - Inconsistent projector signal dropping out with HDMI/Ethernet converter",
    sourceUrl: "https://www.reddit.com/r/churchtech/comments/1sbi5ui/inconsistent_projector_signal_dropping_out_with/",
    sortOrder: 24,
  },
  {
    id: '70000000-0000-4000-8000-000000000025',
    slug: "listras-banding-fotos-obturador-silencioso-led",
    sectorSlug: "fotografia",
    title: "Listras (banding) nas fotos do culto com obturador silencioso",
    problemSummary: "Fotos tiradas na igreja com o obturador silencioso/eletrônico aparecem com faixas claras e escuras, causadas pela oscilação da iluminação LED ou fluorescente.",
    steps: [
      "Desative o obturador silencioso/eletrônico e use o obturador mecânico.",
      "Se precisar continuar silencioso, teste velocidades de obturador mais lentas, como 1/60 ou 1/120 s (múltiplos da frequência da rede), até as listras sumirem.",
      "Faça fotos de teste antes do culto com a iluminação do palco ligada.",
      "Observe que com luz natural forte o problema costuma diminuir.",
      "Fotografe em RAW para ter mais margem de correção.",
    ],
    tips: [
      "O obturador mecânico das câmeras mirrorless modernas é relativamente silencioso.",
    ],
    equipmentKeywords: ["camera", "obturador", "iluminacao led", "mirrorless"],
    keywords: "banding,listras,faixas,obturador silencioso,eletronico,led,fluorescente,fotografia,culto",
    severity: "media",
    sourceName: "r/Cameras - Banding in my photos? (fotógrafo de igreja com Nikon Z5)",
    sourceUrl: "https://www.reddit.com/r/Cameras/comments/100qnga/banding_in_my_photos/",
    sortOrder: 25,
  },
  {
    id: '70000000-0000-4000-8000-000000000026',
    slug: "fotos-culto-escuras-tremidas-ruidosas",
    sectorSlug: "fotografia",
    title: "Fotos do culto escuras, tremidas ou com muito ruído",
    problemSummary: "Em igreja com pouca luz, as fotos saem escuras, borradas por movimento ou granuladas.",
    steps: [
      "Use uma lente clara (f/1.8 ou mais aberta) para captar mais luz.",
      "Abra bem a abertura para clarear a foto sem subir tanto o ISO.",
      "Mantenha velocidade suficiente para evitar tremido; para pessoas em movimento, pelo menos 1/125 s quando possível.",
      "Suba o ISO até o limite em que sua câmera ainda fica aceitável; foto com ruído é melhor que foto tremida.",
      "Evite subexpor e clarear muito depois, pois isso gera mais ruído.",
      "Na edição, use redução de ruído (inclusive por IA) e corrija o balanço de branco se a pele ficar amarelada.",
    ],
    tips: [
      "Apoie bem a câmera e use estabilização (IBIS) quando disponível.",
    ],
    equipmentKeywords: ["camera", "lente", "objetiva clara"],
    keywords: "foto escura,pouca luz,ruido,iso,tremida,obturador lento,lente clara,abertura,fotografia culto",
    severity: "media",
    sourceName: "Timeless Photo & Video - Why Are My Church Photos Dark? 5 Solutions That Work",
    sourceUrl: "https://timelesspv.com/why-are-my-church-photos-dark-5-solutions-that-work/",
    sortOrder: 26,
  },
  {
    id: '70000000-0000-4000-8000-000000000027',
    slug: "cartao-sd-erro-fotos-corrompidas",
    sectorSlug: "fotografia",
    title: "Câmera com erro de cartão ou fotos corrompidas",
    problemSummary: "A câmera mostra erro de cartão, não reconhece o SD ou as fotos/vídeos ficam corrompidos.",
    steps: [
      "Desligue a câmera, retire e recoloque o cartão até ouvir o clique.",
      "Nunca retire o cartão nem desligue a câmera enquanto ela ainda estiver gravando (luz de acesso acesa).",
      "Copie os arquivos para o computador antes de qualquer formatação.",
      "Formate o cartão na própria câmera.",
      "Use cartões originais de marcas confiáveis; cartões falsos podem informar capacidade maior que a real.",
      "Se o erro continuar depois de formatar, troque o cartão; se vários cartões bons falharem, o problema pode ser o slot da câmera.",
    ],
    tips: [
      "Mantenha a bateria carregada: queda de energia durante a gravação corrompe arquivos.",
    ],
    equipmentKeywords: ["cartao sd", "camera", "leitor de cartao"],
    keywords: "cartao sd,erro de cartao,corrompido,formatar,cartao falso,bateria,fotografia",
    severity: "alta",
    sourceName: "Larry Jordan - What Causes Video and Photos to Become Corrupt on Camera SD Cards?",
    sourceUrl: "https://larryjordan.com/articles/what-causes-video-and-photos-to-become-corrupt-on-camera-sd-cards/",
    sortOrder: 27,
  },
  {
    id: '70000000-0000-4000-8000-000000000028',
    slug: "cartao-sd-lento-buffer-rajada",
    sectorSlug: "fotografia",
    title: "Câmera lenta ou travando na sequência de fotos (buffer cheio)",
    problemSummary: "Durante rajadas de fotos no culto, a câmera fica lenta, mostra aviso de cartão lento ou demora para liberar o buffer.",
    steps: [
      "Veja se o problema aparece só em rajada, RAW ou vídeo 4K; isso indica cartão lento para a tarefa.",
      "Confira a classe de velocidade do cartão: para rajadas e 4K, prefira U3 ou V30 ou superior.",
      "Teste a velocidade de gravação do cartão no computador para ver se está abaixo do esperado.",
      "Reduza temporariamente a duração da rajada ou grave só JPEG se não houver outro cartão.",
      "Troque por um cartão mais rápido se o problema continuar.",
    ],
    tips: [
      "Cartão de grande capacidade pode ser lento; capacidade não indica velocidade.",
    ],
    equipmentKeywords: ["cartao sd", "camera", "buffer"],
    keywords: "cartao lento,buffer,rajada,sequencia,sd,uhs,v30,raw,fotografia",
    severity: "media",
    sourceName: "Discover Cameras - Camera SD Card Slow Error: Causes, Fixes, and Prevention",
    sourceUrl: "https://discovercameras.com/camera-sd-card-slow-error/",
    sortOrder: 28,
  },
  {
    id: '70000000-0000-4000-8000-000000000029',
    slug: "flash-nao-dispara-sapata-obturador-eletronico",
    sectorSlug: "fotografia",
    title: "Flash não dispara na câmera",
    problemSummary: "O flash externo ou embutido não dispara, por configuração, mau contato na sapata ou obturador eletrônico/silencioso ativado.",
    steps: [
      "Pressione o botão de teste do flash; se ele disparar, o problema está na câmera ou no contato da sapata.",
      "Desligue o flash, retire, recoloque até travar e ligue novamente.",
      "Confira no menu da câmera se o flash não está desativado.",
      "No modo automático, o flash pode não disparar se a cena não estiver muito escura; teste no modo Programa.",
      "Desative o obturador eletrônico/silencioso, que em muitas câmeras impede o uso do flash, e use o obturador mecânico.",
      "Limpe os contatos da sapata com pano de microfibra seco ou cotonete com álcool isopropílico.",
    ],
    tips: [
      "Verifique também se a compensação do flash não foi alterada sem querer.",
    ],
    equipmentKeywords: ["flash", "camera", "sapata"],
    keywords: "flash,nao dispara,sapata,hot shoe,obturador eletronico,silencioso,contato,modo programa",
    severity: "media",
    sourceName: "Michaels Camera Hire - Troubleshooting On-Camera Flash",
    sourceUrl: "https://www.michaelscamerahire.com.au/resources/troubleshooting-on-camera-flash",
    sortOrder: 29,
  },
  {
    id: '70000000-0000-4000-8000-000000000030',
    slug: "pele-roxa-magenta-luz-led-balanco-branco",
    sectorSlug: "fotografia",
    title: "Tons de pele roxos ou magenta por causa da iluminação LED do palco",
    problemSummary: "Com luzes LED coloridas no palco, a pele das pessoas sai roxa, magenta ou com cores diferentes em cada lado do rosto.",
    steps: [
      "Fotografe em RAW para poder corrigir a cor depois sem perda.",
      "Escolha uma foto representativa, nítida e com detalhe na pele.",
      "Ajuste exposição e observe os canais de cor antes de mexer no balanço de branco.",
      "Ajuste o balanço de branco para a luz dominante no rosto, usando o conta-gotas em um cinza neutro iluminado pela mesma luz, se houver.",
      "Se só uma parte do rosto recebeu outra luz (por exemplo, de um painel de LED), use máscara suave nessa área e corrija separadamente.",
      "Ajuste a tonalidade (tint) para o verde quando houver excesso de magenta e compare com fotos vizinhas.",
    ],
    tips: [
      "Luzes mistas podem mudar de cor em um mesmo rosto; correção local resolve melhor que um ajuste global.",
    ],
    equipmentKeywords: ["camera", "iluminacao led", "painel de led"],
    keywords: "pele,magenta,roxo,balanco de branco,white balance,led,raw,lightroom,tonalidade,fotografia",
    severity: "media",
    sourceName: "Camera Times - How to Recover Skin Tones Under Mixed LED Event Lighting",
    sourceUrl: "https://cameratimes.org/correct-skin-tones-mixed-led-event-lighting/",
    sortOrder: 30,
  },
  {
    id: '70000000-0000-4000-8000-000000000031',
    slug: "autofoco-cacando-igreja-escura",
    sectorSlug: "fotografia",
    title: "Autofoco 'caçando' (indo e voltando) em igreja escura",
    problemSummary: "Com pouca luz, o autofoco fica procurando o foco sem travar, e as fotos saem fora de foco.",
    steps: [
      "Troque o modo de área de foco para ponto único ou área pequena e coloque o ponto sobre o rosto.",
      "Mire em uma área com contraste, como a borda do rosto, olhos ou roupa com detalhes, na mesma distância do assunto.",
      "Use o ponto central, que costuma ser mais sensível com pouca luz.",
      "Se não atrapalhar o culto, ative a luz auxiliar de autofoco.",
      "Se ainda não travar, passe para foco manual e use a ampliação do live view ou o focus peaking.",
    ],
    tips: [
      "Lentes claras (f/1.8) ajudam o autofoco em ambientes escuros.",
    ],
    equipmentKeywords: ["camera", "lente", "autofoco"],
    keywords: "autofoco,cacando,hunting,foco,pouca luz,ponto unico,luz auxiliar,foco manual,fotografia",
    severity: "media",
    sourceName: "Daily Photo Tips - Why Autofocus Hunts in Low Light and How to Fix It",
    sourceUrl: "https://dailyphototips.com/low-light/autofocus-low-light/",
    sortOrder: 31,
  },
  {
    id: '70000000-0000-4000-8000-000000000032',
    slug: "camera-superaquecendo-gravacao-pregacao",
    sectorSlug: "fotografia",
    title: "Câmera mirrorless superaquecendo e parando durante a gravação da pregação",
    problemSummary: "Câmeras como a Sony a7 IV gravando sermões longos em 4K podem superaquecer e desligar antes do fim.",
    steps: [
      "No menu da câmera, ajuste a temperatura de desligamento automático (Auto Power OFF Temp) para Alta.",
      "Abra a tela articulada para ajudar a dissipar o calor.",
      "Use alimentação externa (bateria falsa/dummy battery ou USB power delivery) em vez da bateria interna, que gera calor.",
      "Reduza a resolução ou a taxa de quadros (por exemplo, de 4K 60p para 4K 30p ou 1080p) se continuar desligando.",
      "Evite deixar a câmera sob luz forte ou em local sem ventilação.",
    ],
    tips: [
      "Grave um culto de teste com a configuração escolhida para confirmar que aguenta a pregação inteira.",
    ],
    equipmentKeywords: ["camera", "mirrorless", "sony a7 iv", "gravacao"],
    keywords: "superaquecimento,camera,gravacao,pregacao,4k,60p,temperatura,tela articulada,bateria falsa",
    severity: "media",
    sourceName: "r/churchtech - Sony a7 IV overheating around 45 mins during sermons",
    sourceUrl: "https://www.reddit.com/r/churchtech/comments/1y3p7w2/sony_a7_iv_overheating_around_45_mins_during/",
    sortOrder: 32,
  },
  {
    id: '70000000-0000-4000-8000-000000000033',
    slug: "dmx-luzes-piscando-sem-terminador",
    sectorSlug: "iluminacao",
    title: "Refletores DMX piscando ou funcionando de forma estranha por falta de terminador",
    problemSummary: "Algumas luzes DMX piscam, tremem ou respondem errado, principalmente em linhas longas ou com muitos aparelhos, por falta do terminador de 120 ohms no fim da linha.",
    steps: [
      "Siga a linha DMX até o último aparelho da corrente.",
      "Coloque um terminador DMX (plugue XLR macho com resistor de 120 ohms entre os pinos 2 e 3) na saída DMX OUT/THRU do último aparelho.",
      "Se o último aparelho tiver chave TERM, ligue-a apenas nele.",
      "Nunca coloque terminador no meio da linha nem na mesa.",
      "Troque cabos de microfone usados como DMX por cabos DMX de 110 ohms.",
      "Teste cenas com movimento e troca rápida de cores.",
    ],
    tips: [
      "Linhas curtas podem funcionar sem terminador, mas em linhas longas ou com muitos aparelhos ele é essencial.",
    ],
    equipmentKeywords: ["refletor dmx", "cabo dmx", "terminador dmx", "mesa de luz"],
    keywords: "dmx,piscando,flicker,terminador,120 ohms,reflexo,linha longa,cabo de microfone",
    severity: "media",
    sourceName: "ENTTEC Support - DMX Termination: When the 120 Ohm Resistor Matters",
    sourceUrl: "https://support.enttec.com/dmx/dmx-basics/dmx-termination-when-the-120-ohm-resistor-matters",
    sortOrder: 33,
  },
  {
    id: '70000000-0000-4000-8000-000000000034',
    slug: "cabo-microfone-usado-como-dmx-piscando",
    sectorSlug: "iluminacao",
    title: "Luzes DMX instáveis por uso de cabo de microfone no lugar de cabo DMX",
    problemSummary: "Cabo de microfone XLR tem impedância diferente do cabo DMX e pode causar piscadas, atrasos e comportamento errático, principalmente em linhas longas.",
    steps: [
      "Identifique se há cabos de áudio/microfone na linha DMX.",
      "Substitua o trecho suspeito por cabo próprio para DMX (110 ohms) e repita o teste.",
      "Confira a terminação no fim da linha.",
      "Verifique conectores e emendas frouxas.",
      "Mantenha cabos DMX afastados de cabos de energia e dimmers.",
    ],
    tips: [
      "Um terminador não corrige totalmente o problema de cabo de microfone, porque o descasamento acontece ao longo de todo o cabo.",
    ],
    equipmentKeywords: ["cabo dmx", "cabo xlr", "refletor dmx", "mesa de luz"],
    keywords: "cabo de microfone,cabo dmx,impedancia,110 ohms,piscando,instavel,xlr,dmx",
    severity: "media",
    sourceName: "Sweetwater - DMX Troubleshooting Guide",
    sourceUrl: "https://www.sweetwater.com/sweetcare/articles/dmx-troubleshooting-guide/",
    sortOrder: 34,
  },
  {
    id: '70000000-0000-4000-8000-000000000035',
    slug: "par-led-nao-responde-mesa-modo-canais",
    sectorSlug: "iluminacao",
    title: "PAR LED não responde à mesa ou fica preso em uma cor",
    problemSummary: "O refletor PAR LED funciona sozinho, mas ignora a mesa, responde errado ou mostra cores trocadas por endereço ou modo de canais diferente do patch.",
    steps: [
      "Teste uma cor fixa no modo autônomo do refletor; se acender, o problema é de controle DMX.",
      "Tire o refletor da corrente e ligue-o direto na mesa com um cabo DMX bom.",
      "Coloque o refletor em modo DMX e ligue a mesa na entrada DMX IN.",
      "Confira se o endereço inicial e o modo de canais do refletor são iguais aos do patch da mesa.",
      "Suba o dimmer do refletor e uma cor; confira o canal de strobo/shutter se houver.",
      "Se as cores saírem erradas, compare a tabela de canais do manual com o perfil escolhido na mesa.",
      "Religue a corrente um aparelho por vez para achar onde o problema volta.",
    ],
    tips: [
      "Anote endereço e modo de canais antes de fazer reset de fábrica.",
    ],
    equipmentKeywords: ["par led", "mesa de luz", "dmx", "refletor"],
    keywords: "par led,nao responde,dmx,endereco,modo de canais,3 canais,7 canais,patch,perfil,cor errada",
    severity: "media",
    sourceName: "Kimu Lighting - LED PAR Light Troubleshooting for Power, DMX and Flickering Issues",
    sourceUrl: "https://www.kimulighting.com/led-par-light-troubleshooting-fixes.html",
    sortOrder: 35,
  },
  {
    id: '70000000-0000-4000-8000-000000000036',
    slug: "enderecos-dmx-sobrepostos-refletores",
    sectorSlug: "iluminacao",
    title: "Refletores DMX reagindo juntos ou com comandos misturados (endereços sobrepostos)",
    problemSummary: "Dois ou mais refletores dividem a mesma faixa de canais DMX e mudam de cor, intensidade ou posição de forma misturada.",
    steps: [
      "Anote o modo de canais de cada refletor no próprio aparelho e no patch da mesa.",
      "Para cada refletor, calcule o último canal: endereço inicial + quantidade de canais - 1.",
      "Ordene os refletores por endereço e veja se alguma faixa invade a outra.",
      "Reenderece os refletores para faixas que não se sobreponham.",
      "Deixe folgas de canais para futuros aparelhos ou troca de modo.",
      "Teste um grupo por vez e confirme que os vizinhos não reagem.",
    ],
    tips: [
      "Refletores iguais no mesmo modo podem compartilhar endereço quando devem fazer exatamente a mesma coisa.",
    ],
    equipmentKeywords: ["refletor dmx", "moving head", "par led", "mesa de luz"],
    keywords: "dmx,endereco,sobreposto,overlap,canais,modo,patch,universo,conflito",
    severity: "media",
    sourceName: "Y-Link - DMX Start Address Overlap Checklist",
    sourceUrl: "https://www.y-link.no/en/guides/dmx-start-address-overlap-checklist",
    sortOrder: 36,
  },
  {
    id: '70000000-0000-4000-8000-000000000037',
    slug: "moving-head-pan-tilt-invertido",
    sectorSlug: "iluminacao",
    title: "Moving head com pan ou tilt invertido em relação aos outros",
    problemSummary: "Um moving head se move ao contrário dos demais quando todos são selecionados juntos, por estar montado ao contrário ou com inversão ativada no menu.",
    steps: [
      "Veja se o aparelho foi montado girado 180 graus em relação aos outros.",
      "Confira no menu do próprio moving head se Pan Invert ou Tilt Invert ficou ativado de outro evento.",
      "Prefira fazer a inversão no patch/configuração da mesa de luz, mantendo todos os aparelhos configurados igual fisicamente.",
      "Evite misturar inversões feitas no aparelho e na mesa.",
      "Teste selecionando todos os moving heads e movendo juntos.",
    ],
    tips: [
      "Se o aparelho está pendurado ao contrário, inverter o tilt costuma corrigir.",
    ],
    equipmentKeywords: ["moving head", "mesa de luz", "dmx"],
    keywords: "moving head,pan,tilt,invertido,invert,montagem,patch,mesa de luz",
    severity: "baixa",
    sourceName: "On Stage Lighting - Pan & Tilt Invert",
    sourceUrl: "https://www.onstagelighting.co.uk/console-programming/pan-tilt-invert/",
    sortOrder: 37,
  },
  {
    id: '70000000-0000-4000-8000-000000000038',
    slug: "moving-head-nao-responde-dmx-chicote-interno",
    sectorSlug: "iluminacao",
    title: "Moving head não responde ao DMX",
    problemSummary: "Moving head liga e faz o reset, mas não responde aos comandos da mesa; além de endereço e modo, pode haver cabo interno (chicote) solto.",
    steps: [
      "Confira endereço, modo de canais e se o aparelho está em modo DMX.",
      "Teste com outro cabo DMX e ligue o aparelho direto na mesa.",
      "Dê ao moving head ao lado o mesmo endereço para saber se o problema é do aparelho ou da configuração.",
      "Verifique se o sinal DMX chega até ele testando outro aparelho na mesma posição da linha.",
      "Se tudo estiver certo e ele continuar sem responder, encaminhe para assistência técnica: em casos relatados, o chicote interno da base estava desconectado.",
    ],
    tips: [
      "Não abra o aparelho se ele estiver na garantia; procure assistência.",
    ],
    equipmentKeywords: ["moving head", "dmx", "mesa de luz", "cabo dmx"],
    keywords: "moving head,nao responde,dmx,chicote,conector interno,endereco,modo,manutencao",
    severity: "media",
    sourceName: "r/lightingdesign - Robe BMFL Spot Not Responding to DMX SOLVED!",
    sourceUrl: "https://www.reddit.com/r/lightingdesign/comments/1bwl041/robe_bmfl_spot_not_responding_to_dmx_solved",
    sortOrder: 38,
  },
  {
    id: '70000000-0000-4000-8000-000000000039',
    slug: "luz-led-piscando-na-camera-transmissao-pwm",
    sectorSlug: "iluminacao",
    title: "Luzes LED piscando ou com faixas apenas na câmera da transmissão",
    problemSummary: "Os LEDs parecem normais a olho nu, mas na câmera aparecem faixas ou piscadas por causa do escurecimento PWM e da velocidade do obturador.",
    steps: [
      "Confirme se a piscada aparece só na câmera; se aparecer a olho nu, investigue sinal DMX, energia ou cabos.",
      "Na câmera, aumente o tempo de exposição (obturador mais lento), testando valores como 1/100 ou 1/50 s até as faixas sumirem.",
      "Use obturador próximo de 1/50 a 1/60 s em vez de velocidades muito rápidas.",
      "Se a imagem ficar clara demais, reduza a exposição pela abertura ou filtro ND, não pelo obturador.",
      "Evite deixar os LEDs muito dimerizados (5% a 20%), onde a piscada fica mais visível; aumente o nível da luz e compense na câmera.",
      "Grave um vídeo curto de teste e veja em tela grande, principalmente nas cenas mais escuras.",
    ],
    tips: [
      "Ao comprar refletores para palco filmado, peça a frequência PWM; acima de cerca de 2 kHz os problemas na câmera são raros.",
    ],
    equipmentKeywords: ["refletor led", "fita led", "camera", "transmissao"],
    keywords: "led,piscando,flicker,camera,pwm,obturador,shutter,faixas,transmissao,dimerizado",
    severity: "media",
    sourceName: "ENTTEC Support - Why Do LEDs Flicker on Camera? PWM, Shutter Speed, and How to Fix It",
    sourceUrl: "https://support.enttec.com/pixel/pixel-general-knowledge/why-do-leds-flicker-on-camera",
    sortOrder: 39,
  },
  {
    id: '70000000-0000-4000-8000-000000000040',
    slug: "transmissao-cai-quando-congregacao-usa-wifi",
    sectorSlug: "redes-e-internet",
    title: "Transmissão cai ou trava quando a congregação usa o Wi-Fi",
    problemSummary: "A live fica instável no domingo porque o computador da transmissão divide o mesmo Wi-Fi e a mesma internet com celulares dos visitantes.",
    steps: [
      "Ligue o computador da transmissão ao roteador por cabo de rede, não por Wi-Fi.",
      "Separe as redes: uma rede para equipe/produção, uma para visitantes (somente internet) e, se possível, uma para dispositivos da igreja.",
      "Configure o Wi-Fi de visitantes para não acessar equipamentos internos.",
      "No roteador, ative QoS e dê prioridade máxima ao computador da transmissão.",
      "Limite a banda do Wi-Fi de visitantes se o roteador permitir.",
      "Teste durante um culto com a igreja cheia.",
    ],
    tips: [
      "A maioria dos problemas de Wi-Fi em igreja é de capacidade e disputa de banda, não de cobertura.",
    ],
    equipmentKeywords: ["roteador", "wi-fi", "computador de transmissao", "cabo de rede", "access point"],
    keywords: "wifi,congregacao,visitantes,transmissao,cai,travando,cabo de rede,vlan,segmentacao,qos",
    severity: "alta",
    sourceName: "The UniFi Nerds - Church WiFi That Works: Streaming & Guest Access",
    sourceUrl: "https://unifinerds.com/church-wifi-streaming-guest-access-full-campus-coverage/",
    sortOrder: 40,
  },
  {
    id: '70000000-0000-4000-8000-000000000041',
    slug: "transmissao-caindo-sempre-mesmo-horario-congestionamento",
    sectorSlug: "redes-e-internet",
    title: "Transmissão caindo sempre no mesmo horário do culto",
    problemSummary: "A live cai ou perde quadros em um horário fixo porque outros aparelhos da igreja consomem a internet ao mesmo tempo.",
    steps: [
      "Anote o horário em que a transmissão cai e veja quais aparelhos usam a internet nesse momento (tablets, câmeras, backups, Wi-Fi de visitantes).",
      "Teste a velocidade de upload em condições reais de culto.",
      "Ligue o computador da transmissão por cabo de rede.",
      "Ajuste bitrate, CBR e keyframe de 2 segundos conforme o upload disponível.",
      "No roteador, configure QoS dando prioridade ao computador da transmissão.",
      "Pause sincronizações, downloads e backups durante o culto.",
    ],
    tips: [
      "Mantenha o uso de CPU do computador abaixo de 80% e feche programas desnecessários.",
    ],
    equipmentKeywords: ["roteador", "internet", "computador de transmissao", "switch"],
    keywords: "transmissao,caindo,horario,congestionamento,qos,upload,cabo,rede,domingo",
    severity: "alta",
    sourceName: "DCMM - Church Streaming Problems: Why Your Feed Keeps Dropping",
    sourceUrl: "https://dcmm.pro/church-streaming-problems-troubleshooting-guide/",
    sortOrder: 41,
  },
  {
    id: '70000000-0000-4000-8000-000000000042',
    slug: "xr18-x32-app-tablet-desconectando-wifi",
    sectorSlug: "redes-e-internet",
    title: "App de controle da mesa digital (XR18/X32) desconectando do Wi-Fi",
    problemSummary: "O tablet ou celular perde a conexão com a mesa digital durante a operação, ou o app não encontra a mesa.",
    steps: [
      "Confira se a mesa está ligada e se o tablet está na mesma rede da mesa.",
      "Veja o IP da mesa: se aparecer 0.0.0.0 ou 169.x.x.x, ela não recebeu IP; reinicie o roteador.",
      "Se necessário, defina um IP fixo para a mesa e adicione a mesa manualmente pelo IP no app.",
      "Se a conexão cai durante o uso, aproxime o tablet do roteador.",
      "Ligue a mesa ao roteador por cabo de rede sempre que possível.",
      "Use um roteador dedicado para a mesa, separado do Wi-Fi de visitantes e de outros aparelhos.",
      "Afaste fontes de interferência, como micro-ondas, e reduza a quantidade de aparelhos na mesma rede.",
    ],
    tips: [
      "O Wi-Fi interno de mesas como a XR18 costuma cair quando muitos celulares estão por perto; um roteador externo é mais estável.",
    ],
    equipmentKeywords: ["behringer xr18", "x32", "tablet", "roteador", "wi-fi", "aplicativo de mixagem"],
    keywords: "xr18,x32,app,tablet,desconectando,wifi,ip,dhcp,roteador dedicado,mixing station,x air",
    severity: "alta",
    sourceName: "WorshipMetrics - Behringer XR18 Not Connecting: App and Network Troubleshooting",
    sourceUrl: "https://worshipmetrics.com/kb/mixers/behringer/behringer-xr18-troubleshooting/",
    sortOrder: 42,
  },
  {
    id: '70000000-0000-4000-8000-000000000043',
    slug: "dante-audio-falhando-configuracao-switch",
    sectorSlug: "redes-e-internet",
    title: "Áudio Dante com falhas, estalos ou equipamentos sumindo da rede",
    problemSummary: "O áudio pela rede Dante apresenta cliques, cortes ou dispositivos que desaparecem por causa de configurações do switch e da rede.",
    steps: [
      "Confira se todas as portas do caminho são gigabit; uma porta de 100 Mbps prejudica o Dante.",
      "Desative recursos de economia de energia (Energy Efficient Ethernet / green ethernet) no switch.",
      "Ative QoS com prioridade para o áudio.",
      "Ative IGMP snooping quando houver multicast, para o tráfego ir só para quem pediu.",
      "Deixe todos os dispositivos em 48 kHz/24 bits.",
      "Defina manualmente o clock master, de preferência a mesa principal.",
      "Separe a rede de áudio da rede do escritório e use cabos Cat5e/Cat6 com até 100 m por trecho.",
    ],
    tips: [
      "Switches simples sem gerenciamento podem funcionar em sistemas pequenos, mas redes maiores pedem switch gerenciável configurado.",
    ],
    equipmentKeywords: ["dante", "switch", "mesa digital", "cabo de rede", "stage box"],
    keywords: "dante,rede,estalos,falhas,igmp snooping,green ethernet,qos,gigabit,clock,48khz",
    severity: "alta",
    sourceName: "Relacart - Dante Audio Dropouts: Eight Network Settings to Check First",
    sourceUrl: "https://www.relacart.com/news/dante-audio-dropouts-network-settings.html",
    sortOrder: 43,
  },
  {
    id: '70000000-0000-4000-8000-000000000044',
    slug: "cabo-rede-limitado-100mbps-conector-rj45",
    sectorSlug: "redes-e-internet",
    title: "Cabo de rede limitado a 100 Mbps ou com conexão instável",
    problemSummary: "Um cabo de rede crimpado manualmente negocia só 100 Mbps ou cai, geralmente por conector RJ45 mal crimpado ou ordem de fios errada.",
    steps: [
      "Veja no computador ou switch se o link está em 100 Mbps em vez de 1 Gbps.",
      "Teste com um cabo pronto de fábrica; se ele der 1 Gbps, o problema está no cabo crimpado.",
      "Confira a ordem dos fios nas duas pontas (padrão T568A ou T568B, o mesmo nas duas pontas).",
      "Corte o conector suspeito e crimpe novamente, garantindo que todos os fios cheguem até o fim do conector.",
      "Prefira tomadas keystone e patch cords prontos em instalações fixas.",
      "Teste novamente a velocidade.",
    ],
    tips: [
      "Gigabit precisa dos 8 fios bem conectados; um fio com mau contato derruba para 100 Mbps.",
    ],
    equipmentKeywords: ["cabo de rede", "conector rj45", "switch", "roteador"],
    keywords: "cabo de rede,rj45,100 mbps,gigabit,crimpagem,terminacao,cat5e,cat6,link instavel",
    severity: "media",
    sourceName: "r/HomeNetworking - \"Ethernet dropped to 100Mbps\" - an update (resolvido recrimpando)",
    sourceUrl: "https://www.reddit.com/r/HomeNetworking/comments/1nhkr80/ethernet_dropped_to_100mbps_an_update/",
    sortOrder: 44,
  },
  {
    id: '70000000-0000-4000-8000-000000000045',
    slug: "rede-igreja-duplo-nat-dois-roteadores",
    sectorSlug: "redes-e-internet",
    title: "Dois roteadores na igreja causando duplo NAT e aparelhos que não se encontram",
    problemSummary: "Quando o modem/roteador da operadora e outro roteador fazem NAT ao mesmo tempo, aparelhos em redes diferentes podem não se descobrir (mesa, celular do Holyrics, câmeras).",
    steps: [
      "Veja se há dois roteadores em sequência: o da operadora e outro roteador ou sistema mesh.",
      "Entre no segundo roteador e veja o IP da WAN; se for um IP privado (192.168.x.x, 10.x.x.x, 172.16-31.x.x), há outra camada de NAT.",
      "Deixe apenas um aparelho fazendo roteamento/NAT.",
      "Se quiser que o seu roteador controle a rede, coloque o equipamento da operadora em modo bridge.",
      "Se o equipamento da operadora precisar continuar como roteador, coloque o segundo roteador em modo ponto de acesso (AP).",
      "Lembre que IP na faixa 100.64.x.x pode ser CGNAT da operadora, que não se resolve mudando o roteador.",
    ],
    tips: [
      "Switch e access point não fazem NAT; dois nomes de Wi-Fi não significam duplo NAT.",
    ],
    equipmentKeywords: ["roteador", "modem", "ont", "wi-fi", "switch"],
    keywords: "duplo nat,double nat,roteador,modem,bridge,modo ponto de acesso,rede,descoberta",
    severity: "media",
    sourceName: "RottenWiFi - Can You Fix Double NAT? Bridge Mode, AP Mode and CGNAT",
    sourceUrl: "https://rottenwifi.com/can-you-fix-double-nat-how-to-diagnose-and-remove-it/",
    sortOrder: 45,
  },
  {
    id: '70000000-0000-4000-8000-000000000046',
    slug: "mesa-xr18-cabeada-desconectando-dhcp-switch",
    sectorSlug: "redes-e-internet",
    title: "Mesa XR18 ligada por cabo de rede desconectando direto",
    problemSummary: "A XR18 conectada por cabo a um switch perde a conexão com o computador repetidamente, por falta de servidor DHCP, conflito de IP, cabo ou switch com defeito.",
    steps: [
      "Verifique se existe um servidor DHCP na rede (normalmente o roteador). Um switch comum não distribui IP.",
      "Se a rede tiver roteador, deixe a XR18 em DHCP (cliente), não em DHCP Server.",
      "Se a rede for isolada, só com switch, configure a XR18 como DHCP Server ou use IPs fixos compatíveis.",
      "Confira se não há outro aparelho com IP fixo dentro da faixa do DHCP (conflito de IP).",
      "Troque os cabos de rede e mude a porta do switch.",
      "Se continuar, teste outro switch.",
      "Compare os endereços IP do computador, da mesa e de outro aparelho para confirmar que estão na mesma faixa.",
    ],
    tips: [
      "Reinicie a mesa e o software depois de mudar o modo de rede.",
    ],
    equipmentKeywords: ["behringer xr18", "switch", "roteador", "cabo de rede", "computador"],
    keywords: "xr18,desconectando,dhcp,ip,conflito,switch,cabo de rede,ethernet,x air edit",
    severity: "media",
    sourceName: "The Unofficial Behringer Forums - XR18 Connection Constantly Dropping",
    sourceUrl: "https://behringer.world/viewtopic.php?t=1737",
    sortOrder: 46,
  },
];

export function normalizeKnowledgeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const KNOWLEDGE_STOPWORDS = new Set([
  'para', 'pela', 'pelo', 'como', 'quando', 'onde', 'esta', 'este', 'isso', 'esse', 'essa', 'mais', 'muito',
  'depois', 'antes', 'durante', 'porque', 'sobre', 'entre', 'sem', 'com', 'nao', 'que', 'uma', 'uns', 'dos',
  'das', 'nos', 'nas', 'por', 'foi', 'ser', 'tem', 'fica', 'ficou', 'meu', 'minha', 'culto', 'igreja',
  'problema', 'the', 'and', 'esta', 'estao', 'ele', 'ela', 'mas', 'nem', 'aos', 'num', 'numa', 'seu', 'sua',
]);

export function knowledgeQueryTokens(query: string): string[] {
  return [...new Set(normalizeKnowledgeText(query).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !KNOWLEDGE_STOPWORDS.has(w)))];
}

/** Casos curados de um setor (slug do setor, ex.: "sonorizacao"). */
export function getCuratedKnowledgeBySector(
  sectorSlug: string,
  cases: readonly CuratedKnowledgeCase[] = CURATED_WEB_KNOWLEDGE,
): CuratedKnowledgeCase[] {
  const slug = sectorSlug.trim().toLowerCase();
  return cases.filter((c) => c.sectorSlug === slug).sort((a, b) => a.sortOrder - b.sortOrder);
}

export interface ScoredCuratedKnowledgeCase {
  item: CuratedKnowledgeCase;
  score: number;
}

/**
 * Busca casos curados por texto livre. Sem consulta, devolve todos (do setor, se informado).
 * Casos do setor informado recebem um pequeno bônus, mas casos de outros setores também podem aparecer.
 */
export function searchCuratedKnowledgeScored(
  query: string,
  sectorSlug?: string | null,
  cases: readonly CuratedKnowledgeCase[] = CURATED_WEB_KNOWLEDGE,
  options: { restrictToSector?: boolean } = {},
): ScoredCuratedKnowledgeCase[] {
  const sector = sectorSlug?.trim().toLowerCase() || null;
  let pool = [...cases];
  if (sector && options.restrictToSector) pool = pool.filter((c) => c.sectorSlug === sector);
  const tokens = knowledgeQueryTokens(query ?? '');
  if (tokens.length === 0) {
    if (sector) pool = pool.filter((c) => c.sectorSlug === sector);
    return pool
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({ item, score: 0 }));
  }
  const phrase = normalizeKnowledgeText(query ?? '').trim();
  const scored: ScoredCuratedKnowledgeCase[] = [];
  for (const item of pool) {
    const title = normalizeKnowledgeText(item.title);
    const keywords = normalizeKnowledgeText([item.keywords, ...item.equipmentKeywords].join(' '));
    const summary = normalizeKnowledgeText(item.problemSummary);
    const body = normalizeKnowledgeText([...item.steps, ...item.tips].join(' '));
    let score = 0;
    for (const t of tokens) {
      if (title.includes(t)) score += 4;
      if (keywords.includes(t)) score += 3;
      if (summary.includes(t)) score += 2;
      if (body.includes(t)) score += 1;
    }
    if (phrase.length >= 5 && title.includes(phrase)) score += 4;
    if (score <= 0) continue;
    if (sector && item.sectorSlug === sector) score += 2;
    scored.push({ item, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.item.sortOrder - b.item.sortOrder);
}

export function searchCuratedKnowledge(
  query: string,
  sectorSlug?: string | null,
  cases: readonly CuratedKnowledgeCase[] = CURATED_WEB_KNOWLEDGE,
  options: { restrictToSector?: boolean; limit?: number } = {},
): CuratedKnowledgeCase[] {
  const result = searchCuratedKnowledgeScored(query, sectorSlug, cases, options).map((x) => x.item);
  return options.limit ? result.slice(0, options.limit) : result;
}

/** Melhores casos curados para enriquecer prompts da IA (somente com alguma correspondência real). */
export function findTopCuratedKnowledgeForPrompt(
  query: string,
  sectorSlug?: string | null,
  limit = 3,
  cases: readonly CuratedKnowledgeCase[] = CURATED_WEB_KNOWLEDGE,
): CuratedKnowledgeCase[] {
  return searchCuratedKnowledgeScored(query, sectorSlug, cases)
    .filter((x) => x.score >= 4)
    .slice(0, limit)
    .map((x) => x.item);
}
