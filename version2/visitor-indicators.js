const number=n=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:2}).format(n);
const pessoas=n=>number(n)+' '+(Number(n)===1?'pessoa':'pessoas');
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


// Auditoria 16/12 (ponto 5): painel, chat e PDF leem o MESMO cartão publicado (relatorios/cartao/<dia>.json, escrito por publicar_validados.py,
// que também escreve o PDF). Afluência = card.afluencia.central (a mesma da página 1 do PDF); pico = card.pico / card.hora_pico.
export async function publishedCard(reportRoot,id){
 const res=await fetch(new URL('cartao/'+id+'.json',reportRoot),{cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!res.ok)return null;
 const c=await res.json();
 return c&&(c.dia===id)&&c.afluencia&&Number.isFinite(c.afluencia.central)?c:null;
}
const ddmm=d=>String(d||'').slice(8,10)+'/'+String(d||'').slice(5,7);
export function eventHeadline(days,card){
 if(card)return number(card.afluencia.central)+' presenças aproximadas nos totais de todos os dias'+(card.ate?' (até '+card.ate+')':'')+' · pico de '+pessoas(card.pico)+' em '+ddmm(card.dia_pico)+' às '+card.hora_pico+'. Inclui equipas e possíveis regressos.';
 return 'Consulta «Totais de todos os dias» nos relatórios para a afluência acumulada.';
}
export function dailyHeadline(d,card){
 const o=d.civil.occupancy;
 if(card)return 'Dia civil 00:00–'+card.ate+(card.parcial?' (parcial)':'')+' · afluência de '+number(card.afluencia.central)+' presenças aproximadas · pico de '+pessoas(card.pico)+' · '+card.hora_pico+' · média de '+pessoas(o.mean)+'.';
 return 'Dia civil 00:00–'+d.cutoff+' · pico de '+pessoas(o.peak)+' · '+(o.peakLabel??o.peakTime)+' · média de '+pessoas(o.mean)+'.';
}
export function daySummary(d,card){
 return d?dailyHeadline(d,card)+' Trabalhadores e visitantes podem contribuir para a ocupação.':'Ainda não existe uma revisão publicada para esse dia.';
}

export function isMarketReview(q){
 const text=q.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return /ana filipa/.test(text)||/mercado/.test(text)&&(/\b0?7\b/.test(text)&&/\b14\b/.test(text)||/duas segundas|testemunho|observacao presencial/.test(text));
}
export function marketSummary(days){
 const a=days.find(d=>d.date==='2026-12-07')?.marketReview,b=days.find(d=>d.date==='2026-12-14')?.marketReview;
 if(!a||!b||![a.modeledMean,b.modeledMean].every(Number.isFinite))return 'Consulta a conferência municipal para a comparação entre as duas segundas-feiras.';
 return b.municipalObservation+' Ana Filipa esteve no mercado no dia 14, das '+b.period.join(' às ')+'. Para o mercado superior e inferior em conjunto, o modelo indica uma média de '+pessoas(a.modeledMean)+' no dia 7 e '+pessoas(b.modeledMean)+' no dia 14, durante o mesmo período. '+b.confidence+' A observação refere-se ao mercado e não quantifica as entradas no Largo.';
}
