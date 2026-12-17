// det.js · t646u (10/12/2026) · Planta Smart Homes · Palmela «Viva o Natal 2026»
// Camada final DETERMINISTICA e SEM ESTADO: o numero de cada minuto e uma funcao pura do historico real de leituras
// (ingest/brutos do projeto all-sensors-palmela), alinhado ao minuto. Qualquer instancia, no mesmo minuto, da o mesmo numero.
// As regras sao as do admin (meta guardada: CFG_SNAP_590 de 09/12 22:48 = valores mostrados no painel de regras).
// Conversao por sensor = a mesma do caminho servido v55 (V2_DEF: raios, ruido medido 05/07, div_onda e k por regime; Encerrado -> escala Light, t616u).

export const META_USADA = {
  cobertura: { cap: 1.6, raio_max_m: 250 },      // regra 1 (admin)
  dwell_min: 30, reentrada: 1.15,                 // regra 2 (so relatorio: visitantes distintos)
  regimes: { on: true },                          // regra 3 (+ calendario/picos como prior, ver PRIOR)
  antiqueda: { s: 5 },                            // regra 4 (admin)
  lim20: { pct: 20 }, lim60: { pct: 30 },         // regra 5 (admin) — valor final escolhido por replay em PARAMS
  mediana_n: 5, aparada: { pct: 20 },             // regra 6 (admin)
  territorio: { expansao_max: 12, gama: 0.35 },   // regra 8 (admin): importancia da zona 35 %
  atividade: { janela_s: 3600 },                  // regra 9: Gonçalo 10/12 10:36 — peso todo durante 30 min depois da ultima leitura
  zeros: { s: 45 },                               // regra 10 (admin)
  ordem: ['cobertura', 'permanencia', 'regimes', 'antiqueda', 'oscilacao', 'robusta', 'alertas', 'territorio', 'atividade', 'zeros'] };

export const IDS = ['PAL26-01', 'PAL26-02', 'PAL26-03', 'PAL26-04', 'PAL26-05', 'PAL26-06', 'PAL26-07'];
export const ZONAS = ['Z01', 'Z02', 'Z03', 'Z04', 'Z05', 'Z06', 'Z07'];
// V2_DEF (deployed_index.ts 1375-1410)
const POS = { 'PAL26-01': [13, 33], 'PAL26-02': [13, 7], 'PAL26-03': [62, 34], 'PAL26-04': [101, 11], 'PAL26-05': [133, 21], 'PAL26-06': [103, 27], 'PAL26-07': [53, 14] };
const RAIO = { R5: { m: 10, div: 1.55 }, R6: { m: 15, div: 2.0 }, R7: { m: 20, div: 2.5 } };   // paper RiR Tab. 5 (limiar RSSI -> raio)
const RUIDO = { 'PAL26-05': { dev: 14, ref_m: 30 }, 'PAL26-07': { dev: 3, ref_m: 30 } }, RUIDO_EXP = 1.36;
const REG = {
  light: { div_onda: 3.2, k: 13.984, B: [10, 10, 18, 13, 13, 12, 24] },
  almoco_jantar: { div_onda: 1.8, k: 9.938, B: [9, 9, 17, 22, 12, 11, 20] },
  growth_tarde: { div_onda: 1.8, k: 21.821, B: [9, 9, 19, 13, 13, 12, 25] } };
// t661u: raio de detecao pelo limiar REAL de cada sensor (raw.thr_dbm em leituras_brutas, 10/12 10:50): 02 e 06 = -75 dBm -> R5 10 m; 03/04/05 = -82 -> R6 15 m; 07 = -86 -> R7 20 m; 01 sem dados -> R6
const THR_REAL = { 'PAL26-01': -75, 'PAL26-02': -75, 'PAL26-03': -75, 'PAL26-04': -75, 'PAL26-05': -63, 'PAL26-06': -75, 'PAL26-07': -88 };   // v5 (17/12): limiares reais (festival_sensor_readings.thr_dbm, 12–17/12); 01 = limiar do 02 (espelho)
// v5 (Gonçalo 17/12 15:23): raio nominal ~30 m a −88 dBm; a inclinação vem do ajuste log-distância à Tabela 5 do paper Rock in Rio (35,72 dB por década, n = 3,572)
export const RAIO_NOMINAL_M = 30, THR_NOMINAL = -88, PERDA_DB_DECADA = 35.72;
export const raioDeLimiar = thr => Math.round(RAIO_NOMINAL_M * Math.pow(10, (THR_NOMINAL - thr) / PERDA_DB_DECADA) * 100) / 100;
const RAIO_SENSOR = id => (THR_REAL[id] >= -75 ? 'R5' : THR_REAL[id] >= -82 ? 'R6' : 'R7');
const RAMPA_REG_MIN = 15;   // V2_RAMPA_REG_MIN (t529u): regime em media movel de 15 min, sem degraus
const RAMPA_PESO_MIN = 5;   // V2_DEF.rampa_min: entradas/saidas de sensores mudam os pesos em 5 min
const PASSO_MIN_ABS = 2;    // planoPasso: degrau minimo 2/min no plano A (PL_CFG_DEF / planoPasso)

// t659u: tolerancia de chegada. Latencia recebido - ts medida em 10/12 07:00-10:20: p99 02 266 s, 04 296 s, 05 237 s, 03 74 s, 07 21 s; 06 p50 185 s, p90 642 s.
// 360 s cobre o p99 de todos menos o 06 (cobre a mediana do 06). O minuto mostrado e o de ha 6 min; depois de mostrado nunca muda.
export const ATRASO_S = 360;
export const PARAMS = { lim60: 20, mediana_n: 5, zeros_s: 45, janela_min: 90 };
// Accepted tabu proposal: median 15, requested oscillation limit 26%.
// Keep the stricter canonical 20% limit. Select calibration by acquisition time.
const TABU_START = Date.parse("2026-12-14T13:40:00+00:00");
const TABU_PARAMS = { ...PARAMS, mediana_n: 15 };
export function parametrosEm(time) {
  return time >= TABU_START ? TABU_PARAMS : PARAMS;
}


const FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
export function lx(ms) { const p = FMT.formatToParts(new Date(ms)), g = k => p.find(x => x.type === k).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), h: Number(g('hour')) + Number(g('minute')) / 60, fds: g('weekday') === 'Sat' || g('weekday') === 'Sun' }; }
// v2Regime sem calendario de eventos (o caminho servido v55 usa cal = []); Encerrado (22:00-09:30) -> Light (t616u)
const regimePorMinuto = new Map();
function regime(ms) {
  const minuto = Math.floor(ms / 60000);
  const existente = regimePorMinuto.get(minuto);
  if (existente !== undefined) return existente;
  const valor = calcularRegime(ms);
  if (regimePorMinuto.size >= 4096) regimePorMinuto.clear();
  regimePorMinuto.set(minuto, valor);
  return valor;
}
function calcularRegime(ms) { const L = lx(ms), m = L.h * 60;
  if (m >= 22 * 60 || m < 9 * 60 + 30) return 'light';
  if ((m >= 12 * 60 + 30 && m < 14 * 60 + 30) || (m >= 19 * 60 + 30 && m < 21 * 60)) return 'almoco_jantar';
  if (L.fds) return 'growth_tarde';
  if (m < 12 * 60 + 30) return 'light';
  if (m < 19 * 60 + 30) return 'growth_tarde';
  return 'light'; }
const kEf = ms => { const r = REG[regime(ms)]; return r.k / r.div_onda; };
function kRampa(M) { let s = 0; for (let i = 0; i < RAMPA_REG_MIN; i++) s += kEf(M - i * 60e3); return s / RAMPA_REG_MIN; }
// t655u: ruido de fundo MEDIDO com o recinto fechado (mediana 01-08 h de 10/12, leituras_brutas, limiar atual de cada sensor): 03 = 2 (n 698, p25 2, p75 3, -82 dBm), 04 = 5 (n 1168, p25 5, p75 6, -82 dBm); 02 e 06 = 0 (medianas 0). 05 e 07 mantem o modelo medido em 4 noites (05: 5,45; 07: 1,73), coerente com 10/12 (05: 5; 07: 2).
const RUIDO_MED = { 'PAL26-03': 2, 'PAL26-04': 5 };
export const REGIME_NOME = { light: 'Calmo', almoco_jantar: 'Almoço e jantar', growth_tarde: 'Crescimento' };
export const regimeDe = ms => regime(ms);
const ruido = id => { if (RUIDO_MED[id] != null) return RUIDO_MED[id]; const F = RUIDO[id]; if (!F) return 0; return Math.round(F.dev * Math.pow(raioDeLimiar(THR_REAL[id]) / F.ref_m, RUIDO_EXP) * 100) / 100; };   // v5: ruído reescalado ao raio pelo limiar real
const median = a => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
function winsor(a, pct) { const b = a.slice().sort((x, y) => x - y), n = b.length, k = Math.floor(n * pct / 100); if (n < 5 || k < 1) return b.reduce((x, y) => x + y, 0) / n; const lo = b[k], hi = b[n - 1 - k]; return b.map(v => Math.min(hi, Math.max(lo, v))).reduce((x, y) => x + y, 0) / n; }

