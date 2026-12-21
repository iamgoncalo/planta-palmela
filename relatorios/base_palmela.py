"""Cópia autónoma das séries públicas. Somente dados agregados."""
from pathlib import Path
import json, sqlite3
root=Path(__file__).parent
db=sqlite3.connect(root/'palmela.sqlite')
with db:
    db.execute("""CREATE TABLE IF NOT EXISTS minutos(dia TEXT,hora TEXT,total INTEGER,z1 INTEGER,z2 INTEGER,z3 INTEGER,z4 INTEGER,z5 INTEGER,z6 INTEGER,z7 INTEGER,radio5min INTEGER,origem TEXT,PRIMARY KEY(dia,hora),CHECK(total=z1+z2+z3+z4+z5+z6+z7)) WITHOUT ROWID""")
    db.execute("""CREATE VIEW IF NOT EXISTS resumo AS SELECT dia,count(*) AS minutos,max(total) AS pico,sum(total) AS pessoas_minuto,sum(case when radio5min>0 then 1 else 0 end) AS minutos_com_radio_5m FROM minutos GROUP BY dia""")
    for p in sorted((root/'dados').glob('serie_2026-12-*.json')):
        j=json.loads(p.read_text()); d=j['dia']
        for i,row in enumerate(j['minutos']):
            if len(row)!=9 or any(type(x)!=int or x<0 for x in row[1:]):raise ValueError(d)
            mask=j['radio5min'][i] if 'radio5min' in j else None
            origin=('reconstrucao' if d=='2026-12-20' and row[0]>='14:43' else 'serie_publicada') if mask is None else ('radio_e_historico' if mask else 'historico')
            db.execute("INSERT OR REPLACE INTO minutos VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",(d,*row,mask,origin))
    if db.execute('pragma integrity_check').fetchone()[0]!='ok':raise ValueError('integridade')
    print(db.execute('select count(*),max(dia||hora) from minutos').fetchone())
db.close()
