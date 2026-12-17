// Proposta v12: suavização anti-oscilação (EMA + limite por minuto). Não ligada ao motor publicado.
export function suavizar(serie, emaAlpha = 0.3, maxStepPct = 5) {
  const out = []; let prev = serie[0] ?? 0; const s = maxStepPct / 100;
  for (const x of serie) { let e = emaAlpha * x + (1 - emaAlpha) * prev; if (prev > 0.5) e = Math.min(Math.max(e, prev * (1 - s)), prev * (1 + s)); out.push(e); prev = e; }
  return out;
}
// Proposta v12: thr_dbm adaptativo, no máximo 3 dB por hora, entre −92 e −60.
export function passoThr(atual, proposto, ultimoPassoMs, agoraMs) {
  if (agoraMs - ultimoPassoMs < 3600e3) return atual;
  const d = Math.max(-3, Math.min(3, proposto - atual));
  return Math.max(-92, Math.min(-60, atual + d));
}
