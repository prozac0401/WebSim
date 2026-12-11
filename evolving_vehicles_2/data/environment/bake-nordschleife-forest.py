"""Build static forest canopy topology, with heights seated on the live terrain.

python -m pip install 'shapely>=2.1' rasterio
python bake-nordschleife-forest.py [path/to/ESA_WorldCover_10m_2021_v200_N48E006_Map.tif]
The optional local GeoTIFF and the default public COG are the same ESA tile.
"""
import collections
import hashlib
import json
import math
from pathlib import Path
import random
import subprocess
import sys

import numpy as np
import rasterio
from rasterio import features, windows
import shapely
from shapely import affinity
from shapely.geometry import box, LineString, Point, shape

HERE = Path(__file__).resolve().parent
BASE = HERE.parents[1]
URL = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N48E006_Map.tif'
track = json.loads(subprocess.check_output(['node', '-e', """
const c=require('./circuits.js').find(c=>c.id==='de-20832');
const t=require('./race-engine.js').buildTrack(c), e=require('./nordschleife-entry.js').build(t);
const xy=pts=>pts.map(p=>[p.x,p.y]);console.log(JSON.stringify({points:xy(t.points),p:t.projection,access:xy(e.returnRoute.points)}));
"""], cwd=BASE))
p = track['p']
sx = p['metresPerDegree'] * math.cos(p['latitudeRad']) * p['scale']
sy = -p['metresPerDegree'] * p['scale']
tx = -p['origin'][0]*sx - p['offset']['x']*p['scale']
ty = -p['origin'][1]*sy - p['offset']['y']*p['scale']
def project(g):
    return affinity.affine_transform(g, [sx,0,0,sy,tx,ty])
road = LineString(track['points']+[track['points'][0]])
corridor = road.buffer(340, quad_segs=3)
road_margin = road.buffer(11, quad_segs=3)
collection = json.loads((HERE/'overseas/de-20832-features.json').read_text('utf-8'))
forest, exclusions = [], [road_margin, LineString(track['access']).buffer(10)]
for f in collection['features']:
    if f['geometry']['type'] != 'Polygon':
        continue
    geom = shapely.make_valid(project(shape(f['geometry'])))
    (forest if f['properties']['kind']=='forest' else exclusions).append(geom)
pits = json.loads((BASE/'data/pits/de-20832.json').read_text('utf-8'))
for f in pits['features']:
    g = project(shape(f['geometry']))
    exclusions.append(g.buffer((f['properties'].get('width') or 6)/2+2 if g.geom_type=='LineString' else 3))

# The near mask retains OSM holes, spectator grass, paddocks and the access road.
# ESA can fill unmapped gaps and extends beyond the 95 m mapping corridor.
forbidden = shapely.union_all(exclusions)
near = shapely.union_all(forest).difference(forbidden)
minx,miny,maxx,maxy = corridor.bounds
with rasterio.open(sys.argv[1] if len(sys.argv)>1 else URL) as src:
    win = windows.from_bounds((minx-tx)/sx,(maxy-ty)/sy,(maxx-tx)/sx,(miny-ty)/sy,src.transform)
    win = win.round_offsets().round_lengths()
    samples = src.read(1,window=win)
    rasters = [project(shape(g)) for g,_ in features.shapes(samples, mask=samples==10, transform=src.window_transform(win))]
classified = shapely.union_all(rasters).intersection(corridor)
# Thin roadside stands at the Döttinger straight, Bergwerk/Kesselchen and
# Tiergarten occur in unclassified gaps between the mapped meadow polygons.
# Retain class-10 patches in those gaps; never plant over mapped open land.
near = shapely.union_all([near,classified.intersection(road.buffer(97,quad_segs=4)).difference(forbidden)]).buffer(0)
far = classified.difference(road.buffer(97,quad_segs=4))
# Remove isolated single pixel speckle and smooth 10 m raster stair-steps.
far = far.buffer(-8,quad_segs=2).buffer(8,quad_segs=2).simplify(4).difference(forbidden)
wood = shapely.union_all([near,far]).buffer(0)

def polygons(g):
    if g.geom_type=='Polygon':
        if not g.is_empty: yield g
    elif hasattr(g,'geoms'):
        for part in g.geoms: yield from polygons(part)

# For road-level parallax, place individual stems inside the mapped near edge.
rng = random.Random(20832)
trees = []
treegrid = collections.defaultdict(list)
# DOP20 shows a thin line of crowns between the main and parallel roads along
# Döttinger Höhe. The 10 m classification cannot resolve this strip reliably.
# Left offsets from the T13 station are interpreted canopy centres, not stems.
row_anchors = [(18100,-12),(18300,-13),(18500,-13),(18700,-14),(18900,-15),
               (19100,-15),(19300,-15),(19500,-15),(19700,-16),(19820,-16)]
