import {POSTS, comfortOf} from './world.js';
import {FLOW_KEYS, defaultFlows, saveFlows, flowsFromParam, refreshMeteo, snapshot, dirIndex, aqIndex, db} from './flows.js';
import {createI18n} from './i18n.js';
import {createScene} from './scene.js';

const API = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela';
const TZ = 'Europe/Lisbon';
const i18n = createI18n('pt');
const t = (k, v) => i18n.t(k, v);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const banned = s => /fxyzt/i.test(String(s ?? ''));
const safe = s => String(s ?? '').replace(/fxyzt/ig, '').replace(/\s{2,}/g, ' ').trim();

const state = {
  vista:'3d', luz:'dia', luzLock:true, lang:'pt', zona:null, painel:'mapa',
  flows:defaultFlows(), live:null, sample:null, shown:{}, total:null, min:null, max:null,
  offline:false, source:'', receivedAt:0, baseline:null, near:null, stars:{have:0, total:7},
  rtab:'v15', stab:'conta', agenda:null, agendaDay:'', days:[], v15:null, apis:null, alerts:null,
  chat:{pt:[], en:[]}, draft:'', confirm:null, notice:'', weights:{}
};

const totalVisor = window.VisorOcupacao ? new window.VisorOcupacao() : null;
const zoneVisor = window.VisorZonas ? new window.VisorZonas() : null;
try {
  const saved = JSON.parse(sessionStorage.getItem('palmela-v3-visor') || 'null');
  if (saved && totalVisor && zoneVisor && Number.isSafeInteger(saved.total?.valor)) {
    Object.assign(totalVisor, saved.total);
    for (const id of POSTS.map(p => p.id)) {
      if (saved.stations?.[id]) {
        zoneVisor.postos[id] = Object.assign(new window.VisorOcupacao(), saved.stations[id]);
        zoneVisor.valores[id] = saved.stations[id].valor;
      }
    }
    state.shown = {...zoneVisor.valores};
    state.total = totalVisor.valor;
  }
} catch { /* ignore */ }
window.addEventListener('pagehide', () => {
  if (!totalVisor || totalVisor.valor == null) return;
  try { sessionStorage.setItem('palmela-v3-visor', JSON.stringify({total:totalVisor, stations:zoneVisor.postos})); } catch { /* ignore */ }
});

const locale = () => i18n.lang === 'en' ? 'en-US' : 'pt-PT';
const num = (n, d = 0) => new Intl.NumberFormat(locale(), {maximumFractionDigits:d, minimumFractionDigits:d}).format(n);
const clock = d => new Intl.DateTimeFormat(locale(), {timeZone:TZ, hour:'2-digit', minute:'2-digit', hour12:false}).format(d instanceof Date ? d : new Date(d));
const lisbonDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', {timeZone:TZ, year:'numeric', month:'2-digit', day:'2-digit'}).format(d);
const longDate = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(locale(), {day:'numeric', month:'long', timeZone:TZ});
const vid = () => {
  try {
    let v = localStorage.getItem('palmela_vid');
    if (!v) { v = crypto.randomUUID(); localStorage.setItem('palmela_vid', v); }
    return v;
  } catch { return 'palmela-v3'; }
};
function token() {
  try {
    if (sessionStorage.getItem('palmela_verpub') === '1') return '';
    if (localStorage.getItem('palmela_modo') !== 'admin') return '';
    return localStorage.getItem('palmela_admin') || '';
  } catch { return ''; }
}
function realAdmin() {
  try { return localStorage.getItem('palmela_modo') === 'admin' && !!localStorage.getItem('palmela_admin'); }
  catch { return false; }
}
const narrow = () => matchMedia('(max-width:860px)').matches;
const host = () => narrow() ? document.getElementById('sheetbody') : document.getElementById('panel');

function readUrl() {
  const q = new URLSearchParams(location.search);
  if (['3d', '2d', 'gta'].includes(q.get('vista'))) state.vista = q.get('vista');
  const lang = (q.get('lang') || '').toLowerCase();
  if (lang.startsWith('en')) state.lang = 'en';
  else if (lang.startsWith('pt')) state.lang = 'pt';
  i18n.lang = state.lang;
  if (/^Z0[1-7]$/.test(q.get('zona') || '')) state.zona = q.get('zona');
  if (q.has('fluxos')) state.flows = flowsFromParam(q.get('fluxos'), state.flows);
  if (['dia', 'por', 'noite'].includes(q.get('luz'))) state.luz = q.get('luz');
  else state.luz = 'dia';
  if (['mapa', 'zonas', 'relatorios', 'agenda', 'chat', 'definicoes'].includes(q.get('painel'))) state.painel = q.get('painel');
}
function writeUrl() {
  const p = new URLSearchParams();
  p.set('vista', state.vista);
  p.set('lang', state.lang);
  p.set('luz', state.luz);
  p.set('fluxos', FLOW_KEYS.filter(k => state.flows[k]).join(','));
  if (state.zona) p.set('zona', state.zona);
  if (state.painel !== 'mapa') p.set('painel', state.painel);
  const next = '?' + p.toString();
  if (location.search !== next) history.replaceState(null, '', next);
}

const NAV = [
  ['mapa', 'map', 'mapSub'],
  ['zonas', 'zones', 'zonesSub'],
  ['relatorios', 'reports', 'reportsSub'],
  ['agenda', 'agenda', 'agendaSub'],
  ['chat', 'chat', 'chatSub'],
  ['definicoes', 'settings', 'settingsSub']
];
const navKey = id => id === 'zonas' && token() ? 'sensors' : ({mapa:'map', zonas:'zones', relatorios:'reports', agenda:'agenda', chat:'chat', definicoes:'settings'}[id]);

