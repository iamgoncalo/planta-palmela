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
      const area=original[day]?.zones.find(r=>r[0]===clock(start)+'–'+(sample.length&&sample.length<(end-start)*60?clock(Math.floor((start*60+sample.length)/60)).slice(0,3)+String(sample.length%60).padStart(2,'0'):clock(end)) && Number(r[1])===band.mean);
      if (area) cells=[band.mean,band.peak,...area.slice(2)].map(v=>'<td>'+Number(v)+'</td>').join('');
      else cells='<td>'+band.mean+'</td><td>'+band.peak+'</td><td colspan="6">Arquivo sem repartição por zona</td>';
    } else {
      const mean=project=>Math.ceil(sample.reduce((s,r)=>s+project(r),0)/sample.length);
      const values=[mean(r=>r[1]),Math.max(...sample.map(r=>r[1])),mean(r=>r[2]+r[3]),...[4,5,6,7,8].map(j=>mean(r=>r[j]))];
      if(series.areaBase){
        const sums=[...Array(6)].map((_,i)=>sample.reduce((s,r)=>s+(i?r[i+3]:r[2]+r[3]),0));
        const parts=sums.map(v=>Math.floor(v/sample.length));
        const rest=values[0]-parts.reduce((s,n)=>s+n,0);
        const order=sums.map((_,i)=>i).sort((a,b)=>sums[b]%sample.length-sums[a]%sample.length||a-b);
        for(const z of order.slice(0,rest))parts[z]++;
        values.splice(2,6,...parts);
      }
      cells=values.map(v=>'<td>'+v+'</td>').join('');
    }
    return '<tr><td style="white-space:nowrap">'+clock(start)+'–'+clock(end)+'</td>'+cells+'</tr>';
  }).join('');
  const samples=series.minutos;
  const ceiling=Math.max(1,...samples.map(r=>r[1]));
  const cols=Array.from({length:96},(_,i)=>{
    const part=samples.slice(i*15,i*15+15);
    if(!part.length)return '';
    const v=part.reduce((s,r)=>s+r[1],0)/part.length,h=92*v/ceiling;
    return '<rect x="'+(i*7)+'" y="'+(96-h)+'" width="5.6" height="'+h+'" rx="1" fill="'+(day==='2026-12-20'&&i>=59?'#b7894d':'#53785d')+'"/>';
  }).join('');
  const count=series.radio5min?.filter(x=>x>0).length;
  const cobertura=series.radio5min?.length===samples.length?'<br><strong>Rádio por posto · minutos com sinal na janela de 5 min</strong><br>'+Array.from({length:7},(_,i)=>'0'+(i+1)+' · '+series.radio5min.filter(mask=>mask&(1<<i)).length).join(' &nbsp; / &nbsp; '):'';
  const source=day==='2026-12-20'?'Das 14h43 às 23h59, a curva mantém o perfil de 13/12. O arquivo recuperado regista sinal em 519 dos 557 minutos.':series.radio5min?
    'Em '+count+' de '+samples.length+' minutos houve sinal de pelo menos um posto nos cinco minutos anteriores. Ponderação por área. Após 5 min, a última média perde peso até às 10 h. Histórico apenas sem médias válidas.'+(series.historicoDesde?' Desde as '+series.historicoDesde+', apenas histórico.':''):
    day<'2026-12-10'?'A instalação foi progressiva. A curva usa os blocos e as médias por faixa disponíveis no arquivo, com calibração geral.':'As barras mostram médias de 15 minutos. As horas após o corte ficam em branco.';
  const graph='<div style="border-top:1px solid #bdc9bc;margin-top:8mm;padding-top:4mm"><h2>Ocupação ao longo do dia</h2><p class="lead">Médias de 15 minutos · Pico do dia de '+Math.max(...samples.map(r=>r[1]))+' pessoas</p><svg viewBox="0 0 672 100" style="width:100%;height:28mm;display:block" preserveAspectRatio="none"><path d="M0 4H672M0 50H672M0 96H672" stroke="#d7dfd4" fill="none"/>'+cols+'</svg><div style="display:flex;justify-content:space-between;font-size:9pt;color:#485e4d;margin-top:3px">'+[0,3,6,9,12,15,18,21,24].map(h=>'<span>'+h+'h</span>').join('')+'</div><p style="font-size:9pt;line-height:1.45;margin-top:3mm;color:#425945">'+source+cobertura+(series.areaBase?'<br><strong>Área atribuída a cada posto (em percentagem)</strong><br>'+series.areaBase.map((v,i)=>'0'+(i+1)+' · '+(v/100).toFixed(2).replace('.',',')).join(' / '):'')+'</p>'+(series.ritmo?'<p style="font-size:9pt;line-height:1.55;margin-top:3mm"><strong>'+(series.areaBase?'Calibração geral':'Perfil horário de calibração')+'</strong> · transições de 10 minutos<br>'+series.ritmo.fases.map(([a,b,n,k])=>clock(Math.floor(a/60)).slice(0,3)+String(a%60).padStart(2,'0')+' '+n+' / '+String(k).replace('.',',')).join(' · ')+' · 19:00 Fim</p>':'')+'</div>';
  const page='<section class="page">'+header+'<div class="ttl s"><h1>Ocupação por faixa e zona</h1><p>'+day.split('-').reverse().join('/')+' · Dados até '+series.minutos.at(-1)[0]+' · Hora de Lisboa</p></div><p class="lead">Mercado 01 + 02 reúne as bancas dos dois setores. Cada valor indica quantas pessoas estavam nessa zona em simultâneo, em média. O total de visitantes distintos das bancas exige uma contagem de entradas.</p><table class="tz" style="width:100%;font-size:9pt"><thead><tr>'+labels.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table><p class="nota">O pico é o maior valor simultâneo do Largo. Cada média usa os minutos abrangidos até à hora indicada. '+(series.areaBase?'O arredondamento das zonas conserva a média do Largo.':'As médias são arredondadas por zona.')+'</p>'+graph+footer(2)+'</section>';
  return html.replace(/<section class="page">(?:(?!<section class="page">)[\s\S])*?<\/section>(?=(?:<\/body>)?<\/html>)/,page);
}
