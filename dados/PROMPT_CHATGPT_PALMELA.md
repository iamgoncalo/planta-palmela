# PROMPT — Website Planta Smart Homes · Palmela (Viva o Natal 2026, Largo de São João)

És engenheiro sénior de frontend e designer de produto. Constrói UM website de página única (um só index.html, HTML+CSS+JS puro, sem build, sem framework obrigatório, bibliotecas só por CDN) que mostra e controla a 100 % os sensores reais de Palmela. Tudo em português de Portugal (zero brasileirismos). Escreve sempre «Planta Smart Homes» por extenso. Horas sempre em hora de Lisboa (Europe/Lisbon).

## 1. Backend que JÁ EXISTE (não inventes outro)
Base: https://iknjjgzmkpepzctsklod.supabase.co/functions/v1/palmela
- GET /live → estado ao vivo (pedir a cada 5 s). Campos: at, aberto, people_total_est (total de pessoas, já com desconto de sobreposição), people_sum, overlap_discount, overlaps[], online, n_sensores, ultimo_dado, cobertura_m2, recinto_m2, lotacao_referencia{confortavel, movimentado, cheio}, formula_lotacao, alertas[{nivel, sensor, texto}], config[], sensors[] com: sensor_id (PAL26-01…07), grupo, zona, node_id, online, age_s, last_ts, pessoas, hist[] (últimos ~60 valores), pct, mult, div, offset, fator, ganho_todos, fator_espaco, ganho_sensor, perfil_hora, perfil_dia, thr_dbm, radius_m, window_s, max_step_pct_per_min, ema_alpha, median_n, lat, lon, x_m, y_m, z_m, cfg_ver, cfg_applied, cfg_sincronizada, last{wifi, ble, rssi_dbm, dispositivos, people_raw, people_median, people_smooth, fw}.
- GET /distil?nivel=minuto|hora|dia → linhas[{sensor_id, grupo, t, n_leituras, wifi, ble, dispositivos, disp_max, pessoas, pessoas_gravadas, fator}] e total[{t, pessoas, sensores}].
- GET /fxyzt → origem{lat, lon}, unidades, entidades[{id, camada (estatico|semi|vida), nome, tipo, versao, proveniencia (verificado|inferido), fonte, lat, lon, x_m, y_m, z_m, dx_m, dy_m, dz_m, rot_deg, rgbp, n_pontos, pontos[]}].
- GET /calendario → eventos[{id, inicio, fim, titulo, local, tipo, fonte, estado, alerta_min}].
- POST /sensor (cabeçalho x-admin-token) → calibração. Corpo: {"scope":"sensor"|"group"|"all", "key":"PAL26-07"|"teste"|"*", e qualquer um destes campos: radius_m, thr_dbm, pct, mult, div, offset, window_s, lat, lon, x_m, y_m, z_m, perfil (24 fatores por hora)}. Responde «gravado N» (N sensores afetados). O efeito no /live é imediato; a placa aplica-o em 20–75 s (cfg_sincronizada passa a true).
- O token de administrador NUNCA vai no código. A página pede-o uma vez num campo e guarda-o no localStorage do dispositivo. Sem token, a página é só de leitura.

## 2. Sensores reais (LilyGO LoRa32 868/915 MHz, Wi-Fi direto)
Contam dispositivos Wi-Fi + BLE (hashes anónimos com sal, nada pessoal). 1 linha por segundo, envio por Wi-Fi para a base de dados. Posições:
01 mercado, ponta superior · 02 mercado, ponta inferior · 03 presépio, lado do público · 04 árvores junto às rulotes de comida · 05 base da árvore de Natal · 06 dentro do bosque · 07 entre o Coreto e a Tenda (grupo «teste»).
Raio por defeito 5 m (05: 4 m). Referência Rock in Rio: 5 m ≈ −65 dBm; atualmente −75 dBm. Usa lat/lon que vêm do /live, nunca coordenadas fixas no código.

## 3. Heurística (já está no servidor; a página só mostra e controla)
pessoas = dispositivos × pct/100 × mult ÷ div × fator do espaço × perfil da hora/dia + offset → filtro de mediana (picos) → EMA α 0,3 → limite gradual ±5 %/min (nunca saltos de ~20 %) → total = soma − desconto onde os raios se sobrepõem. As filas são grupos de pessoas, nunca o contrário: o mundo é feito de pessoas.

## 4. Dados FXYZT (3 camadas)
- estático (não se mexe: palco, pórtico, coreto, bosque, comboio, WC…), guardado uma vez;
- semi (presépio, baloiço, carrossel, barraquinhas/mercado), muda por versão;
- vida (pessoas anónimas, filas como grupos), ao segundo, derivada das leituras.
Cada entidade tem muitos pontos na sua extensão total mais o centro (mesa ≥36, estrutura ≥100, presépio ~1000, pessoa: modelo leve de centenas de pontos gerado no cliente a partir do centro + pose). Cor RGBP em cada entidade. Ficheiros partilhados: palmela_fxyzt_dados.xlsx, fxyzt_entidades.csv, fxyzt_pontos.csv, fxyzt_pegadas.geojson, sensores.csv, calibracao.csv, destilacao_segundo.csv, destilacao_hora_dia.csv, calendario.csv, lotacao.csv.

## 5. Páginas (sem scroll, quase sem botões)
- Início: mapa ao vivo em ecrã inteiro (OpenStreetMap com MapLibre GL ou Leaflet, limitado ao recinto com maxBounds e sem zonas brancas). Alternar 2D (estilo jogo, tipo Pokémon) e 3D (MapLibre fill-extrusion ou three.js, muito bonito). Cada sensor com o raio real em ondas animadas; pessoas como pontos anónimos/calor dentro dos raios; estruturas da camada estática e semi. Em cima: número total grande, «atualizado às HH:MM:SS», sensores online x/7. Em baixo: barra de chat estilo ChatGPT que abre um painel lateral (respostas a partir dos dados reais do /live; LLM só se houver chave gratuita).
- Sensores: lista compacta de cartões (estado, pessoas, mini-gráfico com hist, raio, dBm, fator). Selecionar 1, vários, um grupo ou todos, e mudar raio, dBm, %, ×, ÷, offset, janela, posição (arrastar no mapa) e perfil por hora. Mostrar sempre «Gravado ✓ (N sensores) · aplicado na placa ✓/a aguardar» ou «Não gravado: motivo». Destilação por hora/dia (/distil).
- Definições: token de administrador, fornecedor de LLM (sem segredos no código), tipos de conta (admin / organização / público), calendário editável e alertas.

## 6. Critérios
- ZERO scroll em 1280×800 e em telemóvel (390×844): 100dvh, overflow hidden; painéis em gaveta.
- Qualidade visual muito alta, sóbria, estilo Planta Bot: fundo escuro quente, vidro fosco, tipografia limpa (Inter), animações suaves, sempre a mexer-se mas sem ruído.
- Nunca mostrar a palavra «simulação», nem unidades técnicas ao público (ppm, dBm só no painel de admin).
- Nunca inventar números: se um dado faltar, mostra «sem dados» e a hora do último dado.
- Sensor offline (age_s > 60) a cinzento com «último dado às HH:MM».
- Funciona como ficheiro único que se publica de graça (Cloudflare Pages, GitHub Pages ou Netlify).

## 7. Não fazer
Não guardar tokens ou passwords no código; não criar outro backend; não usar serviços pagos; não pôr scroll; não mostrar dados pessoais; não falar de AFI; não alterar a base de dados fora do POST /sensor.

Entrega: o index.html completo, num só bloco, pronto a publicar.
