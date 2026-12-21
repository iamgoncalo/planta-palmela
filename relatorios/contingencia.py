# Palmela · estimativa provisória de contingência. Separar ausência de sinal de zero medido.
from datetime import datetime,timezone
import json
from urllib.request import urlopen
from pathlib import Path
from math import floor
from time import sleep
from http.client import HTTPException
URL='https://zwyioqkvfoxgxleiijuh.supabase.co/functions/v1/ingest/minutos?dia='
PLANO=json.loads(Path(__file__).with_name('ritmo.json').read_text())
AREA=json.loads(Path(__file__).with_name('area-largo.json').read_text())['pontosBase']
assert len(AREA)==7 and min(AREA)>0 and sum(AREA)==10000
def repartir(total,ligar=True):
    base=[a*total//10000 for a in AREA]
    ordem=sorted(range(7),key=lambda z:-(AREA[z]*total%10000))
    for z in ordem[:total-sum(base)]:base[z]+=1
    # O 01 acompanha o 02. Ajustar só a repartição inteira e conservar o total.
    if ligar and 10*abs(base[0]-base[1])>base[1]:
        assert base[0]==base[1]+1
        # A menor alteração quadrática possível transfere uma pessoa.
        candidatos=[]
        for i in range(2,7):
            for de,para in [(0,i),(i,1)]:
                if base[de]==0:continue
                delta=(base[para]-base[de])*10000+(AREA[de]-AREA[para])*total
                candidatos.append((delta,de,para))
        _,de,para=min(candidatos)
        base[de]-=1
        base[para]+=1
    assert sum(base)==total
    return base

def perfil(day):
    if day.isoformat()=='2026-12-20':return {'versao': 'divisores-1', 'rampa': 10, 'fases': [[600, 789, 'Calmo', 4], [789, 897, 'Ritmado', 3.5], [897, 1059, 'Pico', 2.4], [1059, 1140, 'Pós-pico', 3.5]]}
    if day.isoformat()<'2026-12-21':
        return dict(PLANO,versao='divisores-1',fases=[[780,906,'Calmo',4],[906,978,'Ritmado',3.5],[978,1086,'Pico',2.4],[1086,1140,'Pós-pico',3.5]])
    if day.weekday()<5:return PLANO
    edges=[600,789,897,1059,1140]
    return dict(PLANO,fases=[[edges[i],edges[i+1],n,k] for i,(_,_,n,k) in enumerate(PLANO['fases'])])

def divisor(m,plan):
    fases=plan['fases']
    prev=fases[0][3]
    for a,b,_,k in fases+[[fases[-1][1],1440,'',prev]]:
        if a<=m<b:
            return round(prev+(k-prev)*min(1,(m-a)/plan['rampa']),6)
        prev=k
    return fases[0][3]

def recuperar_fechados(directory):
    """Derivar sempre do arquivo anterior à calibração geral. Nunca aplicar um segundo divisor."""
    from datetime import date
    backup=directory.parent/'arquivo'/'antes-divisores'
    for n in range(5,21):
        day=date(2026,12,n)
        p=directory/f'serie_{day}.json'
        if n==20:
            import hashlib
            data=(directory.parent/'arquivo'/'revisao-2026-12-20.json').read_bytes()
            if hashlib.sha256(data).hexdigest()!='8f25770a19063da0d5aee4e41358bd563deac640d1c7b800969bea0d319b014a':
                raise ValueError('Revisão de 20/12 divergente')
            p.write_bytes(data)
            continue
        if n!=16:
            original=directory.parent/'arquivo'/'edicao-1130'/'dados'/p.name
            data=original.read_bytes()
            assert json.loads(data)['dia']==str(day)
            p.write_bytes(data)
            continue
        src=backup/p.name
        j=json.loads(src.read_bytes())
        assert j['dia']==str(day) and len(j['minutos'])==1440 and 'ritmo' not in j
        plan=perfil(day)
        blocos=[]
        for m,r in enumerate(j['minutos']):
            assert r[0]==f'{m//60:02}:{m%60:02}' and r[1]>=0
            total=floor(r[1]/divisor(m,plan)+0.500000001)
            r[1:]=[total,*repartir(total,ligar=False)]
        j.update(ritmo=plan,areaBase=AREA,calibracao='geral-v2',faixasArquivo=blocos,
                 fonteCalibracao='../arquivo/antes-divisores/'+p.name)
        p.write_text(json.dumps(j,ensure_ascii=False,separators=(',',':')))

def gerar(day,directory,agora=None,pack=None):
    ref=day.replace(day=day.day-7)
    source=directory.parent/'arquivo'/'antes-divisores'
    j=json.loads((source/f'serie_{ref}.json').read_text())
    assert 'ritmo' not in j
    plan=perfil(day)
    if pack is None:
        from arquivo_radio import integrar,gravar_pulsos
        momento=agora or datetime.now(timezone.utc)
        # Agregados públicos já fechados, deduplicados por dia, minuto e posto.
        saved=directory.parent/'arquivo'/'radio'/f'{day}.json'
        if saved.exists():
            integrar(directory,day,json.loads(saved.read_text()),agora=momento)
        if day==momento.date():
            try:
                with urlopen(URL.split('/minutos')[0]+'/pulso',timeout=18) as r:
                    pulse=json.load(r)
                if isinstance(pulse,dict) and isinstance(pulse.get('sensores'),list):
                    gravar_pulsos(directory,day,momento,pulse['sensores'])
            except (OSError,ValueError,HTTPException):
                print('::warning::Pulso indisponível. Consultar série e arquivo.')
        for i,wait in enumerate((0,4,12)):
            if wait:sleep(wait)
            try:
                with urlopen(URL+str(day),timeout=42) as r:pack=json.load(r)
                if isinstance(pack,dict) and pack.get('dia')==str(day) and isinstance(pack.get('rows'),list):break
            except (OSError,ValueError,HTTPException):pass
        else:
            print(f'::warning::{day} sem acesso ao rádio após três tentativas')
            cached=integrar(directory,day,agora=agora)
            if not cached['rows'] and not cached['pulsos']:return continuidade(day,directory,agora)
            restored=gerar(day,directory,agora,cached)
            restored['incidente']+=' Agregados de rádio recuperados da cópia SQLite.'
            return restored
        pack=integrar(directory,day,pack,agora)
    if pack.get('dia')!=str(day) or not isinstance(pack.get('rows'),list): raise ValueError('Fonte inválida')
    pulsos={(r['hora'],r['sensor_id']):r['media'] for r in pack.get('pulsos',[])}
    raw={(r['hora'],r['sensor_id']):r for r in pack['rows'] if r['media'] is not None and int(r['n'])>0}
    agora=agora or datetime.now(timezone.utc)
    end=min(1440,max(0,int((agora-datetime.combine(day,datetime.min.time(),tzinfo=timezone.utc)).total_seconds()//60)))
    if not end:raise ValueError('Dia por iniciar')
    rows=[];masks=[];pausas=[];last={};refrows=j['minutos']
    for i,r in enumerate(refrows[:end]):
        radio=0;area=0;mask=0;pausa=0
        for z in range(7):
            sensor=f'PAL26-{z+1:02}'
            xs=[raw[(u[0],sensor)] for u in refrows[max(0,i-4):i+1] if (u[0],sensor) in raw]
            # Uma média de pulso cobre apenas o seu minuto. A série de minutos prevalece.
            if not xs and (r[0],sensor) in pulsos:
                xs=[dict(media=pulsos[r[0],sensor],n=1)]
            if (r[0],sensor) in raw or (r[0],sensor) in pulsos:
                last[z]=(i,sum(float(x['media'])*int(x['n']) for x in xs)/sum(int(x['n']) for x in xs))
            if z not in last:continue
            t,v=last[z]
            age=i-t
            if age>=600:continue
            if age<5:
                mask|=1<<z
                if xs:v=sum(float(x['media'])*int(x['n']) for x in xs)/sum(int(x['n']) for x in xs)
            else:pausa|=1<<z
            w=min(1,(600-age)/595)
            radio+=v*w
            area+=AREA[z]*w
        n=floor((radio*10000/area if area else r[1])/divisor(i,plan)+0.500000001)
        pausas.append(pausa)
        masks.append(mask)
        # Mesmo resultado direto que no mapa e no assistente, sem segunda correção.
        rows.append([r[0],n,*repartir(n)])
    j.update(dia=str(day),ate=str(day)+'T'+rows[-1][0]+':00.000Z',minutos=rows,areaBase=AREA,calibracao="geral-v2",pausa10h=pausas,incidente=f'Peso por área e atualidade da média. As duas zonas do Mercado diferem no máximo dez por cento. Sem médias válidas usa-se o perfil de {ref.day}/12.',ritmo=plan,radio5min=masks,metodoRadio='Bits 0–6 por posto com amostra nos cinco minutos anteriores, incluindo o minuto indicado. Um divisor geral antes da repartição por área. O pulso só substitui uma janela vazia no minuto do contacto. A máscara pausa10h indica médias em pausa com peso linear até 10 h. Ambas a zero indicam histórico.')
    return j

def continuidade(day,directory,agora=None):
    """Mantém integralmente o último corte. Apenas os novos minutos usam a semana anterior."""
    path=directory/f'serie_{day}.json'
    old=json.loads(path.read_text()) if path.exists() else None
    if old and old.get('calibracao')!='geral-v2':raise ValueError('Requer recuperação da série original de rádio')
    if old and len(old['minutos'])==1440:return old
    j=gerar(day,directory,agora,{'dia':str(day),'rows':[]})
    n=len(old['minutos']) if old else 0
    if old:
        assert old['dia']==str(day) and old['ritmo']==j['ritmo']
        if n>=len(j['minutos']):return old
        j['minutos'][:n]=old['minutos']
        j['radio5min'][:n]=old['radio5min']
        j['pausa10h'][:n]=old['pausa10h']
    start=old.get('historicoDesde') if old else None
    j['historicoDesde']=start or j['minutos'][n][0]
    j['incidente']+=' Ligação à base interrompida. Apenas histórico desde '+j['historicoDesde']+'.'
    return j