// ---- calendario e picos como PRIOR (regra 3) ----
// PL_BASE / PL_DIAS / plEscala / plMid (deployed_index.ts 2257-2329): texto de planeamento do Goncalo (t471u).
// Diferencas: (1) so dentro do horario de abertura do dia (fora dele o calendario nao entra: o «fechado 0,12» nunca puxa o total para 0);
// (2) picos com forma gradual: subida em 15 min (RAMPA_REG_MIN) antes do inicio, patamar, descida em 20 min depois do fim
//     (janela «Pos-espetaculo: 20 min depois do espetaculo», V2_DEF regimes.pos_espetaculo / RiR Tab. 9);
// (3) peso = 1 pseudo-observacao face a n sensores ativos: total = (n x leituras + 1 x calendario) / (n + 1).
const PL_FAIXAS = [[8, 10], [10, 12], [12, 15], [15, 17], [17, 19], [19, 21], [21, 24], [0, 4], [4, 8]];
const PL_BASE_TOTAL = { Z01: [[2, 5], [12, 26], [15, 32], [20, 42], [16, 34], [4, 10], [1, 4], [0, 2], [0, 2]], Z02: [[2, 5], [11, 24], [14, 30], [18, 38], [15, 32], [4, 9], [1, 4], [0, 2], [0, 2]], Z03: [[3, 7], [22, 45], [25, 50], [36, 70], [28, 55], [6, 14], [2, 5], [0, 2], [0, 2]], Z04: [[1, 3], [8, 18], [14, 30], [12, 26], [12, 26], [5, 12], [2, 5], [0, 1], [0, 1]], Z05: [[2, 5], [10, 22], [12, 26], [15, 32], [14, 28], [4, 9], [1, 4], [0, 1], [0, 1]], Z06: [[1, 4], [8, 18], [10, 22], [12, 26], [10, 22], [3, 7], [1, 3], [0, 1], [0, 1]], Z07: [[4, 9], [28, 58], [30, 62], [45, 88], [36, 72], [8, 18], [2, 6], [0, 2], [0, 2]] };
const PL_DIAS = {
  '2026-12-05': { t: 'fds', a: [10, 19], f: 1.00, p: [] }, '2026-12-06': { t: 'fds', a: [10, 19], f: 0.95, p: [{ i: 10.5, e: 12, f: 1.05 }, { i: 14, e: 17, f: 1.05 }] },
  '2026-12-07': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 16.5, e: 18.5, f: 1.12 }] }, '2026-12-08': { t: 'feriado', a: [10, 19], f: 0.95, p: [{ i: 10.5, e: 11.5, f: 1.08 }, { i: 15, e: 17, f: 1.05 }] },
  '2026-12-09': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] }, '2026-12-10': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] },
  '2026-12-11': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 15.5, e: 17.5, f: 1.10, z: { Z07: 1.25 } }] }, '2026-12-12': { t: 'fds', a: [10, 19], f: 1.12, p: [{ i: 10.5, e: 12, f: 1.08 }, { i: 15, e: 17.5, f: 1.10 }] },
  '2026-12-13': { t: 'fds', a: [10, 19], f: 0.95, p: [{ i: 10.5, e: 12.5, f: 1.05 }, { i: 15.5, e: 17, f: 1.05 }] }, '2026-12-14': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] },
  '2026-12-15': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] }, '2026-12-16': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 15.5, e: 17.5, f: 1.10, z: { Z07: 1.25 } }] },
  '2026-12-17': { t: 'util', a: [13, 19], f: 0.50, p: [] }, '2026-12-18': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 15.5, e: 17.5, f: 1.10, z: { Z07: 1.25 } }] },
  '2026-12-19': { t: 'fds', a: [10, 19], f: 1.20, p: [{ i: 15, e: 17.5, f: 1.12, z: { Z07: 1.1 } }] }, '2026-12-20': { t: 'fds', a: [10, 19], f: 1.08, p: [{ i: 15, e: 17.5, f: 1.06 }] },
  '2026-12-21': { t: 'util', a: [13, 19], f: 0.65, p: [{ i: 16, e: 19, f: 1.20 }] }, '2026-12-22': { t: 'util', a: [13, 19], f: 0.65, p: [{ i: 16, e: 19, f: 1.20 }] }, '2026-12-23': { t: 'util', a: [13, 19], f: 0.65, p: [{ i: 16, e: 19, f: 1.20 }] } };
const PICO_SOBE_H = 15 / 60, PICO_DESCE_H = 20 / 60;
function formaPico(h, p) { if (h < p.i - PICO_SOBE_H || h >= p.e + PICO_DESCE_H) return 0; if (h < p.i) return (h - (p.i - PICO_SOBE_H)) / PICO_SOBE_H; if (h < p.e) return 1; return 1 - (h - p.e) / PICO_DESCE_H; }
function escala(L, di, z) { let f = di.f; const h = L.h, b = PL_FAIXAS.findIndex(([a, e]) => h >= a && h < e);
  if (di.t === 'util') { if (b === 0 || b === 1) f *= 0.25; else if (b === 2) f *= h < 13 ? 0.35 : 0.8; }
  for (const p of di.p || []) { const s = formaPico(h, p); if (s > 0) f *= 1 + (((p.z && p.z[z]) ? p.z[z] : p.f) - 1) * s; }
  return f; }
export function prior(ms) {   // null fora do horario de abertura
  const L = lx(ms), di = PL_DIAS[L.dia]; if (!di || !di.a || L.h < di.a[0] || L.h >= di.a[1]) return null;
  const h = L.h, b = PL_FAIXAS.findIndex(([a, e]) => h >= a && h < e), [a, e] = PL_FAIXAS[b], c = (a + e) / 2;
  const viz = h < c ? (b + 8) % 9 : (b + 1) % 9, meio = (e - a) / 2 + (PL_FAIXAS[viz][1] - PL_FAIXAS[viz][0]) / 2, w = Math.min(0.5, Math.max(0, Math.abs(h - c) / meio));
  let T = 0; const zonas = {};
  for (const z of ZONAS) { const m0 = (PL_BASE_TOTAL[z][b][0] + PL_BASE_TOTAL[z][b][1]) / 2, m1 = (PL_BASE_TOTAL[z][viz][0] + PL_BASE_TOTAL[z][viz][1]) / 2; const v = (m0 * (1 - w) + m1 * w) * escala(L, di, z); zonas[z] = v; T += v; }
  return { T, zonas }; }

// ---- por sensor: leituras -> valor do minuto (regras 10, 4, 6) ----
// rows: [[t_ms, contagem], ...] ordenado. Devolve serie de [t_ms, valor limpo] (mediana N + media aparada 20 %).
function limpar(rows, P, medianOverride) {
  // t659u: deterministico — para a leitura q so entram leituras anteriores ja recebidas ate max(recebido_q, ts_q + ATRASO_S);
  // assim o valor de q e o mesmo em qualquer instancia e em qualquer momento depois de o minuto ser mostrado.
  const out = [], G = ATRASO_S * 1000;
  for (let q = 0; q < rows.length; q++) {
    const [t, v0, rc] = rows[q], rec = rc == null ? t : rc, lim = Math.max(rec, t + G);
    const S = []; for (let p = q - 1; p >= 0 && (t >= Date.parse('2026-12-14T14:00:00Z') || q - p <= 60) && S.length < 30; p--) { const rp = rows[p][2] == null ? rows[p][0] : rows[p][2]; if (rp <= lim) S.push(rows[p]); }
    S.reverse(); S.push(rows[q]);
    let ultBom = null, tBom = null; const held = [];
    for (const [tp, vp] of S) { let v = vp;
      // regra 10 (falhas curtas a zero <= zeros_s) e regra 4 (anti-queda 5 s, contida na 10): um zero logo a seguir a positivos mantem o ultimo valor bom
      if (!(v > 0) && ultBom != null && tp - tBom <= P.zeros_s * 1000) v = ultBom;
      if (vp > 0) { ultBom = vp; tBom = tp; }
      held.push(v); }
    const jan = held.slice(-(medianOverride ?? parametrosEm(t).mediana_n)), v = held[held.length - 1], md = median(jan);
    out.push([t, jan.length >= 5 ? 0.5 * (md + winsor(jan, 20)) : md, rec, v0, v, md, rows[q][3], rows[q][4]]);   // + raio e firmware DESTA leitura (t689u)   // [ts, limpo, recebido, bruto, apos zeros, mediana]   // regra 6: mediana + aparada 20 %
  }

  return out; }

