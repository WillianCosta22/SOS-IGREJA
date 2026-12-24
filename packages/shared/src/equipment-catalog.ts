import { SEED_IDS } from './catalog-seed.js';

const CATALOG_TS = '2026-12-24T12:00:00.000Z';

export interface EquipmentCatalogDTO {
  id: string;
  sectorId: string;
  slug: string;
  name: string;
  category: string;
  /** Palavras-chave separadas por vírgula, em minúsculas e sem acento, para detecção automática. */
  keywords: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

type SectorKey = keyof typeof SEED_IDS.sectors;

interface CatalogEntry {
  sector: SectorKey;
  slug: string;
  name: string;
  category: string;
  keywords: string;
}

const ENTRIES: CatalogEntry[] = [
  // ---------------- Sonorização ----------------
  { sector: 'sonorizacao', slug: 'microfone-sem-fio', name: 'Microfone sem fio (bastão / lapela / headset)', category: 'Microfones', keywords: 'microfone sem fio,sem fio,bastao,lapela,headset,head set,microfone de cabeca,uhf,transmissor,bodypack' },
  { sector: 'sonorizacao', slug: 'microfone-com-fio', name: 'Microfone com fio (dinâmico / condensador)', category: 'Microfones', keywords: 'microfone com fio,microfone,mic,dinamico,condensador,sm58,microfone de pulpito,gooseneck' },
  { sector: 'sonorizacao', slug: 'mesa-de-som', name: 'Mesa de som (Console / Mixer)', category: 'Áudio e mixagem', keywords: 'mesa de som,mesa,console,mixer,mixagem,canal da mesa,behringer,soundcraft,yamaha mg,x32,ui24' },
  { sector: 'sonorizacao', slug: 'teclado-piano-digital', name: 'Teclado / Piano digital', category: 'Instrumentos musicais', keywords: 'teclado,piano,piano digital,nord,yamaha,roland,korg,sintetizador,teclas,keyboard,arranjador,controlador midi' },
  { sector: 'sonorizacao', slug: 'violao', name: 'Violão', category: 'Instrumentos musicais', keywords: 'violao,violão,violao eletroacustico,captador do violao,cordas de aco,nylon' },
  { sector: 'sonorizacao', slug: 'guitarra-pedaleira', name: 'Guitarra / Pedaleira', category: 'Instrumentos musicais', keywords: 'guitarra,pedaleira,pedal,pedais,amplificador de guitarra,cubo de guitarra,drive' },
  { sector: 'sonorizacao', slug: 'contrabaixo', name: 'Contrabaixo', category: 'Instrumentos musicais', keywords: 'contrabaixo,baixo,baixo eletrico,amplificador de baixo,cubo de baixo' },
  { sector: 'sonorizacao', slug: 'bateria', name: 'Bateria (eletrônica ou microfones)', category: 'Instrumentos musicais', keywords: 'bateria,bateria eletronica,bateria acustica,microfones de bateria,caixa da bateria,bumbo,pratos,modulo da bateria' },
  { sector: 'sonorizacao', slug: 'direct-box', name: 'Direct Box (DI)', category: 'Áudio e mixagem', keywords: 'direct box,direct,di box,caixa direta,directbox' },
  { sector: 'sonorizacao', slug: 'caixa-de-som-pa', name: 'Caixa de som / Sistema PA', category: 'Áudio e mixagem', keywords: 'caixa de som,caixa,caixas,pa,sistema de som,line array,caixa amplificada,caixa ativa,caixa passiva,alto falante' },
  { sector: 'sonorizacao', slug: 'retorno-monitor-iem', name: 'Retorno de palco / Monitor In-Ear (IEM)', category: 'Áudio e mixagem', keywords: 'retorno,retorno de palco,monitor,monitor de palco,in ear,inear,iem,fone de retorno,ponto' },
  { sector: 'sonorizacao', slug: 'amplificador-potencia', name: 'Amplificador / Potência', category: 'Áudio e mixagem', keywords: 'amplificador,potencia,amplificador de potencia,power' },
  { sector: 'sonorizacao', slug: 'interface-de-audio', name: 'Interface de áudio', category: 'Áudio e mixagem', keywords: 'interface de audio,interface,placa de som,behringer umc,focusrite' },
  { sector: 'sonorizacao', slug: 'cabos-de-audio', name: 'Cabos de áudio (XLR / P10 / P2 / RCA)', category: 'Cabos e conexões', keywords: 'cabo de audio,cabo,cabos,xlr,canon,p10,p2,rca,cabo p10,cabo xlr,conector' },
  { sector: 'sonorizacao', slug: 'medusa-snake-stagebox', name: 'Medusa / Snake / Stagebox digital', category: 'Cabos e conexões', keywords: 'medusa,snake,stagebox,stage box,multicabo' },

  // ---------------- Transmissão ----------------
  { sector: 'transmissao', slug: 'camera-filmadora-live', name: 'Câmera / Filmadora da live', category: 'Vídeo e transmissão', keywords: 'camera da live,filmadora,camera de video,camera,filmagem,live' },
  { sector: 'transmissao', slug: 'placa-de-captura', name: 'Placa de captura (HDMI / USB)', category: 'Vídeo e transmissão', keywords: 'placa de captura,captura,capture,hdmi usb' },
  { sector: 'transmissao', slug: 'software-transmissao-obs', name: 'Software de transmissão (OBS Studio / vMix)', category: 'Vídeo e transmissão', keywords: 'obs,obs studio,vmix,software de transmissao,streamyard,cena,cenas' },
  { sector: 'transmissao', slug: 'computador-transmissao', name: 'Computador de transmissão', category: 'Vídeo e transmissão', keywords: 'computador de transmissao,computador da live,pc da live,notebook da live,computador obs,pc obs' },
  { sector: 'transmissao', slug: 'switcher-de-video', name: 'Switcher de vídeo (ATEM / Mesa de corte)', category: 'Vídeo e transmissão', keywords: 'switcher,atem,mesa de corte,mesa de video,corte de camera,blackmagic' },
  { sector: 'transmissao', slug: 'audio-da-transmissao', name: 'Áudio da transmissão (Interface / Saída da mesa)', category: 'Vídeo e transmissão', keywords: 'audio da transmissao,audio da live,som da live,som da transmissao,saida da mesa' },
  { sector: 'transmissao', slug: 'cabos-de-video', name: 'Cabos de vídeo (HDMI / SDI)', category: 'Cabos e conexões', keywords: 'cabo de video,sdi,cabo sdi,hdmi da camera' },

  // ---------------- Projeção ----------------
  { sector: 'projecao', slug: 'projetor-datashow', name: 'Projetor / Datashow', category: 'Projeção', keywords: 'projetor,datashow,data show,projetor multimidia,lampada do projetor' },
  { sector: 'projecao', slug: 'painel-led-telao', name: 'Painel de LED / Telão', category: 'Projeção', keywords: 'painel de led,painel led,telao,telão,tela de projecao,videowall' },
  { sector: 'projecao', slug: 'tv-retorno-monitor-letras', name: 'TV de retorno / Monitor de letras', category: 'Projeção', keywords: 'tv de retorno,monitor de letras,tv de letras,retorno de letras,tv do palco,monitor do palco' },
  { sector: 'projecao', slug: 'computador-projecao', name: 'Computador de projeção', category: 'Projeção', keywords: 'computador de projecao,computador da projecao,pc da projecao,notebook da projecao,computador das letras' },
  { sector: 'projecao', slug: 'software-projecao', name: 'Software de projeção (Holyrics / ProPresenter / EasyWorship)', category: 'Projeção', keywords: 'holyrics,propresenter,easyworship,software de projecao,letras,slides,louvorja' },
  { sector: 'projecao', slug: 'conversor-divisor-hdmi', name: 'Conversor / Divisor / Cabo HDMI', category: 'Cabos e conexões', keywords: 'hdmi,cabo hdmi,divisor hdmi,splitter hdmi,conversor hdmi,adaptador hdmi,vga' },

  // ---------------- Fotografia ----------------
  { sector: 'fotografia', slug: 'camera-fotografica', name: 'Câmera fotográfica (DSLR / Mirrorless)', category: 'Fotografia', keywords: 'camera fotografica,dslr,mirrorless,maquina fotografica,canon,nikon,sony,camera' },
  { sector: 'fotografia', slug: 'lente', name: 'Lente', category: 'Fotografia', keywords: 'lente,objetiva,lente da camera' },
  { sector: 'fotografia', slug: 'cartao-de-memoria', name: 'Cartão de memória (SD / CF)', category: 'Fotografia', keywords: 'cartao de memoria,cartao sd,cartao,sd,cf,microsd' },
  { sector: 'fotografia', slug: 'bateria-carregador-camera', name: 'Bateria / Carregador', category: 'Fotografia', keywords: 'bateria da camera,bateria,carregador' },
  { sector: 'fotografia', slug: 'flash-iluminador', name: 'Flash / Iluminador contínuo', category: 'Fotografia', keywords: 'flash,iluminador,luz continua,softbox' },
  { sector: 'fotografia', slug: 'tripe-gimbal', name: 'Tripé / Gimbal', category: 'Fotografia', keywords: 'tripe,tripé,gimbal,estabilizador,monope' },

  // ---------------- Iluminação ----------------
  { sector: 'iluminacao', slug: 'refletor-par-led', name: 'Refletor LED (PAR LED)', category: 'Iluminação', keywords: 'refletor,refletor led,par led,parled,canhao de luz,luz de palco' },
  { sector: 'iluminacao', slug: 'moving-head', name: 'Moving Head', category: 'Iluminação', keywords: 'moving head,moving,movimentacao,cabeca movel' },
  { sector: 'iluminacao', slug: 'mesa-dmx', name: 'Mesa DMX / Controladora de luz', category: 'Iluminação', keywords: 'mesa dmx,mesa de luz,controladora de luz,controladora dmx,freestyler' },
  { sector: 'iluminacao', slug: 'cabo-dmx-splitter', name: 'Cabo DMX / Splitter', category: 'Iluminação', keywords: 'cabo dmx,dmx,splitter dmx' },
  { sector: 'iluminacao', slug: 'barra-fita-led', name: 'Barra / Fita de LED', category: 'Iluminação', keywords: 'barra de led,barra led,fita de led,fita led,ribaltas,ribaltas led' },
  { sector: 'iluminacao', slug: 'dimmer-fonte', name: 'Dimmer / Fonte de energia', category: 'Iluminação', keywords: 'dimmer,rack dimmer,fonte de energia,fonte' },

  // ---------------- Redes e internet ----------------
  { sector: 'redes', slug: 'roteador-wifi', name: 'Roteador Wi-Fi', category: 'Rede e internet', keywords: 'roteador,wi-fi,wifi,wi fi,roteador wifi' },
  { sector: 'redes', slug: 'switch-de-rede', name: 'Switch de rede', category: 'Rede e internet', keywords: 'switch de rede,switch,hub' },
  { sector: 'redes', slug: 'modem-link-internet', name: 'Modem / Link de internet', category: 'Rede e internet', keywords: 'modem,link de internet,internet,operadora,fibra,provedor' },
  { sector: 'redes', slug: 'cabo-de-rede', name: 'Cabo de rede (RJ45)', category: 'Rede e internet', keywords: 'cabo de rede,rj45,rj-45,ethernet,cabo lan' },
  { sector: 'redes', slug: 'access-point-repetidor', name: 'Access Point / Repetidor', category: 'Rede e internet', keywords: 'access point,repetidor,ponto de acesso,extensor de wifi' },
];

export const SEED_EQUIPMENT_CATALOG: EquipmentCatalogDTO[] = ENTRIES.map((e, index) => ({
  id: '60000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
  sectorId: SEED_IDS.sectors[e.sector],
  slug: e.slug,
  name: e.name,
  category: e.category,
  keywords: e.keywords,
  sortOrder: index + 1,
  isActive: true,
  createdAt: CATALOG_TS,
}));

/** Normaliza texto para comparação: minúsculas, sem acentos e com espaços simples. */
export function normalizeEquipmentText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface EquipmentDetection {
  equipment: EquipmentCatalogDTO;
  /** true quando o equipamento detectado pertence a outro setor (sugere trocar o setor). */
  otherSector: boolean;
  matchedKeyword: string;
}

/**
 * Detecta o equipamento citado em um texto (título/descrição/equipamento digitado)
 * usando as palavras-chave do catálogo. Prefere o setor selecionado; se nada casar
 * no setor, procura nos demais setores (otherSector = true). Casa a palavra-chave
 * mais longa (mais específica) e respeita limites de palavra.
 */
export function detectEquipmentFromText(
  text: string,
  catalog: EquipmentCatalogDTO[] = SEED_EQUIPMENT_CATALOG,
  sectorId?: string | null,
): EquipmentDetection | null {
  const haystack = ' ' + normalizeEquipmentText(text) + ' ';
  if (haystack.trim().length < 2) return null;

  const findBest = (items: EquipmentCatalogDTO[]) => {
    let best: { equipment: EquipmentCatalogDTO; keyword: string; score: number } | null = null;
    for (const item of items) {
      if (!item.isActive) continue;
      const kws = item.keywords.split(',').map((k) => normalizeEquipmentText(k)).filter(Boolean);
      const nameKey = normalizeEquipmentText(item.name.split('(')[0]);
      if (nameKey) kws.push(nameKey);
      for (const kw of kws) {
        if (kw.length < 2) continue;
        if (!haystack.includes(' ' + kw + ' ')) continue;
        const score = kw.length * 10 + (kw.includes(' ') ? 5 : 0);
        if (!best || score > best.score) best = { equipment: item, keyword: kw, score };
      }
    }
    return best;
  };

  if (sectorId) {
    const inSector = findBest(catalog.filter((c) => c.sectorId === sectorId));
    if (inSector) return { equipment: inSector.equipment, otherSector: false, matchedKeyword: inSector.keyword };
  }
  const any = findBest(sectorId ? catalog.filter((c) => c.sectorId !== sectorId) : catalog);
  return any ? { equipment: any.equipment, otherSector: Boolean(sectorId), matchedKeyword: any.keyword } : null;
}

/** Título exibido de uma ocorrência: problema do catálogo, título livre, equipamento ou "Ocorrência". */
export function occurrenceDisplayTitle(
  occ: { problemId?: string | null; customProblemTitle?: string | null; equipmentName?: string | null; equipmentLabel?: string | null },
  problemTitle?: string | null,
): string {
  return (
    (occ.customProblemTitle && occ.customProblemTitle.trim()) ||
    (problemTitle && problemTitle.trim()) ||
    (occ.equipmentName && occ.equipmentName.trim()) ||
    (occ.equipmentLabel && occ.equipmentLabel.trim()) ||
    'Ocorrência'
  );
}

/** Nome do equipamento exibido (catálogo novo, texto livre antigo ou vazio). */
export function occurrenceEquipmentName(occ: {
  equipmentName?: string | null;
  equipmentLabel?: string | null;
}): string | null {
  return (occ.equipmentName && occ.equipmentName.trim()) || (occ.equipmentLabel && occ.equipmentLabel.trim()) || null;
}
