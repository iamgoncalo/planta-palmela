import {buildingsFrom, parkFrom, streetsFrom, installsFrom, zonesFrom, clipLine, centroid} from './geo.js';

const BOX = {minX: -130, maxX: 230, minY: -165, maxY: 155};
const VIEW = {x: -78, y: -112, w: 230, h: 200};

const WIDTH = {primary: 7.2, tertiary: 6.2, residential: 4.6, service: 3.1, footway: 1.7, steps: 1.5};
const STROKE = {primary: '#c5b7a4', tertiary: '#cbbfae', residential: '#d4c8b6', service: '#d9cfc0', footway: '#e4d9c8', steps: '#ddd3c4'};

function el(name, attrs, parent) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

function pathOf(pts) {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${(p[0]).toFixed(2)} ${(-p[1]).toFixed(2)}`).join(' ');
}

export function createPlan(host, hooks) {
  let vb = {...VIEW};
  let zones = [];
  let selected = null;
  const svg = el('svg', {viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}`, role: 'img'}, host);
  svg.setAttribute('aria-label', 'Planta do Largo de São João, Palmela');
  const chrome = document.createElement('div');
  chrome.className = 'plan-chrome';
  chrome.innerHTML = '<div class="plan-scale"><i></i><span>20 m</span></div><div class="plan-north" aria-label="Norte"><b>N</b><i></i></div>';
  host.appendChild(chrome);
  const layers = {};
    for (const name of ['ground', 'park', 'plaza', 'streets', 'buildings', 'installs', 'rays', 'labels', 'zones']) {
      layers[name] = el('g', {id: 'g-' + name}, svg);
    }
    layers.labels.setAttribute('pointer-events', 'none');

  function applyView() {
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    syncScale();
  }

  function setData(data) {
    zones = zonesFrom(data.divisoes);
    placed.length = 0;
    for (const g of Object.values(layers)) g.replaceChildren();
    const buildings = buildingsFrom(data.enu);
    const park = parkFrom(data.enu);
    const streets = streetsFrom(data.enu);
    const installs = installsFrom(data.geo);

    el('rect', {x: BOX.minX, y: -BOX.maxY, width: BOX.maxX - BOX.minX, height: BOX.maxY - BOX.minY, fill: '#e7efe0'}, layers.ground);

    if (park?.ring?.length) {
      el('path', {d: pathOf(park.ring) + ' Z', fill: '#d5e6cc', stroke: '#8eaa86', 'stroke-width': 0.6}, layers.park);
      const c = centroid(park.ring);
      placeLabel(c[0], -c[1], 'Largo de São João', 0, 'landmark');
    }

    const plazaPts = zones.flatMap(z => z.ring);
    if (plazaPts.length > 3) {
      // Soft limestone field under the seven zones, drawn as the union of their rings.
      for (const z of zones) {
        if (z.ring.length < 3) continue;
        el('path', {d: pathOf(z.ring) + ' Z', fill: '#f3ead8', stroke: 'none'}, layers.plaza);
      }
    }

    for (const s of streets) {
      const w = WIDTH[s.highway] || 1.8;
      const stroke = STROKE[s.highway] || '#ddd3c4';
      for (const part of clipLine(s.line, BOX)) {
        el('path', {d: pathOf(part), class: 'plan-street', stroke, 'stroke-width': w, fill: 'none'}, layers.streets);
      }
    }

    const buildingRings = [];
    for (const b of buildings) {
      if (b.tipo === 'coreto') continue;
      const c = centroid(b.ring);
      if (c[0] < BOX.minX || c[0] > BOX.maxX || c[1] < BOX.minY || c[1] > BOX.maxY) continue;
      const named = /Capela|Biblioteca|Cine|Coreto|Associação/.test(b.nome);
      el('path', {
        d: pathOf(b.ring) + ' Z',
        fill: named ? '#f7f1e6' : '#f3ecdf',
        stroke: named ? '#b7a48e' : '#d2c4b0',
        'stroke-width': named ? 0.7 : 0.35
      }, layers.buildings);
      buildingRings.push(b);
      if (b.nome && /Capela de São João|Biblioteca Municipal|Cine Teatro/.test(b.nome)) {
        const short = b.nome.replace('Municipal de Palmela', 'Municipal').replace('São João Baptista', 'S. João');
        placeLabel(c[0], -c[1], short, 0, 'landmark');
      }
    }

    const coreto = buildings.find(b => b.tipo === 'coreto');
    if (coreto) {
      el('path', {d: pathOf(coreto.ring) + ' Z', fill: '#fbf6ee', stroke: '#8d734c', 'stroke-width': 0.8}, layers.installs);
      const c = centroid(coreto.ring);
      placeLabel(c[0], -c[1], 'Coreto', 0, 'landmark');
    }

    for (const item of installs) {
      if (item.id === 'est-wc' || item.id === 'est-coreto' || item.id === 'palco-fonte-sonora') continue;
      const inside = buildingRings.some(b => pointRough(item.cx, item.cy, b.ring));
      if (inside) continue;
      const tone = item.id.includes('arvore') ? '#2f6b45' : item.id.includes('barraca') ? '#8d5a32' : item.id.includes('rulote') ? '#8a3d32' : '#9a7b52';
      el('path', {d: pathOf(item.ring) + ' Z', fill: 'rgba(255,252,247,.55)', stroke: tone, 'stroke-width': 0.45}, layers.installs);
    }

    for (const z of zones) {
      const g = el('g', {class: 'plan-badge', 'data-zone': z.id}, layers.zones);
      if (z.ring.length >= 3) {
        el('path', {
          d: pathOf(z.ring) + ' Z',
          fill: 'rgba(255,255,255,.18)',
          stroke: '#1f6b45',
          'stroke-width': 0.55,
          'stroke-dasharray': '1.4 1.1',
          'data-ring': z.id
        }, g);
      }
      const badge = el('g', {transform: `translate(${z.x.toFixed(2)} ${(-z.y).toFixed(2)})`}, g);
      el('rect', {x: -14, y: -4.2, width: 28, height: 8.4, rx: 4.2, fill: '#fffdf8', stroke: '#e4d5c4', 'stroke-width': 0.35, 'data-badge-box': z.id}, badge);
      const label = el('text', {y: 1.5, 'text-anchor': 'middle', 'font-size': 3.15, 'font-weight': 700, fill: '#241c16', 'data-badge': z.id}, badge);
      label.textContent = z.id;
      g.addEventListener('click', ev => { ev.stopPropagation(); hooks.select(z.id); });
    }

    labelStreets(streets);
    syncScale();
    paintSelected();
  }

  function pointRough(x, y, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi) inside = !inside;
    }
    return inside;
  }

  const placed = [];
  function mapScale() {
    const rect = svg.getBoundingClientRect();
    if (rect.width > 40 && rect.height > 40 && vb.w > 0 && vb.h > 0) {
      return Math.min(rect.width / vb.w, rect.height / vb.h);
    }
    return 4.4;
  }
  function badgeBox(z) {
    const pad = 2.2;
    return {x: z.x - 14 - pad, y: -z.y - 4.2 - pad, w: 28 + pad * 2, h: 8.4 + pad * 2};
  }
  function hits(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  function textBox(x, y, text, px, angleDeg) {
    const s = mapScale();
    const w = Math.max(4, text.length * px * 0.62) / s;
    const h = (px + 4) / s;
    const rad = angleDeg * Math.PI / 180;
    const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const bw = w * cos + h * sin;
    const bh = w * sin + h * cos;
    return {x: x - bw / 2, y: y - bh / 2, w: bw, h: bh};
  }
  function blocked(box) {
    return zones.some(z => hits(box, badgeBox(z))) || placed.some(p => hits(box, p));
  }
  function placeLabel(x, y, text, angle, kind) {
    const px = kind === 'landmark' ? 12 : 10;
    const spots = kind === 'landmark'
      ? [[0, 0], [0, 8], [0, -8], [12, 0], [-12, 0], [0, 16], [0, -16], [18, 8], [-18, -8], [22, 0], [-22, 0]]
      : [[0, 0]];
    for (const [ox, oy] of spots) {
      const box = textBox(x + ox, y + oy, text, px, angle);
      if (blocked(box)) continue;
      const t = el('text', {
        x: (x + ox).toFixed(2),
        y: (y + oy).toFixed(2),
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
        'font-size': (px / mapScale()).toFixed(3),
        'stroke-width': (2.2 / mapScale()).toFixed(3),
        class: kind === 'landmark' ? 'plan-label landmark' : 'plan-label'
      }, layers.labels);
      if (angle) t.setAttribute('transform', `rotate(${angle.toFixed(1)} ${(x + ox).toFixed(1)} ${(y + oy).toFixed(1)})`);
      t.textContent = text;
      placed.push(box);
      return true;
    }
    return false;
  }

  function labelStreets(streets) {
    const seen = new Set();
    for (const s of streets) {
      if (!s.nome || seen.has(s.nome) || s.highway === 'footway' || s.highway === 'steps') continue;
      const parts = clipLine(s.line, BOX);
      const part = parts.sort((a, b) => b.length - a.length)[0];
      if (!part || part.length < 2) continue;
      const a = part[0], b = part[part.length - 1];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 28) continue;
      seen.add(s.nome);
      let ang = Math.atan2(-dy, dx) * 180 / Math.PI;
      if (ang > 90 || ang < -90) ang += 180;
      const name = s.nome.length > 36 ? s.nome.slice(0, 34) + '…' : s.nome;
      const nx = -dy / len, ny = dx / len;
      let posted = false;
      for (const t of [0.5, 0.32, 0.68, 0.22, 0.78]) {
        if (posted) break;
        for (const off of [2.4, -2.4, 4.8, -4.8, 0]) {
          const x = a[0] + dx * t + nx * off;
          const y = -(a[1] + dy * t + ny * off);
          if (placeLabel(x, y, name, ang, 'street')) { posted = true; break; }
        }
      }
    }
  }

  function syncScale() {
    const bar = chrome.querySelector('.plan-scale i');
    if (!bar) return;
    const px = mapScale();
    bar.style.width = Math.round(Math.max(36, 20 * px)) + 'px';
  }

  function setRays(list) {
    layers.rays.replaceChildren();
    for (const s of list || []) {
      const r = Math.max(1.2, Number(s.r) || 12);
      el('circle', {
        cx: s.x.toFixed(2),
        cy: (-s.y).toFixed(2),
        r: r.toFixed(2),
        fill: s.warm ? 'rgba(232,160,74,.08)' : 'rgba(46,196,207,.08)',
        stroke: s.warm ? '#c4843a' : '#1f8a96',
        'stroke-width': 0.42,
        'stroke-dasharray': '1.15 0.85',
        'pointer-events': 'none'
      }, layers.rays);
    }
  }

  function setCounts(counts) {
    for (const z of zones) {
      const n = counts[z.id];
      const node = svg.querySelector(`[data-badge="${z.id}"]`);
      if (!node) continue;
      const text = `${z.id} · ${n == null ? '–' : n}`;
      node.textContent = text;
      const box = node.parentElement?.querySelector('[data-badge-box]');
      if (box) {
        const w = Math.max(28, text.length * 1.72 + 3.2);
        box.setAttribute('x', (-w / 2).toFixed(2));
        box.setAttribute('width', w.toFixed(2));
      }
    }
  }

  function paintSelected() {
    svg.querySelectorAll('[data-ring]').forEach(n => {
      const on = n.getAttribute('data-ring') === selected;
      n.setAttribute('stroke-width', on ? '1.3' : '0.55');
      n.setAttribute('stroke', on ? '#8a1e2a' : '#1f6b45');
    });
  }

  function setSelected(id) {
    selected = id;
    paintSelected();
  }

  let drag = null;
  svg.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.plan-badge')) return;
    drag = {x: ev.clientX, y: ev.clientY, vb: {...vb}, moved: false};
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener('pointermove', ev => {
    if (!drag) return;
    const rect = svg.getBoundingClientRect();
    const dx = (ev.clientX - drag.x) / rect.width * drag.vb.w;
    const dy = (ev.clientY - drag.y) / rect.height * drag.vb.h;
    if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 4) drag.moved = true;
    vb = {x: drag.vb.x - dx, y: drag.vb.y - dy, w: drag.vb.w, h: drag.vb.h};
    applyView();
  });
  svg.addEventListener('pointerup', () => { drag = null; });
  svg.addEventListener('wheel', ev => {
    ev.preventDefault();
    const scale = ev.deltaY > 0 ? 1.08 : 0.92;
    const next = Math.min(640, Math.max(80, vb.w * scale));
    const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2;
    const h = next * (vb.h / vb.w);
    vb = {x: cx - next / 2, y: cy - h / 2, w: next, h};
    applyView();
  }, {passive: false});
  svg.addEventListener('click', () => { if (!drag?.moved) hooks.select(null); });

  if (typeof ResizeObserver === 'function') new ResizeObserver(() => syncScale()).observe(host);
  return {setData, setCounts, setSelected, setRays, reset() { vb = {...VIEW}; applyView(); }};
}