row_rng = random.Random(18100)
row = []
def append_row(start,end,low,anchors=row_anchors,keep_clear=None):
    s=start
    while s<=end:
        offs=np.interp(s,[p[0] for p in anchors],[p[1] for p in anchors])+row_rng.uniform(-.7,.7)
        a,b=road.interpolate(s-2),road.interpolate(s+2)
        q=road.interpolate(s); dx,dy=b.x-a.x,b.y-a.y; norm=math.hypot(dx,dy)
        x,y=round(q.x-offs*dy/norm,1),round(q.y+offs*dx/norm,1)
        pos=[x,y,low]
        if keep_clear is not None:
            # Require the whole crown to remain beyond the mapped gravel.
            # Quantised coordinates are checked after rounding.
            room=math.floor((Point(x,y).distance(keep_clear)-.35)*10)/10
            if room<1.8:
                s+=6
                continue
            pos.append(min(5.5,room))
        row.append(pos);treegrid[(math.floor(x/8),math.floor(y/8))].append((x,y))
        s += row_rng.uniform(8.8,11.8) if not low else row_rng.uniform(7,10)
append_row(18100,19822,False)
# Keep the bridge opening. Beyond it the aerial shows a short, lower fringe.
append_row(19850,19920,True)
# DOP20 transects around Hohenrain. Preserve the open work yard on the left
# and the crossing/stands on the right approaching T13.
hohenrain_rows=[
    (20430,20500,False,[(20430,-15),(20500,-15)]),
    (20510,20560,False,[(20510,-27),(20560,-27)]),
    (20565,20630,True,[(20565,-18),(20630,-24)]),
    (20430,20560,False,[(20430,13),(20490,18),(20560,22)]),
    (20570,20670,False,[(20570,26),(20620,37),(20670,26)]),
    (20680,20770,False,[(20680,20),(20715,15),(20770,21)])]
for start,end,low,anchors in hohenrain_rows:append_row(start,end,low,anchors)
# Aremberg's narrow hedge is visible on the far side of the left gravel bed,
# with farmland behind it (DOP20, 0.45 m/px; Porsche onboard at 1:23).
aremberg_anchors=[(3770,-13),(3830,-12),(3860,-17),(3890,-22),(3910,-24),
                 (3940,-23),(3960,-22),(3990,-21),(4010,-20),(4040,-16)]
gravel=next(f for f in collection['features'] if f['id']=='aremberg-outside-gravel-bed')
append_row(3770,4040,False,aremberg_anchors,project(shape(gravel['geometry'])))
# The Ex-Mühle frame at 8,187 m looks directly into a high shaded bank.
# On the DOP20 cross-section, the right-hand service apron has tapered out
# before the sign. Keep the entrance clear and stagger crowns behind the rail.
bank_anchors=[(8145,17),(8155,15.5),(8172,12.8),(8187,12.6),(8220,12.8),(8260,13.5),(8300,14)]
bank=[]
hard_keepouts=[project(shape(f['geometry'])) for f in collection['features']
               if f['geometry']['type']=='Polygon' and f['properties']['kind'] not in ('grass','forest')]
hard_keepouts.extend(exclusions[-len(pits['features']):])
hard=shapely.union_all(hard_keepouts)
bank_rng=random.Random(8187)
for back in (False,True):
    s=8145+(4 if back else 0)
    while s<=8300:
        offs=np.interp(s,[a for a,_ in bank_anchors],[b for _,b in bank_anchors])
        offs+=bank_rng.uniform(-.45,.75)+(8 if back else 0)
        a,b=road.interpolate(s-2),road.interpolate(s+2)
        q=road.interpolate(s);dx,dy=b.x-a.x,b.y-a.y;norm=math.hypot(dx,dy)
        x,y=round(q.x-offs*dy/norm,1),round(q.y+offs*dx/norm,1)
        pnt=Point(x,y)
        r=min(bank_rng.uniform(5.6,7.4),pnt.distance(road)-6.6,pnt.distance(hard)-.75)
        if r>=3.4:
            bank.append([x,y,round(r,1),round(bank_rng.uniform(18,23)+(3 if back else 0),1)])
            treegrid[(math.floor(x/8),math.floor(y/8))].append((x,y))
        s+=bank_rng.uniform(6.5,8.3)
safe_wood = near.buffer(-5.8,quad_segs=2)
shapely.prepare(safe_wood)
for poly in polygons(safe_wood):
    for ring in [poly.exterior,*poly.interiors]:
        n = int(ring.length/12.4)
        for i in range(n):
            q = ring.interpolate((i+.12+rng.random()*.76)*ring.length/n)
            if q.distance(road)>63: continue
            x,y = round(q.x,1),round(q.y,1)
            cx,cy = math.floor(x/8),math.floor(y/8)
            if any((x-xx)**2+(y-yy)**2 < 7.5**2 for dx in [-1,0,1] for dy in [-1,0,1] for xx,yy in treegrid[(cx+dx,cy+dy)]):
                continue
            treegrid[(cx,cy)].append((x,y)); trees.append([x,y])

