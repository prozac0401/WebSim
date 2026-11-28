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
const scene=sceneAPI.build(route,terrain.sampleHeight,edge);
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
test('only the centre boom rises, around a stationary hinge, and both outside booms remain closed',()=>{
  const at=route.gates.find(g=>g.active),down=scene.armFaces(0).flatMap(f=>f.vertices),up=scene.armFaces(1).flatMap(f=>f.vertices);
  assert.strictEqual(scene.armFaces(1),scene.armFaces(1));
  const highest=points=>Math.max(...points.map(p=>p.z));
  assert(highest(up)>highest(down)+3.2);assert(highest(scene.armFaces(.5).flatMap(f=>f.vertices))>highest(down)+2);
  assert(Math.max(...down.map(p=>local(p,at).across))>route.width*.44);
  assert(Math.max(...up.map(p=>local(p,at).across))<-1.5);
  for(const f of parts('entry-barrier-arm'))assert(Math.abs(local(mean(f.vertices),at).across)>1.5);
  const wire=parts('entry-fence-wire');assert(wire.length);
  for(const f of wire)for(const pt of f.vertices){
    assert(route.returnRoute.points.every(q=>(q.x-pt.x)**2+(q.y-pt.y)**2>4),'no fence across slip road');
  }
  const strips=parts('entry-edge');
  for(const branch of [route,route.returnRoute]){
    const near=branch===route?branch.length:0,p=branch.sample(near);
    assert(!strips.some(f=>inFace(p,f.vertices)),'access stripes end on the right-hand main road edge');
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
