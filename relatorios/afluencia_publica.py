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


BLOCOS_3H = 'Série reconstruída em blocos de 3 h'


def pico_publico(day):
    """Auditoria 16/12 (ponto 6): o pico público é SEMPRE o da série publicada (página 1 = página 2 = série).
    De 5 a 9/12 a série foi reconstruída em blocos de 3 h: o pico é o valor do bloco mais alto e indica-se o intervalo do bloco.
    O pico do diário original (outro método e outra fonte) fica só como arquivo em card['arquivo']."""
    occupancy = day['civil']['occupancy']
    if day['date'] < '2026-12-10':
        return occupancy['peak'], occupancy.get('peakLabel') or occupancy['peakTime'], BLOCOS_3H
    return occupancy['peak'], occupancy.get('peakLabel') or occupancy['peakTime'], 'Série do Largo'