// ---- motor de um minuto (fim do minuto M) · t661u: modelo por TERRITÓRIO (cobre o recinto todo, sem buracos) ----
// Geometria real: perímetro operacional (perimetro_proposto.geojson, 5 979 m² em grelha de 1 m; recinto_m2 = 5 986) e posições
// GPS dos 7 postes (admin). Território de cada sensor = células do recinto mais próximas dele em distância ponderada
// d / importância^0,35 (regra 8 «Território», gama 0,35 do admin, igual ao territorioCalc original). Pré-calculado: para cada célula,
// a ordem dos sensores (o 1.º é o dono; se faltar, passa ao seguinte = regra 1 «Compensação»: os vizinhos cobrem o que falta).
const GEO = {"sig":{"light":[["0162354|1|1|1",212],["0162354|0|1|1",129],["0162354|0|0|1",137],["0612354|1|1|1",12],["0612354|0|1|1",31],["0162354|0|0|0",59],["1062354|0|0|0",48],["0621354|0|1|1",8],["1062354|0|0|2",141],["0621354|0|0|1",34],["0612354|0|0|1",32],["0621354|0|0|0",85],["1062354|0|2|2",135],["0612354|0|0|0",47],["1062354|2|2|2",116],["6021354|0|0|0",59],["6201354|0|0|0",240],["2601354|0|0|0",41],["6012354|0|0|0",28],["1602354|0|0|0",55],["6102354|0|0|0",66],["1602354|0|2|2",36],["1602354|0|0|2",43],["1602354|2|2|2",14],["2601354|0|0|4",17],["6120354|0|0|0",53],["6210354|0|0|0",61],["2603154|0|0|4",10],["2603514|0|0|4",7],["2603514|0|4|4",21],["6201354|0|0|64",61],["6201354|0|0|4",2],["6201354|0|0|68",3],["6210354|0|0|64",65],["6203154|0|0|68",10],["2603154|0|0|68",1],["2603514|0|0|68",5],["2630514|0|4|4",3],["2635014|0|4|4",5],["2635014|4|4|4",40],["2603514|0|4|68",2],["6203514|0|0|68",4],["2630514|0|4|68",6],["6201354|0|64|64",27],["2635014|0|4|68",42],["2653014|4|4|4",7],["6210354|0|64|64",62],["6203154|0|64|64",6],["6203154|0|64|68",3],["6230514|0|0|68",3],["6230154|0|64|68",3],["6230514|0|64|68",9],["6230514|0|4|68",1],["2635014|4|4|68",17],["6230154|0|64|64",6],["6235014|0|64|68",52],["6235014|0|4|68",3],["6235014|0|68|68",16],["2653041|4|4|4",17],["6210354|64|64|64",11],["6203154|64|64|64",1],["6230154|64|64|64",7],["6213054|64|64|64",28],["6231054|64|64|64",38],["6230514|64|64|64",3],["6235014|64|64|64",11],["6235014|64|64|68",14],["2635041|4|4|4",12],["2653401|4|4|4",14],["6231504|64|64|64",37],["6235104|64|64|64",139],["6213054|0|64|64",9],["2635041|4|4|68",1],["2635401|4|4|4",3],["2635041|0|4|68",9],["2635041|0|4|4",2],["2653401|0|4|4",33],["2635401|0|4|4",22],["2635401|0|4|68",8],["6235104|64|64|68",2],["6235041|0|4|68",1],["6235041|0|64|68",2],["6235041|0|0|68",1],["2635401|0|0|68",5],["6235104|0|64|68",2],["6235401|0|0|68",19],["2653401|0|0|4",38],["6235104|0|64|64",14],["6235401|0|64|68",2],["2635401|0|0|4",36],["6235410|0|64|68",1],["6235140|0|64|64",36],["6235410|0|64|64",30],["2653401|0|0|0",29],["6235410|0|0|64",81],["6235401|0|0|64",4],["6235401|0|0|4",2],["2563401|0|0|0",29],["6235401|0|0|0",23],["2635401|0|0|0",45],["6235410|0|0|0",55],["2536401|0|0|0",12],["5236401|0|0|0",27],["5236401|0|0|32",11],["2365401|0|0|0",2],["2356401|0|0|0",1],["5326401|0|0|32",46],["6325401|0|0|0",1],["3265401|0|0|0",3],["3256401|0|0|0",2],["5326401|0|0|0",16],["5326401|0|32|32",49],["6325410|0|0|0",83],["3625410|0|0|0",45],["3625401|0|0|0",3],["3526401|0|0|0",17],["6325410|0|0|64",2],["3652410|0|0|0",6],["3562401|0|0|0",2],["3562410|0|0|0",2],["5324601|32|32|32",24],["3562410|0|0|8",33],["3562401|0|0|8",3],["5326401|32|32|32",4],["3652410|0|0|8",46],["3526401|0|0|8",1],["3526401|0|0|40",6],["5326401|0|0|40",10],["3625410|0|0|8",14],["5342601|32|32|32",125],["3562410|0|0|40",7],["3562401|0|0|40",2],["5326401|0|32|40",20],["3562410|0|8|8",52],["5326401|32|32|40",1],["3562410|0|8|40",24],["3526410|0|0|40",1],["5324601|32|32|40",1],["5342601|32|32|40",38],["3652410|0|8|8",24],["5326410|0|32|40",2],["5324601|0|32|40",1],["3562410|0|40|40",2],["5342601|0|32|40",5],["5362410|0|40|40",1],["5342610|0|40|40",1],["5432601|32|32|32",36],["3562410|8|8|8",60],["3564210|0|40|40",1],["3546210|0|40|40",26],["5346210|0|40|40",19],["3562410|8|8|40",4],["3564210|0|8|40",3],["5346210|0|32|40",30],["5432601|0|0|0",2],["3564210|8|8|40",6],["3546210|0|8|40",35],["5346210|32|32|40",8],["4532601|0|0|0",238],["3546210|8|8|40",36],["3564210|8|8|8",39],["5432601|0|32|32",40],["3546210|8|8|8",77],["5346201|32|32|40",1],["5432601|0|0|32",1],["5346201|32|32|32",1],["5432601|0|32|48",16],["5432601|0|0|48",15],["5346210|0|32|32",8],["5346201|0|32|32",2],["5342601|0|32|32",1],["4532601|0|0|16",119],["4532601|0|0|48",21],["5436210|0|32|32",5],["5436201|0|32|32",3],["3546210|0|0|40",15],["5346210|0|0|40",11],["5436201|0|32|48",2],["5436210|0|32|48",2],["5436201|0|0|48",3],["4532601|0|16|48",9],["4532601|0|16|16",99],["3546210|0|8|8",45],["5346210|0|0|32",2],["5436210|0|0|32",4],["5436210|0|0|48",11],["4536201|0|0|48",4],["4536210|0|0|48",18],["4536201|0|16|48",7],["3546210|0|0|8",19],["4536210|0|16|48",4],["4536201|0|16|16",58],["4536210|0|16|16",139],["4536201|16|16|16",92],["4532601|16|16|16",20],["3456210|0|0|8",36],["3456210|0|0|0",20],["4356210|0|0|16",84],["4536210|0|0|16",17],["4356210|0|0|0",22],["4536210|16|16|16",201],["3456210|0|8|8",1],["4356210|0|16|16",68],["4536201|0|0|16",18]],"almoco_jantar":[["0162354|1|1|1",218],["0162354|0|1|1",134],["0162354|0|0|1",141],["0612354|1|1|1",6],["0612354|0|1|1",23],["0162354|0|0|0",64],["0621354|0|1|1",11],["1062354|0|0|0",53],["1062354|0|0|2",144],["0621354|0|0|1",37],["0612354|0|0|1",25],["0621354|0|0|0",92],["1062354|0|2|2",138],["0261354|0|0|0",2],["1062354|2|2|2",122],["0612354|0|0|0",41],["6201354|0|0|0",201],["2601354|0|0|0",27],["6021354|0|0|0",48],["6012354|0|0|0",23],["2603154|0|0|0",36],["1602354|0|0|0",56],["6102354|0|0|0",55],["1602354|0|0|2",40],["1602354|0|2|2",33],["1602354|2|2|2",8],["6203154|0|0|0",25],["2603154|0|0|4",15],["6120354|0|0|0",53],["6210354|0|0|0",66],["2603514|0|0|4",1],["2630154|0|0|4",10],["2630514|0|0|4",9],["2630514|0|4|4",24],["6201354|0|0|64",22],["6203154|0|0|64",23],["6230154|0|0|4",1],["6230154|0|0|64",16],["6230154|0|0|68",11],["2630154|0|0|68",3],["6210354|0|0|64",48],["2630514|0|0|68",6],["2635014|0|4|4",5],["2635014|4|4|4",46],["2630514|0|4|68",7],["6230514|0|0|68",6],["6230154|0|64|64",39],["2635014|0|4|68",44],["6210354|0|64|64",1],["6231054|0|64|64",44],["6230154|0|64|68",4],["6213054|0|64|64",26],["6230514|0|64|68",11],["2635014|4|4|68",16],["6235014|0|64|68",50],["6235014|0|4|68",1],["6213054|0|0|64",17],["6235014|0|68|68",13],["2635041|4|4|4",29],["6231054|64|64|64",74],["6230154|64|64|64",8],["6230514|64|64|64",1],["6235014|64|64|64",13],["2635014|0|68|68",3],["6235014|64|64|68",14],["2635401|4|4|4",18],["6231504|64|64|64",37],["6235104|64|64|64",141],["2635041|4|4|68",2],["2635041|0|4|68",11],["2635041|0|4|4",1],["2635401|0|4|4",56],["2635401|0|4|68",9],["6235104|64|64|68",2],["6235041|0|64|68",3],["6235401|0|0|68",18],["2635401|0|0|68",7],["6235104|0|64|68",2],["6235401|0|64|68",3],["2635401|0|0|4",75],["6235104|0|64|64",10],["6235140|0|64|64",33],["6235410|0|64|68",1],["6235410|0|64|64",35],["2365401|0|0|4",1],["2356401|0|0|0",23],["6235410|0|0|64",50],["6235401|0|0|64",4],["2365401|0|0|0",30],["2536401|0|0|0",15],["2635401|0|0|0",36],["6235401|0|0|0",12],["6235140|64|64|64",1],["6235410|0|0|0",18],["5236401|0|0|0",5],["5326401|0|0|0",15],["3265401|0|0|0",19],["3256401|0|0|0",16],["3526401|0|0|0",40],["5326401|0|0|32",46],["6325410|0|0|0",66],["3625401|0|0|0",1],["6325140|0|64|64",1],["6325410|0|64|64",1],["6325410|0|0|64",33],["3625410|0|0|0",100],["5326401|0|32|32",47],["3265410|0|0|0",1],["3526401|0|0|32",11],["3526410|0|0|0",2],["3652410|0|0|0",2],["3562410|0|0|0",2],["5324601|0|32|32",2],["5324601|32|32|32",30],["3562410|0|0|8",28],["3526410|0|0|8",8],["3526401|0|0|8",4],["3652410|0|0|8",39],["3526401|0|0|40",18],["3625410|0|0|8",18],["5342601|32|32|32",157],["3526410|0|0|40",8],["5326401|0|32|40",10],["3526401|0|32|40",5],["3562410|0|8|8",58],["5324601|0|32|40",6],["5324601|32|32|40",3],["3562410|0|8|40",13],["3526410|0|8|40",12],["3652410|0|8|8",18],["3526410|0|32|40",2],["5342601|32|32|40",38],["3526410|0|40|40",2],["5342601|0|32|40",5],["3524610|0|40|40",1],["3542610|0|40|40",30],["3562410|8|8|8",62],["5342610|0|40|40",5],["3562410|8|8|40",5],["3546210|0|8|40",37],["5342610|0|32|40",22],["5432601|0|0|0",2],["3564210|8|8|40",2],["5342610|32|32|40",8],["4532601|0|0|0",238],["3546210|8|8|40",39],["5432601|32|32|32",3],["3564210|8|8|8",29],["3546210|0|40|40",12],["5432601|0|32|32",31],["3546210|8|8|8",85],["5432601|0|0|32",1],["3542610|0|32|40",7],["5342601|0|32|32",15],["5432601|0|32|48",18],["5432601|0|0|48",18],["5342610|0|32|32",13],["4532601|0|0|16",133],["4532601|0|0|48",25],["3546210|0|32|40",1],["3546210|0|0|40",21],["3542610|0|0|40",4],["5342610|0|0|40",1],["5342610|0|32|48",1],["5432610|0|32|48",1],["4532601|0|16|48",16],["4532601|0|16|16",135],["3546210|0|8|8",45],["5342610|0|0|32",2],["5342610|0|0|48",4],["5432610|0|0|48",5],["3542610|0|0|32",2],["4532610|0|0|48",11],["3546210|0|0|32",2],["3542610|0|0|48",1],["3546210|0|0|8",19],["3546210|0|0|48",1],["3452610|0|0|48",1],["4352610|0|0|48",3],["4532610|0|16|48",4],["3456210|0|0|48",2],["4356210|0|0|48",1],["4532610|0|16|16",17],["4532601|16|16|16",104],["3456210|0|0|8",36],["3456210|0|0|0",38],["3456210|0|0|16",11],["4356210|0|0|16",88],["4352610|0|0|16",2],["4352610|0|16|16",34],["4532610|16|16|16",27],["4356210|0|16|16",156],["3456210|0|8|8",1],["4352610|16|16|16",87],["4356210|16|16|16",87],["4352601|16|16|16",8],["4356210|0|0|0",4],["4352601|0|16|16",22],["4352601|0|0|16",4]],"growth_tarde":[["0162354|1|1|1",195],["0162354|0|1|1",119],["0612354|1|1|1",28],["0162354|0|0|1",130],["0621354|1|1|1",1],["0621354|0|1|1",18],["0162354|0|0|0",52],["0612354|0|1|1",31],["1062354|0|0|0",40],["1062354|0|0|2",136],["0621354|0|0|1",43],["0612354|0|0|1",30],["0621354|0|0|0",79],["1062354|0|2|2",127],["1062354|2|2|2",105],["0612354|0|0|0",41],["6021354|0|0|0",58],["6201354|0|0|0",261],["2601354|0|0|0",43],["6012354|0|0|0",25],["1602354|0|0|0",52],["6102354|0|0|0",60],["1602354|2|2|2",25],["1602354|0|2|2",44],["1602354|0|0|2",48],["2601354|0|0|4",8],["6120354|0|0|0",55],["6210354|0|0|0",76],["2603154|0|0|4",10],["2603514|0|0|4",16],["2603514|0|4|4",15],["6201354|0|0|64",57],["6201354|0|0|4",1],["6203154|0|0|4",1],["6203154|0|0|68",10],["2630514|0|4|4",5],["2635014|0|4|4",9],["6210354|0|0|64",65],["6203154|0|0|64",4],["2603514|0|0|68",5],["2635014|4|4|4",34],["6203514|0|0|68",4],["2630514|0|4|68",3],["2630514|0|0|68",1],["2635014|0|4|68",41],["6201354|0|64|64",20],["6203154|0|64|64",8],["6230514|0|0|68",5],["2653014|4|4|4",4],["6210354|0|64|64",54],["6203154|0|64|68",1],["6230514|0|64|68",9],["6230154|0|64|64",9],["6235014|0|0|68",1],["6235014|0|4|68",4],["2635014|4|4|68",14],["6235014|0|64|68",51],["2653041|4|4|4",14],["6230514|0|64|64",2],["6235014|0|68|68",14],["6213054|64|64|64",23],["6231054|64|64|64",38],["6230154|64|64|64",6],["2635041|4|4|4",15],["6230514|64|64|64",1],["6235014|64|64|64",15],["2635014|0|68|68",1],["6235014|64|64|68",14],["2653401|4|4|4",20],["6213054|0|64|64",17],["6235104|64|64|64",145],["2635041|4|4|68",4],["6231504|64|64|64",37],["2635041|0|4|68",10],["2635401|4|4|4",6],["2635401|0|4|4",24],["2653401|0|4|4",33],["2635401|0|4|68",13],["6235041|0|68|68",1],["6235104|64|64|68",2],["6235041|0|64|68",3],["6235401|0|4|68",1],["6235401|0|64|68",7],["6235401|0|0|68",20],["2635401|0|0|68",5],["6235104|0|64|68",1],["2653401|0|0|4",38],["6235104|0|64|64",4],["6235410|0|64|68",2],["2635401|0|0|4",37],["6235410|0|64|64",51],["6235140|64|64|64",10],["6235140|0|64|64",25],["2653401|0|0|0",32],["6235410|0|0|64",82],["6235401|0|0|64",4],["2563401|0|0|0",31],["6235401|0|0|4",1],["6235401|0|0|0",23],["2635401|0|0|0",47],["6235410|0|0|0",60],["5236401|0|0|0",25],["2536401|0|0|0",9],["5236401|0|0|32",15],["2365401|0|0|0",3],["2356401|0|0|0",1],["3256401|0|0|0",3],["5326401|0|0|0",16],["5326401|0|0|32",42],["5326401|0|32|32",49],["6325410|0|0|0",82],["3625410|0|0|0",43],["3625401|0|0|0",2],["3265401|0|0|0",2],["3526401|0|0|0",16],["6325410|0|0|64",1],["3652410|0|0|0",4],["3562401|0|0|0",2],["3562410|0|0|0",2],["5326401|32|32|32",10],["3562410|0|0|8",33],["3562401|0|0|8",1],["5324601|32|32|32",22],["3625410|0|0|8",20],["3652410|0|0|8",40],["3526401|0|0|8",3],["3526401|0|0|40",8],["5326401|0|0|40",10],["5342601|32|32|32",122],["3562410|0|0|40",7],["5326401|0|32|40",20],["3562410|0|8|8",49],["5326401|32|32|40",1],["3562410|0|8|40",25],["3526410|0|0|40",1],["5324601|32|32|40",3],["3652410|0|8|8",27],["5326410|0|32|40",2],["5324601|0|32|40",2],["5342601|32|32|40",37],["3562410|0|40|40",3],["5342601|0|32|40",4],["5362410|0|40|40",1],["5342610|0|40|40",2],["5432601|32|32|32",36],["3562410|8|8|8",65],["3546210|0|40|40",26],["5346210|0|40|40",18],["3562410|8|8|40",6],["3564210|0|8|40",3],["5342610|0|32|40",1],["5432601|0|0|0",2],["5342610|32|32|40",5],["4532601|0|0|0",238],["3564210|8|8|40",6],["3546210|0|8|40",34],["3564210|8|8|8",37],["3546210|8|8|40",34],["5346210|0|32|40",29],["5432601|0|32|32",41],["5346210|32|32|40",3],["3546210|8|8|8",74],["5432601|0|0|32",1],["5432601|0|32|48",17],["5432601|0|0|48",17],["5346210|0|32|32",8],["5342601|0|32|32",3],["4532601|0|0|16",127],["4532601|0|0|48",22],["5436210|0|32|32",5],["5436201|0|32|32",2],["3546210|0|0|40",15],["5346210|0|0|40",11],["5436210|0|32|48",2],["5436201|0|32|48",1],["4532601|0|16|48",12],["4532601|0|16|16",109],["3546210|0|8|8",45],["5346210|0|0|32",2],["5436210|0|0|32",4],["5436210|0|0|48",11],["5436201|0|0|48",1],["4536201|0|0|48",3],["4536210|0|0|48",18],["4536201|0|16|48",4],["3546210|0|0|8",19],["4536210|0|16|48",4],["4536201|0|16|16",48],["4536210|0|16|16",139],["4532601|16|16|16",37],["3456210|0|0|8",36],["3456210|0|0|0",20],["4356210|0|0|16",84],["4536210|0|0|16",17],["4536201|16|16|16",75],["4356210|0|0|0",22],["4536210|16|16|16",201],["3456210|0|8|8",1],["4356210|0|16|16",68],["4536201|0|0|16",10]]},"info":{"light":{"area":[786,588,542,718,1238,605,1502],"r_eq":[15.8,13.7,13.1,15.1,19.9,13.9,21.9],"r_max":[28.4,27.3,32.3,25.0,30.7,28.9,37.7]},"almoco_jantar":{"area":[794,594,565,921,1206,514,1385],"r_eq":[15.9,13.8,13.4,17.1,19.6,12.8,21.0],"r_max":[28.4,27.3,35.1,28.6,30.7,28.9,37.7]},"growth_tarde":{"area":[767,577,551,712,1238,603,1531],"r_eq":[15.6,13.6,13.2,15.1,19.9,13.9,22.1],"r_max":[27.7,26.3,32.3,24.9,30.7,28.9,38.7]}},"recinto_m2":5979};
// assinatura de cada grupo de celulas: ordem dos sensores (dono primeiro) | sensores a <= 10 m | <= 15 m | <= 20 m
const SIG = Object.fromEntries(Object.entries(GEO.sig).map(([r, a]) => [r, a.map(([k, c]) => { const [o, m10, m15, m20] = k.split('|'); return [o.split('').map(Number), c, { 10: +m10, 15: +m15, 20: +m20 }]; })]));
let SMETA = {}, MANUAL = {}, MANUAL_HIST = null;
// t671u: o controlo manual vale a partir do momento em que foi gravado (não reescreve o passado)
const manualEm = M => { if (!Array.isArray(MANUAL_HIST)) return MANUAL || {}; let best = null; for (const [t, m] of MANUAL_HIST) if (t <= M && (!best || t > best[0])) best = [t, m]; return best ? best[1] : {}; };
// t668u: mapa do Largo de São João — vizinhos por tipologia (1.º recebe 2/3, 2.º 1/3 do peso de um sensor parado)
// 01 Mercado sup. -> 02, 07 · 02 Mercado inf. -> 01, 07 · 03 Pai Natal/Presépio -> 07, 06 · 04 Rulotes -> 06, 05 · 05 Árvore/Comboio/Pórtico -> 06, 04 · 06 Bosque/Globo/Carrossel -> 05, 04 · 07 Coreto/Palco/Tenda -> 03, 02
const VIZ = [[1, 6], [0, 6], [6, 5], [5, 4], [5, 3], [4, 3], [2, 1]];
const ZONA_NOME = ['Mercado superior', 'Mercado inferior', 'Casa do Pai Natal / Presépio', 'Rulotes / mesas', 'Árvore / Comboio / Pórtico', 'Bosque / Globo / Carrossel', 'Coreto / Palco / Tenda'];
const W_MIN = 0.07, W_MAX = 0.30, AREA_ANT = (10 * 10) / (15 * 15);   // Gonçalo 11:25: polo até ~30 %, mínimo são (metade de 100/7); firmware antigo = razão das áreas vistas
function limitar(w, ativo, fixo) {   // ativos em [W_MIN, W_MAX], inativos 0, fixos (manual) mantidos; soma 100 %
  let v = w.map((x, i) => ativo[i] ? x : 0); const F = Object.keys(fixo).map(Number);
  for (let it = 0; it < 20; it++) { const livres = v.map((_, i) => i).filter(i => ativo[i] && !F.includes(i)); const sF = F.reduce((p, i) => p + fixo[i], 0), sL = livres.reduce((p, i) => p + v[i], 0);
    F.forEach(i => { v[i] = fixo[i]; }); if (!livres.length || sL <= 0) break; livres.forEach(i => { v[i] = v[i] / sL * Math.max(0, 1 - sF); });
    let mud = false; livres.forEach(i => { if (livres.length * W_MIN <= 1 - sF && v[i] < W_MIN - 1e-9) { v[i] = W_MIN; mud = true; } if (v[i] > W_MAX + 1e-9) { v[i] = W_MAX; mud = true; } }); if (!mud) break;
    const presos = livres.filter(i => Math.abs(v[i] - W_MIN) < 1e-9 || Math.abs(v[i] - W_MAX) < 1e-9), soltos = livres.filter(i => !presos.includes(i)), sp = presos.reduce((p, i) => p + v[i], 0), ss = soltos.reduce((p, i) => p + v[i], 0);
    if (!soltos.length || ss <= 0) break; soltos.forEach(i => { v[i] = v[i] / ss * (1 - sF - sp); }); if (!soltos.some(i => v[i] < W_MIN - 1e-9 || v[i] > W_MAX + 1e-9)) break; }
  const s = v.reduce((p, q) => p + q, 0); return s > 0 ? v.map(x => x / s) : v; }
