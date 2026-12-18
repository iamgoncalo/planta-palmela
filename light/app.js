import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { POSTS, ZONES, BOUNDS, STRUCTURES } from '../version3/world.js';

const NEON = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela';
const SUPA = 'https://iknjjgzmkpepzctsklod.supabase.co/functions/v1/palmela';
const TZ = 'Europe/Lisbon';
const BANNED = /dbm|divisor|metaheur|bruto|grok|compensa|sem sinal|offline|falha|abertura|fechado|fxyzt/i;
const nf = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 });

const NAMES = {
  Z01: 'Mercado superior',
  Z02: 'Mercado inferior',
  Z03: 'Presépio / Pai Natal',
  Z04: 'Rulotes',
  Z05: 'Árvore de Natal',
  Z06: 'Bosque',
  Z07: 'Coreto / Palco'
};
const LINKS = [['Z01','Z02'],['Z02','Z07'],['Z01','Z07'],['Z07','Z03'],['Z03','Z06'],['Z07','Z04'],['Z04','Z06'],['Z06','Z05'],['Z04','Z05']];
const OX = (BOUNDS.x0 + BOUNDS.x1) / 2;
const OZ = (BOUNDS.y0 + BOUNDS.y1) / 2;

const $ = id => document.getElementById(id);
const canvas = $('view');
const state = {
  luz: 'sunset',
  vista: 'iso',
  counts: Object.fromEntries(POSTS.map(p => [p.id, null])),
  names: { ...NAMES },
  total: null,
  receivedAt: 0,
  snow: true,
  burst: 0,
  layers: { fluxos: true, pessoas: true, luzes: true, neve: true, zonas: true }
};

const place = (x, y, h = 0) => new THREE.Vector3(x - OX, h, -(y - OZ));
const postBy = id => POSTS.find(p => p.id === id);

function peopleBits(n) {
  if (n == null || !Number.isFinite(+n) || +n < 0) return null;
  const shown = nf.format(+n);
  const unit = shown === '1' ? 'pessoa' : 'pessoas';
  return { shown, unit, full: shown + '\u00a0' + unit };
}
function figuresFor(n) {
  if (n == null || n <= 0) return 0;
  if (n <= 4) return n;
  return Math.min(7, 4 + Math.round(Math.sqrt(n - 4) / 2));
}
function lisbonInstant(y, m, d, hh, mm) {
  const guess = Date.UTC(y, m - 1, d, hh, mm, 0);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(guess)).map(p => [p.type, p.value]));
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return guess - (asUTC - guess);
}
const CHRISTMAS = lisbonInstant(2026, 12, 25, 0, 0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
if (!renderer.getContext()) {
  $('fallback').style.display = 'grid';
  throw new Error('webgl');
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(34, 1, 0.4, 480);
const ortho = new THREE.OrthographicCamera(-90, 90, 56, -56, 0.4, 480);
let camera = persp;
persp.position.set(62, 46, 74);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = false;
controls.maxPolarAngle = Math.PI / 2.02;
controls.minDistance = 14;
controls.maxDistance = 210;
controls.target.set(2, 1.2, -2);

const hemi = new THREE.HemisphereLight(0xf4f7f8, 0xc8bba8, 0.72);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dc, 1.35);
sun.position.set(48, 72, 24);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 8;
sun.shadow.camera.far = 240;
sun.shadow.camera.left = sun.shadow.camera.bottom = -95;
sun.shadow.camera.right = sun.shadow.camera.top = 95;
sun.shadow.bias = -0.00035;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xd7e6f2, 0.25);
fill.position.set(-40, 30, -20);
scene.add(fill);

