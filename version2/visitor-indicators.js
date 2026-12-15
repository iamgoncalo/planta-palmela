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

export function daySummary(d){
 if(!d)return 'Ainda não existe uma revisão publicada para esse dia.';
 const o=d.civil?.occupancy||d.occupancy||{}, w=d.workers||{}, v=d.visitors||{};
 const text=[];
 if(Number.isFinite(d.civil?.stayEquivalents?.central))text.push('00h00–'+d.cutoff+': '+number(d.civil.stayEquivalents.central)+' equivalentes de permanência de todas as pessoas (hipótese de 45 min e fator 1,15).');
 if(Number.isFinite(o.peak))text.push('Pico de ocupação no dia civil: '+number(o.peak)+' pessoas'+(o.peakTime?' às '+o.peakTime:'')+'.');
 if(Number.isFinite(o.mean))text.push('Ocupação média: '+number(o.mean)+' pessoas.');
 if(Number.isFinite(w.value))text.push('Equipa e comerciantes no horário de abertura: '+number(w.value)+' pessoas estimadas.');
 else text.push('A ocupação pode incluir equipas e comerciantes. A parcela de trabalhadores carece de uma contagem independente.');
 if(Number.isFinite(d.civil?.visits))text.push('Visitas acumuladas no dia civil: '+number(d.civil.visits)+'.');
 else text.push('As leituras disponíveis são insuficientes para separar visitantes e apurar visitas acumuladas.');
 if(Number.isFinite(v.unique))text.push('Visitantes únicos estimados: '+number(v.unique)+'.');
 else text.push('Visitantes únicos: sem identificação individual.');
 if(Number.isFinite(v.dwellMinutes))text.push('Permanência média na abertura: '+number(v.dwellMinutes)+' min.');
 else text.push('Permanência média de visitantes: sem medição independente.');
 return text.join(' ');
}