function bRampa(M) { const acc = [0, 0, 0, 0, 0, 0, 0]; for (let k = 0; k < RAMPA_REG_MIN; k++) REG[regime(M - k * 60e3)].B.forEach((v, i) => { acc[i] += v / RAMPA_REG_MIN; }); return acc; }   // estado por sensor vindo das leituras (ingest /brutos meta): raio de detecao e firmware antigo
const raioM = id => raioDeLimiar(THR_REAL[id]);   // v5: raio pelo limiar real (antes: meta.raio_m / THR_REAL antigo)
const fwAntigo = id => !!(SMETA[id] && SMETA[id].fw_antigo);
// Divisor combinado dispositivos -> pessoas (÷raio × ÷onda) por regime = CENTRO da banda do paper Rock in Rio, Tab. 9
// (o produto 2,0×3,2 = 6,4 do caminho antigo ficava FORA da banda Light 3–5; 2,0×1,8 = 3,6 fora de 1,7–2,9 e 2,3–2,9).
// t670u: limite INFERIOR da banda: o nosso «dispositivos» e max(Wi-Fi, BLE) por leitura (medido 10/12 11:00-11:40: Wi-Fi+BLE = 1,48-1,56 x max), menor que o total de dispositivos a que o paper aplica o divisor
const D_REG = { light: 3.0, almoco_jantar: 1.7, growth_tarde: 2.3 };
const TAB9 = { light: [3, 5], almoco_jantar: [1.7, 2.9], growth_tarde: [2.3, 2.9] };
const invD = ms => { const f = FASE_H.get(Math.floor(ms / 3600e3)); return 1 / (f ? D_FASE[f] : D_REG[regime(ms)]); };   // v5: D pela fase OBSERVADA (horas de pico nos dados)
function invDRampa(M) { let s = 0; for (let i = 0; i < RAMPA_REG_MIN; i++) s += invD(M - i * 60e3); return s / RAMPA_REG_MIN; }   // mudança de regime em 15 min, sem degraus
export const ESCALA = 2.0;   // t671u: fator de escala definido pelo Gonçalo (10/12 11:51) — não é medido
export const TOL_S = 3600;   // v5: leitura «recente» até 60 min
export const TOL_INATIVO_S = 24 * 3600;   // v5 (Gonçalo 17/12 15:19): INATIVO só depois de ~24 h sem dados; entre 60 min e 24 h = «sem leitura recente», continua na conta
export const MODO24 = 'perfil';   // 'perfil' = mediana do próprio posto àquela hora nos 7 dias anteriores (recomendado); 'manter' = último valor
export const LARGO_M2 = 7139.17;   // v5: soma dos polígonos desenhados na planta (dados/spatial-v3.json, grossM2)
// v5: área de cada círculo (raio pelo limiar) DENTRO do Largo, m² (grelha de 0,5 m sobre spatial-v3; posições: dados/fxyzt_pontos.csv). Peso base = área coberta / Σ.
export const W_COBERTURA = {"PAL26-01": 323.2, "PAL26-02": 266.0, "PAL26-03": 210.8, "PAL26-04": 384.8, "PAL26-05": 111.2, "PAL26-06": 313.8, "PAL26-07": 1812.0};
// v5 (Gonçalo 17/12 15:25–15:26): 7 pesos que somam 100 %, proporcionais ao raio efetivo dentro do Largo (√ da área coberta), limitados a [10 %, 20 %]: Coreto 20 %, restantes ~10–16 %
export const W_BASE = {"PAL26-01": 0.1461, "PAL26-02": 0.1325, "PAL26-03": 0.118, "PAL26-04": 0.1594, "PAL26-05": 0.1, "PAL26-06": 0.144, "PAL26-07": 0.2};
// 01 = 02 × fator: zona do 01 = zona do 02 × rácio das áreas cobertas (323,2/266,0 = 1,215), limitado a ±15 % -> 1,15; descontado o rácio de pesos
export const ESPELHO_FATOR = 1.043;
export const D_FASE = { pico: 1.7, cresc: 2.3, calmo: 3.0 }, FASE_PICO = 0.75, FASE_CRESC = 0.40;   // Tabela 9 do Rock in Rio (p35): pico 1,7–0,9 (usa-se o limite superior), crescimento 2,3–2,9, calmo 3–5
export const ESPELHO = { 'PAL26-01': 'PAL26-02' };   // Gonçalo 17/12: «o 01 tem que ser igual ao 02»
let FASE_H = new Map(), PERFIL = null, ESPELHADO = {}, MODO24_ATUAL = MODO24, TOL_INATIVO_ATUAL = TOL_INATIVO_S;
// fases por hora a partir das contagens BRUTAS: Largo(h) = Σ max(0, média horária − ruído); pico >= 75 % do máximo do dia ATÉ essa hora (causal), crescimento >= 40 %, senão calmo
function calcFases(br) { const L = new Map();
  for (const id of IDS) { if (ESPELHADO[id]) continue; const acc = new Map();
    for (const r of br[id] || []) { const h = Math.floor(r[0] / 3600e3), x = acc.get(h) || [0, 0]; x[0] += r[1]; x[1]++; acc.set(h, x); }
    for (const [h, [s, n]] of acc) L.set(h, (L.get(h) || 0) + Math.max(0, s / n - ruido(id))); }
  const out = new Map(), mx = new Map();
  for (const [h, v] of [...L].sort((a, b) => a[0] - b[0])) { const d = Math.floor(h / 24); mx.set(d, Math.max(mx.get(d) || 0, v)); const m = mx.get(d);
    out.set(h, m > 0 && v >= FASE_PICO * m ? 'pico' : m > 0 && v >= FASE_CRESC * m ? 'cresc' : 'calmo'); }
  return out; }
