"""Arquivo independente de agregados já públicos. A série civil nunca entra como sinal."""
from pathlib import Path
import math, json, sqlite3, re
from contextlib import closing
from datetime import datetime, timezone

def abrir(directory):
    db=sqlite3.connect(directory.parent/'radio.sqlite',timeout=10)
    db.row_factory=sqlite3.Row
    db.executescript("""
    CREATE TABLE IF NOT EXISTS radio(
      dia TEXT NOT NULL, hora TEXT NOT NULL, sensor_id TEXT NOT NULL,
      media REAL NOT NULL CHECK(media>=0), n INTEGER NOT NULL CHECK(n>0),
      PRIMARY KEY(dia,hora,sensor_id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS pulsos(
      dia TEXT NOT NULL, hora TEXT NOT NULL, sensor_id TEXT NOT NULL,
      ts TEXT NOT NULL, media REAL NOT NULL CHECK(media>=0),
      PRIMARY KEY(dia,hora,sensor_id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS publicado(
      dia TEXT NOT NULL,hora TEXT NOT NULL,total INTEGER NOT NULL,
      origem TEXT NOT NULL, zonas TEXT NOT NULL,
      PRIMARY KEY(dia,hora)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS sinal_arquivo(
      dia TEXT NOT NULL, hora TEXT NOT NULL, postos INTEGER NOT NULL CHECK(postos BETWEEN 0 AND 127),
      PRIMARY KEY(dia,hora)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS cortes_arquivo(
      dia TEXT PRIMARY KEY, minutos INTEGER NOT NULL, com_sinal INTEGER NOT NULL, amostras INTEGER NOT NULL);
    CREATE VIEW IF NOT EXISTS cobertura AS
      SELECT dia,sensor_id,count(*) minutos,sum(n) leituras,min(hora) inicio,max(hora) fim
      FROM radio GROUP BY dia,sensor_id;
    """)
    return db

def gravar_pulsos(directory,day,agora,lista):
    rows=[]
    for item in lista:
        try:
            sid=item['sensor_id']
            if not re.fullmatch(r'PAL26-0[1-7]',sid):continue
            ts=datetime.fromisoformat(str(item['ts']).replace('Z','+00:00'))
            if ts.tzinfo is None:continue
            ts=ts.astimezone(timezone.utc)
            if ts.date()!=day or not 0<=(agora-ts).total_seconds()<=300:continue
            valor=float(item['media'])
            if not math.isfinite(valor) or valor<0:continue
            rows.append((str(day),ts.strftime('%H:%M'),sid,ts.strftime('%Y-%m-%dT%H:%M:%SZ'),valor))
        except (KeyError,ValueError,TypeError,OverflowError):continue
    with closing(abrir(directory)) as db,db:
        db.executemany("""INSERT INTO pulsos VALUES(?,?,?,?,?)
            ON CONFLICT(dia,hora,sensor_id) DO UPDATE SET ts=excluded.ts,media=excluded.media
            WHERE excluded.ts>pulsos.ts""",rows)
    print('Postos com pulso recente',len(rows))

def integrar(directory,day,pack=None,agora=None):
    dia=str(day)
    now=agora or datetime.now(timezone.utc)
    rows=[]
    if pack is not None:
        if pack.get('dia')!=dia or not isinstance(pack.get('rows'),list): raise ValueError('Dia inválido')
        for r in pack['rows']:
            h=r.get('hora','')
            s=r.get('sensor_id','')
            if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',h) or not re.fullmatch(r'PAL26-0[1-7]',s):
                raise ValueError('Posto ou minuto inválido')
            if dia+' '+h>=now.strftime('%Y-%m-%d %H:%M'):continue
            v=float(r['media']);n=int(r['n'])
            if not math.isfinite(v) or v<0 or n<1:raise ValueError('Agregado inválido')
            rows.append((dia,h,s,v,n))
    with closing(abrir(directory)) as db,db:
        db.executemany("""INSERT INTO radio VALUES(?,?,?,?,?)
            ON CONFLICT(dia,hora,sensor_id) DO UPDATE SET n=excluded.n,media=excluded.media
            WHERE excluded.n>radio.n""",rows)
        result=[dict(r) for r in db.execute('SELECT hora,sensor_id,media,n FROM radio WHERE dia=? ORDER BY hora,sensor_id',(dia,))]
        pulsos=[dict(r) for r in db.execute('SELECT hora,sensor_id,media FROM pulsos WHERE dia=?',(dia,))]
    return {'dia':dia,'rows':result,'pulsos':pulsos}

