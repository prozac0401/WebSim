'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const Race=require('./race-engine'),track=Race.buildTrack(require('./circuits').find(c=>c.id==='de-20832'));
const entry=require('./nordschleife-entry').build(track);
const height=require('./circuit-terrain').unpack(require('./data/terrain/de-20832-mesh')).sampleHeight;
const api=require('./nordschleife-entry-plaza'),plaza=api.build(track,entry,height);
const gate=entry.gates[1],ca=Math.cos(gate.angle),sa=Math.sin(gate.angle);
const local=p=>({u:(p.x-gate.x)*ca+(p.y-gate.y)*sa,v:-(p.x-gate.x)*sa+(p.y-gate.y)*ca});
const xy=(u,v)=>({x:gate.x+u*ca-v*sa,y:gate.y+u*sa+v*ca});
const feature=name=>plaza.faces.filter(f=>f.plazaPart===name);
test('the level gatehouse and parking kiosk foundations reach the sloping ground around their whole footprint',()=>{
  for(const name of ['plinth','white-kiosk','red-cabinet']){
    const walls=feature(name).slice(1);
    assert.equal(walls.length,4);
    for(const wall of walls){
      const [a,b]=wall.vertices;
      for(let i=0;i<=32;i++){
        const t=i/32;
        assert(a.z+(b.z-a.z)*t<=height(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t),name);
      }
    }
    assert(feature(name)[0].vertices.every(p=>p.z===feature(name)[0].vertices[0].z));
  }
});
function inside(p,ring){
  let yes=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;
  }
  return yes;
}
test('mapped gatehouse matches the orthophoto rectangle and leaves all three car routes clear',()=>{
  const rim=plaza.footprint.map(local);
  assert(Math.abs(Math.max(...rim.map(p=>p.u))-7.05)<.04);
  assert(Math.abs(Math.min(...rim.map(p=>p.u))+6.53)<.04);
  assert(Math.abs(Math.min(...rim.map(p=>p.v))-7.04)<.04);
  assert(Math.abs(Math.max(...rim.map(p=>p.v))-14.60)<.04);
  for(const gate of entry.gates){
    const lane=entry.lanes[gate.lane];
    for(let d=lane.gateDistance-10;d<lane.gateDistance+11;d+=.5){
      const p=lane.sample(d);
      for(const v of [-1.14,0,1.14]){
        const wheel={x:p.x-Math.sin(p.angle)*v,y:p.y+Math.cos(p.angle)*v};
        assert(!inside(wheel,plaza.footprint),gate.lane+' building');
        assert(!feature('walkway').some(f=>inside(wheel,f.vertices)),gate.lane+' curb');
        assert(!feature('bollard').some(f=>inside(wheel,f.vertices)),gate.lane+' bollard');
      }
    }
  }
  const roof=feature('roof');assert(roof.length>=6);
  assert(feature('window-frame').length>=2&&feature('shutter-slat').length>0);
  const roofZ=roof.flatMap(f=>f.vertices).map(p=>p.z);
  assert(Math.max(...roofZ)-Math.min(...roofZ)>.40,'shallow curved roof rises to crown');
  for(const f of plaza.faces)assert(f.vertices.every(p=>Number.isFinite(p.x+p.y+p.z)));
  assert.equal(api.build({id:'inje'},entry,height),null);
});
test('the spectator forecourt meets the right-hand road apron, car park and public access',()=>{
  const asphalt=feature('forecourt').concat(feature('access-road'));
  for(const [u,v] of [[-38.2,12],[-15.5,10.4],[0,12.5],[10,12.6],[19,12],[25,11],[-43,40]]){
    const p=xy(u,v);assert(asphalt.some(f=>inside(p,f.vertices)),u+','+v+' lies on pavement');
    assert(plaza.contains(p.x,p.y),'no illustrative trees on the forecourt');
  }
  for(const u of [-20,-10,-.5,5,11]){
    const lo=entry.apronEdges.right.map(local);
    const k=lo.findIndex(p=>p.u>=u);
    const a=lo[k-1],b=lo[k],curb=a.v+(u-a.u)*(b.v-a.v)/(b.u-a.u);
    const p=xy(u,curb+.24);
    assert(feature('walkway').some(f=>inside(p,f.vertices)),'sidewalk follows the rendered road edge at '+u);
  }
  const bays=feature('bay-paving');
  for(const f of bays){
    const p=f.vertices[0];assert(inside(p,entry.parkingApron),'parking rows stay inside surveyed lot');
  }
  const rightSign=xy(21,10),roof=plaza.footprint;
  assert(!inside(rightSign,roof));
  assert(!require('./data/pits/de-20832.json').features.some(f=>f.properties?.osmUrl?.endsWith('/68276584')),
    'shared pit facility data must not generate a second gatehouse');
});
test('the rounded pedestrian island holds the objects visible from the operating webcam',()=>{
  const walk=feature('walkway');
  const onWalk=(u,v)=>walk.some(f=>inside(xy(u,v),f.vertices));
  assert(onWalk(-38.15,10.36),'rounded tip');
  assert(!onWalk(-38.15,6.00)&&!onWalk(-38.15,14.30),'both front corners stay open');
  for(const kind of ['lamp-post','red-cabinet','tree-well','bench-seat','waste-bin']){
    const f=feature(kind);assert(f.length>0);
    assert(f.some(s=>s.vertices.every(p=>walk.some(tile=>inside(p,tile.vertices)))),kind+' on pedestrian paving');
  }
  for(const f of feature('white-kiosk'))assert(f.vertices.every(p=>inside(p,entry.parkingApron)));
  assert(feature('roller-door').length&&feature('door').length&&feature('steps').length);
});

