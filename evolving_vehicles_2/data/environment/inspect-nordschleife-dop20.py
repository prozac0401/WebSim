"""Request a DOP20 map from LVermGeoRP and unwrap it along the EV2 centreline.

Pixels run forward along the circuit from left to right. Driver-left is above
the centre of the strip. Requires Python/Pillow and Node.js. For QA only.
"""
import argparse
import io
import json
import math
from pathlib import Path
import subprocess
import urllib.parse
import urllib.request
from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('start_m', type=float)
parser.add_argument('end_m', type=float)
parser.add_argument('output', type=Path)
parser.add_argument('--radius', type=float, default=12, help='metres to each side')
parser.add_argument('--step', type=float, default=.2, help='metres per pixel')
args = parser.parse_args()
if not 0 <= args.start_m < args.end_m <= 20832 or min(args.radius,args.step)<=0:
    parser.error('Invalid lap interval, radius or metres per pixel')
w = math.ceil((args.end_m-args.start_m)/args.step)
h = math.ceil(args.radius*2/args.step)
if w*h>8_000_000: parser.error('Reduce the area or request several strips')
base = Path(__file__).resolve().parents[2]
js = """
const c=require('./circuits.js').find(c=>c.id==='de-20832');
const t=require('./race-engine.js').buildTrack(c), road=require('./circuit-road.js').build(t);
const [a,step,w]=process.argv.slice(1).map(Number),rows=[];
for(let i=0;i<w;i++){const p=road.sample(a+(i+.5)*step);rows.push([p.x,p.y,Math.cos(p.angle),Math.sin(p.angle)]);}
console.log(JSON.stringify({p:t.projection,rows}));
"""
track=json.loads(subprocess.check_output(['node','-e',js,str(args.start_m),str(args.step),str(w)],cwd=base))
p=track['p']; rows=track['rows']
kx=p['metresPerDegree']*math.cos(p['latitudeRad']); ky=p['metresPerDegree']
def ll(row,r):
    x,y,co,si=row
    return p['origin'][0]+((x-si*r)/p['scale']+p['offset']['x'])/kx,p['origin'][1]-((y+co*r)/p['scale']+p['offset']['y'])/ky
ends=[ll(row,r) for row in rows for r in [-args.radius,args.radius]]
x0=min(q[0] for q in ends)-.00001;x1=max(q[0] for q in ends)+.00001
y0=min(q[1] for q in ends)-.00001;y1=max(q[1] for q in ends)+.00001
W=math.ceil((x1-x0)*kx/args.step);H=math.ceil((y1-y0)*ky/args.step)
url='https://geo4.service24.rlp.de/wms/rp_dop20.fcgi?'+urllib.parse.urlencode(dict(SERVICE='WMS',REQUEST='GetMap',VERSION='1.1.1',LAYERS='rp_dop20',STYLES='',SRS='EPSG:4326',BBOX=','.join(map(str,[x0,y0,x1,y1])),WIDTH=W,HEIGHT=H,FORMAT='image/jpeg'))
with urllib.request.urlopen(url,timeout=50) as response:
    src=Image.open(io.BytesIO(response.read())).convert('RGB').load()
out=Image.new('RGB',(w,h)); pixels=out.load()
for i,row in enumerate(rows):
    for j in range(h):
        lon,lat=ll(row,-args.radius+(j+.5)*args.step)
        pixels[i,j]=src[int((lon-x0)/(x1-x0)*W),int((y1-lat)/(y1-y0)*H)]
args.output.parent.mkdir(parents=True,exist_ok=True)
out.save(args.output)
print('DOP20 (c) GeoBasis-DE / LVermGeoRP, dl-de/by-2-0. Derived road-aligned view.')
print(url)
