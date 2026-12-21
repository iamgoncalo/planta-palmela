"""Public municipal reports derived only from the audited daily indicator set."""
from afluencia_publica import daily_volume, pico_publico
from sintese_publica import resumo_diario
import os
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
    return f"Dia civil 00:00–{d['cutoff']}. Ocupação média durante a abertura {'–'.join(d['opening'])}: {fmt(opening_mean(d))}. Pico total: {fmt(o['peak'])} pessoas"+(f" · {o.get('peakLabel',o['peakTime'])}" if o.get('peakTime') else '')+'.'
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
def day_report(d, summary):
    day = d['date']
    script = 'pdf_inicial.mjs' if day < '2026-12-10' else 'pdf_afluencia.mjs'
    target = root/'pdf'/f'relatorio_{day}.pdf'
    if day<'2026-12-20' and day!='2026-12-16':
        shutil.copyfile(root/'arquivo'/'edicao-1130'/'pdf'/target.name,target)
        return title_date(day)
    subprocess.run(['node', root/script, day, target], check=True,
                   env={**os.environ, 'PALMELA_DAILY_SUMMARY': json.dumps(summary, ensure_ascii=False)})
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
    out.append('<p><a href="camara.html">Validação municipal e protocolo de visita</a> · <a href="ocultacao.html">Ensaio de reconstrução por zona</a></p><p><a href="metaheuristicas.html">Teste das metaheurísticas de calibração</a></p><p><a href="indicadores.json">Indicadores e cenários em JSON</a></p></main></html>')
    (audit / 'validacao.html').write_text('\n'.join(out))

