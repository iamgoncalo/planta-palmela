# Palmela · estimativa provisória de contingência. Separar ausência de sinal de zero medido.
from datetime import datetime,timezone
import json
from urllib.request import urlopen
from pathlib import Path
from math import floor
URL='https://zwyioqkvfoxgxleiijuh.supabase.co/functions/v1/ingest/minutos?dia='
def gerar(day,directory,agora=None,pack=None):
    ref=day.replace(day=day.day-7)
    j=json.loads((directory/f'serie_{ref}.json').read_text())
    if pack is None:
        with urlopen(URL+str(day),timeout=65) as r:pack=json.load(r)
    if pack.get('dia')!=str(day) or not isinstance(pack.get('rows'),list): raise ValueError('Fonte inválida')
    raw={(r['hora'],r['sensor_id']):r for r in pack['rows'] if r['media'] is not None and int(r['n'])>0}
    agora=agora or datetime.now(timezone.utc)
    end=min(1440,max(0,int((agora-datetime.combine(day,datetime.min.time(),tzinfo=timezone.utc)).total_seconds()//60)))
    if not end:raise ValueError('Dia por iniciar')
    rows=[];masks=[];refrows=j['minutos']
    for i,r in enumerate(refrows[:end]):
        base=r[2:].copy();mask=0
        for z,factor in enumerate([None,1.14783,3.49809,1.90608,5.52297,1.09967,0.69967]):
            sensor=f'PAL26-{z+1:02}'
            xs=[raw[(u[0],sensor)] for u in refrows[max(0,i-4):i+1] if (u[0],sensor) in raw]
            if not xs:continue
            mask|=1<<z
            if factor is not None:
                avg=sum(float(x['media'])*int(x['n']) for x in xs)/sum(int(x['n']) for x in xs)
                base[z]=max(0,floor(avg*factor+.5))
        masks.append(mask)
        n=sum(base)
        if rows:
            p=rows[-1][1];lim=max(1,p//5);v=max(p-lim,min(p+lim,n))
            if n and n!=v:
                scaled=[b*v/n for b in base];base=list(map(floor,scaled))
                for z in sorted(range(7),key=lambda z:base[z]-scaled[z])[:v-sum(base)]:base[z]+=1
            elif not n and v:base[rows[-1][2:].index(max(rows[-1][2:]))]=v
        rows.append([r[0],sum(base),*base])
    j.update(dia=str(day),ate=str(day)+'T'+rows[-1][0]+':00.000Z',minutos=rows,incidente=f'Estimativa provisória. Rádio em 02–07 quando disponível e perfil de {ref.day}/12 nas lacunas. Alta incerteza.',radio5min=masks,metodoRadio='Bits 0–6 por posto com amostra nos cinco minutos anteriores, incluindo o minuto indicado. Pesos de 10–15/12, 13–19h (dia 15 até 17h). Máscara zero indica apenas histórico.')
    return j