const uTime = { value: 0 };
function flowMaterial(hex, alpha) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime, uColor: { value: new THREE.Color(hex) }, uAlpha: { value: alpha } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv;
      void main() {
        float wave = 0.42 + 0.58 * smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(vUv.x * 14.0 - uTime * 1.5));
        float edge = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        gl_FragColor = vec4(uColor, edge * wave * uAlpha);
      }`
  });
}

const mats = {
  lawn: new THREE.MeshStandardMaterial({ color: 0xa9b78f, roughness: 0.96 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xefe4d6, roughness: 0.92 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xf4efe8, roughness: 0.86 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x3c3834, roughness: 0.72 }),
  timber: new THREE.MeshStandardMaterial({ color: 0x8d6240, roughness: 0.82 }),
  pine: new THREE.MeshStandardMaterial({ color: 0x1d4a36, roughness: 0.88 }),
  pineDeep: new THREE.MeshStandardMaterial({ color: 0x143628, roughness: 0.9 }),
  snow: new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 1 }),
  porcelain: new THREE.MeshStandardMaterial({ color: 0xd5d1cb, roughness: 0.62, metalness: 0.02 }),
  truckA: new THREE.MeshStandardMaterial({ color: 0x8e2a2a, roughness: 0.7 }),
  truckB: new THREE.MeshStandardMaterial({ color: 0x1f4d38, roughness: 0.7 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xffe1b0, emissive: 0xffb15a, emissiveIntensity: 0.85, roughness: 0.35 }),
  bulbGold: new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xf5a642, emissiveIntensity: 1.4, roughness: 0.4 }),
  bulbRed: new THREE.MeshStandardMaterial({ color: 0xffd0d0, emissive: 0xd64545, emissiveIntensity: 1.1, roughness: 0.4 }),
  bulbIce: new THREE.MeshStandardMaterial({ color: 0xe8fff8, emissive: 0x7dffe8, emissiveIntensity: 0.8, roughness: 0.4 }),
  star: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xf5c15a, emissiveIntensity: 2.1, roughness: 0.35 })
};
const bulbMats = [mats.bulbGold, mats.bulbRed, mats.bulbIce];

function paving() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#efe6da';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 180 + Math.random() * 50;
    g.fillStyle = `rgba(${v},${v - 12},${v - 28},${0.04 + Math.random() * 0.05})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
mats.stone.map = paving();

const world = new THREE.Group();
scene.add(world);
const zonesGroup = new THREE.Group();
const built = new THREE.Group();
const lightsGroup = new THREE.Group();
const flowsGroup = new THREE.Group();
const peopleGroup = new THREE.Group();
const decor = new THREE.Group();
world.add(zonesGroup, built, lightsGroup, flowsGroup, peopleGroup, decor);

const lawn = new THREE.Mesh(new THREE.PlaneGeometry(340, 300), mats.lawn);
lawn.rotation.x = -Math.PI / 2;
lawn.receiveShadow = true;
world.add(lawn);

const plaza = new THREE.Mesh(new THREE.CircleGeometry(78, 64), mats.stone);
plaza.rotation.x = -Math.PI / 2;
plaza.position.y = 0.02;
plaza.receiveShadow = true;
world.add(plaza);

function zoneMaterial(hex) {
  return new THREE.MeshStandardMaterial({
    color: hex, roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  });
}
const zoneTint = { Z01: 0xe7d3c2, Z02: 0xe3cbbb, Z03: 0xeadcc2, Z04: 0xe6d0bb, Z05: 0xd5e2d6, Z06: 0xcfe0d4, Z07: 0xddd6cc };
for (const zone of ZONES) {
  const shape = new THREE.Shape();
  zone.poly.forEach((p, i) => {
    const v = place(p[0], p[1]);
    if (i) shape.lineTo(v.x, -v.z);
    else shape.moveTo(v.x, -v.z);
  });
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), zoneMaterial(zoneTint[zone.id] || 0xe6d8c8));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.045;
  mesh.receiveShadow = true;
  mesh.userData.zone = zone.id;
  zonesGroup.add(mesh);
}

function sit(obj, x, y, h = 0) {
  const p = place(x, y, h);
  obj.position.copy(p);
  return obj;
}
function faceCenter(obj) {
  obj.rotation.y = Math.atan2(-obj.position.x, -obj.position.z);
}

