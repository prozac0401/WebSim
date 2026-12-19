'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const Race=require('./race-engine.js'), Session=require('./continuous-race.js'), Tune=require('./tuning-evolution.js');
const Pose=require('./driving-pose.js'), circuits=require('./circuits.js');
const Tourist=require('./nordschleife-tourist-run.js');
const EntryScene=require('./tourist-entry-scene.js');
const circuit=circuits.find(c=>c.id==='de-20832');
const stock=()=>Tune.createPopulation({vehicleId:'supra',budget:0,seed:31415});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(v,expected,epsilon=1e-7)=>assert.ok(Math.abs(v-expected)<epsilon,v+' vs '+expected);

function pavedAt(faces, x, y) {
  return faces.some(({vertices}) => {
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const a = vertices[i], b = vertices[j];
      if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside;
    }
    return inside;
  });
}

test('tourist entry stops before the toll arm, waits for full clearance and signals on the merge',()=>{
  const race=new Race({circuit,entrants:stock(),laps:1}),car=race.cars[0],route=race.entryRoute;
  assert.equal(car.speed,0);assert.equal(car.entry.phase,'approach');assert.ok(car.distance<0);
  assert.ok(dist(Pose.sampleCar(race,car),route.sample(0))<.001);
  assert.ok(dist(Pose.sampleCar(race,car),race.sample(0))>300);
  const seen=new Set(), lamps=new Set();let stoppedAt, waitingSince, firstCross, firstAbove30, held30=false;
  const gate=car.entry.layout.firstDistance+route.gateDistance;
  while(car.timingStartedAt===null&&race.time<100){
    race.step(1/30); const e=car.entry, p=race.sampleForCar(car,car.distance);
    seen.add(e.phase);
    const sinceGate=car.distance-gate;
    if (sinceGate>0 && sinceGate<=300) {
      assert.ok(car.speed<=30/3.6+1e-6,'30 km/h through the posted 300 m');
      if(sinceGate>150 && car.speed>29.9/3.6)held30=true;
    }
    if(sinceGate>0 && car.speed>30.01/3.6)firstAbove30??=sinceGate;
    if(e.phase==='waiting'||e.phase==='opening'){
      stoppedAt??=car.distance;waitingSince??=race.time;
      near(stoppedAt,car.distance);assert.equal(car.speed,0);
      assert.ok(e.routeDistance+car.spec.lengthMm/2000<route.gateDistance);
      if(e.phase==='opening')assert.ok(e.gateOpen>0&&e.gateOpen<1);
      assert.equal(p.pathKind,'entry');near(race.elapsedForCar(car),0);
    }
    if(e.phase==='approach')assert.ok(car.speed<=12/3.6+1e-6);
    if(!firstCross&&e.routeDistance+car.spec.lengthMm/2000>=route.gateDistance){
      firstCross=race.time;assert.equal(e.gateOpen,1);
    }
    if(e.indicator==='left')lamps.add(e.indicatorOn);
    if(car.timingStartedAt===null){near(race.lapElapsedForCar(car),0);near(race.progressForCar(car),0);}
  }
  assert.ok(held30 && firstAbove30>300,'holds posted speed and accelerates after the restriction');
  assert.ok(firstCross-waitingSince>2.5);assert.deepEqual([...lamps].sort(),[false,true]);
  assert.deepEqual([...seen],['approach','waiting','opening','released','outlap','timed']);
  assert.equal(car.entry.indicator,null);assert.ok(car.timingStartedAt>firstCross);
  near(race.elapsedForCar(car),race.time-car.timingStartedAt);
});

