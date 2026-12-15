"""Public municipal reports derived only from the audited daily indicator set."""
import json
import subprocess
import shutil
import hashlib
import re
from pathlib import Path
from html import escape
from datetime import date
from tempfile import TemporaryDirectory
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Spacer, Image

root = Path(__file__).resolve().parent
pdf = root / 'pdf'
cards = root / 'cartao'
base = 'https://iamgoncalo.github.io/planta-palmela/relatorios/'
for family, file in [('Inter','Inter-400'),('Medium','Inter-600'),('News','Newsreader-400')]:
    pdfmetrics.registerFont(TTFont(family, str(root/'web/fonts'/ (file+'.ttf'))))
ink = colors.HexColor('#24433a')
green = colors.HexColor('#1e674e')
pale = colors.HexColor('#eaf3ec')
def para(s, size=10, font='Inter', color=ink):
    return Paragraph(escape(str(s)), ParagraphStyle('p',fontName=font,fontSize=size,leading=size*1.36,textColor=color,spaceAfter=5,keepWithNext=font=='News'))
def fmt(n):
    if n is None:return 'Indisponível'
    if isinstance(n,(int,float)):return f'{n:,.1f}'.replace(',', ' ').removesuffix('.0').replace('.',',')
    return str(n)
def tab(head, rows, widths):
    data=[[para(v,8,'Medium',green) for v in head]]
    data += [[para(fmt(v),9) for v in row] for row in rows]
    t=Table(data,colWidths=[x*mm for x in widths],repeatRows=1,hAlign='LEFT')
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),pale),('VALIGN',(0,0),(-1,-1),'TOP'),('LINEBELOW',(0,0),(-1,-1),.3,colors.HexColor('#d6e0d9')),('TOPPADDING',(0,0),(-1,-1),4),('BOTTOMPADDING',(0,0),(-1,-1),1)]))
    return t
def header(canvas,doc):
    canvas.drawImage(str(root/'web/assets/brasao_palmela.png'),19*mm,275*mm,11*mm,12*mm,preserveAspectRatio=True,mask='auto')
    canvas.setFont('Medium',9);canvas.setFillColor(ink);canvas.drawString(33*mm,280*mm,'Vila de Palmela   /   Viva o Natal 2026')
    canvas.drawImage(str(root/'web/assets/logo_planta_smart_homes.png'),177*mm,273*mm,15*mm,16*mm,preserveAspectRatio=True,mask='auto')
    canvas.setFont('Inter',8);canvas.drawString(19*mm,12*mm,'Largo de São João   ·   Monitorização municipal   ·   Hora de Lisboa')
    canvas.drawRightString(191*mm,12*mm,str(doc.page))
def writepdf(path, title, story):
    SimpleDocTemplate(str(path),pagesize=A4,leftMargin=19*mm,rightMargin=19*mm,topMargin=29*mm,bottomMargin=20*mm,title=title,author='Planta Smart Homes').build([para(title,25,'News',green),*story],onFirstPage=header,onLaterPages=header)
def writejson(path,data):path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def html(path,title,paras,url):
    path.write_text('<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>body{max-width:780px;margin:6vh auto;padding:1rem;font:17px/1.6 system-ui;color:#23483d}a{color:#176449}</style><main><h1>'+escape(title)+'</h1>'+''.join('<p>'+escape(t)+'</p>' for t in paras)+'<p><a href="'+escape(url)+'">Abrir relatório em PDF</a> · <a href="'+base+'validacao/validacao.html">Validação</a></p></main></html>')
def caption(d):
    o=d['occupancy']
    return f"Ocupação total média: {fmt(o['mean'])}. Pico total: {fmt(o['peak'])} pessoas"+(f" às {o['peakTime']}" if o.get('peakTime') else '')+'.'
def dwell_text(d):
    v=d['visitors']
    return 'Permanência média observada: '+fmt(v.get('dwellMinutes'))+'.'
def staff_text(d):
    s=d['workers'];return 'Efetivo médio presente: '+fmt(s.get('value'))+'. Extremos observados: '+fmt(s.get('range'))+'.'
