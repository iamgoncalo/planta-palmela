import {POSTS, ZONES, STRUCTURES, STARS, FOUNTAIN, BOUNDS, walkable, comfortOf} from './world.js';
import {getMeteo} from './flows.js';

const LINKS = [['Z01','Z02'],['Z02','Z07'],['Z01','Z07'],['Z07','Z03'],['Z03','Z06'],['Z07','Z04'],['Z04','Z06'],['Z06','Z05'],['Z04','Z05'],['Z03','Z07']];
const COATS = ['#d7263d', '#1f6b45', '#f4efe6', '#1a7f8a', '#8c2f39', '#245c43'];
const STAR_KEY = 'palmela_v3_stars';

const byId = id => POSTS.find(p => p.id === id);

export function createScene(canvas, mini, hooks) {
  const ctx = canvas.getContext('2d', {alpha:false});
  const mctx = mini.getContext('2d');
  let w = 1, h = 1, k = 20, raf = 0, last = 0, running = true;
  const cam = {x:10, y:18};
  const avatar = {x:4.5, y:-9.5, facing:Math.PI / 2, gait:0};
  const held = new Set();
  const stick = {x:0, y:0, on:false};
  const flakes = Array.from({length:70}, () => spawnFlake(true));
  const motes = Array.from({length:48}, () => ({x:Math.random(), y:Math.random(), p:Math.random() * 6}));
  const wind = Array.from({length:80}, () => ({x:Math.random(), y:Math.random(), a:Math.random()}));
  let walkers = [];
  const visitors = POSTS.map((p, i) => ({a:p, b:POSTS[(i + 2) % POSTS.length], u:i / 7, s:0.035 + (i % 3) * 0.012, hat:i % 2 === 0, coat:COATS[i % COATS.length]}));
  let collected = new Set();
  try { collected = new Set(JSON.parse(sessionStorage.getItem(STAR_KEY) || '[]')); } catch { collected = new Set(); }

  function spawnFlake(any) {
    return {x:Math.random(), y:any ? Math.random() : -0.02, s:0.4 + Math.random() * 1.3, v:0.08 + Math.random() * 0.22, drift:Math.random() * 6.28};
  }
  function saveStars() { try { sessionStorage.setItem(STAR_KEY, JSON.stringify([...collected])); } catch { /* ignore */ } }

  function view() { return hooks.get(); }
  function basis(vista) {
    const yaw = vista === 'gta' ? -0.62 : vista === '2d' ? -0.7 : -0.55;
    return {yaw, flat:vista === '2d' ? 1 : vista === 'gta' ? 0.66 : 0.56, lift:vista === '2d' ? 0 : vista === 'gta' ? 0.92 : 1, c:Math.cos(yaw), s:Math.sin(yaw)};
  }
  function plane(x, y, z, b) {
    const xr = x * b.c - y * b.s;
    const yr = x * b.s + y * b.c;
    return [xr, -yr * b.flat - z * b.lift];
  }
  function project(x, y, z = 0) {
    const v = view();
    const b = basis(v.vista);
    const [px, py] = plane(x, y, z, b);
    const [cx, cy] = plane(cam.x, cam.y, 0, b);
    return [originX + (px - cx) * k, originY + (py - cy) * k];
  }
  let originX = 0, originY = 0;

  function resize() {
    const dpr = Math.min(1.6, devicePixelRatio || 1);
    w = Math.max(1, canvas.clientWidth);
    h = Math.max(1, canvas.clientHeight);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const md = Math.min(2, devicePixelRatio || 1);
    mini.width = Math.round(mini.clientWidth * md);
    mini.height = Math.round(mini.clientHeight * md);
    mctx.setTransform(md, 0, 0, md, 0, 0);
  }

  function hudRects() {
    const host = canvas.getBoundingClientRect();
    const out = [];
    for (const id of ['livecard', 'controls', 'views', 'ask', 'stick', 'act', 'minimap', 'layers-pop', 'detail', 'prompt', 'wxpill']) {
      const el = document.getElementById(id);
      if (!el || el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      out.push({x:r.left - host.left, y:r.top - host.top, w:r.width, h:r.height});
    }
    return out;
  }

  function fit() {
    const v = view();
    const b = basis(v.vista);
    if (v.vista === 'gta') {
      k = w < 820 ? 11 : 9.2;
      originX = w * 0.5;
      originY = h * (w < 820 ? 0.56 : 0.52);
      return;
    }
    const pads = padsFor();
    cam.x = 12;
    cam.y = 16;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const take = (x, y, z) => {
      const [px, py] = plane(x, y, z, b);
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    };
    for (const p of POSTS) {
      take(p.x - 16, p.y - 16, 0);
      take(p.x + 16, p.y + 16, 0);
      take(p.x, p.y, v.vista === '2d' ? 0 : 8);
    }
    for (const z of ZONES) for (const p of z.poly) take(p[0], p[1], 0);
    const [cx, cy] = plane(cam.x, cam.y, 0, b);
    const vw = Math.max(40, w - pads.l - pads.r);
    const vh = Math.max(40, h - pads.t - pads.b);
    const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    k = Math.min(vw / bw, vh / bh) * (v.vista === '2d' ? 0.96 : 1.34);
    originX = pads.l + vw / 2 - (cx - (minX + maxX) / 2) * 0;
    originX = pads.l + vw / 2;
    originY = pads.t + vh / 2;
    cam.x = 12; cam.y = 16;
    // Shift the centroid into the padded viewport.
    const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
    originX = pads.l + vw / 2 - (midX - cx) * k;
    originY = pads.t + vh / 2 - (midY - cy) * k;
  }
  function padsFor() {
    const narrow = w < 860;
    const card = document.getElementById('livecard');
    let l = 24, t = 24, r = 24, b = 96;
    if (card) {
      const cr = card.getBoundingClientRect();
      const br = canvas.getBoundingClientRect();
      if (narrow) t = Math.max(t, cr.bottom - br.top + 16);
      else l = Math.max(l, cr.right - br.left + 18);
    }
    if (narrow) b = 150;
    return {l, t, r, b};
  }

  function palette(luz) {
    if (luz === 'noite') return {grass:'#8eae98', grass2:'#9fbfa6', stone:'#e7e2d6', path:'#f4efe6', wall:'#fbf7f1', wall2:'#f0e7da', roof:'#f7f5f2', wood:'#c4a27a', wood2:'#a98460', pine:'#246b45', pine2:'#3d9460', snow:0.72, glow:0.8, shadow:'rgba(62, 88, 74, .22)'};
    if (luz === 'por') return {grass:'#b7c490', grass2:'#c9d4a4', stone:'#f3eadc', path:'#fbf6ee', wall:'#fffaf4', wall2:'#f6ecdf', roof:'#fbf8f4', wood:'#d0aa7e', wood2:'#b48b62', pine:'#2f7d4c', pine2:'#49a066', snow:0.4, glow:0.42, shadow:'rgba(120, 96, 64, .16)'};
    return {grass:'#b7c48e', grass2:'#c8d6a4', stone:'#f6f1e8', path:'#fbf8f3', wall:'#fffcf8', wall2:'#f4eee6', roof:'#f7f8f6', wood:'#c9a56e', wood2:'#b08b58', pine:'#2c7a46', pine2:'#3f9458', snow:0.22, glow:0.08, shadow:'rgba(86, 102, 62, .18)'};
  }

  function step(dt) {
    const v = view();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (v.vista !== 'gta') held.clear();
    if (v.vista === 'gta') {
      let ix = stick.on ? stick.x : 0, iy = stick.on ? stick.y : 0;
      if (held.has('right')) ix += 1;
      if (held.has('left')) ix -= 1;
      if (held.has('down')) iy += 1;
      if (held.has('up')) iy -= 1;
      const len = Math.hypot(ix, iy);
      if (len > 0.08) {
        const b = basis('gta');
        const p0 = plane(avatar.x, avatar.y, 0, b);
        const px = plane(avatar.x + 1, avatar.y, 0, b);
        const py = plane(avatar.x, avatar.y + 1, 0, b);
        const dx = [px[0] - p0[0], px[1] - p0[1]];
        const dy = [py[0] - p0[0], py[1] - p0[1]];
        const sx = ix / len, sy = iy / len;
        const det = dx[0] * dy[1] - dx[1] * dy[0] || 1;
        const wx = (sx * dy[1] - sy * dy[0]) / det;
        const wy = (dx[0] * sy - dx[1] * sx) / det;
        const speed = (held.has('run') ? 18 : 12) * (reduce ? 1 : 1);
        const nx = avatar.x + wx * speed * dt;
        const ny = avatar.y + wy * speed * dt;
        if (walkable(nx, avatar.y)) avatar.x = nx;
        if (walkable(avatar.x, ny)) avatar.y = ny;
        avatar.facing = Math.atan2(wy, wx);
        avatar.gait += dt * (reduce ? 2 : 9);
      }
      const f = 1 - Math.exp(-dt * 8);
      cam.x += (avatar.x - cam.x) * f;
      cam.y += (avatar.y - cam.y) * f;
      for (const star of STARS) {
        if (!collected.has(star.id) && Math.hypot(star.x - avatar.x, star.y - avatar.y) < 2.5) {
          collected.add(star.id);
          saveStars();
        }
      }
    }
    syncWalkers(v, dt, reduce);
    for (const person of visitors) {
      person.u += person.s * dt * (reduce ? 0.4 : 1);
      if (person.u >= 1) { person.u = 0; const n = person.a; person.a = person.b; person.b = POSTS[(POSTS.indexOf(person.a) + 3) % POSTS.length]; if (person.b === person.a) person.b = n; }
    }
    for (const f of flakes) {
      f.y += f.v * dt * (reduce ? 0.35 : 1);
      f.x += Math.sin(f.drift + f.y * 4) * 0.02 * dt;
      if (f.y > 1.05) Object.assign(f, spawnFlake(false));
    }
  }

  function syncWalkers(v, dt, reduce) {
    const counts = v.counts || {};
    const raw = POSTS.map(p => Math.max(0, Number(counts[p.id]) || 0));
    const sum = raw.reduce((a, b) => a + b, 0);
    const budget = Math.min(36, sum);
    const exact = raw.map(n => sum ? budget * n / sum : 0);
    const base = exact.map(Math.floor);
    let left = budget - base.reduce((a, b) => a + b, 0);
    const order = exact.map((n, i) => ({i, f:n - base[i]})).sort((a, b) => b.f - a.f);
    for (let i = 0; i < left; i++) base[order[i % order.length].i]++;
    const next = [];
    POSTS.forEach((p, i) => {
      const have = walkers.filter(wk => wk.id === p.id);
      while (have.length < base[i]) {
        have.push({id:p.id, ang:Math.random() * 6.28, rad:2.2 + Math.random() * 3.4, speed:(0.35 + Math.random()) * (Math.random() < 0.5 ? -1 : 1), hat:Math.random() < 0.55, coat:COATS[(have.length + i) % COATS.length], gait:Math.random() * 6, bob:Math.random() * 6});
      }
      have.length = base[i];
      for (const wk of have) {
        wk.ang += wk.speed * dt * (reduce ? 0.4 : 1);
        wk.gait += dt * 6;
        wk.x = p.x + Math.cos(wk.ang) * wk.rad;
        wk.y = p.y + Math.sin(wk.ang) * wk.rad * 0.8;
        if (!walkable(wk.x, wk.y)) { wk.speed *= -1; wk.rad = Math.max(1.4, wk.rad - 0.4); }
        next.push(wk);
      }
    });
    walkers = next;
  }

  function draw(now) {
    const v = view();
    const pal = palette(v.luz || 'dia');
    fit();
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, w, h);
    meadow(pal);
    if (v.vista === '2d') drawPlan(pal, v, now);
    else drawIso(pal, v, now);
    if (pal.snow > 0.15) drawSnow(pal);
    drawBadges(v);
    if (v.vista === 'gta') drawMinimap(v);
    else { mctx.clearRect(0, 0, mini.clientWidth, mini.clientHeight); }
  }

  function meadow(pal) {
    ctx.fillStyle = pal.grass2;
    for (let i = 0; i < 18; i++) {
      const x = ((i * 97) % 100) / 100 * w;
      const y = ((i * 53) % 100) / 100 * h;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.ellipse(x, y, 90 + (i % 4) * 30, 34 + (i % 3) * 10, i * 0.4, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPlan(pal, v, now) {
    fillPoly(siteHull(18), pal.stone, null);
    for (const z of ZONES) fillPoly(z.poly, zoneTint(z.id), zoneStroke(z.id));
    for (const [a, b] of LINKS) pathBetween(a, b, pal.path, v.vista === '2d' ? 7 : 5);
    for (const s of STRUCTURES) drawPlanItem(s, pal);
    pool(FOUNTAIN.x, FOUNTAIN.y, 0, 26, 'rgba(90,180,230,.35)');
    drawFlows(v, now, pal);
    for (const wk of walkers) dotPerson(wk.x, wk.y, wk.coat, wk.hat);
    if (v.vista === 'gta') drawAvatar(pal);
    for (const star of STARS) if (!collected.has(star.id)) drawStar(star.x, star.y, now / 700, pal);
    if (v.selected) ring(byId(v.selected), pal);
  }

  function drawIso(pal, v, now) {
    // Ground
    fillPoly(siteHull(46), pal.stone, 'rgba(255,255,255,.45)');
    for (const z of ZONES) fillPoly(z.poly, 'rgba(255,252,246,.28)', null);
    for (const [a, b] of LINKS) pathBetween(a, b, pal.path, 6.2);
    pool(FOUNTAIN.x, FOUNTAIN.y, 0.2, 18 + k * 0.4, 'rgba(120,190,220,.35)');
    const items = [];
    for (let i = 0; i < 34; i++) {
      const a = i / 34 * Math.PI * 2;
      const rad = 88 + (i % 5) * 8;
      const x = 12 + Math.cos(a) * rad, y = 16 + Math.sin(a) * rad * 0.75;
      const sc = 0.85 + (i % 4) * 0.22;
      items.push({y, draw:() => { groundShadow(x, y, 7 * sc, pal); pineCone(x, y, sc, pal); }});
    }
    for (const s of STRUCTURES) items.push({y:s.y, draw:() => { groundShadow(s.x, s.y, (s.w || s.r || 2) * 3.2, pal); drawStructure(s, pal, now); }});
    for (const wk of walkers) items.push({y:wk.y, draw:() => drawPerson(wk.x, wk.y, wk, pal)});
    for (const person of visitors) {
      const e = person.u < 0.5 ? 2 * person.u * person.u : 1 - Math.pow(-2 * person.u + 2, 2) / 2;
      const x = person.a.x + (person.b.x - person.a.x) * e;
      const y = person.a.y + (person.b.y - person.a.y) * e;
      items.push({y, draw:() => drawPerson(x, y, person, pal, 0.9)});
    }
    if (v.vista === 'gta') items.push({y:avatar.y, draw:() => drawAvatar(pal)});
    for (const star of STARS) if (!collected.has(star.id)) items.push({y:star.y, draw:() => drawStar(star.x, star.y, now / 700, pal)});
    items.sort((a, b) => b.y - a.y);
    for (const it of items) it.draw();
    glowPools(pal);
    drawFlows(v, now, pal);
    if (v.selected) ring(byId(v.selected), pal);
    bulbsAlong(pal, now);
  }

  function glowPools(pal) {
    if (pal.glow < 0.15) return;
    const tree = byId('Z05'), nat = byId('Z03'), core = byId('Z07');
    pool(tree.x, tree.y, 4, 70 + pal.glow * 40, `rgba(255,220,140,${0.18 * pal.glow})`);
    pool(nat.x, nat.y, 2, 56, `rgba(255,196,120,${0.22 * pal.glow})`);
    pool(core.x, core.y, 3, 48, `rgba(120,220,190,${0.12 * pal.glow})`);
  }

  function bulbsAlong(pal, now) {
    ctx.save();
    for (const [a, b] of LINKS) {
      const A = byId(a), B = byId(b);
      for (let t = 0; t <= 1; t += 0.12) {
        const x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t;
        const z = 3.1 + Math.sin(t * 8 + now / 400) * 0.15;
        const [sx, sy] = project(x, y, z);
        const colors = ['#e23b4a', '#f4efe6', '#1fa36a', '#7fd4ff'];
        ctx.fillStyle = pal.glow > 0.2 ? colors[Math.floor(t * 20) % 4] : 'rgba(255,255,255,.35)';
        ctx.globalAlpha = 0.45 + pal.glow * 0.55;
        ctx.beginPath(); ctx.arc(sx, sy, Math.max(1.4, k * 0.07), 0, 7); ctx.fill();
      }
    }
    ctx.restore();
  }

  function siteHull(pad) {
    const pts = [];
    for (const z of ZONES) for (const p of z.poly) pts.push(p);
    const c = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map(v => v / pts.length);
    const grown = pts.map(p => {
      const dx = p[0] - c[0], dy = p[1] - c[1], len = Math.hypot(dx, dy) || 1;
      return [p[0] + dx / len * pad, p[1] + dy / len * pad];
    });
    const sorted = grown.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of sorted) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      const p = sorted[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    upper.pop(); lower.pop();
    return lower.concat(upper);
  }
  function fillPoly(poly, fill, stroke) {
    ctx.beginPath();
    poly.forEach((p, i) => {
      const [sx, sy] = project(p[0], p[1], 0.02);
      if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
    });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
  function pathBetween(a, b, color, width) {
    const A = byId(a), B = byId(b);
    const mx = (A.x + B.x) / 2 + (B.y - A.y) * 0.08;
    const my = (A.y + B.y) / 2 - (B.x - A.x) * 0.08;
    ctx.beginPath();
    for (let i = 0; i <= 18; i++) {
      const t = i / 18, u = 1 - t;
      const x = u * u * A.x + 2 * u * t * mx + t * t * B.x;
      const y = u * u * A.y + 2 * u * t * my + t * t * B.y;
      const [sx, sy] = project(x, y, 0.05);
      if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
    }
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(width, k * 0.55); ctx.lineCap = 'round'; ctx.stroke();
  }
  function roundWorld() { /* ground is the grass fill */ }
  function zoneTint(id) {
    const map = {Z01:'#f8e4e6', Z02:'#f8e8dc', Z03:'#f6edd4', Z04:'#f7e3d8', Z05:'#dcefdc', Z06:'#d5ead4', Z07:'#e4eaf4'};
    return map[id];
  }
  function zoneStroke(id) {
    return id === 'Z07' ? '#c4493a' : id === 'Z05' ? '#1f7a45' : '#2c6b52';
  }

  function drawPlanItem(s, pal) {
    if (s.kind === 'stall') footprint(s.x, s.y, s.w, s.d, '#c23b45', '#fff');
    else if (s.kind === 'truck') footprint(s.x, s.y, s.w, s.d, s.tint ? '#f4efe8' : '#b43340', '#7a2a32');
    else if (s.kind === 'pine') {
      const [sx, sy] = project(s.x, s.y, 0);
      ctx.fillStyle = '#1e6b3a'; ctx.beginPath(); ctx.arc(sx, sy, Math.max(4, k * 0.7 * (s.s || 1)), 0, 7); ctx.fill();
      ctx.fillStyle = '#2f8f4e'; ctx.beginPath(); ctx.arc(sx - 1, sy - 1, Math.max(2.5, k * 0.38 * (s.s || 1)), 0, 7); ctx.fill();
    } else if (s.kind === 'tree') {
      const [sx, sy] = project(s.x, s.y, 0);
      ctx.fillStyle = '#d9efe0'; ctx.beginPath(); ctx.arc(sx, sy, k * 3.1, 0, 7); ctx.fill();
      ctx.strokeStyle = '#1f7a45'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#176b38'; ctx.beginPath(); ctx.arc(sx, sy, k * 1.7, 0, 7); ctx.fill();
      ctx.fillStyle = '#f6e27a'; starPath(sx, sy - k * 2.3, k * 0.55, k * 0.26, -Math.PI / 2); ctx.fill();
    } else if (s.kind === 'coreto') {
      disc(s.x, s.y, s.r, '#f4efe6', '#c4493a');
      disc(s.x, s.y, s.r * 0.45, '#1f6b45', null);
    } else if (s.kind === 'church' || s.kind === 'block') footprint(s.x, s.y, s.w, s.d, '#f7f4ee', '#d7c4a4');
    else if (s.kind === 'stable') footprint(s.x, s.y, s.w, s.d, '#a56b42', '#6e4128');
    else if (s.kind === 'stage') footprint(s.x, s.y, s.w, s.d, '#efe4d4', '#8d6a4a');
    else if (s.kind === 'tent') footprint(s.x, s.y, s.w, s.d, '#f7f4ef', '#c23b45');
    else if (s.kind === 'carousel') disc(s.x, s.y, s.r, '#f6e7a8', '#c4493a');
    else if (s.kind === 'snowglobe') disc(s.x, s.y, s.r, 'rgba(210,236,255,.85)', '#7eb6d4');
  }
  function footprint(x, y, wdt, dep, fill, alt) {
    const pts = [[x - wdt / 2, y - dep / 2],[x + wdt / 2, y - dep / 2],[x + wdt / 2, y + dep / 2],[x - wdt / 2, y + dep / 2]];
    ctx.beginPath();
    pts.forEach((p, i) => { const [sx, sy] = project(p[0], p[1], 0.1); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = alt; ctx.lineWidth = 1; ctx.stroke();
  }
  function disc(x, y, r, fill, stroke) {
    const [sx, sy] = project(x, y, 0.1);
    ctx.beginPath(); ctx.arc(sx, sy, Math.max(4, r * k * 0.72), 0, 7);
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
  }

  function drawStructure(s, pal, now) {
    if (s.kind === 'stall') {
      const wdt = s.w * 1.7, dep = s.d * 1.55, hgt = s.h * 1.15;
      walls(s.x, s.y, wdt, dep, hgt, pal.wall, pal.wall2);
      pitched(s.x, s.y, wdt + 0.7, dep + 0.45, hgt, hgt + 1.35, pal.roof, '#d6dee3');
      lamp(s.x, s.y - dep * 0.15, hgt * 0.62, pal, '#ffe7bf', 2.4);
      ctx.strokeStyle = '#2f6b45'; ctx.lineWidth = Math.max(1.2, k * 0.06);
      const e0 = project(s.x - wdt * 0.4, s.y, hgt + 0.15), e1 = project(s.x + wdt * 0.4, s.y, hgt + 0.15);
      ctx.beginPath(); ctx.moveTo(...e0); ctx.lineTo(...e1); ctx.stroke();
    } else if (s.kind === 'truck') {
      walls(s.x, s.y, s.w, s.d, s.h, s.tint ? '#f7f4ef' : '#c23b45', s.tint ? '#e6dcd0' : '#8e2433');
      snowCap(s.x, s.y, s.w, s.d, s.h, pal);
      lamp(s.x, s.y + s.d * 0.2, s.h + 0.3, pal, (s.x * 3) % 2 ? '#7CFFD2' : '#ffd56a');
    } else if (s.kind === 'pine') pineCone(s.x, s.y, s.s || 1, pal);
    else if (s.kind === 'tree') christmasTree(s, pal, now);
    else if (s.kind === 'coreto') coreto(s, pal, now);
    else if (s.kind === 'church') { walls(s.x, s.y, s.w, s.d, s.h * 0.72, pal.wall, pal.wall2); pitched(s.x, s.y, s.w + 1.2, s.d + 0.8, s.h * 0.72, s.h * 0.72 + 3.2, pal.roof, '#e7eef2'); steeple(s.x, s.y + 1, s.h * 0.72 + 3); windows(s, pal); }
    else if (s.kind === 'block') { walls(s.x, s.y, s.w * 0.7, s.d * 0.7, s.h * 0.55, pal.wall, pal.wall2); pitched(s.x, s.y, s.w * 0.75, s.d * 0.75, s.h * 0.55, s.h * 0.55 + 1.8, pal.roof, '#e7eef2'); }
    else if (s.kind === 'stable') { walls(s.x, s.y, s.w, s.d, s.h, '#e7c9a4', '#c9a57a'); pitched(s.x, s.y, s.w + 0.8, s.d + 0.5, s.h, s.h + 1.5, '#f4efe6', '#e7d7c0'); lamp(s.x, s.y, s.h * 0.7, pal, '#ffe1a3', 3.2); }
    else if (s.kind === 'stage') walls(s.x, s.y, s.w, s.d, s.h, '#efe6d8', '#d9cbb6');
    else if (s.kind === 'tent') { walls(s.x, s.y, s.w, s.d, s.h * 0.45, '#f7f4ef', '#e7e0d6'); roof(s.x, s.y, s.w, s.d, s.h * 0.45, s.h, '#f4f7f8'); striped(s.x, s.y, s.w, s.d, s.h); }
    else if (s.kind === 'carousel') coreto({...s, r:s.r, h:s.h}, pal, now);
    else if (s.kind === 'snowglobe') {
      const [sx, sy] = project(s.x, s.y, s.h * 0.7);
      ctx.fillStyle = 'rgba(214,238,255,.55)'; ctx.beginPath(); ctx.arc(sx, sy, Math.max(8, s.r * k * 0.55), 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.stroke();
    }
  }

  function walls(x, y, wdt, dep, hgt, a, b) {
    const c = [[-1,-1],[1,-1],[1,1],[-1,1]];
    const g = c.map(([i, j]) => [x + i * wdt / 2, y + j * dep / 2]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(g[i], g[j], hgt, i % 2 ? b : a);
    }
  }
  function quad(p, q, hgt, color) {
    const A = project(p[0], p[1], 0), B = project(q[0], q[1], 0), C = project(q[0], q[1], hgt), D = project(p[0], p[1], hgt);
    ctx.beginPath(); ctx.moveTo(...A); ctx.lineTo(...B); ctx.lineTo(...C); ctx.lineTo(...D); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  }
  function roof(x, y, wdt, dep, z0, z1, color) {
    const c = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i, j]) => project(x + i * wdt / 2, y + j * dep / 2, z1));
    ctx.beginPath(); c.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  }
  function striped(x, y, wdt, dep, z) {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const x0 = x - wdt / 2 + wdt * i / n;
      const x1 = x0 + wdt / n;
      const pts = [[x0, y - dep / 2],[x1, y - dep / 2],[x1, y + dep / 2],[x0, y + dep / 2]].map(p => project(p[0], p[1], z));
      ctx.beginPath(); pts.forEach((p, k) => k ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath();
      ctx.fillStyle = i % 2 ? '#f7f4ef' : '#d23c48'; ctx.fill();
    }
  }
  function snowCap(x, y, wdt, dep, z, pal) {
    if (pal.snow < 0.05) return;
    const pts = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i, j]) => project(x + i * wdt / 2, y + j * dep / 2, z + 0.05));
    const cx = pts.reduce((s, p) => s + p[0], 0) / 4, cy = pts.reduce((s, p) => s + p[1], 0) / 4;
    ctx.beginPath();
    pts.forEach((p, i) => { const q = [cx + (p[0] - cx) * 0.86, cy + (p[1] - cy) * 0.7]; i ? ctx.lineTo(...q) : ctx.moveTo(...q); });
    ctx.closePath(); ctx.fillStyle = `rgba(255,255,255,${0.28 + pal.snow * 0.55})`; ctx.fill();
  }
  function steeple(x, y, z) {
    const [a, b] = [project(x, y, z), project(x, y, z + 6)];
    ctx.strokeStyle = '#d7dde3'; ctx.lineWidth = Math.max(2, k * 0.12); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    const c = project(x, y, z + 6.4);
    ctx.strokeStyle = '#f4efe6'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(c[0] - 5, c[1]); ctx.lineTo(c[0] + 5, c[1]); ctx.moveTo(c[0], c[1] - 6); ctx.lineTo(c[0], c[1] + 4); ctx.stroke();
  }
  function windows(s, pal) {
    for (const [dx, dy] of [[-6, 4],[0, 4],[6, 4],[-6, -2],[6, -2]]) lamp(s.x + dx, s.y + dy, s.h * 0.55, pal, '#ffd9a0', 5);
  }
  function lamp(x, y, z, pal, color, r = 3.2) {
    const [sx, sy] = project(x, y, z);
    if (pal.glow > 0.15) {
      const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, 16 * pal.glow + 6);
      grd.addColorStop(0, hexAlpha(color, 0.55 * pal.glow));
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(sx, sy, 16 * pal.glow + 6, 0, 7); ctx.fill();
    }
    ctx.fillStyle = pal.glow > 0.15 ? color : 'rgba(255,255,255,.45)';
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
  }
  function groundShadow(x, y, rad, pal) {
    const [sx, sy] = project(x + 1.4, y - 1.8, 0.02);
    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(sx, sy, Math.max(6, rad * k * 0.22), Math.max(3, rad * k * 0.09), -0.5, 0, 7);
    ctx.fill();
  }
  function pitched(x, y, wdt, dep, z0, z1, color, shade) {
    const west = [project(x - wdt / 2, y - dep / 2, z0), project(x - wdt / 2, y + dep / 2, z0), project(x - wdt / 2, y, z1)];
    const east = [project(x + wdt / 2, y - dep / 2, z0), project(x + wdt / 2, y + dep / 2, z0), project(x + wdt / 2, y, z1)];
    const front = [project(x - wdt / 2, y - dep / 2, z0), project(x + wdt / 2, y - dep / 2, z0), project(x + wdt / 2, y, z1), project(x - wdt / 2, y, z1)];
    const back = [project(x - wdt / 2, y + dep / 2, z0), project(x + wdt / 2, y + dep / 2, z0), project(x + wdt / 2, y, z1), project(x - wdt / 2, y, z1)];
    const face = pts => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath(); ctx.fill(); };
    ctx.fillStyle = shade; face(back); face(west);
    ctx.fillStyle = color; face(front); face(east);
    ctx.strokeStyle = 'rgba(180,70,78,.85)'; ctx.lineWidth = Math.max(1, k * 0.05);
    ctx.beginPath(); ctx.moveTo(...front[3]); ctx.lineTo(...front[2]); ctx.stroke();
  }
  function pineCone(x, y, s, pal) {
    cone(x, y, 1.35 * s, 0.55, 2.5 * s, pal.pine, pal.pine2);
    cone(x, y, 1.05 * s, 1.7 * s, 3.7 * s, pal.pine, pal.pine2);
    cone(x, y, 0.62 * s, 2.9 * s, 4.6 * s, '#f7f8f6', '#e7eef2');
  }
  function cone(x, y, r, z0, z1, c1, c2) {
    const apex = project(x, y, z1);
    const n = 8, base = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      base.push(project(x + Math.cos(a) * r, y + Math.sin(a) * r, z0));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      ctx.beginPath(); ctx.moveTo(...apex); ctx.lineTo(...base[i]); ctx.lineTo(...base[j]); ctx.closePath();
      ctx.fillStyle = i % 2 ? c1 : c2; ctx.fill();
    }
  }
  function christmasTree(s, pal, now) {
    walls(s.x, s.y, 0.7, 0.7, 1.1, '#7a5a3a', '#5c4030');
    cone(s.x, s.y, s.r * 1.55, 1.1, 6.2, pal.pine, pal.pine2);
    cone(s.x, s.y, s.r * 1.15, 4.8, 9.6, pal.pine, pal.pine2);
    cone(s.x, s.y, s.r * 0.72, 8.2, 13.2, '#1d6b40', '#49a066');
    cone(s.x, s.y, s.r * 0.28, 12.2, 14.2, '#f7fbf8', '#e7eef0');
    snowCap(s.x, s.y, 1.2, 1.2, 11.5, pal);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, z = 2 + (i % 6) * 1.45, rad = s.r * (1 - z / 14);
      lamp(s.x + Math.cos(a) * rad, s.y + Math.sin(a) * rad, z, pal, ['#e23b4a', '#f6e27a', '#7CFFD2', '#fff', '#7fd4ff'][i % 5], 2.4);
    }
    const [sx, sy] = project(s.x, s.y, 12.3);
    ctx.fillStyle = pal.glow > 0.2 ? '#fff4c4' : '#f6e27a';
    starPath(sx, sy, Math.max(7, k * 0.34), Math.max(3, k * 0.15), now / 900);
    ctx.fill();
    if (pal.glow > 0.2) {
      ctx.globalAlpha = 0.35 * pal.glow;
      ctx.beginPath(); ctx.arc(sx, sy, 16, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  function coreto(s, pal, now) {
    const n = 8;
    const floor = [], top = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 - Math.PI / 8;
      floor.push([s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r]);
      top.push(project(s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r, s.h * 0.7));
      const [bx, by] = project(s.x + Math.cos(a) * s.r * 0.86, s.y + Math.sin(a) * s.r * 0.86, 0.4);
      const [tx, ty] = project(s.x + Math.cos(a) * s.r * 0.86, s.y + Math.sin(a) * s.r * 0.86, s.h * 0.7);
      ctx.strokeStyle = pal.glow > 0.3 ? '#d7fff4' : '#efe6d4';
      ctx.lineWidth = Math.max(2, k * 0.12);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      lamp(s.x + Math.cos(a) * s.r * 0.86, s.y + Math.sin(a) * s.r * 0.86, s.h * 0.45, pal, i % 2 ? '#e23b4a' : '#7CFFD2', 2.2);
    }
    ctx.beginPath(); top.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill();
    cone(s.x, s.y, s.r * 1.08, s.h * 0.55, s.h * 0.95, '#f4f1ea', '#e4d8c8');
    cone(s.x, s.y, s.r * 0.55, s.h * 0.9, s.h * 1.15, '#c4474e', '#f4efe6');
    lamp(s.x, s.y, s.h + 0.4, pal, '#fff6d0', 3);
  }

  function drawPerson(x, y, o, pal, bulk = 1) {
    const [fx, fy] = project(x, y, 0);
    const [bx, by] = project(x, y, 1.05 * bulk);
    const [hx, hy] = project(x, y, 1.55 * bulk);
    const rad = Math.max(3.2, k * 0.2 * bulk);
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.beginPath(); ctx.ellipse(fx, fy, rad * 1.5, rad * 0.55, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = o.coat; ctx.lineWidth = Math.max(3, k * 0.28 * bulk); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = o.coat;
    ctx.beginPath(); ctx.ellipse(bx, by, rad * 0.95, rad * 1.15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f3d2b5'; ctx.beginPath(); ctx.arc(hx, hy, rad * 0.72, 0, 7); ctx.fill();
    if (o.hat) hat(hx, hy, project(x, y, 2.05 * bulk), k * bulk);
  }
  function hat(hx, hy, tip, scale) {
    const s = Math.max(3, scale * 0.2);
    ctx.fillStyle = '#d7263d';
    ctx.beginPath(); ctx.moveTo(hx - s, hy - 1); ctx.lineTo(hx + s * 0.7, hy - 1); ctx.lineTo(tip[0], tip[1]); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(tip[0], tip[1], Math.max(1.5, s * 0.38), 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(hx - s, hy - 1, s * 1.7, Math.max(1.5, s * 0.28));
  }
  function drawAvatar(pal) {
    drawPerson(avatar.x, avatar.y, {coat:'#d7263d', hat:true}, pal, 2.6);
  }
  function dotPerson(x, y, coat, withHat) {
    const [sx, sy] = project(x, y, 0);
    ctx.fillStyle = coat; ctx.beginPath(); ctx.arc(sx, sy, Math.max(3.5, k * 0.28), 0, 7); ctx.fill();
    ctx.fillStyle = '#f3d2b5'; ctx.beginPath(); ctx.arc(sx, sy - 3, 1.6, 0, 7); ctx.fill();
    if (withHat) { ctx.fillStyle = '#d7263d'; ctx.fillRect(sx - 2, sy - 7, 4, 3); }
  }
  function drawStar(x, y, spin, pal) {
    const [sx, sy] = project(x, y, view().vista === '2d' ? 0 : 1.8 + Math.sin(spin * 3) * 0.2);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 14);
    glow.addColorStop(0, `rgba(255,244,200,${0.55 + pal.glow * 0.4})`);
    glow.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy, 14, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6d2';
    starPath(sx, sy, Math.max(6, k * 0.28), Math.max(2.6, k * 0.12), spin); ctx.fill();
  }
  function starPath(x, y, R, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r : R;
      const a = rot + i * Math.PI / 5 - Math.PI / 2;
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }
  function ring(p, pal) {
    if (!p) return;
    const [sx, sy] = project(p.x, p.y, 0.1);
    ctx.strokeStyle = pal.glow > 0.4 ? 'rgba(127,255,210,.9)' : '#1f6b45';
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, Math.max(12, k * 1.3), 0, 7); ctx.stroke();
  }
  function pool(x, y, z, radius, color) {
    const [sx, sy] = project(x, y, z);
    const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    grd.addColorStop(0, color); grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(sx, sy, radius, 0, 7); ctx.fill();
  }

  function drawFlows(v, now, pal) {
    const flows = v.flows || {};
    const t = now / 1000;
    const met = getMeteo().met;
    if (flows.calor) {
      for (const p of POSTS) {
        const n = Number(v.counts?.[p.id]) || 0;
        pool(p.x, p.y, 1.2, 18 + Math.sqrt(n) * 6, `rgba(214,96,110,${0.05 + Math.min(0.18, n * 0.01)})`);
      }
    }
    if (flows.agua) {
      const [sx, sy] = project(FOUNTAIN.x, FOUNTAIN.y, 0.3);
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.6 + i / 3) % 1;
        ctx.strokeStyle = `rgba(90,180,230,${0.65 * (1 - ph)})`;
        ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, 4 + ph * 22, 0, 7); ctx.stroke();
      }
      if (met && Number(met.precipitation) > 0.3) {
        ctx.strokeStyle = 'rgba(170,210,255,.4)'; ctx.lineWidth = 1;
        const drops = Math.min(36, 8 + Number(met.precipitation) * 10);
        for (let i = 0; i < drops; i++) {
          const rx = (i * 97 + t * 40) % w, ry = (i * 53 + t * 180) % h;
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 1, ry + 6); ctx.stroke();
        }
      }
    }
    if (flows.ar && met) {
      const dir = ((Number(met.wind_direction_10m) || 0) + 180) * Math.PI / 180;
      const sp = 0.15 + Math.min(1.4, (Number(met.wind_speed_10m) || 0) / 20);
      const vx = Math.sin(dir) * sp, vy = -Math.cos(dir) * sp;
      ctx.strokeStyle = 'rgba(126,200,227,.55)'; ctx.lineWidth = 1.1;
      for (const q of wind) {
        if ((q.x * 10 | 0) % 3) continue;
        q.x += vx * 0.004; q.y += vy * 0.004; q.a += 0.01;
        if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) { q.x = Math.random(); q.y = Math.random(); q.a = 0; }
        const al = Math.sin(Math.min(1, q.a) * Math.PI);
        ctx.globalAlpha = 0.15 + al * 0.45;
        ctx.beginPath(); ctx.moveTo(q.x * w, q.y * h); ctx.lineTo(q.x * w - vx * 26, q.y * h - vy * 26); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (flows.comp) {
      const aq = getMeteo().aq;
      const aqi = aq ? Number(aq.european_aqi) : 20;
      const col = aqi <= 20 ? '150,214,120' : aqi <= 40 ? '190,214,120' : aqi <= 60 ? '214,196,120' : '214,120,120';
      for (const o of motes) {
        o.x += Math.cos(o.p + t * 0.2) * 0.0008;
        o.y += Math.sin(o.p + t * 0.17) * 0.0008;
        if (o.x < 0) o.x += 1; if (o.x > 1) o.x -= 1; if (o.y < 0) o.y += 1; if (o.y > 1) o.y -= 1;
        ctx.fillStyle = `rgba(${col},${0.25 + 0.2 * Math.sin(t + o.p)})`;
        ctx.beginPath(); ctx.arc(o.x * w, o.y * h, 2.1, 0, 7); ctx.fill();
      }
    }
    if (flows.acust) {
      for (const p of POSTS) {
        const n = Number(v.counts?.[p.id]) || 0;
        if (!n && p.id !== 'Z07') continue;
        const [sx, sy] = project(p.x, p.y, 1);
        for (let i = 0; i < 2; i++) {
          const ph = (t * 0.45 + i / 2) % 1;
          ctx.strokeStyle = `rgba(186,160,232,${0.45 * (1 - ph)})`;
          ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(sx, sy, 6 + ph * (18 + n), 0, 7); ctx.stroke();
        }
      }
    }
    const ribbonOn = flows.pessoas || flows.eletr;
    if (ribbonOn) {
      const hub = byId('Z07');
      for (const p of POSTS) {
        if (p.id === 'Z07') continue;
        const color = flows.pessoas ? 'rgba(47,184,130,.8)' : 'rgba(94,224,208,.75)';
        const alt = flows.eletr && flows.pessoas ? 'rgba(94,224,208,.55)' : color;
        ribbon(hub, p, flows.eletr && !flows.pessoas ? alt : color, t, p.id === 'Z05' ? 1 : 0);
        if (flows.eletr && flows.pessoas) ribbon(hub, p, 'rgba(94,224,208,.45)', t + 0.35, 0.4);
      }
    }
  }
  function ribbon(a, b, color, t, lift) {
    const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.18;
    const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.18;
    ctx.beginPath();
    let bead = null;
    for (let i = 0; i <= 28; i++) {
      const u = i / 28, iv = 1 - u;
      const x = iv * iv * a.x + 2 * iv * u * mx + u * u * b.x;
      const y = iv * iv * a.y + 2 * iv * u * my + u * u * b.y;
      const z = Math.sin(u * Math.PI) * (2.4 + lift) + 1.3;
      const [sx, sy] = project(x, y, view().vista === '2d' ? 0 : z);
      if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      const ph = (t * 0.18 + lift) % 1;
      if (!bead && u >= ph) bead = [sx, sy];
    }
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.4, k * 0.07); ctx.lineCap = 'round';
    ctx.globalAlpha = 0.72; ctx.stroke(); ctx.globalAlpha = 1;
    if (bead) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bead[0], bead[1], Math.max(2.2, k * 0.12), 0, 7); ctx.fill();
    }
  }

  function drawSnow(pal) {
    const n = w < 820 ? 34 : 64;
    ctx.fillStyle = `rgba(255,255,255,${0.45 + pal.snow * 0.5})`;
    for (let i = 0; i < n; i++) {
      const f = flakes[i];
      ctx.globalAlpha = 0.35 + (i % 4) * 0.12;
      ctx.beginPath(); ctx.arc(f.x * w, f.y * h, f.s, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBadges(v) {
    const blocks = hudRects();
    const placed = [];
    ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (const p of POSTS) {
      const n = v.counts ? v.counts[p.id] : null;
      const label = (v.labels && v.labels[p.id]) || p.n;
      const text = n == null || n === '' ? label : label;
      const [sx, sy] = project(p.x, p.y, v.vista === '2d' ? 0 : 2.4);
      const width = Math.min(210, ctx.measureText(text).width + 22);
      let x = sx - width / 2, y = sy - 36;
      let ok = false;
      for (let attempt = 0; attempt < 7; attempt++) {
        const rect = {x, y, w:width, h:22};
        const hit = placed.some(r => overlap(r, rect, 4)) || blocks.some(r => overlap(r, rect, 6)) || x < 4 || y < 4 || x + width > w - 4;
        if (!hit) { ok = true; placed.push(rect); break; }
        y -= 26;
      }
      if (!ok || sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) continue;
      const comfort = comfortOf(p.id, Number(n) || 0);
      const dot = comfort === 'busy' ? '#c5364e' : comfort === 'ok' ? '#1a8a9a' : '#1f8a4c';
      roundRect(x, y, width, 22, 11);
      ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.fill();
      ctx.strokeStyle = p.id === v.selected ? '#1f6b45' : 'rgba(28,36,33,.08)'; ctx.lineWidth = p.id === v.selected ? 1.6 : 1; ctx.stroke();
      ctx.fillStyle = dot; ctx.beginPath(); ctx.arc(x + 10, y + 11, 3.3, 0, 7); ctx.fill();
      ctx.fillStyle = '#1c2421'; ctx.textAlign = 'left';
      ctx.fillText(text, x + 18, y + 11);
    }
  }
  function roundRect(x, y, rw, rh, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + rw, y, x + rw, y + rh, r);
    ctx.arcTo(x + rw, y + rh, x, y + rh, r);
    ctx.arcTo(x, y + rh, x, y, r);
    ctx.arcTo(x, y, x + rw, y, r);
    ctx.closePath();
  }
  function overlap(a, b, m = 0) {
    return a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
  }

  function drawMinimap(v) {
    const mw = mini.clientWidth, mh = mini.clientHeight;
    mctx.clearRect(0, 0, mw, mh);
    mctx.save();
    mctx.beginPath(); mctx.arc(mw / 2, mh / 2, mw / 2 - 1, 0, 7); mctx.clip();
    mctx.fillStyle = '#d5e6c8';
    mctx.fillRect(0, 0, mw, mh);
    const scale = (mw * 0.42) / 80;
    const X = x => mw / 2 + (x - avatar.x) * scale;
    const Y = y => mh / 2 - (y - avatar.y) * scale;
    mctx.fillStyle = '#f6f1e8';
    mctx.beginPath();
    const pts = [[BOUNDS.x0, BOUNDS.y0],[BOUNDS.x1, BOUNDS.y0],[BOUNDS.x1, BOUNDS.y1],[BOUNDS.x0, BOUNDS.y1]];
    pts.forEach((p, i) => i ? mctx.lineTo(X(p[0]), Y(p[1])) : mctx.moveTo(X(p[0]), Y(p[1])));
    mctx.closePath(); mctx.fill();
    for (const p of POSTS) {
      mctx.fillStyle = p.id === v.selected ? '#d7263d' : '#1f6b45';
      mctx.beginPath(); mctx.arc(X(p.x), Y(p.y), 3.2, 0, 7); mctx.fill();
    }
    for (const s of STARS) if (!collected.has(s.id)) {
      mctx.fillStyle = '#f6e27a'; mctx.fillRect(X(s.x) - 1.5, Y(s.y) - 1.5, 3, 3);
    }
    mctx.fillStyle = '#d7263d'; mctx.beginPath(); mctx.arc(mw / 2, mh / 2, 3.4, 0, 7); mctx.fill();
    mctx.restore();
    mctx.strokeStyle = 'rgba(255,255,255,.9)'; mctx.lineWidth = 3;
    mctx.beginPath(); mctx.arc(mw / 2, mh / 2, mw / 2 - 2, 0, 7); mctx.stroke();
    mctx.fillStyle = '#1c2421'; mctx.font = '700 10px ui-sans-serif, system-ui'; mctx.textAlign = 'center';
    mctx.fillText(v.north || 'N', mw / 2, 12);
  }

  function hexAlpha(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function nearPost() {
    let best = null, dist = 7.4;
    for (const p of POSTS) {
      const d = Math.hypot(p.x - avatar.x, p.y - avatar.y);
      if (d < dist) { dist = d; best = p; }
    }
    return best;
  }
  function interact() {
    const p = nearPost();
    if (!p) return null;
    const star = STARS.find(s => s.id === p.id);
    if (star && Math.hypot(star.x - avatar.x, star.y - avatar.y) < 8) {
      collected.add(p.id); saveStars();
    }
    hooks.onInteract?.(p.id);
    return p.id;
  }

  function onKey(e, down) {
    if (view().vista !== 'gta') return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const map = {w:'up', a:'left', s:'down', d:'right', arrowup:'up', arrowdown:'down', arrowleft:'left', arrowright:'right'};
    const k = map[e.key.toLowerCase()];
    if (k) {
      e.preventDefault();
      if (down) held.add(k); else held.delete(k);
    } else if (e.key === 'Shift') {
      if (down) held.add('run'); else held.delete('run');
    } else if (down && (e.key === 'e' || e.key === 'E' || e.key === ' ')) {
      e.preventDefault();
      interact();
    }
  }
  const kd = e => onKey(e, true), ku = e => onKey(e, false);
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('blur', () => held.clear());

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = 0; return; }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (w !== canvas.clientWidth || h !== canvas.clientHeight) resize();
    step(dt);
    draw(now);
    const near = view().vista === 'gta' ? nearPost() : null;
    hooks.onFrame?.({
      near: near ? near.id : null,
      stars: collected.size,
      totalStars: STARS.length,
      avatar: {x:avatar.x, y:avatar.y}
    });
  }
  resize();
  cam.x = avatar.x; cam.y = avatar.y;
  raf = requestAnimationFrame(frame);
  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas.parentElement || canvas);

  return {
    setStick(x, y, on) { stick.x = x; stick.y = y; stick.on = !!on; },
    interact,
    teleport(x, y) { avatar.x = x; avatar.y = y; cam.x = x; cam.y = y; },
    where() { return {x:avatar.x, y:avatar.y}; },
    hit(px, py) {
      let best = null, dist = 32;
      const v = view();
      for (const p of POSTS) {
        const [sx, sy] = project(p.x, p.y, v.vista === '2d' ? 0 : 2.2);
        const d = Math.hypot(sx - px, sy - py);
        if (d < dist) { dist = d; best = p.id; }
      }
      return best;
    },
    collectAll() { for (const s of STARS) collected.add(s.id); saveStars(); },
    stars() { return {have:[...collected], total:STARS.length}; },
    destroy() { running = false; cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); }
  };
}
