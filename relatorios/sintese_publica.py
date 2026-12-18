"""Síntese editorial dos relatórios com os números calculados pela publicação."""
import hashlib
import json
from fractions import Fraction
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

BOT = 'https://br-hidden-heart-bh2sjm8l-palmela.compute.c-10.eu-central-1.aws.neon.tech/palmela/bot'
CARDS = Path(__file__).resolve().parent / 'cartao'


def hora_resumo(time):
    parts = [p.strip() for p in str(time or '').split(', ') if p.strip()]
    if len(parts) < 3:
        return 'às ' + ' e às '.join(parts), False
    inicio = parts[0].split('–')[0]
    fim = parts[-1].split('–')[-1]
    return f'em {len(parts)} intervalos entre {inicio} e {fim}', True

def resumo_diario(day, volume, peak, time, rows=None):
    clocks, varios = hora_resumo(time)
    original = day['date'] < '2026-12-10'
    if original:   # auditoria 16/12: série reconstruída em blocos de 3 h (o pico é o do bloco, igual à página 2)
        bloco = ' e às '.join(p.strip() for p in str(time).split(', '))
        options = [f'O pico foi de {peak} pessoas no bloco {bloco}, numa série reconstruída em blocos de 3 h.',
                   f'No bloco {bloco}, o Largo atingiu o pico de {peak} pessoas (série reconstruída em blocos de 3 h).']
    elif varios:
        options = [
            f'O pico foi de {peak} pessoas {clocks}.',
            f'{clocks[0].upper()+clocks[1:]}, o Largo atingiu o pico de {peak} pessoas.',
        ]
    else:
        options = [
            f'O pico foi de {peak} pessoas {clocks}.',
            f'{clocks[0].upper()+clocks[1:]}, o Largo atingiu o pico de {peak} pessoas.',
        ]
    edges = [0, 4, 8, 10, 12, 15, 17, 19, 21, 24]
    bands = []
    if rows and not original:
        by_minute = {r[0]:r[1] for r in rows}
        for start,end in zip(edges, edges[1:]):
            values = [by_minute.get(f'{m//60:02}:{m%60:02}') for m in range(60*start, 60*end)]
            if all(v is not None for v in values):
                bands.append((Fraction(sum(values),len(values)),start,end))
    if len(bands) >= 2:
        best = max(b[0] for b in bands)
        winners = [b for b in bands if b[0] == best]
        if len(winners) == 1 and best > 0:
            _, start, end = winners[0]
            market = [r[2] + r[3] for r in rows if start <= int(r[0][:2]) < end]
            average = (sum(market) + len(market) - 1) // len(market)
            sustained = (f'Das {start:02}h às {end:02}h, a faixa de maior ocupação média do Largo, '
                         f'as bancas do mercado tiveram em média {average} '
                         + ('pessoa' if average == 1 else 'pessoas') + ' em simultâneo.')
            options = [options[0]+' '+sustained, sustained+' '+options[1]]
    review = day.get('marketReview', {})
    if 'localAcquisitionMinutes' in review:
        count = review['localAcquisitionMinutes']
        options = [f'Das 13h às 19h, os postos das bancas registaram dados em {count} dos 360 minutos. '
                   'A ocupação das bancas nesta janela é reconstruída e inclui equipas.'] * 2
    card = CARDS / (day['date'] + '.json')
    if card.exists():
        previous = json.loads(card.read_text()).get('resumo')
        if previous in options:
            print(day['date'], '· síntese reutilizada')
            return previous
    prompt = ('Escolhe a redação mais clara para o resumo diário do Viva o Natal. '
              'Responde apenas A ou B. A: ' + options[0] + ' B: ' + options[1])
    cid = 'report-' + hashlib.sha256(prompt.encode()).hexdigest()[:20]
    request = Request(BOT, data=json.dumps(dict(q=prompt, cid=cid, historico=[])).encode(),
                      headers={'Content-Type': 'application/json'}, method='POST')
    try:
        with urlopen(request, timeout=4) as response:
            choice = json.loads(response.read(8192)).get('text')
        if isinstance(choice, str) and choice.strip() in ('A', 'B'):
            print(day['date'], '· escolha editorial aceite pelo assistente')
            return options[int(choice.strip() == 'B')]
    except (OSError, ValueError, AttributeError, URLError):
        pass
    print(day['date'], '· síntese local pelos indicadores')
    return options[0]