def coverage(d):return f"{fmt(d['coverage'].get('minutes'))} de {fmt(d['coverage'].get('expected'))} minutos no período avaliado."
def measured_coverage(d):
    window = d['coverage'].get('radioWindow')
    if not window:
        return ''
    message = f"Cobertura medida na abertura: {window['minutesWithPackets']} de {window['expected']} minutos com pelo menos um posto, entre {window['from']} e {window['to']}."
    if 'peakStations' in window and window.get('peakTime'):
        stations = ', '.join(window['peakStations']) or 'nenhuma estação'
        message += f" No minuto do pico ({window['peakTime']}), houve medição de {stations}."
    return message

def evidence(d):
    sources = d.get('evidence') or []
    return sources if isinstance(sources,str) else ' · '.join(map(str,sources))
def day_report(d, review):
    day=d['date'];o=d['occupancy'];v=d['visitors'];title='Diário municipal · '+date.fromisoformat(day).strftime('%d/%m/%Y')
    story=[para(f"{d['stage']}   ·   Corte {fmt(d.get('cutoff'))}   ·   Atualizado {review}",10,'Medium'),para(caption(d),13),
       tab(['Indicador','Estimativa','Interpretação'],[
       ('Ocupação média',o['mean'],'Pessoas simultâneas no recinto, incluindo equipas.'),
       ('Pico simultâneo total',o['peak'],f"Minuto do pico: {fmt(o.get('peakTime'))}."),
       ('Pessoal médio presente',d['workers'].get('value'),'Trabalhadores e comerciantes. A separação exige escalas e presença efetiva.'),
       ('Pico de visitantes',v.get('simultaneous'),'Máximo simultâneo após descontar as equipas presentes em cada minuto.'),
       ('Visitas acumuladas',v.get('visits'),'Entradas ou episódios de visita no intervalo.'),
       ('Visitantes únicos',v.get('unique'),'Requer distinguir reentradas de pessoas diferentes.'),
       ('Permanência média',v.get('dwellMinutes'),'Minutos por visita. Exige observação independente.')],[53,33,86]),
       Spacer(1,8),para('Cobertura e incerteza',15,'News'),para(coverage(d)+' '+measured_coverage(d)+' Confiança: '+str(d['confidence'])+'.'),
       para('A captação agregada inclui visitantes e pessoal do mercado, artesanato, rulotes, globo, igloo, presépio e demais atividades. A escala de pessoal e os tempos de permanência determinam a possibilidade de separar essas populações.'),
       para('Uma estação sem comunicação constitui uma lacuna de cobertura. Uma estimativa espacial pode usar outros postos. A precisão absoluta precisa de contagens independentes.'),
       para('Exposição no período: '+fmt(o.get('personMinutes'))+' pessoas·minuto. Ocupação inicial: '+fmt(o.get('initial'))+'.'),
       para('Distribuição temporal',15,'News')]
    raw_file=root/'validacao/fontes/cobertura_recepcao.json'
    if raw_file.exists():
        raw_doc=json.loads(raw_file.read_text())
        record=raw_doc.get('days',raw_doc).get(day)
        if record:
            stations=record['stations']
            stations=', '.join(stations) if isinstance(stations,list) else str(stations)
            story.insert(-1,para('Receção de dados no dia civil: '+stations+' postos ('+', '.join(record.get('ids',[]))+') · '+fmt(record['minutes'])+' minutos com pelo menos uma receção. A receção pode ocorrer depois da medição.'))
    periods=d.get('periods') or []
    if periods:story.append(tab(['Início','Fim','Média total','Pico total'],[(p.get('from'),p.get('to'),p.get('mean'),p.get('peak')) for p in periods],[37,37,48,50]))
    else:story.append(para('Série temporal comparável indisponível para este período.'))
    story.append(para('Distribuição espacial',15,'News'))
    zones=d.get('zones') or []
    names=['Mercado superior','Mercado inferior','Presépio e Pai Natal','Rulotes','Árvore de Natal','Bosque','Coreto, palco e tenda']
    if zones:story.append(tab(['Zona','Ocupação média estimada'],[(str(z['id'])+' · '+names[i] if i<len(names) else z['id'],z.get('mean')) for i,z in enumerate(zones)],[95,77]))
    else:story.append(para('Série zonal comparável indisponível para este período.'))
    scenarios=d.get('scenarios') or []
    if scenarios:
        story += [para('Sensibilidade da afluência',15,'News'),para('Hipótese ilustrativa: todos os presentes tratados em conjunto. O cálculo inclui a ocupação inicial, as variações líquidas e uma substituição probabilística dos lugares ocupados. Estes cenários não medem a duração real nem isolam o público.'),
          tab(['Permanência hipotética','Visitas de todas as pessoas no cenário'],[(str(c['dwell'])+' min',round(c['visits']) if c.get('visits') is not None else None) for c in scenarios],[75,97])]
    stability = d['stability']
    civil, opening = stability['wholeDay'], stability['opening']
    story += [para('Variação da ocupação por minuto',15,'News'),
              para(f"Dia civil: {civil['count']} saltos em {civil['compared']} pares consecutivos. Durante a abertura: {opening['count']} em {opening['compared']}. Lacunas interiores: {civil['missingBetweenSamples']} minutos."),
              para('O teste assinala variações acima de 20% da ocupação anterior, com tolerância mínima de uma pessoa. Compara minutos consecutivos e preserva as estimativas originais.')]
    story+=[para('Base de revisão',15,'News'),para(str(d['source'])+' · '+d['revision']),para(evidence(d)),para('Metodologia e testes por dia: relatorios/validacao/validacao.html')]
    if day=='2026-12-14':story.append(para('Na edição parcial até às 14h06, 90 era a estimativa de visitas do modelo anterior e 143 era a ocupação simultânea estimada às 13h04. A contagem agregada também inclui trabalhadores. A validação documenta o cálculo e as suas hipóteses.'))
    writepdf(pdf/f'relatorio_{day}.pdf',title,story)
    return title
