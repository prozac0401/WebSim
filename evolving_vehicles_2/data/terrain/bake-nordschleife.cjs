'use strict';
// Development tool. Rebuild circuits.js first when changing road geometry.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cdt2d = require('cdt2d');
const Race = require('../../race-engine.js');
const CircuitRoad = require('../../circuit-road.js');
const TrackRelief = require('../../track-relief.js');
const circuit = require('../../circuits.js').find(c => c.id === 'de-20832');
const read = relative => fs.readFileSync(path.join(__dirname, relative));
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const reliefBytes = read('../environment/overseas/de-20832-relief.json');
const relief = JSON.parse(reliefBytes);
const {terrainReliefGrid: grid, terrainCrossSections: sections} = relief;
const track = Race.buildTrack(circuit);
const roadGeometry = CircuitRoad.build(track);
const road = roadGeometry.edges;
const field = TrackRelief.compile({metadata: relief, sources:[relief.source]}, z => z, track);
if (!field?.hasCrossSections) throw Error('The elevation source must include terrain transects.');

const clearanceM = .07;
const vertices = [], constraints = [], xyIndex = new Map(), roadGrid = new Map();
const key = (x,y) => x + ',' + y;
const cellSize = 32;
function vertex(x,y,z) {
  if (!Number.isFinite(x+y+z)) throw Error('Invalid mesh vertex.');
  const k = key(x,y), old = xyIndex.get(k);
  if (old !== undefined) return old;
  const id = vertices.length;
  vertices.push([x,y,z]); xyIndex.set(k,id);
  return id;
}
function orient(a,b,c) {return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function indexRoadTriangle(a,b,c) {
  const pts=[vertices[a],vertices[b],vertices[c]], sign=Math.sign(orient(...pts));
  if (!sign) throw Error('Degenerate road strip.');
  const xs=pts.map(p=>Math.floor(p[0]/cellSize)),ys=pts.map(p=>Math.floor(p[1]/cellSize));
  for(let ix=Math.min(...xs);ix<=Math.max(...xs);ix++)for(let iy=Math.min(...ys);iy<=Math.max(...ys);iy++){
    const k=key(ix,iy);
    if(!roadGrid.has(k))roadGrid.set(k,[]);
    roadGrid.get(k).push({pts,sign});
  }
}
function inRoad(x,y) {
  const p=[x,y], local=roadGrid.get(key(Math.floor(x/cellSize),Math.floor(y/cellSize)))||[];
  return local.some(({pts:[a,b,c],sign})=>orient(a,b,p)*sign>=-1e-8&&orient(b,c,p)*sign>=-1e-8&&orient(c,a,p)*sign>=-1e-8);
}
const outsideRows = road.map(e=>[e.outerLeft,e.outerRight].map(p=>vertex(p.x,p.y,p.z-clearanceM)));
for(let i=0;i<road.length;i++) {
  const a=outsideRows[i],b=outsideRows[(i+1)%road.length];
  constraints.push([a[0],b[0]],[a[1],b[1]]);
  indexRoadTriangle(a[0],b[0],b[1]); indexRoadTriangle(a[0],b[1],a[1]);
}

const cloud = new Map();
function addFieldPoint(x,y) {
  if(inRoad(x,y))return;
  // Adjacent transects occasionally meet on the inside of a very tight turn.
  // Keep the first sample of each 20 cm cell, without moving any road vertex.
  const k=key(Math.floor(x*5),Math.floor(y*5));
  if(cloud.has(k))return;
  cloud.set(k,true);vertex(x,y,field.sample(x,y));
}
const minX=grid.minX,minY=grid.minY,maxX=minX+(grid.columns-1)*grid.spacingM,maxY=minY+(grid.rows-1)*grid.spacingM;
for(let j=0;j<grid.rows;j++)for(let i=0;i<grid.columns;i++)addFieldPoint(minX+i*grid.spacingM,minY+j*grid.spacingM);
const strideForOffset=new Map([[6.5,1],[8,2],[10,3],[14,3],[20,3],[40,4],[80,6],[160,10]]);
for(const [station,[cx,cy,rx,ry]] of sections.frames.entries())for(const offset of sections.offsetsM){
  const stride=strideForOffset.get(Math.abs(offset));
  if(!stride||station%stride!==((offset<0?0:1)%stride))continue;
  const x=cx+offset*rx,y=cy+offset*ry;
  if(x>minX&&x<maxX&&y>minY&&y<maxY)addFieldPoint(x,y);
}
const xy=vertices.map(v=>v.slice(0,2));
const cells=cdt2d(xy,constraints);
const ground=[],banks=[],underlay=[];
function emit(out,a,b,c){
  const area=orient(vertices[a],vertices[b],vertices[c]);
  if(Math.abs(area)<1e-12)throw Error('Degenerate terrain triangle.');
  if(area>0)out.push(a,b,c);else out.push(a,c,b);
}
for(const [a,b,c] of cells){
  const x=(vertices[a][0]+vertices[b][0]+vertices[c][0])/3,y=(vertices[a][1]+vertices[b][1]+vertices[c][1])/3;
  if(inRoad(x,y))continue;
  const near=roadGrid.has(key(Math.floor(x/cellSize),Math.floor(y/cellSize)));
  emit(near?banks:ground,a,b,c);
}
// Use the very same asphalt bands and diagonal as the renderer. The inner concrete
// banking has extra lateral stations; around its ends some bands are triangles.
for(let i=0;i<road.length;i++){
  const a=road[i],b=road[(i+1)%road.length];
  const strips=[[a.outerLeft,b.outerLeft,b.left,a.left],...roadGeometry.pavementBands(a,b),[a.right,b.right,b.outerRight,a.outerRight]];
  for(const strip of strips){
    const ids=strip.map(p=>vertex(p.x,p.y,p.z-clearanceM));
    for(let j=1;j<ids.length-1;j++)emit(underlay,ids[0],ids[j],ids[j+1]);
  }
}
if(vertices.length>65535)throw Error('Terrain vertex count exceeds the uint16 index format.');
const allIndices=[...ground,...banks,...underlay];
// An unpaired edge anywhere except the regional grid perimeter indicates a road seam or a bad input constraint.
const edgeCounts=new Map();
for(let i=0;i<allIndices.length;i+=3)for(let j=0;j<3;j++){
  const a=allIndices[i+j],b=allIndices[i+(j+1)%3],k=Math.min(a,b)*65536+Math.max(a,b);
  edgeCounts.set(k,(edgeCounts.get(k)||0)+1);
}
for(const [pair,count] of edgeCounts){
  if(count===2)continue;
  const a=vertices[Math.floor(pair/65536)],b=vertices[pair%65536];
  const border=(a[0]===b[0]&&(a[0]===minX||a[0]===maxX))||(a[1]===b[1]&&(a[1]===minY||a[1]===maxY));
  if(count!==1||!border)throw Error('Non-manifold terrain edge at '+[a,b,count].join(' '));
}
function bytes(values,size,method){
  const buffer=Buffer.alloc(values.length*size);values.forEach((v,i)=>buffer[method](v,i*size));return buffer;
}
const xyz=bytes(vertices.flat(),8,'writeDoubleLE'),indices=bytes(allIndices,2,'writeUInt16LE');
const roadXYZ=road.flatMap(r=>['outerLeft','left','right','outerRight'].flatMap(side=>[r[side].x,r[side].y,r[side].z]));
const packed={version:1,circuitId:circuit.id,encoding:'base64-le',clearanceM,vertexCount:vertices.length,triangleCount:indices.length/6,
  source:{id:relief.source.id,attribution:relief.source.attribution,reliefSha256:sha256(reliefBytes),roadSha256:sha256(bytes(roadXYZ,8,'writeDoubleLE')),meshSha256:sha256(Buffer.concat([xyz,indices]))},
  bounds:{minX,minY,maxX,maxY,width:maxX-minX,height:maxY-minY},grid:{cell:grid.spacingM},
  faceRuns:[{kind:'context-ground',count:ground.length/3},{kind:'terrain-bank',count:banks.length/3},{kind:'terrain-underlay',count:underlay.length/3}],
  positionsF64:xyz.toString('base64'),indicesU16:indices.toString('base64')};
const target=path.join(__dirname,'de-20832-mesh.js');
fs.writeFileSync(target,'/* Generated with bake-nordschleife.cjs. Sources and build instructions in README.md. */\n'+
  '(function(root){const mesh='+JSON.stringify(packed)+';if(typeof module!=="undefined"&&module.exports)module.exports=mesh;root.NordschleifeTerrainMesh=mesh;})(typeof window!=="undefined"?window:globalThis);\n');
console.log(packed.vertexCount+' vertices, '+packed.triangleCount+' triangles; '+JSON.stringify(packed.faceRuns));
