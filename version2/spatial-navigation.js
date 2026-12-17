const svgNS='http://www.w3.org/2000/svg';
const num=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:1});
const format=v=>Number.isFinite(v)?num.format(v):'por aferir';
export const utilization=(count,capacity)=>Number.isFinite(count)&&capacity>0?100*count/capacity:null;
export function inside(point,ring){
 let within=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [x,y]=ring[i],[a,b]=ring[j];
  if((y>point[1])!==(b>point[1])&&point[0]<(a-x)*(point[1]-y)/(b-y)+x)within=!within;
 }
 return within;
}
export function attachSpatial(scene,choose,refresh){
 let zones=[],counts={},selected=null,revision='';
 const card=document.querySelector('#zone-card'),detail=document.createElement('section');
 detail.className='area-facts';card.append(detail);
 const mini=document.createElement('details');mini.className='atlas-mini';
 const label=document.createElement('summary');label.textContent='Minimapa';mini.append(label);
 const svg=document.createElementNS(svgNS,'svg');svg.setAttribute('aria-label','Zonas do Largo');mini.append(svg);scene.append(mini);
 const palette=['#428369','#c39524','#c26d35','#a33742'];
 function state(z){
  const n=counts[z.id],p=utilization(n,z.comfortableCapacity);
  if(z.operationalCapacity>0&&z.operationalValidated===true&&n>=z.operationalCapacity)return [palette[3],'Limite operacional'];
  if(p===null)return ['#70867c','Utilização por aferir'];
  const [low,high]=z.displayThresholdsPercent||[50,80];
  return p<low?[palette[0],'Disponibilidade elevada']:p<high?[palette[1],'Utilização moderada']:[palette[2],'Utilização elevada'];
 }
 function text(tag,value){const e=document.createElement(tag);e.textContent=value;return e}
 function show(){
  const z=zones.find(z=>z.id===selected);if(!z)return;
  const n=counts[z.id],pct=utilization(n,z.comfortableCapacity),key=[z.id,n].join(':');
  if(key===revision)return;revision=key;
  const gente=v=>format(v)+' '+(Number(v)===1?'pessoa':'pessoas');
  const metric=text('p',gente(n)+' · '+format(z.comfortableCapacity)+' lugares de conforto'+(pct===null?'':' · '+format(pct)+'%'));
  const caption=text('p',state(z)[1]+' · '+(z.usableM2>0&&Number.isFinite(n)?(n/z.usableM2).toLocaleString('pt-PT',{maximumFractionDigits:3}):'por aferir')+' '+(n===1?'pessoa':'pessoas')+'/m²');
  const area=text('small',format(z.usableM2)+' m² úteis · '+format(z.obstacleM2)+' m² de obstáculos');
  const more=document.createElement('details');more.append(text('summary','Atividades e equipamento'),text('p',(z.activities||[]).join(' · ')),text('small',(z.equipment||[]).map(e=>e.name).join(' · ')),text('small','Postos de referência: '+(z.sensors||[]).join(', ')));
  const nav=document.createElement('nav');nav.setAttribute('aria-label','Zonas adjacentes');
  for(const id of z.adjacent){const next=zones.find(a=>a.id===id);if(next){const b=text('button',next.name);b.onclick=()=>choose(id);nav.append(b)}}
  const spare=Number.isFinite(n)&&Number.isFinite(z.comfortableCapacity)?Math.max(0,z.comfortableCapacity-n):null;
  const lot=v=>format(v)+' '+(Number(v)===1?'pessoa':'pessoas');
  more.append(text('p','Margem de conforto: '+lot(spare)+' · área total: '+format(z.grossM2)+' m².'),text('small','Cenário operacional: '+lot(z.operationalScenarioCapacity)+'. '+(Number.isFinite(z.authorizedCapacity)?'Lotação autorizada: '+lot(z.authorizedCapacity)+'.':'A lotação autorizada depende de confirmação municipal.')),text('small','Permanência: requer observação por visita.'));
  more.querySelectorAll('p')[1].className='zone-margin';
  if(detail.dataset.zone===z.id){
   detail.querySelector('.zone-usage').textContent=metric.textContent;
   detail.querySelector('.zone-density').textContent=caption.textContent;
   detail.querySelector('.zone-margin').textContent=more.querySelector('.zone-margin').textContent;
   return;
  }
  detail.dataset.zone=z.id;metric.className='zone-usage';caption.className='zone-density';
  const wasOpen=detail.querySelector('details')?.open;detail.replaceChildren(text('small','Viva o Natal › Largo › '+z.areaName),metric,caption,area,more,nav);more.open=!!wasOpen;
 }
 function repaint(){for(const p of svg.children){const z=zones.find(z=>z.id===p.dataset.id);p.setAttribute('fill',state(z)[0]);p.setAttribute('stroke',z.id===selected?'#172e24':'white')}}
 fetch(new URL('../dados/spatial-v3.json',import.meta.url)).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(data=>{
  zones=data.zones;const pts=zones.flatMap(z=>z.polygon),xs=pts.map(p=>p[0]),ys=pts.map(p=>-p[1]),x=Math.min(...xs),y=Math.min(...ys);
  svg.setAttribute('viewBox',[x-2,y-2,Math.max(...xs)-x+4,Math.max(...ys)-y+4].join(' '));
  for(const z of zones){const p=document.createElementNS(svgNS,'polygon');p.dataset.id=z.id;p.setAttribute('points',z.polygon.map(([x,y])=>x+','+(-y)).join(' '));p.setAttribute('role','button');p.setAttribute('tabindex','0');p.setAttribute('aria-label',z.name);p.onclick=()=>{mini.open=false;choose(z.id)};p.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();p.onclick()}};svg.append(p)}
  repaint();show();refresh()
 }).catch(()=>{label.textContent='Minimapa indisponível'});
 return {get zones(){return zones},state,select(id){selected=id;revision='';repaint();show()},snapshot(n){counts=n;repaint();show()}};
}