test('the two car parks and diner connect to the L93 roundabout without paving its central island',()=>{
  const ground=new Set(['forecourt','access-road','l93-roundabout','l93-road','l93-access']);
  const paint=plaza.faces.filter(f=>ground.has(f.plazaPart));
  const covered=(u,v)=>paint.some(f=>inside(xy(u,v),f.vertices));
  for(let v=12.13;v<64;v+=.5){
    assert(covered(-42.69-(v-10)*.013,v),'public entrance at '+v);
  }
  for(const [u,v] of [[-68.5,11.3],[-61.4,12],[-53.2,15],[-47.3,13],[-42.2,13.3],
    [-80,43.7],[-66.7,44.7],[-54.3,46.6],[-44.8,46.6],[-37.4,33.7],[-46.5,32.2],
    [-45.3,63.2],[-31.7,71.2],[-48,90.5],[-62,77.1],[-22.6,74.5]]){
    assert(covered(u,v),u+','+v+' lies on mapped access');
    const p=xy(u,v);assert(plaza.contains(p.x,p.y),'clear of procedural trees');
  }
  for(const [u,v] of [[-43.2,77.5],[-62,4],[-18,64]]){
    assert(!covered(u,v),'preserve grass at '+u+','+v);
  }
  assert(feature('splitter-mark').length&&feature('access-mark').length);
});
test('finished road triangles stay above the draped terrain between sampled vertices',()=>{
  const paved=new Set(['forecourt','access-road','l93-roundabout','l93-road','l93-access','walkway']);
  for(const f of plaza.faces.filter(f=>paved.has(f.plazaPart))){
    const [a,b,c]=f.vertices;
    for(let i=1;i<5;i++)for(let j=1;i+j<5;j++){
      const u=i/5,v=j/5,x=a.x+u*(b.x-a.x)+v*(c.x-a.x),y=a.y+u*(b.y-a.y)+v*(c.y-a.y);
      const z=a.z+u*(b.z-a.z)+v*(c.z-a.z);
      assert(z-height(x,y)>.014,f.plazaPart+' terrain puncture at '+x+','+y);
    }
  }
});
