'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Race=require('./race-engine'),track=Race.buildTrack(require('./circuits').find(c=>c.id==='de-20832'));
const route=require('./nordschleife-entry').build(track);
const Terrain=require('./circuit-terrain'),terrain=Terrain.unpack(require('./data/terrain/de-20832-mesh'));
const road=require('./circuit-road').build(track),sceneAPI=require('./tourist-entry-scene');
const half=track.width/2+Math.min(1.1,track.width*.065);
function edge(s,x,y){
  const m=road.sample(s);
  return {distance:-(x-m.x)*Math.sin(m.angle)+(y-m.y)*Math.cos(m.angle)-half,z:m.z};
}
const scene=sceneAPI.build(route,terrain.sampleHeight,edge,track.points);
function inFace(p,vertices){
  let inside=false;
  for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
    const a=vertices[i],b=vertices[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}
const mean=v=>v.reduce((p,q)=>({x:p.x+q.x/v.length,y:p.y+q.y/v.length,z:p.z+q.z/v.length}),{x:0,y:0,z:0});
const local=(p,b)=>({along:(p.x-b.x)*Math.cos(b.angle)+(p.y-b.y)*Math.sin(b.angle),across:-(p.x-b.x)*Math.sin(b.angle)+(p.y-b.y)*Math.cos(b.angle)});
const parts=kind=>scene.faces.filter(f=>f.kind===kind);
test('every ticket island and every lane sits on the paved fan; the parking apron is also paved',()=>{
  const paved=parts('asphalt'),covered=p=>paved.some(f=>inFace(p,f.vertices));
  for(const gate of route.gates){
    assert(covered(gate),'pavement beneath vehicle');
    const left=route.width/2+.32;
    const island={x:gate.x+Math.sin(gate.angle)*left-Math.cos(gate.angle),y:gate.y-Math.cos(gate.angle)*left-Math.sin(gate.angle)};
    assert(covered(island),'asphalt beyond the ticket reader island');
    assert(scene.contains(island.x,island.y,.5),'no procedural tree at gate');
  }
  const p=mean(route.parkingApron);assert(covered(p));assert(scene.contains(p.x,p.y,0));
  for(const f of paved)for(const p of f.vertices)assert(Number.isFinite(p.z));
  assert.equal(sceneAPI.build(null),null);
});
test('each selected lane opens its own boom while both adjacent ticket lanes stay closed',()=>{
  const allDown=scene.armFaces(0);
  assert.strictEqual(scene.armFaces(0,'left'),allDown);
  for(const gate of route.gates){
    const at=gate.lane,closed=allDown.filter(f=>f.lane===at),open=scene.armFaces(1,at),mid=scene.armFaces(.5,at);
    const vertices=list=>list.filter(f=>f.lane===at).flatMap(f=>f.vertices);
    const highest=list=>Math.max(...vertices(list).map(p=>p.z));
    assert(closed.length>0);
    assert(highest(open)>highest(allDown)+3.2);
    assert(highest(mid)>highest(allDown)+2);
    assert(Math.max(...vertices(allDown).map(p=>local(p,gate).across))>route.width*.44);
    assert(Math.max(...vertices(open).map(p=>local(p,gate).across))<-1.5);
    assert.strictEqual(scene.armFaces(1,at),open);
    assert.deepEqual(open.filter(f=>f.lane!==at),allDown.filter(f=>f.lane!==at));
    assert.deepEqual(mid.filter(f=>f.lane!==at),allDown.filter(f=>f.lane!==at));
  }
  assert.equal(parts('entry-barrier-arm').length,0,'no baked closed duplicate obstructs the selected lane');
  const wire=parts('entry-fence-wire');assert(wire.length);
  const paved=parts('asphalt');
  for(const lane of Object.values(route.lanes)){
    for(const q of lane.returnRoute.points){
      if(edge(q.centerS,q.x,q.y).distance>.2)assert(paved.some(f=>inFace(q,f.vertices)),lane.lane+' stays on pavement at '+q.s);
      assert(wire.every(f=>f.vertices.every(pt=>(q.x-pt.x)**2+(q.y-pt.y)**2>4)),lane.lane+' stays clear of the fence');
    }
  }
  for(const branch of [route,route.returnRoute]){
    const p=branch.sample(branch===route?branch.length:0);
    assert(!parts('entry-edge').some(f=>inFace(p,f.vertices)),'access stripes end on the right-hand main road edge');
  }
});
function segmentDistance(p,a,b){
  const x=b.x-a.x,y=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y)));
  return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y);
}
const distanceToLine=(p,line)=>Math.min(...line.slice(1).map((b,i)=>segmentDistance(p,line[i],b)));
test('the entire display sits beside the mapped fence, outside every toll lane and the main road shoulder',()=>{
  const display=parts('entry-display');assert.equal(display.length,10,'one two-piece structure');
  const gate=route.gates[1],station=route.sample(route.gateDistance+7).centerS;
  for(const p of display.flatMap(f=>f.vertices)){
    assert(edge(station,p.x,p.y).distance>.24,'mainline shoulder');
    assert(distanceToLine(p,route.apronEdges.left)>1.18+.20,'plaza shoulder');
    assert(local(p,gate).across<-6.7);
  }
  const pole=display[0].vertices;assert(distanceToLine(mean(pole),route.tracksideFence)<.27);
  const other=sceneAPI.build(route.lanes.right,terrain.sampleHeight,edge,track.points);
  assert.deepEqual(other.faces,scene.faces,'switching the selected lane never shifts the plaza fixtures');
});
test('approach markings follow photographed positions; close-range printing shares the spatial LOD batches',()=>{
  const lod=require('./circuit-scene-lod').build({faces:scene.faces});
  const heads=parts('entry-direction-arrow').filter(f=>f.vertices.length===3);
  const rows=route.gates.map(g=>heads.filter(f=>{
    const p=local(mean(f.vertices),g);
    return Math.abs(p.along+2.65)<.09&&Math.abs(p.across+route.width/2+.12)<.29;
  }).map(f=>Math.sign(local(f.vertices[1],g).across-local(mean(f.vertices),g).across)).sort());
  assert.deepEqual(rows,[[1],[-1,1],[-1,1]]);
  for(const kind of ['entry-camera-sign','entry-car-only','entry-access-limit','entry-auxiliary-sign','entry-reader-pad','entry-straight','entry-regulation-panel','entry-fence-notice']){
    assert(parts(kind).length,kind);
  }
  const close=parts('entry-caption').concat(parts('entry-restriction-marks'),parts('entry-course-outline'));
  assert(parts('entry-course-outline').length>=80,'the right-side sign shows the circuit shape');
  assert(lod.batch(close).every(b=>b.kind==='detail'),'unreadable print is culled at distance');
  assert(lod.batch(parts('entry-regulation-panel').filter(f=>!f.detail)).every(b=>b.kind==='always'),'sign silhouettes remain');
  const board=parts('entry-course-board');assert(board.length);
  for(const p of board.flatMap(f=>f.vertices)){
    assert(distanceToLine(p,route.apronEdges.right)>.75+.5,'board clears the outside tarmac edge');
    assert(local(p,route.gates[1]).across>4);
  }
});
test('BTG timing stations pass under the single existing road bridge and the measured finish gantry',()=>{
  const pits=require('./pit-facilities').build(track,require('./pit-facility-data')[track.id]);
  const bridge=pits.faces.filter(f=>f.featureId==='antoniusbuche-road-bridge');
  const start=road.sample(route.timingStartCenterS),finish=road.sample(route.timingFinishCenterS);
  const soffit=bridge.filter(f=>f.kind==='road-bridge-soffit'&&inFace(start,f.vertices));
  assert(soffit.length&&soffit.every(f=>f.vertices.every(p=>p.z-start.z>4.8)));
  assert(bridge.some(f=>f.kind==='road-bridge-rail'));
  assert(parts('btg-gantry-panel').some(f=>inFace(finish,f.vertices)&&f.vertices.every(p=>p.z-finish.z>5)));
  assert(parts('btg-gantry-letter').length);
});
