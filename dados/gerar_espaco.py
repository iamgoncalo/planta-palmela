"""Generate the shared analytic polygons from the registered plan. Requires GDAL/GEOS and Node."""
import csv
import json
import math
import subprocess
from pathlib import Path
from osgeo import ogr

ROOT = Path(__file__).resolve().parents[1]
# Programme anchors in pixels of the municipal 1050 × 420 drawing. Distances are
# calculated in the stage survey's local metric frame, independently of radio.
AREAS = [
    ('Mercado superior', 'Mercado', (120,160), ['Mercado de Natal', 'Artesanato']),
    ('Mercado inferior', 'Mercado', (140,285), ['Mercado de Natal', 'Artesanato']),
    ('Presépio', 'Tradições', (415,125), ['Presépio tradicional','Casa do Pai Natal']),
    ('Rulotes e restauração', 'Restauração', (675,240), ['Restauração', 'Farturas']),
    ('Árvore de Natal', 'Animação de Natal', (860,149), ['Árvore de Natal','Comboio de Natal']),
    ('Bosque', 'Animação de Natal', (690,140), ['Bosque Feliz','Globo de neve']),
    ('Coreto e atividades centrais', 'Palco e oficinas', (400,220), ['Palco','Oficinas na tenda','Coreto'])
]

def polygon(vertices):
    return ogr.CreateGeometryFromJson(json.dumps({'type':'Polygon','coordinates':[vertices+[vertices[0]]]}))

def disk(x,y,r):
    point=ogr.Geometry(ogr.wkbPoint)
    point.AddPoint_2D(x,y)
    return point.Buffer(r,32)

def footprint(e):
    x,y,w,d=e['x'],e['y'],e['w'],e['d']
    if any(k in e['id'] for k in ('ARVORE-NATAL','CORETO','CARROSSEL','TENDA')):
        return disk(x,y,w/2)
    a=math.radians(e['angle'])
    return polygon([[x+i*w/2*math.cos(a)-j*d/2*math.sin(a),
                     y+i*w/2*math.sin(a)+j*d/2*math.cos(a)] for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]])

def territory(site, anchors, i):
    cell=site.Clone()
    x,y=anchors[i]
    for j,(u,v) in enumerate(anchors):
        if i==j: continue
        mx,my=(x+u)/2,(y+v)/2
        k=1000/math.hypot(u-x,v-y)
        nx,ny=(u-x)*k,(v-y)*k
        cell=cell.Intersection(polygon([[mx-ny,my+nx],[mx+ny,my-nx],
                                       [mx+ny-nx,my-nx-ny],[mx-ny-nx,my+nx-ny]]))
    return cell

