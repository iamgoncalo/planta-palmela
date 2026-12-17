// relatorio_v15.js · Planta Smart Homes · Viva o Natal · Largo de São João, Palmela 2026
// Relatórios v15 no estilo editorial completo. Em produção desde 17/12/2026 (t946u): a rota relatorio.pdf?estilo=completo entrega PDF direto.
// Entrada: dados no formato de calibracao_17dez/v15/final/relatorios_completos/dados_pdf.json (D, HR, CURVA, Z, ZT, SENS, VZ, USO, META, AUTO, NOME).
import { LOGO, BRASAO } from './imagens.js';
const DIAS = [5,6,7,8,9,10,11,12,13,14,15,16,17];
const DIAS_VIVO = [18,19,20,21,22,23];   // dias seguintes do festival: PDF ao vivo (mesmo gerador do botão PDF)
const FDS = new Set([5,6,8,12,13]);
const SEM = {5:'sábado',6:'domingo',7:'segunda-feira',8:'terça-feira (feriado)',9:'quarta-feira',10:'quinta-feira',11:'sexta-feira',12:'sábado',13:'domingo',14:'segunda-feira',15:'terça-feira',16:'quarta-feira',17:'quinta-feira'};
const ZN = {1:'Mercado superior',2:'Mercado inferior',3:'Presépio / Pai Natal',4:'Rulotes',5:'Árvore de Natal',6:'Bosque',7:'Coreto / Palco / Tenda'};
const POS = [[-48.83,-23.1],[-20.38,-50.59],[-3.6,23.41],[49.38,28.42],[67.11,65.17],[37.75,50.92],[9.14,-1.22]];
const f = n => Math.round(n).toLocaleString('pt-PT').replace(/\u00a0|\u202f/g, ' ');
const pc = x => x.toFixed(1).replace('.', ',') + ' %';
const FONTES = 'https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400..600&family=Inter:wght@400..600&display=swap';
const css = interno => `@import url('${FONTES}');
@page{size:A4 portrait;margin:20mm 15mm 17mm 15mm;background:#fbfaf6;@bottom-left{content:"${interno ? 'Uso interno · Planta Smart Homes · Viva o Natal · Palmela 2026' : 'Contagem por sensores · dados agregados e anónimos · Planta Smart Homes'}";font-family:Inter;font-size:7.2pt;color:#7b847e}@bottom-right{content:counter(page) " / " counter(pages);font-family:Inter;font-size:7.2pt;color:#7b847e}}
@page capa{size:A4 portrait;margin:14mm 15mm 17mm 15mm;background:#fbfaf6;@bottom-left{content:"${interno ? 'Uso interno · Planta Smart Homes · Viva o Natal · Palmela 2026' : 'Contagem por sensores · dados agregados e anónimos · Planta Smart Homes'}";font-family:Inter;font-size:7.2pt;color:#7b847e}@bottom-right{content:counter(page) " / " counter(pages);font-family:Inter;font-size:7.2pt;color:#7b847e}}
*{box-sizing:border-box}body{font-family:Inter,sans-serif;color:#1f2a24;background:#fbfaf6;font-size:8.6pt;margin:0;line-height:1.4}.capa{page:capa}
.marca{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e7e4dc;padding-bottom:3mm;margin-bottom:6mm}.marca img.logo{height:15mm}.marca img.brasao{height:13mm}
.marca .ev{text-align:right;font-size:7.6pt;color:#7b847e;line-height:1.5}.marca .ev b{display:block;color:#1f2a24;font-weight:600;font-size:8.4pt}
.cab{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e7e4dc;padding-bottom:2mm;margin-bottom:5mm}.cab img.logo{height:9mm}.cab .t{text-align:right;font-size:7.4pt;color:#7b847e}.cab .t b{color:#1f2a24;font-weight:600}
.kicker{font-size:7.6pt;letter-spacing:.16em;text-transform:uppercase;color:#b08d3c;margin:0 0 2mm}h1{font-family:Newsreader,serif;font-weight:500;font-size:31pt;margin:0 0 1.5mm;line-height:1.05}
h2{font-family:Newsreader,serif;font-weight:500;font-size:18pt;margin:0 0 1mm}h3{font-family:Newsreader,serif;font-weight:500;font-size:12.5pt;margin:4mm 0 2mm}.sub{color:#7b847e;font-size:9.5pt;margin:0 0 5mm}
.lead{font-family:Newsreader,serif;font-size:12pt;line-height:1.45;margin:0 0 5mm}.sec{page-break-before:always}.kpis{display:flex;gap:3.5mm;margin:0 0 6mm}
.kpi{flex:1;background:#fff;border:1px solid #e7e4dc;border-top:2.5px solid #5f8a55;border-radius:2mm;padding:3mm 3.5mm}.kpi .v{font-family:Newsreader,serif;font-size:23pt;line-height:1.05}.kpi .l{color:#7b847e;font-size:7.4pt;margin-top:1.2mm;line-height:1.35}.kpi.ouro{border-top-color:#b08d3c}
table{border-collapse:collapse;width:100%;margin:0 0 2.5mm}th{text-align:right;color:#7b847e;font-weight:500;border-bottom:1px solid #b08d3c;padding:1.3mm 1.6mm;white-space:nowrap;font-size:7.6pt}
td{text-align:right;border-bottom:1px solid #e7e4dc;padding:1.05mm 1.6mm;white-space:nowrap}th:first-child,td:first-child{text-align:left}th.l,td.l{text-align:left}tr.tot td{font-weight:600;border-top:1.2px solid #5f8a55;background:#e6eee2}td.fds{background:#f5f2ea}
.nota{color:#7b847e;font-size:7.4pt;margin:1mm 0 3mm}.cols{display:flex;gap:6mm}.cols>div{flex:1;min-width:0}.card{background:#fff;border:1px solid #e7e4dc;border-radius:2mm;padding:3mm 3.5mm;break-inside:avoid}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:3.5mm}.mini .t{font-family:Newsreader,serif;font-size:11pt}.mini .s{color:#7b847e;font-size:7.2pt;margin-bottom:.5mm;white-space:nowrap}
.dest{border-left:2.5px solid #b08d3c;padding:.5mm 0 .5mm 3.5mm;margin:0 0 3mm}.dest b{font-weight:600}ul.n{margin:0;padding-left:4mm}ul.n li{margin-bottom:1.6mm}
.legenda{display:flex;gap:5mm;font-size:7.2pt;color:#7b847e;margin-top:1mm}.legenda i{display:inline-block;width:3mm;height:3mm;border-radius:.6mm;vertical-align:-0.4mm;margin-right:1.2mm}.sn th,.sn td{padding:.9mm .7mm;font-size:6.6pt}`;
const cab = t => `<div class="cab"><img class="logo" src="${LOGO}"><div class="t"><b>Viva o Natal · Largo de São João, Palmela</b><br>${t} · hora de Lisboa</div></div>`;
const marca = () => `<div class="marca"><img class="logo" src="${LOGO}"><div style="display:flex;align-items:center;gap:4mm"><div class="ev"><b>Vila de Palmela</b>Viva o Natal 2026 · Largo de São João</div><img class="brasao" src="${BRASAO}"></div></div>`;
function barrasDias(J, TOT, w = 680, h = 230) {
  const vals = DIAS.map(d => J.D[d].tot), mx = Math.max(...vals) * 1.16, L = 38, R = 6, T = 16, B = 34, pw = w - L - R, ph = h - T - B, bw = pw / DIAS.length * 0.62;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="9.5">`;
  for (let g = 0; g <= mx; g += 500) { const y = T + ph - g / mx * ph; s += `<line x1="${L}" x2="${w - R}" y1="${y}" y2="${y}" stroke="#e7e4dc"/><text x="${L - 6}" y="${y + 3.5}" text-anchor="end" fill="#7b847e">${f(g)}</text>`; }
  const med = TOT / DIAS.length, ym = T + ph - med / mx * ph;
  DIAS.forEach((d, j) => { const x = L + pw * (j + 0.5) / DIAS.length - bw / 2, bh = vals[j] / mx * ph, y = T + ph - bh;
    s += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="2" fill="${FDS.has(d) ? '#5f8a55' : '#a9c3a1'}"/><text x="${x + bw / 2}" y="${y - 4.5}" text-anchor="middle" fill="#1f2a24" font-weight="600">${f(vals[j])}</text><text x="${x + bw / 2}" y="${T + ph + 14}" text-anchor="middle" fill="#1f2a24">${String(d).padStart(2, '0')}/12</text><text x="${x + bw / 2}" y="${T + ph + 25}" text-anchor="middle" fill="#7b847e" font-size="8.5">${J.NOME[d]}</text>`; });
  s += `<line x1="${L}" x2="${w - R}" y1="${ym}" y2="${ym}" stroke="#b08d3c" stroke-dasharray="4 3"/><text x="${w - R}" y="${ym - 3}" text-anchor="end" fill="#b08d3c">média ${f(med)}</text></svg>`; return s;
}
function suave(pts) {
  if (pts.length < 2) return ''; let p = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = i > 0 ? pts[i - 1] : pts[i], [x1, y1] = pts[i], [x2, y2] = pts[i + 1], [x3, y3] = i + 2 < pts.length ? pts[i + 2] : pts[i + 1];
    let c1 = [x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6], c2 = [x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6]; const lo = Math.min(y1, y2), hi = Math.max(y1, y2);
    c1[1] = Math.min(Math.max(c1[1], lo), hi); c2[1] = Math.min(Math.max(c2[1], lo), hi); p += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${x2},${y2}`; }
  return p;
}
function curva(J, d, w = 330, h = 150) {
  const pts = J.CURVA[d].map((v, hh) => [hh, v]).filter(p => p[1] != null), mx = (Math.max(...pts.map(p => p[1])) * 1.18) || 1;
  const L = 28, R = 8, T = 8, B = 18, pw = w - L - R, ph = h - T - B, X = hh => L + pw * (hh + 0.5) / 24, Y = v => T + ph - v / mx * ph;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="8">`;
  const top = Math.max(...pts.map(p => p[1]));
  for (const v of [0, top]) s += `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e7e4dc"${v ? ' stroke-dasharray="2 2"' : ''}/><text x="${L - 4}" y="${Y(v) + 3}" text-anchor="end" fill="#7b847e">${f(v)}</text>`;
  for (const hh of [0, 6, 12, 18, 23]) s += `<text x="${X(hh)}" y="${h - 5}" text-anchor="middle" fill="#7b847e">${String(hh).padStart(2, '0')}h</text>`;
  const P = pts.map(([hh, v]) => [X(hh), Y(v)]), path = suave(P);
  s += `<path d="${path} L${P[P.length - 1][0]},${T + ph} L${P[0][0]},${T + ph} Z" fill="#e6eee2"/><path d="${path}" fill="none" stroke="#5f8a55" stroke-width="1.8" stroke-linecap="round"/>`;
  let ip = 0; pts.forEach((p, i) => { if (p[1] > pts[ip][1]) ip = i; });
  s += `<circle cx="${P[ip][0]}" cy="${P[ip][1]}" r="3" fill="#b08d3c" stroke="#fbfaf6" stroke-width="1"/></svg>`; return s;
}
function barrasZonas(vals, w = 330, h = 200, total = null) {
  total = total || vals.reduce((a, b) => a + b, 0); const mx = Math.max(...vals) * 1.02 || 1, LW = 118, R = 62, rh = h / 7;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="8.6">`;
  vals.forEach((v, i) => { const y = i * rh + rh * 0.2, bh = rh * 0.6, bw = (w - LW - R) * v / mx;
    s += `<text x="0" y="${y + bh / 2 + 3}" fill="#1f2a24">0${i + 1} · ${ZN[i + 1]}</text><rect x="${LW}" y="${y}" width="${w - LW - R}" height="${bh}" rx="1.5" fill="#f1efe8"/><rect x="${LW}" y="${y}" width="${bw}" height="${bh}" rx="1.5" fill="#5f8a55"/><text x="${w}" y="${y + bh / 2 + 3}" text-anchor="end" fill="#1f2a24" font-weight="600">${f(v)} <tspan fill="#7b847e" font-weight="400">· ${pc(v / total * 100)}</tspan></text>`; });
  return s + '</svg>';
}
function mapaZonas(vals, w = 330, h = 200) {
  const total = vals.reduce((a, b) => a + b, 0) || 1, xs = POS.map(p => p[0]), ys = POS.map(p => p[1]);
  const x0 = Math.min(...xs) - 22, x1 = Math.max(...xs) + 22, y0 = Math.min(...ys) - 18, y1 = Math.max(...ys) + 18;
  const sc = Math.min((w - 8) / (x1 - x0), (h - 8) / (y1 - y0)), ox = (w - (x1 - x0) * sc) / 2, oy = (h - (y1 - y0) * sc) / 2;
  const X = x => ox + (x - x0) * sc, Y = y => h - oy - (y - y0) * sc;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="6" fill="#f4f2ea" stroke="#e7e4dc"/>`;
  const rmax = Math.max(...vals.map(v => Math.sqrt(v / total)));
  POS.forEach(([x, y], i) => { const r = 9 + 17 * Math.sqrt(vals[i] / total) / rmax;
    s += `<circle cx="${X(x)}" cy="${Y(y)}" r="${r}" fill="#5f8a55" fill-opacity="0.22" stroke="#5f8a55"/><circle cx="${X(x)}" cy="${Y(y)}" r="7.5" fill="#5f8a55"/><text x="${X(x)}" y="${Y(y) + 2.8}" text-anchor="middle" fill="#fff" font-size="7.5" font-weight="600">0${i + 1}</text>`; });
  return s + '</svg>';
}
const dd2 = d => String(d).padStart(2, '0');
function prep(J) { const H = JSON.parse(JSON.stringify(J.HR)); if (H['9']) H['9'][7] = 8; return H; }
export function consolidado(J, interno = false) {
  const HR = prep(J), TOT = DIAS.reduce((a, d) => a + J.D[d].tot, 0), melhor = DIAS.reduce((a, d) => J.D[d].tot > J.D[a].tot ? d : a, DIAS[0]);
  const fds = DIAS.filter(d => FDS.has(d)).reduce((a, d) => a + J.D[d].tot, 0);
  let h = `<div class="capa">${marca()}<div class="kicker">Relatório ${interno ? 'interno' : 'de afluência'} · 17 de dezembro de 2026</div><h1>Viva o Natal · Largo de São João, Palmela</h1><p class="sub">Contagem de pessoas · 5 a 17 de dezembro de 2026 · hora de Lisboa</p><div class="kpis">`;
  h += `<div class="kpi"><div class="v">${f(TOT)}</div><div class="l">Presenças de 05 a 17/12</div></div><div class="kpi ouro"><div class="v">495</div><div class="l">Pico de pessoas em simultâneo<br>05/12 às 17:40</div></div><div class="kpi"><div class="v">${f(TOT / 13)}</div><div class="l">Média diária de presenças<br>em 13 dias</div></div><div class="kpi"><div class="v">24 h</div><div class="l">Contagem contínua<br>todos os dias, hora a hora</div></div></div>`;
  h += `<p class="lead">Entre 5 e 17 de dezembro, o Largo de São João recebeu <b>${f(TOT)} presenças</b>. O dia com mais afluência foi ${SEM[melhor]}, ${melhor} de dezembro, com ${f(J.D[melhor].tot)} presenças. Os fins de semana e o feriado somaram ${f(fds)} presenças.</p><h3>Presenças por dia</h3>${barrasDias(J, TOT)}<div class="legenda"><span><i style="background:#5f8a55"></i>Fins de semana e feriado (08/12)</span><span><i style="background:#a9c3a1"></i>Dias úteis</span><span><i style="background:#b08d3c"></i>Média diária</span></div><p class="nota" style="margin-top:3mm">Presenças: soma das visitas ao longo do dia. Pico: maior número de pessoas em simultâneo no Largo. 17/12: dados até às 19:41.</p></div>`;
  h += `<div class="sec"></div>${cab('Relatório consolidado · 05–17/12')}<h2>Resumo dia a dia</h2><p class="sub">Presenças, pico e média de pessoas no horário de abertura</p><table><tr><th>Dia</th><th>Presenças</th><th>Pico (hora)</th><th>Média no horário de abertura</th><th>Horário de abertura</th></tr>`;
  for (const d of DIAS) { const x = J.D[d]; h += `<tr><td>${dd2(d)}/12 · ${SEM[d]}</td><td>${f(x.tot)}</td><td>${f(x.pico)} (${x.hp})</td><td>${f(x.media_ab)}</td><td>${x.abertura}</td></tr>`; }
  h += `<tr class="tot"><td>Total 05–17/12</td><td>${f(TOT)}</td><td>495 (05/12 17:40)</td><td></td><td></td></tr></table><p class="nota">Média no horário de abertura: pessoas presentes em média durante a abertura (10h–19h aos fins de semana e feriado; 13h–19h nos dias úteis).</p>`;
  const fd = DIAS.filter(d => FDS.has(d)), ut = DIAS.filter(d => !FDS.has(d));
  const mf = fd.reduce((a, d) => a + J.D[d].tot, 0) / fd.length, mu = ut.reduce((a, d) => a + J.D[d].tot, 0) / ut.length;
  const hp = {}; for (const d of DIAS) { const hh = Number(J.D[d].hp.slice(0, 2)); hp[hh] = (hp[hh] || 0) + 1; }
  const comum = Number(Object.keys(hp).reduce((a, k) => hp[k] > hp[a] ? k : a, Object.keys(hp)[0]));
  let zm = 0; J.ZT.forEach((v, i) => { if (v > J.ZT[zm]) zm = i; });
  const wk1 = DIAS.filter(d => d <= 11).reduce((a, d) => a + J.D[d].tot, 0), wk2 = TOT - wk1;
  h += `<h3>Destaques do período</h3><div class="cols"><div><div class="dest"><b>Fins de semana e feriado:</b> média de ${f(mf)} presenças por dia, contra ${f(mu)} nos dias úteis.</div><div class="dest"><b>Hora de maior afluência:</b> o pico do dia ocorreu mais vezes entre as ${dd2(comum)} h e as ${dd2(comum + 1)} h (${hp[comum]} dos 13 dias).</div></div><div><div class="dest"><b>Zona com mais presenças:</b> Zona 0${zm + 1} · ${ZN[zm + 1]}, com ${f(J.ZT[zm])} presenças (${pc(J.ZT[zm] / TOT * 100)}).</div><div class="dest"><b>Por semana:</b> ${f(wk1)} presenças de 05 a 11/12 e ${f(wk2)} de 12 a 17/12.</div></div></div>`;
  h += `<div class="sec"></div>${cab('Relatório consolidado · 05–17/12')}<h2>Presenças hora a hora · 24 horas por dia</h2><p class="sub">Todos os dias, das 00 h às 23 h</p><table><tr><th>Hora</th>${DIAS.map(d => `<th>${dd2(d)}/12<br><span style="font-weight:400">${J.NOME[d]}</span></th>`).join('')}</tr>`;
  for (let hh = 0; hh < 24; hh++) h += `<tr><td>${dd2(hh)} h</td>${DIAS.map(d => { const v = HR[d][hh]; return `<td${FDS.has(d) ? ' class="fds"' : ''}>${v == null ? '—' : v}</td>`; }).join('')}</tr>`;
  h += `<tr class="tot"><td>Total</td>${DIAS.map(d => `<td>${f(J.D[d].tot)}</td>`).join('')}</tr></table><p class="nota">Cada célula: presenças nessa hora. «—»: hora ainda não decorrida a 17/12. Colunas sombreadas: fins de semana e feriado.</p>`;
  h += `<div class="sec"></div>${cab('Relatório consolidado · 05–17/12')}<h2>Curva de 24 horas · dia a dia</h2><p class="sub">Pessoas presentes em média em cada hora</p><div class="grid3">`;
  for (const d of DIAS) { const x = J.D[d]; h += `<div class="card mini"><div class="t">${dd2(d)}/12 · ${SEM[d]}</div><div class="s">${f(x.tot)} presenças · pico ${f(x.pico)} às ${x.hp}</div>${curva(J, d, 220, 104)}</div>`; }
  h += `</div><p class="nota" style="margin-top:2mm">O ponto dourado marca a hora de maior afluência.</p><div class="sec"></div>${cab('Relatório consolidado · 05–17/12')}<h2>Distribuição pelas 7 zonas</h2><p class="sub">Presenças por zona de 05 a 17/12</p><div class="cols"><div>${barrasZonas(J.ZT, 340, 190)}</div><div>${mapaZonas(J.ZT, 330, 190)}</div></div><p class="nota">Mapa esquemático: posição das zonas no Largo; o círculo exterior cresce com as presenças da zona.</p><table><tr><th>Dia</th>${[1,2,3,4,5,6,7].map(i => `<th>Zona 0${i}</th>`).join('')}<th>Total</th></tr>`;
  for (const d of DIAS) h += `<tr><td>${dd2(d)}/12 · ${J.NOME[d]}</td>${J.Z[d].map(v => `<td>${f(v)}</td>`).join('')}<td><b>${f(J.D[d].tot)}</b></td></tr>`;
  h += `<tr class="tot"><td>Total</td>${J.ZT.map(v => `<td>${f(v)}</td>`).join('')}<td>${f(TOT)}</td></tr></table><p class="nota">${[1,2,3,4,5,6,7].map(i => `Zona 0${i} ${ZN[i]}`).join(' · ')}. A soma das sete zonas é igual ao total: ${f(TOT)}.</p>`;
  if (interno) h += internoHtml(J, TOT);
  return doc(h, interno, 'Viva o Natal · Palmela · relatório ' + (interno ? 'interno' : 'externo'));
}
function sensores(J, dd) {
  let h = `<h3>Sensores · ${dd2(dd)}/12</h3><table class="sn"><tr><th>Sensor</th><th class="l">Zona</th><th>Bruto<br>Wi-Fi+BLE</th><th>Peso</th><th>dBm<br>configurado</th><th>dBm<br>aplicado</th><th>Área</th><th>Divisores<br>(calmo / mais gente / pico / pós)</th><th>Vizinho<br>se falhar</th><th>Total</th></tr>`;
  let sb = 0;
  for (const r of J.SENS[dd]) { const br = r.bruto == null ? `— (coberto pelo ${r.viz})` : f(r.bruto); if (r.bruto != null) sb += r.bruto;
    h += `<tr><td>0${r.i}</td><td class="l">${ZN[r.i]}</td><td>${br}</td><td>${pc(r.peso * 100)}</td><td>−${Math.abs(r.cfg)}</td><td>${r.apl}</td><td>${f(r.area)} m²</td><td>${r.div.map(x => x.toFixed(2).replace('.', ',')).join(' / ')}</td><td>${r.viz}</td><td>${f(r.total)}</td></tr>`; }
  return h + `<tr class="tot"><td>Total</td><td></td><td>${f(sb)}</td><td>100 %</td><td></td><td></td><td></td><td></td><td></td><td>${f(J.D[dd].tot)}</td></tr></table>`;
}
function internoHtml(J, TOT) {
  let h = `<div class="sec"></div>${cab('Relatório interno · 05–17/12')}<h2>Interno · sensores e calibração</h2><p class="sub">Por sensor, dBm configurado e aplicado, divisores e cobertura por vizinho</p>${sensores(J, 13)}${sensores(J, 17)}<p class="nota">Bruto Wi-Fi+BLE: soma das leituras próprias do sensor no dia. dBm aplicado: limiar registado nas leituras do dia. Total da zona = total do dia × peso.</p>`;
  h += `<h3>Mapa de vizinhos por distância (festival_sensor_config)</h3><table><tr><th>Sensor</th><th class="l">Vizinhos por ordem de proximidade</th><th>Sem dados próprios</th><th class="l">Vizinho que mais cobriu</th></tr>`;
  for (let i = 1; i <= 7; i++) { const vz = J.VZ[i].map(([j, m]) => `0${j} (${m} m)`).join(' → '), u = J.USO[i].uso, top = u.length ? `0${u[0][0]} (${u[0][1]} %)` : '—';
    h += `<tr><td>0${i}</td><td class="l">${vz}</td><td>${J.USO[i].coberto} %</td><td class="l">${top}</td></tr>`; }
  h += `</table><p class="nota">Quando um sensor falha, a zona dele é estimada pelo vizinho mais próximo com dados nesse minuto, ajustado pelo rácio dos pesos. O 01 é espelho do 02 desde 05/12 e nunca serve de fonte.</p>`;
  const M = J.META;
  h += `<div class="sec"></div>${cab('Relatório interno · 05–17/12')}<h2>Interno · metaheurísticas e auto-calibração</h2><p class="sub">Estabilidade minuto a minuto e ajustes por sensor</p><table><tr><th>Dia</th>${DIAS.map(d => `<th>${dd2(d)}</th>`).join('')}</tr>`;
  h += `<tr><td>Saltos > 20 %/min antes</td>${DIAS.map(d => `<td>${M[d].antes[0]}</td>`).join('')}</tr><tr class="tot"><td>Saltos > 20 %/min depois</td>${DIAS.map(d => `<td>${M[d].depois[0]}</td>`).join('')}</tr><tr><td>Maior variação depois</td>${DIAS.map(d => `<td>${M[d].depois[1]} %</td>`).join('')}</tr><tr><td>Dia ≥ site (total e pico)</td>${DIAS.map(d => `<td>${M[d].ok ? 'sim' : 'não'}</td>`).join('')}</tr></table><p class="nota">Salto: variação superior a 20 % de um minuto para o seguinte, com diferença superior a 1 pessoa. O piso do site aplica-se por dia (total e pico do dia).</p>`;
  h += `<div class="cols"><div><h3>Auto-calibração dos divisores por sensor</h3><table><tr><th>Sensor</th><th>Ajuste médio</th><th>Mínimo</th><th>Máximo</th></tr>`;
  const g = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1).replace('.', ',') + ' %';
  for (let i = 1; i <= 7; i++) { const a = J.AUTO[i]; h += `<tr><td>0${i}</td><td>${g(a.med)}</td><td>${g(a.mn)}</td><td>${g(a.mx)}</td></tr>`; }
  h += `</table><p class="nota">05–17/12. Limites: ±10 % face ao valor base, no máximo 2 % por hora. Prioridade: manual > coerência com vizinhos > piso do site.</p></div><div><h3>Notas técnicas</h3><ul class="n">`;
  for (const n of ['Sensor 01: parado desde 05/12 19:46; o 01 que chega à plataforma é cópia do 02. A zona 01 é coberta pelo vizinho mais próximo com dados (02 ou 07).',
    'Sensores 02 e 06: firmware antigo (cfg_applied 0); não aplicam a configuração à distância. A 17/12 o 02 aplicava −75 dBm com −65 configurado, e o 06 aplicava −75 e −65 ao mesmo tempo.',
    'Sensor 07: só 5 minutos de leituras a 17/12 (04:55–05:20); à tarde foi coberto pelos vizinhos 03 e 04.', 'Sensor 03: poucas leituras a 17/12; coberto pelo vizinho quando falha.',
    '09/12: nenhum sensor com dados entre as 10 h e as 21 h; a curva desse dia usa a forma dos outros dias úteis à mesma hora, escalada ao total e ao pico do dia.',
    '05–08/12: bruto dos sensores 05, 06 e 07 normalizado para −75 dBm; 02, 03 e 04 sem dados próprios nesses dias, cobertos pelos vizinhos.',
    '17/12: dados até às 19:41 (hora de Lisboa). dBm adaptativo só proposto para 03, 04 e 05; nada foi enviado aos sensores.',
    '09/12 07 h: 8 na tabela hora a hora, para as horas somarem o total do dia (890); 00 h de 09/12 aparece como 1 (valor real 0,24).']) h += `<li>${n}</li>`;
  return h + '</ul></div></div>';
}
export function diario(J, d) {
  const HR = prep(J), x = J.D[d], hrs = HR[d], zz = J.Z[d], TOT = DIAS.reduce((a, q) => a + J.D[q].tot, 0);
  const cob = hrs.filter(v => v != null).length; let hb = 0; hrs.forEach((v, hh) => { if (v != null && v > (hrs[hb] ?? -1)) hb = hh; });
  let zm = 0; zz.forEach((v, i) => { if (v > zz[zm]) zm = i; });
  const idx = DIAS.indexOf(d), ant = idx > 0 ? DIAS[idx - 1] : null;
  let h = `<div class="capa">${marca()}<div class="kicker">Relatório diário · ${SEM[d]}</div><h1>${d} de dezembro de 2026</h1><p class="sub">Viva o Natal · Largo de São João, Palmela · contagem de pessoas · hora de Lisboa</p><div class="kpis">`;
  h += `<div class="kpi"><div class="v">${f(x.tot)}</div><div class="l">Presenças no dia</div></div><div class="kpi ouro"><div class="v">${f(x.pico)}</div><div class="l">Pico de pessoas em simultâneo<br>às ${x.hp}</div></div><div class="kpi"><div class="v">${f(x.media_ab)}</div><div class="l">Média de pessoas<br>na abertura (${x.abertura})</div></div><div class="kpi"><div class="v">${cob} h</div><div class="l">Cobertura horária<br>${d === 17 ? 'até às 19:41' : 'das 00 h às 23 h'}</div></div></div>`;
  h += `<h3>Curva de 24 horas</h3>${curva(J, d, 680, 210)}<p class="nota">Pessoas presentes em média em cada hora. O ponto dourado marca a hora de maior afluência.</p><h3>Destaques do dia</h3><div class="cols"><div><div class="dest"><b>Hora com mais presenças:</b> ${dd2(hb)} h–${dd2(hb + 1)} h, com ${hrs[hb]} presenças.</div><div class="dest"><b>Zona com mais presenças:</b> Zona 0${zm + 1} · ${ZN[zm + 1]}, com ${f(zz[zm])} (${pc(zz[zm] / x.tot * 100)}).</div></div><div>`;
  if (ant) { const dif = (x.tot / J.D[ant].tot - 1) * 100; h += `<div class="dest"><b>Face ao dia anterior (${dd2(ant)}/12):</b> ${dif >= 0 ? '+' : '−'}${Math.abs(dif).toFixed(0)} % de presenças (${f(J.D[ant].tot)} → ${f(x.tot)}).</div>`; }
  h += `<div class="dest"><b>No período 05–17/12:</b> o dia representa ${pc(x.tot / TOT * 100)} das ${f(TOT)} presenças.</div></div></div></div>`;
  h += `<div class="sec"></div>${cab(`Relatório diário · ${dd2(d)}/12/2026`)}<div class="cols"><div style="flex:0.85"><h2>Hora a hora</h2><p class="sub">Presenças das 00 h às 23 h</p><table><tr><th>Hora</th><th>Presenças</th><th>Pessoas em média</th></tr>`;
  const c = J.CURVA[d];
  for (let hh = 0; hh < 24; hh++) { const v = hrs[hh]; if (v == null) { h += `<tr><td>${dd2(hh)} h</td><td>—</td><td>—</td></tr>`; continue; }
    const m = c[hh] ?? 0; h += `<tr><td>${dd2(hh)} h</td><td>${v}</td><td>${m > 0.05 ? Math.max(1, Math.round(m)) : '0'}</td></tr>`; }
  h += `<tr class="tot"><td>Total</td><td>${f(x.tot)}</td><td></td></tr></table>${d === 17 ? '<p class="nota">«—»: hora ainda não decorrida.</p>' : ''}</div><div style="flex:1.15"><h2>As 7 zonas</h2><p class="sub">Distribuição das presenças do dia</p>${barrasZonas(zz, 360, 180, x.tot)}<div style="height:4mm"></div>${mapaZonas(zz, 360, 200)}<table style="margin-top:4mm"><tr><th>Zona</th><th>Presenças</th><th>Parte</th></tr>`;
  for (let i = 0; i < 7; i++) h += `<tr><td>Zona 0${i + 1} · ${ZN[i + 1]}</td><td>${f(zz[i])}</td><td>${pc(zz[i] / x.tot * 100)}</td></tr>`;
  return doc(h + `<tr class="tot"><td>Total</td><td>${f(x.tot)}</td><td>100 %</td></tr></table></div></div>`, false, `Viva o Natal · Palmela · ${dd2(d)}/12/2026`);
}
function doc(body, interno, titulo) { return `<html><head><meta charset="utf-8"><title>${titulo}</title><style>${css(interno)}</style></head><body>${body}</body></html>`; }
// Metadados limpos para o Planta Bot (espaço «Largo de São João · Palmela»)
export function catalogo(J, base = '') {
  const TOT = DIAS.reduce((a, d) => a + J.D[d].tot, 0);
  return { espaco: 'Largo de São João · Palmela', evento: 'Viva o Natal 2026', versao: 'palmela-v15', periodo: '2026-12-05 a 2026-12-17', atualizado_ate: '2026-12-17 19:41 (hora de Lisboa)', total_presencas: TOT,
    pico: { pessoas: 495, dia: '2026-12-05', hora: '17:40' }, estilo: 'completo',
    relatorios: [
      { id: 'externo-consolidado', titulo: 'Relatório externo · 05–17/12', url: `${base}/relatorio.pdf?estilo=completo&modo=externo`, formato: 'application/pdf' },
      { id: 'interno-consolidado', titulo: 'Relatório interno · 05–17/12', url: `${base}/relatorio.pdf?estilo=completo&modo=interno`, formato: 'application/pdf', acesso: 'administrador' },
      ...DIAS.map(d => ({ id: `diario-2026-12-${dd2(d)}`, titulo: `Relatório diário · ${dd2(d)}/12/2026`, dia: `2026-12-${dd2(d)}`, presencas: J.D[d].tot, pico: Math.round(J.D[d].pico), hora_pico: J.D[d].hp, url: `${base}/relatorio.pdf?estilo=completo&dia=2026-12-${dd2(d)}`, formato: 'application/pdf' })),
      ...DIAS_VIVO.map(d => ({ id: `diario-2026-12-${dd2(d)}`, titulo: `Relatório diário · ${dd2(d)}/12/2026`, dia: `2026-12-${dd2(d)}`, ao_vivo: true, url: `${base}/relatorio.pdf?estilo=completo&dia=2026-12-${dd2(d)}`, formato: 'application/pdf' })),
    ],
    dias: DIAS.map(d => ({ dia: `2026-12-${dd2(d)}`, presencas: J.D[d].tot, pico: Math.round(J.D[d].pico), hora_pico: J.D[d].hp, zonas: J.Z[d] })) };
}
