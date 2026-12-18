// gerar_relatorios.mjs · Planta Smart Homes · Palmela «Viva o Natal 2026»
// Gera os relatórios públicos do dia a partir da série pública da plataforma (/serie = os mesmos números do cabeçalho, com as regras do admin).
// Corre no GitHub Actions (sem Grok Bot, sem box, sem chaves): node relatorios/gerar_relatorios.mjs [AAAA-MM-DD ...]
// Sem argumentos: o dia de hoje (hora de Lisboa) e, antes das 09:00, também o de ontem (para fechar o «Dia completo»).
// Nunca reescreve os relatórios de 05 a 09/12 (já publicados, com outro método e outra fonte).
import fs from 'fs'; import vm from 'vm'; import path from 'path';
const API = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela';
const RAIZ = path.dirname(new URL(import.meta.url).pathname);   // .../relatorios
const BASE_URL = 'https://iamgoncalo.github.io/planta-palmela/relatorios/';
const ctx = { Intl, console }; ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(RAIZ + '/m/calc_dia.js', 'utf8'), ctx);
const PD = ctx.PalmelaDia;
const agora = Date.now(), L = PD.horaLx(agora);
const ontem = PD.horaLx(agora - 864e5).dia;
let dias = process.argv.slice(2).filter(a => /^\d{4}-\d\d-\d\d$/.test(a));
if (!dias.length) { dias = [L.dia]; if (L.h < 9) dias.unshift(ontem); }
dias = dias.filter(d => d >= '2026-12-10' && d <= '2026-12-23');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const titulo = d => { const t = new Date(d + 'T12:00:00Z'); return SEM[t.getUTCDay()] + ', ' + t.getUTCDate() + ' de ' + MESES[t.getUTCMonth()]; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function serie(dia) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(API + '/serie?dia=' + dia, { headers: { 'cache-control': 'no-cache' } }); if (r.ok) { const j = await r.json(); if (Array.isArray(j.minutos)) return j; } console.log('serie ' + dia + ' HTTP ' + r.status); } catch (e) { console.log('serie ' + dia + ' erro ' + e.message); }
    await new Promise(r => setTimeout(r, 5000 * (i + 1)));
  }
  throw new Error('sem serie para ' + dia);
}
function pdfDia(dia, hoje) {
  return hoje ? 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/relatorio.pdf?dia=' + dia : 'https://iamgoncalo.github.io/planta-palmela/relatorios/pdf/relatorio_' + dia + '.pdf';
}
function pagina(S, C, hoje) {
  const fx = C.faixas.filter(f => f.media !== null), mx = Math.max(1, ...fx.map(f => f.media || 0));
  const ch = fx.map(f => '<div><em>' + (f.media ?? '') + '</em><i style="height:' + Math.max(1, Math.round((f.media || 0) / mx * 100)) + '%"></i></div>').join('');
  const lb = fx.map(f => '<span>' + String(f.a).padStart(2, '0') + '<br>' + String(f.b % 24).padStart(2, '0') + '</span>').join('');
  const dados = JSON.stringify(S).replace(/</g, '\\u003c');
  return '<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Palmela · ' + S.dia + '</title><style>' + CSS + '</style></head><body><main class="app">'
    + '<div class="hd"><img class="b" src="../web/assets/brasao_palmela.png" alt=""><div><small>Viva o Natal 2026 · Palmela</small><b>Pessoas e eventos</b></div><img class="l" src="../web/assets/logo_planta_smart_homes.png" alt="Planta Smart Homes"></div>'
    + '<h1 class="tt">' + esc(titulo(S.dia)) + '</h1><p class="sub" id="sub">Recinto ' + C.abre[0] + ':00–' + C.abre[1] + ':00 · Largo de São João</p>'
    + '<div class="md" id="md"><button type="button" data-m="hoje">Hoje até agora</button><button type="button" data-m="completo">Dia completo</button></div><p class="nt" id="mdn"></p>'
    + '<div class="hero"><div class="k">Visitas estimadas · horário de abertura</div><div class="v" id="hv">' + (C.visitas ? C.visitas.min + ' – ' + C.visitas.max : (C.antes_abertura ? '0' : 'Sem cobertura')) + '</div><div class="u" id="hu">' + (C.visitas ? 'valor central ≈ ' + C.visitas.central : (C.antes_abertura ? 'o recinto ainda não abriu' : 'Cobertura incompleta na abertura')) + '</div></div>'
    + '<div class="kp"><div><div class="k">Pico simultâneo</div><div class="v" id="kp1">' + (C.pico ? C.pico.v : '—') + '</div><div class="u" id="kp1u">' + (C.pico ? 'às ' + C.pico.hora.replace(':', 'h') : '') + '</div></div><div><div class="k">Ocupação média</div><div class="v" id="kp2">' + (C.media ?? '—') + '</div><div class="u">pessoas em simultâneo</div></div></div>'
    + '<input class="t" type="radio" name="t" id="t1" checked><input class="t" type="radio" name="t" id="t2"><input class="t" type="radio" name="t" id="t3"><div class="tabs"><label for="t1">Dia</label><label for="t2">Por hora</label><label for="t3">Zonas</label></div>'
    + '<section class="pn p1"><p class="cap">Ocupação média por faixa horária (pessoas)</p><div class="ch" id="ch">' + ch + '</div><div class="lb">' + lb + '</div><div class="sm" id="sm"></div></section>'
    + '<section class="pn p2"><p class="cap">Afluência por zona e por hora (pessoas em média, hora de Lisboa)</p><div class="hz" id="hz"></div></section>'
    + '<section class="pn p3"><p class="cap" id="zc">Ocupação média por zona (pessoas)</p><div id="zl"></div></section>'
    + '<div class="ft"><a class="pr" href="' + esc(pdfDia(S.dia, hoje)) + '">' + (hoje ? 'PDF de ocupação' : 'PDF diário') + '</a><a class="sc" href="../index.html">Todos os relatórios</a><a class="sc" href="../../">Plataforma</a></div><p class="nt">Contagens agregadas; nenhum identificador de dispositivo é guardado ou mostrado. Atualizado de hora a hora.</p>'
    + '</main><script id="dados" type="application/json">' + dados + '<\/script><script src="calc_dia.js"><\/script><script>' + JSPAG + '<\/script></body></html>';
}
const CSS = fs.readFileSync(RAIZ + '/m/dia.css', 'utf8');
const JSPAG = fs.readFileSync(RAIZ + '/m/dia_pagina.js', 'utf8');
fs.mkdirSync(RAIZ + '/dados', { recursive: true });
for (const dia of dias) {
  const S = await serie(dia);
  const hoje = dia === L.dia;
  const C = PD.calcular(S, agora, hoje ? 'hoje' : 'completo');
  fs.writeFileSync(RAIZ + '/dados/serie_' + dia + '.json', JSON.stringify(S));
  fs.writeFileSync(RAIZ + '/m/' + dia + '.html', pagina(S, C, hoje));
  const zTop = C.zonas.slice().sort((a, b) => b.media - a.media)[0], zSoma = C.zonas.reduce((a, z) => a + z.media, 0);
  const resumo = (hoje ? 'Hoje até às ' + C.ate_hora + ': ' : '') + (C.visitas ? 'entre ' + C.visitas.min + ' e ' + C.visitas.max + ' visitas estimadas' : (C.antes_abertura ? '0 visitas no horário de abertura' : 'sem cobertura na abertura')) + (C.pico ? ', com pico de ' + C.pico.v + ' pessoas às ' + C.pico.hora.replace(':', 'h') : '') + '.' + (zTop && zSoma > 0 ? ' Zona mais procurada: ' + zTop.nome + ' (' + Math.round(zTop.media / zSoma * 100) + ' % da ocupação).' : '');
  // t679u: cartão sempre escrito para hoje (até à última hora completa); o botão abre o PDF gerado no pedido (sem HTML). «antes da abertura» só antes das 13h00 (hora de Lisboa)
  const hLx = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hour12: false }).format(agora));
  fs.writeFileSync(RAIZ + '/cartao/' + dia + '.json', JSON.stringify({ dia, titulo: 'Viva o Natal 2026 · ' + titulo(dia), parcial: hoje, ate: hoje ? C.ate_hora : '24:00', antes_abertura: C.antes_abertura, visitas_central: C.visitas ? C.visitas.central : (C.antes_abertura ? 0 : null), min: C.visitas ? C.visitas.min : (C.antes_abertura ? 0 : null), max: C.visitas ? C.visitas.max : (C.antes_abertura ? 0 : null), pico: C.pico ? C.pico.v : null, hora_pico: C.pico ? C.pico.hora : null, resumo, url_pdf: pdfDia(dia, hoje), url_vista: null }, null, 1));
  console.log(dia + ': ' + S.minutos.length + ' minutos (até ' + S.ate + '), ' + resumo);
}
// lista de dias com relatório novo (lida pelo índice e pela plataforma)
const lista = fs.readdirSync(RAIZ + '/dados').map(f => (/^serie_(\d{4}-\d\d-\d\d)\.json$/.exec(f) || [])[1]).filter(Boolean).sort();
fs.writeFileSync(RAIZ + '/dados/dias.json', JSON.stringify({ gerado: new Date(agora).toISOString(), dias: lista }));
