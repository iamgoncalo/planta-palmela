import { hourlyPage } from './horas_publicas.mjs';
import { legendaCivil, contextoPico } from './legenda_civil.mjs';
// Faixas e atividades transcritas dos relatórios municipais da edição 2e282c1.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=path.dirname(fileURLToPath(import.meta.url));
const [day,output,mode]=process.argv.slice(2);
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'validacao/fontes',name)));
const d=read('faixas_originais.json')[day];
if(!d || !output)throw Error('Indicar dia de 05 a 09 e destino do PDF.');
const a=read('legacy.json')[day], opening=read('horarios.json')[day].join('–');
const audit=JSON.parse(fs.readFileSync(path.join(root,'validacao/indicadores.json'))).days.find(r=>r.date===day);
const civil=audit.civil, occ=civil.occupancy;
const fieldNote=audit.marketReview?'<li>Mercado: média modelada de '+Math.ceil(audit.marketReview.modeledMean)+' pessoas. Os dois postos locais passaram a abertura sem aquisição direta.</li>':'';
const title=new Intl.DateTimeFormat('pt-PT',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Lisbon'}).format(new Date(day+'T12:00Z'));
const heading=title[0].toUpperCase()+title.slice(1);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const header='<header class="hd"><img class="brasao" src="../web/assets/brasao_palmela.png"><div class="hdt"><b>Vila de Palmela</b><span>Viva o Natal 2026 · Largo de São João · Palmela, Portugal</span></div><img class="logo" src="../web/assets/logo_planta_smart_homes.png"></header>';
const footer=n=>'<footer class="ft"><span>Planta Smart Homes · Largo de São João · '+day+' · hora de Lisboa</span><span>'+n+' / 2</span></footer>';
const kpi=(l,v,n)=>'<div><span class="k">'+l+'</span><span class="v">'+v+'</span><span class="u">'+n+'</span></div>';
const table=(cols,rows)=>'<table class="tz clara"><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>'<td class="'+(i?'num':'fx')+'">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const series=JSON.parse(fs.readFileSync(path.join(root,'dados','serie_'+day+'.json')));
d.bands=d.bands.map(([period,,,,events])=>{
  const [start,end]=period.split('–');
  const sample=series.minutos.filter(r=>r[0]>=start&&r[0]<end);
  if(!sample.length)throw Error('Faixa sem minutos '+period);
  const peak=Math.max(...sample.map(r=>r[1]));
  return [period,Math.ceil(sample.reduce((s,r)=>s+r[1],0)/sample.length),peak,sample.find(r=>r[1]===peak)[0],events];
});
const high=Math.max(1,...d.bands.map(r=>Number(r[2])));
const bars=d.bands.map(([period,mean,peak])=>'<div class="bar"><div class="bwrap"><div class="pk" style="bottom:'+100*peak/high+'%"></div><div class="bv" style="height:'+100*mean/high+'%"></div></div><span class="bn">'+mean+'</span><span class="bl">'+period+'</span></div>').join('');
const agenda=d.activities.slice(0,6).map(x=>'<li>'+esc(x.time)+' · '+esc(x.name)+'</li>').join('');
const note=(day.endsWith('07')||day.endsWith('09'))?' A faixa das 12h00 às 15h00 conserva o intervalo do arquivo e começa antes da abertura.':'';
const report = process.env.PALMELA_DAILY_SUMMARY
  ? JSON.parse(process.env.PALMELA_DAILY_SUMMARY)
  : (() => {
      const published = JSON.parse(fs.readFileSync(path.join(root, 'cartao', day+'.json')));
      return {attendance:published.afluencia.central, peak:published.pico, time:published.hora_pico,
              summary:published.resumo ?? ('O pico ocorreu às '+published.hora_pico+', com '+published.pico+' pessoas em simultâneo.')};
    })();
if (!Number.isInteger(report.attendance) || report.attendance < 0) throw Error('Afluência diária inválida.');
const volume = report.attendance.toLocaleString('fr-FR');
const summaryText = String(report.summary).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const html='<!doctype html><html lang="pt-PT"><meta charset="utf-8"><link rel="stylesheet" href="../web/municipal.css"><section class="page">'+header+'<div class="ttl"><h1>'+heading+'</h1><p>Dia civil 00:00–'+audit.cutoff+' · Hora de Lisboa</p></div><div class="big visitas" style="grid-template-columns:1.2fr 1fr 1fr">'+kpi('Afluência do dia · Largo',volume,'presenças aproximadas em todo o recinto')+kpi('Ocupação média',Math.ceil(occ.personMinutes/civil.minutes),'pessoas em simultâneo, em média')+kpi('Pico de ocupação',occ.peak,'pessoas · '+(occ.peakLabel??occ.peakTime)+' (arquivo por blocos)')+'</div><div class="resumo"><div><h2>Resumo do dia</h2><p class="lead">'+summaryText+'</p></div>'+d.art+'</div><h2>Ocupação durante a abertura</h2><p class="lead">Os valores usam a calibração geral aplicada aos blocos disponíveis. A barra mostra a média e a linha indica o pico da faixa.</p><div class="bars">'+bars+'</div>'+table(['Faixa','Ocupação média','Pico','Início do pico','Atividades'],d.bands)+'<p class="nota">As horas seguem as faixas do arquivo. O pico diário inclui o período fora da abertura. A afluência inclui equipas e possíveis regressos.</p>'+footer(1)+'</section><section class="page">'+header+'<div class="ttl"><h1>Distribuição do diário original</h1><p>'+heading+' · Pessoas em simultâneo por zona</p></div>'+d.map+'<p class="lead">O mercado reúne os postos superior e inferior. Os valores da tabela são médias de ocupação.</p>'+table(['Faixa','Recinto','Mercado','Presépio','Rulotes','Árvore','Bosque','Coreto'],d.zones)+footer(2)+'</section></html>';
const printable=hourlyPage(html,day,JSON.parse(fs.readFileSync(path.join(root,'dados','serie_'+day+'.json'))),header,footer);
if(mode==='--html')fs.writeFileSync(output,printable);
else{
 const dir=fs.mkdtempSync(path.join(root,'pdf-tmp-'));
 try{
  const input=path.join(dir,'dia.html');fs.writeFileSync(input,printable);
  const chrome=process.env.CHROME_BIN||(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
  execFileSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--no-pdf-header-footer','--user-data-dir='+path.join(dir,'profile'),'--print-to-pdf='+path.resolve(output),pathToFileURL(input).href],{timeout:60000,stdio:'ignore'});
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
