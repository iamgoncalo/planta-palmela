/* Planta Smart Homes · Palmela — fluxos ao vivo no mapa (8 tipos).
   Fontes: pessoas = leituras publicadas em /live (medido); vento, calor do ar, chuva/humidade = Open-Meteo (meteorologia);
   composição do ar = Open-Meteo Air Quality (CAMS); sol = posição solar calculada (astronomia);
   acústica e eletricidade/iluminação = estimativas derivadas (identificadas como «estimado»). Sem chamadas a LLM. */
(function(){
'use strict';
var LAT=38.57128, LON=-8.90262;
var CHAFARIZ=[-8.90298,38.57155];
var MOBILE=function(){return innerWidth<=760};
var F=[
 {k:'ar',nome:'Ar / vento',cor:'#9fd8ff',fonte:'meteorologia'},
 {k:'calor',nome:'Calor',cor:'#ff9f43',fonte:'meteorologia + ocupação'},
 {k:'sol',nome:'Luz / sol',cor:'#ffd84d',fonte:'calculado'},
 {k:'agua',nome:'Água',cor:'#4fb3ff',fonte:'meteorologia'},
 {k:'eletr',nome:'Eletricidade',cor:'#7cf0ff',fonte:'estimado'},
 {k:'acust',nome:'Acústica',cor:'#c792ff',fonte:'estimado'},
 {k:'pessoas',nome:'Pessoas',cor:'#3ddc97',fonte:'ocupação por zona'},
 {k:'comp',nome:'Composição do ar',cor:'#b6f26b',fonte:'qualidade do ar'}
];
var ON={};F.forEach(function(f){ON[f.k]=false});
try{var sv=JSON.parse(localStorage.getItem('palmela_fluxos_mapa2')||'null');if(sv)for(var k in sv)if(k in ON)ON[k]=!!sv[k]}catch(e){}
var MET=null, AQ=null;
function nf(v,d){return (v==null||!isFinite(v))?'—':Number(v).toLocaleString('pt-PT',{minimumFractionDigits:d||0,maximumFractionDigits:d||0})}
function getMap(){try{return (typeof map!=='undefined'&&map)?map:null}catch(e){return null}}
function getLive(){try{return (typeof LIVE!=='undefined'&&LIVE)?LIVE:null}catch(e){return null}}
async function meteo(){
 try{var r=await fetch('https://api.open-meteo.com/v1/forecast?latitude='+LAT+'&longitude='+LON+'&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,cloud_cover,shortwave_radiation,is_day&timezone=Europe%2FLisbon',{cache:'no-store'});
  if(r.ok){var j=await r.json();if(j&&j.current)MET=j.current}}catch(e){}
 try{var r2=await fetch('https://air-quality-api.open-meteo.com/v1/air-quality?latitude='+LAT+'&longitude='+LON+'&current=pm2_5,pm10,nitrogen_dioxide,ozone,european_aqi&timezone=Europe%2FLisbon',{cache:'no-store'});
  if(r2.ok){var j2=await r2.json();if(j2&&j2.current)AQ=j2.current}}catch(e){}
 painel();
}
function sol(dt){var rad=Math.PI/180,d=dt/86400000-10957.5,g=(357.529+0.98560028*d)*rad,q=280.459+0.98564736*d,L=(q+1.915*Math.sin(g)+0.020*Math.sin(2*g))*rad,e=(23.439-0.00000036*d)*rad;
 var ra=Math.atan2(Math.cos(e)*Math.sin(L),Math.cos(L)),dec=Math.asin(Math.sin(e)*Math.sin(L));var gm=(18.697374558+24.06570982441908*d)%24;var H=(gm*15+LON)*rad-ra,la=LAT*rad;
 var el=Math.asin(Math.sin(la)*Math.sin(dec)+Math.cos(la)*Math.cos(dec)*Math.cos(H));var az=Math.atan2(-Math.sin(H),Math.tan(dec)*Math.cos(la)-Math.sin(la)*Math.cos(H));
 return {el:el/rad,az:((az/rad)+360)%360}}
function zonas(){var L=getLive();if(!L||!Array.isArray(L.sensors))return [];var zs=L.zonas||[];
 return L.sensors.map(function(s,i){var z=zs[i]||{};return {id:z.id||s.sensor_id,nome:(z.nome||s.zona||'').replace(/^Zona \d · /,''),p:Math.max(0,Number(z.pessoas!=null?z.pessoas:s.pessoas)||0),lon:s.lon,lat:s.lat}}).filter(function(z){return isFinite(z.lon)&&isFinite(z.lat)})}
function dB(p){return 10*Math.log10(Math.pow(10,4.2)+p*Math.pow(10,5.0))}
function luzesLigadas(){return sol(Date.now()).el< -0.8}
function aqTxt(a){if(a==null)return '—';return a<=20?'bom':a<=40?'razoável':a<=60?'moderado':a<=80?'fraco':'muito fraco'}
function rumo(d){return ['N','NE','E','SE','S','SO','O','NO'][Math.round(((d%360)+360)%360/45)%8]}
function valores(){var z=zonas(),tot=z.reduce(function(a,b){return a+b.p},0),s=sol(Date.now()),L=getLive();
 var pt=L&&isFinite(L.people_total_est)?L.people_total_est:tot;var mx=z.reduce(function(a,b){return Math.max(a,dB(b.p))},0);
 return {
  ar: MET? nf(MET.wind_speed_10m,0)+' km/h de '+rumo(MET.wind_direction_10m)+' · rajadas '+nf(MET.wind_gusts_10m,0):'a atualizar',
  calor: (MET? nf(MET.temperature_2m,1)+' °C':'— °C')+' · calor humano ≈ '+nf(pt*0.1,1)+' kW',
  sol: s.el>0? 'Sol a '+nf(s.el,0)+'° · azimute '+nf(s.az,0)+'°'+(MET&&MET.shortwave_radiation!=null?' · '+nf(MET.shortwave_radiation,0)+' W/m²':''):'Noite · sol '+nf(s.el,0)+'° abaixo do horizonte',
  agua: MET? 'Chuva '+nf(MET.precipitation,1)+' mm · humidade '+nf(MET.relative_humidity_2m,0)+' % · chafariz':'chafariz do Largo',
  eletr: luzesLigadas()? 'Iluminação de Natal ligada':'Iluminação em repouso (dia)',
  acust: z.length? 'Até ≈ '+nf(mx,0)+' dB(A) nas zonas':'a atualizar',
  pessoas: z.length? (function(){var n=Math.round(Number(pt));return (Number.isFinite(n)?n.toLocaleString('pt-PT'):'–')+' '+(n===1?'pessoa':'pessoas')+' a circular entre 7 zonas'})():'a atualizar',
  comp: AQ? 'Ar '+aqTxt(AQ.european_aqi)+' · PM2,5 '+nf(AQ.pm2_5,1)+' · NO₂ '+nf(AQ.nitrogen_dioxide,0)+' µg/m³':'a atualizar'
 }}
// ---------- painel ----------
var css=document.createElement('style');css.textContent=
'#fxp{position:fixed;left:16px;top:92px;width:min(300px,calc(100vw - 32px));z-index:7;padding:0;overflow:hidden;border-radius:18px;max-height:min(560px,calc(100vh - 180px));transition:width .34s cubic-bezier(.2,.7,.2,1),opacity .28s ease,transform .28s ease,max-height .34s cubic-bezier(.2,.7,.2,1)}'+
'#fxp.is-min{width:max-content;max-width:min(220px,calc(100vw - 28px));max-height:46px}'+
'#fxp.is-min .fx-body{position:absolute;width:0;height:0;overflow:hidden;opacity:0;visibility:hidden;pointer-events:none}'+
'#fxp .fx-tog{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:10px;height:44px;padding:0 10px 0 12px;width:auto;color:#f4f7f5}'+
'#fxp:not(.is-min) .fx-tog{width:100%}'+
'#fxp .fx-tog:focus-visible{outline:2px solid #3ddc97;outline-offset:-3px;border-radius:16px}'+
'#fxp .fx-mark{width:8px;height:8px;border-radius:50%;background:#3ddc97;box-shadow:0 0 0 3px rgba(61,220,151,.18),0 0 12px rgba(61,220,151,.85);flex:none}'+
'#fxp .fx-lab{font-weight:700;font-size:12.5px;letter-spacing:.01em;white-space:nowrap}'+
'#fxp .fx-ico{margin-left:auto;width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.1);display:grid;place-items:center;flex:none}'+
'#fxp .fx-ico::before{content:"";width:6px;height:6px;border-right:1.6px solid #f4f7f5;border-bottom:1.6px solid #f4f7f5;transform:rotate(45deg) translate(-1px,-1px);transition:transform .28s cubic-bezier(.2,.7,.2,1)}'+
'#fxp:not(.is-min) .fx-ico::before{transform:rotate(225deg) translate(-1px,-1px)}'+
'#fxp .fx-body{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .34s cubic-bezier(.2,.7,.2,1),opacity .22s ease}'+
'#fxp.is-min .fx-body{grid-template-rows:0fr;opacity:0;pointer-events:none}'+
'#fxp .fx-clip{overflow:hidden;min-height:0}'+
'#fxp .fx-hint{margin:0 12px 6px;color:var(--mu,#93a69c);font-size:10.5px}'+
'#fxp .fxl{padding:0 6px 8px}'+
'#fxp .fxr{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:12px 1fr;gap:1px 9px;align-items:center;width:100%;text-align:left;padding:6px 8px;border-radius:11px;transition:background .2s,opacity .2s}'+
'#fxp .fxr:hover{background:rgba(255,255,255,.05)}#fxp .fxr.off{opacity:.38}'+
'#fxp .fxd{width:10px;height:10px;border-radius:50%;grid-row:span 2;box-shadow:0 0 10px currentColor;background:currentColor}'+
'#fxp .fxn{font-weight:650;font-size:12.5px;display:flex;justify-content:space-between;gap:6px}#fxp .fxn i{font-style:normal;font-weight:500;font-size:9.5px;color:var(--mu,#93a69c);text-transform:uppercase;letter-spacing:.06em}'+
'#fxp .fxv{font-size:11.5px;color:#cfdcd5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
'#fxp .fxt{display:none}#fxcv{position:absolute;left:0;top:0;width:100%!important;height:100%!important;pointer-events:none;z-index:0}'+
'body.fxpn #fxp{opacity:0;pointer-events:none;transform:translateY(-6px)}'+
'@media (max-width:1100px) and (min-width:761px){#fxp:not(.is-min){width:min(250px,calc(100vw - 32px))}}'+
'@media (max-width:760px){#fxp{left:10px;width:min(300px,calc(100vw - 20px))}#fxp.is-min{left:10px;width:max-content}'+
'#fxp:not(.is-min){width:calc(100vw - 20px)}#fxp .fxl{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:0 8px 8px}'+
'#fxp .fxr{grid-template-columns:8px 1fr;padding:5px 6px;gap:0 5px;background:rgba(255,255,255,.04)}#fxp .fxd{width:7px;height:7px;grid-row:auto}#fxp .fxn{font-size:10.5px;white-space:nowrap;overflow:hidden}#fxp .fxn i,#fxp .fxv{display:none}#fxp .fxt{display:block;grid-column:1/-1;font-size:10px;color:#cfdcd5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}';
document.head.appendChild(css);
var CURTO={ar:'Vento',calor:'Calor',sol:'Sol',agua:'Água',eletr:'Energia',acust:'Som',pessoas:'Pessoas',comp:'Ar'};
var aberto=false;try{aberto=sessionStorage.getItem('palmela_fx_open')==='1'}catch(e){}
var P=document.createElement('section');P.id='fxp';P.className='gl'+(aberto?'':' is-min');P.setAttribute('aria-label','Fluxos ao vivo');
P.innerHTML='<button type="button" class="fx-tog" aria-expanded="'+(aberto?'true':'false')+'" aria-controls="fx-body"><span class="fx-mark" aria-hidden="true"></span><span class="fx-lab">Fluxos ao vivo</span><span class="fx-ico" aria-hidden="true"></span></button><div class="fx-body" id="fx-body"><div class="fx-clip"><p class="fx-hint">Toca um tipo para mostrar ou ocultar no mapa.</p><div class="fxl">'+F.map(function(f){return '<button type="button" class="fxr" data-k="'+f.k+'" style="color:'+f.cor+'"><span class="fxd"></span><span class="fxn" style="color:#f1f5f2"><span>'+f.nome+'</span><i>'+f.fonte+'</i></span><span class="fxv"></span><span class="fxt"></span></button>'}).join('')+'</div></div></div>';
document.body.appendChild(P);
function setFluxos(on){P.classList.toggle('is-min',!on);var b=P.querySelector('.fx-tog');if(b)b.setAttribute('aria-expanded',on?'true':'false');try{sessionStorage.setItem('palmela_fx_open',on?'1':'0')}catch(e){}placeFluxos()}
P.querySelector('.fx-tog').addEventListener('click',function(e){e.preventDefault();e.stopPropagation();setFluxos(P.classList.contains('is-min'))});
function placeFluxos(){var top=document.getElementById('top'),nav=document.getElementById('nav'),com=document.getElementById('com'),chat=document.getElementById('chat'),v3=document.getElementById('v3');
 var y=top?Math.round(top.getBoundingClientRect().bottom)+10:92;
 if(document.body.classList.contains('adm')&&com&&getComputedStyle(com).display!=='none'){var cr=com.getBoundingClientRect();if(cr.height>24&&cr.top<140&&cr.bottom>y-8)y=Math.round(cr.bottom)+10}
 var limit=innerHeight-12;
 if(nav){var nr=nav.getBoundingClientRect();if(nr.top>80&&nr.top<innerHeight)limit=Math.min(limit,Math.round(nr.top)-8)}
 if(chat){var hr=chat.getBoundingClientRect();if(hr.height>20&&hr.top>80)limit=Math.min(limit,Math.round(hr.top)-8)}
 if(v3){var vr=v3.getBoundingClientRect();if(vr.top>80&&vr.left<180)limit=Math.min(limit,Math.round(vr.top)-8)}
 P.style.left=(innerWidth<=760?10:16)+'px';P.style.top=Math.max(8,y)+'px';P.style.bottom='auto';P.style.maxHeight=Math.max(44,limit-y)+'px'}
addEventListener('resize',placeFluxos);placeFluxos();setInterval(placeFluxos,400);
P.addEventListener('click',function(e){var b=e.target.closest('.fxr');if(!b||P.classList.contains('is-min'))return;var k=b.dataset.k;ON[k]=!ON[k];try{localStorage.setItem('palmela_fluxos_mapa2',JSON.stringify(ON))}catch(_){}painel()});
function curtos(){var z=zonas(),s=sol(Date.now()),L=getLive(),mx=z.reduce(function(a,b){return Math.max(a,dB(b.p))},0);return {ar:MET?nf(MET.wind_speed_10m,0)+' km/h '+rumo(MET.wind_direction_10m):'…',calor:MET?nf(MET.temperature_2m,1)+' °C':'…',sol:s.el>0?nf(s.el,0)+'°':'noite',agua:MET?nf(MET.relative_humidity_2m,0)+' % HR':'…',eletr:luzesLigadas()?'ligada':'repouso',acust:z.length?'≈ '+nf(mx,0)+' dB':'…',pessoas:L&&isFinite(L.people_total_est)?nf(L.people_total_est,0):'…',comp:AQ?aqTxt(AQ.european_aqi):'…'}}
function painel(){var v=valores(),c=curtos();P.querySelectorAll('.fxr').forEach(function(b){var k=b.dataset.k;b.classList.toggle('off',!ON[k]);b.querySelector('.fxv').textContent=v[k];var t=b.querySelector('.fxt');t.textContent=c[k];b.querySelector('.fxn span').textContent=MOBILE()?CURTO[k]:F.filter(function(f){return f.k===k})[0].nome;b.title=F.filter(function(f){return f.k===k})[0].nome+': '+v[k]})}
// ---------- canvas ----------
var cv=null,ctx=null,W=0,H=0,DPR=1,parts=[],movers=[],motes=[],t0=performance.now();
function rnd(a,b){return a+Math.random()*(b-a)}
function setup(){var m=getMap();if(!m||cv)return !!cv;var c=m.getContainer();cv=document.createElement('canvas');cv.id='fxcv';var cc=c.querySelector('.maplibregl-canvas-container');
 if(cc&&cc.nextSibling)c.insertBefore(cv,cc.nextSibling);else c.appendChild(cv);ctx=cv.getContext('2d');resize();addEventListener('resize',function(){resize();painel()});return true}
function resize(){if(!cv)return;DPR=Math.min(2,devicePixelRatio||1);W=cv.clientWidth;H=cv.clientHeight;cv.width=W*DPR;cv.height=H*DPR;
 var n=MOBILE()?70:150;parts=[];for(var i=0;i<n;i++)parts.push({x:rnd(0,W),y:rnd(0,H),a:rnd(0,1)});motes=[];for(var j=0;j<(MOBILE()?30:60);j++)motes.push({x:rnd(0,W),y:rnd(0,H),r:rnd(1,2.4),ph:rnd(0,6.28)})}
function mpp(m){var a=m.project([LON,LAT]),b=m.project([LON+10/(111319.49*Math.cos(LAT*Math.PI/180)),LAT]);return 10/Math.max(1e-6,Math.hypot(b.x-a.x,b.y-a.y))}
function pick(zs,tot){var r=Math.random()*tot;for(var i=0;i<zs.length;i++){r-=zs[i].p+0.5;if(r<=0)return zs[i]}return zs[zs.length-1]}
var __last=0;function frame(now){requestAnimationFrame(frame);if(now-__last<31)return;__last=now;frame2(now)}
function frame2(now){if(document.hidden)return;if(!setup())return;var m=getMap();
 var pn=document.getElementById('pn');document.body.classList.toggle('fxpn',!!(pn&&pn.classList.contains('open')));
 if(cv.clientWidth!==W||cv.clientHeight!==H)resize();var t=(now-t0)/1000;ctx.setTransform(DPR,0,0,DPR,0,0);ctx.clearRect(0,0,W,H);
 if(!Object.values(ON).some(Boolean))return; var zs=zonas(),k=1/mpp(m),hub=zs.filter(function(z){return z.id==='Z07'})[0]||zs[0],s=sol(Date.now()),bear=m.getBearing();
 var P2=zs.map(function(z){var q=m.project([z.lon,z.lat]);return {x:q.x,y:q.y,p:z.p,id:z.id}});
 // luz / sol
 if(ON.sol){var ang=(s.az-bear-90)*Math.PI/180,cx=W/2+Math.cos(ang)*Math.max(W,H)*0.62,cy=H/2+Math.sin(ang)*Math.max(W,H)*0.62;
  if(s.el>0){var gS=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.max(W,H));gS.addColorStop(0,'rgba(255,216,77,'+(0.10+Math.min(0.18,s.el/200))+')');gS.addColorStop(1,'rgba(255,216,77,0)');ctx.fillStyle=gS;ctx.fillRect(0,0,W,H);
   ctx.strokeStyle='rgba(255,216,77,.20)';ctx.lineWidth=1.2;for(var r=0;r<9;r++){var a2=ang+Math.PI+(r-4)*0.07+Math.sin(t*0.3+r)*0.01;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+Math.cos(a2)*Math.max(W,H)*1.3,cy+Math.sin(a2)*Math.max(W,H)*1.3);ctx.stroke()}}
  if(s.el>0){var ex=W/2+Math.cos(ang)*(Math.min(W,H)/2-40),ey=H/2+Math.sin(ang)*(Math.min(W,H)/2-40);ctx.beginPath();ctx.arc(ex,ey,9+Math.sin(t*2)*1.2,0,6.283);ctx.fillStyle=s.el>0?'rgba(255,216,77,.95)':'rgba(255,216,77,.35)';ctx.fill();
  ctx.strokeStyle='rgba(255,216,77,.55)';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(ex,ey,15,0,6.283);ctx.stroke();ctx.font='600 10.5px system-ui,sans-serif';ctx.fillStyle='rgba(255,236,170,.95)';ctx.textAlign='center';ctx.fillText('Sol '+Math.round(s.el)+'°',ex,ey+29)}}
 // calor
 if(ON.calor)P2.forEach(function(z){var r=(14+5*Math.sqrt(z.p))*k,pu=1+Math.sin(t*1.6+z.x)*0.06;var g=ctx.createRadialGradient(z.x,z.y,0,z.x,z.y,r*pu);var a=0.16+Math.min(0.32,z.p*0.02);g.addColorStop(0,'rgba(255,120,40,'+a+')');g.addColorStop(.55,'rgba(255,159,67,'+(a*0.5)+')');g.addColorStop(1,'rgba(255,159,67,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(z.x,z.y,r*pu,0,6.283);ctx.fill()});
 // composição do ar
 if(ON.comp){var aq=AQ&&AQ.european_aqi!=null?AQ.european_aqi:20;var col=aq<=20?'182,242,107':aq<=40?'214,236,96':aq<=60?'255,210,80':'255,120,90';
  motes.forEach(function(o){o.x+=Math.cos(o.ph+t*0.2)*0.15;o.y+=Math.sin(o.ph*1.3+t*0.17)*0.15;if(o.x<0)o.x=W;if(o.x>W)o.x=0;if(o.y<0)o.y=H;if(o.y>H)o.y=0;ctx.fillStyle='rgba('+col+','+(0.22+0.18*Math.sin(t+o.ph))+')';ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,6.283);ctx.fill()})}
 // vento
 if(ON.ar&&MET){var sp=Number(MET.wind_speed_10m)||0,dir=((Number(MET.wind_direction_10m)||0)+180-bear)*Math.PI/180;var vx=Math.sin(dir),vy=-Math.cos(dir),v=0.5+sp*0.11,len=8+sp*1.1;
  ctx.lineCap='round';ctx.lineWidth=1.3;parts.forEach(function(q){q.x+=vx*v;q.y+=vy*v;q.a+=0.006;if(q.x<-30||q.x>W+30||q.y<-30||q.y>H+30||q.a>1){q.x=rnd(0,W);q.y=rnd(0,H);q.a=0}
   var al=Math.sin(q.a*Math.PI)*0.55;ctx.strokeStyle='rgba(159,216,255,'+al+')';ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x-vx*len,q.y-vy*len);ctx.stroke();ctx.fillStyle='rgba(210,236,255,'+al+')';ctx.fillRect(q.x-1,q.y-1,2,2)})}
 // água
 if(ON.agua){var c=m.project(CHAFARIZ);for(var w=0;w<3;w++){var ph=((t*0.6+w/3)%1);ctx.strokeStyle='rgba(79,179,255,'+(0.75*(1-ph))+')';ctx.lineWidth=2;ctx.beginPath();ctx.arc(c.x,c.y,(3+ph*9)*k*1.2+4,0,6.283);ctx.stroke()}
  ctx.fillStyle='rgba(79,179,255,.95)';ctx.beginPath();ctx.arc(c.x,c.y,4,0,6.283);ctx.fill();
  if(MET&&Number(MET.precipitation)>0){ctx.strokeStyle='rgba(120,190,255,.45)';ctx.lineWidth=1;for(var d=0;d<Math.min(160,20+MET.precipitation*60);d++){var rx=(d*97.3+t*40)%W,ry=(d*53.7+t*420)%H;ctx.beginPath();ctx.moveTo(rx,ry);ctx.lineTo(rx-2,ry+9);ctx.stroke()}}}
 // eletricidade (estimado)
 if(ON.eletr&&hub){var hp=m.project([hub.lon,hub.lat]),lig=luzesLigadas();ctx.setLineDash([3,7]);ctx.lineDashOffset=-t*(lig?22:5);ctx.lineWidth=lig?1.8:1;
  P2.forEach(function(z){if(z.id===hub.id)return;ctx.strokeStyle=lig?'rgba(124,240,255,.70)':'rgba(124,240,255,.28)';ctx.beginPath();ctx.moveTo(hp.x,hp.y);var mx=(hp.x+z.x)/2+(z.y-hp.y)*0.12,my=(hp.y+z.y)/2-(z.x-hp.x)*0.12;ctx.quadraticCurveTo(mx,my,z.x,z.y);ctx.stroke();
   if(lig){ctx.fillStyle='rgba(255,236,170,.9)';ctx.beginPath();ctx.arc(z.x,z.y,2.2+Math.sin(t*3+z.x)*0.8,0,6.283);ctx.fill()}});ctx.setLineDash([]);
  ctx.fillStyle='rgba(124,240,255,.95)';ctx.beginPath();ctx.arc(hp.x,hp.y,4.5,0,6.283);ctx.fill()}
 // acústica (estimado)
 if(ON.acust)P2.forEach(function(z){var L=dB(z.p),rmax=(L-38)*1.6*k+10,n=z.id==='Z07'?3:2;for(var i=0;i<n;i++){var ph=((t*0.45+i/n+z.x*0.001)%1);ctx.strokeStyle='rgba(199,146,255,'+(0.55*(1-ph))+')';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(z.x,z.y,6+ph*rmax,0,6.283);ctx.stroke()}});
 // pessoas (medido)
 if(ON.pessoas&&zs.length>1){var tot=zs.reduce(function(a,b){return a+b.p+0.5},0),L2=getLive(),want=Math.max(6,Math.min(70,Math.round(((L2&&L2.people_total_est)||tot)/3)));
  while(movers.length<want){var a=pick(zs,tot),b=pick(zs,tot);if(a===b)continue;movers.push({a:a,b:b,u:Math.random(),s:rnd(0.0018,0.0045)})}if(movers.length>want)movers.length=want;
  movers.forEach(function(o){o.u+=o.s;if(o.u>=1){o.a=o.b;do{o.b=pick(zs,tot)}while(o.b===o.a&&zs.length>1);o.u=0}var pa=m.project([o.a.lon,o.a.lat]),pb=m.project([o.b.lon,o.b.lat]);var e=o.u<.5?2*o.u*o.u:1-Math.pow(-2*o.u+2,2)/2;
   var x=pa.x+(pb.x-pa.x)*e+(pb.y-pa.y)*0.08*Math.sin(Math.PI*e),y=pa.y+(pb.y-pa.y)*e-(pb.x-pa.x)*0.08*Math.sin(Math.PI*e);ctx.fillStyle='rgba(61,220,151,.28)';ctx.beginPath();ctx.arc(x,y,6,0,6.283);ctx.fill();ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(x,y,2.4,0,6.283);ctx.fill()})}
}
window.__fxdbg=function(){return {W:W,H:H,z:zonas().length,cv:!!cv,met:!!MET,aq:!!AQ}};
function arranque(){painel();meteo();setInterval(meteo,10*60*1000);setInterval(painel,5000);requestAnimationFrame(frame)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arranque);else arranque();
})();
