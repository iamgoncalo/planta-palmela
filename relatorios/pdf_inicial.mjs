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
const title=new Intl.DateTimeFormat('pt-PT',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Lisbon'}).format(new Date(day+'T12:00Z'));
const heading=title[0].toUpperCase()+title.slice(1);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const header='<header class="hd"><img class="brasao" src="../web/assets/brasao_palmela.png"><div class="hdt"><b>Vila de Palmela</b><span>Viva o Natal 2026 · Largo de São João · Palmela, Portugal</span></div><img class="logo" src="../web/assets/logo_planta_smart_homes.png"></header>';
const footer=n=>'<footer class="ft"><span>Largo de São João · '+day+' · hora de Lisboa</span><span>'+n+' / 2</span></footer>';
const kpi=(l,v,n)=>'<div><span class="k">'+l+'</span><span class="v">'+v+'</span><span class="u">'+n+'</span></div>';
const table=(cols,rows)=>'<table class="tz clara"><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>'<td class="'+(i?'num':'fx')+'">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const high=Math.max(1,...d.bands.map(r=>Number(r[2])));
const bars=d.bands.map(([period,mean,peak])=>'<div class="bar"><div class="bwrap"><div class="pk" style="bottom:'+100*peak/high+'%"></div><div class="bv" style="height:'+100*mean/high+'%"></div></div><span class="bn">'+mean+'</span><span class="bl">'+period+'</span></div>').join('');
const agenda=d.activities.slice(0,6).map(x=>'<li>'+esc(x.time)+' · '+esc(x.name)+'</li>').join('');
const note=(day.endsWith('07')||day.endsWith('09'))?' A faixa das 12h00 às 15h00 conserva o intervalo do arquivo e começa antes da abertura.':'';
const html='<!doctype html><html lang="pt-PT"><meta charset="utf-8"><link rel="stylesheet" href="../web/municipal.css"><section class="page">'+header+'<div class="ttl"><h1>'+heading+'</h1><p>Abertura '+opening+' · Hora de Lisboa</p></div><div class="big visitas">'+kpi('Visitas na abertura',a.visitas_central,'Modelo de entradas · '+a.min+' a '+a.max)+kpi('Pico simultâneo',a.pico,'Pessoas às '+a.hora_pico)+kpi('Ocupação média',a.media_abertura_impressa,'Pessoas durante a abertura')+'</div><div class="resumo"><div><h2>O dia em resumo</h2><ul><li>Pico de '+a.pico+' pessoas às '+a.hora_pico+'.</li>'+agenda+'</ul></div>'+d.art+'</div><h2>Ao longo do dia</h2><p class="lead">Cada barra mostra a ocupação média. A linha indica o pico.</p><div class="bars">'+bars+'</div>'+table(['Faixa','Ocupação média','Pico','Hora','Atividades'],d.bands)+'<p class="nota">Fonte: diário original. As faixas com sinal parcial incluem reconstrução por faixa. O modelo de entradas considera permanências de 30 a 60 minutos e pode incluir equipas.'+note+'</p>'+footer(1)+'</section><section class="page">'+header+'<div class="ttl"><h1>Onde estiveram</h1><p>'+heading+' · Pessoas em simultâneo por zona</p></div>'+d.map+'<p class="lead">O mercado reúne os postos superior e inferior. Os valores da tabela são médias de ocupação.</p>'+table(['Faixa','Recinto','Mercado','Presépio','Rulotes','Árvore','Bosque','Coreto'],d.zones)+footer(2)+'</section></html>';
if(mode==='--html')fs.writeFileSync(output,html);
else{
 const dir=fs.mkdtempSync(path.join(root,'pdf-tmp-'));
 try{
  const input=path.join(dir,'dia.html');fs.writeFileSync(input,html);
  const chrome=process.env.CHROME_BIN||(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
  execFileSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--no-pdf-header-footer','--user-data-dir='+path.join(dir,'profile'),'--print-to-pdf='+path.resolve(output),pathToFileURL(input).href],{timeout:60000,stdio:'ignore'});
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
