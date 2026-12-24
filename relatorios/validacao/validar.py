"""Validate the public canonical minute series; keep occupational estimates separate from visits."""
import argparse
import fcntl
import hashlib
import json
import math
import re
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from evidencia import apply_evidence
from civil import civil_summary, event_summary, equivalents, sum_equivalents

ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / 'fontes'
VERSION = 'palmela-civil-3.1'
TZ = ZoneInfo('Europe/Lisbon')
WINDOWS = (30, 45, 60)
ZONE_NAMES = ['Mercado superior', 'Mercado inferior', 'Presépio', 'Rulotes', 'Árvore de Natal', 'Bosque', 'Coreto']


def read(path):
    return json.loads(path.read_text())


def digest(data):
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()).hexdigest()


def minute(t):
    if not isinstance(t, str) or not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', t):
        raise ValueError(f'Hora inválida: {t}')
    return 60 * int(t[:2]) + int(t[3:])


def clock(m):
    return f'{m // 60:02}:{m % 60:02}'


def recovered_extra(day, data, start_min, end_min):
    """Faixas recuperadas de 05–09/12: só entram quando a série publicada está a zero nesses minutos."""
    archive = read(SOURCES/'faixas-recuperadas.json')
    by_minute = {minute(r[0]): r[1] for r in data}
    extra = 0
    recovered = []
    for band in archive.get(day, []):
        minutes = range(band['start'], band['end'])
        if minutes and all(by_minute.get(t) == 0 for t in minutes):
            overlap = [t for t in minutes if start_min <= t < end_min]
            if overlap:
                extra += len(overlap) * band['mean']
                recovered.append(band)
    return extra, recovered


def scenario(rows, dwell, staff=0):
    """Right-censored census. Physical inference conditional on complete consecutive modelled stocks."""
    stock = [r[1] - staff for r in rows]
    if not stock or min(stock) < 0 or dwell <= 0:
        raise ValueError('População ou permanência incompatível')
    exposure = sum((a+b)/2 for a,b in zip(stock, stock[1:]))
    mandatory = stock[0] + sum(max(b-a,0) for a,b in zip(stock,stock[1:]))
    # At census changes allocate net growth to entry, net decline to exit.
    # Of the slots occupied at both ends, assume exponential replacement hazard 1/dwell.
    # This counts at most one replacement per slot per minute.
    overlap = sum(min(a,b) for a,b in zip(stock,stock[1:]))
    visits = mandatory + overlap * -math.expm1(-1/dwell)
    pooled = stock[-1] + exposure/dwell
    return dict(dwell=dwell,staff=staff,initial=stock[0],end=stock[-1],exposure=exposure,
                minimumPath=mandatory,visits=round(visits,1),arrivals=round(visits-stock[0],1),
                pooled=round(pooled,1),pooledCompatible=pooled>=mandatory-1e-8)


def check_series(j):
    prev=-1
    for r in j['minutos']:
        if len(r)!=9 or not all(type(v) is int and v>=0 for v in r[1:]) or r[1]!=sum(r[2:]):
            raise ValueError(f"{j['dia']}: total ou zonas inválidos em {r}")
        m=minute(r[0])
        if m<=prev: raise ValueError(f"{j['dia']}: duplicado ou sequência desordenada em {r[0]}")
        prev=m
    if not j['minutos'] or j['fuso']!='Europe/Lisbon' or j['ate'][:16]!=j['dia']+'T'+j['minutos'][-1][0]:
        raise ValueError('Corte ou fuso incompatível')


def summarize(rows):
    if not rows:
        return dict(mean=None,peak=None,peakTime=None,peakLabel=None,peakRanges=[],personMinutes=None,initial=None)
    peak=max(row[1] for row in rows)
    ranges=[]
    for hour,value,*_ in rows:
        if value!=peak:
            continue
        if ranges and minute(hour)==minute(ranges[-1]['to'])+1:
            ranges[-1]['to']=hour
        else:
            ranges.append({'from':hour,'to':hour})
    label=', '.join(r['from'] if r['from']==r['to'] else r['from']+'–'+r['to'] for r in ranges)
    exposure=sum(row[1] for row in rows)
    return dict(mean=round(exposure/len(rows),2),peak=peak,peakTime=ranges[0]['from'],peakLabel=label,
                peakRanges=ranges,personMinutes=exposure,initial=rows[0][1])


