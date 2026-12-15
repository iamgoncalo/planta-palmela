import {entities} from './map-geometry.js?v=71d4fadafe';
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
export {planPoint,planAngle,square,structures,publicTrees};