def conferir(directory):
    with closing(abrir(directory)) as db,db:
        # Um bit por posto, apenas no minuto observado. Nunca juntar n entre espelhos.
        archive=json.loads((directory.parent/'cobertura-recuperada.json').read_text())
        for day,data in archive.items():
            masks=data['masks']
            assert 0<len(masks)<=1440
            db.executemany("INSERT OR IGNORE INTO sinal_arquivo VALUES(?,?,?)",
                [(day,f'{i//60:02}:{i%60:02}',m) for i,m in enumerate(masks)])
            db.execute("INSERT OR IGNORE INTO cortes_arquivo VALUES(?,?,?,?)",
                (day,len(masks),sum(map(bool,masks)),data['n']))
            check=db.execute('SELECT count(*),sum(postos>0) FROM sinal_arquivo WHERE dia=?',(day,)).fetchone()
            assert tuple(check)==(len(masks),sum(map(bool,masks)))
            print('Arquivo verificado',day,*check,data['n'])
        for p in sorted(directory.glob('serie_2026-12-2[0-3].json')):
            j=json.loads(p.read_text())
            for i,(hora,total,*zonas) in enumerate(j['minutos']):
                assert len(zonas)==7 and total==sum(zonas)
                if j['dia']=='2026-12-20':
                    origem='perfil_13' if hora>='14:43' else 'serie_publicada'
                else:
                    origem='radio_parcial' if j['radio5min'][i] else 'historico'
                db.execute("""INSERT INTO publicado VALUES(?,?,?,?,?) ON CONFLICT(dia,hora) DO UPDATE
                  SET total=excluded.total,zonas=excluded.zonas,origem=excluded.origem
                  WHERE publicado.total<>excluded.total OR publicado.zonas<>excluded.zonas OR publicado.origem<>excluded.origem""",
                  (j['dia'],hora,total,origem,json.dumps(zonas)))
        assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
        resumo=[dict(r) for r in db.execute('SELECT * FROM cobertura ORDER BY dia,sensor_id')]
        (directory.parent/'cobertura-radio.json').write_text(json.dumps(resumo,ensure_ascii=False))
        # Cadência observada por posto. Atrasos informativos independentes do limite de 10 h.
        postos=[]
        previous=directory.parent/'postos.json'
        last={r['id']:r['ultimo'] for r in json.loads(previous.read_text())} if previous.exists() else {}
        now=datetime.now(timezone.utc)
        for z in range(7):
            sid=f'PAL26-0{z+1}'
            pontos={d+'T'+h+':00Z' for d,h in db.execute('SELECT dia,hora FROM radio WHERE sensor_id=?',(sid,))}
            pontos.update(d+'T'+h+':00Z' for d,h in db.execute('SELECT dia,hora FROM sinal_arquivo WHERE (postos & ?) != 0',(1<<z,)))
            pontos.update(t for t, in db.execute('SELECT ts FROM pulsos WHERE sensor_id=?',(sid,)))
            # Preservar só a hora de contacto já confirmada. Nunca a usar como uma média.
            if sid in last and datetime.fromisoformat(last[sid].replace('Z','+00:00'))<=now:
                pontos.add(last[sid])
            if not pontos:continue
            tempos=sorted(datetime.fromisoformat(t.replace('Z','+00:00')) for t in pontos)[-360:]
            gaps=sorted((b-a).total_seconds()/60 for a,b in zip(tempos,tempos[1:]))
            limite=min(60,max(5,math.ceil(2*gaps[math.ceil(.9*len(gaps))-1]))) if len(gaps)>=20 else None
            postos.append(dict(id=sid,ultimo=tempos[-1].isoformat().replace('+00:00','Z'),alerta_min=limite))
        (directory.parent/'postos.json').write_text(json.dumps(postos,ensure_ascii=False))
        print('Rádio consolidado',resumo)

if __name__=='__main__':
    conferir(Path(__file__).parent/'dados')
