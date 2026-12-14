import {entities} from './map-geometry.js';
const sheet=document.createElement('link');
sheet.rel='stylesheet';sheet.href=new URL('./map.css',import.meta.url);document.head.append(sheet);
const tau=Math.PI*2;
const colours=['#518773','#467f89','#a26353','#c48648','#537d52','#738c55','#73799c'];
const names=['Mercado superior','Mercado inferior','Presépio','Rulotes','Árvore de Natal','Bosque','Coreto'];
const structures=entities.filter(e=>!e.id.startsWith('SENSOR'));
const stations=entities.filter(e=>e.id.startsWith('SENSOR'));
const ring=(x,y,r,n=16,z=0)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*tau/n),y+r*Math.sin(i*tau/n),z]);
const rect=(x,y,w,d,z=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+i*w/2,y+j*d/2,z]);
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
// Municipal plan (1050 × 420 px), registered on the stage, bandstand and Christmas tree.
function planPoint(px,py) {
 const u=px-385,v=py-203;
 const tree=u/485,bandstand=(v+61*tree)/31;
 return [63.36*tree+4.44*bandstand,69.6*tree-5.55*bandstand];
}
const parcel=points=>points.map(([x,y])=>planPoint(x,y));
const square=parcel([[67,107],[335,107],[388,101],[415,102],[420,110],[482,110],[496,108],[611,119],[808,119],[752,32],[704,-32],[1043,-32],[1100,107],[982,171],[927,220],[882,262],[827,281],[289,281],[266,287],[252,308],[248,331],[69,331]]);
const road=parcel([[248,331],[258,298],[274,283],[289,281],[823,281],[859,272],[903,246],[953,195],[1050,111],[1100,161],[997,244],[969,292],[956,362],[939,438],[871,438],[877,372],[868,327],[844,311],[814,310],[309,310],[291,323],[285,342]]);
const buildings=[
 [[68,29],[102,29],[102,54],[168,54],[168,109],[68,109]],
 [[169,54],[324,54],[327,109],[169,109]],
 [[182,-15],[297,-15],[299,33],[182,39]],
 [[339,-15],[406,-15],[414,102],[342,106]],
 [[408,0],[488,0],[491,67],[479,99],[426,100],[414,69]],
 [[494,37],[640,42],[641,122],[606,120],[606,111],[495,111]],
 [[290,331],[360,331],[361,420],[292,420]],
 [[409,332],[500,332],[502,407],[463,407],[461,420],[410,420]],
 [[564,341],[808,342],[818,420],[563,420]],
 [[69,348],[234,344],[231,420],[68,420]]
].map(parcel);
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
 const ctx=canvas.getContext('2d');let mode='3d',zoom=1,panX=0,panY=0,rotation=0,w=0,h=0,k=1,frame=0,selected=null;
 const positions=stations.map(e=>({...e})),buttons=positions.map((e,i)=>{
  const b=document.createElement('button');b.type='button';b.className='festival-pin';b.style.setProperty('--pin',colours[i]);const tag=document.createElement('strong');tag.textContent=String(i+1).padStart(2,'0');const n=document.createElement('span');b.append(tag,n);b.setAttribute('aria-label',names[i]);b.title=names[i];b.onclick=()=>{const id='Z0'+(i+1);select(id);onSelect?.(id)};pins.append(b);return b;
 });
 function project(x,y,z=0){
  const a=(w<h*.98?.09:.49)+rotation,dx=x-13,dy=y-12;
  return [w*.5+panX+(dx*Math.cos(a)+dy*Math.sin(a))*k,h*.53+panY+((dx*Math.sin(a)-dy*Math.cos(a))*(mode==='3d'?.69:1)-z*(mode==='3d'?.86:0))*k];
 }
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
 function render(){
  frame=0;w=scene.clientWidth;h=scene.clientHeight;if(!w||!h)return;
  const dpr=Math.min(window.devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#edf2e8';ctx.fillRect(0,0,w,h);
  const narrow=w<h*.98;k=Math.max(.4,Math.min((w-54)/(narrow?148:170),(h-74)/(mode==='3d'?(narrow?110:77):(narrow?148:96))))*zoom;
  for(let i=-240;i<=260;i+=10){line([[i,-260],[i,260]],'#dce5d84d',.8);line([[-260,i],[260,i]],'#dce5d84d',.8)}
  poly(road,'#f9faf3','#d3dbcd');poly(square,'#efe5cf','#c5c6ae');
  for(const points of buildings){
    poly(points.map(([x,y])=>[x+1,y-1]),'#c6cebf');poly(points,'#dcded3','#c1c8b8');
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),cx=xs.reduce((a,b)=>a+b)/xs.length,cy=ys.reduce((a,b)=>a+b)/ys.length;
    const inner=points.map(([x,y])=>[cx+(x-cx)*.91,cy+(y-cy)*.91]);
    poly(inner,'#e4dfd1','#bfc4b7');
    path(inner);ctx.closePath();ctx.save();ctx.clip();
    const xMin=Math.min(...xs),xMax=Math.max(...xs),yMin=Math.min(...ys),yMax=Math.max(...ys);
    for(let x=xMin;x<xMax+2;x+=1.2)line([[x,yMin],[x,yMax]],'#c7b9a64a',.6);
    const start=points[0],end=points[1],u=(end[0]-start[0]),v=(end[1]-start[1]),length=Math.hypot(u,v)||1;
    const rx=u/length,ry=v/length,extent=Math.max(xMax-xMin,yMax-yMin)*.31;
    const a=[cx-rx*extent,cy-ry*extent],b=[cx+rx*extent,cy+ry*extent];
    poly([a,b,[b[0]+ry*70,b[1]-rx*70],[a[0]+ry*70,a[1]-rx*70]],'#c4b8a52a');
    line([a,b],'#b5b7a9',1);inner.forEach(pt=>{const nearer=(pt[0]-cx)*rx+(pt[1]-cy)*ry>0?b:a;line([pt,nearer],'#bdbeae',.8)});
    ctx.restore();
  }
  path(square);ctx.closePath();ctx.save();ctx.clip();
  for(let i=-100;i<160;i+=2.2){line([[i,-110],[i,160]],'#d6cbbd55',.5);line([[-110,i],[170,i]],'#d6cbbd55',.5)}
  ctx.restore();
  const drawables=structures.map(e=>({x:e.x,y:e.y,f:()=>building(e)}));
  for(let i=0;i<publicTrees.length;i++){
    const [x,y]=publicTrees[i],r=1.4+(i%3)*.22,ht=3.1+(i%4)*.24;
    poly(ring(x+.7,y-.9,r*1.1),'#a9b29a65');
    drawables.push({x,y,f:()=>tree(x,y,r,ht)});
  }
  for(const e of structures){const b=rect(e.x+e.h*.3,e.y-e.h*.27,e.w+.7,e.d+.7);poly(b,'#71684622')}
  drawables.sort((a,b)=>project(a.x,a.y)[1]-project(b.x,b.y)[1]).forEach(d=>d.f());
  const placed=[];
  positions.forEach((p,i)=>{
    const [u,v]=project(p.x,p.y),b=buttons[i];
    let labelY=v;const visible=u>=0&&u<=w&&v>=0&&v<=h;
    if(visible){for(let j=0;j<7 && placed.some(([px,py])=>Math.abs(u-px)<50&&Math.abs(labelY-py)<31);j++)labelY-=32;
      placed.push([u,labelY]);if(labelY<v){ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(u,labelY);ctx.lineWidth=1.5;ctx.strokeStyle=colours[i];ctx.stroke()}
    }
    b.style.left=u+'px';b.style.top=labelY+'px';b.style.visibility=visible?'visible':'hidden';
  });
  scaleBar.style.width=(10*k)+'px';scaleBar.textContent='10 m';
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(render)}
 function select(id){selected=id;buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(selected==='Z0'+(i+1))))}
 function adjust(factor){zoom=clamp(zoom*factor,.65,5);schedule()}
 const pointers=new Map();let distance=0;
 scene.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;scene.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);distance=0});
 scene.addEventListener('pointermove',e=>{const prev=pointers.get(e.pointerId);if(!prev)return;pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===2){const [a,b]=[...pointers.values()];const d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(distance&&d)adjust(d/distance);distance=d}else if(e.shiftKey && mode==='3d'){rotation+=(e.clientX-prev[0])*.009;schedule()}else{panX+=e.clientX-prev[0];panY+=e.clientY-prev[1];schedule()}});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])scene.addEventListener(name,e=>{pointers.delete(e.pointerId);distance=0});
 scene.addEventListener('wheel',e=>{e.preventDefault();adjust(Math.exp(-clamp(e.deltaY,-150,150)*.002))},{passive:false});
 scene.addEventListener('keydown',e=>{if(e.target!==scene)return;if(mode==='3d'&&['[',']'].includes(e.key)){rotation+=e.key==='['?-.18:.18;schedule();return}const d={ArrowLeft:[35,0],ArrowRight:[-35,0],ArrowUp:[0,35],ArrowDown:[0,-35]}[e.key];if(d){e.preventDefault();panX+=d[0];panY+=d[1];schedule()}});
 const observer=new ResizeObserver(schedule);observer.observe(scene);select(null);schedule();
 return {setSnapshot(live,counts={}){let changed=false;positions.forEach((p,i)=>{const id='Z0'+(i+1),s=live?.sensors?.find(s=>s.sensor_id==='PAL26-0'+(i+1));if(Number.isFinite(s?.lat)&&Number.isFinite(s?.lon)){const x=(s.lon+8.902782)*87012,y=(s.lat-38.571191)*111010;if(x!==p.x||y!==p.y){p.x=x;p.y=y;changed=true}}const n=counts?.[id];const value=Number.isFinite(n)?String(n):'';if(buttons[i].lastChild.textContent!==value){buttons[i].lastChild.textContent=value;changed=true}buttons[i].setAttribute('aria-label',names[i]+(Number.isFinite(n)?', '+n+(n===1?' pessoa':' pessoas'):''))});if(changed)schedule()},setMode(m){mode=m==='2d'?'2d':'3d';schedule()},zoom(delta){adjust(delta>0?1.25:.8)},reset(){panX=panY=rotation=0;zoom=1;schedule()},select,destroy(){observer.disconnect();cancelAnimationFrame(frame);scene.remove()}};
}
