import {ZONES, pessoasLabel} from './geo.js';
import {createScene} from './scene.js';
import {createPlan} from './plan.js';

const PRIMARY = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/live';
const FALLBACK = 'https://iknjjgzmkpepzctsklod.supabase.co/functions/v1/palmela/live';
const API = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela';
const TZ = 'Europe/Lisbon';

const CALL = {
  Z01: 'Mercado superior',
  Z02: 'Mercado inferior',
  Z03: 'Casa do Pai Natal',
  Z04: 'Rulotes',
  Z05: 'Árvore de Natal',
  Z06: 'Bosque',
  Z07: 'Coreto'
};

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

const $ = id => document.getElementById(id);
const canvas = $('view');
const planHost = $('plan');
const pills = $('pills');
const answer = $('answer');

let mode = params.get('vista') === '3d' ? 'day' : params.get('vista') === '2d' ? 'plan' : 'plus';
let selected = null;
let counts = {};
let total = null;
let live = false;
let activeBot = 'fluxos';
let refreshAnswer = null;

const scene = createScene(canvas);
const plan = createPlan(planHost, {select: id => select(id)});

function lisbonClock(d = new Date()) {
  return new Intl.DateTimeFormat('pt-PT', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false}).format(d);
}
function lisbonDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'}).format(d);
}
function urlHoje() { return `${API}/relatorio.pdf?estilo=completo&dia=${lisbonDay()}`; }
function urlEvento() { return `${API}/relatorio.pdf?estilo=completo&modo=externo`; }
function fold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function line(id) {
  const lab = pessoasLabel(counts[id]);
  return `${CALL[id]} — ${lab.value == null ? '–' : lab.num + ' ' + lab.word}`;
}
function rows() {
  return ZONES.slice().sort((a, b) => (counts[b.id] ?? -1) - (counts[a.id] ?? -1)).map(z => line(z.id));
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
  pills.querySelectorAll('.pill').forEach(b => {
    const id = b.dataset.zone;
    const zLab = pessoasLabel(counts[id]);
    const count = zLab.value == null ? '–' : `${zLab.num} ${zLab.word}`;
    b.replaceChildren();
    const dot = document.createElement('i');
    const text = document.createElement('span');
    text.textContent = `${CALL[id]} · ${count}`;
    b.append(dot, text);
    b.classList.toggle('on', id === selected);
  });
  if (mode !== 'plan') scene.resize();
}

function showAnswer({title, body, list, href, hrefLabel, keep}) {
  answer.hidden = false;
  $('answer-title').textContent = title || '';
  $('answer-body').textContent = body || '';
  const ul = $('answer-list');
  ul.replaceChildren();
  for (const row of list || []) {
    const li = document.createElement('li');
    li.textContent = row;
    ul.appendChild(li);
  }
  ul.hidden = !(list && list.length);
  const a = $('answer-link');
  if (href) {
    a.hidden = false;
    a.href = href;
    a.textContent = hrefLabel || 'Abrir';
  } else a.hidden = true;
  if (!keep) refreshAnswer = null;
}

function hideAnswer() {
  answer.hidden = true;
  refreshAnswer = null;
}

function select(id) {
  selected = selected === id ? null : id;
  scene.setSelected(selected);
  plan.setSelected(selected);
  paintChrome();
  if (!selected) hideAnswer();
  else answerZone(selected);
}

function focusZone(id) {
  selected = id;
  if (mode === 'plan') setMode('plus');
  scene.setSelected(id);
  plan.setSelected(id);
  paintChrome();
  answerZone(id);
}

function reveal() {
  if (mode === 'plan') setMode('plus');
}

function answerZone(id) {
  const lab = pessoasLabel(counts[id]);
  showAnswer({
    title: CALL[id],
    body: lab.value == null ? 'A contagem ao vivo desta zona ainda está a atualizar.' : `${lab.num} ${lab.word} agora.`,
    keep: true
  });
  refreshAnswer = () => answerZone(id);
}

function answerTotal() {
  reveal();
  if (!live || total == null) {
    showAnswer({title: 'Largo de São João', body: 'A contagem ao vivo ainda está a atualizar.'});
    return;
  }
  const lab = pessoasLabel(total);
  showAnswer({
    title: 'Largo de São João',
    body: `${lab.num} ${lab.word} agora, em direto.`,
    list: rows(),
    keep: true
  });
  refreshAnswer = answerTotal;
}

