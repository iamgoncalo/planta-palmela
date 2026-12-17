// Dados e textos do relatório PDF (PT-PT) a partir das linhas da /serie: [{ M (ms), total, z: [7 zonas] }]
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const FMT = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric', hour12: false });
export function lx(ms) { const q = FMT.formatToParts(new Date(ms)), g = k => (q.find(x => x.type === k) || {}).value; return { d: g('day'), mo: g('month'), y: g('year'), h: g('hour') === '24' ? '00' : g('hour'), m: g('minute') }; }
const hm = ms => { const p = lx(ms); return p.h + 'h' + p.m; };
const nf = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const ZN = ['Mercado superior', 'Mercado inferior', 'Presépio / Pai Natal', 'Rulotes', 'Árvore de Natal', 'Bosque', 'Coreto / Palco / Tenda'];
const ZNL = ['Mercado superior (01)', 'Mercado inferior (02)', 'Presépio / Pai Natal (03)', 'Rulotes (04)', 'Árvore de Natal (05)', 'Bosque (06)', 'Coreto (07)'];
const ZCOL = [['Mercado', '01 · superior'], ['Mercado', '02 · inferior'], ['Presépio', '03'], ['Rulotes', '04'], ['Árvore', '05'], ['Bosque', '06'], ['Coreto', '07']];
const PINS = [[10.94, 29.98], [12.70, 78.80], [42.98, 23.14], [64.47, 61.47], [83.03, 41.45], [67.40, 30.95], [39.77, 56.55]];
const dia = ms => { const p = lx(ms); return Number(p.d) + ' de ' + MESES[Number(p.mo) - 1]; };
const diaCurto = ms => { const p = lx(ms); return p.d + '/' + p.mo; };
// tipo: '24h' | 'hoje' | 'dia'; o: { tipo, agora (ms), corte (ms|null) }
export function documento(lin, o) {
  const ult = lin[lin.length - 1], P0 = lin[0].M, tipo = o.tipo;
  const pk = lin.reduce((a, b) => (b.total > a.total ? b : a), lin[0]);
  const media = lin.reduce((s, x) => s + x.total, 0) / lin.length;
  const hb = new Map(); for (const x of lin) { const k = Math.floor(x.M / 3600e3); if (!hb.has(k)) hb.set(k, []); hb.get(k).push(x); }
  const horas = [...hb.entries()].sort((a, b) => a[0] - b[0]).map(([k, a]) => ({ k, rot: lx(k * 3600e3).h, media: a.reduce((s, v) => s + v.total, 0) / a.length, pico: Math.max(...a.map(v => v.total)), n: a.length }));
  const cheias = horas.filter(h => h.n >= 30), hmax = cheias.reduce((a, b) => (b.media > a.media ? b : a), cheias[0] || horas[0]), hmin = cheias.reduce((a, b) => (b.media < a.media ? b : a), cheias[0] || horas[0]);
  const bl = new Map(); for (const x of lin) { const k = Math.floor(x.M / 10800e3); if (!bl.has(k)) bl.set(k, []); bl.get(k).push(x); }
  const bloco = [...bl.entries()].sort((a, b) => a[0] - b[0]).map(([k, a]) => { const ini = a[0].M, fim = a[a.length - 1].M + 60e3, pb = a.reduce((p, q) => (q.total > p.total ? q : p), a[0]), li = lx(ini), lf = lx(fim);
    return { rot: li.h + ':' + li.m + '–' + lf.h + ':' + lf.m, media: a.reduce((s, v) => s + v.total, 0) / a.length, pico: pb.total, hora: hm(pb.M), z: [0, 1, 2, 3, 4, 5, 6].map(i => a.reduce((s, v) => s + v.z[i], 0) / a.length) }; });
  const zmedia = [0, 1, 2, 3, 4, 5, 6].map(i => lin.reduce((s, v) => s + v.z[i], 0) / lin.length);
  const zt = zmedia.indexOf(Math.max(...zmedia)), zagora = ult.z.indexOf(Math.max(...ult.z));
  const h0 = Number(lx(o.agora).h), antes = tipo !== 'dia' && h0 < 13;
  const win = tipo === '24h' ? 'últimas 24 horas' : tipo === 'hoje' ? 'hoje' : 'dia';
  const pkd = diaCurto(pk.M) === diaCurto(ult.M) ? '' : ' de ' + diaCurto(pk.M);
  const B = [];
  B.push([['Às ' + hm(ult.M) + ': ', 0], [nf(ult.total) + ' pessoas', 1], [' no recinto (hora de Lisboa).', 0]]);
  B.push([['Pico simultâneo de ', 0], [nf(pk.total) + ' pessoas', 1], [' às ' + hm(pk.M) + pkd + '; ocupação média de ', 0], [nf(media), 1], [' pessoas no período.', 0]]);
  B.push([['Zona mais cheia agora: ', 0], [ZNL[zagora] + ', ' + nf(ult.z[zagora]), 1], ['. Maior ocupação média no período: ', 0], [ZN[zt] + ' (' + nf(zmedia[zt]) + ')', 1], ['.', 0]]);
  if (hmax && hmin && horas.length > 1) B.push([['Hora mais cheia ' + hmax.rot + 'h–' + String((Number(hmax.rot) + 1) % 24).padStart(2, '0') + 'h (média ' + nf(hmax.media) + '); mais calma ' + hmin.rot + 'h–' + String((Number(hmin.rot) + 1) % 24).padStart(2, '0') + 'h (média ' + nf(hmin.media) + ').', 0]]);
  if (antes) B.push([['Antes da abertura: o recinto abre às ', 0], ['13h00', 1], ['. Os valores anteriores vêm de montagem e preparação.', 0]]);
  if (o.corte) B.push([['A janela começa às ' + hm(o.corte) + ' de ' + diaCurto(o.corte) + ', a primeira hora com leituras do sistema; antes disso não há contagens.', 0]]);
  const titulo = tipo === '24h' ? 'Últimas 24 horas' : tipo === 'hoje' ? 'Hoje até às ' + hm(ult.M) : (() => { const p = lx(P0); const dt = new Date(Date.UTC(Number(p.y), Number(p.mo) - 1, Number(p.d), 12)); return SEM[dt.getUTCDay()][0].toUpperCase() + SEM[dt.getUTCDay()].slice(1) + ', ' + dia(P0); })();
  const janela = tipo === '24h' ? 'De ' + dia(P0) + ' às ' + hm(P0) + ' a ' + dia(ult.M) + ' às ' + hm(ult.M) + ' · hora de Lisboa' : tipo === 'hoje' ? dia(P0) + ' · das ' + hm(P0) + ' às ' + hm(ult.M) + ' · hora de Lisboa' : o.corte ? dia(P0) + ' · leituras do sistema desde as ' + hm(P0) + ' · hora de Lisboa' : dia(P0) + ' · 00:00–24:00 · hora de Lisboa';
  const ilZ = zt === 6 ? 'coreto' : 'mercado';
  return { titulo, janela, rodape: 'Largo de São João · hora de Lisboa · ' + (tipo === '24h' ? 'últimas 24 horas até ' + diaCurto(ult.M) + ', ' + hm(ult.M) : tipo === 'hoje' ? 'dados até ' + dia(ult.M) + ', ' + hm(ult.M) : o.corte ? dia(P0) + ', dados desde as ' + hm(P0) : 'dia completo, ' + dia(P0) + ', 00:00–24:00'), paginas: 2,
    kpis: [{ t: tipo === 'dia' ? 'No fecho' : 'No recinto agora', v: nf(ult.total), n: 'pessoas às ' + hm(ult.M) }, { t: 'Pico simultâneo', v: nf(pk.total), n: 'às ' + hm(pk.M) + pkd }, { t: 'Ocupação média', v: nf(media), n: 'pessoas em simultâneo, ' + win }],
    bullets: B, legenda: 'Ilustração · gerada por IA · ' + (zt === 6 ? '07 Coreto' : zt <= 1 ? '0' + (zt + 1) + ' Mercado' : '0' + (zt + 1) + ' ' + ZCOL[zt][0]), ilust: ilZ,
    h2: tipo === '24h' ? 'Nas últimas 24 horas' : 'Ao longo do dia', lead: 'Pessoas no recinto por hora (média) · a linha fina marca o pico de ocupação dessa hora.', horas,
    faixas: bloco.map(b => ({ rot: b.rot, media: b.media, pico: b.pico, hora: b.hora })), nota: 'Valores estimados a partir das leituras dos postos e da reconstrução espacial, minuto a minuto, hora de Lisboa. Contagens anónimas; os números são os mesmos que a plataforma mostra no cabeçalho e na série do dia.',
    sub2: dia(P0) + (tipo === '24h' ? ' a ' + dia(ult.M) : '') + ' · distribuição estimada · ocupação média por zona e por posto',
    pins: PINS.map((p, i) => ({ n: String(i + 1).padStart(2, '0'), x: p[0], y: p[1], v: zmedia[i] })), zonasCol: ZCOL.map(z => ({ nome: z[0], cod: z[1] })),
    faixasZ: bloco.map(b => ({ rot: b.rot, total: b.media, z: b.z })), nota2: 'Valores estimados. Total de ocupação = soma das 7 zonas; cada zona mostra a ocupação média da faixa (pessoas em simultâneo). Os mesmos números da /serie da plataforma.' };
}
