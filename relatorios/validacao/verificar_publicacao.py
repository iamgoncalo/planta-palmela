"""Reconcile the public PDFs with the civil and opening periods of the canonical source series."""
from pathlib import Path
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN = re.compile(r'%|\bestima(?:tiv|d|ç)[\w]*|último minuto civil|minutos (?:modelados|disponíveis|no período avaliado)|visitas equivalentes|áreas do largo', re.I)

def read(path):
    return json.loads(path.read_bytes())

def pages(path):
    return subprocess.check_output(['pdftotext', '-layout', path, '-']).decode().split('\f')[:-1]

def require(ok, message):
    if not ok:
        raise ValueError(message)

def compact(text):
    return ' '.join(text.split())

def clean(path, expected_count):
    document = pages(path)
    require(len(document) == expected_count, f'{path.name}: paginação')
    body = compact(' '.join(document))
    found = FORBIDDEN.search(body)
    require(not found, f'{path.name}: expressão técnica {found and found.group()}')
    return document

def opening_headline(rows):
    if not rows:
        return None, None, None, None
    exposure = sum(row[1] for row in rows)
    peak = max(rows, key=lambda row: row[1])
    return ((100 * exposure + 5174) // 5175, peak[1], peak[0],
            (exposure + len(rows) - 1) // len(rows))

def printed_number(text, n):
    if n is None:
        return True
    whole, _, fraction = format(n, ',.2f').rstrip('0').rstrip('.').partition('.')
    number = whole.replace(',', r'\s?') + (','+fraction if fraction else '')
    return re.search(r'(?<!\d)' + number + r'(?!\d)', text) is not None

def main():
    report = read(ROOT / 'validacao/indicadores.json')
    pdf = ROOT / 'pdf'
    expected = clean(pdf / 'relatorio_acumulado.pdf', 1)
    clean(pdf / 'relatorio_global.pdf', 1)
    index = compact(expected[0])
    for day in report['days']:
        date = day['date']
        start, end = day['opening']
        source = read(ROOT / 'dados' / f'serie_{date}.json')
        raw = json.dumps(source, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
        require(hashlib.sha256(raw).hexdigest() == day['sourceSha256'], date+' · assinatura')
        rows = [r for r in source['minutos'] if start <= r[0] < end]
        require(all(sum(row[2:]) == row[1] for row in source['minutos']), date+' · soma das zonas')
        civil_rows = source['minutos']
        equivalents, peak, hour, _ = opening_headline(civil_rows)
        printed_mean = day['civil']['occupancy']['mean']
        card = read(ROOT / 'cartao' / f'{date}.json')
        require(card['ate'] == day['cutoff'] and card['versao'] == day['revision'], date+' · versão')
        require(len(set(r[0] for r in civil_rows)) == len(civil_rows), date+' · minutos duplicados')
        for sample, metrics, stay, view, label in (
            (civil_rows, day['civil']['occupancy'], day['civil']['stayEquivalents'], card['destaque'], 'civil'),
            (rows, day['occupancy'], day['openingStayEquivalents'], card['abertura'], 'abertura')):
            eq, high, when, _ = opening_headline(sample)
            exposure = sum(r[1] for r in sample)
            mean = round(exposure / len(sample), 2) if sample else None
            require((metrics['mean'], metrics['peak'], metrics['peakTime'], stay['central']) ==
                    (mean, high, when, eq), date+' · série '+label)
            require(tuple(view[k] for k in ('media','pico','horaPico','equivalentes')) ==
                    (mean, high, metrics.get('peakLabel', when), eq), date+' · cartão '+label)
        require(card['destaque']['visitas'] == day['civil']['visits'], date+' · entradas verificadas')
        period = '00:00–'+day['cutoff']
        require(card['destaque']['periodo'] == period, date+' · período civil')
        doc = clean(pdf / f'relatorio_{date}.pdf', 2)
        first = compact(doc[0])
        for label in ('ocupação média', 'pico simultâneo', 'equivalentes de permanência'):
            require(label in first.lower(), date+' · definição '+label)
        require(all(printed_number(first, v) for v in (equivalents, peak, printed_mean)), date+' · capa civil')
        hour = day['civil']['occupancy'].get('peakLabel', hour)
        if hour:
            require(hour in first or hour.replace(':','h') in first, date+' · hora do pico')
        entry = next((compact(line) for line in expected[0].splitlines()
                      if line.strip().startswith(date[-2:]+'/12 ')), '')
        require(period in entry and printed_number(entry, equivalents) and printed_number(entry, peak)
                and f'{len(expected)+1}–{len(expected)+2}' in entry, date+' · índice civil')
        if hour:
            require(hour in entry or hour.replace(':','h') in entry, date+' · hora no índice')
        expected.extend(doc)
    full = pdf / 'relatorio_completo.pdf'
    receipt = read(ROOT / 'global_ao_minuto.json')
    require(expected == pages(full), 'Conteúdo ou ordem dos diários no global')
    require(receipt['paginas'] == len(expected) and receipt['sha256'] == hashlib.sha256(full.read_bytes()).hexdigest(), 'Assinatura ou páginas do global')
    require(receipt['ate'] == report['days'][-1]['cutoff'], 'Corte do PDF completo')
    print(f"{len(report['days'])} diários reconciliados com as fontes; {len(expected)} páginas verificadas.")

if __name__ == '__main__':
    main()