function answerBusiest() {
  if (!live) {
    showAnswer({title: 'Zona mais cheia', body: 'A contagem ao vivo ainda está a atualizar.'});
    return;
  }
  let best = [];
  let n = -1;
  for (const z of ZONES) {
    const v = counts[z.id];
    if (v == null || !Number.isFinite(v)) continue;
    if (v > n) { n = v; best = [z]; }
    else if (v === n) best.push(z);
  }
  if (!best.length) {
    showAnswer({title: 'Zona mais cheia', body: 'A contagem ao vivo ainda está a atualizar.'});
    return;
  }
  selected = best[0].id;
  if (mode === 'plan') setMode('plus');
  scene.setSelected(selected);
  plan.setSelected(selected);
  paintChrome();
  const lab = pessoasLabel(n);
  const names = best.map(z => CALL[z.id]);
  showAnswer({
    title: names.join(' e '),
    body: names.length > 1
      ? `Estão empatadas, com ${lab.num} ${lab.word} cada.`
      : `É a zona mais cheia, com ${lab.num} ${lab.word}.`,
    list: rows(),
    keep: true
  });
  refreshAnswer = answerBusiest;
}

function answerSensors() {
  reveal();
  showAnswer({
    title: 'Sensores',
    body: live ? '7 zonas no Largo de São João, em direto.' : '7 zonas no Largo de São João. A contagem ainda está a atualizar.',
    list: rows(),
    keep: true
  });
  refreshAnswer = answerSensors;
}

function openReport(kind) {
  reveal();
  const hoje = kind === 'hoje';
  const url = hoje ? urlHoje() : urlEvento();
  window.open(url, '_blank', 'noopener');
  showAnswer({
    title: hoje ? 'Relatório de hoje' : 'Relatório do evento',
    body: hoje
      ? 'O PDF de hoje é gerado ao vivo, na hora de Lisboa.'
      : 'O PDF do evento é gerado ao vivo.',
    href: url,
    hrefLabel: 'Abrir o PDF'
  });
}

function ask(raw) {
  const q = fold(raw).trim();
  if (!q) return;
  if (/relatorio do evento|relatorio evento|relatorio completo/.test(q)) return openReport('evento');
  if (/relatorio de hoje|relatorio hoje|relatorio diario/.test(q)) return openReport('hoje');
  if (/mais cheia|mais cheio|lotad/.test(q)) return answerBusiest();
  if (/sensor/.test(q)) return answerSensors();
  if (/(quant|pessoa|gente)/.test(q) && /arvore/.test(q)) return focusZone('Z05');
  if (/(quant|pessoa|gente)/.test(q) && /coreto/.test(q)) return focusZone('Z07');
  if (/(quant|pessoa|gente)/.test(q) && /bosque/.test(q)) return focusZone('Z06');
  if (/(quant|pessoa|gente)/.test(q) && /pai natal|presepio/.test(q)) return focusZone('Z03');
  if (/(quant|pessoa|gente)/.test(q) && /rulote/.test(q)) return focusZone('Z04');
  if (/(quant|pessoa|gente)/.test(q) && /mercado inferior/.test(q)) return focusZone('Z02');
  if (/(quant|pessoa|gente)/.test(q) && /mercado/.test(q)) return focusZone('Z01');
  if (/arvore|z05|zona 5/.test(q)) return focusZone('Z05');
  if (/coreto|z07|zona 7/.test(q)) return focusZone('Z07');
  if (/bosque|z06|zona 6/.test(q)) return focusZone('Z06');
  if (/pai natal|presepio|z03|zona 3/.test(q)) return focusZone('Z03');
  if (/rulote|z04|zona 4/.test(q)) return focusZone('Z04');
  if (/mercado inferior|z02|zona 2/.test(q)) return focusZone('Z02');
  if (/mercado superior|z01|zona 1|chale/.test(q)) return focusZone('Z01');
  if (/quant|pessoa|gente|agora|total|fluxo/.test(q)) return answerTotal();
  if (/festival|natal/.test(q)) {
    activeBot = 'festival';
    reveal();
    if (mode !== 'plus') setMode('plus');
    else paintChrome();
    const lab = pessoasLabel(total);
    showAnswer({
      title: 'Planta Smart Festival',
      body: live && lab.value != null
        ? `Viva o Natal · Palmela. ${lab.num} ${lab.word} agora no Largo de São João.`
        : 'Viva o Natal · Palmela. A contagem ao vivo ainda está a atualizar.',
      keep: true
    });
    refreshAnswer = () => ask(raw);
    return;
  }
  showAnswer({
    title: 'Largo de São João',
    body: 'Podes perguntar quantas pessoas estão agora, qual é a zona mais cheia, focar uma zona ou abrir um relatório.'
  });
}

