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
<p>As contagens visíveis já passaram pela repartição espacial do motor, pelo que podem conter informação de sensores das áreas ocultadas. O teste não reproduz o desligar dos sensores no motor. O ensaio direto com a amostra disponível está documentado a seguir. Para medir o erro físico são também precisas contagens manuais simultâneas.</p>
<p><a href="fontes/cobertura_recepcao.json">Máscaras de receção</a> · <a href="../dados/dias.json">Índice das séries</a> · <a href="ocultacao.py">Cálculo reproduzível</a></p></html>"""
radio = json.loads((ROOT / "ocultacao_radio.json").read_text())
radio_rows = ""
for run in radio["runs"]:
    stations = " + ".join(i[-2:] for i in run["ids"])
    values = [stations, run["removed"], run["total"]["mae"], run["total"]["p90"], run["zones"]["mae"]]
    radio_rows += "<tr>" + "".join("<td>"+str(v).replace(".", ",")+"</td>" for v in values) + "</tr>"
radio_section = """<h2>Falha simulada a partir das leituras brutas</h2>
<p>Extração direta por SELECT de 7 309 registos da tabela leituras_brutas, projeto all-sensors-palmela, entre as 10h00 e as 15h00 de 14 de dezembro. Comunicam seis estações, PAL26-02 a 07. Preservámos o histórico anterior às 13h e, em ensaios independentes, suprimimos todos os pacotes dos postos indicados a partir dessa hora. Comparamos os 120 minutos de 13h00 a 14h59 com a repetição do mesmo motor sem ocultação. A referência contém quatro a seis postos efetivos. A persistência do último sinal pode atenuar o efeito inicial de uma falha.</p>
<div class="wrap"><table><thead><tr><th>Posto ocultado</th><th>Pacotes suprimidos</th><th>Erro absoluto médio no Largo</th><th>P90 no Largo</th><th>Erro absoluto médio nas zonas ocultadas</th></tr></thead><tbody>""" + radio_rows + """</tbody></table></div>
<p>Fidelidade da repetição sem ocultação: diferença média de +10,51 pessoas face ao total publicado, P90 absoluto de 17 pessoas, máximo de 33. Os raios foram aproximados a partir dos limiares RSSI, sem histórico de firmware e de parâmetros manuais por posto. As contagens de comparação são resultados do modelo. O ensaio mede sensibilidade à perda de rádio, não precisão perante pessoas presentes. O posto 01 não transmitiu nesta amostra, pelo que o seu desligamento não foi testável. A informação desta experiência não foi usada para alterar o histórico.</p>
<p><a href="ocultacao_radio.json">Métricas, cobertura e impressões digitais</a> · <a href="ocultacao_radio.mjs">Cálculo da repetição</a> · <a href="ocultacao_radio.sql">Consulta reproduzível</a></p>"""
page = page.replace("<p><a href=", radio_section+"<p><a href=", 1)
(ROOT / "ocultacao.html").write_text(page.replace("ROWS", rows))
