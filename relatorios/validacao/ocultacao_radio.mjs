// Arguments: private JSON export, audited engine ES module, canonical minute series.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const [input, engine, archive] = process.argv.slice(2);
const digest = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const det = await import(pathToFileURL(engine));
const records = JSON.parse(fs.readFileSync(input));
const raw = {};
const radii = [[-65,5],[-75,10],[-82,15],[-86,20],[-90,25],[-93,60]];
for (const {sensor_id:id,n,ticks} of records) {
  if(n!==ticks.length) throw Error('Amostra truncada');
  raw[id]=ticks.map(([t,v,rec,thr,fw,radius])=>{
    const nominal = thr == null ? null : radii.reduce((a,b)=>Math.abs(a[0]-thr)<=Math.abs(b[0]-thr)?a:b)[1];
    return [t,v,rec,radius??nominal,null];
  });
}
const start = Date.parse('2026-12-14T13:00Z'), end = Date.parse('2026-12-14T14:59Z');
const baseline=det.serie(raw,start,end);
const published=new Map(JSON.parse(fs.readFileSync(archive)).minutos.map(r=>[r[0],r.slice(1)]));
function metrics(errors){
  const n=errors.length, abs=errors.map(Math.abs).sort((a,b)=>a-b);
  const mean=v=>+(v.reduce((a,b)=>a+b,0)/n).toFixed(2);
  return {mae:mean(abs),bias:mean(errors),p90:abs[Math.ceil(.9*n)-1],max:abs.at(-1),exact:abs.filter(x=>x===0).length};
}
function hm(M){return new Date(M).toISOString().slice(11,16)}
const runs=[];
for(const ids of [...records.map(r=>[r.sensor_id]),['PAL26-02','PAL26-03']]){
 const reduced={...raw};let removed=0;
 for(const id of ids){reduced[id]=raw[id].filter(r=>r[0]<start);removed+=raw[id].length-reduced[id].length}
 const trial=det.serie(reduced,start,end);
 const index=ids.map(id=>+id.slice(-2)-1);
 const delta=trial.map((r,i)=>r.total-baseline[i].total);
 const zone=trial.map((r,i)=>{const a=det.zonasInt(r),b=det.zonasInt(baseline[i]);return index.reduce((s,j)=>s+a[j]-b[j],0)});
 runs.push({ids,removed,total:metrics(delta),zones:metrics(zone)});
}
console.log(JSON.stringify({date:'2026-12-14',interval:'13:00–14:59',rows:records.reduce((s,x)=>s+x.n,0),stations:records.map(x=>[x.sensor_id,x.n]),sourceSHA256:digest(input),engineSHA256:digest(engine),minutes:baseline.length,coverage:[Math.min(...baseline.map(r=>r.nEff)),Math.max(...baseline.map(r=>r.nEff))],baseline:metrics(baseline.map(r=>r.total-published.get(hm(r.M))[0])),runs},null,2));
