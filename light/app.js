import {ZONES, pessoasLabel, wgsToEnu} from './geo.js';
import {createScene} from './scene.js';
import {createPlan} from './plan.js';

const API = 'https://iknjjgzmkpepzctsklod.supabase.co/functions/v1/palmela';
const PRIMARY = API + '/live';
const FALLBACK = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/live';
const TZ = 'Europe/Lisbon';
const RIR = [[5, -65], [10, -75], [15, -82], [20, -86], [25, -90], [60, -93]];

const PROMPTS = [
  ['Quantas pessoas estão agora?', 'M12 12a4 4 0 1 0-4-4'],
  ['Qual é a zona mais cheia?', 'M4 18V8m5 10V5m5 13V9m5 9V4'],
  ['Focar a Árvore de Natal', 'M12 3.5 13.6 8H18l-3.6 2.7 1.4 4.3L12 12.4 8.2 15l1.4-4.3L6 8h4.4Z'],
  ['Focar o Coreto', 'M4 16h16M6 16V9l6-4 6 4v7'],
  ['Ver relatório de hoje', 'M7 4h7l4 4v12H7z'],
  ['Ver relatório do evento', 'M7 4h7l4 4v12H7zM9 13h6M9 16h4']
];

const params = new URLSearchParams(location.search);
if (params.get('embed') === '1') document.body.classList.add('embed');
const PUBV = params.has('publico');

const $ = id => document.getElementById(id);
const canvas = $('view');
const planHost = $('plan');
const pills = $('pills');
const answer = $('answer');
const panel = $('panel');
const panelBody = $('panel-body');

const VID = (() => {
  try {
    let v = localStorage.getItem('palmela_vid');
    if (!v) {
      v = crypto.randomUUID ? crypto.randomUUID() : 'v' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('palmela_vid', v);
    }
    return v;
  } catch {
    return 'v' + Math.random().toString(36).slice(2);
  }
})();

let mode = params.get('vista') === '3d' ? 'day' : params.get('vista') === '2d' ? 'plan' : 'plus';
let selected = null;
let counts = {};
let total = null;
let sensors = [];
let livePayload = null;
let live = false;
let activeBot = 'fluxos';
let raysOn = false;
try { raysOn = localStorage.getItem('palmela_light_raios') === '1'; } catch { /* sem armazenamento */ }
let panelKey = null;
let sensorTab = 'pessoas';
let messages = [];
let asking = false;

const scene = createScene(canvas);
const plan = createPlan(planHost, {select: id => select(id)});

