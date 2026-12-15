"""Public municipal reports derived only from the audited daily indicator set."""
from validacao.civil import sum_equivalents
from municipal_layout import cover, title_date, metrics, opening_mean
from math import ceil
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
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Spacer, Image, PageBreak

root = Path(__file__).resolve().parent
pdf = root / 'pdf'
cards = root / 'cartao'
base = 'https://iamgoncalo.github.io/planta-palmela/relatorios/'
for family, file in [('Inter','Inter-400'),('Medium','Inter-600'),('News','Newsreader-400')]:
    pdfmetrics.registerFont(TTFont(family, str(root/'web/fonts'/ (file+'.ttf'))))
ink = colors.HexColor('#202b24')
green = colors.HexColor('#334d37')
pale = colors.HexColor('#f4f3eb')
def para(s, size=10, font='Inter', color=ink):
    return Paragraph(escape(str(s)), ParagraphStyle('p',fontName=font,fontSize=size,leading=size*1.36,textColor=color,spaceAfter=5,keepWithNext=font=='News'))
def fmt(n):
    if n is None:return 'Por medir'
    if isinstance(n,(int,float)):return f'{n:,.1f}'.replace(',', ' ').removesuffix('.0').replace('.',',')
    return str(n)
def tab(head, rows, widths):
    data=[[para(v,8,'Medium',green) for v in head]]
    data += [[para(fmt(v),9) for v in row] for row in rows if not(len(row)==3 and row[1] is None)]
    t=Table(data,colWidths=[x*mm for x in widths],repeatRows=1,hAlign='LEFT')
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),pale),('VALIGN',(0,0),(-1,-1),'TOP'),('LINEBELOW',(0,0),(-1,-1),.3,colors.HexColor('#d6e0d9')),('TOPPADDING',(0,0),(-1,-1),4),('BOTTOMPADDING',(0,0),(-1,-1),1)]))
    return t
def header(canvas,doc):
    canvas.setFillColor(colors.HexColor('#fbfaf6'));canvas.rect(0,0,*A4,fill=True,stroke=False)
    canvas.setStrokeColor(colors.HexColor('#dcd9d0'));canvas.line(19*mm,272*mm,191*mm,272*mm);canvas.line(19*mm,17*mm,191*mm,17*mm)
    canvas.drawImage(str(root/'web/assets/brasao_palmela.png'),19*mm,275*mm,11*mm,12*mm,preserveAspectRatio=True,mask='auto')
    canvas.setFont('News',12);canvas.setFillColor(ink);canvas.drawString(33*mm,282*mm,'Vila de Palmela');canvas.setFont('Inter',7);canvas.drawString(33*mm,277*mm,'VIVA O NATAL 2026 · LARGO DE SÃO JOÃO · PALMELA, PORTUGAL')
    canvas.drawImage(str(root/'web/assets/logo_planta_smart_homes.png'),177*mm,273*mm,15*mm,16*mm,preserveAspectRatio=True,mask='auto')
    canvas.setFont('Inter',8);canvas.drawString(19*mm,12*mm,'Largo de São João   ·   Monitorização municipal   ·   Hora de Lisboa')
    canvas.drawRightString(191*mm,12*mm,str(doc.page))
def writepdf(path, title, story):
    SimpleDocTemplate(str(path),pagesize=A4,leftMargin=19*mm,rightMargin=19*mm,topMargin=29*mm,bottomMargin=20*mm,title=title,author='Planta Smart Homes').build([para(title,25,'News',green),*story],onFirstPage=header,onLaterPages=header)
def writejson(path,data):path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def html(path,title,paras,url):
    path.write_text('<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>body{max-width:780px;margin:6vh auto;padding:1rem;font:17px/1.6 system-ui;color:#23483d}a{color:#176449}</style><main><h1>'+escape(title)+'</h1>'+''.join('<p>'+escape(t)+'</p>' for t in paras)+'<p><a href="'+escape(url)+'">Abrir relatório em PDF</a> · <a href="'+base+'validacao/validacao.html">Validação</a></p></main></html>')
def caption(d):
    o=d['civil']['occupancy']
    return f"Dia civil 00:00–{d['cutoff']}. Ocupação média durante a abertura {'–'.join(d['opening'])}: {fmt(opening_mean(d))}. Pico total: {fmt(o['peak'])} pessoas"+(f" às {o['peakTime']}" if o.get('peakTime') else '')+'.'
