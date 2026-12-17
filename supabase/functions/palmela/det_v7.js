// det_v7.js · Planta Smart Homes · Palmela «Viva o Natal 2026» · motor v7 (Gonçalo 17/12/2026 16:14)
// «Cada área tem o seu peso no terreno, cada lugar tem as suas divisões, cada sensor cobre a sua área específica. Depois é que se une tudo.»
// Determinístico: o número de cada minuto é função pura das leituras + configuração (manual > auto > defeito).
// pessoas_zona_i = (juntos_i − ruído_i) ÷ cobertura_i (m² do círculo dentro do Largo) × (peso_i × 7 139,17 m²) ÷ D(fase) × escala
// TOTAL = Σ das 7 zonas (sem calendário). Só contagens agregadas; nenhum identificador de dispositivo.
export const VERSAO_V7 = 'palmela-v7 (17/12/2026)';
export const IDS = ['PAL26-01', 'PAL26-02', 'PAL26-03', 'PAL26-04', 'PAL26-05', 'PAL26-06', 'PAL26-07'];
export const ZONAS = ['Z01', 'Z02', 'Z03', 'Z04', 'Z05', 'Z06', 'Z07'];
export const ZONA_NOME = ['Mercado superior', 'Mercado inferior', 'Presépio', 'Rulotes', 'Árvore de Natal', 'Bosque', 'Coreto'];
export const LARGO_M2 = 7139.17;   // dados/spatial-v3.json grossM2 (planta CM Palmela 10/11/2026)
// cobertura (m²) do círculo de cada posto DENTRO dos polígonos do Largo, para raios 5–40 m (grelha 0,5 m; posições dados/fxyzt_pontos.csv)
export const COB = {"raios":[5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40],"cobertura_m2":{"PAL26-01":[72.5,98.5,126.5,157.75,191.5,226.25,257.75,291,324.25,359.25,395.25,433.5,472.75,514.25,557,600.25,644.75,691.25,740.75,791.5,843.25,894.75,949.25,1006,1064.25,1124,1184.5,1245.5,1311,1376.25,1443.5,1512.5,1581.5,1652.5,1726.5,1797.5],"PAL26-02":[40.25,57.5,78,102.5,128.75,158.5,192,228.75,266.75,305,342.25,381,422.25,464.5,507.25,552.25,597,645,691.75,738.25,783.75,829.5,875.25,923.25,973,1024,1075.25,1128.25,1182,1238.25,1296.5,1356,1417,1478.75,1542.5,1608],"PAL26-03":[15.5,26.75,43,63.25,86.5,113.25,142.5,175.25,212.25,250.25,292.5,337,385,434,488.75,545,605,666,732,800.25,872.25,946.25,1023.25,1104.25,1187,1273.5,1362.25,1457.75,1552.25,1651.75,1751,1854.5,1945.25,2034.25,2117.25,2199.25],"PAL26-04":[78.25,106.5,137.5,172.25,208.25,249,291,336.5,385,438.5,493.5,552.25,612.75,676.25,744.75,815.5,890,967.5,1047.5,1127.75,1216.25,1306.5,1397.5,1477.5,1554,1629,1704.5,1777.5,1848.25,1918.75,1986.75,2055.5,2124.5,2195.25,2268,2346.5],"PAL26-05":[78.5,111.75,152.75,199.75,254.25,313.25,379.25,450.75,529.25,615,702.25,786.75,871.75,957,1044,1131,1217,1306,1395.5,1485,1575.75,1669,1761.25,1858.75,1953,2051,2149,2251.25,2352.25,2449.5,2534.75,2614.25,2686.5,2752.75,2814.75,2871.25],"PAL26-06":[58,79,103.75,130.75,161.5,194.75,231,271.5,314.75,361.25,409.75,462.75,517.75,580.75,652.75,737.5,826,921,1023.5,1131.5,1244.25,1361,1478.25,1599,1722.25,1842.5,1953.5,2060.5,2165,2267,2369.5,2470.25,2568,2666.5,2763.5,2856.75],"PAL26-07":[77.75,113.25,153.25,200.25,252.25,304,356.25,412.5,470.25,530.75,595.5,662.5,732.75,804.75,880.75,959.25,1042.25,1126,1216.25,1307,1398,1489.25,1574.75,1655.25,1734.5,1812,1887.75,1964.25,2040.75,2116,2193,2272.25,2350,2431.25,2510.25,2589]}};
export const cobertura = (id, r) => { const rs = COB.raios, a = COB.cobertura_m2[id]; const x = Math.min(rs[rs.length - 1], Math.max(rs[0], r)); const k = Math.min(rs.length - 2, Math.floor(x - rs[0])); const f = x - rs[k]; return a[k] * (1 - f) + a[k + 1] * f; };
// raio = 30 m × 10^((−75 − limiar)/35,72), limitado a 15–35 m [CONFIRMAR: 30 m nominal dito pelo Gonçalo; inclinação 35,72 dB/década = ajuste à Tabela 5 do paper Rock in Rio]
export const raioDeLimiar = (thr, rnom = 30, ref = -75) => Math.min(35, Math.max(15, rnom * Math.pow(10, (ref - thr) / 35.72)));
export const THR = { 'PAL26-01': -75, 'PAL26-02': -75, 'PAL26-03': -75, 'PAL26-04': -75, 'PAL26-05': -63, 'PAL26-06': -75, 'PAL26-07': -88 };
export const LIMITES = { peso: [0.10, 0.20], peso_coreto: [0.18, 0.22], raio_m: [15, 35], D: { calmo: [3.0, 5.0], cresc: [2.3, 2.9], pico: [1.0, 1.7] }, rho: [0, 1], escala: [1, 3] };
// defeito: pesos = √(área do Largo coberta só por esse posto, sobreposições repartidas), Coreto 20 %, restantes 11–15 %; soma 100 %
export const DEFEITO = { versao: 'defeito-v7', rho: 0, escala: 2.0, D: { calmo: 3.0, cresc: 2.3, pico: 1.7 },
  sensores: Object.fromEntries(IDS.map((id, i) => [id, { dbm: THR[id], raio_m: raioDeLimiar(THR[id]), peso: [0.1414, 0.1307, 0.1204, 0.1408, 0.1167, 0.15, 0.2][i], ruido: null }])),
  espelho: { 'PAL26-01': { de: 'PAL26-02', amplitude: 0.04 } }, fase: { pico: 0.75, cresc: 0.40 }, tol_recente_s: 3600, tol_inativo_s: 86400 };
