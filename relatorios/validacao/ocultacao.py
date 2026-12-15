"""Backtest a spatial proxy against published zone counts, with chronological training."""
import json
from pathlib import Path
from statistics import median
from math import ceil

ROOT = Path(__file__).resolve().parent
MASKS = json.loads((ROOT / "fontes/cobertura_recepcao.json").read_text())["days"]
SERIES = {day: json.loads((ROOT.parent / f"dados/serie_{day}.json").read_text())["minutos"]
          for day in sorted(MASKS) if day >= "2026-12-10"}


def backtest(hidden):
    errors, used = [], set()
    for day, rows in SERIES.items():
        training = {}
        for previous, samples in SERIES.items():
            if previous >= day:
                break
            for time, total, *zones in samples:
                minute = int(time[:2])*60 + int(time[3:])
                mask = bytes_by_day[previous]
                if minute >= len(mask) or mask[minute].bit_count() < 3:
                    continue
                sums = training.setdefault(time[:2], [0, 0])
                value = sum(zones[i] for i in hidden)
                sums[0] += value
                sums[1] += total - value
        for time, total, *zones in rows:
            minute = int(time[:2])*60 + int(time[3:])
            masks = bytes_by_day[day]
            if not 780 <= minute < min(1140, len(masks)):
                continue
            mask = masks[minute]
            if mask.bit_count() < 5 or any(not mask & (1 << i) for i in hidden):
                continue
            num, den = training.get(time[:2], [0, 0])
            if not den:
                continue
            value = sum(zones[i] for i in hidden)
            remaining = sum(v for i, v in enumerate(zones) if i not in hidden)
            errors.append(remaining * num / den - value)
            used.add(day)
    if not errors:
        return '<td colspan="5">Sem minutos elegíveis</td>'
    absolute = sorted(map(abs, errors))
    values = [str(len(errors)), str(len(used)), f'{sum(absolute)/len(errors):.1f}',
              f'{sum(errors)/len(errors):+.1f}',f'{absolute[ceil(.9*len(errors))-1]:.1f}']
    return ''.join('<td>'+v.replace('.',',')+'</td>' for v in values)


bytes_by_day = {d: bytes.fromhex(v["measuredStationMaskHex"]) for d,v in MASKS.items()}
cases = [('Mercado superior',[0]),('Mercado inferior',[1]),('Presépio',[2]),('Rulotes',[3]),
         ('Árvore',[4]),('Bosque',[5]),('Coreto',[6]),('Mercado superior e inferior',[0,1])]
rows = ''.join('<tr><th>'+name+'</th>'+backtest(zones)+'</tr>' for name,zones in cases)
page = """<!doctype html><html lang="pt"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reconstrução por zona · Palmela</title>
<style>body{max-width:780px;margin:4vh auto;padding:1rem;background:#faf9f5;color:#18291e;font:16px/1.5 system-ui}h1{font:2em Georgia}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:.45em;border-bottom:1px solid #d5dad4}th:first-child{text-align:left}.wrap{overflow:auto}</style>
<h1>Quanto se perde ao ocultar uma zona?</h1><p>Teste de reconstrução indireta para a Câmara Municipal de Palmela. A referência é a série publicada pelo modelo. As observações presenciais constituem uma validação distinta.</p>
<p>Desde dia 10, avaliam-se minutos das 13h00 às 19h00 com receção simultânea de pelo menos cinco postos, incluindo todos os postos associados às zonas ocultadas. Para cada dia, o treino usa exclusivamente dias anteriores desde dia 10 e minutos da mesma hora com pelo menos três postos. Aprende-se o rácio entre a ocupação oculta e a restante através das somas do treino. No teste, esse rácio multiplica a soma das zonas visíveis. O total publicado fica excluído das entradas da previsão.</p>
<div class="wrap"><table><thead><tr><th>Zona ocultada</th><th>Minutos</th><th>Dias</th><th>Erro absoluto médio</th><th>Viés médio</th><th>P90 absoluto</th></tr></thead><tbody>ROWS</tbody></table></div>
<p>Unidade dos erros: pessoas. Um viés positivo indica excesso de reconstrução. O P90 é o erro absoluto abaixo do qual ficam nove em dez resultados da amostra. Os minutos consecutivos são correlacionados. O P90 descreve os erros observados e não constitui um intervalo de confiança para os dias 7 ou 14.</p>
<p>As contagens visíveis já passaram pela repartição espacial do motor, pelo que podem conter informação de sensores das áreas ocultadas. O teste não reproduz o desligar dos sensores no motor. Para esse ensaio seriam necessárias as séries brutas completas com tempo de aquisição e receção, raio e firmware, a configuração da época e o estado inicial do motor. Para medir o erro físico são também precisas contagens manuais simultâneas.</p>
<p><a href="fontes/cobertura_recepcao.json">Máscaras de receção</a> · <a href="../dados/dias.json">Índice das séries</a> · <a href="ocultacao.py">Cálculo reproduzível</a></p></html>"""
(ROOT / "ocultacao.html").write_text(page.replace('ROWS', rows))
