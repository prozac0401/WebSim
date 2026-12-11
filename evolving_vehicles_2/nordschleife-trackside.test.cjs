const test=require('node:test');
const assert=require('node:assert/strict');
const Race=require('./race-engine.js'),Road=require('./circuit-road.js'),Props=require('./nordschleife-trackside.js');
const circuit=require('./circuits.js').find(c=>c.id==='de-20832'),track=Race.buildTrack(circuit),road=Road.build(track);
const mesh=Props.build(track,road,()=>500);
function nearest(p){
  let d=Infinity,at;
  for(const q of track.points){const delta=(q.x-p.x)**2+(q.y-p.y)**2;if(delta<d){d=delta;at=q;}}
  const pose=road.sample(at.s);
  return {station:at.s,offset:-(p.x-pose.x)*Math.sin(pose.angle)+(p.y-pose.y)*Math.cos(pose.angle)};
}
const group=id=>mesh.faces.filter(f=>f.featureId===id);
test('mapped boards stay on their observed side, with the overhead span clear',()=>{
  assert.equal(Props.build({...track,id:'spa'},road,()=>0).faces.length,0);
  for(const [id,sign,lo,hi] of [['t13-pit-wall',1,0,170],['breidscheid-left-acoustic',-1,7920,8242],['breidscheid-right-acoustic',1,7935,8030],['exmuehle-wall-writing',-1,8183,8233],['exmuehle-section-sign',1,8190,8215]]){
    const points=group(id).flatMap(f=>f.vertices);assert.ok(points.length>8,id);
    for(const p of points.filter((_,i)=>i%43===0)){
      const q=nearest(p);
      assert.ok((q.station>=lo&&q.station<=hi)||(lo===0&&q.station>20780),id+' station '+q.station);
      assert.ok(sign*q.offset>=track.width*.5-.12,id+' safety margin '+q.offset);
    }
  }
  const panel=group('hohenrain-gantry').find(f=>f.kind==='gantry-panel');
  assert.ok(panel.vertices.every(p=>p.z>road.sample(20786).z+5));
});
test('livery, writing, and ribbed acoustic panels are drawn in the static scene',()=>{
  assert.ok(mesh.faces.length<4200);
  assert.ok(mesh.faces.every(f=>f.vertices.length>=3&&f.vertices.every(p=>[p.x,p.y,p.z].every(Number.isFinite))));
  const paint=group('t13-pit-wall'), colors=new Set(paint.map(f=>f.fill));
  for(const c of ['#c9432f','#83b4cb','#264066','#191d20','#528eb8','#e7e8df'])assert.ok(colors.has(c),c);
  assert.ok(group('breidscheid-left-acoustic').some(f=>f.fill==='#727d85'));
  for(const id of ['breidscheid-wall-writing','exmuehle-wall-writing','exmuehle-section-sign'])assert.ok(group(id).filter(f=>f.kind==='wall-graphic').length>20,id);
});
