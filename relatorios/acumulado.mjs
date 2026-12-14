import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('./', import.meta.url);
const file = path => new URL(path, root);
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());
const days = fs.readdirSync(file('cartao/')).filter(name => /^2026-12-(0[5-9]|1\d|2[0-3])\.json$/.test(name))
  .sort().map(name => JSON.parse(fs.readFileSync(file('cartao/'+name))))
  .filter(c => c.dia < today && !c.parcial);
if (!days.length) throw Error('Sem dias encerrados');
for (const c of days) {
  if (![c.visitas_central,c.min,c.max,c.pico].every(Number.isFinite)) throw Error('Cartão incompleto '+c.dia);
}
const sum = key => days.reduce((total,c) => total+c[key],0);
const peak = days.reduce((a,b) => a.pico >= b.pico ? a : b);
const d = c => Number(c.dia.slice(-2));
const period = d(days[0])+' a '+d(days.at(-1))+' de dezembro';
const fmt = n => new Intl.NumberFormat('fr-FR').format(n);
const card = {dia:'acumulado', titulo:'Viva o Natal 2026 · Acumulado '+period,inicio:days[0].dia,fim:days.at(-1).dia,
  dias:days.map(c=>c.dia),visitas_central:sum('visitas_central'),min:sum('min'),max:sum('max'),pico:peak.pico,
  hora_pico:peak.hora_pico,dia_pico:peak.dia,resumo:'Soma dos valores centrais dos '+days.length+' relatórios diários encerrados. Pico de '+peak.pico+' pessoas em '+d(peak)+'/12 às '+peak.hora_pico+'.',
  url_pdf:'https://iamgoncalo.github.io/planta-palmela/relatorios/pdf/relatorio_acumulado.pdf',url_vista:'https://iamgoncalo.github.io/planta-palmela/relatorios/acumulado.html'};
const table = days.map(c=>'<tr><td>'+d(c)+' de dezembro</td><td>'+fmt(c.visitas_central)+'</td><td>'+fmt(c.min)+' a '+fmt(c.max)+'</td><td>'+fmt(c.pico)+'</td><td>'+c.hora_pico+'</td></tr>').join('');
const html = `<!doctype html><html lang="pt-PT"><meta charset="utf-8"><title>Afluência acumulada · Palmela</title><link rel="stylesheet" href="web/municipal.css"><style>@media screen{.page{margin:auto;min-height:100vh}} .ac th,.ac td{text-align:right}.ac th:first-child,.ac td:first-child{text-align:left}.ac td{padding:1.6mm 0}</style><section class="page"><header class="hd"><img class="brasao" src="web/assets/brasao_palmela.png"><div class="hdt"><b>Vila de Palmela</b><span>Viva o Natal 2026 · Largo de São João</span></div><img class="logo" src="web/assets/logo_planta_smart_homes.png"></header><div class="ttl"><h1>Afluência acumulada</h1><p>${period} · ${days.length} dias encerrados · hora de Lisboa</p></div><div class="big visitas"><div><span class="k">Visitas no horário de abertura</span><span class="v">≈ ${fmt(card.visitas_central)}</span><span class="u">Soma dos valores centrais publicados e arredondados</span></div><div><span class="k">Pico simultâneo</span><span class="v">${card.pico}</span><span class="u">pessoas · ${d(peak)}/12 às ${peak.hora_pico}</span></div></div><h2>Resultados por dia</h2><table class="ac"><thead><tr><th>Dia</th><th>Visitas</th><th>Intervalo diário</th><th>Pico</th><th>Hora</th></tr></thead><tbody>${table}</tbody></table><h2>Como interpretar o total</h2><p class="lead">De 5 a 9 de dezembro, as visitas provêm do modelo histórico nos minutos medidos durante a abertura. A partir de dia 10, o cálculo usa a ocupação calibrada por minuto, uma permanência central de 45 minutos e um fator de reentrada de 1,15.</p><p class="lead">O acumulado soma visitas ao longo dos dias. Uma pessoa pode visitar o recinto em vários dias. A soma dos limites diários vai de ${fmt(card.min)} a ${fmt(card.max)} visitas. O pico corresponde ao maior número de pessoas em simultâneo.</p></section></html>`;
const page = file('acumulado.html'), pdf = file('pdf/relatorio_acumulado.pdf');
if (!fs.existsSync(pdf) || !fs.existsSync(page) || fs.readFileSync(page,'utf8') !== html) {
  fs.writeFileSync(page,html);
  const chrome = process.env.CHROME_BIN || (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
  const profile = fs.mkdtempSync('/tmp/palmela-acumulado-');
  try { execFileSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--no-pdf-header-footer','--user-data-dir='+profile,'--print-to-pdf='+fileURLToPath(pdf),page.href],{stdio:'ignore',timeout:45000}); }
  finally { fs.rmSync(profile,{recursive:true,force:true}); }
}
fs.writeFileSync(file('cartao/acumulado.json'),JSON.stringify(card,null,1)+'\n');
