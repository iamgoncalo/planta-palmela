"""Confere o alinhamento público com a metodologia de 21/12 do festival Viva o Natal Palmela."""
from pathlib import Path
import json
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'relatorios'
EXPECTED_DAYS = {
    '2026-12-05': 2115,
    '2026-12-06': 1977,
    '2026-12-07': 906,
    '2026-12-08': 2063,
    '2026-12-09': 862,
}
SKIP_PARTS = {
    '.git', '__pycache__', 'node_modules', 'v15_final', 'v15_completo',
    'arquivo', 'dados', 'fontes', 'supabase',
}
PUBLIC_SUFFIXES = {'.html', '.json', '.md', '.js', '.mjs', '.txt', '.xml', '.csv', '.pdf'}
FORBIDDEN_PUBLIC = [
    re.compile(r'24/12'),
    re.compile(r'18 221|18221'),
    re.compile(r'17 343|17343'),
    re.compile(r'17 471|17471'),
    re.compile(r'19 788|19788'),
]
NOTE = (
    'Cada dia é arredondado por excesso separadamente: a soma dos dias dá 19 086. '
    'O total de 19 077 é calculado a partir da soma de todos os minutos de todos os dias '
    'e só depois arredondado por excesso, uma única vez.'
)


def fail(failures, message):
    failures.append(message)


def read_json(path):
    return json.loads(path.read_text())


def pdf_text(path):
    return subprocess.check_output(['pdftotext', str(path), '-'], stderr=subprocess.DEVNULL).decode('utf-8', 'replace')


def public_files():
    for path in ROOT.rglob('*'):
        if not path.is_file():
            continue
        if any(part in SKIP_PARTS for part in path.parts):
            continue
        if path.suffix.lower() not in PUBLIC_SUFFIXES:
            continue
        if path.name == 'revisoes.jsonl':
            continue
        yield path


def file_text(path):
    if path.suffix.lower() == '.pdf':
        return pdf_text(path)
    return path.read_text(errors='ignore')


def main():
    failures = []
    catalog = read_json(REPORTS / 'catalogo.json')
    assistant = read_json(REPORTS / 'assistente.json')
    indicators = read_json(REPORTS / 'validacao' / 'indicadores.json')
    days = {item['dia']: item for item in catalog['dias']}

    if catalog.get('total') != 19077:
        fail(failures, f"catalogo.json total {catalog.get('total')} ≠ 19077")
    if assistant.get('total') != 19077:
        fail(failures, f"assistente.json total {assistant.get('total')} ≠ 19077")
    soma = sum(item['total'] for item in catalog['dias'])
    if soma != 19086:
        fail(failures, f"soma dos dias no catálogo {soma} ≠ 19086")
    if '24/12' in catalog.get('janela', '') or '24/12' in assistant.get('janela', ''):
        fail(failures, 'a janela pública ainda menciona 24/12')

    for day, total in EXPECTED_DAYS.items():
        if days.get(day, {}).get('total') != total:
            fail(failures, f'catalogo {day} = {days.get(day, {}).get("total")} ≠ {total}')
        card = read_json(REPORTS / 'cartao' / f'{day}.json')
        if card['afluencia']['central'] != total:
            fail(failures, f'cartao {day} afluência {card["afluencia"]["central"]} ≠ {total}')
        civil = next(item for item in indicators['days'] if item['date'] == day)
        if civil['civil']['stayEquivalents']['central'] != total:
            fail(failures, f'validação {day} = {civil["civil"]["stayEquivalents"]["central"]} ≠ {total}')

    peak_day = days.get('2026-12-10', {})
    card10 = read_json(REPORTS / 'cartao' / '2026-12-10.json')
    civil10 = next(item for item in indicators['days'] if item['date'] == '2026-12-10')
    if (peak_day.get('pico'), card10.get('pico'), card10.get('hora_pico')) != (182, 182, '12:56'):
        fail(failures, 'pico público de 10/12 não é 182 às 12:56')
    if (civil10['civil']['occupancy']['peak'], civil10['civil']['occupancy']['peakTime']) != (182, '12:56'):
        fail(failures, 'validação do pico civil de 10/12 não é 182 às 12:56')

    if indicators['event']['civilStayEquivalents']['central'] != 19077:
        fail(failures, 'total da validação ≠ 19077')
    if indicators['event'].get('somaDias') != 19086:
        fail(failures, 'soma dos dias na validação ≠ 19086')
    soma_validacao = sum(item['civil']['stayEquivalents']['central'] for item in indicators['days'])
    if soma_validacao != 19086:
        fail(failures, f'soma dos dias validados {soma_validacao} ≠ 19086')

    for path in (
        REPORTS / 'validacao' / 'validacao.md',
        REPORTS / 'validacao' / 'validacao.html',
        REPORTS / 'pdf' / 'relatorio_global.pdf',
        REPORTS / 'pdf' / 'relatorio_acumulado.pdf',
    ):
        text = file_text(path)
        if NOTE not in ' '.join(text.split()):
            fail(failures, f'{path.relative_to(ROOT)} sem a nota de arredondamento')
        if '19077' not in text.replace(' ', '').replace('\xa0', '') and '19 077' not in text:
            fail(failures, f'{path.relative_to(ROOT)} sem o total 19 077')

    html_pages = [path for path in public_files() if path.suffix.lower() == '.html']
    for path in html_pages:
        text = path.read_text(errors='ignore')
        if '24/12' in text or '2026-12-24' in text:
            fail(failures, f'{path.relative_to(ROOT)} contém 24/12')

    for path in public_files():
        text = file_text(path)
        for pattern in FORBIDDEN_PUBLIC:
            if pattern.search(text):
                fail(failures, f'{path.relative_to(ROOT)} contém {pattern.pattern}')
        if path.suffix.lower() in {'.html', '.md'} and re.search(r'(?<!\d)1 875(?!\d)|(?<!\d)1875(?!\d)', text):
            fail(failures, f'{path.relative_to(ROOT)} ainda publica 1 875')
        if path.name in {'validacao.html', 'validacao.md', 'conferir.html'} and re.search(r'pico[^\n]{0,40}166|166[^\n]{0,20}17:17', text, re.I):
            fail(failures, f'{path.relative_to(ROOT)} ainda apresenta 166 como pico de 10/12')

    for folder in ('v15_final', 'v15_completo'):
        if not (REPORTS / folder).exists():
            fail(failures, f'relatorios/{folder} foi apagado')
    for path in public_files():
        if path.suffix.lower() not in {'.html', '.js', '.json', '.md'}:
            continue
        text = path.read_text(errors='ignore')
        if 'v15_final' in text or 'v15_completo' in text or 'v15-relatorios' in text:
            fail(failures, f'{path.relative_to(ROOT)} ainda navega para os relatórios v15')

    if failures:
        print(f'{len(failures)} falhas')
        for item in failures:
            print(' -', item)
        return 1
    print('0 falhas')
    print('Total oficial 19 077 · soma dos dias 19 086 · 05–09/12 corrigidos · pico 10/12 = 182 às 12:56 · 0 ocorrências de 24/12 nas páginas públicas')
    return 0


if __name__ == '__main__':
    sys.exit(main())
