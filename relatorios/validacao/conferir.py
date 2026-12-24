"""Publicar os operandos usados no PDF, com ligações às duas camadas de dados."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPORTS = HERE.parent
def number(n):
    return f'{n:,}'.replace(',', ' ')

def main():
    report = json.loads((HERE / 'indicadores.json').read_text())
    sections = []
    for day in report['days']:
        date = day['date']
        start, stop = day['opening']
        path = day['source'].removeprefix('relatorios/')
        civil=day['civil']
        civil_note=(f"Dia civil das 00h00 às {day['cutoff']}: {number(civil['stayEquivalents']['personMinutes'])} pessoas·minuto, "
                    f"{number(civil['stayEquivalents']['central'])} equivalentes de permanência e "
                    f"pico de {number(civil['occupancy']['peak'])} pessoas · {civil['occupancy'].get('peakLabel') or civil['occupancy']['peakTime']}.")
        rows = json.loads((REPORTS / path).read_text())['minutos']
        window = [row for row in rows if start <= row[0] < stop]
        if window:
            total = day['openingStayEquivalents']['personMinutes']
            count = len(window)
            peak_civil = civil['occupancy']
            peak_value = peak_civil['peak']
            peak_when = peak_civil.get('peakLabel') or peak_civil.get('peakTime')
            mean = (total+count-1)//count
            calculation = (f'{number(total)} pessoas·minuto ÷ {number(count)} minutos = '
                           f'{total/count:.3f}'.replace('.', ',') +
                           f' pessoas em média. Apresentação por excesso: <strong>{mean}</strong>. '
                           f'Pico de {peak_value} pessoas · {peak_when}.')
        else:
            calculation = 'A edição termina antes do primeiro minuto modelado da abertura.'
        measured = day['coverage'].get('radioWindow')
        coverage = (f"Entre {measured['from']} e {measured['to']}, pelo menos um posto mediu em "
                    f"{measured['minutesWithPackets']} de {measured['expected']} minutos."
                    if measured else 'A auditoria direta de receção tem um corte próprio.')
        archive = f'arquivo/diarios/relatorio_{date}.pdf'
        link = f' · <a href="../{archive}">Diário original</a>' if (REPORTS/archive).exists() else ''
        original = day.get('legacy', {})
        original_note = ''
        if original.get('mean') is not None:
            original_note = (f"<p><strong>Edição original.</strong> {number(original['visits'])} visitas estimadas, "
                             f"média de {original['mean']} pessoas e pico de {original['peak']} às {original['peakTime']}. "
                             "A edição original e a reconstrução abaixo usam métodos diferentes.</p>")
        sections.append(f'<section id="dia-{date[-2:]}"><h2>{date[-2:]} de dezembro</h2>'
                        f'<p><strong>{civil_note}</strong></p><p>Abertura {start}–{stop}. Série publicada até {day["cutoff"]}.</p>'
                        f'{original_note}<p><strong>Série do Supabase.</strong> {calculation}</p><p>{coverage}</p>'
                        f'<p><a href="../{path}">Minutos desta edição</a> · '
                        f'<a href="https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/serie?dia={date}">'
                        f'Série atual do Supabase</a>{link}</p></section>')
    page = """<!doctype html><html lang="pt-PT"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Conferir os números · Viva o Natal</title>
<link rel="stylesheet" href="../web/municipal.css"><style>body{background:var(--paper,#fbfaf6);color:#293d32;max-width:48rem;margin:2rem auto;padding:0 1rem;font:1rem/1.55 Inter,system-ui}h1,h2{font-family:Newsreader,Georgia,serif}section{border-top:1px solid #d5dad3}a{color:#295c41}pre{overflow:auto;padding:1rem;background:#efefe8}</style><main><a href="../">Relatórios</a><h1>Conferir os números</h1><p><a href="camara.html">Validação municipal e protocolo de campo</a> · <a href="indicadores.json">Indicadores canónicos</a></p>
<p>O PDF usa a série de ocupação estimada por minuto que o serviço Palmela publica no Supabase. Cada linha contém a hora, o total do recinto e a sua repartição por sete zonas. A média do filtro de abertura usa os minutos decorridos nesse horário, em hora de Lisboa. Um período publicado pode conter minutos reconstruídos.</p>
<p>Os pacotes de rádio são a fonte de campo. As duas bases podem guardar o mesmo pacote. O número de pessoas resulta do modelo de ocupação e as entradas de visitantes exigem informação adicional. O arquivo mantém os valores e métodos que estavam disponíveis em cada edição.</p>
<p>Em 5 de dezembro, a reconstrução atual mostra quatro patamares durante a abertura. Entre as 10h00 e as 12h00, a série atribui zero pessoas a 120 minutos. Em 79 desses minutos, a base primária conserva pacotes de rádio. O zero reconstruído exige interpretação e, por si só, não demonstra que o Largo estava vazio.</p>
<details><summary>Conferir a cobertura no editor SQL do projeto Planta Smart Homes</summary>
<p>Para 5 de dezembro, esta consulta conta minutos de aquisição distintos com pelo menos um pacote no horário de abertura. O resultado auditado foi 387. O campo ts é a hora de aquisição.</p>
<pre>SELECT count(DISTINCT date_trunc('minute', ts)) AS minutos_com_medicao
FROM public.festival_sensor_readings
WHERE ts &gt;= '2026-12-05 10:00:00+00'
  AND ts &lt; '2026-12-05 19:00:00+00';</pre>
<p><a href="fontes/cobertura_recepcao.json">Auditoria de cobertura por posto</a></p></details>"""
    (HERE/'conferir.html').write_text(page+''.join(sections)+'</main></html>')

if __name__ == '__main__':
    main()