function applyStatic() {
  document.documentElement.lang = i18n.htmlLang();
  document.title = t('title');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  document.querySelectorAll('[data-i18n-alt]').forEach(el => { el.alt = t(el.dataset.i18nAlt); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); el.setAttribute('aria-label', t(el.dataset.i18nPh)); });
  document.querySelectorAll('button[data-luz]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.luz === state.luz)));
  document.querySelectorAll('button[data-vista]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vista === state.vista)));
  const label = token() ? t('admin') : t('visitor');
  for (const id of ['mode', 'mode-m']) {
    const b = document.getElementById(id);
    b.textContent = label;
    b.classList.toggle('on', !!token());
    b.setAttribute('aria-pressed', String(!!token()));
  }
  document.body.classList.remove('luz-dia', 'luz-por', 'luz-noite', 'vista-3d', 'vista-2d');
  document.body.classList.add('luz-' + state.luz, 'vista-' + state.vista);
  document.body.classList.toggle('vista-gta', state.vista === 'gta');
  document.body.classList.toggle('is-admin', !!token());
  const sheet = document.getElementById('sheet');
  const open = narrow() && state.painel !== 'mapa';
  sheet.classList.toggle('open', open);
  sheet.hidden = !open;
  document.getElementById('panel').classList.toggle('off', state.painel === 'mapa' || narrow());
}

function renderNav() {
  const item = (id, dock) => {
    const on = state.painel === id;
    const name = t(navKey(id));
    if (dock) return `<button type="button" data-nav="${id}" ${on ? 'class="on" aria-current="page"' : ''}><span>${esc(name)}</span></button>`;
    return `<button type="button" data-nav="${id}" ${on ? 'class="on" aria-current="page"' : ''}><b>${esc(name)}</b><small>${esc(t(NAV.find(n => n[0] === id)[2]))}</small></button>`;
  };
  document.getElementById('nav').innerHTML = NAV.map(n => item(n[0], false)).join('');
  document.getElementById('dock').innerHTML = NAV.map(n => item(n[0], true)).join('');
  document.getElementById('sheet-title').textContent = state.painel === 'mapa' ? '' : t(navKey(state.painel));
}
function renderSugs() {
  const go = {sug4:'agenda', sug5:'relatorios'};
  document.getElementById('sugs').innerHTML = ['sug1', 'sug2', 'sug3', 'sug4', 'sug5', 'sug6'].map(k =>
    `<button type="button" data-ask="${esc(t(k))}" ${go[k] ? `data-go="${go[k]}"` : ''}>${esc(t(k))}</button>`).join('');
}
function buildZlist() {
  document.getElementById('zlist').innerHTML = POSTS.map(p =>
    `<button type="button" data-zona="${p.id}"><i data-comfort="${p.id}" class="dot quiet"></i><em>${p.n}</em><span data-i18n="z${p.n}"></span><b data-count="${p.id}">–</b></button>`).join('');
  const m = document.getElementById('mcounts');
  if (m) m.innerHTML = POSTS.map(p =>
    `<button type="button" data-zona="${p.id}"><em>${p.n}</em><b data-count="${p.id}">–</b></button>`).join('');
}

const FLOW_COLOR = {ar:'#7ec8e3', calor:'#d6606e', sol:'#f4e7c5', agua:'#4aa3d8', eletr:'#5ee0d0', acust:'#b9a0e8', pessoas:'#2f9e6b', comp:'#8fce7a'};
const FLOW_NAME = {ar:'flowAr', calor:'flowCalor', sol:'flowSol', agua:'flowAgua', eletr:'flowEletr', acust:'flowAcust', pessoas:'flowPessoas', comp:'flowComp'};
const FLOW_SRC = {ar:'srcMeteo', calor:'srcMeteo', sol:'srcCalc', agua:'srcMeteo', eletr:'srcEst', acust:'srcEst', pessoas:'srcMeasured', comp:'srcAir'};

function flowText(key) {
  const s = snapshot(state.total);
  const fmt = (n, d = 0) => n == null || !isFinite(n) ? '–' : num(n, d);
  if (key === 'ar') return s.wind == null ? t('flowPending') : t('windLine', {wind:fmt(s.wind), dir:t('dir' + dirIndex(s.dir)), gust:fmt(s.gust)});
  if (key === 'calor') return t('heatLine', {temp:fmt(s.temp, 1), heat:fmt(s.heat, 1)});
  if (key === 'sol') return s.sun.el > 0 ? t('sunUp', {el:fmt(s.sun.el), az:fmt(s.sun.az)}) : t('sunDown', {el:fmt(Math.abs(s.sun.el))});
  if (key === 'agua') return s.hum == null ? t('flowPending') : t('rainLine', {rain:fmt(s.rain, 1), hum:fmt(s.hum)});
  if (key === 'eletr') return (state.luz !== 'dia' || s.lights) ? t('lightsOn') : t('lightsOff');
  if (key === 'acust') {
    const mx = POSTS.reduce((m, p) => Math.max(m, db(state.shown[p.id] || 0)), 0);
    return t('soundLine', {db:fmt(mx)});
  }
  if (key === 'pessoas') return state.total == null ? t('flowPending') : t('peopleLine', {n:num(state.total)});
  if (key === 'comp') return s.aqi == null ? t('flowPending') : t('airLine', {air:t('aq' + aqIndex(s.aqi)), pm:fmt(s.pm, 1)});
  return '';
}
function renderLayers() {
  const pop = document.getElementById('layers-pop');
  pop.innerHTML = `<h2>${esc(t('layersTitle'))}</h2><p>${esc(t('layersHint'))}</p>` + FLOW_KEYS.map(k =>
    `<button type="button" class="flow${state.flows[k] ? '' : ' off'}" data-flow="${k}" aria-pressed="${state.flows[k]}"><i style="background:${FLOW_COLOR[k]}"></i><b>${esc(t(FLOW_NAME[k]))}</b><small>${esc(t(FLOW_SRC[k]))} · ${esc(flowText(k))}</small></button>`).join('');
}
function weatherLine() {
  const s = snapshot(state.total);
  if (s.temp == null) return t('wxWait');
  const air = s.aqi == null || aqIndex(s.aqi) < 0 ? '' : ' · ' + t('aq' + aqIndex(s.aqi));
  return `${num(s.temp, 1)} °C · ${s.wind == null ? '–' : num(s.wind, 0)} km/h ${t('dir' + dirIndex(s.dir))}${air}`;
}

function comfortKey(id, n) {
  const c = comfortOf(id, n || 0);
  return c === 'busy' ? 'comfortBusy' : c === 'ok' ? 'comfortOk' : 'comfortQuiet';
}
function paintCounts() {
  const tot = document.getElementById('tot');
  const unit = document.getElementById('unit');
  const people = state.total;
  const shown = people == null ? '–' : num(people);
  tot.textContent = shown;
  const totm = document.getElementById('totm');
  if (totm) totm.textContent = shown;
  unit.textContent = people === 1 ? t('personNow') : t('peopleNow');
  const fresh = freshness();
  const dot = document.getElementById('live-dot');
  dot.className = 'dot ' + (fresh === 'live' ? 'live' : fresh === 'wait' ? 'wait' : 'off');
  const dotm = document.getElementById('live-dot-m');
  if (dotm) dotm.className = dot.className;
  const status = fresh === 'live' ? t('live') : fresh === 'archive' ? t('archive') : fresh === 'off' ? t('offline') : fresh === 'stale' ? t('stale') : t('updating');
  document.getElementById('status').textContent = status;
  document.getElementById('clock').textContent = clock(new Date());
  const when = state.live?.at ? t('freshTitle', {time:clock(state.live.at)}) : t('lisbon');
  document.getElementById('livecard').title = when + (state.min != null && state.max != null ? ' · ' + t('range', {a:num(state.min), b:num(state.max)}) : '');
  const wx = weatherLine();
  document.getElementById('wx').textContent = wx;
  const pill = document.getElementById('wxpill');
  pill.hidden = narrow();
  pill.textContent = wx;
  for (const p of POSTS) {
    const n = state.shown[p.id];
    document.querySelectorAll(`[data-count="${p.id}"]`).forEach(el => { el.textContent = n == null ? '–' : num(n); });
    const c = comfortOf(p.id, n || 0);
    document.querySelectorAll(`[data-comfort="${p.id}"]`).forEach(el => { el.className = 'dot ' + c; });
    document.querySelectorAll(`[data-zona="${p.id}"]`).forEach(el => {
      el.classList.toggle('on', state.zona === p.id);
      const count = n == null ? '–' : num(n);
      el.setAttribute('aria-label', `${p.n} ${t('z' + p.n)}, ${count} ${t(n === 1 ? 'person' : 'people')}, ${t(comfortKey(p.id, n))}`);
    });
  }
  const q = document.getElementById('quest');
  const stars = state.stars;
  q.textContent = stars.have >= stars.total ? t('questDone') : `${t('quest')} ${stars.have}/${stars.total}`;
  q.title = t('questHelp');
  const mp = document.getElementById('mpill');
  if (mp) mp.title = q.textContent;
  if (!document.getElementById('layers-pop').hidden) {
    document.querySelectorAll('#layers-pop .flow small').forEach(el => {
      const k = el.parentElement.dataset.flow;
      el.textContent = `${t(FLOW_SRC[k])} · ${flowText(k)}`;
    });
  }
  renderDetail(false);
  paintPrompt();
}
function freshness() {
  if (state.total == null && !state.receivedAt) return 'wait';
  if (state.source === 'archive') return 'archive';
  if (state.offline || !state.receivedAt) return 'off';
  const age = Date.now() - Date.parse(state.live?.at || 0);
  if (Date.now() - state.receivedAt < 25000 && age >= 0 && age < 4 * 60 * 1000) return 'live';
  return 'stale';
}
function paintPrompt() {
  const el = document.getElementById('prompt');
  const id = state.vista === 'gta' ? state.near : null;
  if (!id) { el.classList.remove('show'); el.hidden = true; return; }
  const p = POSTS.find(x => x.id === id);
  const n = state.shown[p.id];
  const count = n == null ? '–' : n === 1 ? '1 ' + t('person') : num(n) + ' ' + t('people');
  el.hidden = false;
  el.classList.add('show');
  el.textContent = `${t('prompt')} · ${p.n} ${t('z' + p.n)} · ${count} · ${t(comfortKey(p.id, n))}`;
  el.setAttribute('aria-label', el.textContent);
}
function renderDetail(force) {
  const el = document.getElementById('detail');
  if (!state.zona) {
    el.hidden = true; el.innerHTML = ''; el.dataset.zone = '';
    document.body.classList.remove('has-zone');
    return;
  }
  document.body.classList.add('has-zone');
  const p = POSTS.find(x => x.id === state.zona);
  const n = state.shown[p.id];
  if (!force && el.dataset.zone === p.id && el.dataset.lang === state.lang) {
    const b = el.querySelector('[data-n]');
    if (b) b.textContent = n == null ? '–' : num(n);
    const c = el.querySelector('[data-c]');
    if (c) c.textContent = t(comfortKey(p.id, n));
    return;
  }
  el.dataset.zone = p.id; el.dataset.lang = state.lang; el.hidden = false;
  const sens = (state.live?.sensors || []).find(s => s.sensor_id === p.sensor);
  el.innerHTML = `<header><h2>${esc(p.n)} ${esc(t('z' + p.n))}</h2><button type="button" class="x" data-close-zone="1" aria-label="${esc(t('detailClose'))}">×</button></header>
    <p><b data-n>${n == null ? '–' : num(n)}</b> ${esc(t(n === 1 ? 'person' : 'people'))} · <span data-c>${esc(t(comfortKey(p.id, n)))}</span></p>
    <p>${esc(t('act' + p.n))} · ${esc(t('cap', {n:num(p.cap)}))}</p>
    ${sens ? `<p class="note">${esc(t('sensor'))} ${esc(p.sensor.slice(-2))} · ${esc(t(sensorState(sens)))}${sens.idade_s != null ? ' · ' + esc(ago(sens.idade_s)) : ''}</p>` : ''}`;
}
function sensorState(s) {
  const e = String(s?.estado || '').toLowerCase();
  const sub = String(s?.v2?.subtitulo || s?.v2?.estado || '').toLowerCase();
  if (e.includes('desativ') || s?.desativado) return 'stOff';
  if (sub.includes('cobert') || e.includes('cobert')) return 'stCovered';
  if (s?.online && (e === 'ligado' || e === 'ativo' || e === '')) return 'stOn';
  if (e.includes('sem') || e.includes('caiu') || e.includes('inativ') || s?.online === false) return 'stSilent';
  return s?.online ? 'stOn' : 'stUnknown';
}
function ago(s) {
  if (s == null || !isFinite(Number(s))) return t('never');
  const n = Number(s);
  if (n < 60) return t('agoSec', {n:Math.round(n)});
  if (n < 3600) return t('agoMin', {n:Math.round(n / 60)});
  return t('agoHour', {n:Math.round(n / 3600)});
}

function coerce(d) {
  if (!d || !Array.isArray(d.zonas)) return null;
  const zonas = POSTS.map(p => {
    const z = d.zonas.find(x => x.id === p.id);
    const pessoas = Math.max(0, Math.round(Number(z?.pessoas)));
    return {id:p.id, pessoas:Number.isFinite(pessoas) ? pessoas : 0};
  });
  let alvo = Number.isSafeInteger(d.people_total_est) ? d.people_total_est : zonas.reduce((s, z) => s + z.pessoas, 0);
  if (!Number.isSafeInteger(alvo) || alvo < 0) return null;
  let guard = 0;
  while (zonas.reduce((s, z) => s + z.pessoas, 0) !== alvo && guard++ < 8000) {
    const sum = zonas.reduce((s, z) => s + z.pessoas, 0);
    if (sum < alvo) zonas.reduce((a, b) => a.pessoas <= b.pessoas ? b : a).pessoas++;
    else {
      const z = zonas.filter(x => x.pessoas > 0).sort((a, b) => b.pessoas - a.pessoas)[0];
      if (!z) break;
      z.pessoas--;
    }
  }
  if (zonas.reduce((s, z) => s + z.pessoas, 0) !== alvo) return null;
  return {zonas, alvo};
}
function applySample(d, source) {
  const sample = coerce(d);
  if (!sample) return false;
  state.live = d;
  state.sample = sample;
  state.min = Number.isFinite(d.people_total_min) ? d.people_total_min : null;
  state.max = Number.isFinite(d.people_total_max) ? d.people_total_max : null;
  state.source = source || '';
  if (state.baseline == null) state.baseline = sample.alvo;
  stepVisor();
  return true;
}
function stepVisor() {
  if (!state.sample) return;
  const now = performance.timeOrigin + performance.now();
  if (zoneVisor && totalVisor) {
    zoneVisor.atualizar(state.sample.zonas, state.sample.alvo, totalVisor, now);
    state.shown = {...zoneVisor.valores};
    state.total = totalVisor.valor;
  } else {
    state.shown = Object.fromEntries(state.sample.zonas.map(z => [z.id, z.pessoas]));
    state.total = state.sample.alvo;
  }
}

let timer = 0, delay = 4000, polling = false;
async function poll() {
  if (polling || document.hidden) return;
  polling = true;
  try {
    const headers = {};
    const tok = token();
    if (tok) headers['x-admin-token'] = tok;
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), 12000);
    const r = await fetch(API + '/live', {cache:'no-store', headers, signal:ctrl.signal});
    clearTimeout(tm);
    if (!r.ok) throw new Error('live');
    const d = await r.json();
    if (!applySample(d, '')) throw new Error('shape');
    state.offline = false;
    state.receivedAt = Date.now();
    try { sessionStorage.setItem('palmela_v3_live', JSON.stringify({at:Date.now(), d})); } catch { /* ignore */ }
    delay = 5000;
  } catch {
    delay = Math.min(45000, Math.round(delay * 1.7) || 8000);
    if (state.total == null) await fallback();
    else state.offline = true;
  } finally {
    polling = false;
    paintCounts();
    if (!document.hidden) timer = setTimeout(poll, delay);
  }
}
async function fallback() {
  try {
    const c = JSON.parse(sessionStorage.getItem('palmela_v3_live') || 'null');
    if (c && Date.now() - c.at < 900000 && applySample(c.d, 'cache')) { state.offline = true; state.receivedAt = c.at; return; }
  } catch { /* ignore */ }
  try {
    const day = lisbonDate();
    const r = await fetch(`../relatorios/dados/serie_${day}.json`, {cache:'no-store'});
    if (!r.ok) throw new Error('serie');
    const j = await r.json();
    const row = j.minutos?.at(-1);
    if (!row || row.length < 9) throw new Error('row');
    const d = {at:new Date().toISOString(), people_total_est:row[1], zonas:POSTS.map((p, i) => ({id:p.id, pessoas:row[i + 2]}))};
    if (applySample(d, 'archive')) { state.offline = true; state.receivedAt = Date.now(); }
  } catch { state.offline = true; }
}

