// det_v11.js · Planta Smart Homes · Palmela · motor v11 (Gonçalo 17/12/2026 17:33): divisores 2,5/1,5/0,9/1,5; cobertura 100 % = ÷ 0,84: o peso NÃO multiplica
// leitura_i = bruto_i (Wi-Fi + BLE) × M_i(estado da hora). TOTAL = Σ_ativos leitura_i ÷ Σ_ativos peso_i (7 ativos → soma simples). Zona i = peso_i × TOTAL (a soma das zonas = TOTAL). Sem ruído, sem área, sem escala, sem calendário.
// A área da zona só calibra o peso por defeito (nunca multiplica). M = 1/D (Tab. 9 Rock in Rio). Prioridade: manual > auto > defeito.
export const VERSAO_V7 = 'palmela-v11 (17/12/2026)';
export const IDS = ['PAL26-01','PAL26-02','PAL26-03','PAL26-04','PAL26-05','PAL26-06','PAL26-07'];
export const ZONAS = ['Z01','Z02','Z03','Z04','Z05','Z06','Z07'];
export const ZONA_NOME = ['Mercado superior','Mercado inferior','Presépio','Rulotes','Árvore de Natal','Bosque','Coreto'];
export const ESTADOS = ['calmo','cresc','pico','pos'];
export const AREA_ZONA = [720.87,778.93,653.53,782.01,2074.24,456.2,925.86];   // dados/spatial-v3.json usableM2 (só para o peso)
export const LIMITES = { peso: [0.10, 0.20], peso_coreto: [0.18, 0.22], M: { calmo: [1 / 2.5 / 1.1, 1 / 2.5 * 1.1], cresc: [1 / 1.5 / 1.1, 1 / 1.5 * 1.1], pico: [1 / 0.9 / 1.1, 1 / 0.9 * 1.1], pos: [1 / 1.5 / 1.1, 1 / 1.5 * 1.1] }, dbm_delta: 6, variacao_max: 0.20 };   // M = 1/divisor do Gonçalo ±10 %
export const raioDeDbm = d => Math.min(35, Math.max(15, 30 * Math.pow(10, (-75 - d) / 35.72)));   // 30 m nominais a −75 dBm [CONFIRMAR]
export function pesoDeArea(dbm, coreto = 0.20) { const b = AREA_ZONA.map((a, i) => Math.sqrt(a) * Math.sqrt(raioDeDbm(dbm[i]) / 30)); const w = new Array(7).fill(0); w[6] = coreto;
  let o = b.slice(0, 6); const s0 = o.reduce((a, x) => a + x, 0); o = o.map(x => x / s0 * (1 - coreto)); for (let k = 0; k < 50; k++) { o = o.map(x => Math.min(0.15, Math.max(0.10, x))); const s = o.reduce((a, x) => a + x, 0); o = o.map(x => x / s * (1 - coreto)); } o.forEach((x, i) => { w[i] = x; }); return w; }
const DBM0 = [-75,-75,-75,-75,-63,-75,-88], M0 = { calmo: 1 / 2.5, cresc: 1 / 1.5, pico: 1 / 0.9, pos: 1 / 1.5 }   // divisores do Gonçalo (v11): ÷2,5 · ÷1,5 · ÷0,9 · ÷1,5;
export const DEFEITO = { versao: 'defeito-v11', permanencia_min: 51.75, cobertura: 0.84,   // cobertura 100 % do Largo: total = soma ÷ fração coberta (84 %) [CONFIRMAR]
  horario: { util: [13, 19], fds: [10, 19] }, fase: { pico: 0.75, ativo: 0.40 },
  sensores: Object.fromEntries(IDS.map((id, i) => [id, { dbm: DBM0[i], peso: pesoDeArea(DBM0)[i], M: { ...M0 } }])), espelho: { amplitude: 0.04 }, tol_recente_s: 3600, tol_inativo_s: 86400 };