// prioridade: manual > auto > defeito (campo a campo)
export function resolver(cfg) { const m = (cfg && cfg.manual) || {}, a = (cfg && cfg.auto) || {}, d = DEFEITO;
  const pick = (k) => m[k] != null ? m[k] : a[k] != null ? a[k] : d[k];
  const sens = Object.fromEntries(IDS.map(id => { const sm = (m.sensores || {})[id] || {}, sa = (a.sensores || {})[id] || {}, sd = d.sensores[id];
    const g = k => sm[k] != null ? sm[k] : sa[k] != null ? sa[k] : sd[k];
    const dbm = Number(g('dbm')); const raioManual = sm.raio_m != null ? Number(sm.raio_m) : sa.raio_m != null ? Number(sa.raio_m) : null;
    return [id, { dbm, raio_m: Math.min(35, Math.max(15, raioManual != null ? raioManual : raioDeLimiar(dbm))), peso: Number(g('peso')), ruido: g('ruido'), area_m2: g('area_m2') }]; }));
  // pesos: limites 10–20 % (Coreto 18–22 %), normalizados a 100 %
  const w = IDS.map(id => sens[id].peso); w[6] = Math.min(0.22, Math.max(0.18, w[6]));
  for (let it = 0; it < 50; it++) { let s = 0; for (let i = 0; i < 6; i++) { w[i] = Math.min(0.20, Math.max(0.10, w[i])); s += w[i]; } for (let i = 0; i < 6; i++) w[i] = w[i] / s * (1 - w[6]); if (w.slice(0, 6).every(x => x >= 0.1 - 1e-9 && x <= 0.2 + 1e-9)) break; }
  IDS.forEach((id, i) => { sens[id].peso = w[i]; });
  const Dm = { ...d.D, ...(a.D || {}), ...(m.D || {}) };
  return { rho: Math.min(1, Math.max(0, Number(pick('rho')))), escala: Number(pick('escala')), D: Dm, sensores: sens, espelho: d.espelho, fase: d.fase, tol_recente_s: d.tol_recente_s, tol_inativo_s: d.tol_inativo_s,
    origem: { manual: Object.keys(m).length > 0, auto: Object.keys(a).length > 0 } }; }
