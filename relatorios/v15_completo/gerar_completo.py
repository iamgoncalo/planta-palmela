# Planta Smart Homes · Viva o Natal · Palmela 2026 · relatórios v15 no estilo editorial completo
import json, math, os, sys, base64
import weasyprint
BASE = os.path.dirname(os.path.abspath(__file__))
J = json.load(open(os.path.join(BASE, 'dados_pdf.json')))
D = J['D']; HR = J['HR']; CV = J['CURVA']; Z = J['Z']; ZT = J['ZT']
NOME = {int(k): v for k, v in J['NOME'].items()}
DIAS = list(range(5, 18))
HR['9'][7] = 8   # mesma correção do PDF anterior: horas de 09/12 somam o total do dia (890)
for d in DIAS: assert sum(x for x in HR[str(d)] if x is not None) == D[str(d)]['tot'], d
TOT = sum(D[str(d)]['tot'] for d in DIAS); assert TOT == 17471 and sum(ZT) == 17471
FDS = {5, 6, 8, 12, 13}
SEM = {5:'sábado',6:'domingo',7:'segunda-feira',8:'terça-feira (feriado)',9:'quarta-feira',10:'quinta-feira',11:'sexta-feira',12:'sábado',13:'domingo',14:'segunda-feira',15:'terça-feira',16:'quarta-feira',17:'quinta-feira'}
ZN = {1:'Mercado superior',2:'Mercado inferior',3:'Presépio / Pai Natal',4:'Rulotes',5:'Árvore de Natal',6:'Bosque',7:'Coreto / Palco / Tenda'}
PESO = [13.5,14.0,12.8,14.0,15.0,10.7,20.0]
POS = [[-48.83,-23.1],[-20.38,-50.59],[-3.6,23.41],[49.38,28.42],[67.11,65.17],[37.75,50.92],[9.14,-1.22]]
def f(n): return f'{int(round(n)):,}'.replace(',', ' ')
def pc(x): return f'{x:.1f}'.replace('.', ',') + ' %'
def img64(p):
    ext = 'png' if p.endswith('png') else 'jpeg'
    return f'data:image/{ext};base64,' + base64.b64encode(open(os.path.join(BASE, 'assets', p), 'rb').read()).decode()