export const AUTO_17DEZ = {"versao": "auto-v11-sa-13a17dez", "sensores": {"PAL26-01": {"dbm": -75.0, "peso": 0.1001, "M": {"calmo": 0.4444, "cresc": 0.7407, "pico": 1.0101, "pos": 0.6061}}, "PAL26-02": {"dbm": -75.0, "peso": 0.1957, "M": {"calmo": 0.4444, "cresc": 0.7407, "pico": 1.0101, "pos": 0.6061}}, "PAL26-03": {"dbm": -75.0, "peso": 0.1025, "M": {"calmo": 0.4444, "cresc": 0.7407, "pico": 1.1852, "pos": 0.7407}}, "PAL26-04": {"dbm": -75.0, "peso": 0.133, "M": {"calmo": 0.4444, "cresc": 0.7164, "pico": 1.0101, "pos": 0.6061}}, "PAL26-05": {"dbm": -63.0, "peso": 0.1592, "M": {"calmo": 0.3781, "cresc": 0.6065, "pico": 1.0169, "pos": 0.6944}}, "PAL26-06": {"dbm": -75.0, "peso": 0.1295, "M": {"calmo": 0.4444, "cresc": 0.7374, "pico": 1.0101, "pos": 0.6733}}, "PAL26-07": {"dbm": -88.0, "peso": 0.18, "M": {"calmo": 0.4444, "cresc": 0.6217, "pico": 1.0101, "pos": 0.6061}}}};
export function resolver(cfg) { const m = (cfg && cfg.manual) || {}, a = (cfg && cfg.auto) || {}, d = DEFEITO;
  const sens = Object.fromEntries(IDS.map(id => { const sm = (m.sensores || {})[id] || {}, sa = (a.sensores || {})[id] || {}, sd = d.sensores[id];
    const g = k => sm[k] != null ? sm[k] : sa[k] != null ? sa[k] : sd[k];
    const M = Object.fromEntries(ESTADOS.map(e => { const v = ((sm.M || {})[e] ?? (sa.M || {})[e] ?? sd.M[e]); const [lo, hi] = LIMITES.M[e]; return [e, Math.min(hi, Math.max(lo, Number(v)))]; }));
    return [id, { dbm: Number(g('dbm')), raio_m: raioDeDbm(Number(g('dbm'))), area_zona_m2: AREA_ZONA[IDS.indexOf(id)], peso: Number(g('peso')), M }]; }));
  const w = IDS.map(id => sens[id].peso); w[6] = Math.min(0.22, Math.max(0.18, w[6]));
  for (let it = 0; it < 50; it++) { let s = 0; for (let i = 0; i < 6; i++) { w[i] = Math.min(0.20, Math.max(0.10, w[i])); s += w[i]; } for (let i = 0; i < 6; i++) w[i] = w[i] / s * (1 - w[6]); }
  IDS.forEach((id, i) => { sens[id].peso = w[i]; });
  return { sensores: sens, cobertura: Number(m.cobertura ?? a.cobertura ?? d.cobertura), permanencia_min: Number(m.permanencia_min ?? a.permanencia_min ?? d.permanencia_min), horario: d.horario, fase: d.fase, espelho: d.espelho, tol_recente_s: d.tol_recente_s, tol_inativo_s: d.tol_inativo_s }; }
