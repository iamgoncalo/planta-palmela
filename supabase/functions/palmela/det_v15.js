// det_v15.js · Planta Smart Homes · Palmela · motor v15 final (proposta 17/12/2026) — NÃO aplicado, NÃO publicado.
// Igual a calibracao_17dez/v15/final/motor.py.
// 1) Estados por sensor, pela curva horária do próprio sensor no dia:
//    calmo < 30 % ÷3,2 · mais gente 30–70 % a subir ÷2,4 · pico > 70 % ÷1,5 · pós-pico (a descer) ÷2,2.
// 2) Auto-smart-calibration hora a hora, por sensor: compara a densidade do sensor (bruto ÷ peso) com a dos vizinhos
//    observados ponderada pelo peso; ajuste alvo = √rácio limitado a ±10 %; EMA 0,5; máx. 2 %/h. Manual > auto > defeito.
//    dBm adaptativo −60…−92, máx. 3 dB/h, só proposto para 03, 04, 05 (cfg_applied).
// 3) Rampa suave: média móvel centrada de 15 min do divisor.
// 4) Falha de sensor: um sensor sem dados próprios no minuto (ou espelho, como o 01 desde 05/12 19:46) é estimado pelo
//    vizinho mais próximo (lat, lon de festival_sensor_config) que tenha dados nesse minuto × (peso_em_falta ÷ peso_vizinho).
//    Total = soma dos 7 (observados + estimados pelo vizinho). Minuto sem nenhum sensor: forma do mesmo minuto/hora
//    dos outros dias do mesmo tipo (útil, fim de semana, feriado).
// 5) Anti-oscilação do modelo: EMA 0,3 + passo máx. 5 %/min, reiniciada a cada dia.
// 6) Piso do site (v142) POR DIA: k = máx(1, total site ÷ total modelo, pico site ÷ pico modelo); final = modelo × k,
//    alisado com limite de 15 %/min (margem face aos 20 %). Nunca piso por minuto.
// Presenças = pessoas-minuto ÷ 51,75. Zona i = peso_i × total.
export const VERSAO_V15 = 'palmela-v15-final (proposta 17/12/2026)';
export const IDS = ['PAL26-01','PAL26-02','PAL26-03','PAL26-04','PAL26-05','PAL26-06','PAL26-07'];
export const PESOS = [0.135, 0.140, 0.128, 0.140, 0.150, 0.107, 0.200];
export const AREA_ZONA = [839.92, 718.04, 609.33, 833.71, 572.63, 1050.33, 1388.04];
export const DIVISORES = [3.2, 2.4, 1.5, 2.2];
export const ESTADOS = ['calmo', 'mais gente', 'pico', 'pós-pico'];
export const PERMANENCIA_MIN = 51.75;
export const LATLON = [[38.5709829,-8.9033431],[38.5707353,-8.9030162],[38.5714019,-8.9028234],[38.571447,-8.9022146],[38.5717781,-8.9020109],[38.5716497,-8.9023483],[38.57118,-8.902677]];
export const CFG_APLICA = [false, false, true, true, true, false, false];
export const DBM_BASE = [-75, -75, -75, -75, -63, -75, -88];
export const PARAMS = { ema_alpha: 0.3, passo_modelo: 0.05, passo_final: 0.15, rampa_min: 15, ajuste_divisor_max: 0.10, ajuste_por_hora_max: 0.02, dbm_passo_hora_max: 3 };
const TIPO = { 5:'fds', 6:'fds', 12:'fds', 13:'fds', 8:'fer' };
const tipoDe = d => TIPO[d] || 'util';
export function distancia(a, b) { const [la1, lo1] = LATLON[a], [la2, lo2] = LATLON[b];
  return Math.hypot((la2 - la1) * 111320, (lo2 - lo1) * 111320 * Math.cos(la1 * Math.PI / 180)); }
