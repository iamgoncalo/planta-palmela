import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('./', import.meta.url);
const file = path => new URL(path, root);
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());
const days = [];
for (let n = 5; n <= 23; n++) {
  const dia = '2026-12-'+String(n).padStart(2,'0');
  if (dia > today) break;
  const path = file('cartao/'+dia+'.json');
  const c = fs.existsSync(path) ? JSON.parse(fs.readFileSync(path)) : null;
  if (dia === today && c?.dia !== dia) break;
  const validCutoff = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(c?.ate);
  if (c?.dia === dia && (!c.parcial || validCutoff)) days.push(c);
  else days.push({dia});
}
if (!days.length) process.exit(0);
const valid = days.filter(c => [c.visitas_central,c.min,c.max].every(Number.isFinite));
const partial = days.findLast(c => c.parcial);
const closed = days.findLast(c => !c.parcial && Number.isFinite(c.visitas_central));
const cutoff = partial ? 'Parcial de '+Number(partial.dia.slice(-2))+'/12 até às '+partial.ate : '';
const partialNote = days.filter(c => c.parcial).map(c => 'Dia '+Number(c.dia.slice(-2))+'/12 até às '+c.ate).join(' · ');
const missing = days.filter(c => !valid.includes(c)).map(c => c.dia);
const sum = key => valid.length ? valid.reduce((total,c) => total+c[key],0) : null;
const peak = days.filter(c => Number.isFinite(c.pico)).reduce((best,c) => !best || c.pico > best.pico ? c : best,null);
const d = c => Number(c.dia.slice(-2));
const period = d(days[0])+' a '+d(days.at(-1))+' de dezembro';
const fmt = n => Number.isFinite(n) ? new Intl.NumberFormat('fr-FR').format(n) : 'Sem cobertura';
const coverage = valid.length+' de '+days.length+' dias com visitas publicadas';
const peakNote = peak ? 'pessoas · '+d(peak)+'/12 às '+(peak.hora_pico ?? 'hora indisponível') : 'Sem pico publicado';
const card = {dia:'acumulado', titulo:'Viva o Natal 2026 · Acumulado '+period,inicio:days[0].dia,fim:days.at(-1).dia,
  dias:days.map(c=>c.dia),dias_incluidos:valid.map(c=>c.dia),dias_sem_total:missing,visitas_central:sum('visitas_central'),min:sum('min'),max:sum('max'),pico:peak?.pico??null,
  ultimo_dia_encerrado:closed?.dia??null,dia_parcial:partial?.dia??null,ate_parcial:partial?.ate??null,
  resultados_diarios:days.map(c=>({dia:c.dia,parcial:c.parcial??false,ate:c.ate??null,visitas_central:c.visitas_central??null,min:c.min??null,max:c.max??null,pico:c.pico??null,hora_pico:c.hora_pico??null})),
  hora_pico:peak?.hora_pico??null,dia_pico:peak?.dia??null,resumo:coverage+'. '+(partialNote?partialNote+'. ':'')+(missing.length?'Dias sem total: '+missing.join(', ')+'. ':'')+(peak?'Pico publicado: '+peak.pico+' '+peakNote+'.':''),
  url_pdf:'https://iamgoncalo.github.io/planta-palmela/relatorios/pdf/relatorio_acumulado.pdf',url_vista:'https://iamgoncalo.github.io/planta-palmela/relatorios/acumulado.html'};
const table = days.map(c=>'<tr><td>'+d(c)+'/12'+(c.parcial?' · até '+c.ate:'')+'</td><td>'+(valid.includes(c)?fmt(c.visitas_central):'Sem cobertura')+'</td><td>'+(valid.includes(c)?fmt(c.min)+' a '+fmt(c.max):'Indisponível')+'</td><td>'+fmt(c.pico)+'</td><td>'+(c.hora_pico??'Indisponível')+'</td></tr>').join('');
const html = `<!doctype html><html lang="pt-PT"><meta charset="utf-8"><title>Afluência acumulada · Palmela</title><link rel="stylesheet" href="web/municipal.css"><style>@media screen{.page{margin:auto;min-height:100vh}} .ac th,.ac td{text-align:right}.ac th:first-child,.ac td:first-child{text-align:left}.ac td{padding:${days.length>13?'0.65':'1.6'}mm 0}</style><section class="page"><header class="hd"><img class="brasao" src="web/assets/brasao_palmela.png"><div class="hdt"><b>Vila de Palmela</b><span>Viva o Natal 2026 · Largo de São João</span></div><img class="logo" src="web/assets/logo_planta_smart_homes.png"></header><div class="ttl"><h1>Afluência acumulada</h1><p>${period} · ${partialNote ? partialNote+' · ' : ''}${coverage} · hora de Lisboa</p></div><div class="big visitas"><div><span class="k">Visitas no horário de abertura</span><span class="v">${valid.length ? '≈ '+fmt(card.visitas_central) : 'Sem cobertura'}</span><span class="u">${cutoff || 'Soma dos valores diários publicados'}</span></div><div><span class="k">Pico simultâneo</span><span class="v">${fmt(card.pico)}</span><span class="u">${peakNote}</span></div></div><h2>Resultados por dia</h2><table class="ac"><thead><tr><th>Dia</th><th>Visitas</th><th>Intervalo diário</th><th>Pico</th><th>Hora</th></tr></thead><tbody>${table}</tbody></table><h2>Como interpretar o total</h2><p class="lead">De 5 a 9 de dezembro, as visitas provêm do modelo histórico nos minutos medidos durante a abertura. A partir de dia 10, o cálculo usa a ocupação calibrada por minuto, uma permanência central de 45 minutos e um fator de reentrada de 1,15.</p><p class="lead">${closed ? 'Último dia encerrado com visitas publicadas: '+d(closed)+'/12. ' : ''}O acumulado soma visitas ao longo dos dias. Uma pessoa pode visitar o recinto em vários dias. ${valid.length ? 'A soma dos limites dos dias incluídos vai de '+fmt(card.min)+' a '+fmt(card.max)+' visitas.' : 'O total requer pelo menos um dia com visitas publicadas.'} O pico corresponde ao maior número de pessoas em simultâneo.</p></section></html>`;
const page = file('acumulado.html'), pdf = file('pdf/relatorio_acumulado.pdf');
if (!fs.existsSync(pdf) || !fs.existsSync(page) || fs.readFileSync(page,'utf8') !== html) {
  fs.writeFileSync(page,html);
  const chrome = process.env.CHROME_BIN || (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
  const profile = fs.mkdtempSync('/tmp/palmela-acumulado-');
  try { execFileSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--no-pdf-header-footer','--user-data-dir='+profile,'--print-to-pdf='+fileURLToPath(pdf),page.href],{stdio:'ignore',timeout:45000}); }
  finally { fs.rmSync(profile,{recursive:true,force:true}); }
}
fs.writeFileSync(file('cartao/acumulado.json'),JSON.stringify(card,null,1)+'\n');
