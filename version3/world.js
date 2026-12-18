/** Largo de São João — seven counting posts, in metres. +x east, +y north, origin near the stage. */
export const POSTS = [
  {id:'Z01', n:'01', x:-43.93, y:-27.47, cap:360, sensor:'PAL26-01'},
  {id:'Z02', n:'02', x:-25.27, y:-43.21, cap:389, sensor:'PAL26-02'},
  {id:'Z03', n:'03', x:-5.26, y:14.78, cap:326, sensor:'PAL26-03'},
  {id:'Z04', n:'04', x:47.18, y:30.73, cap:391, sensor:'PAL26-04'},
  {id:'Z05', n:'05', x:62.74, y:67.31, cap:1037, sensor:'PAL26-05'},
  {id:'Z06', n:'06', x:36.78, y:47.22, cap:228, sensor:'PAL26-06'},
  {id:'Z07', n:'07', x:4.51, y:-0.98, cap:462, sensor:'PAL26-07'}
];

export const FOUNTAIN = {x:-1.5, y:22};
export const BOUNDS = {x0:-66, y0:-64, x1:96, y1:92};

export const ZONES = [
  {id:'Z01', poly:[[-58.3,-26.4],[-29.7,-1.7],[-23.4,-7.4],[-18.6,-16.3],[-42.4,-44.6]]},
  {id:'Z02', poly:[[-5.3,-25.7],[-6.6,-27.6],[-6.0,-32.5],[-3.7,-36.3],[-29.8,-58.9],[-42.4,-44.6],[-18.6,-16.3]]},
  {id:'Z03', poly:[[-29.7,-1.7],[-19.2,7.3],[-12.2,14.9],[-8.2,18.1],[-6.4,17.6],[2.6,25.4],[4.4,27.5],[13.5,33.9],[20.2,25.2],[21.6,20.5],[-23.4,-7.4]]},
  {id:'Z04', poly:[[56.7,48.3],[72.1,41.7],[31.7,7.0],[21.6,20.5],[20.2,25.2]]},
  {id:'Z05', poly:[[24.6,72.3],[71.6,112.9],[88.9,92.7],[83.3,79.5],[81.5,65.4],[80.2,53.6],[74.5,43.9],[72.1,41.7],[56.7,48.3],[46.7,61.2],[51.4,65.1],[32.2,70.8]]},
  {id:'Z06', poly:[[13.5,33.9],[22.6,40.3],[46.7,61.2],[56.7,48.3],[20.2,25.2]]},
  {id:'Z07', poly:[[31.7,7.0],[-4.0,-23.9],[-5.3,-25.7],[-18.6,-16.3],[-23.4,-7.4],[21.6,20.5]]}
];

const post = id => POSTS.find(p => p.id === id);
const clearOfPosts = (x, y, r = 4.2) => POSTS.every(p => Math.hypot(p.x - x, p.y - y) >= r);

function stall(x, y) {
  return clearOfPosts(x, y, 4.4) ? {kind:'stall', x, y, w:3.6, d:2.6, h:2.15} : null;
}
function pine(x, y, s = 1) {
  return clearOfPosts(x, y, 3.6) ? {kind:'pine', x, y, s} : null;
}

const stalls = [];
[[-56,-18],[-50.6,-18],[-56,-23.2],[-50.6,-23.2],[-56,-28.6],[-50.6,-28.6],[-45,-33],[-56,-34],
 [-38,-38],[-32.4,-38],[-38,-43.6],[-32.4,-43.6],[-38,-49.2],[-32.4,-49.2],[-27,-54],[-21,-50]
].forEach(([x, y]) => { const s = stall(x, y); if (s) stalls.push(s); });

const trucks = [[38,22],[58,24],[62,36],[40,40],[54,42]].filter(([x, y]) => clearOfPosts(x, y, 5)).map(([x, y], i) => ({kind:'truck', x, y, w:4.2, d:2.4, h:2.3, tint:i % 2}));

