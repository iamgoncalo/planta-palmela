"""Conferir a lacuna de 7/12 com o diário arquivado e janelas comparáveis."""
import json
from pathlib import Path
from statistics import median, mean
from math import ceil

ROOT = Path(__file__).resolve().parents[1]
def read(path):
    return json.loads(path.read_text())
def serie(day):
    return read(ROOT / 'dados' / f'serie_2026-12-{day:02}.json')['minutos']
def window(rows, begin, end):
    selected = [r for r in rows if begin <= r[0] < end]
    return selected
def exposure(rows, cols):
    return sum(sum(row[i] for i in cols) for row in rows)
def reconstruct():
    archive = read(ROOT / 'validacao/fontes/faixas_originais.json')['2026-12-07']
    assert archive['bands'][0][0] == archive['zones'][0][0] == '12:00–15:00'
    reference = serie(7)
    missing = window(reference,'13:00','15:00')
    assert len(missing)==120 and exposure(missing,[1])==0
    results = {}
    for name,cols,archived_mean in [('largo',[1],int(archive['bands'][0][1])),('mercado',[2,3],int(archive['zones'][0][2]))]:
        shares = {}
        for d in (10,11,14,15):
            rows = serie(d)
            full = window(rows,'12:00','15:00')
            assert len(full)==180
            shares[d] = exposure(window(full,'13:00','15:00'),cols)/exposure(full,cols)
        def mae(use_history):
            return mean(abs(value-(median(v for k,v in shares.items() if k!=d) if use_history else 2/3)) for d,value in shares.items())
        frac = median(shares.values()) if mae(True)<mae(False) else 2/3
        base = exposure(window(reference,'13:00','19:00'),cols)
        exp = base + archived_mean*180*frac
        results[name] = dict(shares=shares,maePeer=mae(True),maeUniform=mae(False),share=frac,archiveMean=archived_mean,openingPersonMinutes=exp,openingMean=exp/360,
            openingEquivalents=ceil(exp/51.75) if name=='largo' else None)
    market14 = exposure(window(serie(14),'13:00','19:00'),[2,3])/360
    market7_label = f"{results['mercado']['openingMean']:.1f}".replace('.', ',')
    market14_label = f"{market14:.1f}".replace('.', ',')
    results['texto07'] = (f"Revisão da abertura: {results['largo']['openingEquivalents']} equivalentes ao recuperar a faixa inicial do arquivo. "
        f"Mercado: {market7_label} pessoas em média, com os dois postos locais sem aquisição.")
    results['texto14'] = (f"A Câmara observou pouca afluência no mercado. Média na abertura: {market14_label} pessoas no dia 14 e "
        f"{market7_label} na revisão retrospetiva do dia 7.")
    return results

if __name__=='__main__':
    out = ROOT/'validacao/revisao-mercado-07.json'
    out.write_text(json.dumps(reconstruct(),ensure_ascii=False,indent=2)+'\n')