test('individual BTG start and finish cross the mapped bridge and gantry axes on each run',()=>{
  const race=new Race({circuit,entrants:stock(),laps:3}),car=race.cars[0],g=car.entry.layout;
  const asphalt=EntryScene.build(race.entryRoute).faces.filter(f=>f.kind==='asphalt');
  function beamDistance(p,[a,b]){return Math.abs((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x))/dist(a,b);}
  for(let i=0;i<3;i++){
    near(beamDistance(race.sampleForCar(car,i*g.cycle),race.entryRoute.bridge.ends),0,1e-6);
    near(beamDistance(race.sampleForCar(car,race.lapEndDistanceForCar(car,i+1)),race.entryRoute.gantry.ends),0,1e-6);
  }
  for(const d of [g.firstDistance+g.laneEnd,g.firstDistance+g.laneEnd+g.firstTail.length,
    g.exitStart,g.returnStart,g.returnStart+g.returnLaneEnd,g.returnStart+g.returnLaneEnd+g.returnTail.length]){
    const a=Pose.sampleCar(race,car,d-.001),b=Pose.sampleCar(race,car,d+.001);
    assert.ok(dist(a,b)<.003);assert.ok(Math.abs(a.z-b.z)<.002);
    assert.ok(Math.cos(a.angle-b.angle)>.9999);
    near(a.curvature,b.curvature,1e-5);
    near(a.grade,b.grade,1e-4);
  }
  for(const connector of [g.firstTail,g.diverge]){
    // Odometer increments describe actual travel even as steering changes.
    for(let s=.25;s<connector.length;s+=.25){
      const a=connector.sample(s-.25),b=connector.sample(s);
      near(dist(a,b),.25,.0005);
      const u=b.centerS/race.track.centerlineSpacing,index=Math.floor(u);
      const p=race.track.points[index],q=race.track.points[index+1];
      for(const side of [-1,1]) {
        const halfWidth=side*car.spec.widthMm/2000;
        const x=b.x-Math.sin(b.angle)*halfWidth,y=b.y+Math.cos(b.angle)*halfWidth;
        const lateral=((q.x-p.x)*(y-p.y)-(q.y-p.y)*(x-p.x))/dist(p,q);
        assert.ok(Math.abs(lateral)<race.track.width/2 || pavedAt(asphalt,x,y),
          'connector stays on the main straight or its overlapping access lane');
      }
    }
  }
});