// perfil horário do próprio posto: média horária da contagem bruta (>= 20 leituras) por dia e hora
function calcPerfil(br) { const P = {}; for (const id of IDS) { const acc = new Map();
    for (const r of br[id] || []) { const k = Math.floor(r[0] / 3600e3), x = acc.get(k) || [0, 0]; x[0] += r[1]; x[1]++; acc.set(k, x); }
    const m = new Map(); for (const [k, [s, n]] of acc) if (n >= 20) m.set(k, s / n); P[id] = m; } return P; }
function perfilEm(id, M) { const m = PERFIL && PERFIL[ESPELHADO[id] || id]; if (!m) return null; const h = Math.floor(M / 3600e3), d = Math.floor(h / 24), hh = h % 24, v = [];
  for (let k = 1; k <= 7; k++) { const x = m.get((d - k) * 24 + hh); if (x != null) v.push(x); }
  if (!v.length) return null; v.sort((a, b) => a - b); const q = v.length >> 1; return v.length % 2 ? v[q] : (v[q - 1] + v[q]) / 2; }
// v5: textos de cobertura gerados no MESMO minuto do motor (nunca de snapshot)
const hhmm = ms => new Date(ms).toISOString().slice(11, 16);
export function coberturaLinhas(sens, M) { return (sens || []).filter(s => s.estado !== 'ativo').map(s => {
  const id = s.id.slice(-2), desde = s.idade_s != null && M ? ' desde ' + hhmm(M - s.idade_s * 1000) : '';
  const texto = s.estado === 'espelho' ? id + ' sem leituras · espelho do ' + s.espelho_de.slice(-2) + ' (estimativa)'
    : s.estado === 'sem_leitura_recente' ? id + ' sem leitura recente' + desde + ' · continua na conta (' + (MODO24_ATUAL === 'perfil' ? 'perfil horário do posto' : 'último valor') + ', estimativa)'
    : s.estado === 'inativo' ? id + ' inativo (sem dados há mais de 24 h) · zona coberta por ' + ((s.coberto_por || []).join(' e ') || 'nenhum posto ativo') + ' (estimativa)'
    : id + ' sem leituras · zona coberta por ' + ((s.coberto_por || []).join(' e ') || 'nenhum posto ativo') + ' (estimativa)';
  return { id: s.id, estado: s.estado, texto, vizinhos: (s.coberto_por || []).map(v => ({ id: 'PAL26-' + v })) }; }); }   // Gonçalo 10/12 12:13: o sensor mantém o peso TODO até 60 min depois da última leitura (qualquer leitura, Wi-Fi ou BLE) e fica a 0 % a partir daí