def dwell_text(d):
    v=d['visitors']
    return ('Permanência média observada: '+fmt(v['dwellMinutes'])+' minutos.') if v.get('dwellMinutes') is not None else 'A permanência e as visitas de público requerem observações independentes.'
def staff_text(d):
    s=d['workers'];return ('Efetivo médio presente: '+fmt(s['value'])+'.') if s.get('value') is not None else 'Trabalhadores e visitantes podem contribuir para a ocupação.'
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
def day_report(d, review, series, cumulative, spatial):
    day = d['date']
    script = 'pdf_inicial.mjs' if day < '2026-12-10' else 'pdf_afluencia.mjs'
    target = root/'pdf'/f'relatorio_{day}.pdf'
    subprocess.run(['node', root/script, day, target], check=True)
    return title_date(day)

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
    out.append('<p><a href="metaheuristicas.html">Teste das metaheurísticas de calibração</a></p><p><a href="indicadores.json">Indicadores e cenários em JSON</a></p></main></html>')
    (audit / 'validacao.html').write_text('\n'.join(out))

def render():
    audit=root/'validacao'
    if not (audit/'validacao.md').is_file():raise RuntimeError('Relatório de validação obrigatório')
    validation_html(audit)
    doc=json.loads((audit/'indicadores.json').read_text());days=doc['days']; assert days and days==sorted(days,key=lambda d:d['date'])
    spatial=json.loads((root.parent/'dados/spatial-v3.json').read_text())
    cumulative=0
    for d in days:
        day=d['date']
        path=root.parent/d['source']
        series=json.loads(path.read_text())
        hashed=hashlib.sha256(json.dumps(series,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()
        if hashed!=d['sourceSha256']:raise ValueError('Série alterada desde a validação: '+day)
        public=root/'dados'/('serie_'+day+'.json')
        if path.resolve()!=public.resolve():shutil.copyfile(path,public)
        visits=d['civil']['visits']; cumulative=cumulative+visits if cumulative is not None and visits is not None else None
        title=day_report(d,doc['reviewDate'],series,cumulative,spatial);url=base+'pdf/relatorio_'+day+'.pdf';o=d['civil']['occupancy'];v=d['civil']
        card=dict(dia=day,titulo=title,parcial=bool(d.get('partial',d['stage'].startswith('D+0'))),ate=d['cutoff'],visitas_central=v.get('visits'),visitas_desde_inicio=cumulative,periodo='00:00–'+d['cutoff'],min=(v.get('independentVisitsRange') or [None,None])[0],max=(v.get('independentVisitsRange') or [None,None])[1],pico=o['peak'],hora_pico=o.get('peakTime'),resumo=caption(d)+' Equivalentes civis de permanência: '+fmt(v['stayEquivalents']['central'])+'.',url_pdf=url,url_vista=base+'m/'+day+'.html',calibracao=d['stage'],versao=d['revision'])
        card['equivalentes']={k:v['stayEquivalents'][k] for k in ('central','min','max')}
        card['arquivo']=d['legacy']
        original = day <= '2026-12-09'
        headline = dict(visitas=d['legacy']['visits'] if original else d['openingStayEquivalents']['central'],
                        pico=d['legacy']['peak'] if original else d['occupancy']['peak'],
                        horaPico=d['legacy']['peakTime'] if original else d['occupancy']['peakTime'],
                        media=d['legacy']['mean'] if original else opening_mean(d),
                        origem='Diário original' if original else 'Série Supabase',
                        periodo='–'.join(d['opening']))
        card['destaque']=headline
        card['resumo']=(f"{headline['origem']} · abertura {headline['periodo']}. "
                        f"Visitas estimadas pelo modelo: {fmt(headline['visitas'])}. "
                        f"Pico de {fmt(headline['pico'])} pessoas às {fmt(headline['horaPico'])}. "
                        f"Ocupação média: {fmt(headline['media'])} pessoas.")
        if original:
            card['resumo']+=f" Reprocessamento Supabase no mesmo horário: pico {fmt(d['occupancy']['peak'])}, média {fmt(opening_mean(d))}."
        elif card['parcial']:
            card['resumo']+=f" Série parcial até às {d['cutoff']}."
        writejson(cards/(day+'.json'),card)
        for directory in ['m','cartao']:html(root/directory/(day+'.html'),title,[card['resumo'],coverage(d)+' '+measured_coverage(d),staff_text(d),dwell_text(d)],url)
        for prefix in ['relatorio_','detalhe_']:
            old=root/'r'/(prefix+day+'.html')
            if old.exists():html(old,title,[card['resumo'],coverage(d)+' '+measured_coverage(d)],url)
    for key,subset,target,short in [('acumulado',days,'acumulado','Relatório global de afluência'),('global',days[:5],'global','Histórico de 5 a 9 de dezembro')]:
        url=base+'pdf/relatorio_'+target+'.pdf'
        cover_rows=[]
        for d in subset:
            if d['date'] <= '2026-12-09':
                peak,mean=d['legacy']['peak'],d['legacy']['mean']
                visits,when,method=d['legacy']['visits'],d['legacy']['peakTime'],'Diário original'
            else:
                visits,mean=d['openingStayEquivalents']['central'],opening_mean(d)
                peak,when,method=d['occupancy']['peak'],d['occupancy']['peakTime'],'Série Supabase'
            cover_rows.append((d['date'][8:]+'/12',visits,mean,peak,when,method))
        story=[para('Visitas e média durante o horário de abertura. Cada linha reproduz a capa do respetivo diário. O pico e a média referem-se à mesma janela de abertura.'),tab(['Dia','Visitas estimadas','Média na abertura','Pico','Hora','Origem'],cover_rows,[17,33,23,23,22,54]),Spacer(1,10),para('Visitas e pessoas únicas',15,'News'),para('A exposição em pessoas·minuto mede o uso do espaço. A conversão em entradas de visitantes depende de pessoal presente, ocupação inicial e final e duração das visitas. O relatório diário indica a evidência disponível.')];story += [para('Leitura espacial',15,'News'),para('Sete zonas são atribuídas pelo modelo. Os postos 01 e 02 acompanham o mercado. Presépio, rulotes, árvore, bosque e coreto têm funções e padrões de permanência distintos. Os raios nominais de cobertura variam entre 10 e 20 m. Os círculos podem sobrepor-se. A soma das zonas corresponde à ocupação estimada do recinto. Os equipamentos não contam passagens direcionais nas entradas e saídas.'),
          para('Revisão municipal',15,'News'),para('Em 14/12, 4 651 pessoas·minuto ÷ 45 min ÷ 1,15 deram 89,87, arredondado para 90. O pico de 143 ocorreu às 13h04. O primeiro valor era um equivalente de permanências completas num período parcial. O segundo media ocupação simultânea de visitantes e equipas.' if key=='acumulado' else 'Os dias 5 a 9 são reavaliados segundo os mesmos conceitos populacionais dos diários seguintes.')]
        civil_peaks=[d['civil']['occupancy']['peak'] for d in subset if d['civil']['occupancy']['peak'] is not None]
        total_visits=sum(d['civil']['visits'] for d in subset) if all(d['civil']['visits'] is not None for d in subset) else None
        eq=sum_equivalents(d['civil']['stayEquivalents'] for d in subset)
        groups=[]
        for name,label in [('Diário original','Diários originais · 5–9/12'),('Série Supabase','Modelo de visitas por permanência')]:
            values=[row[1] for row in cover_rows if row[-1]==name and row[1] is not None]
            if values:groups.append((label,fmt(sum(values)),'Soma das estimativas na abertura · '+('5 a 9/12' if name=='Diário original' else '10/12 até ao corte. Inclui equipas.')))
        story.insert(0,metrics(groups,para))
        story.insert(0,para(f"{int(subset[0]['date'][-2:])} a {int(subset[-1]['date'][-2:])} de dezembro de 2026 · Até às {subset[-1]['cutoff']} · Hora de Lisboa"))
        archived=[d['legacy'] for d in subset if d['legacy']['visits'] is not None]
        if archived:
            story.insert(2,para('Estimativa publicada à data: '+fmt(sum(a['visits'] for a in archived))+' ('+fmt(sum(a['min'] for a in archived))+' a '+fmt(sum(a['max'] for a in archived))+'). Os cortes e os métodos de cada edição constam da tabela de arquivo.'))
        if key=='acumulado':story.append(para('Em 13/12, 101 648 pessoas·minuto entre as 10h00 e as 18h59, divididos por 45 e por 1,15, deram 1 964 equivalentes. O cálculo original juntava público e equipas e pressupunha a mesma duração. O volume de entradas de visitantes continua dependente de observação independente.'))
        opening_eq=sum_equivalents(d['openingStayEquivalents'] for d in subset)
        story.append(para('Reprocessamento uniforme pela exposição',17,'News'))
        story.append(para('Em todos os minutos do período, a exposição corresponde a '+fmt(eq['central'])+' permanências equivalentes (cenários: '+fmt(eq['min'])+' a '+fmt(eq['max'])+'). Apenas na abertura: '+fmt(opening_eq['central'])+'. Este cálculo usa uma permanência convencional de 45 minutos e fator 1,15; inclui equipas e não identifica entradas individuais.'))

        archive=[d for d in subset if d['legacy']['visits'] is not None]
        if archive:
            story += [para('Estimativas publicadas à data',17,'News'),para('Dias 5 a 9: reconstruções históricas dos cartões. Nos diários posteriores, o valor publicado convertia a exposição da abertura em permanências de 45 minutos com um fator de 1,15. Os limites pertencem às edições originais.'),
                      tab(['Dia','Estimativa original','Intervalo original','Pico original','Corte do arquivo'],[(d['date'],d['legacy']['visits'],fmt(d['legacy']['min'])+'–'+fmt(d['legacy']['max']),d['legacy']['peak'],d['legacy']['cutoff'] or 'Arquivo diário') for d in archive],[33,36,35,28,40]),
                      para('Soma publicada nos cartões de referência: '+fmt(sum(d['legacy']['visits'] for d in archive))+'. Soma dos limites: '+fmt(sum(d['legacy']['min'] for d in archive))+' a '+fmt(sum(d['legacy']['max'] for d in archive))+'. As datas e os cortes acima definem este total histórico.')]
        observation = json.loads((audit / 'fontes/cobertura_recepcao.json').read_text())['days']['2026-12-09']['openingObservation']
        story.append(para(f"A calibração geral do modelo começou a 9 de dezembro. Nesse dia, seis postos mediram simultaneamente em {observation['minutesByNumberOfStations']['6']} dos {observation['lengthThroughCutoff']} minutos de abertura."))
        story += [para('Estabilidade da série',15,'News'),
                  para(f"Na abertura, foram identificados {sum(d['stability']['opening']['count'] for d in subset)} saltos em {sum(d['stability']['opening']['compared'] for d in subset)} pares consecutivos. Os diários discriminam as transições por data. O teste utiliza 20% da ocupação anterior e admite um passo mínimo de uma pessoa.")]
        from capa_global import original_cover
        with TemporaryDirectory() as tmp:
            appendix=Path(tmp)/'anexo.pdf'
            writepdf(appendix,short,story)
            page_count=len(subprocess.check_output(['pdftotext','-layout',appendix,'-']).split(b'\f'))-1
            cover=Path(tmp)/'capa.pdf'
            original_cover(cover,root,subset,cover_rows,short,page_count,key=='acumulado')
            subprocess.run(['pdfunite',cover,appendix,pdf/f'relatorio_{target}.pdf'],check=True)
        peaks=[d for d in subset if d['civil']['occupancy']['peak'] is not None];best=max(peaks,key=lambda d:d['civil']['occupancy']['peak']) if peaks else None
        summary = (f"De {subset[0]['date'][8:]}/12 a {subset[-1]['date'][8:]}/12, até às {subset[-1]['cutoff']} de Lisboa, "
                   f"a série do dia civil corresponde a {fmt(eq['central'])} equivalentes de permanência. "
                   f"Durante o horário oficial foram {fmt(opening_eq['central'])}. O cálculo inclui público e equipas.")
        if archived:
            summary += f" A soma dos valores nas edições originais foi {fmt(sum(row['visits'] for row in archived))}."
        card=dict(dia=key,titulo=short,visitas_central=total_visits,min=None,max=None,pico=best['civil']['occupancy']['peak'] if best else None,hora_pico=best['civil']['occupancy']['peakTime'] if best else None,dia_pico=best['date'] if best else None,resumo=summary,url_pdf=url,url_vista=base+('acumulado.html' if key=='acumulado' else 'resumo.html'))
        card['equivalentes']={k:eq[k] for k in ('central','min','max')}
        writejson(cards/(key+'.json'),card);html(root/('acumulado.html' if key=='acumulado' else 'resumo.html'),short,[card['resumo']],url)
        if key=='global':html(root/'r/relatorio_global.html',short,[card['resumo']],url)
    with TemporaryDirectory() as tmp:
        output=Path(tmp)/'global.pdf'
        subprocess.run(['pdfunite',pdf/'relatorio_acumulado.pdf',*[pdf/f"relatorio_{d['date']}.pdf" for d in days],output],check=True)
        output.replace(pdf/'relatorio_completo.pdf')
if __name__=='__main__':render()