test('all toll lanes protect the entering car and preserve the 300 m noise zone on every entry', () => {
  const entrants = Tune.createPopulation({vehicleId:'supra', budget:30, count:3, seed:31415});
  function roadFrame(track, p) {
    const i = Math.floor(p.centerS / track.centerlineSpacing), a = track.points[i], b = track.points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, angle = Math.atan2(dy, dx);
    return {
      side: (dx * (p.y - a.y) - dy * (p.x - a.x)) / Math.hypot(dx, dy),
      heading: Math.atan2(Math.sin(p.angle - angle), Math.cos(p.angle - angle))
    };
  }
  for (const mode of ['continuous', 'gate']) {
    const race = new Race({circuit, entrants, laps:3, touristRepeat:mode});
    const route = race.entryRoute;
    const faces = EntryScene.build(route).faces, asphalt = faces.filter(f => f.kind === 'asphalt');
    const cones = faces.filter(f => f.kind === 'entry-cone-base' &&
      f.vertices.every(p => p.z === f.vertices[0].z)).map(f => ({
        x: f.vertices.reduce((sum, p) => sum + p.x, 0) / f.vertices.length,
        y: f.vertices.reduce((sum, p) => sum + p.y, 0) / f.vertices.length
      }));
    assert.ok(cones.length >= 6);
    assert.deepEqual(race.cars.map(car => car.entry.lane).sort(), ['left', 'middle', 'right']);
    for (const car of race.cars) {
      const g = car.entry.layout, gates = [g.firstDistance + g.drivingLane.gateDistance];
      if (mode === 'gate') {
        gates.push(g.returnStart + g.drivingRoad.gateDistance, g.cycle + g.returnStart + g.drivingRoad.gateDistance);
      }
      for (const gate of gates) {
        const scanner = g.route.gates.find(post => post.active);
        assert.ok(dist(race.sampleForCar(car, gate), scanner) < .01);
        let previous = 30 / 3.6;
        for (const metres of [200, 299.99, 300, 300.01, 310, 340, 380]) {
          car.distance = gate + metres;
          const pos = Tourist.state(car, 0), cap = Tourist.speedLimit(car, pos);
          near(pos.fromGate, metres);
          if (metres < 300) {
            near(cap, 30 / 3.6);
            near(car.entry.noiseZoneRemainingM, 300 - metres);
            assert.equal(car.entry.rollingOn, false);
          } else {
            if (metres === 300) near(cap, 30 / 3.6);
            else assert.ok(cap > previous && cap < 60 / 3.6, 'progressive power after the signed limit');
            if (metres > 300) {
              assert.equal(car.entry.noiseZoneRemainingM, null);
              assert.equal(car.entry.rollingOn, true);
            }
          }
          previous = cap;
        }
        assert.ok(previous > 59.8 / 3.6, 'approaches 60 before release');
        car.distance = gate + 381;
        assert.equal(Tourist.speedLimit(car, Tourist.state(car, 0)), Infinity);
        assert.equal(car.entry.rollingOn, false);
        let besideCones = false, reachedMarker = false, reachedFlyingLine = false;
        for (let sinceGate = 30; sinceGate < 440; sinceGate += .5) {
          const distance = gate + sinceGate;
          const pose = race.sampleForCar(car, distance), frame = roadFrame(race.track, pose);
          const station = pose.centerS - route.mergeCenterS;
          if (sinceGate <= 60) assert.ok(Math.abs(pose.curvature) < .025, 'gate lanes gather with a radius over 40 m');
          if (sinceGate < 100 && Number.isInteger(sinceGate) && gate === gates[0]) {
            const dx = Math.cos(pose.angle), dy = Math.sin(pose.angle);
            for (const along of [-car.wheelbaseM / 2, car.wheelbaseM / 2]) for (const side of [-car.trackWidthM / 2, car.trackWidthM / 2]) {
              const wheel = {...pose, x:pose.x + along * dx - side * dy, y:pose.y + along * dy + side * dx};
              const pavedShoulder = race.track.width / 2 + Math.min(1.1, race.track.width * .065);
              assert.ok(Math.abs(roadFrame(race.track, wheel).side) < pavedShoulder || pavedAt(asphalt, wheel.x, wheel.y),
                car.entry.lane + ' keeps each wheel on asphalt');
            }
          }
          if (sinceGate < 90) for (const cone of cones) {
            const dx = cone.x - pose.x, dy = cone.y - pose.y;
            const along = dx * Math.cos(pose.angle) + dy * Math.sin(pose.angle);
            if (Math.abs(along) > 3.3) continue;
            const across = -dx * Math.sin(pose.angle) + dy * Math.cos(pose.angle);
            assert.ok(across < -1.48, car.entry.lane + ' body clears the cones on its left');
            besideCones = true;
          }
          if (Math.abs(station) < .5) {
            // Even the inside wheels should still be on the entry side here.
            assert.ok(frame.side > car.spec.widthMm / 2000, car.entry.lane + ' still right of centre');
            reachedMarker = true;
          }
          if (station >= 0) {
            assert.ok(Math.abs(frame.side) + car.spec.widthMm / 2000 < race.track.width / 2);
            assert.ok(Math.abs(frame.heading) < 3 * Math.PI / 180, 'shallow merge onto the straight');
          }
          if (Tourist.locate(car.entry, distance).section === 'outlap') {
            reachedFlyingLine = true;
            break;
          }
        }
        assert.ok(besideCones && reachedMarker && reachedFlyingLine, 'covers the entire driven merge');
      }
    }
  }
});

test('turn lamps share a 720 ms presentation period across speeds, immediate reversal and cancellation',()=>{
  const race=new Race({circuit,entrants:stock(),laps:2}),car=race.cars[0],entry=car.entry,g=entry.layout;
  car.distance=g.firstDistance+g.route.gateDistance+1;entry.waitingSince=0;
  let simulation=10;
  Tourist.setIndicatorClock(entry,5000);Tourist.state(car,simulation);
  assert.equal(entry.indicator,'left');assert.equal(entry.indicatorOn,true);
  // Change rates mid-flash, then sample a frame with no physics tick. The
  // passage of exactly 360/720 display ms determines both edges each time.
  let previous=0;
  for(const [elapsed,rate,on] of [[359,.5,true],[360,4,false],[719,128,false],
    [720,0,true],[1079,1,true],[1080,256,false],[1440,2,true],[10430,16,true]]){
    simulation+=(elapsed-previous)*rate/1000;previous=elapsed;
    Tourist.setIndicatorClock(entry,5000+elapsed);
    if(rate)Tourist.state(car,simulation);
    assert.equal(entry.indicatorOn,on,'display time '+elapsed);
    assert.equal(entry.indicatorPhaseMs,elapsed%720,'unscaled progress within each blink');
  }
  Tourist.setIndicatorClock(entry,5000+10450);assert.equal(entry.indicatorOn,false);
  car.distance=g.exitStart;
  Tourist.state(car,simulation);
  assert.equal(entry.indicator,'right');assert.equal(entry.indicatorOn,true);
  assert.equal(entry.indicatorPhaseMs,0,'changing direction starts a fresh sweep');
  car.distance=0;Tourist.state(car,simulation);
  assert.equal(entry.indicator,null);assert.equal(entry.indicatorOn,false);
});

