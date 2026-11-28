'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
// Isolate browser globals while exercising the production render, vehicle batch,
// shadows and label selection; projection alone is fixed to keep all cars in view.
const context={};vm.runInNewContext(fs.readFileSync(require.resolve('./circuit-renderer.js'),'utf8'),context);
const Renderer=context.CircuitRenderer;
function fixture(cars,mode='follow',watch=2){
 const calls={gpu:[],shadows:[],faces:[],poses:[],meshes:[]},ctx={setTransform(){},clearRect(){},save(){},restore(){},drawImage(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},roundRect(){},fill(){},fillText(){},measureText:t=>({width:t.length*6})};
 const document={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
 const race={cars:cars.map((c,i)=>({speed:20,color:'#456789',finished:false,finishTime:null,dnf:false,trackLength:1000,...c,screenPosition:c.screenPosition||{x:i*30,y:0}})),track:{length:1000,bounds:{width:100,height:100}},
  sampleForCar(c){calls.poses.push(c.id);return {...c.screenPosition,z:0,elevation:0,angle:0,grade:0};},
  standings(){return this.cars.slice().sort((a,b)=>a.finished&&b.finished?a.finishTime-b.finishTime||a.id-b.id:a.finished?-1:b.finished?1:a.dnf!==b.dnf?a.dnf?1:-1:b.distance/b.trackLength-a.distance/a.trackLength||a.id-b.id);}};
 const r=Object.assign(Object.create(Renderer.prototype),{race,mode,watch,width:800,height:600,dpr:1,ctx,canvas:{ownerDocument:document},markerPositions:[],contextGround:[],roadFaces:[],
  _camera:()=>({target:{x:0,y:0,z:0},distance:20}),_background(){},_queueWorldFaces(){},_startLine(){},_paintWorld(){},_inset(){},_compass(){},_caption(){},
  _displayPose:p=>p,_project:p=>({x:100+p.x,y:200+p.y,scale:10}),_mesh:c=>{calls.meshes.push(c.id);return {length:4.5,width:1.8,height:1.4};},
  _queue(face,_camera,queue){queue.push(face);},_paint(queue){calls.faces.push(...queue);calls.shadows.push(...queue.filter(f=>f.kind==='vehicle-contact-shadow'||f.kind==='vehicle-cast-shadow'));},
  surfaceRenderer:{render(entries){calls.gpu.push(...entries.map(e=>({id:e.car.id,selected:e.selected,effect:e.effect})));return {};}}});
 return {r,race,calls,draw(){calls.gpu.length=0;calls.shadows.length=0;calls.faces.length=0;calls.poses.length=0;calls.meshes.length=0;r.render();return calls.gpu.map(e=>e.id).sort((a,b)=>a-b);}};
}
const pack=()=>[{id:0,distance:600,trackLength:1200},{id:1,distance:550,trackLength:1200},{id:2,distance:500},{id:3,distance:520},{id:4,distance:90}];
for(const mode of ['follow','follow-classic','overview','top','pits','eau-rouge']){
 test(mode+' draws, labels and hit-tests only the watched run',()=>{
  const f=fixture(pack(),mode),before=JSON.stringify(f.race.cars);
  for(const watch of [2,3,0,4]){
   f.r.watch=watch;
   assert.deepEqual(f.draw(),[watch]);
   assert.deepEqual(f.calls.poses,[watch]);assert.deepEqual(f.calls.meshes,[watch]);
   assert.deepEqual(Array.from(f.r.markerPositions,p=>[p.id,p.labelVisible]),[[watch,true]]);
   assert.deepEqual(f.calls.shadows.map(face=>face.kind).sort(),['vehicle-cast-shadow','vehicle-contact-shadow']);
   assert.ok(f.calls.gpu[0].selected);
  }
  assert.equal(JSON.stringify(f.race.cars),before);
  assert.equal(f.race.standings().length,5);
 });
}
test('an offscreen or completed watched run does not reveal a nearby opponent',()=>{
 const f=fixture([{id:0,distance:0},{id:2,distance:1000,finished:true,finishTime:90},{id:4,distance:1000,finished:true,finishTime:80}],'pits');
 assert.deepEqual(f.draw(),[2]);
 f.race.cars[1].screenPosition.x=1500;
 assert.deepEqual(f.draw(),[]);assert.deepEqual(f.calls.meshes,[]);assert.equal(f.r.markerPositions.length,0);
 f.r.render({watch:9876});assert.equal(f.r.watch,0);assert.deepEqual(Array.from(f.r.markerPositions,p=>p.id),[0]);
});

function patrolFixture(t,mode='overview'){
 const previous=context.G70PatrolLights,created=[],sampled=[];
 t.after(()=>{if(previous===undefined)delete context.G70PatrolLights;else context.G70PatrolLights=previous;});
 const triangle=[{x:0,y:0,z:1},{x:.2,y:0,z:1},{x:0,y:.2,z:1}];
 // Isolate watch gating from the real module's trim/paint/timing policy, which
 // has its own actual-model regressions in g70-patrol-lights.test.cjs. Recording
 // invocation also detects silently advancing a hidden car's visual latch.
 context.G70PatrolLights={
  create(_race,car){created.push(car.id);return car.vehicleId==='g70'?{faces:[{vertices:triangle,fill:'#ff344e',material:'light',part:'patrol-test-'+car.id}]}:null;},
  sample(_race,car){sampled.push(car.id);return car.vehicleId==='g70'?{red:car.id===10,blue:car.id===11}:null;}
 };
 const f=fixture([{id:10,vehicleId:'g70',distance:100},{id:11,vehicleId:'g70',distance:200},{id:12,vehicleId:'supra',distance:300}],mode,10);
 f.r._mesh=()=>({length:4.5,width:1.8,height:1.4,paint:'#d9dcdb',faces:[{vertices:triangle,fill:'#666666',part:'body'}]});
 return {...f,created,sampled};
}

test('GPU patrol effects follow only the watched car across G70 and other-make selections',t=>{
 const f=patrolFixture(t);
 for(const mode of ['overview','top','follow','follow-classic'])for(const watch of [10,11,12,10]){
  f.r.mode=mode;f.r.watch=watch;f.created.length=0;f.draw();
  const lit=f.calls.gpu.filter(e=>e.effect);
  assert.deepEqual(lit.map(e=>e.id),watch===12?[]:[watch],mode+' watch '+watch);
  assert.deepEqual(f.calls.gpu.map(e=>e.id),[watch]);
  assert(f.created.length>0&&f.created.every(id=>id===watch),'nonwatched cars cannot start or advance patrol state');
 }
});

test('Canvas fallback removes previous watched G70 LEDs immediately on selection changes',t=>{
 const f=patrolFixture(t);f.r.surfaceRenderer.render=()=>null;
 for(const watch of [10,11,12,10]){
  f.r.watch=watch;f.created.length=0;f.draw();
  const lights=f.calls.faces.filter(face=>String(face.part).startsWith('patrol-test-'));
  assert.deepEqual(lights.map(face=>face.part),watch===12?[]:['patrol-test-'+watch]);
  assert.equal(f.calls.faces.filter(face=>face.part==='body').length,1,'only the watched body reaches Canvas');
  assert(f.created.length>0&&f.created.every(id=>id===watch),'fallback must not invoke effects for any ghost');
 }
});

test('lamp telemetry follows the watched vehicle without requesting hidden cars',t=>{
 const f=patrolFixture(t);
 for(const watch of [10,11,12,10]){
  f.r.watch=watch;f.sampled.length=0;
  const rows=Array.from(f.r.getPatrolInfo(),row=>({...row}));
  assert.deepEqual(rows.map(row=>row.id),watch===12?[]:[watch]);
  assert.deepEqual(Array.from(f.r.getBrakeInfo(),row=>row.id),[watch]);
  assert.deepEqual(f.sampled,watch===12?[]:[watch]);
  for(const row of rows){
   assert.equal(row.paint,'#d9dcdb');assert.equal(row.active,row.id===watch);
   assert.equal(row.red,row.id===watch&&watch===10);assert.equal(row.blue,row.id===watch&&watch===11);
  }
 }
});
