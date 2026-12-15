import {attachSpatial,inside} from './spatial-navigation.js';
import {entities} from './map-geometry.js?v=4b69899958';
const tau=Math.PI*2;
const colours=['#518773','#467f89','#a26353','#c48648','#537d52','#738c55','#73799c'];
const names=['Mercado superior','Mercado inferior','Presépio','Rulotes','Árvore de Natal','Bosque','Coreto'];

const stations=entities.filter(e=>e.id.startsWith('SENSOR'));
const ring=(x,y,r,n=16,z=0)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*tau/n),y+r*Math.sin(i*tau/n),z]);
const rect=(x,y,w,d,z=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+i*w/2,y+j*d/2,z]);
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
// Similarity registration of the 1050 × 420 municipal plan on seven surveyed centres.
// Stage, bandstand, tree, tent, carousel, globe and grove: max residual 0.91 m.
function planPoint(px,py) {
 return [.1460099449*px+.1259153435*py-81.59456473,.1259153435*px-.1460099449*py-19.222957];
}
const planAngle=Math.atan2(.1259153435,.1460099449);
const parcel=points=>points.map(([x,y])=>planPoint(x,y));
const square=parcel([[67,107],[335,107],[388,101],[415,102],[420,110],[482,110],[496,108],[611,119],[808,119],[752,32],[727,0],[1049,0],[1049,138],[982,171],[927,220],[882,262],[827,281],[289,281],[266,287],[252,308],[248,331],[69,331]]);
const fixedCentres={'EST-PALCO':[386,203],'EST-CORETO':[384,233],'EST-ARVORE-NATAL':[870,142],'EST-TENDA':[450,238],'EST-CARROSSEL':[781,145],'EST-GLOBO-NEVE':[624,145],'EST-BOSQUE':[697,143],'EST-CASA-PAI-NATAL':[385,126],'EST-TUNEL-LUZES':[449,188],'EST-PORTICO':[866,259],'EST-COMBOIO-ESTACAO':[813,77],'EST-PLATEIA-60':[385,169],'SEM-PRESEPIO':[452,98],'SEM-BALOICO':[259,246]};
const registered=(e,point,degrees=0)=>{const [x,y]=planPoint(...point);return {...e,x,y,angle:planAngle*180/Math.PI+degrees}};
const structures=entities.filter(e=>fixedCentres[e.id]).map(e=>registered(e,fixedCentres[e.id],e.id==='EST-COMBOIO-ESTACAO'?-55:e.id==='EST-PORTICO'?22:0));
// The workbook arranges kiosks in two approximate rows. Draw the documented plan footprints.
// Red outlines are planned positions, not proof that a vendor is currently operating.
const kiosks=[[119,127],[135,127],[151,127],[166,127],[80,159],[80,191],[80,230],[80,261],[80,293],[103,320],[134,320],[166,320],[146,166],[146,183],[146,201],[146,218],[187,167],[187,183],[187,200],[187,216]];
const huts=entities.find(e=>e.id==='SEM-BARRACA-01');
kiosks.forEach((point,i)=>structures.push(registered({...huts,id:'PLAN-BARRACA-'+i},point)));
const trucks=entities.filter(e=>e.id.startsWith('SEM-RULOTE'));
[[576,256],[612,256],[640,256],[666,256],[713,256],[748,256],[779,256]].forEach((point,i)=>structures.push(registered({...trucks[i%trucks.length],id:'PLAN-RULOTE-'+i},point)));
entities.filter(e=>e.id.startsWith('SEM-MESA')).forEach((e,i)=>structures.push(registered(e,[557+((i%4)*19),213+Math.floor(i/4)*11])));
const publicTrees=[];
for(const [x,y,n,gap] of [[105,168,7,21],[166,169,7,21],[137,228,4,22],[292,140,6,22],[323,140,6,22]])
 for(let i=0;i<n;i++) publicTrees.push(planPoint(x,y+i*gap));