function chalet(s) {
  const g = new THREE.Group();
  const w = s.w || 3.6, d = s.d || 2.6, h = 2.35;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.wall);
  body.position.y = h / 2;
  body.castShadow = body.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.28, d + 0.45), mats.roof);
  roof.position.y = h + 0.12;
  roof.castShadow = true;
  const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.34, 0.72), mats.glass);
  win.position.set(0, h * 0.48, d / 2 + 0.02);
  g.add(body, roof, win);
  sit(g, s.x, s.y);
  faceCenter(g);
  return g;
}
function truck(s, i) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(s.w || 4.2, 2.05, s.d || 2.4), i % 2 ? mats.truckB : mats.truckA);
  body.position.y = 1.35;
  body.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.55, (s.d || 2.4) * 0.92), mats.wall);
  cab.position.set((s.w || 4.2) / 2 + 0.15, 1.15, 0);
  cab.castShadow = true;
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.7), mats.glass);
  win.position.set(0, 1.55, (s.d || 2.4) / 2 + 0.02);
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  [-1, 1].forEach(side => {
    const w = new THREE.Mesh(wheelGeo, mats.roof);
    w.position.set(side * 1.15, 0.32, 0.9);
    g.add(w);
  });
  g.add(body, cab, win);
  sit(g, s.x, s.y);
  faceCenter(g);
  return g;
}
function pine(s, scale = 1) {
  const g = new THREE.Group();
  const k = (s.s || 1) * scale;
  const h = 5.2 * k;
  const lower = new THREE.Mesh(new THREE.ConeGeometry(1.45 * k, h * 0.62, 22), mats.pine);
  lower.position.y = 0.4 + h * 0.32;
  lower.castShadow = true;
  const upper = new THREE.Mesh(new THREE.ConeGeometry(0.95 * k, h * 0.55, 22), mats.pineDeep);
  upper.position.y = 0.5 + h * 0.62;
  upper.castShadow = true;
  const snow = new THREE.Mesh(new THREE.SphereGeometry(0.38 * k, 12, 8), mats.snow);
  snow.scale.y = 0.42;
  snow.position.y = 0.55 + h * 0.9;
  g.add(lower, upper, snow);
  sit(g, s.x, s.y);
  return g;
}
function block(s) {
  const g = new THREE.Group();
  const h = s.h || 7;
  const body = new THREE.Mesh(new THREE.BoxGeometry(s.w, h, s.d), mats.wall);
  body.position.y = h / 2;
  body.castShadow = body.receiveShadow = true;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.4, 0.35, s.d + 0.4), mats.roof);
  cap.position.y = h + 0.15;
  cap.castShadow = true;
  g.add(body, cap);
  const cols = 3, rows = 2;
  for (let i = 0; i < cols; i++) {
    for (let r = 0; r < rows; r++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9), mats.glass);
      win.position.set(-s.w * 0.28 + i * s.w * 0.28, h * 0.35 + r * 1.6, s.d / 2 + 0.03);
      g.add(win);
    }
  }
  sit(g, s.x, s.y);
  faceCenter(g);
  return g;
}
function pavilion() {
  const stable = STRUCTURES.find(s => s.kind === 'stable');
  const g = new THREE.Group();
  const w = stable.w, d = stable.d, h = 2.6;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), mats.timber);
  deck.position.y = 0.1;
  deck.receiveShadow = true;
  g.add(deck);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.18), mats.timber);
    post.position.set(sx * (w / 2 - 0.15), h / 2, sz * (d / 2 - 0.15));
    post.castShadow = true;
    g.add(post);
  });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.22, d + 0.7), mats.roof);
  roof.position.y = h;
  roof.castShadow = true;
  const glow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.9, d * 0.55), mats.glass);
  glow.position.y = 0.7;
  g.add(roof, glow);
  sit(g, stable.x, stable.y);
  return g;
}
function coreto(s) {
  const g = new THREE.Group();
  const r = s.r || 5;
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.28, 24), mats.stone);
  floor.position.y = 0.2;
  floor.receiveShadow = true;
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.08, 20), mats.glass);
  glow.position.y = 0.4;
  g.add(floor, glow);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.1, 10), mats.wall);
    col.position.set(Math.cos(a) * r * 0.78, 1.85, Math.sin(a) * r * 0.78);
    col.castShadow = true;
    g.add(col);
  }
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.2, r * 1.05, 1.15, 24), mats.roof);
  roof.position.y = 3.7;
  roof.castShadow = true;
  g.add(roof);
  sit(g, s.x, s.y);
  return g;
}
function christmasTree(s) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.1, 10), mats.timber);
  trunk.position.y = 0.5;
  g.add(trunk);
  [[3.5, 4.6, 1.3], [2.7, 3.8, 4.2], [1.9, 3.1, 6.6]].forEach(([radius, height, y]) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 28), mats.pineDeep);
    cone.position.y = y;
    cone.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.28, 12, 8), mats.snow);
    cap.scale.y = 0.35;
    cap.position.y = y + height * 0.42;
    g.add(cone, cap);
  });
  for (let i = 0; i < 42; i++) {
    const layer = i % 3;
    const a = i * 0.9;
    const rad = 2.8 - layer * 0.7;
    const y = 1.6 + layer * 2.3 + (i % 5) * 0.18;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bulbMats[i % 3]);
    bulb.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    g.add(bulb);
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mats.star);
  star.position.y = 9.6;
  star.name = 'tree-star';
  g.add(star);
  const lamp = new THREE.PointLight(0xffd18a, 6, 32, 2);
  lamp.position.y = 6;
  g.add(lamp);
  g.scale.setScalar(1.35);
  sit(g, s.x, s.y);
  return g;
}

