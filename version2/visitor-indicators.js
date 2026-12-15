const number=n=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:2}).format(n);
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


export function eventHeadline(days){
 const exposure=days.reduce((sum,d)=>sum+d.civil.stayEquivalents.personMinutes,0);
 return number(Math.ceil(exposure*100/5175))+' equivalentes de permanência no período civil publicado. A contagem de entradas requer validação presencial.';
}
export function dailyHeadline(d){
 const civil=d.civil, o=civil.occupancy;
 return 'Dia civil 00:00–'+d.cutoff+' · '+number(civil.stayEquivalents.central)+' equivalentes de permanência · pico de '+number(o.peak)+' pessoas · '+(o.peakLabel??o.peakTime)+' · média de '+number(o.mean)+' pessoas.';
}
export function daySummary(d){
 return d?dailyHeadline(d)+' Trabalhadores e visitantes podem contribuir para a ocupação. A contagem de entradas requer validação presencial.':'Ainda não existe uma revisão publicada para esse dia.';
}

export function isMarketReview(q){
 const text=q.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return /ana filipa/.test(text)||/mercado/.test(text)&&(/\b0?7\b/.test(text)&&/\b14\b/.test(text)||/duas segundas|testemunho|observacao presencial/.test(text));
}
export function marketSummary(days){
 const a=days.find(d=>d.date==='2026-12-07')?.marketReview,b=days.find(d=>d.date==='2026-12-14')?.marketReview;
 if(!a||!b||![a.modeledMean,b.modeledMean].every(Number.isFinite))return 'Consulta a conferência municipal para a comparação entre as duas segundas-feiras.';
 return b.municipalObservation+' Ana Filipa esteve no mercado no dia 14, das '+b.period.join(' às ')+'. Para o mercado superior e inferior em conjunto, o modelo indica uma média de '+number(a.modeledMean)+' pessoas no dia 7 e '+number(b.modeledMean)+' no dia 14, durante o mesmo período. '+b.confidence+' A observação refere-se ao mercado e não quantifica as entradas no Largo.';
}