def validation_html(audit):
    lines = (audit / 'validacao.md').read_text().splitlines()
    out = ['<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Validação dos indicadores · Viva o Natal</title><style>body{max-width:54rem;margin:3rem auto;padding:0 1.2rem;color:#24433a;font:17px/1.6 system-ui}table{border-collapse:collapse;font-size:.85em}td,th{padding:.35rem;border-bottom:1px solid #ccd8d0;text-align:left}section{overflow-x:auto}a{color:#176449}</style><main><a href="../index.html">Relatórios</a>']
    table = False
    for line in lines:
        if line.startswith('|'):
            if all(c in ' |:-' for c in line):
                continue
            tag = 'td' if table else 'th'
            if not table:
                out.append('<section><table>')
                table = True
            out.append('<tr>' + ''.join(f'<{tag}>{escape(x.strip())}</{tag}>' for x in line.strip('|').split('|')) + '</tr>')
            continue
        if table:
            out.append('</table></section>')
            table = False
        if not line:
            continue
        level = len(line) - len(line.lstrip('#'))
        tag = f'h{level}' if level else 'p'
        content = escape(line.lstrip('#').strip().removeprefix('- '))
        content = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', content)
        content = re.sub(r'\[([^\]]+)\]\(([a-zA-Z0-9_./-]+)\)', r'<a href="\2">\1</a>', content)
        out.append(f'<{tag}>{content}</{tag}>')
    if table:
        out.append('</table></section>')
    out.append('<p><a href="indicadores.json">Indicadores e cenários em JSON</a></p></main></html>')
    (audit / 'validacao.html').write_text('\n'.join(out))

