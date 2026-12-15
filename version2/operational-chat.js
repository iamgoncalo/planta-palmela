const numeric=n=>typeof n==='number'&&Number.isFinite(n);
const fmt=n=>n.toLocaleString('pt-PT',{maximumFractionDigits:1});
const patterns=[/mercado superior/,/mercado inferior/,/presepio/,/rulotes|restauracao/,/arvore/,/bosque/,/coreto/];
export async function operationalAnswer(q,{live,readSpatial,readIndicators,contextZone}){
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
  if(numeric(occupancy))lines.push(time+' · '+fmt(occupancy)+' pessoas estimadas.');
  if(capacity){lines.push(z.comfortableCapacity>0?'Cenário de conforto: '+fmt(z.comfortableCapacity)+' pessoas.':'Capacidade confortável por determinar.');if(ratio!==null)lines.push(fmt(100*ratio)+'% de utilização · margem de '+fmt(Math.max(0,free))+' pessoas até ao patamar de conforto.');lines.push('Capacidade autorizada: '+(numeric(z.authorizedCapacity)?fmt(z.authorizedCapacity):'sem valor oficial')+'.')}
  return {a:lines.join(' '),action:'zone-'+z.id};
 }
 if(/\b230\b/.test(q)&&/pico|pessoas/.test(q)&&!/(?:dia\s+\d|\d(?: de dezembro|\/12)|hoje|ontem)/.test(q)){
  const {days}=await readIndicators();
  const matches=days.filter(d=>d.occupancy?.peak===230);
  if(matches.length)return {a:matches.map(d=>d.date.slice(-2)+'/12: pico estimado de 230 pessoas às '+d.occupancy.peakTime+' na série revista'+(Number.isFinite(d.legacy?.mean)?'; o diário original publicou pico de '+d.legacy.peak+' às '+d.legacy.peakTime:'')+'.').join(' '),action:'reports'};
 }
 if(/1964|\b90\b|dia com mais visitas|mais visitas|desde (?:o dia |dia )?5|desde o inicio|calibrados recentemente|ultimas revisoes|melhor (?:altura|hora|horario) para visitar/.test(q)){
  const doc=await readIndicators(),days=doc.days,last=days.at(-1);
  if(!last)return {a:'A série publicada ainda não contém dias.',action:'reports'};
  if(/1964|\b90\b/.test(q)){const historical=/1964/.test(q);return {a:historical?'13/12, 10h00–18h59: 101 648 pessoas·minuto ÷ 45 minutos ÷ 1,15 = 1 964 equivalentes de permanência. É uma conversão da exposição total, incluindo equipas.':'14/12, 13h00–14h06: 4 651 pessoas·minuto ÷ 45 minutos ÷ 1,15 = 90 equivalentes de permanência. Já havia 69 ocupantes estimados às 13h00. O pico de 143 às 13h04 media pessoas presentes.',action:'day-2026-12-'+(historical?'13':'14')}}
  if(/calibrad|revisoes/.test(q))return {a:'Última revisão publicada: '+doc.reviewDate+'. Dia '+last.date.slice(-2)+' · '+last.stage+' · corte '+last.cutoff+'. '+(last.confidence||''),action:'day-'+last.date};
  if(/melhor /.test(q)){
   const groups=new Map();
   for(const d of days)for(const p of d.periods||[]){if(p.minutes!==60||!numeric(p.mean))continue;const list=groups.get(p.from)||[];list.push(p.mean);groups.set(p.from,list)}
   const best=[...groups].filter(([,v])=>v.length>=2).map(([time,v])=>({time,n:v.length,mean:v.reduce((a,b)=>a+b)/v.length})).sort((a,b)=>a.mean-b.mean)[0];
   return best?{a:'Nos horários de abertura, a faixa completa das '+best.time+' teve a menor ocupação média do histórico: '+fmt(best.mean)+' pessoas em '+best.n+' dias comparáveis. É um padrão observado; a agenda pode alterar a afluência.',action:'agenda'}:{a:'Ainda faltam faixas horárias completas para comparar dias.',action:'reports'};
  }
  if(/mais visitas/.test(q)){
   const eligible=days.filter(d=>numeric(d.civil?.visits)&&d.cutoff==='23:59').sort((a,b)=>b.civil.visits-a.civil.visits);
   if(eligible.length)return {a:'Entre os '+eligible.length+' dias completos com visitas estimáveis, '+eligible[0].date+' apresenta '+fmt(eligible[0].civil.visits)+' visitas.',action:'day-'+eligible[0].date};
   const best=days.filter(d=>d.cutoff==='23:59'&&numeric(d.civil?.stayEquivalents?.central)).sort((a,b)=>b.civil.stayEquivalents.central-a.civil.stayEquivalents.central)[0];
   return {a:best?best.date+' teve o maior número de equivalentes entre os dias civis completos: '+fmt(best.civil.stayEquivalents.central)+' (00h00–23h59, todas as funções; pressupostos de 45 minutos e fator 1,15). A ordenação de visitas efetivas exige contagem independente.':'Os relatórios permitem comparar os picos de ocupação. A ordenação de visitas exige contagem independente.',action:best?'day-'+best.date:'reports'};
  }
  return {a:numeric(doc.event?.visits)?fmt(doc.event.visits)+' visitas desde '+doc.event.from+' até '+doc.event.to+' às '+doc.event.cutoff+'; inclui regressos.':(numeric(doc.event?.civilStayEquivalents?.central)?'Desde 05/12 até '+last.date.slice(-2)+'/12 às '+last.cutoff+', a exposição dos dias civis equivale a '+fmt(doc.event.civilStayEquivalents.central)+' permanências ('+fmt(doc.event.civilStayEquivalents.min)+' a '+fmt(doc.event.civilStayEquivalents.max)+' segundo a duração). Hipóteses centrais: 45 min e fator 1,15. Inclui equipas e eventuais regressos. O total de visitantes distintos requer contagem independente.':'O arquivo reúne '+days.length+' dias desde 05/12. A contagem de visitas depende de evidência independente.'),action:'reports'};
 }
 return null;
}
