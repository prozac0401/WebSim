'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const mesh = require('./de-20832-mesh.js');
const Race = require('../../race-engine.js');
const CircuitRoad = require('../../circuit-road.js');
const Terrain = require('../../circuit-terrain.js');
const circuit = require('../../circuits.js').find(c=>c.id===mesh.circuitId);
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

test('packed Nordschleife terrain covers its whole grid with a closed road seam',()=>{
  const positions=Buffer.from(mesh.positionsF64,'base64'),indices=Buffer.from(mesh.indicesU16,'base64');
  assert.equal(positions.length,mesh.vertexCount*24);
  assert.equal(indices.length,mesh.triangleCount*6);
  assert.equal(hash(Buffer.concat([positions,indices])),mesh.source.meshSha256);
  const vertex=(i,axis)=>positions.readDoubleLE(i*24+axis*8);
  let area=0;
  const uses=new Map();
  for(let face=0;face<mesh.triangleCount;face++){
    const ids=[0,1,2].map(j=>indices.readUInt16LE((face*3+j)*2));
    assert(ids.every(i=>i<mesh.vertexCount&&Number.isFinite(vertex(i,2))));
    const [a,b,c]=ids,twiceArea=(vertex(b,0)-vertex(a,0))*(vertex(c,1)-vertex(a,1))-(vertex(b,1)-vertex(a,1))*(vertex(c,0)-vertex(a,0));
    assert(twiceArea>0);area+=twiceArea/2;
    for(let j=0;j<3;j++){
      const u=ids[j],v=ids[(j+1)%3],key=Math.min(u,v)*65536+Math.max(u,v);
      uses.set(key,(uses.get(key)||0)+1);
    }
  }
  const bounds=mesh.bounds;
  for(const [key,count] of uses){
    if(count===2)continue;
    const a=Math.floor(key/65536),b=key%65536;
    assert.equal(count,1);
    const border=(axis,min,max)=>vertex(a,axis)===vertex(b,axis)&&[min,max].includes(vertex(a,axis));
    assert(border(0,bounds.minX,bounds.maxX)||border(1,bounds.minY,bounds.maxY));
  }
  assert(Math.abs(area-bounds.width*bounds.height)<.01);
  assert.equal(mesh.faceRuns.reduce((sum,run)=>sum+run.count,0),mesh.triangleCount);
  assert(mesh.triangleCount<80500,'offline simplification stays within the triangle budget');
});

test('baked vertices follow the current road edges and identified relief source',()=>{
  const sourcePath=path.join(__dirname,'../environment/overseas/de-20832-relief.json');
  assert.equal(hash(fs.readFileSync(sourcePath)),mesh.source.reliefSha256);
  const edges=CircuitRoad.build(Race.buildTrack(circuit)).edges,buf=Buffer.alloc(edges.length*4*3*8);
  const positions=Buffer.from(mesh.positionsF64,'base64');let i=0;
  edges.forEach((edge,row)=>{
    for(const key of ['outerLeft','left','right','outerRight']){
      for(const axis of ['x','y','z']){buf.writeDoubleLE(edge[key][axis],i);i+=8;}
    }
    for(const [side,key] of ['outerLeft','outerRight'].entries()){
      const offset=(row*2+side)*24;
      assert.equal(positions.readDoubleLE(offset),edge[key].x);
      assert.equal(positions.readDoubleLE(offset+8),edge[key].y);
      assert.equal(positions.readDoubleLE(offset+16),edge[key].z-mesh.clearanceM);
    }
  });
  assert.equal(mesh.clearanceM,.07);
  assert.equal(hash(buf),mesh.source.roadSha256);
});

test('the terrain sampler keeps the seven-centimetre gap under the Karussell concrete banks',()=>{
  const road=CircuitRoad.build(Race.buildTrack(circuit)),terrain=Terrain.unpack(mesh);
  let bankedStrips=0;
  for(let i=0;i<road.edges.length;i++){
    const a=road.edges[i],b=road.edges[(i+1)%road.edges.length];
    const bands=road.pavementBands(a,b);
    if(bands.length<2)continue;
    bankedStrips++;
    for(const strip of bands)for(let j=1;j+1<strip.length;j++){
      const tri=[strip[0],strip[j],strip[j+1]];
      const mean=axis=>tri.reduce((sum,p)=>sum+p[axis],0)/3;
      assert(Math.abs(terrain.sampleHeight(mean('x'),mean('y'))-mean('z')+mesh.clearanceM)<1e-6);
    }
  }
  assert(bankedStrips>0);
});
