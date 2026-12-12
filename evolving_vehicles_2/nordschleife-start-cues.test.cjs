'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Race=require('./race-engine.js');
const Tune=require('./tuning-evolution.js');
const Condition=require('./vehicle-condition.js');
const Tourist=require('./nordschleife-tourist-run.js');
const Cues=require('./nordschleife-start-cues.js');
const circuit=require('./circuits.js').find(c=>c.id==='de-20832');
const stock=id=>Tune.createPopulation({vehicleId:id,budget:0,seed:31415})[0];
const create=(options={})=>new Race({circuit,entrants:[stock('supra')],touristRepeat:'continuous',laps:3,...options});

test('each start signal expands and fades about the centre of its visible ink, except in reduced motion',()=>{
  function draw(label,progress,reduced=false){
    const m={actualBoundingBoxLeft:-5,actualBoundingBoxRight:label==='GO'?112:50,
      actualBoundingBoxAscent:65,actualBoundingBoxDescent:3};
    const ctx={save(){},restore(){},strokeText(){},measureText(){return m;},
      translate(x,y){this.x=x;this.y=y;},scale(x,y){assert.equal(x,y);this.zoom=x;},
      fillText(text,x,y){
        assert.equal(text,label);
        assert.equal(this.x+(x+(m.actualBoundingBoxRight-m.actualBoundingBoxLeft)/2)*this.zoom,480);
        assert.equal(this.y+(y+(m.actualBoundingBoxDescent-m.actualBoundingBoxAscent)/2)*this.zoom,300);
      }};
    Cues.draw(ctx,960,600,{label,progress},reduced,true);
    return [ctx.zoom,ctx.globalAlpha];
  }
  for(const label of ['3','2','1','GO']){
    const [small,opaque]=draw(label,0),[mid,partial]=draw(label,.6),[large,clear]=draw(label,.98);
    assert.ok(small<1 && mid>1 && large>5);
    assert.ok(opaque===1 && partial<opaque && partial>0 && clear<.01);
    assert.deepEqual(draw(label,.8,true),[1,1]);
  }
});

test('the 300 m restriction allows gentle, repeatable pedal corrections and real automatic kickdowns',()=>{
  const r=create(),car=r.cars[0],layout=car.entry.layout;
  const gate=layout.firstDistance+layout.drivingLane.gateDistance;
  const readings=[],gears=new Set(),shifts=[];
  let last=0;
  while(car.distance-gate<405 && r.time<90){
    r.step(1/30);
    const s=car.distance-gate;
    if(s>0 && s<=300)assert.ok(car.speed*3.6<=30+1e-6);
    if(s>80 && s<285){
      readings.push(car.speed*3.6);
      gears.add(car.transmission.gear);
      assert.ok(Math.abs(car.acceleration)<.6);
      assert.equal(Cues.sample(r,car),null);
    }
    const kick=car.entry.kickdown;
    if(kick && kick.at!==last){
      last=kick.at;
      const cue=Cues.sample(r,car);
      assert.equal(cue.label,'KICKDOWN');
      assert.equal(cue.to,car.transmission.gear);
      assert.ok(cue.from>cue.to && s>300 && car.acceleration>0);
      shifts.push(cue.to);
    }
  }
  assert.ok(Math.min(...readings)>=28 && Math.min(...readings)<29);
  assert.ok(Math.max(...readings)>29.85);
  assert.equal(gears.size,1);
  assert.equal(shifts.at(-1),2);
  assert.equal(Cues.sample(r,car),null);
});

test('T13 builds pace along the outlap and removes the warm-up margin before Hohenrain',()=>{
  const r=create(),car=r.cars[0],g=car.entry.layout;
  let previous=0;
  for(const d of [-1040,-900,-700,-550,-400,-330,-200,-40,-1]){
    const pos=Tourist.locate(car.entry,d);
    const flying=r._targetProfile(car.speedProfile,car.pathSpacing,pos.flying);
    const fraction=r._target(car,d)/flying;
    assert.ok(fraction>=previous-1e-9 && fraction<=1);
    if(d<-330)assert.ok(fraction<1);
    else assert.equal(fraction,1);
    previous=fraction;
  }
  assert.equal(Tourist.driverTarget(car,Tourist.locate(car.entry,g.cycle-800),g.cycle-800,47),47);
});

