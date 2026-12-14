import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import './m/calc_dia.js';

const [dia, original, destino] = process.argv.slice(2);
if (!/^2026-12-\d\d$/.test(dia)) throw Error('Data inválida');
const serie = JSON.parse(fs.readFileSync(new URL('./dados/serie_' + dia + '.json', import.meta.url)));
const cartao = JSON.parse(fs.readFileSync(new URL('./cartao/' + dia + '.json', import.meta.url)));
const c = globalThis.PalmelaDia.calcular(serie, Date.now(), cartao.parcial ? 'hoje' : 'completo');
if (c.dia !== dia || c.ate_hora !== cartao.ate || (c.visitas?.central ?? null) !== cartao.visitas_central ||
    (c.visitas?.min ?? null) !== cartao.min || (c.visitas?.max ?? null) !== cartao.max ||
    (c.pico?.v ?? null) !== cartao.pico || (!cartao.parcial && c.n_min !== 1440)) throw Error('Cartão e série incompatíveis');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'palmela-pdf-'));
try {
  const tex = path.join(tmp, 'afluencia.tex'), pdf = path.join(tmp,'afluencia.pdf');
  const linhas = c.faixas.filter(f => f.media !== null).map(f => f.a+'h--'+f.b+'h & '+(f.visitas ?? '---')+' & '+f.media+' & '+f.pico+String.raw` \\`).join('\n');
  fs.writeFileSync(tex, String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[T1]{fontenc}\usepackage[margin=24mm]{geometry}
\setlength{\parindent}{0pt}\setlength{\parskip}{8pt}\pagestyle{empty}
\begin{document}
Viva o Natal 2026 \hfill Largo de São João, Palmela
\section*{Afluência estimada}
${dia.split('-').reverse().join('/')} · ${cartao.parcial ? 'Parcial até às '+cartao.ate : 'Dia fechado'} · Hora de Lisboa
\subsection*{Visitas estimadas no horário de abertura (${c.abre[0]}h--${c.abre[1]}h)}
{\Huge\bfseries ${c.visitas?.central ?? '---'}}\par
${c.visitas ? 'Intervalo estimado de '+c.visitas.min+' a '+c.visitas.max+' visitas.' : 'Ainda sem dados do período de abertura.'}
\subsection*{Visitas e ocupação por período}
\renewcommand{\arraystretch}{1.45}
\begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}lrrr@{}}\hline
Período & Visitas estimadas & Ocupação média & Pico simultâneo \\ \hline
${linhas}
\hline\end{tabular*}
\subsection*{Como interpretar a estimativa}
A ocupação média e o pico indicam quantas pessoas se estimam em simultâneo. As visitas acumuladas usam os minutos de presença durante a abertura, uma permanência média de 45 minutos e um fator de reentrada de 1,15. O intervalo usa permanências de 60 e 30 minutos. Cada período é arredondado individualmente. O travessão indica um período fora da abertura.
\end{document}`);
  execFileSync('pdflatex',['-halt-on-error','-interaction=batchmode','afluencia.tex'],{cwd:tmp,stdio:'ignore',timeout:45000});
  execFileSync('pdfunite',[pdf,original,path.join(tmp,'final.pdf')]);
  fs.copyFileSync(path.join(tmp,'final.pdf'),destino);
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
