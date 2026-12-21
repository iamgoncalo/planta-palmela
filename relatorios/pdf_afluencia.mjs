import { hourlyPage } from './horas_publicas.mjs';
import { legendaCivil, contextoPico } from './legenda_civil.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import './m/calc_dia.js';

const [day, output] = process.argv.slice(2);
if (!/^2026-12-(1\d|2[0-3])$/.test(day) || !output) throw Error('Indicar dia e PDF.');
const root = path.dirname(fileURLToPath(import.meta.url));
const read = p => JSON.parse(fs.readFileSync(path.join(root,p)));
const series = read('dados/serie_'+day+'.json');
const d=read('validacao/indicadores.json').days.find(item=>item.date===day);
if(!d || d.cutoff!==series.minutos.at(-1)?.[0])throw Error('Corte de validação incompatível.');
const card={parcial:d.cutoff!=='23:59',ate:d.cutoff};
const time=Date.parse(day+'T'+d.cutoff+':00Z');
const c=globalThis.PalmelaDia.calcular(series,time,card.parcial?'hoje':'completo');
const rows=c.minutos_validos;
const measured=rows.filter(r=>r[0]>=d.opening[0]&&r[0]<d.opening[1]);
const preview=card.parcial&&!measured.length;
const sum=measured.reduce((n,r)=>n+r[1],0);
if(sum!==(d.occupancy.personMinutes??0)||rows.length!==series.minutos.length)throw Error('Série ou exposição incompatível.');
c.pico=d.occupancy.peak===null?null:{v:d.occupancy.peak,hora:d.occupancy.peakLabel??d.occupancy.peakTime};
c.media=measured.length?Math.ceil(sum/measured.length):null;
c.visitas=measured.length?d.openingStayEquivalents:null;
c.zonas.forEach((z,i)=>{if(measured.length)z.media=Math.ceil(measured.reduce((n,r)=>n+r[i+2],0)/measured.length)});
const fmt = n=>Number(n).toLocaleString('fr-FR');
const title = new Intl.DateTimeFormat('pt-PT',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Lisbon'}).format(new Date(time));
const period = card.parcial ? 'Parcial até às '+(preview && rows.length?rows.at(-1)[0]:card.ate) : (rows.length === 1440?'Dia completo':'Dia encerrado · cobertura parcial');
const open = d.opening.join('–');
const asset = '../web/assets/';
const header = '<header class="hd"><img class="brasao" src="'+asset+'brasao_palmela.png"><div class="hdt"><b>Vila de Palmela</b><span>Viva o Natal 2026 · Largo de São João · Palmela, Portugal</span></div><img class="logo" src="'+asset+'logo_planta_smart_homes.png"></header>';
const footer = n=>'<footer class="ft"><span>Planta Smart Homes · Largo de São João · '+day+' · hora de Lisboa</span><span>'+n+' / 2</span></footer>';
const kpi=(name,value,note)=>'<div><span class="k">'+name+'</span><span class="v">'+value+'</span><span class="u">'+note+'</span></div>';
const bands = [];
const boundaries=[0,4,8,10,12,15,17,19,21,24];
for (const [i,end] of boundaries.slice(1).entries()) {
  const sample=(preview?series.minutos:measured).filter(r=>{const h=Number(r[0].slice(0,2));return h>=boundaries[i] && h<end;});
  if (!sample.length) continue;
  const exposure=sample.reduce((total,row)=>total+row[1],0);
  const last=sample.at(-1)[0].split(':').map(Number);
  const next=last[0]*60+last[1]+1;
  const until=String(Math.floor(next/60)).padStart(2,'0')+':'+String(next%60).padStart(2,'0');
  bands.push({sample,until,media:Math.ceil(exposure/sample.length),pico:Math.max(...sample.map(r=>r[1]))});
}
const range = f => f.sample[0][0]+'–'+f.until;
const max=Math.max(1,...bands.map(f=>f.pico));
const bars=bands.map(f=>'<div class="bar"><div class="bwrap"><div class="pk" style="bottom:'+100*f.pico/max+'%"></div><div class="bv" style="height:'+100*f.media/max+'%"></div></div><span class="bn">'+f.media+'</span><span class="bl">'+range(f)+'</span></div>').join('');
const tableRows=bands.map(f=>'<tr><td>'+range(f)+'</td><td class="num">'+f.media+'</td><td class="num">'+f.pico+'</td></tr>').join('');
const coords=[[10.94,29.98],[12.70,78.80],[42.98,23.14],[64.47,61.47],[83.03,41.45],[67.4,30.95],[39.77,56.55]];
const pins=c.zonas.map((z,i)=>'<div class="pin" style="left:'+coords[i][0]+'%;top:'+coords[i][1]+'%"><b>'+z.id+'</b></div>').join('');
const stationDetails=c.zonas.map(z=>'<tr><td>Posto '+z.id+'</td><td>'+z.nome+'</td><td>'+ (measured.length ? z.media : 'Sem dados')+'</td></tr>').join('');
const areas=[['Mercado superior',[2]],['Mercado inferior',[3]],['Presépio',[4]],['Rulotes',[5]],['Árvore de Natal',[6]],['Bosque',[7]],['Coreto',[8]]];
const byZone=bands.map(f=>{
  const cells=areas.map(([,columns])=>{
    const sum=f.sample.reduce((total,row)=>total+columns.reduce((v,col)=>v+row[col],0),0);
    return '<td>'+Math.ceil(sum/f.sample.length)+'</td>';
  });
  return '<tr><td>'+range(f)+'</td><td><strong>'+f.media+'</strong></td>'+cells.join('')+'</tr>';
}).join('');
const top=c.zonas.reduce((a,b)=>a.media>=b.media?a:b);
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
const picoHora=String(d.civil.occupancy.peakLabel??d.civil.occupancy.peakTime??'');
const picoHoraHtml=picoHora.split(', ').map(part=>'<span style="white-space:nowrap">'+part.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</span>').join(', ');
const html=`<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><link rel="stylesheet" href="../web/municipal.css"><title>Viva o Natal · ${day}</title><style>.tz.zonas-principais td{font-size:10pt;padding:2.1mm 1mm}.tz.zonas-principais th{font-size:8pt;line-height:1.2;padding:2mm 1mm;letter-spacing:0;text-transform:none}.tz.zonas-principais td:first-child{white-space:nowrap}</style></head><body>
<section class="page">${header}<div class="ttl"><h1>${title[0].toUpperCase()+title.slice(1)}</h1><p>Dia civil 00:00–${d.cutoff} · ${card.parcial?"parcial":"completo"} · hora de Lisboa</p></div>
<div class="big visitas" style="grid-template-columns:1.2fr 1fr 1fr">${kpi('Afluência do dia · Largo',volume,'presenças aproximadas em todo o recinto')+kpi('Ocupação média',Math.ceil(d.civil.occupancy.personMinutes/d.civil.minutes),'pessoas em simultâneo, em média')+kpi('Pico simultâneo',fmt(d.civil.occupancy.peak),'pessoas · '+picoHoraHtml)}</div>
<div class="resumo"><div><h2>Resumo do dia</h2><p class="lead">${summaryText}</p></div><figure><img src="${asset}ilustracoes/web/mercado_alegre.jpg"><figcaption>Ilustração · gerada por IA · Mercado</figcaption></figure></div>
<h2>${preview?'Ocupação antes da abertura':'Ocupação entre '+open.replace('–',' e ')}</h2><p class="lead">${preview?`Abertura prevista às ${d.opening[0]}.`:"Pessoas em simultâneo por faixa."} A barra mostra a média e a linha assinala o pico.</p><div class="bars">${bars}</div><table class="t9"><thead><tr><th>Faixa</th><th class="num">Ocupação média</th><th class="num">Pico simultâneo</th></tr></thead><tbody>${tableRows}</tbody></table>
<p class="nota">A afluência inclui equipas e possíveis regressos. O tempo de presença é convertido em permanências. O pico conta pessoas em simultâneo. Uma passagem breve pode contribuir apenas com parte de uma permanência.</p>${footer(1)}</section>
<section class="page">${header}<div class="ttl s"><h1>Pessoas por zona</h1><p>${title} · ocupação média em cada faixa horária</p></div>
<p class="lead">Cada valor indica quantas pessoas estavam, em média, em simultâneo na zona. O total do recinto inclui as sete zonas.</p>
<table class="tz zonas-principais"><thead><tr><th>Horário</th><th>Recinto inteiro</th>${areas.map(([name])=>'<th>'+name+'</th>').join('')}</tr></thead><tbody>${byZone}</tbody></table>
<p class="nota">Mercado superior e inferior aparecem separadamente. As médias por zona são arredondadas separadamente.</p>
<h2>Localização dos postos</h2><p class="lead">Os números no mapa identificam os postos. A tabela apresenta a ocupação atribuída à zona de cada posto ${c.visitas?'durante a abertura ('+open+')':'no período disponível'}.</p>
<div style="display:grid;grid-template-columns:1.55fr 1fr;gap:4mm;align-items:start"><div class="mapa mapa-s" style="height:auto;aspect-ratio:178 / 72"><img src="${asset}mapa_recinto.jpg">${pins}</div><table class="tz"><thead><tr><th>Posto</th><th>Local</th><th>Pessoas</th></tr></thead><tbody>${stationDetails}</tbody></table></div>${footer(2)}</section></body></html>`;
const printable=hourlyPage(html,day,series,header,footer);
if(process.argv[4]==='--html'){fs.writeFileSync(output,printable);process.exit(0)}
const dir=fs.mkdtempSync(path.join(root,'pdf-tmp-'));
try {
  const page=path.join(dir,'dia.html');
  fs.writeFileSync(page,printable);
  const chrome=process.env.CHROME_BIN || (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
  const generated=path.join(dir,'dia.pdf');
  execFileSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--no-pdf-header-footer','--user-data-dir='+path.join(dir,'profile'),'--print-to-pdf='+generated,pathToFileURL(page).href],{stdio:'ignore',timeout:60000});
  if(!fs.existsSync(generated)) throw Error('Falha ao imprimir o PDF.');
  fs.copyFileSync(generated,output);
} finally {fs.rmSync(dir,{recursive:true,force:true});}