test('a watched car counts down exactly once, independent of frame batching, forecasts and lane choice',()=>{
  const r=create({entrants:Tune.createPopulation({vehicleId:'ioniq5',budget:0,seed:31415}).slice(0,2)});
  assert.equal(r.cars.length,2);
  r.step(60).step(20);
  const untouched=r.fork();
  const signals=r.cars.map(()=>[]);
  const frame=.125;
  for(let i=0;i<150;i++){
    r.step(frame);
    for(const [index,c] of r.cars.entries()){
      const signal=Cues.sample(r,c);
      assert.deepEqual(Cues.sample(r,c),signal,'paused frame');
      if(!signal || signal.label==='KICKDOWN')continue;
      if(signal.label!==signals[index].at(-1)?.label)signals[index].push({label:signal.label,time:r.time});
      assert.equal(signal.label==='GO',c.timingStartedAt!=null);
      if(signal.label!=='GO')assert.equal(r.lapElapsedForCar(c),0);
    }
  }
  untouched.step(r.time-untouched.time);
  for(const [i,c] of r.cars.entries()){
    const control=untouched.cars[i];
    assert.deepEqual(signals[i].map(s=>s.label),['3','2','1','GO']);
    for(const [j,{time}] of signals[i].entries()){
      const error=time-(c.timingStartedAt-3+j);
      assert.ok(error>=-1e-8 && error<frame+1e-8);
    }
    assert.deepEqual([c.speed,c.distance,c.timingStartedAt,c.condition,c.transmission],
      [control.speed,control.distance,control.timingStartedAt,control.condition,control.transmission]);
    c.distance=c.trackLength-25;c.lap=1;
    assert.equal(Cues.sample(r,c),null);
  }
  assert.equal(r.cars[1].entry.kickdown,null);
});

test('last-corner speed follows the available grip on dry and wet pavement with both axles loaded',()=>{
  const minima=[];
  for(const surface of ['dry','wet']){
    const r=create({surface}),car=r.cars[0];r.step(60).step(17);
    let min=Infinity;
    while(car.distance<0 && r.time<110){
      r.step(1/60);
      if(car.distance < -Tourist.fullPaceM)continue;
      const p=r.sampleForCar(car,car.distance);
      const e=r._axleEnvelope(car,car.speed,p.grade,p.curvature,car.acceleration);
      const f=Condition.limits(car,car.condition);
      for(const side of ['front','rear']){
        const factor=side==='front'?f.gripFrontFactor:f.gripRearFactor;
        assert.ok(e[side+'Lateral'] <= e[side+'Load']*car.grip/9.81*factor*1.015);
      }
      if(car.distance>-60)min=Math.min(min,car.speed*3.6);
    }
    assert.ok(car.timingStartedAt && car.speed*3.6>min+10);
    minima.push(min);
  }
  assert.ok(minima[0]>58 && minima[1]<minima[0]);
});

test('BTG, ordinary starts, braking and retirement do not produce spurious launch signals',()=>{
  const r=create({touristRepeat:'gate'}),car=r.cars[0];
  r.step(51);
  while(car.timingStartedAt==null && r.time<95){
    r.step(.25);
    assert.ok(!['3','2','1','GO'].includes(Cues.sample(r,car)?.label));
  }
  assert.ok(car.timingStartedAt);
  assert.equal(Cues.sample(r,{entry:null}),null);
  const t=create(),c=t.cars[0];
  t.step(60).step(29);
  while(c.distance<-44 && t.time<94){
    t.step(.05);
    if(c.serviceBrakeForceN>100)assert.notEqual(Cues.sample(t,c)?.label,'KICKDOWN');
  }
  c.dnf=true;
  assert.equal(Cues.sample(t,c),null);
});
