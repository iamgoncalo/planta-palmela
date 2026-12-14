import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import './m/calc_dia.js';

const [dia, destino] = process.argv.slice(2);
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
  const minutes = new Set(serie.minutos.map(row => row[0]));
  if (minutes.size !== serie.minutos.length || [...minutes].some(h => !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(h))) throw Error('Minutos duplicados ou inválidos');
  const linhas = c.faixas.filter(f => f.a < c.corte).map(f => {
    const n = [...minutes].filter(h => {
      const hour = Number(h.slice(0, 2));
      return hour >= f.a && hour < Math.min(c.corte, f.b);
    }).length;
    const opening = Math.max(0, Math.min(f.b, c.corte, c.abre[1]) - Math.max(f.a, c.abre[0])) * 60;
    return f.a+'h--'+f.b+'h & '+n+' & '+opening+String.raw` \\`;
  }).join('\n');
  fs.writeFileSync(tex, String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[T1]{fontenc}\usepackage[margin=24mm]{geometry}\usepackage[hidelinks]{hyperref}
\setlength{\parindent}{0pt}\setlength{\parskip}{8pt}\pagestyle{empty}
\begin{document}
Viva o Natal 2026 \hfill Largo de São João, Palmela
\section*{Registo diário do recinto}
${dia.split('-').reverse().join('/')} · ${cartao.parcial ? 'Parcial até às '+cartao.ate : 'Dia fechado'} · Hora de Lisboa
\subsection*{Entradas de visitantes}
Sem contagem direta disponível na fonte deste relatório. A série contém valores de ocupação por minuto e por zona. Para obter o número real de entradas é necessário um registo de passagem nos acessos.
\subsection*{Registos disponíveis por período}
Cada linha da série corresponde a um minuto do recinto. A tabela conta os minutos distintos que constam do ficheiro publicado e os minutos de abertura previstos pelo horário.
\renewcommand{\arraystretch}{1.45}
\begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}lrr@{}}\hline
Período & Minutos na série & Minutos de abertura \\ \hline
${linhas}
\hline Total & ${c.n_min} & ${Math.max(0, Math.min(c.abre[1],c.corte)-c.abre[0])*60} \\
\hline\end{tabular*}
\subsection*{Fonte}
\href{https://iamgoncalo.github.io/planta-palmela/relatorios/dados/serie_${dia}.json}{Consultar a série publicada, minuto a minuto}.

${['2026-12-12','2026-12-13'].includes(dia) ? String.raw`\href{https://github.com/iamgoncalo/planta-palmela/blob/f2d4f538d26d58911a478432da49028aeccfb4a7/relatorios/pdf/relatorio_${dia}.pdf}{Consultar a análise histórica da ocupação por zona}.` : ''}

O número de minutos documenta a cobertura do ficheiro. Um minuto pode incluir valores reconstruídos e representa uma unidade de tempo, independentemente do número de pessoas presentes.
\end{document}`);
  execFileSync('pdflatex',['-halt-on-error','-interaction=batchmode','afluencia.tex'],{cwd:tmp,stdio:'ignore',timeout:45000});
  fs.copyFileSync(pdf,destino);
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
