(function () {
  var S = JSON.parse(document.getElementById('dados').textContent), PD = window.PalmelaDia, $ = function (i) { return document.getElementById(i); };
  var PDF = /[?&]pdf=1/.test(location.search); if (PDF) document.body.className += ' pdf';
  var hojeLx = PD.horaLx(Date.now()).dia, eHoje = S.dia === hojeLx, modo = eHoje ? 'hoje' : 'completo';
  function cor(v, mx) { var a = mx > 0 ? v / mx : 0; return 'background:rgba(95,138,85,' + (0.08 + 0.55 * a).toFixed(2) + ')'; }
  function barras(it, alt) { var mx = Math.max.apply(null, [1].concat(it.map(function (x) { return x.v || 0; })));
    return '<div class="ch" style="height:' + alt + 'px">' + it.map(function (x) { return '<div title="' + x.l + '"><em>' + (x.e != null ? x.e : '') + '</em><i class="' + (x.c || '') + '" style="height:' + Math.max(1, Math.round((x.v || 0) / mx * 100)) + '%"></i></div>'; }).join('') + '</div><div class="lb">' + it.map(function (x) { return '<span>' + (x.s || '') + '</span>'; }).join('') + '</div>'; }
  function render() {
    var C = PD.calcular(S, Date.now(), modo);
    [].forEach.call(document.querySelectorAll('#md button'), function (b) { b.className = b.getAttribute('data-m') === C.modo ? 'on' : ''; b.disabled = (b.getAttribute('data-m') === 'completo' && eHoje) || (b.getAttribute('data-m') === 'hoje' && !eHoje); });
    $('mdn').textContent = C.modo === 'hoje' ? 'Hoje até às ' + C.ate_hora.replace(':', 'h') + ' (última hora completa, hora de Lisboa). Dia completo depois da meia-noite.' : 'Dia completo, 00h–24h (hora de Lisboa).';
    var ult = (S.minutos || [])[(S.minutos || []).length - 1];
    $('k1').textContent = C.visitas ? C.visitas.min + '–' + C.visitas.max : '—'; $('k1u').textContent = C.visitas ? 'visitas estimadas' : 'abre às ' + C.abre[0] + 'h00';
    $('k2').textContent = C.pico ? C.pico.v : '—'; $('k2u').textContent = C.pico ? 'pico às ' + C.pico.hora.replace(':', 'h') : 'pico';
    $('k3').textContent = eHoje && ult ? ult[1] : (C.media == null ? '—' : C.media); $('k3u').textContent = eHoje && ult ? 'agora (' + ult[0].replace(':', 'h') + ')' : 'média em simultâneo';
    $('sm').innerHTML = PD.narrativa(S, C, Date.now()).map(function (t) { return '<p>' + t + '</p>'; }).join('');
    // por hora: gráfico + tabela zona x hora
    var hs = C.horas.filter(Boolean);
    $('gh').innerHTML = barras(C.horas.map(function (h, i) { return { v: h ? h.media : 0, e: h && h.media ? h.media : '', s: i % 3 === 0 ? (i < 10 ? '0' : '') + i : '', c: i >= C.abre[0] && i < C.abre[1] ? 'ab' : '', l: i + 'h' }; }), 92);
    var mz = Math.max.apply(null, [1].concat(hs.map(function (h) { return Math.max.apply(null, h.zonas); })));
    var hsv = hs.filter(function (h) { return h.media > 0 || h.h >= C.abre[0]; }).slice(-8).reverse();
    $('hz').innerHTML = hsv.length ? '<table><thead><tr><th>Hora</th><th>Total</th><th>01</th><th>02</th><th>03</th><th>04</th><th>05</th><th>06</th><th>07</th></tr></thead><tbody>' + hsv.map(function (h) { return '<tr><td>' + (h.h < 10 ? '0' : '') + h.h + 'h</td><td class="t">' + h.media + '</td>' + h.zonas.map(function (v) { return '<td><i style="' + cor(v, mz) + '">' + v + '</i></td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' : '<p class="nt">Ainda sem uma hora completa.</p>';
    // zonas
    var zt = C.zonas.reduce(function (a, z) { return a + z.media; }, 0), zm = Math.max.apply(null, [1].concat(C.zonas.map(function (z) { return z.media; })));
    $('zl').innerHTML = C.zonas.slice().sort(function (a, b) { return b.media - a.media; }).map(function (z) { return '<div class="zr"><span><b style="font-weight:600">' + z.id + '</b> ' + z.nome + '</span><div><i style="width:' + Math.round(z.media / zm * 100) + '%"></i></div><b>' + z.media + '</b><small>' + (zt > 0 ? Math.round(z.media / zt * 100) + ' %' : '') + '</small></div>'; }).join('');
    // dias
    var prev = (S.prev || []).filter(function (p) { return p.dia < S.dia; }), it = prev.map(function (p) { return { v: p.visitas_central, e: p.visitas_central, s: p.dia.slice(8) + '/12', l: p.dia, c: PD.tipoDia(p.dia) !== 'util' ? 'fd' : '' }; });
    if (C.visitas) it.push({ v: C.visitas.central, e: C.visitas.central, s: S.dia.slice(8) + '/12', c: 'hj', l: S.dia });
    $('gd').innerHTML = barras(it, 92) + '<table class="dt"><thead><tr><th>Dia</th><th>Visitas</th><th>Pico</th></tr></thead><tbody>' + prev.slice().reverse().map(function (p) { return '<tr><td>' + p.dia.slice(8) + '/12 · ' + (PD.tipoDia(p.dia) === 'util' ? 'útil' : PD.tipoDia(p.dia) === 'feriado' ? 'feriado' : 'fim de semana') + '</td><td>' + p.min + '–' + p.max + '</td><td>' + p.pico + ' às ' + String(p.hora_pico).replace(':', 'h') + '</td></tr>'; }).join('') + '</tbody></table>' + (C.visitas ? '' : '<p class="nt">Hoje entra no gráfico depois da abertura.</p>');
  }
  [].forEach.call(document.querySelectorAll('#md button'), function (b) { b.onclick = function () { if (!b.disabled) { modo = b.getAttribute('data-m'); render(); } }; });
  function atualizar() { if (PDF || location.protocol === 'file:') { render(); return; } fetch('../dados/serie_' + S.dia + '.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.minutos && j.minutos.length >= (S.minutos || []).length) { j.prev = S.prev; S = j; } render(); }).catch(render); }
  render(); atualizar(); if (eHoje && !PDF) setInterval(atualizar, 5 * 60e3);
})();
