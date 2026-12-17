import {operationalAnswer} from './operational-chat.js?v=3940024000';
import {localAvailable,startLocal,festivalIntent} from './local-dialogue.js?v=d9715a8768';
import {eventHeadline,publishedIndicators,publishedCard,concernsAttendance,daySummary,dailyHeadline} from './visitor-indicators.js?v=43358a2e8f';
const tz = 'Europe/Lisbon';
const clock = t => new Date(t).toLocaleTimeString('pt-PT',{timeZone:tz,hour:'2-digit',minute:'2-digit'});
const iso = t => new Intl.DateTimeFormat('sv-SE',{timeZone:tz}).format(new Date(t));
const dateLabel = d => new Date(d+'T12:00Z').toLocaleDateString('pt-PT',{day:'numeric',month:'long',timeZone:tz});
const escape = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(id,label,disabled=false)=>'<button type="button" data-action="'+id+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
const option=(d,sel)=>'<option value="'+d+'" '+(d===sel?'selected':'')+'>'+dateLabel(d)+'</option>';
const link=(url,label)=>'<a target="_blank" rel="noopener" href="'+escape(url)+'">'+escape(label)+' <span aria-hidden="true">↗</span></a>';
const pageNav=(page,max)=>'<nav class="pp-pager" aria-label="Paginação">'+button('prev','Anterior',page<=0)+'<span>'+(page+1)+' / '+max+'</span>'+button('next','Seguinte',page+1>=max)+'</nav>';
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
async function request(url,options={},timeout=15000){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
 try{const r=await fetch(url,{...options,signal:ctrl.signal,cache:'no-store'});if(!r.ok)throw Error(String(r.status));return await r.json()}finally{clearTimeout(timer)}
}
export function mountPanels({host, api, getLive, openZone, onClose, onNavigate, reportRoot, logo}){
 const today=()=>iso(Date.now()),root=new URL(reportRoot||'../relatorios/',document.baseURI),report=p=>new URL(p,root).href;
 let view='',page=0,agenda=null,agendaBusy=false,agendaError=false,agendaDay=today(),reportDay='',reportMode='geral',days=[],loadingDays=false,daysError=false;
 let local=false,session=null,starting=false,modelNotice='';
 localAvailable().then(available=>{local=available;if(view==='chat'&&!host.hidden)draw()});
 let pending=false,draft='',messages=[],flatten=[],chatPage=0,cid='';
 try{messages=JSON.parse(sessionStorage.getItem('planta-v2-dialogo-rev2')||'[]').filter(m=>typeof m.q==='string'&&typeof m.a==='string');cid=sessionStorage.getItem('planta-v2-cid')||''}catch{}
 if(!cid){cid=crypto.randomUUID();try{sessionStorage.setItem('planta-v2-cid',cid)}catch{}}
 const current=()=>getLive?.(),saved=()=>{try{sessionStorage.setItem('planta-v2-dialogo-rev2',JSON.stringify(messages.slice(-32)))}catch{}};
 const rowsPerPage=()=>host.clientHeight<450?1:host.clientWidth<450?2:3;
 async function getAgenda(){
  if(agendaBusy)return;agendaBusy=true;agendaError=false;
  try{const d=await request(api+'/calendario');if(!Array.isArray(d.eventos))throw Error();agenda=d.eventos.filter(e=>e.inicio&&['programa','fora','horario'].includes(e.tipo)).sort((a,b)=>Date.parse(a.inicio)-Date.parse(b.inicio));const dates=agenda.map(e=>iso(e.inicio));if(!dates.includes(agendaDay))agendaDay=dates.find(d=>d>=today())||dates.at(-1)||today()}
  catch{agendaError=true}finally{agendaBusy=false;if(view==='agenda'&&!host.hidden)draw()}
 }
 async function getDays(){if(loadingDays)return;loadingDays=true;daysError=false;
  try{const d=await request(report('dados/dias.json'));if(!Array.isArray(d.dias))throw Error();days=[...new Set(['05','06','07','08','09'].map(v=>'2026-12-'+v).concat(d.dias.filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v)),today()<='2026-12-23'?[today()]:[]))].sort();/* auditoria 16/12: o dia corrente aparece sempre */reportDay=days.includes(reportDay)?reportDay:days.at(-1)}
  catch{daysError=true}finally{loadingDays=false;if(view==='reports'&&!host.hidden)draw()}
 }
 function agendaBody(){
  if(!agenda)return '<div class="pp-empty" role="status">'+(agendaError?'Não foi possível carregar o programa. '+button('retry','Tentar novamente'):'A carregar o programa…')+'</div>';
  const dates=[...new Set(agenda.map(e=>iso(e.inicio)))],events=agenda.filter(e=>iso(e.inicio)===agendaDay),hours=events.filter(e=>e.tipo==='horario'),acts=events.filter(e=>e.tipo!=='horario');
  const size=rowsPerPage(),max=Math.max(1,Math.ceil(acts.length/size));page=Math.max(0,Math.min(max-1,page));
  const dayIndex=dates.indexOf(agendaDay);
  const upcoming=agenda.find(e=>e.tipo!=='horario'&&iso(e.inicio)>agendaDay);
  const card=e=>'<article class="pp-event"><time datetime="'+escape(e.inicio)+'">'+clock(e.inicio)+'</time><div><strong>'+escape(e.titulo)+'</strong><small>'+escape(e.local||'Local por publicar')+(e.tipo==='fora'?' · Fora do Largo':'')+'</small>'+((e.tipo!=='fora'&&Date.parse(e.inicio)<=Date.now())?button('time-'+iso(e.inicio)+'T'+clock(e.inicio),'Ocupação à hora da atividade'):'')+'</div></article>';
  return '<div class="pp-day-nav">'+button('day-prev','‹<span class="pp-sr"> Dia anterior</span>',dayIndex<=0)+'<label class="pp-choice"><span class="pp-sr">Data do programa</span><select data-pick="day">'+dates.map(d=>option(d,agendaDay)).join('')+'</select></label>'+button('day-next','›<span class="pp-sr"> Dia seguinte</span>',dayIndex>=dates.length-1)+'</div>'+
   (hours.length?'<p class="pp-hours">Horário do recinto · '+hours.map(e=>clock(e.inicio)+(e.fim?' – '+clock(e.fim):'')).join(' · ')+'</p>':'')+
   '<div class="pp-list">'+(acts.length?acts.slice(page*size,(page+1)*size).map(card).join(''):'<p class="pp-empty">Sem atividades especiais publicadas para este dia.</p>'+(upcoming?'<div class="pp-upcoming"><small>Próxima atividade · '+dateLabel(iso(upcoming.inicio))+'</small>'+card(upcoming)+button('upcoming','Ver este dia')+'</div>':''))+'</div>'+(max>1?pageNav(page,max):'');

 }
 let validatedDays=[];const cards={};
 async function refreshIndicators(){
  try{
   validatedDays=(await publishedIndicators(root)).days;
   if(view==='reports'&&!host.hidden)draw();
  }catch{validatedDays=[]}
 }
 function reportsBody(){
  const tabs='<div class="pp-tabs">'+['geral','diario','24h'].map((m,i)=>'<button type="button" data-action="'+m+'" aria-pressed="'+(m===reportMode)+'">'+['Global','Por dia','Últimas 24 h'][i]+'</button>').join('')+'</div>';
  let card='';
  if(reportMode==='geral')card='<article class="pp-doc"><small>Festival · todos os dias disponíveis</small><h3>Relatório completo</h3>'+link(report('pdf/relatorio_completo.pdf'),'Abrir PDF completo')+'</article><div class="pp-alt">'+link(report('pdf/relatorio_acumulado.pdf'),'Totais de todos os dias')+link(report('validacao/validacao-municipal.pdf'),'Conferência municipal')+link(report('validacao/index.html'),'Validação e metodologia')+link(report('validacao/espaco.html'),'Estações e cobertura')+'</div>';
  if(reportMode==='24h')card='<article class="pp-doc"><small>Janela móvel · hora de Lisboa</small><h3>Ocupação nas últimas 24 horas</h3>'+link(api+'/relatorio.pdf?t='+Date.now(),'Abrir PDF')+'</article>';   // auditoria 16/12: PDF do servidor, nunca HTML
  if(reportMode==='diario')card=days.length?'<label class="pp-choice">Dia do festival<select data-pick="report">'+days.map(d=>option(d,reportDay)).join('')+'</select></label><article class="pp-doc"><small>Relatório diário</small><h3>'+dateLabel(reportDay)+'</h3>'+link(report('pdf/relatorio_'+reportDay+'.pdf'),'Abrir PDF diário')+'</article>':'<p class="pp-empty">'+(daysError?'Falha ao carregar os dias. '+button('retry','Tentar novamente'):'A carregar os dias publicados…')+'</p>';
  const day=validatedDays.find(d=>d.date===reportDay);
  if(reportMode==='diario'&&day){
   const pc=cards[reportDay];if(pc===undefined){cards[reportDay]=null;publishedCard(root,reportDay).then(c=>{cards[reportDay]=c;if(view==='reports'&&!host.hidden)draw()}).catch(()=>{})}
   const parts=[dailyHeadline(day,pc)];
   if(typeof day.stage==='string')parts.push(day.stage);
   if(parts.length)card+='<p class="pp-metrics">'+parts.map(escape).join(' · ')+'</p>';
  }
  return tabs+card;
 }
 function chatBody(){
  const docked=host.parentElement?.classList.contains('docked');
  const width=Math.max(200,host.clientWidth-70),height=Math.max(48,host.clientHeight-(docked?175:310));
  const fontSize=host.clientWidth<450?14:16;
  const lineCount=Math.max(2,Math.floor(height/(fontSize*1.52)));
  const charsPerLine=Math.max(12,Math.floor(width/(fontSize*.7)));
  const wrap=text=>{
   const lines=[];
   for(const para of text.split(/\r?\n/)){
    let line='';
    for(let word of para.split(/\s+/).filter(Boolean)){
     if(line && line.length+word.length+1>charsPerLine){lines.push(line);line=''}
     while(word.length>charsPerLine){lines.push(word.slice(0,charsPerLine));word=word.slice(charsPerLine)}
     line+=(line?' ':'')+word;
    }
    lines.push(line);
   }
   return lines;
  };
  flatten=[];
  let latestStart=0;
  for(const [index,m] of messages.entries()){
   const qs=wrap(m.q),ans=wrap(m.a);
   while(qs.length>lineCount)flatten.push({q:qs.splice(0,lineCount).join('\n')});
   const room=lineCount-qs.length-1;
   latestStart=flatten.length;
   if(room<1){flatten.push({q:qs.join('\n')});latestStart=flatten.length;}
   else flatten.push({q:qs.join('\n'),a:ans.splice(0,room).join('\n')});
   while(ans.length)flatten.push({a:ans.splice(0,lineCount).join('\n')});
   flatten.at(-1).action=m.action;
   for(let p=latestStart;p<flatten.length;p++)flatten[p].index=index;
  }
  chatPage=chatPage===Infinity?latestStart:Math.max(0,Math.min(chatPage,flatten.length-1));
  const m=flatten[chatPage];
  const content=m?'<article class="pp-message">'+(m.q?'<div class="pp-user"><small>Tu</small><p>'+escape(m.q)+'</p></div>':'')+(m.a?'<div class="pp-answer"><img src="'+escape(logo)+'" alt="Planta Smart Homes"><div><small>Planta</small><p>'+escape(m.a)+'</p></div></div>':'')+(m.action==='municipal'?link(report('validacao/camara.html'),'Conferência municipal'):m.action?button(m.action,m.action==='retry-chat'?'Repetir pergunta':m.action==='reports'?'Abrir relatórios':m.action.startsWith('zone-')?'Mostrar zona':m.action.startsWith('day-')?'Abrir diário':'Ver programa'):'')+'</article>'+(flatten.length>1?pageNav(chatPage,flatten.length):''):
  '<section class="pp-welcome"><h3>O que queres saber sobre o festival?</h3><div class="pp-chips">'+['Quantas pessoas estão agora?','Onde há mais pessoas?','Ver programa','Ver relatórios'].map((q,i)=>button('q'+i,q)).join('')+'</div></section>';
  const modelChoice=local?'<button type="button" class="pp-model" data-action="local" aria-pressed="'+Boolean(session)+'" '+(pending||starting?'disabled':'')+'>'+(starting?'A ativar…':session?'Modelo local ativo':'Ativar modelo local')+'</button>':'';
  return content+modelChoice+(modelNotice?'<small role="status">'+escape(modelNotice)+'</small>':'')+'<form class="pp-form"><input aria-label="Mensagem para a Planta" placeholder="Pergunta à Planta…" maxlength="300" value="'+escape(draft)+'"><button type="submit" '+(pending?'disabled':'')+'>'+(pending?'A responder…':'Enviar')+'</button></form>';
 }
 function chatPageMessageIndex(){return flatten[chatPage]?.index??messages.length-1}
 function draw(){if(!view)return;const titles={agenda:'Agenda',reports:'Relatórios',chat:'Conversa com a Planta'};host.innerHTML='<div class="pp"><header>'+(view==='chat'?'<img src="'+escape(logo)+'" alt="Planta Smart Homes">':'')+'<h2>'+titles[view]+'</h2><button type="button" data-action="close" aria-label="Fechar painel">×</button></header><div class="pp-body">'+(view==='agenda'?agendaBody():view==='reports'?reportsBody():chatBody())+'</div></div>'}
 function open(next){if(!['agenda','reports','chat'].includes(next))return;view=next;page=0;if(next==='agenda')getAgenda();if(next==='reports'){if(!days.length)getDays();refreshIndicators()}draw()}
 async function ask(raw,keepDraft=false,retry=false){
  const q=raw.trim();if(!q||q.length>300||pending)return false;pending=true;if(!keepDraft)draft='';const m={q,a:'A responder…'};if(retry)messages[chatPageMessageIndex()]=m;else messages.push(m);chatPage=Infinity;draw();
  let norm=normalize(q);const l=current();
  const previous=messages[messages.indexOf(m)-1];
  const followup=/^(e )?(ontem|amanha|hoje|no dia|dia|em \d)/.test(norm);
  if(followup&&previous?.topic)norm=previous.topic+' '+norm;
  try{
   const diaM=norm.match(/\bdia\s+(\d{1,2})\b|\b(\d{1,2})(?:\/12| de dezembro)\b/);
   const askedDate=diaM?'2026-12-'+String(diaM[1]||diaM[2]).padStart(2,'0'):iso(Date.now()+(/amanha/.test(norm)?86400000:/ontem/.test(norm)?-86400000:0));
   const remote=async()=>{
    const history=messages.slice(0,messages.indexOf(m)).filter(x=>x.action!=='retry-chat').slice(-3).flatMap(x=>[{papel:'user',texto:x.q.slice(0,500)},{papel:'assistente',texto:x.a.slice(0,500)}]);
    const d=await request(api+'/bot',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({q,cid,historico:history})},18000);
    if(typeof d.text!=='string'||!d.text.trim())throw Error();
    const standard=d.fonte==='dados'&&/agora est[aã]o|neste momento|movimento do largo|ocupação do recinto/i.test(d.text);
    const relevant=/pessoas|visitantes|multidao|ocupacao|lotacao|movimento|gente/.test(norm)&&!q.includes('Texto anexado:');
    m.a=standard&&!relevant?'Os dados publicados do festival não respondem a essa pergunta. Posso consultar o programa, a ocupação por zona e os relatórios.':d.text.trim();
   };
   if(session&&!q.includes('Texto anexado:')&&!concernsAttendance(norm)&&!followup){
    const labels={schedule:'atividades',live:'quantas pessoas agora',busy:'onde ha mais pessoas',reports:'relatorio'};
    const label=await festivalIntent(session,q);
    if(labels[label])norm+=' '+labels[label];
   }
   const operational=q.includes('Texto anexado:')?null:await operationalAnswer(norm,{live:l,contextZone:previous?.action?.startsWith('zone-')?previous.action.slice(5):null,readSpatial:()=>request(new URL('../dados/spatial-v3.json',root)),readIndicators:()=>publishedIndicators(root),readCard:id=>publishedCard(root,id)});
   if(operational){Object.assign(m,operational)}
   else if(q.includes('\n\nTexto anexado:\n')&&!session)await remote();
   else if(/horario|a que horas|quando abre|quando fecha|atividades|concertos|programacao|programa de/.test(norm)){
    m.topic='programacao';const data=(await request(api+'/calendario')).eventos;
    const entries=data.filter(e=>e.inicio&&iso(e.inicio)===askedDate);
    const hours=entries.filter(e=>e.tipo==='horario');
    const acts=entries.filter(e=>['programa','fora'].includes(e.tipo)).sort((a,b)=>Date.parse(a.inicio)-Date.parse(b.inicio));
    m.a=dateLabel(askedDate)+'. '+(hours.length?'Horário do recinto: '+hours.map(e=>clock(e.inicio)+(e.fim?'–'+clock(e.fim):'')).join(', ')+'. ':'')+(acts.length?acts.map(e=>clock(e.inicio)+' · '+e.titulo+(e.local?' ('+e.local+')':'')).join('\n'):'Sem atividades especiais publicadas para este dia.');m.action='agenda';agendaDay=askedDate;
   } else if(concernsAttendance(norm)){
    m.topic='afluencia';const document=await publishedIndicators(root);
    const global=!diaM&&/festival (todo|inteiro)|todos os dias|total do festival|global/.test(norm);
    if(global){
     m.a=eventHeadline(document.days,await publishedCard(root,'acumulado').catch(()=>null));
     reportMode='geral';
    }else{
     const day=document.days.find(d=>d.date===askedDate),card=await publishedCard(root,askedDate).catch(()=>null);
     if(askedDate===today()&&(!card||!day)){   // auditoria 16/12: hoje responde sempre à hora atual, a partir da /serie do servidor (mesmo motor do PDF)
      const s=await request(api+'/serie?dia='+askedDate).catch(()=>null),mm=(s?.minutos||[]).filter(r=>Array.isArray(r)&&Number.isFinite(r[1]));
      if(mm.length){const pk=mm.reduce((a,b)=>b[1]>a[1]?b:a);const pp=n=>n+' '+(Number(n)===1?'pessoa':'pessoas');m.a='Hoje, até às '+mm.at(-1)[0]+': agora '+pp(mm.at(-1)[1])+'; pico de '+pp(pk[1])+' às '+pk[0]+'.'}
      else m.a=dateLabel(askedDate)+'. '+daySummary(day,card);
     }else m.a=dateLabel(askedDate)+'. '+daySummary(day,card);
     reportMode='diario';reportDay=askedDate;
    }
    m.action='reports';
   } else if(/relatorio|\bpdf\b/.test(norm)&&!/quant|visit|pico|ocupacao/.test(norm)){m.a='Podes consultar o relatório global, escolher um dia do festival ou abrir a ocupação das últimas 24 horas.';m.action='reports'}
   else if(/^(ver programa|agenda|programa)$/.test(norm)){m.a='A agenda reúne as atividades, os locais e os horários publicados. Escolhe uma data para ver o programa completo.';m.action='agenda'}
   else if(l?.at&&Array.isArray(l.zonas)&&/onde ha mais pessoas/.test(norm)){const z=l.zonas.filter(z=>Number.isFinite(z.pessoas)).sort((a,b)=>b.pessoas-a.pessoas)[0];m.a=z?'Às '+clock(l.at)+', a maior ocupação pelo modelo era em '+z.nome+', com '+z.pessoas+' '+(z.pessoas===1?'pessoa':'pessoas')+'.':'A distribuição por zona está indisponível.'}
   else if(l?.at&&l.people_total_est!=null&&/quantas pessoas.*agora/.test(norm)){m.a='Às '+clock(l.at)+' de '+dateLabel(iso(l.at))+', a ocupação pelo modelo do recinto era de '+l.people_total_est+' '+(Number(l.people_total_est)===1?'pessoa':'pessoas')+'.'}
   else if(session)m.a='Posso consultar o programa, a ocupação atual e os relatórios publicados. Qual queres explorar?';
   else await remote();
   return true;
  }catch{m.a='Não foi possível obter a resposta neste momento.';m.action='retry-chat';return false}finally{pending=false;saved();chatPage=Infinity;if(view==='chat'&&!host.hidden)draw()}
 }
 host.addEventListener('input',e=>{if(e.target.matches('.pp-form input'))draft=e.target.value});
 host.addEventListener('submit',e=>{if(!e.target.matches('.pp-form'))return;e.preventDefault();ask(draft)});
 host.addEventListener('change',e=>{if(e.target.dataset.pick==='day'){agendaDay=e.target.value;page=0}else if(e.target.dataset.pick==='report')reportDay=e.target.value;else return;draw();host.querySelector('select')?.focus()});
 host.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;if(a==='local'){
   if(pending||starting)return;
   if(session){session.destroy();session=null;modelNotice='';draw();return}
   starting=true;const creation=Promise.resolve().then(()=>startLocal());draw();
   creation.then(s=>{session=s;modelNotice='Interpretação neste dispositivo. Respostas com dados do festival.'}).catch(()=>{modelNotice='Modelo indisponível. A conversa com dados do festival continua disponível.'}).finally(()=>{starting=false;if(view==='chat')draw()});return
  }if(/^time-2026-12-\d{2}T\d{2}:\d{2}$/.test(a)){onClose();const [day,hour]=a.slice(5).split('T');document.dispatchEvent(new CustomEvent('palmela-time',{detail:{day,hour}}));return}if(/^zone-Z0[1-7]$/.test(a)){onClose();openZone(a.slice(5));return}if(/^day-2026-12-\d{2}$/.test(a)){reportDay=a.slice(4);reportMode='diario';onNavigate('reports');return}if(a==='close')return onClose();if(a==='retry-chat')return ask(messages[chatPageMessageIndex()].q,true,true);if(a==='day-prev'||a==='day-next'||a==='upcoming'){const dates=[...new Set(agenda.map(e=>iso(e.inicio)))];agendaDay=a==='upcoming'?iso(agenda.find(e=>e.tipo!=='horario'&&iso(e.inicio)>agendaDay).inicio):dates[dates.indexOf(agendaDay)+(a==='day-next'?1:-1)];page=0;draw();host.querySelector('select')?.focus();return}if(['reports','agenda'].includes(a))return onNavigate?onNavigate(a):open(a);if(a==='retry'){if(view==='agenda')getAgenda();else getDays()}else if(a==='prev'||a==='next'){const p=a==='next'?1:-1;if(view==='chat')chatPage+=p;else page+=p}else if(['geral','diario','24h'].includes(a))reportMode=a;else if(/^q[0-3]$/.test(a))return ask(b.textContent);draw();host.querySelector('[data-action="'+a+'"]:not(:disabled)')?.focus()});
 new ResizeObserver(()=>{if(!host.hidden&&view&&document.activeElement?.tagName!=='INPUT')draw()}).observe(host);
 return {open,askQuestion(text){open('chat');return ask(String(text||''),true)},close(){view=''},refresh(){if(view==='agenda'&&agendaError&&!agendaBusy)getAgenda()}};
}
