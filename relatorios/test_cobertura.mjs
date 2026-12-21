import assert from 'node:assert/strict';
import './m/calc_dia.js';
const test=(data)=>globalThis.PalmelaDia.calcular({dia:'2026-12-14', minutos:data},Date.parse('2026-12-14T16:00Z'),'hoje');
const r=(time,n)=>[time,n,n,0,0,0,0,0,0];
assert.equal(test([r('00:40',2)]).antes_abertura,true);
assert.equal(test([r('13:00',0)]).visitas.central,0);
assert.equal(test([r('13:01',0)]).visitas,null);
assert.equal(test([r('13:00',0),r('13:00',0)]).visitas,null);
assert.equal(test([r('13:00',null)]).visitas,null);
assert.equal(test([r('13:00',1)]).visitas.central,1);
assert.equal(test([r('13:00',52)]).visitas.central,2);
assert.equal(test([r('13:00',0)]).modo,'hoje');

const {readFileSync}=await import('node:fs');
const tenth=JSON.parse(readFileSync(new URL('./arquivo/antes-divisores/serie_2026-12-10.json',import.meta.url)));
const at=time=>globalThis.PalmelaDia.calcular(tenth,Date.parse('2026-12-10T'+time+':00Z'),'hoje');
assert.equal(at('13:59').visitas.central,93);
assert.deepEqual(at('13:59').pico,{v:182,hora:'12:56'});
assert.equal(at('14:42').ate_hora,'14:42');
assert.equal(at('14:42').visitas.central,165);

const current=JSON.parse(readFileSync(new URL('./dados/serie_2026-12-10.json',import.meta.url)));
assert.equal(current.calibracao,'geral-v2');
const civilAt=time=>globalThis.PalmelaDia.calcular(current,Date.parse('2026-12-10T'+time+':00Z'),'hoje');
assert.equal(civilAt('13:59').visitas.central,24);
assert.deepEqual(civilAt('13:59').pico,{v:46,hora:'12:56'});
assert.equal(civilAt('14:42').visitas.central,42);