async function meteoLoop() {
  if (!document.hidden) {
    try { await refreshMeteo(); } catch { /* offline */ }
    paintCounts();
  }
  setTimeout(meteoLoop, document.hidden ? 120000 : 10 * 60 * 1000);
}

function openPanel(id) {
  state.painel = id;
  if (id === 'agenda' && !state.agenda) loadAgenda();
  if (id === 'relatorios' || (id === 'definicoes' && state.stab === 'construtor')) { loadDays(); loadV15(); }
  writeUrl();
  refreshChrome();
}
function refreshChrome() {
  applyStatic();
  renderNav();
  renderSugs();
  applyStatic();
  buildZlist();
  applyStatic();
  renderLayers();
  renderPanel();
  paintCounts();
}

function renderPanel() {
  const el = host();
  if (state.painel === 'mapa') { el.innerHTML = ''; return; }
  if (state.painel === 'zonas') el.innerHTML = zonesBody();
  else if (state.painel === 'relatorios') el.innerHTML = reportsBody();
  else if (state.painel === 'agenda') el.innerHTML = agendaBody();
  else if (state.painel === 'chat') el.innerHTML = chatBody();
  else el.innerHTML = settingsBody();
  const q = el.querySelector('input, select, textarea');
  if (q && document.activeElement === document.body) { /* keep focus where it was */ }
}

