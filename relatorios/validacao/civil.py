"""Civil-day attendance. Preserve unknown totals and count each arrival only once."""
from datetime import datetime


def civil_summary(data, mask_hex, summarize, minute, field=None):
    end = minute(data[-1][0]) + 1
    masks = bytes.fromhex(mask_hex)[:end] if mask_hex is not None else None
    occ = summarize(data)
    if data[0][0] != '00:00':
        occ['initial'] = None
    result = dict(fromTime='00:00', to=data[-1][0], minutes=len(data), expected=end,
                  occupancy=occ, current=data[-1][1],
                  radioObservedMinutes=sum(bool(x) for x in masks) if masks is not None else None,
                  radioAuditedMinutes=len(masks) if masks is not None else None,
                  visits=None, unique=None, dwellMinutes=None, workers=None,
                  visitsReason='O rádio mede ocupação de todas as pessoas. Faltam entradas de visitantes verificadas no dia civil.')
    result['from'] = result.pop('fromTime')
    if not field:
        return result
    if (field.get('reviewed') is not True or field.get('scope') != 'civil-all-entrances-visitors'
            or field.get('from') != '00:00' or field.get('to') != result['to']
            or not all(field.get(k) for k in ('source','method','reviewerRole','reviewedAt'))
            or datetime.fromisoformat(field['reviewedAt']).utcoffset() is None):
        raise ValueError('Censo civil sem revisão, âmbito ou período correspondente')
    arrivals, carry, peak = (field[k] for k in ('visitorArrivals','visitorsAtMidnight','visitorPeak'))
    if any(type(n) is not int or n < 0 for n in (arrivals, carry, peak)) or not carry <= peak <= arrivals+carry:
        raise ValueError('Pico incompatível com visitantes iniciais e entradas')
    result.update(visits=arrivals, visitsPresent=arrivals+carry, visitorPeak=peak, visitorsAtMidnight=carry,
                  visitsReason='Entradas verificadas do dia civil. Presenças transitadas da véspera identificadas separadamente.',
                  censusSource=field['source'])
    return result


def equivalents(exposure, minutes):
    # All-role exposure converted using the legacy mean stay and re-entry factor.
    def rounded(dwell):
        denominator = dwell * 115
        return (2*exposure*100 + denominator) // (2*denominator)
    return dict(central=rounded(45) if minutes else None, min=rounded(60) if minutes else None,
                max=rounded(30) if minutes else None, personMinutes=exposure, minutes=minutes)


def sum_equivalents(items):
    items = list(items)
    return equivalents(sum(x['personMinutes'] for x in items), sum(x['minutes'] for x in items))


def event_summary(days):
    total = 0
    known = 0
    for count,d in enumerate(days,1):
        value = d['civil']['visits']
        if value is not None:
            total += value
            known += 1
        d['civil']['eventVisitsToCutoff'] = total if known == count else None
    return {'from':days[0]['date'], 'to':days[-1]['date'], 'cutoff':days[-1]['cutoff'],
            'visits':total if known == len(days) else None, 'unique':None,
            'daysWithVisits':known, 'totalDays':len(days)}