def main():
    points=json.dumps([s[2] for s in AREAS])
    js="""import {square,structures,publicTrees,planPoint} from './version2/plan-parcels.mjs';
console.log(JSON.stringify({square,structures,publicTrees,anchors:POINTS.map(p=>planPoint(...p))}));""".replace('POINTS',points)
    inputs=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT))
    model=json.loads((ROOT/'relatorios/validacao/espaco.json').read_text())
    site=polygon(inputs['square'])
    cells=[territory(site,inputs['anchors'],i) for i in range(len(AREAS))]
    # Assign isolated fragments to the neighbouring zone with the longest common
    # edge, so navigation never jumps across an inaccessible gap.
    for i,cell in enumerate(cells):
        if cell.GetGeometryName()=='MULTIPOLYGON':
            parts=sorted((g.Clone() for g in cell),key=lambda g:g.Area(),reverse=True)
            cells[i]=parts[0]
            for part in parts[1:]:
                def shared_edge(j):
                    return part.Boundary().Buffer(.001).Intersection(cells[j].Boundary()).Length()
                neighbor=max((j for j in range(len(cells)) if j!=i),key=shared_edge)
                cells[neighbor]=cells[neighbor].Union(part).Buffer(.000001).Buffer(-.000001).Simplify(.00001)
    structures=[(e,footprint(e)) for e in inputs['structures']]
    tree_radius=0.25  # Explicit trunk-footprint scenario. Canopies are traversable underneath.
    features=[shape for e,shape in structures]+[disk(x,y,tree_radius) for x,y in inputs['publicTrees']]
    collection=ogr.Geometry(ogr.wkbGeometryCollection)
    for feature in features: collection.AddGeometry(feature)
    obstacles=collection.UnaryUnion()
    with (ROOT/'dados/lotacao.csv').open() as f:
        density={row['nivel']:float(row['densidade_p_m2']) for row in csv.DictReader(f)}
    zones=[]
    for i,cell in enumerate(cells):
        assert cell.GetGeometryName()=='POLYGON' and cell.IsValid()
        occupied=cell.Intersection(obstacles).Area()
        useful=cell.Area()-occupied
        stations=[p['id'] for p in model['postos'] if cell.Intersection(disk(p['x_m'],p['y_m'],p['raio_nominal_m'])).Area()>0.01]
        equipment=[{'id':e['id'],'name':e['name']} for e,g in structures if cell.Intersection(g).Area()>.01]
        adjacent=[f'Z{j+1:02}' for j,other in enumerate(cells) if j!=i and cell.Boundary().Buffer(.001).Intersection(other.Boundary()).Length()>.1]
        name,group,_,activities=AREAS[i]
        zones.append(dict(id=f'Z{i+1:02}',name=name,areaName=group,center=inputs['anchors'][i],
            polygon=json.loads(cell.ExportToJson())['coordinates'][0],adjacent=adjacent,
            grossM2=round(cell.Area(),2),obstacleM2=round(occupied,2),usableM2=round(useful,2),
            comfortableCapacity=math.floor(useful*density['confortável']),operationalCapacity=None,
            operationalScenarioCapacity=math.floor(useful*density['movimentado']),authorizedCapacity=None,
            activities=activities,equipment=equipment,sensors=stations,confidence='Delimitação analítica e área livre modeladas a partir da planta.'))
    # Same local equirectangular conversion as the classic map. Coordinates in
    # GeoJSON use longitude first. The workbook specifies the origin at the stage.
    lat,lon=38.571191,-8.902782
    kx=111319.49*math.cos(math.radians(lat))
    ky=111132.954-559.822*math.cos(math.radians(2*lat))
    for z in zones:
        z['geometry']={'type':'Polygon','coordinates':[[[round(lon+x/kx,8),round(lat+y/ky,8)] for x,y in z['polygon']]]}
    assert abs(sum(c.Area() for c in cells)-site.Area())<.01
    for i,cell in enumerate(cells):
        for other in cells[i+1:]: assert cell.Intersection(other).Area()<.001
        assert all(zones[i]['id'] in zones[int(n[1:])-1]['adjacent'] for n in zones[i]['adjacent'])
    doc=dict(version='palmela-espaco-3.0',units='metros, referencial local com origem no palco',
        source=['relatorios/web/assets/mapa_recinto.jpg','dados/palmela_fxyzt_dados.xlsx','dados/lotacao.csv','relatorios/validacao/espaco.json'],
        grossM2=round(site.Area(),2),modelGridM2=model['area_motor_m2'],areaReconciliation='O desenho de implantação e a grelha de 5 979 m² que alimenta as estimativas de ocupação têm perímetros distintos. Os quocientes por zona combinam ocupação atribuída pelo motor com esta implantação e representam somente um cenário de utilização.',method='Partição pela atividade central mais próxima, recortada ao perímetro desenhado na planta. A série Z01–Z07 é a atribuição analítica do motor. Os polígonos representam zonas de interpretação e os discos nominais determinam os postos que podem contribuir, sem demonstrar deteção real.',
        capacityMethod='Área livre exterior = área da parcela menos a união das implantações desenhadas. Equipamentos e espaços dedicados (mesas, tendas e plateia) são reservados por implantação. O cenário desconta troncos de raio 0,25 m e reserva a implantação integral de túneis e pórticos. Cenários de circulação exterior excluem lugares internos, filas reais e certificação de saídas. Densidades de referência comuns do ficheiro lotacao.csv. A capacidade operacional real e a autorizada exigem validação por área.',
        comfortableDensity=density['confortável'],operationalScenarioDensity=density['movimentado'],zones=zones)
    (ROOT/'dados/spatial-v3.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n')

if __name__=='__main__':main()