function verPub() {
  try { return sessionStorage.getItem('palmela_verpub') === '1'; } catch { return false; }
}
function TOKEN() {
  if (PUBV || verPub()) return '';
  try {
    return localStorage.getItem('palmela_modo') === 'admin' ? (localStorage.getItem('palmela_admin') || '') : '';
  } catch { return ''; }
}
function temAdmin() {
  try { return !!localStorage.getItem('palmela_admin') && localStorage.getItem('palmela_modo') === 'admin'; } catch { return false; }
}
function chatKey() { return 'palmela_chat_revisao2_' + (TOKEN() ? 'adm' : 'pub') + '_' + VID; }
function lisbonClock(d = new Date()) {
  return new Intl.DateTimeFormat('pt-PT', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(d);
}
function lisbonDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'}).format(d);
}
function hm(t) {
  const n = typeof t === 'number' ? t : Date.parse(t);
  if (!Number.isFinite(n)) return '–';
  return new Intl.DateTimeFormat('pt-PT', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(new Date(n));
}
function dmTxt(d) {
  try { return new Date(d + 'T12:00:00Z').toLocaleDateString('pt-PT', {weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ}); }
  catch { return d; }
}
function idade(s) {
  if (s == null || !Number.isFinite(Number(s))) return 'há —';
  s = Math.max(0, Math.round(Number(s)));
  if (s < 60) return `há ${s} s`;
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 172800) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} dias`;
}
function fold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
}
function nf(v) {
  return Number(v).toLocaleString('pt-PT');
}
function pubTx(t) {
  return String(t || '')
    .replace(/-?\d+(?:[.,]\d+)?\s*dBm\b/gi, '')
    .replace(/\bdBm\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;])/g, '$1')
    .trim();
}
function raio2db(r) {
  if (r <= 5) return Math.round(Math.min(-55, -65 + (5 - r) * 2));
  for (let i = 1; i < RIR.length; i++) {
    if (r <= RIR[i][0]) {
      const [a, b] = RIR[i - 1], [c, d] = RIR[i];
      return Math.round(b + (d - b) * (r - a) / (c - a));
    }
  }
  return -93;
}
function headers(json) {
  const h = {};
  if (json) h['content-type'] = 'application/json';
  const tok = TOKEN();
  if (tok) h['x-admin-token'] = tok;
  return h;
}
function zoneOf(sensorId) {
  const n = String(sensorId || '').slice(-2);
  return ZONES.find(z => z.id === 'Z' + n) || null;
}
function line(id) {
  const z = ZONES.find(x => x.id === id);
  const lab = pessoasLabel(counts[id]);
  return `${z ? z.nome : id} — ${lab.value == null ? '–' : lab.num + ' ' + lab.word}`;
}
function rows() {
  return ZONES.map(z => line(z.id));
}

function loadMsg() {
  try {
    const raw = JSON.parse(localStorage.getItem(chatKey()) || '[]');
    messages = Array.isArray(raw) ? raw.filter(m => m && typeof m.t === 'string' && (m.w === 'u' || m.w === 'b') && m.t !== '…').slice(-40) : [];
  } catch { messages = []; }
}
function saveMsg() {
  try {
    localStorage.setItem(chatKey(), JSON.stringify(messages.filter(m => m && m.t && m.t !== '…' && !m.skip).slice(-40).map(m => ({w: m.w, t: m.t, href: m.href || '', hrefLabel: m.hrefLabel || ''}))));
  } catch { /* o histórico nunca bloqueia a conversa */ }
}

function paintChrome() {
  document.body.dataset.mode = mode;
  canvas.hidden = mode === 'plan';
  planHost.hidden = mode !== 'plan';
  pills.hidden = mode === 'plan';
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', String(
    (b.dataset.bots === 'classicos' && activeBot !== 'festival') || (b.dataset.bots === 'especificos' && activeBot === 'festival')
  )));
  document.querySelectorAll('#bots .bot').forEach(b => b.classList.toggle('on', b.dataset.bot === activeBot));
  const lab = pessoasLabel(total);
  $('fluxos-sub').textContent = live && lab.value != null
    ? `${lab.num} ${lab.word} agora · em direto`
    : 'A atualizar · Largo de São João';
  const def = $('def-sub');
  if (def) def.textContent = TOKEN() ? 'Sessão de administração' : (verPub() && temAdmin() ? 'Vista pública' : 'Conta');
  pills.querySelectorAll('.pill').forEach(b => {
    const id = b.dataset.zone;
    const z = ZONES.find(x => x.id === id);
    const zLab = pessoasLabel(counts[id]);
    const count = zLab.value == null ? '–' : `${zLab.num} ${zLab.word}`;
    b.replaceChildren();
    const dot = document.createElement('i');
    const text = document.createElement('span');
    text.textContent = `${z ? z.nome : id} · ${count}`;
    b.append(dot, text);
    b.classList.toggle('on', id === selected);
  });
  const bar = $('pubbar');
  if (bar) bar.hidden = !(verPub() && temAdmin() && !PUBV);
  if (mode !== 'plan') scene.resize();
}

function renderThread() {
  const box = $('thread');
  box.replaceChildren();
  const visible = messages.slice(-8);
  if (!visible.length) {
    const p = document.createElement('p');
    p.className = 'bubble b';
    p.textContent = TOKEN()
      ? 'Olá! Pergunta-me quantas pessoas há, onde estão ou como estão os sensores.'
      : 'Olá! Pergunta-me quantas pessoas há, onde estão ou como foi o dia.';
    box.appendChild(p);
  }
  for (const m of visible) {
    const p = document.createElement('p');
    p.className = 'bubble ' + (m.w === 'u' ? 'u' : 'b');
    p.textContent = m.t;
    if (m.href) {
      const a = document.createElement('a');
      a.className = 'chip-link';
      a.href = m.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = m.hrefLabel || 'Abrir';
      p.appendChild(document.createElement('br'));
      p.appendChild(a);
    }
    box.appendChild(p);
  }
  answer.hidden = false;
  box.scrollTop = box.scrollHeight;
}
function hideThread() { answer.hidden = true; }

function paintRays() {
  if (!raysOn) {
    scene.setRays([]);
    plan.setRays([]);
    return;
  }
  const list = [];
  for (const s of sensors) {
    if (s.lat == null || s.lon == null) continue;
    const [x, y] = wgsToEnu(Number(s.lon), Number(s.lat));
    const id = String(s.sensor_id || '');
    list.push({
      id,
      x, y,
      r: Number(s._raioPreview ?? s.radius_m) || 12,
      warm: /0[35]$/.test(id)
    });
  }
  scene.setRays(list);
  plan.setRays(list);
}

function select(id) {
  selected = selected === id ? null : id;
  scene.setSelected(selected);
  plan.setSelected(selected);
  paintChrome();
  if (!selected) return;
  const z = ZONES.find(x => x.id === selected);
  const lab = pessoasLabel(counts[selected]);
  messages.push({
    w: 'b',
    t: (z ? z.nome : selected) + ' — ' + (lab.value == null ? 'A contagem ao vivo desta zona ainda está a atualizar.' : `${lab.num} ${lab.word} agora.`),
    skip: true
  });
  renderThread();
}

function focusZone(id) {
  selected = id;
  if (mode === 'plan') setMode('plus');
  scene.setSelected(id);
  plan.setSelected(id);
  paintChrome();
}

function setMode(next) {
  mode = next;
  scene.setMode(mode === 'day' ? 'day' : 'plus');
  const p = new URLSearchParams(location.search);
  if (PUBV) p.set('publico', '');
  p.set('vista', mode === 'day' ? '3d' : mode === 'plan' ? '2d' : '3d+');
  if (params.get('embed') === '1') p.set('embed', '1');
  const q = p.toString().replace('publico=', 'publico');
  history.replaceState(null, '', '?' + q);
  paintChrome();
}

function intent(raw) {
  const q = fold(raw);
  const focus =
    /arvore|z05|zona 5/.test(q) ? 'Z05' :
    /coreto|z07|zona 7|palco|tenda/.test(q) ? 'Z07' :
    /bosque|z06|zona 6/.test(q) ? 'Z06' :
    /pai natal|presepio|z03|zona 3/.test(q) ? 'Z03' :
    /rulote|z04|zona 4/.test(q) ? 'Z04' :
    /mercado inferior|z02|zona 2/.test(q) ? 'Z02' :
    /mercado superior|z01|zona 1|chale|fatura/.test(q) ? 'Z01' : null;
  let report = null;
  if (/relatorio do evento|relatorio evento|relatorio completo/.test(q)) {
    report = {href: `${API}/relatorio.pdf?estilo=completo&modo=externo`, label: 'Abrir o PDF'};
  } else if (/relatorio de hoje|relatorio hoje|relatorio diario/.test(q)) {
    report = {href: `${API}/relatorio.pdf?estilo=completo&dia=${lisbonDay()}`, label: 'Abrir o PDF'};
  }
  return {focus, report, plus: /festival|natal|arvore/.test(q)};
}

function localAnswer(raw) {
  const q = fold(raw);
  const {focus, report} = intent(raw);
  if (report) {
    return {
      title: /evento|completo/.test(q) ? 'Relatório do evento' : 'Relatório de hoje',
      body: /evento|completo/.test(q)
        ? 'O PDF do evento é gerado ao vivo.'
        : 'O PDF de hoje é gerado ao vivo, na hora de Lisboa.',
      href: report.href,
      hrefLabel: report.label
    };
  }
  if (/mais cheia|mais cheio|lotad/.test(q)) {
    let best = [], n = -1;
    for (const z of ZONES) {
      const v = counts[z.id];
      if (v == null || !Number.isFinite(v)) continue;
      if (v > n) { n = v; best = [z]; }
      else if (v === n) best.push(z);
    }
    if (!best.length) return {body: 'A contagem ao vivo ainda está a atualizar.'};
    const lab = pessoasLabel(n);
    const names = best.map(z => z.nome).join(' e ');
    return {
      body: (best.length > 1 ? `${names} estão empatadas, com ${lab.num} ${lab.word} cada.` : `${names} é a zona mais cheia, com ${lab.num} ${lab.word}.`) + '\n' + rows().join('\n')
    };
  }
  if (focus && /(quant|pessoa|gente|focar|foca|onde)/.test(q)) {
    const lab = pessoasLabel(counts[focus]);
    const z = ZONES.find(x => x.id === focus);
    return {body: lab.value == null ? `A contagem de ${z.nome} ainda está a atualizar.` : `${z.nome}: ${lab.num} ${lab.word} agora.`};
  }
  if (/sensor/.test(q)) {
    return {body: (live ? '7 zonas no Largo de São João, em direto.' : '7 zonas no Largo de São João. A contagem ainda está a atualizar.') + '\n' + rows().join('\n')};
  }
  if (/quant|pessoa|gente|agora|total|fluxo|natal|festival/.test(q)) {
    if (!live || total == null) return {body: 'A contagem ao vivo ainda está a atualizar.'};
    const lab = pessoasLabel(total);
    return {body: `${lab.num} ${lab.word} agora no Largo de São João, em direto.\n` + rows().join('\n')};
  }
  return {body: 'Neste momento respondo com o que os sensores estão a medir. Podes perguntar quantas pessoas estão agora, qual é a zona mais cheia, ou abrir um relatório.'};
}

async function ask(raw) {
  const q = String(raw || '').trim();
  if (!q || asking) return;
  asking = true;
  const side = intent(q);
  if (window.__setLightChatOpen && !(side.focus && !/(quant|pessoa|gente|relat)/i.test(q))) {
    window.__setLightChatOpen(true);
  }
  if (side.plus && mode !== 'plus') setMode('plus');
  if (side.focus) focusZone(side.focus);
  messages.push({w: 'u', t: q});
  const pending = {w: 'b', t: '…'};
  messages.push(pending);
  renderThread();
  const hist = messages.filter(m => m && m.t && m.t !== '…' && m !== pending && !m.skip).slice(-6).map(m => ({
    papel: m.w === 'u' ? 'user' : 'assistente',
    texto: String(m.t).slice(0, 500)
  }));
  const ac = new AbortController();
  const to = setTimeout(() => ac.abort(), TOKEN() ? 25000 : 12000);
  try {
    const r = await fetch(API + '/bot', {
      method: 'POST',
      signal: ac.signal,
      headers: headers(true),
      body: JSON.stringify({q, cid: VID, historico: hist})
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const text = TOKEN() ? String(j.text || '') : pubTx(j.text || '');
    if (!text.trim()) throw new Error('vazio');
    pending.t = text;
    if (side.report) { pending.href = side.report.href; pending.hrefLabel = side.report.label; }
  } catch {
    const fb = localAnswer(q);
    pending.t = fb.body;
    if (fb.href) { pending.href = fb.href; pending.hrefLabel = fb.hrefLabel; }
  } finally {
    clearTimeout(to);
    if (!pending.t || pending.t === '…') pending.t = 'Neste momento não consigo responder; tenta outra vez.';
    asking = false;
    saveMsg();
    renderThread();
  }
}

function closePanel() {
  panelKey = null;
  panel.hidden = true;
  document.body.classList.remove('panel-open');
  paintChrome();
}

function openPanel(key) {
  panelKey = key;
  activeBot = key;
  if (window.__setLightChatOpen) window.__setLightChatOpen(false);
  panel.hidden = false;
  document.body.classList.add('panel-open');
  document.body.classList.remove('nav-open');
  const titles = {sensores: 'Sensores & Raios', relatorios: 'Relatórios', agenda: 'Agenda', definicoes: 'Definições'};
  $('panel-title').textContent = titles[key] || '';
  paintChrome();
  if (key === 'sensores') renderSensores();
  else if (key === 'relatorios') renderRelatorios();
  else if (key === 'agenda') renderAgenda();
  else if (key === 'definicoes') renderDefinicoes();
}

function pessoa(n) {
  const lab = pessoasLabel(n);
  return lab.value == null ? '–' : `${lab.num} ${lab.word}`;
}

function renderSensores() {
  const adm = !!TOKEN();
  if (!adm) sensorTab = 'pessoas';
  const tabs = adm
    ? `<div class="tabs" role="tablist">
        <button type="button" data-tab="pessoas" aria-pressed="${sensorTab === 'pessoas'}">Pessoas</button>
        <button type="button" data-tab="estado" aria-pressed="${sensorTab === 'estado'}">Estado</button>
        <button type="button" data-tab="xcal" aria-pressed="${sensorTab === 'xcal'}">XCal</button>
        <button type="button" data-tab="calib" aria-pressed="${sensorTab === 'calib'}">Calibração</button>
      </div>`
    : '';
  const toggle = `<div class="ray-toggle"><span>Raios dos sensores na cena</span><button type="button" id="ray-btn" class="${raysOn ? 'on' : ''}" aria-pressed="${raysOn}">${raysOn ? 'A mostrar' : 'Ocultos'}</button></div>`;
  panelBody.innerHTML = tabs + toggle + `<div id="sensor-slot"><p class="stt">A ler…</p></div>`;
  panelBody.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { sensorTab = b.dataset.tab; renderSensores(); }));
  $('ray-btn').addEventListener('click', () => {
    raysOn = !raysOn;
    try { localStorage.setItem('palmela_light_raios', raysOn ? '1' : '0'); } catch { /* ignora */ }
    paintRays();
    renderSensores();
  });
  if (sensorTab === 'pessoas') renderPessoas();
  else if (sensorTab === 'estado') renderEstado();
  else if (sensorTab === 'xcal') renderXCal();
  else renderCalib();
}

function renderPessoas() {
  const slot = $('sensor-slot');
  if (!slot) return;
  const sum = ZONES.reduce((s, z) => s + (Number(counts[z.id]) || 0), 0);
  const shownTotal = total == null ? sum : total;
  slot.innerHTML = ZONES.map(z => {
    const nota = String(z.nota || 'Largo de São João').replace(/\.$/, '');
    return `<div class="zone-row"><i class="on"></i><span><b>${esc(z.nome)}</b><small>${esc(nota)} · a funcionar</small></span><span class="n">${esc(pessoa(counts[z.id]))}</span></div>`;
  }).join('') + `<div class="total-row"><span>Total</span><b>${esc(pessoa(shownTotal))}</b></div><p class="note">A soma das sete zonas é o total do Largo.</p>`;
}

function msContacto(s, c) {
  const t = Date.parse(s.last_ts || c.ultimo_contacto || s.ultimo || '');
  if (Number.isFinite(t)) return t;
  const age = s.age_s != null ? +s.age_s : (s.idade_s != null ? +s.idade_s : (c.idade_s != null ? +c.idade_s : NaN));
  return Number.isFinite(age) && age >= 0 ? Date.now() - age * 1000 : NaN;
}
function sinalFrase(s, c = {}) {
  const last = msContacto(s, c);
  const ageS = Number.isFinite(last) ? Math.max(0, Math.round((Date.now() - last) / 1000)) : (s.age_s != null ? Math.max(0, Math.round(+s.age_s)) : (s.idade_s != null ? Math.max(0, Math.round(+s.idade_s)) : null));
  if (s.estado === 'desativado') return 'desativado (peso 0 %)';
  if (s.estado === 'ligado' || s.online === true || (ageS != null && ageS <= 28800)) {
    return `a comunicar · ${ageS != null ? idade(ageS) : 'recente'}`;
  }
  const dt = Number.isFinite(last) ? hm(last) : '';
  return ageS != null ? `sem sinal · ${idade(ageS)}${dt ? ' (último ' + dt + ')' : ''}` : 'sem sinal · há > 24 h';
}

async function renderEstado() {
  const slot = $('sensor-slot');
  if (!slot || !TOKEN()) return;
  slot.innerHTML = '<p class="stt">A ler a comunicação…</p>';
  let com = null;
  try {
    const r = await fetch(API + '/comms', {cache: 'no-store', headers: headers(false)});
    com = r.ok ? await r.json() : null;
  } catch { com = null; }
  if (panelKey !== 'sensores' || sensorTab !== 'estado') return;
  const by = Object.fromEntries(((com && com.sensores) || []).map(s => [s.sensor_id, s]));
  slot.innerHTML = `<h3>Comunicação com os sensores (Últimas 24 h)</h3>` + sensors.map(s => {
    const c = by[s.sensor_id] || {};
    const on = s.estado === 'ligado';
    const frase = sinalFrase(s, c);
    const raw = Array.isArray(c.barras) ? c.barras : [];
    const bars = raw.length ? raw.map(v => `<i class="${v > 0.6 ? 'on' : v > 0 ? 'mid' : ''}"></i>`).join('') : '';
    return `<div class="sensor-row"><i class="dot ${on ? 'on' : ''}"></i><span><b>${esc(s.sensor_id.slice(-2))} · ${esc(s.zona || '')}</b><small>${frase}</small>${bars ? `<span class="bars">${bars}</span>` : ''}</span><span class="n">${esc(pessoa(counts[zoneOf(s.sensor_id)?.id]))}</span></div>`;
  }).join('') + (com ? '' : '<p class="stt">A comunicação das últimas 24 h não chegou agora. O estado em baixo usa a última leitura ao vivo.</p>');
}

async function renderXCal() {
  const slot = $('sensor-slot');
  if (!slot || !TOKEN()) return;
  slot.innerHTML = '<p class="stt">A ler o XCalibration…</p>';
  let pack = null;
  try {
    const r = await fetch(API + '/xcalibration', {cache: 'no-store', headers: headers(false)});
    if (r.ok) pack = await r.json();
  } catch { pack = null; }
  if (panelKey !== 'sensores' || sensorTab !== 'xcal') return;
  const emb = (livePayload && livePayload.xcalibration) || {};
  const by = {};
  for (const s of (pack && pack.state) || []) if (s && s.sensor_id) by[s.sensor_id] = s;
  const sens = Object.fromEntries(sensors.map(s => [s.sensor_id, s]));
  const ids = ZONES.map(z => z.sensor);
  slot.innerHTML = `<div class="total-row"><span>${esc((pack && pack.versao) || 'XCalibration')}</span><button type="button" class="ghost" id="xcal-r" style="border:0;border-radius:999px;padding:6px 10px;background:#f3f3f3;font-weight:700">Atualizar</button></div>`
    + (!pack ? '<p class="stt">/xcalibration não respondeu. A mostrar o que veio em /live.</p>' : '')
    + ids.map(id => {
      const x = by[id] || (emb.sensores || {})[id] || {};
      const s = sens[id] || {};
      const on = s.online === true || s.estado === 'ligado';
      const alvo = x.dbm_alvo ?? x.dbm ?? s.dbm_alvo ?? s.thr_dbm;
      const apl = x.dbm_aplicado != null ? x.dbm_aplicado : s.dbm_aplicado;
      const raio = s.radius_m != null ? s.radius_m : (x.detalhes && x.detalhes.raio_alvo_m);
      const db = v => v == null || v === '' ? '–' : String(v).replace('.', ',') + ' dBm';
      return `<article class="zone-row" style="grid-template-columns:10px minmax(0,1fr)"><i class="${on ? 'on' : ''}"></i><span><b>${esc(id.slice(-2))} · ${esc(s.zona || id)}</b><small>Raio ${raio == null ? '–' : nf(Number(raio)) + ' m'} · ${esc(x.modo_raio || s.modo_raio || 'sem modo')} · alvo ${esc(db(alvo))} · aparelho ${apl == null ? 'sem leitura' : esc(db(apl))}</small></span></article>`;
    }).join('')
    + '<p class="note">Sete sensores, do 01 ao 07. O alvo é o limiar pedido; o valor no aparelho é o que a última leitura confirmou.</p>';
  const bt = $('xcal-r');
  if (bt) bt.addEventListener('click', () => renderXCal());
}

function pesoFrac(s) {
  const n = Number(s && s.peso);
  if (!Number.isFinite(n) || n < 0) return 1 / 7;
  return n > 1.5 ? n / 100 : n;
}

function renderCalib() {
  const slot = $('sensor-slot');
  if (!slot || !TOKEN()) return;
  const id0 = (sensors[0] && sensors[0].sensor_id) || 'PAL26-01';
  slot.innerHTML = `<label class="field">Sensor<select id="cal-id">${sensors.map(s => `<option value="${esc(s.sensor_id)}">${esc(s.sensor_id.slice(-2))} · ${esc(s.zona || '')}</option>`).join('')}</select></label>
    <label class="field">Raio <b id="cal-raio-v"></b><input id="cal-raio" type="range" min="0.5" max="30" step="0.5"></label>
    <label class="field">Limiar <b id="cal-thr-v"></b><input id="cal-thr" type="range" min="-95" max="-50" step="1"></label>
    <label class="field">Peso <b id="cal-peso-v"></b><input id="cal-peso" type="range" min="0" max="40" step="1"></label>
    <div class="row-actions"><button type="button" id="cal-save">Gravar</button></div>
    <p class="note">Grava em /sensor, o mesmo endpoint da version2: raio e limiar no sensor, peso repartido para a soma continuar nos 100 %.</p>
    <p class="stt" id="cal-st"></p>`;
  const idEl = $('cal-id');
  const raio = $('cal-raio');
  const thr = $('cal-thr');
  const peso = $('cal-peso');
  function fill() {
    const s = sensors.find(x => x.sensor_id === idEl.value) || sensors[0];
    if (!s) return;
    raio.value = String(s.radius_m ?? 12);
    thr.value = String(s.thr_dbm ?? raio2db(Number(raio.value)));
    peso.value = String(Math.round(pesoFrac(s) * 100));
    paintCal();
  }
  function paintCal() {
    $('cal-raio-v').textContent = String(raio.value).replace('.', ',') + ' m';
    $('cal-thr-v').textContent = thr.value + ' dBm';
    $('cal-peso-v').textContent = peso.value + ' %';
    const s = sensors.find(x => x.sensor_id === idEl.value);
    if (s) s._raioPreview = Number(raio.value);
    if (raysOn) paintRays();
  }
  idEl.addEventListener('change', () => { sensors.forEach(s => { delete s._raioPreview; }); fill(); paintRays(); });
  raio.addEventListener('input', () => { thr.value = String(raio2db(Number(raio.value))); paintCal(); });
  thr.addEventListener('input', paintCal);
  peso.addEventListener('input', paintCal);
  $('cal-save').addEventListener('click', () => saveCalib());
  if (!idEl.value) idEl.value = id0;
  fill();
}

async function saveCalib() {
  const st = $('cal-st');
  const id = $('cal-id').value;
  const radius_m = Number($('cal-raio').value);
  const thr_dbm = Number($('cal-thr').value);
  const pct = Number($('cal-peso').value);
  if (!confirm('Gravar o raio, o limiar e o peso deste sensor?')) return;
  st.className = 'stt';
  st.textContent = 'A gravar…';
  const pesos = {};
  let sum = 0;
  for (const s of sensors) {
    const f = s.sensor_id === id ? pct / 100 : pesoFrac(s);
    pesos[s.sensor_id] = f;
    sum += f;
  }
  if (sum > 0) for (const k of Object.keys(pesos)) pesos[k] = pesos[k] / sum;
  try {
    const a = await fetch(API + '/sensor', {method: 'POST', headers: headers(true), body: JSON.stringify({scope: 'sensor', keys: [id], radius_m, thr_dbm})});
    const aj = await a.json().catch(() => ({}));
    const b = await fetch(API + '/sensor', {method: 'POST', headers: headers(true), body: JSON.stringify({pesos})});
    const bj = await b.json().catch(() => ({}));
    if (!a.ok || aj.ok === false || !b.ok || bj.ok === false) {
      st.className = 'stt no';
      st.textContent = 'Não gravado: ' + (aj.texto || bj.texto || aj.error || 'o servidor recusou');
      return;
    }
    st.className = 'stt ok';
    st.textContent = 'Gravado. O total ajusta-se no minuto seguinte.';
    sensors.forEach(s => { delete s._raioPreview; });
    await pull();
  } catch {
    st.className = 'stt no';
    st.textContent = 'Não gravado: sem rede.';
  }
}

function absUrl(u) {
  const fallback = API + '/relatorio.pdf?estilo=completo&modo=externo';
  try {
    if (!u) return fallback;
    if (/^https?:\/\//i.test(u)) return u;
    const origin = new URL(API).origin;
    if (String(u).startsWith('/palmela/')) return API.replace(/\/palmela$/, '') + u;
    if (String(u).startsWith('/')) return origin + u;
    return new URL(u, API + '/').href;
  } catch { return fallback; }
}
function legenda24() { return 'Últimas 24 h até ' + lisbonClock(); }

async function abrirPdf(url, nome) {
  const tok = TOKEN();
  if (!tok) {
    const w = window.open(url, '_blank', 'noopener');
    if (!w) {
      const st = $('rel-st');
      if (st) { st.className = 'stt no'; st.textContent = 'O navegador bloqueou o PDF. Permite janelas para abrir o relatório.'; }
    }
    return;
  }
  const win = window.open('', '_blank', 'noopener');
  try {
    const r = await fetch(url, {cache: 'no-store', headers: {'x-admin-token': tok}});
    const tipo = r.headers.get('content-type') || '';
    if (!r.ok || !tipo.includes('pdf')) throw new Error('pdf');
    const blob = await r.blob();
    const file = blob.type && blob.type.includes('pdf') ? blob : new Blob([blob], {type: 'application/pdf'});
    const u = URL.createObjectURL(file);
    if (win) win.location.replace(u);
    else {
      const a = document.createElement('a');
      a.href = u; a.download = nome || 'relatorio.pdf';
      document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(u), 180000);
  } catch {
    if (win) win.close();
    const st = $('rel-st');
    if (st) { st.className = 'stt no'; st.textContent = 'Não foi possível abrir o PDF.'; }
  }
}

async function renderRelatorios() {
  const hoje = lisbonDay();
  const adm = !!TOKEN();
  panelBody.innerHTML = `<button type="button" class="rep live" id="r24"><span><strong>Últimas 24 h (até agora)</strong><small data-janela>${esc(legenda24())}</small></span><b class="pdf">PDF</b></button>
    <a class="rep" id="rcompleto" target="_blank" rel="noopener noreferrer"><span><small>VIVA O NATAL</small><strong>Relatório completo</strong></span><b class="pdf">PDF</b></a>
    <div id="rdias"><p class="stt">A abrir os relatórios…</p></div><p class="stt" id="rel-st"></p>`;
  const externo = API + '/relatorio.pdf?estilo=completo&modo=externo';
  const completo = $('rcompleto');
  completo.href = externo;
  $('r24').addEventListener('click', () => {
    const url = API + '/relatorio.pdf?estilo=completo&modo=' + (adm ? 'interno' : 'externo') + '&janela=24h';
    abrirPdf(url, 'ultimas-24h.pdf');
  });
  let cat = null;
  try {
    const r = await fetch(API + '/v15-relatorios', {cache: 'no-store'});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    cat = await r.json();
  } catch { cat = null; }
  if (panelKey !== 'relatorios') return;
  const box = $('rdias');
  if (!cat) {
    box.innerHTML = '<p class="stt">Não foi possível ler os relatórios agora. O PDF completo continua disponível.</p>';
    return;
  }
  const pdfs = (Array.isArray(cat.relatorios) ? cat.relatorios : []).filter(x => x && x.url && String(x.formato || 'application/pdf').toLowerCase().includes('pdf') && !/\.html?(?:$|\?)/i.test(String(x.url)));
  const pub = pdfs.filter(x => x.acesso !== 'administrador');
  const ext = pub.find(x => x.id === 'externo-consolidado') || pub.find(x => /modo=externo/.test(String(x.url)) && !x.dia);
  if (ext) completo.href = absUrl(ext.url);
  const dias = pub.filter(x => x !== ext && /^\d{4}-\d{2}-\d{2}$/.test(String(x.dia || '')) && x.dia <= hoje).sort((a, b) => String(b.dia).localeCompare(String(a.dia)));
  const interno = adm ? pdfs.find(x => x.id === 'interno-consolidado') : null;
  box.innerHTML = (interno ? `<button type="button" class="rep" data-interno="${esc(absUrl(interno.url))}"><span><strong>${esc(interno.titulo || 'Relatório interno')}</strong><small>modo=interno · só ADMIN</small></span><b class="pdf">PDF</b></button>` : '')
    + '<h3>Relatórios diários</h3>'
    + dias.map(x => {
      const href = absUrl(x.url || (API + '/relatorio.pdf?estilo=completo&dia=' + x.dia));
      const curso = x.dia === hoje ? '<span class="curso">EM CURSO</span>' : '';
      const bits = [];
      if (Number.isFinite(+x.presencas)) bits.push(`<span><b>${nf(x.presencas)}</b>Total 24 h</span>`);
      if (Number.isFinite(+x.pico)) bits.push(`<span><b>${nf(x.pico)}</b>Pico${x.hora_pico ? ' · ' + esc(x.hora_pico) : ''}</span>`);
      const internoDia = adm ? `<button type="button" class="pdf" data-interno="${esc(API + '/relatorio.pdf?estilo=completo&dia=' + x.dia + '&modo=interno')}">Interno</button>` : '';
      return `<div class="rep"><a href="${esc(href)}" target="_blank" rel="noopener noreferrer"><strong>${esc(x.titulo || dmTxt(x.dia))}</strong>${curso}<span class="rep-values">${bits.join('')}</span></a><span class="rep-actions">${internoDia}<a class="pdf" href="${esc(href)}" target="_blank" rel="noopener noreferrer">PDF</a></span></div>`;
    }).join('');
  box.querySelectorAll('[data-interno]').forEach(b => b.addEventListener('click', ev => {
    ev.preventDefault();
    ev.stopPropagation();
    abrirPdf(b.dataset.interno, 'relatorio-interno.pdf');
  }));
}

async function renderAgenda() {
  panelBody.innerHTML = '<p class="stt">A ler a agenda…</p>';
  let ev = [];
  try {
    const r = await fetch(API + '/calendario', {cache: 'no-store', headers: headers(false)});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    ev = (j.eventos || []).filter(e => e.tipo === 'programa' || e.tipo === 'fora');
  } catch {
    if (panelKey === 'agenda') panelBody.innerHTML = '<p class="stt no">Não foi possível ler a agenda agora.</p>';
    return;
  }
  if (panelKey !== 'agenda') return;
  const ag = Date.now();
  const fut = ev.filter(e => Date.parse(e.fim || e.inicio) >= ag - 3600e3).sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  const por = {};
  for (const e of fut) {
    const d = lisbonDay(new Date(e.inicio));
    (por[d] = por[d] || []).push(e);
  }
  const keys = Object.keys(por).slice(0, 10);
  panelBody.innerHTML = `<p class="note">Programa Viva o Natal · hora de Lisboa</p>` + (keys.length ? keys.map(d => `<h3 class="agenda-day">${esc(dmTxt(d))}</h3>` + por[d].map(e => `<div class="agenda-item"><b>${esc(hm(e.inicio))}</b><div><b>${esc(e.titulo)}</b>${e.local ? `<small>${esc(e.local)}${e.tipo === 'fora' ? ' · fora do Largo' : ''}</small>` : ''}</div></div>`).join('')).join('') : '<p class="stt">Sem eventos marcados.</p>');
}

function renderDefinicoes() {
  const has = !!TOKEN();
  const seeing = verPub() && temAdmin() && !PUBV;
  panelBody.innerHTML = `<p class="note">${has ? 'Sessão com permissões. O token fica só neste navegador, o mesmo da version2.' : 'Visitante · só ver e perguntar.'}</p>
    <label class="field">${has ? 'Token guardado neste dispositivo' : 'Token de administração'}<input id="tok" type="password" autocomplete="current-password" placeholder="${has ? 'token guardado' : 'cola aqui o token'}"></label>
    <div class="row-actions">
      <button type="button" id="tok-go">${has ? 'Trocar' : 'Entrar em ADMIN'}</button>
      ${has ? '<button type="button" class="ghost" id="tok-out">Sair</button>' : ''}
      ${has ? '<button type="button" class="ghost" id="tok-pub">Ver como público</button>' : ''}
      ${seeing ? '<button type="button" class="ghost" id="tok-back">Voltar ao ADMIN</button>' : ''}
    </div>
    <p class="stt" id="tok-st"></p>
    <p class="note"><a href="../version2/">Abrir version2</a>${PUBV ? ' · este endereço está em ?publico' : ''}</p>`;
  $('tok-go').addEventListener('click', async () => {
    const v = $('tok').value.trim();
    const st = $('tok-st');
    if (!v) { st.className = 'stt no'; st.textContent = 'Cola o token de administração.'; return; }
    st.className = 'stt';
    st.textContent = 'A confirmar…';
    const r = await fetch(API + '/sensor', {method: 'POST', headers: {'content-type': 'application/json', 'x-admin-token': v}, body: JSON.stringify({scope: 'validar'})}).catch(() => null);
    if (r && (r.status === 401 || r.status === 429)) {
      st.className = 'stt no';
      st.textContent = 'Token inválido: não gravado.';
      return;
    }
    if (!r) { st.className = 'stt no'; st.textContent = 'Sem rede. O token não foi gravado.'; return; }
    localStorage.setItem('palmela_admin', v);
    localStorage.setItem('palmela_modo', 'admin');
    try { sessionStorage.removeItem('palmela_verpub'); } catch { /* ignora */ }
    loadMsg();
    st.className = 'stt ok';
    st.textContent = 'Entraste em ADMIN.';
    paintChrome();
    await pull();
    renderDefinicoes();
  });
  const out = $('tok-out');
  if (out) out.addEventListener('click', () => {
    localStorage.removeItem('palmela_admin');
    localStorage.setItem('palmela_modo', 'user');
    try { sessionStorage.removeItem('palmela_verpub'); } catch { /* ignora */ }
    loadMsg();
    paintChrome();
    pull();
    renderDefinicoes();
  });
  const pub = $('tok-pub');
  if (pub) pub.addEventListener('click', () => {
    try { sessionStorage.setItem('palmela_verpub', '1'); } catch { /* ignora */ }
    loadMsg();
    paintChrome();
    pull();
    renderDefinicoes();
  });
  const back = $('tok-back');
  if (back) back.addEventListener('click', () => {
    try { sessionStorage.removeItem('palmela_verpub'); } catch { /* ignora */ }
    loadMsg();
    paintChrome();
    pull();
    renderDefinicoes();
  });
}

function zoneKey(z) {
  const id = String(z.id || '').toUpperCase();
  if (/^Z0[1-7]$/.test(id)) return id;
  const m = String(z.id || '').match(/([1-7])/);
  return m ? 'Z0' + m[1] : null;
}

function applyLive(d) {
  const next = {};
  for (const z of d.zonas || []) {
    const key = zoneKey(z);
    if (!key) continue;
    const n = Math.max(0, Math.round(Number(z.pessoas)));
    next[key] = Number.isFinite(n) ? n : 0;
  }
  if (!ZONES.every(z => next[z.id] != null)) return false;
  let sum = ZONES.reduce((s, z) => s + next[z.id], 0);
  const published = Number.isFinite(Number(d.people_total_est)) ? Math.max(0, Math.round(Number(d.people_total_est))) : sum;
  if (sum !== published) {
    let best = ZONES[0].id;
    for (const z of ZONES) if (next[z.id] > next[best]) best = z.id;
    next[best] = Math.max(0, next[best] + (published - sum));
    sum = published;
  }
  counts = next;
  total = sum;
  sensors = (Array.isArray(d.sensors) ? d.sensors : []).filter(s => /^PAL26-0[1-7]$/.test(String(s.sensor_id || ''))).sort((a, b) => a.sensor_id.localeCompare(b.sensor_id));
  livePayload = d;
  live = true;
  scene.setCounts(counts);
  plan.setCounts(counts);
  paintRays();
  paintChrome();
  if (panelKey === 'sensores' && sensorTab === 'pessoas' && !(document.activeElement && document.activeElement.closest('#panel-body input, #panel-body select'))) renderPessoas();
  return true;
}

async function pull() {
  const h = headers(false);
  try {
    const r = await fetch(PRIMARY, {cache: 'no-store', headers: h});
    if (!r.ok) throw new Error('primary');
    if (!applyLive(await r.json())) throw new Error('shape');
  } catch {
    try {
      const r = await fetch(FALLBACK, {cache: 'no-store', headers: h});
      if (!r.ok) throw new Error('fallback');
      if (!applyLive(await r.json())) throw new Error('shape');
    } catch {
      live = false;
      paintChrome();
    }
  }
}

function placePills() {
  if (mode !== 'plan') {
    const sw = canvas.clientWidth || window.innerWidth;
    const sh = canvas.clientHeight || window.innerHeight;
    for (const b of pills.children) {
      const p = scene.project(b.dataset.zone);
      if (!p || p.behind || p.x < -40 || p.x > sw + 40 || p.y < -40 || p.y > sh + 40) {
        if (b.style.visibility !== 'hidden') b.style.visibility = 'hidden';
        continue;
      }
      if (b.style.visibility !== 'visible') b.style.visibility = 'visible';
      const tx = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -130%)`;
      if (b._tx !== tx) { b._tx = tx; b.style.transform = tx; }
    }
  }
  requestAnimationFrame(placePills);
}