function setMode(next) {
  mode = next;
  scene.setMode(mode === 'day' ? 'day' : 'plus');
  const p = new URLSearchParams(location.search);
  p.set('vista', mode === 'day' ? '3d' : mode === 'plan' ? '2d' : '3d+');
  history.replaceState(null, '', '?' + p.toString());
  paintChrome();
}

function applyLive(d) {
  const next = {};
  for (const z of d.zonas || []) {
    const id = String(z.id || '').toUpperCase();
    const key = /^Z0[1-7]$/.test(id) ? id : (String(z.id || '').match(/([1-7])/) ? 'Z0' + String(z.id).match(/([1-7])/)[1] : null);
    if (!key) continue;
    const n = Math.max(0, Math.round(Number(z.pessoas)));
    next[key] = Number.isFinite(n) ? n : 0;
  }
  if (!ZONES.every(z => next[z.id] != null)) return false;
  counts = next;
  total = Number.isFinite(Number(d.people_total_est)) ? Math.max(0, Math.round(Number(d.people_total_est))) : ZONES.reduce((s, z) => s + counts[z.id], 0);
  live = true;
  scene.setCounts(counts);
  plan.setCounts(counts);
  paintChrome();
  if (refreshAnswer) refreshAnswer();
  return true;
}

async function pull() {
  try {
    const r = await fetch(PRIMARY, {cache: 'no-store'});
    if (!r.ok) throw new Error('primary');
    if (!applyLive(await r.json())) throw new Error('shape');
  } catch {
    try {
      const r = await fetch(FALLBACK, {cache: 'no-store'});
      if (!r.ok) throw new Error('fallback');
      if (!applyLive(await r.json())) throw new Error('shape');
    } catch {
      live = false;
      paintChrome();
      if (refreshAnswer) refreshAnswer();
    }
  }
}

function placePills() {
  if (mode !== 'plan') {
    for (const b of pills.children) {
      const p = scene.project(b.dataset.zone);
      if (!p || p.behind) { b.style.visibility = 'hidden'; continue; }
      b.style.visibility = 'visible';
      b.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -130%)`;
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
  document.querySelector('.seg').addEventListener('click', ev => {
    const b = ev.target.closest('[data-bots]');
    if (!b) return;
    if (b.dataset.bots === 'especificos') {
      activeBot = 'festival';
      if (mode !== 'plus') setMode('plus');
      else paintChrome();
    } else {
      activeBot = 'fluxos';
      paintChrome();
    }
  });
  $('bots').addEventListener('click', ev => {
    const b = ev.target.closest('[data-bot]');
    if (!b || ev.target.closest('a')) return;
    activeBot = b.dataset.bot;
    if (activeBot === 'fluxos') answerTotal();
    else if (activeBot === 'sensores') answerSensors();
    else if (activeBot === 'festival') {
      if (mode !== 'plus') setMode('plus');
      ask('Planta Smart Festival');
    }
    paintChrome();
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
  $('answer-x').addEventListener('click', () => { hideAnswer(); selected = null; scene.setSelected(null); plan.setSelected(null); paintChrome(); });
  scene.onPick(id => select(id));
  const open = on => document.body.classList.toggle('nav-open', on);
  $('scrim').addEventListener('click', () => open(false));
  $('nav-open').addEventListener('click', () => open(true));
  $('link-hoje').href = urlHoje();
  $('link-evento').href = urlEvento();
  addEventListener('keydown', ev => {
    if (ev.key === 'Escape') { selected = null; scene.setSelected(null); plan.setSelected(null); hideAnswer(); paintChrome(); open(false); }
  });
  addEventListener('resize', () => scene.resize());
}

async function main() {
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
