(function () {
  var S = JSON.parse(document.getElementById('dados').textContent), PD = window.PalmelaDia, $ = function (i) { return document.getElementById(i); };
  var hojeLx = PD.horaLx(Date.now()).dia, eHoje = S.dia === hojeLx, modo = eHoje ? 'hoje' : 'completo';
  function cor(v, mx) { var a = mx > 0 ? v / mx : 0; return 'background:rgba(95,138,85,' + (0.08 + 0.55 * a).toFixed(2) + ')'; }
  function render() {
    var C = PD.calcular(S, Date.now(), modo);
    [].forEach.call(document.querySelectorAll('#md button'), function (b) { b.className = b.getAttribute('data-m') === C.modo ? 'on' : ''; b.disabled = (b.getAttribute('data-m') === 'completo' && eHoje) || (b.getAttribute('data-m') === 'hoje' && !eHoje); });
    $('mdn').textContent = C.modo === 'hoje' ? 'Hoje, das 00:00 às ' + C.ate_hora + ' (último minuto disponível, hora de Lisboa). O dia completo fica disponível depois da meia-noite.' : 'Dia completo, das 00:00 às 24:00 (hora de Lisboa).';
    $('hv').textContent = C.visitas ? C.visitas.min + ' – ' + C.visitas.max : (C.antes_abertura ? '0' : 'Sem cobertura');
    $('hu').textContent = C.visitas ? 'valor central ≈ ' + C.visitas.central : (C.antes_abertura ? 'o recinto abre às ' + C.abre[0] + ':00' : 'Cobertura incompleta na abertura');
    $('kp1').textContent = C.pico ? C.pico.v : '—'; $('kp1u').textContent = C.pico ? 'às ' + C.pico.hora.replace(':', 'h') : ''; $('kp2').textContent = C.media == null ? '—' : C.media;
    var bands = C.faixas.filter(function(f){return f.media !== null;});
    var mx = Math.max.apply(null, [1].concat(bands.map(function (f) { return f.media || 0; })));
    $('lb').innerHTML = bands.map(function(f){ return '<span>'+String(f.a).padStart(2,'0')+'<br>'+String(f.b%24).padStart(2,'0')+'</span>'; }).join('');
    $('ch').innerHTML = bands.map(function (f) { return '<div><em>' + (f.media ?? '') + '</em><i style="height:' + Math.max(1, Math.round((f.media || 0) / mx * 100)) + '%"></i></div>'; }).join('');
    var zt = C.zonas.slice().sort(function (a, b) { return b.media - a.media; })[0], zs = C.zonas.reduce(function (a, z) { return a + z.media; }, 0);
    $('sm').innerHTML = '<p>' + (C.visitas ? 'Entre ' + C.visitas.min + ' e ' + C.visitas.max + ' visitas estimadas' : (C.antes_abertura ? '0 visitas no horário de abertura' : 'Cobertura incompleta na abertura')) + (C.pico ? ', com pico de ' + C.pico.v + ' pessoas às ' + C.pico.hora.replace(':', 'h') : '') + '.</p>' + (zt && zs > 0 ? '<p>Zona mais procurada: ' + zt.nome + ' (' + Math.round(zt.media / zs * 100) + ' % da ocupação).</p>' : '');
    var hs = C.horas.filter(Boolean), mz = Math.max.apply(null, [1].concat(hs.map(function (h) { return Math.max.apply(null, h.zonas); })));
    $('hz').innerHTML = hs.length ? '<table><thead><tr><th>Hora</th><th>Total</th><th>01</th><th>02</th><th>03</th><th>04</th><th>05</th><th>06</th><th>07</th></tr></thead><tbody>' + hs.slice().reverse().map(function (h) { return '<tr><td>' + (h.h < 10 ? '0' : '') + h.h + 'h</td><td class="t">' + h.media + '</td>' + h.zonas.map(function (v) { return '<td><i style="' + cor(v, mz) + '">' + v + '</i></td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table><p class="nt">01 Mercado superior · 02 Mercado inferior · 03 Presépio · 04 Rulotes · 05 Árvore de Natal · 06 Bosque · 07 Coreto. Mais recente em cima.</p>' : '<p class="nt">Ainda sem uma hora completa.</p>';
    var zm = Math.max.apply(null, [1].concat(C.zonas.map(function (z) { return z.media; })));
    $('zc').textContent = 'Ocupação média por zona (pessoas)' + (C.modo === 'hoje' ? ' · até às ' + C.ate_hora : '');
    $('zl').innerHTML = C.zonas.map(function (z) { return '<div class="zr"><span><b style="font-weight:600">' + z.id + '</b> ' + z.nome + '</span><div><i style="width:' + Math.round(z.media / zm * 100) + '%"></i></div><b>' + (C.n_min ? z.media : 'Sem dados') + '</b></div>'; }).join('');
  }
  [].forEach.call(document.querySelectorAll('#md button'), function (b) { b.onclick = function () { if (!b.disabled) { modo = b.getAttribute('data-m'); render(); } }; });
  function atualizar() { fetch('../dados/serie_' + S.dia + '.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.minutos && j.minutos.length >= (S.minutos || []).length) S = j; render(); }).catch(render); }
  render(); atualizar(); if (eHoje) setInterval(atualizar, 5 * 60e3);
})();
