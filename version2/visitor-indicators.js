const number=n=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:1}).format(n);
export async function publishedIndicators(reportRoot){
 const res=await fetch(new URL('validacao/indicadores.json',reportRoot),{cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('Indicadores indisponíveis');
 const doc=await res.json();
 if(!Array.isArray(doc.days))throw Error('Documento de indicadores inválido');
 return doc;
}

export function concernsAttendance(q){
 return /pico|quantas visitas|aflu[eê]ncia|visitas acumuladas|visitantes [uú]nicos|trabalhador|comerciante|equipas? do evento|perman[eê]ncia|ocupa[çc][aã]o m[eé]dia|quant[oa]s (?:visitantes|pessoas) (?:vieram|visitaram|estiveram)|90 visitas|143 pessoas/i.test(q);
}

export function openingAverage(day){
 const exposure=day.occupancy?.personMinutes, minutes=day.coverage?.minutes;
 return Number.isFinite(exposure)&&minutes>0?Math.ceil(exposure/minutes):null;
}
export function openingVisits(day){
 if(Number.isFinite(day.legacy?.mean))return day.legacy.visits;
 const exposure=day.occupancy?.personMinutes;
 return Number.isFinite(exposure)&&day.coverage?.minutes>0?Math.ceil(exposure*100/5175):null;
}
export function eventHeadline(days){
 return [true,false].map(original=>{
  const rows=days.filter(d=>Number.isFinite(d.legacy?.mean)===original&&Number.isFinite(openingVisits(d)));
  if(!rows.length)return '';
  return rows[0].date.slice(-2)+'–'+rows.at(-1).date.slice(-2)+'/12: '+number(rows.reduce((n,d)=>n+openingVisits(d),0))+' visitas '+(original?'nos diários originais':'pelo modelo de permanência')+'.';
 }).filter(Boolean).join(' ');
}
export function dailyHeadline(d){
 const original=Number.isFinite(d.legacy?.mean);
 const o=original?d.legacy:d.occupancy;
 const volume=openingVisits(d);
 const mean=original?o.mean:openingAverage(d);
 const stop=d.cutoff<d.opening[1]?d.cutoff:d.opening[1];
 if(stop<d.opening[0])return 'Abertura prevista às '+d.opening[0]+'. Última atualização às '+d.cutoff+'.';
 return [(original?'Edição original':'Modelo de permanência')+' · '+d.opening[0]+'–'+stop,
   Number.isFinite(volume)?number(volume)+' visitas':null,
   Number.isFinite(o.peak)?'pico de '+number(o.peak)+' pessoas às '+o.peakTime:null,
   Number.isFinite(mean)?'média de '+number(mean)+' pessoas':null].filter(Boolean).join(' · ')+'.';
}
export function daySummary(d){
 if(!d)return 'Ainda não existe uma revisão publicada para esse dia.';
 const text=[dailyHeadline(d)];
 if(Number.isFinite(openingVisits(d)))text.push('Inclui equipas e comerciantes.');
 return text.join(' ');
}
