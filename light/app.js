import {ZONES, pessoasLabel} from './geo.js';
import {createScene} from './scene.js';
import {createPlan} from './plan.js';

const PRIMARY = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/live';
const FALLBACK = 'https://iknjjgzmkpepzctsklod.supabase.co/functions/v1/palmela/live';
const TZ = 'Europe/Lisbon';

const params = new URLSearchParams(location.search);
if (params.get('embed') === '1') document.body.classList.add('embed');

const $ = id => document.getElementById(id);
const canvas = $('view');
const planHost = $('plan');
const pills = $('pills');
const inspect = $('inspect');
const zonesNav = $('zones');

let mode = params.get('vista') === '3d' ? 'day' : params.get('vista') === '2d' ? 'plan' : 'plus';
let selected = null;
let counts = {};
let total = null;
let live = false;

const scene = createScene(canvas);
const plan = createPlan(planHost, {select: id => select(id)});

function lisbonClock(d = new Date()) {
  return new Intl.DateTimeFormat('pt-PT', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false}).format(d);
}
function lisbonDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'}).format(d);
}

function paintChrome() {
  document.body.dataset.mode = mode;
  canvas.hidden = mode === 'plan';
  planHost.hidden = mode !== 'plan';
  pills.hidden = mode === 'plan';
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  const lab = pessoasLabel(total);
  $('tot').textContent = lab.num;
  $('unit').textContent = lab.unit;
  $('clock').textContent = lisbonClock();
  $('dot').className = live ? 'dot live' : 'dot wait';
  $('space-dot').className = live ? 'dot live' : 'dot wait';
  $('status').textContent = live ? 'Em direto' : 'A atualizar';
  zonesNav.querySelectorAll('button').forEach(b => {
    const n = counts[b.dataset.zone];
    b.querySelector('b').textContent = n == null ? '–' : new Intl.NumberFormat('pt-PT').format(n);
    b.classList.toggle('on', b.dataset.zone === selected);
  });
  pills.querySelectorAll('.pill').forEach(b => {
    const n = counts[b.dataset.zone];
    b.innerHTML = `${b.dataset.zone} · <b>${n == null ? '–' : n}</b>`;
    b.classList.toggle('on', b.dataset.zone === selected);
  });
  if (!selected) {
    inspect.hidden = true;
    inspect.innerHTML = '';
  } else {
    const z = ZONES.find(z => z.id === selected);
    const labZ = pessoasLabel(counts[z.id]);
    inspect.hidden = false;
    inspect.innerHTML = `<header><h2>${z.id} · ${z.nome}</h2><button type="button" class="x" id="inspect-x" aria-label="Voltar ao largo">×</button></header><p class="big">${labZ.num} <span>${labZ.word}</span></p><p>${z.nota}</p>`;
    $('inspect-x').addEventListener('click', () => select(null));
  }
  if (mode !== 'plan') scene.resize();
}

function select(id) {
  selected = selected === id ? null : id;
  scene.setSelected(selected);
  plan.setSelected(selected);
  paintChrome();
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
  zonesNav.innerHTML = ZONES.map(z => `<button type="button" data-zone="${z.id}"><em>${z.id}</em><span>${z.nome}</span><b>–</b></button>`).join('');
  pills.innerHTML = ZONES.map(z => `<button type="button" class="pill" data-zone="${z.id}">${z.id}</button>`).join('');
  zonesNav.addEventListener('click', ev => {
    const b = ev.target.closest('[data-zone]');
    if (b) select(b.dataset.zone);
  });
  pills.addEventListener('click', ev => {
    const b = ev.target.closest('[data-zone]');
    if (b) select(b.dataset.zone);
  });
  document.getElementById('modes').addEventListener('click', ev => {
    const b = ev.target.closest('[data-mode]');
    if (b) setMode(b.dataset.mode);
  });
  scene.onPick(id => select(id));
  const open = on => document.body.classList.toggle('nav-open', on);
  $('collapse').addEventListener('click', () => open(false));
  $('scrim').addEventListener('click', () => open(false));
  $('collapse-m').addEventListener('click', () => open(true));
  $('link-hoje').href = `../relatorios/cartao/${lisbonDay()}.html`;
  addEventListener('keydown', ev => { if (ev.key === 'Escape') select(null); });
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
  setInterval(() => { $('clock').textContent = lisbonClock(); }, 15000);
}

main();