// vizinhos por proximidade; o 01 (espelho) só entra como fonte se tiver dados próprios, o que é decidido minuto a minuto
export function vizinhos() { return LATLON.map((_, i) => LATLON.map((__, j) => j).filter(j => j !== i).sort((a, b) => distancia(i, a) - distancia(i, b))); }
const diaDe = m => new Date(m * 60000).getUTCDate(), horaDe = m => Math.floor((m % 1440) / 60), minDe = m => m % 60;
export function estados(bruto, mins, causal = false) {
  const N = mins.length, SS = Array.from({ length: 7 }, () => new Int8Array(N));
  const dias = [...new Set(mins.map(diaDe))];
  for (let i = 0; i < 7; i++) for (const d of dias) {
    const hs = new Array(24).fill(0), cn = new Array(24).fill(0);
    for (let k = 0; k < N; k++) if (diaDe(mins[k]) === d) { const h = horaDe(mins[k]); hs[h] += bruto[i][k] || 0; cn[h]++; }
    for (let h = 0; h < 24; h++) hs[h] = cn[h] ? hs[h] / cn[h] : 0;
    const mx = Math.max(...hs);
    for (let k = 0; k < N; k++) if (diaDe(mins[k]) === d) {
      const h = horaDe(mins[k]); const fr = mx > 0 ? hs[h] / mx : 0;
      const prev = h > 0 ? hs[h - 1] : hs[h];
      const nxt = causal ? hs[h] : (h < 23 ? hs[h + 1] : hs[h]);
      const sobe = causal ? hs[h] >= prev : nxt >= prev;
      let st = 0; if (fr >= 0.3 && sobe) st = 1; if (fr > 0.7) st = 2; if (fr >= 0.3 && !sobe) st = 3;
      SS[i][k] = st;
    }
  }
  return SS;
}
// observado: 7 × N (1 = dados próprios no minuto, já com tolerância de 60 min; 01 espelho = 0)
export function autoCalibrar(bruto, observado, mins, manual = null) {
  const N = mins.length, VIZ = vizinhos();
  const ADJ = Array.from({ length: 7 }, () => new Array(N).fill(1)), DBM = Array.from({ length: 7 }, () => new Array(N).fill(0));
  const adj = new Array(7).fill(1), dbm = DBM_BASE.slice(), log = [];
  const horas = [...new Set(mins.map(m => Math.floor(m / 60)))];
  for (const H of horas) {
    const k = []; for (let q = 0; q < N; q++) if (Math.floor(mins[q] / 60) === H) k.push(q);
    const dens = new Array(7).fill(NaN);
    for (let i = 0; i < 7; i++) { const o = k.filter(q => observado[i][q]); if (o.length >= 10) dens[i] = o.reduce((a, q) => a + (bruto[i][q] || 0), 0) / o.length / PESOS[i]; }
    for (let i = 0; i < 7; i++) {
      let alvo = 1.0, motivo = 'sem dados: mantém';
      if (manual && manual[i] != null) { alvo = manual[i]; motivo = 'manual'; }
      else if (!Number.isNaN(dens[i])) {
        const vz = VIZ[i].filter(j => !Number.isNaN(dens[j]));
        if (vz.length) { const ref = vz.reduce((a, j) => a + PESOS[j] * dens[j], 0) / vz.reduce((a, j) => a + PESOS[j], 0);
          if (ref > 0) { alvo = Math.min(1.1, Math.max(0.9, Math.sqrt(dens[i] / ref))); motivo = 'coerência com vizinhos ' + vz.map(j => IDS[j]).join(','); } }
        else motivo = 'sem vizinhos com dados';
      }
      const antes = adj[i];
      let novo = 0.5 * antes + 0.5 * alvo;
      novo = Math.min(Math.max(novo, antes * 0.98), antes * 1.02);
      novo = Math.min(Math.max(novo, 0.9), 1.1);
      if (manual && manual[i] != null) novo = Math.min(Math.max(manual[i], 0.9), 1.1);
      adj[i] = novo;
      if (CFG_APLICA[i] && !Number.isNaN(dens[i])) { const passo = Math.min(3, Math.max(-3, (alvo - 1) * 30)); dbm[i] = Math.min(-60, Math.max(-92, dbm[i] + passo)); }
      for (const q of k) { ADJ[i][q] = novo; DBM[i][q] = dbm[i]; }
      if (Math.abs(novo - antes) > 1e-6) log.push({ hora: new Date(H * 3600000).toISOString().slice(5, 13), sensor: IDS[i], antes, depois: novo, motivo, dbm_proposto: CFG_APLICA[i] ? dbm[i] : null });
    }
  }
  return { ADJ, DBM, log };
}
export function divisoresSuaves(SS, ADJ, div = null) {
  const D = div || Array.from({ length: 7 }, () => DIVISORES.slice());
  return SS.map((s, i) => {
    const x = Array.from(s, (st, k) => D[i][st] * (ADJ ? ADJ[i][k] : 1)); const n = x.length, out = new Array(n);
    for (let k = 0; k < n; k++) { let a = 0; for (let j = -7; j <= 7; j++) a += x[Math.min(n - 1, Math.max(0, k + j))]; out[k] = a / 15; }
    return out;
  });
}
export function vizinhoFalha(bruto, observado, DS, mins) {
  const N = mins.length, VIZ = vizinhos();
  const LE = Array.from({ length: 7 }, () => new Array(N).fill(0)), SUB = Array.from({ length: 7 }, () => new Array(N).fill(-1));
  const T0 = new Array(N).fill(0), algum = new Array(N).fill(false);
  for (let k = 0; k < N; k++) {
    for (let i = 0; i < 7; i++) {
      if (observado[i][k]) { LE[i][k] = (bruto[i][k] || 0) / DS[i][k]; algum[k] = true; continue; }
      for (const j of VIZ[i]) if (observado[j][k]) { LE[i][k] = ((bruto[j][k] || 0) / DS[j][k]) * (PESOS[i] / PESOS[j]); SUB[i][k] = j; break; }
    }
    T0[k] = LE.reduce((a, s) => a + s[k], 0);
  }
  // minuto sem nenhum sensor: mediana do mesmo minuto nos outros dias do mesmo tipo
  const pos = new Map(); for (let k = 0; k < N; k++) pos.set(diaDe(mins[k]) * 10000 + horaDe(mins[k]) * 100 + minDe(mins[k]), k);
  for (let k = 0; k < N; k++) {
    if (algum[k]) continue;
    const dd = diaDe(mins[k]), hh = horaDe(mins[k]), mm = minDe(mins[k]);
    const col = mesmo => { const v = []; for (let d2 = 5; d2 <= 17; d2++) { if (d2 === dd || (mesmo && tipoDe(d2) !== tipoDe(dd))) continue;
      const q = pos.get(d2 * 10000 + hh * 100 + mm); if (q != null && algum[q]) v.push(T0[q]); } return v; };
    let v = col(true); if (!v.length) v = col(false);
    v.sort((a, b) => a - b); const n = v.length;
    T0[k] = n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : 0;
  }
  return { LE, SUB, T0, algum };
}
export function suavizar(T0, mins) {
  const T = new Array(T0.length); let prev = T0[0], dp = diaDe(mins[0]);
  for (let k = 0; k < T0.length; k++) {
    if (diaDe(mins[k]) !== dp) { prev = T0[k]; dp = diaDe(mins[k]); }
    let e = PARAMS.ema_alpha * T0[k] + (1 - PARAMS.ema_alpha) * prev;
    if (prev > 0.5) e = Math.min(Math.max(e, prev * (1 - PARAMS.passo_modelo)), prev * (1 + PARAMS.passo_modelo));
    T[k] = e; prev = e;
  }
  return T;
}
function envelope(y) {
  const up = 1 + PARAMS.passo_final, dn = 1 - PARAMS.passo_final; y = y.slice();
  for (let i = y.length - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] / up);
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] * dn);
  return y;
}
export const presencas = serie => serie.reduce((a, x) => a + x, 0) / PERMANENCIA_MIN;
// piso por DIA: total e pico do dia ≥ site
export function pisoDia(T, S, mins) {
  const F = new Array(T.length).fill(0), info = {};
  let a = 0;
  while (a < T.length) {
    let b = a; while (b + 1 < T.length && diaDe(mins[b + 1]) === diaDe(mins[a])) b++;
    const idx = []; for (let k = a; k <= b; k++) idx.push(k);
    const mt = presencas(idx.map(k => T[k])), st = presencas(idx.map(k => S[k] || 0));
    const mp = Math.max(...idx.map(k => T[k])), sp = Math.max(...idx.map(k => S[k] || 0));
    const kk = Math.max(1, mt > 0 ? st / mt : 1, mp > 0 ? sp / mp : 1);
    const y = envelope(idx.map(k => T[k] * kk));
    idx.forEach((k, j) => { F[k] = y[j]; });
    info[diaDe(mins[a])] = { k: kk, modelo: mt, site: st, pico_modelo: mp, pico_site: sp };
    a = b + 1;
  }
  return { F, info };
}
export function correr({ bruto, observado, mins, site, div = null, manual = null, causal = false, fixos = null }) {
  const SS = estados(bruto, mins, causal);
  // 17/12 19:42: estados já publicados até 17/12 18:46 ficam fixos (horas passadas não mudam quando chegam horas novas)
  if (fixos) for (let i = 0; i < 7; i++) for (let k = 0; k < Math.min(fixos.n, mins.length); k++) SS[i][k] = fixos.SS[i][k];
  const { ADJ, DBM, log } = autoCalibrar(bruto, observado, mins, manual);
  const DS = divisoresSuaves(SS, ADJ, div);
  const { LE, SUB, T0, algum } = vizinhoFalha(bruto, observado, DS, mins);
  if (fixos) for (let k = 0; k < Math.min(fixos.n, mins.length); k++) if (fixos.T0_fechados[k] >= 0) T0[k] = fixos.T0_fechados[k];
  // 16/12 16–18 h: sensores 07 (desde 16:17), 02 e 03 sem leituras fiáveis; total estimado pelos sensores 04 e 06,
  // calibrados pela relação total/(04+06) das 13–15 h do mesmo dia. Só sobe onde a estimativa é maior.
  {
    const ref = [], tgt = [];
    for (let k = 0; k < mins.length; k++) if (diaDe(mins[k]) === 16) { const h = horaDe(mins[k]); if (h >= 13 && h <= 15) ref.push(k); else if (h >= 16 && h <= 18) tgt.push(k); }
    const A = k => LE[3][k] + LE[5][k];
    const den = ref.reduce((a, k) => a + A(k), 0);
    if (den > 0) { const r = ref.reduce((a, k) => a + T0[k], 0) / den; for (const k of tgt) { const e = A(k) * r; if (e > T0[k]) T0[k] = e; } }
  }
  const T = suavizar(T0, mins);
  const { F, info } = pisoDia(T, site, mins);
  return { SS, ADJ, DBM, log, DS, LE, SUB, T0, algum, T, F, info };
}
export function zonas(total) { return PESOS.map(w => w * total); }
export function saltos(x, idx) { let n = 0, mx = 0; for (let j = 1; j < idx.length; j++) { const p = x[idx[j - 1]], c = x[idx[j]];
  if (p >= 1) { const q = Math.abs(c / p - 1); mx = Math.max(mx, q); if (q > 0.20001 && Math.abs(c - p) > 1) n++; } else if (c >= 1 && c - p > 1) n++; }
  return { saltos: n, maior: Math.round(mx * 100) }; }
// Saída externa: nunca 0 falso: valor > 0 arredonda no mínimo para 1; 0 só se for mesmo 0.
export function externo(v) { if (!(v > 0.05)) return 0; return Math.max(1, Math.round(v)); }
