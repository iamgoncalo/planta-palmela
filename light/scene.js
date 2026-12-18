import * as THREE from './vendor/three.module.js';
import {
  buildingsFrom, parkFrom, streetsFrom, installsFrom, zonesFrom,
  clipLine, centroid, signedArea, expand, convexHull, pointInRing
} from './geo.js';

const COATS = [0x7a2e38, 0x1f4a38, 0xf4f1ea, 0x243044, 0x8c6239, 0x1a5c68];
const WIDTH = {primary: 7.2, tertiary: 6.2, residential: 4.8, service: 3.2, footway: 1.8, steps: 1.5};
const BOX = {minX: -180, maxX: 240, minY: -180, maxY: 180};

function fest(node, bag) { node.userData.festive = true; bag.push(node); return node; }

function shapeFrom(pts) {
  const p = signedArea(pts) < 0 ? pts.slice().reverse() : pts.slice();
  const s = new THREE.Shape();
  s.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) s.lineTo(p[i][0], p[i][1]);
  return s;
}

function calcadaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#f4ecdf';
  g.fillRect(0, 0, 512, 512);
  const s = 8;
  for (let y = 0; y < 512; y += s) {
    for (let x = 0; x < 512; x += s) {
      const n = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const wave = Math.sin((x + y) * 0.05) * 6;
      const v = 236 + (n - 0.5) * 16 + wave;
      g.fillStyle = `rgb(${v | 0},${(v - 6) | 0},${(v - 16) | 0})`;
      g.fillRect(x + 0.7, y + 0.7, s - 1.5, s - 1.5);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(36, 36);
  return t;
}

function flakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function caneTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 128;
  const g = c.getContext('2d');
  for (let y = 0; y < 128; y += 16) {
    g.fillStyle = (y / 16) % 2 ? '#f7f3ea' : '#c5364e';
    g.fillRect(0, y, 32, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function signTexture(glow) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 1024, 256);
  g.font = '600 78px Palatino, "Times New Roman", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (glow) {
    g.shadowColor = '#ffbf70';
    g.shadowBlur = 28;
    g.fillStyle = '#fff6df';
  } else {
    g.fillStyle = '#7a1f32';
  }
  g.fillText('Viva o Natal  ·  Palmela', 512, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function prism(w, d, rise, mat) {
  const hw = w / 2, hd = d / 2;
  const pos = new Float32Array([
    -hw, 0, -hd, hw, 0, -hd, hw, rise, 0,
    -hw, 0, -hd, hw, rise, 0, -hw, rise, 0,
    -hw, 0, hd, -hw, rise, 0, hw, rise, 0,
    -hw, 0, hd, hw, rise, 0, hw, 0, hd,
    -hw, 0, -hd, -hw, rise, 0, -hw, 0, hd,
    hw, 0, -hd, hw, 0, hd, hw, rise, 0
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

function pushRibbon(buf, pts, width) {
  const half = width / 2;
  const sides = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0], dy = next[1] - prev[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    sides.push([pts[i][0] + -dy * half, pts[i][1] + dx * half], [pts[i][0] - -dy * half, pts[i][1] - dx * half]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = sides[i * 2], b = sides[i * 2 + 1], c = sides[(i + 1) * 2], d = sides[(i + 1) * 2 + 1];
    const tri = (p, q, r) => buf.push(p[0], 0, -p[1], q[0], 0, -q[1], r[0], 0, -r[1]);
    tri(a, c, b);
    tri(b, c, d);
  }
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: false, powerPreference: 'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.35, 900);
  const festiveNodes = [];
  const zoneMeshes = [];
  let zones = [];
  let mode = 'plus';
  let running = true;

  const homeTarget = new THREE.Vector3(18, 3.2, -14);
  const target = homeTarget.clone();
  const desired = homeTarget.clone();
  let theta = -0.62, phi = 1.18, radius = 78, desiredRadius = 78;

  const sun = new THREE.DirectionalLight(0xffb36a, 1.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  const sc = sun.shadow.camera;
  sc.near = 8; sc.far = 340; sc.left = -130; sc.right = 130; sc.top = 130; sc.bottom = -130;
  sun.target.position.copy(homeTarget);
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0x6d7eae, 0x3a241c, 0.38);
  scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xffc9a0, 0.22);
  fill.position.set(48, 24, -36);
  scene.add(fill);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: {value: new THREE.Color('#7ec4f2')},
      horizon: {value: new THREE.Color('#ffe3bf')},
      bottom: {value: new THREE.Color('#f3ddc0')},
      glow: {value: new THREE.Color('#fff1cc')},
      sunDir: {value: new THREE.Vector3(-0.72, 0.42, 0.48)}
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vP;
      uniform vec3 top, horizon, bottom, glow, sunDir;
      void main(){
        vec3 n = normalize(vP);
      float h = n.y;
      vec3 col = mix(bottom, horizon, smoothstep(-0.2, 0.02, h));
      col = mix(col, top, smoothstep(-0.02, 0.22, h));
      float sun = pow(max(dot(n, normalize(sunDir)), 0.0), 28.0);
      col = mix(col, glow, sun * 0.55);
      gl_FragColor = vec4(col, 1.0);
      }`
  });
  skyMat.fog = false;
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(420, 28, 18), skyMat));
  scene.background = new THREE.Color('#9ed0f4');

  const plaster = new THREE.MeshStandardMaterial({color: 0xf6efe4, roughness: 0.9});
  const stone = new THREE.MeshStandardMaterial({color: 0xf3eadc, roughness: 0.8});
  const corniceMat = new THREE.MeshStandardMaterial({color: 0xfbf6ee, roughness: 0.74});
  const roofMat = new THREE.MeshStandardMaterial({color: 0xc46a45, roughness: 0.86, side: THREE.DoubleSide});
  const wood = new THREE.MeshStandardMaterial({color: 0xc4894e, roughness: 0.74});
  const woodDark = new THREE.MeshStandardMaterial({color: 0x8a5a34, roughness: 0.8});
  const pineMat = new THREE.MeshStandardMaterial({color: 0x3e7a4c, roughness: 0.88});
  const pineDark = new THREE.MeshStandardMaterial({color: 0x2f6240, roughness: 0.9});
  const snowMat = new THREE.MeshStandardMaterial({color: 0xf4f8fb, roughness: 0.62});
  const glowWarm = new THREE.MeshStandardMaterial({color: 0xffe1b0, emissive: 0xff9a3c, emissiveIntensity: 1.55, roughness: 0.2});
  const lampMat = new THREE.MeshStandardMaterial({color: 0xffe2a8, emissive: 0xffb15a, emissiveIntensity: 2.2, roughness: 0.28});
  const stageGlow = new THREE.MeshStandardMaterial({color: 0xffd7a4, emissive: 0xff9a3c, emissiveIntensity: 1.05, roughness: 0.45});
  const goldMat = new THREE.MeshStandardMaterial({color: 0xf0d48a, emissive: 0xffc14a, emissiveIntensity: 0.85, roughness: 0.32, metalness: 0.45});
  const porcelain = new THREE.MeshStandardMaterial({color: 0xf6f1ea, roughness: 0.4});
  const metal = new THREE.MeshStandardMaterial({color: 0x2c2926, roughness: 0.42, metalness: 0.55});
  const rubber = new THREE.MeshStandardMaterial({color: 0x1c1c1c, roughness: 0.9});
  const plazaMat = new THREE.MeshStandardMaterial({color: 0xfff8ef, map: calcadaTexture(), roughness: 0.9});
  const terrainMat = new THREE.MeshStandardMaterial({color: 0xd5d0b8, roughness: 1});
  const grassMat = new THREE.MeshStandardMaterial({color: 0xa9c48e, roughness: 0.94});
  const asphalt = new THREE.MeshStandardMaterial({color: 0xd2c6b4, roughness: 0.94});
  const pathMat = new THREE.MeshStandardMaterial({color: 0xe7d8c4, roughness: 0.92});
  const noseMat = new THREE.MeshStandardMaterial({color: 0xc5364e, emissive: 0xff3355, emissiveIntensity: 1.4, roughness: 0.4});
  const signPlus = signTexture(true);
  const signDay = signTexture(false);
  const signMat = new THREE.MeshBasicMaterial({map: signPlus, transparent: true, depthWrite: false});
  const caneMat = new THREE.MeshStandardMaterial({map: caneTexture(), roughness: 0.55});
  const coats = COATS.map(c => new THREE.MeshStandardMaterial({color: c, roughness: 0.74}));
  const ornamentMat = new THREE.MeshStandardMaterial({roughness: 0.22, metalness: 0.18});

  const points = {
    tree: new THREE.PointLight(0xffc27a, 18, 32, 2),
    coreto: new THREE.PointLight(0xffb56a, 8, 18, 2),
    cabin: new THREE.PointLight(0xffc48a, 7, 14, 2),
    market: new THREE.PointLight(0xffd0a0, 9, 24, 2)
  };
  Object.values(points).forEach(l => scene.add(l));

  const anchors = [];
  const extraBulbs = [];
  const rayGroup = new THREE.Group();
  scene.add(rayGroup);
  let bulbMesh = null;
  let bulbPhases = null;
  let snow = null;
  const flowMats = [];
  const figures = new THREE.Group();
  scene.add(figures);
  const selectRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.08, 8, 48),
    new THREE.MeshBasicMaterial({color: 0xfff4e2})
  );
  selectRing.rotation.x = Math.PI / 2;
  selectRing.visible = false;
  scene.add(selectRing);
  let star = null;

  function applyCamera() {
    const sp = Math.sin(phi);
    camera.position.set(
      target.x + radius * sp * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * sp * Math.cos(theta)
    );
    camera.lookAt(target);
  }

  function resize() {
    const stage = canvas.parentElement;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function setMode(next) {
    mode = next === 'day' ? 'day' : 'plus';
    const plus = mode === 'plus';
    for (const n of festiveNodes) n.visible = plus;
    if (bulbMesh) bulbMesh.visible = plus;
    sun.color.set(plus ? 0xffe2b0 : 0xfffaf2);
    sun.intensity = plus ? 2.65 : 2.55;
    skyMat.uniforms.sunDir.value.set(plus ? -0.72 : 0.28, plus ? 0.42 : 0.94, plus ? 0.48 : 0.16);
    skyMat.uniforms.top.value.set(plus ? '#7ec4f2' : '#8ec6f4');
    skyMat.uniforms.horizon.value.set(plus ? '#ffe3bf' : '#f4f7fb');
    skyMat.uniforms.bottom.value.set(plus ? '#f3ddc0' : '#e7f0e4');
    skyMat.uniforms.glow.value.set(plus ? '#fff1cc' : '#ffffff');
    hemi.color.set(plus ? 0xfff6e8 : 0xf3f7fc);
    hemi.groundColor.set(plus ? 0xe7d2ae : 0xe4dcc8);
    hemi.intensity = plus ? 0.58 : 0.7;
    fill.color.set(plus ? 0xffe4c2 : 0xf7f5f1);
    fill.intensity = plus ? 0.28 : 0.22;
    sun.position.set(plus ? -70 : 42, plus ? 46 : 92, plus ? 36 : 18);
    scene.fog = plus ? new THREE.Fog(0xf6efe4, 180, 560) : new THREE.Fog(0xe7eef6, 180, 480);
    scene.background = new THREE.Color(plus ? '#9ed0f4' : '#c5dff6');
    glowWarm.emissiveIntensity = plus ? 0.85 : 0;
    glowWarm.color.set(plus ? 0xffe7c4 : 0xd5ddd6);
    lampMat.emissiveIntensity = plus ? 1.35 : 0;
    lampMat.color.set(plus ? 0xffe7c2 : 0xe4ddd2);
    stageGlow.emissiveIntensity = plus ? 0.55 : 0;
    goldMat.emissiveIntensity = plus ? 0.72 : 0.02;
    noseMat.emissiveIntensity = plus ? 1.15 : 0;
    plazaMat.color.set(plus ? 0xfff4e6 : 0xfbf8f3);
    terrainMat.color.set(plus ? 0xb7c896 : 0xc5d4b4);
    grassMat.color.set(plus ? 0x9dbe84 : 0xb7d0a4);
    asphalt.color.set(plus ? 0xd4c8b6 : 0xc5beb4);
    pathMat.color.set(plus ? 0xeadcc8 : 0xe6ddd2);
    plaster.color.set(plus ? 0xf3e6d2 : 0xf4f1eb);
    roofMat.color.set(plus ? 0xc56a42 : 0xb85c3e);
    signMat.map = plus ? signPlus : signDay;
    for (const l of Object.values(points)) l.intensity = plus ? (l.userData.base || 0) * 0.55 : 0;
    renderer.toneMappingExposure = plus ? 1.18 : 1.05;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }

  function addWindows(pts, h) {
    const c = centroid(pts);
    const spots = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 3.4) continue;
      let nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (nx * (c[0] - mx) + ny * (c[1] - my) > 0) { nx = -nx; ny = -ny; }
      const nWin = Math.max(1, Math.round(len / 2.3));
      const floors = h > 7.2 ? [1.55, 4.35] : [1.55];
      for (const fy of floors) {
        if (fy > h - 0.8) continue;
        for (let k = 0; k < nWin; k++) {
          const t = (k + 0.5) / nWin;
          const x = a[0] + (b[0] - a[0]) * t + nx * 0.14;
          const y = a[1] + (b[1] - a[1]) * t + ny * 0.14;
          spots.push({x, y: fy, z: -y, ry: Math.atan2(nx, -ny)});
        }
      }
    }
    return spots;
  }

  function addRoof(pts, wallH, steep) {
    const ring = expand(pts, 0.32);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of ring) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    const dx = maxX - minX, dy = maxY - minY;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const rise = Math.min(steep ? 5.4 : 4.2, Math.max(1.5, Math.min(dx, dy) * (steep ? 0.38 : 0.26)));
    const alongX = dx >= dy;
    const half = Math.max(0.2, (Math.max(dx, dy) - Math.min(dx, dy)) * 0.32);
    const r1 = alongX ? [cx - half, cy] : [cx, cy - half];
    const r2 = alongX ? [cx + half, cy] : [cx, cy + half];
    const y = wallH;
    const V = (p, hy) => [p[0], hy, -p[1]];
    const R1 = V(r1, y + rise), R2 = V(r2, y + rise);
    const pos = [];
    const push = (a, b, c) => pos.push(...a, ...b, ...c);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const A = V(a, y), B = V(b, y);
      const edgeAlong = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
      const short = alongX ? !edgeAlong : edgeAlong;
      if (short || Math.abs(half) < 0.4) {
        const mid = (a[alongX ? 0 : 1] + b[alongX ? 0 : 1]) / 2;
        const R = Math.abs(mid - r1[alongX ? 0 : 1]) < Math.abs(mid - r2[alongX ? 0 : 1]) ? R1 : R2;
        push(A, B, R);
      } else {
        push(A, B, R2);
        push(A, R2, R1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, roofMat);
    mesh.castShadow = true;
    scene.add(mesh);
    const snow = new THREE.Mesh(g.clone(), snowMat);
    snow.position.y = 0.08;
    fest(snow, festiveNodes);
    scene.add(snow);
  }

  function insideAny(x, y, buildings) {
    return buildings.some(b => b.tipo !== 'coreto' && pointInRing(x, y, b.ring));
  }

  function place(x, y, angle) {
    const g = new THREE.Group();
    g.position.set(x, 0, -y);
    g.rotation.y = angle || 0;
    scene.add(g);
    return g;
  }

  function addPine(x, y, s) {
    const g = place(x, y, 0);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 0.9 * s, 6), woodDark);
    trunk.position.y = 0.45 * s;
    trunk.castShadow = true;
    g.add(trunk);
    [[1.05, 1.55, 1.7], [2.15, 1.15, 1.45], [3.05, 0.72, 1.25]].forEach(([yy, r, h], i) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r * s, h * s, 7), i % 2 ? pineDark : pineMat);
      cone.position.y = yy * s;
      cone.castShadow = true;
      g.add(cone);
    });
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42 * s, 0.32 * s, 7), snowMat);
    cap.position.y = 3.55 * s;
    fest(cap, festiveNodes);
    g.add(cap);
    anchors.push(new THREE.Vector3(x, 3.3 * s, -y));
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2 + s;
      const yy = 1.3 * s + k * 0.28 * s;
      extraBulbs.push(new THREE.Vector3(x + Math.cos(a) * 0.55 * s, yy, -(y + Math.sin(a) * 0.55 * s)));
    }
  }

  function addTree(item) {
    const g = place(item.cx, item.cy, 0);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.3, 8), woodDark);
    trunk.position.y = 0.65;
    trunk.castShadow = true;
    g.add(trunk);
    const tiers = [[1.5, 4.4, 2.5], [3.2, 3.5, 2.3], [4.8, 2.7, 2.1], [6.2, 1.95, 1.9], [7.5, 1.25, 1.7]];
    tiers.forEach(([yy, r, h], i) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), i % 2 ? pineDark : pineMat);
      cone.position.y = yy + 0.4;
      cone.castShadow = true;
      g.add(cone);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, 0.28, 8), snowMat);
      cap.position.y = yy + h * 0.45;
      fest(cap, festiveNodes);
      g.add(cap);
    });
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.12, 12), new THREE.MeshStandardMaterial({color: 0x7a1e2e, roughness: 0.8}));
    skirt.position.y = 0.08;
    g.add(skirt);
    const colors = [0xc5364e, 0xe0b44e, 0xc5364e, 0xf0d48a, 0x9a1e2c, 0xe8c56a];
    const count = 148;
    const ornaments = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 8), ornamentMat, count);
    const oc = new Float32Array(count * 3);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const y = 1.4 + t * 7.2;
      const r = 3.7 * (1 - t) + 0.35;
      const a = t * Math.PI * 17;
      dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      dummy.scale.setScalar(0.85 + (i % 3) * 0.18);
      dummy.updateMatrix();
      ornaments.setMatrixAt(i, dummy.matrix);
      const col = new THREE.Color(colors[i % colors.length]);
      oc[i * 3] = col.r; oc[i * 3 + 1] = col.g; oc[i * 3 + 2] = col.b;
    }
    ornaments.instanceColor = new THREE.InstancedBufferAttribute(oc, 3);
    ornaments.castShadow = true;
    g.add(ornaments);
    const lightN = 170;
    const lightsMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshBasicMaterial({color: 0xffffff}), lightN);
    const phases = new Float32Array(lightN);
    const lightColors = new Float32Array(lightN * 3);
    for (let i = 0; i < lightN; i++) {
      const t = i / lightN;
      const y = 1.3 + t * 7.6;
      const r = 3.9 * (1 - t) + 0.2;
      const a = t * Math.PI * 22;
      dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      lightsMesh.setMatrixAt(i, dummy.matrix);
      phases[i] = i * 0.7;
      lightColors[i * 3] = 1; lightColors[i * 3 + 1] = 0.82; lightColors[i * 3 + 2] = 0.48;
    }
    lightsMesh.instanceColor = new THREE.InstancedBufferAttribute(lightColors, 3);
    fest(lightsMesh, festiveNodes);
    lightsMesh.userData.phases = phases;
    lightsMesh.userData.twinkle = true;
    g.add(lightsMesh);
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? 0.22 : 0.55;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
    }
    const starMat = new THREE.MeshStandardMaterial({color: 0xfff0c2, emissive: 0xffc14a, emissiveIntensity: 1.8, roughness: 0.22, metalness: 0.62});
    star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape, {depth: 0.18, bevelEnabled: false}), starMat);
    star.position.y = 10.55;
    star.scale.setScalar(3.15);
    star.castShadow = true;
    g.add(star);
    const starLight = new THREE.PointLight(0xffe2a8, 6, 16, 2);
    starLight.position.set(0, 10.7, 0);
    fest(starLight, festiveNodes);
    g.add(starLight);
    const spiralPts = [];
    for (let i = 0; i <= 84; i++) {
      const t = i / 84;
      const y = 1.15 + t * 8.35;
      const r = 4.15 * (1 - t) + 0.18;
      const a = t * Math.PI * 8;
      spiralPts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const spiral = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiralPts), 140, 0.055, 6, false),
      new THREE.MeshStandardMaterial({color: 0xffe7c0, emissive: 0xffb15a, emissiveIntensity: 0.95, roughness: 0.32})
    );
    fest(spiral, festiveNodes);
    g.add(spiral);
    const giftColors = [0xc5364e, 0x1f6b45, 0xe0b44e, 0xf7f3ea, 0x8a2a3a, 0x245c6e, 0xd4543a, 0xf2d48a];
    for (let i = 0; i < 18; i++) {
      const a = (i % 12) / 12 * Math.PI * 2 + (i > 11 ? 0.28 : 0);
      const rad = i > 11 ? 1.15 : 2.35;
      const w = 0.72 + (i % 3) * 0.16;
      const h = 0.48 + (i % 4) * 0.12;
      const d = 0.62 + (i % 2) * 0.12;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({color: giftColors[i % giftColors.length], roughness: 0.58}));
      const y =  h / 2 + (i > 11 ? 0.5 : 0);
      box.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      box.rotation.y = a;
      box.castShadow = true;
      g.add(box);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.1, h + 0.04, d + 0.04), goldMat);
      rib.position.copy(box.position);
      rib.rotation.y = a;
      g.add(rib);
      if (i % 3 === 0) {
        const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.28, d * 0.72), new THREE.MeshStandardMaterial({color: giftColors[(i + 3) % giftColors.length], roughness: 0.55}));
        top.position.set(box.position.x, y + h / 2 + 0.14, box.position.z);
        top.rotation.y = a + 0.2;
        top.castShadow = true;
        g.add(top);
      }
    }
    points.tree.position.set(item.cx, 6.5, -item.cy);
    points.tree.userData.base = 22;
    anchors.push(new THREE.Vector3(item.cx, 8.5, -item.cy));
  }

  function addChalet(item) {
    const w = Math.min(4.1, Math.max(2.5, item.length));
    const d = Math.min(3.1, Math.max(1.9, item.depth));
    const g = place(item.cx, item.cy, item.angle);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 2.15, d), wood);
    body.position.y = 1.08;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    const roof = prism(w + 0.5, d + 0.4, 0.9, roofMat);
    roof.position.y = 2.16;
    g.add(roof);
    const cap = prism(w + 0.28, d + 0.18, 0.16, snowMat);
    cap.position.y = 3.02;
    fest(cap, festiveNodes);
    g.add(cap);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.2), glowWarm);
    door.position.set(0, 0.68, d / 2 + 0.02);
    g.add(door);
    const awn = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.05, 0.62), new THREE.MeshStandardMaterial({color: 0x8a1e2a, roughness: 0.7}));
    awn.position.set(0, 1.82, d / 2 + 0.22);
    awn.rotation.x = 0.3;
    g.add(awn);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 8, 16), pineMat);
    wreath.position.set(w * 0.28, 1.45, d / 2 + 0.04);
    g.add(wreath);
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.04), new THREE.MeshStandardMaterial({color: 0xc5364e}));
    bow.position.set(w * 0.28, 1.22, d / 2 + 0.06);
    fest(wreath, festiveNodes);
    fest(bow, festiveNodes);
    g.add(bow);
    g.updateMatrixWorld(true);
    for (const sx of [-w / 2, w / 2]) {
      const v = new THREE.Vector3(sx, 2.85, 0);
      g.localToWorld(v);
      anchors.push(v);
    }
  }

  function addTruck(item, i) {
    const L = Math.min(5.3, Math.max(4.2, item.length));
    const g = place(item.cx, item.cy, item.angle);
    const paint = new THREE.MeshStandardMaterial({color: i % 2 ? 0x7a2e38 : 0x234237, roughness: 0.55});
    const body = new THREE.Mesh(new THREE.BoxGeometry(L * 0.72, 1.85, 2.15), paint);
    body.position.set(0.45, 1.25, 0);
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.65, 2.02), new THREE.MeshStandardMaterial({color: 0xf3ead7, roughness: 0.6}));
    cab.position.set(-L / 2 + 0.85, 1.15, 0);
    cab.castShadow = true;
    g.add(cab);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.48), glowWarm);
    glass.position.set(-L / 2 + 0.85, 1.45, 1.02);
    g.add(glass);
    const hatch = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.62), glowWarm);
    hatch.position.set(0.55, 1.35, 1.1);
    g.add(hatch);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), rubber);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(sx * L * 0.28, 0.32, sz * 0.95);
      g.add(wheel);
    }
    g.updateMatrixWorld(true);
    const v = new THREE.Vector3(0, 2.3, 0);
    g.localToWorld(v);
    anchors.push(v);
  }

  function addCabin(item) {
    const g = place(item.cx, item.cy, item.angle);
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.6, 3.4), wood);
    body.position.y = 1.3;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    const roof = prism(5, 4, 1.25, roofMat);
    roof.position.y = 2.6;
    g.add(roof);
    const cap = prism(4.7, 3.7, 0.2, snowMat);
    cap.position.y = 3.75;
    fest(cap, festiveNodes);
    g.add(cap);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.8), glowWarm);
    door.position.set(0, 0.95, 1.72);
    g.add(door);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 8, 16), pineMat);
    wreath.position.set(0.72, 1.7, 1.74);
    g.add(wreath);
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.06), new THREE.MeshStandardMaterial({color: 0xc5364e}));
    bow.position.set(0.72, 1.42, 1.76);
    g.add(bow);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 0.4), stone);
    chimney.position.set(-1.3, 3.3, -0.4);
    g.add(chimney);
    for (const sx of [-1.5, 1.5]) {
      const cane = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.45, 8), caneMat);
      pole.position.y = 0.72;
      cane.add(pole);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 6, 8, Math.PI), caneMat);
      hook.position.set(0.2, 1.45, 0);
      hook.rotation.z = Math.PI;
      cane.add(hook);
      cane.position.set(sx, 0, 1.9);
      fest(cane, festiveNodes);
      g.add(cane);
    }
    addSnowman(g, 2.3, 1.5);
    addSleigh(g, -2.5, 1.7);
    g.updateMatrixWorld(true);
    points.cabin.position.copy(g.localToWorld(new THREE.Vector3(0, 1.6, 1.2)));
    points.cabin.userData.base = 8;
    for (const sx of [-2.2, 2.2]) {
      const v = new THREE.Vector3(sx, 3.4, 0);
      g.localToWorld(v);
      anchors.push(v);
    }
  }

  function addSnowman(parent, x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    [[0.46, 0.46], [0.34, 1.12], [0.24, 1.62]].forEach(([r, y]) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), snowMat);
      s.position.y = y;
      s.castShadow = true;
      g.add(s);
    });
    const hatMat = new THREE.MeshStandardMaterial({color: 0x1c1c1c, roughness: 0.6});
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.32, 10), hatMat);
    hat.position.y = 1.98;
    g.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 12), hatMat);
    brim.position.y = 1.82;
    g.add(brim);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 12), new THREE.MeshStandardMaterial({color: 0xc5364e}));
    scarf.position.y = 1.38;
    scarf.rotation.x = Math.PI / 2;
    g.add(scarf);
    fest(g, festiveNodes);
    parent.add(g);
  }

  function addSleigh(parent, x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.8), new THREE.MeshStandardMaterial({color: 0x7a1e2e, roughness: 0.6}));
    box.position.y = 0.55;
    box.castShadow = true;
    g.add(box);
    for (const sz of [-0.32, 0.32]) {
      const runner = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 6, 10, Math.PI), goldMat);
      runner.position.set(0, 0.28, sz);
      runner.rotation.y = Math.PI / 2;
      g.add(runner);
    }
    const gift = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.3), new THREE.MeshStandardMaterial({color: 0xe0b44e}));
    gift.position.set(0.2, 0.95, 0);
    g.add(gift);
    const deer = new THREE.Group();
    deer.position.set(1.15, 0, 0);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), woodDark);
    body.scale.set(1.5, 0.85, 0.7);
    body.position.y = 0.72;
    deer.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), woodDark);
    head.position.set(0.48, 0.95, 0);
    deer.add(head);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), noseMat);
    nose.position.set(0.62, 0.94, 0);
    deer.add(nose);
    for (const sx of [-0.2, 0.18]) for (const sz of [-0.12, 0.12]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.48, 6), woodDark);
      leg.position.set(sx, 0.24, sz);
      deer.add(leg);
    }
    for (const sz of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.28, 4), woodDark);
      ant.position.set(0.42, 1.18, sz * 0.08);
      ant.rotation.z = sz * -0.6;
      deer.add(ant);
    }
    g.add(deer);
    const deer2 = deer.clone();
    deer2.position.set(2.15, 0, 0.12);
    deer2.scale.setScalar(0.9);
    g.add(deer2);
    const bells = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 12), goldMat);
    bells.position.set(0.55, 0.95, 0);
    bells.rotation.y = Math.PI / 2;
    g.add(bells);
    fest(g, festiveNodes);
    parent.add(g);
  }

  function addStable(item) {
    const g = place(item.cx, item.cy, item.angle);
    for (const sx of [-1.4, 1.4]) for (const sz of [-0.8, 0.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), woodDark);
      post.position.set(sx, 1.1, sz);
      post.castShadow = true;
      g.add(post);
    }
    const roof = prism(3.4, 2.2, 0.7, roofMat);
    roof.position.y = 2.2;
    g.add(roof);
    const manger = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 0.45), wood);
    manger.position.set(0, 0.3, 0);
    g.add(manger);
    for (const sx of [-0.7, 0.15, 0.7]) {
      const fig = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.35, 3, 6), porcelain);
      fig.position.set(sx, 0.45, 0.35);
      g.add(fig);
    }
  }

  function addCoreto(b) {
    const pts = b.ring;
    const c = centroid(pts);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.15, 4.4, 0.48, 8), stone);
    plinth.position.set(c[0], 0.24, -c[1]);
    plinth.castShadow = plinth.receiveShadow = true;
    scene.add(plinth);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(3.3, 8), stageGlow);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(c[0], 0.5, -c[1]);
    scene.add(floor);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const dirx = c[0] - p[0], diry = c[1] - p[1];
      const l = Math.hypot(dirx, diry) || 1;
      const x = p[0] + dirx / l * 0.25, y = p[1] + diry / l * 0.25;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.9, 10), stone);
      col.position.set(x, 1.9, -y);
      col.castShadow = true;
      scene.add(col);
      anchors.push(new THREE.Vector3(x, 3.55, -y));
      const q = pts[(i + 1) % pts.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, len * 0.82), 0.08, 0.06), stone);
      rail.position.set((p[0] + q[0]) / 2, 1.15, -((p[1] + q[1]) / 2));
      rail.rotation.y = Math.atan2(q[1] - p[1], q[0] - p[0]);
      scene.add(rail);
    }
    addRoof(pts, 3.45, false);
    const garland = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.05, 6, 24), goldMat);
    garland.rotation.x = Math.PI / 2;
    garland.position.set(c[0], 3.35, -c[1]);
    fest(garland, festiveNodes);
    scene.add(garland);
    points.coreto.position.set(c[0], 2.2, -c[1]);
    points.coreto.userData.base = 9;
  }

  function addLamp(x, y) {
    const g = place(x, y, 0);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.5, 8), metal);
    pole.position.y = 1.75;
    pole.castShadow = true;
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.06), metal);
    arm.position.set(0.2, 3.45, 0);
    g.add(arm);
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.32), lampMat);
    lantern.position.set(0.42, 3.2, 0);
    g.add(lantern);
    anchors.push(new THREE.Vector3(x + 0.3, 3.45, -y));
  }

  function addBench(x, y, angle) {
    const g = place(x, y, angle);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.42), wood);
    seat.position.y = 0.46;
    seat.castShadow = true;
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.06), wood);
    back.position.set(0, 0.74, -0.18);
    g.add(back);
    for (const sx of [-0.6, 0.6]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.36), metal);
      leg.position.set(sx, 0.23, 0);
      g.add(leg);
    }
  }

  function addArch(item) {
    const g = place(item.cx, item.cy, item.angle);
    const w = Math.max(6.5, item.length);
    for (const sx of [-w / 2, w / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.4, 0.28), woodDark);
      post.position.set(sx, 2.2, 0);
      post.castShadow = true;
      g.add(post);
    }
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-w / 2, 4.2, 0),
      new THREE.Vector3(0, 5.6, 0),
      new THREE.Vector3(w / 2, 4.2, 0)
    );
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.12, 8, false), goldMat);
    tube.castShadow = true;
    g.add(tube);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, 1.25), new THREE.MeshStandardMaterial({color: 0xf7f1e4, roughness: 0.8}));
    board.position.y = 4.35;
    g.add(board);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.88, 1.05), signMat);
    sign.position.set(0, 4.35, 0.04);
    g.add(sign);
    g.updateMatrixWorld(true);
    for (const sx of [-w / 2, w / 2]) {
      const v = new THREE.Vector3(sx, 4.3, 0);
      g.localToWorld(v);
      anchors.push(v);
    }
  }

  function addTunnel(item) {
    const g = place(item.cx, item.cy, item.angle);
    const len = Math.max(item.length, item.depth, 8);
    for (let i = 0; i < 6; i++) {
      const z = -len / 2 + (i + 0.5) / 6 * len;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-1.2, 0.2, z),
        new THREE.Vector3(0, 2.75, z),
        new THREE.Vector3(1.2, 0.2, z)
      );
      const arch = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.045, 6, false), goldMat);
      fest(arch, festiveNodes);
      g.add(arch);
    }
    g.updateMatrixWorld(true);
    const top = new THREE.Vector3(0, 2.7, 0);
    g.localToWorld(top);
    anchors.push(top);
  }

  function addTent(item) {
    const r = Math.max(item.length, item.depth) / 2;
    const g = place(item.cx, item.cy, 0);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.1, 6), wood);
      pole.position.set(Math.cos(a) * r * 0.82, 1.55, Math.sin(a) * r * 0.82);
      pole.castShadow = true;
      g.add(pole);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r, 1.7, 8), new THREE.MeshStandardMaterial({color: 0xf6f1e6, roughness: 0.86}));
    roof.position.y = 3.5;
    roof.castShadow = true;
    g.add(roof);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, 0.18, 8), snowMat);
    cap.position.y = 4.25;
    fest(cap, festiveNodes);
    g.add(cap);
  }

  function addCarousel(item) {
    const g = place(item.cx, item.cy, 0);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.28, 16), wood);
    deck.position.y = 0.2;
    deck.receiveShadow = true;
    g.add(deck);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.4, 8), goldMat);
    pole.position.y = 1.8;
    g.add(pole);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 1.3, 12), roofMat);
    roof.position.y = 3.6;
    roof.castShadow = true;
    g.add(roof);
  }

  function addGlobe(item) {
    const g = place(item.cx, item.cy, 0);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.4, 12), stone);
    base.position.y = 0.2;
    g.add(base);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 14), new THREE.MeshStandardMaterial({color: 0xf7fbff, transparent: true, opacity: 0.45, roughness: 0.1}));
    sphere.position.y = 1.45;
    g.add(sphere);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.8, 7), pineMat);
    inner.position.y = 1.35;
    g.add(inner);
  }

  function addSwing(item) {
    const g = place(item.cx, item.cy, item.angle);
    for (const sx of [-0.8, 0.8]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), woodDark);
      frame.position.set(sx, 1.1, 0);
      g.add(frame);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.08), woodDark);
    bar.position.y = 2.15;
    g.add(bar);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.28), wood);
    seat.position.y = 0.55;
    g.add(seat);
  }

  function addTable(item) {
    const g = place(item.cx, item.cy, item.angle);
    const top = new THREE.Mesh(new THREE.BoxGeometry(item.length, 0.06, item.depth), wood);
    top.position.y = 0.74;
    top.castShadow = true;
    g.add(top);
  }

  function addChairs(item) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of item.ring) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    const seat = new THREE.BoxGeometry(0.4, 0.07, 0.4);
    const mat = wood;
    for (let x = minX + 0.4; x < maxX; x += 0.75) {
      for (let y = minY + 0.4; y < maxY; y += 0.75) {
        if (!pointInRing(x, y, item.ring)) continue;
        const m = new THREE.Mesh(seat, mat);
        m.position.set(x, 0.42, -y);
        m.castShadow = true;
        scene.add(m);
      }
    }
  }

  function shopSign(text) {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 280;
    const g = c.getContext('2d');
    g.fillStyle = '#fff8ee';
    g.fillRect(0, 0, 1024, 280);
    g.strokeStyle = '#8a1e2a';
    g.lineWidth = 18;
    g.strokeRect(16, 16, 992, 248);
    g.font = '700 108px Palatino, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#7a1f32';
    g.fillText(text, 512, 148);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  function addLoja(x, y) {
    const g = place(x, y, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.25, 2.5), wood);
    body.position.y = 1.12;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    const roof = prism(3.8, 2.95, 0.85, roofMat);
    roof.position.y = 2.25;
    g.add(roof);
    const cap = prism(3.55, 2.7, 0.16, snowMat);
    cap.position.y = 3.05;
    fest(cap, festiveNodes);
    g.add(cap);
    const awn = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 1.15), new THREE.MeshStandardMaterial({color: 0x8a1e2a, roughness: 0.62}));
    awn.position.set(0, 2.05, 1.55);
    awn.rotation.x = 0.42;
    g.add(awn);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15), new THREE.MeshBasicMaterial({map: shopSign('Loja de Faturas'), side: THREE.DoubleSide}));
    board.position.set(0, 2.85, 1.32);
    g.add(board);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.85), glowWarm);
    win.position.set(-0.55, 1.15, 1.27);
    g.add(win);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.25), new THREE.MeshStandardMaterial({color: 0x6b3a22, roughness: 0.7}));
    door.position.set(0.7, 0.7, 1.27);
    g.add(door);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 8, 14), pineMat);
    wreath.position.set(0.7, 1.15, 1.3);
    fest(wreath, festiveNodes);
    g.add(wreath);
    const lamp = new THREE.PointLight(0xffc48a, 4, 10, 2);
    lamp.position.set(0, 2.2, 1.6);
    fest(lamp, festiveNodes);
    g.add(lamp);
    g.updateMatrixWorld(true);
    anchors.push(g.localToWorld(new THREE.Vector3(-1.6, 2.9, 0)));
    anchors.push(g.localToWorld(new THREE.Vector3(1.6, 2.9, 0)));
  }

  function addStation(item) {
    const g = place(item.cx, item.cy, item.angle);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(Math.max(4.2, item.length), 0.28, Math.max(2.2, item.depth)), wood);
    deck.position.y = 0.16;
    deck.castShadow = deck.receiveShadow = true;
    g.add(deck);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.7, 0.12), woodDark);
    post.position.set(0, 1.05, 0);
    g.add(post);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.55), new THREE.MeshBasicMaterial({map: shopSign('Comboio')}));
    board.position.set(0, 1.85, 0.08);
    g.add(board);
  }

  let trainRig = null;
  function trackPoints() {
    const wps = [[-15, -13], [17, -13], [17, -4.2], [38, -4.2], [38, 19], [2, 19], [4.6, 16], [4.9, 3.4], [-15, 3.2]];
    const pts = [];
    for (let i = 0; i < wps.length; i++) {
      const a = wps[i], b = wps[(i + 1) % wps.length];
      const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.45));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return pts;
  }

  function addTrain() {
    const pts = trackPoints();
    let length = 0;
    const acc = [0];
    for (let i = 1; i < pts.length; i++) {
      length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      acc.push(length);
    }
    length += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
    const bed = [];
    pushRibbon(bed, pts.concat([pts[0]]), 0.72);
    if (bed.length >= 9) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(bed, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({color: 0x6b4a32, roughness: 0.86}));
      mesh.position.y = 0.05;
      fest(mesh, festiveNodes);
      scene.add(mesh);
    }
    const root = new THREE.Group();
    fest(root, festiveNodes);
    scene.add(root);
    function carriage(lengthM, color, windows) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(lengthM, 1.15, 1.28), new THREE.MeshStandardMaterial({color, roughness: 0.48}));
      body.position.y = 0.95;
      body.castShadow = true;
      g.add(body);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(lengthM + 0.04, 0.08, 1.34), goldMat);
      trim.position.y = 1.48;
      g.add(trim);
      for (const sx of [-lengthM * 0.28, lengthM * 0.28]) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.36), glowWarm);
        win.position.set(sx, 1.05, 0.66);
        g.add(win);
        const win2 = win.clone();
        win2.position.z = -0.66;
        win2.rotation.y = Math.PI;
        g.add(win2);
      }
      if (windows) {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(lengthM * 0.92, 0.12, 1.05), new THREE.MeshStandardMaterial({color: 0xf4efe4, roughness: 0.6}));
        roof.position.y = 1.58;
        g.add(roof);
      }
      for (const sx of [-lengthM * 0.32, lengthM * 0.32]) for (const sz of [-0.55, 0.55]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10), rubber);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(sx, 0.22, sz);
        wheel.userData.wheel = true;
        g.add(wheel);
      }
      return g;
    }
    const loco = new THREE.Group();
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 2.15, 12), new THREE.MeshStandardMaterial({color: 0xd0263a, emissive: 0x8a1020, emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.12}));
    boiler.rotation.z = Math.PI / 2;
    boiler.position.set(0.15, 0.95, 0);
    boiler.castShadow = true;
    loco.add(boiler);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 1.28), new THREE.MeshStandardMaterial({color: 0x1f6b45, roughness: 0.5}));
    cab.position.set(-0.85, 1.15, 0);
    cab.castShadow = true;
    loco.add(cab);
    const cabWin = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.36), glowWarm);
    cabWin.position.set(-0.85, 1.28, 0.65);
    loco.add(cabWin);
    const goldBand = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.12, 12), goldMat);
    goldBand.rotation.z = Math.PI / 2;
    goldBand.position.set(0.55, 0.95, 0);
    loco.add(goldBand);
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.55, 8), metal);
    stack.position.set(0.72, 1.55, 0);
    loco.add(stack);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.7), goldMat);
    nose.position.set(1.25, 0.72, 0);
    loco.add(nose);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lampMat);
    lamp.position.set(1.42, 1.05, 0);
    loco.add(lamp);
    const head = new THREE.PointLight(0xffe0a8, 8, 14, 2);
    head.position.set(1.7, 1.05, 0);
    loco.add(head);
    for (const sx of [-0.55, 0.45]) for (const sz of [-0.55, 0.55]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), rubber);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.24, sz);
      wheel.userData.wheel = true;
      loco.add(wheel);
    }
    const smoke = new THREE.Group();
    const puffs = [];
    for (let i = 0; i < 7; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({color: 0xfffdf8, transparent: true, opacity: 0.45, depthWrite: false}));
      smoke.add(puff);
      puffs.push(puff);
    }
    smoke.position.set(0.72, 1.85, 0);
    loco.add(smoke);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), goldMat);
    flag.position.set(-0.85, 2.15, 0);
    loco.add(flag);
    const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.04), new THREE.MeshStandardMaterial({color: 0xc5364e, emissive: 0x8a1e2a, emissiveIntensity: 0.4}));
    pennant.position.set(-0.55, 2.4, 0);
    loco.add(pennant);
    loco.scale.setScalar(1.55);
    root.add(loco);
    const cars = [carriage(2.05, 0xfff6ea, true), carriage(2.05, 0x1f6b45, true), carriage(1.9, 0xc5364e, true)];
    cars.forEach(c => { c.scale.setScalar(1.55); root.add(c); });
    trainRig = {pts, acc, length, loco, cars, puffs, dist: 100, spin: 0};
  }

  function pointAlong(dist) {
    const pts = trainRig.pts;
    const acc = trainRig.acc;
    const total = trainRig.length;
    let d = ((dist % total) + total) % total;
    let i = 0;
    if (d >= acc[acc.length - 1]) {
      const a = pts[pts.length - 1], b = pts[0];
      const seg = total - acc[acc.length - 1] || 1;
      const t = (d - acc[acc.length - 1]) / seg;
      return {x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, tx: b[0] - a[0], ty: b[1] - a[1]};
    }
    while (i < acc.length - 1 && acc[i + 1] < d) i++;
    const a = pts[i], b = pts[i + 1];
    const seg = (acc[i + 1] - acc[i]) || 1;
    const t = (d - acc[i]) / seg;
    return {x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, tx: b[0] - a[0], ty: b[1] - a[1]};
  }

  function poseTrain(node, dist, yawFix) {
    const p = pointAlong(dist);
    node.position.set(p.x, 0, -p.y);
    node.rotation.y = Math.atan2(p.ty, p.tx) + (yawFix || 0);
  }

  function clearRays() {
    for (const c of [...rayGroup.children]) {
      c.geometry?.dispose();
      c.material?.dispose();
      rayGroup.remove(c);
    }
  }

  function setRays(list) {
    clearRays();
    for (const s of list || []) {
      const r = Math.max(1.2, Number(s.r) || 12);
      const color = s.warm ? 0xe8a04a : 0x2ec4cf;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.8, r - 1.4), r, 80),
        new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false})
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(s.x, 0.4, -s.y);
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(r, 48),
        new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false})
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(s.x, 0.28, -s.y);
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 2.4, 48, 1, true),
        new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false})
      );
      wall.position.set(s.x, 1.4, -s.y);
      rayGroup.add(disc, ring, wall);
    }
  }

  function buildStreets(streets) {
    const buckets = {road: [], path: []};
    for (const s of streets) {
      const kind = s.highway === 'footway' || s.highway === 'steps' ? 'path' : 'road';
      const w = WIDTH[s.highway] || 2;
      for (const part of clipLine(s.line, BOX)) pushRibbon(buckets[kind], part, w);
    }
    for (const [key, pos] of Object.entries(buckets)) {
      if (pos.length < 9) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, key === 'road' ? asphalt : pathMat);
      mesh.receiveShadow = true;
      mesh.position.y = key === 'road' ? 0.045 : 0.055;
      scene.add(mesh);
    }
  }

  function ribbonMaterial(hex) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: {value: 0},
        uColor: {value: new THREE.Color(hex)}
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uColor;
        void main(){
          float along = fract(vUv.x * 2.2 - uTime * 0.16);
          float head = smoothstep(0.0, 0.05, along) * smoothstep(0.38, 0.08, along);
          float alpha = 0.28 + head * 0.55;
          vec3 col = mix(uColor, vec3(1.0), head * 0.35);
          gl_FragColor = vec4(col, alpha);
        }`
    });
    flowMats.push(mat);
    return mat;
  }

  function buildRibbons() {
    const links = [['Z01', 'Z02'], ['Z02', 'Z07'], ['Z01', 'Z07'], ['Z07', 'Z03'], ['Z03', 'Z06'], ['Z07', 'Z04'], ['Z04', 'Z06'], ['Z06', 'Z05'], ['Z04', 'Z05'], ['Z03', 'Z05']];
    const byId = Object.fromEntries(zones.map(z => [z.id, z]));
    links.forEach((pair, i) => {
      const a = byId[pair[0]], b = byId[pair[1]];
      if (!a || !b) return;
      const start = new THREE.Vector3(a.x, 3.2, -a.y);
      const end = new THREE.Vector3(b.x, 3.2, -b.y);
      const mid = start.clone().lerp(end, 0.5);
      const span = start.distanceTo(end);
      mid.y += 7 + Math.min(12, span * 0.16);
      const side = (i % 2 ? 1 : -1) * Math.min(10, span * 0.12);
      mid.x += side * 0.65;
      mid.z += side * 0.35;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const mat = ribbonMaterial(i % 2 ? 0xf0a84a : 0x2ad4e0);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.38, 8, false), mat);
      fest(mesh, festiveNodes);
      scene.add(mesh);
    });
  }

  function buildGarlands() {
    const pairs = [];
    const used = new Set();
    for (let i = 0; i < anchors.length; i++) {
      const near = anchors.map((p, j) => ({j, d: i === j ? 1e9 : anchors[i].distanceTo(p)})).sort((a, b) => a.d - b.d);
      let n = 0;
      for (const {j, d} of near) {
        if (d < 5 || d > 28) continue;
        const key = (i < j ? i : j) + '-' + (i < j ? j : i);
        if (used.has(key)) { n++; continue; }
        if (n >= 2) break;
        used.add(key);
        pairs.push([anchors[i], anchors[j]]);
        n++;
      }
    }
    const bulbs = [];
    for (const [a, b] of pairs) {
      const curve = new THREE.QuadraticBezierCurve3(
        a,
        a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -Math.min(2.4, a.distanceTo(b) * 0.08), 0)),
        b
      );
      const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.02, 4, false), new THREE.MeshStandardMaterial({color: 0x3a2e28, roughness: 0.7}));
      fest(wire, festiveNodes);
      scene.add(wire);
      const steps = Math.max(4, Math.round(a.distanceTo(b) / 0.7));
      for (let i = 0; i <= steps; i++) bulbs.push(curve.getPoint(i / steps));
    }
    for (const p of extraBulbs) bulbs.push(p);
    if (!bulbs.length) return;
    bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 7, 6), new THREE.MeshBasicMaterial({color: 0xffffff}), bulbs.length);
    bulbPhases = new Float32Array(bulbs.length);
    const dummy = new THREE.Object3D();
    const col = new Float32Array(bulbs.length * 3);
    bulbs.forEach((p, i) => {
      dummy.position.copy(p);
      dummy.scale.setScalar(0.8 + (i % 3) * 0.15);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);
      const warm = i % 5 === 0 ? 0.75 : 1;
      col[i * 3] = warm; col[i * 3 + 1] = 0.78 * warm; col[i * 3 + 2] = 0.45 * warm;
      bulbPhases[i] = i * 0.55;
    });
    bulbMesh.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
    bulbMesh.userData.twinkle = true;
    bulbMesh.userData.phases = bulbPhases;
    fest(bulbMesh, festiveNodes);
    scene.add(bulbMesh);
  }

  function buildSnow() {
    const N = 720;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -80 + Math.random() * 190;
      pos[i * 3 + 1] = Math.random() * 28;
      pos[i * 3 + 2] = -110 + Math.random() * 190;
      vel[i] = 0.35 + Math.random() * 0.7;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    snow = new THREE.Points(g, new THREE.PointsMaterial({
      map: flakeTexture(), color: 0xfffdf8, size: 0.5, transparent: true, opacity: 0.5, depthWrite: false, sizeAttenuation: true
    }));
    snow.userData.vel = vel;
    fest(snow, festiveNodes);
    scene.add(snow);
  }

  function makeFigure() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.58, 4, 8), coats[0]);
    body.position.y = 0.78;
    body.castShadow = true;
    body.userData.role = 'coat';
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), porcelain);
    head.position.y = 1.38;
    head.castShadow = true;
    g.add(head);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 8), new THREE.MeshStandardMaterial({color: 0xf7f3ea, roughness: 0.6}));
    hat.position.y = 1.58;
    g.add(hat);
    return g;
  }
  const figureProto = makeFigure();

  function setCounts(counts) {
    while (figures.children.length) figures.remove(figures.children[0]);
    zones.forEach((z, zi) => {
      const n = Math.max(0, Math.round(Number(counts[z.id]) || 0));
      const show = Math.min(n, 12);
      for (let i = 0; i < show; i++) {
        const ang = (i / Math.max(1, show)) * Math.PI * 2 + zi;
        const rad = 2.8 + (i % 4) * 0.65;
        const x = z.x + Math.cos(ang) * rad;
        const y = z.y + Math.sin(ang) * rad;
        const fig = figureProto.clone(true);
        const coat = fig.children[0];
        coat.material = coats[(i + zi) % coats.length];
        fig.position.set(x, 0, -y);
        fig.rotation.y = -ang + Math.PI;
        fig.scale.setScalar(1.25 + Math.min(n, 30) / 200);
        figures.add(fig);
      }
    });
  }

  function setSelected(id) {
    const z = zones.find(z => z.id === id);
    if (!z) {
      selectRing.visible = false;
      desired.copy(homeTarget);
      desiredRadius = 78;
      return;
    }
    selectRing.visible = true;
    selectRing.position.set(z.x, 0.2, -z.y);
    const reach = z.ring.reduce((m, p) => Math.max(m, Math.hypot(p[0] - z.x, p[1] - z.y)), 6);
    selectRing.scale.setScalar(Math.min(reach, 14));
    desired.set(z.x, 3.5, -z.y);
    desiredRadius = 72;
  }

  function setData(data) {
    const buildings = buildingsFrom(data.enu);
    zones = zonesFrom(data.divisoes);
    const park = parkFrom(data.enu);
    const installs = installsFrom(data.geo);

    const ground = new THREE.Mesh(new THREE.CircleGeometry(280, 40), terrainMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    if (park?.ring?.length > 2) {
      const pg = new THREE.ShapeGeometry(shapeFrom(park.ring));
      pg.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(pg, grassMat);
      mesh.position.y = 0.02;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }

    const hullPts = zones.flatMap(z => z.ring);
    if (hullPts.length > 3) {
      const hull = expand(convexHull(hullPts), 7);
      const sg = new THREE.ShapeGeometry(shapeFrom(hull));
      sg.rotateX(-Math.PI / 2);
      const plaza = new THREE.Mesh(sg, plazaMat);
      plaza.position.y = 0.03;
      plaza.receiveShadow = true;
      scene.add(plaza);
    }
    buildStreets(streetsFrom(data.enu));

    const windowSpots = [];
    buildings.forEach(b => {
      if (b.tipo === 'coreto') { addCoreto(b); return; }
      const area = Math.abs(signedArea(b.ring));
      if (area < 4 || b.ring.length < 3) return;
      const chapel = b.tipo === 'place_of_worship' || /Capela/.test(b.nome || '');
      let h = b.nome ? b.altura : 4.5 + Math.min(3.8, Math.sqrt(area) * 0.18);
      if (chapel) h = Math.max(h, 8.5);
      try {
        const geom = new THREE.ExtrudeGeometry(shapeFrom(b.ring), {depth: h, bevelEnabled: false});
        geom.rotateX(-Math.PI / 2);
        geom.computeVertexNormals();
        const mesh = new THREE.Mesh(geom, chapel ? stone : plaster);
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
        const cg = new THREE.ExtrudeGeometry(shapeFrom(expand(b.ring, 0.14)), {depth: 0.2, bevelEnabled: false});
        cg.rotateX(-Math.PI / 2);
        cg.translate(0, h - 0.12, 0);
        const corn = new THREE.Mesh(cg, corniceMat);
        corn.castShadow = true;
        scene.add(corn);
        addRoof(b.ring, h, chapel);
        windowSpots.push(...addWindows(b.ring, h));
      } catch { /* skip a broken footprint */ }
    });
    if (windowSpots.length) {
      const win = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 1.05, 0.06), glowWarm, windowSpots.length);
      const dummy = new THREE.Object3D();
      windowSpots.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.updateMatrix();
        win.setMatrixAt(i, dummy.matrix);
      });
      scene.add(win);
    }

    let trucks = 0;
    for (const item of installs) {
      if (item.id === 'est-wc' || item.id === 'est-coreto' || item.id === 'palco-fonte-sonora') continue;
      if (insideAny(item.cx, item.cy, buildings) && item.id !== 'est-coreto') continue;
      const id = item.id;
      if (id.startsWith('sem-barraca')) addChalet(item);
      else if (id.startsWith('sem-rulote')) addTruck(item, trucks++);
      else if (id.startsWith('sem-mesa')) addTable(item);
      else if (id === 'est-arvore-natal') addTree(item);
      else if (id === 'est-casa-pai-natal') addCabin(item);
      else if (id === 'sem-presepio') addStable(item);
      else if (id === 'est-bosque') {
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * Math.PI * 2;
          const rad = 2.2 + (i % 3) * 1.3;
          const x = item.cx + Math.cos(a) * rad;
          const y = item.cy + Math.sin(a) * rad * 0.7;
          if (!insideAny(x, y, buildings)) addPine(x, y, 0.9 + (i % 3) * 0.18);
        }
      } else if (id === 'est-palco') {
        const g = place(item.cx, item.cy, item.angle);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(Math.max(4, item.length), 0.85, Math.max(3, item.depth)), woodDark);
        deck.position.y = 0.42;
        deck.castShadow = deck.receiveShadow = true;
        g.add(deck);
      } else if (id === 'est-tenda') addTent(item);
      else if (id === 'est-portico') addArch(item);
      else if (id === 'est-tunel-luzes') addTunnel(item);
      else if (id === 'est-carrossel') addCarousel(item);
      else if (id === 'est-globo-neve') addGlobe(item);
      else if (id === 'est-comboio-estacao') addStation(item);
      else if (id === 'sem-baloico') addSwing(item);
      else if (id === 'est-plateia-60') addChairs(item);
    }

    const lampSpots = [[-30, -18], [-6, -20], [16, -14], [32, -2], [4, 12], [-18, 4], [26, 24], [48, 18], [66, 36], [46, 48], [28, 62], [-38, -40], [-14, -48], [18, 44], [-46, -8], [8, -36]];
    for (const [x, y] of lampSpots) if (!insideAny(x, y, buildings)) addLamp(x, y);
    const benchSpots = [[2, -16, 0.3], [18, -10, -0.2], [-16, -30, 0.8], [40, 14, 1.1], [58, 58, -0.6], [22, 40, 0.5]];
    for (const [x, y, a] of benchSpots) if (!insideAny(x, y, buildings)) addBench(x, y, a);
    if (!insideAny(18, -14, buildings)) addArch({cx: 18, cy: -14, angle: -0.65, length: 12, depth: 0.8, id: 'viva'});

    if (!insideAny(3.2, 12, buildings)) addLoja(3.2, 12);
    else addLoja(11, -7);
    addTrain();

    const market = installs.find(i => i.id === 'sem-barraca-01');
    if (market) {
      points.market.position.set(market.cx, 3, -market.cy);
      points.market.userData.base = 10;
    }

    for (const z of zones) {
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 8, 10), new THREE.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false}));
      hit.position.set(z.x, 4, -z.y);
      hit.userData.zone = z.id;
      scene.add(hit);
      zoneMeshes.push(hit);
    }

    buildRibbons();
    buildGarlands();
    buildSnow();
    setMode('plus');
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(cx, cy) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(zoneMeshes, false);
    return hits[0]?.object.userData.zone || null;
  }

  function project(id) {
    const z = zones.find(z => z.id === id);
    if (!z) return null;
    const v = new THREE.Vector3(z.x, 8.2, -z.y).project(camera);
    const stage = canvas.parentElement.getBoundingClientRect();
    return {x: (v.x * 0.5 + 0.5) * stage.width, y: (-v.y * 0.5 + 0.5) * stage.height, behind: v.z > 1};
  }

  let pointer = null;
  canvas.addEventListener('pointerdown', ev => { pointer = {x: ev.clientX, y: ev.clientY, moved: false}; canvas.setPointerCapture(ev.pointerId); });
  canvas.addEventListener('pointermove', ev => {
    if (!pointer) return;
    const dx = ev.clientX - pointer.x, dy = ev.clientY - pointer.y;
    if (Math.hypot(dx, dy) > 3) pointer.moved = true;
    if (!pointer.moved) return;
    theta -= dx * 0.005;
    phi = Math.min(1.32, Math.max(0.62, phi + dy * 0.003));
    pointer.x = ev.clientX; pointer.y = ev.clientY;
  });
  canvas.addEventListener('pointerup', ev => {
    const was = pointer;
    pointer = null;
    if (was && !was.moved && onPick) onPick(pick(ev.clientX, ev.clientY));
  });
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    desiredRadius = Math.min(210, Math.max(42, desiredRadius * (ev.deltaY > 0 ? 1.06 : 0.94)));
  }, {passive: false});
  let onPick = null;

  const clock = new THREE.Clock();
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    target.lerp(desired, 0.08);
    radius += (desiredRadius - radius) * 0.08;
    applyCamera();
    if (mode === 'plus') {
      for (const m of flowMats) m.uniforms.uTime.value = t;
    }
    if (mode === 'plus' && snow) {
      const pos = snow.geometry.attributes.position;
      const vel = snow.userData.vel;
      for (let i = 0; i < vel.length; i++) {
        let y = pos.getY(i) - vel[i] * dt;
        let x = pos.getX(i) + Math.sin(t + i) * 0.01;
        if (y < 0) { y = 18 + Math.random() * 10; x = -80 + Math.random() * 190; }
        pos.setXYZ(i, x, y, pos.getZ(i));
      }
      pos.needsUpdate = true;
    }
    scene.traverse(obj => {
      if (!obj.userData.twinkle || !obj.visible || !obj.instanceColor) return;
      const arr = obj.instanceColor.array;
      const phases = obj.userData.phases;
      for (let i = 0; i < phases.length; i++) {
        const w = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.4 + phases[i]));
        arr[i * 3] = w;
        arr[i * 3 + 1] = 0.78 * w;
        arr[i * 3 + 2] = 0.42 * w;
      }
      obj.instanceColor.needsUpdate = true;
    });
    if (star && mode === 'plus') star.rotation.y = t * 0.35;
    if (trainRig && mode === 'plus') {
      trainRig.dist += dt * 3.6;
      trainRig.spin += dt * 7;
      poseTrain(trainRig.loco, trainRig.dist, 0);
      const gaps = [4.6, 8.8, 12.8];
      trainRig.cars.forEach((car, i) => poseTrain(car, trainRig.dist - gaps[i], 0));
      trainRig.puffs.forEach((puff, i) => {
        const u = ((t * 0.35 + i / trainRig.puffs.length) % 1);
        puff.position.set((i % 2 ? -1 : 1) * u * 0.18, u * 1.35, (i % 3 - 1) * u * 0.12);
        puff.scale.setScalar(0.45 + u * 1.3);
        puff.material.opacity = 0.42 * (1 - u);
      });
      trainRig.loco.traverse(o => { if (o.userData.wheel) o.rotation.x = trainRig.spin; });
      trainRig.cars.forEach(car => car.traverse(o => { if (o.userData.wheel) o.rotation.x = trainRig.spin; }));
    }
    figures.children.forEach((f, i) => { f.position.y = Math.sin(t * 1.5 + i) * 0.025; });
    if (!canvas.hidden) renderer.render(scene, camera);
  }
  setMode('plus');
  resize();
  applyCamera();
  requestAnimationFrame(frame);

  return {
    setData, setCounts, setMode, setSelected, setRays, resize, project, pick,
    onPick(fn) { onPick = fn; },
    get mode() { return mode; }
  };
}
