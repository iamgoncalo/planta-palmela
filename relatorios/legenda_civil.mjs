export function legendaCivil(day) {
  const civil = day.civil;
  const total = civil.occupancy.personMinutes.toLocaleString('pt-PT');
  const exposicao = total + ' pessoas-minuto de público e equipas. Equivalentes = exposição ÷ 45 min ÷ 1,15, arredondada por excesso.';
  if (Number.isInteger(civil.visits)) {
    return exposicao + ' Entradas verificadas: ' + civil.visits + '. Visitantes já presentes à meia-noite: ' + civil.visitorsAtMidnight + '.';
  }
  return exposicao + ' A contagem de entradas requer observação nas entradas do Largo.';
}

export function contextoPico(day) {
  const peak = day.civil.occupancy.peakTime;
  if (day.civil.occupancy.peakLabel && day.civil.occupancy.peakLabel !== peak) return '';
  const [start, end] = day.opening;
  if (!peak || (peak >= start && peak < end)) return '';
  return 'O pico do dia ocorreu às ' + peak + (peak < start ? ', antes da abertura.' : ', após o fecho.');
}
