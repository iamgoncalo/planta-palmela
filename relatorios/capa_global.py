"""Capa da edição municipal original, com subtotais por método e índice atualizado."""
import re
import subprocess
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

def original_cover(path, root, days, rows, title, appendix_pages, include_index):
    dates = [d['date'] for d in days]
    historic = [r for r in rows if r[-1]=='Diário original']
    model = [r for r in rows if r[-1]!='Diário original']
    groups = model or historic
    peak = max((r for r in rows if r[3] is not None),key=lambda r:r[3], default=None)
    def number(n):
        return f'{n:,}'.replace(',', ' ') if n is not None else 'Por medir'

    fonts = root / "web/fonts"
    for alias, file in [("Body","Inter-400"),("Bold","Inter-600"),("Title","Newsreader-400")]:
        pdfmetrics.registerFont(TTFont(alias, str(fonts / (file+".ttf"))))
    c = Canvas(str(path), pagesize=A4)
    c.setTitle(title+" · Viva o Natal 2026")
    w,h = A4
    ink, green, mute = "#20382e", "#466a4b", "#58675d"
    def label(x,y,value,size=10,font="Body",color=ink):
        c.setFillColor(colors.HexColor(color))
        c.setFont(font,size)
        c.drawString(x,h-y,str(value))
    def paragraph(y,value):
        para=Paragraph(value,ParagraphStyle("texto",fontName="Body",fontSize=9.6,leading=14,textColor=colors.HexColor(ink)))
        _,height=para.wrap(w-88,200)
        para.drawOn(c,44,h-y-height)
    c.setFillColor(colors.HexColor("#fbfaf6"))
    c.rect(0,0,w,h,fill=1,stroke=0)
    assets=root/"web/assets"
    c.drawImage(str(assets/"brasao_palmela.png"),43,h-60,27,32,preserveAspectRatio=True,mask="auto")
    label(80,40,"Vila de Palmela",14,"Title")
    label(80,55,"VIVA O NATAL 2026  ·  LARGO DE SÃO JOÃO",8,"Body",mute)
    c.drawImage(str(assets/"logo_planta_smart_homes.png"),w-115,h-60,72,31,preserveAspectRatio=True,mask="auto")
    label(43,114,title,33,"Title")
    label(44,139,f"5 a {int(dates[-1][-2:])} de dezembro de 2026  ·  Hora de Lisboa",11,"Body",mute)
    last = days[-1]
    label(44,183,"VISITAS ESTIMADAS · "+groups[0][0]+" A "+groups[-1][0],9,"Bold",green)
    label(322,183,"PICO SIMULTÂNEO · ABERTURA",9,"Bold",green)
    label(43,225,number(sum(r[1] for r in groups if r[1] is not None)),38,"Title")
    label(322,225,number(peak[3]) if peak else "Por medir",38,"Title")
    label(44,245,"Soma dos diários · "+groups[0][-1],9)
    if peak:
        label(322,245,"pessoas · "+peak[0]+" às "+peak[4],9)
    if historic and model:
        label(44,263,"5 a 9/12 · "+number(sum(r[1] for r in historic))+" visitas estimadas nas edições originais.",9,"Body",mute)
    label(44,276,"Dados até "+dates[-1][-2:]+"/12 às "+last['cutoff']+" · hora de Lisboa.",9,"Body",mute)
    label(43,300,"Calibração a partir de 9 de dezembro",21,"Title")
    paragraph(308,("5–9/12: método das edições originais. Desde 10/12: ocupação na abertura convertida com permanência de 45 minutos e fator 1,15. Em 14/12 às 13h40 a pesquisa tabu passou de 5 para 15 leituras por posto. O motor limita a variação a 20% por minuto, com passo mínimo de uma pessoa." if model else "5–9/12: estimativas das edições originais, com cenários de permanência de 30 a 60 minutos. A média e o pico referem-se à abertura. As faixas com reconstrução estão assinaladas nos diários."))
    label(43,389,"Resultados e índice dos diários" if include_index else "Resultados por dia",22,"Title")
    columns=[44,97,245,342,424,495]
    for x,t in zip(columns,["Dia","Período de abertura¹","Visitas²","Pico","Hora","Páginas" if include_index else "Média"]):
        label(x,414,t,9,"Bold",green)
    step=min(22,260/len(rows))
    cursor=2+appendix_pages
    for i,(day,r) in enumerate(zip(days,rows)):
        start,end=day['opening']
        end=min(end,day['cutoff'])
        span=start+"–"+end if start<=end else "Antes da abertura"
        if include_index:
            info=subprocess.check_output(['pdfinfo',root/'pdf'/('relatorio_'+day['date']+'.pdf')],text=True)
            count=int(re.search(r'^Pages:\s+(\d+)',info,re.M)[1])
            final=f"{cursor}–{cursor+count-1}"
            cursor+=count
        else:
            final=number(r[2])
        y=416+i*step
        c.setStrokeColor(colors.HexColor("#dadfd6"))
        c.line(44,h-y-4,w-44,h-y-4)
        for x,value in zip(columns,[r[0],span,number(r[1]),number(r[3]),r[4] or "Por medir",final]):
            label(x,y+step*.84,value,9)
    y=440+len(rows)*step
    paragraph(y,"¹ Período de abertura até ao corte da edição, incluindo minutos estimados. ² Visitas estimadas pelo método de cada diário. A ocupação pode incluir equipas e comerciantes. Uma pessoa pode regressar em dias diferentes.")
    label(44,y+52,"Ocupação estimada no último minuto · "+last['cutoff']+" · "+number(last['civil']['current'])+" pessoas",9,"Bold",green)
    paragraph(y+62,"Os números de página do índice referem-se ao PDF completo. Seguem-se os dados por período, as hipóteses de permanência, a cobertura das estações e a comparação com as estimativas arquivadas.")
    c.save()