function bind() {
  pills.innerHTML = ZONES.map(z => `<button type="button" class="pill${z.id === 'Z05' || z.id === 'Z03' ? ' warm' : ''}" data-zone="${z.id}"></button>`).join('');
  $('prompts').innerHTML = PROMPTS.map(([label, path]) => `<button type="button" class="prompt" data-q="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span></button>`).join('');
  pills.addEventListener('click', ev => {
    const b = ev.target.closest('[data-zone]');
    if (b) select(b.dataset.zone);
  });
  document.getElementById('modes').addEventListener('click', ev => {
    const b = ev.target.closest('[data-mode]');
    if (b) setMode(b.dataset.mode);
  });
  const segEl = document.querySelector('.seg');
  if (segEl) segEl.addEventListener('click', ev => {
    const b = ev.target.closest('[data-bots]');
    if (!b) return;
    if (b.dataset.bots === 'especificos') {
      activeBot = 'festival';
      closePanel();
      if (mode !== 'plus') setMode('plus');
      else paintChrome();
      ask('Conta-me o Viva o Natal no Largo de São João.');
    } else {
      activeBot = 'fluxos';
      closePanel();
      paintChrome();
    }
  });
  $('bots').addEventListener('click', ev => {
    const b = ev.target.closest('[data-bot]');
    if (!b) return;
    const key = b.dataset.bot;
    if (key === 'fluxos') {
      activeBot = 'fluxos';
      closePanel();
      ask('Quantas pessoas estão agora?');
      return;
    }
    openPanel(key);
  });
  $('prompts').addEventListener('click', ev => {
    const b = ev.target.closest('[data-q]');
    if (b) ask(b.dataset.q);
  });
  $('ask').addEventListener('submit', ev => {
    ev.preventDefault();
    const q = $('q');
    ask(q.value);
    q.value = '';
  });
  $('answer-x').addEventListener('click', () => { hideThread(); selected = null; scene.setSelected(null); plan.setSelected(null); paintChrome(); });
  $('answer-clear').addEventListener('click', () => {
    messages = [];
    try { localStorage.removeItem(chatKey()); } catch { /* ignora */ }
    renderThread();
  });
  $('panel-x').addEventListener('click', () => { activeBot = 'fluxos'; closePanel(); });
  $('pub-back').addEventListener('click', () => {
    try { sessionStorage.removeItem('palmela_verpub'); } catch { /* ignora */ }
    loadMsg();
    paintChrome();
    pull();
    if (panelKey === 'definicoes') renderDefinicoes();
    if (panelKey === 'sensores') renderSensores();
  });
  scene.onPick(id => select(id));
  const open = on => document.body.classList.toggle('nav-open', on);
  $('scrim').addEventListener('click', () => open(false));
  $('nav-open').addEventListener('click', () => open(true));
  addEventListener('keydown', ev => {
    if (ev.key === 'Escape') {
      selected = null;
      scene.setSelected(null);
      plan.setSelected(null);
      hideThread();
      activeBot = 'fluxos';
      closePanel();
      open(false);
    }
  });
  addEventListener('resize', () => scene.resize());
  setInterval(() => {
    const sub = document.querySelector('[data-janela]');
    if (sub) sub.textContent = legenda24();
  }, 15000);
}

