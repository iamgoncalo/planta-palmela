import {mountTimeline} from './timeline.js?v=9b8916da5e';
import {mountFamily} from './family.js?v=d4757f4cf0';
import {mountComposer} from './composer.js?v=07e1048ce8';
import {createFestivalMap} from './map.js?v=d9ebc0e9d2';
import {mountPanels} from './panels.js?v=3af1531c25';

const api='https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela';
const reportRoot=new URL('../relatorios/',document.baseURI).href;
const names=['Mercado superior','Mercado inferior','Presépio e Pai Natal','Rulotes','Árvore de Natal','Bosque','Coreto, palco e tenda'];
const ids=names.map((_,i)=>'Z0'+(i+1));
const paths={
 family:'M12 5c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1z M12 5v14',
 rotateLeft:'M4 10a8 8 0 1 1 1 8 M4 4v6h6',rotateRight:'M20 10a8 8 0 1 0-1 8 M20 4v6h-6',settings:'M4 7h6m4 0h6M4 17h9m4 0h3 M14 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
 calendar:'M4 5h16v16H4z M8 3v5 M16 3v5 M4 11h16',
 report:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
 chat:'M4 4h16v12H9l-5 4z M8 9h8 M8 12h5',
 pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 layers:'M3 8l9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
 plus:'M12 5v14 M5 12h14',minus:'M5 12h14',fit:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
 close:'M6 6l12 12 M18 6L6 18',right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',external:'M7 17L18 6 M10 6h8v8'
};
const $=s=>document.querySelector(s);
const svg=name=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
document.querySelectorAll('i[data-icon]').forEach(i=>i.innerHTML=svg(i.dataset.icon));
const clock=t=>new Date(t).toLocaleTimeString('pt-PT',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit'});
const dateKey=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date());
let live=null,displayed={},selected=null,view='map',mobilePage=0,returnFocus=null,series=[],lastResponse=0;
const total=new VisorOcupacao(),zones=new VisorZonas();
// Carry the recent trajectory across a reload in this tab.
const stateKey='palmela-v2-visor-1';
function validState(s){
 return s && Number.isSafeInteger(s.valor) && s.valor>=0 && Number.isFinite(s.ultimaMudanca) &&
  Array.isArray(s.historico) && s.historico.every(p=>Number.isSafeInteger(p.valor)&&p.valor>=0&&Number.isFinite(p.fim));
}
try{
 const s=JSON.parse(sessionStorage.getItem(stateKey));
 if(s && Date.now()>=s.at && Date.now()-s.at<60000 && validState(s.total) &&
  ids.every(id=>validState(s.stations?.[id])) && ids.reduce((n,id)=>n+s.stations[id].valor,0)===s.total.valor){
  Object.assign(total,s.total);
  ids.forEach(id=>{zones.postos[id]=Object.assign(new VisorOcupacao(),s.stations[id]);zones.valores[id]=s.stations[id].valor});
 }
}catch{}
window.addEventListener('pagehide',()=>{
 if(total.valor===null)return;
 try{sessionStorage.setItem(stateKey,JSON.stringify({at:Date.now(),total,stations:zones.postos}))}catch{}
});
const map=createFestivalMap($('#map-host'),{onSelect:chooseZone});
let historyRow=null;
mountTimeline({host:$('.atlas'),reportRoot,onFrame(frame){
 historyRow=frame;
 if(!frame){displayed={};updateNumbers();return}
 const d={at:frame.day+'T'+frame.row[0]+':00Z',people_total_est:frame.row[1],zonas:ids.map((id,i)=>({id,nome:names[i],pessoas:frame.row[i+2]}))};
 displayed=Object.fromEntries(d.zonas.map(z=>[z.id,z.pessoas]));
 map.setSnapshot(d,displayed);renderZones();renderSelected();$('#people').textContent=d.people_total_est;
 $('#signal').classList.remove('fresh');$('#fresh').textContent='Histórico · '+frame.day.slice(-2)+'/12 '+frame.row[0];
}});
const panelHost=$('#panel-host');
const panels=mountPanels({host:panelHost,api,getLive:()=>live,openZone:chooseZone,onClose:closePanel,onNavigate:openPanel,reportRoot,logo:new URL('../planta_logo.png',document.baseURI).href});
const family=mountFamily(panelHost,{onClose:closePanel,onZone:chooseZone,onAsk:q=>{openPanel('chat',true);panels.askQuestion(q)}});
$('#map-host').addEventListener('festival-interact',e=>openPanel('family',false,e.detail.id));
function chooseZone(id){
 if(!ids.includes(id))return;
 if(view!=='map')closePanel();
 selected=id;map.select(id);
 $('#zone-card').hidden=false;$('#selected-id').textContent=id.slice(1);
 $('#selected-name').textContent=names[ids.indexOf(id)];renderSelected();renderZones();
}
function renderSelected(){
 if(selected)$('#selected-count').textContent=Number.isInteger(displayed[selected])?displayed[selected]+(displayed[selected]===1?' pessoa estimada':' pessoas estimadas'):'A consultar a ocupação';
}
$('#dismiss-zone').onclick=()=>{selected=null;map.select(null);$('#zone-card').hidden=true;renderZones()};
function row(id,index){
 const b=document.createElement('button');b.type='button';b.className='zone-row'+(selected===id?' current':'');
 b.innerHTML='<span class="id">'+id.slice(1)+'</span><span class="name">'+names[index]+'</span><strong class="value"></strong><i>'+svg('right')+'</i>';
 b.querySelector('.value').textContent=displayed[id]??'…';
 b.onclick=()=>chooseZone(id);return b;
}
function fillList(host,page,size){
 const keys=ids.slice(page*size,(page+1)*size);
 if(host.dataset.keys!==keys.join(',') || host.dataset.selected!==(selected||'')){
  host.replaceChildren(...keys.map(k=>row(k,ids.indexOf(k))));
  host.dataset.keys=keys.join(',');host.dataset.selected=selected||'';
 }else [...host.children].forEach((el,i)=>el.querySelector('.value').textContent=displayed[keys[i]]??'…');
}
function renderZones(){
 if(view==='zones' && panelHost.querySelector('.mobile-zone-list')){
  const host=panelHost.querySelector('.mobile-zone-list');const per=Math.max(1,Math.min(7,Math.floor(host.clientHeight/43)));const pages=Math.ceil(7/per);
  mobilePage=Math.min(mobilePage,pages-1);fillList(host,mobilePage,per);
  panelHost.querySelector('.prev').disabled=mobilePage===0;panelHost.querySelector('.next').disabled=mobilePage===pages-1;
  panelHost.querySelector('.position').textContent=(mobilePage+1)+' de '+pages;
  panelHost.querySelector('.zone-foot').style.visibility=pages>1?'visible':'hidden';
 }
}
new ResizeObserver(()=>{if(view==='zones')renderZones()}).observe(panelHost);
mountComposer($('#composer'),{onAsk:async text=>{
 openPanel('chat',true);
 return panels.askQuestion(text);
}});
new ResizeObserver(()=>{
 const gap=innerHeight-$('#composer').getBoundingClientRect().top;
 document.documentElement.style.setProperty('--composer-offset',Math.ceil(gap)+'px');
}).observe($('#composer'));
$('#turn-left').onclick=()=>map.rotate(-20);$('#turn-right').onclick=()=>map.rotate(20);
function navState(){
 document.querySelectorAll('[data-view]').forEach(b=>{const on=b.dataset.view===view;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
}
function closePanel(){
 if(view==='zones')$('#trend-store').append($('#trend'));
 family.close();panels.close?.();$('#backdrop').classList.remove('docked');
 view='map';$('#backdrop').hidden=true;panelHost.hidden=true;document.querySelector('main').inert=false;$('.topbar').inert=false;
 navState();returnFocus?.focus();returnFocus=null;
}
function openPanel(key,docked=false,guide){
 family.close();
 if(key==='map'){closePanel();return}
 if(view==='map')returnFocus=document.activeElement;
 if(view==='zones' && $('#trend') && !$('#trend-store').contains($('#trend')))$('#trend-store').append($('#trend'));
 view=key;$('#backdrop').classList.toggle('docked',docked);$('#backdrop').hidden=false;panelHost.hidden=false;
 panelHost.setAttribute('aria-modal',String(!docked));
 document.querySelector('main').inert=!docked;$('.topbar').inert=!docked;navState();
 panelHost.setAttribute('aria-label',({family:'Guias e jogos',agenda:'Agenda',reports:'Relatórios',chat:'Chat Planta',zones:'Zonas do recinto'})[key]);
 if(key==='zones'){
  panels.close?.();mobilePage=0;panelHost.innerHTML='<div class="zone-dialog"><header><h2>Zonas do recinto</h2><button class="close" aria-label="Fechar">'+svg('close')+'</button></header><div class="mobile-zone-list"></div><div class="zone-foot"><button class="prev" aria-label="Anterior">'+svg('left')+'</button><span class="position"></span><button class="next" aria-label="Seguinte">'+svg('right')+'</button></div></div>';
  panelHost.querySelector('.mobile-zone-list').before($('#trend'));drawTrend();panelHost.querySelector('.close').onclick=closePanel;panelHost.querySelector('.prev').onclick=()=>{mobilePage--;renderZones()};panelHost.querySelector('.next').onclick=()=>{mobilePage++;renderZones()};renderZones();
 }else if(key==='family'){panels.close();family.open(guide)}else panels.open(key);
 if(!docked)panelHost.focus();
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>openPanel(b.dataset.view));
$('#mobile-zones').onclick=()=>openPanel('zones');
$('#backdrop').onclick=e=>{if(e.target===$('#backdrop'))closePanel()};
document.addEventListener('keydown',e=>{if(view==='map')return;if(e.key==='Escape'){e.preventDefault();closePanel()}else if(e.key==='Tab'&&!$('#backdrop').classList.contains('docked')){
 const controls=[...panelHost.querySelectorAll('button:not(:disabled),a[href],input,select,textarea')].filter(el=>el.offsetParent);
 if(!controls.length){e.preventDefault();return}const first=controls[0],last=controls.at(-1),active=document.activeElement;
 if(e.shiftKey&&(active===first||active===panelHost)){e.preventDefault();last.focus()}else if(!e.shiftKey&&active===last){e.preventDefault();first.focus()}
}});
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{map.setMode(b.dataset.mode);document.querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
$('#plus').onclick=()=>map.zoom(1);$('#minus').onclick=()=>map.zoom(-1);$('#fit').onclick=()=>{$('#dismiss-zone').click();map.reset()};
const atlas=$('.atlas'),full=$('#map-fullscreen');
function fullscreenState(){full.setAttribute('aria-pressed',String(!!document.fullscreenElement||atlas.classList.contains('is-expanded')))}
full.onclick=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else if(atlas.requestFullscreen){try{await atlas.requestFullscreen()}catch{atlas.classList.toggle('is-expanded')}}else atlas.classList.toggle('is-expanded');fullscreenState()};
document.addEventListener('fullscreenchange',fullscreenState);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){atlas.classList.remove('is-expanded');fullscreenState()}});
function updateNumbers(){
 if(historyRow)return;
 if(!live||document.hidden)return;
 const recentResponse=Date.now()-lastResponse<20000;
 const changed=recentResponse&&zones.atualizar(live.zonas,live.people_total_est,total,performance.timeOrigin+performance.now());
 if(changed || !Object.keys(displayed).length){
  displayed={...zones.valores};map.setSnapshot(live,displayed);renderZones();renderSelected();$('#people').textContent=total.valor??'…';
 }
 const age=Date.now()-Date.parse(live.at),fresh=age>=0&&age<12*60000&&recentResponse;
 const text=(fresh?'':'Última · ')+clock(live.at);
 if($('#fresh').textContent!==text)$('#fresh').textContent=text;
 $('#signal').classList.toggle('fresh',fresh);
 $('#people').title='Estimativa consolidada às '+clock(live.at)+': '+live.people_total_est;
}
async function loadJSON(url){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),18000);
 try{const r=await fetch(url,{cache:'no-store',signal:c.signal});if(!r.ok)throw Error(r.status);return await r.json()}finally{clearTimeout(timer)}
}
let polling=false,archiveAttempt=0;
async function loadArchive(){
 if(live||Date.now()-archiveAttempt<60000)return;
 archiveAttempt=Date.now();
 try {
  const d=await loadJSON(reportRoot+'dados/serie_'+dateKey()+'.json');
  const r=d.minutos?.at(-1);
  if(live||!r||!/^\d{2}:\d{2}$/.test(r[0])||d.fuso!=='Europe/Lisbon'||!/^2026-12-\d{2}$/.test(d.dia)||
    r.length!==9||!r.slice(1).every(n=>Number.isSafeInteger(n)&&n>=0)||r.slice(2).reduce((a,b)=>a+b,0)!==r[1])return;
  // The festival is in December, when Lisbon observes UTC.
  live={at:d.dia+'T'+r[0]+':00Z',people_total_est:r[1],sensors:[],zonas:ids.map((id,i)=>({id,nome:names[i],pessoas:r[i+2]}))};
  zones.atualizar(live.zonas,live.people_total_est,total,performance.timeOrigin+performance.now());
  updateNumbers();
 }catch{}
}
async function poll(){
 if(polling||document.hidden)return;polling=true;
 try{
  const d=await loadJSON(api+'/live');const t=Date.parse(d.at);
  if(!Number.isFinite(t)||!Number.isSafeInteger(d.people_total_est)||d.people_total_est<0||!Array.isArray(d.zonas)||d.zonas.length!==7||
    !ids.every(id=>d.zonas.some(z=>z.id===id&&Number.isSafeInteger(z.pessoas)&&z.pessoas>=0))||d.zonas.reduce((n,z)=>n+z.pessoas,0)!==d.people_total_est)throw Error('Amostra inválida');
  if(!live||t>=Date.parse(live.at)){live=d;lastResponse=Date.now();updateNumbers()}
 }catch{if(!live){$('#fresh').textContent='Ligação indisponível · a tentar novamente';await loadArchive()}else updateNumbers()}finally{polling=false}
}
function drawTrend(){
 if(series.length<2)return;const trend=$('#trend');trend.hidden=false;
 const canvas=$('#trend-line'),w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
 const ratio=devicePixelRatio||1;canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
 const c=canvas.getContext('2d');c.scale(ratio,ratio);const vs=series.map(x=>x[1]),min=Math.min(...vs),max=Math.max(...vs);
 const xy=(v,i)=>[i*w/(vs.length-1),max===min?h/2:5+(max-v)*(h-10)/(max-min)];
 c.beginPath();vs.forEach((v,i)=>{const p=xy(v,i);if(!i)c.moveTo(...p);else c.lineTo(...p)});c.strokeStyle='#528463';c.lineWidth=2;c.stroke();
 c.lineTo(w,h);c.lineTo(0,h);c.closePath();const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#88b88d65');g.addColorStop(1,'#88b88d06');c.fillStyle=g;c.fill();
 canvas.setAttribute('aria-label','Ocupação entre '+series[0][0]+' e '+series.at(-1)[0]+', mínimo '+min+' '+(min===1?'pessoa':'pessoas')+', máximo '+max+' '+(max===1?'pessoa':'pessoas')+'.');
 $('#trend-start').textContent=series[0][0];$('#trend-end').textContent=series.at(-1)[0];
}
async function loadTrend(){
 if(document.hidden)return;try{const d=await loadJSON(api+'/serie?dia='+dateKey());series=d.minutos.slice(-60).filter(r=>Number.isSafeInteger(r[1]));drawTrend()}catch{}
}
new ResizeObserver(drawTrend).observe($('#trend-line'));
document.addEventListener('visibilitychange',()=>{if(!document.hidden){poll();loadTrend()}});window.addEventListener('online',poll);
poll();loadTrend();setInterval(poll,5000);setInterval(updateNumbers,250);setInterval(loadTrend,60000);

const deepLink=location.hash.slice(1);
if(['definicoes','sensores'].includes(deepLink)){
 location.replace(new URL('./#'+deepLink,document.baseURI));
}else if(['chat','agenda','relatorio'].includes(deepLink)){
 openPanel(deepLink==='relatorio'?'reports':deepLink);
}
