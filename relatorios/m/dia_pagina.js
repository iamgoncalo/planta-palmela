(function () {
  var S = JSON.parse(document.getElementById('dados').textContent), PD = window.PalmelaDia, $ = function (i) { return document.getElementById(i); };
  var hojeLx = PD.horaLx(Date.now()).dia, eHoje = S.dia === hojeLx, modo = eHoje ? 'hoje' : 'completo';
  var nomes = ['Mercado','Presépio','Rulotes','Árvore de Natal','Bosque','Coreto'], zonaAtiva = 0;
  function mediaZona(rows, i) {
    if (!rows.length) return null;
    return Math.round(rows.reduce(function(sum,r) { return sum + (i === 0 ? r[2] + r[3] : r[i+3]); },0) / rows.length);
  }
  function render() {
    var C = PD.calcular(S, Date.now(), modo);
    [].forEach.call(document.querySelectorAll('#md button'), function (b) { b.className = b.getAttribute('data-m') === C.modo ? 'on' : ''; b.disabled = (b.getAttribute('data-m') === 'completo' && eHoje) || (b.getAttribute('data-m') === 'hoje' && !eHoje); });
    $('mdn').textContent = C.modo === 'hoje' ? 'Hoje, das 00:00 às ' + C.ate_hora + ' (último minuto disponível, hora de Lisboa). O dia completo fica disponível depois da meia-noite.' : 'Dia completo, das 00:00 às 24:00 (hora de Lisboa).';
    $('hv').textContent = C.visitas ? C.visitas.min + ' – ' + C.visitas.max : (C.antes_abertura ? '0' : 'Sem cobertura');
    $('hu').textContent = C.visitas ? 'valor central ≈ ' + C.visitas.central : (C.antes_abertura ? 'o recinto abre às ' + C.abre[0] + ':00' : 'Cobertura incompleta na abertura');
    $('kp1').textContent = C.pico ? C.pico.v : '—'; $('kp1u').textContent = C.pico ? 'às ' + C.pico.hora.replace(':', 'h') : ''; $('kp2').textContent = C.media == null ? '—' : C.media;
    var bands = C.faixas.filter(function(f){return f.media !== null;});
    var mx = Math.max.apply(null, [1].concat(bands.map(function (f) { return f.media || 0; })));
    document.querySelector('.lb').innerHTML = bands.map(function(f){ return '<span>'+String(f.a).padStart(2,'0')+'<br>'+String(f.b%24).padStart(2,'0')+'</span>'; }).join('');
    $('ch').innerHTML = bands.map(function (f) { return '<div><em>' + (f.media ?? '') + '</em><i style="height:' + Math.max(1, Math.round((f.media || 0) / mx * 100)) + '%"></i></div>'; }).join('');
    var horas = C.horas.filter(Boolean), rows = C.minutos_validos;
    var abertura = rows.filter(function(r){ var h = +r[0].slice(0,2); return h >= C.abre[0] && h < C.abre[1]; });
    var amostra = abertura.length ? abertura : rows;
    var medias = nomes.map(function(n,i){ return mediaZona(amostra,i); });
    var maximo = Math.max.apply(null,[1].concat(medias));
    $('sm').textContent = (C.visitas ? 'Entre '+C.visitas.min+' e '+C.visitas.max+' visitas estimadas' : C.antes_abertura ? '0 visitas no horário de abertura' : 'Cobertura incompleta na abertura')+(C.pico ? ', com pico de '+C.pico.v+' pessoas às '+C.pico.hora : '')+'.';
    $('zc').textContent = 'Pessoas presentes em média · '+(abertura.length ? 'durante a abertura' : 'período observado');
    $('zl').innerHTML = nomes.map(function(n,i){ return '<div class="zr"><span>'+n+'</span><div><i style="width:'+Math.round(medias[i]/maximo*100)+'%"></i></div><b>'+(medias[i] ?? 'Sem dados')+'</b></div>'; }).join('')+'<p class="nt">Mercado reúne os postos superior e inferior. Cada média é arredondada separadamente.</p>';
    function porHora() {
      var selector = '<label>Zona <select id="zona-hora">'+nomes.map(function(n,i){return '<option value="'+i+'"'+(i===zonaAtiva?' selected':'')+'>'+n+'</option>';}).join('')+'</select></label>';
      $('hz').innerHTML = selector+'<table><thead><tr><th>Período</th><th>'+nomes[zonaAtiva]+'</th><th>Recinto inteiro</th></tr></thead><tbody>'+horas.slice().reverse().map(function(h){
        var grupo=rows.filter(function(r){return +r[0].slice(0,2)===h.h;});
        return '<tr><td>'+grupo[0][0]+'–'+grupo[grupo.length-1][0]+'</td><td>'+mediaZona(grupo,zonaAtiva)+'</td><td>'+h.media+'</td></tr>';
      }).join('')+'</tbody></table>';
      $('zona-hora').onchange=function(){zonaAtiva=+this.value;porHora();};
    }
    porHora();
  }
  [].forEach.call(document.querySelectorAll('#md button'), function (b) { b.onclick = function () { if (!b.disabled) { modo = b.getAttribute('data-m'); render(); } }; });
  function atualizar() { fetch('../dados/serie_' + S.dia + '.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.minutos && j.minutos.length >= (S.minutos || []).length) S = j; render(); }).catch(render); }
  render(); atualizar(); if (eHoje) setInterval(atualizar, 5 * 60e3);
})();