function zonesBody() {
  return `<p class="note">${esc(t('zonePanel'))} · ${esc(t('lisbon'))}</p><div class="list">` + POSTS.map(p => {
    const n = state.shown[p.id];
    const sens = (state.live?.sensors || []).find(s => s.sensor_id === p.sensor);
    return `<button type="button" class="card" data-zona="${p.id}" style="text-align:left">
      <b>${esc(p.n)} ${esc(t('z' + p.n))}</b>
      <span data-count="${p.id}">${n == null ? '–' : num(n)}</span> ${esc(t(n === 1 ? 'person' : 'people'))} · ${esc(t(comfortKey(p.id, n)))}
      <small class="note">${esc(t('act' + p.n))}${sens ? ' · ' + esc(t(sensorState(sens))) : ''}</small>
    </button>`;
  }).join('') + '</div>';
}

function reportsBody() {
  const tabs = ['v15', 'pdf', 'build'].map(id => `<button type="button" data-rtab="${id}" class="${state.rtab === id ? 'on' : ''}">${esc(t(id === 'v15' ? 'tabV15' : id === 'pdf' ? 'tabPdf' : 'tabBuild'))}</button>`).join('');
  let body = '';
  if (state.rtab === 'v15') body = v15Body();
  else if (state.rtab === 'pdf') body = pdfBody();
  else body = builderBody();
  return `<p class="note">${esc(t('reportsLead'))}</p><div class="tabs">${tabs}</div>${body}`;
}
function v15Body() {
  if (!state.v15) return `<p class="note">${esc(t('loading'))}</p>`;
  const items = state.v15.relatorios || [];
  if (!items.length) return `<p class="note">${esc(t('unavailable'))}</p>`;
  return `<div class="list">${items.map(item => {
    const admin = item.acesso === 'administrador';
    const href = !admin || token() ? safeUrl(item.url) : '';
    const title = reportTitle(item);
    return `<article class="card"><b>${esc(title)}</b><small class="note">${item.dia ? esc(longDate(item.dia)) : ''}${item.presencas != null ? ' · ' + esc(num(item.presencas)) + ' ' + esc(t('presences')) : ''}${item.pico != null ? ' · ' + esc(t('peak')) + ' ' + esc(num(Math.round(item.pico))) : ''}</small>${href ? `<div><a href="${esc(href)}" target="_blank" rel="noopener">${esc(t('openPdf'))}</a></div>` : `<div class="note">${esc(t('adminOnly'))}</div>`}</article>`;
  }).join('')}</div>`;
}
function reportTitle(item) {
  const id = String(item.id || '');
  if (id.includes('interno')) return t('internalReport');
  if (id.includes('externo')) return t('externalReport');
  if (item.dia) return t('dailyReport') + ' · ' + longDate(item.dia);
  return t('fullReport');
}
function pdfBody() {
  const links = [
    ['../relatorios/pdf/relatorio_completo.pdf', t('fullReport')],
    ['../relatorios/pdf/relatorio_global.pdf', t('globalReport')],
    ['../relatorios/pdf/relatorio_acumulado.pdf', t('accumReport')],
    ...state.days.map(d => [`../relatorios/pdf/relatorio_${d}.pdf`, t('dailyReport') + ' · ' + longDate(d)])
  ];
  return `<p class="note">${esc(t('staticLead'))}</p><div class="list">${links.map(([href, label]) =>
    `<article class="card"><a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a></article>`).join('') || `<p class="note">${esc(t('noDays'))}</p>`}</div>`;
}
function builderBody() {
  const days = state.days.length ? state.days : [lisbonDate()];
  const day = days.includes(state.buildDay) ? state.buildDay : days.at(-1);
  state.buildDay = day;
  return `<p class="note">${esc(t('builderHelp'))}</p>
    <label class="field">${esc(t('dayField'))}<select data-build-day>${days.map(d => `<option value="${esc(d)}" ${d === day ? 'selected' : ''}>${esc(longDate(d))}</option>`).join('')}</select></label>
    <label class="field">${esc(t('audience'))}<select data-build-who><option value="public">${esc(t('audiencePublic'))}</option><option value="daily">${esc(t('dailyReport'))}</option><option value="24h">${esc(t('last24'))}</option>${token() ? `<option value="admin">${esc(t('audienceAdmin'))}</option>` : ''}</select></label>
    <button type="button" class="primary" data-build="1">${esc(t('openPdf'))}</button>
    <p class="note" id="build-note"></p>`;
}
function builtUrl() {
  const who = host().querySelector('[data-build-who]')?.value || 'public';
  const day = host().querySelector('[data-build-day]')?.value || state.buildDay || lisbonDate();
  if (who === 'daily') return API + '/relatorio.pdf?estilo=completo&dia=' + encodeURIComponent(day);
  if (who === '24h') return API + '/relatorio.pdf?t=' + Date.now();
  if (who === 'admin') return token() ? API + '/relatorio.pdf?estilo=completo&modo=interno' : '';
  return API + '/relatorio.pdf?estilo=completo&modo=externo';
}
function safeUrl(u) {
  const s = String(u || '');
  if (!s || banned(s)) return '';
  if (s.startsWith('http') || s.startsWith('../') || s.startsWith('./')) return s;
  if (s.startsWith('/')) return API.replace(/\/palmela$/, '') + s;
  return API.replace(/\/palmela$/, '/') + s.replace(/^\//, '');
}

function agendaBody() {
  if (!state.agenda) return `<p class="note">${esc(state.agendaError ? t('unavailable') : t('loading'))}</p>${state.agendaError ? `<button type="button" class="chip" data-retry="agenda">${esc(t('retry'))}</button>` : ''}`;
  const dates = [...new Set(state.agenda.map(e => lisbonDate(new Date(e.inicio))))];
  if (!dates.includes(state.agendaDay)) state.agendaDay = dates.find(d => d >= lisbonDate()) || dates.at(-1) || lisbonDate();
  const events = state.agenda.filter(e => lisbonDate(new Date(e.inicio)) === state.agendaDay);
  const hours = events.filter(e => e.tipo === 'horario');
  const acts = events.filter(e => e.tipo !== 'horario');
  const idx = dates.indexOf(state.agendaDay);
  return `<div class="days"><button type="button" class="chip" data-day="-1" ${idx <= 0 ? 'disabled' : ''} aria-label="${esc(t('prevDay'))}">‹</button>
    <label class="field" style="margin:0;flex:1">${esc(t('pickDay'))}<select data-agenda-day>${dates.map(d => `<option value="${esc(d)}" ${d === state.agendaDay ? 'selected' : ''}>${esc(longDate(d))}</option>`).join('')}</select></label>
    <button type="button" class="chip" data-day="1" ${idx >= dates.length - 1 ? 'disabled' : ''} aria-label="${esc(t('nextDay'))}">›</button></div>
    ${hours.length ? `<p class="note">${esc(t('hours'))}: ${hours.map(e => esc(clock(e.inicio) + (e.fim ? ' – ' + clock(e.fim) : ''))).join(' · ')}</p>` : ''}
    <div class="list">${acts.length ? acts.map(eventCard).join('') : `<p class="note">${esc(t('emptyAgenda'))}</p>`}</div>`;
}
function eventCard(e) {
  const place = i18n.place(e.local || '');
  const title = safe(i18n.event(e.titulo || '') || t('programme'));
  const outside = e.tipo === 'fora' ? ' · ' + t('outside') : '';
  return `<article class="event"><time datetime="${esc(e.inicio)}">${esc(clock(e.inicio))}</time><b>${esc(title)}</b><small class="note">${esc(place || t('square'))}${esc(outside)}</small></article>`;
}
async function loadAgenda() {
  try {
    const r = await fetch(API + '/calendario', {cache:'no-store'});
    if (!r.ok) throw new Error('cal');
    const d = await r.json();
    state.agenda = (d.eventos || []).filter(e => e.inicio && ['programa', 'fora', 'horario'].includes(e.tipo)).sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
    state.agendaError = false;
  } catch { state.agendaError = true; state.agenda = state.agenda || null; if (!state.agenda) state.agenda = null; }
  if (state.painel === 'agenda') renderPanel();
}
async function loadDays() {
  try {
    const r = await fetch('../relatorios/dados/dias.json', {cache:'no-store'});
    const d = await r.json();
    const today = lisbonDate();
    state.days = [...new Set([...(d.dias || []), today <= '2026-12-23' ? today : null].filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x || '')))].sort();
  } catch { state.days = []; }
  if (state.painel === 'relatorios' || state.stab === 'construtor') renderPanel();
}
async function loadV15() {
  try {
    const r = await fetch(API + '/v15-relatorios', {cache:'no-store'});
    if (!r.ok) throw new Error('v15');
    state.v15 = await r.json();
  } catch { state.v15 = state.v15 || {relatorios:[]}; }
  if (state.painel === 'relatorios') renderPanel();
}