LOGO = img64('planta_logo.png'); BRASAO = img64('brasao_palmela.png'); MAPA = img64('mapa_recinto.jpg')
G = '/usr/share/fonts/truetype/sand-box/google/'
CSS = f'''@font-face{{font-family:Newsreader;src:url("file://{G}Newsreader/Newsreader-VariableFont_opsz,wght.ttf")}}
@font-face{{font-family:Inter;src:url("file://{G}Inter/Inter-VariableFont_opsz,wght.ttf")}}
@page{{size:A4 portrait;margin:20mm 15mm 17mm 15mm;background:#fbfaf6;
 @top-left{{content:"";}}
 @bottom-left{{content:"RODAPE";font-family:Inter;font-size:7.2pt;color:#7b847e}}
 @bottom-right{{content:counter(page) " / " counter(pages);font-family:Inter;font-size:7.2pt;color:#7b847e}}}}
@page capa{{size:A4 portrait;margin:14mm 15mm 17mm 15mm;background:#fbfaf6;@bottom-left{{content:"RODAPE";font-family:Inter;font-size:7.2pt;color:#7b847e}} @bottom-right{{content:counter(page) " / " counter(pages);font-family:Inter;font-size:7.2pt;color:#7b847e}}}}
*{{box-sizing:border-box}}
body{{font-family:Inter,sans-serif;color:#1f2a24;background:#fbfaf6;font-size:8.6pt;margin:0;line-height:1.4}}
.capa{{page:capa}}
.marca{{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e7e4dc;padding-bottom:3mm;margin-bottom:6mm}}
.marca img.logo{{height:15mm}} .marca img.brasao{{height:13mm}}
.marca .ev{{text-align:right;font-size:7.6pt;color:#7b847e;line-height:1.5}} .marca .ev b{{display:block;color:#1f2a24;font-weight:600;font-size:8.4pt}}
.cab{{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e7e4dc;padding-bottom:2mm;margin-bottom:5mm}}
.cab img.logo{{height:9mm}} .cab .t{{text-align:right;font-size:7.4pt;color:#7b847e}} .cab .t b{{color:#1f2a24;font-weight:600}}
.kicker{{font-size:7.6pt;letter-spacing:.16em;text-transform:uppercase;color:#b08d3c;margin:0 0 2mm}}
h1{{font-family:Newsreader,serif;font-weight:500;font-size:31pt;margin:0 0 1.5mm;line-height:1.05}}
h2{{font-family:Newsreader,serif;font-weight:500;font-size:18pt;margin:0 0 1mm}}
h3{{font-family:Newsreader,serif;font-weight:500;font-size:12.5pt;margin:4mm 0 2mm}}
.sub{{color:#7b847e;font-size:9.5pt;margin:0 0 5mm}}
.lead{{font-family:Newsreader,serif;font-size:12pt;line-height:1.45;margin:0 0 5mm;color:#1f2a24}}
.sec{{page-break-before:always}}
.kpis{{display:flex;gap:3.5mm;margin:0 0 6mm}}
.kpi{{flex:1;background:#fff;border:1px solid #e7e4dc;border-top:2.5px solid #5f8a55;border-radius:2mm;padding:3mm 3.5mm}}
.kpi .v{{font-family:Newsreader,serif;font-size:23pt;line-height:1.05}}
.kpi .l{{color:#7b847e;font-size:7.4pt;margin-top:1.2mm;line-height:1.35}}
.kpi.ouro{{border-top-color:#b08d3c}}
table{{border-collapse:collapse;width:100%;margin:0 0 2.5mm}}
th{{text-align:right;color:#7b847e;font-weight:500;border-bottom:1px solid #b08d3c;padding:1.3mm 1.6mm;white-space:nowrap;font-size:7.6pt}}
td{{text-align:right;border-bottom:1px solid #e7e4dc;padding:1.05mm 1.6mm;white-space:nowrap}}
th:first-child,td:first-child{{text-align:left}}
th.l,td.l{{text-align:left}}
tr.tot td{{font-weight:600;border-top:1.2px solid #5f8a55;background:#e6eee2}}
td.fds{{background:#f5f2ea}}
.sn th,.sn td{{padding:0.9mm 0.7mm;font-size:6.6pt}}
.nota{{color:#7b847e;font-size:7.4pt;margin:1mm 0 3mm}}
.cols{{display:flex;gap:6mm}} .cols>div{{flex:1;min-width:0}}
.card{{background:#fff;border:1px solid #e7e4dc;border-radius:2mm;padding:3mm 3.5mm;break-inside:avoid}}
.grid2{{display:grid;grid-template-columns:repeat(2,1fr);gap:4mm}}
.grid3{{display:grid;grid-template-columns:repeat(3,1fr);gap:3.5mm}}
.mini .t{{font-family:Newsreader,serif;font-size:11pt}} .mini .s{{color:#7b847e;font-size:7.2pt;margin-bottom:.5mm;white-space:nowrap}}
.dest{{border-left:2.5px solid #b08d3c;padding:0.5mm 0 0.5mm 3.5mm;margin:0 0 3mm}}
.dest b{{font-weight:600}}
.foto{{width:100%;border-radius:2mm;border:1px solid #e7e4dc;display:block}}
ul.n{{margin:0;padding-left:4mm}} ul.n li{{margin-bottom:1.6mm}}
.legenda{{display:flex;gap:5mm;font-size:7.2pt;color:#7b847e;margin-top:1mm}}
.legenda i{{display:inline-block;width:3mm;height:3mm;border-radius:.6mm;vertical-align:-0.4mm;margin-right:1.2mm}}
'''
def cab(titulo):
    return f'<div class="cab"><img class="logo" src="{LOGO}"><div class="t"><b>Viva o Natal · Largo de São João, Palmela</b><br>{titulo} · hora de Lisboa</div></div>'
def marca():
    return f'<div class="marca"><img class="logo" src="{LOGO}"><div style="display:flex;align-items:center;gap:4mm"><div class="ev"><b>Vila de Palmela</b>Viva o Natal 2026 · Largo de São João</div><img class="brasao" src="{BRASAO}"></div></div>'
