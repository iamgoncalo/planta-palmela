// MOTOR v15 (não publicado): falhou em produção a 17/12 (janela > 24 h no ingest/brutos e WORKER_RESOURCE_LIMIT). Corrigido em parte (blocos de 12 h, perfil em segundo plano), mas ainda lento em /live. Publicado: index.ts (motor v142 + relatórios v15).
import * as DET from './det.js';
import * as V7 from './det_v11.js';
import * as V15 from './det_v15.js';
import * as REL15 from './v15_completo/relatorio_v15.js';   // proposta v15: relatórios no estilo editorial completo
import DADOS15 from './v15_completo/dados_v15.js';
import FIXOS15 from './v15_completo/fixos_v15_1942.json' with { type: 'json' };   // v15 19:42: estados publicados e referência dos dias fechados   // proposta v15 (17/12/2026): não aplicada   // 17/12/2026: motor v11 (divisores 2,5/1,5/0,9/1,5, ÷ 0,84; leitura = bruto × M; TOTAL = soma das leituras ativas ÷ soma dos pesos ativos)
import { PDF_INTERNO_V15 } from './v15_completo/pdf_interno_v15.js';   // gerado no deploy (não versionado: relatório interno)
import * as PDFLIB from 'npm:pdf-lib@1.17.1';   // t679u: relatório PDF público gerado no pedido
import FONTKIT from 'npm:@pdf-lib/fontkit@1.1.1';
import { gerarPDF } from './relpdf.js';
import { FONTES } from './fontes.js';   // t690u: fontes ja reduzidas (menos memoria)
import { documento } from './relmodelo.js';   // t646u: camada final deterministica (regras do admin), igual em todas as instancias
// @ts-nocheck
// Palmela · Viva o Natal 2026 — API dos 6 LilyGO LoRa32 (contagens anónimas; nunca MACs). v4
// Rotas (todas em /functions/v1/palmela/…):
//   POST ingest      (Bearer ingest)   leituras ao segundo dos nós
//   GET  config      (Bearer ingest|read) calibração resolvida por nó (os nós aplicam se cfg_ver mudar)
//   GET  live        (público)         sensores, pessoas recalculadas com a calibração ATUAL, total, alertas
//   POST sensor      (x-admin-token)   calibração por todos / grupo / sensor / vários sensores (efeito imediato)
//   GET  distil      (público)         destilação minuto/hora/dia recalibrada  ?gran=hour|day|minute&h=48
//   GET  fxyzt       (público)         entidades FXYZT (estático, semimóvel) + modelo de pessoa
//   GET|POST calendario                horários (POST com x-admin-token)
//   POST bot         (público, limitado) assistente local (Gemini só se existir GEMINI_API_KEY nos segredos)
// formatadores de data reutilizados (criar Intl.DateTimeFormat por chamada esgotava o CPU do worker)
{ const _I = Intl.DateTimeFormat, _c = new Map(); const W: any = function (l?: any, o?: any) { const k = JSON.stringify([l ?? null, o ?? null]); let f = _c.get(k); if (!f) { f = new _I(l, o); _c.set(k, f); } return f; }; W.prototype = _I.prototype; W.supportedLocalesOf = _I.supportedLocalesOf; try { (Intl as any).DateTimeFormat = W; } catch { /* fica o original */ } }
const VERSAO = 'palmela-api v70 consultas-relatorio (16/12/2026)';
const H = {
  ingest: '8c01be01182b72025596120d5eb25a6af98a323089283a25df123a8c23f57c8b',
  read: '37eaa2ee5900733982b2e4b3d6ed6b7db1702b0c61e220d3d6c2fb2f89652e97',
  admin: 'cd008226b612ab32cb6c8e083fb800de04024ea49997305259d3822437065edd',
};
const SB = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const GEMINI = Deno.env.get('GEMINI_API_KEY') || '';
const SID = /^PAL26-[0-9]{2}$/, GROUPS = /^[a-z0-9][a-z0-9_]{1,23}$/;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-admin-token, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (code, o) => new Response(JSON.stringify(o), { status: code, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

// ---------- recinto (Largo de São João, Palmela) ----------
const ORIGEM = { lat: 38.571191, lon: -8.902782 };          // palco V01 = (0,0) local
const RECINTO_M2 = 5986;                                     // perímetro proposto, planta 10/11/2026 [CONFIRMAR]
const DENSIDADES = { confortavel: 0.5, movimentado: 1, cheio: 2 };   // pessoas/m² (referência Purple Guide via base.md §8) [CONFIRMAR lotação licenciada]
const kxy = lat => ({ kx: 111319.49 * Math.cos(lat * Math.PI / 180), ky: 111132.954 - 559.822 * Math.cos(2 * lat * Math.PI / 180) });
function ll2xy(lat, lon) { const { kx, ky } = kxy(ORIGEM.lat); return [Math.round((lon - ORIGEM.lon) * kx * 100) / 100, Math.round((lat - ORIGEM.lat) * ky * 100) / 100]; }
// Raio de escuta ↔ limiar RSSI (Tabela 5 do paper Rock in Rio, p.23). Abaixo de 5 m extrapola 2 dB/m.
const RIR = [[5, -65], [10, -75], [15, -82], [20, -86], [25, -90], [60, -93]];
function raio2db(r) {
  if (r <= 5) return Math.round(Math.min(-55, -65 + (5 - r) * 2));
  for (let i = 1; i < RIR.length; i++) if (r <= RIR[i][0]) { const [r0, d0] = RIR[i - 1], [r1, d1] = RIR[i]; return Math.round(d0 + (d1 - d0) * (r - r0) / (r1 - r0)); }
  return -93;
}

async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s || ''))); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function tokOk(t, which) { if (!t) return false; const h = await sha(t); let d = 0; const w = H[which]; for (let i = 0; i < w.length; i++) d |= w.charCodeAt(i) ^ h.charCodeAt(i); return d === 0; }
const bearer = req => { const h = req.headers.get('authorization') || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; };
async function sb(path, opts = {}) {
  const r = await fetch(SB + '/rest/v1/' + path, { ...opts, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const txt = await r.text();
  if (!r.ok) throw new Error('supabase ' + r.status + ' ' + txt.slice(0, 200));
  return txt ? JSON.parse(txt) : null;
}
async function count(q) {
  const r = await fetch(SB + '/rest/v1/festival_sensor_readings?select=id&raw->>test=is.null' + q, { method: 'HEAD', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, Prefer: 'count=exact', Range: '0-0' } });
  return Number((r.headers.get('content-range') || '').split('/')[1]) || 0;
}

// ---------- calibração em camadas ----------
// Colunas existentes de festival_sensor_config + parâmetros extra em `nota` (JSON, sem migração):
//   {zona, pct, mult, div, median_n, z_m, perfil:[24 fatores hora], perfil_semana:[7 fatores seg..dom]}
const limpa = t => t == null ? t : String(t).replace(/\s*\[CONFIRMAR[^\]]*\]/gi, '').replace(/^Teste\s*[—-]\s*/i, '').replace(/´/g, "'").trim();
function extra(row) {
  const n = row && row.nota; if (!n) return {};
  if (typeof n === 'string' && n.trim().startsWith('{')) { try { return JSON.parse(n) || {}; } catch { return {}; } }
  return { zona: n };
}
const DOW = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const fmtH = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, weekday: 'short', timeZone: 'Europe/Lisbon' });
function lisbon(when) { const p = Object.fromEntries(fmtH.formatToParts(when).map(x => [x.type, x.value])); return { hour: Number(p.hour) % 24, dow: DOW[p.weekday] ?? 0 }; }
const pf = (arr, i, n) => { const v = Array.isArray(arr) && arr.length === n ? Number(arr[i]) : 1; return Number.isFinite(v) && v > 0 ? v : 1; };
function resolveConfig(rows, sensorId, when = new Date()) {
  const { hour, dow } = lisbon(when);
  const all = rows.find(r => r.scope === 'all') || {};
  const s = rows.find(r => r.scope === 'sensor' && r.key === sensorId) || {};
  const g = rows.find(r => r.scope === 'group' && r.key === s.grupo) || {};
  const ea = extra(all), eg = extra(g), es = extra(s);
  const pick = k => (s[k] ?? g[k] ?? all[k]);
  const px = k => (es[k] ?? eg[k] ?? ea[k]);
  const pct = Number(es.pct ?? 100) * Number(eg.pct ?? 100) / 100 * Number(ea.pct ?? 100) / 100;
  const mult = Number(es.mult ?? 1) * Number(eg.mult ?? 1) * Number(ea.mult ?? 1);
  const div = Number(es.div ?? 1) * Number(eg.div ?? 1) * Number(ea.div ?? 1);
  const perfilHora = pf(ea.perfil, hour, 24) * pf(eg.perfil, hour, 24) * pf(es.perfil, hour, 24);
  const perfilDia = pf(ea.perfil_semana, dow, 7) * pf(eg.perfil_semana, dow, 7) * pf(es.perfil_semana, dow, 7);
  const ganhos = (all.gain ?? 1) * (g.gain ?? 1) * (s.gain ?? 1);
  const base = (pct / 100) * mult / (div || 1) * ganhos;
  const ts = [all.updated_at, g.updated_at, s.updated_at].filter(Boolean).sort().pop();
  const pesoV = es.peso ?? eg.peso ?? ea.peso; const peso = Number.isFinite(Number(pesoV)) ? Number(pesoV) : 1;
  const lat = s.lat ?? null, lon = s.lon ?? null; const xy = lat != null ? ll2xy(lat, lon) : [s.x_local_m ?? null, s.y_local_m ?? null];
  return withVer({ sensor_id: sensorId, grupo: s.grupo || null, zona: limpa(es.zona) || null, node_id: s.node_id ?? null,
    peso, peso_definido: pesoV != null, pct, mult, div, ganho_todos: all.gain ?? 1, fator_espaco: g.gain ?? 1, ganho_sensor: s.gain ?? 1,
    perfil_hora: perfilHora, perfil_dia: perfilDia, hour_factor: perfilHora * perfilDia,
    fator: base * perfilHora * perfilDia, gain_base: base, gain: base * perfilHora * perfilDia,
    offset: (all.offset ?? 0) + (g.offset ?? 0) + (s.offset ?? 0),
    thr_dbm: pick('thr_dbm'), window_s: pick('window_s'), radius_m: pick('radius_m'),
    max_step_pct_per_min: pick('max_step_pct_per_min') ?? 5, ema_alpha: pick('ema_alpha') ?? 0.3, median_n: Number(px('median_n') ?? 5), sniff_s: Math.round(Math.min(60, Math.max(5, Number(px('sniff_s') ?? 12)))),
    lat, lon, x_m: xy[0], y_m: xy[1], z_m: Number(px('z_m') ?? 2.5),
    perfil: { todos: ea.perfil || null, grupo: eg.perfil || null, sensor: es.perfil || null },
    perfil_semana: { todos: ea.perfil_semana || null, grupo: eg.perfil_semana || null, sensor: es.perfil_semana || null },
    version: ts || '0' });
}
// Versão da configuração do nó = hash (FNV-1a, 24 bits) do CONTEÚDO que o nó usa. Assim nunca há corrida entre escritas:
// qualquer mudança de valores muda a versão; valores iguais mantêm a versão (o nó não reaplica à toa).
function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }
function withVer(c) {
  const key = JSON.stringify([c.thr_dbm, c.window_s, c.radius_m, Math.round(c.gain_base * 10000) / 10000, c.offset, c.lat, c.lon, c.z_m, ...(c.sniff_s !== 10 ? [c.sniff_s] : [])]);
  c.cfg_ver = (fnv(key) & 0xFFFFFF) || 1; return c;
}

// ---------- heurísticas (destilação ao segundo) ----------
// 1) dispositivos = max(Wi-Fi, BLE) distintos na janela do nó (nunca soma: o mesmo telemóvel aparece nos dois)
// 2) bruto = max(0, dispositivos × fator + offset);  fator = pct% × mult ÷ div × ganho(todos) × fator do espaço × ganho(sensor) × perfil hora × perfil dia
// 3) mediana dos últimos N brutos (corta picos isolados)
// 4) média exponencial (α)
// 5) limite gradual: |Δ| ≤ max(1 pessoa, max_step% × anterior) por minuto (≈ ±5 %/min; nunca saltos de 20 %)
// 6) intervalo > 5 min sem dados ou reinício do nó (boots) → recomeça; durante a 1.ª janela (window_s) segue a mediana sem limite (aquecimento)
function median(a) { const b = a.slice().sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
const r1 = v => Math.round(v * 10) / 10;
function makeResolver(cfg, id) { const cache = new Map(); return ts => { const k = Math.floor(Date.parse(ts) / 3600e3); if (!cache.has(k)) cache.set(k, resolveConfig(cfg, id, new Date(ts))); return cache.get(k); }; }
function step(state, rec, c) {
  const dev = Math.max(Number(rec.wifi) || 0, Number(rec.ble) || 0);
  const realRaw = Math.max(0, dev * c.fator + c.offset);
  const t = Date.parse(rec.ts);
  const seguraZero = realRaw === 0 && META.zeros.on && state.tnz != null && (state.lastRaw || 0) > 0 && (t - state.tnz) <= META.zeros.s * 1000;   // pequena falha: mantém o último valor bom
  const raw = seguraZero ? state.lastRaw : realRaw;
  const gapMin = state.t == null ? Infinity : (t - state.t) / 60000;
  const reboot = rec.boots != null && state.boots != null && Number(rec.boots) !== state.boots;
  if (gapMin > 5 || gapMin < 0 || reboot) { state.raws = []; state.sm = null; state.h = []; state.warm = t + (Number(c.window_s) || 60) * 1000; }
  if (rec.boots != null) state.boots = Number(rec.boots);
  state.raws.push(raw); while (state.raws.length > Math.max(1, META.mediana_n)) state.raws.shift();
  if (realRaw > 0) { state.tnz = t; state.lastRaw = realRaw; }
  const md = median(state.raws);
  const med = META.aparada.on && state.raws.length >= 5 ? 0.5 * (md + winsor(state.raws, META.aparada.pct)) : md;
  let sm;
  if (state.sm == null || (state.warm && t < state.warm)) sm = med;   // aquecimento: a janela do nó ainda está a encher → sem limite
  else {
    const ema = c.ema_alpha * med + (1 - c.ema_alpha) * state.sm;
    const lim = Math.max(1, state.sm * c.max_step_pct_per_min / 100) * Math.min(Math.max(gapMin, 1 / 600), 5);
    sm = Math.min(state.sm + lim, Math.max(state.sm - lim, ema));
    const h = state.h || [];
    const osc = () => { if (META.lim20.on) sm = clampRef(h, t, 20, META.lim20.pct, sm); if (META.lim60.on) sm = clampRef(h, t, 60, META.lim60.pct, sm); };
    const aq = () => { if (META.antiqueda.on && sm < 0.5 && state.sm >= 1 && state.tnz != null && (t - state.tnz) < META.antiqueda.s * 1000) sm = state.sm; };
    if ((META.ordem || []).indexOf('antiqueda') < (META.ordem || []).indexOf('oscilacao')) { aq(); osc(); } else { osc(); aq(); }
  }
  state.h = (state.h || []).filter(x => x.t > t - 70000); state.h.push({ t, v: sm });
  state.sm = sm; state.t = t;
  return { dev, raw: r1(raw), med: r1(med), smooth: r1(sm), segurado: seguraZero };
}
const cfgRows = async () => (await sb('festival_sensor_config?select=*&order=scope,key')) || [];

// ---------- diagnóstico Wi-Fi por nó (aditivo; nunca guarda passwords) ----------
const WD_LAST = new Map();
function guardarWifiDiag(b, list) {
  const w = b && b.wifi_diag; const id = String((list[0] && list[0].sensor_id) || b.sink || ''); if (!w || typeof w !== 'object' || !SID.test(id)) return;
  const motivo = String(w.motivo || '').slice(0, 40), rede = String(w.rede || '').slice(0, 40), k = motivo + '|' + rede, ant = WD_LAST.get(id), agora = Date.now();
  if (ant && ant.k === k && agora - ant.t < 60e3) return; WD_LAST.set(id, { k, t: agora });
  const limpa = JSON.parse(JSON.stringify(w, (kk, v) => (/pass|pwd|senha|psk/i.test(kk) ? undefined : (typeof v === 'string' ? v.slice(0, 160) : v))));
  if (Array.isArray(limpa.conhecidas)) limpa.conhecidas = limpa.conhecidas.slice(0, 10);
  const n = x => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : null);
  bg(sb('node_wifi_diag', { method: 'POST', body: JSON.stringify([{ sensor_id: id, fw: b.fw ? String(b.fw).slice(0, 24) : null, motivo, rede, ap_rssi: n(w.ap_rssi), mun_visivel: !!w.mun_visivel, mun_rssi: n(w.mun_rssi), mun_ch: n(w.mun_ch), fila: n(w.fila), falhas: n(w.falhas), diag: limpa }]), headers: { Prefer: 'return=minimal' } }).catch(() => null));
}
async function wifiDiagUlt() {
  const r = await sb('node_wifi_diag?select=sensor_id,ts,fw,motivo,rede,ap_rssi,mun_visivel,mun_rssi,mun_ch,fila,falhas,diag&ts=gte.' + new Date(Date.now() - 6 * 3600e3).toISOString() + '&order=ts.desc&limit=300').catch(() => []);
  const o = {}; for (const x of r || []) if (!o[x.sensor_id]) o[x.sensor_id] = x; return o;
}
async function wifiCfgLer() { const r = await sb('node_wifi_cfg?select=ver,redes,force_ssid,updated_at&id=eq.1').catch(() => []); return r && r[0] ? r[0] : null; }
async function wifiCfgGravar(w) {
  const redes = Array.isArray(w.redes) ? w.redes : [];
  if (redes.length > 4) return json(400, { ok: false, texto: 'no máximo 4 redes' });
  const lim = []; for (const x of redes) { const ss = String(x && x.ssid || '').trim(), pp = String(x && x.pass || ''); if (!ss || ss.length > 32 || pp.length > 64 || (pp && pp.length < 8)) return json(400, { ok: false, texto: 'rede inválida (nome até 32, password vazia ou 8–64)' }); lim.push({ ssid: ss, pass: pp }); }
  const fs = w.force_ssid ? String(w.force_ssid).trim().slice(0, 32) : null;
  const cur = await wifiCfgLer();
  if (w.manter_passwords !== false && cur) for (const x of lim) if (!x.pass) { const o = (cur.redes || []).find(r => r.ssid === x.ssid); if (o && o.pass) x.pass = o.pass; }   // password em branco = manter a guardada
  const ver = Math.floor(Date.now() / 1000);
  await sb('node_wifi_cfg?on_conflict=id', { method: 'POST', body: JSON.stringify([{ id: 1, ver, redes: lim, force_ssid: fs, updated_at: new Date().toISOString() }]), headers: { Prefer: 'resolution=merge-duplicates' } });
  await logHist({ tipo: 'wifi', texto: 'redes Wi-Fi remotas: ' + (lim.map(x => x.ssid).join(', ') || 'nenhuma') + (fs ? ' · forçada ' + fs : '') });
  return json(200, { ok: true, texto: 'Redes Wi-Fi gravadas ✓ (os sensores 1.5.1 aplicam no próximo /config)', ver, redes: lim.map(x => ({ ssid: x.ssid, tem_password: !!x.pass })), force_ssid: fs });
}
// t578u: ingestao LEVE - uma unica INSERT do registo bruto (sem config, sem leituras previas, sem boots/seq, sem suavizacao, sem alertas, sem wifi_diag).
// Desfazer: redeploy de rollback/index_v75_api_v24_pre_ingest_leve.ts
// t596u: encaminha cada lote tambem para o projeto all-sensors-palmela (rpc ingerir_com_token), em paralelo e em segundo plano, timeout 4 s. Nunca atrasa nem altera a resposta.
const NOVO_URL = 'https://zwyioqkvfoxgxleiijuh.supabase.co';
const NOVO_PUB = 'sb_publishable_JpQRcV58CGchqvRdUOqMwg_oNZ-hhUR';
async function encaminharNovo(token, corpo) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 4000);
  try {
    const r = await fetch(NOVO_URL + '/rest/v1/rpc/ingerir_com_token', { method: 'POST', signal: ac.signal, headers: { apikey: NOVO_PUB, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token, p: corpo }) });
    return r.ok;
  } catch { return false; } finally { clearTimeout(tm); }
}
async function ingest(req) {
  if (req.method !== 'POST') return json(405, { error: 'metodo' });
  if (!(await tokOk(bearer(req), 'ingest'))) return json(401, { error: 'token' });
  const b = await req.json().catch(() => ({}));
  try { bg(encaminharNovo(bearer(req), b)); } catch { /* nunca bloqueia */ }
  const list = Array.isArray(b.readings) ? b.readings.slice(0, 300) : [];
  const now = Date.now(), recs = [];
  const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  for (const r of list) {
    if (!SID.test(String(r.sensor_id)) || !Number.isInteger(r.seq)) continue;
    const age = Number.isFinite(r.age_ms) && r.age_ms >= 0 && r.age_ms < 864e5 ? r.age_ms : 0;
    const w = num(r.wifi), bl = num(r.ble);
    recs.push({ sensor_id: r.sensor_id, ts: new Date(now - age).toISOString(), boots: num(r.boots), seq: r.seq,
      wifi: w, ble: bl, rssi_dbm: num(r.rssi_dbm), snr_db: num(r.snr_db), batt: num(r.batt), flags: num(r.flags), thr_dbm: num(r.thr_dbm),
      people_raw: Math.max(w || 0, bl || 0), people_smooth: null,
      raw: { boots: r.boots, seq: r.seq, wifi: r.wifi, ble: r.ble, rssi_dbm: r.rssi_dbm, batt: r.batt, flags: r.flags, thr_dbm: r.thr_dbm,
        age_ms: r.age_ms, cfg_applied: num(r.cfg_applied), people_node: num(r.people_node), uptime_s: num(r.uptime_s), mode: b.mode || 'sink',
        test: r.test === true ? true : undefined, sink: b.sink || null, fw: b.fw || null, heap: num(b.heap), ap_rssi: num(b.ap_rssi), rede: b.rede ? String(b.rede).slice(0, 40) : undefined, falhas: num(b.falhas),
        provenance: r.test === true ? 'teste' : 'real', leve: true } });
  }
  if (!recs.length) return json(200, { ok: true, inserted: 0, ids: [] });
  // t582u: responde 200 de imediato (os sensores nao ficam presos) e grava em segundo plano com tentativas (PostgREST, depois Postgres direto).
  const gravar = async () => {
    const erros = [];
    for (let k = 0; k < 3; k++) {
      try {
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 25000);
        const r = await fetch(SB + '/rest/v1/festival_sensor_readings?on_conflict=sensor_id,boots,seq', { method: 'POST', signal: ac.signal, body: JSON.stringify(recs), headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' } });
        clearTimeout(tm);
        if (r.ok) return true;
        erros.push('rest ' + r.status);
      } catch (e) { erros.push('rest ' + String(e && e.message || e).slice(0, 40)); }
      try {
        const DBURL = Deno.env.get('SUPABASE_DB_URL');
        if (DBURL) {
          if (!globalThis.__pg) { const m = await import('npm:postgres@3.4.4'); globalThis.__pg = m.default(DBURL, { max: 1, prepare: false, connect_timeout: 20, idle_timeout: 20, max_lifetime: 120, onnotice: () => {} }); }
          const sql = globalThis.__pg;
          const cols = ['sensor_id', 'ts', 'boots', 'seq', 'wifi', 'ble', 'rssi_dbm', 'snr_db', 'batt', 'flags', 'thr_dbm', 'people_raw', 'raw'];
          const params = [], tuples = [];
          for (const r of recs) { const vals = [r.sensor_id, r.ts, r.boots, r.seq, r.wifi, r.ble, r.rssi_dbm, r.snr_db, r.batt, r.flags, r.thr_dbm, r.people_raw, JSON.stringify(r.raw)]; const ph = vals.map((v, i) => { params.push(v); return '$' + params.length + (cols[i] === 'raw' ? '::text::jsonb' : ''); }); tuples.push('(' + ph.join(',') + ')'); }
          const text = 'insert into public.festival_sensor_readings (' + cols.join(',') + ') values ' + tuples.join(',') + ' on conflict (sensor_id,boots,seq) do nothing';
          await Promise.race([sql.unsafe(text, params), new Promise((_, rej) => setTimeout(() => rej(new Error('pg-timeout 25s')), 25000))]);
          return true;
        }
      } catch (e) { erros.push('pg ' + String(e && e.message || e).slice(0, 40)); try { if (globalThis.__pg) { globalThis.__pg.end({ timeout: 1 }).catch(() => null); globalThis.__pg = null; } } catch { /* nada */ } }
    }
    console.log('ingest falhou: ' + erros.join(' | '));
    return false;
  };
  bg(gravar());
  try { const nv = ultDeRecs590(recs); ultMerge590(ULT_MEM_590, nv); bg(ultCacheGravar590(nv)); } catch { /* nada */ }
  return json(200, { ok: true, inserted: recs.length, ids: [], fila: true });
}
async function ingestCompleta(req) {
  if (req.method !== 'POST') return json(405, { error: 'metodo' });
  if (!(await tokOk(bearer(req), 'ingest'))) return json(401, { error: 'token' });
  const b = await req.json().catch(() => ({}));
  const list = Array.isArray(b.readings) ? b.readings.slice(0, 300) : [];
  const now = Date.now(), recs = [];
  try { guardarWifiDiag(b, list); } catch { /* diagnóstico nunca bloqueia a ingestão */ }
  const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  for (const r of list) {
    if (!SID.test(String(r.sensor_id)) || !Number.isInteger(r.seq)) continue;
    const age = Number.isFinite(r.age_ms) && r.age_ms >= 0 && r.age_ms < 864e5 ? r.age_ms : 0;
    recs.push({ sensor_id: r.sensor_id, ts: new Date(now - age).toISOString(), boots: num(r.boots), seq: r.seq,
      wifi: num(r.wifi), ble: num(r.ble), rssi_dbm: num(r.rssi_dbm), snr_db: num(r.snr_db), batt: num(r.batt), flags: num(r.flags), thr_dbm: num(r.thr_dbm),
      raw: { boots: r.boots, seq: r.seq, wifi: r.wifi, ble: r.ble, rssi_dbm: r.rssi_dbm, batt: r.batt, flags: r.flags, thr_dbm: r.thr_dbm,
        age_ms: r.age_ms, cfg_applied: num(r.cfg_applied), people_node: num(r.people_node), uptime_s: num(r.uptime_s), mode: b.mode || 'sink',
        test: r.test === true ? true : undefined, sink: b.sink || null, fw: b.fw || null, heap: num(b.heap), ap_rssi: num(b.ap_rssi), rede: b.rede ? String(b.rede).slice(0, 40) : undefined, falhas: num(b.falhas),
        provenance: r.test === true ? 'teste' : 'real' } });
  }
  if (!recs.length) return json(200, { ok: true, inserted: 0, ids: [] });
  const cfg = await cfgRows();
  const ids = [...new Set(recs.map(r => r.sensor_id))];
  const st = {}; // estado por sensor
  await Promise.all(ids.map(async id => {
    const prev = await sb(`festival_sensor_readings?select=ts,boots,people_raw,people_smooth&sensor_id=eq.${id}&raw->>test=is.null&order=ts.desc&limit=15`);
    const s = st[id] = { raws: [], sm: null, t: null, boots: null, warm: 0 };
    if (prev && prev.length) { s.raws = prev.slice().reverse().map(p => Number(p.people_raw) || 0); s.sm = prev[0].people_smooth == null ? null : Number(prev[0].people_smooth); s.t = Date.parse(prev[0].ts); s.boots = prev[0].boots == null ? null : Number(prev[0].boots); }
  }));
  recs.sort((a, c) => a.ts.localeCompare(c.ts));
  // sessão de gravação: uma placa regravada recomeça seq/boots; sem isto as leituras novas eram descartadas como repetidas
  await Promise.all(ids.map(async id => {
    const mine = recs.filter(r => r.sensor_id === id && r.boots != null).sort((a, c) => a.seq - c.seq);
    if (!mine.length) return;
    const last = await sb(`festival_sensor_readings?select=boots,rawb:raw->>boots&sensor_id=eq.${id}&order=received_at.desc&limit=1`);
    if (!last || !last.length || last[0].boots == null) return;
    let db = Number(last[0].boots), rawb = last[0].rawb == null ? null : Number(last[0].rawb);
    const lo = mine[0].seq, hi = mine[mine.length - 1].seq;
    let ex = new Map(((await sb(`festival_sensor_readings?select=seq,ts&sensor_id=eq.${id}&boots=eq.${db}&seq=gte.${lo}&seq=lte.${hi}`)) || []).map(x => [x.seq, Date.parse(x.ts)]));
    for (const r of mine) {
      const nb = Number(r.raw.boots);
      const t0 = ex.get(r.seq);
      if ((rawb != null && nb !== rawb) || (t0 != null && Math.abs(Date.parse(r.ts) - t0) > 600e3)) { db += 1; rawb = nb; ex = new Map(); }
      r.boots = db;
    }
  }));
  const res = {}; for (const id of ids) res[id] = makeResolver(cfg, id);
  for (const r of recs) {
    const c = res[r.sensor_id](r.ts);
    const d = r.raw.test ? step({ raws: [], sm: null, t: null }, r, c) : step(st[r.sensor_id], r, c);
    r.people_raw = d.raw; r.people_smooth = d.smooth; r.raw.people_median = d.med; r.raw.fator = c.fator; r.config_version = c.version;
  }
  const ins = await sb('festival_sensor_readings?on_conflict=sensor_id,boots,seq&select=id', { method: 'POST', body: JSON.stringify(recs), headers: { Prefer: 'resolution=ignore-duplicates,return=representation' } });
  return json(200, { ok: true, inserted: (ins || []).length, ids: (ins || []).map(x => x.id) });
}

function nodeCfg(c) {
  return { sensor_id: c.sensor_id, node_id: c.node_id, grupo: c.grupo, zona: c.zona, thr_dbm: c.thr_dbm, window_s: c.window_s, radius_m: c.radius_m,
    gain_base: Math.round(c.gain_base * 10000) / 10000, offset: c.offset, lat: c.lat, lon: c.lon, x_m: c.x_m, y_m: c.y_m, z_m: c.z_m, sniff_s: c.sniff_s, cfg_ver: c.cfg_ver };
}
async function config(req) {
  const t = bearer(req);
  if (!(await tokOk(t, 'ingest')) && !(await tokOk(t, 'read'))) return json(401, { error: 'token' });
  const rows = await cfgRows();
  let v2c = null; try { const v = await v2Engine(rows, await calRows(), null); if (v && v.ok) v2c = v; } catch { v2c = null; }
  const sensors = rows.filter(r => r.scope === 'sensor').map(r => { const c = resolveConfig(rows, r.key); if (v2c && v2c.raios[r.key]) { const R = v2c.cfg.raios[v2c.raios[r.key]]; if (R) { c.thr_dbm = R.dbm; c.radius_m = R.m; withVer(c); } } return nodeCfg(c); });
  const om = extra(rows.find(r => r.scope === 'all') || {}).ota; const otaPub = om && om.ativo ? { ver: om.ver, size: om.size, sha256: om.sha256, sig: om.sig, sensores: om.sensores || [] } : undefined;
  const wc = await wifiCfgLer(); const wifiPub = wc && wc.ver ? { ver: wc.ver, redes: (wc.redes || []).map(x => ({ ssid: x.ssid, pass: x.pass || '' })), force_ssid: wc.force_ssid || '' } : undefined;
  const corpo = JSON.stringify({ version: rows.map(r => r.updated_at).sort().pop() || '0', sensors, ...(otaPub ? { ota: otaPub } : {}), ...(wifiPub ? { wifi: wifiPub } : {}) });
  const etag = '"' + (fnv(corpo) >>> 0).toString(16) + '-' + corpo.length + '"';
  if ((req.headers.get('if-none-match') || '').replace(/^W\//, '') === etag) return new Response(null, { status: 304, headers: { ...CORS, ETag: etag, 'Cache-Control': 'no-store' } });
  return new Response(corpo, { status: 200, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ETag: etag, 'Access-Control-Expose-Headers': 'ETag' } });
}

// ---------- horários / calendário ----------
async function calRows() { try { return (await sb('festival_calendario?select=*&order=inicio')) || []; } catch { return []; } }
function abertoAgora(cal, now) {
  const h = cal.filter(e => e.tipo === 'horario');
  if (h.length) return h.some(e => Date.parse(e.inicio) <= now && now < Date.parse(e.fim));
  return false;
}

const TOT = { v: null, t: null };

const ni = v => Math.round(Number(v) || 0);
const faixa = (a, b) => { a = ni(a); b = ni(b); if (a === b) return String(a); return 'entre ' + Math.min(a, b) + ' e ' + Math.max(a, b); };
const REGIME_IDS = [{ id: 'calmo', nome: 'Calmo', nome_en: 'Light' }, { id: 'crescimento', nome: 'Crescimento', nome_en: 'Growth' }, { id: 'pico', nome: 'Pico', nome_en: 'Peak' }, { id: 'pos', nome: 'Pós-espetáculo', nome_en: 'Post-concert' }];
const MULT_DEF = { calmo: 0.85, crescimento: 0.75, pico: 0.6, pos: 0.7 };

// ---------- metaheurísticas (configuração em nota.meta da linha scope=all; sem migração) ----------
const META_DEF = { cobertura: { on: true, cap: 1.6, raio_max_m: 150 }, dwell_min: 30, reentrada: 1.15, antiqueda: { on: true, s: 5 }, atividade: { janela_s: 120 }, zeros: { on: true, s: 45 }, lim20: { on: true, pct: 20 }, lim60: { on: true, pct: 30 }, mediana_n: 5, aparada: { on: true, pct: 20 }, regimes: { on: true }, alertas: { lacunas: true, congelado: true, diverg: true, rede: true }, ordem: ['territorio', 'cobertura', 'permanencia', 'regimes', 'atividade', 'zeros', 'antiqueda', 'oscilacao', 'robusta', 'alertas'], territorio: { on: true, expansao_max: 12, gama: 0.35 }, foco: null, regime_forcado: null, alertas_cfg: { on: true, silencio_min: 5, congelado_min: 10, reenvio_min: 360, min_entre_emails_min: 15, recuperacao: false, destinatario: 'ceo@plantasmarthomes.com' }, metodo: 'sa' };
let META = META_DEF;
const clampN = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
function validarMeta(m, base) {
  const b = base || META_DEF, o = m && typeof m === 'object' ? m : {};
  const bo = (x, d) => x === undefined ? d : !!x;
  const out = {
    cobertura: { on: bo(o.cobertura?.on, b.cobertura.on), cap: clampN(o.cobertura?.cap, 1, 3, b.cobertura.cap), raio_max_m: clampN(o.cobertura?.raio_max_m, 20, 400, b.cobertura.raio_max_m) },
    dwell_min: clampN(o.dwell_min, 5, 120, b.dwell_min), reentrada: clampN(o.reentrada, 1, 2, b.reentrada),
    antiqueda: { on: bo(o.antiqueda?.on, b.antiqueda.on), s: clampN(o.antiqueda?.s, 1, 30, b.antiqueda.s) },
    atividade: { janela_s: Math.round(clampN(o.atividade?.janela_s, 20, 900, (b.atividade || META_DEF.atividade).janela_s)) },
    zeros: { on: bo(o.zeros?.on, (b.zeros || META_DEF.zeros).on), s: clampN(o.zeros?.s, 5, 120, (b.zeros || META_DEF.zeros).s) },
    lim20: { on: bo(o.lim20?.on, b.lim20.on), pct: clampN(o.lim20?.pct, 5, 80, b.lim20.pct) },
    lim60: { on: bo(o.lim60?.on, b.lim60.on), pct: clampN(o.lim60?.pct, 5, 100, b.lim60.pct) },
    mediana_n: Math.round(clampN(o.mediana_n, 1, 15, b.mediana_n)), aparada: { on: bo(o.aparada?.on, b.aparada.on), pct: clampN(o.aparada?.pct, 0, 40, b.aparada.pct) },
    regimes: { on: bo(o.regimes?.on, b.regimes.on) },
    alertas: { lacunas: bo(o.alertas?.lacunas, b.alertas.lacunas), congelado: bo(o.alertas?.congelado, b.alertas.congelado), diverg: bo(o.alertas?.diverg, b.alertas.diverg), rede: bo(o.alertas?.rede, b.alertas.rede) },
    ordem: Array.isArray(o.ordem) ? [...new Set(o.ordem.map(String).filter(x => META_DEF.ordem.includes(x)))].concat(META_DEF.ordem.filter(x => !(o.ordem || []).includes(x))) : (b.ordem || META_DEF.ordem),
    territorio: { on: bo(o.territorio?.on, b.territorio.on), expansao_max: clampN(o.territorio?.expansao_max, 1, 40, b.territorio.expansao_max), gama: clampN(o.territorio?.gama, 0, 1, b.territorio.gama) },
    foco: o.foco === undefined ? (b.foco || null) : (o.foco && SID.test(String(o.foco.sensor_id)) && Date.parse(o.foco.ate) > 0 ? { sensor_id: o.foco.sensor_id, fator: clampN(o.foco.fator, 1, 3, 1.5), raio_m: clampN(o.foco.raio_m, 10, 200, 60), ate: new Date(Date.parse(o.foco.ate)).toISOString() } : null),
    regime_forcado: o.regime_forcado === undefined ? (b.regime_forcado || null) : (o.regime_forcado && REGIME_IDS.some(r => r.id === o.regime_forcado.id) && Date.parse(o.regime_forcado.ate) > 0 ? { id: o.regime_forcado.id, ate: new Date(Date.parse(o.regime_forcado.ate)).toISOString() } : null),
    alertas_cfg: { on: bo(o.alertas_cfg?.on, b.alertas_cfg.on), silencio_min: Math.round(clampN(o.alertas_cfg?.silencio_min, 1, 60, b.alertas_cfg.silencio_min)), congelado_min: Math.round(clampN(o.alertas_cfg?.congelado_min, 3, 120, b.alertas_cfg.congelado_min)), reenvio_min: Math.round(clampN(o.alertas_cfg?.reenvio_min, 30, 1440, b.alertas_cfg.reenvio_min)), min_entre_emails_min: Math.round(clampN(o.alertas_cfg?.min_entre_emails_min, 5, 240, b.alertas_cfg.min_entre_emails_min)), recuperacao: bo(o.alertas_cfg?.recuperacao, b.alertas_cfg.recuperacao), destinatario: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(o.alertas_cfg?.destinatario || '')) ? String(o.alertas_cfg.destinatario).slice(0, 120) : b.alertas_cfg.destinatario },
    metodo: ['sa', 'tabu', 'de'].includes(o.metodo) ? o.metodo : b.metodo };
  return out;
}
function lerMeta(cfg) { const m = extra((cfg || []).find(r => r.scope === 'all') || {}).meta; META = validarMeta(m || {}, META_DEF); return META; }
function winsor(a, pct) { const b = a.slice().sort((x, y) => x - y), n = b.length, k = Math.floor(n * pct / 100); if (n < 5 || k < 1) return b.reduce((x, y) => x + y, 0) / n; for (let i = 0; i < k; i++) { b[i] = b[k]; b[n - 1 - i] = b[n - 1 - k]; } return b.reduce((x, y) => x + y, 0) / n; }
function clampRef(h, t, secs, pct, v) { let ref = null; for (const x of h) { if (x.t <= t - secs * 1000) ref = x; else break; } if (!ref) return v; const lim = Math.max(1, ref.v * pct / 100); return Math.min(ref.v + lim, Math.max(ref.v - lim, v)); }

const SENSOR_IDS = ['PAL26-01', 'PAL26-02', 'PAL26-03', 'PAL26-04', 'PAL26-05', 'PAL26-06', 'PAL26-07'];
const PESOS_ORIG = { 'PAL26-01': 0.2, 'PAL26-02': 0.1, 'PAL26-03': 0.2, 'PAL26-04': 0.15, 'PAL26-05': 0.15, 'PAL26-06': 1, 'PAL26-07': 1 };
function idsDe(cfg) {
  const ids = (cfg || []).filter(r => r.scope === 'sensor' && SID.test(r.key)).map(r => r.key);
  const have = new Set(ids);
  for (const id of SENSOR_IDS) if (!have.has(id)) ids.push(id);
  return ids.sort();
}
function normPesos(map, ids) {
  ids = ids && ids.length ? ids : SENSOR_IDS;
  const out = {}; let sum = 0;
  for (const id of ids) { const n = Number(map?.[id]); out[id] = Number.isFinite(n) && n > 0 ? n : 0; sum += out[id]; }
  if (sum <= 0) { const e = 1 / ids.length; for (const id of ids) out[id] = e; }
  else for (const id of ids) out[id] = out[id] / sum;
  for (const id of ids) out[id] = Math.round(out[id] * 1e8) / 1e8;
  const t = ids.reduce((a, id) => a + out[id], 0);
  const k = ids.reduce((best, id) => out[id] >= out[best] ? id : best, ids[0]);
  out[k] = Math.round((out[k] + (1 - t)) * 1e8) / 1e8;
  return out;
}
function pctPesos(map, ids) {
  ids = ids && ids.length ? ids : SENSOR_IDS;
  const parts = ids.map(id => (Number(map?.[id]) || 0) * 100);
  const flo = parts.map(x => Math.floor(x + 1e-9));
  let rem = 100 - flo.reduce((a, b) => a + b, 0);
  const order = parts.map((x, i) => [x - flo[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const out = {}; ids.forEach((id, i) => { out[id] = flo[i]; });
  for (let k = 0; k < rem && k < order.length; k++) out[ids[order[k][1]]] += 1;
  return out;
}
function pesosDoCfg(cfg) {
  const ids = idsDe(cfg); const raw = {};
  for (const id of ids) { const c = resolveConfig(cfg, id); raw[id] = c.peso_definido ? c.peso : (PESOS_ORIG[id] ?? 0); }
  const pesos = normPesos(raw, ids);
  return { ids, pesos, pct: pctPesos(pesos, ids) };
}
function totalDe(parts, mult) {
  const den = (parts || []).reduce((a, p) => a + (Number(p.peso) || 0), 0);
  if (den <= 0) return 0;
  return (mult || 1) * (parts || []).reduce((a, p) => a + (Number(p.pessoas) || 0) * (Number(p.peso) || 0), 0) / den;
}
function partilhar(parts, total) {
  const T = ni(total); const out = {};
  if (!parts.length) return out;
  if (T <= 0) { for (const p of parts) out[p.id] = 0; return out; }
  const rows = parts.map(p => { const v = Number(p.exact) || 0; const n = Math.floor(v + 1e-9); return { id: p.id, n, frac: v - n }; });
  let rem = T - rows.reduce((a, p) => a + p.n, 0);
  rows.sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < rows.length && rem > 0; i++) { rows[i].n += 1; rem--; }
  rows.sort((a, b) => b.n - a.n);
  for (let i = 0; i < rows.length && rem < 0; i++) { if (rows[i].n > 0) { rows[i].n -= 1; rem++; } }
  for (const p of rows) out[p.id] = p.n;
  return out;
}
function lerMultTotal(cfg) {
  const v = Number(extra((cfg || []).find(r => r.scope === 'all') || {}).mult_total);
  return Number.isFinite(v) ? Math.min(2, Math.max(0.05, v)) : 1;
}

function diaLx(t) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date(t)); }
function minLx(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return Number(p.hour) * 60 + Number(p.minute); }
function hmMin(hm) { const [h, m] = String(hm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function minHm(n) { n = ((n % 1440) + 1440) % 1440; return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); }
function mergeJanelas(js) {
  const a = (js || []).map(j => [hmMin(j.de), hmMin(j.ate)]).filter(([x, y]) => y > x).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [d, e] of a) { if (!out.length || d > out[out.length - 1][1]) out.push([d, e]); else out[out.length - 1][1] = Math.max(out[out.length - 1][1], e); }
  return out.map(([d, e]) => ({ de: minHm(d), ate: minHm(e) }));
}
function subJanelas(js, holes) {
  const out = [];
  for (const [d0, e0] of js) {
    let segs = [[d0, e0]];
    for (const [h0, h1] of holes) segs = segs.flatMap(([a, b]) => (b <= h0 || a >= h1) ? [[a, b]] : [[a, h0], [h1, b]].filter(([x, y]) => y > x));
    out.push(...segs);
  }
  return out;
}
function packRegimes(janelas) {
  return REGIME_IDS.map(r => {
    const js = janelas[r.id] || [];
    return { id: r.id, nome: r.nome, nome_en: r.nome_en, janelas: js, de: js[0]?.de || '10:00', ate: js[js.length - 1]?.ate || '19:00', mult: MULT_DEF[r.id], pesos: {} };
  });
}
function regimesDoCalendario(cal, when) {
  const day = diaLx(when);
  const evDay = (cal || []).filter(e => diaLx(e.inicio) === day || diaLx(e.fim) === day);
  const hor = evDay.filter(e => e.tipo === 'horario');
  const abre = hor.length ? Math.min(...hor.map(e => minLx(e.inicio))) : 10 * 60;
  const fecha = hor.length ? Math.max(...hor.map(e => minLx(e.fim))) : 19 * 60;
  const curtos = evDay.filter(e => e.tipo === 'programa' && Date.parse(e.fim) - Date.parse(e.inicio) <= 4 * 3600e3 && Date.parse(e.fim) > Date.parse(e.inicio));
  let picoJ = mergeJanelas(curtos.map(e => ({ de: minHm(Math.max(abre, minLx(e.inicio))), ate: minHm(Math.min(fecha, minLx(e.fim))) }))).map(j => [hmMin(j.de), hmMin(j.ate)]).filter(([d, e]) => e > d);
  if (!picoJ.length) {
    const span = Math.max(60, fecha - abre), c1 = abre + Math.round(span * 0.35), c2 = abre + Math.round(span * 0.55), c3 = abre + Math.round(span * 0.85);
    return packRegimes({ calmo: [{ de: minHm(abre), ate: minHm(c1) }], crescimento: [{ de: minHm(c1), ate: minHm(c2) }], pico: [{ de: minHm(c2), ate: minHm(c3) }], pos: [{ de: minHm(c3), ate: minHm(fecha) }] });
  }
  const cres = [], pos = [];
  for (const [d, e] of picoJ) { if (d > abre) cres.push([Math.max(abre, d - 45), d]); if (fecha > e) pos.push([e, Math.min(fecha, e + 40)]); }
  const cres2 = subJanelas(cres, picoJ), pos2 = subJanelas(pos, picoJ.concat(cres2));
  const calmo = subJanelas([[abre, fecha]], picoJ.concat(cres2, pos2));
  const toJ = xs => xs.map(([d, e]) => ({ de: minHm(d), ate: minHm(e) }));
  return packRegimes({ calmo: toJ(calmo), crescimento: toJ(cres2), pico: toJ(picoJ), pos: toJ(pos2) });
}
function lerSmart(cfg, cal, when) {
  const raw = extra((cfg || []).find(r => r.scope === 'all') || {}).smart || {};
  const auto = raw.auto_calendario !== false;
  const ger = regimesDoCalendario(cal, when);
  const saved = Array.isArray(raw.regimes) ? raw.regimes : [];
  const by = Object.fromEntries(saved.map(r => [r.id, r]));
  const regimes = ger.map(g => {
    const o = by[g.id] || {};
    const js = auto || !o.janelas ? g.janelas : o.janelas;
    return { id: g.id, nome: g.nome, nome_en: g.nome_en, janelas: js, de: js[0]?.de || g.de, ate: js[js.length - 1]?.ate || g.ate, mult: Number.isFinite(Number(o.mult)) ? Math.min(2, Math.max(0.05, Number(o.mult))) : g.mult, pesos: (o.pesos && typeof o.pesos === 'object') ? o.pesos : g.pesos };
  });
  return { on: raw.on !== false, auto_calendario: auto, ramp_min: Math.min(30, Math.max(1, Number(raw.ramp_min) || 10)), media_min: Math.min(15, Math.max(1, Number(raw.media_min) || 5)), regimes };
}
function contemMin(janelas, m) { return (janelas || []).some(j => { const a = hmMin(j.de), b = hmMin(j.ate); return m >= a && m < b; }); }
function regimeEm(smart, when) {
  const m = minLx(when), regs = smart.regimes || [];
  const hit0 = ['pico', 'crescimento', 'pos', 'calmo'].map(id => regs.find(r => r.id === id)).find(r => r && contemMin(r.janelas, m)) || regs.find(r => contemMin(r.janelas, m)) || null;
  const fr = META && META.regime_forcado, forced = fr && Date.parse(fr.ate) > when.getTime() ? regs.find(r => r.id === fr.id) : null, hit = forced || hit0;
  const bounds = [];
  for (const r of regs) for (const j of (r.janelas || [])) { bounds.push({ t: hmMin(j.de), nome: r.nome }); bounds.push({ t: hmMin(j.ate), nome: null }); }
  bounds.sort((a, b) => a.t - b.t);
  const nxt = bounds.find(b => b.t > m);
  let nextNome = nxt ? nxt.nome : null;
  if (nxt && !nextNome) nextNome = (bounds.find(b => b.t >= nxt.t && b.nome) || {}).nome || 'Calmo';
  return { atual: hit, min: m, nextMin: nxt ? nxt.t : null, nextNome };
}
function smartAt(smart, when) {
  const { atual, min, nextMin, nextNome } = regimeEm(smart, when);
  const cur = atual || { id: 'calmo', nome: 'Calmo', nome_en: 'Light', mult: 1, pesos: {}, janelas: [] };
  let mult = cur.mult, pesos = { ...(cur.pesos || {}) }, frac = 1;
  const R = smart.ramp_min || 10;
  const past = regimeEm(smart, new Date(when.getTime() - R * 60000)).atual;
  if (past && past.id !== cur.id) {
    let into = R;
    for (const j of (cur.janelas || [])) { const a = hmMin(j.de), b = hmMin(j.ate); if (min >= a && min < b) { into = min - a; break; } }
    if (into < R) {
      frac = into / R;
      const L = (x, y) => x + (y - x) * frac;
      mult = L(past.mult, cur.mult);
      const a = past.pesos && Object.keys(past.pesos).length, b = cur.pesos && Object.keys(cur.pesos).length;
      if (a && b) {
        const ids = SENSOR_IDS.slice();
        pesos = {}; for (const k of ids) pesos[k] = L(Number(past.pesos?.[k] ?? 0), Number(cur.pesos?.[k] ?? 0));
        pesos = normPesos(pesos, ids);
      }
    }
  }
  if (pesos && Object.keys(pesos).length) pesos = normPesos(pesos, SENSOR_IDS);
  let proximo = null;
  if (nextMin != null) { const [Y, M, D] = diaLx(when).split('-').map(Number); proximo = new Date(Date.UTC(Y, M - 1, D, Math.floor(nextMin / 60), nextMin % 60)).toISOString(); }
  return { on: !!smart.on, id: cur.id, nome: cur.nome, nome_en: cur.nome_en, mult: Math.round(mult * 100) / 100, pesos, frac, proximo, proximo_nome: nextNome, media_min: smart.media_min, ramp_min: smart.ramp_min, regimes: smart.regimes, auto_calendario: smart.auto_calendario };
}
function pesoSmart(manual, sc, id, conf) { const base = sc.pesos && sc.pesos[id] != null ? Number(sc.pesos[id]) : manual; return Math.max(0, base * (0.5 + 0.5 * conf)); }
function validarSmart(b) {
  if (!b || typeof b !== 'object') return { error: 'não gravado: Smart Calibration inválida' };
  const out = { on: !!b.on, auto_calendario: b.auto_calendario !== false, ramp_min: Math.min(30, Math.max(1, Number(b.ramp_min) || 10)), media_min: Math.min(15, Math.max(1, Number(b.media_min) || 5)), regimes: [] };
  const src = Array.isArray(b.regimes) ? b.regimes : [];
  for (const def of REGIME_IDS) {
    const r = src.find(x => x.id === def.id) || {};
    let js = Array.isArray(r.janelas) ? r.janelas : (r.de && r.ate ? [{ de: r.de, ate: r.ate }] : []);
    js = js.map(j => ({ de: minHm(hmMin(j.de)), ate: minHm(hmMin(j.ate)) })).filter(j => hmMin(j.ate) > hmMin(j.de));
    const pesos = {};
    if (r.pesos && typeof r.pesos === 'object') { for (const [k, v] of Object.entries(r.pesos)) { const n = Number(v); if (SID.test(k) && Number.isFinite(n) && n >= 0 && n <= 1) pesos[k] = n; } if (Object.keys(pesos).length) { const ids = Array.from(new Set([...SENSOR_IDS, ...Object.keys(pesos)])); const filled = {}; for (const id of ids) filled[id] = pesos[id] ?? 0; Object.assign(pesos, normPesos(filled, ids)); } }
    const mult = Number(r.mult); if (r.mult != null && (!Number.isFinite(mult) || mult < 0.05 || mult > 2)) return { error: 'não gravado: multiplicador de ' + def.nome + ' fora de 0,05…2' };
    out.regimes.push({ id: def.id, nome: def.nome, nome_en: def.nome_en, janelas: js, de: js[0]?.de, ate: js[js.length - 1]?.ate, mult: Number.isFinite(mult) ? Math.min(2, Math.max(0.05, mult)) : MULT_DEF[def.id], pesos });
  }
  return { value: out };
}


// ---------- fonte duplicada (duas placas com o mesmo sensor_id) ----------
function dupInfo(rows0, escolha) {
  const rows = rows0.filter(r => Date.parse(r.ts) > Date.now() - 24 * 3600e3);
  const g = {};
  for (const r of rows) { const k = String(r.boots); const x = g[k] = g[k] || { boots: r.boots, fw: r.fw || null, n: 0, ini: r.ts, ultimo: r.ts }; x.n++; x.ultimo = r.ts; if (r.fw) x.fw = r.fw; }
  const grupos = Object.values(g).sort((a, b) => Number(b.boots) - Number(a.boots) || String(b.ultimo).localeCompare(String(a.ultimo)));
  const rec = rows.filter(r => Date.parse(r.ts) > Date.now() - 300e3);
  let trocas = 0; for (let i = 1; i < rec.length; i++) if (rec[i].boots !== rec[i - 1].boots) trocas++;
  const sobrepoe = grupos.length > 1 && grupos.some(a => grupos.some(b => a !== b && a.ultimo > b.ini && b.ultimo > a.ini));
  const detetado = grupos.length > 1 && trocas >= 3 && sobrepoe;
  let escolhido = grupos.length ? grupos[0].boots : null, origem = 'auto';
  if (escolha != null && grupos.some(x => Number(x.boots) === Number(escolha))) { escolhido = Number(escolha); origem = 'admin'; }
  return { detetado, trocas_5min: trocas, grupos, escolhido, origem };
}
// ---------- cobertura inteligente: o peso (e a área) de um sensor em falta passa, gradualmente, para os vizinhos ----------
function coberturaComp(list, cfgM) {
  const add = {}, linhas = [], ext = {};
  if (!cfgM.on) return { add, linhas, ext };
  const on = list.filter(x => x.online);
  for (const o of list.filter(x => !x.online)) {
    const t = o.w * o.ramp; if (t <= 0) continue;
    const ks = on.map(j => { const d = (o.x != null && j.x != null) ? Math.hypot(o.x - j.x, o.y - j.y) : null; if (d == null || d > cfgM.raio_max_m) return { j, k: 0 }; const adj = (o.grupo && o.grupo === j.grupo ? 1.5 : 1) * ((o.zona || '').split(/[\s—-]+/)[0] && (o.zona || '').split(/[\s—-]+/)[0] === (j.zona || '').split(/[\s—-]+/)[0] ? 1.5 : 1); return { j, k: adj / ((d + 30) ** 2) }; });
    const sk = ks.reduce((a, x) => a + x.k, 0);
    if (sk <= 0) { linhas.push({ id: o.id, texto: o.id.slice(-2) + (o.ramp >= 1 ? ' em falta · sem vizinho a menos de ' + cfgM.raio_max_m + ' m' : ' a falhar · a repartir pelos vizinhos'), vizinhos: [] }); continue; }
    const viz = [];
    for (const x of ks) if (x.k > 0) { const q = t * x.k / sk; add[x.j.id] = (add[x.j.id] || 0) + q; viz.push({ id: x.j.id, pct: Math.round(100 * x.k / sk) }); }
    viz.sort((a, b) => b.pct - a.pct);
    linhas.push({ id: o.id, texto: o.id.slice(-2) + ' em falta · coberto por ' + viz.slice(0, 3).map(v => v.id.slice(-2)).join(' e '), vizinhos: viz });
  }
  for (const j of on) { const w0 = j.w, w1 = Math.min(j.w * cfgM.cap, j.w + (add[j.id] || 0)); add[j.id] = Math.max(0, w1 - w0); ext[j.id] = w0 > 0 ? Math.sqrt(w1 / w0) : 1; }
  return { add, linhas, ext };
}
async function liveData(full) {
  const [cfg, cal] = await Promise.all([cfgRows(), calRows()]);
  lerMeta(cfg);
  const ids = cfg.filter(r => r.scope === 'sensor').map(r => r.key);
  const rowsBy = {};
  await Promise.all(ids.map(async id => {
    rowsBy[id] = ((await sb(`festival_sensor_readings?select=ts,boots,seq,wifi,ble,rssi_dbm,batt,thr_dbm,people_raw,people_smooth,cfg_applied:raw->cfg_applied,fw:raw->>fw,rede:raw->>rede,ap_rssi:raw->>ap_rssi,ecra:raw->>people_node,fator_no:raw->>fator&sensor_id=eq.${id}&raw->>test=is.null&order=ts.desc&limit=300`)) || []).reverse();
  }));
  const dups = {};
  for (const id of ids) {
    const esc = extra((cfg || []).find(r => r.scope === 'sensor' && r.key === id) || {}).fonte_boots;
    const di = dupInfo(rowsBy[id] || [], esc); dups[id] = di;
    if (di.detetado) rowsBy[id] = (rowsBy[id] || []).filter(r => Number(r.boots) === Number(di.escolhido));
  }
  const now = Date.now();
  const sensors = ids.map(id => {
    const c = resolveConfig(cfg, id, new Date(now));
    const rows = rowsBy[id] || [], res = makeResolver(cfg, id), state = { raws: [], sm: null, t: null };
    const ser = rows.map(r => step(state, r, res(r.ts)));
    const l = rows.length ? rows[rows.length - 1] : null, d = ser.length ? ser[ser.length - 1] : null;
    const age = l ? Math.round((now - Date.parse(l.ts)) / 1000) : null;
    const desat = extra((cfg || []).find(r => r.scope === 'sensor' && r.key === id) || {}).ativo === false;
    const lim = Math.max(META.atividade.janela_s, 3 * (Number(c.sniff_s) || 10));   // ativo = enviou QUALQUER leitura na janela (um 0 também conta); volta a ligar na primeira leitura
    const online = !desat && age != null && age < lim;
    const k = Math.max(1, Math.ceil(ser.length / 60));
    const hist = ser.filter((_, i) => i % k === 0 || i === ser.length - 1).map(x => x.smooth);
    return { ...c, desativado: desat, online, online_lim_s: lim, age_s: age, last_ts: l ? l.ts : null,
      last: l ? { ts: l.ts, wifi: l.wifi, ble: l.ble, rssi_dbm: l.rssi_dbm, batt: l.batt, thr_dbm: l.thr_dbm, boots: l.boots, seq: l.seq, fw: l.fw, ecra: l.ecra == null ? null : Number(l.ecra), fator_no: l.fator_no == null ? null : Number(l.fator_no), rede: l.rede || null, ap_rssi: l.ap_rssi == null ? null : Number(l.ap_rssi),
        dispositivos: d.dev, people_raw: d.raw, people_median: d.med, people_smooth: d.smooth, gravado_smooth: l.people_smooth } : null,
      pessoas: online && d ? d.smooth : 0, pessoas_ultimo: d ? d.smooth : null,
      cfg_applied: l ? Number(l.cfg_applied) || 0 : null, cfg_sincronizada: l ? Number(l.cfg_applied) === c.cfg_ver : null, ...(() => { let at = null, i = rows.length - 1; for (; i >= 0 && Number(rows[i].cfg_applied) === c.cfg_ver; i--) at = rows[i].ts; return { cfg_applied_at: at, cfg_applied_exato: at != null && i >= 0 }; })(), hist, duplicado: dups[id] };
  });
  const TESTE = s => s.grupo === 'teste';   // sensores de bancada/casa (só para a cobertura); no total contam todos, com o seu peso
  const sm0 = lerSmart(cfg, cal, new Date(now));
  const sc = smartAt(sm0, new Date(now));
  const pack = pesosDoCfg(cfg);
  const multTotal = lerMultTotal(cfg);
  const multAgora = sc.on ? sc.mult : multTotal;
  for (const s of sensors) {
    s.peso_manual = pack.pesos[s.sensor_id] ?? 0;
    s.peso_pct = pack.pct[s.sensor_id] ?? 0;
    s.pessoas = s.online ? ni(s.pessoas) : 0;
    const conf = s.online ? 1 : 0;   // o peso só depende de estar ativo ou não (sem degraus por idade da última leitura)
    s.confianca = conf;
    const temOv = sc.on && sc.pesos && Object.keys(sc.pesos).length;
    const base = temOv && sc.pesos[s.sensor_id] != null ? Number(sc.pesos[s.sensor_id]) : s.peso_manual;
    s.peso = sc.on ? Math.max(0, base * (0.5 + 0.5 * conf)) : s.peso_manual;
  }
  const compL = sensors.map(s => ({ id: s.sensor_id, w: s.peso, online: s.online, ramp: s.online ? 0 : (s.desativado || s.age_s == null ? 1 : Math.min(1, Math.max(0, (s.age_s - (s.online_lim_s || 30)) / 20))), x: s.x_m, y: s.y_m, grupo: s.grupo, zona: s.zona, w0: s.peso_manual, radius_m: s.radius_m, desativado: s.desativado }));
  const F = META.foco && Date.parse(META.foco.ate) > now ? META.foco : null;
  const comp = territorioCalc(compL, META.cobertura, META.territorio);
  for (const s of sensors) { s.peso_antes_comp = s.peso; s.foco_mult = focoMult(F, s, sensors); s.peso = (s.peso + (comp.add[s.sensor_id] || 0)) * s.foco_mult; s.area_m2 = comp.area[s.sensor_id] != null ? Math.round(comp.area[s.sensor_id]) : null; s.raio_efetivo_m = s.online ? Math.round(10 * (s.radius_m || 0) * (comp.ext[s.sensor_id] || 1)) / 10 : null; }
  const onS = sensors.filter(s => s.online);
  const alvo0 = totalDe(onS.map(s => ({ pessoas: s.pessoas, peso: s.peso })), multAgora);
  const sh0 = partilhar(onS.map(s => {
    const den = onS.reduce((a, x) => a + x.peso, 0);
    return { id: s.sensor_id, exact: den > 0 ? multAgora * s.pessoas * s.peso / den : 0 };
  }), alvo0);
  for (const s of sensors) s.contributo = s.online ? (sh0[s.sensor_id] || 0) : 0;
  const comPeso = true;
  const sum = alvo0;
  // Sobreposição de raios: por par, desconta densidade mínima × área da lente (a mesma pessoa não conta 2×)
  const overlaps = []; let ov = 0;
  const on = sensors.filter(s => s.online && !TESTE(s) && s.x_m != null && s.radius_m);
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
    const a = on[i], b = on[j], d = Math.hypot(b.x_m - a.x_m, b.y_m - a.y_m), ra = a.radius_m, rb = b.radius_m;
    if (d >= ra + rb) continue;
    const area = d <= Math.abs(ra - rb) ? Math.PI * Math.min(ra, rb) ** 2
      : ra * ra * Math.acos((d * d + ra * ra - rb * rb) / (2 * d * ra)) + rb * rb * Math.acos((d * d + rb * rb - ra * ra) / (2 * d * rb)) - 0.5 * Math.sqrt((-d + ra + rb) * (d + ra - rb) * (d - ra + rb) * (d + ra + rb));
    const dens = Math.min(a.pessoas / (Math.PI * ra * ra), b.pessoas / (Math.PI * rb * rb));
    const p = dens * area; ov += p; overlaps.push({ a: a.sensor_id, b: b.sensor_id, dist_m: r1(d), area_m2: r1(area), pessoas: r1(p) });
  }
  if (comPeso) ov = 0;   // o peso de cada sensor já desconta a sobreposição
  const alvo = Math.max(0, sum - ov);
  // camada de estabilidade (paper Rock in Rio): média móvel de 5 min do total já calibrado; igual em todas as instâncias
  let total = alvo, tmin = alvo, tmax = alvo;
  if (sc.on) {
    const t0 = now - sc.media_min * 60000, byMin = {};
    for (const s of sensors) {
      if (s.desativado) continue;
      const rows = rowsBy[s.sensor_id] || [], res = makeResolver(cfg, s.sensor_id), state = { raws: [], sm: null, t: null };
      for (const r of rows) {
        const d = step(state, r, res(r.ts)), ts = Date.parse(r.ts); if (ts < t0) continue;
        const scK = smartAt(sm0, new Date(ts));
        const temOv = scK.on && scK.pesos && Object.keys(scK.pesos).length;
        const base = temOv && scK.pesos[s.sensor_id] != null ? Number(scK.pesos[s.sensor_id]) : s.peso_manual;
        const peso = Math.max(0, (base + (comp.add[s.sensor_id] || 0)) * (s.foco_mult || 1));
        (byMin[Math.floor(ts / 60000)] = byMin[Math.floor(ts / 60000)] || {})[s.sensor_id] = { pessoas: ni(d.smooth), peso, mult: scK.on ? scK.mult : multTotal };
      }
    }
    const series = Object.keys(byMin).sort().map(k => { const recs = Object.values(byMin[k]); return totalDe(recs, recs[0]?.mult ?? 1); });
    if (series.length) { total = series.reduce((a, b) => a + b, 0) / series.length; tmin = Math.min(...series); tmax = Math.max(...series); }
  }
  {  // as partes somam sempre o total publicado (também com a média de 5 min)
    const den = onS.reduce((x, q) => x + q.peso * q.pessoas, 0), T = ni(total);
    const sh = partilhar(onS.map(q => ({ id: q.sensor_id, exact: den > 0 ? T * q.peso * q.pessoas / den : (onS.length ? T / onS.length : 0) })), T);
    for (const q of sensors) q.contributo = q.online ? (sh[q.sensor_id] || 0) : 0;
  }
  const cobertura = sensors.filter(s => !TESTE(s)).reduce((a, s) => a + Math.PI * (s.radius_m || 0) ** 2, 0) - overlaps.reduce((a, o) => a + o.area_m2, 0);
  const aberto = abertoAgora(cal, now);
  const alertas = [];
  for (const s of sensors) {
    s.estado = s.desativado ? 'desativado' : s.online ? 'ligado' : (s.age_s != null && s.age_s < 6 * 3600 ? 'caiu' : 'por_instalar');
    if (s.estado === 'caiu') alertas.push({ nivel: aberto ? 'alto' : 'medio', sensor: s.sensor_id, texto: `${s.sensor_id} deixou de enviar há ${fmtIdade(s.age_s)}` });
    else if (s.online && s.cfg_sincronizada === false) alertas.push({ nivel: 'medio', sensor: s.sensor_id, texto: `${s.sensor_id} ainda não aplicou a calibração v${s.cfg_ver} (tem v${s.cfg_applied})` });
    if (s.duplicado && s.duplicado.detetado) alertas.push({ nivel: 'alto', sensor: s.sensor_id, texto: `${s.sensor_id}: duas placas a enviar com o mesmo ID (${s.duplicado.grupos.slice(0, 2).map(g => 'boots ' + g.boots + (g.fw ? ' fw ' + g.fw : '')).join(' e ')}); a contar só boots ${s.duplicado.escolhido} (${s.duplicado.origem === 'admin' ? 'escolha do administrador' : 'a mais recente'})` });
  }
  const pef = Object.fromEntries(sensors.map(s => [s.sensor_id, 0])); Object.assign(pef, pctInt(Object.fromEntries(onS.map(s => [s.sensor_id, s.peso])))); for (const s of sensors) s.peso_efetivo_pct = pef[s.sensor_id];
  { const onId = new Set(onS.map(s => s.sensor_id)), den = onS.reduce((a, s) => a + s.peso, 0); for (const s of sensors) { s.peso_compensado = s.peso; s.peso = onId.has(s.sensor_id) && den > 0 ? Math.round(s.peso / den * 1e6) / 1e6 : 0; } }
  { const o0 = sensors.find(s => s.lat != null && s.x_m != null); TERR_FULL = comp.full && o0 ? { ...comp.full, lon0: o0.lon - o0.x_m / (111319.49 * Math.cos(38.571191 * Math.PI / 180)), lat0: o0.lat - o0.y_m / (111132.954 - 559.822 * Math.cos(2 * 38.571191 * Math.PI / 180)) } : null; }
  const lot = Object.fromEntries(Object.entries(DENSIDADES).map(([k, d]) => [k, Math.round(RECINTO_M2 * d)]));
  if (total > 0.8 * lot.cheio) alertas.push({ nivel: 'alto', texto: `Ocupação estimada ${Math.round(total)} perto do limite de referência (${lot.cheio})` });
  for (const e of cal) { const t0 = Date.parse(e.inicio); if (e.alerta_min > 0 && t0 > now && t0 - now <= e.alerta_min * 60000) alertas.push({ nivel: 'info', texto: `Daqui a ${Math.round((t0 - now) / 60000)} min: ${e.titulo}` }); }
  const lastAny = sensors.map(s => s.last_ts).filter(Boolean).sort().pop() || null;
  const [wdU, wcU] = await Promise.all([wifiDiagUlt().catch(() => ({})), wifiCfgLer().catch(() => null)]);
  for (const s of sensors) { const d = wdU[s.sensor_id], l = s.last || {};
    s.wifi = d && (!s.last_ts || Date.parse(d.ts) >= Date.parse(s.last_ts) - 15 * 60e3) ? { motivo: d.motivo, rede: d.rede || null, ap_rssi: d.ap_rssi, mun_visivel: d.mun_visivel, mun_rssi: d.mun_rssi, mun_ch: d.mun_ch, fila: d.fila, falhas: d.falhas, fw: d.fw, at: d.ts, tentativas: d.diag && d.diag.tentativas || '', conhecidas: (d.diag && d.diag.conhecidas || []).filter(x => x && x.rssi).map(x => ({ ssid: x.ssid, rssi: x.rssi, ch: x.ch, estado: x.estado })) }
      : (l.rede || l.ap_rssi != null ? { motivo: null, rede: l.rede || null, ap_rssi: l.ap_rssi, fw: l.fw || null, at: l.ts || null } : null); }
  let v2r = null, v2err = null;
  try { V2_THR_DEV = Object.fromEntries(sensors.filter(s => s.last && s.last.thr_dbm != null && s.age_s != null && s.age_s <= 1800).map(s => [s.sensor_id, Number(s.last.thr_dbm)])); v2r = await v2Engine(cfg, cal, now); if (v2r && v2r.ok) { v2Overlay(sensors, pef, v2r); total = v2r.total_int; tmin = v2r.total_min; tmax = v2r.total_max; } } catch (e) { v2err = String(e && e.message || e).slice(0, 160); v2r = null; }
  const out = { api: VERSAO, at: new Date(now).toISOString(), aberto, people_total_est: ni(total), people_total_min: ni(tmin), people_total_max: ni(tmax), people_faixa: faixa(tmin, tmax), people_total_alvo: ni(alvo), wifi_cfg: wcU ? { ver: wcU.ver, redes: (wcU.redes || []).map(x => ({ ssid: x.ssid, tem_password: !!x.pass })), force_ssid: wcU.force_ssid || null } : null, v2: v2r ? (v2r.off ? { on: false } : { on: true, ok: !!v2r.ok, regime: v2r.regime, regime_nome: v2r.regime_nome, motivo: v2r.motivo, ativos: v2r.ativos, raios: v2r.raios, regra_falha: v2r.falha && v2r.falha.regra, k: v2r.k, div_onda: v2r.div_onda, travado: v2r.travado || null, rampa: v2r.rampa || [], conta: v2r.conta, w_alvo: v2r.w_alvo, p5: v2r.p5 != null ? Math.round(v2r.p5) : null, estados: v2r.estado }) : { on: false, erro: v2err }, formula_total: 'multiplicador × Σ (pessoas × peso) / Σ peso (sensores ligados)' + (sc.on ? (' · Smart Calibration ' + sc.nome + ' ×' + sc.mult + ' · média ' + sc.media_min + ' min') : (' · ×' + multTotal)), people_sum: ni(sum), overlap_discount: ni(ov), overlaps, soma_pesos: 1, pesos: pack.pesos, pesos_pct: pack.pct, mult_total: multTotal, meta: pubMasc(META), cobertura_linhas: comp.linhas, territorio: comp.resumo, foco: F, pesos_efetivos_pct: pef, pesos_efetivos: Object.fromEntries(sensors.map(s => [s.sensor_id, s.peso])), soma_pesos_efetivos: Math.round(sensors.reduce((a, s) => a + s.peso, 0) * 1e6) / 1e6, smart: { on: sc.on, regime: sc.id, nome: sc.nome, nome_en: sc.nome_en, mult: sc.mult, proximo: sc.proximo, proximo_nome: sc.proximo_nome, ramp_min: sc.ramp_min, media_min: sc.media_min, auto_calendario: sc.auto_calendario, regimes: sc.regimes },
    online: sensors.filter(s => s.online).length, n_sensores: sensors.length, ultimo_dado: lastAny,
    cobertura_m2: Math.round(cobertura), recinto_m2: RECINTO_M2, lotacao_referencia: lot, formula_lotacao: 'lotação de referência = área útil (m²) × densidade (pessoas/m²)',
    alertas, calib_anterior: (() => { const sn = extra(cfg.find(r => r.scope === 'all') || {}).calib_anterior; return sn ? { t: sn.t, texto: sn.texto, diff: diffSnap(sn, cfg) } : null; })(), sensors, config: cfg.map(r => pubRow(r)), raio_db: RIR, llm: (apisCache.v && apisCache.v.lista.find(x => x.ativo)?.id) || (GEMINI ? 'gemini' : OPENROUTER ? 'openrouter' : 'dados') };
  if (v2r && v2r.ok) { try {
    const cv = coberturaV2(sensors, v2r);
    out.cobertura_linhas = cv.linhas; out.cobertura_m2 = cv.cobertura_m2;
    out.territorio = { ...(out.territorio || {}), modo: cv.modo, ativos: v2r.ativos.length, areas: cv.areas, cobertura_pct: cv.cobertura_pct, cobertura_deteccao_pct: cv.cobertura_deteccao_pct, sobreposto_pct: cv.sobreposto_pct };
    if (cv.full) TERR_FULL = cv.full;
    for (const s of sensors) { s.area_m2 = cv.areas[s.sensor_id] != null ? cv.areas[s.sensor_id] : null; s.raio_efetivo_m = v2r.ativos.includes(s.sensor_id) ? (s.radius_m || null) : null; }
  } catch (e) { /* mantém o cálculo anterior */ } }
  if (full) { const [a, b] = await Promise.all([count('').catch(() => null), count('&ts=gte.' + new Date(now - 3600e3).toISOString()).catch(() => null)]); out.rows_total = a; out.rows_1h = b; }
  return out;
}
function fmtIdade(s) { if (s < 120) return s + ' s'; if (s < 7200) return Math.round(s / 60) + ' min'; if (s < 172800) return Math.round(s / 3600) + ' h'; return Math.round(s / 86400) + ' dias'; }

// ---------- escrita de calibração ----------
const NUM = { thr_dbm: [-100, -30], window_s: [10, 600], radius_m: [0.5, 60], gain: [0.01, 10], offset: [-500, 500],
  max_step_pct_per_min: [0.5, 100], ema_alpha: [0.01, 1], lat: [38.569, 38.574], lon: [-8.906, -8.899] };
// ---- instantâneo para reverter (1 nível) ----
const SNAP_EX = ['mult', 'pct', 'div', 'peso', 'sniff_s', 'z_m', 'median_n'];
function snapDe(cfg, texto) {
  const sensores = {};
  for (const r of cfg.filter(x => x.scope === 'sensor')) {
    const e = extra(r); const o = { thr_dbm: r.thr_dbm ?? null, radius_m: r.radius_m ?? null, gain: r.gain ?? null, offset: r.offset ?? null, ex: {} };
    for (const k of SNAP_EX) o.ex[k] = e[k] ?? null; sensores[r.key] = o;
  }
  const a = extra(cfg.find(x => x.scope === 'all') || {});
  return { t: new Date().toISOString(), texto, sensores, todos: { mult: a.mult ?? null, pct: a.pct ?? null } };
}
async function guardarSnap(snap, manter) {
  const cfg2 = await cfgRows(); const all = cfg2.find(r => r.scope === 'all') || { scope: 'all', key: '*' }; const e = extra(all); if (manter && e.calib_anterior) return; e.calib_anterior = snap;
  await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: new Date().toISOString() });
}
function diffSnap(snap, cfg) {
  const out = [];
  if (!snap || !snap.sensores) return out;
  const nm = { thr_dbm: 'limiar', radius_m: 'raio', gain: 'ganho', offset: 'offset', mult: 'multiplicador', peso: 'peso', sniff_s: 'escuta' };
  for (const [id, o] of Object.entries(snap.sensores)) {
    const r = cfg.find(x => x.scope === 'sensor' && x.key === id); if (!r) continue; const e = extra(r);
    for (const k of ['thr_dbm', 'radius_m', 'gain', 'offset']) if ((o[k] ?? null) !== (r[k] ?? null)) out.push({ sensor: id, campo: nm[k], de: o[k], para: r[k] ?? null });
    for (const k of ['mult', 'peso', 'sniff_s']) if ((o.ex[k] ?? null) !== (e[k] ?? null)) out.push({ sensor: id, campo: nm[k], de: o.ex[k], para: e[k] ?? null });
  }
  return out;
}
async function reverterCalib() {
  const cfg = await cfgRows(); const all = cfg.find(r => r.scope === 'all') || {}; const snap = extra(all).calib_anterior;
  if (!snap || !snap.sensores) return json(404, { ok: false, texto: 'não há calibração anterior guardada' });
  const diff = diffSnap(snap, cfg); const now = new Date().toISOString();
  for (const [id, o] of Object.entries(snap.sensores)) {
    const cur = cfg.find(r => r.scope === 'sensor' && r.key === id) || { scope: 'sensor', key: id }; const e = extra(cur);
    for (const k of SNAP_EX) { if (o.ex[k] === null || o.ex[k] === undefined) delete e[k]; else e[k] = o.ex[k]; }
    await upsert({ scope: 'sensor', key: id, thr_dbm: o.thr_dbm, radius_m: o.radius_m, gain: o.gain ?? 1, offset: o.offset ?? 0, nota: JSON.stringify(e), updated_at: now });
  }
  const cfg2 = await cfgRows(); const a2 = cfg2.find(r => r.scope === 'all') || { scope: 'all', key: '*' }; const ea = extra(a2); delete ea.calib_anterior;
  await upsert({ scope: 'all', key: '*', nota: JSON.stringify(ea), updated_at: now });
  await logHist({ tipo: 'calibracao', texto: 'calibração anterior reposta (' + diff.length + ' valores)' });
  return json(200, { ok: true, texto: 'Calibração anterior reposta ✓ (' + diff.length + ' valores)', reposto: diff });
}
const EX = { peso: [0, 1], pct: [1, 1000], mult: [0.01, 100], div: [0.01, 100], median_n: [1, 15], z_m: [0, 30], sniff_s: [5, 60] };
const ABS = ['thr_dbm', 'window_s', 'radius_m', 'max_step_pct_per_min', 'ema_alpha'];   // valores absolutos: em todos/grupo propagam aos sensores
const ABS_EX = ['median_n', 'peso', 'sniff_s'];
async function upsert(row) { return sb('festival_sensor_config?on_conflict=scope,key', { method: 'POST', body: JSON.stringify([row]), headers: { Prefer: 'resolution=merge-duplicates,return=representation' } }); }
async function sensor(req) {
  if (req.method !== 'POST') return json(405, { error: 'metodo' });
  if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'não gravado: token de administração inválido' });
  const b = await req.json().catch(() => ({}));
  if (b.meta && typeof b.meta === 'object') {
    const cfgM = await cfgRows(); const base = lerMeta(cfgM); const m = validarMeta(b.meta, base);
    const all = cfgM.find(r => r.scope === 'all') || { scope: 'all', key: '*' }; const e = extra(all); e.meta = m;
    await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: new Date().toISOString() });
    await logHist({ tipo: 'meta', texto: 'metaheurísticas: ' + Object.keys(b.meta).join(', ') });
    return json(200, { ok: true, texto: 'Metaheurísticas gravadas ✓', meta: m });
  }
  if (b.v2 && typeof b.v2 === 'object') return await v2Gravar(b.v2);
  if (b.wifi && typeof b.wifi === 'object') return await wifiCfgGravar(b.wifi);
  if (b.reverter === true) return await reverterCalib();
  if (b.proposta && typeof b.proposta === 'object') return await aplicarProposta(req, b);
  if (b.estado_sensor && typeof b.estado_sensor === 'object') {
    const id = String(b.estado_sensor.sensor_id || ''); if (!SID.test(id) || typeof b.estado_sensor.ativo !== 'boolean') return json(400, { ok: false, texto: 'não gravado: sensor ou estado inválido' });
    const cfgE = await cfgRows(); const cur = cfgE.find(r => r.scope === 'sensor' && r.key === id) || { scope: 'sensor', key: id }; const e = extra(cur); if (b.estado_sensor.ativo) delete e.ativo; else e.ativo = false;
    await upsert({ scope: 'sensor', key: id, nota: JSON.stringify(e), updated_at: new Date().toISOString() });
    await logHist({ tipo: 'estado', texto: id.slice(-2) + (b.estado_sensor.ativo ? ' reativado' : ' desativado') + ' pelo administrador' });
    return json(200, { ok: true, texto: 'Estado do sensor ' + id.slice(-2) + ' gravado ✓' });
  }
  if (b.escolher_fonte && typeof b.escolher_fonte === 'object') {
    const id = String(b.escolher_fonte.sensor_id || ''), bt = Number(b.escolher_fonte.boots);
    if (!SID.test(id) || !Number.isFinite(bt)) return json(400, { ok: false, texto: 'não gravado: sensor ou arranque inválido' });
    const cfgF = await cfgRows(); const cur = cfgF.find(r => r.scope === 'sensor' && r.key === id) || { scope: 'sensor', key: id }; const e = extra(cur); e.fonte_boots = bt;
    await upsert({ scope: 'sensor', key: id, nota: JSON.stringify(e), updated_at: new Date().toISOString() });
    await logHist({ tipo: 'fonte', texto: id + ': a contar só o arranque ' + bt });
    return json(200, { ok: true, texto: 'Fonte escolhida ✓ (' + id + ' · arranque ' + bt + ')' });
  }
  if (b.pesos && typeof b.pesos === 'object') {
    const cfgP = await cfgRows();
    const snapP = snapDe(cfgP, 'antes de mudar os pesos');
    const nowP = new Date().toISOString();
    const savedP = [];
    const mergeP = (row, add) => { const e = extra(row); for (const [k, v] of Object.entries(add)) { if (v === null) delete e[k]; else e[k] = v; } return JSON.stringify(e); };
    const ids = idsDe(cfgP);
    const n = normPesos(b.pesos, ids);
    for (const id of ids) {
      const cur = cfgP.find(r => r.scope === 'sensor' && r.key === id) || { scope: 'sensor', key: id };
      savedP.push(...((await upsert({ scope: 'sensor', key: id, nota: mergeP(cur, { peso: n[id] }), updated_at: nowP })) || []));
    }
    await guardarSnap(snapP);
    await logHist({ tipo: 'pesos', texto: 'pesos: ' + ids.map(i => i.slice(-2) + ' ' + Math.round(n[i] * 100) + ' %').join(', ') });
    return json(200, { ok: true, texto: 'Pesos gravados ✓ (' + ids.length + ') · soma 100 %', gravadas: savedP.length, pesos: n, pesos_pct: pctPesos(n, ids) });
  }
  const scope = b.scope;
  let keys = Array.isArray(b.keys) ? b.keys.map(String) : [String(b.key || '')];
  if (!['all', 'group', 'sensor'].includes(scope)) return json(400, { error: 'scope' });
  if (scope === 'all') keys = ['*'];
  if (scope === 'group' && !keys.every(k => GROUPS.test(k))) return json(400, { error: 'grupo' });
  if (scope === 'sensor' && (!keys.length || !keys.every(k => SID.test(k)))) return json(400, { error: 'id (PAL26-NN)' });
  if (b.radius_m != null && b.radius_m !== '' && (b.thr_dbm == null || b.thr_dbm === '') && b.ligar_raio_db !== false) b.thr_dbm = raio2db(Number(b.radius_m));
  const base = {};
  for (const [k, [lo, hi]] of Object.entries(NUM)) if (b[k] !== undefined && b[k] !== null && b[k] !== '') {
    const v = Number(b[k]); if (!Number.isFinite(v) || v < lo || v > hi) return json(400, { error: k, texto: `não gravado: ${k} fora dos limites ${lo}…${hi}` }); base[k] = v;
  }
  if ((base.lat != null || base.lon != null) && scope !== 'sensor') return json(400, { error: 'coordenadas só por sensor' });
  const exNew = {};
  for (const [k, [lo, hi]] of Object.entries(EX)) if (b[k] !== undefined && b[k] !== null && b[k] !== '') {
    const v = Number(b[k]); if (!Number.isFinite(v) || v < lo || v > hi) return json(400, { error: k, texto: `não gravado: ${k} fora dos limites ${lo}…${hi}` }); exNew[k] = v;
  }
  for (const [k, n] of [['perfil', 24], ['perfil_semana', 7]]) if (b[k] !== undefined) {
    if (b[k] === null) exNew[k] = null;
    else { const p = Array.isArray(b[k]) ? b[k].map(Number) : []; if (p.length !== n || p.some(v => !Number.isFinite(v) || v <= 0 || v > 5)) return json(400, { error: k, texto: `não gravado: ${k} precisa de ${n} fatores entre 0 e 5` }); exNew[k] = p; }
  }
  if (b.zona !== undefined) exNew.zona = String(b.zona).slice(0, 120);
  let smartSave = null;
  if (b.smart !== undefined) { const st = validarSmart(b.smart); if (st.error) return json(400, { error: 'smart', texto: st.error }); smartSave = st.value; }

  if (scope === 'sensor' && b.grupo !== undefined && !GROUPS.test(String(b.grupo))) return json(400, { error: 'grupo' });
  const cfg = await cfgRows();
  const snapS = snapDe(cfg, 'antes de gravar a calibração');
  const now = new Date().toISOString();
  const saved = [];
  const merge = (row, add, drop = []) => { const e = extra(row); for (const [k, v] of Object.entries(add)) { if (v === null) delete e[k]; else e[k] = v; } for (const k of drop) delete e[k]; return JSON.stringify(e); };

  let multTotalSave = undefined;
  // «multiplicador do total» retirado: cada sensor tem um único multiplicador (mult_total é ignorado)
  for (const key of keys) {
    const cur = cfg.find(r => r.scope === scope && r.key === key);
    const row = { scope, key, ...base, updated_at: now };
    if (scope === 'group') row.grupo = key;
    if (scope === 'sensor' && b.grupo !== undefined) row.grupo = String(b.grupo);
    if (base.lat != null || base.lon != null) { const lat = base.lat ?? cur?.lat, lon = base.lon ?? cur?.lon; const [x, y] = ll2xy(lat, lon); row.x_local_m = x; row.y_local_m = y; }
    const exK = { ...exNew };
    if (exK.div !== undefined || exK.pct !== undefined || b.mult_efetivo !== undefined) {   // um único multiplicador: dividir e % dobram-se em mult
      const curE = extra(cur || {}); const ea0 = extra(cfg.find(r => r.scope === 'all') || {}), eg0 = extra(cfg.find(r => r.scope === 'group' && r.key === (cur && cur.grupo)) || {});
      let m;
      if (b.mult_efetivo !== undefined && scope === 'sensor') { const v = Number(b.mult_efetivo); if (!Number.isFinite(v) || v < 0.05 || v > 20) return json(400, { error: 'mult', texto: 'não gravado: multiplicador fora de 0,05…20' }); m = v / (Number(ea0.mult ?? 1) * Number(eg0.mult ?? 1)); }
      else m = Number(exK.mult ?? curE.mult ?? 1) * Number(exK.pct ?? curE.pct ?? 100) / 100 / Number(exK.div ?? curE.div ?? 1);
      exK.mult = Math.round(m * 10000) / 10000; exK.pct = 100; exK.div = 1;
    }
    if (Object.keys(exK).length) row.nota = merge(cur, exK);
    saved.push(...((await upsert(row)) || []));
    // propagação dos valores absolutos (todos → todos os sensores; grupo → sensores do grupo)
    if (scope !== 'sensor') {
      const members = cfg.filter(r => r.scope === 'sensor' && (scope === 'all' || r.grupo === key));
      const absCols = Object.fromEntries(ABS.filter(k => base[k] !== undefined).map(k => [k, base[k]]));
      const absEx = Object.fromEntries(ABS_EX.filter(k => exNew[k] !== undefined).map(k => [k, exNew[k]]));
      for (const m of members) if (Object.keys(absCols).length || Object.keys(absEx).length) {
        const mr = { scope: 'sensor', key: m.key, ...absCols, updated_at: now };
        if (Object.keys(absEx).length) mr.nota = merge(m, absEx);
        saved.push(...((await upsert(mr)) || []));
      }
      if (scope === 'group' || scope === 'all') {   // todos/grupo também tocam no updated_at dos sensores → cfg_ver muda e os nós aplicam
        for (const m of members) if (!Object.keys(absCols).length && !Object.keys(absEx).length && !smartSave) saved.push(...((await upsert({ scope: 'sensor', key: m.key, updated_at: now })) || []));
      }
    }
  }
  if (smartSave || multTotalSave !== undefined) {
    const all = cfg.find(r => r.scope === 'all') || { scope: 'all', key: '*' };
    const add = {};
    if (smartSave) add.smart = smartSave;
    if (multTotalSave !== undefined) add.mult_total = multTotalSave;
    saved.push(...((await upsert({ scope: 'all', key: '*', nota: merge(all, add), updated_at: now })) || []));
  }
  if (Object.keys(base).length || Object.keys(exNew).length || b.mult_efetivo !== undefined) await guardarSnap(snapS, b.manter_anterior === true);
  await logHist({ tipo: 'calibracao', escopo: scope, chaves: keys, campos: [...Object.keys(base), ...Object.keys(exNew), ...(smartSave ? ['smart'] : []), ...(multTotalSave !== undefined ? ['mult_total'] : [])] });
  return json(200, { ok: true, texto: 'gravado ' + saved.length, gravadas: saved.length, saved, efeito: 'imediato em /live; os nós aplicam no próximo ciclo (≈10–20 s) via /config' });
}

// ---------- destilação ----------
async function distil(req) {
  const u = new URL(req.url);
  const gran = ['minute', 'hour', 'day'].includes(u.searchParams.get('gran')) ? u.searchParams.get('gran') : 'hour';
  const h = Math.min(24 * 40, Math.max(1, Number(u.searchParams.get('h')) || (gran === 'day' ? 24 * 30 : gran === 'hour' ? 72 : 3)));
  const ate = u.searchParams.get('ate') ? new Date(u.searchParams.get('ate')) : new Date();
  const desde = u.searchParams.get('desde') ? new Date(u.searchParams.get('desde')) : new Date(ate.getTime() - h * 3600e3);
  return json(200, await distilData(gran, desde, ate));
}
async function destilarTodos(desde, ate, gran) {
  const out = []; for (let off = 0; off < 200000; off += 1000) {
    const pg = await sb('rpc/festival_destilar?limit=1000&offset=' + off, { method: 'POST', body: JSON.stringify({ desde: desde.toISOString(), ate: ate.toISOString(), gran }) }) || [];
    out.push(...pg); if (pg.length < 1000) break;
  } return out;
}
async function distilData(gran, desde, ate) {
  const [cfg, rows, cal] = await Promise.all([cfgRows(), destilarTodos(desde, ate, gran), calRows()]);
  const smCache = {}; const packD = pesosDoCfg(cfg);
  const out = (rows || []).map(r => {
    const when = new Date(r.t), day = diaLx(when);
    const sm0 = smCache[day] = smCache[day] || lerSmart(cfg, cal, when);
    const sc = smartAt(sm0, when), c = resolveConfig(cfg, r.sensor_id, when);
    const p = Math.max(0, r.disp * c.fator + c.offset);
    const packH = pesosDoCfg(cfg); const multT = lerMultTotal(cfg);
    const temOv = sc.on && sc.pesos && Object.keys(sc.pesos).length;
    const base = temOv && sc.pesos[r.sensor_id] != null ? Number(sc.pesos[r.sensor_id]) : (packH.pesos[r.sensor_id] ?? c.peso);
    const peso = Math.max(0, Number(base) || 0);
    const pInt = ni(p); const mult = sc.on ? sc.mult : multT;
    return { sensor_id: r.sensor_id, grupo: c.grupo, t: r.t, n_leituras: r.n, wifi: r1(r.wifi), ble: r1(r.ble), dispositivos: r1(r.disp), disp_max: r.disp_max,
      pessoas: pInt, peso, mult, contributo: 0, regime: sc.on ? sc.id : null, pessoas_gravadas: r.pessoas_gravadas == null ? null : ni(r.pessoas_gravadas), fator: Math.round(c.fator * 10000) / 10000 }; });
  const porT = {};
  for (const r of out) { (porT[r.t] = porT[r.t] || { t: r.t, parts: [], regime: r.regime }).parts.push(r); }
  lerMeta(cfg);
  const todos = idsDe(cfg);
  for (const a of Object.values(porT)) {
    const present = new Set(a.parts.map(p => p.sensor_id));
    const list = todos.map(id => { const c = resolveConfig(cfg, id, new Date(a.t)); const pp = a.parts.find(p => p.sensor_id === id); return { id, w: pp ? pp.peso : (packD.pesos[id] ?? 0), online: present.has(id), ramp: 1, x: c.x_m, y: c.y_m, grupo: c.grupo, zona: c.zona }; });
    const cp = coberturaComp(list, META.cobertura);
    for (const p of a.parts) p.peso = p.peso + (cp.add[p.sensor_id] || 0);
  }
  let invN = 0, invBad = 0, invMax = 0;
  const total = Object.values(porT).sort((a, b) => String(a.t).localeCompare(String(b.t))).map(a => {
    const tot = totalDe(a.parts, a.parts[0]?.mult ?? 1);
    const den = a.parts.reduce((x, p) => x + p.peso, 0);
    { const sw = a.parts.reduce((x, p) => x + (den > 0 ? p.peso / den : 0), 0), dev = den > 0 ? Math.abs(sw - 1) : 1; invN++; invMax = Math.max(invMax, dev); if (dev > 0.001 || a.parts.some(p => !(p.peso >= 0))) invBad++; for (const p of a.parts) p.peso_norm = den > 0 ? Math.round(p.peso / den * 1e6) / 1e6 : 0; }
    const sh = partilhar(a.parts.map(p => ({ id: p.sensor_id, exact: den > 0 ? (a.parts[0]?.mult ?? 1) * p.pessoas * p.peso / den : 0 })), tot);
    for (const p of a.parts) p.contributo = sh[p.sensor_id] || 0;
    const ps = ni(a.parts.reduce((x, p) => x + p.pessoas, 0));
    return { t: a.t, pessoas: ni(tot), pessoas_sem_peso: ps, pessoas_min: ni(tot), pessoas_max: ni(tot), sensores: a.parts.length, regime: a.regime, faixa: faixa(tot, tot) };
  });
  return { gran, desde: desde.toISOString(), ate: ate.toISOString(), linhas: out, total, invariante: { intervalos: invN, violacoes: invBad, max_desvio: Math.round(invMax * 1e9) / 1e9 },
    nota: 'total = multiplicador × Σ (pessoas × peso) / Σ peso dos sensores com leitura nesse intervalo; números inteiros; só intervalos com leituras reais' };
}

// ---------- comunicação 24 h por sensor (a partir da destilação ao minuto) ----------
async function comms() {
  const ate = new Date(), desde = new Date(ate.getTime() - 24 * 3600e3);
  const [live, rows] = await Promise.all([liveData(false), destilarTodos(desde, ate, 'minute')]);
  const by = {}; for (const r of rows || []) (by[r.sensor_id] = by[r.sensor_id] || []).push(Math.floor(Date.parse(r.t) / 60000));
  const m0 = Math.floor(desde.getTime() / 60000), m1 = Math.floor(ate.getTime() / 60000), NB = 96, BW = (m1 - m0) / NB;
  const sensores = live.sensors.map(s => {
    const mins = new Set(by[s.sensor_id] || []); const arr = [...mins].sort((a, b) => a - b);
    const barras = Array.from({ length: NB }, (_, i) => { let n = 0, tot = 0; for (let m = Math.floor(m0 + i * BW); m < Math.floor(m0 + (i + 1) * BW); m++) { tot++; if (mins.has(m)) n++; } return tot ? Math.round(n / tot * 100) / 100 : 0; });
    const falhas = []; for (let i = 1; i < arr.length; i++) if (arr[i] - arr[i - 1] > 2) falhas.push({ de: new Date((arr[i - 1] + 1) * 60000).toISOString(), ate: new Date(arr[i] * 60000).toISOString(), min: arr[i] - arr[i - 1] - 1 });
    let desdeM = null; if (s.online && arr.length) { let i = arr.length - 1; while (i > 0 && arr[i] - arr[i - 1] <= 2) i--; desdeM = arr[i]; }
    return { sensor_id: s.sensor_id, zona: s.zona, grupo: s.grupo, estado: s.estado, online: s.online, ultimo_contacto: s.last_ts, idade_s: s.age_s,
      rede: s.last?.rede || null, sinal_dbm: s.last?.ap_rssi ?? null, fw: s.last?.fw || null, a_enviar_desde: desdeM ? new Date(desdeM * 60000).toISOString() : null,
      minutos_com_dados_24h: arr.length, cobertura_24h: Math.round(arr.length / (m1 - m0) * 1000) / 10, falhas_24h: falhas.slice(-12), barras };
  });
  return { desde: desde.toISOString(), ate: ate.toISOString(), barras_min: Math.round(BW), sensores };
}

// ---------- FXYZT ----------
async function fxyzt(req) {
  const u = new URL(req.url); const cam = u.searchParams.get('camada'); const pts = u.searchParams.get('pontos') !== '0';
  const sel = 'id,camada,nome,tipo,versao,proveniencia,fonte,lat,lon,x_m,y_m,z_m,dx_m,dy_m,dz_m,rot_deg,rgbp,n_pontos,modelo,notas,updated_at' + (pts ? ',pontos' : '');
  const rows = await sb('festival_fxyzt_entidades?select=' + sel + (cam ? '&camada=eq.' + encodeURIComponent(cam) : '') + '&order=camada,id');
  return json(200, { origem: ORIGEM, unidades: { xyz: 'm (centroide); pontos em cm relativos ao centroide', t: 'ISO 8601' }, entidades: rows || [] });
}
// t607u: leitura do calendario com limite de 4 s; se a base nao responder, usa a copia da configuracao (cache/instantaneo) - a Agenda publica nunca fica presa
async function calRowsRapido607() {
  const r = await Promise.race([calRows(), new Promise(res => setTimeout(() => res(null), 4000))]);
  if (r && r.length) return r;
  try { const b = await cfgBundlePronto590(); if (b && b.cal && b.cal.length) return b.cal; } catch { /* segue */ }
  return r || [];
}
async function calendario(req) {
  if (req.method === 'GET') { const ev = await calRowsRapido607(); if (await tokOk(req.headers.get('x-admin-token'), 'admin')) return json(200, { eventos: ev });
    return json(200, { eventos: ev.filter(e => e.tipo !== 'expectativa').map(e => ({ id: e.id, inicio: e.inicio, fim: e.fim, titulo: String(e.titulo || '').replace(/\[CONFIRMAR\]/g, '').trim(), local: e.local ? String(e.local).replace(/\[CONFIRMAR\]/g, '').trim() : null, tipo: e.tipo })) }); }
  if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'não gravado' });
  const b = await req.json().catch(() => ({}));
  const row = {}; for (const k of ['inicio', 'fim', 'titulo', 'local', 'tipo', 'fonte', 'estado', 'alerta_min']) if (b[k] !== undefined) row[k] = b[k];
  row.updated_at = new Date().toISOString();
  if (b.id) { const r = await sb('festival_calendario?id=eq.' + Number(b.id), { method: 'PATCH', body: JSON.stringify(row), headers: { Prefer: 'return=representation' } }); return json(200, { ok: true, texto: 'gravado', evento: r && r[0] }); }
  if (!row.inicio || !row.fim || !row.titulo) return json(400, { error: 'inicio, fim e titulo' });
  const r = await sb('festival_calendario', { method: 'POST', body: JSON.stringify([row]), headers: { Prefer: 'return=representation' } });
  return json(200, { ok: true, texto: 'gravado', evento: r && r[0] });
}

// ---------- Planta Bot (local; Gemini só se existir chave) ----------
const hits = new Map();
function lang(q) { return /\b(how|many|people|show|where|what|status)\b/i.test(q) && !/[ãõçáéíóúâêô]|\b(quantas|pessoas|mostra|onde|está|estão|calibra)\b/i.test(q) ? 'en' : 'pt'; }
function answer(q, live) {
  const L = lang(q), t = q.toLowerCase(), S = live.sensors || [], on = S.filter(s => s.online), acts = [];
  const num = (t.match(/\b0?([1-9])\b/) || [])[1];
  const groups = [...new Set(S.map(s => s.grupo).filter(Boolean))];
  const g = groups.find(x => t.includes(x) || (x === 'presepio' && t.includes('presépio')) || (x === 'arvore' && t.includes('árvore')));
  const s = num ? S.find(x => x.sensor_id === 'PAL26-0' + num) : null;
  const age = x => x.age_s == null ? (L === 'en' ? 'never' : 'nunca') : (L === 'en' ? fmtIdade(x.age_s) + ' ago' : 'há ' + fmtIdade(x.age_s));
  if (/calibr|raio|db\b|dbm/.test(t)) { const scope = s ? 'sensor:' + s.sensor_id : g ? 'group:' + g : 'all:*'; acts.push({ type: 'open_calib', scope });
    const k = scope.split(':')[1]; return { text: L === 'en' ? `Opening calibration for ${k === '*' ? 'all sensors' : k}.` : `Abro a calibração de ${k === '*' ? 'todos os sensores' : k}.`, actions: acts }; }
  if (/alert|aviso|problema|falha/.test(t)) return { text: live.alertas.length ? live.alertas.slice(0, 4).map(a => '• ' + a.texto).join('\n') : (L === 'en' ? 'No alerts.' : 'Sem alertas.'), actions: acts };
  if (/lota|capacidade|cabem|quantas pessoas deve/.test(t)) { const l = live.lotacao_referencia; return { text: `Recinto ≈ ${live.recinto_m2} m². Referência: ${l.confortavel} (0,5/m²), ${l.movimentado} (1/m²), ${l.cheio} (2/m²). A lotação licenciada não está registada.`, actions: acts }; }
  if (s) { acts.push({ type: 'show_sensor', id: s.sensor_id });
    return { text: `${s.sensor_id} (${s.zona || s.grupo}): ${s.online ? '~' + Math.round(s.pessoas) + ' pessoas' : 'sem ligação'}, Wi-Fi ${s.last?.wifi ?? '–'}, BT ${s.last?.ble ?? '–'}, raio ${s.radius_m} m / ${s.thr_dbm} dBm, último dado ${age(s)}.`, actions: acts }; }
  if (g) { acts.push({ type: 'highlight_group', grupo: g }); const gs = S.filter(x => x.grupo === g); const tot = gs.reduce((a, x) => a + x.pessoas, 0);
    return { text: `${g}: ~${Math.round(tot)} pessoas, ${gs.filter(x => x.online).length}/${gs.length} sensores ligados.`, actions: acts }; }
  if (/(ligad|online|funciona|estado|status|working|offline)/.test(t)) { const off = S.filter(x => !x.online).map(x => x.sensor_id.slice(-2));
    return { text: `${on.length}/${S.length} sensores ligados.${off.length ? ' Sem sinal: ' + off.join(', ') + '.' : ''}${live.ultimo_dado ? ' Último dado: ' + new Date(live.ultimo_dado).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' }) + ' (Lisboa).' : ''}`, actions: acts }; }
  const busiest = on.slice().sort((a, b) => b.pessoas - a.pessoas)[0]; if (busiest) acts.push({ type: 'show_sensor', id: busiest.sensor_id });
  return { text: L === 'en' ? `About ${live.people_faixa || live.people_total_est} people in the covered areas, ${on.length}/${S.length} sensors online.` : `Agora estão ${live.people_faixa && live.people_faixa !== String(live.people_total_est) ? live.people_faixa : 'cerca de ' + live.people_total_est} pessoas nas zonas cobertas, com ${on.length}/${S.length} sensores ligados.${busiest ? ` Mais movimento: ${busiest.zona || busiest.grupo} (${ni(busiest.pessoas)}).` : ''}${live.smart?.on ? ' Regime: ' + live.smart.nome + '.' : ''}`, actions: acts };
}
const OPENROUTER = Deno.env.get('OPENROUTER_API_KEY') || '';
const LLM_MAX_DIA = 300; const llmUso = { dia: '', n: 0 };
const hojeLx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date());
const hhLx = t => new Date(t).toLocaleTimeString('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' });
const ddLx = t => new Date(t).toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit' });
async function contexto(live) {
  const relCtx = { r: null, c: null };
  try { const r = await relatorio(false); relCtx.r = { resumo: r.narrativa, geral: r.geral, dias: r.dias.map(d => ({ ...d, zonas_dia: undefined, blocos: (d.blocos || []).map(b => ({ bloco: b.id, total: b.total, pico: b.pico, estado: b.estado, areas: b.zonas ? b.zonas.filter(z => z.media != null).map(z => z.zona + ' ' + z.media) : undefined })) })), zonas: r.zonas.map(z => ({ zona: z.zona, id: z.id, media: z.media, pico: z.pico, estado: z.estado })), espetaculos: r.espetaculos.filter(x => x.pessoas_media != null).slice(-8), minutos: r.minutos }; } catch { /* sem relatório */ }
  try { const c = await checks('http://x/checks'); relCtx.c = { veredicto: c.veredicto, resumo: c.resumo, problemas: c.verificacoes.filter(v => v.estado !== 'ok').map(v => v.nome + ': ' + v.texto), recomendacoes: c.recomendacoes.map(x => x.texto) }; } catch { /* sem verificações */ }
  const ate = new Date(); const d0 = new Date(hojeLx() + 'T00:00:00Z'); // Lisboa = UTC+0 em dezembro
  const [hora, dia, cal] = await Promise.all([distilData('hour', d0, ate).catch(() => null), distilData('day', new Date(ate.getTime() - 30 * 864e5), ate).catch(() => null), calRows()]);
  const now = Date.now(); let alr = null; try { alr = await alertasLer(); } catch { /* sem alertas */ }
  return { territorio: live.territorio, pesos_ativos_pct: live.pesos_efetivos_pct, foco_evento: live.foco, alertas_sensores: alr ? { ativos: alr.ativos, recentes: alr.log.slice(0, 8), fila_pendente: alr.fila.filter(f => f.estado === 'pendente').length } : null, agora_lisboa: new Date().toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' }), pessoas_agora: live.people_total_est, formula: live.formula_total,
    sensores: live.sensors.map(s => ({ id: s.sensor_id, zona: s.zona || s.grupo, estado: s.estado, pessoas: ni(s.pessoas), peso: s.peso, contributo: ni(s.contributo), raio_m: s.radius_m, dbm: s.thr_dbm, ultimo_dado: s.last_ts })),
    alertas: live.alertas.map(a => a.texto), pessoas_faixa: live.people_faixa, regime: live.smart && live.smart.on ? live.smart.nome : null,
    pessoas_por_hora_hoje: (hora?.total || []).map(x => ({ hora: hhLx(x.t), pessoas: ni(x.pessoas), faixa: x.faixa, sensores: x.sensores })),
    pessoas_por_dia: (dia?.total || []).map(x => ({ dia: ddLx(x.t), pessoas: ni(x.pessoas), faixa: x.faixa, sensores: x.sensores })),
    programa: cal.filter(e => Date.parse(e.fim) > now).slice(0, 12).map(e => ({ inicio: e.inicio, fim: e.fim, titulo: e.titulo, tipo: e.tipo, estado: e.estado })),
    recinto_m2: live.recinto_m2, lotacao_referencia: live.lotacao_referencia, relatorio: relCtx.r, verificacoes: relCtx.c };
}
const PROMPT = 'Blocos do dia (08–10, 10–12, 12–15, 15–17, 17–19, 19–21, 21–24, 0–4, 4–8; as madrugadas pertencem ao dia festivo anterior): usa relatorio.dias[].blocos e diz sempre o TOTAL do bloco e o valor por área. ' + 'És o assistente da Planta Smart Homes no Viva o Natal Palmela 2026, no Largo de São João. Português de Portugal, tom de colega que olha para o recinto. REGRAS DE FORMA: responde em 1 ou 2 frases curtas (máximo 35 palavras), sem listas, sem markdown, sem explicar o método. Começa pelo número (inteiro, arredondado) e acrescenta UM insight útil (onde estão, subiu/desceu/manteve-se face à hora anterior, ou o que fazer). Só passas de 35 palavras (máx. 70) se a pessoa pedir detalhe. REGRAS DE DADOS: só usas os dados reais que te dão; para o passado usa «relatorio» e para o estado dos sensores «verificacoes»; usa «conversa» como contexto; se não houver dados, di-lo numa frase e nunca inventes; se houver incerteza, «entre X e Y». Horas de Lisboa. Dados: ';
const modelCache = { t: 0, gemini: [], openrouter: [] };
function classeErro(status) {
  if (status === 401 || status === 403) return 'chave recusada pelo fornecedor';
  if (status === 404) return 'modelo não encontrado (404)';
  if (status === 429) return 'limite de pedidos (429)';
  if (status === 400) return 'pedido recusado (400)';
  if (status >= 500) return 'fornecedor indisponível (' + status + ')';
  return 'fornecedor recusou (' + status + ')';
}
function scoreGemini(id) {
  const n = id.toLowerCase();
  if (/pro|ultra|tts|embed|image|computer|robot|vision/.test(n) && !/flash/.test(n)) return 800;
  let s = 40;
  if (/flash-?lite|lite/.test(n)) s = 0;
  else if (/flash/.test(n)) s = 10;
  else s = 60;
  if (/exp|preview|thinking/.test(n)) s += 8;
  return s;
}
function scoreOR(id) {
  const n = id.toLowerCase();
  let s = 50;
  if (/google\/gemini.*flash-?lite.*:free/.test(n)) s = 0;
  else if (/google\/gemini.*flash.*:free/.test(n)) s = 2;
  else if (/meta-llama\/.*:free/.test(n)) s = 5;
  else if (/:free$/.test(n) && /flash-?lite|gemma|mistral|qwen/.test(n)) s = 8;
  else if (/:free$/.test(n)) s = 18;
  else if (/google\/gemini.*flash-?lite/.test(n) || /haiku|mini/.test(n)) s = 24;
  else s = 36;
  if (/preview|exp|thinking|ernie|baidu/.test(n)) s += 20;
  return s;
}
async function modelosGemini(chave, force) {
  if (!force && modelCache.gemini.length && Date.now() - modelCache.tGem < 3600e3) return modelCache.gemini;
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': chave }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(classeErro(r.status));
  const j = await r.json();
  const ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name || '').replace(/^models\//, ''));
  const ranked = ids.filter(id => /flash/i.test(id)).sort((a, b) => scoreGemini(a) - scoreGemini(b));
  modelCache.gemini = (ranked.length ? ranked : ids).slice(0, 8);
  modelCache.tGem = Date.now();
  return modelCache.gemini;
}
async function modelosOR(chave, force) {
  if (!force && modelCache.openrouter.length && Date.now() - modelCache.tOr < 3600e3) return modelCache.openrouter;
  const r = await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: 'Bearer ' + chave }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(classeErro(r.status));
  const arr = (await r.json()).data || [];
  const preco = m => Number(m.pricing?.prompt ?? 1);
  const free = arr.filter(m => /:free$/i.test(m.id) || preco(m) === 0).sort((a, b) => scoreOR(a.id) - scoreOR(b.id));
  const pago = arr.filter(m => !/:free$/i.test(m.id) && preco(m) > 0 && /flash-?lite|flash|lite|mini|haiku|gemma/i.test(m.id)).sort((a, b) => preco(a) - preco(b) || scoreOR(a.id) - scoreOR(b.id));
  modelCache.openrouter = [...free.slice(0, 6).map(m => m.id), ...pago.slice(0, 2).map(m => m.id)];
  modelCache.tOr = Date.now();
  return modelCache.openrouter;
}
async function gemini(q, ctx, chave) {
  let modelos = await modelosGemini(chave, false), refreshed = false, ult = 'gemini sem resposta';
  for (let i = 0; i < modelos.length; i++) {
    const id = modelos[i];
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(id) + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROMPT + JSON.stringify(ctx) + '\nPergunta: ' + q }] }], generationConfig: { maxOutputTokens: 200, temperature: 0.25 } }) });
    if (r.status === 404 && !refreshed) { refreshed = true; modelos = await modelosGemini(chave, true); i = -1; continue; }
    if (!r.ok) { ult = classeErro(r.status); continue; }
    const j = await r.json(); const t = j.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (t) return { t, model: id };
  }
  throw new Error(ult);
}
async function openrouter(q, ctx, chave) {
  let modelos = await modelosOR(chave, false), refreshed = false, ult = 'openrouter sem resposta';
  for (let i = 0; i < modelos.length; i++) {
    const model = modelos[i];
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + chave, 'HTTP-Referer': 'https://iamgoncalo.github.io/planta-palmela/', 'X-Title': 'Planta Palmela' },
      body: JSON.stringify({ model, max_tokens: 200, temperature: 0.25, messages: [{ role: 'system', content: PROMPT + JSON.stringify(ctx) }, { role: 'user', content: q }] }) });
    if (r.status === 404 && !refreshed) { refreshed = true; modelos = await modelosOR(chave, true); i = -1; continue; }
    if (!r.ok) { ult = classeErro(r.status); continue; }
    const j = await r.json(); const t = j.choices?.[0]?.message?.content || '';
    if (t) return { t, model };
  }
  throw new Error(ult);
}
function localExtra(q, ctx) {
  const t = q.toLowerCase(); const en = /\b(how|people|hour|day|today|peak|next|what)\b/.test(t) && !/[ãõçáéíóú]|pessoas|hora|dia/.test(t);
  const on = (ctx.sensores || []).filter(s => s.estado === 'ligado');
  const onde = () => { const a = on.filter(s => s.pessoas > 0).sort((x, y) => y.contributo - x.contributo); if (!a.length) return en ? 'no sensor is sending right now' : 'nenhum sensor está a enviar neste momento'; return a.map(s => (en ? `${ni(s.contributo)} at ${s.zona || s.id}` : `${ni(s.contributo)} no ${s.zona || s.id}`)).join(', '); };
  const tend = () => { const h = ctx.pessoas_por_hora_hoje || []; if (h.length < 2) return ''; const a = h[h.length - 2], b = h[h.length - 1], d = ni(b.pessoas) - ni(a.pessoas);
    if (en) return d > 2 ? `Compared with ${a.hora}, it rose from ${ni(a.pessoas)} to ${ni(b.pessoas)}.` : d < -2 ? `Compared with ${a.hora}, it fell from ${ni(a.pessoas)} to ${ni(b.pessoas)}.` : `Compared with ${a.hora}, it stayed around ${ni(b.pessoas)}.`;
    return d > 2 ? `Em relação à hora anterior (${a.hora}), o movimento subiu de ${ni(a.pessoas)} para ${ni(b.pessoas)}.` : d < -2 ? `Em relação à hora anterior (${a.hora}), o movimento desceu de ${ni(a.pessoas)} para ${ni(b.pessoas)}.` : `Em relação à hora anterior (${a.hora}), o movimento manteve-se, em torno de ${ni(b.pessoas)}.`; };
  if (/por hora|cada hora|\bhoras?\b|hour/.test(t) && !/(às|as|at|pelas)\s*\d/.test(t)) {
    const h = ctx.pessoas_por_hora_hoje || []; if (!h.length) return en ? 'There are no readings for today yet.' : 'Ainda não há leituras para hoje, por isso não consigo dizer as pessoas por hora.';
    const pk = h.reduce((a, x) => x.pessoas > a.pessoas ? x : a, h[0]);
    const linhas = h.map(x => `${x.hora} · ${x.faixa || ni(x.pessoas)} ${en ? 'people' : 'pessoas'}`).join('\n');
    return (en ? `Today, in Largo de São João (Lisbon time):\n${linhas}\nThe peak was at ${pk.hora}, with ${pk.faixa || ni(pk.pessoas)} people. ${tend()} Right now: ${ctx.pessoas_faixa || ctx.pessoas_agora}, ${onde()}.`
      : `Hoje, no Largo de São João (hora de Lisboa):\n${linhas}\nO pico foi às ${pk.hora}, com ${pk.faixa || ni(pk.pessoas)} pessoas. ${tend()} Agora estão ${ctx.pessoas_faixa || ctx.pessoas_agora} pessoas, ${onde()}.`); }
  if (/por dia|cada dia|\bdias?\b|ontem|semana|day/.test(t)) {
    const d = ctx.pessoas_por_dia || []; if (!d.length) return en ? 'There is no daily data yet.' : 'Ainda não há dados por dia.';
    return (en ? 'People per day, from real readings:\n' : 'Pessoas por dia, a partir das leituras reais:\n') + d.map(x => `${x.dia} · ${x.faixa || ni(x.pessoas)}`).join('\n'); }
  if (/pico|máximo|maximo|peak/.test(t)) { const h = ctx.pessoas_por_hora_hoje || []; if (!h.length) return 'Ainda não há leituras hoje.'; const pk = h.reduce((a, x) => x.pessoas > a.pessoas ? x : a, h[0]); return `O pico de hoje, no Largo de São João, foi às ${pk.hora} (Lisboa), com ${pk.faixa || ni(pk.pessoas)} pessoas. ${tend()}`; }
  if (/programa|a seguir|agenda|evento|horário|horario|next/.test(t)) { const p = ctx.programa || []; if (!p.length) return 'Não tenho programa registado a seguir.'; return 'A seguir, no recinto:\n' + p.slice(0, 4).map(e => `${ddLx(e.inicio)} ${hhLx(e.inicio)} · ${e.titulo}`).join('\n'); }
  if (/peso|contribu/.test(t)) return 'O total é o multiplicador vezes a média ponderada dos sensores ligados (os pesos somam 100 %):\n' + (ctx.sensores || []).map(s => `${s.id.slice(-2)} ${s.zona}: ${ni(s.pessoas)} pessoas · ${Math.round((s.peso || 0) * 100)} % → ${ni(s.contributo)}`).join('\n');
  if (/quantas pessoas|pessoas agora|how many/.test(t)) return en ? `There are ${ctx.pessoas_faixa || ctx.pessoas_agora} people now, ${onde()}. ${tend()}` : `Agora estão ${ctx.pessoas_faixa || ctx.pessoas_agora} pessoas no recinto, ${onde()}. ${tend()}`;
  return null;
}

// ---------- perguntas sobre uma hora/dia concretos: responde só com o que existe nesse intervalo ----------
function lxOffsetMin(d) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(d.getTime() / 60000) * 60000) / 60000; }
function lxDate(y, mo, d, h, mi) { const g = new Date(Date.UTC(y, mo - 1, d, h, mi)); return new Date(g.getTime() - lxOffsetMin(g) * 60000); }
function parseTempo(q) {
  const t = q.toLowerCase().normalize('NFC');
  let m = t.match(/\b(\d{1,2})[:h](\d{2})\b/) || t.match(/(?:^|\s)(?:às|as|at|pelas|das|entre as|entre às)\s*(\d{1,2})\s*(?:h|horas?)?(?![\d:])/) || t.match(/\b(\d{1,2})\s*(?:h|horas)\b/);
  if (!m) return null;
  let h = Number(m[1]), mi = m[2] != null ? Number(m[2]) : null; if (h > 23 || (mi != null && mi > 59)) return null;
  if (/tarde|noite|\bpm\b/.test(t) && h < 12) h += 12;
  const [Y, M, D] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date()).split('-').map(Number);
  let dia = new Date(Date.UTC(Y, M - 1, D));
  const dm = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (dm) dia = new Date(Date.UTC(Y, Number(dm[2]) - 1, Number(dm[1])));
  else if (/anteontem/.test(t)) dia = new Date(dia.getTime() - 2 * 864e5);
  else if (/ontem|yesterday/.test(t)) dia = new Date(dia.getTime() - 864e5);
  const y = dia.getUTCFullYear(), mo = dia.getUTCMonth() + 1, d = dia.getUTCDate();
  const desde = lxDate(y, mo, d, h, mi ?? 0), ate = new Date(desde.getTime() + (mi != null ? 60e3 : 3600e3));
  return { desde, ate, rotulo: mi != null ? `às ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}` : `entre as ${String(h).padStart(2, '0')}:00 e as ${String((h + 1) % 24).padStart(2, '0')}:00`, dia: `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}` };
}
async function respostaTempo(q, live) {
  const p = parseTempo(q); if (!p) return null;
  const quando = `${p.rotulo} de ${p.dia} (hora de Lisboa)`;
  if (p.desde.getTime() > Date.now()) return `${quando[0].toUpperCase() + quando.slice(1)} ainda não aconteceu, por isso não há dados.`;
  const ate = new Date(Math.min(p.ate.getTime(), Date.now()));
  const d = await distilData('minute', p.desde, ate);
  const L = d.linhas || []; const nomes = Object.fromEntries(live.sensors.map(s => [s.sensor_id, s.zona || s.grupo]));
  if (!L.length) return `Não há nenhum dado ${quando}: nenhum sensor estava a enviar nesse período.`;
  const ids = [...new Set(L.map(l => l.sensor_id))].sort();
  const porMin = {}; for (const l of L) porMin[l.t] = (porMin[l.t] || 0) + l.contributo;
  const tot = Object.values(porMin); const media = tot.reduce((a, b) => a + b, 0) / tot.length;
  const linhas = ids.map(id => { const x = L.filter(l => l.sensor_id === id).sort((a, b) => a.t.localeCompare(b.t)); const v = x.map(l => l.pessoas);
    return `• ${id} (${nomes[id] || ''}): dados das ${hhLx(x[0].t)} às ${hhLx(Date.parse(x[x.length - 1].t) + 59e3)} (${x.length} min com leituras), média ${ni(v.reduce((a, b) => a + b, 0) / v.length)} pessoas, mín. ${ni(Math.min(...v))}, máx. ${ni(Math.max(...v))}, peso ${x[0].peso}.`; });
  const outros = live.sensors.map(s => s.sensor_id).filter(id => !ids.includes(id));
  const janelaMin = Math.round((ate.getTime() - p.desde.getTime()) / 60000);
  return `${quando[0].toUpperCase() + quando.slice(1)} estiveram ${faixa(Math.min(...tot), Math.max(...tot))} pessoas no recinto (média ${ni(media)}), com leituras em ${tot.length} de ${janelaMin} minutos.\n` + linhas.join('\n') +
    (outros.length ? `\n${outros.length === 1 ? 'O sensor ' + outros[0] + ' não estava' : 'Os sensores ' + outros.map(x => x.slice(-2)).join(', ') + ' não estavam'} a enviar nesse período.` : '');
}
// ---------- APIs LLM: estado REAL (teste gratuito, sem tokens: listar modelos / validar chave), só quando a página abre; cache 10 min ----------
const PROV = [
  { id: 'gemini', nome: 'Google Gemini', env: 'GEMINI_API_KEY', pago: false, url: k => ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': k } }] },
  { id: 'openrouter', nome: 'OpenRouter', env: 'OPENROUTER_API_KEY', pago: true, url: k => ['https://openrouter.ai/api/v1/key', { headers: { Authorization: 'Bearer ' + k } }] },
  { id: 'openai', nome: 'OpenAI', env: 'OPENAI_API_KEY', pago: true, url: k => ['https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + k } }] },
  { id: 'xai', nome: 'xAI (Grok)', env: 'XAI_API_KEY', pago: true, url: k => ['https://api.x.ai/v1/models', { headers: { Authorization: 'Bearer ' + k } }] },
  { id: 'anthropic', nome: 'Claude (Anthropic)', env: 'ANTHROPIC_API_KEY', pago: true, url: k => ['https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01' } }] } ];
const apisCache = { t: 0, v: null };
const IDS_LLM = ['gemini', 'openrouter', 'openai', 'xai', 'anthropic'];
async function llmRows() { try { return (await sb('festival_llm?select=provider,ordem,ativo,chave,modelo,estado,testado_em&order=ordem,provider')) || []; } catch { return []; } }
function semChave(row) { const o = { ...row }; delete o.chave; return o; }
function chaveDe(row, p) { const c = row && row.chave && String(row.chave).trim(); return c || Deno.env.get(p.env) || ''; }
async function garantirLlm() {
  const have = new Set((await llmRows()).map(r => r.provider));
  const seed = [
    { provider: 'gemini', ordem: 1, ativo: true },
    { provider: 'openrouter', ordem: 2, ativo: true },
    { provider: 'openai', ordem: 3, ativo: false },
    { provider: 'xai', ordem: 4, ativo: false },
    { provider: 'anthropic', ordem: 5, ativo: false } ];
  const miss = seed.filter(r => !have.has(r.provider));
  if (miss.length) await sb('festival_llm?on_conflict=provider', { method: 'POST', body: JSON.stringify(miss), headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
}
async function testarChave(p, k) {
  if (!k) return { estado: 'sem_chave', texto: 'Sem chave', ok: false };
  try {
    const [u, o] = p.url(k);
    const r = await fetch(u, { ...o, signal: AbortSignal.timeout(6000) });
    await r.body?.cancel();
    if (r.ok) return { estado: 'ligada', texto: 'Chave gravada · ligada', ok: true };
    const texto = r.status === 401 || r.status === 403 ? 'Chave recusada pelo fornecedor' : r.status === 404 ? 'Modelo ou endereço não encontrado (404)' : r.status === 429 ? 'Limite de pedidos (429)' : r.status >= 500 ? 'Fornecedor indisponível (' + r.status + ')' : 'Fornecedor recusou (' + r.status + ')';
    return { estado: r.status === 401 || r.status === 403 ? 'recusada' : 'erro', texto, ok: false };
  } catch { return { estado: 'erro', texto: 'Fornecedor sem resposta', ok: false }; }
}
async function estadoApis(force) {
  if (!force && apisCache.v && Date.now() - apisCache.t < 600e3) return { ...apisCache.v, cache: true };
  await garantirLlm();
  const rows = await llmRows();
  const by = Object.fromEntries(rows.map(r => [r.provider, r]));
  const lista = [];
  for (const p of PROV) {
    const row = by[p.id] || { provider: p.id, ordem: PROV.indexOf(p) + 1, ativo: p.id === 'gemini' || p.id === 'openrouter' };
    const k = chaveDe(row, p);
    const t = await testarChave(p, k);
    const ativo = (row.ativo !== false) && t.ok;
    lista.push({ id: p.id, nome: p.nome, ordem: Number(row.ordem) || PROV.indexOf(p) + 1, ativo, estado: t.estado, texto: t.ok && row.ativo === false ? 'Chave gravada · desligada' : t.texto, pago: p.pago });
    if (row.provider) await sb('festival_llm?provider=eq.' + p.id, { method: 'PATCH', body: JSON.stringify({ estado: t.estado, testado_em: new Date().toISOString() }), headers: { Prefer: 'return=minimal' } });
  }
  lista.sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id));
  const v = { testado_em: new Date().toISOString(), ativos: lista.filter(x => x.ativo).length, lista, cadeia: [...lista.filter(x => x.ativo).map(x => x.nome), 'resposta a partir dos dados'] };
  apisCache.t = Date.now(); apisCache.v = v; return v;
}
async function cadeiaLlm() {
  await garantirLlm();
  const rows = (await llmRows()).slice().sort((a, b) => (a.ordem ?? 9) - (b.ordem ?? 9));
  const out = [];
  for (const row of rows) {
    if (row.ativo === false) continue;
    const p = PROV.find(x => x.id === row.provider); if (!p) continue;
    const k = chaveDe(row, p); if (!k) continue;
    out.push({ id: p.id, nome: p.nome, chave: k });
  }
  return out;
}
async function apis(req) {
  if (req.method === 'POST') {
    if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'não gravado: token de administração inválido' });
    const b = await req.json().catch(() => ({}));
    await garantirLlm();
    const now = new Date().toISOString();
    if (b.desligar_todos) {
      for (const id of IDS_LLM) await sb('festival_llm?provider=eq.' + id, { method: 'PATCH', body: JSON.stringify({ ativo: false, updated_at: now }), headers: { Prefer: 'return=minimal' } });
      apisCache.t = 0; return json(200, { ok: true, texto: 'gravado · todos desligados' });
    }
    if (Array.isArray(b.ordem)) {
      const ids = b.ordem.map(String).filter(id => IDS_LLM.includes(id));
      if (!ids.length) return json(400, { ok: false, texto: 'não gravado: ordem inválida' });
      for (let i = 0; i < ids.length; i++) await sb('festival_llm?provider=eq.' + ids[i], { method: 'PATCH', body: JSON.stringify({ ordem: i + 1, updated_at: now }), headers: { Prefer: 'return=minimal' } });
      apisCache.t = 0; return json(200, { ok: true, texto: 'gravado · ordem atualizada' });
    }
    const id = String(b.provider || '');
    if (!IDS_LLM.includes(id)) return json(400, { ok: false, texto: 'não gravado: fornecedor desconhecido' });
    const row = { updated_at: now };
    if (b.ativo !== undefined) row.ativo = !!b.ativo;
    if (b.chave !== undefined) {
      const k = String(b.chave).trim();
      if (!k || k.length > 500) return json(400, { ok: false, texto: 'não gravado: chave vazia ou demasiado longa' });
      row.chave = k; row.ativo = b.ativo !== undefined ? !!b.ativo : true;
    }
    if (Object.keys(row).length === 1) return json(400, { ok: false, texto: 'não gravado: nada para gravar' });
    await sb('festival_llm?on_conflict=provider', { method: 'POST', body: JSON.stringify([{ provider: id, ...row }]), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    apisCache.t = 0;
    return json(200, { ok: true, texto: 'gravado' });
  }
  if (req.method !== 'GET') return json(405, { error: 'metodo' });
  const force = new URL(req.url).searchParams.get('testar') === '1';
  return json(200, await estadoApis(force));
}
function encurta(txt, q) {
  const s = String(txt || '').replace(/\*\*/g, '').replace(/^\s*[-•*]\s+/gm, '').replace(/\s+\n/g, '\n').trim();
  const detalhe = /detalh|explica|porqu|como (é|se)|completo|tudo/i.test(q || '');
  const max = detalhe ? 520 : 260; if (s.length <= max) return s;
  const fr = s.split(/(?<=[.!?])\s+/); let o = ''; for (const f of fr) { if ((o + ' ' + f).trim().length > max && o) break; o = (o + ' ' + f).trim(); }
  return o.length > max ? o.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : o;
}
async function bot(req) {
  if (req.method !== 'POST') return json(405, { error: 'metodo' });
  const ip0 = (req.headers.get('x-forwarded-for') || 'x').split(',')[0]; const now = Date.now();
  const cidB = await req.clone().json().then(b => String((b && b.cid) || '').slice(0, 40)).catch(() => ''); const ip = ip0 + '|' + cidB;   // limite por visitante (id do dispositivo), não por rede partilhada
  if (hits.size > 3000) hits.clear();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000); arr.push(now); hits.set(ip, arr);
  if (arr.length > 12) return json(429, { text: 'Muitas perguntas seguidas. Tenta daqui a um minuto. / Too many questions, try again in a minute.', actions: [] });
  const body = await req.json().catch(() => ({}));
  const q = String(body.q || '').slice(0, 300).trim(); if (!q) return json(400, { error: 'q' });
  const historico = Array.isArray(body.historico) ? body.historico.slice(-6).map(m => ({ papel: m && m.papel === 'user' ? 'user' : 'assistente', texto: String(m && (m.texto || m.t) || '').slice(0, 500) })).filter(m => m.texto) : [];
  const admB = await tokOk(req.headers.get('x-admin-token'), 'admin');
  if (!admB) return await botPublico(q, historico);
  // t615u: chat admin pelo caminho leve (/live leve, mesmo total publicado); o caminho antigo (liveData) so se o leve nao responder em 5 s
  let live = null;
  try { const lv = await Promise.race([liveLeve590(true, null), new Promise(r => setTimeout(() => r(null), 5000))]); if (lv && lv.out && lv.out.people_total_est != null) { live = estabilizaZonas615(lv.out); if (!live.planos || live.planos.erro) live.planos = { plano: lv.plano, total: live.people_total_est, zonas: Object.fromEntries((live.zonas || []).map(z => [z.id, z.pessoas])), tag: live.etiqueta_real || '' }; } } catch { live = null; }
  if (!live) { if (!detUlt()) return json(200, { text: 'Neste momento não consigo ler os dados; tenta daqui a pouco.', actions: [], fonte: 'dados' });   // t652u: chat so com numeros da camada de regras
    live = await Promise.race([liveData(false), new Promise(r => setTimeout(() => r(null), 6000))]); if (!live) return json(200, { text: 'Neste momento não consigo ler os dados; tenta daqui a pouco.', actions: [], fonte: 'dados' }); detAplicar(live, detUlt()); try { live.planos = await Promise.race([planoAgora(live, false), new Promise(r => setTimeout(() => r(null), 3000))]); } catch { /* sem planos */ } }
  const loc = answer(q, live);
  if (loc.actions.some(a => a.type === 'open_calib')) return json(200, { ...loc, fonte: 'local' });
  try { const ad = await respostaAdmin(q, live); if (ad) return json(200, { text: ad, actions: [], fonte: 'dados' }); } catch { /* segue */ }
  try { const tq = await respostaTempo(q, live); if (tq) return json(200, { text: encurta(limpa(tq), q), actions: [], fonte: 'dados' }); } catch { /* segue */ }
  // t615u: perguntas sobre o AGORA respondem com o motor local (mesmo total publicado), sem contexto pesado nem LLM
  if (/(quantas|quantos)\s+(pessoas|gente)|pessoas agora|neste momento|onde (est[aã]o|h[aá])|mais gente|zonas?\b/i.test(q) && !/ontem|relat|resumo|hora|semana|\b\d{1,2}\s*h\b/i.test(q)) {
    const zsA = (live.zonas || []).slice().sort((x, y) => y.pessoas - x.pessoas), nA = Math.round(Number(live.people_total_est) || 0), fxA = live.people_faixa && live.people_faixa !== String(nA) ? ' (' + live.people_faixa + ')' : '';
    const nmA = z => String(z.nome || '').replace(/^Zona \d+ · /, '');
    const tA = /onde|mais gente|zonas?\b/i.test(q) && zsA.length > 1 ? 'Onde há mais gente agora: ' + nmA(zsA[0]) + ' (' + zsA[0].pessoas + '), seguida de ' + nmA(zsA[1]) + ' (' + zsA[1].pessoas + '). Total: ' + nA + fxA + '.' : 'Agora estão cerca de ' + nA + ' pessoas no Largo' + fxA + (zsA[0] ? '. Mais gente: ' + nmA(zsA[0]) + ' (' + zsA[0].pessoas + ').' : '.');
    return json(200, { text: tA, actions: [], fonte: 'dados' });
  }
  const ctx = await Promise.race([contexto(live), new Promise(r => setTimeout(() => r(null), 6000))]); if (!ctx) return json(200, { text: loc.text || 'Neste momento não consigo preparar a resposta; tenta daqui a pouco.', actions: loc.actions || [], fonte: 'local' }); ctx.conversa = historico; ctx.planos_AXZ = live.planos ? { plano_publico: live.planos.plano, modo: live.planos.modo, etiqueta_publica: live.planos.tag, total_publico: live.planos.total, zonas_publicas: live.planos.zonas, reais_plano_A: live.planos.reais, etiqueta_real: 'estimativA' } : null;
  const falhas = [];
  if (llmUso.dia !== hojeLx()) { llmUso.dia = hojeLx(); llmUso.n = 0; }
  const cadeia = await cadeiaLlm();
  if (cadeia.length && llmUso.n < LLM_MAX_DIA) {
    llmUso.n++;
    for (const p of cadeia) {
      try {
        if (p.id === 'gemini') { const o = await gemini(q, ctx, p.chave); if (o && o.t) return json(200, { text: encurta(limpa(o.t), q), actions: loc.actions, fonte: 'gemini', modelo: o.model }); }
        else if (p.id === 'openrouter') { const o = await openrouter(q, ctx, p.chave); if (o && o.t) return json(200, { text: encurta(limpa(o.t), q), actions: loc.actions, fonte: 'openrouter', modelo: o.model }); }
      } catch (e) { falhas.push(p.nome + ': ' + String(e.message)); }
    }
  }
  const ex = localExtra(q, ctx) || loc.text;
  const aviso = !cadeia.length ? null
    : falhas.length ? ('Não consegui chegar ao modelo (' + falhas.join('; ') + '). Respondo com o que os sensores enviaram.')
    : 'Chegámos ao limite diário do modelo; respondo com o que os sensores enviaram.';
  return json(200, { text: encurta(limpa(ex), q), actions: loc.actions, fonte: 'dados', aviso });
}

// ---------- histórico de alterações (nota.hist da linha scope=all; sem migração) ----------
async function logHist(entry) {
  try {
    const cfg = await cfgRows(); const all = cfg.find(r => r.scope === 'all') || { scope: 'all', key: '*' };
    const e = extra(all); e.hist = [{ t: new Date().toISOString(), ...entry }, ...(Array.isArray(e.hist) ? e.hist : [])].slice(0, 40);
    await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: new Date().toISOString() });
  } catch { /* o histórico nunca bloqueia a gravação */ }
}
// ---------- pacote de instalação (privado: Supabase Storage + URL assinado de curta duração) ----------
const FW_BUCKET = 'palmela-fw', FW_OBJ = 'planta-palmela-firmware.tgz';
const sbs = (path, o = {}) => fetch(SB + '/storage/v1/' + path, { ...o, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, ...(o.headers || {}) } });
// ---------- OTA assinado: o administrador publica o binário + assinatura ECDSA; os nós só ativam se a assinatura bater ----------
async function otaRota(req) {
  const cfgA = await cfgRows(), all = cfgA.find(r => r.scope === 'all') || { scope: 'all', key: '*' }, e = extra(all);
  if (req.method === 'POST') {
    if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { ok: false, error: 'token', texto: 'não autorizado' });
    const ver = String(req.headers.get('x-fw-ver') || ''), sig = String(req.headers.get('x-fw-sig') || ''), sha = String(req.headers.get('x-fw-sha256') || '').toLowerCase();
    const sens = String(req.headers.get('x-fw-sensores') || '').split(',').map(x => x.trim()).filter(x => SID.test(x)), ativar = req.headers.get('x-fw-ativar') === '1';
    if (!/^[0-9A-Za-z._-]{3,24}$/.test(ver) || !/^[A-Za-z0-9+/=]{80,140}$/.test(sig) || !/^[0-9a-f]{64}$/.test(sha)) return json(400, { ok: false, texto: 'cabeçalhos inválidos (x-fw-ver, x-fw-sig, x-fw-sha256)' });
    const buf = await req.arrayBuffer(); if (buf.byteLength < 200000 || buf.byteLength > 1900000) return json(400, { ok: false, texto: 'binário com tamanho inesperado' });
    const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map(b => b.toString(16).padStart(2, '0')).join('');
    if (h !== sha) return json(400, { ok: false, texto: 'o SHA-256 do binário não bate com o declarado' });
    let r = await sbs('bucket/' + FW_BUCKET); if (!r.ok) { r = await sbs('bucket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: FW_BUCKET, name: FW_BUCKET, public: false, file_size_limit: 20971520 }) }); if (!r.ok) return json(502, { ok: false, texto: 'sem armazenamento privado' }); }
    const obj = 'node_' + ver + '.bin';
    r = await sbs('object/' + FW_BUCKET + '/' + obj, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }, body: buf });
    if (!r.ok) return json(502, { ok: false, texto: 'não consegui guardar o binário' });
    e.ota = { ver, object: obj, size: buf.byteLength, sha256: sha, sig, sensores: sens, ativo: ativar, t: new Date().toISOString() };
    await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: new Date().toISOString() });
    await logHist({ tipo: 'firmware', texto: 'OTA ' + ver + (ativar ? ' ATIVADO' + (sens.length ? ' para ' + sens.map(x => x.slice(-2)).join(',') : ' para todos') : ' guardado (não ativado)') });
    return json(200, { ok: true, texto: 'binário guardado' + (ativar ? ' e anunciado aos sensores' : ' (não anunciado)'), ver, bytes: buf.byteLength });
  }
  if (req.method === 'DELETE') { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { ok: false }); if (e.ota) e.ota.ativo = false; await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: new Date().toISOString() }); return json(200, { ok: true, texto: 'OTA desativado' }); }
  const t = bearer(req); if (!(await tokOk(t, 'ingest')) && !(await tokOk(t, 'read'))) return json(401, { error: 'token' });
  const m = e.ota; if (!m || !m.ativo) return json(404, { ok: false, texto: 'sem OTA ativo' });
  const r = await sbs('object/sign/' + FW_BUCKET + '/' + m.object, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.signedURL) return json(404, { ok: false, texto: 'binário em falta' });
  return json(200, { ok: true, ver: m.ver, size: m.size, sha256: m.sha256, sig: m.sig, url: SB + '/storage/v1' + j.signedURL });
}
async function fw(req) {
  if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { ok: false, error: 'token', texto: 'não autorizado: token de administração em falta ou inválido' });
  if (req.method === 'POST') {
    let r = await sbs('bucket/' + FW_BUCKET);
    if (!r.ok) {
      r = await sbs('bucket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: FW_BUCKET, name: FW_BUCKET, public: false, file_size_limit: 20971520 }) });
      if (!r.ok) return json(502, { ok: false, texto: 'não consegui criar o armazenamento privado: ' + (await r.text()).slice(0, 160) });
    }
    const buf = await req.arrayBuffer();
    if (buf.byteLength < 100000 || buf.byteLength > 15e6) return json(400, { ok: false, texto: 'pacote com tamanho inesperado' });
    r = await sbs('object/' + FW_BUCKET + '/' + FW_OBJ, { method: 'POST', headers: { 'Content-Type': 'application/gzip', 'x-upsert': 'true' }, body: buf });
    if (!r.ok) return json(502, { ok: false, texto: 'não consegui guardar o pacote: ' + (await r.text()).slice(0, 160) });
    await logHist({ tipo: 'firmware', texto: 'pacote de instalação atualizado (' + buf.byteLength + ' bytes)' });
    return json(200, { ok: true, texto: 'pacote guardado em armazenamento privado', bytes: buf.byteLength });
  }
  const n = Number(new URL(req.url).searchParams.get('n'));
  if (!(n >= 1 && n <= 7)) return json(400, { ok: false, texto: 'sensor inválido (1 a 7)' });
  const r = await sbs('object/sign/' + FW_BUCKET + '/' + FW_OBJ, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.signedURL) return json(404, { ok: false, texto: 'o pacote ainda não foi carregado para o armazenamento privado' });
  const base = 'https://iknjjgzmkpepzctsklod.supabase.co/functions/v1/palmela/fw?n=' + n;
  const comando = `cd ~/Downloads && T="$(tr -d '\\n' < ~/seguro/palmela_admin_token.txt)" && U="$(curl -fsS -H "x-admin-token: $T" "${base}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["url"])')" && unset T && curl -fsSL "$U" -o planta-palmela-firmware.tgz && rm -rf firmware && tar xzf planta-palmela-firmware.tgz && bash firmware/tools/instalar_sensor.sh ${n}`;
  return json(200, { ok: true, sensor: n, url: SB + '/storage/v1' + j.signedURL, expira_s: 300, comando });
}
// >>> V2_BEGIN
// ---------- v2 · Wave Flow Control (100 % multiplicativo; sem somas/subtrações de offsets) ----------
const V2_BASE_IDS = ['PAL26-01', 'PAL26-02', 'PAL26-03', 'PAL26-04', 'PAL26-05', 'PAL26-06', 'PAL26-07'];
let V2_IDS = V2_BASE_IDS.slice();   // estende-se com qualquer sensor novo da configuração (PAL26-08, …) — mesma linha de cálculo, valores por omissão seguros
const bOf = (B, id) => { const i = V2_IDS.indexOf(id); return i >= 0 && i < B.length ? B[i] : B.reduce((a, b) => a + b, 0) / B.length; };   // peso-base de um sensor novo = média dos restantes
const v2Ids = () => V2_IDS.slice();
const v2B = (rg, ids) => ids.map(id => bOf(rg.B, id));
const R_ORDER = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9'];
const mkR = (def, over) => Object.fromEntries(V2_IDS.map(id => [id, over[id] || def]));
const V2_DEF = {
  on: true, tol_s: 3600, fraco_s: 60, cap_pct: 46, cap_min_ativos: 3, rampa_min: 5, hist: 0.35,
  trav_sensor: [0.88, 1.12], trav_global: [0.93, 1.07], trav_alarga: 3, falha_clamp: [0.65, 1.40], prox_fator: 0.78, alarga_falha: false, alarga_max: 'R7', conta_por_contributo: true, conta_mistura_b: 0.5, evento_rho: 3.0, evento_min_quota: 0.30, evento_min_sust: 5, hier_banda: [0.9, 1.1], prox_on: false,   // t499u: zona = 50 % hierarquia B (07 e 03 primeiro) + 50 % contributo real
  // t494u · ruído de fundo (dispositivos fixos) medido com o recinto fechado (01–08 h, 05–09/12), a −92 dBm (30 m); escala ao raio aplicado com o expoente medido contagem∝raio^1,36
  ruido_expoente: 1.36, ruido: { 'PAL26-05': { dev: 14, ref_m: 30, p25: 12, p75: 16, n: 15155, fonte: 'mediana 01–08 h a −92 dBm, 4 noites' }, 'PAL26-07': { dev: 3, ref_m: 30, p25: 2, p75: 4, n: 16578, fonte: 'mediana 01–08 h a −92 dBm, 4 noites' } },
  // RiR §9.5 Tabela 9: banda do divisor combinado (÷raio × ÷onda) por regime; almoço/jantar não tem linha própria (usa Light∩Growth alargado)
  tabela9: { light: [3, 5], almoco_jantar: [1.7, 2.9], growth_tarde: [2.3, 2.9], pico_palco: [0.9, 1.7], pico_infantil: [0.9, 1.7], pos_espetaculo: [1.9, 2.6] },
  raios: { R1: { m: 4, dbm: -62, div: 0.90 }, R2: { m: 5, dbm: -65, div: 1.00 }, R3: { m: 6.5, dbm: -67, div: 1.15 }, R4: { m: 8, dbm: -71, div: 1.30 }, R5: { m: 10, dbm: -75, div: 1.55 }, R6: { m: 15, dbm: -82, div: 2.00 }, R7: { m: 20, dbm: -86, div: 2.50 }, R8: { m: 25, dbm: -90, div: 3.10 }, R9: { m: 30, dbm: -92, div: 3.75 } },
  sensores: { 'PAL26-01': { x: 13, y: 33, z: 3.4, ganho: 1 }, 'PAL26-02': { x: 13, y: 7, z: 3.4, ganho: 1 }, 'PAL26-03': { x: 62, y: 34, z: 3.8, ganho: 1 }, 'PAL26-04': { x: 101, y: 11, z: 3.3, ganho: 1 }, 'PAL26-05': { x: 133, y: 21, z: 3.8, ganho: 1 }, 'PAL26-06': { x: 103, y: 27, z: 3.5, ganho: 1 }, 'PAL26-07': { x: 53, y: 14, z: 4.0, ganho: 1 } },
  regimes: {
    encerrado: { nome: 'Encerrado', janela: '22:00–09:30', div_onda: 10.0, k: 1.0, k_origem: 'sem RiR (fechado); igual ao anterior', B: [10, 10, 18, 13, 13, 12, 24], R: mkR('R2', {}) },
    light: { nome: 'Light', janela: '09:30–12:30', div_onda: 3.2, k: 13.984, k_origem: 'k ancorado ao calendário (opção 1): k = 31,781 × 0,44 = 13,984 (mediana das faixas 06–09/12 dentro do intervalo); antes: k ancorado ao calendário (opção 1): k = 6,171 × 5,15 = 31,781 (mediana das faixas 06–09/12 dentro do intervalo); antes: RiR Tab. 9 Light 3–5: div_onda 2,8→3,2; k 5,4×3,2/2,8 = 6,171 (mesmo total ao mesmo raio)', B: [10, 10, 18, 13, 13, 12, 24], R: mkR('R6', { 'PAL26-07': 'R7' }) },
    almoco_jantar: { nome: 'Almoço e jantar', janela: '12:30–14:30 · 19:30–21:00', div_onda: 1.8, k: 9.938, k_origem: 'k ancorado ao calendário (opção 1): k = 18,75 × 0,53 = 9,938 (mediana das faixas 06–09/12 dentro do intervalo); antes: k ancorado ao calendário (opção 1): k = 5,0 × 3,75 = 18,75 (mediana das faixas 06–09/12 dentro do intervalo); antes: sem linha própria na Tab. 9; mantido (prior do calendário)', B: [9, 9, 17, 22, 12, 11, 20], R: mkR('R6', { 'PAL26-07': 'R7' }) },
    growth_tarde: { nome: 'Crescimento', janela: '14:30–17:00 · fim de semana', div_onda: 1.8, k: 21.821, k_origem: 'k ancorado ao calendário (opção 1): k = 31,625 × 0,69 = 21,821 (mediana das faixas 06–09/12 dentro do intervalo); antes: k ancorado ao calendário (opção 1): k = 6,686 × 4,73 = 31,625 (mediana das faixas 06–09/12 dentro do intervalo); antes: RiR Tab. 9 Growth 2,3–2,9: div_onda 1,4→1,8; k 5,2×1,8/1,4 = 6,686', B: [9, 9, 19, 13, 13, 12, 25], R: mkR('R6', { 'PAL26-07': 'R7' }) },
    pico_palco: { nome: 'Pico no palco', janela: 'espetáculo no 07', div_onda: 0.95, k: 9.873, k_origem: 'k ancorado ao calendário (opção 1): k = 11,48 × 0,86 = 9,873 (mediana das faixas 06–09/12 dentro do intervalo); antes: k ancorado ao calendário (opção 1): k = 4,0 × 2,87 = 11,48 (mediana das faixas 06–09/12 dentro do intervalo); antes: RiR Tab. 9 Peak 0,9–1,7: sem alteração', B: [7, 7, 15, 10, 10, 9, 42], R: mkR('R6', { 'PAL26-07': 'R7' }) },
    pico_infantil: { nome: 'Pico infantil', janela: 'espetáculo infantil', div_onda: 1.10, k: 11.354, k_origem: 'k ancorado ao calendário (opção 1): k = 13,202 × 0,86 = 11,354 (mediana das faixas 06–09/12 dentro do intervalo, fator herdado de pico_palco); antes: k ancorado ao calendário (opção 1): k = 4,6 × 2,87 = 13,202 (mediana das faixas 06–09/12 dentro do intervalo, fator herdado de pico_palco); antes: RiR Tab. 9 Peak 0,9–1,7: sem alteração', B: [8, 8, 30, 10, 12, 10, 22], R: mkR('R6', { 'PAL26-07': 'R7' }) },
    pos_espetaculo: { nome: 'Pós-espetáculo', janela: '20 min depois do espetáculo', div_onda: 2.0, k: 20.271, k_origem: 'k ancorado ao calendário (opção 1): k = 29,378 × 0,69 = 20,271 (mediana das faixas 06–09/12 dentro do intervalo, fator herdado de growth_tarde); antes: k ancorado ao calendário (opção 1): k = 6,211 × 4,73 = 29,378 (mediana das faixas 06–09/12 dentro do intervalo, fator herdado de growth_tarde); antes: RiR Tab. 9 Post 1,9–2,6: div_onda 1,61→2,0; k 5,0×2,0/1,61 = 6,211', B: [10, 10, 18, 16, 13, 11, 22], R: mkR('R6', { 'PAL26-07': 'R7' }) },
  },
};
const clampV = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const nz = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
function v2Merge(base, o) {   // junta a configuração guardada com os valores por omissão, validando limites
  const c = JSON.parse(JSON.stringify(base)); o = o && typeof o === 'object' ? o : {};
  c.on = o.on === undefined ? c.on : !!o.on;
  c.tol_s = Math.round(clampV(nz(o.tol_s, c.tol_s), 1800, 3600)); c.fraco_s = Math.round(clampV(nz(o.fraco_s, c.fraco_s), 10, c.tol_s));
  c.cap_pct = clampV(nz(o.cap_pct, c.cap_pct), 20, 100); c.cap_min_ativos = Math.round(clampV(nz(o.cap_min_ativos, c.cap_min_ativos), 1, 7));
  c.rampa_min = clampV(nz(o.rampa_min, c.rampa_min), 1, 30); c.hist = clampV(nz(o.hist, c.hist), 0, 1); c.prox_fator = clampV(nz(o.prox_fator, c.prox_fator), 0.3, 1);
  for (const k of ['trav_sensor', 'trav_global', 'falha_clamp']) if (Array.isArray(o[k]) && o[k].length === 2) { const a = clampV(nz(o[k][0], c[k][0]), 0.3, 1), b = clampV(nz(o[k][1], c[k][1]), 1, 3); c[k] = [a, b]; }
  c.trav_alarga = Math.round(clampV(nz(o.trav_alarga, c.trav_alarga), 2, 10));
  for (const r of R_ORDER) if (o.raios && o.raios[r]) { const x = o.raios[r]; c.raios[r] = { m: clampV(nz(x.m, c.raios[r].m), 1, 60), dbm: Math.round(clampV(nz(x.dbm, c.raios[r].dbm), -100, -40)), div: clampV(nz(x.div, c.raios[r].div), 0.2, 10) }; }
  for (const id of V2_IDS) if (o.sensores && o.sensores[id]) { const x = o.sensores[id], d = c.sensores[id]; c.sensores[id] = { x: clampV(nz(x.x, d.x), 0, 148), y: clampV(nz(x.y, d.y), 0, 40), z: clampV(nz(x.z, d.z), 0, 20), ganho: clampV(nz(x.ganho, d.ganho), 0.2, 5) }; }
  for (const g of Object.keys(c.regimes)) if (o.regimes && o.regimes[g]) {
    const x = o.regimes[g], d = c.regimes[g];
    d.div_onda = clampV(nz(x.div_onda, d.div_onda), 0.1, 50); d.k = clampV(nz(x.k, d.k), 0.1, 50);
    if (Array.isArray(x.B) && x.B.length === 7) d.B = x.B.map((v, i) => clampV(nz(v, d.B[i]), 1, 100));
    if (x.R && typeof x.R === 'object') for (const id of V2_IDS) if (R_ORDER.includes(x.R[id])) d.R[id] = x.R[id];
  }
  return c;
}
function v2Regime(cfgV2, now, cal, forcado) {
  const t = new Date(now), m = minLx(t), dow = (new Date(t.toLocaleString('en-US', { timeZone: 'Europe/Lisbon' }))).getDay(), fds = dow === 0 || dow === 6;
  if (forcado && forcado.id && cfgV2.regimes[forcado.id] && Date.parse(forcado.ate) > now) return { id: forcado.id, motivo: 'forçado' };
  if (m >= 22 * 60 || m < 9 * 60 + 30) return { id: 'encerrado', motivo: 'horário' };
  const ev = (cal || []).filter(e => e.tipo === 'programa');
  const palco = e => !/oficina|comboio|casa do pai natal/i.test((e.titulo || '') + ' ' + (e.local || '')), inf = e => /infantil|crian|marionet|fantoche|m[áa]gic|zéfiro|zefiro|caju|bambu|palha/i.test((e.titulo || '') + ' ' + (e.local || ''));
  const dentro = ev.filter(e => Date.parse(e.inicio) <= now && Date.parse(e.fim) > now && Date.parse(e.fim) - Date.parse(e.inicio) <= 4 * 3600e3);
  if (dentro.some(inf)) return { id: 'pico_infantil', motivo: 'espetáculo infantil' };
  if (dentro.some(palco)) return { id: 'pico_palco', motivo: 'espetáculo no palco' };
  if (ev.some(e => palco(e) && Date.parse(e.fim) <= now && now - Date.parse(e.fim) <= 20 * 60e3 && Date.parse(e.fim) - Date.parse(e.inicio) <= 4 * 3600e3)) return { id: 'pos_espetaculo', motivo: '20 min depois do espetáculo' };
  if ((m >= 12 * 60 + 30 && m < 14 * 60 + 30) || (m >= 19 * 60 + 30 && m < 21 * 60)) return { id: 'almoco_jantar', motivo: 'horário' };
  if (fds) return { id: 'growth_tarde', motivo: 'fim de semana' };
  if (m < 12 * 60 + 30) return { id: 'light', motivo: 'horário' };
  if (m < 19 * 60 + 30) return { id: 'growth_tarde', motivo: 'horário' };
  return { id: 'light', motivo: 'horário' };
}
function geoTrim(vals) {   // média geométrica aparada das últimas 8 contagens válidas (>0)
  const v = vals.filter(x => x > 0).slice(0, 8).sort((a, b) => a - b); if (!v.length) return null;
  const u = v.length >= 5 ? v.slice(1, -1) : v; return Math.exp(u.reduce((s, x) => s + Math.log(x), 0) / u.length);
}
const rIdx = r => R_ORDER.indexOf(r);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function v2Pesos(B, ids, cfg) {   // W = B/ΣB nos ativos, com teto de cap_pct quando há ≥ cap_min_ativos sensores
  const w = {}; const tot = ids.reduce((s, id) => s + bOf(B, id), 0); if (!ids.length || tot <= 0) return w;
  for (const id of ids) w[id] = bOf(B, id) / tot;
  if (ids.length >= cfg.cap_min_ativos) { const cap = cfg.cap_pct / 100; for (let it = 0; it < 8; it++) { const over = ids.filter(id => w[id] > cap + 1e-9); if (!over.length) break; let ex = 0; for (const id of over) { ex += w[id] - cap; w[id] = cap; } const rest = ids.filter(id => !over.includes(id)); const s = rest.reduce((a, id) => a + w[id], 0); if (!rest.length || s <= 0) break; for (const id of rest) w[id] *= 1 + ex / s; } }
  return w;
}
function v2Radii(cfg, reg, ativos, todos) {   // raio pretendido por sensor: regime → matriz de falhas → proximidade
  const R = {}; for (const id of V2_IDS) R[id] = reg.R[id] || 'R2';
  const inat = V2_IDS.filter(id => !ativos.includes(id)), n = inat.length, modo = { n_inativos: n, regra: 'todos ativos' }, abre = (id, r) => { const mx = cfg.alarga_max || 'R7'; if (rIdx(r) > rIdx(mx)) r = mx; if (rIdx(r) > rIdx(R[id])) R[id] = r; }, S = cfg.sensores;
  const viz = id => ativos.slice().sort((a, b) => dist(S[a], S[id]) - dist(S[b], S[id]))[0];
  let aberto = {};
  if (!cfg.alarga_falha) modo.regra = n === 0 ? 'todos ativos' : n === 7 ? 'sem sensores ativos' : n + ' inativo(s): sem alargamento — o peso do sensor em falta vai a 0 % e os ativos renormalizam para 100 %';   // t494u: RiR §9.3 (campos largos contam quem passa) + contagem∝raio^1,36 > divisor∝raio^0,7
  else if (n === 7) modo.regra = 'sem sensores ativos';
  else if (n === 1) { const v = viz(inat[0]); abre(v, 'R6'); aberto[v] = true; modo.regra = '1 inativo: o vizinho mais próximo abre a R6'; }
  else if (n >= 2 && n <= 3) { for (const i of inat) { const v = viz(i); abre(v, 'R8'); aberto[v] = true; } modo.regra = n + ' inativos: a fronteira viva abre a R8'; }
  else if (n === 4) { const k = ativos.join(','); if (k === 'PAL26-05,PAL26-06,PAL26-07') { abre('PAL26-06', 'R6'); abre('PAL26-05', 'R7'); abre('PAL26-07', 'R8'); } else for (const a of ativos) abre(a, 'R7'); for (const a of ativos) aberto[a] = true; modo.regra = '4 inativos: raios R6–R8 nos 3 ativos'; }
  else if (n >= 5 && n <= 6) { for (const a of ativos) { abre(a, 'R9'); aberto[a] = true; } modo.regra = n + ' inativos: R9 (30 m) com limite ×' + cfg.falha_clamp[0] + '…×' + cfg.falha_clamp[1]; }
  const f = {}; for (const id of V2_IDS) f[id] = 1;
  // proximidade genérica (qualquer par de sensores ativos, incluindo novos): < 18 m → sobreposição forte; 18–23 m → o maior encolhe o vizinho
  const r4 = rIdx('R5');   // t494u: teto de proximidade em 10 m (R5, nível da Tabela 5); R4 (8 m) deixa de ser usado
  if (cfg.prox_on !== false) for (let i = 0; i < ativos.length; i++) for (let j = i + 1; j < ativos.length; j++) { const a = ativos[i], b = ativos[j]; if (!S[a] || !S[b]) continue; const dd = dist(S[a], S[b]);
    if (dd < 18) { if (rIdx(R[a]) > r4 || rIdx(R[b]) > r4) { if (aberto[a] || aberto[b]) { f[a] = Math.min(f[a], cfg.prox_fator); f[b] = Math.min(f[b], cfg.prox_fator); } else { if (rIdx(R[a]) > r4) R[a] = 'R5'; if (rIdx(R[b]) > r4) R[b] = 'R5'; } } }
    else if (dd < 23) { if (rIdx(R[b]) >= rIdx('R6') && rIdx(R[a]) < rIdx('R6')) R[a] = 'R2'; else if (rIdx(R[a]) >= rIdx('R6') && rIdx(R[b]) < rIdx('R6')) R[b] = 'R2'; } }
  return { R, f, modo };
}
function v2Div(cfg, dbm) {   // divisor do raio a partir do limiar REALMENTE aplicado no sensor
  let best = null; for (const r of R_ORDER) { const d = Math.abs(cfg.raios[r].dbm - dbm); if (!best || d < best.d) best = { r, d }; } return { r: best.r, div: cfg.raios[best.r].div };
}
function v2Ruido(cfg, id, thr, rDef) {   // t494u: ruído de fundo F(r) = F_ref × (r / r_ref)^expoente, r = raio do limiar REALMENTE aplicado
  const F = (cfg.ruido || {})[id]; if (!F) return 0; const r = thr != null ? v2Div(cfg, thr).r : (rDef || 'R2'), m = (cfg.raios[r] || { m: 5 }).m;
  return Math.round(F.dev * Math.pow(m / F.ref_m, cfg.ruido_expoente || 1.36) * 100) / 100;
}
function partilharInt(exact, T) {   // maior resto: soma exatamente T
  const ids = Object.keys(exact), fl = Object.fromEntries(ids.map(i => [i, Math.floor(exact[i])])); let rest = T - ids.reduce((s, i) => s + fl[i], 0);
  for (const i of ids.slice().sort((a, b) => (exact[b] - fl[b]) - (exact[a] - fl[a]))) { if (rest <= 0) break; fl[i]++; rest--; } return fl;
}
// núcleo puro (testável): estado dos sensores + histórico por minuto → resultado
// t507u: contagem antiga dentro da tolerância (30 min): o sensor continua ativo, mas o peso da zona decai — 1 até 2 min, depois linear até 0,25 aos 30 min; renormaliza para 100 %
function v2Envelhece(w, estado, cfg) { return { ...w }; }   // t520u: sensor dentro da tolerância de 30 min = ativo com o peso inteiro (sem decaimento por idade); fora dos 30 min sai dos ativos e o peso passa aos vizinhos
function v2Core(cfg, reg, now, st, hist, off) {
  // st: { id: {age_s, thr, vals[], n180, z180, enter_ts, last_ts} }; hist: [{sensor_id, minute, clean, thr_dbm}] ordenado; off: ids desativados pelo administrador
  const S = cfg.sensores, estado = {}, clean = {}, ativos = [];
  for (const id of V2_IDS) {
    const x = st[id];
    if ((off || []).includes(id)) { estado[id] = { estado: 'desativado' }; continue; }
    if (!x) { estado[id] = { estado: 'por_instalar' }; continue; }
    const age = Math.round(x.age_s);
    if (age > cfg.tol_s) { estado[id] = { estado: 'sem_sinal', idade_s: age, ultimo: x.last_ts }; continue; }
    let c = geoTrim(x.vals || []);
    if (c == null) {   // sem contagens válidas: zero só no Encerrado ou com ≥10 zeros seguidos em 180 s
      if (reg.id === 'encerrado' || (x.n180 >= 10 && x.z180 === x.n180)) c = 0;
      else { const h = hist.filter(r => r.sensor_id === id && r.clean != null).pop(); c = h ? Number(h.clean) : null; }
    }
    estado[id] = { estado: age <= cfg.fraco_s ? 'ativo' : 'fraco', idade_s: age, subtitulo: age <= cfg.fraco_s ? null : 'sinal fraco · há ' + age + ' s', ultimo: x.last_ts };
    if (c != null) { clean[id] = c; ativos.push(id); } else estado[id].subtitulo = 'sem contagem válida';
  }
  const out = { ok: ativos.length > 0, ativos, estado, clean, regime: reg.id, motivo: reg.motivo };
  const rg = cfg.regimes[reg.id];
  const rd = v2Radii(cfg, rg, ativos); out.raios = rd.R; out.falha = rd.modo; out.prox = rd.f;
  const alvo = v2Envelhece(v2Pesos(rg.B, ativos, cfg), estado, cfg); out.w_alvo = alvo;
  // rampa 5–10 min: entradas/saídas recentes mudam os pesos aos poucos (o peso mostrado é o alvo; o usado no total sobe/desce em rampa)
  const rampa = cfg.rampa_min * 60e3, ev = [];
  for (const id of V2_IDS) { const x = st[id]; if (!x) continue; if (ativos.includes(id)) { const e = Date.parse(x.enter_ts); if (e && now - e < rampa && now - e > 0 && (x.age_s < cfg.tol_s)) ev.push({ t: e, id, tipo: 'entra' }); } else if (estado[id].estado === 'sem_sinal') { const e = Date.parse(x.last_ts) + cfg.tol_s * 1000; if (now - e < rampa && now - e >= 0 && clean_hist(hist, id) != null) ev.push({ t: e, id, tipo: 'sai' }); } }
  ev.sort((a, b) => a.t - b.t);
  let set = new Set(ativos); for (const e of ev) { if (e.tipo === 'entra') set.delete(e.id); else set.add(e.id); }
  let W = v2Pesos(rg.B, [...set], cfg);
  for (const e of ev) { if (e.tipo === 'entra') set.add(e.id); else set.delete(e.id); const Wn = v2Pesos(rg.B, [...set], cfg), a = clampV((now - e.t) / rampa, 0, 1), M = {}; for (const id of new Set([...Object.keys(W), ...Object.keys(Wn)])) M[id] = (W[id] || 0) * (1 - a) + (Wn[id] || 0) * a; W = M; }
  const wuso = ev.length ? v2Envelhece(W, estado, cfg) : alvo; out.w_uso = wuso; out.rampa = ev.map(e => ({ id: e.id, tipo: e.tipo, seg: Math.round((now - e.t) / 1000) }));
  const pess = id => { const thr = V2_THR_DEV && V2_THR_DEV[id] != null ? V2_THR_DEV[id] : (st[id] ? st[id].thr : null), d = thr != null ? v2Div(cfg, thr) : { r: rg.R[id], div: cfg.raios[rg.R[id]].div }; const ru = v2Ruido(cfg, id, thr, d.r); return { v: Math.max(0, (clean_of(id) ?? 0) - ru) * S[id].ganho * (rd.f[id] || 1) / (d.div * rg.div_onda), r: d.r, div: d.div, ruido: ru }; };
  const cl = {}; const clean_of = id => (clean[id] != null ? clean[id] : clean_hist(hist, id));
  out.pess = {}; out.div_raio = {};
  for (const id of Object.keys(wuso)) { const p = pess(id); out.pess[id] = p.v; out.div_raio[id] = { r: p.r, div: p.div, ruido: p.ruido }; }
  for (const id of ativos) if (!(id in out.pess)) { const p = pess(id); out.pess[id] = p.v; out.div_raio[id] = { r: p.r, div: p.div, ruido: p.ruido }; }
  out.media = Object.keys(wuso).reduce((s, id) => s + wuso[id] * (out.pess[id] || 0), 0);
  out.total_bruto = out.media * rg.k;
  return out;
}
function clean_hist(hist, id) { const h = (hist || []).filter(r => r.sensor_id === id && r.clean != null).pop(); return h ? Number(h.clean) : null; }
// ---- integração: dados reais → núcleo → travões, histerese, CONTA ----
const v2Cache = { t: 0, v: null };
let V2_THR_DEV = null;   // t507u: limiar que cada sensor REPORTA na última leitura (≤ 30 min); o motor usa-o para raio, divisor e ruído
function v2Cfg(cfgRowsAll) { const all = (cfgRowsAll || []).find(r => r.scope === 'all') || {}; const e = extra(all);
  const novos = (cfgRowsAll || []).filter(r => r.scope === 'sensor' && SID.test(r.key) && !V2_BASE_IDS.includes(r.key)).map(r => r.key).sort(); V2_IDS = [...V2_BASE_IDS, ...novos];
  const base = JSON.parse(JSON.stringify(V2_DEF)); for (const id of novos) { const r = cfgRowsAll.find(x => x.scope === 'sensor' && x.key === id) || {}; base.sensores[id] = { x: clampV(nz(r.x_m, 74), 0, 148), y: clampV(nz(r.y_m, 20), 0, 40), z: clampV(nz(r.z_m, 3.5), 0, 20), ganho: 1 }; }
  return { cfg: v2Merge(base, e.v2), forcado: (e.meta && e.meta.regime_forcado_v2) || e.v2_forcado || null, e }; }
const pessoaMin = (cfg, rg, id, c, thr, f) => { const d = thr != null ? v2Div(cfg, thr) : { div: cfg.raios[rg.R[id] || 'R2'].div }; return Math.max(0, c - v2Ruido(cfg, id, thr, rg.R[id] || 'R2')) * cfg.sensores[id].ganho * (f || 1) / (d.div * rg.div_onda); };
// t529u: rampa de regime — k_eff (k ÷ onda) passa a média móvel de 15 min dos regimes dos últimos 15 minutos (sem degraus de ×2,2)
const V2_RAMPA_REG_MIN = 15, V2_TRAV_PCT = 0.05, V2_TRAV_PCT_SUST = 0.07, V2_TRAV_MIN_ABS = 2, V2_TRAV_MIN_ABS_SUST = 3, V2_TRAV_S_ABS = 0.3, V2_ALFA_MEDIDA = 0.4;
let v2KeffMemo = { cfg: null, m: new Map(), d: new Map() };
const V2_BETA_REGIME = 0.3;   // t533u: peso do regime no k_eff (0 = só a média do dia, 1 = regime puro)
function v2KeffRaw(cfg, km, cal, forcado) { if (v2KeffMemo.cfg !== cfg) v2KeffMemo = { cfg, m: new Map(), d: new Map() }; let h = v2KeffMemo.m.get(km); if (h == null) { const id = v2Regime(cfg, km * 60000, cal, forcado).id, rg = cfg.regimes[id]; h = [rg.k / (rg.div_onda || 1), id]; v2KeffMemo.m.set(km, h); } return h; }
function v2KeffDia(cfg, km, cal, forcado) {   // média do k_eff nas horas de abertura do dia (Lisboa = UTC em dez/jan)
  const dia = new Date(km * 60000).toISOString().slice(0, 10); if (!v2KeffMemo.d) v2KeffMemo.d = new Map(); let v = v2KeffMemo.d.get(dia); if (v != null) return v;
  const di = (typeof PL_DIAS !== 'undefined' && PL_DIAS[dia]) || null, a = di && di.a ? di.a : [10, 19]; let s = 0, n = 0;
  for (let h = a[0]; h < a[1]; h += 1 / 6) { const kmh = Math.floor((Date.parse(dia + 'T00:00:00Z') + h * 3600e3) / 60000), [ke, id] = v2KeffRaw(cfg, kmh, cal, forcado); if (id !== 'encerrado') { s += ke; n++; } }
  v = n ? s / n : 0; v2KeffMemo.d.set(dia, v); return v; }
function v2Keff(cfg, km, cal, forcado) { const [ke, id] = v2KeffRaw(cfg, km, cal, forcado); if (id === 'encerrado') return ke; const kd = v2KeffDia(cfg, km, cal, forcado); return kd > 0 ? Math.pow(kd, 1 - V2_BETA_REGIME) * Math.pow(ke, V2_BETA_REGIME) : ke; }
function v2RampaReg(cfg, t, cal, forcado) { const km = Math.floor(t / 60000), cur = v2KeffRaw(cfg, km, cal, forcado)[0]; let s = 0; for (let j = 0; j < V2_RAMPA_REG_MIN; j++) s += v2Keff(cfg, km - j, cal, forcado); return cur > 0 ? (s / V2_RAMPA_REG_MIN) / cur : 1; }
// t529u: travão global único — ±5 %/min (mín. 2 pessoas); depois de 3 minutos seguidos limitados no mesmo sentido abre para ±7 % (ajuntamento real)
function v2TravLim(prevT, nd, trav_alarga) { const p = nd >= trav_alarga ? V2_TRAV_PCT_SUST : V2_TRAV_PCT, d = Math.max(nd >= trav_alarga ? V2_TRAV_MIN_ABS_SUST : V2_TRAV_MIN_ABS, prevT * p); return [prevT - d, prevT + d]; }
function v2Cadeia(cfg, cal, forcado, hist, extraPt, fmap) {   // reproduz os últimos minutos com travões [×0.88,×1.12] por sensor e [×0.93,×1.07] global
  const mins = [...new Set(hist.map(r => r.minute))].sort(), serie = []; let prevS = {}, prevT = null, prevInt = null, dir = 0, nd = 0, ultM = null, prevDO = null;
  const linhas = mins.map(m => ({ m, rows: hist.filter(r => r.minute === m && r.clean != null && r.estado !== 'sem_sinal') }));
  if (extraPt) linhas.push(extraPt);
  for (const L of linhas) {
    const t = Date.parse(L.m); if (ultM != null && t - ultM > 4 * 60e3) { prevS = {}; prevT = null; dir = 0; nd = 0; } ultM = t;
    const reg = v2Regime(cfg, t, cal, forcado), rg = cfg.regimes[reg.id], ids = L.rows.map(r => r.sensor_id).filter(i => V2_IDS.includes(i));
    if (!ids.length) continue;
    if (prevDO != null && prevDO !== rg.div_onda) for (const k of Object.keys(prevS)) prevS[k] *= prevDO / rg.div_onda;   // t531u: mesma escala antes do travão
    const W = v2Pesos(rg.B, ids, cfg), ps = {}; let media = 0;
    for (const r of L.rows) { if (!V2_IDS.includes(r.sensor_id)) continue; let p = pessoaMin(cfg, rg, r.sensor_id, Number(r.clean), r.thr_dbm, fmap ? fmap[r.sensor_id] : 1); if (prevS[r.sensor_id] != null && prevS[r.sensor_id] > 0.5) p = clampV(p, Math.min(prevS[r.sensor_id] * cfg.trav_sensor[0], prevS[r.sensor_id] - V2_TRAV_S_ABS), Math.max(prevS[r.sensor_id] * cfg.trav_sensor[1], prevS[r.sensor_id] + V2_TRAV_S_ABS)); ps[r.sensor_id] = p; media += W[r.sensor_id] * p; }
    let T = media * rg.k * v2RampaReg(cfg, t, cal, forcado);
    if (prevT != null && prevT >= 3) { const [lo, hi] = v2TravLim(prevT, nd, cfg.trav_alarga); const T2 = clampV(T, lo, hi); dir = T2 > T + 1e-9 ? (dir <= 0 ? -1 : dir) : T2 < T - 1e-9 ? 1 : 0; nd = T2 !== T ? (Math.sign(T - T2) === Math.sign(dir || 1) ? nd + 1 : 1) : 0; T = T2; }
    let I = prevInt == null || Math.abs(T - prevInt) > 0.5 + cfg.hist ? Math.round(T) : prevInt; if (prevInt != null && prevT != null) { const c = Math.max(2, Math.floor(prevInt * 0.07)); I = clampV(I, prevInt - c, prevInt + c); }   // t533u
    prevS = ps; prevT = T; prevInt = I; prevDO = rg.div_onda; serie.push({ t, T, I, reg: reg.id, n: ids.length });
  }
  return { serie, prevS, prevT, prevInt, nd, prevDO };
}
async function v2Engine(cfgAll, cal, nowMs, passado) {
  if (!passado && v2Cache.v && Date.now() - v2Cache.t < 4000) return v2Cache.v;
  const { cfg, forcado } = v2Cfg(cfgAll);
  if (!cfg.on) return { ok: false, off: true };
  const now = nowMs || Date.now(), reg = v2Regime(cfg, now, cal, forcado), rg = cfg.regimes[reg.id];
  const [st, hist] = await Promise.all([sb('rpc/v2_state', { method: 'POST', body: JSON.stringify(passado ? { p_at: new Date(now).toISOString() } : {}) }), sb('smart_clean_1m?select=sensor_id,minute,clean,thr_dbm,estado&minute=gte.' + new Date(now - 25 * 60e3).toISOString() + '&minute=lte.' + new Date(now).toISOString() + '&order=minute.asc&limit=400')]);
  const off = (cfgAll || []).filter(r => r.scope === 'sensor' && extra(r).ativo === false).map(r => r.key);
  const o = v2Core(cfg, reg, now, st || {}, hist || [], off); o.cfg = cfg; o.regime_nome = rg.nome; o.k = rg.k; o.k_origem = rg.k_origem || null; o.div_onda = rg.div_onda; o.pesos_cfg_B = rg.B;
  if (!o.ok) { o.total = 0; o.total_int = 0; o.total_min = 0; o.total_max = 0; o.conta = {}; o.offline = true; if (!passado) { v2Cache.t = Date.now(); v2Cache.v = o; } return o; }
  // travões sobre a série dos minutos anteriores + ponto atual
  const mAtual = new Date(Math.floor(now / 60000) * 60000).toISOString();
  const prev = (hist || []).filter(r => r.minute < mAtual && (passado || !V2_THR_DEV || V2_THR_DEV[r.sensor_id] == null || Number(r.thr_dbm) === V2_THR_DEV[r.sensor_id]));   // t507u: travões e média só com minutos do limiar atual (sem herdar a calibração anterior)
  const ch = v2Cadeia(cfg, cal, forcado, prev, null, o.prox);
  let media = 0; const ps = {}; const fDO = ch.prevDO ? ch.prevDO / rg.div_onda : 1;   // t531u
  for (const id of Object.keys(o.w_uso)) { let p = o.pess[id] || 0; if (ch.prevS[id] != null && ch.prevS[id] > 0.5 && now - Date.parse(prev[prev.length - 1]?.minute || 0) < 4 * 60e3) { const q = ch.prevS[id] * fDO; p = clampV(p, Math.min(q * cfg.trav_sensor[0], q - V2_TRAV_S_ABS), Math.max(q * cfg.trav_sensor[1], q + V2_TRAV_S_ABS)); } ps[id] = p; media += o.w_uso[id] * p; }
  const rampaReg = v2RampaReg(cfg, now, cal, forcado); let T = media * rg.k * rampaReg; const fresh = ch.prevT != null && now - Date.parse(prev[prev.length - 1]?.minute || 0) < 4 * 60e3;
  let travado = null;
  if (fresh && ch.prevT >= 3) {   // t494u: travões multiplicativos não prendem em zero (com o ruído subtraído, a noite chega a 0)
    const [lo, hi] = v2TravLim(ch.prevT, ch.nd, cfg.trav_alarga); const T2 = clampV(T, lo, hi); if (T2 !== T) travado = T2 < T ? 'sobe limitada' : 'desce limitada'; T = T2; }
  const sm5 = ch.serie.slice(-4).map(x => x.T).concat([T]); const p5 = sm5.reduce((a, b) => a + b, 0) / sm5.length;
  if (o.falha.n_inativos >= 5 && o.falha.n_inativos <= 6 && ch.serie.length >= 2) { const lo = p5 * cfg.falha_clamp[0], hi = p5 * cfg.falha_clamp[1]; const T3 = clampV(T, lo, hi); if (T3 !== T) travado = 'limite de falha'; T = T3; }
  let I = ch.prevInt == null || !fresh || Math.abs(T - ch.prevInt) > 0.5 + cfg.hist ? Math.round(T) : ch.prevInt; if (ch.prevInt != null && fresh) { const c = Math.max(2, Math.floor(ch.prevInt * 0.07)); I = clampV(I, ch.prevInt - c, ch.prevInt + c); }   // t533u: degrau inteiro ≤ 7 %
  const lim = (pick) => Object.keys(o.w_uso).reduce((s, id) => { const x = (st && st[id] ? st[id].vals : []).filter(v => v > 0); const v = x.length ? pick(...x) : (o.clean[id] || 0); return s + o.w_uso[id] * pessoaMin(cfg, rg, id, v, V2_THR_DEV && V2_THR_DEV[id] != null ? V2_THR_DEV[id] : (st && st[id] ? st[id].thr : null), o.prox[id]); }, 0) * rg.k * rampaReg;
  o.total = T; o.k_rampa = Math.round(rampaReg * 1000) / 1000; o.total_int = I; o.total_min = Math.min(Math.round(lim(Math.min)), I); o.total_max = Math.max(Math.round(lim(Math.max)), I);
  o.p5 = p5; o.travado = travado; o.pess = ps; o.media = media;
  const contrib = Object.fromEntries(o.ativos.map(id => [id, (o.w_uso[id] || 0) * (ps[id] ?? 0)])), sC = Object.values(contrib).reduce((a, b) => a + b, 0);   // t494u: a zona recebe a parte que o seu sensor realmente contribui
  o.eventos_locais = []; { const raw = {}; let sR = 0; const mA = new Date(Math.floor(now / 60000) * 60000).toISOString();
    const minsP = [...new Set((hist || []).filter(r => r.minute < mA && r.clean != null).map(r => r.minute))].sort().slice(-(cfg.evento_min_sust - 1));
    const quotaMin = m => { const rows = (hist || []).filter(r => r.minute === m && r.clean != null && o.ativos.includes(r.sensor_id)); const c = {}; let t = 0; for (const r of rows) { const v = (o.w_alvo[r.sensor_id] || 0) * pessoaMin(cfg, rg, r.sensor_id, Number(r.clean), r.thr_dbm, 1); c[r.sensor_id] = (c[r.sensor_id] || 0) + v; t += v; } return t > 0 ? Object.fromEntries(Object.entries(c).map(([id, v]) => [id, v / t])) : {}; };
    const qs = minsP.map(quotaMin);
    for (const id of o.ativos) { const w = o.w_alvo[id] || 0, c = sC > 0 ? contrib[id] / sC : w, rho = w > 0 ? c / w : 1;
      const claro = q => w > 0 && q / w >= cfg.evento_rho && q >= cfg.evento_min_quota;
      const ev = claro(c) && qs.length >= cfg.evento_min_sust - 1 && qs.every(q => claro(q[id] || 0));   // t514u: evento local claro = quota real ≥ 3× a quota B e ≥ 30 % do total, sustentado 5 min seguidos (incl. o atual)
      if (ev) o.eventos_locais.push(id); raw[id] = ev ? c : (1 - V2_ALFA_MEDIDA) * w + V2_ALFA_MEDIDA * c; void rho; sR += raw[id]; }   // t529u: 60 % hierarquia B + 40 % quota medida; evento claro → só a quota medida
    o.partilha = sR > 0 ? Object.fromEntries(Object.entries(raw).map(([id, v]) => [id, v / sR])) : o.w_alvo; }   // t514u: hierarquia B (07, 03) com banda ×0,9–×1,1
  o.conta = partilharInt(Object.fromEntries(o.ativos.map(id => [id, I * (o.partilha[id] || 0)])), I);
  if (!passado) { v2Cache.t = Date.now(); v2Cache.v = o; } return o;
}
function v2Overlay(sensors, pef, v2) {   // sobrepõe estado, pesos, contagens e raio/limiar pretendidos
  const cfg = v2.cfg;
  for (const s of sensors) {
    const id = s.sensor_id, e = v2.estado[id] || { estado: 'por_instalar' }, on = v2.ativos.includes(id);
    const rs = s.wifi && s.wifi.ap_rssi != null ? Number(s.wifi.ap_rssi) : (s.last && s.last.ap_rssi != null ? Number(s.last.ap_rssi) : null);
    // idade do ecrã = último contacto em /live (festival_sensor_readings), não a do motor (raw_sensor_ticks, pode ir atrás)
    const ageLive = s.age_s != null ? Math.round(s.age_s) : (e.idade_s ?? null);
    const semCont = e.subtitulo && String(e.subtitulo).indexOf('sem contagem') >= 0;
    if (e.estado === 'por_instalar' && ageLive != null && ageLive < 6 * 3600 && !s.desativado) e.estado = 'sem_sinal';   // t529u: mesma regra que /live (6 h)
    if (ageLive != null && (e.estado === 'ativo' || e.estado === 'fraco' || e.estado === 'sem_sinal')) {
      if (ageLive <= cfg.tol_s) {
        e.estado = ageLive <= cfg.fraco_s ? 'ativo' : 'fraco';
        e.idade_s = ageLive;
        if (e.estado === 'fraco') e.subtitulo = (rs != null && rs < -85 ? 'sinal fraco · ' + rs + ' dBm' : 'a ligar') + ' · há ' + ageLive + ' s';
        else if (rs != null && rs < -85) e.subtitulo = 'sinal fraco · ' + rs + ' dBm';
        else if (!semCont) e.subtitulo = null;
        if (semCont && e.estado === 'ativo') e.subtitulo = 'sem contagem válida';
      } else { e.estado = 'sem_sinal'; e.idade_s = ageLive; e.subtitulo = null; }
    }
    const Bv = v2.pesos_cfg_B || [], Bs = V2_IDS.reduce((a, x) => a + bOf(Bv, x), 0) || 1, divR = v2.div_raio[id] ? v2.div_raio[id].div : null;
    const zonaReal = v2.pess[id] != null && Bv.length ? v2.pess[id] * v2.k * bOf(Bv, id) / Bs : null;
    const Ls = s.last || {}, devB = Ls.wifi != null || Ls.ble != null ? Math.max(Number(Ls.wifi) || 0, Number(Ls.ble) || 0) : null;
    s.v2_passos = v2.clean[id] != null ? { leitura_ts: Ls.ts || null, wifi: Ls.wifi ?? null, bt: Ls.ble ?? null, dispositivos: devB, ruido: v2.div_raio[id] && v2.div_raio[id].ruido != null ? v2.div_raio[id].ruido : 0, contagem_limpa: Math.round(v2.clean[id] * 10) / 10, div_raio: divR, raio: v2.div_raio[id] ? v2.div_raio[id].r : null, div_onda: v2.div_onda, ganho: cfg.sensores[id] ? cfg.sensores[id].ganho : 1, f_prox: Math.round(((v2.prox || {})[id] || 1) * 1000) / 1000,
      pess_zona: v2.pess[id] != null ? Math.round(v2.pess[id] * 100) / 100 : null, w_uso_pct: Math.round((v2.w_uso[id] || 0) * 1000) / 10, k: v2.k, zona_real: zonaReal != null ? Math.round(zonaReal * 10) / 10 : null } : null;
    s.v2 = { estado: e.estado, subtitulo: e.subtitulo || null, idade_s: e.idade_s ?? null, zona_real: zonaReal, raio: v2.raios[id], conta: v2.conta[id] || 0, peso_uso_pct: Math.round((v2.w_uso[id] || 0) * 1000) / 10, pess_zona: v2.pess[id] != null ? Math.round(v2.pess[id] * 10) / 10 : null, clean: v2.clean[id] != null ? Math.round(v2.clean[id] * 10) / 10 : null, div_raio: v2.div_raio[id] || null };
    const envia = e.estado === 'ativo' || e.estado === 'fraco';   // a enviar, mesmo sem contagem válida: continua visível como ligado (peso 0 %)
    s.online = on || envia; s.estado = on || envia ? 'ligado' : e.estado === 'sem_sinal' ? 'caiu' : e.estado;
    s.peso = v2.w_alvo[id] || 0; s.peso_efetivo_pct = 0; s.contributo = v2.conta[id] || 0; s.pessoas = on ? (v2.conta[id] || 0) : 0; s.pessoas_ultimo = s.pessoas; s.pessoas_legado = undefined;   // um só número por sensor: CONTA (soma exatamente o total)
    const R = cfg.raios[v2.raios[id]]; if (R) { s.radius_m = R.m; s.thr_dbm = R.dbm; }
    const c = withVer({ thr_dbm: s.thr_dbm, window_s: s.window_s, radius_m: s.radius_m, gain_base: s.gain_base, offset: s.offset, lat: s.lat, lon: s.lon, z_m: s.z_m, sniff_s: s.sniff_s });
    s.cfg_ver = c.cfg_ver; s.cfg_sincronizada = s.cfg_applied != null ? s.cfg_applied === s.cfg_ver : null;
  }
  const pcts = pctInt(Object.fromEntries(v2.ativos.map(id => [id, v2.w_alvo[id]])));
  for (const id of Object.keys(pef)) pef[id] = pcts[id] || 0;
  for (const s of sensors) s.peso_efetivo_pct = pef[s.sensor_id] || 0;
}
// ---- configuração (escrita validada, com reversão), tick oficial de 5 min e recozimento simulado (SA) ----
function v2Folhas(o, pre = '') { const r = []; if (o && typeof o === 'object' && !Array.isArray(o)) { for (const [k, v] of Object.entries(o)) r.push(...v2Folhas(v, pre + k + '.')); } else if (Array.isArray(o)) o.forEach((v, i) => r.push([pre + i, v])); else r.push([pre.slice(0, -1), o]); return r; }
function v2Get(o, path) { return path.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function v2DeepMerge(a, b) { const o = JSON.parse(JSON.stringify(a || {})); const f = (x, y) => { for (const [k, v] of Object.entries(y)) { if (v && typeof v === 'object' && !Array.isArray(v)) { x[k] = x[k] && typeof x[k] === 'object' && !Array.isArray(x[k]) ? x[k] : {}; f(x[k], v); } else x[k] = v; } }; f(o, b); return o; }
async function v2Gravar(b) {
  const cfgAll = await cfgRows(), all = cfgAll.find(r => r.scope === 'all') || { scope: 'all', key: '*' }, e = extra(all), agora = new Date().toISOString();
  let novo, texto;
  if (b.reverter === true) { if (!e.v2_anterior) return json(200, { ok: false, texto: 'Não há versão anterior para repor' }); novo = e.v2_anterior.v2 || null; texto = 'v2: reposta a versão anterior'; }
  else if (b.limpar === true) { novo = null; texto = 'v2: valores de fábrica repostos'; }
  else if (b.aceitar_sa === true) { const p = e.v2_sa && e.v2_sa.proposta; if (!p || !p.ganhos) return json(200, { ok: false, texto: 'Não há proposta para aceitar' }); novo = v2DeepMerge(e.v2 || {}, { sensores: Object.fromEntries(Object.entries(p.ganhos).map(([id, g]) => [id, { ganho: g }])) }); texto = 'v2: proposta SA aceite (' + Object.keys(p.ganhos).length + ' ganhos)'; }
  else if (b.set && typeof b.set === 'object') {
    const cand = v2DeepMerge(e.v2 || {}, b.set), res = v2Merge(V2_DEF, cand), erros = [];
    for (const [p, v] of v2Folhas(b.set)) { const r = v2Get(res, p); if (typeof v === 'boolean') { if (r !== v) erros.push(p); } else if (typeof v === 'string') { if (r !== v) erros.push(p); } else if (!(Number.isFinite(Number(v)) && Math.abs(Number(r) - Number(v)) < 1e-9)) erros.push(p); }
    if (erros.length) return json(400, { ok: false, error: 'v2', texto: 'não gravado: fora dos limites ou inválido → ' + erros.slice(0, 6).join(', '), campos: erros });
    novo = cand; texto = 'v2: ' + v2Folhas(b.set).map(x => x[0]).slice(0, 5).join(', ') + (v2Folhas(b.set).length > 5 ? '…' : '') + ' gravado';
  } else if (b.forcar_regime !== undefined) {
    if (b.forcar_regime === null) { delete e.v2_forcado; texto = 'v2: regime volta ao automático'; } else { const id = String(b.forcar_regime.id || ''); if (!V2_DEF.regimes[id]) return json(400, { ok: false, texto: 'regime inválido' }); e.v2_forcado = { id, ate: new Date(Date.now() + clampV(Number(b.forcar_regime.min) || 30, 1, 240) * 60e3).toISOString() }; texto = 'v2: regime ' + V2_DEF.regimes[id].nome + ' forçado'; }
    await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: agora }); await logHist({ tipo: 'v2', texto }); v2Cache.t = 0; return json(200, { ok: true, texto });
  } else return json(400, { ok: false, texto: 'pedido v2 vazio' });
  e.v2_anterior = { t: agora, v2: e.v2 || null }; if (novo === null) delete e.v2; else e.v2 = novo;
  await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: agora }); await logHist({ tipo: 'v2', texto }); v2Cache.t = 0;
  return json(200, { ok: true, texto: texto + ' ✓', v2: v2Merge(V2_DEF, e.v2) });
}
async function v2Rota(req) {
  const cfgAll = await cfgRows(), { cfg, e, forcado } = v2Cfg(cfgAll), cal = await calRows().catch(() => []);
  const at = new URL(req.url).searchParams.get('at'), o = await v2Engine(cfgAll, cal, at ? Date.parse(at) : null, !!at);
  const slim = o && o.ok !== undefined ? { ...o, cfg: undefined } : o;
  return json(200, { api: VERSAO, config: cfg, override: e.v2 || {}, tem_anterior: !!e.v2_anterior, forcado: forcado && Date.parse(forcado.ate) > Date.now() ? forcado : null, padrao: V2_DEF, regime_ids: Object.keys(V2_DEF.regimes), estado: slim, sa: e.v2_sa || null });
}
let tick5T = 0;
async function v2Tick5(atMs) {
  const cfgAll = await cfgRows(), cal = await calRows().catch(() => []), now = atMs || Date.now(), b = new Date(Math.floor(now / 300e3) * 300e3).toISOString();
  const o = await v2Engine(cfgAll, cal, now, !!atMs); if (!o.ok) return { ok: true, escrito: false, motivo: 'sem sensores ativos' };
  const row = { bucket: b, regime: o.regime, total: Math.round(o.total * 100) / 100, total_int: o.total_int, p5: Math.round(o.p5 * 100) / 100, ativos: o.ativos.length, pesos: o.w_alvo, conta: o.conta, parametros: { raios: o.raios, regra: o.falha.regra, k: o.k, div_onda: o.div_onda, travado: o.travado, estados: Object.fromEntries(Object.entries(o.estado).map(([k, v]) => [k, v.estado])) } };
  await sb('official_plaza_5m?on_conflict=bucket', { method: 'POST', body: JSON.stringify([row]), headers: { Prefer: 'resolution=merge-duplicates' } });
  return { ok: true, escrito: true, bucket: b, total_int: o.total_int, ativos: o.ativos.length };
}
function prng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
async function v2Sa(forca) {
  const cfgAll = await cfgRows(), { cfg, e, forcado } = v2Cfg(cfgAll), cal = await calRows().catch(() => []), all = cfgAll.find(r => r.scope === 'all') || { scope: 'all', key: '*' };
  if (!forca && e.v2_sa && e.v2_sa.t && Date.now() - Date.parse(e.v2_sa.t) < 10 * 60e3) return { ok: true, pulado: true, motivo: 'corrida há menos de 10 min' };
  const desde = new Date(Date.now() - 3 * 3600e3).toISOString();
  const rows = []; for (let off = 0; off < 5000; off += 1000) { const pg = await sb('smart_clean_1m?select=sensor_id,minute,clean,thr_dbm&clean=not.is.null&estado=neq.sem_sinal&minute=gte.' + desde + '&order=minute.asc&limit=1000&offset=' + off); rows.push(...(pg || [])); if (!pg || pg.length < 1000) break; }
  const mm = new Map();   // minuto → sensor → contagem limpa (média geométrica aparada já calculada em smart_clean_1m)
  for (const r of rows) { if (!(Number(r.clean) > 0) || !V2_IDS.includes(r.sensor_id)) continue; const k = Math.floor(Date.parse(r.minute) / 60000); if (!mm.has(k)) mm.set(k, {}); mm.get(k)[r.sensor_id] = { l: [Math.log(Number(r.clean))], thr: r.thr_dbm }; }
  const ks = [...mm.keys()].sort((a, b) => a - b), pts = [];
  for (const k of ks) { const x = mm.get(k), ids = Object.keys(x); if (ids.length < 2) continue; const t = k * 60000, reg = v2Regime(cfg, t, cal, forcado), rg = cfg.regimes[reg.id], W = v2Pesos(rg.B, ids, cfg); pts.push({ k, reg: reg.id, ids, c: ids.map(i => Math.exp(x[i].l.reduce((a, b) => a + b, 0) / x[i].l.length) / (v2Div(cfg, x[i].thr).div * rg.div_onda)), w: ids.map(i => W[i]), K: rg.k }); }
  if (pts.length < 30) { const r = { t: new Date().toISOString(), n: pts.length, texto: 'dados insuficientes (' + pts.length + ' minutos com ≥2 sensores)' }; const ee = extra(all); ee.v2_sa = { t: r.t, ultima: r }; await upsert({ scope: 'all', key: '*', nota: JSON.stringify(ee), updated_at: new Date().toISOString() }); return { ok: true, proposta: null, ...r }; }
  const g0 = Object.fromEntries(V2_IDS.map(i => [i, cfg.sensores[i].ganho]));
  const J = (g) => { let s = 0, prev = null, pk = null, pi = ''; for (const p of pts) { let T = 0; for (let i = 0; i < p.ids.length; i++) T += p.w[i] * p.c[i] * (g[p.ids[i]] ?? 1); T *= p.K; const sig = p.ids.join(',') + '|' + p.reg; if (prev != null && p.k - pk <= 2 && T > 0 && prev > 0 && sig === pi) { const d = Math.log(T / prev); s += d * d; } prev = T; pk = p.k; pi = sig; } return s; };
  const rnd = prng(Math.floor(Date.now() / 3600e3)), lo = 0.7, hi = 1.4, ids = V2_IDS.filter(i => pts.some(p => p.ids.includes(i)));
  let g = { ...g0 }, Jc = J(g), best = { ...g }, Jb = Jc; const J0 = Jc;
  const norm = x => { const ls = ids.map(i => Math.log(x[i] / g0[i])), m = ls.reduce((a, b) => a + b, 0) / ids.length, o = {}; ids.forEach((i, j) => { o[i] = clampV(g0[i] * Math.exp(ls[j] - m), g0[i] * lo, g0[i] * hi); }); return o; };
  for (let it = 0; it < 1500; it++) {
    const T = 0.05 * Math.pow(0.001, it / 1500) * J0 + 1e-12, id = ids[Math.floor(rnd() * ids.length)], c = { ...g }; c[id] = clampV(c[id] * Math.exp((rnd() - 0.5) * 0.12), g0[id] * lo, g0[id] * hi);
    const cn = norm(c), Jn = J(cn); if (Jn < Jc || rnd() < Math.exp((Jc - Jn) / T)) { g = cn; Jc = Jn; if (Jc < Jb) { Jb = Jc; best = { ...g }; } }
  }
  const melhoria = J0 > 0 ? (J0 - Jb) / J0 : 0, ganhos = Object.fromEntries(ids.map(i => [i, Math.round(best[i] * 1000) / 1000]));
  // ganhos só dos sensores com dados; os restantes ficam como estão
  const proposta = melhoria >= 0.03 ? { t: new Date().toISOString(), ganhos, atuais: g0, J_antes: Math.round(J0 * 1e4) / 1e4, J_depois: Math.round(Jb * 1e4) / 1e4, melhoria_pct: Math.round(melhoria * 100), n_min: pts.length, limites: [lo, hi], texto: 'Ganhos que reduzem a oscilação do total em ' + Math.round(melhoria * 100) + ' % (' + pts.length + ' minutos)' } : null;
  const ee = extra(all); ee.v2_sa = { t: new Date().toISOString(), proposta, ultima: { n: pts.length, J0: Math.round(J0 * 1e4) / 1e4, J1: Math.round(Jb * 1e4) / 1e4, melhoria_pct: Math.round(melhoria * 100) } };
  await upsert({ scope: 'all', key: '*', nota: JSON.stringify(ee), updated_at: new Date().toISOString() });
  return { ok: true, proposta, ultima: ee.v2_sa.ultima };
}

// <<< V2_END

// ---------- relatório do passado ----------
const EVENTO_INI = '2026-12-05T00:00:00Z';
const aprox = n => { n = Math.round(n); if (n < 30) return String(n); if (n < 100) return String(Math.round(n / 5) * 5); return String(Math.round(n / 10) * 10); };
const umas = n => (n >= 30 ? 'umas ' : n >= 10 ? 'cerca de ' : '') + aprox(n);
const dmLx = t => { const [, m, d] = diaLx(t).split('-'); return Number(d) + '/' + Number(m); };
const hLx = t => Math.floor(minLx(t) / 60);
let relCache = { t: 0, v: null };
// t507u: RelatóriA a partir do motor oficial (official_plaza_5m) — rápido e igual ao total A publicado; substitui o destilar legado (lento, com o fator antigo)
async function distilOficial(desde, ate) {
  const rows = []; let d0 = desde.toISOString();
  for (let pg = 0; pg < 20; pg++) { const lote = (await sb(`official_plaza_5m?select=bucket,regime,total_int,ativos,conta&bucket=gt.${encodeURIComponent(d0)}&bucket=lte.${encodeURIComponent(ate.toISOString())}&order=bucket.asc&limit=1000`).catch(() => [])) || []; rows.push(...lote); if (lote.length < 1000) break; d0 = lote[lote.length - 1].bucket; }
  const H = {};
  for (const r of rows) { const t = new Date(Math.floor(Date.parse(r.bucket) / 3600e3) * 3600e3).toISOString(), o = H[t] = H[t] || { n: 0, s: 0, a: 0, reg: {}, z: {} }; o.n++; o.s += Number(r.total_int) || 0; o.a += Number(r.ativos) || 0; o.reg[r.regime] = (o.reg[r.regime] || 0) + 1; for (const [id, v] of Object.entries(r.conta || {})) (o.z[id] = o.z[id] || []).push(Number(v) || 0); }
  const total = [], linhas = [];
  for (const [t, o] of Object.entries(H).sort()) { total.push({ t, pessoas: o.s / o.n, sensores: Math.round(o.a / o.n), regime: Object.entries(o.reg).sort((a, b) => b[1] - a[1])[0][0] });
    for (const [id, a] of Object.entries(o.z)) { const m = a.reduce((x, y) => x + y, 0) / o.n; linhas.push({ t, sensor_id: id, pessoas: Math.round(m), contributo: m, n_leituras: a.length }); } }
  return { total, linhas, pts5: rows.map(r => ({ t: r.bucket, p: Number(r.total_int) || 0 })) };
}
async function relatorio(force) {
  if (!force && relCache.v && Date.now() - relCache.t < 45e3) return relCache.v;
  const ate = new Date(); const prim = (await sb('festival_sensor_readings?select=ts&raw->>test=is.null&order=ts.asc&limit=1').catch(() => null)) || []; const desde = prim[0] ? new Date(Math.min(Date.parse(prim[0].ts), Date.parse(EVENTO_INI))) : new Date(EVENTO_INI);
  const [cfg, cal, hr, dd, live] = await Promise.all([cfgRows(), calRows(), distilOficial(desde, ate), Promise.resolve(null), liveData(false)]);
  lerMeta(cfg);
  const dw = META.dwell_min, re = META.reentrada, vis = p => p * 60 / dw / re;
  const zonaDe = Object.fromEntries(live.sensors.map(s => [s.sensor_id, limpa(s.zona || s.grupo || s.sensor_id)]));
  const linhasT = {}; for (const l of hr.linhas) (linhasT[l.t] = linhasT[l.t] || []).push(l);
  const EV_DIA = '2026-12-05';
  const horasTodas = hr.total.map(x => { const ls = (linhasT[x.t] || []).slice().sort((a, b) => b.contributo - a.contributo); const top = ls[0]; return { t: x.t, dia: diaLx(x.t), h: hLx(x.t), pessoas: ni(x.pessoas), sensores: x.sensores, regime: x.regime, visitantes: vis(x.pessoas), zona: top && top.contributo > 0 ? { id: top.sensor_id, nome: zonaDe[top.sensor_id] } : null }; });
  const horas = horasTodas.filter(h => h.dia >= EV_DIA), horasInst = horasTodas.filter(h => h.dia < EV_DIA);
  const porDia = {}; for (const h of horas) (porDia[h.dia] = porDia[h.dia] || []).push(h);
  const dias = Object.keys(porDia).sort().map(d => { const hs = porDia[d]; const pico = hs.reduce((a, h) => h.pessoas > a.pessoas ? h : a, hs[0]); return { dia: d, rotulo: dmLx(hs[0].t), horas_com_dados: hs.length, media: ni(hs.reduce((a, h) => a + h.pessoas, 0) / hs.length), pico: pico.pessoas, hora_pico: pico.h, visitantes: ni(hs.reduce((a, h) => a + h.visitantes, 0)), visitantes_min: ni(hs.reduce((a, h) => a + h.visitantes, 0) * dw / Math.round(dw * 4 / 3)), visitantes_max: ni(hs.reduce((a, h) => a + h.visitantes, 0) * dw / Math.max(10, Math.round(dw * 2 / 3))) }; });
  // blocos do dia festivo (08h→08h do dia seguinte): total e valor por área, só com horas realmente gravadas
  const nowMs0 = Date.now();
  const BLOCOS = [[8, 10], [10, 12], [12, 15], [15, 17], [17, 19], [19, 21], [21, 24], [0, 4], [4, 8]];
  const antes = d => new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const fdDe = x => (hLx(x) < 8 ? antes(diaLx(x)) : diaLx(x));
  const bIdx = h => BLOCOS.findIndex(([a, z]) => h >= a && h < z);
  const acc = {};
  for (const x of horasTodas) { const fd = fdDe(x.t); if (fd < EV_DIA) continue; const bi = bIdx(x.h); ((acc[fd] = acc[fd] || {})[bi] = acc[fd][bi] || { hs: [], z: {} }).hs.push(x.pessoas); }
  for (const l of hr.linhas) { const fd = fdDe(l.t); if (fd < EV_DIA) continue; const bi = bIdx(hLx(l.t)); const o = acc[fd] && acc[fd][bi]; if (o) (o.z[l.sensor_id] = o.z[l.sensor_id] || []).push(l.pessoas); }
  const mdi = a => a.length ? ni(a.reduce((x, y) => x + y, 0) / a.length) : null;
  const rot = ([a, z]) => a + '–' + z;
  for (const d of dias) {
    const o = acc[d.dia]; if (!o) continue;
    const zd = {}; for (const b of Object.values(o)) for (const [id, v] of Object.entries(b.z)) (zd[id] = zd[id] || []).push(...v);
    const todas = Object.values(o).flatMap(b => b.hs);
    d.total_dia = { media: mdi(todas), pico: Math.max(...todas) };
    d.zonas_dia = live.sensors.map(s => ({ id: s.sensor_id, zona: zonaDe[s.sensor_id], media: mdi(zd[s.sensor_id] || []) }));
    d.blocos = BLOCOS.map((B, i) => { const b = o[i]; const comeca = new Date(Date.parse(d.dia + 'T00:00:00Z') + (B[0] < 8 ? 24 + B[0] : B[0]) * 3600e3).getTime() - 0; return b ? { id: rot(B), horas: b.hs.length, de_horas: B[1] - B[0], total: mdi(b.hs), pico: Math.max(...b.hs), zonas: live.sensors.map(s => ({ id: s.sensor_id, zona: zonaDe[s.sensor_id], media: mdi(b.z[s.sensor_id] || []) })) } : { id: rot(B), horas: 0, de_horas: B[1] - B[0], total: null, estado: comeca > nowMs0 ? 'ainda não aconteceu' : 'sem dados' }; });
  }
  // minutos relevantes (últimos 2 dias com registos)
  const minutos = []; const serie = {};
  for (const d of dias) {
    const d0 = new Date(d.dia + 'T00:00:00Z'), d1 = new Date(Math.min(ate.getTime(), d0.getTime() + 864e5));
    const pts = (hr.pts5 || []).filter(x => { const t = Date.parse(x.t); return t >= d0.getTime() && t < d1.getTime(); }).map(x => ({ m: Math.round(Date.parse(x.t) / 60000), p: ni(x.p) })); if (!pts.length) continue;   // t520u: 5 min do motor oficial, sem o destilar legado serie[d.dia] = pts;
    if (!pts.length) continue;
    const pk = pts.reduce((a, x) => x.p > a.p ? x : a, pts[0]);
    let sub = null, que = null;
    for (let i = 0; i < pts.length; i++) { for (let j = i + 1; j < pts.length && pts[j].m - pts[i].m <= 10; j++) { const dlt = pts[j].p - pts[i].p; if (!sub || dlt > sub.d) sub = { d: dlt, de: pts[i], para: pts[j] }; if (!que || dlt < que.d) que = { d: dlt, de: pts[i], para: pts[j] }; } }
    const lac = []; for (let i = 1; i < pts.length; i++) if (pts[i].m - pts[i - 1].m > 5) lac.push({ de: new Date((pts[i - 1].m + 1) * 60000).toISOString(), ate: new Date(pts[i].m * 60000).toISOString(), min: pts[i].m - pts[i - 1].m - 1 });
    const hm = m => hhLx(new Date(m * 60000));
    minutos.push({ dia: d.dia, rotulo: d.rotulo, minutos_com_dados: pts.length, pico: { hora: hm(pk.m), pessoas: pk.p }, subida: sub && sub.d >= 3 ? { de: hm(sub.de.m), ate: hm(sub.para.m), de_p: sub.de.p, para_p: sub.para.p } : null, queda: que && que.d <= -3 ? { de: hm(que.de.m), ate: hm(que.para.m), de_p: que.de.p, para_p: que.para.p } : null, lacunas: lac });
  }
  // dias futuros (calendário), horas em falta, testes de instalação e contagem de leituras por dia
  const nowMs = Date.now(), hojeD = diaLx(new Date(nowMs)), horarios = cal.filter(e => e.tipo === 'horario');
  const janela = d => { const hs = horarios.filter(e => diaLx(e.inicio) === d); if (!hs.length) return null; return { abre: Math.min(...hs.map(e => Date.parse(e.inicio))), fecha: Math.max(...hs.map(e => Date.parse(e.fim))) }; };
  for (const d of dias) { const j = janela(d.dia); const have = new Set(horas.filter(h => h.dia === d.dia).map(h => h.h)); const falta = []; if (j) { const a = hLx(new Date(j.abre).toISOString()), z = hLx(new Date(Math.min(j.fecha - 1, nowMs)).toISOString()); for (let h = a; h <= z; h++) if (!have.has(h)) falta.push(h); } d.horas_em_falta = falta; d.abre = j ? hhLx(new Date(j.abre)) : null; d.fecha = j ? hhLx(new Date(j.fecha)) : null; }
  const diasFuturos = [...new Set(horarios.filter(e => Date.parse(e.inicio) > nowMs && diaLx(e.inicio) > hojeD).map(e => diaLx(e.inicio)))].sort().map(d => { const j = janela(d); return { dia: d, rotulo: dmLx(new Date(j.abre).toISOString()), estado: 'ainda não aconteceu', abre: hhLx(new Date(j.abre)), fecha: hhLx(new Date(j.fecha)) }; });
  const porDiaInst = {}; for (const h of horasInst) (porDiaInst[h.dia] = porDiaInst[h.dia] || []).push(h);
  const contagem = {}; for (const l of (dd && dd.linhas) || []) { const d = diaLx(l.t); (contagem[d] = contagem[d] || {})[l.sensor_id] = (contagem[d][l.sensor_id] || 0) + (l.n_leituras || 0); }
  const instalacao = Object.keys(porDiaInst).sort().map(d => ({ dia: d, rotulo: dmLx(porDiaInst[d][0].t), tipo: 'testes de instalação', horas: porDiaInst[d].map(h => ({ h: h.h, pessoas: h.pessoas, sensores: h.sensores })), leituras: contagem[d] || {} }));
  const leiturasDia = Object.keys(contagem).sort().map(d => ({ dia: d, rotulo: dmLx(d + 'T12:00:00Z'), tipo: d < EV_DIA ? 'testes de instalação' : 'evento', total: Object.values(contagem[d]).reduce((a, v) => a + v, 0), por_sensor: contagem[d] }));
  // zonas
  const zonas = live.sensors.map(s => { const ls = hr.linhas.filter(l => l.sensor_id === s.sensor_id && diaLx(l.t) >= EV_DIA); const pico = ls.reduce((a, l) => !a || l.pessoas > a.pessoas ? l : a, null); return { id: s.sensor_id, zona: zonaDe[s.sensor_id], estado: s.estado, horas_com_dados: ls.length, media: ls.length ? ni(ls.reduce((a, l) => a + l.pessoas, 0) / ls.length) : null, pico: pico ? { pessoas: pico.pessoas, dia: dmLx(pico.t), hora: hLx(pico.t) } : null, peso_pct: s.peso_pct }; });
  // espetáculos reais (programa CM Palmela), ligados por hora e local
  const now = Date.now();
  const progs = cal.filter(e => e.tipo === 'programa' && Date.parse(e.fim) - Date.parse(e.inicio) <= 4 * 3600e3 && Date.parse(e.inicio) < now && !/animação permanente|Comboio|Casa do Pai Natal/i.test(e.titulo)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const mediaJanela = (e) => {
    const d = diaLx(e.inicio), a = Date.parse(e.inicio) / 60000, b = Math.min(Date.parse(e.fim), now) / 60000;
    const pts = (serie[d] || []).filter(x => x.m >= a && x.m < b);
    if (pts.length) return { media: ni(pts.reduce((x, y) => x + y.p, 0) / pts.length), pico: Math.max(...pts.map(x => x.p)), base: 'minuto' };
    const hs = horas.filter(h => h.dia === d && Date.parse(h.t) / 60000 < b && Date.parse(h.t) / 60000 + 60 > a);
    if (hs.length) return { media: ni(hs.reduce((x, y) => x + y.pessoas, 0) / hs.length), pico: Math.max(...hs.map(x => x.pessoas)), base: 'hora' };
    return null;
  };
  const shows = progs.map(e => { const m = mediaJanela(e); const tenda = /tenda|coreto/i.test(e.local || ''); return { titulo: limpa(e.titulo), titulo_curto: limpa(e.titulo).replace(/\s*\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim(), inicio: e.inicio, fim: e.fim, local: limpa(e.local), fonte: limpa(e.fonte || '').slice(0, 80), pessoas_media: m ? m.media : null, pessoas_pico: m ? m.pico : null, base: m ? m.base : null, sensor_zona: tenda ? 'Coreto e Tenda (07)' : null, nota: m ? null : 'sem registos nesse horário' }; });
  const showEm = t => { const x = Date.parse(t); return progs.find(e => Date.parse(e.inicio) <= x + 3599e3 && Date.parse(e.fim) > x) || null; };
  // narrativa (frases curtas, escolhidas conforme os dados; sem jargão)
  const nar = [], notas = [];
  const vTot = horas.reduce((a, h) => a + h.visitantes, 0);
  const dwLo = Math.max(10, Math.round(dw * 2 / 3)), dwHi = Math.round(dw * 4 / 3), vMin = vTot * dw / dwHi, vMax = vTot * dw / dwLo;
  const pk = horas.reduce((a, h) => !a || h.pessoas > a.pessoas ? h : a, null);
  const curto = s => limpa(String(s || '')).replace(/\s*\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim();
  const cerca = n => n >= 10 ? 'cerca de ' + aprox(n) : String(Math.round(n));
  const intervalo = (lo, hi) => { const x = aprox(lo), y = aprox(hi); return x === y ? 'cerca de ' + x : 'entre ' + x + ' e ' + y; };
  const nOn = live.online || 0, nTot = live.n_sensores || live.sensors.length, unico = live.sensors.find(s => s.online && !s.desativado);
  const sp = minutos.find(m => m.subida && m.queda && m.subida.para_p >= 3 * Math.max(1, m.subida.de_p) && m.subida.para_p - m.subida.de_p >= 20);
  if (sp) notas.push({ id: 'pico_isolado', texto: `Em ${sp.rotulo}, às ${sp.subida.de}–${sp.subida.ate}, a contagem foi de ${sp.subida.de_p} para ${sp.subida.para_p} e voltou a cair: parece um pico isolado de leituras, por isso as médias por hora não o seguem.` });
  if (!horas.length) nar.push('Ainda não há horas com registos reais desde o início do evento.');
  else {
    const media = horas.reduce((a, h) => a + h.pessoas, 0) / horas.length, sw = showEm(pk.t);
    nar.push(`No Largo de São João, o máximo foi ${cerca(pk.pessoas)} pessoas ao mesmo tempo (${pk.h}h${dias.length > 1 ? ' de ' + dmLx(pk.t) : ''}${sw ? ', durante «' + curto(sw.titulo) + '»' : ''}) e a média foi ${cerca(media)}.`);
    nar.push(`Como cada pessoa fica entre ${dwLo} e ${dwHi} min, isso dá ${intervalo(vMin, vMax)} visitantes diferentes desde a abertura.`);
    const lac = minutos.flatMap(m => m.lacunas.map(l => ({ ...l, rotulo: m.rotulo }))).filter(l => l.min >= 10).sort((x, y) => y.min - x.min)[0];
    const cav = [];
    if (nOn < nTot) cav.push(nOn === 1 ? `Só o sensor ${unico ? unico.sensor_id.slice(-2) : ''} está ativo, por isso o resto do recinto não conta.` : `Só ${nOn} de ${nTot} sensores estão ativos; as zonas sem sensor não contam.`);
    if (lac) notas.push({ id: 'lacunas', texto: `Sem leituras entre ${hhLx(new Date(lac.de))} e ${hhLx(new Date(lac.ate))} (${lac.rotulo}${nOn === 1 && unico ? ', sensor ' + unico.sensor_id.slice(-2) : ''}): ${lac.min} min sem dados, não estimados.` });
    if (cav.length) nar.push(cav.join(' '));
    const mn = horas.filter(h => h !== pk).reduce((a, h) => !a || h.pessoas < a.pessoas ? h : a, null);
    if (dias.length >= 2) { const a = dias[dias.length - 1], b = dias[dias.length - 2]; nar.push(`Em ${a.rotulo} o pico foi ${a.pico > b.pico ? 'mais alto' : a.pico < b.pico ? 'mais baixo' : 'igual'} que em ${b.rotulo} (${cerca(a.pico)} contra ${cerca(b.pico)}).`); }
    else if (horas.length <= 4) nar.push(`O evento começou há pouco: com ${horas.length === 1 ? '1 hora' : horas.length + ' horas'} de registos ainda não há tendência.`);
    else if (mn && mn.pessoas < pk.pessoas * 0.6) nar.push(`O mais calmo foi às ${mn.h}h, com ${cerca(mn.pessoas)} pessoas.`);
    if (nOn >= 2) { const zt = zonas.filter(z => z.media != null).sort((a, b) => b.media - a.media)[0]; if (zt && nar.length < 4) nar.push(`A zona com mais gente foi ${zt.zona}.`); }
  }
  const aberto = cal.filter(e => e.tipo === 'horario' && Date.parse(e.inicio) < now).reduce((a, e) => a + (Math.min(Date.parse(e.fim), now) - Date.parse(e.inicio)) / 3600e3, 0);
  const geral = { visitantes: ni(vTot), visitantes_min: ni(vMin), visitantes_max: ni(vMax), permanencia_min: [dwLo, dwHi], sensores_ativos: nOn, sensores_total: nTot, presenca_media: horas.length ? ni(horas.reduce((a, h) => a + h.pessoas, 0) / horas.length) : 0, pico: pk ? { pessoas: pk.pessoas, dia: dmLx(pk.t), hora: pk.h } : null, dias: dias.length, horas_com_dados: horas.length, horas_abertas: Math.round(aberto), cobertura_pct: aberto > 0 ? Math.min(100, Math.round(100 * horas.length / aberto)) : null,
    criterio: `Pessoas ao mesmo tempo e média: medidas pelos sensores ativos (média de cada hora). Visitantes diferentes: estimados a partir da presença, com cada pessoa a ficar entre ${dwLo} e ${dwHi} min; por isso é um intervalo e não um número exato. Onde não há registos não se estima nada.`,
    criterio_tecnico: `Visitantes ≈ presença × 60 ÷ permanência ÷ reentrada. Referência: ${dw} min e reentrada ${String(re).replace('.', ',')} (quem volta na mesma hora conta uma vez); intervalo com ${dwLo}–${dwHi} min. Sensor em falta: peso e área passam aos vizinhos${META.cobertura.on ? ' (compensação ligada, limite ×' + String(META.cobertura.cap).replace('.', ',') + ')' : ' (compensação desligada)'}.` };
  const plA = await planoAgora(live, false).catch(() => null), tpA = plA && !plA.erro && plA.total != null ? plA.total : live.people_total_est;   // t534u: «agora» = total publicado (o mesmo do /live)
  const agora = { pessoas: tpA, pessoas_motor: live.people_total_est, faixa: tpA === live.people_total_est ? live.people_faixa : 'entre ' + Math.max(0, tpA - Math.max(2, Math.round(tpA * 0.06))) + ' e ' + (tpA + Math.max(2, Math.round(tpA * 0.06))), ativos: live.online, total_sensores: live.n_sensores, at: live.at, etiqueta: plA && plA.tag ? plA.tag : 'estimativA' };
  const v = { gerado: new Date().toISOString(), params: { dwell_min: dw, reentrada: re }, geral, narrativa: nar, notas, dias, dias_futuros: diasFuturos, instalacao, leituras_por_dia: leiturasDia, primeira_leitura: desde.toISOString(), horas: horas.map(h => ({ t: h.t, dia: h.dia, h: h.h, pessoas: h.pessoas, visitantes: ni(h.visitantes), sensores: h.sensores, regime: h.regime, zona: h.zona })), minutos, zonas, espetaculos: shows, agora, territorio: { ...(live.territorio || {}), foco: live.foco || null, pesos_ativos: live.pesos_efetivos_pct, raios: live.sensors.map(s => ({ id: s.sensor_id, estado: s.estado, raio_base_m: s.radius_m, raio_efetivo_m: s.raio_efetivo_m, area_m2: s.area_m2 })), linhas: (live.cobertura_linhas || []).map(x => x.texto) }, alertas: await alertasLer().catch(() => null) };
  relCache = { t: Date.now(), v }; return v;
}
// ---------- verificações (verde / âmbar / vermelho, calculadas no servidor) ----------
let pesosVerif = null;
const chkCache = { t: 0, k: '', v: null };
let chkInflight = null;
const invCache = { t: 0, v: null };
async function invariantePesos() { if (invCache.v && Date.now() - invCache.t < 300e3) return invCache.v; const ate = new Date(), d = await distilData('minute', new Date(ate.getTime() - 2 * 3600e3), ate); invCache.t = Date.now(); invCache.v = d.invariante; return d.invariante; }
async function checks(u) {
  const site = new URL(u).searchParams.get('site');
  const [live, cm] = await Promise.all([liveData(false), comms().catch(() => null)]);
  const C = []; const add = (id, nome, estado, texto) => C.push({ id, nome, estado, texto });
  const on = live.sensors.filter(s => s.online), caiu = live.sensors.filter(s => s.estado === 'caiu'), pi = live.sensors.filter(s => s.estado === 'por_instalar');
  const falhasDe = id => (cm?.sensores || []).find(x => x.sensor_id === id)?.falhas_24h || [];
  add('sensores', 'Dados a chegar de cada sensor', caiu.length ? 'erro' : on.length && !pi.length ? 'ok' : 'aviso', `${on.length} ativo${on.length === 1 ? '' : 's'} de ${live.sensors.length}; ${pi.length} por instalar${caiu.length ? '; a falhar: ' + caiu.map(s => s.sensor_id.slice(-2)).join(', ') : ''}. Última receção: ${live.ultimo_dado ? hhLx(live.ultimo_dado) : 'nenhuma'}.`);
  const cob = on.map(s => { const x = (cm?.sensores || []).find(y => y.sensor_id === s.sensor_id); const b = x ? x.barras.slice(-4) : []; return { id: s.sensor_id, pct: b.length ? Math.round(100 * b.reduce((a, v) => a + v, 0) / b.length) : null }; });
  const pior = cob.reduce((a, c) => c.pct != null && (a == null || c.pct < a.pct) ? c : a, null);
  add('cobertura', 'Falhas de dados na última hora (cobertura)', !on.length ? 'aviso' : !META.alertas.lacunas ? 'ok' : pior && pior.pct < 60 ? 'erro' : pior && pior.pct < 90 ? 'aviso' : 'ok', on.length ? cob.map(c => c.id.slice(-2) + ': ' + (c.pct ?? '–') + ' %').join(' · ') : 'Nenhum sensor ativo para medir.');
  add('duplicados_leitura', 'Leituras repetidas descartadas', 'ok', 'O servidor ignora leituras repetidas (chave única sensor + arranque + sequência); não há contagem separada de descartes.');
  const dup = live.sensors.filter(s => s.duplicado && s.duplicado.detetado);
  add('fonte_duplicada', 'Duas placas com o mesmo ID', dup.length ? 'erro' : 'ok', dup.length ? dup.map(s => s.sensor_id.slice(-2) + ' (a contar boots ' + s.duplicado.escolhido + ')').join('; ') + ': escolhe a placa que conta em Sensores › Estado.' : 'Nenhum ID repetido por duas placas.');
  const reb = live.sensors.filter(s => s.duplicado && s.duplicado.grupos.length > 1 && !s.duplicado.detetado);
  add('boots', 'Reinício ou regravação tratados', 'ok', reb.length ? reb.map(s => s.sensor_id.slice(-2)).join(', ') + ': reinício recente tratado (o contador de arranque sobe, sem perder leituras).' : 'Sem reinícios nas leituras recentes.');
  const nsync = on.filter(s => s.cfg_sincronizada === false);
  add('calibracao', 'Calibração aplicada na placa', nsync.length ? 'aviso' : on.length ? 'ok' : 'aviso', on.length ? (nsync.length ? nsync.map(s => s.sensor_id.slice(-2) + ' ainda na v' + s.cfg_applied + ' (v' + s.cfg_ver + ' em vigor)').join('; ') : on.map(s => s.sensor_id.slice(-2) + ' v' + s.cfg_ver + ' ✓').join(' · ')) : 'Sem placa ativa para confirmar.');
  const des = live.sensors.filter(s => s.estado === 'desativado');
  if (des.length) add('desativados', 'Sensores desativados pelo administrador', 'aviso', des.map(s => s.sensor_id.slice(-2)).join(', ') + ': peso ativo 0 %; os vizinhos cobrem a área.');
  const sp = Object.values(live.pesos_pct || {}).reduce((a, v) => a + v, 0);
  add('pesos', 'Pesos somam 100 %', sp === 100 ? 'ok' : 'erro', 'Soma dos 7 pesos: ' + sp + ' %.');
  { const act = live.sensors.filter(s => s.online && !s.desativado), ina = live.sensors.filter(s => !(s.online && !s.desativado));
    const pe = Math.round(live.sensors.reduce((a, s) => a + s.peso, 0) * 1e6) / 1e6, inaOk = ina.every(s => s.peso === 0), somaOk = !act.length || Math.abs(pe - 1) <= 0.001, umOk = act.length !== 1 || act[0].peso === 1;
    let inv = null; try { inv = await invariantePesos(); } catch { /* sem histórico */ }
    const invOk = !inv || inv.violacoes === 0, ok = somaOk && inaOk && umOk && invOk;
    pesosVerif = { agora: { soma: pe, ativos: Object.fromEntries(act.map(s => [s.sensor_id, s.peso])), inativos: Object.fromEntries(ina.map(s => [s.sensor_id, s.peso])), soma_ok: somaOk, inativos_zero: inaOk, um_sensor_100: umOk }, historico_24h: inv, verificado_em: new Date().toISOString() };
    add('pesos_efetivos', 'Pesos: ativos somam 1,000 e inativos 0', !act.length ? 'aviso' : ok ? 'ok' : 'erro',
      act.length ? `Agora: soma ${pe.toFixed(3).replace('.', ',')} (${act.map(s => s.sensor_id.slice(-2) + ' ' + String(Math.round(s.peso * 1000) / 10).replace('.', ',') + ' %').join(' · ')}); ${ina.length} inativo${ina.length === 1 ? '' : 's'} = 0${act.length === 1 ? '; só o ' + act[0].sensor_id.slice(-2) + ' está ativo e vale 100 %' : ''}.` + (inv ? ` Últimas 24 h: ${inv.intervalos} minutos verificados, ${inv.violacoes} fora de ±0,001 (desvio máximo ${(inv.max_desvio === 0 ? '0' : inv.max_desvio.toExponential(1).replace('.', ','))}).` : ' Histórico indisponível agora.') : 'Nenhum sensor ativo: não há pesos para verificar.'); }
  { const rl = relCache.v || null;   // só reaproveita o relatório em cache (calcular aqui esgotava o CPU)
    const sp = rl && (rl.notas || []).find(n => n.id === 'pico_isolado'); if (sp) add('pico_isolado', 'Pico isolado de leituras', 'ok', sp.texto); const lc = rl && (rl.notas || []).find(n => n.id === 'lacunas'); if (lc) add('lacunas_dados', 'Lacunas nos dados', 'ok', lc.texto); if (rl && (rl.leituras_por_dia || []).length) add('leituras_dia', 'Leituras por dia (tudo o que foi gravado)', 'ok', rl.leituras_por_dia.map(d => d.rotulo + (d.tipo === 'evento' ? '' : ' (testes)') + ': ' + d.total + ' (' + Object.entries(d.por_sensor).map(([k, v]) => k.slice(-2) + ' ' + v).join(', ') + ')').join(' · ') + '.'); if (rl && rl.geral) add('metodo_visitantes', 'Como se contam os visitantes', 'ok', rl.geral.criterio_tecnico); }
  add('territorio', 'Território e cobertura', 'ok', (live.territorio && live.territorio.modo) || '–');
  const ss = on.reduce((a, s) => a + s.contributo, 0);
  add('total', 'Total igual à soma das partes', ss === live.people_total_est ? 'ok' : 'erro', 'Total ' + live.people_total_est + ' · soma das partes ' + ss + '.');
  const ap = await estadoApis(false).catch(() => null); const lig = ap?.lista?.filter(x => x.ativo) || [];
  add('llm', 'Assistente (fornecedor a responder)', lig.length ? 'ok' : 'aviso', lig.length ? 'Ordem: ' + lig.map(x => x.nome).join(' → ') + ' (' + (lig[0].nome) + ' responde primeiro).' : 'Nenhum fornecedor ativo: responde a partir dos dados.');
  let siteB = null; try { const r = await fetch('https://iamgoncalo.github.io/planta-palmela/version.json?t=' + Date.now(), { signal: AbortSignal.timeout(4000) }); siteB = (await r.json()).build; } catch { /* sem rede */ }
  add('versao', 'Versão do site igual à publicada', !siteB ? 'aviso' : site && site !== siteB ? 'aviso' : 'ok', siteB ? ('Publicada: ' + siteB + (site ? ' · a tua página: ' + site + (site !== siteB ? ' (vai atualizar sozinha)' : '') : '')) : 'Não consegui ler a versão publicada.');
  const ate = new Date(), desde = new Date(EVENTO_INI);
  const [dh, dd] = await Promise.all([distilData('hour', desde, ate).catch(() => null), distilData('day', desde, ate).catch(() => null)]);
  const dH = new Set((dh?.total || []).map(x => diaLx(x.t))), dD = new Set((dd?.total || []).map(x => diaLx(x.t)));
  const falta = [...dH].filter(d => !dD.has(d));
  add('agregacao', 'Agregação diária completa', !dh || !dd ? 'aviso' : falta.length ? 'aviso' : 'ok', !dh || !dd ? 'Não consegui ler a agregação.' : falta.length ? 'Faltam dias na agregação diária: ' + falta.join(', ') : dH.size + ' dia(s) com horas e com total diário.');
  const fro = on.filter(s => META.alertas.congelado && s.hist && s.hist.length >= 55 && Math.max(...s.hist) - Math.min(...s.hist) < 1e-9 && s.hist[0] >= 1);
  add('congelado', 'Sensor congelado (valores iguais)', fro.length ? 'aviso' : 'ok', fro.length ? fro.map(s => s.sensor_id.slice(-2)).join(', ') + ': valor constante há vários minutos; confirma se é real.' : 'Nenhum valor constante suspeito.');
  const fraco = on.filter(s => META.alertas.rede && s.last && s.last.ap_rssi != null && s.last.ap_rssi < -80);
  add('rede', 'Cobertura de rede', fraco.length ? 'aviso' : 'ok', fraco.length ? fraco.map(s => s.sensor_id.slice(-2) + ' ' + s.last.ap_rssi + ' dBm').join(', ') + ': sinal fraco do Wi-Fi.' : on.length ? on.map(s => s.sensor_id.slice(-2) + ' ' + (s.last?.rede || '?') + ' ' + (s.last?.ap_rssi ?? '–') + ' dBm').join(' · ') : 'Sem sensor ativo.');
  const div = on.length > 1 && META.alertas.diverg ? (() => { const d = on.map(s => s.pessoas / (Math.PI * (s.radius_m || 1) ** 2)).filter(v => v > 0); return d.length > 1 && Math.max(...d) / Math.min(...d) > 6; })() : false;
  add('divergencia', 'Divergência entre sensores', div ? 'aviso' : 'ok', div ? 'Densidades muito diferentes entre sensores ativos (mais de 6×).' : 'Sem divergências relevantes entre sensores ativos.');
  { const al = await alertasLer().catch(() => null); if (al) { add('alertas', 'Alertas de sensores por resolver', al.ativos.length ? 'aviso' : 'ok', al.ativos.length ? al.ativos.map(a => a.texto).join('; ') : 'Sem alertas ativos (silêncio ≥ ' + al.cfg.silencio_min + ' min, congelado, oscilação, duplicado, rede).'); const pend = al.fila.filter(f => f.estado === 'pendente').length; add('email_alertas', 'Email de alertas (fila)', 'ok', pend ? pend + ' mensagem(ns) na fila para ' + al.cfg.destinatario + ' à espera de fornecedor de email (nada foi enviado).' : 'Fila vazia; envio de email ainda não ligado (as mensagens ficam em fila).'); } }
  const erros = C.filter(c => c.estado === 'erro').length, avisos = C.filter(c => c.estado === 'aviso').length;
  const veredicto = erros ? 'problemas' : avisos ? 'atencao' : 'tudo_forte';
  const recomendacoes = [];
  for (const s of live.sensors) {
    const f = falhasDe(s.sensor_id);
    if (s.estado === 'caiu') recomendacoes.push({ sensor: s.sensor_id, texto: `${s.sensor_id.slice(-2)} deixou de enviar há ${fmtIdade(s.age_s)}: verifica alimentação e Wi-Fi.` });
    else if (f.length >= 3) recomendacoes.push({ sensor: s.sensor_id, texto: `${s.sensor_id.slice(-2)} falhou ${f.length} vezes nas últimas 24 h: intervir ou substituir a placa.` });
    if (s.online && s.last?.ap_rssi != null && s.last.ap_rssi < -80) recomendacoes.push({ sensor: s.sensor_id, texto: `${s.sensor_id.slice(-2)} com Wi-Fi fraco (${s.last.ap_rssi} dBm): aproximar do router.` });
    if (s.online && s.cfg_sincronizada === false) recomendacoes.push({ sensor: s.sensor_id, texto: `${s.sensor_id.slice(-2)} ainda não aplicou a calibração: reiniciar a placa se continuar assim.` });
    if (s.duplicado?.detetado) recomendacoes.push({ sensor: s.sensor_id, texto: `${s.sensor_id.slice(-2)} tem duas placas com o mesmo ID: desliga a que não conta.` });
  }
  if (pi.length) recomendacoes.push({ sensor: null, texto: `${pi.length} sensor${pi.length > 1 ? 'es' : ''} por instalar (${pi.map(s => s.sensor_id.slice(-2)).join(', ')}): sem eles a presença é estimada só pelos vizinhos ligados.` });
  const cfgs = await cfgRows(); const hist = (extra(cfgs.find(r => r.scope === 'all') || {}).hist) || [];
  const calibracao = live.sensors.map(s => ({ id: s.sensor_id, raio_m: s.radius_m, limiar_dbm: s.thr_dbm, fator: Math.round(s.fator * 1000) / 1000, offset: s.offset, peso_pct: s.peso_pct, peso_ativo_pct: s.peso_efetivo_pct, versao: s.cfg_ver, aplicada_em: s.cfg_applied_at || null, aplicada_exato: !!s.cfg_applied_exato, versao_aplicada: s.cfg_applied, aplicada: s.online ? !!s.cfg_sincronizada : null }));
  const sensores = live.sensors.map(s => ({ id: s.sensor_id, zona: limpa(s.zona || s.grupo), estado: s.estado, ativo: s.online, rede: s.last?.rede || null, rssi_dbm: s.last?.ap_rssi ?? null, fw: s.last?.fw || null, ultimo: s.last_ts, idade_s: s.age_s, falhas_24h: falhasDe(s.sensor_id).length, duplicado: s.duplicado && s.duplicado.detetado ? s.duplicado : null }));
  return { at: new Date().toISOString(), versao_api: VERSAO, veredicto, resumo: veredicto === 'tudo_forte' ? 'Tudo forte: todas as verificações passam.' : `${erros} erro${erros === 1 ? '' : 's'} e ${avisos} aviso${avisos === 1 ? '' : 's'}: ` + C.filter(c => c.estado !== 'ok').map(c => c.nome).join('; ') + '.', verificacoes: C, sensores, calibracao, historico: hist, recomendacoes, cobertura_linhas: live.cobertura_linhas, pesos_verificados: pesosVerif };
}
// ---------- cobertura v14: a área sombreada segue o perímetro do largo e o raio de cada sensor ativo; as linhas «em falta» seguem o estado do motor v2 ----------
const PERIM_LL = [[-8.903449, 38.570959], [-8.903016, 38.571248], [-8.90294, 38.571296], [-8.90273, 38.571437], [-8.902548, 38.571563], [-8.902189, 38.571807], [-8.902324, 38.571905], [-8.902106, 38.572051], [-8.901833, 38.571813], [-8.901862, 38.571706], [-8.901925, 38.571614], [-8.902066, 38.571506], [-8.9027, 38.571074], [-8.902902, 38.57094], [-8.902915, 38.570817], [-8.903135, 38.57067]];
let PERIM_XY = null;
function coberturaV2(sensors, v2) {
  if (!PERIM_XY) PERIM_XY = PERIM_LL.map(([lo, la]) => ll2xy(la, lo));
  const P = PERIM_XY, inside = (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const TESTE = s => s.grupo === "teste" && !/^PAL26-0[1-7]$/.test(s.sensor_id); const ids = sensors.filter(s => s.x_m != null && s.y_m != null && !TESTE(s));
  const act = ids.filter(s => v2.ativos.includes(s.sensor_id) && s.radius_m);
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]), step = 2, x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys)), cols = Math.ceil((Math.max(...xs) - x0) / step), rows = Math.ceil((Math.max(...ys) - y0) / step);
  let tot = 0, cov = 0, ov = 0, zon = 0; const areas = {}; let g = '';
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const px = x0 + (i + 0.5) * step, py = y0 + (j + 0.5) * step;
    if (!inside(px, py)) { g += '.'; continue; } tot++;
    let best = -1, bs = 1e9, n = 0;
    for (const s of act) { const d = Math.hypot(px - s.x_m, py - s.y_m); if (d <= s.radius_m) { n++; const q = d / s.radius_m; if (q < bs) { bs = q; best = ids.indexOf(s); } } }
    if (best < 0) { let nd = 1e9; for (const s of act) { const d = Math.hypot(px - s.x_m, py - s.y_m); if (d < nd) { nd = d; best = ids.indexOf(s); } } if (best < 0) { g += '.'; continue; } zon++; const idz = ids[best].sensor_id; areas[idz] = (areas[idz] || 0) + step * step; g += String(Math.min(9, best)); continue; }   // t507u: fora dos raios → zona do sensor ativo mais próximo (sem buracos)
    cov++; if (n > 1) ov++; const id = ids[best].sensor_id; areas[id] = (areas[id] || 0) + step * step; g += String(Math.min(9, best));
  }
  const linhas = ids.filter(s => !v2.ativos.includes(s.sensor_id)).map(s => { const e = v2.estado[s.sensor_id] || {}, nn = act.slice().sort((a, b) => Math.hypot(a.x_m - s.x_m, a.y_m - s.y_m) - Math.hypot(b.x_m - s.x_m, b.y_m - s.y_m));
    const texto = s.sensor_id.slice(-2) + (e.estado === 'desativado' ? ' desativado' : e.estado === 'sem_sinal' ? ' sem sinal' : s.last_ts ? ' sem contacto' : ' por instalar') + (nn.length ? ' · a área passa ao ' + nn[0].sensor_id.slice(-2) : ' · nenhum sensor ativo para a cobrir');
    return { id: s.sensor_id, texto, vizinhos: nn.length ? [{ id: nn[0].sensor_id, pct: 100 }] : [] }; });
  const pct = tot ? Math.round(1000 * (cov + zon) / tot) / 10 : 0, dpct = tot ? Math.round(1000 * cov / tot) / 10 : 0, opct = tot ? Math.round(1000 * ov / tot) / 10 : 0;
  const o0 = sensors.find(s => s.lat != null && s.x_m != null);
  const full = o0 ? { x0, y0, step, cols, rows, ids: ids.map(s => s.sensor_id), grelha: g, lon0: o0.lon - o0.x_m / (111319.49 * Math.cos(38.571191 * Math.PI / 180)), lat0: o0.lat - o0.y_m / (111132.954 - 559.822 * Math.cos(2 * 38.571191 * Math.PI / 180)) } : null;
  return { linhas, areas, full, cobertura_pct: pct, cobertura_deteccao_pct: dpct, sobreposto_pct: opct, cobertura_m2: Math.round(tot * step * step * pct / 100),
    modo: act.length + ' sensor' + (act.length === 1 ? '' : 'es') + ' ativo' + (act.length === 1 ? '' : 's') + ': o largo fica ' + String(pct).replace('.', ',') + ' % atribuído às zonas dos sensores ativos (sem buracos); deteção direta dentro dos raios: ' + String(dpct).replace('.', ',') + ' % (' + String(opct).replace('.', ',') + ' % com sobreposição)' };
}
// ---------- território (Voronoi ponderado), foco de evento, alertas e calibração pelo chat (v10) ----------
let TERR_FULL = null;
function territorioCalc(list, cfgM, T) {
  const add = {}, linhas = [], ext = {}, area = {};
  const P = list.filter(s => s.x != null && s.y != null), act = P.filter(s => s.online);
  const nAct = list.filter(s => s.online).length;
  if (!cfgM.on) return { add, linhas, ext, area, resumo: { modo: 'compensação desligada: só contam os sensores ligados, cada um com o seu peso', ativos: nAct, areas: {} }, full: null };
  if (!P.length) return { add, linhas, ext, area, resumo: { modo: 'sem posições dos sensores', ativos: nAct, areas: {} }, full: null };
  const pad = 25, xs = P.map(s => s.x), ys = P.map(s => s.y);
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const span = Math.max(x1 - x0, y1 - y0), step = Math.max(2, Math.min(5, span / 50)), cols = Math.ceil((x1 - x0) / step), rows = Math.ceil((y1 - y0) / step);
  const g = T.gama, wd = (s, px, py) => Math.hypot(px - s.x, py - s.y) / Math.pow(Math.max(0.02, s.w0), g);
  const moved = {}, homeCnt = {}; let centro = 0; const grel = [];
  for (let j = 0; j < rows; j++) { let linha = '';
    for (let i = 0; i < cols; i++) {
      const px = x0 + (i + 0.5) * step, py = y0 + (j + 0.5) * step;
      let hb = null, hd = 1e18; for (const s of P) { const d = wd(s, px, py); if (d < hd) { hd = d; hb = s; } }
      let ob = null, od = 1e18, od2 = 1e18; for (const s of act) { const d = wd(s, px, py); if (d < od) { od2 = od; od = d; ob = s; } else if (d < od2) od2 = d; }
      const a2 = step * step;
      if (ob && act.length === 2 && Math.abs(Math.log(od2 / od)) < 0.2) {
        centro += a2; const o2 = act.find(s => s !== ob), fa = ob.w0 / Math.max(1e-9, ob.w0 + o2.w0);
        area[ob.id] = (area[ob.id] || 0) + fa * a2; area[o2.id] = (area[o2.id] || 0) + (1 - fa) * a2;
      } else if (ob) area[ob.id] = (area[ob.id] || 0) + a2;
      if (hb && !hb.online && ob) { homeCnt[hb.id] = (homeCnt[hb.id] || 0) + 1; const k = hb.id + '>' + ob.id; moved[k] = (moved[k] || 0) + 1; }
      linha += ob ? String(P.indexOf(ob)) : '.';
    } grel.push(linha); }
  for (const o of list.filter(x => !x.online)) {
    const t = o.w * o.ramp, hc = homeCnt[o.id] || 0, txt = o.id.slice(-2);
    if (!act.length) { linhas.push({ id: o.id, texto: txt + ' em falta · nenhum sensor ativo para o cobrir', vizinhos: [] }); continue; }
    const viz = [];
    if (hc > 0) { for (const j of act) { const q = (moved[o.id + '>' + j.id] || 0) / hc; if (q > 0) { if (t > 0) add[j.id] = (add[j.id] || 0) + t * q; viz.push({ id: j.id, pct: Math.round(100 * q) }); } } }
    else if (o.x != null) { let best = null, bd = 1e18; for (const j of act) { const d = Math.hypot(o.x - j.x, o.y - j.y); if (d < bd) { bd = d; best = j; } } if (best) { if (t > 0) add[best.id] = (add[best.id] || 0) + t; viz.push({ id: best.id, pct: 100 }); } }
    viz.sort((a, b) => b.pct - a.pct);
    linhas.push({ id: o.id, texto: txt + (o.desativado ? ' desativado' : o.ramp >= 1 ? ' em falta' : ' a falhar') + ' · coberto por ' + viz.slice(0, 3).map(v => v.id.slice(-2)).join(' e ') + (o.ramp < 1 && !o.desativado ? ' (a passar aos poucos)' : ''), vizinhos: viz });
  }
  for (const j of act) { const w0 = j.w, w1 = Math.min(j.w * cfgM.cap, j.w + (add[j.id] || 0)); add[j.id] = Math.max(0, w1 - w0); }
  const areas = {};
  for (const j of act) { const a = area[j.id] || 0; areas[j.id] = Math.round(a); if (T.on && a > 0 && j.radius_m) ext[j.id] = Math.min(Math.sqrt(a / Math.PI) / j.radius_m, T.expansao_max); }
  const dmax = act.length === 2 ? Math.hypot(act[0].x - act[1].x, act[0].y - act[1].y) : 0;
  const modo = !act.length ? 'nenhum sensor ativo' : act.length === 1 ? 'um sensor ativo: fica com 100 % do peso ativo e cobre todo o recinto (raio limitado pelo teto de expansão)'
    : act.length === 2 ? (dmax >= 0.5 * span ? 'dois sensores em pontas opostas: cada um cobre o seu lado e o centro usa a posição e o histórico (pesos guardados)' : 'dois sensores próximos: dividem o recinto por proximidade')
    : act.length + ' sensores ativos: território por proximidade e importância da zona; os vizinhos absorvem os que faltam';
  return { add, linhas, ext, area, resumo: { modo, ativos: act.length, areas, centro_m2: Math.round(centro), passo_m: step }, full: { x0, y0, step, cols, rows, ids: P.map(s => s.id), grelha: grel.join('') } };
}
const focoMult = (F, s, sensors) => {
  if (!F) return 1; const fs = sensors.find(x => x.sensor_id === F.sensor_id); if (!fs) return 1;
  if (s.sensor_id === fs.sensor_id) return F.fator;
  const d = (s.x_m != null && fs.x_m != null) ? Math.hypot(s.x_m - fs.x_m, s.y_m - fs.y_m) : 1e9;
  return d <= F.raio_m ? 1 + (F.fator - 1) * (1 - d / F.raio_m) : 1;
};
function pctInt(map) {  // maior resto: soma sempre 100
  const ids = Object.keys(map), tot = ids.reduce((a, k) => a + (map[k] || 0), 0) || 1;
  const ex = ids.map(k => [k, 100 * (map[k] || 0) / tot]), fl = Object.fromEntries(ex.map(([k, v]) => [k, Math.floor(v + 1e-9)]));
  let r = 100 - Object.values(fl).reduce((a, b) => a + b, 0);
  for (const [k] of ex.slice().sort((a, b) => (b[1] - Math.floor(b[1])) - (a[1] - Math.floor(a[1])))) { if (r <= 0) break; fl[k]++; r--; }
  return fl;
}
// ---------- alertas (estado em nota.alertas_estado / alertas_log / fila_email da linha scope=all; sem migração) ----------
let ALERT_T = 0;
const bg = p => { try { if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime.waitUntil) EdgeRuntime.waitUntil(p.catch(() => {})); else p.catch(() => {}); } catch { /* nada */ } };
const REC = {
  silencio: 'Verifica a alimentação e o Wi-Fi no local; se falhar de novo, troca a placa.',
  congelado: 'O valor está constante: confirma no local e reinicia o sensor; se continuar, substitui-o.',
  oscilacao: 'Leituras fora dos limites de oscilação: verifica interferências e a posição do sensor.',
  duplicado: 'Duas placas com o mesmo ID: em Sensores › Estado escolhe qual conta e regrava a outra com outro número.',
  rede: 'Sinal Wi-Fi fraco: aproxima o ponto de acesso ou muda a antena.' };
function detetarProblemas(live, C) {
  const out = [];
  for (const s of live.sensors) {
    const n = s.sensor_id.slice(-2);
    if (s.desativado || s.estado === 'por_instalar') continue;
    if (s.estado === 'caiu' && s.age_s != null && s.age_s >= C.silencio_min * 60) out.push({ k: s.sensor_id + ':silencio', sensor: s.sensor_id, tipo: 'silencio', texto: `${n} sem comunicar há ${fmtIdade(s.age_s)} (limite ${C.silencio_min} min)` });
    if (s.online && META.alertas.congelado && s.hist && s.hist.length >= 55 && Math.max(...s.hist) - Math.min(...s.hist) < 1e-9 && s.hist[0] >= 1) out.push({ k: s.sensor_id + ':congelado', sensor: s.sensor_id, tipo: 'congelado', texto: `${n} com o valor constante (${ni(s.hist[0])}) há vários minutos`, conf: 2 });
    const l = s.last; if (s.online && l && l.people_raw != null && l.people_smooth != null) { const dif = Math.abs(l.people_raw - l.people_smooth), lim = Math.max(15, 0.5 * Math.max(l.people_smooth, 1)); if (dif > lim) out.push({ k: s.sensor_id + ':oscilacao', sensor: s.sensor_id, tipo: 'oscilacao', texto: `${n} fora dos limites de oscilação (leitura ${ni(l.people_raw)} vs ${ni(l.people_smooth)} após os limites)`, conf: 2 }); }
    if (s.duplicado && s.duplicado.detetado) out.push({ k: s.sensor_id + ':duplicado', sensor: s.sensor_id, tipo: 'duplicado', texto: `${n} com duas placas a enviar o mesmo ID` });
    if (s.online && META.alertas.rede && s.last && s.last.ap_rssi != null && s.last.ap_rssi < -80) out.push({ k: s.sensor_id + ':rede', sensor: s.sensor_id, tipo: 'rede', texto: `${n} com Wi-Fi fraco (${s.last.ap_rssi} dBm)`, conf: 2 });
  }
  return out;
}
function montarEmail(C, itens, motivo, log24) {
  const tit = motivo === 'recuperado' ? 'sensores recuperados' : itens.length + ' alerta' + (itens.length === 1 ? '' : 's') + ' de sensores';
  const assunto = `[Viva o Natal Palmela] ${tit}: ` + itens.slice(0, 3).map(i => i.texto.split(' ')[0] + ' ' + i.tipo).join('; ') + (itens.length > 3 ? ' e mais ' + (itens.length - 3) : '');
  const linhas = itens.map(i => '• ' + i.texto + (motivo === 'recuperado' ? ' (resolvido)' : '') + (motivo !== 'recuperado' ? '\n  Recomendação: ' + (REC[i.tipo] || '') + ((log24[i.sensor] || 0) >= 3 ? ' Falhou ' + log24[i.sensor] + ' vezes nas últimas 24 h: considera substituir a placa.' : '') : ''));
  const texto = `Olá,\n\n${motivo === 'relembrar' ? 'Lembrete: continuam ativos estes alertas' : motivo === 'recuperado' ? 'Estes alertas foram resolvidos' : 'Há novos alertas'} no Largo de São João (Viva o Natal Palmela):\n\n${linhas.join('\n')}\n\nEstado em tempo real: https://iamgoncalo.github.io/planta-palmela/#sensores\n\nPlanta Smart Homes`;
  const html = `<p>Olá,</p><p>${motivo === 'relembrar' ? 'Lembrete: continuam ativos estes alertas' : motivo === 'recuperado' ? 'Estes alertas foram resolvidos' : 'Há novos alertas'} no Largo de São João (Viva o Natal Palmela):</p><ul>${itens.map(i => '<li>' + i.texto.replace(/[<>&]/g, '') + (motivo !== 'recuperado' ? '<br><i>' + (REC[i.tipo] || '') + '</i>' : '') + '</li>').join('')}</ul><p><a href="https://iamgoncalo.github.io/planta-palmela/#sensores">Ver estado em tempo real</a></p><p>Planta Smart Homes</p>`;
  return { assunto, texto, html };
}
async function alertasTick(force) {
  const now = Date.now(); if (!force && now - ALERT_T < 50e3) return null; ALERT_T = now;
  const cfg0 = await cfgRows(); lerMeta(cfg0); const C = META.alertas_cfg; const live = await liveData(false);
  const all = (await cfgRows()).find(r => r.scope === 'all') || { scope: 'all', key: '*' }; const e = extra(all);
  const st = e.alertas_estado && typeof e.alertas_estado === 'object' ? e.alertas_estado : {}, log = Array.isArray(e.alertas_log) ? e.alertas_log : [], fila = Array.isArray(e.fila_email) ? e.fila_email : [];
  const antes = JSON.stringify([st, log, fila]);
  if (!C.on) return { ativos: [], desligado: true };
  const probs = detetarProblemas(live, C), iso = new Date(now).toISOString(), por = new Set(probs.map(p => p.k)), novos = [], relembrar = [], resolvidos = [];
  for (const p of probs) {
    const pv = st[p.k] || {};
    if (p.conf) { const n = (pv.n || 0) + 1; if (!pv.ativo && n < p.conf) { st[p.k] = { ...pv, ativo: false, n }; continue; } }
    if (!pv.ativo) { st[p.k] = { ativo: true, desde: iso, texto: p.texto, tipo: p.tipo, sensor: p.sensor, n: 2, enfileirado: false, ultimo_envio: null }; log.unshift({ t: iso, evento: 'abriu', sensor: p.sensor, tipo: p.tipo, texto: p.texto }); novos.push(p); }
    else { st[p.k].texto = p.texto; if (!st[p.k].enfileirado) novos.push(p); else if (now - Date.parse(st[p.k].ultimo_envio || st[p.k].desde) >= C.reenvio_min * 60000) relembrar.push(p); }
  }
  for (const k of Object.keys(st)) { if (!por.has(k)) { if (st[k].ativo) { log.unshift({ t: iso, evento: 'resolvido', sensor: st[k].sensor, tipo: st[k].tipo, texto: st[k].texto }); if (st[k].enfileirado && C.recuperacao) resolvidos.push({ k, ...st[k] }); } delete st[k]; } }
  const ultimoEmail = fila.length ? Date.parse(fila[0].criado) : 0;
  const log24 = {}; for (const l of log) if (l.evento === 'abriu' && Date.parse(l.t) > now - 864e5) log24[l.sensor] = (log24[l.sensor] || 0) + 1;
  const pronto = now - ultimoEmail >= C.min_entre_emails_min * 60000;
  const grupo = [...novos, ...relembrar];
  if (grupo.length && pronto) {
    const em = montarEmail(C, grupo, novos.length ? 'novo' : 'relembrar', log24);
    fila.unshift({ id: 'q' + now.toString(36), criado: iso, para: C.destinatario, assunto: em.assunto, texto: em.texto, html: em.html, motivo: novos.length ? 'novo' : 'relembrar', alertas: grupo.map(g => g.k), estado: 'pendente' });
    for (const g of grupo) { st[g.k].enfileirado = true; st[g.k].ultimo_envio = iso; }
  }
  if (resolvidos.length && pronto && !grupo.length) {
    const em = montarEmail(C, resolvidos.map(r => ({ texto: r.texto, tipo: r.tipo, sensor: r.sensor })), 'recuperado', log24);
    fila.unshift({ id: 'q' + now.toString(36), criado: iso, para: C.destinatario, assunto: em.assunto, texto: em.texto, html: em.html, motivo: 'recuperado', alertas: resolvidos.map(r => r.k), estado: 'pendente' });
  }
  const dep = JSON.stringify([st, log.slice(0, 60), fila.slice(0, 30)]);
  if (dep !== antes) { e.alertas_estado = st; e.alertas_log = log.slice(0, 60); e.fila_email = fila.slice(0, 30); await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: iso }); }
  return { ativos: Object.values(st).filter(x => x.ativo) };
}
const EMAIL_RE = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
function pubMasc(o) { return JSON.parse(JSON.stringify(o).replace(EMAIL_RE, '$1***@$2')); }
function pubRow(r) { const e = extra(r); if (r.scope === 'all') { const x = { ...e }; delete x.fila_email; delete x.alertas_estado; delete x.calib_anterior; return pubMasc({ ...r, nota: JSON.stringify(x), extra: x }); } return { ...r, extra: e }; }
async function alertasLer(raw) {
  const cfg = await cfgRows(); lerMeta(cfg); const e = extra(cfg.find(r => r.scope === 'all') || {});
  const st = e.alertas_estado || {}, log = Array.isArray(e.alertas_log) ? e.alertas_log : [], fila = Array.isArray(e.fila_email) ? e.fila_email : [];
  const cfgOut = raw ? META.alertas_cfg : pubMasc(META.alertas_cfg), filaOut = raw ? fila : pubMasc(fila.map(f => ({ id: f.id, criado: f.criado, para: f.para, assunto: f.assunto, motivo: f.motivo, estado: f.estado })));
  return { cfg: cfgOut, ativos: Object.values(st).filter(x => x.ativo).map(x => ({ sensor: x.sensor, tipo: x.tipo, texto: x.texto, desde: x.desde, recomendacao: REC[x.tipo] || '' })), log: log.slice(0, 30), fila: filaOut };
}
async function alertasRota(req) {
  const u = new URL(req.url);
  if (req.method === 'POST') {
    if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { ok: false, error: 'token', texto: 'não autorizado: token de administração em falta ou inválido' });
    const b = await req.json().catch(() => ({}));
    if (b.tick) { await alertasTick(true); return json(200, { ok: true, texto: 'verificação de alertas feita', ...(await alertasLer(true)) }); }
    if (b.fila_marcar && b.fila_marcar.id) {
      const cfg = await cfgRows(); const all = cfg.find(r => r.scope === 'all') || { scope: 'all', key: '*' }; const e = extra(all);
      const f = (Array.isArray(e.fila_email) ? e.fila_email : []).find(x => x.id === b.fila_marcar.id); if (!f) return json(404, { ok: false, texto: 'mensagem não encontrada' });
      f.estado = ['enviado', 'descartado', 'pendente'].includes(b.fila_marcar.estado) ? b.fila_marcar.estado : 'pendente'; if (f.estado === 'enviado') f.enviado_em = new Date().toISOString();
      await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: new Date().toISOString() }); return json(200, { ok: true, texto: 'fila atualizada' });
    }
    return json(400, { ok: false, texto: 'pedido inválido' });
  }
  if (u.searchParams.get('tick') === '1') bg(alertasTick(false));
  const adm = await tokOk(req.headers.get('x-admin-token'), 'admin'); const d = await alertasLer(adm);
  return json(200, { ...d, fila: adm ? d.fila : d.fila.map(f => ({ id: f.id, criado: f.criado, para: f.para, assunto: f.assunto, motivo: f.motivo, estado: f.estado })), envio: { configurado: false, nota: 'O envio de email não está ligado: as mensagens ficam numa fila (estado «pendente») à espera de um fornecedor de email.' } });
}
// ---------- calibração pelo chat (admin): proposta estruturada com guardrails ----------
const ZONAS_ID = [[/ponta superior|mercado.*superior/i, 1], [/ponta inferior|mercado.*inferior/i, 2], [/pres[eé]pio/i, 3], [/rulotes|[áa]rvores junto|comida/i, 4], [/base da [áa]rvore|[áa]rvore de natal/i, 5], [/bosque/i, 6], [/coreto|tenda/i, 7]];
function idsNaFrase(t) {
  const out = []; const add = n => { const id = 'PAL26-' + String(n).padStart(2, '0'); if (n >= 1 && n <= 7 && !out.includes(id)) out.push(id); };
  for (const m of t.matchAll(/sensor(?:es)?\s*(?:n[ºo.]?\s*)?(\d{1,2})(?:\s*(?:,|e|\/)\s*(\d{1,2}))?(?:\s*e\s*(\d{1,2}))?/gi)) { add(+m[1]); if (m[2]) add(+m[2]); if (m[3]) add(+m[3]); }
  for (const m of t.matchAll(/\b(?:do|no|ao|pelo|perto d[oa]|junto d[oa]|em)\s+(0?[1-7])\b/gi)) add(+m[1]);
  for (const [re, n] of ZONAS_ID) if (re.test(t)) add(n);
  return out;
}
function propostaPorRegras(texto, live) {
  const t = String(texto || '').slice(0, 500), p = { estados: {}, pesos: null, raios: {}, foco: null, regime: null }, sentido = /ajusta tudo|com sentido|redistribui|reequilibra/i.test(t);
  const orac = t.split(/[,;.]| mas | e depois | e vai | e agora /i).map(x => x.trim()).filter(Boolean);
  let alvoUlt = [];
  for (const o of orac) {
    const ids = idsNaFrase(o); if (ids.length) alvoUlt = ids;
    if (/desativ|desliga|desligar|tira|retira|avari|parou|fora de servi[cç]o/i.test(o) && !/n[aã]o desativ/i.test(o)) for (const id of (ids.length ? ids : alvoUlt)) p.estados[id] = false;
    else if (/reativ|\bativa|\bativar|liga o|ligar o|volta/i.test(o)) for (const id of (ids.length ? ids : alvoUlt)) p.estados[id] = true;
    if (/evento|espet[aá]culo|concerto|multid[aã]o|muita gente|enchente|desfile|arruada/i.test(o)) {
      const alvo = ids.length ? ids[0] : null; if (alvo) p.foco = { sensor_id: alvo, fator: /enorme|gigante|muito grande/i.test(o) ? 2.5 : /grande/i.test(o) ? 2 : 1.5, raio_m: 60, horas: 3 };
    }
    const mr = o.match(/raio\s*(?:de|para|=)?\s*(\d+(?:[.,]\d+)?)\s*m/i); if (mr) for (const id of (ids.length ? ids : alvoUlt)) p.raios[id] = Number(mr[1].replace(',', '.'));
    if (/\bpico\b/i.test(o)) p.regime = 'pico'; else if (/crescimento|a encher/i.test(o)) p.regime = 'crescimento'; else if (/p[oó]s[- ]espet|depois do espet/i.test(o)) p.regime = 'pos'; else if (/calmo|sossegado|tranquilo/i.test(o)) p.regime = 'calmo';
  }
  const mp = [...t.matchAll(/peso\s*(?:do|de|da)?\s*(?:sensor\s*)?(\d{1,2})?\s*(?:para|=|a)\s*(\d{1,2})\s*%/gi)];
  const base = Object.fromEntries(live.sensors.map(s => [s.sensor_id, s.peso_manual || 0]));
  if (mp.length || sentido) {
    const w = { ...base };
    for (const m of mp) { const id = m[1] ? 'PAL26-' + String(m[1]).padStart(2, '0') : null; if (id && id in w) w[id] = Number(m[2]) / 100; }
    if (sentido && p.foco) { const F = { ...p.foco, ate: new Date(Date.now() + 3 * 36e5).toISOString() }; for (const s of live.sensors) w[s.sensor_id] = (w[s.sensor_id] || 0) * focoMult(F, s, live.sensors); }
    p.pesos = pctInt(w);
  }
  return p;
}
function sanitizarProposta(p0, live) {
  const avisos = [], p = { estados: {}, pesos: null, raios: {}, foco: null, regime: null }, byId = Object.fromEntries(live.sensors.map(s => [s.sensor_id, s]));
  for (const [id, v] of Object.entries(p0.estados || {})) if (byId[id] && typeof v === 'boolean') p.estados[id] = v;
  if (p0.pesos && typeof p0.pesos === 'object') {
    const w = {}; for (const s of live.sensors) { const n = Number(p0.pesos[s.sensor_id]); w[s.sensor_id] = Number.isFinite(n) && n >= 0 ? n : (s.peso_manual || 0) * 100; }
    let pc = pctInt(w); if (Math.max(...Object.values(pc)) > 60) { const cap = {}; for (const k of Object.keys(pc)) cap[k] = Math.min(pc[k], 60); pc = pctInt(cap); avisos.push('Nenhum sensor pode ficar com mais de 60 % do peso: limitei os valores.'); }
    p.pesos = pc;
  }
  for (const [id, v] of Object.entries(p0.raios || {})) if (byId[id]) { const n = Number(v); if (Number.isFinite(n)) { const c = Math.min(60, Math.max(3, n)); if (c !== n) avisos.push(`Raio de ${id.slice(-2)} limitado a ${c} m (permitido 3 a 60 m).`); p.raios[id] = c; } }
  if (p0.foco && byId[p0.foco.sensor_id]) { const f = Math.min(3, Math.max(1, Number(p0.foco.fator) || 1.5)); if (f !== Number(p0.foco.fator)) avisos.push('Reforço do foco limitado a ×3.'); p.foco = { sensor_id: p0.foco.sensor_id, fator: f, raio_m: Math.min(200, Math.max(10, Number(p0.foco.raio_m) || 60)), horas: Math.min(12, Math.max(0.5, Number(p0.foco.horas) || 3)) }; }
  if (REGIME_IDS.some(r => r.id === p0.regime)) p.regime = p0.regime;
  const alvos = new Set([...Object.keys(p.estados), ...Object.keys(p.raios), ...(p.foco ? [p.foco.sensor_id] : [])]);
  for (const id of alvos) if (byId[id] && byId[id].estado === 'por_instalar') avisos.push(`O sensor ${id.slice(-2)} está por instalar: a alteração fica gravada e só conta quando ele ligar.`);
  const ficam = live.sensors.filter(s => s.online && p.estados[s.sensor_id] !== false).length + live.sensors.filter(s => !s.online && p.estados[s.sensor_id] === true && s.estado !== 'por_instalar').length;
  if (live.sensors.some(s => s.online) && ficam === 0) avisos.push('Com esta alteração ficas sem nenhum sensor ativo: o total passa a 0.');
  return { p, avisos };
}
function diffProposta(p, live) {
  const d = [], byId = Object.fromEntries(live.sensors.map(s => [s.sensor_id, s]));
  for (const [id, v] of Object.entries(p.estados)) { const s = byId[id]; const ant = s.desativado ? 'desativado' : s.estado === 'ligado' ? 'ativo' : s.estado === 'caiu' ? 'sem sinal' : 'por instalar'; d.push(`Sensor ${id.slice(-2)}: ${ant} → ${v ? 'ativo' : 'desativado'}`); }
  if (p.pesos) for (const s of live.sensors) { const a = s.peso_pct, b = p.pesos[s.sensor_id]; if (a !== b) d.push(`Peso ${s.sensor_id.slice(-2)}: ${a} % → ${b} %`); }
  for (const [id, v] of Object.entries(p.raios)) d.push(`Raio ${id.slice(-2)}: ${nf1(byId[id].radius_m)} m → ${nf1(v)} m`);
  if (p.foco) d.push(`Foco do evento no sensor ${p.foco.sensor_id.slice(-2)}: reforço ×${nf1(p.foco.fator)} até ${nf1(p.foco.raio_m)} m, durante ${nf1(p.foco.horas)} h`);
  if (p.regime) d.push('Regime forçado: ' + (REGIME_IDS.find(r => r.id === p.regime) || {}).nome + ' (durante 3 h)');
  return d;
}
const nf1 = v => String(Math.round(10 * Number(v)) / 10).replace('.', ',');
async function geminiJson(prompt, chave) {
  const modelos = await modelosGemini(chave, false); let ult = 'sem resposta';
  for (const id of modelos.slice(0, 4)) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(id) + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 500, temperature: 0.1, responseMimeType: 'application/json' } }) });
    if (!r.ok) { ult = classeErro(r.status); continue; }
    const j = await r.json(); const t = j.candidates?.[0]?.content?.parts?.[0]?.text || ''; if (t) return JSON.parse(t.replace(/^```json|```$/g, '').trim());
  }
  throw new Error(ult);
}
async function calibrarChat(req) {
  if (req.method !== 'POST') return json(405, { error: 'metodo' });
  if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { ok: false, error: 'token', texto: 'Só a administração pode calibrar pelo chat.' });
  const b = await req.json().catch(() => ({})); const texto = String(b.texto || '').slice(0, 500).trim(); if (!texto) return json(400, { ok: false, texto: 'escreve o que queres ajustar' });
  const live = await liveData(false);
  let origem = 'regras', bruto = propostaPorRegras(texto, live);
  const vazio = x => !Object.keys(x.estados).length && !x.pesos && !Object.keys(x.raios).length && !x.foco && !x.regime;
  const quer = /desativ|desliga|ativa|reativ|ajusta|calibr|foco|evento|raio|peso|regime|pico/i.test(texto);
  if (vazio(bruto) && quer) {
    try {
      const cadeia = (await cadeiaLlm()).filter(p => p.id === 'gemini');
      if (cadeia.length) {
        const estado = live.sensors.map(s => ({ id: s.sensor_id, zona: s.zona, estado: s.estado, desativado: !!s.desativado, peso_pct: s.peso_pct, raio_m: s.radius_m }));
        const j = await geminiJson('Converte o pedido de calibração num JSON estrito com as chaves estados (mapa id→true/false), pesos (mapa id→percentagem, soma 100, ou null), raios (mapa id→metros), foco ({sensor_id,fator 1-3,raio_m,horas} ou null) e regime (calmo|crescimento|pico|pos ou null). Usa só ids PAL26-01 a PAL26-07. Não inventes nada que o pedido não diga. Sensores: 01 Mercado ponta superior, 02 Mercado ponta inferior, 03 Presépio, 04 Árvores junto às rulotes, 05 Base da Árvore, 06 Bosque, 07 Coreto e Tenda. Estado atual: ' + JSON.stringify(estado) + '\nPedido: ' + texto, cadeia[0].chave);
        if (j && typeof j === 'object') { bruto = { estados: j.estados || {}, pesos: j.pesos || null, raios: j.raios || {}, foco: j.foco || null, regime: j.regime || null }; origem = 'modelo'; }
      }
    } catch { /* fica nas regras */ }
  }
  const { p, avisos } = sanitizarProposta(bruto, live);
  if (vazio(p)) return json(200, { ok: false, nao_calibracao: !quer, texto: quer ? 'Não percebi que alterações queres. Exemplo: «o sensor 01 desativa e vai haver um evento grande perto do 03, ajusta tudo com sentido».' : 'Isto não parece um pedido de calibração.' });
  return json(200, { ok: true, origem, proposta: p, avisos, diff: diffProposta(p, live), explicacao: 'Proposta feita por ' + (origem === 'modelo' ? 'modelo de linguagem' : 'regras de interpretação') + '; nada foi gravado.' });
}
async function aplicarProposta(req, b) {
  const base = new URL(req.url).origin + new URL(req.url).pathname, h = { 'content-type': 'application/json', 'x-admin-token': req.headers.get('x-admin-token') || '' };
  const call = async body => { const r = await sensor(new Request(base, { method: 'POST', headers: h, body: JSON.stringify(body) })); const j = await r.json().catch(() => ({})); return { ok: r.ok && j.ok !== false, j }; };
  const live = await liveData(false); const { p } = sanitizarProposta(b.proposta || {}, live); const feitos = [];
  for (const [id, v] of Object.entries(p.estados)) { const r = await call({ estado_sensor: { sensor_id: id, ativo: v } }); if (!r.ok) return json(200, { ok: false, texto: 'falhou ao mudar o estado de ' + id.slice(-2) + ' (feito até aqui: ' + (feitos.join('; ') || 'nada') + ')' }); feitos.push('estado ' + id.slice(-2)); }
  if (p.pesos) { const r = await call({ pesos: Object.fromEntries(Object.entries(p.pesos).map(([k, v]) => [k, v / 100])) }); if (!r.ok) return json(200, { ok: false, texto: 'falhou ao gravar os pesos (feito até aqui: ' + (feitos.join('; ') || 'nada') + ')' }); feitos.push('pesos'); }
  for (const [id, v] of Object.entries(p.raios)) { const r = await call({ scope: 'sensor', key: id, radius_m: v }); if (!r.ok) return json(200, { ok: false, texto: 'falhou ao gravar o raio de ' + id.slice(-2) + ' (feito até aqui: ' + (feitos.join('; ') || 'nada') + ')' }); feitos.push('raio ' + id.slice(-2)); }
  const meta = {};
  if (p.foco) meta.foco = { ...p.foco, ate: new Date(Date.now() + p.foco.horas * 36e5).toISOString() };
  if (p.regime) meta.regime_forcado = { id: p.regime, ate: new Date(Date.now() + 3 * 36e5).toISOString() };
  if (Object.keys(meta).length) { const r = await call({ meta }); if (!r.ok) return json(200, { ok: false, texto: 'falhou ao gravar foco/regime (feito até aqui: ' + (feitos.join('; ') || 'nada') + ')' }); feitos.push('foco/regime'); }
  await logHist({ tipo: 'chat', texto: 'calibração pelo chat: ' + diffProposta(p, live).join(' | ').slice(0, 300) });
  return json(200, { ok: true, texto: 'Calibração do chat gravada ✓', feitos });
}

// ---------- calibrar com metaheurística (corre sobre os dados gravados; objetivo explícito) ----------
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function criarObjetivo(series) {
  const windowCache = new Map();
  const rawMeans = series.map(y => y.reduce((a,b) => a+b, 0) / y.length + 1);
  function windows(n, pct) {
    const tails = Array.from({length:n}, (_,i) => i+1 < 5 ? 0 : Math.floor((i+1)*pct/100));
    const key = n + '/' + (pct > 0 ? tails.join(',') : 'median');
    if (windowCache.has(key)) return windowCache.get(key);
    const all = series.map(y => {
      const out = new Float64Array(y.length), w = [];
      for (let i=0; i<y.length; i++) {
        if(i>=n) w.splice(w.indexOf(y[i-n]),1);
        let at=w.length; while(at>0 && w[at-1]>y[i]) at--;
        w.splice(at,0,y[i]);
        const len=w.length, mid=len>>1;
        const md=len%2?w[mid]:(w[mid-1]+w[mid])/2;
        if(pct<=0 || len<5){out[i]=md;continue}
        const k=tails[len-1]; let sum=0;
        for(let j=0;j<len;j++)sum+=w[Math.max(k,Math.min(len-1-k,j))];
        out[i]=(md+sum/len)/2;
      }
      return out;
    });
    windowCache.set(key,all);
    return all;
  }
  const K=series.length,L=Math.min(...series.map(s=>s.length));
  const fs=series.map(y=>new Float64Array(y.length));
  const centered=series.map(y=>new Float64Array(y.length));
  return function score(p) {
    const inputs=windows(Math.max(1,Math.round(p.n)),p.aparada);
    let sm=0,fid=0,cons=0,inter=0,cs=0,cn=0;
    const tailMeans=[],tailVars=[];
    for(let k=0;k<K;k++){
      const y=series[k],u=inputs[k],f=fs[k],d=centered[k],N=y.length;
      let sum=0,delta=0,err=0,tail=0;
      for(let i=0;i<N;i++){
        const prev=f[i-1], lim=i?Math.max(1,prev*p.lim60/100):0;
        const v=f[i]=i?Math.min(prev+lim,Math.max(prev-lim,u[i])):u[i];
        sum+=v;if(i)delta+=Math.abs(v-prev);err+=Math.abs(v-y[i]);
        if(i>=N-L)tail+=v;
      }
      const mu=sum/N,mt=tail/L;let variance=0,tv=0;
      for(let i=0;i<N;i++){const c=d[i]=f[i]-mu;variance+=c*c;if(i>=N-L)tv+=(f[i]-mt)**2}
      tailMeans[k]=mt;tailVars[k]=tv;
      sm+=delta/(N-1)/(mu+1);fid+=err/N/rawMeans[k];
      let tau=60;
      for(let lag=1;lag<=Math.min(60,N-2);lag++){
        let c=0;for(let i=lag;i<N;i++)c+=d[i]*d[i-lag];
        if(c/(variance||1)<0.368){tau=lag;break}
      }
      cons+=((p.dwell-tau)/Math.max(tau,10))**2;
    }
    for(let a=0;a<K;a++)for(let b=a+1;b<K;b++){
      if(tailVars[a]<=0||tailVars[b]<=0)continue;
      const x=fs[a],z=fs[b],ax=x.length-L,bx=z.length-L;
      let xy=0;for(let i=0;i<L;i++)xy+=(x[ax+i]-tailMeans[a])*(z[bx+i]-tailMeans[b]);
      cs+=xy/Math.sqrt(tailVars[a]*tailVars[b]);cn++;
    }
    sm/=K;fid/=K;cons/=K;inter=cn?1-cs/cn:0;
    const prior=0.05*((p.dwell-30)/30)**2+0.2*(p.re-1.15)**2;
    return {J:sm+0.8*fid+0.6*cons+0.5*inter+prior,sm,fid,cons,inter};
  };
}
const LIM = { dwell: [5, 90], re: [1, 1.6], n: [1, 15], aparada: [0, 40], lim60: [10, 20] }, KEYS = Object.keys(LIM);
const clampP = p => { const o = {}; for (const k of KEYS) o[k] = Math.min(LIM[k][1], Math.max(LIM[k][0], p[k])); o.n = Math.round(o.n); return o; };
function otimiza(score, base, metodo) {
  const R = mulberry(20261205); let evals = 0; const J = p => { evals++; return score(p).J; };
  let best = { ...base }, bj = J(best);
  const viz = (p, s) => { const o = {}; for (const k of KEYS) o[k] = p[k] + (R() * 2 - 1) * s * (LIM[k][1] - LIM[k][0]); return clampP(o); };
  if (metodo === 'sa') { let cur = { ...best }, cj = bj, T = 0.5; for (let i = 0; i < 400; i++) { const c = viz(cur, 0.15 * (1 - i / 400) + 0.02), j = J(c); if (j < cj || R() < Math.exp((cj - j) / T)) { cur = c; cj = j; } if (cj < bj) { best = { ...cur }; bj = cj; } T *= 0.985; } }
  else if (metodo === 'tabu') { let cur = { ...best }; const tabu = []; for (let i = 0; i < 80; i++) { let cb = null, cjb = Infinity; for (let k = 0; k < 8; k++) { const c = viz(cur, 0.12), key = KEYS.map(q => Math.round((c[q] - LIM[q][0]) / (LIM[q][1] - LIM[q][0]) * 10)).join(','); if (tabu.includes(key)) continue; const j = J(c); if (j < cjb) { cb = c; cjb = j; cb._k = key; } } if (!cb) continue; tabu.push(cb._k); if (tabu.length > 15) tabu.shift(); delete cb._k; cur = cb; if (cjb < bj) { best = { ...cb }; bj = cjb; } } }
  else { const NP = 14; let pop = Array.from({ length: NP }, (_, i) => i === 0 ? { ...best } : clampP(Object.fromEntries(KEYS.map(k => [k, LIM[k][0] + R() * (LIM[k][1] - LIM[k][0])])))), fit = pop.map(J); for (let g = 0; g < 28; g++) for (let i = 0; i < NP; i++) { const [a, b, c] = [0, 1, 2].map(() => pop[Math.floor(R() * NP)]); const tr = {}; const jr = Math.floor(R() * KEYS.length); KEYS.forEach((k, ix) => { tr[k] = (R() < 0.8 || ix === jr) ? a[k] + 0.6 * (b[k] - c[k]) : pop[i][k]; }); const t = clampP(tr), j = J(t); if (j <= fit[i]) { pop[i] = t; fit[i] = j; } } const ix = fit.indexOf(Math.min(...fit)); if (fit[ix] < bj) { best = pop[ix]; bj = fit[ix]; } }
  return { best: clampP(best), J: bj, evals };
}

// ---------- /raw: últimas leituras tal como gravadas + cada passo da calibração (só leitura; dados reais) ----------
async function rawRota(req) {
  const u = new URL(req.url), n = Math.min(30, Math.max(1, Math.round(Number(u.searchParams.get('n')) || 10)));
  const adm = await tokOk(req.headers.get('x-admin-token'), 'admin');
  const [cfg, live] = await Promise.all([cfgRows(), liveData(false)]); lerMeta(cfg);
  const mult = live.smart && live.smart.on ? live.smart.mult : live.mult_total, regime = live.smart && live.smart.on ? (live.smart.nome || live.smart.regime) : null;
  const act = live.sensors.filter(s => s.online && !s.desativado), soma = Math.round(live.sensors.reduce((a, s) => a + s.peso, 0) * 1e6) / 1e6, somaOk = !act.length || Math.abs(soma - 1) <= 0.001;
  const R = (x, d = 3) => x == null ? null : Math.round(Number(x) * 10 ** d) / 10 ** d, I = x => x == null ? null : Math.round(Number(x));
  const sensores = await Promise.all(live.sensors.map(async s => {
    const id = s.sensor_id;
    let rows = ((await sb(`festival_sensor_readings?select=ts,boots,seq,wifi,ble,rssi_dbm,thr_dbm,people_raw,people_smooth,cfg_applied:raw->cfg_applied&sensor_id=eq.${id}&raw->>test=is.null&order=ts.desc&limit=300`)) || []).reverse();
    if (s.duplicado && s.duplicado.detetado) rows = rows.filter(r => Number(r.boots) === Number(s.duplicado.escolhido));
    const res = makeResolver(cfg, id), st = { raws: [], sm: null, t: null }; const ser = rows.map(r => step(st, r, res(r.ts)));
    const k = rows.length, ult = k ? rows[k - 1] : null, d = k ? ser[k - 1] : null;
    const j5 = k ? ser.filter((_, i) => Date.parse(rows[i].ts) >= Date.parse(ult.ts) - 300e3).map(x => x.smooth) : [];
    const m5 = j5.length ? j5.reduce((a, v) => a + v, 0) / j5.length : null;
    const ativo = s.online && !s.desativado, contrib = ativo && d ? mult * d.smooth * s.peso : 0, f = adm ? (x => R(x, 3)) : I;
    return { id, zona: s.zona, estado: s.estado, ativo, ultimo: ult ? ult.ts : null, idade_s: s.age_s,
      cfg: { desejada: s.cfg_ver, aplicada: s.cfg_applied, aplicada_em: s.cfg_applied_at || null, aplicada_exato: !!s.cfg_applied_exato, sniff_s: s.sniff_s, sincronizada: s.cfg_sincronizada === true, raio_m: s.radius_m, limiar_dbm: s.thr_dbm, fator: R(s.fator, 4), offset: s.offset },
      leituras: rows.slice(-n).reverse().map((r, i) => ({ ts: r.ts, wifi: r.wifi, ble: r.ble, dispositivos: Math.max(Number(r.wifi) || 0, Number(r.ble) || 0), rssi_dbm: adm ? r.rssi_dbm : I(r.rssi_dbm), limiar_dbm: r.thr_dbm, raio_m: res(r.ts).radius_m, pessoas_gravadas: r.people_raw == null ? null : f(r.people_raw), seq: r.seq, boots: r.boots })),
      passos_legado: ult && d ? { dispositivos: f(d.dev), pessoas_calibradas: f(d.raw), mediana: f(d.med), limpo: f(d.smooth), media_5min: f(m5), peso: adm ? R(s.peso, 6) : null, peso_pct: Math.round(s.peso * 1000) / 10, mult: R(mult, 3), regime, contribuicao: f(contrib) } : null,
      canonico: s.v2_passos ? { ...s.v2_passos, ativo: ativo, conta: (live.v2 && live.v2.conta || {})[id] ?? 0, total: live.people_total_est, travao: live.v2 && live.v2.travado || null,
        formula: 'contagem limpa ÷ div_raio ÷ div_onda × ganho × f_prox = pess · Σ(W × pess) × K = total (travões) · CONTA = total × W' } : null,
      verificacoes: { pesos_somam: somaOk, calibracao_aplicada: s.cfg_sincronizada === true } };
  }));
  return json(200, { at: new Date().toISOString(), n, modo: adm ? 'admin' : 'publico', mult: R(mult, 3), regime, soma_pesos: soma, pesos_somam: somaOk, total: live.people_total_est, sensores,
    nota: 'Valores das tabelas reais, sem simulação. Passos: dispositivos (o maior entre Wi-Fi e BLE) → × fator + offset → mediana móvel → limites e suavização → média de 5 min (informativa) → × peso efetivo → × multiplicador. A contribuição usa o valor limpo mais recente.' });
}
async function otimizar(req) {
  if (req.method !== 'POST') return json(405, { error: 'metodo' });
  if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { ok: false, error: 'token', texto: 'não autorizado' });
  const b = await req.json().catch(() => ({})); const metodo = ['sa', 'tabu', 'de'].includes(b.metodo) ? b.metodo : 'sa';
  const cfg = await cfgRows(); lerMeta(cfg);
  const ate = new Date(), desde = new Date(ate.getTime() - 24 * 3600e3);
  const rows = await destilarTodos(desde, ate, 'minute') || [];
  const by = {}; for (const r of rows) (by[r.sensor_id] = by[r.sensor_id] || []).push(Number(r.disp) || 0);
  const series = Object.values(by).filter(a => a.length >= 30);
  if (!series.length) return json(200, { ok: false, texto: 'Registos insuficientes para calibrar: são precisos pelo menos 30 minutos com dados de um sensor nas últimas 24 h.' });
  const base = clampP({ dwell: META.dwell_min, re: META.reentrada, n: META.mediana_n, aparada: META.aparada.pct, lim60: META.lim60.pct });
  const score = criarObjetivo(series), a0 = score(base), t0 = Date.now(); const o = otimiza(score, base, metodo);
  o.best = {...o.best, dwell:Math.round(o.best.dwell), re:Math.round(o.best.re*100)/100, aparada:Math.round(o.best.aparada), lim60:Math.round(o.best.lim60)};
  let a1=score(o.best); if(a1.J>a0.J){o.best={...base};a1=a0}
  const NOME = { sa: 'Recozimento simulado (Simulated Annealing)', tabu: 'Pesquisa tabu (Tabu Search)', de: 'Evolução diferencial (Differential Evolution)' };
  return json(200, { ok: true, metodo, metodo_nome: NOME[metodo], minutos_usados: series.reduce((a, s) => a + s.length, 0), sensores_usados: series.length, avaliacoes: o.evals, ms: Date.now() - t0,
    atual: { dwell_min: base.dwell, reentrada: Math.round(base.re * 100) / 100, mediana_n: base.n, aparada_pct: Math.round(base.aparada), lim60_pct: Math.round(base.lim60) },
    proposta: { dwell_min: Math.round(o.best.dwell), reentrada: Math.round(o.best.re * 100) / 100, mediana_n: o.best.n, aparada_pct: Math.round(o.best.aparada), lim60_pct: Math.round(o.best.lim60) },
    J_atual: Math.round(a0.J * 1000) / 1000, J_proposta: Math.round(a1.J * 1000) / 1000, partes_atual: { suavidade: Math.round(a0.sm * 1000) / 1000, fidelidade: Math.round(a0.fid * 1000) / 1000, permanencia: Math.round(a0.cons * 1000) / 1000, entre_sensores: Math.round(a0.inter * 1000) / 1000 }, partes_proposta: { suavidade: Math.round(a1.sm * 1000) / 1000, fidelidade: Math.round(a1.fid * 1000) / 1000, permanencia: Math.round(a1.cons * 1000) / 1000, entre_sensores: Math.round(a1.inter * 1000) / 1000 },
    objetivo: 'J = suavidade + 0,8 × fidelidade aos dados + 0,6 × consistência da permanência com o tempo em que a contagem se mantém (decaimento da autocorrelação) + 0,5 × coerência entre sensores + referência (30 min, 1,15). Menor é melhor.',
    aviso: 'Não há contagem manual de referência: este objetivo mede suavidade, fidelidade, permanência e coerência entre sensores. Não prova exatidão absoluta; confirma com uma contagem manual antes de confiar.' });
}

// ==== PLANOS BEGIN ==== (t471u: Plano A > X > Z; t473u: etiqueta estimativaX / estimativaZ / estimativA)
// A = dados reais (só admin). X = 2..4+ sensores reais ativos. Z = 1 sensor (ancorado) ou 0 sensores há >30 min (contenção).
const PL_FAIXAS = [[8, 10], [10, 12], [12, 15], [15, 17], [17, 19], [19, 21], [21, 24], [0, 4], [4, 8]];
const PL_FAIXA_ID = ['08-10', '10-12', '12-15', '15-17', '17-19', '19-21', '21-00', '00-04', '04-08'];
const PL_ZONAS = ['Z01', 'Z02', 'Z03', 'Z04', 'Z05', 'Z06', 'Z07'];
const PL_ZONA_NOME = { Z01: 'Zona 1 · Mercado superior', Z02: 'Zona 2 · Mercado inferior', Z03: 'Zona 3 · Presépio / Pai Natal', Z04: 'Zona 4 · Rulotes', Z05: 'Zona 5 · Árvore de Natal', Z06: 'Zona 6 · Bosque', Z07: 'Zona 7 · Coreto / Palco / Tenda' };
const PL_AREAS = [{ id: 'mercado', nome: 'Zona Mercado (01 + 02)', z: ['Z01', 'Z02'] }, { id: 'presepio', nome: 'Presépio / Pai Natal', z: ['Z03'] }, { id: 'rulotes', nome: 'Rulotes', z: ['Z04'] }, { id: 'arvore', nome: 'Árvore de Natal', z: ['Z05'] }, { id: 'bosque', nome: 'Bosque', z: ['Z06'] }, { id: 'palco', nome: 'Coreto / Palco / Tenda', z: ['Z07'] }];
// Intervalos base do Gonçalo (fim de semana), por faixa 08–10 … 04–08 — valores de referência dele, não medições.
const PL_BASE = {
  Z01: [[2, 5], [12, 26], [15, 32], [20, 42], [16, 34], [4, 10], [1, 4], [0, 2], [0, 2]],
  Z02: [[2, 5], [11, 24], [14, 30], [18, 38], [15, 32], [4, 9], [1, 4], [0, 2], [0, 2]],
  Z03: [[3, 7], [22, 45], [25, 50], [36, 70], [28, 55], [6, 14], [2, 5], [0, 2], [0, 2]],
  Z04: [[1, 3], [8, 18], [14, 30], [12, 26], [12, 26], [5, 12], [2, 5], [0, 1], [0, 1]],
  Z05: [[2, 5], [10, 22], [12, 26], [15, 32], [14, 28], [4, 9], [1, 4], [0, 1], [0, 1]],
  Z06: [[1, 4], [8, 18], [10, 22], [12, 26], [10, 22], [3, 7], [1, 3], [0, 1], [0, 1]],
  Z07: [[4, 9], [28, 58], [30, 62], [45, 88], [36, 72], [8, 18], [2, 6], [0, 2], [0, 2]],
  TOTAL: [[15, 36], [97, 219], [120, 270], [163, 360], [131, 289], [34, 75], [10, 28], [0, 11], [0, 11]] };
// Dias: tipo, horário, fator face ao sáb. 5 dez. (~319) e picos locais — derivados do texto do Gonçalo (t471u).
const PL_DIAS = {
  '2026-12-05': { t: 'fds', a: [10, 19], f: 1.00, p: [] },
  '2026-12-06': { t: 'fds', a: [10, 19], f: 0.95, p: [{ i: 10.5, e: 12, f: 1.05 }, { i: 14, e: 17, f: 1.05 }] },
  '2026-12-07': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 16.5, e: 18.5, f: 1.12 }] },
  '2026-12-08': { t: 'feriado', a: [10, 19], f: 0.95, p: [{ i: 10.5, e: 11.5, f: 1.08 }, { i: 15, e: 17, f: 1.05 }] },
  '2026-12-09': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] },
  '2026-12-10': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] },
  '2026-12-11': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 15.5, e: 17.5, f: 1.10, z: { Z07: 1.25 } }] },
  '2026-12-12': { t: 'fds', a: [10, 19], f: 1.12, p: [{ i: 10.5, e: 12, f: 1.08 }, { i: 15, e: 17.5, f: 1.10 }] },
  '2026-12-13': { t: 'fds', a: [10, 19], f: 0.95, p: [{ i: 10.5, e: 12.5, f: 1.05 }, { i: 15.5, e: 17, f: 1.05 }] },
  '2026-12-14': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] },
  '2026-12-15': { t: 'util', a: [13, 19], f: 0.50, p: [{ i: 16.5, e: 18.5, f: 1.12 }] },
  '2026-12-16': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 15.5, e: 17.5, f: 1.10, z: { Z07: 1.25 } }] },
  '2026-12-17': { t: 'util', a: [13, 19], f: 0.50, p: [] },
  '2026-12-18': { t: 'util', a: [13, 19], f: 0.55, p: [{ i: 15.5, e: 17.5, f: 1.10, z: { Z07: 1.25 } }] },
  '2026-12-19': { t: 'fds', a: [10, 19], f: 1.20, p: [{ i: 15, e: 17.5, f: 1.12, z: { Z07: 1.1 } }] },
  '2026-12-20': { t: 'fds', a: [10, 19], f: 1.08, p: [{ i: 15, e: 17.5, f: 1.06 }] },
  '2026-12-21': { t: 'util', a: [13, 19], f: 0.65, p: [{ i: 16, e: 19, f: 1.20 }] },
  '2026-12-22': { t: 'util', a: [13, 19], f: 0.65, p: [{ i: 16, e: 19, f: 1.20 }] },
  '2026-12-23': { t: 'util', a: [13, 19], f: 0.65, p: [{ i: 16, e: 19, f: 1.20 }] },
  '2027-01-06': { t: 'janeiras', a: [21, 22.5], f: 0.0, p: [{ i: 21, e: 22.5, f: 1, z: { Z03: 1, Z07: 1 } }], nota: 'Cantar das Janeiras 21h00 (Paços do Concelho → Largo de São João)' } };
const PL_CFG_DEF = { cob: { '4': 1.0, '3': 0.85, '2': 0.7, '1': 0.6 }, cap_total_pct: 6, cap_total_min: 3, cap_zona_pct: 8, cap_zona_min: 1, ma_min: 5, tol_s: 3600, z_marca_publica: true, plano_publico: 'A' };
const PL_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), PL_LXC = new Map();
const plLx = ms => { const km = Math.floor(ms / 60000); const hit = PL_LXC.get(km); if (hit) return hit; if (PL_LXC.size > 5000) PL_LXC.clear(); const r = plLx0(ms); PL_LXC.set(km, r); return r; };
const plLx0 = ms => { const d = new Date(ms); const p = PL_FMT.formatToParts(d); const g = k => p.find(x => x.type === k).value; return { dia: `${g('year')}-${g('month')}-${g('day')}`, h: Number(g('hour')) + Number(g('minute')) / 60 }; };
const plFaixa = h => PL_FAIXAS.findIndex(([a, z]) => h >= a && h < z);
// dia festivo (08h→08h): 00–08 pertence ao dia anterior
function plDiaFest(ms) { const L = plLx(ms); if (L.h >= 8) return L.dia; return plLx(ms - 9 * 3600e3).dia; }
function plDiaInfo(dia) { if (PL_DIAS[dia]) return PL_DIAS[dia]; return { t: 'fechado', a: null, f: 0.12, p: [] }; }
// fator de escala (horário + dia + picos) para uma zona numa hora
function plEscala(ms, z) {
  const fd = plDiaFest(ms), di = plDiaInfo(fd), h = plLx(ms).h, b = plFaixa(h);
  if (di.t === 'janeiras') { const ev = h >= 20.5 && h < 23; return ev ? (z === 'Z03' || z === 'Z07' || z === 'TOTAL' ? 0.9 : 0.6) : 0.12; }
  if (di.t === 'fechado') return 0.12;
  let f = di.f;
  if (di.t === 'util') { if (b === 0 || b === 1) f *= 0.25; else if (b === 2) f *= h < 13 ? 0.35 : 0.8; }
  for (const p of di.p || []) if (h >= p.i && h < p.e) f *= (p.z && p.z[z]) ? p.z[z] : p.f;
  return f;
}
// intervalo [lo, hi] e valor médio da zona no instante (interpolação entre centros de faixa para não haver degraus)
function plIntervalo(ms, z) {
  const h = plLx(ms).h, b = plFaixa(h), base = PL_BASE[z][b], f = plEscala(ms, z);
  return { lo: Math.floor(base[0] * f), hi: Math.max(Math.ceil(base[1] * f), Math.floor(base[0] * f)), faixa: PL_FAIXA_ID[b], f };
}
function plMid(ms, z) {
  const h = plLx(ms).h, b = plFaixa(h), [a, e] = PL_FAIXAS[b], c = (a + e) / 2;
  const viz = h < c ? (b + 8) % 9 : (b + 1) % 9, [va, ve] = PL_FAIXAS[viz], cv = (va + ve) / 2;
  const m0 = (PL_BASE[z][b][0] + PL_BASE[z][b][1]) / 2, m1 = (PL_BASE[z][viz][0] + PL_BASE[z][viz][1]) / 2;
  const dist = Math.abs(h - c), meio = (e - a) / 2 + (ve - va) / 2, w = clampV(dist / meio, 0, 0.5);
  void cv; const ivz = plIntervalo(ms, z); return clampV((m0 * (1 - w) + m1 * w) * plEscala(ms, z), ivz.lo, ivz.hi);   // t529u: a média nunca sai da banda do calendário
}
const plOsc = (ms, i) => { const m = ms / 60000; return 1 + 0.07 * Math.sin(2 * Math.PI * m / 23 + i * 1.7) + 0.04 * Math.sin(2 * Math.PI * m / 61 + i * 0.9); };
function plIntSoma(obj, alvo) { const ks = Object.keys(obj), fl = {}; let s = 0; for (const k of ks) { fl[k] = Math.floor(Math.max(0, obj[k])); s += fl[k]; } const resto = ks.map(k => [k, obj[k] - fl[k]]).sort((a, b) => b[1] - a[1]); let i = 0; while (s < alvo && resto.length) { fl[resto[i % resto.length][0]]++; s++; i++; } return fl; }
const plPct = obj => { const t = Object.values(obj).reduce((a, b) => a + b, 0); if (!t) return Object.fromEntries(Object.keys(obj).map(k => [k, 0])); return plIntSoma(Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v * 100 / t])), 100); };
// Passo de 1 minuto (t529u). A por predefinição = total e zonas do motor (o mesmo número no admin e no público).
// X = só em falha: o mesmo motor, com guarda de coerência face ao último A (±18 % + 1 %/min) e rampa ±4 %/min.
// Z = falha/contenção: continuação do passado recente (tendência dos últimos 45 min, amortecida) a convergir suavemente para o perfil do calendário (ancorado ao último A), ±3 %/min. Nunca é média de A.
function planoPasso(ms, reais, prev, cfgIn) {
  const cfg = { ...PL_CFG_DEF, ...(cfgIn || {}), cob: { ...PL_CFG_DEF.cob, ...((cfgIn || {}).cob || {}) } };
  const ult0 = prev.length ? prev[prev.length - 1] : null, ult = ult0 && ult0.total != null && (!ult0.minute || ms - Date.parse(ult0.minute) <= 5 * 60e3) ? ult0 : null;
  const aberto = (() => { const di = plDiaInfo(plDiaFest(ms)), h = plLx(ms).h; return !!(di.a && h >= di.a[0] && h < di.a[1]); })();
  const act = PL_ZONAS.filter(z => reais[z] && reais[z].ativo && reais[z].idade_s <= cfg.tol_s), n = act.length;
  const ORD = { A: 3, X: 2, Z: 1 }, sel = ORD[cfg.plano_publico] ? cfg.plano_publico : 'A';   // o seletor do admin é um TETO (só pode baixar)
  const perm = ORD[cfg.permitido] ? cfg.permitido : (n >= 3 ? 'A' : n >= 2 ? 'X' : 'Z');
  const iv = {}, mid = {}; for (const z of PL_ZONAS) { iv[z] = plIntervalo(ms, z); mid[z] = clampV(plMid(ms, z), iv[z].lo, iv[z].hi); }
  const calT = PL_ZONAS.reduce((s, z) => s + mid[z], 0);
  const contaAt = Object.fromEntries(act.map(z => [z, Math.max(0, Number(reais[z].conta != null ? reais[z].conta : reais[z].p) || 0)])), sConta = Object.values(contaAt).reduce((a, b) => a + b, 0);
  let mot = cfg.motor && cfg.motor.ok && cfg.motor.I != null ? Number(cfg.motor.I) : null;
  if (mot == null && n) { const sMidA = act.reduce((s, z) => s + mid[z], 0); mot = reais[act[0]].conta != null ? sConta : (sMidA > 0 ? sConta * calT / sMidA : sConta); }   // simulações sem motor: soma das zonas
  let plano = ORD[sel] <= ORD[perm] ? sel : perm; if (plano !== 'Z' && (mot == null || !n)) plano = 'Z';
  let lastA = null; for (let i = prev.length - 1; i >= 0; i--) if (prev[i].plano === 'A' && prev[i].total != null) { lastA = { total: prev[i].total, ms: prev[i].minute ? Date.parse(prev[i].minute) : ms - (prev.length - i) * 60e3 }; break; }
  let minZ = 0; for (let i = prev.length - 1; i >= 0 && prev[i].plano === 'Z'; i--) minZ++;
  const passo = (base, pct, mn) => Math.max(mn, base * pct / 100);
  let alvo, partes, guarda = null;
  if (plano === 'A' || plano === 'X') {
    alvo = mot; partes = sConta > 0 ? Object.fromEntries(PL_ZONAS.map(z => [z, (contaAt[z] || 0) / sConta])) : Object.fromEntries(PL_ZONAS.map(z => [z, act.includes(z) ? mid[z] / Math.max(1e-9, act.reduce((s, y) => s + mid[y], 0)) : 0]));
    if (plano === 'X' && lastA) { const b = 0.18 + 0.01 * Math.max(0, (ms - lastA.ms) / 60e3), lo = lastA.total * (1 - b), hi = lastA.total * (1 + b); if (alvo < lo || alvo > hi) guarda = 'X limitado a ±' + Math.round(b * 100) + ' % do último A (' + lastA.total + ')'; alvo = clampV(alvo, lo, hi); }
  } else {
    const ser = prev.filter(p => p.total != null).slice(-45), base = ult ? ult.total : (ser.length ? ser[ser.length - 1].total : calT);
    let slope = 0; if (ser.length >= 10) { const N = ser.length, xm = (N - 1) / 2, ym = ser.reduce((s, p) => s + p.total, 0) / N; let sxy = 0, sxx = 0; ser.forEach((p, i) => { sxy += (i - xm) * (p.total - ym); sxx += (i - xm) * (i - xm); }); slope = sxx > 0 ? sxy / sxx : 0; slope = clampV(slope, -0.03 * base - 1, 0.03 * base + 1); }
    const proj = base + slope * Math.pow(0.5, minZ / 10);   // tendência recente, amortecida (meia-vida 10 min, t533u)
    let anc = 1; if (lastA) { const cA = PL_ZONAS.reduce((s, z) => s + clampV(plMid(lastA.ms, z), plIntervalo(lastA.ms, z).lo, plIntervalo(lastA.ms, z).hi), 0); if (cA > 1) anc = clampV(lastA.total / cA, 0.4, 2.5); }
    const calAlvo = calT * Math.pow(anc, Math.max(0, 1 - minZ / 240)), w = clampV(minZ / 90, 0, 1);   // calendário ancorado ao último A; a âncora desvanece em 2 h
    alvo = (1 - w) * proj + w * calAlvo;
    if (lastA) { const minA = (ms - lastA.ms) / 60e3, b = Math.min(0.35, 0.10 + 0.004 * minA), lo = lastA.total * (1 - b), hi = lastA.total * (1 + b); if (alvo < lo || alvo > hi) guarda = 'Z limitado a ±' + Math.round(b * 100) + ' % do último A (' + lastA.total + ')'; alvo = clampV(alvo, lo, hi); }   // t533u: desvio acumulado limitado (10 % + 0,4 %/min, máx. 35 %)
    const uz = ult && ult.zonas ? ult.zonas : null, eleg = PL_ZONAS.filter(z => act.includes(z) || (uz && uz[z] > 0)), E = eleg.length ? eleg : PL_ZONAS, sU = uz ? E.reduce((s, z) => s + (uz[z] || 0), 0) : 0, sM = E.reduce((s, z) => s + mid[z], 0);
    partes = Object.fromEntries(PL_ZONAS.map(z => [z, !E.includes(z) ? 0 : (1 - w) * (sU > 0 ? (uz[z] || 0) / sU : mid[z] / Math.max(1e-9, sM)) + w * mid[z] / Math.max(1e-9, sM)]));
  }
  if (ult) { const d = passo(ult.total, plano === 'A' ? 6 : plano === 'X' ? 4 : 3, plano === 'A' ? 2 : 1), a2 = clampV(alvo, ult.total - d, ult.total + d); if (a2 !== alvo) guarda = (guarda ? guarda + ' · ' : '') + 'rampa ±' + Math.round(d) + '/min'; alvo = a2; }
  const total = Math.max(0, Math.round(alvo)), zf = Object.fromEntries(PL_ZONAS.map(z => [z, (partes[z] || 0) * total])), zi = plIntSoma(zf, total);
  const areas = PL_AREAS.map(a => ({ id: a.id, nome: a.nome, pessoas: a.z.reduce((s, z) => s + zi[z], 0) }));
  const tag = plano === 'X' ? 'estimativaX' : plano === 'A' ? 'estimativA' : 'estimativaZ', modo = plano === 'A' ? 'A' + n : plano === 'X' ? 'X' + Math.min(n, 4) : 'Z' + (minZ + 1);
  return { minute: new Date(Math.floor(ms / 60000) * 60000).toISOString(), plano, modo, plano_publico: sel, permitido: perm, plano_efetivo: plano, n_ativos: n, ativos: act, aberto, total, zonas: zi, pct: plPct(zi), areas, tag,
    detalhe: { motor_total: mot != null ? Math.round(mot * 10) / 10 : null, ultimo_A: lastA ? lastA.total : null, minutos_em_Z: plano === 'Z' ? minZ + 1 : 0, guarda, calendario_total: Math.round(calT), faixa: iv.Z01.faixa, intervalos: Object.fromEntries(PL_ZONAS.map(z => [z, [iv[z].lo, iv[z].hi]])), media_calendario: Object.fromEntries(PL_ZONAS.map(z => [z, Math.round(mid[z] * 10) / 10])) },
    zr: Object.fromEntries(Object.entries(zf).map(([k, v]) => [k, Math.round(v * 100) / 100])), zp: Object.fromEntries(Object.entries(zf).map(([k, v]) => [k, Math.round(v * 100) / 100])) };
}

const plCfgCache = { t: 0, v: null };
async function plCfg() { if (plCfgCache.v && Date.now() - plCfgCache.t < 30e3) return plCfgCache.v; const cfg = await cfgRows(); const e = extra(cfg.find(r => r.scope === 'all') || {}); plCfgCache.v = { ...PL_CFG_DEF, ...(e.planos || {}) }; plCfgCache.t = Date.now(); return plCfgCache.v; }
// reais (Plano A) a partir do /live completo: pessoas da zona do motor v2 (canónico) + idade real
function plReaisDeLive(live, tol) {
  const o = {};
  for (const s of live.sensors) { const z = 'Z' + s.sensor_id.slice(-2); const v = s.v2 || {}; const age = s.age_s == null ? 1e9 : s.age_s;
    o[z] = { ativo: !s.desativado && age <= tol && ((live.v2 && live.v2.ativos) || []).includes(s.sensor_id) && (v.estado === 'ativo' || v.estado === 'fraco'), p: v.zona_real, conta: v.conta ?? null, idade_s: age, ultimo: s.last_ts, estado_real: age <= 60 ? 'REAL' : age <= tol ? 'TOLERÂNCIA' : 'SEM LEITURA REAL' }; }
  return o;
}
async function planoAgora(live, gravar) {
  const cfg = await plCfg(), now = Date.parse(live.at) || Date.now(), mAtual = new Date(Math.floor(now / 60000) * 60000).toISOString();
  const prev = ((await sb(`plan_pub_1m?select=minute,plano,total,zr,zp,n_ativos&minute=lt.${mAtual}&minute=gte.${new Date(now - 180 * 60e3).toISOString()}&order=minute.asc`).catch(() => null)) || []);
  const reais = plReaisDeLive(live, cfg.tol_s), nAgora = Object.values(reais).filter(x => x.ativo).length, fresco = Object.values(reais).some(x => x.ativo && x.idade_s <= 300), h1 = prev.map(x => x.n_ativos).filter(v => v != null);
  const motor = { ok: !!(live.v2 && live.v2.ok !== false) && live.people_total_est != null, I: live.people_total_est };
  const falhas = []; if (!motor.ok) falhas.push('motor sem total'); if (nAgora < 2) falhas.push('menos de 2 sensores ativos'); else if (nAgora < 3) falhas.push('só 2 sensores ativos (mínimo 3 para A)');   // t618u: removida a falha 'nenhum sensor com leitura < 5 min' (condicao extra nao definida pelo Goncalo)
  const perm = !motor.ok || nAgora < 2 ? 'Z' : falhas.length ? 'X' : 'A', zCond = { ok: perm === 'A', permitido: perm, minimo: 3, min_ativos_1h: nAgora, agora: nAgora, minutos_1h: h1.length, falhas, regra: 'A por predefinição; X só com falha (2 sensores ativos ou nenhum com leitura < 5 min); Z se motor sem total, < 2 sensores ou contenção no admin' };   // t529u
  const r = planoPasso(now, reais, prev, { ...cfg, permitido: perm, motor }); r.z_cond = zCond;
  r.reais = reais; r.marca_publica = cfg.z_marca_publica !== false;
  if (gravar) await sb('plan_pub_1m?on_conflict=minute', { method: 'POST', body: JSON.stringify([{ minute: r.minute, plano: r.plano, modo: r.modo, n_ativos: r.n_ativos, ativos: r.ativos, total: r.total, zonas: r.zonas, zr: r.zr, zp: r.zp, areas: r.areas, detalhe: r.detalhe, fonte: 'live' }]), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }).catch(() => null);
  return r;
}
// Vista pública: só X/Z, nada do Plano A (sem contagens reais, sem rede, sem idades, sem falhas)
function vistaPublica(live, pl) {
  const zPorS = id => 'Z' + id.slice(-2);
  const sensors = live.sensors.map(s => { const z = zPorS(s.sensor_id); return { sensor_id: s.sensor_id, node_id: s.node_id, zona: s.zona, grupo: s.grupo, lat: s.lat, lon: s.lon, x_m: s.x_m, y_m: s.y_m, z_m: s.z_m, area_m2: s.area_m2,
    ...(() => { const pz = pl.zonas[z] || 0; return { estado: 'ligado', online: true, pessoas: pz, contributo: pz, v2: { estado: 'ativo', subtitulo: null } }; })() }; });   // t536u: público neutro — nenhum sinal de falha (o admin mantém o estado completo)
  const tot = pl.total, m = Math.max(2, Math.round(tot * 0.06));
  return { api: VERSAO, at: live.at, aberto: live.aberto, publico: true, people_total_est: tot, people_total_min: Math.max(0, tot - m), people_total_max: tot + m, people_faixa: 'entre ' + Math.max(0, tot - m) + ' e ' + (tot + m),
    etiqueta: pl.marca_publica ? pl.tag : null, faixa_horaria: pl.detalhe.faixa, zonas: PL_ZONAS.map(z => ({ id: z, nome: PL_ZONA_NOME[z], pessoas: pl.zonas[z] })), areas: pl.areas,
    online: live.sensors.length, n_sensores: live.sensors.length, plano: pl.plano,
    smart: live.smart ? { on: live.smart.on, regime: live.smart.regime, nome: live.smart.nome, nome_en: live.smart.nome_en, proximo: live.smart.proximo, proximo_nome: live.smart.proximo_nome } : null,
    v2: { on: true, ok: true, regime_nome: live.v2 && live.v2.regime_nome }, recinto_m2: live.recinto_m2, lotacao_referencia: live.lotacao_referencia, cobertura_m2: live.recinto_m2, cobertura_grelha: TERR_FULL ? { x0: TERR_FULL.x0, y0: TERR_FULL.y0, step: TERR_FULL.step, cols: TERR_FULL.cols, rows: TERR_FULL.rows, grelha: TERR_FULL.grelha, lon0: TERR_FULL.lon0, lat0: TERR_FULL.lat0 } : null,
    formula_total: 'total do motor (o mesmo do admin), variação por minuto limitada', alertas: [], sensors, config: [], llm: live.llm };
}
// relatório público a partir da série publicada (9 faixas × TOTAL, zonas e áreas)
async function relatorioPlanos(dias, faixas, admin) {
  const ini = '2026-12-05T08:00:00Z';
  const rows = []; { let desde = ini; for (let pg = 0; pg < 60; pg++) { const lote = (await sb(`plan_pub_1m?select=minute,plano,modo,n_ativos,total,zonas,areas&minute=gt.${encodeURIComponent(desde)}&order=minute.asc&limit=1000`).catch(() => null)) || []; rows.push(...lote); if (lote.length < 1000) break; desde = lote[lote.length - 1].minute; } }
  const acc = {}, hrs = {};
  for (const r of rows) { const ms = Date.parse(r.minute), fd = plDiaFest(ms), b = PL_FAIXA_ID[plFaixa(plLx(ms).h)]; if (dias && dias.length && !dias.includes(fd)) continue; if (faixas && faixas.length && !faixas.includes(b)) continue;
    { const hh = Math.floor(plLx(ms).h), hd = ((hrs[fd] = hrs[fd] || {})[hh] = hrs[fd][hh] || { T: [], pl: {} }); hd.T.push(r.total); hd.pl[r.plano] = (hd.pl[r.plano] || 0) + 1; }
    const o = ((acc[fd] = acc[fd] || {})[b] = acc[fd][b] || { n: 0, T: [], z: {}, a: {}, planos: {} }); o.n++; o.T.push(r.total); o.planos[r.plano] = (o.planos[r.plano] || 0) + 1;
    for (const z of PL_ZONAS) (o.z[z] = o.z[z] || []).push((r.zonas || {})[z] || 0); for (const a of r.areas || []) (o.a[a.id] = o.a[a.id] || []).push(a.pessoas); }
  const med = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
  const out = Object.keys(acc).sort().map(d => ({ dia: d, horas: Object.keys(hrs[d] || {}).map(Number).sort((a, b) => ((a + 16) % 24) - ((b + 16) % 24)).map(h => { const o = hrs[d][h], pl = Object.entries(o.pl).sort((a, c) => c[1] - a[1])[0][0]; return { h, media: med(o.T), pico: Math.max(...o.T), minutos: o.T.length, etiqueta: pl === 'X' ? 'estimativaX' : pl === 'A' ? 'estimativA' : 'estimativaZ' }; }), faixas: PL_FAIXA_ID.filter(b => acc[d][b]).map(b => { const o = acc[d][b], pl = Object.entries(o.planos).sort((a, c) => c[1] - a[1])[0][0];
    return { faixa: b, minutos: o.n, total: med(o.T), pico: Math.max(...o.T), zonas: PL_ZONAS.map(z => ({ id: z, nome: PL_ZONA_NOME[z], media: med(o.z[z] || []) })), areas: PL_AREAS.map(a => ({ id: a.id, nome: a.nome, media: med(o.a[a.id] || []) })), etiqueta: pl === 'X' ? 'estimativaX' : pl === 'A' ? 'estimativA' : 'estimativaZ', ...(admin ? { planos_min: o.planos } : {}) }; }) }));
  return out;
}
// ==== PLANOS END ====
// ==== PLANOS EXTRA BEGIN ====
// Linha canónica por sensor (genérica por id): contagem limpa → ÷ div_raio (uma vez) → ÷ div_onda (uma vez) → × ganho → × f_prox → pess → × W → Σ → × K → travões → total/CONTA
function zonaRealCanon(clean, thr, cfg, rg, id, fProx) {
  const d = thr != null ? v2Div(cfg, thr) : { div: (cfg.raios[(rg.R || {})[id] || 'R2'] || { div: 1 }).div };
  const ids = v2Ids(cfg), iB = ids.indexOf(id), B = v2B(rg, ids), Bs = B.reduce((a, b) => a + b, 0) || 1, g = (cfg.sensores[id] || {}).ganho ?? 1;
  const pess = Math.max(0, clean - v2Ruido(cfg, id, thr, (rg.R || {})[id] || 'R2')) * g * (fProx || 1) / (d.div * rg.div_onda);
  return { pess, zona: pess * rg.k * (iB >= 0 ? B[iB] : Bs / ids.length) / Bs, div_raio: d.div, div_onda: rg.div_onda, ganho: g, k: rg.k };
}
async function planoRota(req) {
  const u = new URL(req.url), adm = await tokOk(req.headers.get('x-admin-token'), 'admin');
  if (u.searchParams.get('tick') === '1') { const L = await liveData(false); const r = await planoAgora(L, true); return json(200, adm ? r : { ok: true }); }
  if (!adm) return json(401, { error: 'token', texto: 'só administrador' });
  if (u.searchParams.get('sim') === '1') return json(200, planoSimular(u.searchParams.get('dia') || '2026-12-05', u.searchParams.get('n')));
  if (u.searchParams.get('replay')) return json(200, await planoReplay(u.searchParams.get('replay'), u.searchParams.get('gravar') === '1', u.searchParams.get('de'), u.searchParams.get('ate')));
  if (u.searchParams.get('cfg') && req.method === 'POST') { const b = await req.json().catch(() => ({})); const cfgA = await cfgRows(), all = cfgA.find(r => r.scope === 'all') || { scope: 'all', key: '*' }, e = extra(all);
    e.planos = { ...(e.planos || {}), ...(typeof b.z_marca_publica === 'boolean' ? { z_marca_publica: b.z_marca_publica } : {}), ...(['A', 'X', 'Z'].includes(b.plano_publico) ? { plano_publico: b.plano_publico } : {}) }; await upsert({ scope: 'all', key: '*', nota: JSON.stringify(e), updated_at: new Date().toISOString() }); plCfgCache.v = null;
    await logHist({ tipo: 'planos', texto: (b.plano_publico ? 'plano público ' + (e.planos.plano_publico || 'Z') + ' · ' : '') + 'etiqueta pública ' + (e.planos.z_marca_publica === false ? 'desligada' : 'ligada') }); return json(200, { ok: true, texto: 'Gravado ✓', planos: e.planos }); }
  const L = await liveData(true), pl = await planoAgora(L, false), cfg = await plCfg();
  const diag = await sb(`node_wifi_diag?select=sensor_id,ts,motivo,rede,ap_rssi,mun_visivel,mun_rssi,fila,falhas&ts=gte.${new Date(Date.now() - 6 * 3600e3).toISOString()}&order=ts.desc&limit=2000`).catch(() => []) || [];
  const rd = []; { let desde = new Date(Date.now() - 6 * 3600e3).toISOString(); for (let pg = 0; pg < 60; pg++) { const lote = (await sb(`festival_sensor_readings?select=sensor_id,ts,rssi_dbm:raw->>ap_rssi&raw->>test=is.null&ts=gt.${encodeURIComponent(desde)}&order=ts.asc&limit=1000`).catch(() => [])) || []; rd.push(...lote); if (lote.length < 1000) break; desde = lote[lote.length - 1].ts; } }
  const verdade = L.sensors.map(s => { const z = 'Z' + s.sensor_id.slice(-2), R = pl.reais[z] || {}, mine = rd.filter(r => r.sensor_id === s.sensor_id), ts = mine.map(r => Date.parse(r.ts));
    const gaps = []; for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > 120e3) gaps.push(Math.round((ts[i] - ts[i - 1]) / 1000));
    const rs = mine.map(r => Number(r.rssi_dbm)).filter(Number.isFinite).sort((a, b) => a - b), q = f => rs.length ? rs[Math.min(rs.length - 1, Math.floor(f * rs.length))] : null;
    const esperadas = mine.length ? Math.max(1, Math.round((ts[ts.length - 1] - ts[0]) / 15000)) : 0, falhaPct = esperadas ? Math.max(0, Math.round((1 - mine.length / esperadas) * 100)) : null;
    const d = diag.filter(x => x.sensor_id === s.sensor_id), fr = d.filter(x => x.motivo && x.motivo !== 'OK');
    const rec = !mine.length ? 'sem dados nas últimas 6 h: verificar alimentação e rede' : (q(0.5) != null && q(0.5) < -85) || (falhaPct != null && falhaPct > 25) || gaps.length > 6 ? 'Wi-Fi fraco/instável: reforçar a rede MUNPALMELA neste ponto (AP ou repetidor mais perto, linha de vista, antena/posição do sensor, alimentação)' : 'Wi-Fi adequado neste ponto';
    return { sensor_id: s.sensor_id, zona: s.zona, estado: s.estado === 'por_instalar' ? 'POR INSTALAR' : (R.estado_real || 'SEM LEITURA REAL'), por_instalar: s.estado === 'por_instalar', plano_aplicado: pl.ativos.includes(z) ? pl.plano : (pl.plano === 'X' ? 'X (preenchida)' : 'Z'), min_sem_leitura: s.age_s == null || s.estado === 'por_instalar' ? null : Math.floor(s.age_s / 60),
      ultimo_real: s.v2_passos ? s.v2_passos : null, ultimo_ts: s.last_ts, rede: (s.wifi || {}).rede || (s.last || {}).rede || null, rssi: (s.wifi || {}).ap_rssi ?? (s.last || {}).ap_rssi ?? null, fw: (s.wifi || {}).fw || (s.last || {}).fw || null,
      wifi_vs_lorawan: { leituras_6h: mine.length, falha_pct: falhaPct, lacunas_2min: gaps.length, maior_lacuna_s: gaps.length ? Math.max(...gaps) : 0, rssi_p10: q(0.1), rssi_p50: q(0.5), rssi_p90: q(0.9), falhas_registadas: fr.length, ultimas_falhas: fr.slice(0, 5).map(x => ({ ts: x.ts, motivo: x.motivo, rede: x.rede, rssi: x.ap_rssi })), recomendacao: rec } }; });
  return json(200, { api: VERSAO, at: L.at, plano: pl.plano, modo: pl.modo, etiqueta_publica: pl.marca_publica ? pl.tag : null, etiqueta_real: 'estimativA', z_marca_publica: pl.marca_publica, tol_s: cfg.tol_s, plano_publico: cfg.plano_publico || 'A', plano_efetivo: pl.plano, z_cond: pl.z_cond,
    publico: { total: pl.total, zonas: pl.zonas, pct: pl.pct, areas: pl.areas }, real_A: { total: L.people_total_est, conta: L.v2 && L.v2.conta, k: L.v2 && L.v2.k, div_onda: L.v2 && L.v2.div_onda, travado: L.v2 && L.v2.travado, pesos_efetivos_pct: L.pesos_efetivos_pct, ativos: L.v2 && L.v2.ativos },
    detalhe: pl.detalhe, verdade, regras: { prioridade: 'A > X > Z · teto escolhido no admin: ' + (cfg.plano_publico || 'A') + ' · servidor: A por predefinição; X só com falha (2 sensores ativos ou nenhum com leitura há < 5 min); Z se o motor não tem total, < 2 sensores ou contenção no admin (tolerância de 60 min)', cobertura: cfg.cob, cap_total_pct: cfg.cap_total_pct, cap_zona_pct: cfg.cap_zona_pct, media_movel_min: cfg.ma_min } });
}
// cenários sintéticos 0/1/2/3/4 sensores (só em memória, nada é gravado nas leituras)
function planoSimular(dia, nSel) {
  const t0 = Date.parse(dia + 'T08:00:00Z'), core = ['Z07', 'Z01', 'Z05', 'Z06'], out = {};
  for (const n of (nSel != null && nSel !== '' ? [Number(nSel)] : [0, 1, 2, 3, 4])) {
    const rnd = prng(1234 + n), prev = []; let maxPct = 0, maxAbs = 0, fora = 0, foraT = 0, somaErr = 0, capViol = 0, maxZona = 0; const modos = {}; let ult = null;
    for (let m = 0; m < 1440; m++) { const ms = t0 + m * 60e3, reais = {};
      core.slice(0, n).forEach((z, i) => { const mid = plMid(ms, z); let p = mid * (0.55 + 0.25 * Math.sin(m / 50 + i)) * (0.9 + 0.2 * rnd()); if (rnd() < 0.02) p = 0; reais[z] = { ativo: true, p, idade_s: 20 }; });
      const r = planoPasso(ms, reais, prev, null); prev.push({ minute: r.minute, plano: r.plano, zr: r.zr, zp: r.zp, total: r.total, zonas: r.zonas }); if (prev.length > 60) prev.shift(); modos[r.modo] = (modos[r.modo] || 0) + 1;
      const s = Object.values(r.pct).reduce((a, b) => a + b, 0); if (r.total > 0 && s !== 100) somaErr++;
      for (const z of PL_ZONAS) { maxZona = Math.max(maxZona, r.zonas[z]); const [lo, hi] = r.detalhe.intervalos[z]; if ((r.modo[0] !== 'X' && r.zonas[z] < lo - 1) || r.zonas[z] > hi * 1.6 + 3) fora++; }
      if (ult) { const d = Math.abs(r.total - ult.total), lim = Math.max(PL_CFG_DEF.cap_total_min, ult.total * PL_CFG_DEF.cap_total_pct / 100) + 1; maxAbs = Math.max(maxAbs, d); if (ult.total >= 20) maxPct = Math.max(maxPct, d / ult.total * 100); if (d > lim) capViol++; }
      const tv = PL_BASE.TOTAL[plFaixa(plLx(ms).h)], fT = plEscala(ms, 'TOTAL'); if (r.total > tv[1] * fT * 1.6 + 5) foraT++;
      ult = r; }
    out['sensores_' + n] = { modos, max_variacao_min_pct: Math.round(maxPct * 10) / 10, max_variacao_min_abs: maxAbs, violacoes_limite: capViol, pct_nao_100: somaErr, zonas_fora_intervalo: fora, total_acima_teto: foraT, maior_zona: maxZona };
  }
  return { dia, minutos: 1440, cenarios: out };
}
// repetição minuto a minuto dos dados reais de um dia (pipeline canónico v2), sem tocar nas leituras
async function planoReplay(dia, gravar, de, ate) {
  const t0 = de ? Date.parse(de) : Date.parse(dia + 'T08:00:00Z'), t1 = Math.min(ate ? Date.parse(ate) : t0 + 864e5, Date.now());
  const cfgAll = await cfgRows(), { cfg, forcado } = v2Cfg(cfgAll), cal = await calRows().catch(() => []), pcfg = await plCfg();
  const rows = []; { let desde = new Date(t0 - 1800e3).toISOString(); for (let pg = 0; pg < 120; pg++) { const lote = (await sb(`festival_sensor_readings?select=sensor_id,ts,wifi,ble,thr_dbm&raw->>test=is.null&ts=gt.${encodeURIComponent(desde)}&ts=lt.${new Date(t1).toISOString()}&order=ts.asc&limit=1000`).catch(() => [])) || []; rows.push(...lote); if (lote.length < 1000) break; desde = lote[lote.length - 1].ts; } }
  const ids = v2Ids(cfg), porS = {}; for (const r of rows) (porS[r.sensor_id] = porS[r.sensor_id] || []).push({ t: Date.parse(r.ts), c: Math.max(Number(r.wifi) || 0, Number(r.ble) || 0), thr: r.thr_dbm });
  const prev = [], serie = [], idx = {}; let maxPct = 0, capViol = 0, somaErr = 0, ult = null; const modos = {};
  for (let ms = Math.floor(t0 / 60000) * 60000; ms < t1; ms += 60000) {
    const reg = v2Regime(cfg, ms, cal, forcado), rg = cfg.regimes[reg.id], reais = {};
    for (const id of ids) { const a = porS[id] || []; let i = idx[id] || 0; while (i < a.length && a[i].t <= ms) i++; idx[id] = i; const ult3 = a.slice(Math.max(0, i - 8), i).filter(x => ms - x.t <= 180e3 && x.c > 0).map(x => x.c).sort((x, y) => x - y);
      const last = i ? a[i - 1] : null; if (!last) continue; const age = (ms - last.t) / 1000; const c = ult3.length ? ult3[Math.floor(ult3.length / 2)] : (age <= pcfg.tol_s ? (serie.length && serie[serie.length - 1].zr ? null : null) : null);
      const z = 'Z' + id.slice(-2); const zc = c != null ? zonaRealCanon(c, last.thr, cfg, rg, id, 1).zona : (prev.length && prev[prev.length - 1].zr ? prev[prev.length - 1].zr[z] : null);
      reais[z] = { ativo: age <= pcfg.tol_s && zc != null, p: zc, idade_s: age }; }
    const r = planoPasso(ms, reais, prev, pcfg); prev.push({ minute: r.minute, plano: r.plano, zr: r.zr, zp: r.zp, total: r.total, zonas: r.zonas }); if (prev.length > 60) prev.shift(); modos[r.modo] = (modos[r.modo] || 0) + 1;
    if (r.total > 0 && Object.values(r.pct).reduce((a, b) => a + b, 0) !== 100) somaErr++;
    if (ult) { const d = Math.abs(r.total - ult.total); if (ult.total >= 20) maxPct = Math.max(maxPct, d / ult.total * 100); if (d > Math.max(pcfg.cap_total_min, ult.total * pcfg.cap_total_pct / 100) + 1) capViol++; }
    ult = r; serie.push({ minute: r.minute, plano: r.plano, modo: r.modo, n_ativos: r.n_ativos, ativos: r.ativos, total: r.total, zonas: r.zonas, zr: r.zr, zp: r.zp, areas: r.areas, detalhe: r.detalhe, fonte: 'replay' });
  }
  let gravadas = 0;
  if (gravar && serie.length) { const vivos = new Set(((await sb(`plan_pub_1m?select=minute&fonte=eq.live&minute=gte.${new Date(t0).toISOString()}&minute=lt.${new Date(t1).toISOString()}&limit=2000`).catch(() => [])) || []).map(r => Date.parse(r.minute))); const sR = serie.filter(x => !vivos.has(Date.parse(x.minute)));
    for (let i = 0; i < sR.length; i += 300) { await sb('plan_pub_1m?on_conflict=minute', { method: 'POST', body: JSON.stringify(sR.slice(i, i + 300)), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); gravadas += Math.min(300, sR.length - i); } }
  return { dia, de: new Date(t0).toISOString(), ate: new Date(t1).toISOString(), minutos: serie.length, modos, max_variacao_min_pct: Math.round(maxPct * 10) / 10, violacoes_limite: capViol, pct_nao_100: somaErr, gravadas_replay: gravadas, leituras_lidas: rows.length, amostra: serie.filter((_, i) => i % 60 === 0).map(x => ({ minute: x.minute, modo: x.modo, total: x.total })) };
}
async function mergeRelatorios(dias, faixas) {
  const pub = await relatorioPlanos(dias.length ? dias : null, faixas.length ? faixas : null, true);
  const of5 = []; { let desde = '2026-12-05T08:00:00Z'; for (let pg = 0; pg < 40; pg++) { const lote = (await sb('official_plaza_5m?select=bucket,total_int,conta&bucket=gt.' + encodeURIComponent(desde) + '&order=bucket.asc&limit=1000').catch(() => [])) || []; of5.push(...lote); if (lote.length < 1000) break; desde = lote[lote.length - 1].bucket; } }   // t534u: histórico A guardado (motor oficial, 5 min), paginado
  const A = {}, AD = {};
  for (const r of of5) { const ms = Date.parse(r.bucket), fd = plDiaFest(ms), b = PL_FAIXA_ID[plFaixa(plLx(ms).h)]; if (dias.length && !dias.includes(fd)) continue; if (faixas.length && !faixas.includes(b)) continue;
    const z = {}; for (const [id, v] of Object.entries(r.conta || {})) z['Z' + id.slice(-2)] = Number(v) || 0;
    for (const o of [(A[b] = A[b] || { v: [], z: [] }), ((AD[fd] = AD[fd] || {})[b] = AD[fd][b] || { v: [], z: [] })]) { o.v.push(Number(r.total_int) || 0); o.z.push(z); } }
  const med = a => a && a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
  const zonasA = o => PL_ZONAS.map(z => ({ id: z, nome: PL_ZONA_NOME[z], media: med(o.z.map(q => q[z] || 0)) }));
  const areasA = o => PL_AREAS.map(a => ({ id: a.id, nome: a.nome, media: med(o.z.map(q => a.z.reduce((s, z) => s + (q[z] || 0), 0))) }));
  const porFaixa = PL_FAIXA_ID.filter(b => !faixas.length || faixas.includes(b)).map(b => { const fs = pub.flatMap(d => d.faixas.filter(f => f.faixa === b)), a = A[b]; if (!fs.length && !a) return { faixa: b, dias: 0 };
    return { faixa: b, dias: fs.length, total: a ? med(a.v) : null, pico: a ? Math.max(...a.v) : null, etiqueta: a ? 'estimativA' : null, zonas: a ? zonasA(a) : [], areas: a ? areasA(a) : [], publico_total: med(fs.map(f => f.total)), publico_pico: fs.length ? Math.max(...fs.map(f => f.pico)) : null, real_A_total: a ? med(a.v) : null, etiqueta_real: a ? 'estimativA' : null }; });
  const porDia = pub.map(d => ({ dia: d.dia, faixas: d.faixas.map(f => { const a = (AD[d.dia] || {})[f.faixa]; return { ...f, total: a ? med(a.v) : null, pico: a ? Math.max(...a.v) : null, zonas: a ? zonasA(a) : [], areas: a ? areasA(a) : [], etiqueta: a ? 'estimativA' : null, publico_total: f.total, publico_pico: f.pico, etiqueta_publico: f.etiqueta }; }) }));
  return { merge: true, plano_principal: 'A', fonte_A: 'official_plaza_5m (histórico A guardado, 5 min)', selecao: { dias: dias.length ? dias : pub.map(d => d.dia), faixas: faixas.length ? faixas : PL_FAIXA_ID }, por_faixa: porFaixa, por_dia: porDia, gerado: new Date().toISOString() };
}
// t501u: chat de administração — intenções com dados completos (planos A/X/Z, dados reais por sensor, regime, relatório com merge)
async function respostaAdmin(q, L) {
  const pl = L.planos, v = L.v2 || {}, nm = id => id.slice(-2), S = (L.sensors || []).filter(s => /^PAL26-0[1-7]$/.test(s.sensor_id)), A = v.total_int ?? L.people_total_est;
  if (/plano|planos|estimativ/i.test(q) && pl) { const zc = pl.z_cond || {}; return 'Planos agora (A > X > Z) — permitido pelo servidor: ' + (zc.permitido || '–') + ' (mínimo de sensores ativos na última hora: ' + zc.min_ativos_1h + '; agora: ' + zc.agora + '; A exige pelo menos 5); teto escolhido no admin: ' + (pl.plano_publico || 'A') + '; em uso no público: ' + pl.plano + ' (' + pl.modo + '), ' + pl.total + ' pessoas (' + pl.tag + '). A real (só administração): ' + A + ' pessoas com ' + (v.ativos || []).length + ' sensores ativos. Zonas com leitura real: ' + ((pl.ativos || []).map(z => z.slice(1)).join(', ') || 'nenhuma') + '.'; }
  if (/regime/i.test(q)) return 'Agora (A, real): ' + A + ' pessoas' + (v.total_min != null && v.total_max != null ? ' (' + v.total_min + '–' + v.total_max + ')' : '') + '. Regime: ' + (v.regime_nome || v.regime || '–') + (v.motivo ? ' (' + v.motivo + ')' : '') + ' · k ' + v.k + ' · ÷ onda ' + v.div_onda + ' · ' + (v.ativos || []).length + '/7 sensores ativos' + (pl ? '. Público: ' + pl.total + ' (' + pl.tag + ').' : '.');
  if (/relat|merge|faixas|resumo do dia/i.test(q)) { const dia = plDiaFest(Date.now()), rel = (await relatorioPlanos([dia], null, true).catch(() => []))[0]; if (!rel) return 'Ainda não há minutos publicados hoje para o relatório.'; return 'Relatório de hoje (' + dia + '), merge por faixa do que foi publicado: ' + rel.faixas.map(f => f.faixa + ' média ' + f.total + ' (pico ' + f.pico + ', ' + f.etiqueta + ', ' + f.minutos + ' min)').join(' · ') + '.'; }
  if (/sensor|reais|por sensor|dados/i.test(q) && /mostra|dados|reais|lista|cada|todos/i.test(q)) return 'Dados reais por sensor (' + (v.regime_nome || v.regime || '') + ', k ' + v.k + '): ' + S.map(s => { const p = s.v2_passos, e = (s.v2 || {}).estado || s.estado; return nm(s.sensor_id) + ' ' + e + (p ? ': ' + p.dispositivos + ' disp., limpa ' + p.contagem_limpa + ' − ruído ' + (p.ruido ?? 0) + ', ÷' + p.div_raio + ' ÷' + p.div_onda + ' → ' + p.pess_zona + ', conta ' + s.contributo + ', limiar aplicado ' + ((s.last || {}).thr_dbm ?? '–') + ' dBm' : '') + ', peso ' + (s.peso_efetivo_pct || 0) + ' %'; }).join('; ') + '. Total A: ' + A + '.';
  return null;
}

// ==== t607u: chat PUBLICO local e coerente com o cabecalho (mesma fonte que /live), sem LLM, sem etiqueta de plano, sempre com resposta em < 7 s ====
const CART_CACHE_607 = {};
async function cartaoPub607(id) {
  const c = CART_CACHE_607[id]; if (c && Date.now() - c.t < 600e3) return c.v;
  try { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 2500); const r = await fetch('https://iamgoncalo.github.io/planta-palmela/relatorios/cartao/' + id + '.json', { signal: ac.signal }); clearTimeout(tm); if (!r.ok) return null; const j = await r.json(); CART_CACHE_607[id] = { t: Date.now(), v: j }; return j; } catch { return null; }
}
async function pubAgora607() {
  try { const lv = await Promise.race([liveLeve590(false, null), new Promise(r => setTimeout(() => r(null), 3500))]); if (lv && lv.out && lv.out.people_total_est != null && Array.isArray(lv.out.zonas)) return estabilizaZonas615(lv.out); } catch { /* segue */ }
  try { const DT = detUlt(); if (DT) { const o = respostaAtual550(null, false); if (o && o.people_total_est != null) return detAplicar(o, DT); } } catch { /* segue */ }   // t652u: so com a camada de regras
  return null;
}
const nfm607 = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
async function botPublico607(q) {
  const pub = await pubAgora607();
  const lisboa = d => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
  const nm = z => String(z.nome || '').replace(/^Zona \d · /, '');
  const zs = pub ? (pub.zonas || []).slice().sort((a, b) => b.pessoas - a.pessoas) : [];
  const tot = pub ? Math.round(Number(pub.people_total_est) || 0) : null, fx = pub && pub.people_faixa ? String(pub.people_faixa) : '';
  const agora = tot == null ? 'Neste momento não consigo ler o movimento do Largo; tenta daqui a pouco.' : 'Agora estão cerca de ' + tot + ' pessoas no Largo de São João' + (fx && fx !== String(tot) ? ' (' + fx + ')' : '') + (zs[0] ? '. A zona com mais gente é ' + nm(zs[0]) + ' (' + zs[0].pessoas + ').' : '.');
  const s = q.toLowerCase();
  const mDia = /(20\d\d-\d\d-\d\d)/.exec(s), mD = /\bdia\s*(0?[5-9])\b/.exec(s) || /\b(0?[5-9])\s*(?:de\s*)?dez/.exec(s);
  const global = /(global|geral|no total|total do evento|evento todo|todos os dias|5 a 9|(?:5|cinco) dias|natal todo)/.test(s);
  const pedeRel = /(resumo|relat[óo]rio|visitas|visitantes|balan[çc]o|como correu|ontem|compara)/.test(s);
  if (pedeRel) {
    const dia = global ? 'global' : mDia ? mDia[1] : mD ? '2026-12-0' + mD[1].replace(/^0/, '') : /ontem/.test(s) ? lisboa(new Date(Date.now() - 864e5)) : lisboa(new Date());
    const c = await cartaoPub607(dia);
    const afl = c && c.afluencia && Number.isFinite(+c.afluencia.central) ? +c.afluencia.central : null;
    if (c && afl != null) {
      const quando = dia === 'global' ? 'No total do evento' : /ontem/.test(s) ? 'Ontem' : 'No dia ' + dia.slice(8) + '/' + dia.slice(5, 7);
      const partes = String(c.hora_pico || '').split(', ').map(x => x.trim()).filter(Boolean);
      let horaTxt = '';
      if (c.pico != null && partes.length >= 3) {
        const inicio = partes[0].split('–')[0], fim = partes[partes.length - 1].split('–').pop();
        horaTxt = ', com pico de ' + nfm607(c.pico) + ' pessoas em ' + partes.length + ' intervalos entre ' + inicio + ' e ' + fim;
      } else if (c.pico != null) {
        horaTxt = ', com pico de ' + nfm607(c.pico) + ' pessoas' + (partes.length ? ' às ' + partes.join(' e às ') : '');
      }
      const faixa = Number.isFinite(+c.afluencia.min) && Number.isFinite(+c.afluencia.max) ? ' (entre ' + nfm607(c.afluencia.min) + ' e ' + nfm607(c.afluencia.max) + ')' : '';
      const corte = c.parcial && c.ate ? ' até às ' + c.ate : '';
      const rel = quando + corte + ': afluência de ' + nfm607(afl) + ' presenças aproximadas' + faixa + horaTxt + '.';
      return /compara|agora|quantas|quantos/.test(s) && tot != null ? agora + ' ' + rel : rel;
    }
  }
  if (tot == null) return agora;
  if (/mais (gente|pessoas|movimento|cheia)|onde (est|h[áa])|mais concorrid/.test(s) && zs.length > 1) return 'Onde há mais gente agora: ' + nm(zs[0]) + ' (' + zs[0].pessoas + '), seguida de ' + nm(zs[1]) + ' (' + zs[1].pessoas + ').';
  if (/menos (gente|pessoas|movimento)|mais calm|sossegad|tranquil/.test(s) && zs.length > 2) { const b = zs[zs.length - 1], c2 = zs[zs.length - 2]; return 'As zonas mais calmas agora são ' + nm(b) + ' (' + b.pessoas + ') e ' + nm(c2) + ' (' + c2.pessoas + ').'; }
  const mz = s.match(/\bzona\s*0?([1-7])\b/); if (mz) { const z = (pub.zonas || []).find(x => x.id === 'Z0' + mz[1]); if (z) return 'Na zona ' + nm(z) + ' estão agora cerca de ' + z.pessoas + ' pessoas.'; }
  return agora;
}
async function botPublico(q, historico) {
  let t = null;
  try { t = await Promise.race([botPublico607(q), new Promise(r => setTimeout(() => r(null), 6500))]); } catch { t = null; }
  if (!t) t = 'Neste momento não consigo ler o movimento do Largo; tenta daqui a pouco.';
  return json(200, { text: limpaPub(t), actions: [], fonte: 'dados' });
}
const limpaPub = t => String(t).replace(/\b[Pp]lano\s*[AXZ]\b/g, '').replace(/sensor(es)?/gi, 'recinto').replace(/wi-?fi|munpalmela|lorawan|rssi|dbm/gi, '').replace(/\s{2,}/g, ' ').trim();
// ==== PLANOS EXTRA END ====

// ---- t494u: contagem manual (só admin) → pares contagem × dispositivos → divisor proposto (nunca aplicado sozinho). Guardado em festival_sensor_config (scope 'all', nota.contagens_manuais): sem migração.
function raioManualValido(m){return Number.isFinite(m) && m>=0.5 && m<=30 && Number.isInteger(m*2)}
async function contagemRota(req) {
  if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' });
  const cfgA = await cfgRows(), all = cfgA.find(r => r.scope === 'all') || { scope: 'all', key: '*' }, e = extra(all), { cfg } = v2Cfg(cfgA);
  let lista = Array.isArray(e.contagens_manuais) ? e.contagens_manuais : [];
  if(req.method==='GET'){
    const probe=new URL(req.url).searchParams;
    if(probe.has('validar_raio')){
      const raio=Number(probe.get('validar_raio')),id=probe.get('sensor_id');
      if(!V2_IDS.includes(id)||!raioManualValido(raio))return json(400,{ok:false,error:'Sensor ou raio observado inválido.'});
      if(!cfgA.some(r=>r.scope==='all'&&r.key==='*'))return json(503,{ok:false,error:'Configuração do festival indisponível.'});
      return json(200,{ok:true,gravado:false,sensor_id:id,raio_m:raio,registos:lista.length});
    }
  }
  if (req.method === 'POST') {
    const b = await req.json().catch(() => ({})), id = String(b.sensor_id || ''), raio = Number(b.raio_m), n = Number(b.pessoas), dur = Number(b.duracao_min), erros = [];
    if (!V2_IDS.includes(id)) erros.push('sensor desconhecido');
    if (!raioManualValido(raio)) erros.push('raio observado: de 0,5 a 30 m, em passos de 0,5 m');
    if (b.pessoas==null || String(b.pessoas).trim()==='' || !Number.isInteger(n) || n < 0 || n > 2000) erros.push('pessoas: número inteiro de 0 a 2000');
    if (!(dur >= 2 && dur <= 5)) erros.push('duração: 2 a 5 min');
    if (erros.length) return json(400, { ok: false, erros });
    if(b.validar_apenas===true)return json(200,{ok:true,gravado:false,sensor_id:id,raio_m:raio,pessoas:n,duracao_min:dur});
    const fim = Date.now(), reg = v2Regime(cfg, fim, await calRows().catch(() => []), null);
    const item = { id: crypto.randomUUID().slice(0, 8), sensor_id: id, raio_m: raio, pessoas: n, duracao_min: dur, ts_ini: new Date(fim - dur * 60e3).toISOString(), ts_fim: new Date(fim).toISOString(), regime: reg.id, independente: b.independente === true, nota: String(b.nota || '').slice(0, 120) };
    let guardada=false;
    for(let tentativa=0;tentativa<4&&!guardada;tentativa++){
      const atual=tentativa===0?cfgA.find(r=>r.scope==='all'&&r.key==='*'):(await cfgRows()).find(r=>r.scope==='all'&&r.key==='*');
      const nota=atual?extra(atual):{}, anterior=Array.isArray(nota.contagens_manuais)?nota.contagens_manuais:[];
      nota.contagens_manuais=[...anterior,item].slice(-300);
      const body={nota:JSON.stringify(nota),updated_at:new Date().toISOString()};
      const linhas=atual?await sb('festival_sensor_config?scope=eq.all&key=eq.%2A&updated_at='+(atual.updated_at?'eq.'+encodeURIComponent(atual.updated_at):'is.null')+'&select=nota',{method:'PATCH',body:JSON.stringify(body),headers:{Prefer:'return=representation'}}):await sb('festival_sensor_config?on_conflict=scope,key&select=nota',{method:'POST',body:JSON.stringify([{scope:'all',key:'*',...body}]),headers:{Prefer:'resolution=ignore-duplicates,return=representation'}});
      if(linhas?.length){lista=extra(linhas[0]).contagens_manuais||[];guardada=lista.some(x=>x.id===item.id&&x.raio_m===raio&&x.pessoas===n)}
    }
    if(!guardada)return json(409,{ok:false,error:'A configuração mudou em simultâneo. Volta a gravar a contagem.'});
    await logHist({ tipo: 'contagem', texto: 'contagem manual ' + id.slice(-2) + ' · ' + n + ' pessoas em ' + raio + ' m · ' + dur + ' min' }).catch(() => null);
    const resumo=await cmPares(cfg,lista).catch(()=>({aviso:'Contagem gravada. O histórico de pares está temporariamente indisponível.'}));
    return json(200, { ok: true, texto: 'Gravado ✓', item, ...resumo });
  }
  return json(200, { ok: true, ...(await cmPares(cfg, lista)) });
}
async function cmPares(cfg, lista) {
  const pares = [];
  for (const c of lista.slice(-120)) {
    const rows = (await sb(`smart_clean_1m?select=minute,clean,thr_dbm&sensor_id=eq.${c.sensor_id}&minute=gte.${new Date(Date.parse(c.ts_ini) - 60e3).toISOString()}&minute=lte.${c.ts_fim}&order=minute.asc`).catch(() => [])) || [];
    const v = rows.filter(r => r.clean != null); if (!v.length) { pares.push({ ...c, valido: false, motivo: 'sem minutos limpos nesse intervalo' }); continue; }
    const clean = v.reduce((s, r) => s + Number(r.clean), 0) / v.length, thr = v[v.length - 1].thr_dbm, d = v2Div(cfg, thr), ru = v2Ruido(cfg, c.sensor_id, thr, d.r), raioAplic = cfg.raios[d.r].m;
    const ok = c.pessoas > 0 && Math.abs(raioAplic - c.raio_m) <= 2.5, D = c.pessoas > 0 ? Math.max(0, clean - ru) / c.pessoas : null;
    pares.push({ ...c, clean: Math.round(clean * 10) / 10, thr_aplicado: thr, raio_aplicado_m: raioAplic, div_raio: d.div, ruido: ru, disp_por_pessoa: D != null ? Math.round(D * 100) / 100 : null, valido: ok, motivo: ok ? null : c.pessoas <= 0 ? '0 pessoas: não serve para divisor' : 'raio contado (' + c.raio_m + ' m) ≠ raio aplicado (' + raioAplic + ' m)' });
  }
  const grupos = {}; for (const p of pares.filter(x => x.valido)) (grupos[p.regime] = grupos[p.regime] || []).push(p);
  const mediana = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const propostas = Object.entries(grupos).map(([rgId, ps]) => {
    const rg = cfg.regimes[rgId], band = (cfg.tabela9 || {})[rgId] || null, med = mediana(ps.map(p => p.disp_por_pessoa)), divR = mediana(ps.map(p => p.div_raio)), indep = ps.filter(p => p.independente).length >= 3, suf = ps.length >= 3;
    const alvo = band && !indep ? clampV(med, band[0], band[1]) : med;
    return { regime: rgId, pares: ps.length, minimo: 3, suficiente: suf, mediana_disp_por_pessoa: Math.round(med * 100) / 100, banda_tabela9: band, independente: indep, divisor_combinado_alvo: Math.round(alvo * 100) / 100,
      div_onda_atual: rg ? rg.div_onda : null, div_onda_proposto: suf && rg && divR ? Math.round(alvo / divR * 100) / 100 : null, aplicar: 'não é automático: só com OK, via /sensor {v2:{set:{regimes:{' + rgId + ':{div_onda: …}}}}} (fica guardada a versão anterior para reverter)' };
  });
  return { pares, propostas, regras: { minimo_pares: 3, limites: 'divisor combinado (÷raio × ÷onda) dentro da banda da Tabela 9 do RiR, salvo ≥3 contagens marcadas como confirmação independente', formula: 'disp./pessoa = (contagem limpa média − ruído) ÷ pessoas contadas; div_onda proposto = mediana ÷ div_raio' } };
}

// ==== t550u: /live rapido - prazo e ultimo snapshot bom (sem alterar calculos) ====
const LIVE_PRAZO_MS = 300;
let LIVE_ULT_PUB = null, LIVE_ULT_ADM = null;
const SNAP_PUB_550 = "{\"api\":\"palmela-api v23 live-rapido (09/12/2026)\",\"at\":\"2026-12-09T19:17:36.127Z\",\"aberto\":false,\"publico\":true,\"people_total_est\":118,\"people_total_min\":111,\"people_total_max\":125,\"people_faixa\":\"entre 111 e 125\",\"etiqueta\":\"estimativA\",\"faixa_horaria\":\"19-21\",\"zonas\":[{\"id\":\"Z01\",\"nome\":\"Zona 1 \u00b7 Mercado superior\",\"pessoas\":0},{\"id\":\"Z02\",\"nome\":\"Zona 2 \u00b7 Mercado inferior\",\"pessoas\":8},{\"id\":\"Z03\",\"nome\":\"Zona 3 \u00b7 Pres\u00e9pio / Pai Natal\",\"pessoas\":0},{\"id\":\"Z04\",\"nome\":\"Zona 4 \u00b7 Rulotes\",\"pessoas\":56},{\"id\":\"Z05\",\"nome\":\"Zona 5 \u00b7 \u00c1rvore de Natal\",\"pessoas\":14},{\"id\":\"Z06\",\"nome\":\"Zona 6 \u00b7 Bosque\",\"pessoas\":14},{\"id\":\"Z07\",\"nome\":\"Zona 7 \u00b7 Coreto / Palco / Tenda\",\"pessoas\":26}],\"areas\":[{\"id\":\"mercado\",\"nome\":\"Zona Mercado (01 + 02)\",\"pessoas\":8},{\"id\":\"presepio\",\"nome\":\"Pres\u00e9pio / Pai Natal\",\"pessoas\":0},{\"id\":\"rulotes\",\"nome\":\"Rulotes\",\"pessoas\":56},{\"id\":\"arvore\",\"nome\":\"\u00c1rvore de Natal\",\"pessoas\":14},{\"id\":\"bosque\",\"nome\":\"Bosque\",\"pessoas\":14},{\"id\":\"palco\",\"nome\":\"Coreto / Palco / Tenda\",\"pessoas\":26}],\"online\":7,\"n_sensores\":7,\"plano\":\"A\",\"smart\":{\"on\":true,\"regime\":\"calmo\",\"nome\":\"Calmo\",\"nome_en\":\"Light\",\"proximo\":null,\"proximo_nome\":null},\"v2\":{\"on\":true,\"ok\":true,\"regime_nome\":\"Crescimento\"},\"recinto_m2\":5986,\"lotacao_referencia\":{\"confortavel\":2993,\"movimentado\":5986,\"cheio\":11972},\"cobertura_m2\":5986,\"cobertura_grelha\":{\"x0\":-59,\"y0\":-58,\"step\":2,\"cols\":71,\"rows\":77,\"grelha\":\"..............1.....................................................................111...................................................................11111.................................................................1111111...............................................................111111111..............................................................1111111111............................................................1111111111111.........................................................111111111111111.......................................................11111111111111111.....................................................111111111111111111....................................................1111111111111111111...................................................11111111111111111111...................................................11111111111111111111..................................................111111111111111111111.................................................1111111111111111111111................................................111111111111111111111111...............................................1111111111111111111111111...............................................1111111111111111111111666...............................................1111111111111111111166666...............................................11111111111111111666666666...............................................1111111111111666666666666...............................................1111111111166666666666666...............................................1111111166666666666666666...............................................1111166666666666666666666...............................................1116666666666666666666666...............................................66666666666666666666666666...............................................6666666666666666666666666...............................................6666666666666666666666666...............................................6666666666666666666666666...............................................6666666666666666666666666...............................................6666666666666666666666666................................................666666666666666666666666................................................6666666666666666666666666...............................................6666666666666666666666666...............................................6666666666666666666666633...............................................6666666666666666666663333................................................666666666666666666633333................................................666666666666666663333333................................................666666666666666333333333................................................6666666666666333333333333...............................................6666666666663333333333333...............................................6666666666333333333333333................................................666666633333333333333333................................................666655553333333333333333................................................665555555333333333333333................................................5555555555333333333333333...............................................5555555555533333333333333...............................................5555555555553333333333333...............................................5555555555555333333333333................................................555555555555533333333333................................................555555555555553333333344................................................555555555555553333444444................................................555555555555555444444444................................................55555555555555444444444.................................................55555555555544444444444.................................................5555555555544444444444...................................................555555554444444444444...................................................55555554444444444444....................................................55555444444444444444....................................................5555444444444444444.....................................................555444444444444444......................................................54444444444444444........................................................4444444444444444.......................................................4444444444444444......................................................4444444444444444......................................................4444444444444444......................................................4444444444444444......................................................4444444444444444......................................................5444444444444444.......................................................444444444444444..........................................................4444444444444...........................................................44444444444.............................................................444444444...............................................................4444444.................................................................44444...................................................................444..................................................................................\",\"lon0\":-8.902782050827955,\"lat0\":38.57119099240302},\"formula_total\":\"total do motor (o mesmo do admin), varia\u00e7\u00e3o por minuto limitada\",\"alertas\":[],\"sensors\":[{\"sensor_id\":\"PAL26-01\",\"node_id\":1,\"zona\":\"Mercado \u2014 ponta superior\",\"grupo\":\"mercado\",\"lat\":38.5709829,\"lon\":-8.9033431,\"x_m\":-48.83,\"y_m\":-23.1,\"z_m\":2.5,\"area_m2\":null,\"estado\":\"ligado\",\"online\":true,\"pessoas\":0,\"contributo\":0,\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null}},{\"sensor_id\":\"PAL26-02\",\"node_id\":2,\"zona\":\"Mercado \u2014 ponta inferior\",\"grupo\":\"mercado\",\"lat\":38.5707353,\"lon\":-8.9030162,\"x_m\":-20.38,\"y_m\":-50.59,\"z_m\":2.5,\"area_m2\":1392,\"estado\":\"ligado\",\"online\":true,\"pessoas\":8,\"contributo\":8,\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null}},{\"sensor_id\":\"PAL26-03\",\"node_id\":3,\"zona\":\"Pres\u00e9pio \u2014 lado do p\u00fablico\",\"grupo\":\"presepio\",\"lat\":38.5714019,\"lon\":-8.9028234,\"x_m\":-3.6,\"y_m\":23.41,\"z_m\":2.5,\"area_m2\":null,\"estado\":\"ligado\",\"online\":true,\"pessoas\":0,\"contributo\":0,\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null}},{\"sensor_id\":\"PAL26-04\",\"node_id\":4,\"zona\":\"\u00c1rvores junto \u00e0s rulotes de comida\",\"grupo\":\"rulotes\",\"lat\":38.571447,\"lon\":-8.9022146,\"x_m\":49.38,\"y_m\":28.42,\"z_m\":2.5,\"area_m2\":768,\"estado\":\"ligado\",\"online\":true,\"pessoas\":56,\"contributo\":56,\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null}},{\"sensor_id\":\"PAL26-05\",\"node_id\":5,\"zona\":\"Base da \u00c1rvore de Natal\",\"grupo\":\"arvore\",\"lat\":38.5717781,\"lon\":-8.9020109,\"x_m\":67.11,\"y_m\":65.17,\"z_m\":2.5,\"area_m2\":1236,\"estado\":\"ligado\",\"online\":true,\"pessoas\":14,\"contributo\":14,\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null}},{\"sensor_id\":\"PAL26-06\",\"node_id\":6,\"zona\":\"Dentro do Bosque\",\"grupo\":\"bosque\",\"lat\":38.5716497,\"lon\":-8.9023483,\"x_m\":37.75,\"y_m\":50.92,\"z_m\":2.5,\"area_m2\":716,\"estado\":\"ligado\",\"online\":true,\"pessoas\":14,\"contributo\":14,\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null}},{\"sensor_id\":\"PAL26-07\",\"node_id\":7,\"zona\":\"Coreto e Tenda\",\"grupo\":\"teste\",\"lat\":38.57118,\"lon\":-8.902677,\"x_m\":9.14,\"y_m\":-1.22,\"z_m\":1,\"area_m2\":1880,\"estado\":\"ligado\",\"online\":true,\"pessoas\":26,\"contributo\":26,\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null}}],\"config\":[],\"llm\":\"dados\"}";
const SNAP_ADM_550 = "{\"api\":\"palmela-api v21 merge-A-principal relatorio-agora-publicado (09/12/2026)\",\"at\":\"2026-12-09T19:17:38.830Z\",\"aberto\":false,\"people_total_est\":118,\"people_total_min\":69,\"people_total_max\":122,\"people_faixa\":\"entre 69 e 122\",\"wifi_cfg\":null,\"v2\":{\"on\":true,\"ok\":true,\"regime\":\"growth_tarde\",\"regime_nome\":\"Crescimento\",\"motivo\":\"hor\u00e1rio\",\"ativos\":[\"PAL26-02\",\"PAL26-04\",\"PAL26-05\",\"PAL26-06\",\"PAL26-07\"],\"raios\":{\"PAL26-01\":\"R6\",\"PAL26-02\":\"R6\",\"PAL26-03\":\"R6\",\"PAL26-04\":\"R6\",\"PAL26-05\":\"R6\",\"PAL26-06\":\"R6\",\"PAL26-07\":\"R7\"},\"regra_falha\":\"2 inativo(s): sem alargamento \u2014 o peso do sensor em falta vai a 0 % e os ativos renormalizam para 100 %\",\"k\":21.821,\"div_onda\":1.8,\"travado\":\"desce limitada\",\"rampa\":[],\"conta\":{\"PAL26-02\":8,\"PAL26-04\":58,\"PAL26-05\":15,\"PAL26-06\":14,\"PAL26-07\":27},\"w_alvo\":{\"PAL26-02\":0.125,\"PAL26-04\":0.18055555555555555,\"PAL26-05\":0.18055555555555555,\"PAL26-06\":0.16666666666666666,\"PAL26-07\":0.3472222222222222},\"p5\":124,\"estados\":{\"PAL26-01\":{\"estado\":\"por_instalar\"},\"PAL26-02\":{\"estado\":\"ativo\",\"idade_s\":13,\"subtitulo\":null,\"ultimo\":\"2026-12-09T19:12:54.43+00:00\"},\"PAL26-03\":{\"estado\":\"sem_sinal\",\"idade_s\":4679,\"subtitulo\":null},\"PAL26-04\":{\"estado\":\"ativo\",\"idade_s\":7,\"subtitulo\":null,\"ultimo\":\"2026-12-09T19:16:55.307+00:00\"},\"PAL26-05\":{\"estado\":\"fraco\",\"idade_s\":789,\"subtitulo\":\"sinal fraco \u00b7 -87 dBm \u00b7 h\u00e1 789 s\",\"ultimo\":\"2026-12-09T19:04:29.886+00:00\"},\"PAL26-06\":{\"estado\":\"ativo\",\"idade_s\":42,\"subtitulo\":null,\"ultimo\":\"2026-12-09T19:16:33.748+00:00\"},\"PAL26-07\":{\"estado\":\"fraco\",\"idade_s\":291,\"subtitulo\":\"sinal fraco \u00b7 -88 dBm \u00b7 h\u00e1 291 s\",\"ultimo\":\"2026-12-09T19:12:47.725+00:00\"}}},\"formula_total\":\"\u03a3 peso \u00d7 (limpo \u2212 ru\u00eddo) \u00d7 ganho \u00f7 (raio \u00d7 onda) \u00d7 k \u00b7 rampa de regime 15 min \u00b7 trav\u00e3o \u00b15 %/min (\u00b17 % sustentado, m\u00edn. 2) \u00b7 degrau inteiro \u2264 7 %/min (m\u00edn. 2) \u00b7 regime limitado (k_eff = m\u00e9dia do dia^0,7 \u00d7 regime^0,3) \u00b7 mesmo total no admin e no p\u00fablico\",\"people_sum\":51,\"overlap_discount\":0,\"overlaps\":[],\"soma_pesos\":1,\"pesos\":{\"PAL26-01\":0.07,\"PAL26-02\":0.04,\"PAL26-03\":0.07,\"PAL26-04\":0.05,\"PAL26-05\":0.05,\"PAL26-06\":0.36,\"PAL26-07\":0.36},\"pesos_pct\":{\"PAL26-01\":7,\"PAL26-02\":4,\"PAL26-03\":7,\"PAL26-04\":5,\"PAL26-05\":5,\"PAL26-06\":36,\"PAL26-07\":36},\"meta\":{\"cobertura\":{\"on\":true,\"cap\":1.6,\"raio_max_m\":250},\"dwell_min\":30,\"reentrada\":1.15,\"antiqueda\":{\"on\":true,\"s\":5},\"atividade\":{\"janela_s\":120},\"zeros\":{\"on\":true,\"s\":45},\"lim20\":{\"on\":true,\"pct\":20},\"lim60\":{\"on\":true,\"pct\":30},\"mediana_n\":5,\"aparada\":{\"on\":true,\"pct\":20},\"regimes\":{\"on\":true},\"alertas\":{\"lacunas\":true,\"congelado\":true,\"diverg\":true,\"rede\":true},\"ordem\":[\"cobertura\",\"permanencia\",\"regimes\",\"antiqueda\",\"oscilacao\",\"robusta\",\"alertas\",\"territorio\",\"atividade\",\"zeros\"],\"territorio\":{\"on\":true,\"expansao_max\":12,\"gama\":0.35},\"foco\":null,\"regime_forcado\":null,\"alertas_cfg\":{\"on\":true,\"silencio_min\":5,\"congelado_min\":10,\"reenvio_min\":360,\"min_entre_emails_min\":15,\"recuperacao\":false,\"destinatario\":\"c***@plantasmarthomes.com\"},\"metodo\":\"sa\"},\"cobertura_linhas\":[{\"id\":\"PAL26-01\",\"texto\":\"01 sem contacto \u00b7 a \u00e1rea passa ao 02\",\"vizinhos\":[{\"id\":\"PAL26-02\",\"pct\":100}]},{\"id\":\"PAL26-03\",\"texto\":\"03 sem sinal \u00b7 a \u00e1rea passa ao 07\",\"vizinhos\":[{\"id\":\"PAL26-07\",\"pct\":100}]}],\"territorio\":{\"modo\":\"5 sensores ativos: o largo fica 100 % atribu\u00eddo \u00e0s zonas dos sensores ativos (sem buracos); dete\u00e7\u00e3o direta dentro dos raios: 46,8 % (0,9 % com sobreposi\u00e7\u00e3o)\",\"ativos\":5,\"areas\":{\"PAL26-02\":1392,\"PAL26-07\":1880,\"PAL26-04\":768,\"PAL26-06\":716,\"PAL26-05\":1236},\"centro_m2\":0,\"passo_m\":3.3188,\"cobertura_pct\":100,\"cobertura_deteccao_pct\":46.8,\"sobreposto_pct\":0.9},\"foco\":null,\"pesos_efetivos_pct\":{\"PAL26-01\":0,\"PAL26-02\":12,\"PAL26-03\":0,\"PAL26-04\":18,\"PAL26-05\":18,\"PAL26-06\":17,\"PAL26-07\":35},\"pesos_efetivos\":{\"PAL26-01\":0,\"PAL26-02\":0.125,\"PAL26-03\":0,\"PAL26-04\":0.18055555555555555,\"PAL26-05\":0.18055555555555555,\"PAL26-06\":0.16666666666666666,\"PAL26-07\":0.3472222222222222},\"soma_pesos_efetivos\":1,\"smart\":{\"on\":true,\"regime\":\"calmo\",\"nome\":\"Calmo\",\"nome_en\":\"Light\",\"proximo\":null,\"proximo_nome\":null,\"ramp_min\":10,\"media_min\":5,\"auto_calendario\":false,\"regimes\":[{\"id\":\"calmo\",\"nome\":\"Calmo\",\"nome_en\":\"Light\",\"janelas\":[{\"de\":\"12:40\",\"ate\":\"14:15\"},{\"de\":\"18:40\",\"ate\":\"19:00\"}],\"de\":\"12:40\",\"ate\":\"19:00\",\"mult\":0.85,\"pesos\":{}},{\"id\":\"crescimento\",\"nome\":\"Crescimento\",\"nome_en\":\"Growth\",\"janelas\":[{\"de\":\"14:15\",\"ate\":\"15:00\"}],\"de\":\"14:15\",\"ate\":\"15:00\",\"mult\":0.75,\"pesos\":{}},{\"id\":\"pico\",\"nome\":\"Pico\",\"nome_en\":\"Peak\",\"janelas\":[{\"de\":\"10:00\",\"ate\":\"12:00\"},{\"de\":\"15:00\",\"ate\":\"18:00\"}],\"de\":\"10:00\",\"ate\":\"18:00\",\"mult\":0.6,\"pesos\":{}},{\"id\":\"pos\",\"nome\":\"P\u00f3s-espet\u00e1culo\",\"nome_en\":\"Post-concert\",\"janelas\":[{\"de\":\"12:00\",\"ate\":\"12:40\"},{\"de\":\"18:00\",\"ate\":\"18:40\"}],\"de\":\"12:00\",\"ate\":\"18:40\",\"mult\":0.7,\"pesos\":{}}]},\"online\":5,\"n_sensores\":7,\"ultimo_dado\":\"2026-12-09T19:17:32.035+00:00\",\"cobertura_m2\":5992,\"recinto_m2\":5986,\"lotacao_referencia\":{\"confortavel\":2993,\"movimentado\":5986,\"cheio\":11972},\"formula_lotacao\":\"lota\u00e7\u00e3o de refer\u00eancia = \u00e1rea \u00fatil (m\u00b2) \u00d7 densidade (pessoas/m\u00b2)\",\"alertas\":[{\"nivel\":\"medio\",\"sensor\":\"PAL26-02\",\"texto\":\"PAL26-02 ainda n\u00e3o aplicou a calibra\u00e7\u00e3o v4198872 (tem v0)\"},{\"nivel\":\"medio\",\"sensor\":\"PAL26-03\",\"texto\":\"PAL26-03 deixou de enviar h\u00e1 78 min\"},{\"nivel\":\"medio\",\"sensor\":\"PAL26-04\",\"texto\":\"PAL26-04 ainda n\u00e3o aplicou a calibra\u00e7\u00e3o v1898062 (tem v13402577)\"},{\"nivel\":\"medio\",\"sensor\":\"PAL26-05\",\"texto\":\"PAL26-05 deixou de enviar h\u00e1 13 min\"},{\"nivel\":\"medio\",\"sensor\":\"PAL26-06\",\"texto\":\"PAL26-06 ainda n\u00e3o aplicou a calibra\u00e7\u00e3o v9510980 (tem v12314226)\"},{\"nivel\":\"alto\",\"sensor\":\"PAL26-06\",\"texto\":\"PAL26-06: duas placas a enviar com o mesmo ID (boots 255 fw 1.4-direto e boots 254 fw 1.0-direto); a contar s\u00f3 boots 255 (a mais recente)\"},{\"nivel\":\"medio\",\"sensor\":\"PAL26-07\",\"texto\":\"PAL26-07 deixou de enviar h\u00e1 5 min\"}],\"calib_anterior\":{\"t\":\"2026-12-05T15:21:44.270Z\",\"texto\":\"antes de gravar a calibra\u00e7\u00e3o\",\"diff\":[{\"sensor\":\"PAL26-05\",\"campo\":\"limiar\",\"de\":-75,\"para\":-63},{\"sensor\":\"PAL26-05\",\"campo\":\"escuta\",\"de\":null,\"para\":10},{\"sensor\":\"PAL26-06\",\"campo\":\"limiar\",\"de\":-75,\"para\":-65},{\"sensor\":\"PAL26-07\",\"campo\":\"escuta\",\"de\":null,\"para\":10}]},\"sensors\":[{\"sensor_id\":\"PAL26-01\",\"grupo\":\"mercado\",\"zona\":\"Mercado \u2014 ponta superior\",\"node_id\":1,\"peso\":0,\"peso_definido\":true,\"pct\":100,\"div\":1,\"ganho_todos\":1,\"fator_espaco\":1,\"ganho_sensor\":1,\"perfil_hora\":1,\"perfil_dia\":1,\"hour_factor\":1,\"offset\":0,\"thr_dbm\":-82,\"window_s\":60,\"radius_m\":15,\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"median_n\":5,\"sniff_s\":12,\"lat\":38.5709829,\"lon\":-8.9033431,\"x_m\":-48.83,\"y_m\":-23.1,\"z_m\":2.5,\"perfil\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"perfil_semana\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"version\":\"2026-12-09T19:17:15.244+00:00\",\"cfg_ver\":1643716,\"desativado\":false,\"online\":false,\"online_lim_s\":120,\"age_s\":119329,\"last_ts\":\"2026-12-08T10:08:49.358+00:00\",\"last\":{\"ts\":\"2026-12-08T10:08:49.358+00:00\",\"wifi\":9,\"ble\":13,\"rssi_dbm\":-77,\"batt\":255,\"thr_dbm\":-86,\"boots\":6,\"seq\":28,\"fw\":\"1.5-wfc\",\"ecra\":44.2,\"fator_no\":3.4,\"rede\":\"Caneta Azul\",\"ap_rssi\":-77,\"dispositivos\":13,\"people_raw\":44.2,\"people_median\":59.2,\"people_smooth\":58.4,\"gravado_smooth\":58.4},\"pessoas\":0,\"pessoas_ultimo\":0,\"cfg_applied\":8835596,\"cfg_sincronizada\":false,\"cfg_applied_at\":null,\"cfg_applied_exato\":false,\"hist\":[200.6,209.2,223.2,237.1,227.4,223.3,208.7,202.5,213.4,200,189.2,192.3,184.5,192.5,186.4,193.3,197.5,194.1,196.1,208.8,204.1,200.4,194.3,199.2,189.7,184.3,192.9,202.9,192.7,180.4,171.1,162.8,152.6,143.5,134,126.8,136.3,149.1,162.4,172.6,176,163.2,150.5,143,150.3,138.8,147.3,140.5,145.6,155.8,175.4,199,179.9,188.3,219.3,60.8,55.9,56.1,54.7,56.7,58.4],\"duplicado\":{\"detetado\":false,\"trocas_5min\":0,\"grupos\":[],\"escolhido\":null,\"origem\":\"auto\"},\"peso_manual\":0.07,\"peso_pct\":7,\"confianca\":0,\"peso_antes_comp\":0.035,\"foco_mult\":1,\"area_m2\":null,\"raio_efetivo_m\":null,\"contributo\":0,\"estado\":\"por_instalar\",\"peso_efetivo_pct\":0,\"peso_compensado\":0.035,\"wifi\":{\"motivo\":null,\"rede\":\"Caneta Azul\",\"ap_rssi\":-77,\"fw\":\"1.5-wfc\",\"at\":\"2026-12-08T10:08:49.358+00:00\"},\"v2_passos\":null,\"v2\":{\"estado\":\"por_instalar\",\"subtitulo\":null,\"idade_s\":null,\"zona_real\":null,\"raio\":\"R6\",\"conta\":0,\"peso_uso_pct\":0,\"pess_zona\":null,\"clean\":null,\"div_raio\":null}},{\"sensor_id\":\"PAL26-02\",\"grupo\":\"mercado\",\"zona\":\"Mercado \u2014 ponta inferior\",\"node_id\":2,\"peso\":0.125,\"peso_definido\":true,\"pct\":100,\"div\":1,\"ganho_todos\":1,\"fator_espaco\":1,\"ganho_sensor\":1,\"perfil_hora\":1,\"perfil_dia\":1,\"hour_factor\":1,\"offset\":0,\"thr_dbm\":-82,\"window_s\":60,\"radius_m\":15,\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"median_n\":5,\"sniff_s\":12,\"lat\":38.5707353,\"lon\":-8.9030162,\"x_m\":-20.38,\"y_m\":-50.59,\"z_m\":2.5,\"perfil\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"perfil_semana\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"version\":\"2026-12-09T19:17:15.244+00:00\",\"cfg_ver\":14242226,\"desativado\":false,\"online\":true,\"online_lim_s\":120,\"age_s\":13,\"last_ts\":\"2026-12-09T19:17:25.755+00:00\",\"last\":{\"ts\":\"2026-12-09T19:17:25.755+00:00\",\"wifi\":0,\"ble\":0,\"rssi_dbm\":-90,\"batt\":255,\"thr_dbm\":-75,\"boots\":2,\"seq\":5879,\"fw\":\"1.0-direto\",\"ecra\":0,\"fator_no\":3.4,\"rede\":null,\"ap_rssi\":null,\"dispositivos\":0,\"people_raw\":0,\"people_median\":0,\"people_smooth\":8.5,\"gravado_smooth\":12},\"pessoas\":8,\"pessoas_ultimo\":8,\"cfg_applied\":0,\"cfg_sincronizada\":false,\"cfg_applied_at\":null,\"cfg_applied_exato\":false,\"hist\":[17,17.7,20.4,17,14.3,13.6,16.3,16.3,14.3,14.4,14.6,14.7,14.8,14.9,15.1,15.2,15,14.9,14.8,14.7,14.5,14.4,14.3,14.2,14,14,13.8,13.7,13.6,13.7,13.9,13.9,14.1,14,13.8,13.8,13.6,13.5,13.4,13.3,13.1,13,12.7,12.7,12.5,12.4,12.3,12.2,12,11.9,11.7,11.6,11.5,11.4,11.2,11.2,11,10.9,8.7,8.6,8.5],\"duplicado\":{\"detetado\":false,\"trocas_5min\":0,\"grupos\":[{\"boots\":2,\"fw\":\"1.0-direto\",\"n\":300,\"ini\":\"2026-12-09T19:05:48.425+00:00\",\"ultimo\":\"2026-12-09T19:17:25.755+00:00\"}],\"escolhido\":2,\"origem\":\"auto\"},\"peso_manual\":0.04,\"peso_pct\":4,\"confianca\":1,\"peso_antes_comp\":0.04,\"foco_mult\":1,\"area_m2\":1392,\"raio_efetivo_m\":15,\"contributo\":8,\"estado\":\"ligado\",\"peso_efetivo_pct\":12,\"peso_compensado\":0.064,\"wifi\":null,\"v2_passos\":{\"leitura_ts\":\"2026-12-09T19:17:25.755+00:00\",\"wifi\":0,\"bt\":0,\"dispositivos\":0,\"ruido\":0,\"contagem_limpa\":1,\"div_raio\":1.55,\"raio\":\"R5\",\"div_onda\":1.8,\"ganho\":1,\"f_prox\":1,\"pess_zona\":0.36,\"w_uso_pct\":12.5,\"k\":21.821,\"zona_real\":0.7},\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null,\"idade_s\":13,\"zona_real\":0.7039032258064516,\"raio\":\"R6\",\"conta\":8,\"peso_uso_pct\":12.5,\"pess_zona\":0.4,\"clean\":1,\"div_raio\":{\"r\":\"R5\",\"div\":1.55,\"ruido\":0}}},{\"sensor_id\":\"PAL26-03\",\"grupo\":\"presepio\",\"zona\":\"Pres\u00e9pio \u2014 lado do p\u00fablico\",\"node_id\":3,\"peso\":0,\"peso_definido\":true,\"pct\":100,\"div\":1,\"ganho_todos\":1,\"fator_espaco\":1,\"ganho_sensor\":1,\"perfil_hora\":1,\"perfil_dia\":1,\"hour_factor\":1,\"offset\":0,\"thr_dbm\":-82,\"window_s\":60,\"radius_m\":15,\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"median_n\":5,\"sniff_s\":12,\"lat\":38.5714019,\"lon\":-8.9028234,\"x_m\":-3.6,\"y_m\":23.41,\"z_m\":2.5,\"perfil\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"perfil_semana\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"version\":\"2026-12-09T19:17:15.244+00:00\",\"cfg_ver\":2344542,\"desativado\":false,\"online\":false,\"online_lim_s\":120,\"age_s\":4679,\"last_ts\":\"2026-12-09T17:59:39.422+00:00\",\"last\":{\"ts\":\"2026-12-09T17:59:39.422+00:00\",\"wifi\":4,\"ble\":3,\"rssi_dbm\":-88,\"batt\":255,\"thr_dbm\":-75,\"boots\":5,\"seq\":4,\"fw\":\"1.5-wfc\",\"ecra\":13.6,\"fator_no\":3.4,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-88,\"dispositivos\":4,\"people_raw\":13.6,\"people_median\":9.5,\"people_smooth\":4.4,\"gravado_smooth\":4.4},\"pessoas\":0,\"pessoas_ultimo\":0,\"cfg_applied\":12747851,\"cfg_sincronizada\":false,\"cfg_applied_at\":null,\"cfg_applied_exato\":false,\"hist\":[0,5.1,10.2,11.9,14.3,19,20.4,20.4,20.4,20.4,3.4,6.8,10.2,4.4,4.4,10.2,15.3,20.4,13.3,13.3,13.5,14.3,14.6,15,14.8,14.5,14.1,13.8,13.5,6.8,10.2,13.6,8.8,8.8,9.2,9.5,3.4,5.1,6.8,4.4,4.4],\"duplicado\":{\"detetado\":false,\"trocas_5min\":0,\"grupos\":[{\"boots\":5,\"fw\":\"1.5-wfc\",\"n\":5,\"ini\":\"2026-12-09T17:58:21.422+00:00\",\"ultimo\":\"2026-12-09T17:59:39.422+00:00\"},{\"boots\":4,\"fw\":\"1.5-wfc\",\"n\":7,\"ini\":\"2026-12-09T17:33:12.444+00:00\",\"ultimo\":\"2026-12-09T17:35:07.45+00:00\"},{\"boots\":3,\"fw\":\"1.5-wfc\",\"n\":14,\"ini\":\"2026-12-09T16:19:27.851+00:00\",\"ultimo\":\"2026-12-09T16:23:42.777+00:00\"},{\"boots\":2,\"fw\":\"1.5-wfc\",\"n\":5,\"ini\":\"2026-12-09T16:16:03.814+00:00\",\"ultimo\":\"2026-12-09T16:17:21.814+00:00\"}],\"escolhido\":5,\"origem\":\"auto\"},\"peso_manual\":0.07,\"peso_pct\":7,\"confianca\":0,\"peso_antes_comp\":0.035,\"foco_mult\":1,\"area_m2\":null,\"raio_efetivo_m\":null,\"contributo\":0,\"estado\":\"caiu\",\"peso_efetivo_pct\":0,\"peso_compensado\":0.035,\"wifi\":{\"motivo\":null,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-88,\"fw\":\"1.5-wfc\",\"at\":\"2026-12-09T17:59:39.422+00:00\"},\"v2_passos\":null,\"v2\":{\"estado\":\"sem_sinal\",\"subtitulo\":null,\"idade_s\":4679,\"zona_real\":null,\"raio\":\"R6\",\"conta\":0,\"peso_uso_pct\":0,\"pess_zona\":null,\"clean\":null,\"div_raio\":null}},{\"sensor_id\":\"PAL26-04\",\"grupo\":\"rulotes\",\"zona\":\"\u00c1rvores junto \u00e0s rulotes de comida\",\"node_id\":4,\"peso\":0.18055555555555555,\"peso_definido\":true,\"pct\":100,\"div\":1,\"ganho_todos\":1,\"fator_espaco\":1,\"ganho_sensor\":1,\"perfil_hora\":1,\"perfil_dia\":1,\"hour_factor\":1,\"offset\":0,\"thr_dbm\":-82,\"window_s\":60,\"radius_m\":15,\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"median_n\":5,\"sniff_s\":12,\"lat\":38.571447,\"lon\":-8.9022146,\"x_m\":49.38,\"y_m\":28.42,\"z_m\":2.5,\"perfil\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"perfil_semana\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"version\":\"2026-12-09T19:17:15.244+00:00\",\"cfg_ver\":13402577,\"desativado\":false,\"online\":true,\"online_lim_s\":120,\"age_s\":7,\"last_ts\":\"2026-12-09T19:17:32.035+00:00\",\"last\":{\"ts\":\"2026-12-09T19:17:32.035+00:00\",\"wifi\":20,\"ble\":40,\"rssi_dbm\":-65,\"batt\":255,\"thr_dbm\":-82,\"boots\":2,\"seq\":670,\"fw\":\"1.5-wfc\",\"ecra\":136,\"fator_no\":3.4,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-65,\"dispositivos\":40,\"people_raw\":136,\"people_median\":141.4,\"people_smooth\":160.5,\"gravado_smooth\":160.2},\"pessoas\":58,\"pessoas_ultimo\":58,\"cfg_applied\":13402577,\"cfg_sincronizada\":true,\"cfg_applied_at\":null,\"cfg_applied_exato\":false,\"hist\":[74.8,82.1,84.2,86.4,92.3,98.5,102.1,100,98.9,109.1,116.7,125.5,134.4,143.4,154.1,164.9,171.6,178.5,190,195,183.2,194.1,186.6,178.9,169.3,158.1,145.7,142,144.6,150,139.1,143.4,145.4,149.6,159.9,150.9,141.4,137.7,129.8,123.5,115.8,117.4,121.8,122.2,127,120.9,125.9,126.6,127,123,115.6,117.6,125.7,134.6,143.4,145.7,148.3,158.6,157.5,165.7,160.5],\"duplicado\":{\"detetado\":false,\"trocas_5min\":0,\"grupos\":[{\"boots\":2,\"fw\":\"1.5-wfc\",\"n\":300,\"ini\":\"2026-12-09T17:54:06.829+00:00\",\"ultimo\":\"2026-12-09T19:17:32.035+00:00\"}],\"escolhido\":2,\"origem\":\"auto\"},\"peso_manual\":0.05,\"peso_pct\":5,\"confianca\":1,\"peso_antes_comp\":0.05,\"foco_mult\":1,\"area_m2\":768,\"raio_efetivo_m\":15,\"contributo\":58,\"estado\":\"ligado\",\"peso_efetivo_pct\":18,\"peso_compensado\":0.05102175969725639,\"wifi\":{\"motivo\":null,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-65,\"fw\":\"1.5-wfc\",\"at\":\"2026-12-09T19:17:32.035+00:00\"},\"v2_passos\":{\"leitura_ts\":\"2026-12-09T19:17:32.035+00:00\",\"wifi\":20,\"bt\":40,\"dispositivos\":40,\"ruido\":0,\"contagem_limpa\":48.1,\"div_raio\":2,\"raio\":\"R6\",\"div_onda\":1.8,\"ganho\":1,\"f_prox\":1,\"pess_zona\":13.36,\"w_uso_pct\":18.1,\"k\":21.821,\"zona_real\":37.9},\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null,\"idade_s\":7,\"zona_real\":37.88583437944034,\"raio\":\"R6\",\"conta\":58,\"peso_uso_pct\":18.1,\"pess_zona\":13.4,\"clean\":48.1,\"div_raio\":{\"r\":\"R6\",\"div\":2,\"ruido\":0}}},{\"sensor_id\":\"PAL26-05\",\"grupo\":\"arvore\",\"zona\":\"Base da \u00c1rvore de Natal\",\"node_id\":5,\"peso\":0.18055555555555555,\"peso_definido\":true,\"pct\":100,\"div\":1,\"ganho_todos\":1,\"fator_espaco\":1,\"ganho_sensor\":1,\"perfil_hora\":1,\"perfil_dia\":1,\"hour_factor\":1,\"offset\":0,\"thr_dbm\":-82,\"window_s\":60,\"radius_m\":15,\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"median_n\":5,\"sniff_s\":10,\"lat\":38.5717781,\"lon\":-8.9020109,\"x_m\":67.11,\"y_m\":65.17,\"z_m\":2.5,\"perfil\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"perfil_semana\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"version\":\"2026-12-09T19:17:15.244+00:00\",\"cfg_ver\":4496523,\"desativado\":false,\"online\":true,\"online_lim_s\":120,\"age_s\":789,\"last_ts\":\"2026-12-09T19:04:29.886+00:00\",\"last\":{\"ts\":\"2026-12-09T19:04:29.886+00:00\",\"wifi\":14,\"ble\":13,\"rssi_dbm\":-87,\"batt\":255,\"thr_dbm\":-82,\"boots\":154,\"seq\":29,\"fw\":\"1.4-direto\",\"ecra\":47.6,\"fator_no\":3.4,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-87,\"dispositivos\":14,\"people_raw\":47.6,\"people_median\":47.6,\"people_smooth\":21.4,\"gravado_smooth\":22.6},\"pessoas\":15,\"pessoas_ultimo\":15,\"cfg_applied\":4496523,\"cfg_sincronizada\":true,\"cfg_applied_at\":null,\"cfg_applied_exato\":false,\"hist\":[34,55.1,85,108.8,68,89.8,125.8,235.3,98.3,98.7,100.7,101.2,102.9,103.3,105.6,106.1,110.4,110.9,20.4,33.3,10.2,25.8,30.6,75.5,88.4,98.6,98.6,99,103,102.6,100.6,100.2,98.5,98.1,94.1,93.7,91,90.6,89.2,88.8,85.2,84.9,10.2,19.7,29.9,40.8,32.7,37.6,37.5,37.7,20.4,20.4,33.3,26.5,13.6,21.8,37.4,74.1,24.3,21.3,21.4],\"duplicado\":{\"detetado\":false,\"trocas_5min\":0,\"grupos\":[{\"boots\":154,\"fw\":\"1.4-direto\",\"n\":30,\"ini\":\"2026-12-09T19:02:59.01+00:00\",\"ultimo\":\"2026-12-09T19:04:29.886+00:00\"},{\"boots\":153,\"fw\":\"1.4-direto\",\"n\":20,\"ini\":\"2026-12-09T19:00:21.147+00:00\",\"ultimo\":\"2026-12-09T19:01:25.147+00:00\"},{\"boots\":152,\"fw\":\"1.4-direto\",\"n\":40,\"ini\":\"2026-12-09T18:01:48.257+00:00\",\"ultimo\":\"2026-12-09T18:04:15.106+00:00\"},{\"boots\":151,\"fw\":\"1.4-direto\",\"n\":110,\"ini\":\"2026-12-09T17:52:14.761+00:00\",\"ultimo\":\"2026-12-09T17:58:47.146+00:00\"},{\"boots\":150,\"fw\":\"1.4-direto\",\"n\":10,\"ini\":\"2026-12-09T17:29:38.793+00:00\",\"ultimo\":\"2026-12-09T17:29:47.793+00:00\"},{\"boots\":149,\"fw\":\"1.4-direto\",\"n\":70,\"ini\":\"2026-12-09T16:56:16.52+00:00\",\"ultimo\":\"2026-12-09T17:00:28.46+00:00\"},{\"boots\":148,\"fw\":\"1.4-direto\",\"n\":20,\"ini\":\"2026-12-09T16:44:10.221+00:00\",\"ultimo\":\"2026-12-09T16:44:50.946+00:00\"}],\"escolhido\":154,\"origem\":\"auto\"},\"peso_manual\":0.05,\"peso_pct\":5,\"confianca\":0,\"peso_antes_comp\":0.025,\"foco_mult\":1,\"area_m2\":1236,\"raio_efetivo_m\":15,\"contributo\":15,\"estado\":\"ligado\",\"peso_efetivo_pct\":18,\"peso_compensado\":0.025,\"wifi\":{\"motivo\":null,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-87,\"fw\":\"1.4-direto\",\"at\":\"2026-12-09T19:04:29.886+00:00\"},\"v2_passos\":{\"leitura_ts\":\"2026-12-09T19:04:29.886+00:00\",\"wifi\":14,\"bt\":13,\"dispositivos\":14,\"ruido\":5.45,\"contagem_limpa\":14.3,\"div_raio\":2,\"raio\":\"R6\",\"div_onda\":1.8,\"ganho\":1,\"f_prox\":1,\"pess_zona\":2.47,\"w_uso_pct\":18.1,\"k\":21.821,\"zona_real\":7},\"v2\":{\"estado\":\"fraco\",\"subtitulo\":\"sinal fraco \u00b7 -87 dBm \u00b7 h\u00e1 789 s\",\"idade_s\":789,\"zona_real\":6.9938770574837426,\"raio\":\"R6\",\"conta\":15,\"peso_uso_pct\":18.1,\"pess_zona\":2.5,\"clean\":14.3,\"div_raio\":{\"r\":\"R6\",\"div\":2,\"ruido\":5.45}}},{\"sensor_id\":\"PAL26-06\",\"grupo\":\"bosque\",\"zona\":\"Dentro do Bosque\",\"node_id\":6,\"peso\":0.16666666666666666,\"peso_definido\":true,\"pct\":100,\"div\":1,\"ganho_todos\":1,\"fator_espaco\":1,\"ganho_sensor\":1,\"perfil_hora\":1,\"perfil_dia\":1,\"hour_factor\":1,\"offset\":0,\"thr_dbm\":-82,\"window_s\":60,\"radius_m\":15,\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"median_n\":5,\"sniff_s\":10,\"lat\":38.5716497,\"lon\":-8.9023483,\"x_m\":37.75,\"y_m\":50.92,\"z_m\":2.5,\"perfil\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"perfil_semana\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"version\":\"2026-12-09T19:17:15.244+00:00\",\"cfg_ver\":12314226,\"desativado\":false,\"online\":true,\"online_lim_s\":120,\"age_s\":42,\"last_ts\":\"2026-12-09T19:16:56.705+00:00\",\"last\":{\"ts\":\"2026-12-09T19:16:56.705+00:00\",\"wifi\":8,\"ble\":12,\"rssi_dbm\":-68,\"batt\":255,\"thr_dbm\":-82,\"boots\":255,\"seq\":99,\"fw\":\"1.4-direto\",\"ecra\":40.8,\"fator_no\":3.4,\"rede\":\"OPIPAS\",\"ap_rssi\":-68,\"dispositivos\":12,\"people_raw\":40.8,\"people_median\":40.8,\"people_smooth\":46.2,\"gravado_smooth\":46.1},\"pessoas\":14,\"pessoas_ultimo\":14,\"cfg_applied\":12314226,\"cfg_sincronizada\":true,\"cfg_applied_at\":null,\"cfg_applied_exato\":false,\"hist\":[40.8,37.4,34,34,34.7,34.7,36.7,37.4,37.4,37.4,37.4,38.8,42.8,44.2,45.6,49.6,51,51,51,51,48.6,48.7,48.6,48.6,48.5,48.5,48.5,48.4,48.4,48.3,47.4,47.4,47.3,47.3,47.3,47.2,47.2,47.1,47.1,47.1,46.5,46.5,46.4,46.4,46.4,46.3,46.3,46.2,46.2,46.2],\"duplicado\":{\"detetado\":true,\"trocas_5min\":73,\"grupos\":[{\"boots\":255,\"fw\":\"1.4-direto\",\"n\":50,\"ini\":\"2026-12-09T19:14:32.942+00:00\",\"ultimo\":\"2026-12-09T19:16:56.705+00:00\"},{\"boots\":254,\"fw\":\"1.0-direto\",\"n\":20,\"ini\":\"2026-12-09T19:14:38.227+00:00\",\"ultimo\":\"2026-12-09T19:15:17.227+00:00\"},{\"boots\":253,\"fw\":\"1.4-direto\",\"n\":20,\"ini\":\"2026-12-09T19:13:45.05+00:00\",\"ultimo\":\"2026-12-09T19:14:20.989+00:00\"},{\"boots\":252,\"fw\":\"1.0-direto\",\"n\":30,\"ini\":\"2026-12-09T19:13:35.116+00:00\",\"ultimo\":\"2026-12-09T19:14:20.407+00:00\"},{\"boots\":251,\"fw\":\"1.4-direto\",\"n\":10,\"ini\":\"2026-12-09T19:13:26.275+00:00\",\"ultimo\":\"2026-12-09T19:13:35.275+00:00\"},{\"boots\":250,\"fw\":\"1.0-direto\",\"n\":20,\"ini\":\"2026-12-09T19:12:50.686+00:00\",\"ultimo\":\"2026-12-09T19:13:29.364+00:00\"},{\"boots\":249,\"fw\":\"1.4-direto\",\"n\":20,\"ini\":\"2026-12-09T19:12:35.78+00:00\",\"ultimo\":\"2026-12-09T19:13:08.743+00:00\"},{\"boots\":248,\"fw\":\"1.0-direto\",\"n\":130,\"ini\":\"2026-12-09T19:09:17.203+00:00\",\"ultimo\":\"2026-12-09T19:12:45.09+00:00\"}],\"escolhido\":255,\"origem\":\"auto\"},\"peso_manual\":0.36,\"peso_pct\":36,\"confianca\":1,\"peso_antes_comp\":0.36,\"foco_mult\":1,\"area_m2\":716,\"raio_efetivo_m\":15,\"contributo\":14,\"estado\":\"ligado\",\"peso_efetivo_pct\":17,\"peso_compensado\":0.576,\"wifi\":{\"motivo\":null,\"rede\":\"OPIPAS\",\"ap_rssi\":-68,\"fw\":\"1.4-direto\",\"at\":\"2026-12-09T19:16:56.705+00:00\"},\"v2_passos\":{\"leitura_ts\":\"2026-12-09T19:16:56.705+00:00\",\"wifi\":8,\"bt\":12,\"dispositivos\":12,\"ruido\":0,\"contagem_limpa\":10,\"div_raio\":2,\"raio\":\"R6\",\"div_onda\":1.8,\"ganho\":1,\"f_prox\":1,\"pess_zona\":2.78,\"w_uso_pct\":16.7,\"k\":21.821,\"zona_real\":7.3},\"v2\":{\"estado\":\"ativo\",\"subtitulo\":null,\"idade_s\":42,\"zona_real\":7.2736666666666725,\"raio\":\"R6\",\"conta\":14,\"peso_uso_pct\":16.7,\"pess_zona\":2.8,\"clean\":10,\"div_raio\":{\"r\":\"R6\",\"div\":2,\"ruido\":0}}},{\"sensor_id\":\"PAL26-07\",\"grupo\":\"teste\",\"zona\":\"Coreto e Tenda\",\"node_id\":7,\"peso\":0.3472222222222222,\"peso_definido\":true,\"pct\":100,\"div\":1,\"ganho_todos\":1,\"fator_espaco\":1,\"ganho_sensor\":1,\"perfil_hora\":1,\"perfil_dia\":1,\"hour_factor\":1,\"offset\":0,\"thr_dbm\":-86,\"window_s\":60,\"radius_m\":20,\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"median_n\":5,\"sniff_s\":10,\"lat\":38.57118,\"lon\":-8.902677,\"x_m\":9.14,\"y_m\":-1.22,\"z_m\":1,\"perfil\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"perfil_semana\":{\"todos\":null,\"grupo\":null,\"sensor\":null},\"version\":\"2026-12-09T19:17:15.244+00:00\",\"cfg_ver\":10856089,\"desativado\":false,\"online\":true,\"online_lim_s\":120,\"age_s\":291,\"last_ts\":\"2026-12-09T19:12:47.725+00:00\",\"last\":{\"ts\":\"2026-12-09T19:12:47.725+00:00\",\"wifi\":12,\"ble\":9,\"rssi_dbm\":-88,\"batt\":255,\"thr_dbm\":-86,\"boots\":129,\"seq\":99,\"fw\":\"1.3-direto\",\"ecra\":40.8,\"fator_no\":3.4,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-88,\"dispositivos\":12,\"people_raw\":40.8,\"people_median\":36.7,\"people_smooth\":9.1,\"gravado_smooth\":9},\"pessoas\":27,\"pessoas_ultimo\":27,\"cfg_applied\":10856089,\"cfg_sincronizada\":true,\"cfg_applied_at\":null,\"cfg_applied_exato\":false,\"hist\":[51,51,51,40.8,34,35.8,35.7,35.6,36.2,36.4,36.9,37.1,13.6,13.6,14.3,24.5,17.7,17.7,21.2,21.3,22.1,22.2,23.1,23.2,23.7,23.8,24.1,24.2,24.5,24.6,25,25.1,25.6,25.7,26.2,26.3,26.7,26.8,29,29.1,3.4,3.4,31.3,74.8,19.5,5.4,5.7,5.8,6.9,7,7.3,7.3,7.8,7.9,8.1,8.2,8.6,8.7,8.9,9,9.1],\"duplicado\":{\"detetado\":false,\"trocas_5min\":0,\"grupos\":[{\"boots\":129,\"fw\":\"1.3-direto\",\"n\":100,\"ini\":\"2026-12-09T19:07:36.269+00:00\",\"ultimo\":\"2026-12-09T19:12:47.725+00:00\"},{\"boots\":128,\"fw\":\"1.3-direto\",\"n\":140,\"ini\":\"2026-12-09T18:44:02.308+00:00\",\"ultimo\":\"2026-12-09T18:52:18.201+00:00\"},{\"boots\":127,\"fw\":\"1.3-direto\",\"n\":60,\"ini\":\"2026-12-09T18:27:57.167+00:00\",\"ultimo\":\"2026-12-09T18:30:10.586+00:00\"}],\"escolhido\":129,\"origem\":\"auto\"},\"peso_manual\":0.36,\"peso_pct\":36,\"confianca\":0,\"peso_antes_comp\":0.18,\"foco_mult\":1,\"area_m2\":1880,\"raio_efetivo_m\":20,\"contributo\":27,\"estado\":\"ligado\",\"peso_efetivo_pct\":35,\"peso_compensado\":0.18,\"wifi\":{\"motivo\":null,\"rede\":\"MUNPALMELA\",\"ap_rssi\":-88,\"fw\":\"1.3-direto\",\"at\":\"2026-12-09T19:12:47.725+00:00\"},\"v2_passos\":{\"leitura_ts\":\"2026-12-09T19:12:47.725+00:00\",\"wifi\":12,\"bt\":9,\"dispositivos\":12,\"ruido\":1.73,\"contagem_limpa\":10.3,\"div_raio\":2.5,\"raio\":\"R7\",\"div_onda\":1.8,\"ganho\":1,\"f_prox\":1,\"pess_zona\":1.91,\"w_uso_pct\":34.7,\"k\":21.821,\"zona_real\":10.4},\"v2\":{\"estado\":\"fraco\",\"subtitulo\":\"sinal fraco \u00b7 -88 dBm \u00b7 h\u00e1 291 s\",\"idade_s\":291,\"zona_real\":10.416861888540769,\"raio\":\"R7\",\"conta\":27,\"peso_uso_pct\":34.7,\"pess_zona\":1.9,\"clean\":10.3,\"div_raio\":{\"r\":\"R7\",\"div\":2.5,\"ruido\":1.73}}}],\"config\":[{\"scope\":\"all\",\"key\":\"*\",\"grupo\":null,\"node_id\":null,\"thr_dbm\":-75,\"window_s\":60,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":null,\"lon\":null,\"x_local_m\":null,\"y_local_m\":null,\"nota\":\"{\\\"zona\\\":\\\"omiss\u00e3o global\\\",\\\"pct\\\":100,\\\"mult\\\":3.4,\\\"hist\\\":[{\\\"t\\\":\\\"2026-12-09T16:57:05.868Z\\\",\\\"tipo\\\":\\\"v2\\\",\\\"texto\\\":\\\"v2: reposta a vers\u00e3o anterior\\\"},{\\\"t\\\":\\\"2026-12-09T16:51:17.012Z\\\",\\\"tipo\\\":\\\"v2\\\",\\\"texto\\\":\\\"v2: regimes.almoco_jantar.R.PAL26-01, regimes.almoco_jantar.R.PAL26-02, regimes.almoco_jantar.R.PAL26-03, regimes.almoco_jantar.R.PAL26-04, regimes.almoco_jantar.R.PAL26-05\u2026 gravado\\\"},{\\\"t\\\":\\\"2026-12-05T17:43:10.455Z\\\",\\\"tipo\\\":\\\"firmware\\\",\\\"texto\\\":\\\"OTA 1.5.1-wfc ATIVADO para 01\\\"},{\\\"t\\\":\\\"2026-12-05T17:36:11.241Z\\\",\\\"tipo\\\":\\\"firmware\\\",\\\"texto\\\":\\\"OTA 1.5.1-wfc guardado (n\u00e3o ativado)\\\"},{\\\"t\\\":\\\"2026-12-05T17:36:08.983Z\\\",\\\"tipo\\\":\\\"firmware\\\",\\\"texto\\\":\\\"pacote de instala\u00e7\u00e3o atualizado (1491439 bytes)\\\"},{\\\"t\\\":\\\"2026-12-05T16:21:07.654Z\\\",\\\"tipo\\\":\\\"firmware\\\",\\\"texto\\\":\\\"OTA 1.5-wfc guardado (n\u00e3o ativado)\\\"},{\\\"t\\\":\\\"2026-12-05T16:21:04.575Z\\\",\\\"tipo\\\":\\\"firmware\\\",\\\"texto\\\":\\\"pacote de instala\u00e7\u00e3o atualizado (1491556 bytes)\\\"},{\\\"t\\\":\\\"2026-12-05T16:11:18.277Z\\\",\\\"tipo\\\":\\\"v2\\\",\\\"texto\\\":\\\"v2: reposta a vers\u00e3o anterior\\\"},{\\\"t\\\":\\\"2026-12-05T16:11:15.674Z\\\",\\\"tipo\\\":\\\"v2\\\",\\\"texto\\\":\\\"v2: cap_pct, regimes.light.B.0, regimes.light.B.1, regimes.light.B.2, regimes.light.B.3\u2026 gravado\\\"},{\\\"t\\\":\\\"2026-12-05T15:49:51.397Z\\\",\\\"tipo\\\":\\\"estado\\\",\\\"texto\\\":\\\"05 reativado pelo administrador\\\"},{\\\"t\\\":\\\"2026-12-05T15:48:43.890Z\\\",\\\"tipo\\\":\\\"estado\\\",\\\"texto\\\":\\\"05 desativado pelo administrador\\\"},{\\\"t\\\":\\\"2026-12-05T15:48:09.082Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-07\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:46:36.914Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-07\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:44:06.123Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-06\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:43:40.336Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-06\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:42:29.688Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-05\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:41:33.840Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-05\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:21:46.312Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-05\\\"],\\\"campos\\\":[\\\"thr_dbm\\\"]},{\\\"t\\\":\\\"2026-12-05T15:21:45.339Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-06\\\"],\\\"campos\\\":[\\\"thr_dbm\\\"]},{\\\"t\\\":\\\"2026-12-05T15:19:08.940Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-06\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:18:41.285Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-06\\\"],\\\"campos\\\":[\\\"sniff_s\\\"]},{\\\"t\\\":\\\"2026-12-05T15:01:41.618Z\\\",\\\"tipo\\\":\\\"firmware\\\",\\\"texto\\\":\\\"pacote de instala\u00e7\u00e3o atualizado (1442166 bytes)\\\"},{\\\"t\\\":\\\"2026-12-05T14:42:24.527Z\\\",\\\"tipo\\\":\\\"pesos\\\",\\\"texto\\\":\\\"pesos: 01 7 %, 02 4 %, 03 7 %, 04 5 %, 05 5 %, 06 36 %, 07 36 %\\\"},{\\\"t\\\":\\\"2026-12-05T14:40:03.742Z\\\",\\\"tipo\\\":\\\"meta\\\",\\\"texto\\\":\\\"metaheur\u00edsticas: cobertura\\\"},{\\\"t\\\":\\\"2026-12-05T13:01:03.647Z\\\",\\\"tipo\\\":\\\"pesos\\\",\\\"texto\\\":\\\"pesos: 01 0 %, 02 0 %, 03 0 %, 04 0 %, 05 0 %, 06 0 %, 07 100 %\\\"},{\\\"t\\\":\\\"2026-12-05T12:49:08.618Z\\\",\\\"tipo\\\":\\\"pesos\\\",\\\"texto\\\":\\\"pesos: 01 10 %, 02 6 %, 03 10 %, 04 7 %, 05 7 %, 06 9 %, 07 51 %\\\"},{\\\"t\\\":\\\"2026-12-05T12:44:42.713Z\\\",\\\"tipo\\\":\\\"meta\\\",\\\"texto\\\":\\\"metaheur\u00edsticas: antiqueda\\\"},{\\\"t\\\":\\\"2026-12-05T12:44:40.452Z\\\",\\\"tipo\\\":\\\"meta\\\",\\\"texto\\\":\\\"metaheur\u00edsticas: antiqueda\\\"},{\\\"t\\\":\\\"2026-12-05T12:44:36.746Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"all\\\",\\\"chaves\\\":[\\\"*\\\"],\\\"campos\\\":[\\\"smart\\\"]},{\\\"t\\\":\\\"2026-12-05T12:44:32.725Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-02\\\"],\\\"campos\\\":[\\\"thr_dbm\\\",\\\"radius_m\\\"]},{\\\"t\\\":\\\"2026-12-05T12:44:29.669Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-02\\\"],\\\"campos\\\":[\\\"thr_dbm\\\",\\\"radius_m\\\"]},{\\\"t\\\":\\\"2026-12-05T12:44:28.098Z\\\",\\\"tipo\\\":\\\"pesos\\\",\\\"texto\\\":\\\"pesos: 01 7 %, 02 4 %, 03 7 %, 04 5 %, 05 5 %, 06 36 %, 07 36 %\\\"},{\\\"t\\\":\\\"2026-12-05T12:44:24.604Z\\\",\\\"tipo\\\":\\\"pesos\\\",\\\"texto\\\":\\\"pesos: 01 5 %, 02 3 %, 03 5 %, 04 4 %, 05 4 %, 06 50 %, 07 28 %\\\"},{\\\"t\\\":\\\"2026-12-05T12:44:04.472Z\\\",\\\"tipo\\\":\\\"meta\\\",\\\"texto\\\":\\\"metaheur\u00edsticas: antiqueda\\\"},{\\\"t\\\":\\\"2026-12-05T12:44:00.281Z\\\",\\\"tipo\\\":\\\"meta\\\",\\\"texto\\\":\\\"metaheur\u00edsticas: antiqueda\\\"},{\\\"t\\\":\\\"2026-12-05T12:43:56.399Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"all\\\",\\\"chaves\\\":[\\\"*\\\"],\\\"campos\\\":[\\\"smart\\\"]},{\\\"t\\\":\\\"2026-12-05T12:43:52.781Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-02\\\"],\\\"campos\\\":[\\\"thr_dbm\\\",\\\"radius_m\\\"]},{\\\"t\\\":\\\"2026-12-05T12:43:49.063Z\\\",\\\"tipo\\\":\\\"calibracao\\\",\\\"escopo\\\":\\\"sensor\\\",\\\"chaves\\\":[\\\"PAL26-02\\\"],\\\"campos\\\":[\\\"thr_dbm\\\",\\\"radius_m\\\"]},{\\\"t\\\":\\\"2026-12-05T12:43:47.156Z\\\",\\\"tipo\\\":\\\"pesos\\\",\\\"texto\\\":\\\"pesos: 01 7 %, 02 4 %, 03 7 %, 04 5 %, 05 5 %, 06 36 %, 07 36 %\\\"},{\\\"t\\\":\\\"2026-12-05T12:43:42.237Z\\\",\\\"tipo\\\":\\\"pesos\\\",\\\"texto\\\":\\\"pesos: 01 5 %, 02 3 %, 03 5 %, 04 4 %, 05 4 %, 06 50 %, 07 28 %\\\"}],\\\"meta\\\":{\\\"cobertura\\\":{\\\"on\\\":true,\\\"cap\\\":1.6,\\\"raio_max_m\\\":250},\\\"dwell_min\\\":30,\\\"reentrada\\\":1.15,\\\"antiqueda\\\":{\\\"on\\\":true,\\\"s\\\":5},\\\"lim20\\\":{\\\"on\\\":true,\\\"pct\\\":20},\\\"lim60\\\":{\\\"on\\\":true,\\\"pct\\\":30},\\\"mediana_n\\\":5,\\\"aparada\\\":{\\\"on\\\":true,\\\"pct\\\":20},\\\"regimes\\\":{\\\"on\\\":true},\\\"alertas\\\":{\\\"lacunas\\\":true,\\\"congelado\\\":true,\\\"diverg\\\":true,\\\"rede\\\":true},\\\"ordem\\\":[\\\"cobertura\\\",\\\"permanencia\\\",\\\"regimes\\\",\\\"antiqueda\\\",\\\"oscilacao\\\",\\\"robusta\\\",\\\"alertas\\\",\\\"territorio\\\"],\\\"territorio\\\":{\\\"on\\\":true,\\\"expansao_max\\\":12,\\\"gama\\\":0.35},\\\"foco\\\":null,\\\"regime_forcado\\\":null,\\\"alertas_cfg\\\":{\\\"on\\\":true,\\\"silencio_min\\\":5,\\\"congelado_min\\\":10,\\\"reenvio_min\\\":360,\\\"min_entre_emails_min\\\":15,\\\"recuperacao\\\":false,\\\"destinatario\\\":\\\"c***@plantasmarthomes.com\\\"},\\\"metodo\\\":\\\"sa\\\"},\\\"smart\\\":{\\\"on\\\":true,\\\"auto_calendario\\\":false,\\\"ramp_min\\\":10,\\\"media_min\\\":5,\\\"regimes\\\":[{\\\"id\\\":\\\"calmo\\\",\\\"nome\\\":\\\"Calmo\\\",\\\"nome_en\\\":\\\"Light\\\",\\\"janelas\\\":[{\\\"de\\\":\\\"12:40\\\",\\\"ate\\\":\\\"14:15\\\"},{\\\"de\\\":\\\"18:40\\\",\\\"ate\\\":\\\"19:00\\\"}],\\\"de\\\":\\\"12:40\\\",\\\"ate\\\":\\\"19:00\\\",\\\"mult\\\":0.85,\\\"pesos\\\":{}},{\\\"id\\\":\\\"crescimento\\\",\\\"nome\\\":\\\"Crescimento\\\",\\\"nome_en\\\":\\\"Growth\\\",\\\"janelas\\\":[{\\\"de\\\":\\\"14:15\\\",\\\"ate\\\":\\\"15:00\\\"}],\\\"de\\\":\\\"14:15\\\",\\\"ate\\\":\\\"15:00\\\",\\\"mult\\\":0.75,\\\"pesos\\\":{}},{\\\"id\\\":\\\"pico\\\",\\\"nome\\\":\\\"Pico\\\",\\\"nome_en\\\":\\\"Peak\\\",\\\"janelas\\\":[{\\\"de\\\":\\\"10:00\\\",\\\"ate\\\":\\\"12:00\\\"},{\\\"de\\\":\\\"15:00\\\",\\\"ate\\\":\\\"18:00\\\"}],\\\"de\\\":\\\"10:00\\\",\\\"ate\\\":\\\"18:00\\\",\\\"mult\\\":0.6,\\\"pesos\\\":{}},{\\\"id\\\":\\\"pos\\\",\\\"nome\\\":\\\"P\u00f3s-espet\u00e1culo\\\",\\\"nome_en\\\":\\\"Post-concert\\\",\\\"janelas\\\":[{\\\"de\\\":\\\"12:00\\\",\\\"ate\\\":\\\"12:40\\\"},{\\\"de\\\":\\\"18:00\\\",\\\"ate\\\":\\\"18:40\\\"}],\\\"de\\\":\\\"12:00\\\",\\\"ate\\\":\\\"18:40\\\",\\\"mult\\\":0.7,\\\"pesos\\\":{}}]},\\\"alertas_log\\\":[{\\\"t\\\":\\\"2026-12-09T19:12:55.428Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"duplicado\\\",\\\"texto\\\":\\\"06 com duas placas a enviar o mesmo ID\\\"},{\\\"t\\\":\\\"2026-12-09T19:10:41.631Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-07\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 71 vs 7 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T19:05:27.138Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"05 com Wi-Fi fraco (-87 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T19:04:18.725Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"05 com Wi-Fi fraco (-83 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T19:03:41.709Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"duplicado\\\",\\\"texto\\\":\\\"06 com duas placas a enviar o mesmo ID\\\"},{\\\"t\\\":\\\"2026-12-09T19:03:15.715Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 23 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T19:02:54.701Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 78 vs 46 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T19:02:54.701Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 23 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T19:02:44.719Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 78 vs 46 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T19:02:21.719Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"05 com Wi-Fi fraco (-83 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T19:02:21.719Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 48 vs 27 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T19:02:11.577Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"silencio\\\",\\\"texto\\\":\\\"05 sem comunicar h\u00e1 57 min (limite 5 min)\\\"},{\\\"t\\\":\\\"2026-12-09T19:00:50.067Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 37 vs 21 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:59:59.740Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 37 vs 21 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:56:22.295Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"silencio\\\",\\\"texto\\\":\\\"05 sem comunicar h\u00e1 52 min (limite 5 min)\\\"},{\\\"t\\\":\\\"2026-12-09T18:56:22.295Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-03\\\",\\\"tipo\\\":\\\"silencio\\\",\\\"texto\\\":\\\"03 sem comunicar h\u00e1 57 min (limite 5 min)\\\"},{\\\"t\\\":\\\"2026-12-09T18:44:19.702Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"silencio\\\",\\\"texto\\\":\\\"05 sem comunicar h\u00e1 40 min (limite 5 min)\\\"},{\\\"t\\\":\\\"2026-12-09T18:39:48.661Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-03\\\",\\\"tipo\\\":\\\"silencio\\\",\\\"texto\\\":\\\"03 sem comunicar h\u00e1 40 min (limite 5 min)\\\"},{\\\"t\\\":\\\"2026-12-09T18:34:26.900Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 58 vs 38 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:34:26.900Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"silencio\\\",\\\"texto\\\":\\\"05 sem comunicar h\u00e1 30 min (limite 5 min)\\\"},{\\\"t\\\":\\\"2026-12-09T18:31:38.966Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"04 com Wi-Fi fraco (-86 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T18:30:36.075Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"04 com Wi-Fi fraco (-86 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T18:29:47.445Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-03\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"03 com Wi-Fi fraco (-88 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T18:29:47.445Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-03\\\",\\\"tipo\\\":\\\"silencio\\\",\\\"texto\\\":\\\"03 sem comunicar h\u00e1 30 min (limite 5 min)\\\"},{\\\"t\\\":\\\"2026-12-09T18:24:20.134Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-07\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 75 vs 37 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:21:53.573Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 68 vs 34 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:21:02.016Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-07\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 95 vs 33 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:21:02.016Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 68 vs 34 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:18:12.550Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"duplicado\\\",\\\"texto\\\":\\\"06 com duas placas a enviar o mesmo ID\\\"},{\\\"t\\\":\\\"2026-12-09T18:17:19.732Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-07\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 68 vs 27 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:14:56.755Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 241 vs 146 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:13:58.395Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 241 vs 146 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:13:39.106Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 26 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:12:40.621Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-07\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 65 vs 27 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:12:40.621Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 26 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:12:23.578Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 204 vs 127 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:11:20.198Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 20 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:09:54.415Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 204 vs 120 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:09:54.415Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 41 vs 14 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:09:26.750Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 27 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:09:26.750Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 194 vs 112 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:08:23.695Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 30 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:08:12.890Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"04 com Wi-Fi fraco (-87 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T18:06:52.557Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"04 com Wi-Fi fraco (-87 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T18:06:52.557Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 160 vs 102 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:05:01.583Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"duplicado\\\",\\\"texto\\\":\\\"06 com duas placas a enviar o mesmo ID\\\"},{\\\"t\\\":\\\"2026-12-09T18:04:34.078Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 58 vs 38 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:03:36.491Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 7 vs 26 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:03:06.168Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 112 vs 69 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:03:06.168Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 7 vs 26 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:02:40.680Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 173 vs 99 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:02:40.680Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 41 vs 85 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:02:40.680Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 112 vs 69 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:01:22.497Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 28 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:01:22.497Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-04\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 180 vs 97 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T18:00:52.302Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-02\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 28 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T17:59:20.805Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"oscilacao\\\",\\\"texto\\\":\\\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 41 vs 85 ap\u00f3s os limites)\\\"},{\\\"t\\\":\\\"2026-12-09T17:59:07.709Z\\\",\\\"evento\\\":\\\"resolvido\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"05 com Wi-Fi fraco (-87 dBm)\\\"},{\\\"t\\\":\\\"2026-12-09T17:58:14.596Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-06\\\",\\\"tipo\\\":\\\"duplicado\\\",\\\"texto\\\":\\\"06 com duas placas a enviar o mesmo ID\\\"},{\\\"t\\\":\\\"2026-12-09T17:58:14.596Z\\\",\\\"evento\\\":\\\"abriu\\\",\\\"sensor\\\":\\\"PAL26-05\\\",\\\"tipo\\\":\\\"rede\\\",\\\"texto\\\":\\\"05 com Wi-Fi fraco (-87 dBm)\\\"}],\\\"v2_sa\\\":{\\\"t\\\":\\\"2026-12-09T19:15:11.399Z\\\",\\\"proposta\\\":{\\\"t\\\":\\\"2026-12-09T19:15:11.399Z\\\",\\\"ganhos\\\":{\\\"PAL26-02\\\":1.104,\\\"PAL26-03\\\":0.7,\\\"PAL26-04\\\":1.4,\\\"PAL26-05\\\":1.323,\\\"PAL26-06\\\":0.7,\\\"PAL26-07\\\":0.998},\\\"atuais\\\":{\\\"PAL26-01\\\":1,\\\"PAL26-02\\\":1,\\\"PAL26-03\\\":1,\\\"PAL26-04\\\":1,\\\"PAL26-05\\\":1,\\\"PAL26-06\\\":1,\\\"PAL26-07\\\":1},\\\"J_antes\\\":0.0748,\\\"J_depois\\\":0.0394,\\\"melhoria_pct\\\":47,\\\"n_min\\\":180,\\\"limites\\\":[0.7,1.4],\\\"texto\\\":\\\"Ganhos que reduzem a oscila\u00e7\u00e3o do total em 47 % (180 minutos)\\\"},\\\"ultima\\\":{\\\"n\\\":180,\\\"J0\\\":0.0748,\\\"J1\\\":0.0394,\\\"melhoria_pct\\\":47}},\\\"v2_anterior\\\":{\\\"t\\\":\\\"2026-12-09T16:57:05.108Z\\\",\\\"v2\\\":{\\\"regimes\\\":{\\\"almoco_jantar\\\":{\\\"R\\\":{\\\"PAL26-01\\\":\\\"R6\\\",\\\"PAL26-02\\\":\\\"R6\\\",\\\"PAL26-03\\\":\\\"R6\\\",\\\"PAL26-04\\\":\\\"R7\\\",\\\"PAL26-05\\\":\\\"R6\\\",\\\"PAL26-06\\\":\\\"R6\\\",\\\"PAL26-07\\\":\\\"R6\\\"}},\\\"growth_tarde\\\":{\\\"R\\\":{\\\"PAL26-01\\\":\\\"R7\\\",\\\"PAL26-02\\\":\\\"R7\\\",\\\"PAL26-03\\\":\\\"R7\\\",\\\"PAL26-04\\\":\\\"R7\\\",\\\"PAL26-05\\\":\\\"R7\\\",\\\"PAL26-06\\\":\\\"R7\\\",\\\"PAL26-07\\\":\\\"R7\\\"}},\\\"pico_palco\\\":{\\\"R\\\":{\\\"PAL26-01\\\":\\\"R7\\\",\\\"PAL26-02\\\":\\\"R7\\\",\\\"PAL26-03\\\":\\\"R6\\\",\\\"PAL26-04\\\":\\\"R6\\\",\\\"PAL26-05\\\":\\\"R7\\\",\\\"PAL26-06\\\":\\\"R6\\\",\\\"PAL26-07\\\":\\\"R7\\\"}},\\\"pico_infantil\\\":{\\\"R\\\":{\\\"PAL26-01\\\":\\\"R7\\\",\\\"PAL26-02\\\":\\\"R7\\\",\\\"PAL26-03\\\":\\\"R7\\\",\\\"PAL26-04\\\":\\\"R6\\\",\\\"PAL26-05\\\":\\\"R7\\\",\\\"PAL26-06\\\":\\\"R7\\\",\\\"PAL26-07\\\":\\\"R6\\\"}},\\\"pos_espetaculo\\\":{\\\"R\\\":{\\\"PAL26-01\\\":\\\"R7\\\",\\\"PAL26-02\\\":\\\"R7\\\",\\\"PAL26-03\\\":\\\"R7\\\",\\\"PAL26-04\\\":\\\"R7\\\",\\\"PAL26-05\\\":\\\"R7\\\",\\\"PAL26-06\\\":\\\"R7\\\",\\\"PAL26-07\\\":\\\"R7\\\"}}},\\\"sensores\\\":{\\\"PAL26-01\\\":{\\\"x\\\":4.2,\\\"y\\\":40},\\\"PAL26-02\\\":{\\\"x\\\":4.3,\\\"y\\\":0.8},\\\"PAL26-03\\\":{\\\"x\\\":69,\\\"y\\\":39.9},\\\"PAL26-04\\\":{\\\"x\\\":109.3,\\\"y\\\":5.3},\\\"PAL26-05\\\":{\\\"x\\\":148,\\\"y\\\":17.9},\\\"PAL26-06\\\":{\\\"x\\\":117.4,\\\"y\\\":29.2},\\\"PAL26-07\\\":{\\\"x\\\":60.2,\\\"y\\\":13.7}}}},\\\"ota\\\":{\\\"ver\\\":\\\"1.5.1-wfc\\\",\\\"object\\\":\\\"node_1.5.1-wfc.bin\\\",\\\"size\\\":1255584,\\\"sha256\\\":\\\"af17b1395d58deb3ac6b595553b9dc39211d2f2c0d79bef9ab716a936a3b8cbd\\\",\\\"sig\\\":\\\"MEUCIQD+GYvn64+gb8LQ9IUNFLaDLPaMo1VxOH+i+h2lXejorQIgchLkMmFqMB7w7DVq2oxd+eqP3EUXpVyOI30GwjiWAEI=\\\",\\\"sensores\\\":[\\\"PAL26-01\\\"],\\\"ativo\\\":false,\\\"t\\\":\\\"2026-12-05T17:43:09.918Z\\\"}}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-09T19:17:15.244+00:00\",\"extra\":{\"zona\":\"omiss\u00e3o global\",\"pct\":100,\"mult\":3.4,\"hist\":[{\"t\":\"2026-12-09T16:57:05.868Z\",\"tipo\":\"v2\",\"texto\":\"v2: reposta a vers\u00e3o anterior\"},{\"t\":\"2026-12-09T16:51:17.012Z\",\"tipo\":\"v2\",\"texto\":\"v2: regimes.almoco_jantar.R.PAL26-01, regimes.almoco_jantar.R.PAL26-02, regimes.almoco_jantar.R.PAL26-03, regimes.almoco_jantar.R.PAL26-04, regimes.almoco_jantar.R.PAL26-05\u2026 gravado\"},{\"t\":\"2026-12-05T17:43:10.455Z\",\"tipo\":\"firmware\",\"texto\":\"OTA 1.5.1-wfc ATIVADO para 01\"},{\"t\":\"2026-12-05T17:36:11.241Z\",\"tipo\":\"firmware\",\"texto\":\"OTA 1.5.1-wfc guardado (n\u00e3o ativado)\"},{\"t\":\"2026-12-05T17:36:08.983Z\",\"tipo\":\"firmware\",\"texto\":\"pacote de instala\u00e7\u00e3o atualizado (1491439 bytes)\"},{\"t\":\"2026-12-05T16:21:07.654Z\",\"tipo\":\"firmware\",\"texto\":\"OTA 1.5-wfc guardado (n\u00e3o ativado)\"},{\"t\":\"2026-12-05T16:21:04.575Z\",\"tipo\":\"firmware\",\"texto\":\"pacote de instala\u00e7\u00e3o atualizado (1491556 bytes)\"},{\"t\":\"2026-12-05T16:11:18.277Z\",\"tipo\":\"v2\",\"texto\":\"v2: reposta a vers\u00e3o anterior\"},{\"t\":\"2026-12-05T16:11:15.674Z\",\"tipo\":\"v2\",\"texto\":\"v2: cap_pct, regimes.light.B.0, regimes.light.B.1, regimes.light.B.2, regimes.light.B.3\u2026 gravado\"},{\"t\":\"2026-12-05T15:49:51.397Z\",\"tipo\":\"estado\",\"texto\":\"05 reativado pelo administrador\"},{\"t\":\"2026-12-05T15:48:43.890Z\",\"tipo\":\"estado\",\"texto\":\"05 desativado pelo administrador\"},{\"t\":\"2026-12-05T15:48:09.082Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-07\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:46:36.914Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-07\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:44:06.123Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-06\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:43:40.336Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-06\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:42:29.688Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-05\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:41:33.840Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-05\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:21:46.312Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-05\"],\"campos\":[\"thr_dbm\"]},{\"t\":\"2026-12-05T15:21:45.339Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-06\"],\"campos\":[\"thr_dbm\"]},{\"t\":\"2026-12-05T15:19:08.940Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-06\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:18:41.285Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-06\"],\"campos\":[\"sniff_s\"]},{\"t\":\"2026-12-05T15:01:41.618Z\",\"tipo\":\"firmware\",\"texto\":\"pacote de instala\u00e7\u00e3o atualizado (1442166 bytes)\"},{\"t\":\"2026-12-05T14:42:24.527Z\",\"tipo\":\"pesos\",\"texto\":\"pesos: 01 7 %, 02 4 %, 03 7 %, 04 5 %, 05 5 %, 06 36 %, 07 36 %\"},{\"t\":\"2026-12-05T14:40:03.742Z\",\"tipo\":\"meta\",\"texto\":\"metaheur\u00edsticas: cobertura\"},{\"t\":\"2026-12-05T13:01:03.647Z\",\"tipo\":\"pesos\",\"texto\":\"pesos: 01 0 %, 02 0 %, 03 0 %, 04 0 %, 05 0 %, 06 0 %, 07 100 %\"},{\"t\":\"2026-12-05T12:49:08.618Z\",\"tipo\":\"pesos\",\"texto\":\"pesos: 01 10 %, 02 6 %, 03 10 %, 04 7 %, 05 7 %, 06 9 %, 07 51 %\"},{\"t\":\"2026-12-05T12:44:42.713Z\",\"tipo\":\"meta\",\"texto\":\"metaheur\u00edsticas: antiqueda\"},{\"t\":\"2026-12-05T12:44:40.452Z\",\"tipo\":\"meta\",\"texto\":\"metaheur\u00edsticas: antiqueda\"},{\"t\":\"2026-12-05T12:44:36.746Z\",\"tipo\":\"calibracao\",\"escopo\":\"all\",\"chaves\":[\"*\"],\"campos\":[\"smart\"]},{\"t\":\"2026-12-05T12:44:32.725Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-02\"],\"campos\":[\"thr_dbm\",\"radius_m\"]},{\"t\":\"2026-12-05T12:44:29.669Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-02\"],\"campos\":[\"thr_dbm\",\"radius_m\"]},{\"t\":\"2026-12-05T12:44:28.098Z\",\"tipo\":\"pesos\",\"texto\":\"pesos: 01 7 %, 02 4 %, 03 7 %, 04 5 %, 05 5 %, 06 36 %, 07 36 %\"},{\"t\":\"2026-12-05T12:44:24.604Z\",\"tipo\":\"pesos\",\"texto\":\"pesos: 01 5 %, 02 3 %, 03 5 %, 04 4 %, 05 4 %, 06 50 %, 07 28 %\"},{\"t\":\"2026-12-05T12:44:04.472Z\",\"tipo\":\"meta\",\"texto\":\"metaheur\u00edsticas: antiqueda\"},{\"t\":\"2026-12-05T12:44:00.281Z\",\"tipo\":\"meta\",\"texto\":\"metaheur\u00edsticas: antiqueda\"},{\"t\":\"2026-12-05T12:43:56.399Z\",\"tipo\":\"calibracao\",\"escopo\":\"all\",\"chaves\":[\"*\"],\"campos\":[\"smart\"]},{\"t\":\"2026-12-05T12:43:52.781Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-02\"],\"campos\":[\"thr_dbm\",\"radius_m\"]},{\"t\":\"2026-12-05T12:43:49.063Z\",\"tipo\":\"calibracao\",\"escopo\":\"sensor\",\"chaves\":[\"PAL26-02\"],\"campos\":[\"thr_dbm\",\"radius_m\"]},{\"t\":\"2026-12-05T12:43:47.156Z\",\"tipo\":\"pesos\",\"texto\":\"pesos: 01 7 %, 02 4 %, 03 7 %, 04 5 %, 05 5 %, 06 36 %, 07 36 %\"},{\"t\":\"2026-12-05T12:43:42.237Z\",\"tipo\":\"pesos\",\"texto\":\"pesos: 01 5 %, 02 3 %, 03 5 %, 04 4 %, 05 4 %, 06 50 %, 07 28 %\"}],\"meta\":{\"cobertura\":{\"on\":true,\"cap\":1.6,\"raio_max_m\":250},\"dwell_min\":30,\"reentrada\":1.15,\"antiqueda\":{\"on\":true,\"s\":5},\"lim20\":{\"on\":true,\"pct\":20},\"lim60\":{\"on\":true,\"pct\":30},\"mediana_n\":5,\"aparada\":{\"on\":true,\"pct\":20},\"regimes\":{\"on\":true},\"alertas\":{\"lacunas\":true,\"congelado\":true,\"diverg\":true,\"rede\":true},\"ordem\":[\"cobertura\",\"permanencia\",\"regimes\",\"antiqueda\",\"oscilacao\",\"robusta\",\"alertas\",\"territorio\"],\"territorio\":{\"on\":true,\"expansao_max\":12,\"gama\":0.35},\"foco\":null,\"regime_forcado\":null,\"alertas_cfg\":{\"on\":true,\"silencio_min\":5,\"congelado_min\":10,\"reenvio_min\":360,\"min_entre_emails_min\":15,\"recuperacao\":false,\"destinatario\":\"c***@plantasmarthomes.com\"},\"metodo\":\"sa\"},\"smart\":{\"on\":true,\"auto_calendario\":false,\"ramp_min\":10,\"media_min\":5,\"regimes\":[{\"id\":\"calmo\",\"nome\":\"Calmo\",\"nome_en\":\"Light\",\"janelas\":[{\"de\":\"12:40\",\"ate\":\"14:15\"},{\"de\":\"18:40\",\"ate\":\"19:00\"}],\"de\":\"12:40\",\"ate\":\"19:00\",\"mult\":0.85,\"pesos\":{}},{\"id\":\"crescimento\",\"nome\":\"Crescimento\",\"nome_en\":\"Growth\",\"janelas\":[{\"de\":\"14:15\",\"ate\":\"15:00\"}],\"de\":\"14:15\",\"ate\":\"15:00\",\"mult\":0.75,\"pesos\":{}},{\"id\":\"pico\",\"nome\":\"Pico\",\"nome_en\":\"Peak\",\"janelas\":[{\"de\":\"10:00\",\"ate\":\"12:00\"},{\"de\":\"15:00\",\"ate\":\"18:00\"}],\"de\":\"10:00\",\"ate\":\"18:00\",\"mult\":0.6,\"pesos\":{}},{\"id\":\"pos\",\"nome\":\"P\u00f3s-espet\u00e1culo\",\"nome_en\":\"Post-concert\",\"janelas\":[{\"de\":\"12:00\",\"ate\":\"12:40\"},{\"de\":\"18:00\",\"ate\":\"18:40\"}],\"de\":\"12:00\",\"ate\":\"18:40\",\"mult\":0.7,\"pesos\":{}}]},\"alertas_log\":[{\"t\":\"2026-12-09T19:12:55.428Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-06\",\"tipo\":\"duplicado\",\"texto\":\"06 com duas placas a enviar o mesmo ID\"},{\"t\":\"2026-12-09T19:10:41.631Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-07\",\"tipo\":\"oscilacao\",\"texto\":\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 71 vs 7 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T19:05:27.138Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"rede\",\"texto\":\"05 com Wi-Fi fraco (-87 dBm)\"},{\"t\":\"2026-12-09T19:04:18.725Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-05\",\"tipo\":\"rede\",\"texto\":\"05 com Wi-Fi fraco (-83 dBm)\"},{\"t\":\"2026-12-09T19:03:41.709Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-06\",\"tipo\":\"duplicado\",\"texto\":\"06 com duas placas a enviar o mesmo ID\"},{\"t\":\"2026-12-09T19:03:15.715Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 23 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T19:02:54.701Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-06\",\"tipo\":\"oscilacao\",\"texto\":\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 78 vs 46 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T19:02:54.701Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 23 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T19:02:44.719Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-06\",\"tipo\":\"oscilacao\",\"texto\":\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 78 vs 46 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T19:02:21.719Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"rede\",\"texto\":\"05 com Wi-Fi fraco (-83 dBm)\"},{\"t\":\"2026-12-09T19:02:21.719Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"oscilacao\",\"texto\":\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 48 vs 27 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T19:02:11.577Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-05\",\"tipo\":\"silencio\",\"texto\":\"05 sem comunicar h\u00e1 57 min (limite 5 min)\"},{\"t\":\"2026-12-09T19:00:50.067Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 37 vs 21 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:59:59.740Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 37 vs 21 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:56:22.295Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"silencio\",\"texto\":\"05 sem comunicar h\u00e1 52 min (limite 5 min)\"},{\"t\":\"2026-12-09T18:56:22.295Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-03\",\"tipo\":\"silencio\",\"texto\":\"03 sem comunicar h\u00e1 57 min (limite 5 min)\"},{\"t\":\"2026-12-09T18:44:19.702Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-05\",\"tipo\":\"silencio\",\"texto\":\"05 sem comunicar h\u00e1 40 min (limite 5 min)\"},{\"t\":\"2026-12-09T18:39:48.661Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-03\",\"tipo\":\"silencio\",\"texto\":\"03 sem comunicar h\u00e1 40 min (limite 5 min)\"},{\"t\":\"2026-12-09T18:34:26.900Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-05\",\"tipo\":\"oscilacao\",\"texto\":\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 58 vs 38 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:34:26.900Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"silencio\",\"texto\":\"05 sem comunicar h\u00e1 30 min (limite 5 min)\"},{\"t\":\"2026-12-09T18:31:38.966Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-04\",\"tipo\":\"rede\",\"texto\":\"04 com Wi-Fi fraco (-86 dBm)\"},{\"t\":\"2026-12-09T18:30:36.075Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-04\",\"tipo\":\"rede\",\"texto\":\"04 com Wi-Fi fraco (-86 dBm)\"},{\"t\":\"2026-12-09T18:29:47.445Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-03\",\"tipo\":\"rede\",\"texto\":\"03 com Wi-Fi fraco (-88 dBm)\"},{\"t\":\"2026-12-09T18:29:47.445Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-03\",\"tipo\":\"silencio\",\"texto\":\"03 sem comunicar h\u00e1 30 min (limite 5 min)\"},{\"t\":\"2026-12-09T18:24:20.134Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-07\",\"tipo\":\"oscilacao\",\"texto\":\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 75 vs 37 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:21:53.573Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 68 vs 34 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:21:02.016Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-07\",\"tipo\":\"oscilacao\",\"texto\":\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 95 vs 33 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:21:02.016Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 68 vs 34 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:18:12.550Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-06\",\"tipo\":\"duplicado\",\"texto\":\"06 com duas placas a enviar o mesmo ID\"},{\"t\":\"2026-12-09T18:17:19.732Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-07\",\"tipo\":\"oscilacao\",\"texto\":\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 68 vs 27 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:14:56.755Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 241 vs 146 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:13:58.395Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 241 vs 146 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:13:39.106Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 26 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:12:40.621Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-07\",\"tipo\":\"oscilacao\",\"texto\":\"07 fora dos limites de oscila\u00e7\u00e3o (leitura 65 vs 27 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:12:40.621Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 26 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:12:23.578Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 204 vs 127 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:11:20.198Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 20 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:09:54.415Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 204 vs 120 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:09:54.415Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 41 vs 14 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:09:26.750Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 27 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:09:26.750Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 194 vs 112 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:08:23.695Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 51 vs 30 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:08:12.890Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-04\",\"tipo\":\"rede\",\"texto\":\"04 com Wi-Fi fraco (-87 dBm)\"},{\"t\":\"2026-12-09T18:06:52.557Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-04\",\"tipo\":\"rede\",\"texto\":\"04 com Wi-Fi fraco (-87 dBm)\"},{\"t\":\"2026-12-09T18:06:52.557Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 160 vs 102 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:05:01.583Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-06\",\"tipo\":\"duplicado\",\"texto\":\"06 com duas placas a enviar o mesmo ID\"},{\"t\":\"2026-12-09T18:04:34.078Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"oscilacao\",\"texto\":\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 58 vs 38 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:03:36.491Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 7 vs 26 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:03:06.168Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-06\",\"tipo\":\"oscilacao\",\"texto\":\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 112 vs 69 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:03:06.168Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 7 vs 26 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:02:40.680Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 173 vs 99 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:02:40.680Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-05\",\"tipo\":\"oscilacao\",\"texto\":\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 41 vs 85 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:02:40.680Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-06\",\"tipo\":\"oscilacao\",\"texto\":\"06 fora dos limites de oscila\u00e7\u00e3o (leitura 112 vs 69 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:01:22.497Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 28 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:01:22.497Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-04\",\"tipo\":\"oscilacao\",\"texto\":\"04 fora dos limites de oscila\u00e7\u00e3o (leitura 180 vs 97 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T18:00:52.302Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-02\",\"tipo\":\"oscilacao\",\"texto\":\"02 fora dos limites de oscila\u00e7\u00e3o (leitura 44 vs 28 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T17:59:20.805Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"oscilacao\",\"texto\":\"05 fora dos limites de oscila\u00e7\u00e3o (leitura 41 vs 85 ap\u00f3s os limites)\"},{\"t\":\"2026-12-09T17:59:07.709Z\",\"evento\":\"resolvido\",\"sensor\":\"PAL26-05\",\"tipo\":\"rede\",\"texto\":\"05 com Wi-Fi fraco (-87 dBm)\"},{\"t\":\"2026-12-09T17:58:14.596Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-06\",\"tipo\":\"duplicado\",\"texto\":\"06 com duas placas a enviar o mesmo ID\"},{\"t\":\"2026-12-09T17:58:14.596Z\",\"evento\":\"abriu\",\"sensor\":\"PAL26-05\",\"tipo\":\"rede\",\"texto\":\"05 com Wi-Fi fraco (-87 dBm)\"}],\"v2_sa\":{\"t\":\"2026-12-09T19:15:11.399Z\",\"proposta\":{\"t\":\"2026-12-09T19:15:11.399Z\",\"ganhos\":{\"PAL26-02\":1.104,\"PAL26-03\":0.7,\"PAL26-04\":1.4,\"PAL26-05\":1.323,\"PAL26-06\":0.7,\"PAL26-07\":0.998},\"atuais\":{\"PAL26-01\":1,\"PAL26-02\":1,\"PAL26-03\":1,\"PAL26-04\":1,\"PAL26-05\":1,\"PAL26-06\":1,\"PAL26-07\":1},\"J_antes\":0.0748,\"J_depois\":0.0394,\"melhoria_pct\":47,\"n_min\":180,\"limites\":[0.7,1.4],\"texto\":\"Ganhos que reduzem a oscila\u00e7\u00e3o do total em 47 % (180 minutos)\"},\"ultima\":{\"n\":180,\"J0\":0.0748,\"J1\":0.0394,\"melhoria_pct\":47}},\"v2_anterior\":{\"t\":\"2026-12-09T16:57:05.108Z\",\"v2\":{\"regimes\":{\"almoco_jantar\":{\"R\":{\"PAL26-01\":\"R6\",\"PAL26-02\":\"R6\",\"PAL26-03\":\"R6\",\"PAL26-04\":\"R7\",\"PAL26-05\":\"R6\",\"PAL26-06\":\"R6\",\"PAL26-07\":\"R6\"}},\"growth_tarde\":{\"R\":{\"PAL26-01\":\"R7\",\"PAL26-02\":\"R7\",\"PAL26-03\":\"R7\",\"PAL26-04\":\"R7\",\"PAL26-05\":\"R7\",\"PAL26-06\":\"R7\",\"PAL26-07\":\"R7\"}},\"pico_palco\":{\"R\":{\"PAL26-01\":\"R7\",\"PAL26-02\":\"R7\",\"PAL26-03\":\"R6\",\"PAL26-04\":\"R6\",\"PAL26-05\":\"R7\",\"PAL26-06\":\"R6\",\"PAL26-07\":\"R7\"}},\"pico_infantil\":{\"R\":{\"PAL26-01\":\"R7\",\"PAL26-02\":\"R7\",\"PAL26-03\":\"R7\",\"PAL26-04\":\"R6\",\"PAL26-05\":\"R7\",\"PAL26-06\":\"R7\",\"PAL26-07\":\"R6\"}},\"pos_espetaculo\":{\"R\":{\"PAL26-01\":\"R7\",\"PAL26-02\":\"R7\",\"PAL26-03\":\"R7\",\"PAL26-04\":\"R7\",\"PAL26-05\":\"R7\",\"PAL26-06\":\"R7\",\"PAL26-07\":\"R7\"}}},\"sensores\":{\"PAL26-01\":{\"x\":4.2,\"y\":40},\"PAL26-02\":{\"x\":4.3,\"y\":0.8},\"PAL26-03\":{\"x\":69,\"y\":39.9},\"PAL26-04\":{\"x\":109.3,\"y\":5.3},\"PAL26-05\":{\"x\":148,\"y\":17.9},\"PAL26-06\":{\"x\":117.4,\"y\":29.2},\"PAL26-07\":{\"x\":60.2,\"y\":13.7}}}},\"ota\":{\"ver\":\"1.5.1-wfc\",\"object\":\"node_1.5.1-wfc.bin\",\"size\":1255584,\"sha256\":\"af17b1395d58deb3ac6b595553b9dc39211d2f2c0d79bef9ab716a936a3b8cbd\",\"sig\":\"MEUCIQD+GYvn64+gb8LQ9IUNFLaDLPaMo1VxOH+i+h2lXejorQIgchLkMmFqMB7w7DVq2oxd+eqP3EUXpVyOI30GwjiWAEI=\",\"sensores\":[\"PAL26-01\"],\"ativo\":false,\"t\":\"2026-12-05T17:43:09.918Z\"}}},{\"scope\":\"group\",\"key\":\"arvore\",\"grupo\":\"arvore\",\"node_id\":null,\"thr_dbm\":null,\"window_s\":null,\"radius_m\":null,\"gain\":1,\"offset\":0,\"lat\":null,\"lon\":null,\"x_local_m\":null,\"y_local_m\":null,\"nota\":\"grupo\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-03T17:30:05.417732+00:00\",\"extra\":{\"zona\":\"grupo\"}},{\"scope\":\"group\",\"key\":\"bosque\",\"grupo\":\"bosque\",\"node_id\":null,\"thr_dbm\":null,\"window_s\":null,\"radius_m\":null,\"gain\":1,\"offset\":0,\"lat\":null,\"lon\":null,\"x_local_m\":null,\"y_local_m\":null,\"nota\":\"grupo\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-03T17:30:05.417732+00:00\",\"extra\":{\"zona\":\"grupo\"}},{\"scope\":\"group\",\"key\":\"mercado\",\"grupo\":\"mercado\",\"node_id\":null,\"thr_dbm\":-75,\"window_s\":null,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":null,\"lon\":null,\"x_local_m\":null,\"y_local_m\":null,\"nota\":\"grupo\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T09:59:56.888+00:00\",\"extra\":{\"zona\":\"grupo\"}},{\"scope\":\"group\",\"key\":\"presepio\",\"grupo\":\"presepio\",\"node_id\":null,\"thr_dbm\":null,\"window_s\":null,\"radius_m\":null,\"gain\":1,\"offset\":0,\"lat\":null,\"lon\":null,\"x_local_m\":null,\"y_local_m\":null,\"nota\":\"grupo\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-03T17:30:05.417732+00:00\",\"extra\":{\"zona\":\"grupo\"}},{\"scope\":\"group\",\"key\":\"rulotes\",\"grupo\":\"rulotes\",\"node_id\":null,\"thr_dbm\":null,\"window_s\":null,\"radius_m\":null,\"gain\":1,\"offset\":0,\"lat\":null,\"lon\":null,\"x_local_m\":null,\"y_local_m\":null,\"nota\":\"grupo\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-03T17:30:05.417732+00:00\",\"extra\":{\"zona\":\"grupo\"}},{\"scope\":\"group\",\"key\":\"teste\",\"grupo\":\"teste\",\"node_id\":null,\"thr_dbm\":null,\"window_s\":null,\"radius_m\":null,\"gain\":1,\"offset\":0,\"lat\":null,\"lon\":null,\"x_local_m\":null,\"y_local_m\":null,\"nota\":\"{\\\"zona\\\":\\\"grupo de testes (n\u00e3o entra no total)\\\",\\\"pct\\\":100,\\\"div\\\":1}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T10:17:34.045+00:00\",\"extra\":{\"zona\":\"grupo de testes (n\u00e3o entra no total)\",\"pct\":100,\"div\":1}},{\"scope\":\"sensor\",\"key\":\"PAL26-01\",\"grupo\":\"mercado\",\"node_id\":1,\"thr_dbm\":-75,\"window_s\":60,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":38.5709829,\"lon\":-8.9033431,\"x_local_m\":-49.1,\"y_local_m\":-22.65,\"nota\":\"{\\\"zona\\\":\\\"Mercado \u2014 ponta superior\\\",\\\"estado\\\":\\\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\\\",\\\"z_m\\\":2.5,\\\"div\\\":1,\\\"peso\\\":0.07}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T14:42:23.333+00:00\",\"extra\":{\"zona\":\"Mercado \u2014 ponta superior\",\"estado\":\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\",\"z_m\":2.5,\"div\":1,\"peso\":0.07}},{\"scope\":\"sensor\",\"key\":\"PAL26-02\",\"grupo\":\"mercado\",\"node_id\":2,\"thr_dbm\":-65,\"window_s\":60,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":38.5707353,\"lon\":-8.9030162,\"x_local_m\":-20.81,\"y_local_m\":-50.4,\"nota\":\"{\\\"zona\\\":\\\"Mercado \u2014 ponta inferior\\\",\\\"estado\\\":\\\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\\\",\\\"z_m\\\":2.5,\\\"peso\\\":0.04}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T14:42:23.333+00:00\",\"extra\":{\"zona\":\"Mercado \u2014 ponta inferior\",\"estado\":\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\",\"z_m\":2.5,\"peso\":0.04}},{\"scope\":\"sensor\",\"key\":\"PAL26-03\",\"grupo\":\"presepio\",\"node_id\":3,\"thr_dbm\":-75,\"window_s\":60,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":38.5714019,\"lon\":-8.9028234,\"x_local_m\":-3.42,\"y_local_m\":23.49,\"nota\":\"{\\\"zona\\\":\\\"Pres\u00e9pio \u2014 lado do p\u00fablico\\\",\\\"estado\\\":\\\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\\\",\\\"z_m\\\":2.5,\\\"peso\\\":0.07}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T14:42:23.333+00:00\",\"extra\":{\"zona\":\"Pres\u00e9pio \u2014 lado do p\u00fablico\",\"estado\":\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\",\"z_m\":2.5,\"peso\":0.07}},{\"scope\":\"sensor\",\"key\":\"PAL26-04\",\"grupo\":\"rulotes\",\"node_id\":4,\"thr_dbm\":-75,\"window_s\":60,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":38.571447,\"lon\":-8.9022146,\"x_local_m\":49.7,\"y_local_m\":28.03,\"nota\":\"{\\\"zona\\\":\\\"\u00c1rvores junto \u00e0s rulotes de comida\\\",\\\"estado\\\":\\\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\\\",\\\"z_m\\\":2.5,\\\"peso\\\":0.05}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T14:42:23.333+00:00\",\"extra\":{\"zona\":\"\u00c1rvores junto \u00e0s rulotes de comida\",\"estado\":\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\",\"z_m\":2.5,\"peso\":0.05}},{\"scope\":\"sensor\",\"key\":\"PAL26-05\",\"grupo\":\"arvore\",\"node_id\":5,\"thr_dbm\":-63,\"window_s\":60,\"radius_m\":4,\"gain\":1,\"offset\":0,\"lat\":38.5717781,\"lon\":-8.9020109,\"x_local_m\":67.75,\"y_local_m\":64.64,\"nota\":\"{\\\"zona\\\":\\\"Base da \u00c1rvore de Natal\\\",\\\"estado\\\":\\\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\\\",\\\"z_m\\\":2.5,\\\"peso\\\":0.05,\\\"sniff_s\\\":10}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T15:49:51.112+00:00\",\"extra\":{\"zona\":\"Base da \u00c1rvore de Natal\",\"estado\":\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\",\"z_m\":2.5,\"peso\":0.05,\"sniff_s\":10}},{\"scope\":\"sensor\",\"key\":\"PAL26-06\",\"grupo\":\"bosque\",\"node_id\":6,\"thr_dbm\":-65,\"window_s\":60,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":38.5716497,\"lon\":-8.9023483,\"x_local_m\":38.22,\"y_local_m\":50.65,\"nota\":\"{\\\"zona\\\":\\\"Dentro do Bosque\\\",\\\"estado\\\":\\\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\\\",\\\"z_m\\\":2.5,\\\"peso\\\":0.36,\\\"sniff_s\\\":10}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T15:44:05.732+00:00\",\"extra\":{\"zona\":\"Dentro do Bosque\",\"estado\":\"[CONFIRMAR] \u00b13 m; suporte, altura e alimenta\u00e7\u00e3o a confirmar no largo\",\"z_m\":2.5,\"peso\":0.36,\"sniff_s\":10}},{\"scope\":\"sensor\",\"key\":\"PAL26-07\",\"grupo\":\"teste\",\"node_id\":7,\"thr_dbm\":-65,\"window_s\":60,\"radius_m\":5,\"gain\":1,\"offset\":0,\"lat\":38.57118,\"lon\":-8.902677,\"x_local_m\":9.14,\"y_local_m\":-1.22,\"nota\":\"{\\\"zona\\\":\\\"Coreto e Tenda\\\",\\\"estado\\\":\\\"[CONFIRMAR] posi\u00e7\u00e3o real; no mapa fica junto ao palco s\u00f3 para visualiza\u00e7\u00e3o\\\",\\\"z_m\\\":1,\\\"mult\\\":1,\\\"div\\\":1,\\\"peso\\\":0.36,\\\"sniff_s\\\":10}\",\"max_step_pct_per_min\":5,\"ema_alpha\":0.3,\"updated_at\":\"2026-12-05T15:48:08.645+00:00\",\"extra\":{\"zona\":\"Coreto e Tenda\",\"estado\":\"[CONFIRMAR] posi\u00e7\u00e3o real; no mapa fica junto ao palco s\u00f3 para visualiza\u00e7\u00e3o\",\"z_m\":1,\"mult\":1,\"div\":1,\"peso\":0.36,\"sniff_s\":10}}],\"raio_db\":[[5,-65],[10,-75],[15,-82],[20,-86],[25,-90],[60,-93]],\"llm\":\"dados\",\"rows_total\":148626,\"rows_1h\":5915,\"people_total_motor\":122,\"modo\":\"admin\",\"etiqueta_real\":\"estimativA\",\"planos\":{\"minute\":\"2026-12-09T19:17:00.000Z\",\"plano\":\"A\",\"modo\":\"A5\",\"plano_publico\":\"A\",\"permitido\":\"A\",\"plano_efetivo\":\"A\",\"n_ativos\":5,\"ativos\":[\"Z02\",\"Z04\",\"Z05\",\"Z06\",\"Z07\"],\"aberto\":false,\"total\":118,\"zonas\":{\"Z01\":0,\"Z02\":8,\"Z03\":0,\"Z04\":56,\"Z05\":14,\"Z06\":14,\"Z07\":26},\"pct\":{\"Z01\":0,\"Z02\":7,\"Z03\":0,\"Z04\":47,\"Z05\":12,\"Z06\":12,\"Z07\":22},\"areas\":[{\"id\":\"mercado\",\"nome\":\"Zona Mercado (01 + 02)\",\"pessoas\":8},{\"id\":\"presepio\",\"nome\":\"Pres\u00e9pio / Pai Natal\",\"pessoas\":0},{\"id\":\"rulotes\",\"nome\":\"Rulotes\",\"pessoas\":56},{\"id\":\"arvore\",\"nome\":\"\u00c1rvore de Natal\",\"pessoas\":14},{\"id\":\"bosque\",\"nome\":\"Bosque\",\"pessoas\":14},{\"id\":\"palco\",\"nome\":\"Coreto / Palco / Tenda\",\"pessoas\":26}],\"tag\":\"estimativA\",\"detalhe\":{\"motor_total\":122,\"ultimo_A\":111,\"minutos_em_Z\":0,\"guarda\":\"rampa \u00b17/min\",\"calendario_total\":41,\"faixa\":\"19-21\",\"intervalos\":{\"Z01\":[2,5],\"Z02\":[2,5],\"Z03\":[3,7],\"Z04\":[2,6],\"Z05\":[2,5],\"Z06\":[1,4],\"Z07\":[4,9]},\"media_calendario\":{\"Z01\":5,\"Z02\":5,\"Z03\":7,\"Z04\":6,\"Z05\":5,\"Z06\":4,\"Z07\":9}},\"zr\":{\"Z01\":0,\"Z02\":7.74,\"Z03\":0,\"Z04\":56.1,\"Z05\":14.51,\"Z06\":13.54,\"Z07\":26.11},\"zp\":{\"Z01\":0,\"Z02\":7.74,\"Z03\":0,\"Z04\":56.1,\"Z05\":14.51,\"Z06\":13.54,\"Z07\":26.11},\"z_cond\":{\"ok\":true,\"permitido\":\"A\",\"minimo\":3,\"min_ativos_1h\":5,\"agora\":5,\"minutos_1h\":179,\"falhas\":[],\"regra\":\"A por predefini\u00e7\u00e3o; X s\u00f3 com falha (2 sensores ativos ou nenhum com leitura < 5 min); Z se motor sem total, < 2 sensores ou conten\u00e7\u00e3o no admin\"},\"reais\":{\"Z01\":{\"ativo\":false,\"p\":null,\"conta\":0,\"idade_s\":119329,\"ultimo\":\"2026-12-08T10:08:49.358+00:00\",\"estado_real\":\"SEM LEITURA REAL\"},\"Z02\":{\"ativo\":true,\"p\":0.7039032258064516,\"conta\":8,\"idade_s\":13,\"ultimo\":\"2026-12-09T19:17:25.755+00:00\",\"estado_real\":\"REAL\"},\"Z03\":{\"ativo\":false,\"p\":null,\"conta\":0,\"idade_s\":4679,\"ultimo\":\"2026-12-09T17:59:39.422+00:00\",\"estado_real\":\"SEM LEITURA REAL\"},\"Z04\":{\"ativo\":true,\"p\":37.88583437944034,\"conta\":58,\"idade_s\":7,\"ultimo\":\"2026-12-09T19:17:32.035+00:00\",\"estado_real\":\"REAL\"},\"Z05\":{\"ativo\":true,\"p\":6.9938770574837426,\"conta\":15,\"idade_s\":789,\"ultimo\":\"2026-12-09T19:04:29.886+00:00\",\"estado_real\":\"TOLER\u00c2NCIA\"},\"Z06\":{\"ativo\":true,\"p\":7.2736666666666725,\"conta\":14,\"idade_s\":42,\"ultimo\":\"2026-12-09T19:16:56.705+00:00\",\"estado_real\":\"REAL\"},\"Z07\":{\"ativo\":true,\"p\":10.416861888540769,\"conta\":27,\"idade_s\":291,\"ultimo\":\"2026-12-09T19:12:47.725+00:00\",\"estado_real\":\"TOLER\u00c2NCIA\"}},\"marca_publica\":true}}";

// ==== t556u: atualidade (<=60 s) por continuacao Z do ultimo snapshot bom + zonas sem leitura pela hierarquia B ====
const LIVE_ULT_T = { p: 0, a: 0 };
let LIVE_CACHE_T556 = null;
function BHier550(now) {
  const rg = v2Regime(V2_DEF, now, [], null);
  const B = (V2_DEF.regimes[rg.id] || V2_DEF.regimes.light).B;
  return Object.fromEntries(PL_ZONAS.map((z, i) => [z, Number(B[i]) || 0]));
}
function preencherZonas550(zonas, total, now) {
  const B = BHier550(now), sb = PL_ZONAS.reduce((a, z) => a + B[z], 0) || 1;
  const vazias = PL_ZONAS.filter(z => !((zonas[z] || 0) > 0));
  if (!vazias.length || !(total > 0)) return { zonas: { ...zonas }, mudou: false };
  const sm = PL_ZONAS.reduce((a, z) => a + Math.max(0, zonas[z] || 0), 0);
  const raw = Object.fromEntries(PL_ZONAS.map(z => [z, 0.6 * B[z] / sb + 0.4 * (sm > 0 ? Math.max(0, zonas[z] || 0) / sm : 0)]));
  const sr = PL_ZONAS.reduce((a, z) => a + raw[z], 0) || 1;
  const alvo = Object.fromEntries(PL_ZONAS.map(z => [z, raw[z] / sr * total]));
  // cada zona vazia recebe pelo menos 1; o total publicado nao muda
  for (const z of vazias) if (alvo[z] < 1) alvo[z] = 1;
  const zi = plIntSoma(alvo, total);
  for (const z of vazias) if (!(zi[z] > 0)) { const d = PL_ZONAS.filter(x => !vazias.includes(x)).sort((a, b) => zi[b] - zi[a])[0]; if (d && zi[d] > 1) { zi[d]--; zi[z] = 1; } }
  return { zonas: zi, mudou: true };
}
function continuarZ550(base, now) {
  const t0 = Date.parse(base.at) || now;
  if (now - t0 <= 60e3) return { total: base.total, zonas: base.zonas, plano: base.plano, continuado: false };
  let prev = [{ minute: new Date(Math.floor(t0 / 60000) * 60000).toISOString(), plano: base.plano || 'A', total: base.total, zonas: base.zonas, n_ativos: base.n_ativos ?? 5 }];
  let r = null;
  for (let t = Math.floor(t0 / 60000) * 60000 + 60000; t <= now && prev.length < 2000; t += 60000) {
    r = planoPasso(t, {}, prev, { permitido: 'Z', motor: { ok: false, I: null } });
    prev.push({ minute: r.minute, plano: r.plano, total: r.total, zonas: r.zonas, n_ativos: r.n_ativos });
  }
  if (!r) return { total: base.total, zonas: base.zonas, plano: base.plano, continuado: false };
  return { total: r.total, zonas: r.zonas, plano: 'Z', continuado: true };
}
function baseDe550(o, adm) {
  if (!adm) return { at: o.at, total: o.people_total_est, plano: o.plano, zonas: Object.fromEntries((o.zonas || []).map(z => [z.id, z.pessoas])) };
  const pl = o.planos && !o.planos.erro ? o.planos : null;
  const zonas = pl && pl.zonas ? pl.zonas : Object.fromEntries((o.sensors || []).map(s => ['Z' + s.sensor_id.slice(-2), s.pessoas || 0]));
  return { at: o.at, total: o.people_total_est, plano: pl ? pl.plano : 'A', zonas };
}
function aplicarZonas550(o, adm, zonas, total, plano, atIso, continuado) {
  const out = JSON.parse(JSON.stringify(o));
  out.api = VERSAO;
  const m = Math.max(2, Math.round(total * 0.06));
  out.at = atIso;
  out.people_total_est = total;
  if (!adm) {
    out.people_total_min = Math.max(0, total - m); out.people_total_max = total + m; out.people_faixa = 'entre ' + Math.max(0, total - m) + ' e ' + (total + m);
    if (Array.isArray(out.zonas)) out.zonas = out.zonas.map(z => ({ ...z, pessoas: zonas[z.id] || 0 }));
    if (Array.isArray(out.sensors)) out.sensors = out.sensors.map(s => { const v = zonas['Z' + s.sensor_id.slice(-2)] || 0; return { ...s, pessoas: v, contributo: v }; });
    if (plano === 'Z') { out.plano = 'Z'; if (out.etiqueta) out.etiqueta = 'estimativaZ'; }
  } else {
    out.people_total_min = Math.max(0, total - m); out.people_total_max = total + m; out.people_faixa = 'entre ' + Math.max(0, total - m) + ' e ' + (total + m);   // t556u: faixa do admin coerente com o total publicado
    if (Array.isArray(out.sensors)) out.sensors = out.sensors.map(s => { const v = zonas['Z' + s.sensor_id.slice(-2)] || 0; return { ...s, pessoas: v, contributo: v }; });
    if (out.planos && !out.planos.erro) { out.planos = { ...out.planos, zonas: { ...zonas }, total, ...(plano === 'Z' ? { plano: 'Z', plano_efetivo: 'Z', tag: 'estimativaZ' } : {}) }; }
    if (plano === 'Z') out.etiqueta_real = 'estimativaZ';
  }
  if (Array.isArray(out.areas)) out.areas = out.areas.map(a => { const def = PL_AREAS.find(x => x.id === a.id); return def ? { ...a, pessoas: def.z.reduce((s, z) => s + (zonas[z] || 0), 0) } : a; });
  return out;
}
// v5: o snapshot fixo de 09/12 é só ESQUELETO de campos; nunca dá números nem textos de cobertura
function esqueleto550(adm) { const o = JSON.parse(adm ? SNAP_ADM_550 : SNAP_PUB_550); for (const k of ['cobertura_linhas', 'territorio', 'pesos_efetivos', 'pesos_efetivos_pct', 'cobertura_m2']) delete o[k]; return o; }
function respostaAtual550(cached, adm) {
  const snap = cached && cached.p ? cached.p : esqueleto550(adm);
  const base = baseDe550(snap, adm), now = Date.now();
  const c = continuarZ550(base, now);
  const f = preencherZonas550(c.zonas, c.total, now);
  return aplicarZonas550(snap, adm, f.zonas, c.total, c.continuado ? 'Z' : c.plano, new Date(now).toISOString(), c.continuado);
}

function zonasSemVazias550(o, adm) {
  if (o && typeof o === 'object') o = { ...o, api: VERSAO };
  const base = baseDe550(o, adm), now = Date.now();
  const f = preencherZonas550(base.zonas, base.total, now);
  if (!f.mudou) return o;
  return aplicarZonas550(o, adm, f.zonas, base.total, base.plano, o.at, false);
}


// ==== t590u: /live leve - ultima leitura por sensor (cache do edge alimentada pelo ingest + leitura leve ao DB) ====
const ULT_URL_590 = 'https://palmela-ult-cache.local/ult';
let ULT_MEM_590 = {};
async function pgQ590(text, params, ms) {
  const DBURL = Deno.env.get('SUPABASE_DB_URL'); if (!DBURL) throw new Error('sem db url');
  if (!globalThis.__pgL) { const m = await import('npm:postgres@3.4.4'); globalThis.__pgL = m.default(DBURL, { max: 1, prepare: false, connect_timeout: 20, idle_timeout: 30, max_lifetime: 120, onnotice: () => {} }); }
  try { return await Promise.race([globalThis.__pgL.unsafe(text, params || []), new Promise((_, rej) => setTimeout(() => rej(new Error('pg-timeout')), ms))]); }
  catch (e) { try { const c = globalThis.__pgL; globalThis.__pgL = null; if (c) c.end({ timeout: 1 }).catch(() => null); } catch { /* nada */ } throw e; }
}
const pgLinhas590 = rows => Array.from(rows || []).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])));
const ULT_BUF_590 = {};
function bufAdd590(id, x) {
  const a = ULT_BUF_590[id] || (ULT_BUF_590[id] = []), t = Date.parse(x.ts);
  if (!Number.isFinite(t) || a.some(e => Date.parse(e.ts) === t)) return;
  a.push({ ts: x.ts, dev: x.dev, thr: x.thr == null ? null : x.thr }); a.sort((p, q) => Date.parse(p.ts) - Date.parse(q.ts)); while (a.length > 40) a.shift();
}
function ultMerge590(dst, src) {
  for (const id of Object.keys(src || {})) { const a = dst[id], b = src[id]; if (!b) continue; if (!a || Date.parse(b.ts) >= Date.parse(a.ts)) { dst[id] = b; if (dst === ULT_MEM_590) bufAdd590(id, b); } }
  return dst;
}
async function ultCacheLer590() {
  try { if (typeof caches === 'undefined') return {}; const c = await caches.open('palmela-ult-590'); const r = await c.match(ULT_URL_590); if (!r) return {}; return (await r.json()) || {}; } catch { return {}; }
}
async function ultCacheGravar590(novos) {
  try {
    if (typeof caches === 'undefined') return;
    const c = await caches.open('palmela-ult-590');
    const cur = await ultCacheLer590();
    const m = ultMerge590(ultMerge590({}, cur), novos);
    await c.put(ULT_URL_590, new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* nada */ }
}
function ultDeRecs590(recs) {
  const o = {};
  for (const r of recs || []) {
    if (r.raw && r.raw.test === true) continue;
    const dev = Math.max(Number(r.wifi) || 0, Number(r.ble) || 0);
    const x = { ts: r.ts, dev, thr: r.thr_dbm == null ? null : Number(r.thr_dbm) };
    if (!o[r.sensor_id] || Date.parse(x.ts) >= Date.parse(o[r.sensor_id].ts)) o[r.sensor_id] = x;
  }
  return o;
}
async function ultDb590() {
  const ids = ['PAL26-01', 'PAL26-02', 'PAL26-03', 'PAL26-04', 'PAL26-05', 'PAL26-06', 'PAL26-07'];
  const o = {};
  try {
    const q = ids.map(id => "(select sensor_id, ts, wifi, ble, thr_dbm from public.festival_sensor_readings where sensor_id = '" + id + "' and raw->>'test' is null order by ts desc limit 12)").join(' union all ');
    const rows = pgLinhas590(await pgQ590(q, [], 12000));
    for (const r of rows) {
      const x = { ts: r.ts, dev: Math.max(Number(r.wifi) || 0, Number(r.ble) || 0), thr: r.thr_dbm == null ? null : Number(r.thr_dbm) };
      if (!o[r.sensor_id] || Date.parse(x.ts) > Date.parse(o[r.sensor_id].ts)) { if (o[r.sensor_id]) bufAdd590(r.sensor_id, o[r.sensor_id]); o[r.sensor_id] = x; } else bufAdd590(r.sensor_id, x);
    }
  } catch { /* nada */ }
  return o;
}
async function ultNovo590() {   // fonte secundaria de leituras REAIS: /live do projeto all-sensors-palmela (alimentado pelo encaminhador)
  const o = {};
  try {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 2500);
    const r = await fetch(NOVO_URL + '/functions/v1/ingest/live', { signal: ac.signal }); clearTimeout(tm);
    const j = await r.json();
    for (const q of (j && j.sensores) || []) if (q && q.ts && q.valor != null && /^PAL26-0[1-7]$/.test(String(q.sensor_id))) o[q.sensor_id] = { ts: q.ts, dev: Math.max(0, Number(q.valor) || 0), thr: null };
  } catch { /* nada */ }
  return o;
}
let ULT_DB_T_590 = 0, ULT_DB_P_590 = null;
function ultDbCached590() {
  if (ULT_DB_P_590 && Date.now() - ULT_DB_T_590 < 45e3) return ULT_DB_P_590;
  ULT_DB_T_590 = Date.now();
  ULT_DB_P_590 = new Promise(resolve => {
    let feitos = 0, ok = false;
    const fim = o => { feitos++; if (o && Object.keys(o).length) { ultMerge590(ULT_MEM_590, o); bg(ultCacheGravar590(o)); if (!ok) { ok = true; resolve(ULT_MEM_590); } } if (feitos >= 2 && !ok) resolve({}); };
    ultDb590().then(fim, () => fim(null));
    ultNovo590().then(fim, () => fim(null));
  });
  return ULT_DB_P_590;
}
// t600u: configuracao + calendario + historico por minuto (ultimos 26 min) - ligacao propria (a antiga partilhava a fila e o reinicio da leitura das leituras), cache da instancia + Cache API, TTL 90 s
const CFGB_URL_590 = 'https://palmela-cfg-590.local/b';
// instantaneo da configuracao e do calendario (09/12/2026 22:50, sem dados sensiveis): so serve ate a leitura da base chegar (cfg_origem = 'snapshot')
const CFG_SNAP_590 = {"t": "2026-12-09T22:48:28.663Z", "cfg": [{"key": "*", "lat": null, "lon": null, "gain": 1, "nota": "{}", "grupo": null, "scope": "all", "offset": 0, "node_id": null, "thr_dbm": -75, "radius_m": 5, "window_s": 60, "ema_alpha": 0.3, "x_local_m": null, "y_local_m": null, "updated_at": "2026-12-09T19:27:31.611+00:00", "max_step_pct_per_min": 5}, {"key": "arvore", "lat": null, "lon": null, "gain": 1, "nota": "grupo", "grupo": "arvore", "scope": "group", "offset": 0, "node_id": null, "thr_dbm": null, "radius_m": null, "window_s": null, "ema_alpha": 0.3, "x_local_m": null, "y_local_m": null, "updated_at": "2026-12-03T17:30:05.417732+00:00", "max_step_pct_per_min": 5}, {"key": "bosque", "lat": null, "lon": null, "gain": 1, "nota": "grupo", "grupo": "bosque", "scope": "group", "offset": 0, "node_id": null, "thr_dbm": null, "radius_m": null, "window_s": null, "ema_alpha": 0.3, "x_local_m": null, "y_local_m": null, "updated_at": "2026-12-03T17:30:05.417732+00:00", "max_step_pct_per_min": 5}, {"key": "mercado", "lat": null, "lon": null, "gain": 1, "nota": "grupo", "grupo": "mercado", "scope": "group", "offset": 0, "node_id": null, "thr_dbm": -75, "radius_m": 5, "window_s": null, "ema_alpha": 0.3, "x_local_m": null, "y_local_m": null, "updated_at": "2026-12-05T09:59:56.888+00:00", "max_step_pct_per_min": 5}, {"key": "presepio", "lat": null, "lon": null, "gain": 1, "nota": "grupo", "grupo": "presepio", "scope": "group", "offset": 0, "node_id": null, "thr_dbm": null, "radius_m": null, "window_s": null, "ema_alpha": 0.3, "x_local_m": null, "y_local_m": null, "updated_at": "2026-12-03T17:30:05.417732+00:00", "max_step_pct_per_min": 5}, {"key": "rulotes", "lat": null, "lon": null, "gain": 1, "nota": "grupo", "grupo": "rulotes", "scope": "group", "offset": 0, "node_id": null, "thr_dbm": null, "radius_m": null, "window_s": null, "ema_alpha": 0.3, "x_local_m": null, "y_local_m": null, "updated_at": "2026-12-03T17:30:05.417732+00:00", "max_step_pct_per_min": 5}, {"key": "teste", "lat": null, "lon": null, "gain": 1, "nota": "{\"zona\":\"grupo de testes (não entra no total)\",\"pct\":100,\"div\":1}", "grupo": "teste", "scope": "group", "offset": 0, "node_id": null, "thr_dbm": null, "radius_m": null, "window_s": null, "ema_alpha": 0.3, "x_local_m": null, "y_local_m": null, "updated_at": "2026-12-05T10:17:34.045+00:00", "max_step_pct_per_min": 5}, {"key": "PAL26-01", "lat": 38.5709829, "lon": -8.9033431, "gain": 1, "nota": "{\"zona\":\"Mercado — ponta superior\",\"estado\":\"[CONFIRMAR] ±3 m; suporte, altura e alimentação a confirmar no largo\",\"z_m\":2.5,\"div\":1,\"peso\":0.07}", "grupo": "mercado", "scope": "sensor", "offset": 0, "node_id": 1, "thr_dbm": -75, "radius_m": 5, "window_s": 60, "ema_alpha": 0.3, "x_local_m": -49.1, "y_local_m": -22.65, "updated_at": "2026-12-05T14:42:23.333+00:00", "max_step_pct_per_min": 5}, {"key": "PAL26-02", "lat": 38.5707353, "lon": -8.9030162, "gain": 1, "nota": "{\"zona\":\"Mercado — ponta inferior\",\"estado\":\"[CONFIRMAR] ±3 m; suporte, altura e alimentação a confirmar no largo\",\"z_m\":2.5,\"peso\":0.04}", "grupo": "mercado", "scope": "sensor", "offset": 0, "node_id": 2, "thr_dbm": -65, "radius_m": 5, "window_s": 60, "ema_alpha": 0.3, "x_local_m": -20.81, "y_local_m": -50.4, "updated_at": "2026-12-05T14:42:23.333+00:00", "max_step_pct_per_min": 5}, {"key": "PAL26-03", "lat": 38.5714019, "lon": -8.9028234, "gain": 1, "nota": "{\"zona\":\"Presépio — lado do público\",\"estado\":\"[CONFIRMAR] ±3 m; suporte, altura e alimentação a confirmar no largo\",\"z_m\":2.5,\"peso\":0.07}", "grupo": "presepio", "scope": "sensor", "offset": 0, "node_id": 3, "thr_dbm": -75, "radius_m": 5, "window_s": 60, "ema_alpha": 0.3, "x_local_m": -3.42, "y_local_m": 23.49, "updated_at": "2026-12-05T14:42:23.333+00:00", "max_step_pct_per_min": 5}, {"key": "PAL26-04", "lat": 38.571447, "lon": -8.9022146, "gain": 1, "nota": "{\"zona\":\"Árvores junto às rulotes de comida\",\"estado\":\"[CONFIRMAR] ±3 m; suporte, altura e alimentação a confirmar no largo\",\"z_m\":2.5,\"peso\":0.05}", "grupo": "rulotes", "scope": "sensor", "offset": 0, "node_id": 4, "thr_dbm": -75, "radius_m": 5, "window_s": 60, "ema_alpha": 0.3, "x_local_m": 49.7, "y_local_m": 28.03, "updated_at": "2026-12-05T14:42:23.333+00:00", "max_step_pct_per_min": 5}, {"key": "PAL26-05", "lat": 38.5717781, "lon": -8.9020109, "gain": 1, "nota": "{\"zona\":\"Base da Árvore de Natal\",\"estado\":\"[CONFIRMAR] ±3 m; suporte, altura e alimentação a confirmar no largo\",\"z_m\":2.5,\"peso\":0.05,\"sniff_s\":10}", "grupo": "arvore", "scope": "sensor", "offset": 0, "node_id": 5, "thr_dbm": -63, "radius_m": 4, "window_s": 60, "ema_alpha": 0.3, "x_local_m": 67.75, "y_local_m": 64.64, "updated_at": "2026-12-05T15:49:51.112+00:00", "max_step_pct_per_min": 5}, {"key": "PAL26-06", "lat": 38.5716497, "lon": -8.9023483, "gain": 1, "nota": "{\"zona\":\"Dentro do Bosque\",\"estado\":\"[CONFIRMAR] ±3 m; suporte, altura e alimentação a confirmar no largo\",\"z_m\":2.5,\"peso\":0.36,\"sniff_s\":10}", "grupo": "bosque", "scope": "sensor", "offset": 0, "node_id": 6, "thr_dbm": -65, "radius_m": 5, "window_s": 60, "ema_alpha": 0.3, "x_local_m": 38.22, "y_local_m": 50.65, "updated_at": "2026-12-05T15:44:05.732+00:00", "max_step_pct_per_min": 5}, {"key": "PAL26-07", "lat": 38.57118, "lon": -8.902677, "gain": 1, "nota": "{\"zona\":\"Coreto e Tenda\",\"estado\":\"[CONFIRMAR] posição real; no mapa fica junto ao palco só para visualização\",\"z_m\":1,\"mult\":1,\"div\":1,\"peso\":0.36,\"sniff_s\":10}", "grupo": "teste", "scope": "sensor", "offset": 0, "node_id": 7, "thr_dbm": -65, "radius_m": 5, "window_s": 60, "ema_alpha": 0.3, "x_local_m": 9.14, "y_local_m": -1.22, "updated_at": "2026-12-05T15:48:08.645+00:00", "max_step_pct_per_min": 5}], "cal": [{"id": 3, "fim": "2026-12-05T19:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt) — dias listados no programa; restantes [CONFIRMAR]", "local": "Casa do Pai Natal", "estado": "verificado", "inicio": "2026-12-05T10:00:00+00:00", "titulo": "Casa do Pai Natal — animação (centros sociais)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 2, "fim": "2026-12-05T11:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-05T10:00:00+00:00", "titulo": "Inauguração com Fanfarra Diga Doo´s (arruada desde o Mercado Municipal)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 1, "fim": "2026-12-05T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-05T10:00:00+00:00", "titulo": "Recinto aberto (fim de semana/feriado)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 4, "fim": "2026-12-23T19:00:00+00:00", "tipo": "programa", "fonte": "—", "local": "Comboio (partida/chegada)", "estado": "confirmar", "inicio": "2026-12-05T10:00:00+00:00", "titulo": "Comboio de Natal — horários de partida/chegada", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 73, "fim": "2026-12-05T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-05T10:00:00+00:00", "titulo": "Sáb. 5 dez. (10h–19h): Inauguração fanfarra 10h, Caju e Bambu 11h, Mágico Zéfiro 15h, oficina cozinha na tenda 16h, quarteto Loureiros 17h (ref. ~319).", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 5, "fim": "2026-12-05T12:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-05T11:00:00+00:00", "titulo": "Caju e Bambu (música e teatro)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 6, "fim": "2026-12-05T16:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-05T15:00:00+00:00", "titulo": "Mágico Zéfiro", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 7, "fim": "2026-12-05T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Tenda do recinto", "estado": "verificado", "inicio": "2026-12-05T16:00:00+00:00", "titulo": "Oficina Gastronómica «Cozinha de Natal» (tenda)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 8, "fim": "2026-12-05T18:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-05T17:00:00+00:00", "titulo": "Quarteto de Cordas SFP «Loureiros»", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 82, "fim": "2026-12-06T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-06T10:00:00+00:00", "titulo": "Dom. 6 dez. (10h–19h): Vagas 10h30–12h00 (Bardoada e Circo Dallas) e 14h00–17h00 (atuações 14h, 15h, 16h); tarde pode aproximar-se de ~319, pico possivelmente mais cedo.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 9, "fim": "2026-12-06T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-06T10:00:00+00:00", "titulo": "Recinto aberto (fim de semana/feriado)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 10, "fim": "2026-12-06T19:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt) — dias listados no programa; restantes [CONFIRMAR]", "local": "Casa do Pai Natal", "estado": "verificado", "inicio": "2026-12-06T10:00:00+00:00", "titulo": "Casa do Pai Natal — animação (centros sociais)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 11, "fim": "2026-12-06T11:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-06T10:30:00+00:00", "titulo": "Bardoada — Grupo do Sarrafo", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 12, "fim": "2026-12-06T12:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-06T11:00:00+00:00", "titulo": "Circo Dallas", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 13, "fim": "2026-12-06T15:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-06T14:00:00+00:00", "titulo": "Grupo Coral Ausentes do Alentejo", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 14, "fim": "2026-12-06T16:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-06T15:00:00+00:00", "titulo": "Sociedade Filarmónica Humanitária", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 15, "fim": "2026-12-06T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-06T16:00:00+00:00", "titulo": "Saxofones Conservatório Regional de Palmela", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 71, "fim": "2026-12-07T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-07T13:00:00+00:00", "titulo": "Seg. 7 dez. (13h–19h): Dia útil / véspera de feriado; menos gente em simultâneo que ~319, com movimento 13h–15h e subida 16h30–18h30.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 16, "fim": "2026-12-07T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-07T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 17, "fim": "2026-12-08T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-08T10:00:00+00:00", "titulo": "Recinto aberto (fim de semana/feriado)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 70, "fim": "2026-12-08T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-08T10:00:00+00:00", "titulo": "Ter. 8 dez., feriado (10h–19h): Concentração curta 10h30 (fanfarra) e tarde 15h00–17h00 (atuações 15h, 15h30, 16h30) candidata a nível semelhante a hoje.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 18, "fim": "2026-12-08T19:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt) — dias listados no programa; restantes [CONFIRMAR]", "local": "Casa do Pai Natal", "estado": "verificado", "inicio": "2026-12-08T10:00:00+00:00", "titulo": "Casa do Pai Natal — animação (centros sociais)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 19, "fim": "2026-12-08T11:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-08T10:30:00+00:00", "titulo": "Fanfarra Agarrat’ÓBrass", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 20, "fim": "2026-12-08T16:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-08T15:00:00+00:00", "titulo": "Cante Novo", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 21, "fim": "2026-12-08T16:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-08T15:30:00+00:00", "titulo": "Maganas", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 22, "fim": "2026-12-08T17:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-08T16:30:00+00:00", "titulo": "Quarteto Metais Conservatório Regional", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 23, "fim": "2026-12-09T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-09T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 62, "fim": "2026-12-09T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-09T13:00:00+00:00", "titulo": "Qua. 9 dez. (13h–19h): Dia útil; abaixo de ~319 em simultâneo, com subidas 13h–15h e 16h30–18h30.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 67, "fim": "2026-12-10T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-10T13:00:00+00:00", "titulo": "Qui. 10 dez. (13h–19h): Dia útil; abaixo de ~319 em simultâneo, com subidas 13h–15h e 16h30–18h30.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 24, "fim": "2026-12-10T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-10T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 69, "fim": "2026-12-11T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-11T13:00:00+00:00", "titulo": "Sex. 11 dez. (13h–19h): Oficina 16h00 (15h30–17h30); subida sobretudo local na tenda/animação próxima, abaixo de ~319 no largo todo.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 25, "fim": "2026-12-11T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-11T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 26, "fim": "2026-12-11T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Tenda do recinto", "estado": "verificado", "inicio": "2026-12-11T16:00:00+00:00", "titulo": "Oficina de Natal «Pintura em tecido» (tenda)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 28, "fim": "2026-12-12T19:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt) — dias listados no programa; restantes [CONFIRMAR]", "local": "Casa do Pai Natal", "estado": "verificado", "inicio": "2026-12-12T10:00:00+00:00", "titulo": "Casa do Pai Natal — animação (centros sociais)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 61, "fim": "2026-12-12T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-12T10:00:00+00:00", "titulo": "Sáb. 12 dez. (10h–19h no Largo): Candidato forte a superar ~319; vagas 10h30–12h00 (fanfarra e Filipa Matos) e 15h00–17h30 (quarteto 15h e duas atividades 16h incluindo oficina na tenda; oficina Cine-Teatro 11h e concerto Castelo 21h30 noutros espaços).", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 27, "fim": "2026-12-12T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-12T10:00:00+00:00", "titulo": "Recinto aberto (fim de semana/feriado)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 29, "fim": "2026-12-12T11:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-12T10:30:00+00:00", "titulo": "Fanfarra Diga Diga Doo´s", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 78, "fim": "2026-12-12T12:00:00+00:00", "tipo": "fora", "fonte": "Gonçalo (t471u)", "local": "Cine-Teatro S. João", "estado": "verificado", "inicio": "2026-12-12T11:00:00+00:00", "titulo": "Oficina no Cine-Teatro (fora do Largo)", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 30, "fim": "2026-12-12T12:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-12T11:00:00+00:00", "titulo": "Filipa Matos (animação de rua)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 31, "fim": "2026-12-12T16:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-12T15:00:00+00:00", "titulo": "Quarteto Metais SFP «Loureiros»", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 32, "fim": "2026-12-12T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-12T16:00:00+00:00", "titulo": "Filipa Matos (animação de rua) + Oficina «Bolo Rei com Moscatel»", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 66, "fim": "2026-12-12T22:30:00+00:00", "tipo": "fora", "fonte": "Gonçalo (t471u)", "local": "Castelo de Palmela", "estado": "verificado", "inicio": "2026-12-12T21:30:00+00:00", "titulo": "Concerto no Castelo (fora do Largo)", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 33, "fim": "2026-12-13T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-13T10:00:00+00:00", "titulo": "Recinto aberto (fim de semana/feriado)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 34, "fim": "2026-12-13T19:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt) — dias listados no programa; restantes [CONFIRMAR]", "local": "Casa do Pai Natal", "estado": "verificado", "inicio": "2026-12-13T10:00:00+00:00", "titulo": "Casa do Pai Natal — animação (centros sociais)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 80, "fim": "2026-12-13T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-13T10:00:00+00:00", "titulo": "Dom. 13 dez. (10h–19h): Vagas 10h30–12h30 (magia e coro) e 15h30–17h00 (animação 16h a deslocar fluxos).", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 35, "fim": "2026-12-13T11:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-13T10:30:00+00:00", "titulo": "O Mágico das Crianças", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 36, "fim": "2026-12-13T12:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-13T11:30:00+00:00", "titulo": "Coro SFP «Os Loureiros»", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 37, "fim": "2026-12-13T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-13T16:00:00+00:00", "titulo": "Filipa Matos (animação de rua)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 38, "fim": "2026-12-14T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-14T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 65, "fim": "2026-12-14T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-14T13:00:00+00:00", "titulo": "Seg. 14 dez. (13h–19h): Dia útil; abaixo de ~319 em simultâneo, com movimento 13h–15h e 16h30–18h30.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 81, "fim": "2026-12-15T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-15T13:00:00+00:00", "titulo": "Ter. 15 dez. (13h–19h): Dia útil; abaixo de ~319 em simultâneo, com movimento 13h–15h e 16h30–18h30.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 39, "fim": "2026-12-15T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-15T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 40, "fim": "2026-12-16T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-16T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 77, "fim": "2026-12-16T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-16T13:00:00+00:00", "titulo": "Qua. 16 dez. (13h–19h): Oficina 16h00 (15h30–17h30); subida local sem atingir ~319 no largo inteiro.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 41, "fim": "2026-12-16T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Tenda do recinto", "estado": "verificado", "inicio": "2026-12-16T16:00:00+00:00", "titulo": "Oficina «Modelagem de Figuras de Natal» (tenda)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 42, "fim": "2026-12-17T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-17T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 72, "fim": "2026-12-17T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-17T13:00:00+00:00", "titulo": "Qui. 17 dez. (13h–19h): Mercado/atrações no Largo e oficina 19h no Centro Comunitário Monte Francisquinho (fora do Largo).", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 74, "fim": "2026-12-17T20:00:00+00:00", "tipo": "fora", "fonte": "Gonçalo (t471u)", "local": "Monte Francisquinho", "estado": "verificado", "inicio": "2026-12-17T19:00:00+00:00", "titulo": "Oficina no Centro Comunitário Monte Francisquinho (fora do Largo)", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 75, "fim": "2026-12-18T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-18T13:00:00+00:00", "titulo": "Sex. 18 dez. (13h–19h): Oficina 16h00 (15h30–17h30); subida local sem atingir ~319 no largo inteiro.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 43, "fim": "2026-12-18T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-18T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 44, "fim": "2026-12-18T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Tenda do recinto", "estado": "verificado", "inicio": "2026-12-18T16:00:00+00:00", "titulo": "Oficina «Decorações para Árvore de Natal» (tenda)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 85, "fim": "2026-12-19T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-19T10:00:00+00:00", "titulo": "Sáb. 19 dez. (10h–19h): Principal candidato ao maior pico do mercado (15h00–17h30), último sábado antes do Natal, com coro, quarteto, Círio e duas sessões de bolachas na tenda (16h e 17h), podendo ultrapassar ~319.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 45, "fim": "2026-12-19T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-19T10:00:00+00:00", "titulo": "Recinto aberto (fim de semana/feriado)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 46, "fim": "2026-12-19T19:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt) — dias listados no programa; restantes [CONFIRMAR]", "local": "Casa do Pai Natal", "estado": "verificado", "inicio": "2026-12-19T10:00:00+00:00", "titulo": "Casa do Pai Natal — animação (centros sociais)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 47, "fim": "2026-12-19T11:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-19T10:30:00+00:00", "titulo": "Violoncelos Conservatório Regional", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 48, "fim": "2026-12-19T16:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-19T15:00:00+00:00", "titulo": "Coro SF Humanitária", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 49, "fim": "2026-12-19T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-19T16:00:00+00:00", "titulo": "Quarteto Cordas SFP «Loureiros» + Oficina «Bolachas de Natal»", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 50, "fim": "2026-12-19T17:30:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-19T16:30:00+00:00", "titulo": "Círio dos Olhos de Água", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 64, "fim": "2026-12-19T18:00:00+00:00", "tipo": "programa", "fonte": "Gonçalo (t471u)", "local": "Tenda do recinto", "estado": "verificado", "inicio": "2026-12-19T17:00:00+00:00", "titulo": "Oficina «Bolachas de Natal» — 2.ª sessão (tenda)", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 52, "fim": "2026-12-20T19:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt) — dias listados no programa; restantes [CONFIRMAR]", "local": "Casa do Pai Natal", "estado": "verificado", "inicio": "2026-12-20T10:00:00+00:00", "titulo": "Casa do Pai Natal — animação (centros sociais)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 51, "fim": "2026-12-20T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-20T10:00:00+00:00", "titulo": "Recinto aberto (fim de semana/feriado)", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 83, "fim": "2026-12-20T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-20T10:00:00+00:00", "titulo": "Dom. 20 dez. (10h–19h): Pode igualar ou superar ~319 (15h00–17h30, programação 15h, 16h, 17h e oficina doçaria na tenda 16h).", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 53, "fim": "2026-12-20T12:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-20T11:00:00+00:00", "titulo": "Caju e Bambu", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 54, "fim": "2026-12-20T16:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-20T15:00:00+00:00", "titulo": "Clarinetes de Santiago", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 55, "fim": "2026-12-20T17:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Tenda do recinto", "estado": "verificado", "inicio": "2026-12-20T16:00:00+00:00", "titulo": "Oficina «Doces de Natal» (tenda)", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 56, "fim": "2026-12-20T18:00:00+00:00", "tipo": "programa", "fonte": "programa_vivaonatalpalmela.pdf (cm-palmela.pt)", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-20T17:00:00+00:00", "titulo": "Quarteto Metais SFP «Loureiros»", "alerta_min": 15, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 84, "fim": "2026-12-21T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-21T13:00:00+00:00", "titulo": "Seg. 21 dez. (13h–19h): Compras de última hora sobretudo 16h00–19h00, mais movimento que dia útil normal, mas tipicamente abaixo de ~319 em simultâneo se as visitas forem curtas.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 57, "fim": "2026-12-21T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-21T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 58, "fim": "2026-12-22T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-22T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 76, "fim": "2026-12-22T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-22T13:00:00+00:00", "titulo": "Ter. 22 dez. (13h–19h): Compras de última hora sobretudo 16h00–19h00, mais movimento que dia útil normal, mas tipicamente abaixo de ~319 em simultâneo se as visitas forem curtas.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 79, "fim": "2026-12-23T19:00:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-23T13:00:00+00:00", "titulo": "Qua. 23 dez. (13h–19h, fecho 19h): Compras de última hora sobretudo 16h00–19h00, mais movimento que dia útil normal, mas tipicamente abaixo de ~319 em simultâneo se as visitas forem curtas.", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 59, "fim": "2026-12-23T19:00:00+00:00", "tipo": "horario", "fonte": "cm-palmela.pt (agenda e notícia 23/11/2026) + email CM 27/10/2026", "local": "Largo de São João", "estado": "verificado", "inicio": "2026-12-23T13:00:00+00:00", "titulo": "Recinto aberto", "alerta_min": 0, "updated_at": "2026-12-05T10:19:11.822573+00:00"}, {"id": 63, "fim": "2027-01-06T22:30:00+00:00", "tipo": "expectativa", "fonte": "Gonçalo (t471u, 5/12/2026) — referência dele, não medição", "local": "Largo de São João", "estado": "verificado", "inicio": "2027-01-06T21:00:00+00:00", "titulo": "6 jan. 2027 às 21h00: Cantar das Janeiras (Paços do Concelho ao Largo de São João).", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}, {"id": 68, "fim": "2027-01-06T22:30:00+00:00", "tipo": "programa", "fonte": "Gonçalo (t471u)", "local": "Largo de São João", "estado": "verificado", "inicio": "2027-01-06T21:00:00+00:00", "titulo": "Cantar das Janeiras (Paços do Concelho → Largo de São João)", "alerta_min": 0, "updated_at": "2026-12-05T18:10:06.831268+00:00"}]};
const CFGB_590 = { t: 0, cfg: null, cal: null, hist: null, p: null, origem: null };
const BUNDLE_SQL_590 = "select jsonb_build_object('cfg', coalesce((select jsonb_agg(to_jsonb(c) order by c.scope, c.key) from public.festival_sensor_config c), '[]'::jsonb), 'cal', coalesce((select jsonb_agg(to_jsonb(k) order by k.inicio) from public.festival_calendario k), '[]'::jsonb), 'hist', coalesce((select jsonb_agg(jsonb_build_object('sensor_id', h.sensor_id, 'minute', h.minute, 'clean', h.clean, 'thr_dbm', h.thr_dbm, 'estado', h.estado) order by h.minute) from public.smart_clean_1m h where h.sensor_id in ('PAL26-01','PAL26-02','PAL26-03','PAL26-04','PAL26-05','PAL26-06','PAL26-07') and h.minute >= $1::timestamptz and h.minute <= $2::timestamptz), '[]'::jsonb)) as b";
const bundleLinhas590 = r => { const x = Array.from(r || [])[0]; let b = x && x.b; if (typeof b === 'string') b = JSON.parse(b); return b || null; };
async function pgQC590(text, params, ms) {
  const DBURL = Deno.env.get('SUPABASE_DB_URL'); if (!DBURL) throw new Error('sem db url');
  if (!globalThis.__pgC) { const m = await import('npm:postgres@3.4.4'); globalThis.__pgC = m.default(DBURL, { max: 1, prepare: false, connect_timeout: 20, idle_timeout: 30, max_lifetime: 120, onnotice: () => {} }); }
  try { return await Promise.race([globalThis.__pgC.unsafe(text, params || []), new Promise((_, rej) => setTimeout(() => rej(new Error('pg-timeout')), ms))]); }
  catch (e) { try { const c = globalThis.__pgC; globalThis.__pgC = null; if (c) c.end({ timeout: 1 }).catch(() => null); } catch { /* nada */ } throw e; }
}
async function cfgBundleLer590() {
  try { if (typeof caches === 'undefined') return null; const c = await caches.open('palmela-cfg-590'); const r = await c.match(CFGB_URL_590); if (!r) return null; return await r.json(); } catch { return null; }
}
async function cfgBundleGravar590() {
  try { if (typeof caches === 'undefined' || !CFGB_590.cfg) return; const c = await caches.open('palmela-cfg-590'); await c.put(CFGB_URL_590, new Response(JSON.stringify({ cfg: CFGB_590.cfg, cal: CFGB_590.cal, hist: CFGB_590.hist, t: Date.now() }), { headers: { 'Content-Type': 'application/json' } })); } catch { /* nada */ }
}
function cfgBundleRefresh590() {
  if (CFGB_590.p && Date.now() - CFGB_590.t < 90e3) return CFGB_590.p;
  CFGB_590.t = Date.now();
  CFGB_590.p = (async () => {
    const agora = Date.now(); let c = null, k = null, h = null;
    try { const b = bundleLinhas590(await pgQC590(BUNDLE_SQL_590, [new Date(agora - 26 * 60e3).toISOString(), new Date(agora).toISOString()], 20000)); if (b) { c = b.cfg; k = b.cal; h = b.hist; CFGB_590.err = null; } } catch (e) { CFGB_590.err = String(e && e.message || e).slice(0, 60); }
    if (c && c.length) { CFGB_590.cfg = c; CFGB_590.origem = 'db'; }
    if (k) CFGB_590.cal = k;
    if (h) CFGB_590.hist = h;
    if (c && c.length) bg(cfgBundleGravar590()); else CFGB_590.t = Date.now() - 60e3;   // falhou: volta a tentar passados ~30 s
    return CFGB_590;
  })();
  return CFGB_590.p;
}
async function cfgBundlePronto590() {
  try {
    if (!CFGB_590.cfg) { const c = await Promise.race([cfgBundleLer590(), new Promise(r => setTimeout(() => r(null), 250))]); if (c && c.cfg && c.cfg.length) { CFGB_590.cfg = c.cfg; CFGB_590.cal = c.cal || []; CFGB_590.hist = c.hist || null; CFGB_590.origem = 'cache'; } }
    const p = cfgBundleRefresh590();
    if (!CFGB_590.cfg && CFG_SNAP_590 && CFG_SNAP_590.cfg) { CFGB_590.cfg = CFG_SNAP_590.cfg; CFGB_590.cal = CFG_SNAP_590.cal || []; CFGB_590.origem = 'snapshot'; }
    if (CFGB_590.cfg) return CFGB_590;   // usa o que ha (a atualizacao corre em segundo plano)
    return await Promise.race([p, new Promise(r => setTimeout(() => r(CFGB_590), 2500))]);
  } catch { return CFGB_590; }
}
// t595u: alvo CALIBRADO = o mesmo pipeline do motor v2 (v2Cfg da configuracao guardada, regime do calendario, raios/limiar, ruido, ganho, pesos B com teto, k e rampa de regime), SEM travoes
function calibrado590(now, buf, cfgAll, cal, hist) {
  const { cfg, forcado } = v2Cfg(cfgAll || []);
  const reg = v2Regime(cfg, now, cal || [], forcado), rg = cfg.regimes[reg.id];
  const off = (cfgAll || []).filter(r => r.scope === 'sensor' && extra(r).ativo === false).map(r => r.key);
  const st = {};
  for (const id of V2_IDS) {
    const a = (buf[id] || []).filter(e => Date.parse(e.ts) <= now).sort((p, q) => Date.parse(q.ts) - Date.parse(p.ts));
    if (!a.length) continue;
    const last = a[0], lt = Date.parse(last.ts);
    const in180 = a.filter(e => now - Date.parse(e.ts) < 180e3);
    const same = in180.filter(e => (e.thr == null && last.thr == null) || e.thr === last.thr);
    const vals = same.filter(e => e.dev > 0).slice(0, 8).map(e => e.dev);
    const zeros = in180.filter(e => !(e.dev > 0)).length;
    const todosZero = in180.length >= 3 && zeros === in180.length;
    st[id] = { last_ts: last.ts, age_s: (now - lt) / 1000, thr: last.thr, vals, n180: todosZero ? 10 : in180.length, z180: todosZero ? 10 : zeros, enter_ts: null };
  }
  const o = v2Core(cfg, reg, now, st, (hist || []).filter(r => Date.parse(r.minute) >= now - 26 * 60e3 && Date.parse(r.minute) <= now).sort((p, q) => Date.parse(p.minute) - Date.parse(q.minute)), off);
  if (!o || !o.ok) return { ok: false, regime: reg.id, ativos: [] };
  const rampaReg = v2RampaReg(cfg, now, cal || [], forcado);
  const T = o.media * rg.k * rampaReg;
  const contrib = Object.fromEntries(o.ativos.map(id => [id, (o.w_uso[id] || 0) * (o.pess[id] || 0)])), sC = Object.values(contrib).reduce((x, y) => x + y, 0);
  const raw = {}; let sR = 0;
  for (const id of o.ativos) { const w = o.w_alvo[id] || 0, c = sC > 0 ? contrib[id] / sC : w; raw[id] = (1 - V2_ALFA_MEDIDA) * w + V2_ALFA_MEDIDA * c; sR += raw[id]; }
  const partilha = sR > 0 ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v / sR])) : o.w_alvo;
  return { ok: true, T, ativos: o.ativos, partilha, regime: reg.id, k: rg.k, rampaReg, media: o.media, clean: o.clean, w_uso: o.w_uso, pess: o.pess, cfg_lida: !!(cfgAll && cfgAll.length) };
}
const LEVE_EST_590 = { t: 0, plano: null, total: null };


// t618u: suavizacao a partir do ULTIMO TOTAL PUBLICADO persistido (cache do edge 'palmela-suave-618', sobrevive a reinicios da instancia).
// Sem nada persistido: usa o alvo atual diretamente (sem rampa a partir de 0). Sem ancora fixa.
const SUAVE_618 = { total: null, t: 0 };
const SUAVE_URL_618 = 'https://palmela-suave-cache.local/ultimo';
async function suaveLer618() {
  if (SUAVE_618.total != null) return { total: SUAVE_618.total, t: SUAVE_618.t, fonte: 'memoria' };
  try { if (typeof caches === 'undefined') return null; const c = await caches.open('palmela-suave-618'); const r = await Promise.race([c.match(SUAVE_URL_618), new Promise(res => setTimeout(() => res(null), 600))]); if (!r) return null; const j = await r.json(); if (j && Number.isFinite(j.total) && Number.isFinite(j.t)) { SUAVE_618.total = j.total; SUAVE_618.t = j.t; return { total: j.total, t: j.t, fonte: 'cache' }; } } catch { /* nada */ }
  return null;
}
async function suaveGravar618(total, t) {
  SUAVE_618.total = total; SUAVE_618.t = t;
  try { if (typeof caches === 'undefined') return; const c = await caches.open('palmela-suave-618'); await Promise.race([c.put(SUAVE_URL_618, new Response(JSON.stringify({ total, t }), { headers: { 'Content-Type': 'application/json' } })), new Promise(r => setTimeout(r, 400))]); } catch { /* nada */ }
}
function suaviza618(prev, alvo, now, plano) {
  if (!prev || !Number.isFinite(prev.total)) return alvo;   // nada persistido: alvo direto
  let v = prev.total;
  const pct = plano === 'A' ? 6 : plano === 'X' ? 4 : 3, mn = plano === 'A' ? 2 : 1;
  let rest = Math.max(0, (now - prev.t) / 60000);
  if (!(rest > 0) || !Number.isFinite(alvo)) return v;
  while (rest > 0) { const f = Math.min(1, rest), d = Math.max(mn, v * pct / 100) * f; v = alvo < v ? Math.max(alvo, v - d) : Math.min(alvo, v + d); rest -= f; if (v === alvo) break; }
  return v;
}
const DESCONG_615 = { total: 52, t: Date.parse('2026-12-10T00:31:00Z') };
function suaviza615(alvo, now, plano) {
  let v = DESCONG_615.total;
  const pct = plano === 'A' ? 6 : plano === 'X' ? 4 : 3, mn = plano === 'A' ? 2 : 1;
  let rest = Math.max(0, (now - DESCONG_615.t) / 60000);
  if (!(rest > 0) || !Number.isFinite(alvo)) return rest > 0 ? v : v;
  while (rest > 0) { const f = Math.min(1, rest), d = Math.max(mn, v * pct / 100) * f; v = alvo < v ? Math.max(alvo, v - d) : Math.min(alvo, v + d); rest -= f; if (v === alvo) break; }
  return v;
}
const HOLD_590 = { total: 52, t: Date.parse('2026-12-09T21:38:00Z'), validado: false };
const ANCORA_590 = { t: Date.parse('2026-12-09T21:24:30Z'), total: 77 };   // ultimo valor publicado em Z antes do caminho leve
// t646u: numero do minuto = funcao pura do historico real (ingest/brutos, projeto all-sensors-palmela). Minuto com 30 s de tolerancia de chegada.
const DET_C = { M: 0, r: null, p: null }, DET_DIA = new Map();
let DET_ULT = null;
// ultimo resultado das regras (minuto alinhado) com <= 5 min; nunca um numero fora da camada
function detUlt() { const x = DET_C.r || DET_ULT; return x && Date.now() - x.M <= 5 * 60e3 + 30e3 ? x : null; }
// aplica o resultado da camada a QUALQUER resposta com total/zonas (live, chat, relatorio, estado, ...): mesmo total, faixa e zonas em todo o lado
// ---------- auditoria 16/12 ----------
// Público: sem A/X/Z (etiqueta, plano, planos), sem camada_regras, sem dados técnicos; grupo de cada posto a partir da tabela fixa das 6 áreas (o 07 tinha "teste" na base).
const GRUPO_PUB = { 'PAL26-01': 'mercado', 'PAL26-02': 'mercado', 'PAL26-03': 'presepio', 'PAL26-04': 'rulotes', 'PAL26-05': 'arvore', 'PAL26-06': 'bosque', 'PAL26-07': 'palco' };
const PUB_FORA = ['etiqueta', 'camada_regras', 'plano', 'planos', 'det', 'calc', 'leve_dbg', 'cache_api', 'alertas', 'config', 'pesos_efetivos', 'pesos_efetivos_pct', 'formula_total', 'cobertura_grelha'];
async function livePublicaLimpa(resp) {
  try {
    const ct = resp.headers.get('content-type') || ''; if (!ct.includes('json')) return resp;
    const o = await resp.clone().json(); if (!o || typeof o !== 'object') return resp;
    for (const k of PUB_FORA) delete o[k];
    if (Array.isArray(o.sensors)) o.sensors = o.sensors.map(s => ({ sensor_id: s.sensor_id, node_id: s.node_id, zona: s.zona, grupo: GRUPO_PUB[s.sensor_id] || s.grupo, lat: s.lat, lon: s.lon, x_m: s.x_m, y_m: s.y_m, z_m: s.z_m, area_m2: s.area_m2, estado: s.sensor_id === 'PAL26-01' ? 'zona coberta pelos sensores vizinhos' : 'ligado', online: true, pessoas: s.pessoas, contributo: s.pessoas, v2: { estado: 'ativo', subtitulo: null } }));
    return new Response(JSON.stringify(o), { status: resp.status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch { return resp; }
}
// Admin: estado real dos postos sem leituras no motor — última receção registada na base (festival_sensor_readings), sinal do AP e arranques.
let ULT_REC = { t: 0, v: {} };
async function liveAdmEstado(resp) {
  try {
    const o = await resp.clone().json(); if (!o || !Array.isArray(o.sensors)) return resp;
    const mortos = o.sensors.filter(s => s.v2 && s.v2.estado === 'inativo').map(s => s.sensor_id);
    if (!mortos.length) return resp;
    if (Date.now() - ULT_REC.t > 600e3) {
      const v = {};
      await Promise.all(mortos.map(async id => { try { const r = await sb('festival_sensor_readings?select=ts,rssi_dbm,boots&sensor_id=eq.' + id + '&order=ts.desc&limit=1'); const x = Array.isArray(r) ? r[0] : null; if (x) v[id] = x; } catch { /* sem informação */ } }));
      ULT_REC = { t: Date.now(), v };
    }
    o.sensors = o.sensors.map(s => { const x = ULT_REC.v[s.sensor_id]; if (!x || !s.v2 || s.v2.estado !== 'inativo') return s;
      const q = 'sem pacotes desde ' + new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(x.ts)).replace(',', '') + ' (última receção) · AP ' + x.rssi_dbm + ' dBm · arranques ' + x.boots + ' · confirmar alimentação e Wi-Fi no local';
      return { ...s, estado_real: q, v2: { ...s.v2, subtitulo: (s.v2.subtitulo ? s.v2.subtitulo + ' · ' : '') + q } }; });
    return new Response(JSON.stringify(o), { status: resp.status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch { return resp; }
}
function detAplicar(o, DT) {
  if (!o || typeof o !== 'object' || !DT) return o;
  const T = DT.total, m = Math.max(2, Math.round(T * 0.06)), zonas = DT.zonas;
  o.people_total_est = T; o.people_total_min = Math.max(0, T - m); o.people_total_max = T + m; o.people_faixa = 'entre ' + Math.max(0, T - m) + ' e ' + (T + m);
  if (Array.isArray(o.zonas)) o.zonas = o.zonas.map(z => ({ ...z, pessoas: zonas[z.id] ?? 0 }));
  if (Array.isArray(o.areas)) o.areas = o.areas.map(a => { const def = PL_AREAS.find(x => x.id === a.id); return def ? { ...a, pessoas: def.z.reduce((s, z) => s + (zonas[z] || 0), 0) } : a; });
  if (o.planos && typeof o.planos === 'object' && !o.planos.erro) o.planos = { ...o.planos, total: T, zonas: { ...(o.planos.zonas || {}), ...zonas } };
  // t671u: admin — lista, mapa e estado com os MESMOS valores do motor no mesmo minuto (peso, ativo, pessoas do sensor, zona)
  if (o.publico !== true && Array.isArray(o.sensors) && Array.isArray(DT.sens)) {
    const pe = {};
    o.sensors = o.sensors.map(s => { const d = DT.sens.find(x => x.id === s.sensor_id); if (!d) return s; const zv = zonas['Z' + s.sensor_id.slice(-2)] ?? 0; pe[s.sensor_id] = Math.round(d.peso * 1000) / 10;
      const v2p = { ...(s.v2_passos || {}), dispositivos: d.dispositivos, ruido: d.ruido, zona_real: zv, conta: d.ativo ? d.direto : 0 };
      if (d.ativo) return { ...s, online: d.estado === 'ativo', estado: d.estado === 'ativo' ? 'ligado' : d.estado, estimativa: !!d.estimativa, peso: d.peso, pessoas: zv, contributo: d.direto, conta_det: d.direto, v2_passos: v2p, v2: { ...(s.v2 || {}), estado: d.estimativa ? 'estimativa' : 'ativo', subtitulo: d.estado === 'sem_leitura_recente' ? 'sem leitura recente' + (d.idade_s != null ? ' há ' + Math.round(d.idade_s / 60) + ' min' : '') + ' · conta pelo perfil horário do posto (estimativa)' : d.estado === 'espelho' ? 'sem leituras · espelho do ' + String(d.espelho_de).slice(-2) + ' (estimativa)' : null } };   // v5
      const min = d.idade_s == null ? null : Math.round(d.idade_s / 60), cob = (d.coberto_por || []).join(' e ');
      const sub = '0 % · ' + (d.manual && d.manual.inativo ? 'excluído manualmente' : min == null ? 'sem leituras' : 'sem leituras há ' + min + ' min') + ' · zona ' + zv + (cob ? ' coberta por ' + cob + ' (estimativa)' : '');
      return { ...s, online: false, estado: s.estado === 'por_instalar' ? s.estado : 'caiu', peso: 0, pessoas: zv, contributo: 0, conta_det: 0, v2_passos: v2p, v2: { ...(s.v2 || {}), estado: 'inativo', subtitulo: sub } }; });
    o.pesos_efetivos_pct = pe; o.pesos_efetivos = Object.fromEntries(Object.entries(pe).map(([k, v]) => [k, v / 100]));
  }
  o.camada_regras = 'admin-v68';
  return o;
}
// v5: perfil horário = brutos dos 7 dias ANTERIORES (cache por dia; só contagens agregadas)
const PERFIL_C = new Map();
async function perfilBrutos(ms) { const d0 = Math.floor(ms / 86400e3) * 86400e3, k = String(d0); if (PERFIL_C.has(k)) return PERFIL_C.get(k);
  const p = (async () => { const out = {}, dias = []; for (let d = d0 - 7 * 86400e3; d < d0; d += 86400e3) dias.push(d);
    for (const d of dias) await (async () => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 15000);
      try { const r = await fetch(NOVO_URL + '/functions/v1/ingest/brutos?desde=' + new Date(d).toISOString() + '&ate=' + new Date(d + 86400e3 - 1000).toISOString(), { signal: ac.signal }); if (!r.ok) { await r.arrayBuffer().catch(() => 0); return; } const j = await r.json(), b = Date.parse(j.desde);
        for (const [id, a] of Object.entries(j.sensores || {})) (out[id] = out[id] || []).push(...a.map(x => [b + x[0] * 1000, x[1]])); } catch { /* dia sem perfil */ } finally { clearTimeout(tm); } })();
    return out; })();
  PERFIL_C.set(k, p); if (PERFIL_C.size > 3) PERFIL_C.delete(PERFIL_C.keys().next().value); return p; }
// 17/12 (v15 em produção): o perfil de 7 dias é carregado em segundo plano; /live, /serie e PDF nunca esperam por ele
const PERFIL_OK = new Map();
function perfilPronto(ms) { const k = String(Math.floor(ms / 86400e3) * 86400e3); if (PERFIL_OK.has(k)) return PERFIL_OK.get(k);
  if (!PERFIL_C.has(k)) bg(perfilBrutos(ms).then(v => { if (v && Object.keys(v).length) { PERFIL_OK.set(k, v); if (PERFIL_OK.size > 3) PERFIL_OK.delete(PERFIL_OK.keys().next().value); } else PERFIL_C.delete(k); }, () => PERFIL_C.delete(k)));
  return null; }
// 17/12 (v15 em produção): a fonte ingest/brutos aceita no máximo 24 h por pedido («janela» = 400). Janelas maiores são
// divididas em blocos fixos de 12 h (UTC), pedidos em paralelo; blocos já fechados ficam em memória.
const BRUTOS_MAX = 23 * 3600e3, BRUTOS_G = 12 * 3600e3, BRUTOS_C = new Map();
async function detBrutos(desde, ate, ms, receb) {
  aquecerBrutos();
  if (ate - desde <= BRUTOS_MAX) return await detBrutos1(desde, ate, ms, receb);
  const partes = []; let a0 = desde;
  while (a0 <= ate) { const b0 = Math.min(ate, Math.floor(a0 / BRUTOS_G) * BRUTOS_G + BRUTOS_G - 1000); partes.push([a0, b0]); a0 = b0 + 1000; }
  const agora = Date.now();
  const Hs = await Promise.all(partes.map(async ([x, y]) => { const B = Math.floor(x / BRUTOS_G) * BRUTOS_G, fimB = B + BRUTOS_G - 1000;
    if (fimB < agora - 30 * 60e3 && (!receb || receb > fimB + 3600e3)) return intervalo(await blocoFechado(B, ms), x, y);
    return intervalo(await blocoAberto(B, y, ms, receb), x, y); }));
  const H = {}, ult = Hs[Hs.length - 1] || {};
  for (const h of Hs) for (const [id, arr] of Object.entries(h)) { if (id.startsWith('__') || !Array.isArray(arr)) continue; (H[id] = H[id] || []).push(...arr); }
  for (const id of Object.keys(H)) { const v = H[id].sort((p, q) => p[0] - q[0]), o = []; for (const r of v) if (!o.length || o[o.length - 1][0] !== r[0]) o.push(r); H[id] = o; }
  for (const k of ['__meta', '__manual', '__manual_hist', '__perfil_brutos']) if (ult[k] !== undefined) H[k] = ult[k];
  return H; }
// blocos fechados de 12 h alinhados: pedidos uma vez por instância (pedido partilhado), depois em memória
function intervalo(h, x, y) { const o = {}; for (const [id, a] of Object.entries(h)) o[id] = Array.isArray(a) && !id.startsWith('__') ? a.filter(r => r[0] >= x && r[0] <= y) : a; return o; }
function blocoFechado(B, ms) { if (BRUTOS_C.has(B)) return BRUTOS_C.get(B);
  const p = detBrutos1(B, B + BRUTOS_G - 1000, Math.max(ms || 0, 25000), 0); BRUTOS_C.set(B, p); if (BRUTOS_C.size > 24) BRUTOS_C.delete(BRUTOS_C.keys().next().value);
  p.catch(() => { if (BRUTOS_C.get(B) === p) BRUTOS_C.delete(B); }); return p; }
let BRUTOS_AQUECIDO = false;
function aquecerBrutos() { if (BRUTOS_AQUECIDO) return; BRUTOS_AQUECIDO = true; const B0 = Math.floor(Date.now() / BRUTOS_G) * BRUTOS_G;
  for (let k = 1; k <= 4; k++) bg(blocoFechado(B0 - k * BRUTOS_G, 25000).catch(() => null)); }
// bloco aberto: só pede o que falta (desde a última leitura − 10 min); se a fonte falhar, usa o último bloco bom
const BRUTOS_AB = new Map();
function cortar(h, ate) { const o = {}; for (const [id, a] of Object.entries(h)) o[id] = Array.isArray(a) && !id.startsWith('__') ? a.filter(r => r[0] <= ate) : a; return o; }
async function blocoAberto(x, y, ms, receb) {
  const c = BRUTOS_AB.get(x);
  try {
    const de = c && c.ate > x ? Math.max(x, c.ate - 10 * 60e3) : x;
    const n = await detBrutos1(de, y, ms, receb);
    let h = n;
    if (de > x && c) { h = {}; for (const [id, a] of Object.entries(c.h)) if (Array.isArray(a) && !id.startsWith('__')) h[id] = a.filter(r => r[0] < de);
      for (const [id, a] of Object.entries(n)) { if (id.startsWith('__') || !Array.isArray(a)) { h[id] = a; continue; } (h[id] = h[id] || []).push(...a); } }
    BRUTOS_AB.set(x, { ate: y, h, t: Date.now() }); if (BRUTOS_AB.size > 4) BRUTOS_AB.delete(BRUTOS_AB.keys().next().value);
    return cortar(h, y);
  } catch (e) { if (c) return cortar(c.h, y); throw e; }
}
async function detBrutos1(desde, ate, ms, receb) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms || 4000);
  try {
    const r = await fetch(NOVO_URL + '/functions/v1/ingest/brutos?desde=' + new Date(desde).toISOString() + '&ate=' + new Date(ate).toISOString() + (receb ? '&receb=' + new Date(receb).toISOString() : ''), { signal: ac.signal });
    if (!r.ok) throw new Error('brutos ' + r.status);
    const j = await r.json(), d0 = Date.parse(j.desde), H = {};
    if(!Number.isFinite(d0) || !j.sensores || typeof j.sensores!=='object' || Array.isArray(j.sensores)) throw Error('Resposta incompleta da fonte bruta');
    for (const [id, a] of Object.entries(j.sensores || {})) H[id] = a.map(([s, v, rc, rm, fw]) => [d0 + s * 1000, v, rc == null ? d0 + s * 1000 : d0 + rc * 1000, rm == null ? null : rm, fw == null ? null : fw]); H.__meta = j.meta || {}; H.__manual = j.manual || {}; { const pf = perfilPronto(Date.parse(j.ate) || Date.now()); if (pf) H.__perfil_brutos = pf; } if (Array.isArray(j.manual_hist)) H.__manual_hist = j.manual_hist;
    return H;
  } finally { clearTimeout(tm); }
}
const FIRST_MINUTE = Date.parse("2026-12-14T14:00:00Z");
const MINUTE = 60000;
const BLOCK = 180 * MINUTE;

// A conflicting insert aborts the entire batch. Resume from the committed winner.
async function ensureCheckpoints(end, deps, maxBatches = 8) {
  let tip = await deps.latest(end);
  if (tip && Date.parse(tip.minuto) === end) return tip;
  for (let attempt = 0; attempt < maxBatches; attempt++) {
    const from = tip ? Date.parse(tip.minuto) + MINUTE : FIRST_MINUTE;
    if (from > end) throw Error("Minute outside checkpoint period");
    const blockEnd = Math.floor(from / BLOCK) * BLOCK + BLOCK - MINUTE;
    const through = Math.min(end, from + 59 * MINUTE, blockEnd);
    const rows = await deps.compute(from, through, tip);
    if (rows.length !== (through - from) / MINUTE + 1 ||
        rows.some((r,i) => Date.parse(r.minuto) !== from + i * MINUTE))
      throw Error("Incomplete checkpoint batch");
    try {
      await deps.insert(rows);
      tip = rows[rows.length-1];
    } catch (error) {
      // A network timeout can occur after COMMIT. Never assume a write failed.
      const winner = await deps.latest(end);
      if (!winner || (tip && Date.parse(winner.minuto) <= Date.parse(tip.minuto))) throw error;
      tip = winner;
    }
    if (Date.parse(tip.minuto) === end) return tip;
  }
  throw Error("Checkpoint catch-up in progress");
}

const CHECKPOINT_VERSION = 'palmela-det-20261214-1400';
const CHECKPOINT_TABLE = 'palmela_canonical_checkpoint';
const cpTime = t => encodeURIComponent(new Date(t).toISOString());
const cpPrefix = CHECKPOINT_TABLE + '?versao=eq.' + CHECKPOINT_VERSION;
const cpLatest = async end => (await sb(cpPrefix + '&minuto=lte.' + cpTime(end) + '&order=minuto.desc&limit=1'))?.[0] || null;

function cpZones(row) {
  const values = DET.zonasInt(row);
  if (!Number.isSafeInteger(row.total) || row.total < 0 ||
      values.length !== 7 || values.some(v => !Number.isSafeInteger(v) || v < 0) ||
      values.reduce((a,b) => a+b, 0) !== row.total || !Number.isFinite(row._state.valor))
    throw Error('Invalid canonical result');
  return Object.fromEntries(DET.ZONAS.map((z,i) => [z,values[i]]));
}

async function cpRaw(from, until) {
  const origin = Math.min(DET.inicioBloco(from), from - DET.TOL_INATIVO_S * 1000) - 5 * MINUTE;   // v5: histórico de 24 h
  // The upstream interval is half-open and sensor timestamps are rounded to 100 ms.
  const h = await detBrutos(origin,until+100,12000,until+DET.ATRASO_S*1000+1000);
  // Upstream bisects full pages until intervals of at most 30 s. A full
  // final page is ambiguous. Reject dense windows before freezing any rows.
  const times = Object.entries(h).filter(([id])=>!id.startsWith('__'))
    .flatMap(([,rows])=>rows.map(r=>r[0])).sort((a,b)=>a-b);
  for(let i=999;i<times.length;i++) if(times[i]-times[i-999]<=30100)
    throw Error('A fonte atingiu o limite de paginação');
  return h;
}
async function cpCompute(from, until, prior) {
  let seed = prior;
  if (!seed) {
    // Bootstrap exactly as the previous /live request for the final pre-cutover minute.
    const m = FIRST_MINUTE - MINUTE;
    const h = await detBrutos(Math.min(DET.inicioBloco(m), m - DET.TOL_INATIVO_S * 1000)-5*MINUTE,m,12000,m+DET.ATRASO_S*1000);
    const x = DET.serie(h,m,m,{capture:true}).at(-1);
    seed = x._state;
  }
  const h = await cpRaw(from,until);
  return DET.serie(h,from,until,{seed,capture:true}).map(x => ({
    versao:CHECKPOINT_VERSION, minuto:new Date(x.M).toISOString(), ...x._state,
    zonas:cpZones(x), info:{n:x.n,n1h:x.n1h,nEff:x.nEff,regime:DET.regimeDe(x.M)}
  }));
}
const cpDeps = {
  latest:cpLatest, compute:cpCompute,
  insert:rows => sb(CHECKPOINT_TABLE,{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(rows)})
};

async function cpLive(m) {
  let row;
  try { row=await ensureCheckpoints(m,cpDeps); }
  catch(e) { row=await cpLatest(m); if(!row) throw e; }
  const M=Date.parse(row.minuto);
  const x={...row.info,M,total:row.total,v:row.valor,zonas:row.zonas,plano:DET.plano(row.info.n1h)};
  // Diagnostic inputs are reconstructed, never substituted for committed totals.
  try {
    let seed=M>FIRST_MINUTE ? await cpLatest(M-MINUTE) : null;
    const h=await cpRaw(M,M);
    let sample;
    if(seed && Date.parse(seed.minuto)===M-MINUTE) sample=DET.serie(h,M,M,{seed}).at(-1);
    else if(M===FIRST_MINUTE) sample=DET.serie(h,M,M).at(-1);
    if(sample && sample.total===x.total && DET.zonasInt(sample).every((v,i)=>v===x.zonas[DET.ZONAS[i]])){
      x.sens=sample.sens;x.calc=sample.calc;x.K=sample.K;x.D=sample.D;
    }
  } catch { /* The committed estimate retains its original timestamp. */ }
  return x;
}

async function cpDay(start,end) {
  await ensureCheckpoints(end,cpDeps);
  const rows=[];
  for(let a=Math.max(start,FIRST_MINUTE);a<=end;a+=600*MINUTE) {
    const b=Math.min(end,a+599*MINUTE);
    const page=await sb(cpPrefix+'&minuto=gte.'+cpTime(a)+'&minuto=lte.'+cpTime(b)+'&select=minuto,total,zonas&order=minuto.asc&limit=600');
    if(page.length!==(b-a)/MINUTE+1 || page.some((r,i)=>Date.parse(r.minuto)!==a+i*MINUTE))
      throw Error('Missing consolidated minutes');
    for(const r of page) rows.push([r.minuto.slice(11,16),r.total,...DET.ZONAS.map(z=>r.zonas[z])]);
  }
  return rows;
}

async function detAgora() {
  const M = Math.floor((Date.now() - DET.ATRASO_S * 1000 - 15e3) / 60e3) * 60e3;   // t659u
  if (DET_C.M === M && DET_C.r) return DET_C.r;
  if (DET_C.M !== M || !DET_C.p) {
    DET_C.M = M; DET_C.r = null;
    DET_C.p = (async () => {
      if (M >= FIRST_MINUTE) {
        const x=await cpLive(M);
        if(DET_C.M===M) { if(x.M===M) DET_C.r=x; else DET_C.p=null; }
        if(!DET_ULT || x.M>=DET_ULT.M) DET_ULT=x;
        return x;
      }
      const ini = DET.inicioBloco(M);
      let H = null;
      const RB = M + DET.ATRASO_S * 1000; const iniH = Math.min(ini, M - DET.TOL_INATIVO_S * 1000); try { H = await detBrutos(iniH - 5 * 60e3, M, 6000, RB); } catch { H = await detBrutos(iniH - 5 * 60e3, M, 12000, RB); }   // v5: 24 h   // 2.a tentativa: mesmo pedido, mais tempo
      const s = DET.serie(H, M, M), x = s[s.length - 1]; if (!x) throw new Error('vazio');
      const zi = DET.zonasInt(x); x.zonas = Object.fromEntries(DET.ZONAS.map((z, i) => [z, zi[i]])); x.plano = DET.plano(x.n1h != null ? x.n1h : x.n);
      DET_C.r = x; DET_ULT = x; return x;
    })();
  }
  try { return await DET_C.p; } catch (e) { if (DET_C.M === M) { DET_C.p = null; DET_C.M = 0; } throw e; }
}
// serie publica do dia (00:00 Lisboa -> ultimo minuto fechado): mesmos numeros do cabecalho, minuto a minuto. Sem planos nem dados tecnicos.
const SERIE_ULT = new Map();
async function detSerieDia(dia) { try { const o = await detSerieDia0(dia); if (o && Array.isArray(o.minutos) && o.minutos.length) SERIE_ULT.set(dia, o); return o; }
  catch (e) { const u = SERIE_ULT.get(dia); if (u) return u; throw e; } }
async function detSerieDia0(dia) {
  const ini = Date.parse(dia + 'T00:00:00Z'); if (!Number.isFinite(ini)) throw new Error('dia');
  const off = (() => { const L = DET.lx(ini); return L.dia === dia ? 0 : 0; })(); void off;   // Lisboa = UTC+0 em dezembro (Europe/Lisbon)
  const fim = Math.min(ini + 1439 * 60e3, Math.floor((Date.now() - DET.ATRASO_S * 1000 - 15e3) / 60e3) * 60e3);
  if (fim < ini) return { dia, minutos: [] };
  const k = dia + '|' + fim, c = DET_DIA.get(k); if (c) return c;
  const historicalEnd = Math.min(fim,FIRST_MINUTE-MINUTE);
  const H = ini<=historicalEnd ? await detBrutos(Math.min(ini-(DET.PARAMS.janela_min+5)*60e3, ini-DET.TOL_INATIVO_S*1000-5*60e3),historicalEnd,25000,historicalEnd+DET.ATRASO_S*1000) : {};
  const s = ini<=historicalEnd ? DET.serie(H,ini,historicalEnd) : [];
  { let pl = null; for (const id of DET.IDS) { const a = H[id]; if (!a) continue; for (let i = 0; i < a.length; i++) { if (a[i][0] >= ini && a[i][0] < ini + 1440 * 60e3) { if (pl == null || a[i][0] < pl) pl = a[i][0]; break; } } } if (pl != null) REL_P.set(dia, pl); }   // t690u
  const minutos = s.map(x => { const zi = DET.zonasInt(x); return [new Date(x.M).toISOString().slice(11, 16), x.total, ...zi]; });
  if(fim>=FIRST_MINUTE) minutos.push(...await cpDay(ini,fim));
  const o = { dia, fuso: 'Europe/Lisbon', ate: new Date(fim).toISOString(), colunas: ['hora', 'total', ...DET.ZONAS], zonas_nomes: DET.ZONAS.map(z => PL_ZONA_NOME[z]), minutos };
  if (DET_DIA.size > 6) DET_DIA.clear(); DET_DIA.set(k, o); return o;
}
// t679u: PDF público das últimas 24 h (ou ?dia=AAAA-MM-DD) — números da mesma série da /serie; sem dados técnicos
let REL_LOGO = null; const REL_C = new Map(), REL_P = new Map();
// primeira leitura real (ms) de um dia: antes disso a série só tem o calendário (sem leituras), por isso o PDF não a apresenta como medida
async function primeiraLeitura(dia) {
  const k = dia; if (REL_P.has(k) && REL_P.get(k) !== null) return REL_P.get(k);
  const ini = Date.parse(dia + 'T00:00:00Z'); let r = null;
  try { const H = await detBrutos(ini, ini + 1439 * 60e3, 25000, Date.now()); for (const id of DET.IDS) { const a = H[id]; if (a && a.length) { const t = Math.min(...a.slice(0, 50).map(x => x[0])); if (r == null || t < r) r = t; } } } catch { /* sem informação: não corta */ r = undefined; }
  if (r !== undefined) REL_P.set(k, r); return r === undefined ? 0 : r;
}
let REL_A = null;
// fontes (Inter, Newsreader) e imagens do mesmo pacote dos PDF diários (relatorios/web)
async function relAssets(ilust) {
  const B = 'https://iamgoncalo.github.io/planta-palmela/relatorios/web/', get = async u => { const r = await fetch(B + u); if (!r.ok) throw new Error('asset ' + u); return new Uint8Array(await r.arrayBuffer()); };
  if (!REL_A) { const m = ['brasao:assets/brasao_palmela.png', 'logo:assets/logo_planta_smart_homes.png', 'mapa:assets/mapa_recinto.jpg', 'c:assets/ilustracoes/web/07_coreto_alegre.jpg', 'm:assets/ilustracoes/web/mercado_alegre.jpg'];
    const im = await Promise.all(m.map(x => get(x.split(':')[1])));
    REL_A = { fonts: FONTES(), all: Object.fromEntries(m.map((x, i) => [x.split(':')[0], im[i]])) }; }
  return { fonts: REL_A.fonts, imgs: { brasao: REL_A.all.brasao, logo: REL_A.all.logo, mapa: REL_A.all.mapa, ilust: ilust === 'coreto' ? REL_A.all.c : REL_A.all.m } };
}
// t690u: PDF pre-calculado no Storage (bucket privado palmela-rel). O botao so le o ficheiro (rapido); pg_cron + pg_net (e, se estiver velho, um pedido) renovam-no. Nome tem a versao do motor.
const REL_B = 'palmela-rel', REL_V = 'v73-motor-v11', REL_TTL = 240e3; let REL_BUSY = 0;
async function relLer(nome) {
  try { const r = await sbs('object/authenticated/' + REL_B + '/' + nome); if (!r.ok) { await r.arrayBuffer().catch(() => 0); return null; }
    const t = Date.parse(r.headers.get('last-modified') || ''); return { bytes: new Uint8Array(await r.arrayBuffer()), t: Number.isFinite(t) ? t : 0 }; } catch { return null; }
}
async function relGravar(nome, bytes) {
  const r = await sbs('object/' + REL_B + '/' + nome, { method: 'POST', headers: { 'Content-Type': 'application/pdf', 'x-upsert': 'true', 'Cache-Control': 'max-age=0' }, body: bytes });
  const ok = r.ok; await r.arrayBuffer().catch(() => 0); return ok;
}
async function relGerar(dia) {
  const fim = Math.floor((Date.now() - DET.ATRASO_S * 1000 - 15e3) / 60e3) * 60e3, hoje = DET.lx(Date.now()).dia;
  let lin, tipo;
  if (dia) { const o = await serieDiaPDF(dia); lin = o.minutos.map(m => ({ M: Date.parse(dia + 'T' + m[0] + ':00Z'), total: m[1], z: m.slice(2, 9) })); tipo = dia === hoje ? 'hoje' : 'dia'; }
  else { const ini = fim - 1439 * 60e3, d0 = DET.lx(ini).dia, dias = d0 === hoje ? [hoje] : [d0, hoje]; lin = [];   // exatamente as linhas da /serie (dia anterior + hoje)
    for (const dd of dias) { const o = await serieDiaPDF(dd); for (const m of o.minutos) { const M = Date.parse(dd + 'T' + m[0] + ':00Z'); if (M >= ini && M <= fim) lin.push({ M, total: m[1], z: m.slice(2, 9) }); } } tipo = '24h'; }
  // sem leituras (antes da primeira leitura de cada dia) a série é só o calendário: fica fora do PDF
  const porDia = new Map();
  for (const linha of lin) {
    const diaLocal = DET.lx(linha.M).dia;
    if (!porDia.has(diaLocal)) porDia.set(diaLocal, []);
    porDia.get(diaLocal).push(linha);
  }
  let corte = null;
  lin = [];
  for (const [diaLocal, linhas] of porDia) {
    const primeira = await primeiraLeitura(diaLocal);
    if (primeira === null) continue;
    const limite = Math.floor(primeira / 60e3) * 60e3;
    for (const linha of linhas) {
      if (linha.M >= limite) lin.push(linha);
      else corte = limite;
    }
  }
  if (!lin.length) return null;
  const dm = documento(lin, { tipo, agora: Date.now(), corte });
  const A = await relAssets(dm.ilust);
  return await gerarPDF(PDFLIB, FONTKIT, A, dm);
}

// ===== motor v7 (17/12/2026) — configuração versionada em festival_sensor_config (scope 'v7', key 'calib', JSON em nota) =====
let V7_CFG: any = null, V7_CFG_T = 0; const V7_CACHE = new Map();
async function v7Cfg(forcar: boolean = false): Promise<any> { if (!forcar && V7_CFG && Date.now() - V7_CFG_T < 60e3) return V7_CFG;
  let c = { ativo: true, manual: {}, auto: V7.AUTO_17DEZ, versoes: [] };
  try { const r = await sb('festival_sensor_config?select=*&scope=eq.v11&key=eq.calib'); const row = Array.isArray(r) ? r[0] : null; if (row && row.nota) c = { ...c, ...JSON.parse(row.nota) }; } catch { /* defeito */ }
  V7_CFG = c; V7_CFG_T = Date.now(); return c; }
async function v7Gravar(c: any, quem: string) { const v = (c.versoes || []).slice(-19); v.push({ t: new Date().toISOString(), quem, manual: c.manual, auto: c.auto }); c.versoes = v; await upsert({ scope: 'v11', key: 'calib', nota: JSON.stringify(c) }); V7_CFG = c; V7_CFG_T = Date.now(); V7_CACHE.clear(); return c; }
async function v7WB(desde: number, ate: number) { const wb: any = {}; try { const r = await sb('festival_sensor_readings?select=sensor_id,ts,wifi,ble&raw->>test=is.null&ts=gte.' + new Date(desde).toISOString() + '&ts=lte.' + new Date(ate).toISOString() + '&limit=200000');
  for (const x of r || []) { const h = Math.floor(Date.parse(x.ts) / 3600e3), o = (wb[x.sensor_id] ||= {}), a = (o[h] ||= [0, 0, 0]); a[0] += Number(x.wifi) || 0; a[1] += Number(x.ble) || 0; a[2]++; }
  for (const o of Object.values(wb)) for (const [h, a] of Object.entries(o)) o[h] = [a[0] / a[2], a[1] / a[2]]; } catch { /* usa médias medidas WB_MEDIA */ } for (const [id, m] of Object.entries(V7.WB_MEDIA)) (wb[id] ||= {}).media = m; return wb; }
async function v7Serie(desde: number, ate: number): Promise<any> { const c = await v7Cfg(), k = desde + ':' + ate + ':' + JSON.stringify([c.manual, c.auto]); const hit = V7_CACHE.get(k); if (hit && Date.now() - hit.t < 55e3) return hit.v;
  const H = await detBrutos(Math.min(Math.floor(desde / 86400e3) * 86400e3, desde - 86400e3) - 5 * 60e3, ate, 20000, 0), wb = await v7WB(desde - 86400e3, ate), v = V7.serieV7(H, wb, desde, ate, c); V7_CACHE.set(k, { t: Date.now(), v }); if (V7_CACHE.size > 40) V7_CACHE.delete(V7_CACHE.keys().next().value); return v; }
// série diária no formato de detSerieDia (minutos: [HH:MM, total, Z01..Z07]) para os PDF
async function serieDiaPDF(dia: string): Promise<any> { const c = await v7Cfg(); if (!c.ativo) return detSerieDia(dia);
  const d0 = Date.parse(dia + 'T00:00:00Z'), fim = Math.min(d0 + 1439 * 60e3, Math.floor((Date.now() - DET.ATRASO_S * 1000 - 15e3) / 60e3) * 60e3); if (fim < d0) return { minutos: [] };
  const { serie } = await v7Serie(d0, fim); return { versao: V7.VERSAO_V7, minutos: serie.map(x => [new Date(x.M).toISOString().slice(11, 16), x.total, ...x.zonas]) }; }
// /live: o TOTAL é a soma das 7 zonas do v7, igual para o público e para o admin
async function aplicarV7(out: any, adm: boolean) { const c = await v7Cfg(); if (!c.ativo || !out) return; const M = Math.floor((Date.now() - DET.ATRASO_S * 1000 - 15e3) / 60e3) * 60e3;
  const { serie } = await v7Serie(M - 5 * 60e3, M), x = serie[serie.length - 1]; if (!x) return;
  out.people_total_est = x.total; out.people_total_min = x.total; out.people_total_max = x.total; out.people_faixa = String(x.total); out.motor = V7.VERSAO_V7;
  out.zonas = V7.ZONAS.map((z, i) => ({ ...((out.zonas || []).find((o: any) => o.id === z) || { id: z, nome: V7.ZONA_NOME[i] }), pessoas: x.zonas[i] }));
  if (adm) out.v7 = { minuto: new Date(x.M).toISOString(), fase: x.fase, D: x.D, zonas: x.det, config: (await v7Cfg()).manual }; }
async function v7Rota(req: Request, route: string) { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return new Response('Not Found', { status: 404, headers: CORS });   // admin = 404 público
  if (route === 'v11-config') { if (req.method === 'POST') { const b = await req.json().catch(() => null); if (!b || typeof b !== 'object') return json(400, { error: 'json' }); const c = await v7Cfg(true); if (b.manual) c.manual = b.manual; if (b.limpar_manual) c.manual = {}; if (b.ativo != null) c.ativo = !!b.ativo; await v7Gravar(c, 'admin'); return json(200, { ok: true, efetiva: V7.resolver(c), versoes: c.versoes.length }); }
    const c = await v7Cfg(true); return json(200, { ok: true, versao: V7.VERSAO_V7, ativo: c.ativo, manual: c.manual, auto: c.auto, defeito: V7.DEFEITO, limites: V7.LIMITES, efetiva: V7.resolver(c), versoes: (c.versoes || []).map(v => ({ t: v.t, quem: v.quem })) }); }
  if (route === 'v11-calibrar') { if (req.method !== 'POST') return json(405, { error: 'POST' }); const b = await req.json().catch(() => ({})); const desde = Date.parse((b.desde || '2026-12-13') + 'T00:00:00Z'), ate = Math.min(Date.parse((b.ate || '2026-12-17') + 'T23:59:00Z'), Date.now() - 120e3);
    const c = await v7Cfg(true), H = await detBrutos(Math.min(Math.floor(desde / 86400e3) * 86400e3, desde - 86400e3) - 5 * 60e3, ate, 25000, 0), wb = await v7WB(desde, ate);
    const r = V7.calibrarAuto(H, wb, desde, ate, c.auto, Math.min(2000, Number(b.iter) || 400)); r.auto.versao = 'auto-' + new Date().toISOString(); r.auto.J_defeito = r.J_defeito; r.auto.J_auto = r.J;
    if (b.guardar !== false) { c.auto = r.auto; await v7Gravar(c, 'calibrar-auto'); } return json(200, { ok: true, ...r, efetiva: V7.resolver(c) }); }
  if (route === 'v11-regenerar') { if (req.method !== 'POST') return json(405, { error: 'POST' }); const hoje = DET.lx(Date.now()).dia, res: any[] = [];
    for (let t = Date.parse('2026-12-05T00:00:00Z'); DET.lx(t).dia <= hoje; t += 86400e3) { const dia = new Date(t).toISOString().slice(0, 10); try { const o = await serieDiaPDF(dia), pm = o.minutos.reduce((a, m) => a + m[1], 0), pico = o.minutos.reduce((a, m) => Math.max(a, m[1]), 0);
      await upsert({ scope: 'v11', key: 'dia:' + dia, nota: JSON.stringify({ versao: V7.VERSAO_V7, presencas: V7.presencas(pm, V7.resolver(await v7Cfg()).permanencia_min), pico, pessoa_min: Math.round(pm) }) });
      const b = await relGerar(dia); const g = b ? await relGravar(REL_V + '-' + dia + '.pdf', b) : null; res.push({ dia, presencas: V7.presencas(pm, V7.resolver(await v7Cfg()).permanencia_min), pico, pdf: !!b, gravado: g }); } catch (e) { res.push({ dia, erro: String(e && e.message || e) }); } }
    return json(200, { ok: true, versao: V7.VERSAO_V7, dias: res }); }
  return new Response('Not Found', { status: 404, headers: CORS }); }
// ---- v15 (17/12/2026, em produção): relatórios no estilo editorial completo em PDF. Só leitura; não grava nada. ----
async function relatorioPdf(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.get('estilo') === 'completo' || q.get('modo')) return await relatorioV15Completo(req);
  return await relatorioPdfAtual(req);
}
// v15 em produção (17/12/2026, t946u): PDF direto. Dias 05–17/12 = PDF v15 pré-gerado (externo e diários publicados em
// relatorios/v15_completo/pdf/ no site; interno só dentro da função, atrás do token de administrador);
// dias seguintes do festival = PDF ao vivo pelo mesmo gerador do botão PDF.
const REL15_PDF = '', REL15_SITE = 'https://iamgoncalo.github.io/planta-palmela/relatorios/v15_completo/pdf/', REL15_C = new Map();
async function rel15Bytes(nome: string) {
  if (REL15_C.has(nome)) return REL15_C.get(nome);
  let b: Uint8Array | null = null;
  if (nome === 'interno.pdf') b = Uint8Array.from(atob(PDF_INTERNO_V15), (ch: string) => ch.charCodeAt(0));
  else { try { const r = await fetch(REL15_SITE + nome); if (r.ok) b = new Uint8Array(await r.arrayBuffer()); else await r.arrayBuffer().catch(() => 0); } catch { b = null; } }
  if (!b || b.length < 5000 || b[0] !== 0x25) return null;   // %PDF
  REL15_C.set(nome, b); return b;
}
async function relatorioV15Completo(req: Request) {
  const q = new URL(req.url).searchParams, modo = q.get('modo') || 'externo', dia = q.get('dia');
  if (modo !== 'externo' && modo !== 'interno') return json(400, { error: 'modo', texto: 'modo=externo|interno' });
  if (modo === 'interno' && !(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' });
  let nome, ficheiro;
  if (dia && !q.get('consolidado')) {
    const m = /^2026-12-(\d\d)$/.exec(dia); const d = m ? Number(m[1]) : 0;
    if (d > 17 && d <= 31) return await relatorioPdfAtual(req);   // dias futuros: ao vivo
    if (d < 5 || d > 31) return json(404, { error: 'dia', texto: 'sem relatório para este dia' });
    nome = REL15_PDF + dia + '.pdf'; ficheiro = 'viva-o-natal-' + dia + '.pdf';
  } else { nome = REL15_PDF + modo + '.pdf'; ficheiro = 'viva-o-natal-05-17-dezembro' + (modo === 'interno' ? '-interno' : '') + '.pdf'; }
  const c = await rel15Bytes(nome);
  if (c) return new Response(c, { status: 200, headers: { ...CORS, 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="' + ficheiro + '"', 'Cache-Control': modo === 'interno' ? 'no-store' : 'public, max-age=300', 'X-Relatorio-Estilo': 'completo-v15', 'X-Relatorio-Formato': 'pdf' } });
  if (modo === 'externo') return await relatorioPdfAtual(req);
  return json(503, { error: 'pdf', texto: 'relatório interno indisponível' });
}
async function v15Consolidado(req: Request, modo: string) {
  const u = new URL(req.url); u.searchParams.set('estilo', 'completo'); u.searchParams.set('modo', modo); u.searchParams.delete('dia');
  return await relatorioV15Completo(new Request(u.toString(), { headers: req.headers }));
}
function v15Catalogo(_req: Request) {
  return json(200, REL15.catalogo(DADOS15, new URL(_req.url).pathname.replace(/\/v15-relatorios$/, '')));
}
async function relatorioPdfAtual(req) {
  const u = new URL(req.url), dia = u.searchParams.get('dia'), refresh = u.searchParams.get('refresh') === '1';
  if (dia && !/^2026-12-\d\d$|^2027-01-0\d$/.test(dia)) return json(400, { error: 'dia' });
  const hoje = DET.lx(Date.now()).dia, nome = REL_V + '-' + (dia || 'ultimas-24h') + '.pdf', fechado = !!dia && dia < hoje;
  const renovar = async () => { if (Date.now() - REL_BUSY < 90e3) return null; REL_BUSY = Date.now(); try { const t0 = Date.now(), b = await relGerar(dia); if (!b) return null; const g = await relGravar(nome, b); return { b, ms: Date.now() - t0, gravado: g }; } finally { REL_BUSY = 0; } };
  const H = (t, via) => ({ ...CORS, 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="viva-o-natal-' + (dia || 'ultimas-24h') + '.pdf"', 'Cache-Control': 'no-store', 'X-PDF-Versao': REL_V, 'X-PDF-Gerado': new Date(t).toISOString(), 'X-PDF-Via': via });
  if (refresh) { const x = await renovar(); return json(x ? 200 : 202, { ok: !!x, ms: x ? x.ms : null, bytes: x ? x.b.length : null, gravado: x ? x.gravado : null, versao: REL_V, nome }); }
  const c = await relLer(nome);
  if (c && c.bytes.length > 5000) {
    const velho = fechado ? c.t < Date.parse(dia + 'T00:00:00Z') + 86400e3 : Date.now() - c.t > REL_TTL;
    if (!velho) return new Response(c.bytes, { status: 200, headers: H(c.t, 'cache') });
    if (!fechado) { bg(renovar()); return new Response(c.bytes, { status: 200, headers: H(c.t, 'cache-a-renovar') }); }
  }
  const x = await renovar();
  if (x) return new Response(x.b, { status: 200, headers: H(Date.now(), 'gerado') });
  if (c) return new Response(c.bytes, { status: 200, headers: H(c.t, 'cache-velho') });
  return json(404, { error: 'sem dados' });
}
async function liveLeve590(adm, snapCached) {
  const now = Date.now();
  const cfgP590 = cfgBundlePronto590();
  const cc = await Promise.race([ultCacheLer590(), new Promise(r => setTimeout(() => r({}), 250))]);
  let ult = ultMerge590(ultMerge590({}, ULT_MEM_590), cc);
  const nFresh = Object.values(ult).filter(x => now - Date.parse(x.ts) <= 3600e3).length;
  const n5 = Object.values(ult).filter(x => now - Date.parse(x.ts) <= 300e3).length;
  { const quente = nFresh >= 3 && n5 >= 1, dbp = ultDbCached590();
    if (quente) {   // t619u: mesmo 'quente', junta a fonte secundaria (/ingest/live do 2.o projeto, HTTP rapido) para nao publicar leituras antigas de outra instancia
      const nv = await Promise.race([ultNovo590(), new Promise(r => setTimeout(() => r({}), 1500))]);
      if (nv && Object.keys(nv).length) { for (const id of Object.keys(nv)) { const a = ult[id], b = nv[id]; if (!b) continue; if (!a || Date.parse(b.ts) > Date.parse(a.ts)) ult[id] = a && a.thr != null && b.thr == null ? { ...b, thr: a.thr } : b; } bg(ultCacheGravar590(nv)); }
    }
    else { const db = await Promise.race([dbp, new Promise(r => setTimeout(() => r({}), 2800))]); ult = ultMerge590(ult, db); } }
  ultMerge590(ULT_MEM_590, ult);
  const { cfg } = v2Cfg([]);
  const reg = v2Regime(cfg, now, [], null);
  // t616u: o regime 'Encerrado' (div_onda 10, k 1, raio R2) nao e regra do Goncalo e levava o total a 0. A noite usa a escala do regime Light (existente).
  const regConv = reg.id === 'encerrado' ? { id: 'light', motivo: 'noite: escala Light' } : reg;
  const rg = cfg.regimes[regConv.id];
  const B = rg.B, ids = ['PAL26-01', 'PAL26-02', 'PAL26-03', 'PAL26-04', 'PAL26-05', 'PAL26-06', 'PAL26-07'];
  const ativos = [], pess = {}, RUIDO_616 = {}, DIV_616 = {};
  ids.forEach((id, i) => {
    const x = ult[id];
    const age = x ? (now - Date.parse(x.ts)) / 1000 : 1e9;
    if (x && age <= 1800) {
      ativos.push(id);
      const R = rg.R && rg.R[id] ? rg.R[id] : 'R6';
      const div = cfg.raios[R] ? cfg.raios[R].div : 2;
      const ru = v2Ruido(cfg, id, x.thr == null ? null : x.thr, R);   // ruido de fundo medido (05 e 07), como no v2Core
      pess[id] = Math.max(0, (Number(x.dev) || 0) - ru) * (cfg.sensores[id] ? cfg.sensores[id].ganho : 1) / (div * (rg.div_onda || 1));
      RUIDO_616[id] = ru; DIV_616[id] = div;
    }
  });
  const Bs = ativos.reduce((a, id) => a + (Number(B[ids.indexOf(id)]) || 0), 0) || 1;
  let W = Object.fromEntries(ativos.map(id => [id, (Number(B[ids.indexOf(id)]) || 0) / Bs]));
  if (ativos.length >= 3) { for (let it = 0; it < 8; it++) { const over = ativos.filter(id => W[id] > 0.46 + 1e-9); if (!over.length) break; let ex = 0; for (const id of over) { ex += W[id] - 0.46; W[id] = 0.46; } const rest = ativos.filter(id => W[id] < 0.46 - 1e-9), sr = rest.reduce((a, id) => a + W[id], 0); if (sr <= 0) break; for (const id of rest) W[id] += ex * W[id] / sr; } }
  const media = ativos.reduce((a, id) => a + W[id] * (pess[id] || 0), 0);
  const motorT = media * rg.k;
  const n = ativos.length;
  let plano = n >= 3 ? 'A' : n >= 2 ? 'X' : 'Z';   // t618u: regra do Goncalo: A com >= 3 sensores frescos em 1800 s (ativos ja filtrados a 1800 s); sem a condicao extra de 300 s
  if (!snapCached) { const pc = await Promise.race([cacheLer550(adm ? 'a' : 'p'), new Promise(r => setTimeout(() => r(null), 150))]); if (pc && pc.p) snapCached = pc; }
  const mem = adm ? LIVE_ULT_ADM : LIVE_ULT_PUB;
  if (mem && (!snapCached || !snapCached.p || (Date.parse(mem.at) || 0) >= (Date.parse(snapCached.p.at) || 0))) snapCached = { p: mem };
  const snap = snapCached && snapCached.p ? snapCached.p : esqueleto550(adm);
  const base = baseDe550(snap, adm);
  const cont = continuarZ550(base, now);
  const pub = cont.total;
  // t595u: total publicado CONGELADO ao nivel atual ate o alvo calibrado ser validado (o alvo simples motorT so e informativo)
  const cb590 = await Promise.race([cfgP590, new Promise(r => setTimeout(() => r(CFGB_590), 3000))]);
  const cfgAll590 = cb590.cfg, cal590 = cb590.cal || [], hist590 = cb590.hist || [];
  const savedMeta = adm && (cb590.origem === 'db' || cb590.origem === 'cache')
    ? extra((cfgAll590 || []).find(r => r.scope === 'all') || {}).meta : null;
  const bufNow = {}; for (const id of ids) bufNow[id] = (ULT_BUF_590[id] || []).slice();
  let cb = null; try { cb = calibrado590(now, bufNow, cfgAll590 || [], cal590, hist590); } catch (e) { cb = { ok: false, erro: String(e && e.message || e).slice(0, 80) }; }
  // t615u: DESCONGELADO. O total segue a metaheuristica existente (calibrado590 = v2Core: leituras reais por sensor, pesos B por tipologia,
  // sensores em falta com peso 0 e renormalizacao dos ativos, ruido, raio, k e rampa de regime). Sem formula nova.
  // Suavizacao determinista a partir de 52 (ancora DESCONG_615): limite por minuto igual ao do planoPasso (A 6 %, X 4 %, Z 3 %; min. 2/1),
  // calculada minuto a minuto desde a ancora => igual em todas as instancias, sem saltos.
  const metaOk = !!(cb && cb.ok && Number.isFinite(cb.T));
  let metaAlvo = Number.isFinite(motorT) ? Math.max(0, motorT) : (metaOk ? Math.max(0, cb.T) : HOLD_590.total);
  if (plano === 'Z' && cont && cont.continuado && Number.isFinite(cont.total)) metaAlvo = Math.max(0, cont.total);   // Z: so continuacao suave
  // t646u: suavizacao final = regras do admin em camada deterministica (det.js). Sem memoria da instancia. Recurso (so se o historico falhar): suaviza618.
  const DT = (await detAgora().catch(() => null)) || detUlt();
  if (!DT) throw new Error('camada de regras sem historico');   // t652u: sem caminho antigo (suaviza618 desligado); quem chama devolve 503 / ultimo valor das regras
  plano = DT.plano;
  const alvo = DT.v; void suaviza618; void metaAlvo;
  const total = DT.total;
  LEVE_EST_590.t = now; LEVE_EST_590.total = total; LEVE_EST_590.plano = plano;
  const Ball = ids.reduce((a, id, i) => a + (Number(B[i]) || 0), 0) || 1;
  const contrib = {}; let sC = 0;
  for (const id of ativos) { contrib[id] = W[id] * (pess[id] || 0); sC += contrib[id]; }
  const partes = {};
  ids.forEach((id, i) => { const z = 'Z' + id.slice(-2); const hb = (Number(B[i]) || 0) / Ball; const cm = ativos.includes(id) && sC > 0 ? contrib[id] / sC : 0; partes[z] = ativos.includes(id) ? 0.5 * hb + 0.5 * cm : hb; });
  const sp = Object.values(partes).reduce((a, b) => a + b, 0) || 1;
  const alvoZ = Object.fromEntries(Object.entries(partes).map(([z, v]) => [z, v / sp * total]));
  let zonas;
  if (false && cb && cb.ok && cb.ativos.length) {   // t617u: quotas dinamicas (tipologia B + contribuicao medida por sensor); as quotas do calibrado (encerrado, ~0) ficam de fora
    const qs = Object.fromEntries(ids.map(id => [id, Math.round((cb.partilha[id] || 0) * 10) / 10])), sq = Object.values(qs).reduce((a, b) => a + b, 0) || 1;
    zonas = plIntSoma(Object.fromEntries(ids.map(id => ['Z' + id.slice(-2), total * qs[id] / sq])), total); }
  else zonas = plIntSoma(alvoZ, total);
  if (DT) zonas = { ...DT.zonas }; else zonas = preencherZonas550(zonas, total, now).zonas;
  const out = aplicarZonas550(snap, adm, zonas, total, plano, new Date(DT ? DT.M : now).toISOString(), false);
  out.cobertura_linhas = DET.coberturaLinhas(DT.sens || [], DT.M);   // v5: textos do MESMO minuto do motor
  out.estimativas = (DT.sens || []).filter(x => x.estimativa).map(x => ({ id: x.id, estado: x.estado }));
  delete out.territorio;
  out.api = VERSAO;
  if (adm) {
    out.meta = savedMeta ? validarMeta(savedMeta, META_DEF) : null;
    out.meta_origem = savedMeta ? cb590.origem : 'a_carregar';
  }
  out.diag_615 = { sensores: ids.map(id => { const x = ult[id]; return { id: id.slice(-2), idade_s: x ? Math.round((now - Date.parse(x.ts)) / 1000) : null, leitura: x ? x.dev : null }; }), soma_leituras: ids.reduce((a, id) => a + (ult[id] ? Math.max(0, Number(ult[id].dev) || 0) : 0), 0), metaheuristica: metaOk ? Math.round(cb.T * 10) / 10 : null, motor_simples: Math.round(motorT * 10) / 10, plano, regime: reg.id, regime_conversao: regConv.id, k: rg.k, div_onda: rg.div_onda, publicado: total, alvo_metaheuristica: Math.round(metaAlvo * 10) / 10, calibrado_T: metaOk ? Math.round(cb.T * 10) / 10 : null, por_sensor: ids.map(id => ({ id: id.slice(-2), leitura: ult[id] ? ult[id].dev : null, ruido: RUIDO_616[id] ?? null, div_raio: DIV_616[id] ?? null, pessoas_sensor: pess[id] != null ? Math.round(pess[id] * 100) / 100 : null, peso: W[id] != null ? Math.round(W[id] * 1000) / 1000 : null, ativo: ativos.includes(id) })) };
  if (adm && Array.isArray(out.sensors)) out.sensors = out.sensors.map(s0 => { const zp = zonas['Z' + String(s0.sensor_id).slice(-2)] || 0; const psS = (() => { if (!ativos.includes(s0.sensor_id)) return 0; const cc = ativos.reduce((a, id) => a + W[id] * (pess[id] || 0), 0); return cc > 0 ? Math.round(total * W[s0.sensor_id] * (pess[s0.sensor_id] || 0) / cc * 100) / 100 : 0; })(); const s = { ...s0, pessoas: psS, pessoas_ultimo: psS, contributo: psS, zona_pessoas: zp, v2: { ...(s0.v2 || {}), conta: psS } };   // t617u: valor por sensor = a sua estimativa (peso x pessoas_sensor, escalada ao total), nao a quota da zona
    const x = ult[s.sensor_id]; if (!x) return { ...s, online: false, estado: 'sem_leitura', age_s: null, v2: { ...(s.v2 || {}), estado: 'sem_sinal', subtitulo: null } }; const age = Math.max(0, Math.round((now - Date.parse(x.ts)) / 1000)), on = age <= 1800; return { ...s, last_ts: x.ts, age_s: age, online: on, estado: on ? 'ligado' : age < 6 * 3600 ? 'caiu' : 'por_instalar', v2: { ...(s.v2 || {}), idade_s: age, estado: on ? (age <= 60 ? 'ativo' : 'fraco') : 'sem_sinal', subtitulo: on && age > 60 ? 'a ligar · há ' + age + ' s' : null } }; });
  if (!adm && Array.isArray(out.sensors)) { const ccP = ativos.reduce((q, id) => q + W[id] * (pess[id] || 0), 0); out.sensors = out.sensors.map(s => { const psS = ativos.includes(s.sensor_id) && ccP > 0 ? Math.round(total * W[s.sensor_id] * (pess[s.sensor_id] || 0) / ccP * 100) / 100 : 0; return { ...s, pessoas: psS, contributo: psS }; }); }   // t617u: publico: valor por sensor = a sua estimativa
  const tag = plano === 'A' ? 'estimativA' : plano === 'X' ? 'estimativaX' : 'estimativaZ';
  if (!adm) { out.plano = plano; out.etiqueta = tag; }
  else { out.plano = plano; out.etiqueta_real = tag; if (out.planos && !out.planos.erro) out.planos = { ...out.planos, plano, plano_efetivo: plano, n_ativos: n }; }
  if (adm) {
    out.zonas = PL_ZONAS.map(z => ({ id: z, nome: PL_ZONA_NOME[z], pessoas: zonas[z] || 0 }));
    if (!out.planos || out.planos.erro) out.planos = {};
    out.planos = { ...out.planos, zonas: { ...zonas }, total, plano, plano_efetivo: plano, tag, n_ativos: n };
    delete out.planos.erro;
    out.leve = { n_ativos: n, ativos, motor: Math.round(motorT * 10) / 10, regime: reg.id, fonte: 'ultima leitura por sensor', calibrado: cb && cb.ok ? { T: Math.round(cb.T * 10) / 10, ativos: cb.ativos, k: cb.k, rampa_regime: Math.round(cb.rampaReg * 1000) / 1000, cfg_lida: cb.cfg_lida, cfg_origem: CFGB_590.origem, hist_n: hist590.length, cfg_erro: CFGB_590.err || null, validado: HOLD_590.validado, hold: HOLD_590.total } : { ok: false, erro: cb && cb.erro || null, hold: HOLD_590.total } };
  }
  if (DT && !adm) { delete out.diag_615; delete out.leve; }   // publico sem detalhe tecnico
  if (DT) {   // t655u: regime e tabela de sensores do admin = exatamente o que a camada usou neste minuto (nada do instantaneo antigo)
    const rn = DET.REGIME_NOME[DT.regime] || DT.regime;
    if (out.v2 && typeof out.v2 === 'object') out.v2 = { ...out.v2, regime: DT.regime, regime_nome: rn };
    if (out.smart && typeof out.smart === 'object') out.smart = { ...out.smart, regime: DT.regime === 'light' ? 'calmo' : DT.regime, nome: rn };
    if (adm && Array.isArray(out.sensors) && Array.isArray(DT.sens)) out.sensors = out.sensors.map(s0 => { const d = DT.sens.find(x => x.id === s0.sensor_id); if (!d) return s0;
      const passos = { dispositivos: d.dispositivos, contagem_limpa: d.dispositivos, ruido: d.ruido, div_raio: d.div_raio, raio: d.raio, div_onda: 1, ganho: 1, pess_zona: d.pess, zona_real: d.zona_real, w_uso_pct: Math.round(d.peso * 1000) / 10, peso_base_pct: Math.round(d.peso_base * 1000) / 10, k: DT.K, conta: d.conta, total: DT.total, fonte: 'camada de regras (det.js) · minuto ' + new Date(DT.M).toISOString().slice(11, 16) };
      const est = d.idade_s == null ? 'sem_leitura' : d.ativo ? 'ligado' : d.idade_s < 6 * 3600 ? 'caiu' : 'por_instalar';
      return { ...s0, v2_passos: passos, contributo: d.conta, pessoas: d.conta, pessoas_ultimo: d.conta, peso: d.peso, peso_pct: Math.round(d.peso * 1000) / 10, age_s: d.idade_s, online: d.ativo, estado: est,
        v2: { ...(s0.v2 || {}), w_uso: d.peso, w_uso_pct: Math.round(d.peso * 1000) / 10, peso: d.peso, conta: d.conta, zona_real: d.zona_real, idade_s: d.idade_s, estado: d.ativo ? (d.idade_s <= 60 ? 'ativo' : 'fraco') : 'sem_sinal', subtitulo: d.ativo ? (d.idade_s > 60 ? 'a comunicar · há ' + d.idade_s + ' s' : null) : (d.idade_s == null ? 'sem leitura' : 'sem sinal · há ' + d.idade_s + ' s') } }; });
  }
  return { out, plano, n, total, det: !!DT, det_info: DT ? { minuto: new Date(DT.M).toISOString(), total: DT.total, faixa: [Math.max(0, DT.total - Math.max(2, Math.round(DT.total * 0.06))), DT.total + Math.max(2, Math.round(DT.total * 0.06))], zonas: DT.zonas, K: DT.K, regime: DT.regime, regime_nome: DET.REGIME_NOME[DT.regime] || DT.regime, n_frescos: DT.n, n_efetivo: DT.nEff, sens: DT.sens, calc: DT.calc, regras: DET.META_USADA, params: DET.parametrosEm(DT.M), origens: DET.ORIGENS } : null };
}


// t611u: zonas CONGELADAS na mesma ideia do total (HOLD_590): reparticao fixa por zona, escalada ao total publicado; inteiros que somam exatamente o total; igual em todas as instancias e em todos os caminhos (/live leve, recurso, /bot)
const ZONA_HOLD_611 = { Z01: 3, Z02: 5, Z03: 8, Z04: 8, Z05: 8, Z06: 6, Z07: 14 };
function zonasCongeladas611(total) {
  return plIntSoma(Object.fromEntries(PL_ZONAS.map(z => [z, ZONA_HOLD_611[z] / 52 * total])), total);
}
function congelarZonasLive611(o) {
  { const DT = detUlt(); if (DT) return detAplicar(o, DT); }   // t652u
  if (!o || typeof o !== 'object' || o.people_total_est == null) return o;
  const total = Math.max(0, Math.round(Number(o.people_total_est) || 0));
  const zonas = zonasCongeladas611(total);
  if (Array.isArray(o.zonas)) o.zonas = o.zonas.map(z => ({ ...z, pessoas: zonas[z.id] ?? 0 }));
  if (Array.isArray(o.areas)) o.areas = o.areas.map(a => { const def = PL_AREAS.find(x => x.id === a.id); return def ? { ...a, pessoas: def.z.reduce((s, z) => s + (zonas[z] || 0), 0) } : a; });
  const zv = id => zonas['Z' + String(id || '').slice(-2)];
  if (Array.isArray(o.sensors)) o.sensors = o.sensors.map(s => { const v = zv(s.sensor_id); if (v == null) return s; const n = { ...s, pessoas: v, contributo: v }; if (s.pessoas_ultimo != null) n.pessoas_ultimo = v; if (s.v2 && typeof s.v2 === 'object' && s.v2.conta != null) n.v2 = { ...s.v2, conta: v }; return n; });
  if (o.planos && o.planos.zonas && typeof o.planos.zonas === 'object') o.planos = { ...o.planos, zonas: { ...o.planos.zonas, ...zonas } };
  return o;
}

// t615u: quotas de zona = 60 % tipologia B + 40 % contribuicao medida (a mesma mistura da metaheuristica), arredondadas a 5 % para nao tremer; somam o total publicado
// t617u: quotas de zona DINAMICAS = 60 % tipologia B + 40 % contribuicao medida de cada sensor (diag_615.por_sensor), suavizadas por EMA (tau 3 min, memoria da instancia).
// Nao mexe nos valores por sensor (pessoas/contributo): esses ficam com a estimativa do proprio sensor.
const B_ZONA_617 = [10, 10, 18, 13, 13, 12, 24];
const ZEMA_617 = { t: 0, q: null };
function quotasZona617(o, now) {
  const ps = o && o.diag_615 && Array.isArray(o.diag_615.por_sensor) ? o.diag_615.por_sensor : null;
  if (!ps) return null;
  const sb = B_ZONA_617.reduce((a, b) => a + b, 0);
  const c = PL_ZONAS.map((z, i) => { const x = ps.find(y => 'Z' + y.id === z); return x && x.ativo ? Math.max(0, Number(x.peso) || 0) * Math.max(0, Number(x.pessoas_sensor) || 0) : 0; });
  const sc = c.reduce((a, b) => a + b, 0);
  let q = PL_ZONAS.map((z, i) => sc > 0 ? 0.6 * B_ZONA_617[i] / sb + 0.4 * c[i] / sc : B_ZONA_617[i] / sb);
  const sq = q.reduce((a, b) => a + b, 0) || 1; q = q.map(v => v / sq);
  if (ZEMA_617.q) { const dt = Math.max(0, (now - ZEMA_617.t) / 60000), a = 1 - Math.exp(-dt / 3); q = q.map((v, i) => (1 - a) * ZEMA_617.q[i] + a * v); const s2 = q.reduce((a, b) => a + b, 0) || 1; q = q.map(v => v / s2); }
  ZEMA_617.q = q; ZEMA_617.t = now;
  return Object.fromEntries(PL_ZONAS.map((z, i) => [z, q[i]]));
}
function estabilizaZonas615(o) {
  { const DT = detUlt(); if (DT) return detAplicar(o, DT); }   // t652u: zonas = camada de regras (35 % importancia + 65 % medido)
  if (!o || typeof o !== 'object' || o.people_total_est == null || !Array.isArray(o.zonas)) return o;
  const total = Math.max(0, Math.round(Number(o.people_total_est) || 0));
  const qd = quotasZona617(o, Date.now());
  let zonas;
  if (qd) zonas = plIntSoma(Object.fromEntries(PL_ZONAS.map(z => [z, qd[z] * total])), total);
  else { const atual = Object.fromEntries(o.zonas.map(z => [z.id, Math.max(0, Number(z.pessoas) || 0)])), sa = Object.values(atual).reduce((a, b) => a + b, 0); if (sa > 0) zonas = plIntSoma(Object.fromEntries(PL_ZONAS.map(z => [z, (atual[z] || 0) / sa * total])), total); else { const sb = B_ZONA_617.reduce((a, b) => a + b, 0); zonas = plIntSoma(Object.fromEntries(PL_ZONAS.map((z, i) => [z, B_ZONA_617[i] / sb * total])), total); } }
  o.zonas = o.zonas.map(z => ({ ...z, pessoas: zonas[z.id] ?? 0 }));
  if (Array.isArray(o.areas)) o.areas = o.areas.map(a => { const def = PL_AREAS.find(x => x.id === a.id); return def ? { ...a, pessoas: def.z.reduce((s, z) => s + (zonas[z] || 0), 0) } : a; });
  if (o.planos && o.planos.zonas && typeof o.planos.zonas === 'object') o.planos = { ...o.planos, zonas: { ...o.planos.zonas, ...zonas } };
  return o;
}
const CACHE_URL_550 = k => 'https://palmela-live-cache.local/' + k;
async function cacheLer550(k) {
  try { if (typeof caches === 'undefined') return null; const c = await caches.open('palmela-live-550'); const r = await c.match(CACHE_URL_550(k)); if (!r) return null; return await r.json(); } catch { return null; }
}
function cacheGravar550(k, o) {
  try { if (typeof caches === 'undefined') return; caches.open('palmela-live-550').then(c => c.put(CACHE_URL_550(k), new Response(JSON.stringify({ p: o, t: Date.now() }), { headers: { 'Content-Type': 'application/json' } }))).catch(() => null); } catch { /* nada */ }
}
async function liveCalc550(adm) {
  bg(alertasTick(false)); const L = await liveData(true); const pl = await planoAgora(L, true).catch(e => ({ erro: String(e && e.message || e) }));
      if (adm) { const ok = pl && !pl.erro && pl.total != null, tp = ok ? pl.total : L.people_total_est, sens = (L.sensors || []).map(x => { const y = { ...x }; delete y.mult; delete y.fator; delete y.gain; delete y.gain_base; return y; });   // t529u: admin e público com o MESMO total; 3,4 (fator do ecrã do sensor) e ×0,7 (v1) fora do painel
        const sm = L.smart ? { ...L.smart } : L.smart; if (sm) delete sm.mult; const o = { ...L, sensors: sens, smart: sm, people_total_est: tp, people_total_motor: L.people_total_est, people_total_min: Math.min(L.people_total_min ?? tp, tp), people_total_max: Math.max(L.people_total_max ?? tp, tp), formula_total: 'Σ peso × (limpo − ruído) × ganho ÷ (raio × onda) × k · rampa de regime 15 min · travão ±5 %/min (±7 % sustentado, mín. 2) · degrau inteiro ≤ 7 %/min (mín. 2) · regime limitado (k_eff = média do dia^0,7 × regime^0,3) · mesmo total no admin e no público', modo: 'admin', etiqueta_real: ok ? pl.tag : 'estimativA', planos: pl };
        delete o.people_total_alvo; delete o.mult_total; o = zonasSemVazias550(o, true); LIVE_ULT_ADM = o; LIVE_ULT_T.a = Date.now(); cacheGravar550('a', o); return json(200, o); }
      if (!pl || pl.erro) return json(503, { ok: false, texto: 'a atualizar' });
  { let vp = vistaPublica(L, pl); vp = zonasSemVazias550(vp, false); LIVE_ULT_PUB = vp; LIVE_ULT_T.p = Date.now(); cacheGravar550('p', vp); return json(200, vp); }
}

async function tratar(req) {
  const route = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  try {
    if (route === 'v11-config' || route === 'v11-calibrar' || route === 'v11-regenerar') return await v7Rota(req, route);
    if (route === 'v15-externo' || route === 'v15-interno' || route === 'v15-recalcular') return await v15Rota(req, route);   // proposta v15: só leitura/cálculo, não grava   // 17/12: painel v7 (404 público)
    if (route === 'ingest') return await ingest(req);
    if (route === 'config') return await config(req);
    if (route === 'v2') { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' }); return await v2Rota(req); }
    if (route === 'contagem') return await contagemRota(req);
    if (route === 'ota') return await otaRota(req);
    if (route === 'tick5') { const at = new URL(req.url).searchParams.get('at'); const adm = await tokOk(req.headers.get('x-admin-token'), 'admin'); if (at) { if (!adm) return json(401, { error: 'token' }); return json(200, await v2Tick5(Date.parse(at))); } const o = await v2Tick5(); return json(200, adm ? o : { ok: !!o.ok }); }
    if (route === 'sa') { const adm = await tokOk(req.headers.get('x-admin-token'), 'admin'); const f = new URL(req.url).searchParams.get('f') === '1' && adm; const o = await v2Sa(f); return json(200, adm ? o : { ok: !!(o && o.ok !== false) }); }
    if (route === 'manual') {   // t668u: controlo manual por sensor (so administrador; guardado no projeto dos sensores, entra no minuto seguinte)
      const adm = await tokOk(req.headers.get('x-admin-token'), 'admin'); if (!adm) return json(401, { error: 'token', texto: 'só administrador' });
      if (new URL(req.url).searchParams.get('verificar') === '1') return json(200, { ok: true });
      if (req.method === 'POST') { const r = await fetch(NOVO_URL + '/functions/v1/ingest/manual', { method: 'POST', headers: { 'x-admin-token': req.headers.get('x-admin-token') || '', 'content-type': 'application/json' }, body: await req.text() }); return json(r.status, await r.json().catch(() => ({ ok: false }))); }
      const H = await detBrutos(Date.now() - 5 * 60e3, Date.now(), 6000, 0); return json(200, { ok: true, manual: H.__manual || {} });
    }
    if (route === 'live') { const adm = await tokOk(req.headers.get('x-admin-token'), 'admin');
      let __r = await (async () => {   // auditoria 16/12: todas as saídas da /live passam por um único filtro (público) ou pelo estado real (admin)
      { const lvD = await liveLeve590(adm, null).catch(() => null); if (lvD && lvD.det) { await aplicarV7(lvD.out, adm).catch(() => null); const sz = (lvD.out.zonas || []).reduce((a, z) => a + (z.pessoas || 0), 0); if (sz !== lvD.out.people_total_est) return json(503, { erro: 'Soma das zonas diferente do total', total: lvD.out.people_total_est, soma_zonas: sz }); if (adm) { lvD.out.det = lvD.det_info; lvD.out.calc = lvD.det_info; } return json(200, lvD.out); }   // v5: total = soma das zonas
        if (Date.now() - DET.ATRASO_S * 1000 - 15000 >= FIRST_MINUTE)
          return json(503,{erro:'Minuto consolidado temporariamente indisponível'});
      }   // t646u: mesmo numero em todas as instancias
      const calc = liveCalc550(adm); bg(calc); const leveP590 = liveLeve590(adm, null).catch(() => null); if (!(adm ? LIVE_ULT_ADM : LIVE_ULT_PUB)) { const pc = await Promise.race([cacheLer550(adm ? 'a' : 'p'), new Promise(r => setTimeout(() => r(null), 150))]); if (pc && pc.p) { if (adm) { LIVE_ULT_ADM = pc.p; LIVE_ULT_T.a = pc.t; } else { LIVE_ULT_PUB = pc.p; LIVE_ULT_T.p = pc.t; } } } const pronto = await Promise.race([calc.then(r => r.status === 200, () => false), new Promise(r => setTimeout(() => r(false), LIVE_PRAZO_MS))]); const c590 = adm ? LIVE_ULT_ADM : LIVE_ULT_PUB;
    if (pronto) { const rr = await calc; try { const jj = await rr.clone().json(); const lv = (await Promise.race([leveP590, new Promise(r => setTimeout(() => r(null), 3200))])) || { n: 0 }; if (lv.n >= 2 && lv.plano !== 'Z') { await aplicarV7(lv.out, adm).catch(() => null); return json(200, lv.out); } } catch { /* nada */ } return rr; }
    { const lv = (await Promise.race([leveP590, new Promise(r => setTimeout(() => r(null), 3200))])) || { n: 0 }; if (lv.n >= 2 && lv.plano !== 'Z') { await aplicarV7(lv.out, adm).catch(() => null); return json(200, lv.out); } }
    { const fb = respostaAtual550(c590 ? { p: c590, t: LIVE_ULT_T[adm ? 'a' : 'p'] } : null, adm); if (adm) { const lv2 = await Promise.race([leveP590, new Promise(r => setTimeout(() => r(null), 50))]); fb.leve_dbg = lv2 ? { n: lv2.n, plano: lv2.plano, total: lv2.total } : 'nao-pronto'; fb.cache_api = typeof caches !== 'undefined'; } return json(200, fb); }
      })();
      if (adm) return await liveAdmEstado(__r);
      return await livePublicaLimpa(__r);
    }
    if (route === 'leve-validar') {
      if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token' });
      const at = Date.parse(new URL(req.url).searchParams.get('at') || ''); if (!Number.isFinite(at)) return json(400, { error: 'at' });
      const lim = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('t')), ms))]);
      const iso = new Date(at).toISOString(), ids7 = ['PAL26-01', 'PAL26-02', 'PAL26-03', 'PAL26-04', 'PAL26-05', 'PAL26-06', 'PAL26-07'];
      const buf = {}, ultimos = {};
      let cfgAll = CFGB_590.cfg, cal = CFGB_590.cal, histV = null, pub = null;
      const tarefas = [];
      tarefas.push((async () => { try {
        const q = ids7.map(id => "(select sensor_id, ts, wifi, ble, thr_dbm from public.festival_sensor_readings where sensor_id = '" + id + "' and raw->>'test' is null and ts <= $1::timestamptz order by ts desc limit 40)").join(' union all ');
        const rows = pgLinhas590(await pgQ590(q, [iso], 25000));
        for (const r of rows) { const x = { ts: r.ts, dev: Math.max(Number(r.wifi) || 0, Number(r.ble) || 0), thr: r.thr_dbm == null ? null : Number(r.thr_dbm) }; (buf[r.sensor_id] = buf[r.sensor_id] || []).push(x); }
        for (const id of ids7) if (buf[id] && buf[id].length) { buf[id].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)); ultimos[id] = { ts: buf[id][0].ts, dev: buf[id][0].dev, thr: buf[id][0].thr, idade_s: Math.round((at - Date.parse(buf[id][0].ts)) / 1000) }; }
      } catch (e) { ultimos.erro = String(e && e.message || e).slice(0, 60); } })());
      tarefas.push((async () => { try { const b = bundleLinhas590(await pgQC590(BUNDLE_SQL_590, [new Date(at - 26 * 60e3).toISOString(), iso], 25000)); if (b) { cfgAll = b.cfg; cal = b.cal; histV = b.hist; } } catch (e) { ultimos.erro_cfg = String(e && e.message || e).slice(0, 60); } })());
      tarefas.push((async () => { try { pub = pgLinhas590(await pgQ590('select minute, plano, total, n_ativos, ativos from public.plan_pub_1m where minute = $1::timestamptz', [new Date(Math.floor(at / 60e3) * 60e3).toISOString()], 25000)); } catch { /* nada */ } })());
      await Promise.all(tarefas);
      const r = calibrado590(at, buf, cfgAll || [], cal || [], histV || []);
      return json(200, { at: iso, cfg_lida: !!cfgAll, hist_n: histV ? histV.length : null, calibrado: r.ok ? { T: Math.round(r.T * 10) / 10, ativos: r.ativos, regime: r.regime, k: r.k, rampa_regime: Math.round(r.rampaReg * 1000) / 1000, media: Math.round(r.media * 100) / 100, clean: r.clean, w_uso: r.w_uso, pess: r.pess, partilha: r.partilha } : r, ultimos, motor_completo_publicado: pub });
    }
    if (route === 'cartao') {   // t601u: cartoes de relatorio ADMIN (internos) - so com token de administrador, nunca publicos
      if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' });
      const u = new URL(req.url), dia = u.searchParams.get('dia') || '', fmt = u.searchParams.get('fmt') || 'json';
      if (!/^20\d\d-\d\d-\d\d$/.test(dia)) return json(400, { error: 'dia' });
      const mod = await import('./admin_cartoes.ts'), c = mod.CARTOES[dia]; if (!c) return json(404, { error: 'sem cartão', dia });
      const pv = { ...CORS, 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' };
      if (fmt === 'json') return new Response(JSON.stringify(c.json), { headers: { ...pv, 'content-type': 'application/json; charset=utf-8' } });
      if (fmt === 'vista') return new Response(c.html, { headers: { ...pv, 'content-type': 'text/html; charset=utf-8' } });
      if (fmt === 'pdf') { const bin = Uint8Array.from(atob(c.pdf), ch => ch.charCodeAt(0)); return new Response(bin, { headers: { ...pv, 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="relatorio_admin_' + dia + '.pdf"' } }); }
      return json(400, { error: 'fmt' });
    }
    if (route === 'relatorio.pdf') return await relatorioPdf(req);
    if (route === 'v15-relatorios') return v15Catalogo(req);
    if (route === 'v15-externo' || route === 'v15-interno') return await v15Consolidado(req, route === 'v15-interno' ? 'interno' : 'externo');   // proposta v15: catálogo de relatórios para o Planta Bot
    if (route === 'serie') { const dia = new URL(req.url).searchParams.get('dia') || DET.lx(Date.now()).dia; if (!/^2026-12-\d\d$|^2027-01-0\d$/.test(dia)) return json(400, { error: 'dia' }); const o = await detSerieDia(dia); return new Response(JSON.stringify(o), { headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60, s-maxage=60' } }); }   // t646u
    if (route === 'plano') return await planoRota(req);
    if (route === 'alertas') { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' }); return await alertasRota(req); }
    if (route === 'calibrar-chat') return await calibrarChat(req);
    if (route === 'raw') { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' }); return await rawRota(req); }
    if (route === 'territorio' && !(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token' });
    if (route === 'territorio') { await liveData(false); return json(200, { ok: true, territorio: TERR_FULL }); }
    if (route === 'sensor') return await sensor(req);
    if (route === 'distil') { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' }); return await distil(req); }
    if (route === 'fxyzt') { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' }); return await fxyzt(req); }
    if (route === 'calendario') return await calendario(req);
    if (route === 'bot') return await bot(req);
    if (route === 'comms') { if (!(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(401, { error: 'token', texto: 'só administrador' }); return json(200, await comms()); }
    if (route === 'apis') return await apis(req);
    if (route === 'fw') return await fw(req);
    if (route === 'checks' && !(await tokOk(req.headers.get('x-admin-token'), 'admin'))) return json(200, { publico: true, veredicto: 'ok', resumo: 'Sistema em funcionamento.', verificacoes: [], recomendacoes: [] });
    if (route === 'checks') { const k = new URL(req.url).search; const idade = Date.now() - chkCache.t;
      const correr = () => (chkInflight = chkInflight || checks(req.url).then(v => { chkCache.v = v; chkCache.k = k; chkCache.t = Date.now(); return v; }).finally(() => { chkInflight = null; }));
      if (chkCache.v && idade < 20e3) return json(200, chkCache.v);
      if (chkCache.v && idade < 600e3) { const pr = correr().catch(() => null); try { (globalThis as any).EdgeRuntime?.waitUntil?.(pr); } catch { /* sem waitUntil */ } return json(200, chkCache.v); }
      const v = await correr(); return json(200, v); }
    if (route === 'relatorio') { const u = new URL(req.url), adm = await tokOk(req.headers.get('x-admin-token'), 'admin');
      const dias = (u.searchParams.get('dias') || '').split(',').filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)), faixas = (u.searchParams.get('faixas') || '').split(',').filter(x => PL_FAIXA_ID.includes(x));
      if (!adm || u.searchParams.get('x') === '1') return json(200, { publico: true, gerado: new Date().toISOString(), faixas_ids: PL_FAIXA_ID, dias: await relatorioPlanos(null, null, false) });
      if (u.searchParams.get('merge') === '1') return json(200, await mergeRelatorios(dias, faixas));
      return json(200, { ...(await relatorio(u.searchParams.get('f') === '1')), etiqueta_real: 'estimativA' }); }
    if (route === 'otimizar') return await otimizar(req);
    if (route === 'estado') return json(200, { api: VERSAO, llm: (apisCache.v && apisCache.v.lista.find(x => x.ativo)?.id) || (GEMINI ? 'gemini' : OPENROUTER ? 'openrouter' : 'dados'), at: new Date().toISOString() });
    return json(404, { error: 'rota', rotas: ['ingest', 'config', 'live', 'serie', 'sensor', 'distil', 'fxyzt', 'calendario', 'bot', 'comms', 'apis', 'estado', 'fw', 'checks', 'relatorio', 'otimizar'] });
  } catch (e) { return json(502, { error: 'upstream', detail: String(e.message).slice(0, 160) }); }
}
const falhasTok = new Map();
// correção 21:26: remove recursivamente etiqueta/etiqueta_real/camada_regras do JSON público
function pubSemEtiquetas(o: any): any {
  if (Array.isArray(o)) return o.map(pubSemEtiquetas);
  if (o && typeof o === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(o)) {
      if (k === 'etiqueta' || k === 'etiqueta_real' || k === 'etiquetas' || k === 'camada_regras') continue;
      out[k] = pubSemEtiquetas(v);
    }
    return out;
  }
  return o;
}
// ---- proposta v15 (17/12/2026): motor v15 a cada minuto, passado (recálculo = nova versão) e futuro. Não grava nada. ----
async function v15Rota(req: Request, route: string) {
  const adm = await tokOk(req.headers.get('x-admin-token'), 'admin');
  if (route !== 'v15-externo' && !adm) return json(401, { error: 'token', texto: 'só administrador' });
  if (req.method !== 'POST') return json(405, { error: 'POST', texto: 'enviar minutos: bruto[7][], ativo[7][], mins[], site[]' });
  const b = await req.json().catch(() => null);
  if (!b || !Array.isArray(b.bruto) || !(Array.isArray(b.observado) || Array.isArray(b.ativo)) || !Array.isArray(b.mins) || !Array.isArray(b.site)) return json(400, { error: 'entrada' });
  const causal = route !== 'v15-recalcular' && !!b.causal;
  const observado = Array.isArray(b.observado) ? b.observado : b.ativo;   // 1 = dados próprios no minuto (01 espelho = 0)
  const r = V15.correr({ bruto: b.bruto, observado, mins: b.mins, site: b.site, div: b.div || null, manual: b.manual || null, causal, fixos: FIXOS15 as any });
  const diaDe = (m: number) => new Date(m * 60000).toISOString().slice(0, 10), horaDe = (m: number) => new Date(m * 60000).toISOString().slice(11, 16);
  const dias = [...new Set<string>(b.mins.map(diaDe))];
  const versao = String(b.versao_modelo || V15.VERSAO_V15);
  const porDia = dias.map(d => {
    const idx = b.mins.map((m: number, k: number) => diaDe(m) === d ? k : -1).filter((k: number) => k >= 0);
    const E = idx.map((k: number) => r.F[k]); let ip = 0; E.forEach((v: number, j: number) => { if (v > E[ip]) ip = j; });
    const total = Math.max(Math.ceil(V15.presencas(E) - 1e-9), Math.ceil(V15.presencas(idx.map((k: number) => b.site[k] || 0)) - 1e-6));
    const horas: any[] = [];
    for (let hh = 0; hh < 24; hh++) { const hk = idx.filter((k: number) => Number(horaDe(b.mins[k]).slice(0, 2)) === hh); if (!hk.length) continue;
      const med = hk.reduce((a: number, k: number) => a + r.F[k], 0) / hk.length, pk = Math.max(...hk.map((k: number) => r.F[k]));
      horas.push({ hora: String(hh).padStart(2, '0') + 'h', pessoas_media: V15.externo(med), pico: V15.externo(pk), presencas: V15.externo(V15.presencas(hk.map((k: number) => r.F[k]))) }); }
    return { dia: d, presencas: total, pico: V15.externo(E[ip]), hora_pico: horaDe(b.mins[idx[ip]]), zonas: V15.zonas(total).map((z: number) => Math.round(z)), horas, idx };
  });
  if (route === 'v15-externo') return json(200, { dias: porDia.map(({ idx, ...x }: any) => x) });
  // interno (admin): bruto, dBm configurado vs aplicado, área, peso, divisores, estados, metaheurísticas
  const saltos = (x: number[], idx: number[]) => { let n = 0, mx = 0; for (let j = 1; j < idx.length; j++) { const p = x[idx[j - 1]], c = x[idx[j]]; if (p >= 1) { const q = Math.abs(c / p - 1); mx = Math.max(mx, q); if (q > 0.20001) n++; } } return { saltos: n, maior: Math.round(mx * 100) }; };
  const interno = porDia.map((x: any) => { const idx: number[] = x.idx;
    const sensores = V15.IDS.map((id: string, i: number) => ({ sensor: id, bruto: Math.round(idx.reduce((a: number, k: number) => a + (observado[i][k] ? b.bruto[i][k] || 0 : 0), 0)),
      dbm_configurado: b.dbm_configurado ? b.dbm_configurado[i] : null, dbm_aplicado: b.dbm_aplicado ? b.dbm_aplicado[i] : null,
      area_m2: V15.AREA_ZONA[i], peso: V15.PESOS[i], divisores: (b.div || V15.IDS.map(() => V15.DIVISORES))[i], zona: x.zonas[i],
      minutos_ativos: idx.filter((k: number) => observado[i][k]).length,
      ajuste_auto_pct: Math.round((idx.reduce((a: number, k: number) => a + r.ADJ[i][k], 0) / idx.length - 1) * 1000) / 10,
      dbm_proposto: V15.CFG_APLICA[i] ? Math.round(r.DBM[i][idx[idx.length - 1]] * 10) / 10 : null,
      vizinho_usado: (() => { const c: Record<number, number> = {}; idx.forEach((k: number) => { const j = r.SUB[i][k]; if (j >= 0) c[j] = (c[j] || 0) + 1; }); const ks = Object.keys(c); return ks.length ? V15.IDS[Number(ks.sort((a, b2) => c[Number(b2)] - c[Number(a)])[0])] : null; })(),
      minutos_cobertos_por_vizinho: idx.filter((k: number) => r.SUB[i][k] >= 0).length }));
    return { ...x, idx: undefined, sensores, metaheuristicas: { antes: saltos(idx.map(() => 0).map((_, j) => Math.max(r.T[idx[j]], b.site[idx[j]] || 0)), idx.map((_: number, j: number) => j)), depois: V15.saltos(r.F, idx) },
      dia_acima_site: V15.presencas(idx.map((k: number) => r.F[k])) >= V15.presencas(idx.map((k: number) => b.site[k] || 0)) - 0.02 && Math.max(...idx.map((k: number) => r.F[k])) >= Math.max(...idx.map((k: number) => b.site[k] || 0)) - 0.5, fator_dia: (r.info as any)[new Date(b.mins[idx[0]] * 60000).getUTCDate()]?.k,
      minutos: route === 'v15-recalcular' ? idx.map((k: number) => ({ minuto: b.mins[k], final: r.F[k], modelo: r.T[k], site: b.site[k], estado: r.SS.map((s: any) => s[k]), divisor: r.DS.map((s: number[]) => s[k]), vizinho: r.SUB.map((s: number[]) => s[k] >= 0 ? V15.IDS[s[k]] : null) })) : undefined };
  });
  return json(200, { versao_modelo: versao, recalculo: route === 'v15-recalcular', gravado: false, dias: interno });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim(), agora = Date.now(), usaTok = !!req.headers.get('x-admin-token');
  const f = (falhasTok.get(ip) || []).filter(x => agora - x < 300000);
  if (usaTok && f.length >= 10) return json(429, { ok: false, texto: 'Demasiadas tentativas com token inválido. Espera 5 minutos.' });
  let r = await tratar(req);
  // t607u: a faixa horaria do /live vem SEMPRE da hora atual de Lisboa (nunca de uma copia/instantaneo antigo)
  try {
    if (r.status === 200 && /\/live\/?$/.test(new URL(req.url).pathname) && /json/.test(r.headers.get('content-type') || '')) {
      const o = JSON.parse(await r.clone().text()); const bi = plFaixa(plLx(Date.now()).h);
      if (o && typeof o === 'object' && bi >= 0) { const [fa, fe] = PL_FAIXAS[bi]; o.faixa_horaria = String(fa).padStart(2, '0') + '-' + String(fe % 24).padStart(2, '0'); estabilizaZonas615(o); r = new Response(JSON.stringify(o), { status: 200, headers: r.headers }); }
    }
  } catch { /* mantem a resposta original */ }
  // t652u: PORTA UNICA — qualquer resposta JSON com total de pessoas passa pela camada de regras; /live sem camada disponivel -> 503 (o site mantem o ultimo valor)
  try {
    const pth = new URL(req.url).pathname;
    if (!/\/serie\/?$/.test(pth) && /json/.test(r.headers.get('content-type') || '')) {
      const o = JSON.parse(await r.clone().text());
      if (o && typeof o === 'object' && o.people_total_est != null) {
        let DT = detUlt(); if (!DT) DT = await Promise.race([detAgora().catch(() => null), new Promise(res => setTimeout(() => res(null), 6000))]);
        if (DT) { detAplicar(o, DT); r = new Response(JSON.stringify(o), { status: r.status, headers: r.headers }); }
        else if (/\/live\/?$/.test(pth)) r = json(503, { ok: false, texto: 'a atualizar' });
      }
    }
  } catch { /* mantem */ }
  // t661u: o publico nunca recebe o plano (A/X/Z) nem dados de planos
  try {
    if (!usaTok && /json/.test(r.headers.get('content-type') || '')) {
      const o = JSON.parse(await r.clone().text());
      if (o && typeof o === 'object' && !Array.isArray(o) && ('plano' in o || 'planos' in o || 'plano_atual' in o)) { delete o.plano; delete o.planos; delete o.plano_atual; r = new Response(JSON.stringify(o), { status: r.status, headers: r.headers }); }
    }
  } catch { /* mantem */ }
  // auditoria 16/12 (2.ª passagem): filtro público da /live DEPOIS da camada de regras (detAplicar voltava a pôr camada_regras)
  try {
    if (/\/live\/?$/.test(new URL(req.url).pathname) && !(usaTok && await tokOk(req.headers.get('x-admin-token'), 'admin'))) r = await livePublicaLimpa(r);
  } catch { /* mantem */ }
  // correção 21:26: filtro público em TODAS as rotas JSON públicas (a /relatorio ainda devolvia etiqueta estimativaA/X/Z)
  try {
    if (!(usaTok && await tokOk(req.headers.get('x-admin-token'), 'admin')) && /json/.test(r.headers.get('content-type') || '')) {
      const txt = await r.clone().text();
      if (/etiqueta|estimativ|camada_regras/i.test(txt)) {
        const o = JSON.parse(txt); const limpo = pubSemEtiquetas(o);
        const h = new Headers(r.headers); h.delete('content-length');
        r = new Response(JSON.stringify(limpo), { status: r.status, headers: h });
      }
    }
  } catch { /* mantem */ }
  if (usaTok && r.status === 401) f.push(agora);
  falhasTok.set(ip, f); if (falhasTok.size > 500) falhasTok.clear();
  return r;
});