function loadThread() {
  try { state.chat[state.lang] = JSON.parse(sessionStorage.getItem('palmela_v3_chat_' + state.lang) || '[]').filter(m => m && typeof m.q === 'string' && typeof m.a === 'string').slice(-20); }
  catch { state.chat[state.lang] = []; }
}
function saveThread() {
  try { sessionStorage.setItem('palmela_v3_chat_' + state.lang, JSON.stringify(state.chat[state.lang].slice(-20))); } catch { /* ignore */ }
}
function chatBody() {
  const msgs = state.chat[state.lang] || [];
  const body = msgs.length ? msgs.map(m => `<article class="msg user"><b>${esc(t('you'))}</b><div>${esc(m.q)}</div></article><article class="msg bot"><b>${esc(t('planta'))}</b><div>${esc(m.a)}</div></article>`).join('')
    : `<p>${esc(t('chatHello'))}</p>`;
  return `<div class="list" id="thread">${body}</div><form class="chat-form" id="chat-form"><input maxlength="300" aria-label="${esc(t('askPh'))}" placeholder="${esc(t('askPh'))}" value="${esc(state.draft)}"><button class="send" type="submit">${esc(t('send'))}</button></form><button type="button" class="chip" data-clear-chat="1">${esc(t('clearChat'))}</button>`;
}