test('the Supra 8AT cruises in a higher gear and finishes its kickdown before full acceleration', () => {
  const race = new Race({circuit, entrants:stock(), touristLane:'right'}), car = race.cars[0];
  const g = car.entry.layout, gate = g.firstDistance + g.drivingLane.gateDistance;
  const dt = Race.FIXED_DT, box = car.transmission;
  let stoppedShifts, cruiseGear, upshiftStart, measuredUpshift = false, fullPower = false;
  const downshifts = [];
  while (car.distance < gate + 390 && race.time < 120) {
    const previousGear = box.gear;
    race.step(dt);
    const metres = car.distance - gate;
    if (car.entry.phase === 'waiting' || car.entry.phase === 'opening') {
      stoppedShifts ??= box.shiftCount;
      assert.equal(box.shiftCount, stoppedShifts, 'stationary at the scanner');
    }
    if (metres > 0 && metres <= 300) assert.ok(car.speed <= 30 / 3.6 + 1e-6);
    if (metres > 80 && metres < 295) {
      cruiseGear ??= box.gear;
      assert.equal(box.gear, cruiseGear, 'steady 30 km/h does not hunt between gears');
      assert.ok(cruiseGear > 2 && box.rpm < 2200 && !box.shifting);
    }
    if (box.shifting && upshiftStart === undefined) upshiftStart = race.time;
    if (upshiftStart !== undefined && !box.shifting) {
      near(race.time - upshiftStart, box.durationSeconds, dt + 1e-6);
      measuredUpshift = true;
      upshiftStart = undefined;
    }
    if (box.gear < previousGear && metres > 300) {
      assert.equal(previousGear - box.gear, 1, 'one engaged ratio per rev match');
      if (downshifts.length) assert.ok(race.time - downshifts.at(-1) >= .65 - 1e-6);
      downshifts.push(race.time);
      assert.ok(car.entry.rollingOn && car.acceleration <= 1.31, 'kickdown occurs within the driver’s speed ramp');
    }
    if (metres > 300 && car.acceleration > 2 && !fullPower) {
      assert.ok(car.speed >= 59.95 / 3.6 && downshifts.length > 0);
      assert.equal(box.gear, 2, '60 km/h is beyond first gear and second delivers full engine power');
      assert.ok(box.rpm > 4900 && box.rpm < 5300 && !box.shifting);
      fullPower = true;
    }
  }
  assert.ok(measuredUpshift && fullPower && stoppedShifts !== undefined);
});

test('the tourist automatic shift schedule leaves the GR86 manual, Avante IVT and Ioniq EV on their own drives', () => {
  for (const [vehicleId, variantId, kind] of [
    ['gr86','gr86-2.4-rz-mt','MT'], ['avante',undefined,'IVT'], ['ioniq5','ioniq5-long-awd','EV']
  ]) {
    const entrant = Tune.createEntrant({vehicleId,variantId,budget:0});
    const race = new Race({circuit,entrants:[entrant]}), car = race.cars[0], box = car.transmission;
    const g = car.entry.layout, gate = g.firstDistance + g.drivingLane.gateDistance;
    assert.equal(box.transmissionType, kind);
    let observedCruise = false, observedPower = false;
    while (car.distance < gate + 390 && race.time < 120) {
      race.step(.05);
      const metres = car.distance - gate;
      if (kind === 'MT') {
        if (metres > 80 && metres < 300) assert.equal(box.gear, 1);
        // The manual driver follows the normal high-rpm 1→2 upshift at 55 km/h.
        if (metres > 380) assert.equal(box.gear, 2);
        assert.equal(box.downshiftCount, 0);
      } else {
        assert.equal(box.gear, null);
        assert.equal(box.shiftCount, 0);
      }
      observedCruise ||= metres > 200 && metres < 300;
      observedPower ||= metres > 380;
    }
    assert.ok(observedCruise && observedPower);
  }
});

