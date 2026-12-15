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
    exposure=sum(d['civil']['occupancy']['personMinutes'] for d in days)
    equivalents=(exposure*100+5174)//5175
    peak=max(days,key=lambda d:d['civil']['occupancy']['peak'])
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
    label(44,183,"EQUIVALENTES DE PERMANÊNCIA",9,"Bold",green)
    label(322,183,"PICO SIMULTÂNEO · DIA CIVIL",9,"Bold",green)
    label(43,225,number(equivalents),38,"Title")
    label(322,225,number(peak['civil']['occupancy']['peak']),38,"Title")
    label(44,245,"Exposição do período ÷ 45 min ÷ 1,15",9)
    label(322,245,"pessoas · "+peak['date'][-2:]+"/12 · "+peak['civil']['occupancy'].get('peakLabel',peak['civil']['occupancy']['peakTime']),9)
    label(44,276,"Dados até "+dates[-1][-2:]+"/12 às "+last['cutoff']+" · hora de Lisboa.",9,"Body",mute)
    label(43,300,"Instalação e cobertura",21,"Title")
    paragraph(308,"De 5 a 9 de dezembro, a instalação foi progressiva. A Planta indica conclusão no dia 10. A receção varia por posto e minuto. O dia civil reúne todas as pessoas no recinto, incluindo equipas e comerciantes. Entradas e visitantes únicos exigem contagens independentes.")
    label(43,389,"Resultados e índice dos diários" if include_index else "Resultados por dia",22,"Title")
    columns=[44,97,245,342,424,495]
    for x,t in zip(columns,["Dia","Período civil","Equivalentes","Pico","Hora","Páginas" if include_index else "Média"]):
        label(x,414,t,9,"Bold",green)
    step=min(22,260/len(rows))
    cursor=2+appendix_pages
    for i,(day,r) in enumerate(zip(days,rows)):
        civil=day['civil']
        span="00:00–"+day['cutoff']
        if include_index:
            info=subprocess.check_output(['pdfinfo',root/'pdf'/('relatorio_'+day['date']+'.pdf')],text=True)
            count=int(re.search(r'^Pages:\s+(\d+)',info,re.M)[1])
            final=f"{cursor}–{cursor+count-1}"
            cursor+=count
        else:
            final=str(civil["occupancy"]["mean"]).replace(".",",")
        y=416+i*step
        c.setStrokeColor(colors.HexColor("#dadfd6"))
        c.line(44,h-y-4,w-44,h-y-4)
        for x,value in zip(columns,[r[0],span,number(civil['stayEquivalents']['central']),number(civil['occupancy']['peak']),civil['occupancy'].get('peakLabel',civil['occupancy']['peakTime']),final]):
            label(x,y+step*.84,value,9)
    y=440+len(rows)*step
    paragraph(y,"Cada equivalente corresponde à transformação da exposição temporal em permanências de referência. O acumulado usa a exposição conjunta antes de arredondar. Os diários detalham o horário de abertura e distinguem os números do arquivo histórico.")
    label(44,y+57,"Conferir as fontes e a calibração",10,"Bold",green)
    c.linkURL("https://iamgoncalo.github.io/planta-palmela/relatorios/validacao/conferir.html",(44,h-y-59,230,h-y-43),relative=0)
    c.save()
