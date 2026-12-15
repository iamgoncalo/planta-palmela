"""Reconcile the public PDFs with opening-hour source data and printed originals."""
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
    number = f'{n:,}'.replace(',', r'\s?')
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
        original = date <= '2026-12-09'
        if original:
            legacy = day['legacy']
            values = tuple(legacy[k] for k in ('visits','peak','peakTime','mean'))
        else:
            values = opening_headline(rows)
        visits, peak, hour, mean = values
        card = read(ROOT / 'cartao' / f'{date}.json')
        require(card['ate'] == day['cutoff'] and card['versao'] == day['revision'], date+' · versão')
        require(tuple(card['destaque'][k] for k in ('visitas','pico','horaPico','media')) == values, date+' · cartão')
        doc = clean(pdf / f'relatorio_{date}.pdf', 2)
        first = compact(doc[0])
        require(all(printed_number(first, v) for v in (visits, peak, mean)), date+' · capa')
        if hour:
            require(hour in first or hour.replace(':','h') in first, date+' · hora do pico')
        require(date[-2:]+'/12' in index and f'{len(expected)+1}–{len(expected)+2}' in index, date+' · índice')
        entry = next((compact(line) for line in expected[0].splitlines()
                      if line.strip().startswith(date[-2:]+'/12 ')), '')
        require(printed_number(entry, visits) and printed_number(entry, peak),
                date+' · valores no índice global')
        if hour:
            require(hour in entry or hour.replace(':','h') in entry, date+' · hora no índice')
        if original:
            archive = compact(pages(ROOT/'arquivo'/'diarios'/f'relatorio_{date}.pdf')[0])
            for band, a, b, avg, high in re.findall(r'((\d\d:\d\d)–(\d\d:\d\d)) (\d+) (\d+) \d\dh\d\d', archive):
                if start <= a < b <= end:
                    require(f'{band} {avg} {high}' in first, date+' · faixa original '+band)
        if date >= '2026-12-14' and rows:
            require('tabu' in first.lower(), date+' · calibração')
        expected.extend(doc)
    full = pdf / 'relatorio_completo.pdf'
    receipt = read(ROOT / 'global_ao_minuto.json')
    require(expected == pages(full), 'Conteúdo ou ordem dos diários no global')
    require(receipt['paginas'] == len(expected) and receipt['sha256'] == hashlib.sha256(full.read_bytes()).hexdigest(), 'Assinatura ou páginas do global')
    require(receipt['ate'] == report['days'][-1]['cutoff'], 'Corte do PDF completo')
    print(f"{len(report['days'])} diários reconciliados com as fontes; {len(expected)} páginas verificadas.")

if __name__ == '__main__':
    main()
