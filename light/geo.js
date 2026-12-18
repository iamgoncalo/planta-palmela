/** Shared geometry for the Largo. ENU metres: x east, y north. Three.js: X=x, Y=up, Z=-y. */

export const ORIGIN = {lat: 38.571191, lon: -8.902782};

export const ZONES = [
  {id: 'Z01', divisao: 'zona-1', sensor: 'PAL26-01', nome: 'Mercado superior', curto: 'Mercado', nota: 'Bancas de Natal e artesanato.'},
  {id: 'Z02', divisao: 'zona-2', sensor: 'PAL26-02', nome: 'Mercado inferior', curto: 'Mercado', nota: 'Bancas de Natal na ponta inferior.'},
  {id: 'Z03', divisao: 'zona-3', sensor: 'PAL26-03', nome: 'Presépio / Pai Natal', curto: 'Presépio', nota: 'Casa do Pai Natal e presépio.'},
  {id: 'Z04', divisao: 'zona-4', sensor: 'PAL26-04', nome: 'Rulotes', curto: 'Rulotes', nota: 'Rulotes de comida e farturas.'},
  {id: 'Z05', divisao: 'zona-5', sensor: 'PAL26-05', nome: 'Árvore de Natal', curto: 'Árvore', nota: 'Árvore de Natal iluminada.'},
  {id: 'Z06', divisao: 'zona-6', sensor: 'PAL26-06', nome: 'Bosque', curto: 'Bosque', nota: 'Pinheiros do bosque.'},
  {id: 'Z07', divisao: 'zona-7', sensor: 'PAL26-07', nome: 'Coreto / Palco / Tenda', curto: 'Coreto', nota: 'Coreto, palco e tenda.'}
];

export function wgsToEnu(lon, lat) {
  return [(lon + 8.902782) * 87012, (lat - 38.571191) * 111010];
}

export function cleanRing(ring) {
  const out = [];
  for (const p of ring) {
    if (!p || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.04) out.push([p[0], p[1]]);
  }
  if (out.length > 2) {
    const a = out[0], b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.08) out.pop();
  }
  return out;
}

export function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    a += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
  }
  return a / 2;
}

export function centroid(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p[0]; y += p[1]; }
  const n = pts.length || 1;
  return [x / n, y / n];
}

export function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi) inside = !inside;
  }
  return inside;
}

export function convexHull(points) {
  const pts = points.map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

export function expand(pts, d) {
  const c = centroid(pts);
  return pts.map(p => {
    const dx = p[0] - c[0], dy = p[1] - c[1];
    const l = Math.hypot(dx, dy) || 1;
    return [p[0] + dx / l * d, p[1] + dy / l * d];
  });
}

export function metrics(ring) {
  const [cx, cy] = centroid(ring);
  let maxLen = 0, ang = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > maxLen) { maxLen = len; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  }
  const co = Math.cos(-ang), si = Math.sin(-ang);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of ring) {
    const x = (p[0] - cx) * co - (p[1] - cy) * si;
    const y = (p[0] - cx) * si + (p[1] - cy) * co;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return {cx, cy, angle: ang, length: Math.max(0.4, maxX - minX), depth: Math.max(0.4, maxY - minY)};
}

function polygonRings(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return geom.coordinates.map(r => cleanRing(r.map(([lon, lat]) => wgsToEnu(lon, lat))));
  if (geom.type === 'MultiPolygon') return geom.coordinates.flatMap(p => p.map(r => cleanRing(r.map(([lon, lat]) => wgsToEnu(lon, lat)))));
  return [];
}

export function lineOf(geom) {
  if (!geom) return [];
  if (geom.type === 'LineString') return [cleanRing(geom.coordinates.map(([lon, lat]) => wgsToEnu(lon, lat)))];
  if (geom.type === 'MultiLineString') return geom.coordinates.map(r => cleanRing(r.map(([lon, lat]) => wgsToEnu(lon, lat))));
  return [];
}

export function zonesFrom(divisoes) {
  return ZONES.map(z => {
    const d = (divisoes || []).find(x => x.id === z.divisao);
    const samples = d?.amostras_espaciais || [];
    const n = Math.min(d?.anel_planta_n || 0, samples.length);
    const ring = cleanRing(samples.slice(0, n).map(p => [p[0], p[1]]));
    const c = d?.xyz_t?.[0]?.posicao_xyzt;
    const [cx, cy] = ring.length ? centroid(ring) : [c?.[0] || 0, c?.[1] || 0];
    return {...z, ring, x: c?.[0] ?? cx, y: c?.[1] ?? cy};
  });
}

export function buildingsFrom(enu) {
  const raw = [...(enu.marcos_principais || []), ...(enu.edificios_envolventes || [])];
  const seen = new Set();
  const out = [];
  for (const b of raw) {
    const key = b.osm_id || (b.nome + ':' + (b.centro_enu_m || []).join(','));
    if (seen.has(key)) continue;
    seen.add(key);
    const ring = cleanRing(b.poligono_enu_m || []);
    if (ring.length < 3) continue;
    out.push({
      id: b.osm_id,
      nome: b.nome || '',
      tipo: b.tipo || b.building || 'yes',
      altura: Number(b.altura_m) || 6.5,
      ring
    });
  }
  return out;
}

export function parkFrom(enu) {
  const p = enu.largo_parque?.[0];
  if (!p) return null;
  return {nome: p.nome || 'Largo de São João', ring: cleanRing(p.poligono_enu_m || [])};
}

export function streetsFrom(enu) {
  return (enu.vias_e_caminhos || []).map(v => ({
    id: v.osm_id,
    nome: v.nome || '',
    highway: v.highway || 'footway',
    line: cleanRing(v.linha_enu_m || [])
  })).filter(v => v.line.length >= 2);
}

export function geoStreets(geo) {
  const out = [];
  for (const f of geo.features || []) {
    const p = f.properties || {};
    if (p.categoria !== 'via') continue;
    for (const line of lineOf(f.geometry)) {
      if (line.length >= 2) out.push({nome: p.nome || '', highway: /footway|steps|service/.test(p.nome || '') ? 'footway' : 'residential', line});
    }
  }
  return out;
}

export function installsFrom(geo) {
  const out = [];
  for (const f of geo.features || []) {
    const p = f.properties || {};
    if (p.categoria !== 'coisa' || f.geometry?.type !== 'Polygon') continue;
    const rings = polygonRings(f.geometry);
    const ring = rings[0];
    if (!ring || ring.length < 3) continue;
    out.push({id: p.id || '', nome: p.nome || '', ring, ...metrics(ring)});
  }
  return out;
}

export function clipLine(line, box) {
  const inside = p => p[0] >= box.minX && p[0] <= box.maxX && p[1] >= box.minY && p[1] <= box.maxY;
  const parts = [];
  let cur = [];
  for (const p of line) {
    if (inside(p)) cur.push(p);
    else if (cur.length) { if (cur.length >= 2) parts.push(cur); cur = []; }
  }
  if (cur.length >= 2) parts.push(cur);
  return parts;
}

export function pessoasLabel(n) {
  if (n == null || !Number.isFinite(Number(n))) return {num: '–', unit: 'pessoas agora', word: 'pessoas', value: null};
  const v = Math.max(0, Math.round(Number(n)));
  const num = new Intl.NumberFormat('pt-PT').format(v);
  if (v === 1) return {num, unit: 'pessoa agora', word: 'pessoa', value: v};
  return {num, unit: 'pessoas agora', word: 'pessoas', value: v};
}