// 01 = 02 × (1 + 0,04 × sin(2π × frac(minuto × φ))), φ = 0,618…: variação determinística ±4 %, igual em todas as instâncias
export const fatorEspelho = (M, amp = 0.04) => { const m = Math.floor(M / 60000); const fr = (m * 0.6180339887498949) % 1; return 1 + amp * Math.sin(2 * Math.PI * fr); };
const median = a => { const b = a.slice().sort((x, y) => x - y), k = b.length >> 1; return b.length ? (b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2) : null; };
// juntos = Wi-Fi + BLE − ρ × min(Wi-Fi, BLE). O nó envia max(Wi-Fi, BLE); o fator horário (W + B − ρ·min)/max vem das médias horárias de festival_sensor_readings.
export function fatorJuntos(wb, id, M, rho) { const src = id === 'PAL26-01' ? 'PAL26-02' : id; const h = Math.floor(M / 3600e3); const x = wb && wb[src] && wb[src][h];
  const base = wb && wb[src] && wb[src].media; const [w, b] = x && Math.max(x[0], x[1]) > 0 ? x : base || WB_MEDIA[src] || [1, 0.5]; const mx = Math.max(w, b); return mx > 0 ? (w + b - rho * Math.min(w, b)) / mx : 1; }
// série por minuto [desde, ate]; H: { id: [[t_ms, v, ...]] } (ingest/brutos) com 8 dias de histórico para o perfil; wb: { id: { [hora]: [wifi, ble], media: [w, b] } }
export function serieV7(H, wb, desde, ate, cfg) { const C = resolver(cfg), out = [];
  const ser = {}, hor = {};
  for (const id of IDS) { const a = (H[id] || []).slice().sort((x, y) => x[0] - y[0]); ser[id] = a; const hm = new Map(); for (const r of a) { const h = Math.floor(r[0] / 3600e3), x = hm.get(h) || [0, 0]; x[0] += r[1]; x[1]++; hm.set(h, x); } const hh = new Map(); for (const [h, [s, n]] of hm) if (n >= 5) hh.set(h, s / n); hor[id] = hh; }
  const valor = (id, M) => { const a = ser[id]; let lo = 0, hi = a.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m][0] <= M) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k < 0) return { v: null, estado: 'sem_leituras' }; const age = (M - a[k][0]) / 1000;
    if (age > C.tol_inativo_s) return { v: null, estado: 'inativo' };
    if (age <= C.tol_recente_s) { const w = []; for (let q = k; q >= 0 && a[q][0] > M - 5 * 60e3; q--) w.push(a[q][1]); return { v: median(w.length ? w : [a[k][1]]), estado: 'ativo' }; }   // mediana dos últimos 5 min
    const H0 = Math.floor(M / 3600e3), p = []; for (let d = 1; d <= 7; d++) { const x = hor[id].get(H0 - 24 * d); if (x != null) p.push(x); }
    return { v: p.length ? median(p) : a[k][1], estado: 'sem_leitura_recente' }; };   // perfil horário do próprio posto (estimativa)
  // ruído: manual/auto ou mediana noturna (01–08 h) dos 7 dias anteriores
  const ruido = {}; for (const id of IDS) { const r = C.sensores[id].ruido; if (r != null) { ruido[id] = Number(r); continue; } const v = []; for (const [h, x] of hor[id]) { const hh = ((h % 24) + 24) % 24; if (hh >= 1 && hh < 8 && h * 3600e3 < desde && h * 3600e3 >= desde - 7 * 86400e3) v.push(x); } ruido[id] = v.length ? median(v) : 0; }
  ruido['PAL26-01'] = ruido['PAL26-02'];
  // fase por hora a partir do Largo líquido (causal, máximo do dia até essa hora)
  const faseH = new Map(); { const L = new Map(); for (const id of IDS.slice(1)) for (const [h, x] of hor[id]) L.set(h, (L.get(h) || 0) + Math.max(0, x * fatorJuntos(wb, id, h * 3600e3, C.rho) - ruido[id])); let dia = null, mx = 0;
    for (const [h, v] of [...L].sort((a, b) => a[0] - b[0])) { const d = Math.floor(h / 24); if (d !== dia) { dia = d; mx = 0; } mx = Math.max(mx, v); faseH.set(h, mx > 0 && v >= C.fase.pico * mx ? 'pico' : mx > 0 && v >= C.fase.cresc * mx ? 'cresc' : 'calmo'); } }
  for (let M = desde; M <= ate; M += 60e3) { const fase = faseH.get(Math.floor(M / 3600e3)) || 'calmo', D = C.D[fase];
    const zonas = IDS.map((id, i) => { const s = C.sensores[id]; let x;
      if (id === 'PAL26-01' && (!ser[id].length || (M - ser[id][ser[id].length - 1][0]) / 1000 > C.tol_inativo_s)) { const y = valor('PAL26-02', M); x = { v: y.v == null ? null : y.v * fatorEspelho(M, C.espelho['PAL26-01'].amplitude), estado: y.v == null ? y.estado : 'espelho' }; }
      else x = valor(id, M);
      if (x.v == null) return { id, z: ZONAS[i], estado: x.estado, pessoas: 0, estimativa: true };
      const fj = fatorJuntos(wb, id, M, C.rho), juntos = x.v * fj, liq = Math.max(0, juntos - ruido[id]);
      const cob = cobertura(id, s.raio_m), area = s.area_m2 != null ? Number(s.area_m2) : s.peso * LARGO_M2;
      const pessoas = liq / cob * area / D * C.escala;
      return { id, z: ZONAS[i], estado: x.estado, estimativa: x.estado !== 'ativo', dispositivos: x.v, fator_juntos: fj, juntos, ruido: ruido[id], liquido: liq, raio_m: s.raio_m, cobertura_m2: cob, peso: s.peso, area_zona_m2: area, D, fase, escala: C.escala, pessoas }; });
    const ex = zonas.map(z => z.pessoas), T = Math.round(ex.reduce((a, b) => a + b, 0)), zi = intSoma(ex, T);
    zonas.forEach((z, i) => { z.publicado = zi[i]; });
    out.push({ M, total: T, zonas: zi, fase, D, det: zonas }); }
  return { config: C, serie: out }; }
