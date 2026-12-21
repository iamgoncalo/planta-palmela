"""Últimas 24 horas completas no corte publicado e índice local."""
from pathlib import Path
import json,subprocess
from datetime import datetime,timedelta
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
R=Path(__file__).parent
def read(p):return json.loads((R/p).read_text())
for name,file in [('I','Inter-400'),('B','Inter-600'),('N','Newsreader-400')]:
    pdfmetrics.registerFont(TTFont(name,str(R/'web/fonts'/(file+'.ttf'))))
days=[]
for path in sorted((R/'cartao').glob('2026-12-??.json'),reverse=True):
    j=json.loads(path.read_text())
    days.append(dict(dia=j['dia'],ate=j['ate'],total=j['afluencia']['central'],pico=j['pico']))
cut=days[0]
end=datetime.fromisoformat(cut['dia']+'T'+cut['ate'])+timedelta(minutes=1)
start=end-timedelta(days=1)
rows=[]
for d in reversed(days[:2]):
    j=read('dados/serie_'+d['dia']+'.json')
    for i,r in enumerate(j['minutos']):
        t=datetime.fromisoformat(d['dia']+'T'+r[0])
        if start<=t<end:rows.append((t,r,j['radio5min'][i] if 'radio5min' in j else None))
assert len(rows)==1440 and all(t==start+timedelta(minutes=i) and r[1]==sum(r[2:]) for i,(t,r,m) in enumerate(rows))
label=start.strftime('%d/%m %H:%M')+' – '+end.strftime('%d/%m %H:%M')
dest=R/'pdf/relatorio_24h.pdf'
c=Canvas(str(dest),pagesize=A4);c.setTitle('Palmela | Últimas 24 horas | '+label)
ink='#172F29';sage='#517361';muted='#52665F';paper='#FBFAF5'
def rect(x,y,w,h,color):
    c.setFillColor(HexColor(color));c.rect(x,y,w,h,fill=1,stroke=0)
def txt(x,y,s,size=10,font='I',color=ink,right=False):
    c.setFillColor(HexColor(color));c.setFont(font,size)
    (c.drawRightString if right else c.drawString)(x,y,str(s))
def num(n):return f'{n:,}'.replace(',',' ')
rect(0,0,596,843,paper)
txt(42,794,'VILA DE PALMELA     /     VIVA O NATAL 2026',9,'B',sage)
txt(552,794,'Planta Smart Homes',10,'B',ink,True)
rect(42,780,510,1,'#C9D2C7')
txt(42,737,'Últimas 24 horas',34,'N')
txt(42,716,label+'   ·   Largo de São João   ·   Hora de Lisboa',11,'I',muted)
total=sum(r[1] for t,r,m in rows)
peak=max(rows,key=lambda a:a[1][1])
for i,(k,v,n) in enumerate([('AFLUÊNCIA',(total*100+5174)//5175,'permanências'),('MÉDIA',(total+1439)//1440,'pessoas em simultâneo'),('PICO',peak[1][1],peak[0].strftime('%d/%m às %H:%M'))]):
    x=42+i*172;txt(x,678,k,9,'B',sage);txt(x,640,num(v),32,'N');txt(x,621,n,9,'I',muted)
txt(42,578,'Ocupação ao longo do período',18,'N')
top=max(1,peak[1][1])
for i in range(96):
    sample=rows[15*i:15*i+15];v=sum(r[1] for t,r,m in sample)/15
    rect(42+i*5.31,472,4.4,86*v/top,sage)
for i in range(9):txt(42+i*63.5,454,(start+timedelta(hours=3*i)).strftime('%H:%M'),8,'I',muted,i==8)
txt(42,433,'Cada barra representa a ocupação média de 15 minutos.',9,'I',muted)
txt(42,393,'Ocupação por zona',18,'N')
for x,k in [(42,'POSTO'),(364,'MÉDIA'),(445,'PICO'),(551,'PRIMEIRO PICO')]:txt(x,368,k,8,'B',sage,x!=42)
for i,name in enumerate(['Mercado superior','Mercado inferior','Presépio','Rulotes','Árvore de Natal','Bosque','Coreto']):
    y=342-i*26;rect(42,y+16,510,.6,'#D7DED4');z=i+2
    p=max(rows,key=lambda a:a[1][z]);avg=sum(r[z] for t,r,m in rows)/1440
    txt(42,y,'0'+str(i+1)+'   '+name,10);rect(208,y,102*avg/max(1,total/1440),7,'#96B59C')
    for x,s in [(364,('%.1f'%avg).replace('.',',')),(445,p[1][z]),(551,p[0].strftime('%d/%m %H:%M'))]:txt(x,y,s,10,'I',ink,True)
txt(42,146,'Como ler os números',15,'N')
notes=['A afluência inclui equipas e regressos. O cálculo considera 45 minutos por permanência e fator 1,15.',
       'As zonas sem sinal usam o perfil da semana anterior. Os picos das zonas podem ocorrer em horas diferentes.']
if any(t.day==20 and t.hour*60+t.minute>=883 for t,r,m in rows):notes.append('Em 20/12, das 14h43 às 23h59, usou-se o perfil de 13/12 para reconstruir o intervalo em falta.')
notes.append('Divisores desde 16/12 · Calmo (4) · Ritmado (3,5) · Pico (2,4) · Pós-pico (3,5). Transições de 10 minutos.')
for i,s in enumerate(notes):txt(42,126-i*15,s,8.6,'I',muted)
rect(42,61,510,.7,'#C9D2C7');txt(42,42,'Último minuto incluído   '+cut['dia']+'   '+cut['ate'],9,'I',muted)
txt(552,42,'1 / 1',9,'B',sage,True);c.save()
body=subprocess.check_output(['pdftotext',str(dest),'-']).decode()
assert 'Últimas 24 horas' in body and 'Coreto' in body and cut['ate'] in body
for k in ['24h','completo','global']+[d['dia'] for d in days]:
    f=R/'pdf'/('relatorio_'+k+'.pdf')
    with f.open('rb') as stream:assert stream.read(5)==b'%PDF-'
catalog=dict(dias=days,ate=cut['ate'],janela=label,total=read('cartao/global.json')['afluencia']['central'],versao=read('global_ao_minuto.json')['sha256'][:12])
(R/'catalogo.json').write_text(json.dumps(catalog,ensure_ascii=False))
print('PDF 24h e catálogo validados',len(days),label)