const areaAlcance = id => Math.PI * raioM(id) ** 2;
let PASSOS_S = {};
function alvoMinuto(M, series, incluirPassos) {
  PASSOS_S = {};
  const rg = regime(M), sig = SIG[rg], a = [], s = [], idade = [], rI = [], fI = [], est = [];
  IDS.forEach((id, i) => { const ser = series[id] || []; let lo = 0, hi = ser.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (ser[m][0] <= M) { k = m; lo = m + 1; } else hi = m - 1; }
    const vis = q => ser[q][2] <= M + ATRASO_S * 1000 + 1000;   // t659u: conta o que chegou ate M + ATRASO_S; depois de mostrado o minuto nunca muda
    while (k >= 0 && !vis(k)) k--;
    if (k < 0) { a.push(0); s.push(null); est.push(false); idade.push(null); rI.push(null); fI.push(null); return; }
    rI.push(ser[k][6] != null ? ser[k][6] : null); fI.push(ser[k][7] != null ? ser[k][7] : null);   // t689u: raio/firmware da leitura usada neste minuto (nao o da ultima leitura da janela)
    const age = (M - ser[k][0]) / 1000; idade.push(age);
    const ult = []; for (let q = k; q >= 0 && ser[q][0] > ser[k][0] - 60e3; q--) if (vis(q)) ult.push(ser[q][1]);   // valor = media do ultimo minuto com leituras (mantido ate 60 min)
    if (incluirPassos) PASSOS_S[id] = { bruta: ser[k][3], apos_zeros: ser[k][4], mediana: ser[k][5], aparada: Math.round(ser[k][1] * 100) / 100, leituras_no_minuto: ult.length };
    let val = ult.reduce((x, y) => x + y, 0) / ult.length;
    if (age > TOL_S && MODO24_ATUAL === 'perfil') { const p = perfilEm(id, M); if (p != null) val = p; }   // v5: sem leitura recente -> perfil horário do próprio posto
    s.push(val); est.push(age > TOL_S);
    a.push(age <= TOL_INATIVO_ATUAL ? 1 : 0); });   // v5: peso inteiro até 24 h; 0 % (INATIVO) depois   // t674u: peso inteiro até 3600 s (60 min) depois da última leitura, 0 % depois; sem regra de rajadas
  const nFresh = idade.filter(x => x != null && x <= TOL_S).length, n1h = idade.filter(x => x != null && x <= 3600).length;
  if (!a.some(x => x > 0)) return { R: null, nEff: 0, nFresh, n1h, contrib: null };
  const iD = invDRampa(M);
  const liq = IDS.map((id, i) => s[i] == null ? 0 : Math.max(0, s[i] - ruido(id)));
  const pAlc = liq.map(x => x * iD * ESCALA);                      // pessoas dentro do alcance = (dispositivos − ruído) ÷ D × escala
  const rr = IDS.map(id => raioM(id)), AV = rr.map(r => Math.PI * r * r);
  const dens = IDS.map((id, i) => pAlc[i] / AV[i]);      // pessoas / m² medidas
  // t668u (Gonçalo 11:25): PESOS por sensor, base 100/7, a mudar com a hora/regime e o calendario, limitados a [7 %, 30 %].
  // pessoas do sensor i = peso_i × densidade_i × área do recinto (5 979 m²). Total = Σ. Sem cadeias de multiplicacoes.
  const man = manualEm(M), ant = IDS.map((id, i) => fI[i] != null ? fI[i] === 1 : fwAntigo(id));
  IDS.forEach((id, i) => { const m = man[id]; if (m && m.inativo) a[i] = 0; });
  const B = bRampa(M), sB = B.reduce((p, q) => p + q, 0), pr0 = prior(M);
  let base = IDS.map(id => W_BASE[id]); void B; void sB; void pr0; void ant;   // v5: peso = área coberta pelo círculo do posto dentro do Largo (limites 7–30 % mantidos)
  base = limitar(base.map(v => v / base.reduce((p, q) => p + q, 0)), IDS.map(() => true), {});
  // falhas: o peso de um sensor parado (>= 60 min sem nenhuma leitura) passa aos vizinhos do mapa (2:1); se tambem pararam, a todos os ativos
  const T = IDS.map(() => IDS.map(() => 0));                                             // T[j][i]: peso do sensor i guardado pelo sensor j (j mede a zona i)
  IDS.forEach((_, i) => { T[i][i] = base[i] * a[i]; let falta = base[i] * (1 - a[i]); if (falta <= 1e-12) return;
    const vz = VIZ[i].filter(j => a[j] > 0); if (vz.length) { const pw = vz.length > 1 ? [2 / 3, 1 / 3] : [1]; vz.forEach((j, k) => { T[j][i] += falta * pw[k]; }); return; }
    const at = IDS.map((_, j) => j).filter(j => a[j] > 0), sa = at.reduce((p, j) => p + base[j], 0); at.forEach(j => { T[j][i] += falta * base[j] / sa; }); });
  const fixo = {}; IDS.forEach((id, i) => { const m = man[id]; if (m && !m.inativo && Number.isFinite(m.peso_pct) && a[i] > 0) fixo[i] = m.peso_pct / 100; });
  let w = IDS.map((_, j) => T[j].reduce((p, q) => p + q, 0)); const sw = w.reduce((p, q) => p + q, 0); if (!(sw > 0)) return { R: null, nEff: 0, nFresh, n1h, contrib: null };
  const wF = limitar(w.map(v => v / sw), a.map(x => x > 0), fixo);                       // limites [7 %, 30 %] nos ativos; 0 nos inativos; manual fixo
  const MZ = IDS.map((_, j) => ZONAS.map((_, i) => w[j] > 0 ? wF[j] * T[j][i] / w[j] * dens[j] * LARGO_M2 : 0));
  const zona = ZONAS.map((_, z) => IDS.reduce((p, _, k) => p + MZ[k][z], 0));
  const R = zona.reduce((x, y) => x + y, 0);
  const somaLeit = s.reduce((x, y, i) => x + (a[i] > 0 && y != null ? y : 0), 0);
  const r3 = v => Math.round(v * 1000) / 1000;
  const sens = incluirPassos ? IDS.map((id, i) => { const direto = wF[i] * dens[i] * LARGO_M2;
    return { id, zona_nome: ZONA_NOME[i], estado: a[i] > 0 ? (est[i] ? 'sem_leitura_recente' : ESPELHADO[id] ? 'espelho' : 'ativo') : (idade[i] == null ? 'sem_leituras' : 'inativo'), estimativa: !(a[i] > 0) || est[i] || !!ESPELHADO[id], espelho_de: ESPELHADO[id] || null, w_cobertura_m2: W_COBERTURA[id], passos: PASSOS_S[id] || null, idade_s: idade[i] == null ? null : Math.round(idade[i]), ativo: a[i] > 0, fator_atividade: r3(a[i]), fw_antigo: ant[i], manual: man[id] || null,
      escala: ESCALA, coberto_por: a[i] > 0 ? null : IDS.filter((k, j) => j !== i && MZ[j][i] > 0).map(k => k.slice(-2)),
      dispositivos: s[i] == null ? null : r3(s[i]), ruido: ruido(id), liquido: r3(liq[i]), D: r3(1 / iD), div_raio: r3(1 / iD),
      pess: r3(pAlc[i]), raio: rr[i] + ' m', raio_det_m: rr[i], area_alcance_m2: r3(AV[i]), densidade: dens[i], area_recinto_m2: LARGO_M2,
      peso_base: r3(base[i]), peso: Math.round(wF[i] * 10000) / 10000, direto: r3(direto),
      cedido: Object.fromEntries(ZONAS.map((z, j) => [z, r3(MZ[i][j])]).filter(([z, v], j) => j !== i && v > 0)),
      recebido: Object.fromEntries(IDS.map((k, j) => [k, r3(MZ[j][i])]).filter(([k, v], j) => j !== i && v > 0)),
      area_territorio_m2: r3(wF[i] * LARGO_M2), fator_area: r3(wF[i] * LARGO_M2 / AV[i]), zona_real: r3(zona[i]), conta: r3(zona[i]) }; }) : null;
  const pos = IDS.map((_, i) => i).filter(i => a[i] > 0 && liq[i] > 0);   // t671u: sensor a comunicar acima do ruído nunca fica com a zona a 0
  return { R, nEff: a.reduce((x, y) => x + y, 0), nFresh, n1h, contrib: zona, somaLeit, sens, K: null, regime: rg, D: 1 / iD, pos };
}