// inteiros por zona que somam exatamente o total (maiores restos)
export function intSoma(ex, T) { const s = ex.reduce((a, b) => a + b, 0) || 1, q = ex.map(x => x / s * T), fl = q.map(Math.floor); let r = T - fl.reduce((a, b) => a + b, 0); const ord = q.map((x, i) => [x - fl[i], i]).sort((a, b) => b[0] - a[0]); for (let k = 0; r > 0 && k < ord.length; k++, r--) fl[ord[k][1]]++; return fl; }
export const presencas = pessoaMin => Math.ceil(pessoaMin / 51.75);   // 45 min × reentrada 1,15 (regra 2 do admin)
// ---- calibração automática (recozimento simulado, semente fixa; corre fora do minuto ao vivo, a pedido do admin)
// objetivo = coerência das densidades nos postos sobrepostos + 2 × estabilidade do perfil horário + 2 × proximidade aos picos medidos + 0,05 × regularização ao defeito
const SOBREP = [['PAL26-03', 'PAL26-07', 1220], ['PAL26-04', 'PAL26-06', 1284], ['PAL26-04', 'PAL26-07', 307], ['PAL26-05', 'PAL26-06', 242], ['PAL26-03', 'PAL26-04', 127], ['PAL26-03', 'PAL26-06', 112], ['PAL26-06', 'PAL26-07', 98], ['PAL26-02', 'PAL26-07', 83]];
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function objetivoV7(H, wb, desde, ate, cand) { const { serie } = serieV7(H, wb, desde, ate, { auto: cand });
  let coh = 0, nw = 0; for (const [a, b, ar] of SOBREP) { const ia = IDS.indexOf(a), ib = IDS.indexOf(b); let s = 0, n = 0; for (const x of serie) { const A = x.det[ia], B = x.det[ib]; if (A.estado !== 'ativo' || B.estado !== 'ativo') continue; const da = A.liquido / A.cobertura_m2 + 2e-3, db = B.liquido / B.cobertura_m2 + 2e-3; s += Math.log(da / db) ** 2; n++; } if (n >= 60) { coh += ar * s / n; nw += ar; } }
  coh = nw ? coh / nw : 0;
  const dias = new Map(); for (const x of serie) { const d = Math.floor(x.M / 86400e3); (dias.get(d) || dias.set(d, []).get(d)).push(x); }
  const prof = []; let pk = 0, nd = 0;
  for (const [, xs] of dias) { const h = new Array(12).fill(0), c = new Array(12).fill(0); for (const x of xs) { const hh = Math.floor((x.M % 86400e3) / 3600e3) - 10; if (hh >= 0 && hh < 12) { h[hh] += x.total; c[hh]++; } } const v = h.map((s, i) => c[i] ? s / c[i] : 0), sv = v.reduce((a, b) => a + b, 0); if (sv > 0) prof.push(v.map(x => x / sv));
    if (xs.length >= 600) { const tot = xs.map(x => x.total), raw = xs.map(x => x.det.reduce((a, z) => a + (z.liquido || 0), 0)); const am = tot.indexOf(Math.max(...tot)), bm = raw.indexOf(Math.max(...raw)); const mt = tot.reduce((a, b) => a + b, 0) / tot.length || 1e-6, mr = raw.reduce((a, b) => a + b, 0) / raw.length || 1e-6; const ra = (Math.max(...tot) / mt) / (Math.max(...raw) / mr); pk += Math.abs(am - bm) / 1440 + (ra - 1) ** 2; nd++; } }
  let stab = 0; if (prof.length > 1) { for (let i = 0; i < 12; i++) { const col = prof.map(p => p[i]), m = col.reduce((a, b) => a + b, 0) / col.length, sd = Math.sqrt(col.reduce((a, b) => a + (b - m) ** 2, 0) / col.length); stab += sd / Math.max(m, 1e-6); } stab /= 12; }
  pk /= Math.max(nd, 1);
  const d0 = resolver({}), c = resolver({ auto: cand }); let reg = 0; IDS.forEach(id => { reg += ((c.sensores[id].peso - d0.sensores[id].peso) / 0.02) ** 2 / 7 + ((c.sensores[id].raio_m - d0.sensores[id].raio_m) / 5) ** 2 / 7; }); for (const f of ['calmo', 'cresc', 'pico']) reg += ((c.D[f] - d0.D[f]) / 0.5) ** 2 / 3;
  return { J: coh + 2 * stab + 2 * pk + 0.05 * reg, coerencia: coh, estabilidade: stab, picos: pk, regularizacao: reg }; }