test('eight one-make entrants take the three mapped gates in a repeatable order',()=>{
  const entrants=Tune.createPopulation({vehicleId:'supra',budget:30,count:8,seed:51});
  const race=new Race({circuit,entrants,laps:1}),lanes=['middle','left','right','middle','left','right','middle','left'];
  assert.deepEqual(race.cars.map(car=>car.entry.lane),lanes);
  const gates=race.cars.map((car,i)=>{
    const route=race.entryRoute.lanes[lanes[i]];
    assert.equal(car.entry.layout.route,route);
    assert.equal(car.entry.layout.road,route.returnRoute);
    const gate=route.gates.find(g=>g.active);
    assert.ok(dist(route.sample(route.gateDistance),gate)<.01);
    assert.ok(dist(route.returnRoute.sample(route.returnRoute.gateDistance),gate)<.01);
    return gate;
  });
  const stops=new Set(),crossings=new Set();
  while(race.time<90&&race.cars.some(car=>car.timingStartedAt===null)){
    race.step(.1);
    for(const car of race.cars){
      const {phase,gateOpen,routeDistance,layout}=car.entry,half=layout.halfCarLength;
      const sinceGate=car.distance-layout.firstDistance-layout.drivingLane.gateDistance;
      if(sinceGate>0 && sinceGate<=300)assert.ok(car.speed<=30/3.6+1e-6);
      if(phase==='waiting'){
        stops.add(car.id);assert.equal(car.speed,0);
        const nose=race.sampleForCar(car,car.distance+half);
        near(dist(nose,gates[car.id]),.8,.03);
      }
      if(!crossings.has(car.id)&&routeDistance+half>=layout.route.gateDistance){
        assert.equal(gateOpen,1);crossings.add(car.id);
      }
    }
  }
  assert.equal(stops.size,8);assert.equal(crossings.size,8);
  assert.ok(race.cars.every(car=>car.timingStartedAt>0));
});

test('three right-lane attempts return through the chosen gate and sum only the BTG splits',()=>{
  const entrants=stock(),session=new Session({circuit,entrants,seed:31415,laps:3,touristLane:'right'}),race=session.race,car=race.cars[0];
  const exits=new Set(),stops=new Set(),merges=new Set(),noiseZone=new Set(),starts=[];
  const gate=race.entryRoute.lanes.right.gates.find(g=>g.active);
  while(!race.finished&&race.time<3000){
    session.step(.25);
    assert.equal(car.entry.lane,'right');
    if(car.lastLapAt!==null) starts[car.lap]=car.lastLapAt;
    if(car.lap>0&&!car.finished){
      const g=car.entry.layout, gateOdometer=(car.lap-1)*g.cycle+g.returnStart+g.drivingRoad.gateDistance;
      if(car.distance>gateOdometer+150 && car.distance<=gateOdometer+300){
        assert.ok(car.speed<=30/3.6+1e-6);
        assert.ok(car.transmission.gear > 2, 'the automatic returns to quiet cruising on a repeated visit');
        noiseZone.add(car.lap);
      }
      if(car.distance>gateOdometer+374 && car.distance<gateOdometer+382)assert.equal(car.transmission.gear,2);
      if(car.entry.phase==='between'&&car.entry.indicator==='right')exits.add(car.lap);
      if(car.entry.phase==='waiting'){
        stops.add(car.lap);assert.equal(car.speed,0);assert.equal(car.entry.gateOpen,0);
        near(dist(race.sampleForCar(car,car.distance+car.entry.layout.halfCarLength),gate),.8,.03);
      }
      if(car.entry.indicator==='left')merges.add(car.lap);
      if(car.lastLapAt===null) {
        near(race.elapsedForCar(car),car.lapTimes.reduce((a,b)=>a+b,0));near(race.lapElapsedForCar(car),0);
      }
    }
  }
  for(const visits of [exits,stops,merges,noiseZone])assert.deepEqual([...visits],[1,2]);
  assert.ok(car.finished&&!car.dnf);
  assert.equal(car.lapTimes.length,3);near(car.finishTime,car.lapTimes.reduce((a,b)=>a+b,0));
  near(race.elapsedForCar(car),car.finishTime);near(race.lapElapsedForCar(car),car.lapTimes[2]);
  near(race.time,starts[2]+car.lapTimes[2]);
  for(let i=1;i<3;i++)assert.ok(starts[i]>starts[i-1]+car.lapTimes[i-1]+10);
  near(Tune.evaluate(entrants,race.standings())[0].fitness,car.finishTime);
  assert.ok(session.finishPlaying);
  assert.deepEqual(session.step(4,{watchId:car.id,auto:true}),[]);
  assert.ok(race.finishShot.car.distance>car.totalDistance);
  near(race.elapsedForCar(car),car.finishTime);
  const [event]=session.step(1,{watchId:car.id,auto:true});
  assert.ok(event);near(event.results[0].finishTime,car.finishTime);assert.equal(session.stockRun,2);
  assert.equal(session.race.cars[0].entry.phase,'approach');assert.equal(session.race.cars[0].timingStartedAt,null);
  assert.equal(session.race.cars[0].entry.gateOpen,0);assert.equal(session.race.cars[0].entry.lane,'right');
});