def visits_by_dwell(day):
    exposure = day['occupancy']['personMinutes']
    return (exposure*4+206)//207 if day['coverage']['minutes'] and exposure is not None else None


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
        d['publicVolume'] = daily_volume(day, series['minutos'])
        peak, peak_time, peak_source = pico_publico(d)
        frozen=root/'arquivo'/'edicao-1130'/'cartao'/(day+'.json')
        summary = '' if (day!='2026-12-20' and frozen.exists()) else resumo_diario(d, d['publicVolume']['central'], peak, peak_time, series['minutos'])
        if series.get('estimativa'): summary='Das 14h43 às 23h59 usou-se o perfil do domingo anterior. '+summary
        if series.get('incidente'): summary=series['incidente']+' '+summary
        if (day!='2026-12-20' and frozen.exists()):
            old=json.loads(frozen.read_text())
            assert (old['dia'],old['afluencia']['central'],old['pico'])==(day,d['publicVolume']['central'],peak)
            summary=old['resumo']
        title=day_report(d, dict(attendance=d['publicVolume']['central'], summary=summary, peak=peak, time=peak_time));url=base+'pdf/relatorio_'+day+'.pdf';o=d['civil']['occupancy'];v=d['civil']
        card=dict(dia=day,titulo=title,parcial=bool(d.get('partial',d['stage'].startswith('D+0'))),ate=d['cutoff'],visitas_central=v.get('visits'),visitas_desde_inicio=cumulative,periodo='00:00–'+d['cutoff'],min=(v.get('independentVisitsRange') or [None,None])[0],max=(v.get('independentVisitsRange') or [None,None])[1],pico=o['peak'],hora_pico=o.get('peakTime'),resumo=caption(d)+' Equivalentes civis de permanência: '+fmt(v['stayEquivalents']['central'])+'.',url_pdf=url,url_vista=base+'m/'+day+'.html',calibracao=d['stage'],versao=d['revision'])
        card['equivalentes']={k:v['stayEquivalents'][k] for k in ('central','min','max')}
        card['afluencia']=d['publicVolume']
        card['arquivo']=d['legacy']
        card.update(pico=peak, hora_pico=peak_time, origem_pico=peak_source)
        headline = dict(visitas=v['visits'], equivalentes=v['stayEquivalents']['central'],
                        pico=peak, horaPico=peak_time, origemPico=peak_source, media=o['mean'],
                        origem='Ajuste manual' if series.get('ajusteManual') else 'Reconstrução parcial' if series.get('estimativa') else 'Série Supabase', periodo='00:00–'+d['cutoff'])
        card['destaque']=headline
        card['abertura']=dict(equivalentes=d['openingStayEquivalents']['central'], pico=d['occupancy']['peak'],
                              media=d['occupancy']['mean'], horaPico=d['occupancy'].get('peakLabel',d['occupancy']['peakTime']),
                              periodo='–'.join(d['opening']), corte=d['cutoff'])
        card['resumo'] = summary
        if series.get('estimativa'): card['estimativa']=series['estimativa']
        writejson(cards/(day+'.json'),card)
        sections=[f"Afluência aproximada em todo o Largo · {fmt(d['publicVolume']['central'])} presenças.", summary]
        for directory in ['m','cartao']:html(root/directory/(day+'.html'),title,sections,url)
        for prefix in ['relatorio_','detalhe_']:
            old=root/'r'/(prefix+day+'.html')
            if old.exists():html(old,title,sections,url)
    for key,subset,target,short in [('acumulado',days,'acumulado','Relatório global de afluência'),('global',days,'global','Relatório global')]:   # auditoria 16/12 (ponto 8): cobre 05/12 até ao corte atual
        url=base+'pdf/relatorio_'+target+'.pdf'
        cover_rows=[]
        for d in subset:
            civil=d['civil']
            occupancy=civil['occupancy']
            cover_rows.append((d['date'][8:]+'/12',d['publicVolume']['central'],occupancy['mean'],   # auditoria 16/12: afluência (a mesma da página 1 de cada diário)
                               *pico_publico(d)))
        from capa_global import original_cover
        original_cover(pdf/f'relatorio_{target}.pdf',root,subset,cover_rows,short,0,key=='acumulado')
        totals=[f"{subset[0]['date'][8:]}/12 a {subset[-1]['date'][8:]}/12 às {subset[-1]['cutoff']}. Ocupação do Largo durante o período."]
        best = max((r for r in cover_rows if r[3] is not None),key=lambda r:r[3],default=None)
        if best:
            totals.append(f"Pico de {fmt(best[3])} pessoas em {best[0]} às {best[4]}.")
        eq=sum_equivalents(d['civil']['stayEquivalents'] for d in subset)
        total_visits=sum(d['civil']['visits'] for d in subset) if all(d['civil']['visits'] is not None for d in subset) else None
        card=dict(dia=key,titulo=short,visitas_central=total_visits,min=None,max=None,pico=best[3] if best else None,hora_pico=best[4] if best else None,dia_pico=next((d['date'] for d,r in zip(subset,cover_rows) if r is best),None),resumo=' '.join(totals),url_pdf=url,url_vista=base+('acumulado.html' if key=='acumulado' else 'resumo.html'))
        volume=sum_equivalents(d['publicVolume'] for d in subset)
        card['afluencia']=volume
        card['resumo']=f"{fmt(volume['central'])} permanências aproximadas de todas as idades. "+card['resumo']
        card['equivalentes']={k:eq[k] for k in ('central','min','max')}
        if any(x.get('date')=='2026-12-20' for x in subset): card['resumo']+=' Inclui o ajuste manual de 20/12 de 633 para 443 permanências.'
        writejson(cards/(key+'.json'),card);html(root/('acumulado.html' if key=='acumulado' else 'resumo.html'),short,[card['resumo']],url)
        if key=='global':html(root/'r/relatorio_global.html',short,[card['resumo']],url)
    with TemporaryDirectory() as tmp:
        output=Path(tmp)/'global.pdf'
        subprocess.run(['pdfunite',pdf/'relatorio_acumulado.pdf',*[pdf/f"relatorio_{d['date']}.pdf" for d in days],output],check=True)
        output.replace(pdf/'relatorio_completo.pdf')
if __name__=='__main__':render()