function norm(s) {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
function zoneFrom(s) {
  const pairs = [
    ['Z01', ['mercado superior', 'upper market']],
    ['Z02', ['mercado inferior', 'lower market']],
    ['Z03', ['presepio', 'nativity', 'pai natal', 'father christmas']],
    ['Z04', ['rulote', 'food truck']],
    ['Z05', ['arvore', 'christmas tree']],
    ['Z06', ['bosque', 'grove']],
    ['Z07', ['coreto', 'bandstand', 'palco']]
  ];
  return pairs.find(([, keys]) => keys.some(k => s.includes(k)))?.[0] || null;
}
async function answer(raw) {
  const q = String(raw || '').trim().slice(0, 300);
  if (!q) return null;
  const s = norm(q);
  const time = state.live?.at ? clock(state.live.at) : clock(new Date());
  const total = state.total;
  if (/^(hi|hello|hey|ola|oi|bom dia|boa tarde|boa noite)\b/.test(s)) return t('helloAnswer');
  if (/quantas pessoas|how many people|people now|pessoas agora|right now/.test(s)) {
    if (total == null) return t('unavailable');
    if (total === 0) return t('zeroAnswer', {time});
    if (total === 1) return t('oneAnswer', {time});
    return t('nowAnswer', {time, n:num(total)});
  }
  if (/onde|busiest|mais gente|mais pessoas|where/.test(s)) {
    const ranked = POSTS.map(p => ({p, n:state.shown[p.id] || 0})).sort((a, b) => b.n - a.n);
    if (total == null) return t('unavailable');
    if (!ranked[0] || ranked[0].n === ranked.filter(x => x.n === ranked[0].n).length && ranked[0].n === 0) return t('tieAnswer', {time, n:num(total)});
    const top = ranked.filter(x => x.n === ranked[0].n);
    if (top.length > 1) return t('tieAnswer', {time, n:num(total)});
    return t('busiestAnswer', {time, name:t('z' + ranked[0].p.n), n:num(ranked[0].n)});
  }
  const zid = zoneFrom(s);
  if (zid && /pessoa|people|confort|comfort|como|how|quant/.test(s)) {
    const p = POSTS.find(x => x.id === zid);
    const n = state.shown[p.id] || 0;
    return t('zoneAnswer', {name:t('z' + p.n), n:num(n), comfort:t(comfortKey(p.id, n))});
  }
  if (/agenda|programa|programme|horario|hours|what is on|o que ha|concerto|workshop|oficina/.test(s)) {
    if (!state.agenda) await loadAgenda();
    const day = /amanha|tomorrow/.test(s) ? lisbonDate(new Date(Date.now() + 86400000)) : /ontem|yesterday/.test(s) ? lisbonDate(new Date(Date.now() - 86400000)) : lisbonDate();
    const acts = (state.agenda || []).filter(e => e.tipo !== 'horario' && lisbonDate(new Date(e.inicio)) === day).slice(0, 6);
    if (!acts.length) return t('noAgendaAnswer', {day:longDate(day)});
    return t('agendaAnswer', {day:longDate(day)}) + ' ' + acts.map(e => clock(e.inicio) + ' ' + safe(i18n.event(e.titulo || '') || t('programme'))).join('; ');
  }
  if (/relatorio|report|\bpdf\b/.test(s)) return t('reportsAnswer');
  if (/mudou|changed|change/.test(s)) {
    if (total == null || state.baseline == null) return t('unavailable');
    const d = total - state.baseline;
    if (d > 0) return t('changedUp', {n:num(d)});
    if (d < 0) return t('changedDown', {n:num(-d)});
    return t('changedSame');
  }
  if (/pico|peak|resumo|summary/.test(s)) {
    try {
      const r = await fetch('../relatorios/cartao/' + lisbonDate() + '.json', {cache:'no-store'});
      if (r.ok) {
        const c = await r.json();
        if (Number.isFinite(c.pico)) return t('todayPeak', {n:num(c.pico), time:String(c.hora_pico || '')});
      }
    } catch { /* fall through */ }
    return t('noPeak');
  }
  if (/ar\b|air|vento|wind|temperatura|weather|humidade|humidity|qualidade/.test(s)) {
    const snap = snapshot(state.total);
    if (snap.temp == null && snap.aqi == null) return t('weatherPending');
    const parts = [];
    if (snap.temp != null) parts.push(t('weatherAnswer', {temp:num(snap.temp, 1), wind:snap.wind == null ? '–' : num(snap.wind, 0), dir:t('dir' + dirIndex(snap.dir)), hum:snap.hum == null ? '–' : num(snap.hum, 0)}));
    if (snap.aqi != null) parts.push(t('airAnswer', {air:t('aq' + aqIndex(snap.aqi)), pm:num(snap.pm, 1), no2:snap.no2 == null ? '–' : num(snap.no2, 0)}));
    return parts.join(' ');
  }
  if (i18n.lang === 'pt') {
    try {
      const hist = (state.chat.pt || []).slice(-3).flatMap(m => [{papel:'user', texto:m.q.slice(0, 500)}, {papel:'assistente', texto:m.a.slice(0, 500)}]);
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 14000);
      const r = await fetch(API + '/bot', {method:'POST', headers:{'content-type':'application/json', ...(token() ? {'x-admin-token':token()} : {})}, body:JSON.stringify({q, cid:vid(), historico:hist}), signal:ctrl.signal});
      clearTimeout(tm);
      if (r.ok) {
        const j = await r.json();
        const text = safe(j.text || '');
        if (text && !banned(text)) return text;
      }
    } catch { /* local fallback */ }
  }
  return t('fallbackAnswer');
}
async function ask(raw, go) {
  const q = String(raw || '').trim();
  if (!q) return;
  if (!state.chat[state.lang]) loadThread();
  const pending = {q, a:t('thinking')};
  state.chat[state.lang].push(pending);
  state.draft = '';
  if (go) state.painel = go;
  else state.painel = 'chat';
  writeUrl();
  refreshChrome();
  pending.a = safe(await answer(q)) || t('chatFail');
  saveThread();
  if (state.painel === 'chat') renderPanel();
}

