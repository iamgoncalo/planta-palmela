"""Components of the original Palmela municipal edition, with revised indicators."""
from reportlab.graphics.shapes import Drawing, Rect, Line, String
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.platypus import Table, TableStyle, Image, Spacer, PageBreak
from datetime import date
from math import ceil

def opening_mean(day):
    count=day["coverage"]["minutes"]
    return (day["occupancy"]["personMinutes"]+count-1)//count if count else None

WEEK = ('Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado','Domingo')
def title_date(day):
    dt=date.fromisoformat(day)
    return f'{WEEK[dt.weekday()]}, {dt.day} de dezembro'

def metrics(items, para):
    cells=[]
    for label, value, note in items:
        cells.append([para(label.upper(),8,'Medium'),para(str(value),29,'News'),para(note,8)])
    table=Table([cells],colWidths=[172*mm/len(items)]*len(items),hAlign='LEFT')
    rule=colors.HexColor('#dcd9d0')
    table.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('LINEABOVE',(0,0),(-1,0),.5,rule),('LINEBELOW',(0,0),(-1,-1),.5,rule),('INNERGRID',(0,0),(-1,-1),.45,rule),('TOPPADDING',(0,0),(-1,-1),9)]))
    return table

def cover(day, series, cumulative, root, para, tab, fmt):
    c=day['civil']; o=c['occupancy']; rows=series['minutos']
    window='00:00–'+day['cutoff']; opening='–'.join(day['opening'])
    story=[para(f"{'Reprocessamento Supabase · ' if day['date'] <= '2026-12-09' else ''}Série {window} · Abertura {opening} · Lisboa",10),
        metrics([('Visitas estimadas¹',fmt(day['openingStayEquivalents']['central']),f"Todas as funções · {opening}"),('Pico na abertura',fmt(day['occupancy']['peak']),f"Pessoas às {day['occupancy']['peakTime'] or 'hora por apurar'}"),('Ocupação média',fmt(opening_mean(day)),f"Pessoas simultâneas · {opening}")],para)]
    summary=[para('O dia em resumo',17,'News'),para('Às '+day['cutoff']+': '+fmt(c['current'])+(' pessoa.' if c['current']==1 else ' pessoas.')+' Exposição no dia inteiro: '+fmt(o['personMinutes'])+' pessoas·minuto. Equivalentes de permanência no dia: '+fmt(c['stayEquivalents']['central'])+' ('+fmt(c['stayEquivalents']['min'])+' a '+fmt(c['stayEquivalents']['max'])+').'),
        para('Estimativa publicada à data: '+fmt(day['legacy']['visits'])+' ('+fmt(day['legacy']['min'])+' a '+fmt(day['legacy']['max'])+'). '+('Corte de arquivo às '+day['legacy']['cutoff']+'. ' if day['legacy'].get('cutoff') else 'Arquivo diário. ')+'Revisão da abertura: '+fmt(day['openingStayEquivalents']['central'])+' equivalentes.' if day['legacy']['visits'] is not None else 'Os dados do dia entram na série desde o primeiro minuto disponível.'),
        para(f"{c['minutes']} minutos modelados. Cobertura de medição direta: {fmt(c['radioObservedMinutes'])} minutos em {fmt(c['radioAuditedMinutes'])} auditados.",9)]
    if o['peak'] != day['occupancy']['peak']:
        summary.insert(1,para(f"Pico do dia inteiro: {fmt(o['peak'])} pessoas às {o['peakTime']}."))
    art=[Image(str(root/'web/assets/ilustracoes/web/mercado_alegre.jpg'),54*mm,34*mm),para('Ilustração · gerada por IA · Mercado',7)]
    block=Table([[summary,art]],colWidths=[112*mm,60*mm]);block.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP')]))
    story.extend([Spacer(1,8),block,para('Ao longo do dia',17,'News'),para('Pessoas em simultâneo. Cada barra indica a média e cada traço o pico do período.',9)])
    bands=[]
    for lo,hi in zip((0,4,8,10,12,15,17,19,21),(4,8,10,12,15,17,19,21,24)):
        vals=[r[1] for r in rows if lo<=int(r[0][:2])<hi]
        if vals:bands.append((f'{lo}h–{hi}h',len(vals),sum(vals)/len(vals),max(vals)))
    graph=Drawing(172*mm,60); group=172*mm/max(1,len(bands)); top=max([b[3] for b in bands]+[1])
    for i,(label,n,mean,peak) in enumerate(bands):
        x=group*(i+.18); width=group*.63
        graph.add(Rect(x,17,width,35*mean/top,fillColor=colors.HexColor('#809e74'),strokeWidth=0,strokeColor=None))
        graph.add(Line(x,17+35*peak/top,x+width,17+35*peak/top,strokeColor=colors.HexColor('#526449'),strokeWidth=.7))
        graph.add(String(x+width/2,4,label,fontName='Inter',fontSize=7,textAnchor='middle'))
    story.extend([graph,tab(['Faixa civil','Equivalentes¹','Minutos modelados','Ocupação média','Pico simultâneo'],[(label,fmt(n*mean/45/1.15),n,fmt(ceil(mean)),peak) for label,n,mean,peak in bands],[32,33,38,34,35]),para('¹ Exposição de todas as pessoas no intervalo ÷ 45 minutos ÷ 1,15. Modelo de visitas por permanência; inclui equipas e regressos. As médias são apresentadas em pessoas inteiras, arredondadas para cima. O último intervalo termina no corte indicado acima.',8),PageBreak()])
    return story
