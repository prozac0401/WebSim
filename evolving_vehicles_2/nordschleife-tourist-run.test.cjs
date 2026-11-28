'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const Race=require('./race-engine.js'), Session=require('./continuous-race.js'), Tune=require('./tuning-evolution.js');
const Pose=require('./driving-pose.js'), circuits=require('./circuits.js');
const circuit=circuits.find(c=>c.id==='de-20832');
const stock=()=>Tune.createPopulation({vehicleId:'supra',budget:0,seed:31415});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(v,expected,epsilon=1e-7)=>assert.ok(Math.abs(v-expected)<epsilon,v+' vs '+expected);

test('tourist entry stops before the toll arm, waits for full clearance and signals on the merge',()=>{
  const race=new Race({circuit,entrants:stock(),laps:1}),car=race.cars[0],route=race.entryRoute;
  assert.equal(car.speed,0);assert.equal(car.entry.phase,'approach');assert.ok(car.distance<0);
  assert.ok(dist(Pose.sampleCar(race,car),route.sample(0))<.001);
  assert.ok(dist(Pose.sampleCar(race,car),race.sample(0))>300);
  const seen=new Set(), lamps=new Set();let stoppedAt, waitingSince, firstCross;
  while(car.timingStartedAt===null&&race.time<100){
    race.step(1/30); const e=car.entry, p=race.sampleForCar(car,car.distance);
    seen.add(e.phase);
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
  }
});

test('repeat attempts turn off right, return through the fixed gate and sum only the BTG splits',()=>{
  const entrants=stock(),session=new Session({circuit,entrants,seed:31415,laps:2}),race=session.race,car=race.cars[0];
  let firstSplit,firstStart,secondStart,returned=false,secondStop=false,secondLeft=false;
  while(!race.finished&&race.time<2000){
    race.step(.25);
    if(car.timingStartedAt!==null)firstStart=car.timingStartedAt;
    if(car.lap===1){
      firstSplit=car.lapTimes[0];
      if(car.entry.phase==='between'&&car.entry.indicator==='right')returned=true;
      if(car.entry.phase==='waiting'){
        secondStop=true;assert.equal(car.speed,0);assert.equal(car.entry.gateOpen,0);
      }
      if(car.entry.indicator==='left')secondLeft=true;
      if(car.lastLapAt===null) {near(race.elapsedForCar(car),firstSplit);near(race.lapElapsedForCar(car),0);}
      else secondStart=car.lastLapAt;
    }
  }
  assert.ok(returned&&secondStop&&secondLeft&&car.finished&&!car.dnf);
  assert.equal(car.lapTimes.length,2);near(car.finishTime,firstSplit+car.lapTimes[1]);
  near(race.elapsedForCar(car),car.finishTime);near(race.lapElapsedForCar(car),car.lapTimes[1]);
  near(race.time,secondStart+car.lapTimes[1]);assert.ok(secondStart>firstStart+firstSplit+10);
  near(Tune.evaluate(entrants,race.standings())[0].fitness,car.finishTime);
  const [event]=session.step(.05,{watchId:car.id,auto:true});
  assert.ok(event);near(event.results[0].finishTime,car.finishTime);assert.equal(session.stockRun,2);
  assert.equal(session.race.cars[0].entry.phase,'approach');assert.equal(session.race.cars[0].timingStartedAt,null);
  assert.equal(session.race.cars[0].entry.gateOpen,0);
});

test('forecast forks isolate the moving gate state and non-Nordschleife starts keep their old clock',()=>{
  const race=new Race({circuit,entrants:stock(),laps:1});race.step(11.2);
  const fork=race.fork(),before={...race.cars[0].entry};
  fork.step(5);assert.deepEqual(race.cars[0].entry,before);assert.ok(fork.cars[0].distance>race.cars[0].distance);
  race.step(5);assert.deepEqual(race.cars[0].entry,fork.cars[0].entry);
  const other=new Race({circuit:circuits.find(c=>c.id!=='de-20832'),vehicleIds:['supra'],laps:1});
  assert.equal(other.entryRoute,null);assert.equal(other.cars[0].distance,0);
  other.step(1);assert.equal(other.elapsedForCar(other.cars[0]),other.time);
});