def render():
    audit=root/'validacao'
    if not (audit/'validacao.md').is_file():raise RuntimeError('Relatório de validação obrigatório')
    validation_html(audit)
    doc=json.loads((audit/'indicadores.json').read_text());days=doc['days']; assert days and days==sorted(days,key=lambda d:d['date'])
    for d in days:
        day=d['date']
        path=root.parent/d['source']
        series=json.loads(path.read_text())
        hashed=hashlib.sha256(json.dumps(series,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()
        if hashed!=d['sourceSha256']:raise ValueError('Série alterada desde a validação: '+day)
        public=root/'dados'/('serie_'+day+'.json')
        if path.resolve()!=public.resolve():shutil.copyfile(path,public)
        title=day_report(d,doc['reviewDate']);url=base+'pdf/relatorio_'+day+'.pdf';o=d['occupancy'];v=d['visitors']
        card=dict(dia=day,titulo=title,parcial=bool(d.get('partial',d['stage'].startswith('D+0'))),ate=d['cutoff'],visitas_central=v.get('visits'),min=(v.get('independentVisitsRange') or [None,None])[0],max=(v.get('independentVisitsRange') or [None,None])[1],pico=o['peak'],hora_pico=o.get('peakTime'),resumo=caption(d)+' Visitas de visitantes: '+fmt(v.get('visits'))+'.',url_pdf=url,url_vista=base+'m/'+day+'.html',calibracao=d['stage'],versao=d['revision'])
        writejson(cards/(day+'.json'),card)
        for directory in ['m','cartao']:html(root/directory/(day+'.html'),title,[card['resumo'],coverage(d)+' '+measured_coverage(d),staff_text(d),dwell_text(d)],url)
        for prefix in ['relatorio_','detalhe_']:
            old=root/'r'/(prefix+day+'.html')
            if old.exists():html(old,title,[card['resumo'],coverage(d)+' '+measured_coverage(d)],url)
    for key,subset,target,short in [('acumulado',days,'acumulado','Síntese do festival'),('global',days[:5],'global','Histórico de 5 a 9 de dezembro')]:
        url=base+'pdf/relatorio_'+target+'.pdf'
        story=[para('Ocupação total do recinto por dia. As equipas de trabalho fazem parte da população estimada pelos postos.'),tab(['Data','Média','Pico','Hora','Calibração'],[(d['date'],d['occupancy']['mean'],d['occupancy']['peak'],d['occupancy']['peakTime'],d['stage']) for d in subset],[35,24,24,28,61]),Spacer(1,10),para('Visitas e pessoas únicas',15,'News'),para('A exposição em pessoas·minuto mede o uso do espaço. A conversão em entradas de visitantes depende de pessoal presente, ocupação inicial e final e duração das visitas. O relatório diário indica a evidência disponível.')];story += [para('Leitura espacial',15,'News'),para('Sete zonas são atribuídas pelo modelo. Os postos 01 e 02 acompanham o mercado. Presépio, rulotes, árvore, bosque e coreto têm funções e padrões de permanência distintos. Os raios nominais de cobertura variam entre 10 e 20 m. Os círculos podem sobrepor-se. A soma das zonas corresponde à ocupação estimada do recinto. Os equipamentos não contam passagens direcionais nas entradas e saídas.'),
          para('Revisão municipal',15,'News'),para('Em 14/12, 4 651 pessoas·minuto ÷ 45 min ÷ 1,15 deram 89,87, arredondado para 90. O pico de 143 ocorreu às 13h04. O primeiro valor era um equivalente de permanências completas num período parcial. O segundo media ocupação simultânea de visitantes e equipas.' if key=='acumulado' else 'Os dias 5 a 9 são reavaliados segundo os mesmos conceitos populacionais dos diários seguintes.')]
        observation = json.loads((audit / 'fontes/cobertura_recepcao.json').read_text())['days']['2026-12-09']['openingObservation']
        story.append(para(f"A calibração geral do modelo começou a 9 de dezembro. Nesse dia, seis postos mediram simultaneamente em {observation['minutesByNumberOfStations']['6']} dos {observation['lengthThroughCutoff']} minutos de abertura."))
        story += [para('Estabilidade da série',15,'News'),
                  para(f"Na abertura, foram identificados {sum(d['stability']['opening']['count'] for d in subset)} saltos em {sum(d['stability']['opening']['compared'] for d in subset)} pares consecutivos. Os diários discriminam as transições por data. O teste utiliza 20% da ocupação anterior e admite um passo mínimo de uma pessoa.")]
        writepdf(pdf/f'relatorio_{target}.pdf',short,story)
        peaks=[d for d in subset if d['occupancy']['peak'] is not None];best=max(peaks,key=lambda d:d['occupancy']['peak']) if peaks else None
        card=dict(dia=key,titulo=short,visitas_central=None,min=None,max=None,pico=best['occupancy']['peak'] if best else None,hora_pico=best['occupancy']['peakTime'] if best else None,dia_pico=best['date'] if best else None,resumo=f"{len(subset)} dias analisados. Visitas de visitantes sem separação independente das equipas.",url_pdf=url,url_vista=base+('acumulado.html' if key=='acumulado' else 'resumo.html'))
        writejson(cards/(key+'.json'),card);html(root/('acumulado.html' if key=='acumulado' else 'resumo.html'),short,[card['resumo']],url)
        if key=='global':html(root/'r/relatorio_global.html',short,[card['resumo']],url)
    with TemporaryDirectory() as tmp:
        output=Path(tmp)/'global.pdf'
        subprocess.run(['pdfunite',pdf/'relatorio_acumulado.pdf',*[pdf/f"relatorio_{d['date']}.pdf" for d in days],output],check=True)
        output.replace(pdf/'relatorio_completo.pdf')
if __name__=='__main__':render()
