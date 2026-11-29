'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const Race=require('./race-engine.js'), Session=require('./continuous-race.js'), Tune=require('./tuning-evolution.js');
const Pose=require('./driving-pose.js'), circuits=require('./circuits.js');
const Tourist=require('./nordschleife-tourist-run.js');
const circuit=circuits.find(c=>c.id==='de-20832');
const stock=()=>Tune.createPopulation({vehicleId:'supra',budget:0,seed:31415});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(v,expected,epsilon=1e-7)=>assert.ok(Math.abs(v-expected)<epsilon,v+' vs '+expected);

test('tourist entry stops before the toll arm, waits for full clearance and signals on the merge',()=>{
  const race=new Race({circuit,entrants:stock(),laps:1}),car=race.cars[0],route=race.entryRoute;
  assert.equal(car.speed,0);assert.equal(car.entry.phase,'approach');assert.ok(car.distance<0);
  assert.ok(dist(Pose.sampleCar(race,car),route.sample(0))<.001);
  assert.ok(dist(Pose.sampleCar(race,car),race.sample(0))>300);
  const seen=new Set(), lamps=new Set();let stoppedAt, waitingSince, firstCross, mergeSpeed;
  while(car.timingStartedAt===null&&race.time<100){
    race.step(1/30); const e=car.entry, p=race.sampleForCar(car,car.distance);
    seen.add(e.phase);
    if (Tourist.locate(e,car.distance).section==='merge') {
      if (mergeSpeed!==undefined) assert.ok(car.speed>=mergeSpeed-1e-6);
      mergeSpeed=car.speed;
    }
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
  assert.ok(mergeSpeed>45/3.6,'accelerates progressively on the straight');
  assert.ok(firstCross-waitingSince>2.5);assert.deepEqual([...lamps].sort(),[false,true]);
  assert.deepEqual([...seen],['approach','waiting','opening','released','outlap','timed']);
  assert.equal(car.entry.indicator,null);assert.ok(car.timingStartedAt>firstCross);
  near(race.elapsedForCar(car),race.time-car.timingStartedAt);
});

test('individual BTG start and finish cross the mapped bridge and gantry axes on each run',()=>{
  const race=new Race({circuit,entrants:stock(),laps:3}),car=race.cars[0],g=car.entry.layout;
  function beamDistance(p,[a,b]){return Math.abs((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x))/dist(a,b);}
  for(let i=0;i<3;i++){
    near(beamDistance(race.sampleForCar(car,i*g.cycle),race.entryRoute.bridge.ends),0,1e-6);
    near(beamDistance(race.sampleForCar(car,race.lapEndDistanceForCar(car,i+1)),race.entryRoute.gantry.ends),0,1e-6);
  }
  for(const d of [g.firstDistance+g.route.length,g.firstDistance+g.route.length+g.firstTail.length,
    g.exitStart,g.returnStart,g.returnStart+g.road.length,g.returnStart+g.road.length+g.returnTail.length]){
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
      const lateral=((q.x-p.x)*(b.y-p.y)-(q.y-p.y)*(b.x-p.x))/dist(p,q);
      assert.ok(Math.abs(lateral)+car.spec.widthMm/2000<race.track.width/2);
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
  const exits=new Set(),stops=new Set(),merges=new Set(),starts=[];
  const gate=race.entryRoute.lanes.right.gates.find(g=>g.active);
  while(!race.finished&&race.time<3000){
    race.step(.25);
    assert.equal(car.entry.lane,'right');
    if(car.lastLapAt!==null) starts[car.lap]=car.lastLapAt;
    if(car.lap>0&&!car.finished){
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
  for(const visits of [exits,stops,merges])assert.deepEqual([...visits],[1,2]);
  assert.ok(car.finished&&!car.dnf);
  assert.equal(car.lapTimes.length,3);near(car.finishTime,car.lapTimes.reduce((a,b)=>a+b,0));
  near(race.elapsedForCar(car),car.finishTime);near(race.lapElapsedForCar(car),car.lapTimes[2]);
  near(race.time,starts[2]+car.lapTimes[2]);
  for(let i=1;i<3;i++)assert.ok(starts[i]>starts[i-1]+car.lapTimes[i-1]+10);
  near(Tune.evaluate(entrants,race.standings())[0].fitness,car.finishTime);
  const [event]=session.step(.05,{watchId:car.id,auto:true});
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
    race.step(.5);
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
  const [reset]=session.step(.05,{auto:true,watchId:car.id});assert.ok(reset);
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
