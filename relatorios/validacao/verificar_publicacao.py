"""Cross-check shipped municipal documents independently after PDF rendering."""
from pathlib import Path
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
def read(path):
    return json.loads(path.read_bytes())

def pages(path):
    return subprocess.check_output(['pdftotext','-layout',path,'-']).decode().split('\f')[:-1]

def require(ok, message):
    if not ok:
        raise ValueError(message)

def formatted(x):
    if x is None:
        return 'Por medir'
    return f'{x:,.1f}'.replace(',',' ').removesuffix('.0').replace('.',',')

def sha(b):
    return hashlib.sha256(b).hexdigest()

def compact(s):
    return ' '.join(s.split())

def main():
    report=read(ROOT/'validacao/indicadores.json')
    geometry=read(ROOT.parent/'dados/spatial-v3.json')
    pdf=ROOT/'pdf'
    expected_pages=pages(pdf/'relatorio_acumulado.pdf')
    for day in report['days']:
        date=day['date']; civil=day['civil']; occ=civil['occupancy']
        source=read(ROOT/'dados'/f'serie_{date}.json')
        raw=json.dumps(source,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()
        require(sha(raw)==day['sourceSha256'],date+' · assinatura da série')
        card=read(ROOT/'cartao'/f'{date}.json')
        expected={'versao':day['revision'],'ate':day['cutoff'],'pico':occ['peak'],
                  'hora_pico':occ['peakTime'],'visitas_central':civil['visits'],
                  'visitas_desde_inicio':civil['eventVisitsToCutoff'],
                  'periodo':'00:00–'+day['cutoff'],'calibracao':day['stage'],
                  'equivalentes':{k:civil['stayEquivalents'][k] for k in ('central','min','max')}}
        for k,value in expected.items():
            require(card.get(k)==value,date+' · cartão '+k)
        legacy=day['legacy']
        early=date<='2026-12-09'
        exposure=day['occupancy']['personMinutes']
        minutes=day['coverage']['minutes']
        mean=(-(-exposure//minutes) if minutes else None)
        require(card['destaque']==dict(visitas=legacy['visits'] if early else day['openingStayEquivalents']['central'],
                pico=legacy['peak'] if early else day['occupancy']['peak'],horaPico=legacy['peakTime'] if early else day['occupancy']['peakTime'],
                media=legacy['mean'] if early else mean,origem='Diário original' if early else 'Série Supabase',
                periodo='–'.join(day['opening'])),date+' · destaque do cartão')
        daily=pages(pdf/f'relatorio_{date}.pdf')
        require(bool(daily),date+' · PDF vazio')
        original=pages(ROOT/'arquivo'/'diarios'/f'relatorio_{date}.pdf') if date<='2026-12-09' else []
        require(daily[:len(original)]==original,date+' · arquivo original')
        first=compact(daily[len(original)])
        require(card['periodo'] in first and '–'.join(day['opening']) in first,date+' · períodos da capa')
        caption='VISITAS ESTIMADAS¹ PICO NA ABERTURA OCUPAÇÃO MÉDIA'
        numbers=' '.join(formatted(n) for n in (day['openingStayEquivalents']['central'],day['occupancy']['peak'],(-(-day['occupancy']['personMinutes']//day['coverage']['minutes']) if day['coverage']['minutes'] else None)))
        if early:
            require(caption+' '+numbers in first,date+' · três indicadores da capa')
        else:
            require('Pessoas por zona' in daily[1] and 'Localização dos postos' in daily[1],date+' · página municipal de zonas')
            require('PICO SIMULTÂNEO NA ABERTURA' in first.upper() and all(n in first for n in numbers.split()),date+' · indicadores do modelo original')
            if date>='2026-12-14':
                require('Pesquisa tabu aplicada' in first,date+' · ativação da pesquisa tabu')
        body=compact(' '.join(daily))
        require(day['revision'] in body and geometry['version'] in body,date+' · versões do mapa e dos dados')
        last=source['minutos'][-1]
        require(sum(last[2:])==last[1]==civil['current'],date+' · soma das zonas')
        for z,n in zip(geometry['zones'],last[2:],strict=True):
            c=z['comfortableCapacity']
            if c:
                values=' '.join((z['name'],formatted(n),formatted(c),formatted(z['operationalScenarioCapacity']),formatted(100*n/c)+'%'))
                require(values in body,date+' · percentagem de '+z['id']+' '+values)
        expected_pages.extend(daily)
    full=pdf/'relatorio_completo.pdf'; receipt=read(ROOT/'global_ao_minuto.json')
    require(expected_pages==pages(full),'Conteúdo ou ordem dos diários no global')
    require(receipt['paginas']==len(expected_pages) and receipt['sha256']==sha(full.read_bytes()),'Assinatura ou páginas do global')
    require(receipt['ate']==report['days'][-1]['cutoff'],'Corte do PDF completo')
    print(f"{len(report['days'])} cartões e diários, {len(expected_pages)} páginas, 7 zonas por dia e assinatura do global verificados.")

if __name__=='__main__':
    main()
