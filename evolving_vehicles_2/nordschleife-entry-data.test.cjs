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
  near(route.length,126.35,.25);
  near(ret.length,281.57,.25);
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

test('all access lanes travel at odometer speed with a tangent that follows the driven curve', () => {
  const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  for (const lane of Object.values(route.lanes)) {
    const path = lane.returnRoute;
    for (let s = .05; s < path.length - .05; s += .05) {
      const a = path.sample(s - .05), p = path.sample(s), b = path.sample(s + .05);
      near(Math.hypot(b.x - a.x, b.y - a.y), .1, .0001);
      near(angleDiff(p.angle, angle(a, b)), 0, .0001);
      const turn = angleDiff(angle(p, b), angle(a, p));
      assert(Math.abs(turn) < .004, lane.lane + ' steering step at ' + s);
    }
  }
});

test('the selected route crosses only its own mapped gate on the first arrival and each return', () => {
  assert.equal(Entry.build(track), route.lanes.middle);
  assert.equal(Entry.build(track, 'center'), route.lanes.middle);
  const mid = route.lanes.middle.returnRoute;
  for (const [index, name] of ['left', 'middle', 'right'].entries()) {
    const entry = Entry.build(track, name), returning = entry.returnRoute;
    assert.equal(entry, route.lanes[name]);
    assert.equal(entry.lane, name);
    assert.equal(returning.lane, name);
    assert.equal(entry.gates.filter(g => g.active).length, 1);
    const gate = entry.gates[index];
    assert.equal(gate.active, true);
    const dx = Math.cos(gate.angle), dy = Math.sin(gate.angle);
    for (const branch of [entry, returning]) {
      const pose = branch.sample(branch.gateDistance);
      for (const k of ['x', 'y', 'z', 'angle']) near(pose[k], gate[k]);
      // Allow a 2.2 m-wide body and reserve the 0.5 m island footprint at each reader.
      for (let offset = -5; offset <= 5; offset += .25) {
        const car = branch.sample(branch.gateDistance + offset);
        const side = -(car.x - gate.x) * dy + (car.y - gate.y) * dx;
        assert(Math.abs(side) + 1.1 < entry.width / 2 - .25);
        for (const other of entry.gates.filter(g => !g.active)) {
          assert(Math.abs(-(car.x - other.x) * dy + (car.y - other.y) * dx) > entry.width / 2 + 1.1);
        }
      }
    }
    for (let s = 0; s < entry.length; s += 1.8) {
      const p = entry.sample(s), q = returning.sample(returning.joinDistance + s);
      for (const k of ['x', 'y', 'z', 'angle']) near(p[k], q[k]);
    }
    // The first 110 m of the return and the last 30 m of the merge use the same pavement.
    for (let s = 0; s <= 110; s += 2) {
      const p = returning.sample(s), q = mid.sample(s);
      for (const k of ['x', 'y', 'z']) near(p[k], q[k]);
    }
    for (let back = 0; back <= 30; back += 2) {
      const p = returning.sample(returning.length - back), q = mid.sample(mid.length - back);
      for (const k of ['x', 'y', 'z']) near(p[k], q[k]);
    }
    for (const k of ['exitCenterS', 'mergeCenterS', 'timingStartCenterS', 'timingFinishCenterS']) {
      near(entry[k], route[k]);
    }
  }
});

test('cars stay between the photographed exit stripes until the lanes open up', () => {
  const gate = route.gates[1], c = Math.cos(gate.angle), s = Math.sin(gate.angle);
  const gateside = p => -(p.x - gate.x) * s + (p.y - gate.y) * c;
  for (const [lane, left, right] of [['left', -5.75, -1.9], ['middle', -1.75, 2.0], ['right', 2.1, 5.1]]) {
    const path = route.lanes[lane];
    for (let d = 10; d <= 25; d += .5) {
      const pose = path.sample(path.gateDistance + d);
      // Allow the full body of a 2.2 m-wide, 5 m-long vehicle as its yaw changes.
      const yaw = pose.angle - gate.angle;
      const half = 1.1 * Math.abs(Math.cos(yaw)) + 2.5 * Math.abs(Math.sin(yaw));
      const center = gateside(pose);
      assert(center - half > left && center + half < right, lane + ' crosses an exit stripe at ' + d);
    }
  }
});

test('all toll lanes stay above the packaged terrain along the driver and wheel paths', () => {
  const terrain = Terrain.unpack(mesh);
  for (const entry of Object.values(route.lanes)) {
    const ret = entry.returnRoute;
    for (let s = 0; s <= ret.length; s += .5) {
      const p = ret.sample(s), ground = terrain.sampleHeight(p.x, p.y);
      assert(p.z > ground + .025 && p.z < ground + .8, 'surface clearance at ' + s);
      assert(Number.isFinite(p.grade) && Math.abs(p.grade) < .12, 'grade at ' + s);
      for (const offset of [-.85, .85]) {
        const wheelX = p.x - Math.sin(p.angle) * offset, wheelY = p.y + Math.cos(p.angle) * offset;
        assert(p.z > terrain.sampleHeight(wheelX, wheelY), 'wheel path at ' + s);
      }
    }
    for (const lane of [entry, ret]) {
      assert.equal(lane.sample(-100).s, 0);
      assert.equal(lane.sample(lane.length + 100).s, lane.length);
    }
  }
});

test('the mapped track-side fence runs outside the three toll lanes at the board station', () => {
  const gate = route.gates[1], leftGate = route.gates[0];
  const forward = {x: Math.cos(gate.angle), y: Math.sin(gate.angle)};
  function local(point) {
    const dx = point.x - gate.x, dy = point.y - gate.y;
    return {along: dx * forward.x + dy * forward.y, side: -dx * forward.y + dy * forward.x};
  }
  assert.equal(route.tracksideFence.length, 3);
  assert(route.tracksideFence.every(p => Number.isFinite(p.z)));
  const [before, after] = route.tracksideFence.slice(1).map(local);
  const station = 7;
  assert(before.along < station && after.along > station);
  const t = (station - before.along) / (after.along - before.along);
  const fenceSide = before.side + (after.side - before.side) * t;
  near(fenceSide, -8.42, .03);
  assert(fenceSide < local(leftGate).side - route.width / 2 - 2);
});

test('the T13 timing beam spans the mapped full-lap stripe',()=>{
  const design=require('./data/environment/overseas/de-20832-features.json');
  const stripe=design.metadata.roadMarkings.find(mark=>mark.id==='t13-timing-line');
  near(route.timingT13CenterS,stripe.atM);
  const road=require('./circuit-road').build(track),p=road.sample(stripe.atM);
  for(const [i,tip] of route.t13.ends.entries()){
    const d=(i-.5)*track.width;
    near(tip.x,p.x-Math.sin(p.angle)*d);
    near(tip.y,p.y+Math.cos(p.angle)*d);
  }
});