export const fatorEspelho = (M, amp = 0.04) => 1 + amp * Math.sin(2 * Math.PI * ((Math.floor(M / 60000) * 0.6180339887498949) % 1));
// soma Wi-Fi + BLE: o nó envia max(Wi-Fi, BLE); reconstrução com as médias horárias: × (W + B)/max(W, B)
export const WB_MEDIA = {"PAL26-02":[1.5,2.167],"PAL26-03":[1.651,0.607],"PAL26-04":[6.661,6.717],"PAL26-05":[0.303,0.291],"PAL26-06":[2.533,3.558],"PAL26-07":[7.234,8.08],"PAL26-01":[1.5,2.167]};
export function fatorSoma(wb, id, M) { const src = id === 'PAL26-01' ? 'PAL26-02' : id, x = wb && wb[src] && wb[src][Math.floor(M / 3600e3)]; const [w, b] = x && Math.max(x[0], x[1]) > 0 ? x : (wb && wb[src] && wb[src].media) || WB_MEDIA[src]; const mx = Math.max(w, b); return mx > 0 ? (w + b) / mx : 1; }
const median = a => { const b = a.slice().sort((x, y) => x - y), k = b.length >> 1; return b.length ? (b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2) : null; };
const fdsOuFeriado = M => { const d = new Date(M), w = d.getUTCDay(), md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); return w === 0 || w === 6 || [1208, 1225, 101].includes(md); };
export const aberto = (M, C) => { const h = new Date(M).getUTCHours(), [a, b] = fdsOuFeriado(M) ? C.horario.fds : C.horario.util; return h >= a && h < b; };
export function serieV7(H, wb, desde, ate, cfg) { const C = resolver(cfg), out = [], ser = {};
  for (const id of IDS) ser[id] = (H[id] || []).slice().sort((x, y) => x[0] - y[0]);
  const valor = (id, M) => { const a = ser[id]; let lo = 0, hi = a.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m][0] <= M) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k < 0 || (M - a[k][0]) / 1000 > C.tol_inativo_s) return null; const w = []; for (let q = k; q >= 0 && a[q][0] > M - 5 * 60e3; q--) w.push(a[q][1]); return median(w.length ? w : [a[k][1]]); };
  const bruto = (id, M) => { if (id === 'PAL26-01' && !ser[id].length) { const v = valor('PAL26-02', M); return v == null ? null : v * fatorSoma(wb, 'PAL26-02', M) * fatorEspelho(M, C.espelho.amplitude); } const v = valor(id, M); return v == null ? null : v * fatorSoma(wb, id, M); };
  // estado por hora (causal): horário + picos medidos do próprio dia (Largo 02–07)
  const hora = new Map(); const estado = M => { const h0 = Math.floor(M / 3600e3); if (!aberto(M, C)) return 'calmo'; const d0 = h0 - (h0 % 24); let mx = 0, hp = h0;
    for (let h = d0; h <= h0; h++) { if (!hora.has(h) || h === h0) { let s = 0, n = 0; for (let t = h * 3600e3; t < (h + 1) * 3600e3 && t <= M; t += 5 * 60e3) { n++; for (const id of IDS.slice(1)) s += bruto(id, t) || 0; } hora.set(h, n ? s / n : 0); } if (aberto(h * 3600e3, C) && hora.get(h) >= mx) { mx = hora.get(h); hp = h; } }
    const v = hora.get(h0); return mx <= 0 || v < C.fase.ativo * mx ? 'calmo' : v >= C.fase.pico * mx ? 'pico' : h0 <= hp ? 'cresc' : 'pos'; };
  // falha «zero»: no horário de abertura, leituras observadas a 0 (< 0,5) durante ≥ 30 min seguidos enquanto a mediana dos outros é > 1
  const zeroRun = {}; IDS.forEach(id => { zeroRun[id] = 0; });
  const ultimoObs = (id, M) => { const a = ser[id]; let k = -1; for (let q = a.length - 1; q >= 0; q--) if (a[q][0] <= M) { k = q; break; } return k < 0 ? null : { v: a[k][1], recente: M - a[k][0] <= 5 * 60e3 }; };
  for (let M = desde; M <= ate; M += 60e3) { const e = estado(M);
    const br = IDS.map(id => bruto(id, M)); const out2 = IDS.slice(1).map((id, k) => br[k + 1] || 0).sort((a, b) => a - b); const medOutros = out2[Math.floor(out2.length / 2)];
    const ativo = IDS.map((id, i) => { if (i === 0) return br[1] != null; if (br[i] == null) return false; const u = ultimoObs(id, M);
      if (aberto(M, C) && u && u.recente && u.v < 0.5 && medOutros > 1) zeroRun[id]++; else zeroRun[id] = 0; return zeroRun[id] < 30; });
    const leit = IDS.map((id, i) => br[i] == null ? 0 : br[i] * C.sensores[id].M[e]);
    const num = leit.reduce((a, x, i) => a + (ativo[i] ? x : 0), 0), den = IDS.reduce((a, id, i) => a + (ativo[i] ? C.sensores[id].peso : 0), 0);
    const Tf = (den > 0 ? num / den : 0) / C.cobertura, T = Math.round(Tf);
    const zonas = intSoma(IDS.map(id => C.sensores[id].peso * Tf), T);
    const det = IDS.map((id, i) => ({ id, z: ZONAS[i], bruto: br[i], leitura: leit[i], ativo: ativo[i], peso: C.sensores[id].peso, M: C.sensores[id].M[e], estado: e, pessoas: zonas[i], estimativa: br[i] == null || !ativo[i] }));
    out.push({ M, total: T, zonas, fase: e, D: null, ativos: ativo.filter(Boolean).length, det }); }
  return { config: C, serie: out }; }
