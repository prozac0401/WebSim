'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Race=require('./race-engine.js');
const circuits=require('./circuits.js');
const Entry=require('./nordschleife-entry.js');
const Terrain=require('./circuit-terrain.js');
const mesh=require('./data/terrain/de-20832-mesh.js');
const track=Race.buildTrack(circuits.find(c=>c.id==='de-20832'));
const route=Entry.build(track);
const near=(a,b,epsilon=1e-7)=>assert(Math.abs(a-b)<epsilon,a+' and '+b+' differ');
function centre(s){
  const index=s/track.centerlineSpacing,i=Math.floor(index),t=index-i,a=track.points[i],b=track.points[(i+1)%track.points.length];
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
}

test('BTG boundaries lie on both mapped transverse structures, with entry between finish and start',()=>{
  assert.equal(Entry.build({id:'another-track'}),null);
  assert.equal(Entry.build(track),route);
  near(route.exitCenterS,19176.47,.1);
  near(route.mergeCenterS,19454.27,.1);
  near(route.timingStartCenterS,19842.69,.1);
  near(route.timingFinishCenterS,18108.04,.1);
  near(route.timedLength,19097.35,.1);
  assert(route.timingFinishCenterS<route.exitCenterS && route.exitCenterS<route.mergeCenterS && route.mergeCenterS<route.timingStartCenterS);
  for(const [s,line] of [[route.timingStartCenterS,route.bridge],[route.timingFinishCenterS,route.gantry]]){
    const q=centre(s),[a,b]=line.ends,dx=b.x-a.x,dy=b.y-a.y;
    near((q.x-a.x)*dy-(q.y-a.y)*dx,0,.0001);
    const t=((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy);
    assert(t>0 && t<1);
  }
});

test('new arrival and returning driver reach exactly the same gate and join tangentially',()=>{
  const ret=route.returnRoute,gate=route.gates.find(g=>g.active);
  near(route.gateDistance,28);
  near(route.length,127,.25);
  near(ret.length,283,.25);
  for(let s=0;s<=route.length;s+=1.35){
    const a=route.sample(s),b=ret.sample(s+ret.joinDistance);
    for(const k of ['x','y','z','angle','grade','curvature','centerS'])near(a[k],b[k]);
  }
  const p=route.sample(route.gateDistance);
  for(const k of ['x','y','z','angle'])near(p[k],gate[k]);
  assert.equal(route.gates.length,3);
  assert.equal(route.mergeIndicator,'left');
  const c=centre(p.centerS);
  assert((-Math.sin(p.angle)*(p.x-c.x)+Math.cos(p.angle)*(p.y-c.y))>12);
  for(const [s,tip] of [[route.exitCenterS,ret.sample(0)],[route.mergeCenterS,route.sample(route.length)]]){
    const onTrack=centre(s),ahead=centre(s+.1);
    for(const k of ['x','y','z'])near(tip[k],onTrack[k]);
    near(tip.angle,Math.atan2(ahead.y-onTrack.y,ahead.x-onTrack.x),.005);
  }
});

test('the access road sits above the packaged terrain from queue to merge and around the return',()=>{
  const terrain=Terrain.unpack(mesh),ret=route.returnRoute;
  for(let s=0;s<=ret.length;s+=.5){
    const p=ret.sample(s),ground=terrain.sampleHeight(p.x,p.y);
    assert(p.z>ground+.025 && p.z<ground+.8, 'surface clearance at '+s);
    assert(Number.isFinite(p.grade) && Math.abs(p.grade)<.12,'grade at '+s);
  }
  for(const lane of [route,ret]){
    assert.equal(lane.sample(-100).s,0);
    assert.equal(lane.sample(lane.length+100).s,lane.length);
  }
});