test('forecast forks isolate the moving gate state and non-Nordschleife starts keep their old clock',()=>{
  const entrants=Tune.createPopulation({vehicleId:'supra',count:2,budget:30,seed:71});
  const race=new Race({circuit,entrants,laps:1,touristLane:'left'});race.step(11.2);
  const fork=race.fork(),before={...race.cars[0].entry};
  for(const run of [race,fork])assert.deepEqual(run.cars.map(c=>c.entry.lane),['left','left']);
  fork.step(5);assert.deepEqual(race.cars[0].entry,before);assert.ok(fork.cars[0].distance>race.cars[0].distance);
  race.step(5);assert.deepEqual(race.cars[0].entry,fork.cars[0].entry);
  const other=new Race({circuit:circuits.find(c=>c.id!=='de-20832'),vehicleIds:['supra'],laps:1});
  assert.equal(other.entryRoute,null);assert.equal(other.cars[0].distance,0);
  other.step(1);assert.equal(other.elapsedForCar(other.cars[0]),other.time);
});

test('a T13 run uses the gate once, takes a flying start and times three complete uninterrupted laps',()=>{
  const session=new Session({circuit,entrants:stock(),laps:3,touristLane:'left',touristRepeat:'continuous'});
  const race=session.race,car=race.cars[0],entry=car.entry;
  assert.equal(entry.repeatMode,'continuous');assert.equal(entry.lane,'left');
  assert.strictEqual(entry.timing,race.touristTiming);
  const line=race.entryRoute.t13.ends,[a,b]=line;
  assert.deepEqual(entry.timing,{format:'T13',startCenterS:race.entryRoute.timingT13CenterS,
    finishCenterS:race.entryRoute.timingT13CenterS,lengthM:20832});
  for(let i=0;i<=3;i++){
    const station=i*car.trackLength,p=race.sampleForCar(car,station);
    const perpendicular=Math.abs((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x))/dist(a,b);
    assert.ok(perpendicular<1e-6);near(race.lapEndDistanceForCar(car,i),station);
    assert.ok(dist(race.sampleForCar(car,station-.001),race.sampleForCar(car,station+.001))<.0021);
  }
  let stops=0,wasStopped=false,sawMergeSignal=false,sawOutlap=false,passedBtgBridge=false,sawMainByGate=false,sections=new Set();
  while(!race.finished&&race.time<3000){
    session.step(.5);
    const inStop=entry.phase==='waiting'||entry.phase==='opening';
    if(inStop&&!wasStopped)stops++;
    wasStopped=inStop;
    const pose=race.sampleForCar(car,car.distance);
    if(car.timingStartedAt===null){
      sawMergeSignal||=entry.indicator==='left';
      sawOutlap||=entry.phase==='outlap';
      passedBtgBridge||=pose.centerS>race.entryRoute.timingStartCenterS&&pose.centerS<race.entryRoute.timingStartCenterS+100;
      assert.equal(race.elapsedForCar(car),0);
    }else{
      sections.add(entry.phase);
      assert.equal(entry.visit,0);assert.equal(entry.indicator,null);assert.equal(pose.pathKind,'flying');
      near(race.elapsedForCar(car),race.time-car.timingStartedAt);
      if(!car.finished){
        assert.ok(car.lastLapAt!==null);near(car.lastLapAt,car.timingStartedAt+car.timedElapsed);
        assert.ok(car.speed>0);
      }
      if(Math.abs(pose.centerS-race.entryRoute.exitCenterS)<30){
        sawMainByGate=true;assert.ok(car.speed>120/3.6);
      }
    }
  }
  assert.equal(stops,1);assert.ok(sawOutlap&&sawMergeSignal&&passedBtgBridge&&sawMainByGate);
  assert.deepEqual([...sections],['timed','finished']);assert.equal(car.lapTimes.length,3);
  near(car.finishTime,car.lapTimes.reduce((sum,t)=>sum+t,0));near(race.time,car.timingStartedAt+car.finishTime);
  assert.ok(session.finishPlaying);
  assert.deepEqual(session.step(4,{auto:true,watchId:car.id}),[]);
  assert.ok(race.finishShot.car.distance>car.totalDistance);
  near(race.elapsedForCar(car),car.finishTime);
  const [reset]=session.step(1,{auto:true,watchId:car.id});assert.ok(reset);
  assert.equal(reset.race.touristTiming.format,'T13');assert.equal(reset.race.cars[0].entry.phase,'approach');
  assert.equal(reset.race.cars[0].entry.lane,'left');assert.equal(reset.race.cars[0].timingStartedAt,null);
});

