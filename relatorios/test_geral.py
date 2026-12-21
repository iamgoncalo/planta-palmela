"""Verifica o mesmo perfil no mapa e no relatório sem pedidos externos."""
import json,subprocess
from pathlib import Path
from math import floor
from contingencia import AREA, PLANO, divisor, repartir
root=Path(__file__).resolve().parents[1]
src=(root/'version2/index.html').read_text()
js=src[src.index('const PLANO_LARGO='):src.index('function painelRitmo')]
js+="""
console.log(JSON.stringify(Array.from({length:1440},(_,i)=>[faseLargo(i).divisor,geralLargo(AREA_LARGO.map((a,j)=>i%128&(1<<j)?j+1:null),57,faseLargo(i).divisor)])))
"""
for m,(d,parts) in enumerate(json.loads(subprocess.check_output(['node','-e',js]))):
    assert divisor(m,PLANO)==d
    mask=m%128
    area=sum(a for i,a in enumerate(AREA) if mask>>i&1)
    n=floor((sum(i+1 for i in range(7) if mask>>i&1)*10000/area if area else 57)/d+0.500000001)
    assert repartir(n)==parts
for n in range(10001):
    z=repartir(n)
    assert sum(z)==n and min(z)>=0 and 10*abs(z[0]-z[1])<=z[1]
    assert all(abs(x-n*a/10000)<1 for a,x in zip(AREA,z))
    assert sum(abs(a-b) for a,b in zip(z,repartir(n,ligar=False)))<=2

# Exercitar a composição final com alterações bruscas de rádio e todas as combinações.
from datetime import datetime, timezone
from contingencia import gerar
end=datetime(2026,12,22,tzinfo=timezone.utc)
ref=json.loads((root/'relatorios/arquivo/antes-divisores/serie_2026-12-14.json').read_text())['minutos']
for mask in range(128):
    # Cada bloco de 10 min tem 5 min de amostras e 5 min sem novas amostras.
    rows=[dict(hora=r[0],sensor_id=f'PAL26-{z+1:02}',media=25+z if i%10==0 else 0,n=1)
          for i,r in enumerate(ref) if i%10<5 for z in range(7) if mask>>z&1]
    result=gerar(datetime(2026,12,21).date(),root/'relatorios/dados',end,{'dia':'2026-12-21','rows':rows})
    assert len(result['minutos'])==1440
    for i,(_,n,*parts) in enumerate(result['minutos']):
        phase=i%10
        active=mask if phase<9 else 0
        assert result['radio5min'][i]==active
        radio=sum((25+z)/(phase+1) for z in range(7) if active>>z&1) if phase<5 else 0
        assert result['pausa10h'][i]==(mask if phase==9 else 0)
        area=sum(a for z,a in enumerate(AREA) if mask>>z&1)
        if phase==9:radio=sum((25+z)/5 for z in range(7) if mask>>z&1)
        want=floor((radio*10000/area if area else ref[i][1])/divisor(i,PLANO)+.500000001)
        assert n==want and parts==repartir(want),(mask,i,n,want)
print('Mapa e série final · 184320 combinações verificadas')

assert PLANO['fases'][0][-1]==2.9
from contingencia import perfil
assert perfil(datetime(2026,12,16).date())['fases'][0][-1]==4
test=gerar(datetime(2026,12,21).date(),root/'relatorios/dados',end,{'dia':'2026-12-21','rows':[dict(hora='00:00',sensor_id='PAL26-02',media=3,n=2),dict(hora='05:00',sensor_id='PAL26-04',media=10,n=2)]})
assert test['pausa10h'][599]==10 and test['pausa10h'][600]==8
assert test['minutos'][300][1]==floor((3*300/595+10)*10000/(1307*300/595+1484)/2.9+.5)

assert [p[-1] for p in PLANO['fases']]==[2.9,2.2,1.2,1.9]
assert [p[-1] for p in perfil(datetime(2026,12,16).date())['fases']]==[4,3.5,2.4,3.5]
assert [divisor(m,PLANO) for m in (906,911,916,978,983,988,1086,1091,1096,1140,1150)]==[2.9,2.55,2.2,2.2,1.7,1.2,1.2,1.55,1.9,1.9,2.9]
