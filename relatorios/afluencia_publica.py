"""Afluência de todas as idades, com recuperação de faixas documentadas no arquivo."""
import json
from pathlib import Path
from validacao.civil import equivalents

ARCHIVE = json.loads((Path(__file__).parent/'validacao/fontes/faixas-recuperadas.json').read_text())

def daily_volume(day, rows):
    by_minute = {int(r[0][:2])*60 + int(r[0][3:]): r[1] for r in rows}
    exposure = sum(by_minute.values())
    recovered = []
    for band in ARCHIVE.get(day, []):
        minutes = range(band['start'], band['end'])
        if all(by_minute.get(t) == 0 for t in minutes):
            exposure += len(minutes) * band['mean']
            recovered.append(band)
    return dict(**equivalents(exposure, len(rows)), recovered=recovered)


def pico_publico(day):
    """Preserva em conjunto o número e a hora da mesma edição."""
    if day['date'] < '2026-12-10':
        archive = day['legacy']
        return archive['peak'], archive['peakTime'], 'Diário original'
    occupancy = day['civil']['occupancy']
    return occupancy['peak'], occupancy.get('peakLabel') or occupancy['peakTime'], 'Série do Largo'
