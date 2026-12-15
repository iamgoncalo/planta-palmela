export function legendaCivil(day) {
  const civil = day.civil;
  const note = 'A ocupação inclui visitantes, comerciantes e equipas.';
  return Number.isInteger(civil.visits) ? note + ' Entradas verificadas: ' + civil.visits + '.' : note;
}

export function contextoPico(day) {
  const peak = day.civil.occupancy.peakTime;
  if (day.civil.occupancy.peakLabel && day.civil.occupancy.peakLabel !== peak) return '';
  const [start, end] = day.opening;
  if (!peak || (peak >= start && peak < end)) return '';
  return 'O pico do dia ocorreu às ' + peak + (peak < start ? ', antes da abertura.' : ', após o fecho.');
}