# Stagger a second, shallower row behind the road-facing edge where actual
# mapped woodland continues. A single uniform line reads as an avenue even
# on the steep wooded banks at the Karussell and Fuchsröhre.
first = trees[:]
for x,y in first:
    if rng.random()>.72: continue
    nearest=road.interpolate(road.project(Point(x,y)));dx,dy=x-nearest.x,y-nearest.y
    norm=math.hypot(dx,dy)
    if not norm or norm>50: continue
    inset,along=rng.uniform(8,15),rng.uniform(-8,8)
    xx,yy=round(x+(dx*inset-dy*along)/norm,1),round(y+(dy*inset+dx*along)/norm,1)
    if not safe_wood.contains(Point(xx,yy)): continue
    cx,cy=math.floor(xx/8),math.floor(yy/8)
    if any((xx-a)**2+(yy-b)**2<7.5**2 for i in [-1,0,1] for j in [-1,0,1] for a,b in treegrid[(cx+i,cy+j)]):continue
    trees.append([xx,yy]);treegrid[(cx,cy)].append((xx,yy))

# A continuous interior crown occupies the mapped area behind the stems. Split
# it into short triangles so the roof follows hillsides and cutaway views.
mass = wood.buffer(-10,quad_segs=2).simplify(4.5)
mass = shapely.union_all([p for p in polygons(mass) if p.area>220])
shapely.prepare(mass)
verts,ids,tris,edges = [],{},[],collections.Counter()
def vertex(x,y):
    key=(round(x,1),round(y,1))
    if key not in ids:
        ids[key]=len(verts); verts.append(list(key))
    return ids[key]
# Segmentize only polygon boundaries. The clipping grid supplies interior roof
# vertices, shared by adjacent triangles, without a separate tree per pixel.
mass = shapely.segmentize(mass,24)
cell = 84
for i in range(math.floor(minx/cell),math.ceil(maxx/cell)):
    for j in range(math.floor(miny/cell),math.ceil(maxy/cell)):
        tile=box(i*cell,j*cell,(i+1)*cell,(j+1)*cell)
        if not mass.intersects(tile): continue
        for poly in polygons(mass.intersection(tile)):
            for tri in shapely.constrained_delaunay_triangles(poly).geoms:
                v=[vertex(x,y) for x,y in list(tri.exterior.coords)[:3]]
                if len(set(v))<3: continue
                tris.extend(v)
                for a,b in zip(v,v[1:]+v[:1]): edges[tuple(sorted((a,b)))]+=1
walls=[v for edge,n in edges.items() if n==1 for v in edge]
out={'circuitId':'de-20832','schema':1,'source':{
'id':'esa-worldcover-2021-forest','title':'ESA WorldCover 10 m 2021 v200, tree-cover class 10, Nordschleife outer corridor',
'url':'https://doi.org/10.5281/zenodo.7254221','dataUrl':URL,'license':'CC BY 4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/',
'attribution':'© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
'method':'Fills unclassified gaps in the mapped 95 m corridor and extends into the distance. Generalised tree-cover class 10, clipped to 340 m around the course. This is a 2021 land-cover classification, not a tree census.',
'window':[int(win.col_off),int(win.row_off),int(win.width),int(win.height)],'windowSha256':hashlib.sha256(samples.tobytes()).hexdigest()},
'forestMesh':{'vertices':verts,'triangles':tris,'boundary':walls,'trees':trees,'roadsideRow':row,'rowSurvey':{'sourceId':'rlp-dop20-road','distanceOrigin':'T13, EV2 metres; left negative','canopyCentreObservations':row_anchors,'hohenrainRows':hohenrain_rows,'arembergOutsideGravel':aremberg_anchors,'note':'DOP20 rectified cross-sections, checked at 0.5 m/px; individual stems and heights estimated. Open crossing near 19835 m; short low fringe at 19850–19920 m.'}}}
out['forestMesh']['exmuhleBank']=bank
out['forestMesh']['rowSurvey']['exmuhleBank']={'side':'right','canopyCentreObservations':bank_anchors,
  'sourceId':'rlp-dop20-road','onboardTimeS':175,'note':'Right woodland margin behind the barrier in DOP20. Tall overlapping crowns reproduce the shaded bank in the 2022 onboard. Stem offsets, heights and the back row are estimates.'}
(HERE/'overseas/de-20832-forest.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n','utf-8')
print('vertices',len(verts),'roof triangles',len(tris)//3,'boundary edges',len(walls)//2,'near trees',len(trees))
