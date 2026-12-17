import {eventHeadline,isMarketReview,marketSummary} from './visitor-indicators.js?v=43358a2e8f';
const numeric=n=>typeof n==='number'&&Number.isFinite(n);
const fmt=n=>n.toLocaleString('pt-PT',{maximumFractionDigits:1});
const patterns=[/mercado superior/,/mercado inferior/,/presepio/,/rulotes|restauracao/,/arvore/,/bosque/,/coreto/];
export async function operationalAnswer(q,{live,readSpatial,readIndicators,readCard,contextZone}){
 if(isMarketReview(q))return {a:marketSummary((await readIndicators()).days),action:"municipal"};
 let matched=patterns.findIndex(p=>p.test(q));
 if(matched<0&&/d[ae]ssa|d[ae]sta|nessa|nesta|ali/.test(q)&&/^Z0[1-7]$/.test(contextZone||''))matched=Number(contextZone.slice(1))-1;
 const capacity=/capacidade|espaco disponivel|espaco livre|pressao/.test(q);
 if(capacity||matched>=0&&/quantas pessoas|ocupacao|lotacao/.test(q)){
  const {zones}=await readSpatial();
  const values=zones.map(z=>{
   const occupancy=live?.zonas?.find(s=>s.id===z.id)?.pessoas;
   const ratio=numeric(occupancy)&&z.comfortableCapacity>0?occupancy/z.comfortableCapacity:null;
   return {z,occupancy,ratio,free:ratio===null?null:z.comfortableCapacity-occupancy};
  });
  const rank=/espaco disponivel|espaco livre/.test(q);
  const candidate=matched>=0?values.find(v=>v.z.id==='Z0'+(matched+1)):values.filter(v=>v.ratio!==null).sort((a,b)=>rank?b.free-a.free:b.ratio-a.ratio)[0];
  if(!candidate)return {a:'A comparação precisa da ocupação e da capacidade das zonas no mesmo instante.',action:'reports'};
  const {z,occupancy,ratio,free}=candidate;
  const time=live?.at?new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(live.at)):'';
  const lines=[z.name+'.'];
  const gente=n=>fmt(n)+' '+(Number(n)===1?'pessoa':'pessoas');
  if(numeric(occupancy))lines.push(time+' · '+gente(occupancy)+' pelo modelo.');
  if(capacity){lines.push(z.comfortableCapacity>0?'Cenário de conforto: '+gente(z.comfortableCapacity)+'.':'Capacidade confortável por determinar.');if(ratio!==null)lines.push(fmt(100*ratio)+'% de utilização · margem de '+gente(Math.max(0,free))+' até ao patamar de conforto.');lines.push('Capacidade autorizada: '+(numeric(z.authorizedCapacity)?fmt(z.authorizedCapacity):'sem valor oficial')+'.')}
  return {a:lines.join(' '),action:'zone-'+z.id};
 }
 if(/\b230\b/.test(q)&&/pico|pessoas/.test(q)&&!/(?:dia\s+\d|\d(?: de dezembro|\/12)|hoje|ontem)/.test(q)){
  const {days}=await readIndicators();
  const matches=days.filter(d=>d.civil.occupancy?.peak===230);
  if(matches.length)return {a:matches.map(d=>d.date.slice(-2)+'/12: pico de 230 pessoas · '+(d.civil.occupancy.peakLabel??d.civil.occupancy.peakTime)+' no dia civil'+(Number.isFinite(d.legacy?.mean)?'; o diário original publicou pico de '+d.legacy.peak+' às '+d.legacy.peakTime:'')+'.').join(' '),action:'reports'};
 }
 if(/1964|\b90\b|dia com mais visitas|mais visitas|desde (?:o dia |dia )?5|desde o inicio|calibrados recentemente|ultimas revisoes|melhor (?:altura|hora|horario) para visitar/.test(q)){
  const doc=await readIndicators(),days=doc.days,last=days.at(-1);
  if(!last)return {a:'A série publicada ainda não contém dias.',action:'reports'};
  if(/1964|\b90\b/.test(q)){
   const historic=/1964/.test(q),day=days.find(d=>d.date.endsWith(historic?'-13':'-14'));
   return {a:day?(historic?'O diário original de 13/12 publicou 1 964 visitas na abertura.':'O diário de 14/12 publicou 90 visitas até às 14h06 e um pico de 143 pessoas às 13h04.')+' Aplicando o arredondamento por excesso ao período completo de abertura, o modelo dá '+fmt(day.openingStayEquivalents.central)+' equivalentes de permanência. Inclui equipas.':'Consulta o diário no índice.',action:'day-2026-12-'+(historic?'13':'14')};
  }
  if(/calibrad|revisoes/.test(q))return {a:'Última revisão publicada: '+doc.reviewDate+'. Dia '+last.date.slice(-2)+' · '+last.stage+' · até às '+last.cutoff+'.',action:'day-'+last.date};
  if(/melhor /.test(q)){
   const groups=new Map();
   for(const d of days)for(const p of d.periods||[]){if(p.minutes!==60||!numeric(p.mean))continue;const list=groups.get(p.from)||[];list.push(p.mean);groups.set(p.from,list)}
   const best=[...groups].filter(([,v])=>v.length>=2).map(([time,v])=>({time,n:v.length,mean:v.reduce((a,b)=>a+b)/v.length})).sort((a,b)=>a.mean-b.mean)[0];
   return best?{a:'Nas 24 h, a faixa completa das '+best.time+' teve a menor ocupação média do histórico: '+fmt(Math.ceil(best.mean))+' '+(Math.ceil(best.mean)===1?'pessoa':'pessoas')+' em '+best.n+' dias comparáveis. É um padrão observado; a agenda pode alterar a afluência.',action:'agenda'}:{a:'Ainda faltam faixas horárias completas para comparar dias.',action:'reports'};
  }
  if(/mais visitas/.test(q)){
   const best=days.filter(d=>d.cutoff==='23:59'&&numeric(d.civil.visits)).sort((a,b)=>b.civil.visits-a.civil.visits)[0];
   return {a:best?best.date.slice(-2)+'/12 teve o maior número de entradas verificadas: '+fmt(best.civil.visits)+'.':'A classificação por entradas efetivas exige contagens presenciais comparáveis.',action:best?'day-'+best.date:'reports'};
  }
  const acc=readCard?await readCard('acumulado').catch(()=>null):null;
  return {a:eventHeadline(days,acc),action:'reports'};
 }
 return null;
}
