// calc_dia.js · Planta Smart Homes · usado pela pagina do dia (browser) e pelo gerador (GitHub Actions). Hora de Lisboa.
// Entrada: serie por minuto da plataforma (/serie: mesmos numeros do cabecalho, ja com as regras do admin). Nada e inventado.
(function (G) {
  var ABRE = { util: [13, 19], fds: [10, 19] };
  var DIAS_FDS = { '2026-12-05': 1, '2026-12-06': 1, '2026-12-08': 1, '2026-12-12': 1, '2026-12-13': 1, '2026-12-19': 1, '2026-12-20': 1 };   // 08/12 feriado (10h-19h)
  var FAIXAS = [[0, 4], [4, 8], [8, 10], [10, 12], [12, 15], [15, 17], [17, 19], [19, 21], [21, 24]];
  var NOMES = ['Mercado superior', 'Mercado inferior', 'Presépio', 'Rulotes', 'Árvore de Natal', 'Bosque', 'Coreto'];
  function horaLx(ms) { var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)); var g = function (k) { return p.find(function (x) { return x.type === k; }).value; }; return { dia: g('year') + '-' + g('month') + '-' + g('day'), h: +g('hour'), m: +g('minute') }; }
  // modo: 'hoje' (00:00 até ao último minuto disponível no instante consultado) ou 'completo' (dia fechado)
  function calcular(S, agoraMs, modo) {
    var L = horaLx(agoraMs), hoje = S.dia === L.dia, corte = (modo === 'hoje' && hoje) ? L.h : 24;
    var parcial = modo === 'hoje' && hoje;
    var ab = DIAS_FDS[S.dia] ? ABRE.fds : ABRE.util;
    var cutoff = String(L.h).padStart(2, '0') + ':' + String(L.m).padStart(2, '0');
    var dated = (S.minutos || []).filter(function(r) {
      return Array.isArray(r) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r[0]) &&
        (!parcial || r[0] <= cutoff);
    });
    var ultimo = dated.reduce(function(m,r) { return r[0] > m ? r[0] : m; }, '');
    var endMinute = parcial ? (ultimo ? +ultimo.slice(0,2)*60 + +ultimo.slice(3) + 1 : 0) : 1440;
    corte = Math.ceil(endMinute/60);
    var counts = new Map();
    dated.forEach(function(r) { counts.set(r[0], (counts.get(r[0]) || 0) + 1); });
    var mins = dated.filter(function(r) {
      return counts.get(r[0]) === 1 && r.length === 9 && r.slice(1).every(function(x){return Number.isSafeInteger(x) && x >= 0;}) &&
        r[1] === r.slice(2).reduce(function(a,b){return a+b;},0);
    });
    function visits(pm, dwell) {
      return Math.ceil(pm * 100 / (dwell * 115));
    }
    function expected(a,b) { return Math.max(0, Math.min(endMinute,b*60,ab[1]*60) - Math.max(a,ab[0])*60); }
    var horas = [];
    for (var h = 0; h < corte; h++) { var hs = mins.filter(function (r) { return +r[0].slice(0, 2) === h; }); if (!hs.length) { horas.push(null); continue; }
      var z = [0, 0, 0, 0, 0, 0, 0]; hs.forEach(function (r) { for (var i = 0; i < 7; i++) z[i] += r[2 + i]; });
      horas.push({ h: h, media: Math.round(hs.reduce(function (a, r) { return a + r[1]; }, 0) / hs.length), pico: Math.max.apply(null, hs.map(function (r) { return r[1]; })), zonas: z.map(function (v) { return Math.round(v / hs.length); }), n: hs.length }); }
    var fx = FAIXAS.map(function (f) { var hs = mins.filter(function (r) { var hh = +r[0].slice(0, 2); return hh >= f[0] && hh < f[1]; }); if (!hs.length) return { a: f[0], b: f[1], media: null, pico: null, visitas: null };
      var pm = hs.reduce(function (a, r) { return a + r[1]; }, 0), aberto = hs.filter(function (r) { var hh = +r[0].slice(0, 2); return hh >= ab[0] && hh < ab[1]; });
      var pmA = aberto.reduce(function (a, r) { return a + r[1]; }, 0);
      return { a: f[0], b: f[1], media: Math.round(pm / hs.length), pico: Math.max.apply(null, hs.map(function (r) { return r[1]; })), visitas: aberto.length && aberto.length === expected(f[0],f[1]) ? visits(pmA,45) : null }; });
    var abertos = mins.filter(function (r) { var hh = +r[0].slice(0, 2); return hh >= ab[0] && hh < ab[1]; }), base = abertos.length ? abertos : mins;
    var pmAb = abertos.reduce(function (a, r) { return a + r[1]; }, 0);
    // Visitantes = pessoas-minuto no horario de abertura / permanencia / reentrada (regra «Permanencia e reentrada»: 30 min, x1,15); intervalo 30-60 min, central 45
    var vis = abertos.length && abertos.length === expected(0,24) ? { min: visits(pmAb,60), central: visits(pmAb,45), max: visits(pmAb,30) } : null;
    var pico = null; mins.forEach(function (r) { if (!pico || r[1] > pico.v) pico = { v: r[1], hora: r[0] }; });
    var zs = [0, 0, 0, 0, 0, 0, 0]; base.forEach(function (r) { for (var i = 0; i < 7; i++) zs[i] += r[2 + i]; });
    var zonas = zs.map(function (v, i) { return { id: '0' + (i + 1), nome: NOMES[i], media: base.length ? Math.round(v / base.length) : 0 }; });
    var media = base.length ? Math.round(base.reduce(function (a, r) { return a + r[1]; }, 0) / base.length) : null;
    var antesAbertura = parcial && !!ultimo && Number(ultimo.slice(0, 2)) < ab[0];
    return { minutos_validos: mins, antes_abertura: antesAbertura, dia: S.dia, hoje: hoje, modo: hoje && modo === 'hoje' ? 'hoje' : 'completo', corte: corte, ate_hora: hoje && modo === 'hoje' ? (ultimo || '00:00') : '24:00', abre: ab, horas: horas, faixas: fx, visitas: vis, pico: pico, media: media, zonas: zonas, n_min: mins.length };
  }
  G.PalmelaDia = { calcular: calcular, horaLx: horaLx, NOMES: NOMES };
})(typeof window !== 'undefined' ? window : globalThis);
