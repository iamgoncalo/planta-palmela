import fs from 'node:fs';
const archive=JSON.parse(fs.readFileSync(new URL('./validacao/fontes/faixas-recuperadas.json',import.meta.url)));
export function hourlyPage(html, day, series, header, footer) {
  const hours=Array.from({length:24},()=>[]);
  for (const row of series.minutos) hours[Number(row[0].slice(0,2))].push(row);
  const recovered=(archive[day]??[]).filter(b=>{
    const span=hours.slice(b.start/60,b.end/60).flat();
    return span.length===b.end-b.start && span.every(r=>r[1]===0);
  });
  const rows=hours.map((sample,h)=>{
    const label=String(h).padStart(2,'0')+'h';
    let cells;
    const band=recovered.find(b=>b.start<=h*60 && h*60<b.end);
    if (!sample.length) cells='<td colspan="9">Após o último minuto publicado</td>';
    else if (band) cells='<td colspan="9">Arquivo '+band.start/60+'h–'+band.end/60+'h · média '+band.mean+' pessoas no conjunto da faixa</td>';
    else {
      const mean=i=>Math.ceil(sample.reduce((s,r)=>s+r[i],0)/sample.length);
      const values=[mean(1),Math.max(...sample.map(r=>r[1])),...[2,3,4,5,6,7,8].map(mean)];
      cells=values.map(v=>'<td>'+v+'</td>').join('');
    }
    return '<tr><td>'+label+'</td>'+cells+'</tr>';
  }).join('');
  const page='<section class="page">'+header+'<div class="ttl s"><h1>Ocupação por hora e zona</h1><p>'+day.split('-').reverse().join('/')+' · Dados até '+series.minutos.at(-1)[0]+' · Hora de Lisboa</p></div><p class="lead">Cada valor indica a média de pessoas presentes. O pico é o máximo do Largo nessa hora.</p><table class="tz" style="width:100%;font-size:9pt"><thead><tr>'+['Hora','Largo','Pico','Mercado superior','Mercado inferior','Presépio','Rulotes','Árvore','Bosque','Coreto'].map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table><p class="nota">A ocupação inclui períodos reconstruídos. Um zero do modelo pode coincidir com uma falha de sinal. As médias são arredondadas por zona.</p>'+footer(2)+'</section>';
  return html.replace(/<section class="page">(?:(?!<section class="page">)[\s\S])*?<\/section>(?=(?:<\/body>)?<\/html>)/,page);
}
