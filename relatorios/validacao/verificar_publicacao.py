"""Reconcile the public PDFs with the civil and opening periods of the canonical source series."""
from pathlib import Path
import sys
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN = re.compile(r'%|\bestima(?:tiv|d|ç)[\w]*|último minuto civil|minutos (?:modelados|disponíveis|no período avaliado)|equivalentes|÷|pessoas no dia civil|áreas do largo', re.I)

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

def check_daily_lead(page, volume, summary, date):
    lines = [compact(line) for line in page.splitlines() if line.strip()]
    index = next((i for i,line in enumerate(lines) if line.casefold().startswith('afluência do dia')), None)
    require(index is not None and index+1 < len(lines), date+' · destaque de afluência')
    digits = r'\s?'.join(f'{volume:,}'.split(','))
    require(re.match(digits+r'(?!\d)', lines[index+1]), date+' · valor em destaque')
    body = compact(page)
    require(summary and compact(summary) in body, date+' · resumo do dia')

BAND_EDGES = (0, 4, 8, 10, 12, 15, 17, 19, 21, 24)

def check_grouped_page(page, date, rows, archive):
    bands = re.findall(r'^\s*(\d{2}:00–\d{2}:00)\s', page, re.M)
    expected = [f'{a:02}:00–{b:02}:00' for a,b in zip(BAND_EDGES, BAND_EDGES[1:])]
    require(bands == expected, date+' · faixas do dia civil')
    archived_zones = read(ROOT / "validacao/fontes/faixas_originais.json").get(date, {}).get("zones", [])
    for start, end in zip(BAND_EDGES, BAND_EDGES[1:]):
        prefix = f'{start:02}:00–{end:02}:00'
        line = next(compact(line) for line in page.splitlines() if line.strip().startswith(prefix))
        sample = [r for r in rows if start <= int(r[0][:2]) < end]
        recovered = next((b for b in archive if b['start'] == start*60 and b['end'] == end*60
                          and len(sample) == (end-start)*60 and all(r[1] == 0 for r in sample)), None)
        if not sample:
            cells = ['Após o último minuto publicado']
        elif recovered:
            zones = next((r[2:] for r in archived_zones if r[0] == prefix and int(r[1]) == recovered['mean']), None)
            cells = [recovered['mean'], recovered['peak'], *(zones or ['Arquivo sem repartição por zona'])]
        else:
            def mean(values):
                return (sum(values) + len(sample) - 1) // len(sample)
            cells = [mean(r[1] for r in sample),max(r[1] for r in sample),
                     mean(r[2]+r[3] for r in sample),*[mean(r[i] for r in sample) for i in range(4,9)]]
            if date == '2026-12-16' or date >= '2026-12-20':
                sums=[sum(r[2]+r[3] for r in sample)]+[sum(r[i] for r in sample) for i in range(4,9)]
                zones=[v//len(sample) for v in sums]
                left=cells[0]-sum(zones)
                for i in sorted(range(6),key=lambda i:-(sums[i]%len(sample)))[:left]:
                    zones[i]+=1
                require(sum(zones)==cells[0] and all(abs(v-z*len(sample))<len(sample) for v,z in zip(sums,zones)),date+' · repartição por zona')
                cells[2:]=zones
        require(line == ' '.join(map(str,[prefix,*cells])), date+' · valores por zona '+line)
    require('mercado' in page.casefold() and '01' in page and '02' in page, date+' · grupo do mercado')

def main():
    report = read(ROOT / 'validacao/indicadores.json')
    pdf = ROOT / 'pdf'
    expected = clean(pdf / 'relatorio_acumulado.pdf', 1)
    clean(pdf / 'relatorio_global.pdf', 1)
    index = compact(expected[0])
    total_exposure=0
    archive=read(ROOT/'validacao/fontes/faixas-recuperadas.json')
    for day in report['days']:
        date = day['date']
        start, end = day['opening']
        source = read(ROOT / 'dados' / f'serie_{date}.json')
        raw = json.dumps(source, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
        require(hashlib.sha256(raw).hexdigest() == day['sourceSha256'], date+' · assinatura')
        rows = [r for r in source['minutos'] if start <= r[0] < end]
        sys.path.insert(0,str(ROOT))
        from contingencia import AREA, repartir, perfil
        from datetime import date as dia_civil
        if date=='2026-12-16' or date>='2026-12-20':
            require(source.get('calibracao')=='geral-v2' and source.get('areaBase')==AREA,date+' · calibração geral')
            ligado=date>='2026-12-20'
            require(source.get('ritmo')==perfil(dia_civil.fromisoformat(date)),date+' · perfil horário')
            if ligado:
                require(all(10*abs(r[2]-r[3])<=r[3] for r in source['minutos']),date+' · equilíbrio do Mercado')
            require(all(row[2:]==repartir(row[1],ligar=ligado) for row in source['minutos']),date+' · repartição espacial')
        else:
            original=ROOT/'arquivo'/'edicao-1130'
            require(source==read(original/'dados'/f'serie_{date}.json'), date+' · série de arquivo')
            require((pdf/f'relatorio_{date}.pdf').read_bytes()==(original/'pdf'/f'relatorio_{date}.pdf').read_bytes(),date+' · PDF original')
        require(all(sum(row[2:]) == row[1] for row in source['minutos']), date+' · soma das zonas')
        if date=='2026-12-20':
            require(len(source['minutos'])==1440 and sum(x[1] for x in source['minutos'])==22901 and source['ajusteManual']['fator']==0.7 and source['ajusteManual']['base']==633 and read(ROOT/'cartao'/f'{date}.json')['afluencia']['central']==443,'20/12 · ajuste manual')
        civil_rows = source['minutos']
        _, peak, hour, printed_mean = opening_headline(civil_rows)
        card = read(ROOT / 'cartao' / f'{date}.json')
        require(card['ate'] == day['cutoff'] and card['versao'] == day['revision'], date+' · versão')
        require(len(set(r[0] for r in civil_rows)) == len(civil_rows), date+' · minutos duplicados')
        for sample, metrics, stay, view, label in (
            (civil_rows, day['civil']['occupancy'], day['civil']['stayEquivalents'], card['destaque'], 'civil'),
            (rows, day['occupancy'], day['openingStayEquivalents'], card['abertura'], 'abertura')):
            eq, high, when, _ = opening_headline(sample)
            exposure = sum(r[1] for r in sample)
            by_minute={int(r[0][:2])*60+int(r[0][3:]):r[1] for r in civil_rows}
            window_start=int(sample[0][0][:2])*60+int(sample[0][0][3:]) if sample else 0
            window_end=(int(sample[-1][0][:2])*60+int(sample[-1][0][3:])+1) if sample else 0
            recovered=0
            for band in archive.get(date,[]):
                span=range(band['start'], band['end'])
                if all(by_minute.get(t)==0 for t in span):
                    recovered += sum(band['mean'] for t in span if window_start <= t < window_end)
            exposure += recovered
            eq = (100 * exposure + 5174) // 5175 if sample else None
            mean = round(exposure / len(sample), 2) if sample else None
            require((metrics['mean'], metrics['peak'], metrics['peakTime'], stay['central']) ==
                    (mean, high, when, eq), date+' · série '+label)
            expected_peak = metrics.get('peakLabel', when)
            # auditoria 16/12 (ponto 6): o pico do cartão é sempre o da série (5–9/12: bloco de 3 h), nunca o do diário original
            require(tuple(view[k] for k in ('media','pico','horaPico','equivalentes')) ==
                    (mean, high, expected_peak, eq), date+' · cartão '+label)
        require(card['destaque']['visitas'] == day['civil']['visits'], date+' · entradas verificadas')
        period = '00:00–'+day['cutoff']
        require(card['destaque']['periodo'] == period, date+' · período civil')
        doc = clean(pdf / f'relatorio_{date}.pdf', 2)
        first = compact(doc[0])
        for label in ('ocupação média', 'pico de ocupação' if date <= '2026-12-09' else 'pico simultâneo', 'planta smart homes'):
            require(label in first.lower(), date+' · definição '+label)
        peak = day['civil']['occupancy']['peak']
        hour = day['civil']['occupancy'].get('peakLabel', hour)
        require((card['pico'],card['hora_pico']) == (peak,hour),date+' · pico publicado')
        require(printed_number(first, peak), date+' · pico no diário')
        require(printed_number(compact(doc[1]), peak), date+' · pico da página 2 = página 1')   # auditoria 16/12
        if hour:
            require(hour in first or hour.replace(':','h') in first, date+' · hora do pico')
        lines = expected[0].splitlines()
        start = next((i for i,line in enumerate(lines) if line.strip().startswith(date[-2:]+'/12 ')), None)
        entry = ''
        if start is not None:
            block=[lines[start]]
            for line in lines[start+1:]:
                stripped=line.strip()
                if not stripped or re.match(r'\d{2}/12\b', stripped) or not re.match(r'[\d:,–\s]+$', stripped):
                    break
                block.append(line)
            entry = compact(' '.join(block))
        recovered=0
        by_minute={int(r[0][:2])*60+int(r[0][3:]):r[1] for r in civil_rows}
        for band in archive.get(date,[]):
            span=range(band['start'],band['end'])
            if all(by_minute.get(t)==0 for t in span):
                recovered+=len(span)*band['mean']
        exp=sum(r[1] for r in civil_rows)+recovered
        volume=(100*exp+5174)//5175
        require(card['afluencia']['central']==volume,date+' · afluência diária')
        check_daily_lead(doc[0], volume, card['resumo'], date)
        total_exposure+=exp
        check_grouped_page(doc[1], date, civil_rows, archive.get(date,[]))
        page_span = f'{len(expected)+1}–{len(expected)+2}'
        cells = [date[-2:]+'/12', format(volume,',').replace(',',' '),
                 str(peak), hour, page_span]
        normal = entry.replace('h', ':')
        if page_span in normal.split():
            tokens = normal.split()
            tokens.remove(page_span)
            normal = ' '.join(tokens + [page_span])
        require(normal == ' '.join(str(c) for c in cells), date+' · valores e hora no índice: '+entry)
        expected.extend(doc)
    require(printed_number(index,(100*total_exposure+5174)//5175) and 'todas as idades' in index,'Capa acumulada')
    full = pdf / 'relatorio_completo.pdf'
    receipt = read(ROOT / 'global_ao_minuto.json')
    require(expected == pages(full), 'Conteúdo ou ordem dos diários no global')
    require(receipt['paginas'] == len(expected) and receipt['sha256'] == hashlib.sha256(full.read_bytes()).hexdigest(), 'Assinatura ou páginas do global')
    require(receipt['ate'] == report['days'][-1]['cutoff'], 'Corte do PDF completo')
    print(f"{len(report['days'])} diários reconciliados com as fontes; {len(expected)} páginas verificadas.")

if __name__ == '__main__':
    main()
