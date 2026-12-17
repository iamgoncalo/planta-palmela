"""Capa da edição municipal original, com subtotais por método e índice atualizado."""
from validacao.civil import sum_equivalents
from afluencia_publica import pico_publico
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
    volume=sum_equivalents(d['publicVolume'] for d in days)['central']
    peak = max(days, key=lambda day: pico_publico(day)[0])
    peak_count, peak_time, _ = pico_publico(peak)
    def number(n):
        return f'{n:,}'.replace(',', ' ') if n is not None else 'Por medir'

    fonts = root / "web/fonts"
    for alias, file in [("Body","Inter-400"),("Bold","Inter-600"),("Title","Newsreader-400")]:
        pdfmetrics.registerFont(TTFont(alias, str(fonts / (file+".ttf"))))
    c = Canvas(str(path), pagesize=A4)
    c.setAuthor("Planta Smart Homes")
    c.setTitle(title+" · Viva o Natal 2026")
    w,h = A4
    ink, green, mute = "#1f2a24", "#5f8a55", "#7b847e"   # 10 pontos 16/12 (9): paleta oficial dos relatórios (web/municipal.css)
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
    label(44,183,"PRESENÇAS DESDE 5 DE DEZEMBRO",9,"Bold",green)
    label(322,183,"PICO DE OCUPAÇÃO",9,"Bold",green)
    label(43,225,number(volume),38,"Title")
    label(322,225,number(peak_count),38,"Title")
    label(44,245,"permanências aproximadas no Largo",9)
    label(322,245,"pessoas · "+peak['date'][-2:]+"/12 · "+peak_time,9)
    label(44,276,"Dados até "+dates[-1][-2:]+"/12 às "+last['cutoff']+" · hora de Lisboa.",9,"Body",mute)
    label(43,300,"Resumo do festival",21,"Title")
    complete = [d for d in days if d['cutoff'] == '23:59']
    busiest = max(complete, key=lambda d: d['publicVolume']['central']) if complete else None
    highlight = (f"Entre os dias completos, {int(busiest['date'][-2:])} de dezembro teve a maior afluência, "
                 f"com cerca de {number(busiest['publicVolume']['central'])} presenças. " if busiest else "")
    paragraph(308, highlight + "O total aproxima as presenças de todas as idades, incluindo equipas e regressos ao Largo.")
    label(43,389,"Afluência por dia",22,"Title")
    columns=[44,110,245,360,485]
    for x,t in zip(columns,["Dia","Presenças no dia","Pessoas no pico","Hora do pico","Diário (pág.)" if include_index else ""]):
        label(x,414,t,9,"Bold",green)
    step=min(22,260/len(rows))
    cursor=2+appendix_pages
    for i,(day,r) in enumerate(zip(days,rows)):
        count_at_peak, time_at_peak, _ = pico_publico(day)
        if include_index:
            info=subprocess.check_output(['pdfinfo',root/'pdf'/('relatorio_'+day['date']+'.pdf')],text=True)
            count=int(re.search(r'^Pages:\s+(\d+)',info,re.M)[1])
            final=f"{cursor}–{cursor+count-1}"
            cursor+=count
        else:
            final=""
        y=416+i*step
        c.setStrokeColor(colors.HexColor("#dadfd6"))
        c.line(44,h-y-4,w-44,h-y-4)
        for x,value in zip(columns,[r[0],number(day['publicVolume']['central']),number(count_at_peak),time_at_peak,final]):
            if x==360 and value and pdfmetrics.stringWidth(str(value),"Body",9) > 485-360-8:
                # hora longa (vários intervalos): quebrar só depois da vírgula, dentro da coluna, sem tapar a página do diário
                parts=str(value).split(', ')
                lines=[]; cur=''
                avail=485-360-8
                for j,part in enumerate(parts):
                    piece=part+(',' if j < len(parts)-1 else '')
                    trial=(cur+' '+piece).strip()
                    if pdfmetrics.stringWidth(trial,"Body",8) <= avail or not cur:
                        cur=trial
                    else:
                        lines.append(cur); cur=piece
                lines.append(cur)
                for k,line in enumerate(lines):
                    label(x,y+step*.62+k*9.2,line,8)
            else:
                label(x,y+step*.84,value,9)
    y=440+len(rows)*step
    estilo=ParagraphStyle("texto",fontName="Body",fontSize=9.6,leading=14,textColor=colors.HexColor(ink))
    notas=["De 5 a 9 de dezembro, o pico e a respetiva hora são os da série publicada, reconstruída em blocos de 3 h; os diários originais desses dias tinham picos de 136, 150, 91, 274 e 222 pessoas e ficam só como arquivo. A partir de dia 10, ambos provêm da série de ocupação do Largo. Horas separadas por vírgula indicam que o mesmo pico se repetiu."]
    soma_dias=sum(d['publicVolume']['central'] for d in days)
    if soma_dias!=volume:   # 10 pontos 16/12 (8): diferença explicada pelo arredondamento
        notas.append("Cada dia é arredondado por excesso separadamente: a soma dos dias dá "+number(soma_dias)+". O total de "+number(volume)+" é calculado a partir da soma de todos os minutos de todos os dias e só depois arredondado por excesso, uma única vez.")
    yy=y
    for nota in notas:
        para=Paragraph(nota,estilo)
        _,altura=para.wrap(w-88,200)
        para.drawOn(c,44,h-yy-altura)
        yy+=altura+4
    yl=yy+12
    label(44,yl,"Conferir as fontes e a calibração",10,"Bold",green)
    c.linkURL("https://iamgoncalo.github.io/planta-palmela/relatorios/validacao/conferir.html",(44,h-yl-2,230,h-yl+14),relative=0)
    c.save()