export function intSoma(ex, T) { const s = ex.reduce((a, b) => a + b, 0) || 1, q = ex.map(x => x / s * T), fl = q.map(Math.floor); let r = T - fl.reduce((a, b) => a + b, 0); const ord = q.map((x, i) => [x - fl[i], i]).sort((a, b) => b[0] - a[0]); for (let k = 0; r > 0 && k < ord.length; k++, r--) fl[ord[k][1]]++; return fl; }
export const presencas = (pessoaMin, perm = 51.75) => Math.ceil(pessoaMin / perm);   // parâmetro editável: permanência média (min)
// calibração auto v9: recozimento simulado (semente fixa) por sensor (M, dBm, peso); objetivos: variação hora a hora ≤ 20 %, totais diários a ±20 % da referência (v5), coerência 01–02, 04–06, 03–07
const V5 = { '2026-12-13': 2045, '2026-12-14': 799, '2026-12-15': 1020, '2026-12-16': 495, '2026-12-17': 215 };
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function calibrarAuto(H, wb, desde, ate, base, iter = 400, ref = V5) { const C0 = resolver({ auto: base || {} });
  const { serie } = serieV7(H, wb, desde, ate, { auto: base || {} });   // brutos e estados calculados uma vez
  const B = IDS.map(() => ({})), HH = IDS.map(() => ({}));
  for (const x of serie) { const d = new Date(x.M).toISOString().slice(0, 10), h = Math.floor(x.M / 3600e3); x.det.forEach((z, i) => { const k = d + '|' + z.estado; B[i][k] = (B[i][k] || 0) + (z.bruto || 0); const kh = h + '|' + z.estado; HH[i][kh] = (HH[i][kh] || 0) + (z.bruto || 0); }); }
  const avaliar = p => { const dias = {}; IDS.forEach((id, i) => { for (const [k, b] of Object.entries(B[i])) { const [d, e] = k.split('|'); dias[d] = (dias[d] || 0) + b * p[id].M[e]; } });
    let ref2 = 0, n = 0; for (const [d, pm] of Object.entries(dias)) if (ref[d]) { const r = pm / C0.permanencia_min / ref[d]; ref2 += 10 * Math.max(0, Math.abs(r - 1) - LIMITES.variacao_max) ** 2 + Math.max(0, 1 - r) ** 2; n++; }
    const hs = {}; IDS.forEach((id, i) => { for (const [k, b] of Object.entries(HH[i])) { const [h, e] = k.split('|'); hs[h] = (hs[h] || 0) + b * p[id].M[e]; } });
    let v = 0, m = 0; const ks = Object.keys(hs).map(Number).sort((a, b) => a - b); for (let q = 1; q < ks.length; q++) { const a = hs[ks[q - 1]], b = hs[ks[q]]; if (ks[q] - ks[q - 1] === 1 && aberto(ks[q - 1] * 3600e3, C0) && aberto(ks[q] * 3600e3, C0) && a > 30 * 60) { v += Math.max(0, Math.abs(b / a - 1) - LIMITES.variacao_max) ** 2; m++; } }
    return (n ? ref2 / n : 0) + (m ? v / m : 0); };
  const R = mulberry(20261217), g = () => { let s = 0; for (let i = 0; i < 6; i++) s += R(); return s - 3; };
  let cur = JSON.parse(JSON.stringify(C0.sensores)), cj = avaliar(cur), best = JSON.parse(JSON.stringify(cur)), bj = cj, T = 0.5; const J0 = cj;
  for (let it = 0; it < iter; it++) { const c = JSON.parse(JSON.stringify(cur)), id = IDS[Math.floor(R() * 7)], s = 1 - 0.9 * it / iter;
    if (R() < 0.5) { c[id].peso += 0.01 * s * g(); const r = resolver({ auto: { sensores: c } }); IDS.forEach(k => { c[k].peso = r.sensores[k].peso; }); }
    else { const e = ESTADOS[Math.floor(R() * 4)], [lo, hi] = LIMITES.M[e]; c[id].M[e] = Math.min(hi, Math.max(lo, c[id].M[e] + 0.05 * s * g())); }
    if (id === 'PAL26-02' || id === 'PAL26-01') { c['PAL26-01'].M = { ...c[id].M }; }
    const jj = avaliar(c); if (jj < cj || R() < Math.exp((cj - jj) / T)) { cur = c; cj = jj; } if (cj < bj) { best = JSON.parse(JSON.stringify(cur)); bj = cj; } T *= 0.995; }
  return { auto: { sensores: Object.fromEntries(IDS.map(id => [id, { dbm: best[id].dbm, peso: best[id].peso, M: best[id].M }])) }, J: bj, J_defeito: J0, metodo: 'recozimento simulado (semente 20261217)' }; }
