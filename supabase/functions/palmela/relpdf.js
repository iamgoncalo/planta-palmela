// Relatório PDF público (últimas 24 h / dia) · Planta Smart Homes · t679u
// Mesmo desenho dos PDF diários aprovados (relatorios_v2/relatorio.css): Newsreader + Inter, papel #fbfaf6, tinta #1f2a24.
// Só números públicos (os mesmos da /serie). Sem dados técnicos.
const PX = 0.75, PW = 793.7, PH = 1122.52, MX = 60.47;   // A4 em px CSS (96 dpi); margem 16 mm
const COR = { paper: '#fbfaf6', ink: '#1f2a24', mute: '#7b847e', line: '#e7e4dc', leaf: '#5f8a55', leafs: '#e6eee2', amber: '#c8a24a' };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const hex = (L, h) => L.rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

export async function gerarPDF(L, fontkit, A, d) {
  const doc = await L.PDFDocument.create(); doc.registerFontkit(fontkit);
  doc.setTitle('Viva o Natal 2026 · ' + d.titulo); doc.setAuthor('Planta Smart Homes'); doc.setProducer('Planta Smart Homes'); doc.setCreator('Planta Smart Homes');
  const F = {}; for (const k of Object.keys(A.fonts)) { const f = await doc.embedFont(A.fonts[k], { subset: true }); F[k] = { f, m: f.embedder.font }; }
  const IM = {}; for (const k of Object.keys(A.imgs)) { const b = A.imgs[k]; IM[k] = (b[0] === 0x89) ? await doc.embedPng(b) : await doc.embedJpg(b); }
  const C = k => hex(L, COR[k] || k);
  let pg = null, tot = d.paginas ? d.paginas : 2;
  const Y = y => (PH - y) * PX;   // y em px do topo -> pt
  // largura de texto em px
  const wd = (s, fk, sz, ls) => (F[fk].f.widthOfTextAtSize(s, sz) + (ls || 0) * s.length);
  // linha de texto: topo da caixa de linha (px), altura de linha (px). Baseline como o Chrome (hhea)
  const T = (s, x, top, lh, fk, sz, col, o) => { o = o || {}; const m = F[fk].m, asc = m.ascent / m.unitsPerEm * sz, des = -m.descent / m.unitsPerEm * sz, base = top + (lh - (asc + des)) / 2 + asc, ls = o.ls || 0;
    let xx = x; const W = wd(s, fk, sz, ls); if (o.al === 'r') xx = x - W; else if (o.al === 'c') xx = x - W / 2;
    if (!ls) pg.drawText(s, { x: xx * PX, y: Y(base), size: sz * PX, font: F[fk].f, color: C(col), opacity: o.op == null ? 1 : o.op });
    else { let cx = xx; for (const ch of s) { pg.drawText(ch, { x: cx * PX, y: Y(base), size: sz * PX, font: F[fk].f, color: C(col) }); cx += F[fk].f.widthOfTextAtSize(ch, sz) + ls; } }
    return W; };
  const R = (x, y, w, h, col, o) => { o = o || {}; pg.drawRectangle({ x: x * PX, y: Y(y + h), width: w * PX, height: h * PX, color: o.fill === false ? undefined : C(col), opacity: o.op == null ? 1 : o.op, borderColor: o.bc ? C(o.bc) : undefined, borderWidth: (o.bw || 0) * PX }); };
  const HL = (x, y, w, col, th, op) => pg.drawLine({ start: { x: x * PX, y: Y(y) }, end: { x: (x + w) * PX, y: Y(y) }, thickness: (th || 1) * PX, color: C(col), opacity: op == null ? 1 : op });
  const CIRC = (cx, cy, r, col, o) => { o = o || {}; pg.drawCircle({ x: cx * PX, y: Y(cy), size: r * PX, color: o.fill === false ? undefined : C(col), borderColor: o.bc ? C(o.bc) : undefined, borderWidth: (o.bw || 0) * PX, opacity: o.op == null ? 1 : o.op }); };
  const RRpath = (x, y, w, h, r) => { const k = 0.5523 * r; return [L.moveTo((x + r) * PX, Y(y)), L.lineTo((x + w - r) * PX, Y(y)), L.appendBezierCurve((x + w - r + k) * PX, Y(y), (x + w) * PX, Y(y + r - k), (x + w) * PX, Y(y + r)), L.lineTo((x + w) * PX, Y(y + h - r)), L.appendBezierCurve((x + w) * PX, Y(y + h - r + k), (x + w - r + k) * PX, Y(y + h), (x + w - r) * PX, Y(y + h)), L.lineTo((x + r) * PX, Y(y + h)), L.appendBezierCurve((x + r - k) * PX, Y(y + h), x * PX, Y(y + h - r + k), x * PX, Y(y + h - r)), L.lineTo(x * PX, Y(y + r)), L.appendBezierCurve(x * PX, Y(y + r - k), (x + r - k) * PX, Y(y), (x + r) * PX, Y(y)), L.closePath()]; };
  // imagem "cover" numa caixa (px) com posição vertical (0–1) e cantos arredondados
  const COVER = (im, x, y, w, h, py, r, op) => { const sc = Math.max(w / im.width, h / im.height), iw = im.width * sc, ih = im.height * sc, ox = x - (iw - w) / 2, oy = y - (ih - h) * (py == null ? 0.5 : py);
    pg.pushOperators(L.pushGraphicsState(), ...RRpath(x, y, w, h, r || 0), L.clip(), L.endPath());
    pg.drawImage(im, { x: ox * PX, y: Y(oy + ih), width: iw * PX, height: ih * PX, opacity: op == null ? 1 : op }); pg.pushOperators(L.popGraphicsState()); };
  // texto com negritos e quebra de linha: runs [[texto, negrito]]
  const PARA = (runs, x, top, w, lh, sz, col, fkn, fkb) => { const toks = []; for (const [t, b] of runs) for (const p of t.split(/(\s+)/)) if (p !== '') toks.push([p, b]);
    const lines = [[]]; let cur = 0; for (const [t, b] of toks) { const ww = wd(t, b ? fkb : fkn, sz); if (/^\s+$/.test(t)) { if (lines[lines.length - 1].length) { lines[lines.length - 1].push([t, b, ww]); cur += ww; } continue; } if (cur + ww > w && lines[lines.length - 1].length) { lines.push([]); cur = 0; } lines[lines.length - 1].push([t, b, ww]); cur += ww; }
    lines.forEach((ln, i) => { let cx = x; while (ln.length && /^\s+$/.test(ln[ln.length - 1][0])) ln.pop(); for (const [t, b, ww] of ln) { T(t, cx, top + i * lh, lh, b ? fkb : fkn, sz, col); cx += ww; } }); return lines.length * lh; };
  const hhmm = ms => d.fmtH(ms), nf = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  const cabeca = (titulo, sub, pn, small) => {
    pg = doc.addPage([595.28, 841.89]); R(0, 0, PW, PH, 'paper');
    let y0 = MX; const bh = 30, bw = bh * IM.brasao.width / IM.brasao.height, lw = 24 * IM.logo.width / IM.logo.height;
    pg.drawImage(IM.brasao, { x: MX * PX, y: Y(y0 + bh), width: bw * PX, height: bh * PX });
    const tx = MX + bw + 10, tb = y0 + (bh - 26.4) / 2;
    T('Vila de Palmela', tx, tb, 15.6, 'nr500', 13, 'ink', { ls: 0.26 }); T('VIVA O NATAL 2026 · LARGO DE SÃO JOÃO · PALMELA, PORTUGAL', tx, tb + 15.6, 10.8, 'in400', 9, 'mute', { ls: 0.72 });
    pg.drawImage(IM.logo, { x: (PW - MX - lw) * PX, y: Y(y0 + (bh - 24) / 2 + 24), width: lw * PX, height: 24 * PX, opacity: 0.92 });
    HL(MX, y0 + bh + 9 + 0.5, PW - 2 * MX, 'line', 1);
    let y = y0 + bh + 9 + 1 + 22; const fs = small ? 28 : 38, lh = fs * 1.05;
    T(titulo, MX, y, lh, 'nr400', fs, 'ink', { ls: -0.01 * fs }); y += lh + 5; T(sub, MX, y, 11 * 1.45, 'in400', 11, 'mute'); y += 11 * 1.45;
    // rodapé
    const fy = PH - 34 - (6 + 8 * 1.45 + 1); HL(MX, fy + 0.5, PW - 2 * MX, 'line', 1); T(d.rodape, MX, fy + 1 + 6, 11.6, 'in400', 8, 'mute'); T(pn + ' / ' + tot, PW - MX, fy + 1 + 6, 11.6, 'in400', 8, 'mute', { al: 'r' });
    return y; };
  const CW = PW - 2 * MX;

  // ============ PÁGINA 1 ============
  let y = cabeca(d.titulo, d.janela, 1, false);
  y += 12 + 14;   // .meta (12) + margem do bloco (14)
  const big = y, bwid = CW / 3; HL(MX, big + 0.5, CW, 'line', 1);
  const kh = 16 + 9 * 1.45 + 10 + 58 + 4 + 10 * 1.45 + 16;
  d.kpis.forEach((k, i) => { const x0 = MX + i * bwid + (i ? 16 : 0); if (i) R(MX + i * bwid, big + 1, 1, kh, 'line');
    T(k.t.toUpperCase(), x0, big + 1 + 16, 9 * 1.45, 'in400', 9, 'mute', { ls: 0.72 }); T(k.v, x0, big + 1 + 16 + 13.05 + 10, 58, 'nr300', 58, 'ink', { ls: -1.16 }); T(k.n, x0, big + 1 + 16 + 13.05 + 10 + 58 + 4, 14.5, 'in400', 10, 'mute'); });
  HL(MX, big + 1 + kh + 0.5, CW, 'line', 1); y = big + 2 + kh + 14;
  // resumo
  const rw = 58 / 25.4 * 96, gap = 8 / 25.4 * 96, lw2 = CW - rw - gap, rtop = y;
  T('O dia em resumo', MX, y, 17 * 1.45, 'nr500', 17, 'ink'); let ly = y + 17 * 1.45 + 3 / 25.4 * 96;
  for (const b of d.bullets) { CIRC(MX + 2, ly + 7 + 2, 2, 'leaf'); const h = PARA(b, MX + 10, ly, lw2 - 10, 10 * 1.42, 10, 'ink', 'in400', 'in600'); ly += h + 1.2 / 25.4 * 96; }
  const ih = 36 / 25.4 * 96; COVER(IM.ilust, MX + lw2 + gap, rtop, rw, ih, 0.32, 4, 0.93);
  const cap = PARA([[d.legenda, 0]], MX + lw2 + gap, rtop + ih + 1.5 / 25.4 * 96, rw, 7.5 * 1.35, 7.5, 'mute', 'in400', 'in400') + rtop + ih + 1.5 / 25.4 * 96;
  y = Math.max(ly, cap) + 3 / 25.4 * 96;
  T(d.h2, MX, y + 4, 17 * 1.45, 'nr500', 17, 'ink'); y += 4 + 17 * 1.45 + 2; T(d.lead, MX, y, 9.5 * 1.45, 'in400', 9.5, 'mute'); y += 9.5 * 1.45 + 12;
  // barras
  const nb = d.horas.length, g8 = nb > 12 ? 4 : 8, bwd = (CW - (nb - 1) * g8) / nb, bh = 64, bwrap = bh - 4 - 10 * 1.45 - 8.5 * 1.45, mxv = Math.max(1, ...d.horas.map(h => h.pico));
  d.horas.forEach((h, i) => { const x = MX + i * (bwd + g8), ww = bwd; const hv = Math.max(h.media / mxv * bwrap, h.media > 0 ? 1 : 0.5), hp = h.pico / mxv * bwrap;
    if (h.media >= 0) { R(x + ww * 0.18, y + bwrap - hv, ww * 0.64, hv, 'leaf', { op: 0.85 }); }
    HL(x + ww * 0.08, y + bwrap - Math.max(hp, 0.5), ww * 0.84, 'ink', 1.2, 0.55);
    T(h.media > 0 || h.pico > 0 ? nf(h.media) : '—', x + ww / 2, y + bwrap + 4, 14.5, 'in500', nb > 12 ? 8 : 10, 'ink', { al: 'c' }); T(h.rot, x + ww / 2, y + bwrap + 4 + 14.5, 8.5 * 1.45, 'in400', 8.5, 'mute', { al: 'c' }); });
  y += bh + 10;
  // tabela
  const cols = [{ t: 'Faixa', x: 6, al: 'l' }, { t: 'Ocupação média', x: CW * 0.52, al: 'r' }, { t: 'Pico', x: CW * 0.68, al: 'r' }, { t: 'Hora', x: CW * 0.72, al: 'l' }];
  cols.forEach(c => T(c.t.toUpperCase(), MX + c.x, y + 6, 8.5 * 1.45, 'in500', 8.5, 'mute', { ls: 0.595, al: c.al })); y += 6 + 8.5 * 1.45 + 6; HL(MX, y + 0.5, CW, 'ink', 1); y += 1;
  for (const r of d.faixas) { const rh = 2.5 * 2 + 13 * 1.45;
    T(r.rot, MX + 6, y + 2.5, 13 * 1.45, 'in500', 11, 'ink'); T(nf(r.media), MX + CW * 0.52, y + 2.5, 13 * 1.45, 'in400', 13, 'ink', { al: 'r' }); T(nf(r.pico), MX + CW * 0.68, y + 2.5, 13 * 1.45, 'in400', 13, 'ink', { al: 'r' }); T(r.hora, MX + CW * 0.72, y + 2.5, 11 * 1.45, 'in400', 11, 'mute');
    y += rh; HL(MX, y + 0.5, CW, 'line', 1); y += 1; }
  y += 12; PARA([[d.nota, 0]], MX, y, 150 / 25.4 * 96, 8.8 * 1.45, 8.8, 'mute', 'in400', 'in400');

  // ============ PÁGINA 2 ============
  y = cabeca('Onde estiveram', d.sub2, 2, true);
  const mh = 72 / 25.4 * 96; y += 14; const mx0 = MX, mw = CW;
  COVER(IM.mapa, mx0, y, mw, mh, 0.5, 4, 0.78); pg.pushOperators(L.pushGraphicsState(), ...RRpath(mx0, y, mw, mh, 4), L.endPath(), L.popGraphicsState());
  R(mx0, y, mw, mh, 'line', { fill: false, bc: 'line', bw: 1 });
  for (const p of d.pins) { const cx = mx0 + p.x / 100 * mw, cy = y + p.y / 100 * mh; const em = nf(p.v), ew = wd(em, 'in600', 9) + 8, eh = 9 * 1.45, tot = 20 + 2 + eh, top = cy - tot / 2;
    CIRC(cx, top + 10, 11.5, '#ffffff', { op: 0.9 }); CIRC(cx, top + 10, 10, 'ink'); T(p.n, cx, top + 10 - 8.5 * 1.45 / 2, 8.5 * 1.45, 'in600', 8.5, '#ffffff', { al: 'c' });
    R(cx - ew / 2, top + 22, ew, eh, '#ffffff', { op: 0.92 }); T(em, cx, top + 22, eh, 'in600', 9, 'ink', { al: 'c' }); }
  y += mh + 16;
  CIRC(MX + 4, y + 6, 4, 'ink'); T('Postos 01–07', MX + 14, y, 9.5 * 1.45, 'in400', 9.5, 'ink'); let lx = MX + 14 + wd('Postos 01–07', 'in400', 9.5) + 16;
  T('7 zonas (uma por posto) · ocupação média nas últimas 24 horas', lx, y, 9.5 * 1.45, 'in400', 9.5, 'mute'); y += 9.5 * 1.45 + 12;
  // tabela de zonas
  const zc = d.zonasCol, n = zc.length, cw1 = 78, cw2 = 40, cwz = (CW - cw1 - cw2) / n;
  T('FAIXA', MX + 6, y + 6, 12.3, 'in500', 8.5, 'mute', { ls: 0.595 }); T('TOTAL', MX + cw1 + 6, y + 6, 12.3, 'in500', 8.5, 'mute', { ls: 0.595 });
  zc.forEach((z, i) => { const x = MX + cw1 + cw2 + i * cwz + 6; T(z.nome.toUpperCase(), x, y + 6, 12.3, 'in500', 8.5, 'mute', { ls: 0.595 }); T(z.cod, x, y + 6 + 12.3, 7.5 * 1.45, 'in400', 7.5, 'leaf', { ls: 0.3 }); });
  y += 6 + 12.3 + 10.9 + 6; HL(MX, y + 0.5, CW, 'ink', 1); y += 1;
  for (const r of d.faixasZ) { const rh = 6 * 2 + 15 * 1.45;
    T(r.rot, MX + 6, y + 6, 9.5 * 1.45, 'in500', 9.5, 'ink'); T(nf(r.total), MX + cw1 + 6, y + 6, 15 * 1.45, 'nr400', 15, 'ink');
    r.z.forEach((v, i) => T(nf(v), MX + cw1 + cw2 + i * cwz + 6, y + 6, 12 * 1.45, 'in500', 12, 'ink')); y += rh; HL(MX, y + 0.5, CW, 'line', 1); y += 1; }
  y += 14; PARA([[d.nota2, 0]], MX, y, 150 / 25.4 * 96, 8.8 * 1.45, 8.8, 'mute', 'in400', 'in400');
  return await doc.save();
}