export function calibrarAuto(H, wb, desde, ate, base, iter = 300) { const R = mulberry(20261217), g = () => { let s = 0; for (let i = 0; i < 6; i++) s += R(); return s - 3; };
  const d0 = resolver({ auto: base || {} }); let cur = { rho: d0.rho, D: { ...d0.D }, sensores: Object.fromEntries(IDS.map(id => [id, { peso: d0.sensores[id].peso, raio_m: d0.sensores[id].raio_m }])) };
  let cj = objetivoV7(H, wb, desde, ate, cur).J, best = JSON.parse(JSON.stringify(cur)), bj = cj, T = 0.2;
  for (let i = 0; i < iter; i++) { const s = 1 - 0.8 * i / iter, c = JSON.parse(JSON.stringify(cur));
    IDS.forEach(id => { c.sensores[id].peso += 0.01 * s * g(); c.sensores[id].raio_m = Math.min(35, Math.max(15, c.sensores[id].raio_m + 3 * s * g())); });
    c.sensores['PAL26-01'].raio_m = c.sensores['PAL26-02'].raio_m;
    c.D = { calmo: Math.min(5, Math.max(3, c.D.calmo + 0.2 * s * g())), cresc: Math.min(2.9, Math.max(2.3, c.D.cresc + 0.2 * s * g())), pico: Math.min(1.7, Math.max(1.0, c.D.pico + 0.2 * s * g())) };
    c.rho = Math.min(1, Math.max(0, c.rho + 0.1 * s * g()));
    const r = resolver({ auto: c }); IDS.forEach(id => { c.sensores[id].peso = r.sensores[id].peso; });
    const j = objetivoV7(H, wb, desde, ate, c).J; if (j < cj || R() < Math.exp((cj - j) / T)) { cur = c; cj = j; } if (cj < bj) { best = JSON.parse(JSON.stringify(cur)); bj = cj; } T *= 0.99; }
  return { auto: best, J: bj, J_defeito: objetivoV7(H, wb, desde, ate, {}).J, metodo: 'recozimento simulado (semente 20261217)' }; }
// médias Wi-Fi/BLE por posto 13–17/12 (brutos_por_no_hora.csv), usadas quando falta a hora
export const WB_MEDIA = {"PAL26-02": [1.5, 2.167], "PAL26-03": [1.651, 0.607], "PAL26-04": [6.661, 6.717], "PAL26-05": [0.303, 0.291], "PAL26-06": [2.533, 3.558], "PAL26-07": [7.234, 8.08], "PAL26-01": [1.5, 2.167]};
// resultado da calibração automática corrida a 17/12/2026 sobre 13–17/12 (v7_auto.py, recozimento simulado, ρ fixo 0)
export const AUTO_17DEZ = {"versao": "auto-v7-sa-13a17dez", "rho": 0, "D": {"calmo": 3.141, "cresc": 2.3, "pico": 1.7}, "sensores": {"PAL26-01": {"peso": 0.1252, "raio_m": 26.0}, "PAL26-02": {"peso": 0.1284, "raio_m": 26.0}, "PAL26-03": {"peso": 0.1352, "raio_m": 21.9}, "PAL26-04": {"peso": 0.1362, "raio_m": 35.0}, "PAL26-05": {"peso": 0.1198, "raio_m": 15.0}, "PAL26-06": {"peso": 0.1451, "raio_m": 20.3}, "PAL26-07": {"peso": 0.21, "raio_m": 35.0}}, "J_defeito": 1.351, "J_auto": 1.1503};
