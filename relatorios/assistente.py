"""Publicar apenas indicadores validados para os assistentes de Palmela."""
from pathlib import Path
import json
R=Path(__file__).parent
def read(p):return json.loads((R/p).read_text())
cat=read('catalogo.json')
assert cat['dias'] and len({d['dia'] for d in cat['dias']})==len(cat['dias'])
cat.update(metodo='geral-v2',areaBase=read('area-largo.json')['pontosBase'],unidade='permanências equivalentes',fuso='Europe/Lisbon')
exp=0
for d in cat['dias']:
    day=d['dia']
    s=read(f'dados/serie_{day}.json')
    card=read(f'cartao/{day}.json')
    assert s['calibracao']==cat['metodo'] and s['areaBase']==cat['areaBase']
    assert d['total']==card['afluencia']['central'] and d['pico']==card['pico']
    assert s['minutos'][-1][0]==d['ate']==card['ate']
    exp+=card['afluencia']['personMinutes']
    d.update(horaPico=card.get('hora_pico'),perfil=s['ritmo']['fases'],rampa=s['ritmo']['rampa'],
             origem='blocos' if day<'2026-12-10' else 'arquivo com reconstrução parcial' if day=='2026-12-20' else 'arquivo' if day<'2026-12-21' else 'rádio e histórico',
             minutosRadio=sum(bool(v) for v in s['radio5min']) if 'radio5min' in s else None,
             minutos=len(s['minutos']),ultimo=s['minutos'][-1])
assert cat['total']==(100*exp+5174)//5175
(R/'assistente.json').write_text(json.dumps(cat,ensure_ascii=False,separators=(',',':')))
