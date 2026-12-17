const fmt=n=>String(n).padStart(2,'0');
const hour=m=>fmt(Math.floor(m/60))+':'+fmt(m%60);
const zoneNames=['Largo completo','Mercado superior','Mercado inferior','Presépio','Rulotes','Árvore de Natal','Bosque','Coreto'];
export function mountTimeline({host,reportRoot,onFrame}){
 const wrap=document.createElement('section');
 wrap.className='time-atlas';
 wrap.innerHTML='<button class="time-toggle" aria-expanded="false">Histórico</button><div class="time-sheet" hidden><header><strong>Explorar no tempo</strong><button class="time-now">Voltar ao vivo</button></header><label>Dia<select class="time-day"></select></label><label>Comparar com<select class="time-compare"></select></label><label>Espaço<select class="time-zone"></select></label><label>Minuto<input type="time" step="60" class="time-clock" value="13:00"></label><canvas class="time-chart" role="img"></canvas><input aria-label="Percorrer minutos do dia" class="time-range" type="range" min="0" max="1439" value="780"><output aria-live="polite"></output></div>';
 host.append(wrap);
 const el=s=>wrap.querySelector(s), sheet=el('.time-sheet'), toggle=el('.time-toggle'),day=el('.time-day'), compare=el('.time-compare'),zone=el('.time-zone'), range=el('.time-range'),clock=el('.time-clock'),out=el('output');
 zoneNames.forEach((v,i)=>zone.add(new Option(v,String(i+1))));
 let series=null,second=null,token=0,days=[],coverage=null;
 let checking=false;
 async function loadCoverage(){if(checking||coverage)return;checking=true;try{const response=await fetch(new URL("validacao/fontes/cobertura_recepcao.json",reportRoot));if(response.ok)coverage=(await response.json()).days;if(series&&!sheet.hidden)render()}catch{}finally{checking=false}}
 function emit(frame){onFrame(frame);document.dispatchEvent(new CustomEvent('palmela-frame',{detail:frame}))}
 function close(){token++;sheet.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.textContent='Histórico';emit(null)}
 const chart=el('.time-chart');
 function drawChart(col){
  const w=Math.round(chart.getBoundingClientRect().width)||270,h=36,dpr=window.devicePixelRatio||1;
  chart.width=w*dpr;chart.height=h*dpr;const ctx=chart.getContext('2d');ctx.scale(dpr,dpr);
  const a=[...(series?.values()||[])],b=[...(second?.values()||[])];if(!a.length)return;
  const peak=Math.max(1,...a.map(r=>r[col]),...b.map(r=>r[col]));
  const x=m=>m/1439*(w-2)+1;
  for(const [list,color,dash] of [[b,'#89643a',[4,3]],[a,'#27644c',[]]]){
   ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.setLineDash(dash);ctx.beginPath();let last=-2;
   for(const r of list){const [hh,mm]=r[0].split(':').map(Number),m=hh*60+mm,y=h-2-r[col]/peak*(h-5);if(m===last+1)ctx.lineTo(x(m),y);else ctx.moveTo(x(m),y);last=m}ctx.stroke();
  }
  ctx.setLineDash([]);ctx.strokeStyle='#405446';ctx.beginPath();ctx.moveTo(x(Number(range.value)),0);ctx.lineTo(x(Number(range.value)),h);ctx.stroke();
  chart.setAttribute('aria-label','Ocupação estimada ao longo do dia em '+zoneNames[col-1]+'; linha verde para '+day.value+(b.length?', linha tracejada para '+compare.value:'')+'.');
 }
 function render(){
  const h=hour(Number(range.value));clock.value=h;
  const r=series?.get(h);const col=Number(zone.value),s=second?.get(h);
  drawChart(col);if(!r){emit(null);toggle.textContent='Histórico';out.textContent=h+' · minuto indisponível. Mapa em direto.';return}
  emit({day:day.value,row:r});toggle.textContent=day.value.slice(-2)+'/12 · '+h;
  const reception=(date)=>{
   const mask=coverage?.[date]?.measuredStationMaskHex?.slice(2*Number(range.value),2*Number(range.value)+2);
   if(mask?.length!==2)return 'receção por verificar';
   const bits=parseInt(mask,16), stations=bits.toString(2).replaceAll('0','').length;
   if(col===1)return stations?stations+' postos com receção no Largo':'reconstrução sem receção no Largo';
   return (bits & (1<<(col-2)))?'posto local com receção · ocupação modelada':stations?'posto local sem receção · ocupação reconstruída com cobertura parcial':'posto local sem receção · reconstrução sem receção no Largo';
  };
  const gente=n=>n+' '+(Number(n)===1?'pessoa':'pessoas');
  out.textContent=h+' · '+zoneNames[col-1]+' · '+gente(r[col])+' · '+reception(day.value)+(compare.value?(s?' · '+compare.value.slice(-2)+'/12 às '+h+': '+gente(s[col])+' · '+reception(compare.value):' · comparação sem série neste minuto'):'');

 }
 async function load(d){
  if(!d)return null;

  const res=await fetch(new URL('dados/serie_'+d+'.json',reportRoot),{cache:'no-store'});if(!res.ok)throw Error();
  const data=await res.json();if(data.dia!==d)throw Error();
  const rows=new Map(data.minutos.filter(r=>r.length===9&&r.slice(1).every(n=>Number.isSafeInteger(n)&&n>=0)&&r[1]===r.slice(2).reduce((a,b)=>a+b,0)).map(r=>[r[0],r]));
  if(!rows.size)throw Error();return rows;
 }
 async function refresh(){
  const id=++token;series=null;second=null;out.textContent='A carregar o período…';range.disabled=clock.disabled=true;
  try{
   const [a,b]=await Promise.all([load(day.value),load(compare.value)]);if(id!==token)return;
   series=a;second=b;const [hh,mm]=[...a.keys()].at(-1).split(':').map(Number);
   range.max=hh*60+mm;clock.max=hour(Number(range.max));range.value=Math.min(Number(range.value),Number(range.max));range.disabled=clock.disabled=false;render();
  }catch{if(id===token){out.textContent='Falha ao carregar o período. Seleciona o dia para repetir.';emit(null)}}
 }
 async function show(requested){
  sheet.hidden=false;loadCoverage();toggle.setAttribute('aria-expanded','true');const id=++token;
  try{
   if(!days.length){const res=await fetch(new URL('dados/dias.json',reportRoot),{cache:'no-store'});if(!res.ok)throw Error();const d=await res.json();if(id!==token)return;days=d.dias.filter(v=>/^2026-12-\d\d$/.test(v)).sort();if(!days.length)throw Error();
    compare.add(new Option('Sem comparação',''));for(const x of days){day.add(new Option(x.slice(-2)+' dezembro',x));compare.add(new Option(x.slice(-2)+' dezembro',x))}day.value=days.at(-1)}
   if(requested&&days.includes(requested.day)){day.value=requested.day;if(requested.hour&&/^\d\d:\d\d$/.test(requested.hour)){const [h,m]=requested.hour.split(':').map(Number);range.max=1439;range.value=h*60+m}}
   await refresh();
  }catch{if(id===token)out.textContent='Histórico temporariamente indisponível.'}
 }
 toggle.onclick=()=>sheet.hidden?show():close();el('.time-now').onclick=close;
 day.onchange=compare.onchange=refresh;zone.onchange=range.oninput=render;clock.oninput=()=>{if(!clock.value)return;const [h,m]=clock.value.split(':').map(Number);range.value=h*60+m;render()};
 document.addEventListener('palmela-time',e=>show(e.detail));
}
