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
export function dailyHeadline(d){
 const original=Number.isFinite(d.legacy?.mean);
 const o=original?d.legacy:d.occupancy;
 const volume=original?o.visits:d.openingStayEquivalents?.central;
 const mean=original?o.mean:openingAverage(d);
 const stop=d.cutoff<d.opening[1]?d.cutoff:d.opening[1];
 if(stop<d.opening[0])return 'Abertura prevista às '+d.opening[0]+'. Última atualização às '+d.cutoff+'.';
 return [(original?'Edição original':'Estimativa revista')+' · '+d.opening[0]+'–'+stop,
   Number.isFinite(volume)?number(volume)+' visitas estimadas':null,
   Number.isFinite(o.peak)?'pico de '+number(o.peak)+' pessoas às '+o.peakTime:null,
   Number.isFinite(mean)?'média de '+number(mean)+' pessoas':null].filter(Boolean).join(' · ')+'.';
}
export function daySummary(d){
 if(!d)return 'Ainda não existe uma revisão publicada para esse dia.';
 const text=[dailyHeadline(d)];
 if(Number.isFinite(d.legacy?.mean)){
   text.push('A reconstrução posterior para a abertura dá média de '+number(openingAverage(d))+' e pico de '+number(d.occupancy.peak)+' às '+d.occupancy.peakTime+'.');
 }else if(Number.isFinite(d.openingStayEquivalents?.central)){
   text.push('O modelo converte a ocupação acumulada em visitas com uma permanência de 45 minutos e um fator de 1,15.');
 }
 text.push('A ocupação pode incluir equipas e comerciantes.');
 if(Number.isFinite(d.workers?.value))text.push('Efetivo médio na abertura: '+number(d.workers.value)+'.');
 if(Number.isFinite(d.visitors?.dwellMinutes))text.push('Permanência média observada na abertura: '+number(d.visitors.dwellMinutes)+' min.');
 return text.join(' ');
}