for(const [x,y,n,gap] of [[490,202,11,31],[490,236,11,31],[490,269,11,31],[427,319,3,31],[581,319,8,31]])
 for(let i=0;i<n;i++) publicTrees.push(planPoint(x+i*gap,y));
for(const pt of [[861,54],[907,17],[934,45],[891,82],[959,75],[984,105],[916,111],[940,139]])publicTrees.push(planPoint(...pt));
export function createFestivalMap(host,{onSelect}={}){
 const scene=document.createElement('div');scene.className='festival-scene';scene.tabIndex=0;scene.setAttribute('aria-label','Mapa do Largo de São João. Use as setas para deslocar o mapa.');
 const canvas=document.createElement('canvas'),pins=document.createElement('div'),scaleBar=document.createElement('div');
 pins.className='festival-pins';scaleBar.className='festival-scale';scene.append(canvas,pins,scaleBar);host.append(scene);
 const ground=new Image();ground.onload=()=>schedule();ground.src=new URL('../relatorios/web/assets/mapa_recinto.jpg',import.meta.url).href;
 let objectFrame=null;
 const ctx=canvas.getContext('2d');let mode='3d',zoom=1,panX=0,panY=0,rotation=0,w=0,h=0,k=1,frame=0,selected=null;
 const spatial=attachSpatial(scene,id=>onSelect?.(id),schedule);
 const positions=stations.map(e=>({...e})),buttons=positions.map((e,i)=>{
  const b=document.createElement('button');b.type='button';b.className='festival-pin';b.style.setProperty('--pin',colours[i]);const tag=document.createElement('strong');tag.textContent=String(i+1).padStart(2,'0');const n=document.createElement('span');b.append(tag,n);b.setAttribute('aria-label',names[i]);b.title=names[i];b.onclick=()=>{const id='Z0'+(i+1);onSelect?.(id)};pins.append(b);return b;
 });
 const avatar={x:-7,y:-1,cx:-7,cy:-1,facing:1,gait:0};
 const held=new Set(),pad=document.createElement('div');pad.className='festival-pad';pad.hidden=false;pad.setAttribute('role','group');pad.setAttribute('aria-label','Movimento da personagem');
 scene.append(pad);
 const guides=[['stage','Sol',386,223],['house','Lia',384,137],['tree','Noa',858,152],['train','Estação do comboio',805,90]].map(([id,name,px,py])=>{const [x,y]=planPoint(px,py);return {id,name,x,y}});
 const talk=document.createElement('button');talk.type='button';talk.className='festival-talk';scene.append(talk);
 let nearby=null;
 function interact(){if(nearby)scene.dispatchEvent(new CustomEvent('festival-interact',{bubbles:true,detail:{id:nearby.id}}))}
 talk.onclick=interact;
 let lastFrame=0;
 const angle=()=>(w<h*.98?.09:planAngle)+rotation;
 function project(x,y,z=0){
  if(objectFrame){const {cx,cy,cos,sin}=objectFrame,dx=x-cx,dy=y-cy;x=cx+cos*dx-sin*dy;y=cy+sin*dx+cos*dy}
  const gta=mode==='gta',a=angle(),dx=x-(gta?avatar.cx:13),dy=y-(gta?avatar.cy:12);
  return [w*.5+(gta?0:panX)+(dx*Math.cos(a)+dy*Math.sin(a))*k,h*(gta?.6:.53)+(gta?0:panY)+((dx*Math.sin(a)-dy*Math.cos(a))*(gta?.54:mode==='3d'?.69:1)-z*(gta?.92:mode==='3d'?.86:0))*k];
 }
 const walkKeys={w:'up',a:'left',s:'down',d:'right',arrowup:'up',arrowdown:'down',arrowleft:'left',arrowright:'right'};
 function insideSquare(x,y){
  let inside=false;
  for(let i=0,j=square.length-1;i<square.length;j=i++){
   const [ax,ay]=square[i],[bx,by]=square[j];
   if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
 }
 function walkable(x,y){return insideSquare(x,y)&&!publicTrees.some(([tx,ty])=>Math.hypot(tx-x,ty-y)<.54)&&!structures.some(e=>{
  if(/TUNEL|PORTICO|BOSQUE|BALOICO/.test(e.id))return false;
  const a=-e.angle*Math.PI/180,dx=x-e.x,dy=y-e.y;
  return Math.abs(dx*Math.cos(a)-dy*Math.sin(a))<e.w*.5+.17 && Math.abs(dx*Math.sin(a)+dy*Math.cos(a))<e.d*.5+.17;
 })}
 function motion(t){
  const dt=Math.min(.05,Math.max(0,(t-(lastFrame||t))/1000));lastFrame=t;
  const dirX=Number(held.has('right'))-Number(held.has('left')),dirY=Number(held.has('down'))-Number(held.has('up'));
  if(dirX||dirY){
   const a=angle(),length=Math.hypot(dirX,dirY),speed=held.has('run')?8:4.7;
   const dx=(dirX*Math.cos(a)+dirY*Math.sin(a))/length,dy=(dirX*Math.sin(a)-dirY*Math.cos(a))/length;
   avatar.facing=Math.atan2(dy,dx);
   const ox=avatar.x,oy=avatar.y;
   if(walkable(ox+dx*dt*speed,oy))avatar.x+=dx*dt*speed;
   if(walkable(avatar.x,oy+dy*dt*speed))avatar.y+=dy*dt*speed;
   avatar.gait+=Math.hypot(avatar.x-ox,avatar.y-oy)*4.5;
  }
  const f=1-Math.exp(-dt*12);avatar.cx+=(avatar.x-avatar.cx)*f;avatar.cy+=(avatar.y-avatar.cy)*f;
  return held.size>0||Math.hypot(avatar.x-avatar.cx,avatar.y-avatar.cy)>.008;
 }
 function drawAvatar(){
  const {x,y,facing}=avatar;
  const side=[-Math.sin(facing),Math.cos(facing)],fwd=[Math.cos(facing),Math.sin(facing)];
  const pt=(right,front,z)=>[x+side[0]*right+fwd[0]*front,y+side[1]*right+fwd[1]*front,z];
  const stride=held.size?Math.sin(avatar.gait)*.22:0;
  poly(ring(x,y,.42,16,.015),'#43695848');
  for(const sign of [-1,1]){
   line([pt(sign*.12,0,.78),pt(sign*.13,sign*stride,.13)],'#465e79',Math.max(2,k*.21));
   line([pt(sign*.13,sign*stride,.12),pt(sign*.13,sign*stride+.12,.09)],'#efd9a5',Math.max(2,k*.20));
  }
  const torso=ring(x,y,.27,8,.74),shoulders=ring(x,y,.32,8,1.35);
  faces(torso,shoulders,['#508a75','#649d7a','#4e8a75','#387d70']);poly(shoulders,'#84aa84');
  for(const sign of [-1,1])line([pt(sign*.26,.01,1.29),pt(sign*.32,-sign*stride,.89)],'#719e81',Math.max(2,k*.17));
  const head=pt(0,0,1.58),chin=ring(head[0],head[1],.21,10,1.38),brim=ring(head[0],head[1],.25,10,1.73);
  faces(chin,brim,['#dca989','#e2b793','#e7c39e']);poly(brim,'#bc794c');
  const hat=ring(x,y,.245,10,1.75),top=ring(x,y,.19,10,1.88);
  faces(hat,top,['#dd874e','#dc9454','#e4a462']);poly(top,'#e6a363');line([pt(-.14,.21,1.75),pt(0,.35,1.73),pt(.14,.21,1.75)],'#d48c52',Math.max(1,k*.06));
  const bag=pt(0,-.27,.91),lo=rect(bag[0],bag[1],.32,.26,.85),hi=rect(bag[0],bag[1],.32,.26,1.23);faces(lo,hi,['#bd8e56','#cca373']);poly(hi,'#dfba7d');
 }
 for(const [dir,label,arrow] of [['up','Avançar','↑'],['left','Andar para a esquerda','←'],['down','Recuar','↓'],['right','Andar para a direita','→']]){
  const button=document.createElement('button');button.type='button';button.className='walk-'+dir;button.textContent=arrow;button.setAttribute('aria-label',label);pad.append(button);
  button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId);held.add(dir);schedule()};
  for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>{held.delete(dir);schedule()});
  button.onclick=e=>{if(e.detail===0){held.add(dir);schedule();setTimeout(()=>{held.delete(dir);schedule()},180)}};
 }
 function stopWalking(){held.clear();lastFrame=0}
 window.addEventListener('blur',stopWalking);scene.addEventListener('focusout',e=>{if(!scene.contains(e.relatedTarget))stopWalking()});
 function path(points){ctx.beginPath();points.forEach(([x,y,z],i)=>{const [u,v]=project(x,y,z);if(i)ctx.lineTo(u,v);else ctx.moveTo(u,v)})}
 function poly(points,color,edge){path(points);ctx.closePath();ctx.fillStyle=color;ctx.fill();if(edge){ctx.strokeStyle=edge;ctx.lineWidth=.65;ctx.stroke()}}
 function line(points,color,width=1){path(points);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke()}
 function faces(base,top,colors){const sides=base.map((p,i)=>{const j=(i+1)%base.length;return {p:[p,base[j],top[j],top[i]],v:project((p[0]+base[j][0])/2,(p[1]+base[j][1])/2)[1],c:colors[i%colors.length]}});sides.sort((a,b)=>a.v-b.v).forEach(s=>poly(s.p,s.c))}
 function box(x,y,w,d,h,roof='#f3dfb2',wall='#d9bb8f'){const a=rect(x,y,w,d),b=rect(x,y,w,d,h);faces(a,b,[wall,'#bcaa90',wall,'#d9c5a5']);poly(b,roof,'#aa9c7959')}
 function pavilion(x,y,r,height,n,palette){
  const a=ring(x,y,r,n),b=ring(x,y,r,n,height*.66);
  faces(a,b,['#c39870','#f0d7a9','#d3ac83']);poly(b,'#edd7b8');
  b.forEach((v,i)=>poly([v,b[(i+1)%n],[x,y,height]],palette[i%palette.length]));
 }
 function bandstand(x,y,r,height,carousel){
  const n=carousel?12:8,base=ring(x,y,r,n),floor=ring(x,y,r,n,.55),edge=ring(x,y,r*1.04,n,height*.68);
  faces(base,floor,['#ae9475','#c1ab89']);poly(floor,'#e1cda8');
  for(let i=0;i<n;i++){
   const a=tau*i/n,px=x+Math.cos(a)*r*.86,py=y+Math.sin(a)*r*.86;
   line([[px,py,.55],[px,py,height*.68]],carousel?'#ba985c':'#527c74',Math.max(1.2,k*.18));
   if(carousel&&i%2===0)box(px,py,.65,.38,1.1,'#e5bd72','#c98e69');
  }
  for(let i=0;i<n;i++)poly([edge[i],edge[(i+1)%n],[x,y,height]],carousel?['#d37d66','#f9e3b1'][i%2]:['#68a090','#82b0a0','#78a698'][i%3]);
  line([...edge,edge[0]],carousel?'#bb8059':'#65897d',Math.max(.7,k*.14));
  line([[x,y,height],[x,y,height+.8]],'#ae865c',.9);
  poly([[x,y,height+.8],[x+.95,y,height+.6],[x,y,height+.43]],'#dc9372');
 }
 function tree(x,y,r,height,holiday=false){
  box(x,y,.5,.5,height*.35,'#92755b','#92755b');
  if(!holiday){
   const b=ring(x,y,r*.92,7,height*.35),middle=ring(x,y,r,7,height*.63),cap=ring(x,y,r*.54,7,height*.89);
   faces(b,middle,['#81a07a','#88aa7b','#91ac7e','#6d9676']);
   faces(middle,cap,['#9eb881','#a7bf8e','#91b282','#79a47e']);poly(cap,'#a5be8e');return;
  }
  for(let tier=0;tier<(holiday?3:1);tier++){
   const rr=r*(1-tier*.22),b=ring(x,y,rr,8,height*(.14+tier*.22));
   const apex=[x,y,height*(holiday?.57+tier*.2:1)];
   b.forEach((p,i)=>poly([p,b[(i+1)%8],apex],['#769b71','#89ad7b','#94b781','#80aa79','#619771','#5b8967','#6c946c','#7ea67a'][i]));
   if(holiday)line([...b,b[0]],'#edcc84',Math.max(.7,k*.14));
  }
  if(holiday){
   const [u,v]=project(x,y,height+.75);const star=Math.max(2,k*1.12);
   ctx.beginPath();for(let j=0;j<10;j++){const a=j*Math.PI/5-Math.PI/2,r=j%2?star*.44:star;const sx=u+r*Math.cos(a),sy=v+r*Math.sin(a);if(j)ctx.lineTo(sx,sy);else ctx.moveTo(sx,sy)}
   ctx.closePath();ctx.fillStyle='#edb449';ctx.fill();ctx.strokeStyle='#c6923e';ctx.lineWidth=.8;ctx.stroke();
   if(mode==='3d')for(let j=0;j<16;j++){const t=j/16,theta=t*tau*2.7;
     const [a,b]=project(x+Math.cos(theta)*r*(.8-.6*t),y+Math.sin(theta)*r*(.8-.6*t),height*(.18+.65*t));
     ctx.beginPath();ctx.arc(a,b,Math.max(.7,k*.14),0,tau);ctx.fillStyle=j%3?'#ffe5a0':'#d98564';ctx.fill()}
  }
 }
 function building(e){
  const {id,x,y,w:dx,d:dy,h:dz}=e;
  if(id.includes('ARVORE-NATAL')){tree(x,y,dx/2,dz,true);return}
  if(id.includes('BOSQUE')){for(let i=0;i<9;i++)tree(x+(i%5-2)*2.1,y+(i%2-.5)*2.4,1.3,3+i%3);return}
  if(id.includes('CORETO')||id.includes('CARROSSEL')){bandstand(x,y,dx/2,dz,id.includes('CARROSSEL'));return}
  if(id.includes('TENDA')){pavilion(x,y,dx/2,dz,12,['#e2ca90','#fcf1d0']);return}
  if(id.includes('GLOBO')){
   const r=dx/2;const base=ring(x,y,r*.82,14),rim=ring(x,y,r*.82,14,.62);
   faces(base,rim,['#c68165','#c99476']);poly(rim,'#e5d7b6');tree(x,y,r*.45,dz*.76,true);
   const p=project(x,y,dz*.55);ctx.beginPath();ctx.arc(p[0],p[1],r*k,0,tau);
   ctx.fillStyle='#cee9e74d';ctx.fill();ctx.strokeStyle='#9cc6c6';ctx.lineWidth=1;ctx.stroke();
   ctx.beginPath();ctx.arc(p[0],p[1],r*k*.81,3.8,4.6);ctx.strokeStyle='#ffffffcf';ctx.stroke();return;
  }
  if(id.includes('TUNEL')||id.includes('PORTICO')||id.includes('BALOICO')){
   for(let j=0;j<(id.includes('TUNEL')?4:1);j++){
    const yy=y+(id.includes('TUNEL')?(j/3-.5)*dy:0);
    line([[x-dx/2,yy,0],[x-dx/2,yy,dz*.8],[x,yy,dz],[x+dx/2,yy,dz*.8],[x+dx/2,yy,0]],'#d09863',Math.max(1.3,k*.28))
   }return
  }
  if(id.includes('PLATEIA')){for(let i=0;i<6;i++)for(let j=0;j<10;j++)box(x+(i-2.5)*.85,y+(j-4.5)*.52,.52,.33,.6,'#a9b5b2');return}
  if(id.includes('MESA')||id.includes('PALCO')){box(x,y,dx,dy,dz,'#d1af84');return}
  const striped=id.includes('BARRACA')||id.includes('RULOTE');
  box(x,y,dx,dy,dz*.71,'#ead3b2','#dcc39f');
  const west=[x-dx*.55,y,dz],east=[x+dx*.55,y,dz],base=rect(x,y,dx*1.14,dy*1.22,dz*.67);
  const c=id.includes('RULOTE')?'#81a99b':'#c77d62';
  poly([base[0],base[1],east,west],c);poly([west,east,base[2],base[3]],'#e4ac8e');
  if(striped){
    box(x,y-dy*.48,dx*.81,.18,dz*.46,'#f2dfb6','#b48d62');
    const frontY=y-dy*.51;
    poly([[x-dx*.37,frontY,dz*.49],[x+dx*.37,frontY,dz*.49],[x+dx*.37,frontY,dz*.65],[x-dx*.37,frontY,dz*.65]],'#967455');
   }
  if(striped)for(let i=0;i<5;i+=2){const a=x-dx*.55+i*dx*.22,b=a+dx*.22;poly([[a,y,dz],[b,y,dz],[b,y-dy*.61,dz*.67],[a,y-dy*.61,dz*.67]],'#f6e8cd')}
 }
 function render(t){
  frame=0;w=scene.clientWidth;h=scene.clientHeight;if(!w||!h)return;
  const moving=motion(t);
  const dpr=Math.min(window.devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#edf2e8';ctx.fillRect(0,0,w,h);
  const narrow=w<h*.98;k=Math.max(.4,Math.min((w-54)/(narrow?148:170),(h-74)/(mode==='3d'?(narrow?110:77):(narrow?148:96))))*zoom;
  if(mode==='gta')k=clamp(Math.min(w,h)*.049,13,35)*zoom;
  if(ground.complete && ground.naturalWidth){
    const p0=project(...planPoint(0,0)),px=project(...planPoint(1050,0)),py=project(...planPoint(0,420));
    ctx.save();ctx.transform((px[0]-p0[0])/1050,(px[1]-p0[1])/1050,(py[0]-p0[0])/420,(py[1]-p0[1])/420,p0[0],p0[1]);
    ctx.drawImage(ground,0,0,1050,420);ctx.restore();
  }
  for(const z of spatial.zones){
   const color=spatial.state(z)[0];poly(z.polygon,color+(selected===z.id?'55':'24'),color);
   if(selected===z.id)line([...z.polygon,z.polygon[0]],'#25503e',2.4);
  }
  const drawables=mode==='2d'?[]:structures.map(e=>({x:e.x,y:e.y,f:()=>{
    const r=e.angle*Math.PI/180;objectFrame={cx:e.x,cy:e.y,cos:Math.cos(r),sin:Math.sin(r)};building(e);objectFrame=null;
  }}));
  for(let i=0;mode!=='2d'&&i<publicTrees.length;i++){
    const [x,y]=publicTrees[i],r=1.4+(i%3)*.22,ht=3.1+(i%4)*.24;
    poly(ring(x+.7,y-.9,r*1.1),'#a9b29a65');
    drawables.push({x,y,f:()=>tree(x,y,r,ht)});
  }

  drawables.push({x:avatar.x,y:avatar.y,f:mode==='gta'?drawAvatar:()=>{
    const [u,v]=project(avatar.x,avatar.y);ctx.save();ctx.translate(u,v);ctx.rotate(angle()-avatar.facing-Math.PI/2);
    ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(7,7);ctx.lineTo(0,4);ctx.lineTo(-7,7);ctx.closePath();
    ctx.fillStyle='#147355';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke();ctx.restore();
  }});
  drawables.sort((a,b)=>project(a.x,a.y)[1]-project(b.x,b.y)[1]).forEach(d=>{const [sx,sy]=project(d.x,d.y),margin=k*17;if(sx<=-margin||sx>=w+margin||sy<=-margin||sy>=h+margin)return;
    const [ax,ay]=project(avatar.x,avatar.y);
    const inFront=mode==='gta'&&d.f!==drawAvatar&&sy>ay&&sy-ay<k*7&&Math.abs(sx-ax)<k*3.1;
    if(inFront)ctx.globalAlpha=.38;d.f();ctx.globalAlpha=1});
  nearby=guides.reduce((best,g)=>Math.hypot(g.x-avatar.x,g.y-avatar.y)<Math.min(8,best?Math.hypot(best.x-avatar.x,best.y-avatar.y):Infinity)?g:best,null);
  talk.hidden=!nearby;if(nearby)talk.textContent=nearby.id==='train'?'Jogar · Comboio':'Falar com '+nearby.name;
  for(const g of guides){
   const [u,v]=project(g.x,g.y);ctx.save();ctx.translate(u,v);
   ctx.fillStyle='#70495e';ctx.beginPath();ctx.roundRect(-4,-12,8,11,3);ctx.fill();
   ctx.fillStyle='#dca87e';ctx.beginPath();ctx.arc(0,-15,4,0,tau);ctx.fill();ctx.restore();
  }
  const placed=[];
  positions.forEach((p,i)=>{
    const location=spatial.zones.find(z=>z.id==='Z0'+(i+1))?.center||[p.x,p.y];const [u,v]=project(...location),b=buttons[i];
    let labelY=v;const visible=u>=0&&u<=w&&v>=0&&v<=h;
    if(visible){for(let j=0;j<7 && placed.some(([px,py])=>Math.abs(u-px)<50&&Math.abs(labelY-py)<31);j++)labelY-=32;
      placed.push([u,labelY]);if(labelY<v){ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(u,labelY);ctx.lineWidth=1.5;ctx.strokeStyle=colours[i];ctx.stroke()}
    }
    b.style.left=u+'px';b.style.top=labelY+'px';b.style.visibility=visible?'visible':'hidden';
  });
  scaleBar.style.left='130px';scaleBar.style.width=(10*k)+'px';scaleBar.textContent='10 m';if(moving)schedule();
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(render)}
 function select(id){selected=id;spatial.select(id);const z=spatial.zones.find(z=>z.id===id);
 if(z&&k&&w){if(mode==='gta'){const [x,y]=z.center;let best=null;
 for(let r=0;r<=20&&!best;r+=1){for(let a=0;a<8;a++){const xx=x+r*Math.cos(a*Math.PI/4),yy=y+r*Math.sin(a*Math.PI/4);if(walkable(xx,yy)&&inside([xx,yy],z.polygon)){best=[xx,yy];break}}}
 if(best){avatar.x=best[0];avatar.y=best[1]}}
 else{const pts=z.polygon.map(p=>project(...p)),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),factor=clamp(Math.min(w*.61/Math.max(1,Math.max(...xs)-Math.min(...xs)),h*.53/Math.max(1,Math.max(...ys)-Math.min(...ys))),.35,3.8);
 const next=clamp(zoom*factor,.65,4);k*=next/zoom;zoom=next;const [x,y]=project(...z.center);panX+=w*.54-x;panY+=h*.44-y;}}
 schedule();buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(selected==='Z0'+(i+1))))}
 function adjust(factor){zoom=clamp(zoom*factor,.65,5);schedule()}
 let tap=null;
 scene.addEventListener('pointerdown',e=>{tap=e.target===canvas&&!pointers.size?[e.pointerId,e.clientX,e.clientY]:null});
 scene.addEventListener('pointermove',e=>{if(tap&&Math.hypot(e.clientX-tap[1],e.clientY-tap[2])>6)tap=null});
 scene.addEventListener('pointercancel',()=>{tap=null});
 scene.addEventListener('pointerup',e=>{if(tap&&tap[0]===e.pointerId){const rect=scene.getBoundingClientRect(),pt=[e.clientX-rect.left,e.clientY-rect.top],z=spatial.zones.find(z=>inside(pt,z.polygon.map(p=>project(...p))));if(z)onSelect?.(z.id)}tap=null});
 const pointers=new Map();let distance=0,twist=0;
 scene.addEventListener('pointerdown',e=>{if(e.target.closest('button,details'))return;scene.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);distance=0});
 scene.addEventListener('pointermove',e=>{const prev=pointers.get(e.pointerId);if(!prev)return;pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===2){const [a,b]=[...pointers.values()];const d=Math.hypot(a[0]-b[0],a[1]-b[1]);const bearing=Math.atan2(b[1]-a[1],b[0]-a[0]);if(distance&&d){rotation+=bearing-twist;adjust(d/distance)}distance=d;twist=bearing}else if(mode==='gta' || e.shiftKey){rotation+=(e.clientX-prev[0])*.009;schedule()}else{panX+=e.clientX-prev[0];panY+=e.clientY-prev[1];schedule()}});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])scene.addEventListener(name,e=>{pointers.delete(e.pointerId);distance=0});
 scene.addEventListener('wheel',e=>{e.preventDefault();adjust(Math.exp(-clamp(e.deltaY,-150,150)*.002))},{passive:false});
 scene.addEventListener('keydown',e=>{
  if(e.target!==scene && !pad.contains(e.target))return;
  const key=e.key.toLowerCase(),dir=walkKeys[key];
  if((key==='enter'||key===' ')&&nearby&&e.target===scene){e.preventDefault();interact();return}
  if(dir||key==='shift'){e.preventDefault();held.add(dir||'run');schedule();return}
  if(['[',']','q','e'].includes(key)){rotation+=['[','q'].includes(key)?-.15:.15;schedule();return}
  const d={ArrowLeft:[35,0],ArrowRight:[-35,0],ArrowUp:[0,35],ArrowDown:[0,-35]}[e.key];if(d){e.preventDefault();panX+=d[0];panY+=d[1];schedule()}
 });
 function keyUp(e){const key=e.key.toLowerCase();held.delete(walkKeys[key]||key==='shift'&&'run');schedule()}
 window.addEventListener('keyup',keyUp);
 function setMode(value){
  const next=['2d','3d','gta'].includes(value)?value:'3d';if(next!==mode){zoom=1;panX=panY=0;stopWalking();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)canvas.animate([{opacity:.55},{opacity:1}],{duration:220})}mode=next;pad.hidden=false;scaleBar.hidden=mode==='gta';scene.dataset.mode=mode;
  scene.focus({preventScroll:true});if(mode==='gta'){scene.focus({preventScroll:true});scene.setAttribute('aria-label','Explorar o Largo. Setas ou WASD para andar, Q e E para rodar.')}else scene.setAttribute('aria-label','Planta municipal do Largo. Setas ou WASD para andar, Q e E para rodar.');
  if(selected)select(selected);else schedule();
 }
 const observer=new ResizeObserver(schedule);observer.observe(scene);select(null);scene.setAttribute('aria-label','Planta municipal do Largo. Setas ou WASD para andar, Q e E para rodar.');schedule();
 return {setSnapshot(live,counts={}){spatial.snapshot(counts);let changed=false;positions.forEach((p,i)=>{const id='Z0'+(i+1),s=live?.sensors?.find(s=>s.sensor_id==='PAL26-0'+(i+1));if(Number.isFinite(s?.lat)&&Number.isFinite(s?.lon)){const x=(s.lon+8.902782)*87012,y=(s.lat-38.571191)*111010;if(x!==p.x||y!==p.y){p.x=x;p.y=y;changed=true}}const n=counts?.[id];const value=Number.isFinite(n)?String(n):'';if(buttons[i].lastChild.textContent!==value){buttons[i].lastChild.textContent=value;changed=true}buttons[i].setAttribute('aria-label',names[i]+(Number.isFinite(n)?', '+n+(n===1?' pessoa':' pessoas'):''))});if(changed)schedule()},setMode,rotate(degrees){if(Number.isFinite(degrees)){rotation+=degrees*Math.PI/180;schedule()}},zoom(delta){adjust(delta>0?1.25:.8)},reset(){panX=panY=rotation=0;zoom=1;Object.assign(avatar,{x:-7,y:-1,cx:-7,cy:-1});schedule()},select,destroy(){window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',stopWalking);observer.disconnect();cancelAnimationFrame(frame);scene.remove()}};
}