def stability(rows):
    violations = []
    compared = gaps = missing = 0
    for previous, current in zip(rows, rows[1:]):
        step = minute(current[0])-minute(previous[0])
        if step != 1:
            gaps += 1
            missing += step-1
            continue
        compared += 1
        limit = max(1, previous[1]//5)
        change = current[1]-previous[1]
        if abs(change)>limit:
            violations.append(dict(time=current[0], previous=previous[1], current=current[1],
                                   change=change, allowed=limit))
    return dict(compared=compared,gaps=gaps,missingBetweenSamples=missing,count=len(violations),
                violations=violations)


def build_day(day,asof,legacy,receptions):
    ds=day.isoformat()
    possibilities=[p for p in (SOURCES/(ds+'.json'), ROOT.parent/'dados'/('serie_'+ds+'.json')) if p.is_file()]
    if not possibilities:raise ValueError('Falta série canónica de '+ds)
    path=max(possibilities,key=lambda p: (read(p)['ate'],p.parent.name=='dados'))
    j=read(path);check_series(j)
    if j['dia']!=ds:raise ValueError('Dia incompatível')
    data=j['minutos']; diff=(asof-day).days
    start,stop=map(minute,read(SOURCES/'horarios.json')[ds])
    rows=[r for r in data if start<=minute(r[0])<stop]
    cutoff=data[-1][0]; expected=max(0,min(stop,minute(cutoff)+1 if diff==0 else stop)-start)
    occ=summarize(rows)
    if not rows or rows[0][0]!=clock(start):occ['initial']=None
    stage=('D+0 · preliminar' if diff==0 else 'D+1 · primeira revisão' if diff==1 else
           'D+2 · revisão de cobertura' if diff==2 else f'D+{diff} · revisão aberta')
    confidence='Ocupação modelada; erro absoluto por validar no terreno.'
    if ds<'2026-12-10':confidence='Instalação progressiva até 9/12 inclusive. A reconstrução histórica depende da cobertura de cada posto.'
    zones=[dict(id=f'Z{i+1:02}',name=name,mean=round(sum(r[i+2] for r in rows)/len(rows),2) if rows else None) for i,name in enumerate(ZONE_NAMES)]
    periods=[]
    for h in range(start//60,stop//60):
        subset=[r for r in rows if r[0][:2]==f'{h:02}']
        if subset:periods.append(dict(**{'from':clock(h*60),'to':clock(min((h+1)*60,minute(subset[-1][0])+1))},**summarize(subset),minutes=len(subset)))
    if sum(p['minutes'] for p in periods)!=len(rows):raise ValueError('Períodos incompletos')
    scenarios=[scenario(rows,x) for x in WINDOWS] if expected and len(rows)==expected else []
    if any(s['visits']+0.05<occ['peak'] for s in scenarios):raise ValueError('Falha balanço de fluxos')
    l=legacy.get(ds,{})
    evidence=['Série pública por minuto e repartição por sete postos.',
              'Consulta municipal de 15/12: inclui atividades profissionais; escala e permanências individuais por medir.']
    if j.get('ajusteManual'):
        confidence=j['incidente']
    if j.get('estimativa'):
        confidence='Estimativa parcial de elevada incerteza das 14h43 às 23h59.'
        evidence.append(j['estimativa']['metodo'])
    if j.get('incidente'): evidence.append(j['incidente'])
    radio=dict(receptions[ds]) if ds in receptions else None
    mask_hex=radio.pop('measuredStationMaskHex',None) if radio else None
    result=dict(date=ds,stage=stage,confidence=confidence,source=str(path.relative_to(ROOT.parent.parent)),
                cutoff=cutoff,opening=[clock(start),clock(stop)],sourceSha256=digest(j),
                coverage=dict(minutes=len(rows),expected=expected,stationUptime=None,radio=radio),occupancy=occ,
                workers=dict(value=None,range=None),visitors=dict(simultaneous=None,visits=None,unique=None,dwellMinutes=None),
                zones=zones,periods=periods,scenarios=scenarios,legacy=dict(visits=l.get('visitas_central'),min=l.get('min'),max=l.get('max'),peak=l.get('pico'),peakTime=l.get('hora_pico'),cutoff=l.get('ate')),
                revision=VERSION,evidence=evidence)
    if 'media_abertura_impressa' in l:
        result['legacy'].update(mean=l['media_abertura_impressa'], meanSource=l['fonte_media'])
    if mask_hex is not None:
        masks=bytes.fromhex(mask_hex)
        if len(masks)>1440 or any(v>=128 for v in masks):
            raise ValueError('Máscara de medição inválida')
        counts=[sum(bool(v) for v in masks[i:i+60]) for i in range(0,len(masks),60)]
        if counts!=radio['minutesMeasuredByCivilHour']:
            raise ValueError('Cobertura por minuto e hora diverge')
        end=min(stop,minute(cutoff)+1,len(masks))
        if end>start:
            sample=masks[start:end]
            stations={f'PAL26-0{i+1}':sum(bool(v & (1<<i)) for v in sample) for i in range(7)}
            peak_minute=minute(occ['peakTime']) if occ['peakTime'] else None
            peak_stations=None
            if peak_minute is not None and start<=peak_minute<end:
                peak_stations=[station for i,station in enumerate(stations) if masks[peak_minute] & (1<<i)]
            result['coverage']['radioWindow']={'from':clock(start),'to':clock(end),'expected':len(sample),
                    'minutesWithPackets':sum(bool(v) for v in sample),'minutesByStation':stations,
                    'peakTime':occ['peakTime'],'peakStations':peak_stations}
    result['stability']={'wholeDay':stability(data),'opening':stability(rows)}
    if ds<='2026-12-09':
        result['evidence'].append('A reconstrução histórica pode formar patamares e saltos quando o motor atualiza blocos ou recompõe zonas com sinal intermitente. Uma variação estimada pode refletir o modelo; a causa física de cada salto exige observação independente.')
    field = SOURCES/'campo'/(ds+'.json')
    if field.exists():
        apply_evidence(result, rows, read(field), diff, minute)
    census = SOURCES/'campo'/('civil-'+ds+'.json')
    field_data = read(census) if census.exists() else None
    if field_data and field_data.get('date') != ds:
        raise ValueError('Censo civil de outra data')
    result['civil'] = civil_summary(data,mask_hex,summarize,minute,field_data)
    extra, recovered = recovered_extra(ds, data, 0, minute(cutoff)+1)
    if extra:
        occ_c = result['civil']['occupancy']
        occ_c['personMinutes'] = (occ_c['personMinutes'] or 0) + extra
        occ_c['mean'] = round(occ_c['personMinutes']/len(data), 2)
        result['civil']['recovered'] = recovered
    result['civil']['stayEquivalents']=equivalents((result['civil']['occupancy']['personMinutes'] or 0), len(data))
    civil=result['civil']
    audited=civil['radioAuditedMinutes']
    civil['coverageAssessment']={
        'source':'fontes/cobertura_recepcao.json' if audited is not None else None,
        'auditedThrough':clock(audited-1) if audited else None,
        'minutesWithoutReceptionInAudit':audited-civil['radioObservedMinutes'] if audited is not None else None,
        'minutesBeyondAudit':civil['expected']-(audited or 0),
        'meaning':'Aquisição de pelo menos um posto por minuto. A cobertura posterior ao corte da consulta SQL é desconhecida.'}
    result['installationPhase']='Instalação progressiva' if ds<'2026-12-10' else 'Instalação concluída segundo a Planta; cobertura conforme receção'
    if ds in ('2026-12-07','2026-12-14'):
        market = [r[2] + r[3] for r in rows]
        result['marketReview'] = {
            'zones': ['Z01','Z02'], 'period': result['opening'],
            'personMinutes': sum(market), 'modeledMean': round(sum(market)/len(market),2) if market else None,
            'municipalObservation': 'Menor afluência percecionada no mercado em 14/12 do que em 7/12.',
            'source': 'Comunicação municipal recebida em 2026-12-15T16:57:09Z.',
            'classification': 'Comparação ordinal localizada. Sem contagem presencial simultânea.',
            'confidence': 'Ordenação das duas segundas-feiras por validar no terreno.'}
        # Só minutos com aquisição local podem avaliar o ajuste dos postos do mercado.
        window = result['coverage'].get('radioWindow')
        if window:
            local_rows = [r for r in rows if masks[minute(r[0])] & 3]
            review = result['marketReview']
            review['localAcquisitionMinutes'] = len(local_rows)
            review['minutesWithoutLocalAcquisition'] = len(rows) - len(local_rows)
            review['usableForAbsoluteCalibration'] = False
            review['calibrationReason'] = 'Faltam contagens de pessoas independentes e simultâneas nas bancas.'
            review['localStations'] = {key: window['minutesByStation'][key] for key in ('PAL26-01','PAL26-02')}
        result['evidence'].append('Observação de Ana Filipa Rodrigues confirmada na comunicação municipal de 15/12: mercado pouco movimentado em 14/12, 13h00–19h00; perceção de maior afluência em 7/12. Comparação qualitativa localizada, sem contagem simultânea. Nenhum ganho foi ajustado por esta observação.')
    extra_open, recovered_open = recovered_extra(ds, data, start, stop)
    if extra_open and rows:
        result['occupancy']['personMinutes'] = (result['occupancy']['personMinutes'] or 0) + extra_open
        result['occupancy']['mean'] = round(result['occupancy']['personMinutes']/len(rows), 2)
        result['recoveredOpening'] = recovered_open
    result['openingStayEquivalents']=equivalents(sum(r[1] for r in rows)+extra_open, len(rows))
    oldcut=result['legacy']['cutoff']
    # Preserve missing cutoffs for the reconstructed reports of 5–9 December.
    if oldcut:
        archived_rows=[r for r in rows if r[0]<=oldcut]
        result['openingAtArchivedCutoff']=equivalents(sum(r[1] for r in archived_rows),len(archived_rows))
    for population in (result['occupancy'],result['civil']['occupancy']):
        if population['mean'] is not None and population['mean'] > population['peak']:
            raise ValueError('Média superior ao pico')
    return result


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--as-of',type=date.fromisoformat,default=datetime.now(TZ).date());asof=parser.parse_args().as_of
    start=date(2026,12,5);end=min(asof,date(2026,12,23));asof=end
    legacy=read(SOURCES/'legacy.json')
    radio_file=SOURCES/'cobertura_recepcao.json'
    receptions=read(radio_file)['days'] if radio_file.exists() else {}
    days=[build_day(start+timedelta(days=i),asof,legacy,receptions) for i in range((end-start).days+1)]
    case=read(SOURCES/'caso-90.json')
    if (len(case),sum(r[1] for r in case),case[0][:2],max(case,key=lambda r:r[1])[:2],case[-1][:2])!=(67,4651,['13:00',69],['13:04',143],['14:06',71]):raise ValueError('Caso 90/143 não reproduzido')
    archived=read(SOURCES/'caso-1964.json')
    exposure=sum(r[1] for r in archived)
    if (len(archived), archived[0], archived[-1], exposure, [round(exposure/d/1.15) for d in (60,45,30)]) != (540,['10:00',58],['18:59',133],101648,[1473,1964,2946]):
        raise ValueError('Caso 1964 não reproduzido')
    r=scenario(case,45)
    audit=['# Validação da afluência · Viva o Natal',f'Revisão de {asof.isoformat()} · {VERSION}.',
           '## Dia civil e total desde a abertura do evento',
           'O período principal começa às 00h00 de Lisboa e termina no último minuto publicado do dia. A abertura oficial é um filtro. A ocupação média usa os minutos modelados disponíveis. A cobertura de rádio e o corte da sua auditoria são apresentados separadamente. A estimativa de visitas exige distinguir os visitantes e documentar o fluxo; entradas contam no dia de chegada, incluindo regressos. Pessoas que permanecem à meia-noite contam como ocupação inicial no dia seguinte. A soma de entradas só é publicada quando todos os dias têm evidência comparável. O total de pessoas distintas requer deduplicação adicional.',
           '## Origem das 1964 visitas de 13 de dezembro',
           'O arquivo 2e282c1 contém 540 minutos de abertura, das 10h00 às 18h59, com 58 pessoas no início e 133 no fim. A exposição foi de 101 648 pessoas·minuto. Dividir por 45 minutos e por 1,15 produziu 1 964,21, arredondado para 1 964. As hipóteses de 60 e 30 minutos davam 1 473 e 2 946. A ocupação incluía todas as funções. Este equivalente de permanências foi apresentado como visitas. O resultado não identifica entradas nem visitantes únicos.',
           '## Caso municipal de 14 de dezembro',
           'Arquivo Git c3f2681. Entre as 13:00 e as 14:06 (67 linhas), a série estimava 69 pessoas no início, 143 às 13:04 e 71 no fim. A soma de 4 651 pessoas-minuto dividida por 45 minutos e por 1,15 produziu 89,87, publicado como 90. Os cenários de 60 e 30 minutos davam 67 e 135. Estes totais incluíam dispositivos de visitantes, comerciantes e equipas, com atribuição espacial modelada. O modelo não identificava pessoas nem discriminava funções; os sete postos somavam 143 no pico (6+5+32+63+19+5+13).',
           'O gerador usava exposição durante a abertura, um pico pesquisado em todo o dia civil, permanências pressupostas e um fator de reentrada. Neste caso o pico ocorreu dentro da janela. A divisão converteu exposição parcial em equivalentes de permanência completa e misturou visitas com reentradas. O relatório não adicionou a população nas fronteiras. Corrige-se a definição dos indicadores, preservando a série original.',
           '[Geometria, implantação, zonas de permanência e sobreposição nominal](espaco.html).',
           '## Cenários e limites',
           'Ocupação, pico e média referem-se a todas as funções em horário de abertura. A soma dos valores minuto a minuto exprime exposição em intervalos de um minuto. O cálculo de fluxos entre instantes usa integração trapezoidal entre o primeiro e o último carimbo. Uma falha de medição não é zero; a existência de linhas modeladas não mede a cobertura física.',
           'Se S(t) for a escala de trabalhadores e N(t) a ocupação total, a ocupação de visitantes será V=N−S. Para estimar visitas contam-se os visitantes presentes no início e as entradas posteriores. No balanço agregado com permanência exponencial média d, o número esperado de saídas é a integral de V/d; visitas = V(final) + saídas. Este balanço pode ser incompatível com as oscilações minuto a minuto da série.',
           'Para a análise de sensibilidade, o modelo alternativo atribui o crescimento líquido a entradas e o decréscimo líquido a saídas. Em cada par de minutos, min(Va,Vb) lugares podem mudar de ocupante com probabilidade 1−exp(−1/d). Visitas de cenário = V(inicial) + soma dos aumentos positivos + soma dos lugares sobrepostos × probabilidade. A distribuição exponencial e a hipótese de até uma substituição por minuto são hipóteses, testadas com médias 30, 45 e 60. A trajetória suavizada pode transformar ruído em entradas e ocultar fluxos simultâneos. Os resultados incluem todos os papéis no cenário S=0. Não são contagens reais nem limites estatísticos para o festival.',
           f"No recorte histórico, o balanço agregado a 45 minutos dá {r['pooled']}, contra um mínimo algébrico de {r['minimumPath']} na trajetória modelada incluindo os presentes às 13:00. O cenário de substituição a 45 minutos dá {r['visits']} presenças/visitas de todas as funções. Só uma amostra de entradas, permanências e turnos pode selecionar entre os modelos.",
           'Uma escala municipal por zona e minuto permitiria subtrair equipas uma vez por pessoa. Bancas, receções de rádio e zonas de cobertura não equivalem a trabalhadores, pessoas ou entradas. A incerteza de calibração e a sobreposição de aparelhos não têm distribuição validada por contagem independente. O intervalo dos cenários é apenas sensibilidade ao pressuposto de permanência. Visitantes únicos exigem referência independente sobre reentradas.',
           '## Auditoria diária','| Dia | Corte | Minutos de abertura disponíveis / previstos até ao corte | Pico canónico no dia civil | Pico arquivado | Visitas legadas | Cenário global 45 min |','|---|---|---:|---:|---:|---:|---:|']
    for d in days:
        sc=d['scenarios']; peak_pub=d['civil']['occupancy']; peak_txt=f"{peak_pub['peak']}" + (f" · {peak_pub.get('peakLabel') or peak_pub.get('peakTime')}" if peak_pub.get('peakTime') else '')
        audit.append(f"| {d['date']} | {d['cutoff']} | {d['coverage']['minutes']} / {d['coverage']['expected']} | {peak_txt} | {d['legacy']['peak']} | {d['legacy']['visits']} | {sc[1]['visits'] if sc else 'Sem janela comparável'} |")
    audit+=['','## Estabilidade da série por minuto',
            'Uma transição viola o limite quando a diferença absoluta supera o maior valor entre uma pessoa e 20% da ocupação do minuto anterior, arredondados por defeito. Com zero pessoas admite-se um passo de uma pessoa. A auditoria compara apenas amostras consecutivas do mesmo dia; reporta separadamente as lacunas entre amostras e a janela de abertura.',
            '| Dia | Saltos / pares civis | Saltos / pares na abertura | Minutos em lacunas interiores da série |',
            '|---|---:|---:|---:|']
    for d in days:
        full=d['stability']['wholeDay']; op=d['stability']['opening']
        audit.append(f"| {d['date']} | {full['count']} / {full['compared']} | {op['count']} / {op['compared']} | {full['missingBetweenSamples']} |")
    audit+=['','Entre 5 e 9 de dezembro, os patamares da reconstrução e as lacunas de receção limitam a interpretação de cada variação como movimento de pessoas. Uma linha preenchida pelo modelo pode coexistir com um minuto sem receção de rádio. Os horários, valores consecutivos e limites de cada salto ficam em indicadores.json. Os testes preservam a série de origem.','','### Motivo das diferenças por dia','']
    for d in days:
        ds=d['date']; old=d['legacy']; oc=d['civil']['occupancy']
        if ds<'2026-12-10':reason='O arquivo agregava faixas e reconstruções do primeiro período; a API atual recalcula a série com outro modelo. Não existe contagem independente que arbitre a diferença. As faixas recuperadas de 05 a 09/12 entram no total do dia civil.'
        elif old['cutoff'] and old['cutoff']<'23:59' and old['cutoff']!=d['cutoff']:reason=f"Cartão arquivado até {old['cutoff']}; extração atual até {d['cutoff']}. O pico publicado é o da série do dia civil."
        elif old['peak']!=oc['peak']:reason='O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.'
        else:reason='Pico reproduzido no dia civil; o total legado de visitas permanece apenas como referência histórica.'
        window=d['coverage'].get('radioWindow')
        if window:
            reason+=f" Das {window['from']} às {window['to']}, houve receção de pelo menos um posto em {window['minutesWithPackets']}/{window['expected']} minutos."
        audit.append(f"- **{ds}** — {reason}")
    audit+=['','Os arquivos anteriores a 10/12 usavam reconstruções históricas dos relatórios. Os restantes arquivos podem ter cortes parciais ou picos fora da abertura. A comparação diária não interpreta essas diferenças como novas pessoas. Os arquivos originais permanecem no histórico Git (cartões de referência 2e282c1).',
            'D+0 preliminar; D+1 primeira revisão; D+2 cobertura e consistência; D+3 a D+5 elegível para consolidação após validação independente e cobertura demonstrada. Sem esses elementos o indicador permanece aberto, mesmo depois de D+5. Cada revisão recebe versão, corte, fonte e assinatura do conteúdo; revisões posteriores podem incorporar novas provas.',
            'Receções às 13:04 de 14/12: na base Planta, duas do PAL26-03 e três do PAL26-04; o arquivo all-sensors contém adicionalmente 38 do PAL26-06. Os outros postos podem contribuir por histórico ou reconstrução. Compare o detalhe de ts/receção em [cobertura SQL](fontes/cobertura_recepcao.json).',
            'Testes executados: ordenação e unicidade, horário de Lisboa e carimbo de corte, valores inteiros não negativos, soma das zonas em cada minuto, cobertura da janela de abertura, reconciliação horária, coerência dos fluxos condicionais e reprodução exata do caso histórico.']
    for d in days:
        radio=d['coverage']['radio']
        if radio: d['evidence'].append('SELECT de receções: consultar fontes/cobertura_recepcao.json; períodos podem diferir do horário de abertura.')
        d['indicators']={
            'occupancy':{'kind':'estimativa do modelo', 'confidence':d['confidence'],'uncertainty':'Erro por aferir com contagem independente.'},
            'workers':{'kind':'não identificado','confidence':'Sem escala municipal por turno e zona.'},
            'visitors':{'kind':'não identificado','confidence':'O sinal rádio não classifica visitantes e equipas.'},
            'unique':{'kind':'não identificado','confidence':'Sem referência independente para reentradas.'},
            'dwell':{'kind':'pressuposto de cenário','confidence':'Sem amostra longitudinal de permanências.'},
            'scenarios':{'kind':'análise de sensibilidade, todas as funções','confidence':'Hipóteses de permanência e renovação não aferidas.'}}
        if d['workers']['value'] is not None:
            d['indicators']['workers']={'kind':'efetivo médio observado','confidence':'Ver âmbito, método e responsável na evidência de campo.'}
        if d['visitors']['simultaneous'] is not None:
            d['indicators']['visitors']={'kind':'ocupação após dedução do efetivo observado','confidence':'O pico herda a incerteza da ocupação modelada.'}
        if d['visitors']['dwellMinutes'] is not None:
            d['indicators']['dwell']={'kind':'média amostral','confidence':'Distribuição de visitas completas na evidência de campo.'}
    results=dict(method=VERSION,reviewDate=str(asof),days=days,event=event_summary(days))
    results['indicatorDefinitions']={
        'primaryPeriod':'days[].civil: dia civil de Lisboa até ao corte da edição.',
        'openingFilter':'days[].occupancy e days[].zones: abertura oficial até ao corte.',
        'exposure':'Soma da ocupação por minuto disponível, em pessoas·minuto.',
        'stayEquivalents':'Exposição / 45 / 1,15, por excesso, incluindo as faixas recuperadas de 05 a 09/12. Unidade de permanência de referência.',
        'visits':'Entradas comprovadas no período; null quando a fonte independente é insuficiente.',
        'unique':'Pessoas distintas após deduplicação independente; null quando não apuradas.',
        'minuteSeries':'../dados/serie_AAAA-MM-DD.json: total do Largo e Z01 a Z07.',
        'municipalValidation':'camara.html'}
    event=results['event']
    event['civilStayEquivalents']=sum_equivalents(d['civil']['stayEquivalents'] for d in days)
    event['somaDias']=sum(d['civil']['stayEquivalents']['central'] or 0 for d in days)
    event['openingStayEquivalents']=sum_equivalents(d['openingStayEquivalents'] for d in days)
    archived=[d for d in days if d['legacy']['visits'] is not None]
    historical={k:sum(d['legacy'][k] for d in archived) if archived and all(d['legacy'][k] is not None for d in archived) else None for k in ('visits','min','max')}
    event['archivedTotals']={**historical,'days':len(archived),'cutoffs':{d['date']:d['legacy']['cutoff'] for d in archived}}
    matched=[d for d in archived if 'openingAtArchivedCutoff' in d and d['openingAtArchivedCutoff']['minutes']]
    event['matchedOpening']={'dates':[d['date'] for d in matched], 'archived':sum(d['legacy']['visits'] for d in matched), 'equivalents':sum_equivalents(d['openingAtArchivedCutoff'] for d in matched)}
    audit += ['', '## Equivalentes de permanência e valores publicados',
              'Os equivalentes convertem exposição modelada de todas as pessoas em permanências de 45 minutos e aplicam o fator histórico de 1,15. As hipóteses de 60 e 30 minutos definem o intervalo de sensibilidade. Os totais correntes são calculados a partir da exposição agregada antes do arredondamento. Uma janela sem minutos não produz estimativa. O arquivo soma os inteiros que constavam de cada relatório original, com as respetivas definições e cortes.',
              '| Dia | Arquivo (intervalo) | Corte do arquivo | Equivalentes dia civil (intervalo) | Equivalentes abertura (intervalo) |','|---|---|---|---|---|']
    def format_range(item, key='central'):
        return 'Sem valor' if item.get(key) is None else f"{item[key]} ({item['min']}–{item['max']})"
    for d in days:
        a=d['legacy']
        audit.append(f"| {d['date']} | {format_range(a,'visits')} | {a['cutoff'] or 'Hora sem registo'} | {format_range(d['civil']['stayEquivalents'])} | {format_range(d['openingStayEquivalents'])} |")
    audit.append(f"| Total dos períodos disponíveis | {format_range(historical,'visits')} | Cortes individuais | {format_range(event['civilStayEquivalents'])} | {format_range(event['openingStayEquivalents'])} |")
    soma_dias=event['somaDias']; volume=event['civilStayEquivalents']['central']
    if soma_dias!=volume:
        def number(n):
            return f'{n:,}'.replace(',', ' ')
        audit.append("Cada dia é arredondado por excesso separadamente: a soma dos dias dá "+number(soma_dias)+". O total de "+number(volume)+" é calculado a partir da soma de todos os minutos de todos os dias e só depois arredondado por excesso, uma única vez.")
    for d in days:d['revision'] += '-'+digest(d)[:12]
    (ROOT/'validacao.md').write_text('\n\n'.join(audit[:audit.index('## Auditoria diária')])+ '\n\n'+'\n'.join(audit[audit.index('## Auditoria diária'):])+'\n')
    history=ROOT/'revisoes.jsonl'
    latest={}
    for line in history.read_text().splitlines() if history.exists() else []:
        entry=json.loads(line)
        latest[entry['date']]=entry
    stamp=datetime.now(ZoneInfo('UTC')).isoformat(timespec='seconds').replace('+00:00','Z')
    with history.open('a') as f:
        for d in days:
            old=latest.get(d['date'])
            if old and old['revision']==d['revision']:
                d['revisionInfo']=old['revisionInfo']
                continue
            def values(row):
                civil=row.get('civil',{})
                return {'cutoff':row.get('cutoff'),'mean':civil.get('occupancy',{}).get('mean'),
                        'peak':civil.get('occupancy',{}).get('peak'),'exposure':civil.get('stayEquivalents',{}).get('personMinutes'),
                        'equivalents':civil.get('stayEquivalents',{}).get('central'),'visits':civil.get('visits'),
                        'auditedMinutes':civil.get('radioAuditedMinutes'),'minutesWithReception':civil.get('radioObservedMinutes')}
            reasons=[]
            if not old: reasons.append('Primeira edição.')
            else:
                if old.get('sourceSha256')!=d['sourceSha256']: reasons.append('Atualização da série por minuto.')
                if old['stage']!=d['stage']: reasons.append('Revisão do estado de calibração.')
                if not old['revision'].startswith(VERSION+'-'): reasons.append('Revisão metodológica: dia civil como período principal.')
                if old.get('evidence')!=d['evidence']: reasons.append('Revisão das referências de evidência.')
                if old.get('coverage')!=d['coverage']: reasons.append('Revisão da cobertura auditada.')
            d['revisionInfo']={'previousRevision':old['revision'] if old else None,'updatedAt':stamp,
                'reason':' '.join(reasons) or 'Revisão dos indicadores, metadados ou acumulação do evento.',
                'previousValues':values(old) if old else None,'currentValues':values(d)}
            f.write(json.dumps({'updated':stamp,**d},ensure_ascii=False,separators=(',',':'))+'\n')
    (ROOT/'indicadores.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
    print(f'{len(days)} dias validados; caso 90/143 reproduzido.')


if __name__=='__main__':
    with Path(__file__).open() as guard:
        fcntl.flock(guard,fcntl.LOCK_EX)
        main()