function settingsBody() {
  const tabs = [['conta', 'account'], ['ferramentas', 'tools'], ['construtor', 'builder']].map(([id, key]) =>
    `<button type="button" data-stab="${id}" class="${state.stab === id ? 'on' : ''}">${esc(t(key))}</button>`).join('');
  let body = '';
  if (state.stab === 'conta') body = accountBody();
  else if (state.stab === 'ferramentas') body = token() ? toolsBody() : `<p class="note">${esc(t('visitorDesc'))}</p>`;
  else body = builderBody();
  return `<div class="tabs">${tabs}</div>${body}`;
}
function accountBody() {
  const on = !!token();
  return `<p>${esc(on ? t('adminDesc') : t('visitorDesc'))}</p>
    <form id="token-form" class="chat-form"><input class="token" type="password" maxlength="200" autocomplete="off" placeholder="${esc(t('tokenPh'))}" aria-label="${esc(t('tokenPh'))}"><button class="send" type="submit">${esc(t('enter'))}</button></form>
    <p class="note">${esc(t('tokenHint'))}</p>
    ${on ? `<button type="button" class="chip" data-leave="1">${esc(t('leave'))}</button>` : ''}
    ${realAdmin() && !token() ? `<button type="button" class="chip" data-verpub="0">${esc(t('backAdmin'))}</button>` : ''}
    ${realAdmin() && token() ? `<button type="button" class="chip" data-verpub="1">${esc(t('viewAs'))}</button>` : ''}
    <p id="token-note" class="${state.notice.startsWith('!') ? 'warn' : 'ok'}">${esc(state.notice.replace(/^!/, ''))}</p>`;
}
function toolsBody() {
  const sensors = state.live?.sensors || [];
  const rows = POSTS.map(p => {
    const s = sensors.find(x => x.sensor_id === p.sensor) || {sensor_id:p.sensor, estado:''};
    const manual = s.manual || {};
    const mode = manual.inativo ? 'inativo' : manual.peso_pct != null ? 'peso' : 'auto';
    return `<div class="sensor"><div class="line"><b>${esc(p.n)} ${esc(t('z' + p.n))}</b><span>${esc(t(sensorState(s)))}</span></div>
      <div class="note">${esc(t('sensor'))} ${esc(p.sensor.slice(-2))} · ${esc(ago(s.idade_s))} · ${esc(t('people'))} ${esc(s.pessoas == null ? '–' : num(s.pessoas))}</div>
      <div class="line"><select data-man="${esc(p.sensor)}"><option value="auto" ${mode === 'auto' ? 'selected' : ''}>${esc(t('auto'))}</option><option value="peso" ${mode === 'peso' ? 'selected' : ''}>${esc(t('fixed'))}</option><option value="inativo" ${mode === 'inativo' ? 'selected' : ''}>${esc(t('inactive'))}</option></select>
      <input data-manp="${esc(p.sensor)}" type="number" min="7" max="30" step="0.5" value="${manual.peso_pct != null ? esc(manual.peso_pct) : ''}" aria-label="${esc(t('weight'))}" style="width:72px">
      <button type="button" class="chip" data-sensor="${esc(p.sensor)}" data-ativo="${s.estado === 'desativado' || s.desativado ? '1' : '0'}">${esc((s.estado === 'desativado' || s.desativado) ? t('activate') : t('deactivate'))}</button></div>
      ${state.confirm === p.sensor ? `<div class="line"><span>${esc(s.estado === 'desativado' ? t('confirmOn') : t('confirmOff'))}</span><button type="button" class="chip" data-cancel="1">${esc(t('cancel'))}</button><button type="button" class="primary" data-do-sensor="${esc(p.sensor)}">${esc(t('confirm'))}</button></div>` : ''}
    </div>`;
  }).join('');
  const alertLine = state.alerts ? (Array.isArray(state.alerts.ativos) && state.alerts.ativos.length ? t('alertsOn', {n:state.alerts.ativos.length}) : t('alertsNone')) : t('alerts');
  const apis = (state.apis?.lista || []).map(a => {
    const st = a.estado === 'ligada' ? 'apiOn' : a.estado === 'sem_chave' ? 'apiNoKey' : a.estado === 'erro' ? 'apiError' : a.ativo ? 'apiOn' : 'apiOff';
    return `<div class="line"><span>${esc(safe(a.nome || a.id))}</span><span>${esc(t(st))}</span><button type="button" class="chip" data-api="${esc(a.id)}" data-on="${a.ativo ? '1' : '0'}">${esc(a.ativo ? t('apiOff') : t('apiOn'))}</button></div>`;
  }).join('');
  return `<h2>${esc(t('tools'))}</h2><p class="note">${esc(t('manualHint'))}</p>${rows}
    <button type="button" class="primary" data-save-weights="1">${esc(t('save'))}</button> <span class="note" id="save-note">${esc(state.notice.replace(/^!/, ''))}</span>
    <h2 style="margin-top:14px">${esc(t('alerts'))}</h2><p>${esc(alertLine)}</p>
    ${apis ? `<h2>${esc(t('apis'))}</h2>${apis}` : ''}`;
}

async function loadAdminExtras() {
  if (!token()) return;
  try {
    const r = await fetch(API + '/alertas', {cache:'no-store', headers:{'x-admin-token':token()}});
    if (r.ok) state.alerts = await r.json();
  } catch { state.alerts = null; }
  try {
    const r = await fetch(API + '/apis', {cache:'no-store', headers:{'x-admin-token':token()}});
    if (r.ok) state.apis = await r.json();
  } catch { state.apis = null; }
  if (state.painel === 'definicoes' && state.stab === 'ferramentas') renderPanel();
}

document.addEventListener('click', async e => {
  const nav = e.target.closest('[data-nav]');
  if (nav) { openPanel(nav.dataset.nav); return; }
  const zona = e.target.closest('[data-zona]');
  if (zona) {
    state.zona = state.zona === zona.dataset.zona ? null : zona.dataset.zona;
    document.getElementById('layers-pop').hidden = true;
    writeUrl(); paintCounts(); return;
  }
  if (e.target.closest('[data-close-zone]')) { state.zona = null; writeUrl(); paintCounts(); return; }
  const luz = e.target.closest('button[data-luz]');
  if (luz) {
    state.luz = luz.dataset.luz; state.luzLock = true;
    try { localStorage.setItem('palmela_v3_luz', state.luz); } catch { /* ignore */ }
    writeUrl(); applyStatic(); return;
  }
  const vista = e.target.closest('button[data-vista]');
  if (vista) { state.vista = vista.dataset.vista; writeUrl(); applyStatic(); paintCounts(); return; }
  if (e.target.closest('#layers-btn')) {
    const pop = document.getElementById('layers-pop');
    pop.hidden = !pop.hidden;
    if (!pop.hidden) renderLayers();
    return;
  }
  const flow = e.target.closest('[data-flow]');
  if (flow) {
    state.flows[flow.dataset.flow] = !state.flows[flow.dataset.flow];
    saveFlows(state.flows); writeUrl(); renderLayers(); return;
  }
  const askBtn = e.target.closest('[data-ask]');
  if (askBtn) { ask(askBtn.dataset.ask || askBtn.textContent, askBtn.dataset.go); return; }
  if (e.target.closest('#lang') || e.target.closest('#lang-m')) {
    i18n.lang = i18n.lang === 'pt' ? 'en' : 'pt';
    state.lang = i18n.lang;
    loadThread();
    writeUrl(); refreshChrome(); return;
  }
  if (e.target.closest('#mode') || e.target.closest('#mode-m')) { state.stab = 'conta'; openPanel('definicoes'); return; }
  if (e.target.closest('#sheet-x')) { openPanel('mapa'); return; }
  if (e.target.closest('#prompt') || e.target.closest('#act')) { scene.interact(); return; }
  const rtab = e.target.closest('[data-rtab]');
  if (rtab) { state.rtab = rtab.dataset.rtab; renderPanel(); return; }
  const stab = e.target.closest('[data-stab]');
  if (stab) {
    state.stab = stab.dataset.stab; state.notice = '';
    if (state.stab === 'ferramentas') loadAdminExtras();
    if (state.stab === 'construtor') { loadDays(); loadV15(); }
    renderPanel(); return;
  }
  const dayBtn = e.target.closest('[data-day]');
  if (dayBtn && state.agenda) {
    const dates = [...new Set(state.agenda.map(ev => lisbonDate(new Date(ev.inicio))))];
    const i = dates.indexOf(state.agendaDay) + Number(dayBtn.dataset.day);
    if (dates[i]) state.agendaDay = dates[i];
    renderPanel(); return;
  }
  if (e.target.closest('[data-retry="agenda"]')) { state.agenda = null; loadAgenda(); renderPanel(); return; }
  if (e.target.closest('[data-build]')) {
    const url = builtUrl();
    const note = document.getElementById('build-note');
    if (!url) { if (note) note.textContent = t('adminOnly'); return; }
    window.open(url, '_blank', 'noopener');
    return;
  }
  if (e.target.closest('[data-clear-chat]')) {
    state.chat[state.lang] = []; saveThread(); renderPanel(); return;
  }
  if (e.target.closest('[data-leave]')) {
    try { localStorage.removeItem('palmela_admin'); localStorage.setItem('palmela_modo', 'user'); sessionStorage.removeItem('palmela_verpub'); } catch { /* ignore */ }
    state.notice = ''; openPanel('definicoes'); pollNow(); return;
  }
  const ver = e.target.closest('[data-verpub]');
  if (ver) {
    try { if (ver.dataset.verpub === '1') sessionStorage.setItem('palmela_verpub', '1'); else sessionStorage.removeItem('palmela_verpub'); } catch { /* ignore */ }
    refreshChrome(); pollNow(); return;
  }
  const sens = e.target.closest('[data-sensor]');
  if (sens) { state.confirm = sens.dataset.sensor; renderPanel(); return; }
  if (e.target.closest('[data-cancel]')) { state.confirm = null; renderPanel(); return; }
  const dos = e.target.closest('[data-do-sensor]');
  if (dos) { await toggleSensor(dos.dataset.sensor); return; }
  if (e.target.closest('[data-save-weights]')) { await saveWeights(); return; }
  const apiBtn = e.target.closest('[data-api]');
  if (apiBtn) { await toggleApi(apiBtn.dataset.api, apiBtn.dataset.on !== '1'); return; }
});
document.addEventListener('change', e => {
  if (e.target.matches('[data-agenda-day]')) { state.agendaDay = e.target.value; renderPanel(); }
  if (e.target.matches('[data-build-day]')) state.buildDay = e.target.value;
});
document.addEventListener('submit', e => {
  if (e.target.id === 'ask') {
    e.preventDefault();
    const input = document.getElementById('q');
    const q = input.value;
    input.value = '';
    ask(q);
  } else if (e.target.id === 'chat-form') {
    e.preventDefault();
    const input = e.target.querySelector('input');
    ask(input.value);
  } else if (e.target.id === 'token-form') {
    e.preventDefault();
    signIn(e.target.querySelector('input').value);
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  document.getElementById('layers-pop').hidden = true;
  if (narrow() && state.painel !== 'mapa') openPanel('mapa');
  else if (state.zona) { state.zona = null; writeUrl(); paintCounts(); }
});
document.addEventListener('pointerdown', e => {
  const pop = document.getElementById('layers-pop');
  if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('#layers-btn')) pop.hidden = true;
});