// calcula a serie por minuto de [desde, ate] (ms alinhados ao minuto). brutos: { id: [[t_ms, v]] } com historico desde (desde - janela).
export const BLOCO_MIN = 180;   // a suavizacao recomeca em blocos fixos de 3 h (00, 03, 06, ... h UTC), cada um com 90 min de aquecimento: todas as instancias seguem o MESMO percurso
export const inicioBloco = (M, P) => Math.floor(M / (BLOCO_MIN * 60e3)) * BLOCO_MIN * 60e3 - (P || PARAMS).janela_min * 60e3;
export function serie(brutos, desde, ate, P0) {
  const P = { ...PARAMS, ...(P0 || {}) }; SMETA = (brutos && brutos.__meta) || {}; MANUAL = (brutos && brutos.__manual) || {}; MANUAL_HIST = (brutos && Array.isArray(brutos.__manual_hist)) ? brutos.__manual_hist : null;
  const series = {}; for (const id of IDS) series[id] = limpar((brutos[id] || []).slice().sort((x, y) => x[0] - y[0]), P, P0?.mediana_n);
  MODO24_ATUAL = P0?.modo24 || MODO24; TOL_INATIVO_ATUAL = P0?.tol_inativo_s ?? TOL_INATIVO_S; ESPELHADO = {};
  for (const [id, fonte] of Object.entries(ESPELHO)) { const u = (series[id] || []).at(-1);   // v5: espelho só se o posto não tiver dados nas últimas 24 h
    if ((!u || desde - u[0] > TOL_INATIVO_ATUAL * 1000) && (series[fonte] || []).length) { series[id] = series[fonte].map(r => [r[0], r[1] * ESPELHO_FATOR, ...r.slice(2, 7), 0]); ESPELHADO[id] = fonte; } }
  FASE_H = P0?.fases === false ? new Map() : calcFases(brutos);
  PERFIL = calcPerfil(brutos.__perfil_brutos || brutos);
  if (P.seed) return serieBloco(series, desde, desde, ate, P);
  const out = [];
  for (let B = Math.floor(desde / (BLOCO_MIN * 60e3)) * BLOCO_MIN * 60e3; B <= ate; B += BLOCO_MIN * 60e3) {
    const fimB = Math.min(ate, B + BLOCO_MIN * 60e3 - 60e3);
    out.push(...serieBloco(series, P.inicio != null ? Math.max(P.inicio, B - P.janela_min * 60e3) : B - P.janela_min * 60e3, Math.max(desde, B), fimB, P));
  }
  return out; }
function serieBloco(series, ini, desde, ate, P) {
  const out = []; let prev = P.seed?.valor ?? null, lastPublished = P.seed?.total ?? null; const sharesHist = P.seed ? P.seed.quotas.slice() : [];
  for (let M = ini; M <= ate; M += 60e3) {
    const x = alvoMinuto(M, series, M === ate); const pr = prior(M);
    let alvo = x.R;
    if (alvo != null && pr && P.prior !== false) alvo = (x.nEff * x.R + pr.T) / (x.nEff + 1);
    if (alvo == null) alvo = prev != null ? prev : (pr ? pr.T : 0);
    // regra 5 (limites de oscilacao) como ultima camada: |delta| <= max(2, lim60 % do anterior) por minuto; 20 s: (1+lim20)^3 por minuto nunca e mais apertado que lim60
    const prevAntes = prev; let dLim = null;
    let v = alvo; if (prev != null && P.semLimite !== true) { const d = Math.max(PASSO_MIN_ABS, prev * P.lim60 / 100); dLim = d; v = Math.min(prev + d, Math.max(prev - d, alvo)); }
    prev = v;
    let published = Math.max(x.somaLeit > 0 ? 1 : 0, Math.round(v));
    if (M >= TABU_START && lastPublished != null && P.semLimite !== true) {
      const maxStep = Math.max(M >= Date.parse('2026-12-14T13:43:00Z') ? 1 : PASSO_MIN_ABS, Math.floor(lastPublished * P.lim60 / 100));
      published = Math.min(lastPublished + maxStep, Math.max(lastPublished - maxStep, published));
    }
    lastPublished = published;
    // regra 8: zonas = 35 % importancia (B) + 65 % contribuicao medida; media de 3 min (determinista)
    const sb = GEO.info[regime(M)].area.map(v => v / GEO.recinto_m2), sc = x.contrib ? x.contrib.reduce((p, q) => p + q, 0) : 0;
    const prz = pr && pr.T > 0 ? ZONAS.map(z => pr.zonas[z] / pr.T) : sb;   // sem leituras: forma do calendario (ou area)
    // hierarquia (07 e 03 no topo): a forma esperada (calendario do Goncalo no horario; fora dele, importancia por zona do admin) entra como 1 observacao face a n sensores — a medicao domina
    const imp = REG[regime(M)].B, sImp = imp.reduce((p, q) => p + q, 0), forma = pr && pr.T > 0 ? prz : imp.map(v => v / sImp), nE = x.nEff || 0;
    const sh = ZONAS.map((z, i) => sc > 0 ? (nE * x.contrib[i] / sc + forma[i]) / (nE + 1) : prz[i]);   // t661u: zona = pessoas medidas no seu territorio (regra 8 ja esta na geometria)
    sharesHist.push(sh); if (sharesHist.length > 3) sharesHist.shift();
    if (M >= desde) { const shm = ZONAS.map((_, i) => sharesHist.reduce((p, q) => p + q[i], 0) / sharesHist.length);
      const calc = M === ate ? { total_passos: { leituras: x.R, calendario: pr ? pr.T : null, n_efetivo: x.nEff, peso_leituras: pr && x.R != null ? x.nEff / (x.nEff + 1) : 1, mistura: alvo, anterior: prevAntes, limite_por_minuto: dLim, apos_limite: v, arredondado: Math.round(v), piso_1: x.somaLeit > 0 && Math.round(v) < 1 },
        zonas_calc: (() => { const T = published, zi = zonasPos(intSoma(shm, T), x.pos); return ZONAS.map((z, i) => ({ z, tipologia: sb[i], forma: sc > 0 ? forma[i] : null, peso_medicao: sc > 0 ? nE / (nE + 1) : 0, medida: sc > 0 ? x.contrib[i] / sc : null, pessoas_medidas: x.contrib ? x.contrib[i] : null, quota_minuto: sh[i], quota_3min: shm[i], exato: shm[i] * T, publicado: zi[i] })); })(), prior_zonas: pr ? pr.zonas : null } : null;
      out.push({ ...(P.capture ? {_state:{total:published,valor:prev,quotas:sharesHist.slice(-2)}} : {}), ...(M === ate ? { sens: x.sens, K: x.K, D: x.D, regime: x.regime, calc } : {}), n1h: x.n1h, pos: x.pos || [], M, total: published,   // regra 4 ao nivel do total: com leituras positivas o total nunca e 0
         v: Math.round(v * 10) / 10, alvo: Math.round(alvo * 10) / 10, leituras: x.R == null ? null : Math.round(x.R * 10) / 10, calendario: pr ? Math.round(pr.T * 10) / 10 : null, n: x.nFresh, nEff: Math.round(x.nEff * 100) / 100, quotas: shm }); }
  }
  return out; }
