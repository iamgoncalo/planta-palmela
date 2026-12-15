"""Consume reviewed aggregate field observations. Never include personal identifiers."""
import math
from datetime import datetime


def checked_number(value, name):
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
        raise ValueError(f'Valor inválido em {name}')
    return value


def apply_evidence(day, rows, record, lag, minute):
    if not record:
        return
    if record.get('date') != day['date']:
        raise ValueError('Data de evidência incompatível')
    observations = {}
    for key in ('staff', 'dwell', 'validation'):
        item = record.get(key)
        if item is None:
            continue
        if not all(isinstance(item.get(k), str) and item[k].strip()
                   for k in ('source', 'method', 'reviewedAt', 'reviewerRole')):
            raise ValueError('Falta proveniência na evidência '+key)
        if datetime.fromisoformat(item['reviewedAt']).tzinfo is None:
            raise ValueError('Revisão sem fuso')
        if item.get('scope') != 'opening-all-zones' or item.get('reviewed') is not True:
            raise ValueError('Evidência sem âmbito ou revisão expressa')
        observations[key] = item
        day['evidence'].append(f"{key} · {item['source']} · {item['method']} · {item['reviewerRole']} · {item['reviewedAt']}")
    if not observations:
        return
    day['fieldEvidence'] = observations
    staff, dwell = observations.get('staff'), observations.get('dwell')
    complete = bool(rows) and len(rows) == day['coverage']['expected']
    estimates = []
    if staff:
        # Whole-site simultaneous counts, rather than sums of zone rosters.
        start, stop = map(minute, day['opening'])
        schedule = {}
        for span in staff['intervals']:
            a, b = map(minute, (span['from'], span['to']))
            n = span['present']
            if not start <= a < b <= stop or type(n) is not int or n < 0:
                raise ValueError('Intervalo de pessoal inválido')
            for m in range(a, b):
                if m in schedule:
                    raise ValueError('Intervalos de pessoal sobrepostos')
                schedule[m] = n
        if complete and all(minute(r[0]) in schedule for r in rows):
            counts = [schedule[minute(r[0])] for r in rows]
            estimates = [r[1]-n for r,n in zip(rows,counts)]
            day['workers'].update(value=round(sum(counts)/len(counts),2), range=[min(counts),max(counts)], definition='efetivo médio e extremos observados')
            if min(estimates) < 0:
                day['evidence'].append('Efetivo de campo excede a ocupação modelada. Rever calibração antes de estimar visitantes.')
                estimates = []
            else:
                day['visitors']['simultaneous'] = max(estimates)
                day['visitors']['simultaneousDefinition'] = 'pico de visitantes na abertura'
    if dwell:
        sample = dwell['completedDurationHistogram']
        if not sample or dwell.get('representativeCompletedVisits') is not True:
            raise ValueError('Permanências sem desenho amostral representativo de visitas completas')
        weighted = 0
        count = 0
        for duration, frequency in sample:
            if checked_number(duration,'minutos') <= 0 or type(frequency) is not int or frequency < 1:
                raise ValueError('Histograma de permanências inválido')
            weighted += duration*frequency
            count += frequency
        mean = weighted/count
        day['visitors'].update(dwellMinutes=round(mean,2), dwellSampleSize=count)
        if estimates:
            exposure = sum((a+b)/2 for a,b in zip(estimates,estimates[1:]))
            candidate = estimates[-1]+exposure/mean
            minimum = estimates[0]+sum(max(b-a,0) for a,b in zip(estimates,estimates[1:]))
            day['visitors'].update(personMinutes=exposure, pooledCandidate=round(candidate,2), minimumModelPath=minimum)
            # Pooled outflow needs a substantiated stationary renewal model. Report
            # incompatibility instead of forcing the estimate up to the path bound.
            if dwell.get('stationaryOutflowSupported') is True and candidate >= minimum:
                day['visitors']['visits'] = round(candidate)
    review = observations.get('validation')
    if review:
        lo, hi = review['visitorVisitsRange']
        if checked_number(lo,'limite inferior') > checked_number(hi,'limite superior'):
            raise ValueError('Intervalo independente invertido')
        visits = day['visitors'].get('visits')
        if (lag >= 3 and complete and len(rows)==minute(day['opening'][1])-minute(day['opening'][0])
                and review.get('independentCoverageVerified') is True and review.get('independentEntryCensusIncludingOpening') is True
                and visits is not None and lo <= day['visitors']['pooledCandidate'] <= hi):
            day['stage'] = f'D+{lag} · consolidada com validação independente'
            day['visitors']['independentVisitsRange'] = [lo, hi]