const pines = [];
for (let i = 0; i < 14; i++) {
  const a = i / 14 * Math.PI * 2, rad = 7 + (i % 3) * 1.6;
  const p = post('Z06');
  const t = pine(p.x + Math.cos(a) * rad, p.y + Math.sin(a) * rad * 0.82, 0.85 + (i % 3) * 0.12);
  if (t) pines.push(t);
}
for (let i = 0; i < 10; i++) {
  const a = i / 10 * Math.PI * 2;
  const p = post('Z05');
  const t = pine(p.x + Math.cos(a) * 11.5, p.y + Math.sin(a) * 9.2, 0.7 + (i % 2) * 0.15);
  if (t) pines.push(t);
}
[[-62,-8],[-64,-16],[-60,2],[-48,4],[-20,-60],[-8,-60],[8,-58],[24,-56],[70,78],[78,70],[86,60],[18,86],[8,84],[-20,78],[-40,72],[48,8],[28,8]].forEach(([x, y], i) => {
  const t = pine(x, y, 0.75 + (i % 4) * 0.1);
  if (t) pines.push(t);
});

export const STRUCTURES = [
  {kind:'church', x:-8, y:58, w:26, d:14, h:11},
  {kind:'block', x:24, y:80, w:22, d:12, h:8},
  {kind:'block', x:-36, y:74, w:18, d:11, h:7},
  {kind:'block', x:78, y:18, w:14, d:10, h:6},
  ...stalls,
  {kind:'stable', x:-14, y:20, w:7.5, d:4.2, h:3.1},
  {kind:'coreto', ...(() => { const p = post('Z07'); return {x:p.x, y:p.y, r:5.2, h:4.6}; })()},
  {kind:'stage', x:4.5, y:-13.5, w:8, d:4.2, h:1.15},
  {kind:'tent', x:16.5, y:7.5, w:7, d:6, h:3.2},
  ...trucks,
  {kind:'carousel', x:28, y:40, r:3.2, h:3.4},
  {kind:'tree', ...(() => { const p = post('Z05'); return {x:p.x, y:p.y, r:4.2, h:13.5}; })()},
  {kind:'snowglobe', x:44, y:52, r:2.4, h:3.6},
  ...pines
];

export const OBSTACLES = [];
for (const s of STRUCTURES) {
  if (s.kind === 'pine') OBSTACLES.push({x:s.x, y:s.y, r:0.85 * (s.s || 1)});
  else if (s.kind === 'coreto') OBSTACLES.push({x:s.x, y:s.y, r:s.r * 0.82});
  else if (s.kind === 'tree') OBSTACLES.push({x:s.x, y:s.y, r:1.7});
  else if (s.kind === 'carousel' || s.kind === 'snowglobe') OBSTACLES.push({x:s.x, y:s.y, r:s.r * 0.9});
  else if (s.w) OBSTACLES.push({x:s.x, y:s.y, w:s.w * 0.5 + 0.25, d:s.d * 0.5 + 0.25});
}

/** Stars sit just outside each post, on open ground. */
export const STARS = POSTS.map(p => {
  const spots = [[3.6,0],[-3.6,0],[0,3.6],[0,-3.6],[2.8,2.8],[-2.6,2.6]];
  for (const [dx, dy] of spots) {
    const x = p.x + dx, y = p.y + dy;
    if (x < BOUNDS.x0 + 2 || x > BOUNDS.x1 - 2 || y < BOUNDS.y0 + 2 || y > BOUNDS.y1 - 2) continue;
    if (OBSTACLES.some(o => o.r ? Math.hypot(o.x - x, o.y - y) < o.r + 1.2 : Math.abs(o.x - x) < o.w + 0.8 && Math.abs(o.y - y) < o.d + 0.8)) continue;
    return {id:p.id, x, y};
  }
  return {id:p.id, x:p.x + 3.4, y:p.y};
});

export function comfortOf(id, n) {
  const cap = POSTS.find(p => p.id === id)?.cap || 1;
  const people = Math.max(0, Number(n) || 0);
  if (people <= 0) return 'quiet';
  const ratio = people / cap;
  if (ratio < 0.18) return 'quiet';
  if (ratio < 0.5) return 'ok';
  return 'busy';
}

export function walkable(x, y) {
  if (x < BOUNDS.x0 || x > BOUNDS.x1 || y < BOUNDS.y0 || y > BOUNDS.y1) return false;
  for (const o of OBSTACLES) {
    if (o.r) { if (Math.hypot(o.x - x, o.y - y) < o.r + 0.45) return false; }
    else if (Math.abs(o.x - x) < o.w + 0.35 && Math.abs(o.y - y) < o.d + 0.35) return false;
  }
  return true;
}
