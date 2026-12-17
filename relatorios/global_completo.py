"""Publica a síntese e os relatórios municipais integrais por ordem cronológica."""
from pathlib import Path
import json
from decimal import Decimal
import re
import subprocess
import tempfile

root = Path(__file__).resolve().parent
pdf = root / "pdf"
cards = root / "cartao"
dates = sorted(p.stem for p in cards.glob("2026-12-??.json"))
def read(key):
    return json.loads((cards / (key + ".json")).read_text())

def number(value):
    return f"{value:,}".replace(",", " ").replace(".", ",")

def pages(path):
    info = subprocess.check_output(["pdfinfo", path], text=True)
    return int(re.search(r"^Pages:\s+(\d+)", info, re.M)[1])

summary_includes_partial = read("acumulado").get("dia_parcial")
daily = [read(day) for day in dates]
latest = daily[-1]
valid = [c for c in daily if all(isinstance(c.get(k), (int,float)) for k in ("visitas_central","min","max"))]
def total(key):
    return sum(Decimal(str(c[key])) for c in valid)

peak = max((c for c in daily if c.get("pico") is not None), key=lambda c:c["pico"], default=None)
cutoff = latest["dia"][-2:]+"/12" + (" às "+latest["ate"] if latest.get("parcial") else " · dia encerrado")
minute = None
if latest.get("parcial"):
    series = json.loads((root / "dados" / ("serie_"+latest["dia"]+".json")).read_text())
    observed = [r for r in series["minutos"] if len(r)==9 and all(type(v) is int and v>=0 for v in r[1:]) and sum(r[2:])==r[1]]
    minute = max(observed, key=lambda r:r[0], default=None)
    if minute and minute[0] != latest["ate"]:
        raise ValueError("Atualizar o cartão e a série para a mesma hora de corte antes de publicar.")

historical = pdf / "relatorio_global.pdf"
summary = pdf / "relatorio_acumulado.pdf"
parts = [summary]
cursor = 2 + pages(summary)
rows = []
for date in dates:
    card = read(date)
    path = pdf / f"relatorio_{date}.pdf"
    last = cursor + pages(path) - 1
    stage = "Parcial até " + card["ate"] if card.get("parcial") else "Completo"
    rows.append([date[-2:]+"/12", stage, number(card["visitas_central"]) if card.get("visitas_central") is not None else "Sem cobertura", str(card.get("pico") if card.get("pico") is not None else "Sem cobertura"), card.get("hora_pico") or "Sem cobertura", f"{cursor}–{last}"])
    parts.append(path)
    cursor = last + 1
parts.append(historical)
end = cursor + pages(historical) - 1
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

def draw_cover(path):
    fonts = root / "web/fonts"
    for alias, file in [("Body","Inter-400"),("Bold","Inter-600"),("Title","Newsreader-400")]:
        pdfmetrics.registerFont(TTFont(alias, str(fonts / (file+".ttf"))))
    c = Canvas(str(path), pagesize=A4)
    c.setTitle("Relatório global de afluência · Viva o Natal 2026")
    w,h = A4
    ink, green, mute = "#1f2a24", "#5f8a55", "#7b847e"   # 10 pontos 16/12 (9): paleta oficial dos relatórios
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
    label(43,114,"Relatório global de afluência",33,"Title")
    label(44,139,f"5 a {int(dates[-1][-2:])} de dezembro de 2026  ·  Hora de Lisboa",11,"Body",mute)
    label(44,183,"VISITAS ESTIMADAS",9,"Bold",green)
    label(322,183,"PICO SIMULTÂNEO",9,"Bold",green)
    label(43,225,number(total("visitas_central")) if valid else "Sem cobertura",38,"Title")
    label(322,225,peak["pico"] if peak else "Sem cobertura",38,"Title")
    label(44,245,"Total publicado até "+cutoff,9)
    label(322,245,"pessoas · "+peak["dia"][-2:]+"/12 às "+peak["hora_pico"] if peak else "Sem pico publicado",9)
    if valid:
        bounds=f"Soma dos limites diários: {number(total('min'))} a {number(total('max'))} visitas."
        if len(valid)<len(daily):
            bounds+=f" Cobertura: {len(valid)} de {len(daily)} diários com visitas publicadas."
        label(44,263,bounds,9,"Body",mute)
    if latest.get("parcial") and latest in valid:
        subtotal=total("visitas_central")-Decimal(str(latest["visitas_central"]))
        label(44,276,f"Subtotal anterior: {number(subtotal)} visitas. Parcial de {cutoff}: {number(latest['visitas_central'])} visitas.",9,"Body",mute)
    label(43,300,"Calibração total a partir de 9 de dezembro",21,"Title")
    paragraph(308,"A equipa do projeto situa a calibração total em 9/12. O diário desse dia ainda usa o modelo histórico nas faixas com medição. O diário de 10/12 é o primeiro a calcular visitas com a ocupação calibrada por minuto, uma permanência central de 45 minutos e um fator de reentrada de 1,15.")
    label(43,389,"Resultados e índice dos diários",22,"Title")
    columns=[44,97,245,342,424,495]
    for x,title in zip(columns,["Dia","Cobertura do diário","Visitas¹","Pico²","Hora²","Páginas"]):
        label(x,414,title,9,"Bold",green)
    # Reserve room for all 19 festival dates on one page.
    step=min(22,260/len(rows))
    for i,row in enumerate(rows):
        y=416+i*step
        c.setStrokeColor(colors.HexColor("#dadfd6"))
        c.line(44,h-y-4,w-44,h-y-4)
        for x,value in zip(columns,row):
            label(x,y+step*.84,value,9)
    y=440+len(rows)*step
    paragraph(y,"¹ Entradas estimadas durante a abertura. Uma pessoa pode regressar em dias diferentes. ² Maior número de pessoas em simultâneo no período do diário e hora desse pico. O total inclui as visitas publicadas do dia parcial até à hora de corte.")
    if minute:
        label(44,y+52,f"Ocupação estimada no último minuto publicado · {cutoff} · {minute[1]} pessoas",9,"Bold",green)
    annex = "A página 2 apresenta os resultados por dia e os respetivos intervalos, incluindo o parcial." if summary_includes_partial else "A página 2 apresenta o subtotal histórico dos dias encerrados e os respetivos intervalos."
    paragraph(y+62,f"{annex} Seguem-se os diários integrais, com as faixas horárias e as zonas. O balanço histórico de 5 a 9/12 ocupa as páginas {cursor}–{end} e cobre dias já incluídos no total.")
    c.save()

with tempfile.TemporaryDirectory(dir=pdf) as tmp:
    temp=Path(tmp)
    cover=temp/"capa.pdf"
    draw_cover(cover)
    merged=temp/"global.pdf"
    subprocess.run(["pdfunite",cover,*parts,merged],check=True)
    assert pages(merged)==end
    merged.replace(pdf/"relatorio_completo.pdf")
