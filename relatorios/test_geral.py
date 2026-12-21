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
    n=floor((sum(i+1 for i in range(7) if mask>>i&1)+57*sum(a for i,a in enumerate(AREA) if not mask>>i&1)/10000)/d+0.500000001)
    assert repartir(n)==parts
for n in range(10001):
    z=repartir(n)
    assert sum(z)==n and all(abs(x-n*a/10000)<1 for a,x in zip(AREA,z))
