"""Refresh canonical festival series, including D+1 through D+5 revisions."""
import argparse
from datetime import date, datetime, timedelta
import json
from pathlib import Path
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
API = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/serie'
FIRST, LAST = date(2026, 12, 5), date(2026, 12, 23)


def revision_days(today, explicit):
    if explicit:
        if any(day < FIRST or day > min(today, LAST) for day in explicit):
            raise ValueError('Data pedida fora dos dias decorridos do festival.')
        return sorted(set(explicit))
    return [day for n in range(5, -1, -1)
            if FIRST <= (day := today - timedelta(days=n)) <= LAST]


def fetch(day):
    for attempt in range(3):
        try:
            url = API + '?' + urlencode({'dia': str(day), 'rev': time.time_ns()})
            request = Request(url, headers={'Cache-Control': 'no-store', 'Accept': 'application/json'})
            with urlopen(request, timeout=30) as response:
                series = json.load(response)
            if series.get('dia') != str(day) or not series.get('minutos'):
                raise ValueError(f'Série vazia ou de outra data para {day}.')
            return series
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dates', nargs='*', type=date.fromisoformat)
    args = parser.parse_args()
    today = datetime.now(ZoneInfo('Europe/Lisbon')).date()
    directory = ROOT / 'dados'
    for day in revision_days(today, args.dates):
        series = fetch(day)
        path = directory / f'serie_{day}.json'
        if path.exists() and json.loads(path.read_text())['ate'] > series['ate']:
            raise ValueError(f'O corte recebido para {day} antecede o publicado.')
        temp = path.with_suffix('.tmp')
        temp.write_text(json.dumps(series, ensure_ascii=False, separators=(',', ':')))
        temp.replace(path)
        print(f"{day}: {len(series['minutos'])} minutos, corte {series['ate']}")
    days = sorted(path.stem.removeprefix('serie_') for path in directory.glob('serie_*.json'))
    (directory / 'dias.json').write_text(json.dumps({'gerado': datetime.now(ZoneInfo('UTC')).isoformat(), 'dias': days}))


if __name__ == '__main__':
    main()
