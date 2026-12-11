'use strict';
// Bake a continuous, road-relative installation height for each verge. DGM1
// resolves the ground under bridges and its bare-earth cells cannot describe
// the beam, its deck or its footings. Never use those cells as beam vertices.
const fs=require('node:fs'),path=require('node:path');
const circuit=require('../../circuits').find(c=>c.id==='de-20832');
const track=require('../../race-engine').buildTrack(circuit);
const packed=require('../terrain/de-20832-mesh'),terrain=require('../../circuit-terrain').unpack(packed);
const file=path.join(__dirname,'overseas/de-20832-guardrails.json'),input=JSON.parse(fs.readFileSync(file));
const p=track.projection,project=([lon,lat])=>({x:((lon-p.origin[0])*p.metresPerDegree*Math.cos(p.latitudeRad)-p.offset.x)*p.scale,
  y:(-(lat-p.origin[1])*p.metresPerDegree-p.offset.y)*p.scale});
let distance=0;
const segments=track.points.map((a,i)=>{const b=track.points[(i+1)%track.points.length],dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy),s=distance;distance+=l;return {a,b,dx,dy,l,s};});
function nearest(x,y){
  let best=Infinity,result;
  for(const {a,b,dx,dy,l,s} of segments){const u=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(l*l||1)));
    const d=(x-a.x-dx*u)**2+(y-a.y-dy*u)**2;
    if(d<best){best=d;result=[s+l*u,a.z+(b.z-a.z)*u,Math.sqrt(d),dx*(y-a.y)-dy*(x-a.x)<0?'left':'right'];}}
  return result;
}
const n=Math.ceil(distance/8),spacing=distance/n,sides={},setbacks={},railSamples=[];
for(const side of ['left','right']){
  const bins=Array.from({length:n},()=>[]),edge=Array.from({length:n},()=>[]);
  for(const line of input.guardrails.filter(l=>l.side===side)){
    const pts=line.coordinates.map(project);
    for(let j=1;j<pts.length;j++){const a=pts[j-1],b=pts[j],k=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/3);
      for(let i=0;i<k;i++){const u=(i+.5)/k,x=a.x+(b.x-a.x)*u,y=a.y+(b.y-a.y)*u,[s,z,r]=nearest(x,y),bin=Math.round(s/spacing)%n;
        bins[bin].push(terrain.sampleHeight(x,y)-z);edge[bin].push(r);railSamples.push({x,y,s,z,side});}}}
  // A high edge is approached gradually over neighbouring stations. Negative
  // bare-earth readings at bridge crossings never pull the installation down.
  setbacks[side]=edge.map(v=>v.length?v.sort((a,b)=>a-b)[Math.floor(v.length/2)]:0);
  const raw=bins.map((v,i)=>v.length?Math.max(-.16,Math.min(.21+.038*Math.max(0,setbacks[side][i]-6),v.sort((a,b)=>a-b)[Math.floor(v.length*.80)])):-.16);
  const radius=Math.ceil(1/(.018*spacing));
  const envelope=raw.map((_,i)=>{let h=-.16;for(let k=-radius;k<=radius;k++)h=Math.max(h,raw[(i+k+n)%n]-Math.abs(k)*spacing*.018);return h;});
  sides[side]=envelope.map((_,i)=>Math.round(100*[-2,-1,0,1,2].reduce((v,k)=>v+envelope[(i+k+n)%n]*(3-Math.abs(k))/9,0)));
}
const bridges=require('../elevation/de-20832-dgm1.json').processing.bridgeDeckEstimates.map(z=>[z.fromM,z.toM]);
// Preserve the measured terrain package. For the game only, cut the narrow
// approach to a surveyed rail when a bank vertex protrudes above the verge.
// Do not change the road, access pavement, pits or terrain beyond the bank.
const underlay=new Set(),idx=Buffer.from(packed.indicesU16,'base64'),xyz=Buffer.from(packed.positionsF64,'base64');let offset=0;
for(const run of packed.faceRuns){if(run.kind==='terrain-underlay')for(let j=0;j<run.count*3;j++)underlay.add(idx.readUInt16LE((offset+j)*2));offset+=run.count*3;}
const access=require('../../nordschleife-entry').build(track).returnRoute;
const pits=require('../../pit-facilities').build(track,require('../../pit-facility-data')['de-20832']);
const overlap=(x,y)=>access.points.some(p=>(p.x-x)**2+(p.y-y)**2<15*15)||pits.contains(x,y,.8);
const cuts=new Float64Array(packed.vertexCount),adjustable=new Uint8Array(packed.vertexCount);
for(let i=0;i<packed.vertexCount;i++){
  if(underlay.has(i))continue;
  const x=xyz.readDoubleLE(i*24),y=xyz.readDoubleLE(i*24+8),old=xyz.readDoubleLE(i*24+16),[s,z,r,side]=nearest(x,y);
  const bin=Math.round(s/spacing)%n,rail=setbacks[side][bin],kerb=track.width*.5+Math.min(1.1,track.width*.065);
  if(!rail||r<kerb+.04||r>rail+13||overlap(x,y))continue;
  adjustable[i]=1;
  if(r>rail+4)continue;
  const frac=Math.max(0,Math.min(1,(r-kerb)/Math.max(.2,rail-kerb)));
  const h=z-.07+frac*(.07+sides[side][bin]/100)-.045;
  const weight=Math.min(1,Math.max(0,(rail+4-r)/2.5),Math.max(0,(r-kerb)/.6));
  const cut=Math.round(Math.max(0,old-h)*weight*100);
  if(cut>=3)cuts[i]=cut*.01;
}
// Some irregular bank triangles straddle the installation without a vertex
// within four metres of the surveyed beam. Constrain their interpolated
// elevation at the beam itself. The affected outer vertex still needs to
// fall on the same narrow bank and cannot be on asphalt or a return lane.
const cell=12,points=new Map(),ix=x=>Math.floor(x/cell);
for(const a of railSamples){
  const j=Math.floor(a.s/spacing),u=a.s/spacing-j,h=sides[a.side];a.target=a.z+.01*(h[j%n]*(1-u)+h[(j+1)%n]*u)+.065;
  const k=ix(a.x)+','+ix(a.y);if(!points.has(k))points.set(k,[]);points.get(k).push(a);
}
for(let i=0;i<terrain.faces.length;i++){
  const f=terrain.faces[i];if(f.kind!=='context-ground'&&f.kind!=='terrain-bank')continue;
  const [a,b,c]=f.vertices,ids=[0,1,2].map(j=>idx.readUInt16LE(6*i+2*j));
  if(!ids.some(j=>adjustable[j]))continue;
  const area=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(area)<1e-7)continue;
  for(let x=ix(Math.min(a.x,b.x,c.x));x<=ix(Math.max(a.x,b.x,c.x));x++)
    for(let y=ix(Math.min(a.y,b.y,c.y));y<=ix(Math.max(a.y,b.y,c.y));y++)
      for(const q of points.get(x+','+y)||[]){
        const u=((b.y-c.y)*(q.x-c.x)+(c.x-b.x)*(q.y-c.y))/area,v=((c.y-a.y)*(q.x-c.x)+(a.x-c.x)*(q.y-c.y))/area,w=1-u-v;
        if(Math.min(u,v,w)<-1e-5)continue;
        const bary=[u,v,w],soil=[a,b,c].reduce((s,p,j)=>s+bary[j]*(p.z-cuts[ids[j]]),0);
        const excess=soil-q.target;if(excess<=.01)continue;
        const norm=ids.reduce((s,id,j)=>s+(adjustable[id]?bary[j]*bary[j]:0),0);if(norm<.025)continue;
        // Minimum-norm contribution from the non-road vertices. Never carve
        // an unbounded notch to satisfy a sample very near a protected vertex.
        ids.forEach((id,j)=>{if(adjustable[id])cuts[id]+=Math.min(1.25,Math.max(0,excess*bary[j]/norm));});
      }
}
const shoulderCuts=[];cuts.forEach((c,i)=>{if(c>=.025)shoulderCuts.push(i,Math.round(c*100));});
input.railGrades={spacingM:spacing,count:n,unit:'cm above adjacent road centreline',bridges,meshSha256:packed.source.meshSha256,shoulderCuts,...sides};
fs.writeFileSync(file,JSON.stringify(input)+'\n');
console.log(n+' stations per side, '+shoulderCuts.length/2+' cut shoulder vertices');
