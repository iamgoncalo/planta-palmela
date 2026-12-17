"""Generate the municipal comparison from the same minute series and audited radio masks."""
import csv
import json
from datetime import datetime, timedelta
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPORTS = HERE.parent


def read(path):
    return json.loads(path.read_text())


def table(columns, rows):
    return '<div class="scroll"><table><thead><tr>' + ''.join('<th>'+escape(str(x))+'</th>' for x in columns) + '</tr></thead><tbody>' + ''.join('<tr>'+''.join('<td>'+escape(str(x))+'</td>' for x in row)+'</tr>' for row in rows) + '</tbody></table></div>'


def decimal(value, places=1):
    return f'{value:.{places}f}'.replace('.', ',')


def build():
    index = read(HERE/'indicadores.json')
    spatial = read(REPORTS.parent/'dados/spatial-v3.json')['zones']
    coverage = read(HERE/'fontes/cobertura_recepcao.json')
    days = {d['date']: d for d in index['days']}
    series = {d: {r[0]:r[1:] for r in read(REPORTS/'dados'/f'serie_{d}.json')['minutos']} for d in days}
    masks = {d:bytes.fromhex(v['measuredStationMaskHex']) for d,v in coverage['days'].items() if v.get('measuredStationMaskHex')}
    def date(n):
        return f'2026-12-{n:02}'
    def match(left,right):
        return sorted(t for t in series[left].keys() & series[right].keys() if max(days[left]['opening'][0],days[right]['opening'][0]) <= t < min(days[left]['opening'][1],days[right]['opening'][1]))
    def comparisons(left,right):
        times=match(left,right)
        if not times:
            return '<p>Os horários ainda não têm minutos publicados em comum.</p>'
        rows=[]
        for i,z in enumerate(spatial,1):
            values=[]
            for day in (left,right):
                nums=[series[day][t][i] for t in times]
                avg=sum(nums)/len(nums)
                radio=masks.get(day,b'')
                mins=[int(t[:2])*60+int(t[3:]) for t in times]
                audited=[radio[m] for m in mins if m<len(radio)]
                values.append((sum(nums),decimal(avg),max(nums),decimal(avg/z['usableM2'],3),f'{sum(bool(m & (1<<(i-1))) for m in audited)}/{len(audited)}'))
            rows.append([z['name'],*[f'{a} / {b}' for a,b in zip(*values)]])
        return f"<p>{left[8:]} / {right[8:]} de dezembro · {times[0]}–{times[-1]} · {len(times)} minutos comuns. Cada célula apresenta os dias pela mesma ordem.</p>"+table(['Zona','Pessoas·min','Média','Pico','Pessoas/m² úteis','Minutos com sinal / auditados¹'],rows)
    # Independent minima in the primary database, including pre-event commissioning.
    first_database = [
        ('01','03/12','18:13:51.976','18:14:10.372768'),
        ('02','03/12','18:19:04.658','18:19:25.789349'),
        ('03','03/12','18:21:10.213','18:21:31.393236'),
        ('04','03/12','18:22:45.279','18:23:06.447134'),
        ('05','03/12','18:25:48.852','18:26:10.055551'),
        ('06','03/12','18:28:25.026','18:28:46.239177'),
        ('07','05/12','10:07:58.139','10:08:46.392922')]
    def station_history():
        records=[]
        starts={}
        last={}
        previous=None
        for day,data in sorted(masks.items()):
            for m,mask in enumerate(data):
                ts=datetime.fromisoformat(day)+timedelta(minutes=m)
                for i in range(7):
                    bit=bool(mask & (1<<i))
                    if i in starts and (bit!=last[i] or ts!=previous+timedelta(minutes=1)):
                        records.append((i+1,starts.pop(i),previous+timedelta(minutes=1),int(last[i])))
                    if i not in starts:
                        starts[i]=ts
                    last[i]=bit
                previous=ts
        for i,start in starts.items():
            records.append((i+1,start,previous+timedelta(minutes=1),int(last[i])))
        with (HERE/'comunicacao-por-posto.csv').open('w',newline='') as out:
            writer=csv.writer(out)
            writer.writerow(['posto','inicio_lisboa','fim_exclusivo_lisboa','aquisicao_no_minuto'])
            writer.writerows((f'PAL26-{i:02}',a.isoformat(timespec='minutes'),b.isoformat(timespec='minutes'),v) for i,a,b,v in sorted(records))
        return table(['Posto','Primeiro minuto com aquisição no extrato','Último minuto com aquisição no extrato'],[(f'PAL26-{i:02}',min(a for j,a,b,v in records if j==i and v),max(b for j,a,b,v in records if j==i and v)-timedelta(minutes=1)) for i in range(1,8)])
    html='''<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Câmara Municipal de Palmela · Conferência de afluência</title><style>body{margin:0 auto;padding:32px 5%;max-width:1020px;background:#faf9f5;color:#182f25;font:16px/1.55 system-ui}h1,h2{font-family:Georgia,serif;line-height:1.15}h1{font-size:clamp(32px,5vw,54px)}h2{margin-top:2em}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:7px;border-bottom:1px solid #d5dad3;text-align:left}th{background:#edf1e9}.scroll{overflow:auto}a{color:#245a43}@media print{body{padding:0;font-size:10pt}tr{break-inside:avoid}h2{break-after:avoid}}</style><main><small>PLANTA SMART HOMES · VIVA O NATAL 2026</small><h1>Afluência no mercado e no Largo</h1><p>Conferência para a Câmara Municipal de Palmela · horas de Lisboa.</p><h2>O que mudou entre as duas segundas-feiras?</h2><p>Ana Filipa Rodrigues esteve no mercado no dia 14, das 13h00 às 19h00. Descreveu pouca afluência e considerou que o mercado esteve mais movimentado no dia 7, conforme comunicação municipal de 15 de dezembro às 16h57. O testemunho refere-se ao mercado, durante a abertura. Não quantifica entradas nem a presença no resto do recinto.</p>'''
    seven,fourteen=date(7),date(14)
    for day in (seven,fourteen):
        times=match(seven,fourteen)
        vals=series[day]
        exp=sum(vals[t][0] for t in times)
        market=sum(vals[t][1]+vals[t][2] for t in times)
        full=sum(r[0] for r in vals.values())
        opening=coverage['days'][day]['openingObservation']
        by=opening['observedMinutesPerStation']
        html+=f"<p><strong>Dia {day[8:]}.</strong> Mercado superior e inferior juntos: {market} pessoas·min, média de {decimal(market/len(times),2)} pessoas. Aquisição direta em {by['PAL26-01']} minutos no mercado superior e {by['PAL26-02']} no inferior. No Largo, {opening['minutesWithMeasurement']} dos {len(times)} minutos tiveram aquisição em pelo menos um posto. Exposição na abertura: {exp} pessoas·min. Dia civil: {full} pessoas·min, dos quais {full-exp} fora da abertura.</p>"
    html+='''<p>A série da abertura atribui mais exposição ao Largo no dia 14. A exposição fora de horas é maior no dia 7 e inverte a ordenação do dia civil. O relatório antigo de dia 7 tinha 280 visitas reconstruídas. As 90 de dia 14 referiam-se apenas ao acumulado até às 14h06. Os equivalentes obtêm-se dividindo pessoas·min por 45 minutos e por 1,15, com arredondamento por excesso. A transformação não identifica entradas individuais.</p><p>No mercado inferior o sentido da diferença na série acompanha o testemunho. No superior ocorre o inverso. A ausência de aquisição em ambos os postos do mercado durante a abertura de dia 7 impede validar a ordenação com medições locais dos dois dias. A indicação presencial fica registada como evidência externa, sem impor um fator de correção aos números.</p><h2>Comparação à mesma hora, zona a zona</h2>'''
    html += '<h3>Mercado, hora a hora</h3><p>Média simultânea das duas zonas do mercado, calculada sobre os mesmos minutos. A ordem das segundas-feiras muda com a hora.</p>'
    times = match(seven, fourteen)
    rows = []
    for h in range(13,19):
        hour = [t for t in times if int(t[:2]) == h]
        if hour:
            rows.append([f'{h}h–{h+1}h', *[decimal(sum(sum(series[d][t][1:3]) for t in hour)/len(hour),2) for d in (seven,fourteen)]])
    html += table(['Hora de Lisboa','Mercado dia 7','Mercado dia 14'], rows)
    html += '<p>Os zeros modelados nas duas primeiras horas de dia 7 coincidem com ausência de aquisição nos dois postos locais. Não demonstram um mercado vazio. A comparação das seis horas inclui esses zeros. A janela das 18h00 às 19h00 dá uma média maior no dia 7 e é compatível com a perceção municipal nesse período.</p>'
    def market_exposure(day, selected):
        return sum(sum(series[day][t][1:3]) for t in selected)
    early = [t for t in times if t < '15:00']
    late = [t for t in times if t >= '15:00']
    delta = market_exposure(fourteen, times) - market_exposure(seven, times)
    html += table(['Período', 'Dia 7 · pessoas-minuto', 'Dia 14 · pessoas-minuto'],
                  [[label, market_exposure(seven, minutes), market_exposure(fourteen, minutes)]
                   for label, minutes in [('13h–15h', early), ('15h–19h', late), ('13h–19h', times)]])
    if early and delta > 0 and market_exposure(seven, early) == 0:
        html += (f'<p>A diferença nas seis horas é de {delta} pessoas-minuto. Bastaria que a ocupação média '
                 f'das bancas nos {len(early)} minutos inicialmente a zero de dia 7 fosse superior a '
                 f'{decimal(delta/len(early),2)} pessoas para inverter a ordem. '
                 'O arquivo fornece uma média para 12h–15h e não individualiza 13h–15h. '
                 'Esta comparação não permite calibrar o número absoluto de visitantes.</p>')
    pairs=[(seven,fourteen),(date(5),date(12)),(date(6),date(13))]
    latest=max(days)
    prior=(datetime.fromisoformat(latest)-timedelta(days=7)).date().isoformat()
    if prior in days and (prior,latest) not in pairs:
        pairs.append((prior,latest))
    for a,b in pairs:
        if a in days and b in days:
            html+=comparisons(a,b)
    # Match the same minutes and assign equal weight to each day.
    common = sorted(set.intersection(*(set(rows) for rows in series.values())))
    common = [t for t in common if all(d['opening'][0]<=t<d['opening'][1] for d in days.values())]
    groups = [[d for d in days if (datetime.fromisoformat(d).weekday()>=5)==weekend] for weekend in (False,True)]
    if common and all(groups):
        html+=f'<h2>Dias úteis e fins de semana</h2><p>Média simultânea por dia e por zona entre {common[0]} e {common[-1]}, com os mesmos {len(common)} minutos em cada dia. Cada dia recebe peso igual. A comparação descritiva combina períodos de instalação diferentes.</p>'
        grouped=[]
        for i,name in enumerate(['Largo']+[z['name'] for z in spatial]):
            grouped.append([name,*[decimal(sum(series[d][t][i] for d in dates for t in common)/(len(dates)*len(common)),2) for dates in groups]])
        html+=table(['Zona',f'Dias úteis ({len(groups[0])} dias)',f'Fins de semana ({len(groups[1])} dias)'],grouped)
    html+='''<p>¹ A fração refere-se apenas à aquisição do posto associado. Um minuto sem aquisição pode conter uma reconstrução por vizinhos, histórico ou calendário. Para o dia corrente, a auditoria do sinal tem o seu próprio corte.</p><h2>Instalação e comunicação</h2><p>De 5 a 9 de dezembro decorreu a instalação progressiva. Às 20h29 de 7/12, a Planta pediu à Câmara confirmação da ligação, da hora e da posição dos dois postos do mercado. Às 00h03 de 10/12, comunicou que todos estavam instalados. São horas de comunicação documental, distintas da hora da montagem. As horas de montagem e os primeiros pacotes antes da janela auditada exigem autos de instalação. A consulta à tabela primária incluiu o período anterior ao evento. As primeiras comunicações de 01 a 06 antecederam a abertura e podem corresponder a ensaios. A localização física nessa altura permanece por documentar. Os mínimos de ts e received_at são calculados independentemente por posto.</p>'''+table(['Posto','Data de 2026','Primeira aquisição (ts)','Primeira receção pelo servidor (received_at)'],first_database)+'''<p>Consulta: <code>SELECT sensor_id, min(ts), min(received_at) FROM public.festival_sensor_readings GROUP BY sensor_id</code>. Em dezembro, UTC e hora de Lisboa coincidem. A cobertura de 233/360 e 347/360 conta minutos de aquisição (ts) com pelo menos um sinal. A chegada ao servidor pode ocorrer mais tarde e em lote. O quadro seguinte abrange apenas o extrato do evento, ao minuto.</p>'''+station_history()+'''<p><a href="comunicacao-por-posto.csv">Todos os intervalos de aquisição e silêncio por posto (CSV)</a> · <a href="fontes/cobertura_recepcao.json">Fonte, corte e consultas SQL</a></p><h2>Limites da interpretação</h2><p>As áreas úteis são descontadas de obstáculos. A densidade apresentada é a média simultânea dividida pela área útil. As coberturas de rádio podem sobrepor-se. Equipamentos parados, comerciantes e equipas podem gerar sinal persistente. A exposição adicional fora de horas não permite atribuir as pessoas a estas categorias. As densidades e os cenários operacionais não constituem lotações autorizadas. A meteorologia e a duração das visitas carecem de observações locais datadas antes de influenciar coeficientes.</p>'''+table(['Zona','Área útil m²','Cenário confortável','Cenário operacional'],[(z['name'],decimal(z['usableM2']),z['comfortableCapacity'],z['operationalScenarioCapacity']) for z in spatial])+'''<h2>Protocolo de visita ao Largo</h2><ol><li>Marcar na planta limites exclusivos de cada zona, entradas, saídas e uma linha de atribuição para pessoas junto a fronteiras. Sincronizar relógios com hora de Lisboa. Pedir à Câmara a escala de equipas e o número de bancas abertas.</li><li>Em cada zona colocar um observador. À mesma marca de cinco minutos, contar pessoas presentes, identificando em separado trabalhadores reconhecidos e papel incerto. Registar chuva, atividade, obstáculos e postos que mudaram de posição. Fazer dupla contagem independente em blocos selecionados.</li><li>Nas entradas, contabilizar continuamente chegadas e saídas nas duas direções, incluindo ocupação inicial. Repetir em dias úteis e ao fim de semana, abrangendo preparação, abertura e fecho. Para permanência, recolher voluntariamente durações anónimas em janelas definidas.</li><li>Guardar por bloco hora, zona, categoria, fonte, cobertura e divergência entre observadores. Reservar dias inteiros para validação independente. Comparar erro absoluto, viés por zona e sensibilidade a períodos sem rádio antes de aprovar novos coeficientes. Conservar a versão anterior e o fundamento da revisão.</li></ol><p><a href="ocultacao.html">Teste de reconstrução com zonas ocultadas</a> · <a href="indicadores.json">Indicadores versionados</a> · <a href="../">Relatórios municipais</a></p></main></html>'''
    trial = read(HERE/'ocultacao_radio.json')
    retained = [trial['runs'][0], trial['runs'][-1]]
    sensitivity = '<h2>O que acontece se um posto perder o sinal?</h2>'
    sensitivity += f"<p>Repetição com {trial['rows']} pacotes originais de dia 14 e falhas simuladas entre {trial['interval']}. A referência é a repetição do motor com os postos disponíveis. Os erros medem sensibilidade à perda de sinal.</p>"
    sensitivity += table(['Postos ocultados','Pacotes retirados','Desvio absoluto médio · Largo','Desvio absoluto médio · zonas ocultadas'], [
        [', '.join(run['ids']), run['removed'],decimal(run['total']['mae'],2), decimal(run['zones']['mae'],2)] for run in retained])
    sensitivity += f"<p>Mesmo com os postos disponíveis, a repetição diferiu da série publicada em {decimal(trial['baseline']['mae'],2)} pessoas em média absoluta. A configuração histórica completa e a contagem física do recinto são referências distintas, ambas necessárias para aferir a precisão absoluta. <a href='ocultacao.html'>Metodologia e resultados por posto</a>.</p>"
    html = html.replace('<h2>Limites da interpretação', sensitivity+'<h2>Limites da interpretação')
    weather = read(HERE/'fontes/ipma-setubal-14.json')
    weather_rows = [(t[11:], decimal(v['temperatura']), decimal(v['precAcumulada']))
                    for t,v in sorted(weather['observationsUTC'].items())]
    weather_html = '<h2>Meteorologia regional</h2><p>Estação IPMA de Setúbal, 14 de dezembro. As horas disponíveis cobrem apenas o fim da tarde. Falta a mesma janela de dia 7 para comparar as duas segundas-feiras. Esta edição mantém os coeficientes de afluência.</p>'
    weather_html += table(['Hora de Lisboa','Temperatura °C','Precipitação registada mm'], weather_rows)
    weather_html += '<p><a href="fontes/ipma-setubal-14.json">Observações e fonte IPMA</a></p>'
    html = html.replace('<h2>Protocolo de visita', weather_html + '<h2>Protocolo de visita')
    html = html.replace('Conferência para a Câmara Municipal de Palmela · horas de Lisboa.', 'Conferência para a Câmara Municipal de Palmela · horas de Lisboa. <a class="online" href="validacao-municipal.pdf">Abrir em PDF</a>')
    html = html.replace('@media print{body', '@page{size:A4;margin:16mm}@media print{.online{display:none}.scroll{overflow:visible}table{font-size:8.5pt}body')
    (HERE/'camara.html').write_text(html)


if __name__=='__main__':
    build()
