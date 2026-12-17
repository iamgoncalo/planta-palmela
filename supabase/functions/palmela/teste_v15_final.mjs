import fs from 'node:fs';
import * as V from './det_v15.js';
const e = JSON.parse(fs.readFileSync((process.env.ENTRADA || '/workspace/planta_smart_festival/palmela/calibracao_17dez/v15/proposta/entrada_v15_final.json'),'utf8'));
const fixos = JSON.parse(fs.readFileSync('/workspace/verif_palmela_17dez/repo3/supabase/functions/palmela/v15_completo/fixos_v15_1942.json','utf8'));
const r = V.correr({ bruto: e.B, observado: e.OBS, mins: e.mins, site: e.S, fixos });
const dia = m => new Date(m*60000).getUTCDate();
let tot = 0, maxDif = 0; const linhas = [];
for (let k=0;k<e.mins.length;k++) maxDif = Math.max(maxDif, Math.abs(r.F[k]-e.ref.F[k]));
for (let d=5; d<=17; d++) {
  const idx = e.mins.map((m,k)=>[m,k]).filter(([m])=>dia(m)===d).map(x=>x[1]);
  const site = Math.ceil(V.presencas(idx.map(k=>e.S[k])) - 1e-6);
  const p = Math.max(Math.ceil(V.presencas(idx.map(k=>r.F[k])) - 1e-9), site);
  const q = Math.max(Math.ceil(V.presencas(idx.map(k=>e.ref.F[k])) - 1e-9), site);
  tot += p; linhas.push({dia:d, js:p, python:q, saltos: V.saltos(r.F, idx).saltos});
}
console.table(linhas); console.log('total JS', tot, 'desvio vs 17471', ((tot-17471)/17471*100).toFixed(3)+'%', 'max dif F', maxDif);
console.log('vizinhos', V.vizinhos().map((v,i)=>`${i+1}: `+v.map(j=>j+1).join('>')));
