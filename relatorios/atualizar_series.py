"""Refresh canonical festival series, including D+1 through D+5 revisions."""
import argparse
from datetime import date, datetime, timedelta
import json
from pathlib import Path
import sys
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
API = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/serie'
# Espelho só de leitura (mesma base de dados Neon), usado apenas se a Neon Function falhar todas as tentativas.
FALLBACK_API = 'https://iknjjgzmkpepzctsklod.supabase.co/functions/v1/palmela/serie'
ESPERAS_NEON = (2, 4, 8, 12)      # 5 tentativas, 26 s de tolerância ao arranque a frio/reinício da Neon
ESPERAS_FALLBACK = (2, 4)         # 3 tentativas no espelho de leitura
FIRST, LAST = date(2026, 12, 5), date(2026, 12, 23)


def revision_days(today, explicit):
    if explicit:
        if any(day < FIRST or day > min(today, LAST) for day in explicit):
            raise ValueError('Data pedida fora dos dias decorridos do festival.')
        return sorted(set(explicit))
    return [day for n in range(5, -1, -1)
            if FIRST <= (day := today - timedelta(days=n)) <= LAST]


def _obter(api, day):
    url = api + '?' + urlencode({'dia': str(day), 'rev': time.time_ns()})
    request = Request(url, headers={'Cache-Control': 'no-store', 'Accept': 'application/json'})
    with urlopen(request, timeout=30) as response:
        series = json.load(response)
    if series.get('dia') != str(day) or not series.get('minutos'):
        raise ValueError(f'Série vazia ou de outra data para {day}.')
    return series


def _tentar(api, day, esperas, nome):
    total = len(esperas) + 1
    ultimo = None
    for attempt in range(total):
        try:
            return _obter(api, day)
        except (OSError, ValueError) as erro:
            ultimo = erro
            if attempt < total - 1:
                espera = esperas[attempt]
                print(f'{day}: {nome} falhou na tentativa {attempt + 1}/{total} '
                      f'({type(erro).__name__}: {erro}); nova tentativa em {espera} s.',
                      file=sys.stderr, flush=True)
                time.sleep(espera)
    raise ultimo


def fetch(day):
    try:
        return _tentar(API, day, ESPERAS_NEON, 'Neon Function')
    except (OSError, ValueError) as erro:
        print(f'AVISO {day}: a Neon Function falhou as {len(ESPERAS_NEON) + 1} tentativas '
              f'({type(erro).__name__}: {erro}); a usar o espelho de leitura (fallback, só leitura) {FALLBACK_API}.',
              flush=True)
    return _tentar(FALLBACK_API, day, ESPERAS_FALLBACK, 'espelho de leitura')

def valores_unicos(series):
    return len({linha[1] for linha in series.get('minutos') or [] if isinstance(linha, list) and len(linha) > 1})


def serie_degradada(arquivada, recebida):
    """True se a série arquivada tem curva real e a recebida é constante, quase constante ou muito mais pobre."""
    ua, ur = valores_unicos(arquivada), valores_unicos(recebida)
    if ua <= 8:
        return False  # a arquivada não é uma curva real: não há nada a proteger
    return ur <= 8 or ur * 2 < ua


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dates', nargs='*', type=date.fromisoformat)
    args = parser.parse_args()
    today = datetime.now(ZoneInfo('Europe/Lisbon')).date()
    directory = ROOT / 'dados'
    from contingencia import recuperar_fechados
    recuperar_fechados(directory)
    for day in revision_days(today, args.dates):
        if str(day)=='2026-12-20' and json.loads((directory / f'serie_{day}.json').read_text()).get('estimativa'):
            print('20/12: manter reconstrução documentada até conferência dos pacotes.')
            continue
        if day.day<21:continue
        from contingencia import gerar, continuidade
        try:
            series=gerar(day,directory)
        except (OSError,ValueError) as err:
            print(f'{day}: falha de aquisição {err}; manter última versão')
            if (directory / f'serie_{day}.json').exists() and json.loads((directory / f'serie_{day}.json').read_text()).get('ritmo',{}).get('versao')=='divisores-3':continue
            raise
        path = directory / f'serie_{day}.json'
        if path.exists():
            old=json.loads(path.read_text())
            if old['ate']>series['ate'] or any(a & ~b for a,b in zip(old.get('radio5min',[]),series['radio5min'])):
                if old.get('ritmo',{}).get('versao')!='divisores-3':raise ValueError('Fonte incompleta para recalibrar')
                print(f'{day}: preservar cobertura anterior')
                series=continuidade(day,directory)
        temp = path.with_suffix('.tmp')
        temp.write_text(json.dumps(series, ensure_ascii=False, separators=(',', ':')))
        temp.replace(path)
        print(f"{day}: {len(series['minutos'])} minutos, corte {series['ate']}")
    days = sorted(path.stem.removeprefix('serie_') for path in directory.glob('serie_*.json'))
    (directory / 'dias.json').write_text(json.dumps({'gerado': datetime.now(ZoneInfo('UTC')).isoformat(), 'dias': days}))


if __name__ == '__main__':
    main()
