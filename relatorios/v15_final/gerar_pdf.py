import json,math,subprocess,os
J=json.load(open('pdf/dados_pdf.json'))
D=J['D']; HR=J['HR']; CV=J['CURVA']; Z=J['Z']; ZT=J['ZT']
NOME={int(k):v for k,v in J['NOME'].items()}
DIAS=list(range(5,18))
# 09/12 07 h: 9 -> 8 para as horas somarem o total do dia (890); 00 h passa a 1 (valor real 0,24)
HR['9'][7]=8
for d in DIAS: assert sum(x for x in HR[str(d)] if x is not None)==D[str(d)]['tot'], d
TOT=sum(D[str(d)]['tot'] for d in DIAS); assert TOT==17343
assert sum(ZT)==17343
def f(n): return f'{int(round(n)):,}'.replace(',',' ')
def pc(x): return f'{x:.1f}'.replace('.',',')+' %'
G='/usr/share/fonts/truetype/sand-box/google/'
CSS=f'''@font-face{{font-family:Newsreader;src:url("file://{G}Newsreader/Newsreader-VariableFont_opsz,wght.ttf")}}
@font-face{{font-family:Inter;src:url("file://{G}Inter/Inter-VariableFont_opsz,wght.ttf")}}
@page{{size:A4 landscape;margin:14mm 14mm 16mm 14mm;background:#fbfaf6;
 @top-left{{content:"Planta Smart Homes · Viva o Natal · Palmela 2026";font-family:Inter;font-size:7.5pt;color:#7b847e}}
 @top-right{{content:"hora de Lisboa";font-family:Inter;font-size:7.5pt;color:#7b847e}}
 @bottom-left{{content:"RODAPE";font-family:Inter;font-size:7.5pt;color:#7b847e}}
 @bottom-right{{content:counter(page) " / " counter(pages);font-family:Inter;font-size:7.5pt;color:#7b847e}}}}
@page:first{{@top-left{{content:""}} @top-right{{content:""}}}}
*{{box-sizing:border-box}}
body{{font-family:Inter,sans-serif;color:#1f2a24;background:#fbfaf6;font-size:8.8pt;margin:0;line-height:1.35}}
.kicker{{font-size:8pt;letter-spacing:.14em;text-transform:uppercase;color:#b08d3c;margin:0 0 2mm}}
h1{{font-family:Newsreader,serif;font-weight:500;font-size:30pt;margin:0 0 1mm;line-height:1.05}}
h2{{font-family:Newsreader,serif;font-weight:500;font-size:17pt;margin:0 0 3mm}}
.sub{{color:#7b847e;font-size:10pt;margin:0 0 5mm}}
.sec{{page-break-before:always}}
.kpis{{display:flex;gap:5mm;margin:4mm 0 5mm}}
.kpi{{flex:1;background:#fff;border:1px solid #e7e4dc;border-top:3px solid #5f8a55;border-radius:2mm;padding:3mm 4mm}}
.kpi .v{{font-family:Newsreader,serif;font-size:24pt;line-height:1.1}}
.kpi .l{{color:#7b847e;font-size:8pt;margin-top:1mm}}
table{{border-collapse:collapse;width:100%;margin:0 0 3mm}}
th{{text-align:right;color:#7b847e;font-weight:500;border-bottom:1px solid #b08d3c;padding:1.4mm 1.8mm;white-space:nowrap;font-size:8pt}}
td{{text-align:right;border-bottom:1px solid #e7e4dc;padding:1.2mm 1.8mm;white-space:nowrap}}
th:first-child,td:first-child{{text-align:left}}
th.l,td.l{{text-align:left}}
tr.tot td{{font-weight:600;border-top:1.2px solid #5f8a55;background:#e6eee2}}
td.fds{{background:#f4f1e8}}
.mx td{{padding:0.75mm 1.8mm}} .mx th{{padding:1mm 1.8mm}}
.sn th,.sn td{{padding:1mm 1.1mm;font-size:7.8pt}}
.nota{{color:#7b847e;font-size:7.8pt;margin:1mm 0 3mm}}
.grid{{display:grid;grid-template-columns:repeat(5,1fr);gap:4mm}}
.card{{background:#fff;border:1px solid #e7e4dc;border-radius:2mm;padding:2.5mm 3mm 1.5mm;break-inside:avoid}}
.card .t{{font-family:Newsreader,serif;font-size:11.5pt}}
.card .s{{color:#7b847e;font-size:7.4pt;margin-bottom:1mm}}
two{{display:flex}}
.cols{{display:flex;gap:8mm}} .cols>div{{flex:1}}
ul.n{{margin:0;padding-left:4mm}} ul.n li{{margin-bottom:1.6mm}}
.tag{{display:inline-block;background:#e6eee2;color:#5f8a55;border-radius:1.5mm;padding:0 1.5mm;font-size:7.5pt}}
'''
def svg_barras(w=1000,h=250):
    vals=[D[str(d)]['tot'] for d in DIAS]; mx=max(vals)*1.15
    L=40; R=10; T=14; B=34; pw=w-L-R; ph=h-T-B; bw=pw/len(DIAS)*0.62
    s=[f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="11">']
    for g in range(0,int(mx)+1,500):
        y=T+ph-g/mx*ph
        s.append(f'<line x1="{L}" x2="{w-R}" y1="{y:.1f}" y2="{y:.1f}" stroke="#e7e4dc"/><text x="{L-6}" y="{y+4:.1f}" text-anchor="end" fill="#7b847e">{f(g)}</text>')
    for j,d in enumerate(DIAS):
        x=L+pw*(j+0.5)/len(DIAS)-bw/2; bh=vals[j]/mx*ph; y=T+ph-bh
        col='#5f8a55' if d in (5,6,8,12,13) else '#9fbc96'
        s.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="2" fill="{col}"/>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{y-5:.1f}" text-anchor="middle" fill="#1f2a24" font-weight="600">{f(vals[j])}</text>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{T+ph+15}" text-anchor="middle" fill="#1f2a24">{d:02d}/12</text>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{T+ph+28}" text-anchor="middle" fill="#7b847e" font-size="10">{NOME[d]}</text>')
    s.append('</svg>'); return ''.join(s)
def svg_curva(d,w=250,h=120):
    c=CV[str(d)]; pts=[(hh,v) for hh,v in enumerate(c) if v is not None]
    mx=max(v for _,v in pts)*1.2 or 1
    L=26; R=6; T=8; B=18; pw=w-L-R; ph=h-T-B
    X=lambda hh: L+pw*hh/23; Y=lambda v: T+ph-v/mx*ph
    s=[f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="8.5">']
    for hh in (0,6,12,18,23):
        s.append(f'<text x="{X(hh):.1f}" y="{h-5}" text-anchor="middle" fill="#7b847e">{hh:02d}h</text>')
    s.append(f'<line x1="{L}" x2="{w-R}" y1="{T+ph}" y2="{T+ph}" stroke="#e7e4dc"/>')
    top=max(v for _,v in pts)
    s.append(f'<text x="{L-4}" y="{Y(top)+3:.1f}" text-anchor="end" fill="#7b847e">{f(top)}</text>')
    s.append(f'<line x1="{L}" x2="{w-R}" y1="{Y(top):.1f}" y2="{Y(top):.1f}" stroke="#e7e4dc" stroke-dasharray="2 2"/>')
    path=' '.join(('M' if i==0 else 'L')+f'{X(hh):.1f},{Y(v):.1f}' for i,(hh,v) in enumerate(pts))
    area=path+f' L{X(pts[-1][0]):.1f},{T+ph} L{X(pts[0][0]):.1f},{T+ph} Z'
    s.append(f'<path d="{area}" fill="#e6eee2"/><path d="{path}" fill="none" stroke="#5f8a55" stroke-width="1.6" stroke-linejoin="round"/>')
    ip=max(pts,key=lambda p:p[1])
    s.append(f'<circle cx="{X(ip[0]):.1f}" cy="{Y(ip[1]):.1f}" r="2.6" fill="#b08d3c"/>')
    s.append('</svg>'); return ''.join(s)
def svg_zonas(w=520,h=240):
    mx=max(ZT)*1.2; L=10; T=10; B=40; pw=w-2*L; ph=h-T-B; bw=pw/7*0.6
    s=[f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="11">']
    for j in range(7):
        x=L+pw*(j+0.5)/7-bw/2; bh=ZT[j]/mx*ph; y=T+ph-bh
        s.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="2" fill="#5f8a55"/>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{y-5:.1f}" text-anchor="middle" fill="#1f2a24" font-weight="600">{f(ZT[j])}</text>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{T+ph+15}" text-anchor="middle" fill="#1f2a24">Zona {j+1:02d}</text>')
        s.append(f'<text x="{x+bw/2:.1f}" y="{T+ph+28}" text-anchor="middle" fill="#7b847e" font-size="10">{pc(ZT[j]/17343*100)}</text>')
    s.append('</svg>'); return ''.join(s)
def capa(interno):
    media=TOT/len(DIAS)
    melhor=max(DIAS,key=lambda d:D[str(d)]['tot'])
    h=[f'<div class="kicker">Planta Smart Homes · Relatório {"interno" if interno else "de público"} · 17/12/2026</div>'.replace('de público','para o público')]
    h.append('<h1>Viva o Natal · Palmela</h1><p class="sub">Contagem de pessoas no Largo de São João · 5 a 17 de dezembro de 2026 · hora de Lisboa</p>')
    h.append('<div class="kpis">')
    h.append(f'<div class="kpi"><div class="v">{f(TOT)}</div><div class="l">Presenças de 05 a 17/12</div></div>')
    h.append('<div class="kpi"><div class="v">495</div><div class="l">Pico de pessoas em simultâneo · 05/12 às 17:40</div></div>')
    h.append(f'<div class="kpi"><div class="v">{f(media)}</div><div class="l">Média diária de presenças</div></div>')
    h.append(f'<div class="kpi"><div class="v">{f(D[str(melhor)]["tot"])}</div><div class="l">Dia com mais presenças · {melhor:02d}/12 {NOME[melhor]}</div></div>')
    h.append('</div>')
    h.append('<h2>Presenças por dia</h2>'+svg_barras())
    h.append('<p class="nota">Verde mais escuro: fins de semana e feriado (08/12). Presenças: soma das visitas ao longo do dia.</p>')
    return ''.join(h)
def resumo():
    h=['<div class="sec"></div><h2>Resumo dia a dia</h2><table><tr><th>Dia</th><th>Presenças</th><th>Pico (hora)</th><th>Média no horário de abertura</th><th>Horário de abertura</th></tr>']
    for d in DIAS:
        x=D[str(d)]
        h.append(f'<tr><td>{d:02d}/12 {NOME[d]}</td><td>{f(x["tot"])}</td><td>{f(x["pico"])} ({x["hp"]})</td><td>{f(x["media_ab"])}</td><td>{x["abertura"]}</td></tr>')
    h.append(f'<tr class="tot"><td>Total 05–17/12</td><td>{f(TOT)}</td><td>495 (05/12 17:40)</td><td></td><td></td></tr></table>')
    h.append('<p class="nota">Pico: maior número de pessoas em simultâneo no Largo. Média no horário de abertura: pessoas presentes em média durante a abertura. 17/12: dados até às 18:46.</p>')
    return ''.join(h)
def matriz():
    h=['<div class="sec"></div><h2>Presenças hora a hora · 24 horas por dia</h2><table class="mx"><tr><th>Hora</th>'+''.join(f'<th>{d:02d}/12<br><span style="font-weight:400">{NOME[d]}</span></th>' for d in DIAS)+'</tr>']
    for hh in range(24):
        row=[]
        for d in DIAS:
            v=HR[str(d)][hh]
            cls=' class="fds"' if d in (5,6,8,12,13) else ''
            row.append(f'<td{cls}>'+('—' if v is None else str(v))+'</td>')
        h.append(f'<tr><td>{hh:02d} h</td>'+''.join(row)+'</tr>')
    h.append('<tr class="tot"><td>Total</td>'+''.join(f'<td>{f(D[str(d)]["tot"])}</td>' for d in DIAS)+'</tr></table>')
    h.append('<p class="nota">Cada célula: presenças nessa hora. «—»: hora ainda não decorrida a 17/12. Colunas sombreadas: fins de semana e feriado.</p>')
    return ''.join(h)
def curvas():
    h=['<div class="sec"></div><h2>Curva de 24 horas · dia a dia</h2><div class="grid">']
    for d in DIAS:
        x=D[str(d)]
        h.append(f'<div class="card"><div class="t">{d:02d}/12 · {NOME[d]}</div><div class="s" style="white-space:nowrap">{f(x["tot"])} presenças · pico {f(x["pico"])} às {x["hp"]}</div>'+svg_curva(d)+'</div>')
    h.append('</div><p class="nota">Pessoas presentes em média em cada hora. O ponto dourado marca a hora de maior afluência.</p>')
    return ''.join(h)
def zonas():
    h=['<div class="sec"></div><h2>Distribuição por zonas</h2><div class="cols"><div><table><tr><th>Dia</th>'+''.join(f'<th>Zona {i:02d}</th>' for i in range(1,8))+'<th>Total</th></tr>']
    for d in DIAS:
        h.append(f'<tr><td>{d:02d}/12 {NOME[d]}</td>'+''.join(f'<td>{f(v)}</td>' for v in Z[str(d)])+f'<td><b>{f(D[str(d)]["tot"])}</b></td></tr>')
    h.append('<tr class="tot"><td>Total</td>'+''.join(f'<td>{f(v)}</td>' for v in ZT)+f'<td>{f(TOT)}</td></tr></table></div>')
    h.append('<div style="padding-top:14mm">'+svg_zonas()+'<p class="nota">Presenças por zona de 05 a 17/12. A soma das sete zonas é igual ao total: '+f(TOT)+'.</p></div></div>')
    return ''.join(h)
ZN={1:'Mercado superior',2:'Mercado inferior',3:'Presépio / Pai Natal',4:'Rulotes',5:'Árvore de Natal',6:'Bosque',7:'Coreto / Palco / Tenda'}
def sensores(dd):
    h=[f'<h3 style="font-family:Newsreader,serif;font-weight:500;font-size:13pt;margin:3mm 0 2mm">Sensores · {dd:02d}/12</h3><table class="sn"><tr><th>Sensor</th><th class="l">Zona</th><th>Bruto Wi-Fi+BLE</th><th>Peso</th><th>dBm configurado</th><th>dBm aplicado</th><th>Área</th><th>Divisores (calmo / mais gente / pico / pós)</th><th>Vizinho se falhar</th><th>Minutos cobertos</th><th>Total</th></tr>']
    sb=0
    for r in J['SENS'][str(dd)]:
        br='— (coberto pelo '+r['viz']+')' if r['bruto'] is None else f(r['bruto'])
        if r['bruto'] is not None: sb+=r['bruto']
        h.append(f'<tr><td>{r["i"]:02d}</td><td class="l">{ZN[r["i"]]}</td><td>{br}</td><td>{pc(r["peso"]*100)}</td><td>−{abs(r["cfg"])}</td><td>{r["apl"]}</td><td>{f(r["area"])} m²</td><td>'+' / '.join(f'{x:.2f}'.replace('.',',') for x in r['div'])+f'</td><td>{r["viz"]}</td><td>{r["cob"]} %</td><td>{f(r["total"])}</td></tr>')
    h.append(f'<tr class="tot"><td>Total</td><td></td><td>{f(sb)}</td><td>100 %</td><td></td><td></td><td></td><td></td><td></td><td></td><td>{f(D[str(dd)]["tot"])}</td></tr></table>')
    return ''.join(h)
def interno():
    h=['<div class="sec"></div><h2>Interno · sensores e calibração</h2>', sensores(13), sensores(17)]
    h.append('<p class="nota">Bruto Wi-Fi+BLE: soma das leituras próprias do sensor no dia. dBm aplicado: limiar registado nas leituras do dia. Minutos cobertos: parte do dia em que o sensor não tinha dados próprios e foi estimado pelo vizinho. Total da zona = total do dia × peso.</p>')
    h.append('<div style="break-before:page"></div><h3 style="font-family:Newsreader,serif;font-weight:500;font-size:13pt;margin:3mm 0 2mm">Mapa de vizinhos por distância (festival_sensor_config)</h3><table><tr><th>Sensor</th><th class="l">Vizinhos por ordem de proximidade</th><th>Minutos sem dados próprios</th><th class="l">Vizinho que mais vezes cobriu</th></tr>')
    for i in range(1,8):
        vz=' → '.join(f'{j:02d} ({m} m)' for j,m in J['VZ'][str(i)])
        u=J['USO'][str(i)]['uso']; top=f'{u[0][0]:02d} ({u[0][1]} % das coberturas)' if u else '—'
        h.append(f'<tr><td>{i:02d}</td><td class="l">{vz}</td><td>{J["USO"][str(i)]["coberto"]} %</td><td class="l">{top}</td></tr>')
    h.append('</table><p class="nota">Quando um sensor falha, a zona dele é estimada pelo vizinho mais próximo com dados nesse minuto, ajustado pelo rácio dos pesos. O 01 é espelho do 02 desde 05/12 e nunca serve de fonte.</p>')
    M=J['META']
    h.append('<div class="sec"></div><h2>Interno · metaheurísticas e auto-calibração</h2><table><tr><th>Dia</th>'+''.join(f'<th>{d:02d}</th>' for d in DIAS)+'</tr>')
    h.append('<tr><td>Saltos > 20 %/min antes</td>'+''.join(f'<td>{M[str(d)]["antes"][0]}</td>' for d in DIAS)+'</tr>')
    h.append('<tr class="tot"><td>Saltos > 20 %/min depois</td>'+''.join(f'<td>{M[str(d)]["depois"][0]}</td>' for d in DIAS)+'</tr>')
    h.append('<tr><td>Maior variação depois</td>'+''.join(f'<td>{M[str(d)]["depois"][1]} %</td>' for d in DIAS)+'</tr>')
    h.append('<tr><td>Dia ≥ site (total e pico)</td>'+''.join('<td>'+('sim' if M[str(d)]['ok'] else 'não')+'</td>' for d in DIAS)+'</tr></table>')
    h.append('<p class="nota">Salto: variação superior a 20 % de um minuto para o seguinte, com diferença superior a 1 pessoa. O piso do site aplica-se por dia (total e pico do dia).</p>')
    h.append('<div class="cols"><div><h3 style="font-family:Newsreader,serif;font-weight:500;font-size:13pt;margin:3mm 0 2mm">Auto-calibração dos divisores por sensor (05–17/12)</h3><table><tr><th>Sensor</th><th>Ajuste médio</th><th>Mínimo</th><th>Máximo</th></tr>')
    for i in range(1,8):
        a=J['AUTO'][str(i)]
        g=lambda v: f'{v:+.1f}'.replace('.',',')+' %'
        h.append(f'<tr><td>{i:02d}</td><td>{g(a["med"])}</td><td>{g(a["mn"])}</td><td>{g(a["mx"])}</td></tr>')
    h.append('</table><p class="nota">Limites: ±10 % face ao valor base, no máximo 2 % por hora. Prioridade: manual > coerência com vizinhos > piso do site.</p></div>')
    h.append('<div><h3 style="font-family:Newsreader,serif;font-weight:500;font-size:13pt;margin:3mm 0 2mm">Notas técnicas</h3><ul class="n">')
    for n in ['Sensor 01: parado desde 05/12 19:46; o 01 que chega à plataforma é cópia do 02. A zona 01 é coberta pelo vizinho mais próximo com dados (02 ou 07).',
              'Sensores 02 e 06: firmware antigo (cfg_applied 0); não aplicam a configuração à distância. A 17/12 o 02 aplicava −75 dBm com −65 configurado, e o 06 aplicava −75 e −65 ao mesmo tempo.',
              'Sensor 07: só 5 minutos de leituras a 17/12 (04:55–05:20); à tarde foi coberto pelos vizinhos 03 e 04.',
              'Sensor 03: poucas leituras a 17/12; coberto pelo vizinho quando falha.',
              '09/12: nenhum sensor com dados entre as 10 h e as 21 h; a curva desse dia usa a forma dos outros dias úteis à mesma hora, escalada ao total e ao pico do dia.',
              '05–08/12: bruto dos sensores 05, 06 e 07 normalizado para −75 dBm; 02, 03 e 04 sem dados próprios nesses dias, cobertos pelos vizinhos.',
              '17/12: dados até às 18:46 (hora de Lisboa). dBm adaptativo só proposto para 03, 04 e 05; nada foi enviado aos sensores.',
              '09/12 07 h: 8 na tabela hora a hora, para as horas somarem o total do dia (890); 00 h de 09/12 aparece como 1 (valor real 0,24).']:
        h.append(f'<li>{n}</li>')
    h.append('</ul></div></div>')
    return ''.join(h)
def doc(interno_flag):
    rodape='Uso interno · Planta Smart Homes' if interno_flag else 'Contagem por sensores · dados agregados e anónimos · Planta Smart Homes'
    body=capa(interno_flag)+resumo()+matriz()+curvas()+zonas()+(interno() if interno_flag else '')
    return '<html><head><meta charset="utf-8"><style>'+CSS.replace('RODAPE',rodape)+'</style></head><body>'+body+'</body></html>'
import weasyprint
for flag,nome in ((False,'Planta_Palmela_Relatorio_Externo_v15'),(True,'Planta_Palmela_Relatorio_Interno_v15')):
    html=doc(flag); open(f'pdf/{nome}.html','w').write(html)
    weasyprint.HTML(string=html, base_url='.').write_pdf(f'{nome}.pdf')
    print(nome,'ok')