let treeLamp = null;
for (const s of STRUCTURES) {
  if (s.kind === 'stall') built.add(chalet(s));
  else if (s.kind === 'truck') built.add(truck(s, built.children.length));
  else if (s.kind === 'pine') decor.add(pine(s, s.y > 40 ? 1.15 : 0.95));
  else if (s.kind === 'church' || s.kind === 'block') built.add(block(s));
  else if (s.kind === 'stage') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.45, s.d), mats.timber);
    deck.castShadow = deck.receiveShadow = true;
    sit(deck, s.x, s.y, 0.3);
    built.add(deck);
  } else if (s.kind === 'tent') {
    const tent = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h * 0.7, s.d), mats.wall);
    tent.castShadow = true;
    sit(tent, s.x, s.y, s.h * 0.35);
    built.add(tent);
  } else if (s.kind === 'coreto') lightsGroup.add(coreto(s));
  else if (s.kind === 'tree') {
    const tree = christmasTree(s);
    treeLamp = tree.children.find(c => c.isPointLight);
    lightsGroup.add(tree);
  }
}
lightsGroup.add(pavilion());

function arch(a, b, lift, side, radius, color, alpha) {
  const pa = place(a.x, a.y, 1.6);
  const pb = place(b.x, b.y, 1.6);
  const mid = pa.clone().lerp(pb, 0.5);
  mid.y += lift;
  const lateral = new THREE.Vector3().subVectors(pb, pa).cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(side);
  mid.add(lateral);
  const curve = new THREE.CatmullRomCurve3([pa, mid, pb]);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, radius, 8, false), flowMaterial(color, alpha));
  mesh.renderOrder = 2;
  return mesh;
}
LINKS.forEach((pair, i) => {
  const a = postBy(pair[0]), b = postBy(pair[1]);
  const cyan = i % 2 === 0;
  flowsGroup.add(arch(a, b, 3.2 + (i % 3), 1.4, 0.85, cyan ? '#38E8D6' : '#F5A642', 0.62));
  flowsGroup.add(arch(a, b, 4.4 + (i % 2), -1.1, 0.42, cyan ? '#F5A642' : '#7dfff0', 0.4));
});
{
  const arcStart = place(-30, -10, 6);
  const arcEnd = place(55, 55, 8);
  const arcMid = arcStart.clone().lerp(arcEnd, 0.5);
  arcMid.y = 16;
  const arc = new THREE.CatmullRomCurve3([arcStart, arcMid, arcEnd]);
  const sunArc = new THREE.Mesh(new THREE.TubeGeometry(arc, 40, 0.28, 8, false), flowMaterial('#F5A642', 0.85));
  sunArc.name = 'sun-arc';
  flowsGroup.add(sunArc);
}

