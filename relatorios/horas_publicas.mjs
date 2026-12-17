import fs from 'node:fs';
const archive=JSON.parse(fs.readFileSync(new URL('./validacao/fontes/faixas-recuperadas.json',import.meta.url)));
const original=JSON.parse(fs.readFileSync(new URL('./validacao/fontes/faixas_originais.json',import.meta.url)));
export function hourlyPage(html, day, series, header, footer) {
  const bounds=[0,4,8,10,12,15,17,19,21,24];
  const clock=h=>String(h).padStart(2,'0')+':00';
  const labels=['Faixa','Média do Largo','Pico do Largo','Mercado 01 + 02','Presépio','Rulotes','Árvore','Bosque','Coreto'];
  const rows=bounds.slice(1).map((end,i)=>{
    const start=bounds[i];
    const sample=series.minutos.filter(r=>r[0]>=clock(start) && r[0]<clock(end));
    const band=(archive[day]??[]).find(b=>b.start===start*60 && b.end===end*60 &&
      sample.length===b.end-b.start && sample.every(r=>r[1]===0));
    let cells;
    if (!sample.length) cells='<td colspan="8">Após o último minuto publicado</td>';
    else if (band) {
      const area=original[day]?.zones.find(r=>r[0]===clock(start)+'–'+clock(end) && Number(r[1])===band.mean);
      if (area) cells=[band.mean,band.peak,...area.slice(2)].map(v=>'<td>'+Number(v)+'</td>').join('');
      else cells='<td>'+band.mean+'</td><td>'+band.peak+'</td><td colspan="6">Arquivo sem repartição por zona</td>';
    } else {
      const mean=project=>Math.ceil(sample.reduce((s,r)=>s+project(r),0)/sample.length);
      const values=[mean(r=>r[1]),Math.max(...sample.map(r=>r[1])),mean(r=>r[2]+r[3]),...[4,5,6,7,8].map(j=>mean(r=>r[j]))];
      cells=values.map(v=>'<td>'+v+'</td>').join('');
    }
    return '<tr><td style="white-space:nowrap">'+clock(start)+'–'+clock(end)+'</td>'+cells+'</tr>';
  }).join('');
  const page='<section class="page">'+header+'<div class="ttl s"><h1>Ocupação por faixa e zona</h1><p>'+day.split('-').reverse().join('/')+' · Dados até '+series.minutos.at(-1)[0]+' · Hora de Lisboa</p></div><p class="lead">Mercado 01 + 02 reúne as bancas dos dois setores. Cada valor indica quantas pessoas estavam nessa zona em simultâneo, em média. O total de visitantes distintos das bancas exige uma contagem de entradas.</p><table class="tz" style="width:100%;font-size:9pt"><thead><tr>'+labels.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table><p class="nota">O pico é o maior valor simultâneo do Largo. Cada média usa os minutos abrangidos até à hora indicada. As médias são arredondadas por zona.</p>'+footer(2)+'</section>';
  return html.replace(/<section class="page">(?:(?!<section class="page">)[\s\S])*?<\/section>(?=(?:<\/body>)?<\/html>)/,page);
}
