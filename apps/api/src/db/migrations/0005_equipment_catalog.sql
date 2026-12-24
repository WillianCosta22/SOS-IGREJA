-- 0005: Catálogo de equipamentos/dispositivos por setor + equipamento nas ocorrências + cancelamento
CREATE TABLE IF NOT EXISTS equipment_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_id uuid NOT NULL REFERENCES sectors(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  category text NOT NULL,
  keywords text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS equipment_catalog_sector_idx ON equipment_catalog (sector_id, sort_order);

ALTER TABLE occurrences ADD COLUMN IF NOT EXISTS equipment_catalog_id uuid REFERENCES equipment_catalog(id) ON DELETE SET NULL;
ALTER TABLE occurrences ADD COLUMN IF NOT EXISTS equipment_name text;
ALTER TABLE occurrences ADD COLUMN IF NOT EXISTS cancellation_reason text;
ALTER TABLE occurrences ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE occurrences ADD COLUMN IF NOT EXISTS cancelled_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS occurrences_equipment_catalog_idx ON occurrences (equipment_catalog_id);

-- Catálogo inicial (idempotente por slug), ligado aos setores pelo slug
INSERT INTO equipment_catalog (id, sector_id, slug, name, category, keywords, sort_order)
SELECT v.id::uuid, s.id, v.slug, v.name, v.category, v.keywords, v.sort_order
FROM (VALUES
  ('60000000-0000-4000-8000-000000000001', 'sonorizacao', 'microfone-sem-fio', 'Microfone sem fio (bastão / lapela / headset)', 'Microfones', 'microfone sem fio,sem fio,bastao,lapela,headset,head set,microfone de cabeca,uhf,transmissor,bodypack', 1),
  ('60000000-0000-4000-8000-000000000002', 'sonorizacao', 'microfone-com-fio', 'Microfone com fio (dinâmico / condensador)', 'Microfones', 'microfone com fio,microfone,mic,dinamico,condensador,sm58,microfone de pulpito,gooseneck', 2),
  ('60000000-0000-4000-8000-000000000003', 'sonorizacao', 'mesa-de-som', 'Mesa de som (Console / Mixer)', 'Áudio e mixagem', 'mesa de som,mesa,console,mixer,mixagem,canal da mesa,behringer,soundcraft,yamaha mg,x32,ui24', 3),
  ('60000000-0000-4000-8000-000000000004', 'sonorizacao', 'teclado-piano-digital', 'Teclado / Piano digital', 'Instrumentos musicais', 'teclado,piano,piano digital,nord,yamaha,roland,korg,sintetizador,teclas,keyboard,arranjador,controlador midi', 4),
  ('60000000-0000-4000-8000-000000000005', 'sonorizacao', 'violao', 'Violão', 'Instrumentos musicais', 'violao,violão,violao eletroacustico,captador do violao,cordas de aco,nylon', 5),
  ('60000000-0000-4000-8000-000000000006', 'sonorizacao', 'guitarra-pedaleira', 'Guitarra / Pedaleira', 'Instrumentos musicais', 'guitarra,pedaleira,pedal,pedais,amplificador de guitarra,cubo de guitarra,drive', 6),
  ('60000000-0000-4000-8000-000000000007', 'sonorizacao', 'contrabaixo', 'Contrabaixo', 'Instrumentos musicais', 'contrabaixo,baixo,baixo eletrico,amplificador de baixo,cubo de baixo', 7),
  ('60000000-0000-4000-8000-000000000008', 'sonorizacao', 'bateria', 'Bateria (eletrônica ou microfones)', 'Instrumentos musicais', 'bateria,bateria eletronica,bateria acustica,microfones de bateria,caixa da bateria,bumbo,pratos,modulo da bateria', 8),
  ('60000000-0000-4000-8000-000000000009', 'sonorizacao', 'direct-box', 'Direct Box (DI)', 'Áudio e mixagem', 'direct box,direct,di box,caixa direta,directbox', 9),
  ('60000000-0000-4000-8000-000000000010', 'sonorizacao', 'caixa-de-som-pa', 'Caixa de som / Sistema PA', 'Áudio e mixagem', 'caixa de som,caixa,caixas,pa,sistema de som,line array,caixa amplificada,caixa ativa,caixa passiva,alto falante', 10),
  ('60000000-0000-4000-8000-000000000011', 'sonorizacao', 'retorno-monitor-iem', 'Retorno de palco / Monitor In-Ear (IEM)', 'Áudio e mixagem', 'retorno,retorno de palco,monitor,monitor de palco,in ear,inear,iem,fone de retorno,ponto', 11),
  ('60000000-0000-4000-8000-000000000012', 'sonorizacao', 'amplificador-potencia', 'Amplificador / Potência', 'Áudio e mixagem', 'amplificador,potencia,amplificador de potencia,power', 12),
  ('60000000-0000-4000-8000-000000000013', 'sonorizacao', 'interface-de-audio', 'Interface de áudio', 'Áudio e mixagem', 'interface de audio,interface,placa de som,behringer umc,focusrite', 13),
  ('60000000-0000-4000-8000-000000000014', 'sonorizacao', 'cabos-de-audio', 'Cabos de áudio (XLR / P10 / P2 / RCA)', 'Cabos e conexões', 'cabo de audio,cabo,cabos,xlr,canon,p10,p2,rca,cabo p10,cabo xlr,conector', 14),
  ('60000000-0000-4000-8000-000000000015', 'sonorizacao', 'medusa-snake-stagebox', 'Medusa / Snake / Stagebox digital', 'Cabos e conexões', 'medusa,snake,stagebox,stage box,multicabo', 15),
  ('60000000-0000-4000-8000-000000000016', 'transmissao', 'camera-filmadora-live', 'Câmera / Filmadora da live', 'Vídeo e transmissão', 'camera da live,filmadora,camera de video,camera,filmagem,live', 16),
  ('60000000-0000-4000-8000-000000000017', 'transmissao', 'placa-de-captura', 'Placa de captura (HDMI / USB)', 'Vídeo e transmissão', 'placa de captura,captura,capture,hdmi usb', 17),
  ('60000000-0000-4000-8000-000000000018', 'transmissao', 'software-transmissao-obs', 'Software de transmissão (OBS Studio / vMix)', 'Vídeo e transmissão', 'obs,obs studio,vmix,software de transmissao,streamyard,cena,cenas', 18),
  ('60000000-0000-4000-8000-000000000019', 'transmissao', 'computador-transmissao', 'Computador de transmissão', 'Vídeo e transmissão', 'computador de transmissao,computador da live,pc da live,notebook da live,computador obs,pc obs', 19),
  ('60000000-0000-4000-8000-000000000020', 'transmissao', 'switcher-de-video', 'Switcher de vídeo (ATEM / Mesa de corte)', 'Vídeo e transmissão', 'switcher,atem,mesa de corte,mesa de video,corte de camera,blackmagic', 20),
  ('60000000-0000-4000-8000-000000000021', 'transmissao', 'audio-da-transmissao', 'Áudio da transmissão (Interface / Saída da mesa)', 'Vídeo e transmissão', 'audio da transmissao,audio da live,som da live,som da transmissao,saida da mesa', 21),
  ('60000000-0000-4000-8000-000000000022', 'transmissao', 'cabos-de-video', 'Cabos de vídeo (HDMI / SDI)', 'Cabos e conexões', 'cabo de video,sdi,cabo sdi,hdmi da camera', 22),
  ('60000000-0000-4000-8000-000000000023', 'projecao', 'projetor-datashow', 'Projetor / Datashow', 'Projeção', 'projetor,datashow,data show,projetor multimidia,lampada do projetor', 23),
  ('60000000-0000-4000-8000-000000000024', 'projecao', 'painel-led-telao', 'Painel de LED / Telão', 'Projeção', 'painel de led,painel led,telao,telão,tela de projecao,videowall', 24),
  ('60000000-0000-4000-8000-000000000025', 'projecao', 'tv-retorno-monitor-letras', 'TV de retorno / Monitor de letras', 'Projeção', 'tv de retorno,monitor de letras,tv de letras,retorno de letras,tv do palco,monitor do palco', 25),
  ('60000000-0000-4000-8000-000000000026', 'projecao', 'computador-projecao', 'Computador de projeção', 'Projeção', 'computador de projecao,computador da projecao,pc da projecao,notebook da projecao,computador das letras', 26),
  ('60000000-0000-4000-8000-000000000027', 'projecao', 'software-projecao', 'Software de projeção (Holyrics / ProPresenter / EasyWorship)', 'Projeção', 'holyrics,propresenter,easyworship,software de projecao,letras,slides,louvorja', 27),
  ('60000000-0000-4000-8000-000000000028', 'projecao', 'conversor-divisor-hdmi', 'Conversor / Divisor / Cabo HDMI', 'Cabos e conexões', 'hdmi,cabo hdmi,divisor hdmi,splitter hdmi,conversor hdmi,adaptador hdmi,vga', 28),
  ('60000000-0000-4000-8000-000000000029', 'fotografia', 'camera-fotografica', 'Câmera fotográfica (DSLR / Mirrorless)', 'Fotografia', 'camera fotografica,dslr,mirrorless,maquina fotografica,canon,nikon,sony,camera', 29),
  ('60000000-0000-4000-8000-000000000030', 'fotografia', 'lente', 'Lente', 'Fotografia', 'lente,objetiva,lente da camera', 30),
  ('60000000-0000-4000-8000-000000000031', 'fotografia', 'cartao-de-memoria', 'Cartão de memória (SD / CF)', 'Fotografia', 'cartao de memoria,cartao sd,cartao,sd,cf,microsd', 31),
  ('60000000-0000-4000-8000-000000000032', 'fotografia', 'bateria-carregador-camera', 'Bateria / Carregador', 'Fotografia', 'bateria da camera,bateria,carregador', 32),
  ('60000000-0000-4000-8000-000000000033', 'fotografia', 'flash-iluminador', 'Flash / Iluminador contínuo', 'Fotografia', 'flash,iluminador,luz continua,softbox', 33),
  ('60000000-0000-4000-8000-000000000034', 'fotografia', 'tripe-gimbal', 'Tripé / Gimbal', 'Fotografia', 'tripe,tripé,gimbal,estabilizador,monope', 34),
  ('60000000-0000-4000-8000-000000000035', 'iluminacao', 'refletor-par-led', 'Refletor LED (PAR LED)', 'Iluminação', 'refletor,refletor led,par led,parled,canhao de luz,luz de palco', 35),
  ('60000000-0000-4000-8000-000000000036', 'iluminacao', 'moving-head', 'Moving Head', 'Iluminação', 'moving head,moving,movimentacao,cabeca movel', 36),
  ('60000000-0000-4000-8000-000000000037', 'iluminacao', 'mesa-dmx', 'Mesa DMX / Controladora de luz', 'Iluminação', 'mesa dmx,mesa de luz,controladora de luz,controladora dmx,freestyler', 37),
  ('60000000-0000-4000-8000-000000000038', 'iluminacao', 'cabo-dmx-splitter', 'Cabo DMX / Splitter', 'Iluminação', 'cabo dmx,dmx,splitter dmx', 38),
  ('60000000-0000-4000-8000-000000000039', 'iluminacao', 'barra-fita-led', 'Barra / Fita de LED', 'Iluminação', 'barra de led,barra led,fita de led,fita led,ribaltas,ribaltas led', 39),
  ('60000000-0000-4000-8000-000000000040', 'iluminacao', 'dimmer-fonte', 'Dimmer / Fonte de energia', 'Iluminação', 'dimmer,rack dimmer,fonte de energia,fonte', 40),
  ('60000000-0000-4000-8000-000000000041', 'redes-e-internet', 'roteador-wifi', 'Roteador Wi-Fi', 'Rede e internet', 'roteador,wi-fi,wifi,wi fi,roteador wifi', 41),
  ('60000000-0000-4000-8000-000000000042', 'redes-e-internet', 'switch-de-rede', 'Switch de rede', 'Rede e internet', 'switch de rede,switch,hub', 42),
  ('60000000-0000-4000-8000-000000000043', 'redes-e-internet', 'modem-link-internet', 'Modem / Link de internet', 'Rede e internet', 'modem,link de internet,internet,operadora,fibra,provedor', 43),
  ('60000000-0000-4000-8000-000000000044', 'redes-e-internet', 'cabo-de-rede', 'Cabo de rede (RJ45)', 'Rede e internet', 'cabo de rede,rj45,rj-45,ethernet,cabo lan', 44),
  ('60000000-0000-4000-8000-000000000045', 'redes-e-internet', 'access-point-repetidor', 'Access Point / Repetidor', 'Rede e internet', 'access point,repetidor,ponto de acesso,extensor de wifi', 45)
) AS v(id, sector_slug, slug, name, category, keywords, sort_order)
JOIN sectors s ON s.slug = v.sector_slug
ON CONFLICT (slug) DO NOTHING;

-- Ocorrências antigas: preserva o equipamento digitado no novo campo legível
UPDATE occurrences SET equipment_name = equipment_label WHERE equipment_name IS NULL AND equipment_label IS NOT NULL;