async function signIn(value) {
  const v = String(value || '').trim();
  const note = () => { state.stab = 'conta'; renderPanel(); };
  if (!v) { state.notice = '!' + t('invalidToken'); note(); return; }
  try {
    const r = await fetch(API + '/sensor', {method:'POST', headers:{'content-type':'application/json', 'x-admin-token':v}, body:JSON.stringify({scope:'validar'})});
    if (r.status === 401 || !r.ok) { state.notice = '!' + t('invalidToken'); note(); return; }
    localStorage.setItem('palmela_admin', v);
    localStorage.setItem('palmela_modo', 'admin');
    sessionStorage.removeItem('palmela_verpub');
    state.notice = t('tokenSaved');
    state.stab = 'ferramentas';
    refreshChrome();
    pollNow();
    loadAdminExtras();
  } catch { state.notice = '!' + t('unavailable'); note(); }
}
async function toggleSensor(id) {
  const s = (state.live?.sensors || []).find(x => x.sensor_id === id);
  const isOff = !!(s && (s.estado === 'desativado' || s.desativado));
  const ok = await adminPost('/sensor', {estado_sensor:{sensor_id:id, ativo:isOff}});
  state.confirm = null;
  state.notice = ok ? t('saved') : '!' + t('notSaved');
  if (ok) await pollNow();
  renderPanel();
}
async function saveWeights() {
  const sensores = {};
  host().querySelectorAll('[data-man]').forEach(sel => {
    const id = sel.dataset.man;
    const mode = sel.value;
    const peso = host().querySelector(`[data-manp="${id}"]`)?.value;
    if (mode === 'inativo') sensores[id] = {inativo:true};
    else if (mode === 'peso' && peso !== '') sensores[id] = {peso_pct:Number(peso)};
  });
  const ok = await adminPost('/manual', {sensores});
  state.notice = ok ? t('saved') : '!' + t('notSaved');
  renderPanel();
}
async function toggleApi(id, ativo) {
  const ok = await adminPost('/apis', {provider:id, ativo});
  state.notice = ok ? t('saved') : '!' + t('notSaved');
  await loadAdminExtras();
}
async function adminPost(path, body) {
  try {
    const r = await fetch(API + path, {method:'POST', headers:{'content-type':'application/json', 'x-admin-token':token()}, body:JSON.stringify(body)});
    const j = await r.json().catch(() => ({}));
    return r.ok && j.ok !== false;
  } catch { return false; }
}
function pollNow() { clearTimeout(timer); delay = 300; return poll(); }

const scene = createScene(document.getElementById('view'), document.getElementById('minimap'), {
  get() {
    const labels = {};
    for (const p of POSTS) {
      const n = state.shown[p.id];
      labels[p.id] = `${p.n} ${t('z' + p.n)}${n == null ? '' : ' · ' + num(n)}`;
    }
    return {vista:state.vista, luz:state.luz, flows:state.flows, counts:state.shown, total:state.total, selected:state.zona, labels, north:t('north')};
  },
  onInteract(id) { state.zona = id; writeUrl(); paintCounts(); },
  onFrame(info) {
    state.near = info.near;
    state.stars = {have:info.stars, total:info.totalStars};
    const q = document.getElementById('quest');
    if (q) q.textContent = info.stars >= info.totalStars ? t('questDone') : `${t('quest')} ${info.stars}/${info.totalStars}`;
    paintPrompt();
  }
});

const stick = document.getElementById('stick');
const knob = document.getElementById('knob');
let pid = null;
function stickMove(e) {
  const r = stick.getBoundingClientRect();
  let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
  let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const len = Math.hypot(x, y) || 1;
  if (len > 1) { x /= len; y /= len; }
  knob.style.transform = `translate(${x * 30}px, ${y * 30}px)`;
  scene.setStick(x, y, true);
}
stick.addEventListener('pointerdown', e => { pid = e.pointerId; stick.setPointerCapture(pid); stickMove(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === pid) stickMove(e); });
const stickEnd = () => { pid = null; knob.style.transform = ''; scene.setStick(0, 0, false); };
stick.addEventListener('pointerup', stickEnd);
stick.addEventListener('pointercancel', stickEnd);
document.getElementById('view').addEventListener('click', e => {
  const r = e.currentTarget.getBoundingClientRect();
  const id = scene.hit(e.clientX - r.left, e.clientY - r.top);
  if (!id) return;
  state.zona = state.zona === id ? null : id;
  writeUrl(); paintCounts();
});

readUrl();
loadThread();
buildZlist();
refreshChrome();
document.addEventListener('visibilitychange', () => { clearTimeout(timer); if (!document.hidden) { delay = 2000; poll(); } });
window.addEventListener('online', () => { delay = 2000; poll(); });
setInterval(() => { if (!document.hidden) { stepVisor(); paintCounts(); } }, 250);
poll();
meteoLoop();
if (state.painel === 'agenda') loadAgenda();
if (state.painel === 'relatorios' || state.painel === 'definicoes') { loadDays(); loadV15(); }
window.addEventListener('resize', () => { applyStatic(); renderPanel(); });

window.__palmelaV3 = {
  get state() { return state; },
  scene,
  t,
  i18n,
  token
};
