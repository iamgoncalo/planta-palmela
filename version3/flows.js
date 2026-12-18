/** Open-Meteo weather, air, and the eight Palmela flow layers. No paid APIs. */
export const FLOW_KEYS = ['ar', 'calor', 'sol', 'agua', 'eletr', 'acust', 'pessoas', 'comp'];
const LAT = 38.57128, LON = -8.90262;
const STORE = 'palmela_fluxos';

export function defaultFlows() {
  const on = Object.fromEntries(FLOW_KEYS.map(k => [k, true]));
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && typeof saved === 'object') {
      for (const k of FLOW_KEYS) if (k in saved) on[k] = !!saved[k];
    }
  } catch { /* keep defaults */ }
  return on;
}

export function saveFlows(on) {
  const slim = {};
  for (const k of FLOW_KEYS) slim[k] = !!on[k];
  try { localStorage.setItem(STORE, JSON.stringify(slim)); } catch { /* private mode */ }
}

export function flowsFromParam(value, fallback) {
  if (value == null) return {...fallback};
  const set = new Set(String(value).split(',').map(s => s.trim()).filter(Boolean));
  return Object.fromEntries(FLOW_KEYS.map(k => [k, set.has(k)]));
}

let met = null, aq = null;

export function getMeteo() { return {met, aq}; }

export async function refreshMeteo() {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,cloud_cover,shortwave_radiation,is_day&timezone=Europe%2FLisbon`, {cache:'no-store'});
    if (r.ok) {
      const j = await r.json();
      if (j?.current) met = j.current;
    }
  } catch { /* offline */ }
  try {
    const r2 = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=pm2_5,pm10,nitrogen_dioxide,ozone,european_aqi&timezone=Europe%2FLisbon`, {cache:'no-store'});
    if (r2.ok) {
      const j2 = await r2.json();
      if (j2?.current) aq = j2.current;
    }
  } catch { /* offline */ }
  return {met, aq};
}

export function solar(date = new Date()) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gm = (18.697374558 + 24.06570982441908 * d) % 24;
  const H = (gm * 15 + LON) * rad - ra;
  const la = LAT * rad;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return {el: el / rad, az: ((az / rad) + 360) % 360};
}

const DIRS = 8;
export function dirIndex(deg) {
  return Math.round((((Number(deg) || 0) % 360) + 360) % 360 / 45) % DIRS;
}

export function aqIndex(v) {
  if (v == null || !isFinite(v)) return -1;
  if (v <= 20) return 0;
  if (v <= 40) return 1;
  if (v <= 60) return 2;
  if (v <= 80) return 3;
  return 4;
}

export function db(people) {
  const p = Math.max(0, Number(people) || 0);
  return 10 * Math.log10(Math.pow(10, 4.2) + p * Math.pow(10, 5.0));
}

export function snapshot(total) {
  const sun = solar();
  const pt = Number(total);
  return {
    sun,
    wind: met ? Number(met.wind_speed_10m) : null,
    gust: met ? Number(met.wind_gusts_10m) : null,
    dir: met ? Number(met.wind_direction_10m) : null,
    temp: met ? Number(met.temperature_2m) : null,
    hum: met ? Number(met.relative_humidity_2m) : null,
    rain: met ? Number(met.precipitation) : null,
    rad: met ? Number(met.shortwave_radiation) : null,
    aqi: aq ? Number(aq.european_aqi) : null,
    pm: aq ? Number(aq.pm2_5) : null,
    no2: aq ? Number(aq.nitrogen_dioxide) : null,
    heat: isFinite(pt) ? pt * 0.1 : null,
    lights: sun.el < -0.8
  };
}