const walkers = [];
const bodyGeo = new THREE.CapsuleGeometry(0.32, 0.78, 4, 12);
const headGeo = new THREE.SphereGeometry(0.24, 16, 12);
function makePerson(zone, index, total) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, mats.porcelain);
  body.position.y = 1.05;
  body.castShadow = true;
  const head = new THREE.Mesh(headGeo, mats.porcelain);
  head.position.y = 1.78;
  head.castShadow = true;
  g.add(body, head);
  g.scale.setScalar(1.55);
  const origin = place(zone.x, zone.y, 0);
  g.userData = {
    origin,
    phase: index * (Math.PI * 2 / Math.max(1, total)) + zone.x * 0.01,
    radius: 5.4 + (index % 3) * 1.35,
    speed: 0.28 + Math.min(6, total) * 0.035
  };
  return g;
}
function syncPeople() {
  while (peopleGroup.children.length) peopleGroup.remove(peopleGroup.children[0]);
  walkers.length = 0;
  if (!state.layers.pessoas) return;
  for (const zone of POSTS) {
    const count = figuresFor(state.counts[zone.id]);
    for (let i = 0; i < count; i++) {
      const person = makePerson(zone, i, count);
      peopleGroup.add(person);
      walkers.push(person);
    }
  }
}

const SNOW_MAX = 1600;
const snowPos = new Float32Array(SNOW_MAX * 3);
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
snowGeo.setDrawRange(0, 0);
const snowMat = new THREE.PointsMaterial({ color: 0xfffaf4, size: 0.28, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
const snowPoints = new THREE.Points(snowGeo, snowMat);
scene.add(snowPoints);
const flakes = Array.from({ length: SNOW_MAX }, () => ({
  x: (Math.random() - 0.5) * 150,
  y: Math.random() * 40,
  z: (Math.random() - 0.5) * 140,
  v: 1.2 + Math.random() * 2.4,
  drift: Math.random() * 6
}));

const lamps = [];
[['Z01', 0xffb067, 18, 3.2], ['Z04', 0xffc48a, 16, 3], ['Z07', 0xffe1b0, 14, 3.4]].forEach(([id, color, dist, height]) => {
  const p = postBy(id);
  const light = new THREE.PointLight(color, 1.4, dist, 2);
  sit(light, p.x, p.y, height);
  scene.add(light);
  lamps.push({ light, id });
});

const MODES = {
  day: { sky: 0xe7eee4, hemi: 0xf4f7f2, ground: 0xc5cbb4, sun: 0xfff4e4, int: 1.45, pos: [36, 84, 22], exp: 1.08, fill: 0.38, lamp: 0.45, fog: [180, 460] },
  sunset: { sky: 0xf7f1e8, hemi: 0xfff6ea, ground: 0xc6b89a, sun: 0xffd7a8, int: 1.45, pos: [64, 42, 20], exp: 1.1, fill: 0.34, lamp: 1.05, fog: [240, 560] },
  night: { sky: 0x1b2433, hemi: 0x243044, ground: 0x1a1814, sun: 0x9bb4e8, int: 0.2, pos: [-30, 46, -16], exp: 0.82, fill: 0.06, lamp: 2.2, fog: [90, 280] }
};
function applyLuz(mode) {
  const look = MODES[mode];
  state.luz = mode;
  scene.background = new THREE.Color(look.sky);
  scene.fog = new THREE.Fog(look.sky, look.fog[0], look.fog[1]);
  hemi.color.setHex(look.hemi);
  hemi.groundColor.setHex(look.ground);
  hemi.intensity = mode === 'night' ? 0.28 : 0.7;
  sun.color.setHex(look.sun);
  sun.intensity = look.int;
  sun.position.set(...look.pos);
  fill.intensity = look.fill;
  renderer.toneMappingExposure = look.exp;
  mats.glass.emissiveIntensity = mode === 'night' ? 1.5 : mode === 'sunset' ? 0.95 : 0.45;
  bulbMats.forEach(m => { m.emissiveIntensity = mode === 'night' ? 2.2 : 1.15; });
  mats.star.emissiveIntensity = mode === 'night' ? 3 : 1.8;
  if (treeLamp) treeLamp.intensity = mode === 'night' ? 10 : mode === 'sunset' ? 7 : 3.5;
  document.querySelectorAll('[data-luz]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.luz === mode)));
}

const presets = {
  iso: { cam: persp, pos: new THREE.Vector3(72, 52, 48), target: new THREE.Vector3(12, 2, -16), fov: 38 },
  persp: { cam: persp, pos: new THREE.Vector3(36, 20, 18), target: new THREE.Vector3(16, 2, -22), fov: 42 },
  top: { cam: ortho, pos: new THREE.Vector3(0, 150, 0.2), target: new THREE.Vector3(0, 0, 0) }
};
function applyVista(vista) {
  state.vista = vista;
  const preset = presets[vista];
  camera = preset.cam;
  if (camera.isPerspectiveCamera) camera.fov = preset.fov;
  camera.position.copy(preset.pos);
  controls.object = camera;
  controls.target.copy(preset.target);
  controls.enableRotate = vista !== 'top';
  controls.minPolarAngle = vista === 'top' ? 0 : 0.25;
  controls.maxPolarAngle = vista === 'top' ? 0.01 : Math.PI / 2.02;
  controls.update();
  resize();
  document.querySelectorAll('[data-vista]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vista === vista)));
}

const glide = { on: false, from: new THREE.Vector3(), to: new THREE.Vector3(), fromT: new THREE.Vector3(), toT: new THREE.Vector3(), start: 0 };
function focusZone(id) {
  const zone = postBy(id);
  if (!zone) return;
  if (state.vista === 'top') applyVista('persp');
  const p = place(zone.x, zone.y, 0);
  glide.from.copy(camera.position);
  glide.fromT.copy(controls.target);
  glide.to.copy(p).add(new THREE.Vector3(8, 6.5, 10));
  glide.toT.copy(p);
  glide.toT.y = 2.4;
  glide.start = performance.now();
  glide.on = true;
  controls.enabled = false;
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  if (camera.isPerspectiveCamera) {
    camera.aspect = w / Math.max(1, h);
  } else {
    const aspect = w / Math.max(1, h);
    const span = 92;
    camera.left = -span * aspect;
    camera.right = span * aspect;
    camera.top = span;
    camera.bottom = -span;
  }
  camera.updateProjectionMatrix();
}

const calloutHost = $('callouts');
const callouts = {};
for (const zone of POSTS) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'callout glass';
  el.dataset.zone = zone.id;
  el.innerHTML = '<i></i><span></span>';
  el.addEventListener('click', () => focusZone(zone.id));
  calloutHost.appendChild(el);
  callouts[zone.id] = el;
}
function labelFor(id) {
  const bits = peopleBits(state.counts[id]);
  const name = state.names[id] || NAMES[id];
  return bits ? name + ' · ' + bits.full : name + ' · a consultar';
}
function layoutCallouts() {
  const items = [];
  for (const zone of POSTS) {
    const el = callouts[zone.id];
    const show = state.layers.zonas && (state.counts[zone.id] > 0 || zone.id === 'Z05');
    if (!show) { el.hidden = true; continue; }
    const v = place(zone.x, zone.y, zone.id === 'Z05' ? 14 : 6).project(camera);
    if (v.z > 1) { el.hidden = true; continue; }
    const rawX = (v.x * 0.5 + 0.5) * innerWidth;
    const rawY = (-v.y * 0.5 + 0.5) * innerHeight;
    if (rawX < -40 || rawX > innerWidth + 40 || rawY < -20 || rawY > innerHeight + 20) { el.hidden = true; continue; }
    el.hidden = false;
    el.classList.toggle('warm', (state.counts[zone.id] || 0) > 0);
    el.querySelector('span').textContent = labelFor(zone.id);
    const half = Math.max(96, el.offsetWidth / 2 + 10);
    const x = Math.min(innerWidth - half, Math.max(half, rawX));
    const y = Math.min(innerHeight - 88, Math.max(86, rawY));
    items.push({ el, x, y, n: state.counts[zone.id] || 0 });
  }
  items.sort((a, b) => b.n - a.n);
  const kept = [];
  for (const item of items) {
    const clash = kept.some(other => Math.hypot(other.x - item.x, other.y - item.y) < 150);
    if (clash && item.n <= 0) { item.el.hidden = true; continue; }
    item.el.style.transform = `translate(${item.x}px, ${item.y}px) translate(-50%, -130%)`;
    kept.push(item);
  }
}

function renderCopy() {
  const bits = peopleBits(state.total);
  const live = state.receivedAt > 0;
  $('dot').classList.toggle('live', live);
  $('livetext').textContent = bits
    ? bits.full + ' agora · Largo de São João'
    : (live ? 'a consultar · Largo de São João' : 'a consultar · Largo de São João');
  for (const zone of POSTS) callouts[zone.id].querySelector('span').textContent = labelFor(zone.id);
}
function tickNatal() {
  const diff = CHRISTMAS - Date.now();
  const el = $('natal');
  if (diff <= 0) { el.textContent = 'O Natal chegou · hora de Lisboa'; return; }
  const s = Math.floor(diff / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  el.textContent = 'Natal em ' + d + 'd ' + h + 'h · hora de Lisboa';
}

function cleanName(value, fallback) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || raw.length > 80 || BANNED.test(raw)) return fallback;
  return raw;
}
function readCount(data, zone) {
  const row = Array.isArray(data.zonas) ? data.zonas.find(item => item && item.id === zone.id) : null;
  if (row && Number.isFinite(+row.pessoas) && +row.pessoas >= 0) return +row.pessoas;
  const sensor = Array.isArray(data.sensors) ? data.sensors.find(item => item && item.sensor_id === zone.sensor) : null;
  if (sensor && Number.isFinite(+sensor.pessoas) && +sensor.pessoas >= 0) return +sensor.pessoas;
  return null;
}
function applyLive(data) {
  for (const zone of POSTS) {
    state.counts[zone.id] = readCount(data, zone);
    const row = Array.isArray(data.zonas) ? data.zonas.find(item => item && item.id === zone.id) : null;
    state.names[zone.id] = cleanName(row && row.nome, NAMES[zone.id]);
  }
  if (Number.isFinite(+data.people_total_est) && +data.people_total_est >= 0) state.total = +data.people_total_est;
  else if (POSTS.every(zone => state.counts[zone.id] != null)) state.total = POSTS.reduce((sum, zone) => sum + state.counts[zone.id], 0);
  else state.total = null;
  state.receivedAt = Date.now();
  const energy = state.total == null ? 0.2 : Math.min(1, 0.12 + state.total / 110);
  lamps.forEach(item => {
    const n = state.counts[item.id] || 0;
    item.light.intensity = (0.6 + Math.min(2, n * 0.18)) * (MODES[state.luz].lamp);
  });
  if (treeLamp) treeLamp.intensity = (MODES[state.luz].lamp + energy) * (state.luz === 'night' ? 4 : 3);
  syncPeople();
  renderCopy();
  return true;
}
let pulling = false;
async function pull() {
  if (pulling) return;
  pulling = true;
  try {
    for (const base of [NEON, SUPA]) {
      try {
        const response = await fetch(base + '/live', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (!response.ok) continue;
        const data = await response.json();
        const useful = data && (Number.isFinite(+data.people_total_est) || (Array.isArray(data.zonas) && data.zonas.length));
        if (useful && applyLive(data)) return;
      } catch { /* tenta a origem seguinte */ }
    }
    $('dot').classList.remove('live');
  } finally {
    pulling = false;
  }
}

function snowCount() {
  if (!state.snow || !state.layers.neve) return 0;
  const energy = state.total == null ? 0.25 : Math.min(1, 0.18 + state.total / 100);
  const burst = Math.max(0, state.burst - performance.now()) / 3600;
  return Math.min(SNOW_MAX, Math.round(280 + energy * 520 + burst * 700));
}
function applyLayers() {
  flowsGroup.visible = state.layers.fluxos;
  peopleGroup.visible = state.layers.pessoas;
  lightsGroup.visible = state.layers.luzes;
  zonesGroup.visible = state.layers.zonas;
  snowPoints.visible = state.layers.neve && state.snow;
  $('neve').setAttribute('aria-pressed', String(state.snow && state.layers.neve));
  const box = $('layers').querySelector('[data-layer="neve"]');
  if (box) box.checked = state.layers.neve && state.snow;
}

document.querySelectorAll('[data-luz]').forEach(btn => btn.addEventListener('click', () => applyLuz(btn.dataset.luz)));
document.querySelectorAll('[data-vista]').forEach(btn => btn.addEventListener('click', () => applyVista(btn.dataset.vista)));
$('mapa2d').addEventListener('click', () => applyVista('top'));
$('neve').addEventListener('click', () => {
  state.snow = !state.snow;
  state.layers.neve = state.snow;
  applyLayers();
});
$('burst').addEventListener('click', () => {
  state.snow = true;
  state.layers.neve = true;
  state.burst = performance.now() + 3600;
  applyLayers();
});
$('layers-btn').addEventListener('click', () => {
  const pop = $('layers');
  pop.hidden = !pop.hidden;
  $('layers-btn').setAttribute('aria-expanded', String(!pop.hidden));
});
$('layers').addEventListener('change', ev => {
  const key = ev.target.dataset.layer;
  if (!key) return;
  state.layers[key] = ev.target.checked;
  if (key === 'neve') state.snow = ev.target.checked;
  if (key === 'pessoas') syncPeople();
  applyLayers();
});
addEventListener('pointerdown', ev => {
  if (ev.target.closest('#layers') || ev.target.closest('#layers-btn')) return;
  $('layers').hidden = true;
  $('layers-btn').setAttribute('aria-expanded', 'false');
});
canvas.addEventListener('pointerdown', ev => {
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(zonesGroup.children, false);
  if (!hits.length) return;
  let best = null, bestD = 1e9;
  const point = hits[0].point;
  for (const zone of POSTS) {
    const p = place(zone.x, zone.y, 0);
    const d = p.distanceTo(point);
    if (d < bestD) { bestD = d; best = zone.id; }
  }
  if (best && bestD < 28) focusZone(best);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  uTime.value = now / 1000;
  if (glide.on) {
    const kRaw = Math.min(1, (now - glide.start) / 1100);
    const k = kRaw * kRaw * (3 - 2 * kRaw);
    camera.position.lerpVectors(glide.from, glide.to, k);
    controls.target.lerpVectors(glide.fromT, glide.toT, k);
    if (kRaw >= 1) {
      glide.on = false;
      controls.enabled = true;
      controls.update();
    }
  } else controls.update();
  const twinkle = 1.1 + Math.min(4, (state.total || 0) / 25);
  bulbMats.forEach((m, i) => {
    const base = state.luz === 'night' ? 1.8 : 0.9;
    m.emissiveIntensity = base + 0.7 * (0.5 + 0.5 * Math.sin(uTime.value * twinkle + i * 1.7));
  });
  const star = scene.getObjectByName('tree-star');
  if (star) star.rotation.y += dt * 0.4;
  for (const person of walkers) {
    const data = person.userData;
    data.phase += dt * data.speed;
    person.position.set(
      data.origin.x + Math.cos(data.phase) * data.radius,
      Math.abs(Math.sin(data.phase * 2)) * 0.06,
      data.origin.z + Math.sin(data.phase) * data.radius * 0.72
    );
    person.rotation.y = -data.phase + Math.PI / 2;
  }
  const count = snowCount();
  for (let i = 0; i < count; i++) {
    const f = flakes[i];
    f.y -= f.v * dt * (state.burst > now ? 2.2 : 1);
    f.x += Math.sin(uTime.value + f.drift) * dt * 0.6;
    if (f.y < 0) { f.y = 28 + Math.random() * 12; f.x = (Math.random() - 0.5) * 150; f.z = (Math.random() - 0.5) * 140; }
    snowPos[i * 3] = f.x;
    snowPos[i * 3 + 1] = f.y;
    snowPos[i * 3 + 2] = f.z;
  }
  snowGeo.setDrawRange(0, count);
  snowGeo.attributes.position.needsUpdate = true;
  snowPoints.visible = count > 0;
  layoutCallouts();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

applyLuz('sunset');
applyVista('iso');
applyLayers();
renderCopy();
tickNatal();
setInterval(tickNatal, 30000);
pull();
setInterval(pull, 30000);
addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