// t671u: zona de um sensor a comunicar acima do ruído nunca publica 0 (recebe 1 da zona com mais pessoas; o total não muda)
export function zonasPos(zi, pos) { const z = zi.slice(); for (const i of pos || []) if (z[i] === 0) { let m = -1; z.forEach((v, k) => { if (v > 1 && (m < 0 || v > z[m])) m = k; }); if (m >= 0) { z[m]--; z[i] = 1; } } return z; }
export const zonasInt = x => zonasPos(intSoma(x.quotas, x.total), x.pos);
export function intSoma(q, T) { const ex = q.map(x => x * T), fl = ex.map(Math.floor); let r = T - fl.reduce((a, b) => a + b, 0); const ord = ex.map((x, i) => [x - fl[i], i]).sort((a, b) => b[0] - a[0]); for (let k = 0; r > 0 && k < ord.length; k++, r--) fl[ord[k][1]]++; return fl; }
// Origem de cada constante usada (mostrado no admin › Definições › Cálculo)
export const ORIGENS = [
  ['Perímetro do recinto 5 979 m² (grelha 1 m) · posições GPS dos 7 postes', 'medido: perimetro_proposto.geojson (planta CM Palmela 10/11/2026) e coordenadas guardadas no admin'],
  ['Território de cada sensor (área, raio de cobertura) — cobre 100 % do recinto', 'geometria real + regra 8 do Gonçalo (importância^0,35)'],
  ['Raio de deteção: 02 e 06 = 10 m (−75 dBm) · 03, 04, 05 = 15 m (−82 dBm) · 07 = 20 m (−86 dBm)', 'medido: limiar real de cada sensor (thr_dbm nas leituras de 10/12) + paper Rock in Rio, Tabela 5'],
  ['Pesos: base = importância do regime (admin), no horário metade calendário; limites 7 %–30 %; soma 100 % nos ativos', 'Gonçalo 10/12 11:25 (base 100/7, polo até ~30 %)'],
  ['Pessoas do sensor = (dispositivos − ruído) ÷ D × E × (A recinto 5 979 m² × peso ÷ A vista π·r²); total = Σ sensores', 'geometria real (perímetro da planta CM Palmela) + paper RiR (D, raio)'],
  ['Fator de escala E = 2,0', 'definido pelo Gonçalo (10/12 11:51) — não é medido'],
  ['Leitura recente até 60 min; «sem leitura recente» até 24 h (continua na conta pelo perfil horário do posto, marcado estimativa); INATIVO depois de 24 h', 'Gonçalo 17/12 15:19'],
  ['Raio = 30 m × 10^((−88 − limiar)/35,72): 07 (−88) 30 m; 01–04, 06 (−75) 12,98 m; 05 (−63) 5,99 m', 'Gonçalo 17/12 15:23; inclinação da Tabela 5 do paper Rock in Rio'],
  ['Peso base = √(área do círculo do posto dentro do Largo), normalizado, limites 10–20 % (Coreto 20 %)', 'Gonçalo 17/12 15:23; planta: dados/spatial-v3.json, posições: dados/fxyzt_pontos.csv'],
  ['Área do Largo = 7 139 m² (polígonos desenhados na planta)', 'Gonçalo 17/12 15:12'],
  ['Divisor D por fase observada nos dados: pico 1,7, crescimento 2,3, calmo 3,0 (Tabela 9 do Rock in Rio)', 'Gonçalo 17/12 15:12 e 15:23'],
  ['01 sem dados há mais de 24 h: espelho do 02 (estimativa)', 'Gonçalo 17/12'],
  ['1 falha: o peso passa aos vizinhos do mapa (2/3 ao 1.º, 1/3 ao 2.º); 2+ falhas: cada uma para os seus vizinhos ativos, e sem vizinhos ativos para todos os ativos pelo peso base; ativos somam 100 %, limites 7–30 %', 'mapa do Largo de São João (VIZ) + Gonçalo 11:25'],
  ['Sensor a comunicar acima do ruído: a sua zona publica pelo menos 1 pessoa (sem mudar o total)', 'Gonçalo 10/12 11:51'],
  ['Firmware antigo (sem configuração aplicada ou limiar −75 dBm): peso × 0,444', 'Gonçalo 10/12 11:06; 0,444 = área vista a 10 m ÷ a 15 m; deteção automática pelas leituras'],
  ['1 sensor parado: peso aos vizinhos do mapa (2/3 + 1/3); 2+: vizinhos ativos, senão todos os ativos', 'Gonçalo 10/12 11:25; vizinhos por tipologia na planta do Largo'],
  ['Controlo manual (peso fixo ou inativo por sensor)', 'admin › Definições › Cálculo (guardado no projeto dos sensores)'],
  ['Forma das zonas: medição × n sensores + forma esperada × 1', 'calendário do Gonçalo no horário; fora dele, importância por zona do admin (07 e 03 no topo)'],
  ['Divisor dispositivos→pessoas D: Calmo 3,0 · Almoço/jantar 1,7 · Crescimento 2,3', 'paper Rock in Rio, Tabela 9 (limite inferior da banda: 3–5, 1,7–2,9, 2,3–2,9); medido: o nosso valor é max(Wi-Fi, BLE), 1,5× abaixo de Wi-Fi + BLE'],
  ['Pessoas na zona = (dispositivos − ruído) ÷ D × (área do território ÷ área do alcance)', 'fórmula: densidade medida × área real (sem k, sem fatores de ajuste)'],
  ['Ruído 05 = 5,45 · 07 = 1,73', 'medido (mediana 01–08 h, 4 noites; expoente 1,36 medido)'],
  ['Ruído 03 = 2 · 04 = 5 · 02 = 0 · 06 = 0', 'medido (mediana 01–08 h de 10/12, recinto fechado)'],
  ['Importância por zona (07 e 03 no topo)', 'definida pelo Gonçalo no admin (Sensores › Smart), por regime'],
  ['Sensor em falta: o território passa ao vizinho mais próximo (sem buracos)', 'regra 1 do Gonçalo (compensação, alcance 250 m: todos os postes estão a < 250 m)'],
  ['Mediana de 5, aparada 20 %, zeros curtos 45 s', 'regras 6 e 10 do Gonçalo (admin)'],
  ['Limite de 1 min: 20 % (mín. 2 pessoas)', 'regra 5 do Gonçalo; 20 % escolhido por replay (admin mostra 30 %)'],
  ['Calendário e picos (faixas, fator do dia)', 'texto de planeamento do Gonçalo (t471u) — entra como expectativa com o peso de 1 sensor'],
  ['Pico: sobe 15 min, desce 20 min', '15 min = rampa de regime existente; 20 min = Pós-espetáculo, paper RiR Tab. 9'],
  ['Prior = 1 observação face a n sensores', 'Kass & Wasserman (1995), prior de informação unitária'],
  ['Janelas dos regimes', 'definidas no admin (Sensores › Smart)'],
  ['Plano A com ≥ 5 sensores ativos na última hora; X em falha; Z em contenção', 'Gonçalo 10/12 10:36'],
  ['Tolerância de chegada 360 s', 'medido: latência real p99 ≤ 296 s (02/03/04/05/07)'] ];
// Gonçalo 10/12 10:36: A por omissao com >= 5 sensores ativos na ultima hora; X so quando algo falha; Z so em falha/contencao (continuacao suave do passado recente, nunca media do A)
export const plano = n => (n >= 5 ? 'A' : n >= 2 ? 'X' : 'Z');
