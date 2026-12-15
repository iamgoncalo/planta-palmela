const minute = 60000;
export function rollup(series, now) {
  const values = new Map();
  for (const day of series) {
    for (const row of day.minutos) {
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row[0]) || row.length !== 9 ||
          !row.slice(1).every(n => Number.isSafeInteger(n) && n >= 0) ||
          row[1] !== row.slice(2).reduce((a,b)=>a+b,0)) continue;
      const t = Date.parse(day.dia+'T'+row[0]+':00Z');
      if (t <= now) values.set(t,{t,day:day.dia,hour:row[0],n:row[1],zones:row.slice(2)});
    }
  }
  const available = [...values.values()].sort((a,b)=>a.t-b.t);
  if (!available.length) throw Error('A série ainda não contém minutos válidos neste período.');
  const rows = available.filter(row => row.t > now - 24 * 60 * minute);
  if (!rows.length) throw Error('A janela das últimas 24 horas está sem minutos publicados.');
  const stability = {compared: 0, jumps: 0};
  for (let i = 1; i < rows.length; i++) {
    const previous = rows[i - 1], current = rows[i];
    if (current.t - previous.t !== minute || current.day !== previous.day) continue;
    stability.compared++;
    if (Math.abs(current.n - previous.n) > Math.max(1, Math.floor(previous.n / 5))) stability.jumps++;
  }
  const peak = data => data.reduce((p,r)=>!p || r.n>p.n ? r : p,null);
  const bins = new Map();
  for (const r of rows) {
    const key = r.day + '/' + Math.floor(Number(r.hour.slice(0,2))/3);
    if (!bins.has(key)) bins.set(key,[]);
    bins.get(key).push(r);
  }
  const today = new Date(now).toISOString().slice(0,10);
  return {rows,stability,peak:peak(rows),today:peak(rows.filter(r=>r.day===today)),
    bands:[...bins.values()].map(rs=>({first:rs[0],last:rs.at(-1),count:rs.length,
      mean:Math.round(rs.reduce((a,r)=>a+r.n,0)/rs.length),peak:peak(rs)}))};
}