async function main() {
  loadMsg();
  bind();
  paintChrome();
  const [enu, geo, divisoes] = await Promise.all([
    fetch('./data/largo_sao_joao_threejs_enu.json').then(r => r.json()),
    fetch('./data/mapa.geojson').then(r => r.json()),
    fetch('./data/divisoes.json').then(r => r.json())
  ]);
  scene.setData({enu, geo, divisoes});
  plan.setData({enu, geo, divisoes});
  setMode(mode);
  placePills();
  await pull();
  setInterval(pull, 30000);
}

main();

// --- Chat minimizável e foco limpo de lugares (18/12/2026) ---
(() => {
  const dockEl = document.getElementById('dock');
  const fabEl = document.getElementById('chat-fab');
  const minBtn = document.getElementById('dock-min');
  const qEl = document.getElementById('q');
  if (!dockEl || !fabEl) return;

  function setChatOpen(open) {
    dockEl.classList.toggle('is-min', !open);
    fabEl.hidden = !!open;
    fabEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && qEl) setTimeout(() => qEl.focus(), 40);
  }
  window.__setLightChatOpen = setChatOpen;
  setChatOpen(false);

  fabEl.addEventListener('click', () => setChatOpen(true));
  if (minBtn) minBtn.addEventListener('click', () => setChatOpen(false));

  const pillsEl = document.getElementById('pills');
  if (pillsEl) pillsEl.addEventListener('click', () => setChatOpen(false), true);
  const promptsEl = document.getElementById('prompts');
  if (promptsEl) promptsEl.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('button');
    if (btn && /focar|árvore|coreto|relat[oó]rio/i.test(btn.textContent || '')) {
      setTimeout(() => setChatOpen(false), 60);
    }
  }, true);
  const viewEl = document.getElementById('view');
  if (viewEl) viewEl.addEventListener('pointerdown', () => {
    if (!dockEl.classList.contains('is-min')) setChatOpen(false);
  });
})();
