'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Lod = require('./circuit-scene-lod.js');

function face(kind, vertices) {
  return {kind, vertices, fill:'#779459', center:{
    x:vertices.reduce((n,p)=>n+p.x,0)/vertices.length,
    y:vertices.reduce((n,p)=>n+p.y,0)/vertices.length
  }};
}
const point=(x,y,z=10)=>({x,y,z});
function patch() {
  const faces=[];
  for(let j=0;j<6;j++)for(let i=0;i<6;i++){
    const a=point(i*10,j*10), b=point(i*10+10,j*10), c=point(i*10+10,j*10+10), d=point(i*10,j*10+10);
    faces.push(face('context-ground',[a,b,c]),face('context-ground',[a,c,d]));
  }
  return faces;
}
const camera=distance=>({target:point(30,30),distance,f:600,cx:320,cy:180,cosYaw:1,sinYaw:0,cosPitch:0,sinPitch:1});

test('distant relief preserves every perimeter vertex and near land returns with fine detail',()=>{
  const ground=patch(), foliage=face('tree',[point(1,1),point(5,2),point(2,2,20)]);
  const post=face('tree-trunk',[point(1,1),point(2,1),point(2,2,18)]);
  const outside=face('road-asphalt',[point(9000,0),point(9010,0),point(9000,2)]);
  const faces=[...ground,foliage,post,outside], lod=Lod.build({faces,terrainGrid:{cell:10,minX:0,minY:0}}), batches=lod.batch(faces,true);
  const selected=()=>batches.filter(Lod.active).flatMap(b=>b.faces);
  const far=lod.update(camera(1800),640,360);
  assert.equal(far.visibleChunks,1);assert.equal(far.coarseTerrainChunks,1);
  const low=selected();assert.equal(low.length,25);assert(low.includes(foliage));assert(!low.includes(post));
  const boundary=new Set(low.filter(f=>f.kind==='context-ground').flatMap(f=>f.vertices).filter(p=>p.x===0||p.x===60||p.y===0||p.y===60).map(p=>p.x+','+p.y));
  assert.equal(boundary.size,24);
  lod.update(camera(80),640,360);
  assert.equal(selected().length,74);assert(selected().includes(post));assert(!selected().includes(outside));
  const model=ground.map(f=>({...f}));model[0].landCover='#465c3b';
  const mixed=Lod.build({faces:model,terrainGrid:{cell:10,minX:0,minY:0}});
  assert.equal(mixed.update(camera(1800),640,360).coarseTerrainChunks,0);
});

test('frustum uses the entire bounds of a spanning face, even when its centre is outside',()=>{
  const bridge=face('road-bridge',[point(-20,0),point(9000,0),point(9000,20)]);
  const lod=Lod.build({faces:[bridge]}), [batch]=lod.batch([bridge]);
  lod.update(camera(80),640,360);
  assert(Lod.active(batch));
});

test('distant hills under both ends of a building retain the terrain used by its foundations',()=>{
  const ground=Array.from({length:3},(_,tile)=>patch().map(f=>face(f.kind,
    f.vertices.map(p=>point(p.x+60*tile,p.y,p.z))))).flat();
  const wall=face('pit-building',[point(57,20),point(63,20),point(63,20,18),point(57,20,18)]);
  const lod=Lod.build({faces:[...ground,wall],terrainGrid:{cell:10,minX:0,minY:0}});
  const batches=lod.batch(ground,true);
  lod.update(camera(1800),640,360);
  assert.deepEqual(batches.filter(b=>b.kind==='coarse'&&Lod.active(b)).map(b=>b.chunk.i),[2]);
  assert.equal(batches.filter(b=>b.kind==='always'&&Lod.active(b)).flatMap(b=>b.faces).length,144);
});