test('all three T13 starting lanes use their own gate and share only the mapped start/finish axis',()=>{
  const entrants=Tune.createPopulation({vehicleId:'supra',budget:30,count:3,seed:31415});
  const session=new Session({circuit,entrants,laps:1,touristRepeat:'continuous'}),race=session.race,seen=new Set();
  const [a,b]=race.entryRoute.t13.ends;
  for(const car of race.cars){
    const p=race.sampleForCar(car,0);
    near((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x),0,1e-5);
    assert.strictEqual(car.entry.timing,race.touristTiming);near(car.entry.layout.cycle,car.trackLength);
  }
  const forecast=race.fork();forecast.step(1);near(race.time,0);assert.equal(forecast.touristTiming.format,'T13');
  while(race.time<200&&race.cars.some(c=>c.timingStartedAt===null)){
    race.step(.25);
    for(const car of race.cars)if(car.entry.phase==='waiting'){
      const gate=car.entry.layout.route.gates.find(g=>g.active);
      assert.equal(gate.lane,car.entry.lane);near(dist(race.sampleForCar(car,car.distance+car.entry.layout.halfCarLength),gate),.8,.04);
      seen.add(car.entry.lane);
    }
  }
  assert.deepEqual([...seen].sort(),['left','middle','right']);assert.ok(race.cars.every(c=>c.timingStartedAt>0));
  while(!race.finished&&race.time<1100)race.step(1);
  assert.ok(race.cars.every(c=>c.finished));const [next]=session.step(.05,{watchId:0,auto:true});
  assert.equal(next.generation,2);assert.equal(next.race.touristTiming.format,'T13');
  assert.ok(next.race.cars.every(c=>c.entry.repeatMode==='continuous'&&c.entry.phase==='approach'));
  for(const result of next.results)near(result.finishTime,result.finishedAt-result.timingStartedAt);
  const legacy=new Race({circuit,entrants:stock(),laps:1});
  assert.equal(legacy.touristTiming.format,'BTG');assert.equal(legacy.cars[0].entry.repeatMode,'gate');
  assert.throws(()=>new Race({circuit,entrants:stock(),touristRepeat:'invalid'}),/touristRepeat/);
});
