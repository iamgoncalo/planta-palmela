// calc_dia.js · Planta Smart Homes · usado pela pagina do dia (browser) e pelo gerador (GitHub Actions). Hora de Lisboa.
// Entrada: serie por minuto da plataforma (/serie: mesmos numeros do cabecalho, ja com as regras do admin). Nada e inventado.
(function (G) {
  var ABRE = { util: [13, 19], fds: [10, 19] };
  var DIAS_FDS = { '2026-12-05': 1, '2026-12-06': 1, '2026-12-08': 1, '2026-12-12': 1, '2026-12-13': 1, '2026-12-19': 1, '2026-12-20': 1 };   // 08/12 feriado (10h-19h)
  var FAIXAS = [[0, 4], [4, 8], [8, 10], [10, 12], [12, 15], [15, 17], [17, 19], [19, 21], [21, 24]];
  var NOMES = ['Mercado superior', 'Mercado inferior', 'Presépio', 'Rulotes', 'Árvore de Natal', 'Bosque', 'Coreto'];
  function horaLx(ms) { var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)); var g = function (k) { return p.find(function (x) { return x.type === k; }).value; }; return { dia: g('year') + '-' + g('month') + '-' + g('day'), h: +g('hour'), m: +g('minute') }; }
  // modo: 'hoje' (00:00 -> ultima hora completa, sem horas futuras) ou 'completo' (dia fechado)
  function calcular(S, agoraMs, modo) {
    var L = horaLx(agoraMs), hoje = S.dia === L.dia, corte = (modo === 'hoje' && hoje) ? L.h : 24;
    var mins = (S.minutos || []).filter(function (r) { return +r[0].slice(0, 2) < corte; });
    var ab = DIAS_FDS[S.dia] ? ABRE.fds : ABRE.util;
    var horas = [];
    for (var h = 0; h < corte; h++) { var hs = mins.filter(function (r) { return +r[0].slice(0, 2) === h; }); if (!hs.length) { horas.push(null); continue; }
      var z = [0, 0, 0, 0, 0, 0, 0]; hs.forEach(function (r) { for (var i = 0; i < 7; i++) z[i] += r[2 + i]; });
      horas.push({ h: h, media: Math.round(hs.reduce(function (a, r) { return a + r[1]; }, 0) / hs.length), pico: Math.max.apply(null, hs.map(function (r) { return r[1]; })), zonas: z.map(function (v) { return Math.round(v / hs.length); }), n: hs.length }); }
    var fx = FAIXAS.map(function (f) { var hs = mins.filter(function (r) { var hh = +r[0].slice(0, 2); return hh >= f[0] && hh < f[1]; }); if (!hs.length) return { a: f[0], b: f[1], media: null, pico: null, visitas: null };
      var pm = hs.reduce(function (a, r) { return a + r[1]; }, 0), aberto = hs.filter(function (r) { var hh = +r[0].slice(0, 2); return hh >= ab[0] && hh < ab[1]; });
      var pmA = aberto.reduce(function (a, r) { return a + r[1]; }, 0);
      return { a: f[0], b: f[1], media: Math.round(pm / hs.length), pico: Math.max.apply(null, hs.map(function (r) { return r[1]; })), visitas: aberto.length ? Math.round(pmA / 45 / 1.15) : null }; });
    var abertos = mins.filter(function (r) { var hh = +r[0].slice(0, 2); return hh >= ab[0] && hh < ab[1]; }), base = abertos.length ? abertos : mins;
    var pmAb = abertos.reduce(function (a, r) { return a + r[1]; }, 0);
    // Visitantes = pessoas-minuto no horario de abertura / permanencia / reentrada (regra «Permanencia e reentrada»: 30 min, x1,15); intervalo 30-60 min, central 45
    var vis = abertos.length ? { min: Math.round(pmAb / 60 / 1.15), central: Math.round(pmAb / 45 / 1.15), max: Math.round(pmAb / 30 / 1.15) } : null;
    var pico = null; mins.forEach(function (r) { if (!pico || r[1] > pico.v) pico = { v: r[1], hora: r[0] }; });
    var zs = [0, 0, 0, 0, 0, 0, 0]; base.forEach(function (r) { for (var i = 0; i < 7; i++) zs[i] += r[2 + i]; });
    var zonas = zs.map(function (v, i) { return { id: '0' + (i + 1), nome: NOMES[i], media: base.length ? Math.round(v / base.length) : 0 }; });
    var media = base.length ? Math.round(base.reduce(function (a, r) { return a + r[1]; }, 0) / base.length) : null;
    return { dia: S.dia, hoje: hoje, modo: hoje && modo === 'hoje' ? 'hoje' : 'completo', corte: corte, ate_hora: hoje && modo === 'hoje' ? (corte < 10 ? '0' : '') + corte + ':00' : '24:00', abre: ab, horas: horas, faixas: fx, visitas: vis, pico: pico, media: media, zonas: zonas, n_min: mins.length };
  }

  // Texto simples do dia (público). Só usa números da série (= cabeçalho) e dos relatórios anteriores publicados.
  var SEMN = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  function tipoDia(d) { return DIAS_FDS[d] ? (d === '2026-12-08' ? 'feriado' : 'fds') : 'util'; }
  function hh(h) { return (h < 10 ? '0' : '') + h + 'h'; }
  function narrativa(S, C, agoraMs) {
    var L = horaLx(agoraMs), out = [], ult = (S.minutos || [])[(S.minutos || []).length - 1];
    var zs = C.zonas.slice().sort(function (a, b) { return b.media - a.media; }), zt = zs.reduce(function (a, z) { return a + z.media; }, 0);
    var hsAb = C.horas.filter(function (h) { return h && h.h >= C.abre[0] && h.h < C.abre[1]; }), hTop = hsAb.slice().sort(function (a, b) { return b.media - a.media; })[0];
    var antes = C.hoje && L.h < C.abre[0];
    if (C.hoje && ult) out.push('Agora (' + ult[0].replace(':', 'h') + '): ' + ult[1] + ' pessoas no recinto.');
    if (antes) {
      var hs = C.horas.filter(Boolean), mov = hs.filter(function (h) { return h.media >= 3; })[0];
      out.push('O recinto abre às ' + C.abre[0] + 'h00. ' + (mov ? 'Desde as ' + hh(mov.h) + ' há movimento de preparação' : 'Madrugada calma') + (C.pico ? ', com um máximo de ' + C.pico.v + ' pessoas às ' + C.pico.hora.replace(':', 'h') + ' (até às ' + C.ate_hora.replace(':', 'h') + ')' : '') + '.');
    } else if (C.visitas) {
      out.push((C.modo === 'hoje' ? 'Desde a abertura (' + C.abre[0] + 'h00) até às ' + C.ate_hora.replace(':', 'h') + ': ' : 'No horário de abertura: ') + 'entre ' + C.visitas.min + ' e ' + C.visitas.max + ' visitas estimadas (≈ ' + C.visitas.central + ').');
      if (C.pico) out.push('Momento de maior afluência: ' + C.pico.v + ' pessoas em simultâneo às ' + C.pico.hora.replace(':', 'h') + (hTop ? '; a hora mais forte foi das ' + hh(hTop.h) + ' às ' + hh(hTop.h + 1) + ' (média de ' + hTop.media + ').' : '.'));
    }
    if (zs[0] && zt > 0) out.push('Zonas mais procuradas: ' + zs[0].nome + ' (' + Math.round(zs[0].media / zt * 100) + ' %)' + (zs[1] && zs[1].media > 0 ? ' e ' + zs[1].nome + ' (' + Math.round(zs[1].media / zt * 100) + ' %)' : '') + '.');
    var prev = (S.prev || []).filter(function (p) { return p.dia < S.dia; }), mesmo = prev.filter(function (p) { return tipoDia(p.dia) === tipoDia(S.dia); });
    var ref = mesmo[mesmo.length - 1];
    if (ref) { var t = new Date(ref.dia + 'T12:00:00Z'); out.push('Comparação: no último dia ' + (tipoDia(S.dia) === 'util' ? 'útil' : 'de fim de semana') + ' (' + SEMN[t.getUTCDay()] + ', ' + t.getUTCDate() + '/12) houve entre ' + ref.min + ' e ' + ref.max + ' visitas, com pico de ' + ref.pico + ' pessoas às ' + String(ref.hora_pico).replace(':', 'h') + '.'); }
    if (C.visitas && mesmo.length && C.modo === 'completo') { var m = Math.round(mesmo.reduce(function (a, p) { return a + p.visitas_central; }, 0) / mesmo.length), d = Math.round((C.visitas.central - m) / m * 100); out.push('Face à média dos dias semelhantes (≈ ' + m + ' visitas): ' + (d >= 0 ? '+' : '') + d + ' %.'); }
    return out;
  }
  G.PalmelaDia = { calcular: calcular, horaLx: horaLx, NOMES: NOMES, narrativa: narrativa, tipoDia: tipoDia };
})(typeof window !== 'undefined' ? window : globalThis);