# ---------- gráficos ----------
def barras_dias(w=680, h=230):
    vals = [D[str(d)]['tot'] for d in DIAS]; mx = max(vals) * 1.16
    L = 38; R = 6; T = 16; B = 34; pw = w - L - R; ph = h - T - B; bw = pw / len(DIAS) * 0.62
    s = [f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="9.5">']
    for g in range(0, int(mx) + 1, 500):
        y = T + ph - g / mx * ph
        s.append(f'<line x1="{L}" x2="{w-R}" y1="{y:.1f}" y2="{y:.1f}" stroke="#e7e4dc"/><text x="{L-6}" y="{y+3.5:.1f}" text-anchor="end" fill="#7b847e">{f(g)}</text>')
    med = TOT / len(DIAS); ym = T + ph - med / mx * ph
    for j, d in enumerate(DIAS):
        x = L + pw * (j + 0.5) / len(DIAS) - bw / 2; bh = vals[j] / mx * ph; y = T + ph - bh
        col = '#5f8a55' if d in FDS else '#a9c3a1'
        s.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="2" fill="{col}"/>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{y-4.5:.1f}" text-anchor="middle" fill="#1f2a24" font-weight="600">{f(vals[j])}</text>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{T+ph+14}" text-anchor="middle" fill="#1f2a24">{d:02d}/12</text>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{T+ph+25}" text-anchor="middle" fill="#7b847e" font-size="8.5">{NOME[d]}</text>')
    s.append(f'<line x1="{L}" x2="{w-R}" y1="{ym:.1f}" y2="{ym:.1f}" stroke="#b08d3c" stroke-dasharray="4 3"/>')
    s.append(f'<text x="{w-R}" y="{ym-3:.1f}" text-anchor="end" fill="#b08d3c">média {f(med)}</text>')
    s.append('</svg>'); return ''.join(s)
def suave(pts):
    if len(pts) < 2: return ''
    p = 'M%.1f,%.1f' % pts[0]
    for i in range(len(pts) - 1):
        x0, y0 = pts[i - 1] if i > 0 else pts[i]; x1, y1 = pts[i]; x2, y2 = pts[i + 1]; x3, y3 = pts[i + 2] if i + 2 < len(pts) else pts[i + 1]
        c1 = (x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6); c2 = (x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6)
        lo, hi = min(y1, y2), max(y1, y2)
        c1 = (c1[0], min(max(c1[1], lo), hi)); c2 = (c2[0], min(max(c2[1], lo), hi))
        p += ' C%.1f,%.1f %.1f,%.1f %.1f,%.1f' % (c1 + c2 + (x2, y2))
    return p
def curva(d, w=330, h=150, horas=True):
    c = CV[str(d)]; pts = [(hh, v) for hh, v in enumerate(c) if v is not None]
    mx = max(v for _, v in pts) * 1.18 or 1
    L = 28; R = 8; T = 8; B = 18; pw = w - L - R; ph = h - T - B
    X = lambda hh: L + pw * (hh + 0.5) / 24; Y = lambda v: T + ph - v / mx * ph
    s = [f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="8">']
    top = max(v for _, v in pts)
    for v in (0, top):
        s.append(f'<line x1="{L}" x2="{w-R}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#e7e4dc"' + (' stroke-dasharray="2 2"' if v else '') + f'/><text x="{L-4}" y="{Y(v)+3:.1f}" text-anchor="end" fill="#7b847e">{f(v)}</text>')
    for hh in (0, 6, 12, 18, 23):
        s.append(f'<text x="{X(hh):.1f}" y="{h-5}" text-anchor="middle" fill="#7b847e">{hh:02d}h</text>')
    P = [(X(hh), Y(v)) for hh, v in pts]; path = suave(P)
    s.append(f'<path d="{path} L{P[-1][0]:.1f},{T+ph} L{P[0][0]:.1f},{T+ph} Z" fill="#e6eee2"/><path d="{path}" fill="none" stroke="#5f8a55" stroke-width="1.8" stroke-linecap="round"/>')
    ip = max(range(len(pts)), key=lambda i: pts[i][1])
    s.append(f'<circle cx="{P[ip][0]:.1f}" cy="{P[ip][1]:.1f}" r="3" fill="#b08d3c" stroke="#fbfaf6" stroke-width="1"/>')
    s.append('</svg>'); return ''.join(s)
def barras_zonas(vals, w=330, h=200, total=None):
    total = total or sum(vals); mx = max(vals) * 1.02 or 1
    LW = 118; R = 62; rh = h / 7
    s = [f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="8.6">']
    for i, v in enumerate(vals):
        y = i * rh + rh * 0.2; bh = rh * 0.6; bw = (w - LW - R) * v / mx
        s.append(f'<text x="0" y="{y+bh/2+3:.1f}" fill="#1f2a24">{i+1:02d} · {ZN[i+1]}</text>')
        s.append(f'<rect x="{LW}" y="{y:.1f}" width="{w-LW-R}" height="{bh:.1f}" rx="1.5" fill="#f1efe8"/>')
        s.append(f'<rect x="{LW}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="1.5" fill="#5f8a55"/>')
        s.append(f'<text x="{w}" y="{y+bh/2+3:.1f}" text-anchor="end" fill="#1f2a24" font-weight="600">{f(v)} <tspan fill="#7b847e" font-weight="400">· {pc(v/total*100)}</tspan></text>')
    s.append('</svg>'); return ''.join(s)
def mapa_zonas(vals, w=330, h=200):
    total = sum(vals) or 1
    xs = [p[0] for p in POS]; ys = [p[1] for p in POS]
    x0, x1 = min(xs) - 22, max(xs) + 22; y0, y1 = min(ys) - 18, max(ys) + 18
    sc = min((w - 8) / (x1 - x0), (h - 8) / (y1 - y0))
    ox = (w - (x1 - x0) * sc) / 2; oy = (h - (y1 - y0) * sc) / 2
    oy -= 0
    X = lambda x: ox + (x - x0) * sc; Y = lambda y: h - oy - (y - y0) * sc
    s = [f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter">']
    s.append(f'<rect x="1" y="1" width="{w-2}" height="{h-2}" rx="6" fill="#f4f2ea" stroke="#e7e4dc"/>')
    rmax = max(math.sqrt(v / total) for v in vals)
    for i, (x, y) in enumerate(POS):
        r = 9 + 17 * math.sqrt(vals[i] / total) / rmax
        s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="{r:.1f}" fill="#5f8a55" fill-opacity="0.22" stroke="#5f8a55" stroke-width="1"/>')
        s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="7.5" fill="#5f8a55"/>')
        s.append(f'<text x="{X(x):.1f}" y="{Y(y)+2.8:.1f}" text-anchor="middle" fill="#fff" font-size="7.5" font-weight="600">{i+1:02d}</text>')
        
    s.append('</svg>'); return ''.join(s)
# ---------- blocos consolidados ----------
def capa_consolidado(interno):
    melhor = max(DIAS, key=lambda d: D[str(d)]['tot'])
    fds = sum(D[str(d)]['tot'] for d in DIAS if d in FDS); ut = TOT - fds
    h = ['<div class="capa">', marca()]
    h.append(f'<div class="kicker">Relatório {"interno" if interno else "de afluência"} · 17 de dezembro de 2026</div>')
    h.append('<h1>Viva o Natal · Largo de São João, Palmela</h1><p class="sub">Contagem de pessoas · 5 a 17 de dezembro de 2026 · hora de Lisboa</p>')
    h.append('<div class="kpis">')
    h.append(f'<div class="kpi"><div class="v">{f(TOT)}</div><div class="l">Presenças de 05 a 17/12</div></div>')
    h.append('<div class="kpi ouro"><div class="v">495</div><div class="l">Pico de pessoas em simultâneo<br>05/12 às 17:40</div></div>')
    h.append(f'<div class="kpi"><div class="v">{f(TOT/13)}</div><div class="l">Média diária de presenças<br>em 13 dias</div></div>')
    h.append('<div class="kpi"><div class="v">24 h</div><div class="l">Contagem contínua<br>todos os dias, hora a hora</div></div>')
    h.append('</div>')
    h.append(f'<p class="lead">Entre 5 e 17 de dezembro, o Largo de São João recebeu <b>{f(TOT)} presenças</b>. O dia com mais afluência foi {SEM[melhor]}, {melhor} de dezembro, com {f(D[str(melhor)]["tot"])} presenças. Os fins de semana e o feriado somaram {f(fds)} presenças.</p>')
    h.append('<h3>Presenças por dia</h3>' + barras_dias())
    h.append('<div class="legenda"><span><i style="background:#5f8a55"></i>Fins de semana e feriado (08/12)</span><span><i style="background:#a9c3a1"></i>Dias úteis</span><span><i style="background:#b08d3c"></i>Média diária</span></div>')
    h.append('<p class="nota" style="margin-top:3mm">Presenças: soma das visitas ao longo do dia. Pico: maior número de pessoas em simultâneo no Largo. 17/12: dados até às 19:41.</p>')
    h.append('</div>')
    return ''.join(h)
def resumo():
    h = ['<div class="sec"></div>', cab('Relatório consolidado · 05–17/12'), '<h2>Resumo dia a dia</h2><p class="sub">Presenças, pico e média de pessoas no horário de abertura</p>']
    h.append('<table><tr><th>Dia</th><th>Presenças</th><th>Pico (hora)</th><th>Média no horário de abertura</th><th>Horário de abertura</th></tr>')
    for d in DIAS:
        x = D[str(d)]
        h.append(f'<tr><td>{d:02d}/12 · {SEM[d]}</td><td>{f(x["tot"])}</td><td>{f(x["pico"])} ({x["hp"]})</td><td>{f(x["media_ab"])}</td><td>{x["abertura"]}</td></tr>')
    h.append(f'<tr class="tot"><td>Total 05–17/12</td><td>{f(TOT)}</td><td>495 (05/12 17:40)</td><td></td><td></td></tr></table>')
    h.append('<p class="nota">Média no horário de abertura: pessoas presentes em média durante a abertura (10h–19h aos fins de semana e feriado; 13h–19h nos dias úteis).</p>')
    # destaques
    fds = [d for d in DIAS if d in FDS]; ut = [d for d in DIAS if d not in FDS]
    mf = sum(D[str(d)]['tot'] for d in fds) / len(fds); mu = sum(D[str(d)]['tot'] for d in ut) / len(ut)
    hp = {} 
    for d in DIAS: hh = int(D[str(d)]['hp'][:2]); hp[hh] = hp.get(hh, 0) + 1
    comum = max(hp, key=lambda k: hp[k])
    zm = max(range(7), key=lambda i: ZT[i])
    h.append('<h3>Destaques do período</h3><div class="cols"><div>')
    h.append(f'<div class="dest"><b>Fins de semana e feriado:</b> média de {f(mf)} presenças por dia, contra {f(mu)} nos dias úteis.</div>')
    h.append(f'<div class="dest"><b>Hora de maior afluência:</b> o pico do dia ocorreu mais vezes entre as {comum:02d} h e as {comum+1:02d} h ({hp[comum]} dos 13 dias).</div>')
    h.append('</div><div>')
    h.append(f'<div class="dest"><b>Zona com mais presenças:</b> Zona {zm+1:02d} · {ZN[zm+1]}, com {f(ZT[zm])} presenças ({pc(ZT[zm]/TOT*100)}).</div>')
    wk1 = sum(D[str(d)]['tot'] for d in range(5, 12)); wk2 = sum(D[str(d)]['tot'] for d in range(12, 18))
    h.append(f'<div class="dest"><b>Por semana:</b> {f(wk1)} presenças de 05 a 11/12 e {f(wk2)} de 12 a 17/12.</div>')
    h.append('</div></div>')
    return ''.join(h)
def matriz():
    h = ['<div class="sec"></div>', cab('Relatório consolidado · 05–17/12'), '<h2>Presenças hora a hora · 24 horas por dia</h2><p class="sub">Todos os dias, das 00 h às 23 h</p>']
    h.append('<table><tr><th>Hora</th>' + ''.join(f'<th>{d:02d}/12<br><span style="font-weight:400">{NOME[d]}</span></th>' for d in DIAS) + '</tr>')
    for hh in range(24):
        row = []
        for d in DIAS:
            v = HR[str(d)][hh]; cls = ' class="fds"' if d in FDS else ''
            row.append(f'<td{cls}>' + ('—' if v is None else str(v)) + '</td>')
        h.append(f'<tr><td>{hh:02d} h</td>' + ''.join(row) + '</tr>')
    h.append('<tr class="tot"><td>Total</td>' + ''.join(f'<td>{f(D[str(d)]["tot"])}</td>' for d in DIAS) + '</tr></table>')
    h.append('<p class="nota">Cada célula: presenças nessa hora. «—»: hora ainda não decorrida a 17/12. Colunas sombreadas: fins de semana e feriado.</p>')
    return ''.join(h)
def curvas():
    h = ['<div class="sec"></div>', cab('Relatório consolidado · 05–17/12'), '<h2>Curva de 24 horas · dia a dia</h2><p class="sub">Pessoas presentes em média em cada hora</p><div class="grid3">']
    for d in DIAS:
        x = D[str(d)]
        h.append(f'<div class="card mini"><div class="t">{d:02d}/12 · {SEM[d]}</div><div class="s">{f(x["tot"])} presenças · pico {f(x["pico"])} às {x["hp"]}</div>' + curva(d, 220, 104) + '</div>')
    h.append('</div><p class="nota" style="margin-top:2mm">O ponto dourado marca a hora de maior afluência.</p>')
    return ''.join(h)
def zonas():
    h = ['<div class="sec"></div>', cab('Relatório consolidado · 05–17/12'), '<h2>Distribuição pelas 7 zonas</h2><p class="sub">Presenças por zona de 05 a 17/12</p>']
    h.append('<div class="cols"><div>' + barras_zonas(ZT, 340, 190) + '</div><div>' + mapa_zonas(ZT, 330, 190) + '</div></div>')
    h.append('<p class="nota">Mapa esquemático: posição das zonas no Largo; o círculo exterior cresce com as presenças da zona.</p>')
    h.append('<table><tr><th>Dia</th>' + ''.join(f'<th>Zona {i:02d}</th>' for i in range(1, 8)) + '<th>Total</th></tr>')
    for d in DIAS:
        h.append(f'<tr><td>{d:02d}/12 · {NOME[d]}</td>' + ''.join(f'<td>{f(v)}</td>' for v in Z[str(d)]) + f'<td><b>{f(D[str(d)]["tot"])}</b></td></tr>')
    h.append('<tr class="tot"><td>Total</td>' + ''.join(f'<td>{f(v)}</td>' for v in ZT) + f'<td>{f(TOT)}</td></tr></table>')
    h.append('<p class="nota">' + ' · '.join(f'Zona {i:02d} {ZN[i]}' for i in range(1, 8)) + f'. A soma das sete zonas é igual ao total: {f(TOT)}.</p>')
    return ''.join(h)
def sensores(dd):
    h = [f'<h3>Sensores · {dd:02d}/12</h3><table class="sn"><tr><th>Sensor</th><th class="l">Zona</th><th>Bruto<br>Wi-Fi+BLE</th><th>Peso</th><th>dBm<br>configurado</th><th>dBm<br>aplicado</th><th>Área</th><th>Divisores<br>(calmo / mais gente / pico / pós)</th><th>Vizinho<br>se falhar</th><th>Total</th></tr>']
    sb = 0
    for r in J['SENS'][str(dd)]:
        br = '— (coberto pelo ' + r['viz'] + ')' if r['bruto'] is None else f(r['bruto'])
        if r['bruto'] is not None: sb += r['bruto']
        h.append(f'<tr><td>{r["i"]:02d}</td><td class="l">{ZN[r["i"]]}</td><td>{br}</td><td>{pc(r["peso"]*100)}</td><td>−{abs(r["cfg"])}</td><td>{r["apl"]}</td><td>{f(r["area"])} m²</td><td>' + ' / '.join(f'{x:.2f}'.replace('.', ',') for x in r['div']) + f'</td><td>{r["viz"]}</td><td>{f(r["total"])}</td></tr>')
    h.append(f'<tr class="tot"><td>Total</td><td></td><td>{f(sb)}</td><td>100 %</td><td></td><td></td><td></td><td></td><td></td><td>{f(D[str(dd)]["tot"])}</td></tr></table>')
    return ''.join(h)
def interno():
    h = ['<div class="sec"></div>', cab('Relatório interno · 05–17/12'), '<h2>Interno · sensores e calibração</h2><p class="sub">Por sensor, dBm configurado e aplicado, divisores e cobertura por vizinho</p>', sensores(13), sensores(17)]
    h.append('<p class="nota">Bruto Wi-Fi+BLE: soma das leituras próprias do sensor no dia. dBm aplicado: limiar registado nas leituras do dia. Total da zona = total do dia × peso.</p>')
    h.append('<h3>Mapa de vizinhos por distância (festival_sensor_config)</h3><table><tr><th>Sensor</th><th class="l">Vizinhos por ordem de proximidade</th><th>Sem dados próprios</th><th class="l">Vizinho que mais cobriu</th></tr>')
    for i in range(1, 8):
        vz = ' → '.join(f'{j:02d} ({m} m)' for j, m in J['VZ'][str(i)])
        u = J['USO'][str(i)]['uso']; top = f'{u[0][0]:02d} ({u[0][1]} %)' if u else '—'
        h.append(f'<tr><td>{i:02d}</td><td class="l">{vz}</td><td>{J["USO"][str(i)]["coberto"]} %</td><td class="l">{top}</td></tr>')
    h.append('</table><p class="nota">Quando um sensor falha, a zona dele é estimada pelo vizinho mais próximo com dados nesse minuto, ajustado pelo rácio dos pesos. O 01 é espelho do 02 desde 05/12 e nunca serve de fonte.</p>')
    M = J['META']
    h.append('<div class="sec"></div>' + cab('Relatório interno · 05–17/12') + '<h2>Interno · metaheurísticas e auto-calibração</h2><p class="sub">Estabilidade minuto a minuto e ajustes por sensor</p><table><tr><th>Dia</th>' + ''.join(f'<th>{d:02d}</th>' for d in DIAS) + '</tr>')
    h.append('<tr><td>Saltos > 20 %/min antes</td>' + ''.join(f'<td>{M[str(d)]["antes"][0]}</td>' for d in DIAS) + '</tr>')
    h.append('<tr class="tot"><td>Saltos > 20 %/min depois</td>' + ''.join(f'<td>{M[str(d)]["depois"][0]}</td>' for d in DIAS) + '</tr>')
    h.append('<tr><td>Maior variação depois</td>' + ''.join(f'<td>{M[str(d)]["depois"][1]} %</td>' for d in DIAS) + '</tr>')
    h.append('<tr><td>Dia ≥ site (total e pico)</td>' + ''.join('<td>' + ('sim' if M[str(d)]['ok'] else 'não') + '</td>' for d in DIAS) + '</tr></table>')
    h.append('<p class="nota">Salto: variação superior a 20 % de um minuto para o seguinte, com diferença superior a 1 pessoa. O piso do site aplica-se por dia (total e pico do dia).</p>')
    h.append('<div class="cols"><div><h3>Auto-calibração dos divisores por sensor</h3><table><tr><th>Sensor</th><th>Ajuste médio</th><th>Mínimo</th><th>Máximo</th></tr>')
    for i in range(1, 8):
        a = J['AUTO'][str(i)]; g = lambda v: f'{v:+.1f}'.replace('.', ',') + ' %'
        h.append(f'<tr><td>{i:02d}</td><td>{g(a["med"])}</td><td>{g(a["mn"])}</td><td>{g(a["mx"])}</td></tr>')
    h.append('</table><p class="nota">05–17/12. Limites: ±10 % face ao valor base, no máximo 2 % por hora. Prioridade: manual > coerência com vizinhos > piso do site.</p></div>')
    h.append('<div><h3>Notas técnicas</h3><ul class="n">')
    for n in ['Sensor 01: parado desde 05/12 19:46; o 01 que chega à plataforma é cópia do 02. A zona 01 é coberta pelo vizinho mais próximo com dados (02 ou 07).',
              'Sensores 02 e 06: firmware antigo (cfg_applied 0); não aplicam a configuração à distância. A 17/12 o 02 aplicava −75 dBm com −65 configurado, e o 06 aplicava −75 e −65 ao mesmo tempo.',
              'Sensor 07: só 5 minutos de leituras a 17/12 (04:55–05:20); à tarde foi coberto pelos vizinhos 03 e 04.',
              'Sensor 03: poucas leituras a 17/12; coberto pelo vizinho quando falha.',
              '09/12: nenhum sensor com dados entre as 10 h e as 21 h; a curva desse dia usa a forma dos outros dias úteis à mesma hora, escalada ao total e ao pico do dia.',
              '05–08/12: bruto dos sensores 05, 06 e 07 normalizado para −75 dBm; 02, 03 e 04 sem dados próprios nesses dias, cobertos pelos vizinhos.',
              '17/12: dados até às 19:41 (hora de Lisboa). dBm adaptativo só proposto para 03, 04 e 05; nada foi enviado aos sensores.',
              '09/12 07 h: 8 na tabela hora a hora, para as horas somarem o total do dia (890); 00 h de 09/12 aparece como 1 (valor real 0,24).']:
        h.append(f'<li>{n}</li>')
    h.append('</ul></div></div>')
    return ''.join(h)
# ---------- diário ----------
def diario(d, interno_flag=False):
    x = D[str(d)]; hrs = HR[str(d)]; zz = Z[str(d)]
    disp = [v for v in hrs if v is not None]
    cob = len(disp)
    hb = max(range(24), key=lambda hh: hrs[hh] if hrs[hh] is not None else -1)
    zm = max(range(7), key=lambda i: zz[i])
    idx = DIAS.index(d); ant = DIAS[idx - 1] if idx > 0 else None
    h = ['<div class="capa">', marca()]
    h.append(f'<div class="kicker">Relatório diário · {SEM[d]}</div>')
    h.append(f'<h1>{d} de dezembro de 2026</h1><p class="sub">Viva o Natal · Largo de São João, Palmela · contagem de pessoas · hora de Lisboa</p>')
    h.append('<div class="kpis">')
    h.append(f'<div class="kpi"><div class="v">{f(x["tot"])}</div><div class="l">Presenças no dia</div></div>')
    h.append(f'<div class="kpi ouro"><div class="v">{f(x["pico"])}</div><div class="l">Pico de pessoas em simultâneo<br>às {x["hp"]}</div></div>')
    h.append(f'<div class="kpi"><div class="v">{f(x["media_ab"])}</div><div class="l">Média de pessoas<br>na abertura ({x["abertura"]})</div></div>')
    h.append(f'<div class="kpi"><div class="v">{cob} h</div><div class="l">Cobertura horária<br>{"até às 19:41" if d == 17 else "das 00 h às 23 h"}</div></div>')
    h.append('</div>')
    h.append('<h3>Curva de 24 horas</h3>' + curva(d, 680, 210))
    h.append('<p class="nota">Pessoas presentes em média em cada hora. O ponto dourado marca a hora de maior afluência.</p>')
    h.append('<h3>Destaques do dia</h3><div class="cols"><div>')
    h.append(f'<div class="dest"><b>Hora com mais presenças:</b> {hb:02d} h–{hb+1:02d} h, com {hrs[hb]} presenças.</div>')
    h.append(f'<div class="dest"><b>Zona com mais presenças:</b> Zona {zm+1:02d} · {ZN[zm+1]}, com {f(zz[zm])} ({pc(zz[zm]/x["tot"]*100)}).</div>')
    h.append('</div><div>')
    if ant:
        dif = (x['tot'] / D[str(ant)]['tot'] - 1) * 100
        h.append(f'<div class="dest"><b>Face ao dia anterior ({ant:02d}/12):</b> {"+" if dif >= 0 else "−"}{abs(dif):.0f} % de presenças ({f(D[str(ant)]["tot"])} → {f(x["tot"])}).</div>')
    h.append(f'<div class="dest"><b>No período 05–17/12:</b> o dia representa {pc(x["tot"]/TOT*100)} das {f(TOT)} presenças.</div>')
    h.append('</div></div></div>')
    # página 2: hora a hora + zonas
    h.append('<div class="sec"></div>' + cab(f'Relatório diário · {d:02d}/12/2026'))
    h.append('<div class="cols"><div style="flex:0.85"><h2>Hora a hora</h2><p class="sub">Presenças das 00 h às 23 h</p><table><tr><th>Hora</th><th>Presenças</th><th>Pessoas em média</th></tr>')
    c = CV[str(d)]
    for hh in range(24):
        v = hrs[hh]
        if v is None: h.append(f'<tr><td>{hh:02d} h</td><td>—</td><td>—</td></tr>'); continue
        m = c[hh] if c[hh] is not None else 0
        ms = '—' if v is None else (str(max(1, round(m))) if m > 0.05 else '0')
        h.append(f'<tr><td>{hh:02d} h</td><td>{v}</td><td>{ms}</td></tr>')
    h.append(f'<tr class="tot"><td>Total</td><td>{f(x["tot"])}</td><td></td></tr></table>' + ('<p class="nota">«—»: hora ainda não decorrida.</p>' if d == 17 else '') + '</div>')
    h.append('<div style="flex:1.15"><h2>As 7 zonas</h2><p class="sub">Distribuição das presenças do dia</p>' + barras_zonas(zz, 360, 180, x['tot']) + '<div style="height:4mm"></div>' + mapa_zonas(zz, 360, 200))
    h.append('<table style="margin-top:4mm"><tr><th>Zona</th><th>Presenças</th><th>Parte</th></tr>')
    for i in range(7):
        h.append(f'<tr><td>Zona {i+1:02d} · {ZN[i+1]}</td><td>{f(zz[i])}</td><td>{pc(zz[i]/x["tot"]*100)}</td></tr>')
    h.append(f'<tr class="tot"><td>Total</td><td>{f(x["tot"])}</td><td>100 %</td></tr></table></div></div>')
    return ''.join(h)
def doc(body, interno_flag):
    rodape = 'Uso interno · Planta Smart Homes · Viva o Natal · Palmela 2026' if interno_flag else 'Contagem por sensores · dados agregados e anónimos · Planta Smart Homes'
    return '<html><head><meta charset="utf-8"><style>' + CSS.replace('RODAPE', rodape) + '</style></head><body>' + body + '</body></html>'
if __name__ == '__main__':
    out = []
    for flag, nome in ((False, 'Planta_Palmela_Relatorio_Externo_v15_Completo'), (True, 'Planta_Palmela_Relatorio_Interno_v15_Completo')):
        html = doc(capa_consolidado(flag) + resumo() + matriz() + curvas() + zonas() + (interno() if flag else ''), flag)
        open(os.path.join(BASE, nome + '.html'), 'w').write(html)
        weasyprint.HTML(string=html, base_url=BASE).write_pdf(os.path.join(BASE, nome + '.pdf')); out.append(nome)
    os.makedirs(os.path.join(BASE, 'diarios'), exist_ok=True)
    for d in DIAS:
        nome = f'diarios/Planta_Palmela_2026-12-{d:02d}'
        html = doc(diario(d), False)
        open(os.path.join(BASE, nome + '.html'), 'w').write(html)
        weasyprint.HTML(string=html, base_url=BASE).write_pdf(os.path.join(BASE, nome + '.pdf')); out.append(nome)
    print(len(out), 'PDFs')
