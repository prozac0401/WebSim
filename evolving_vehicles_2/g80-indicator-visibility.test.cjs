'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib');
require('./vehicle-turn-signal-hyundai');
const signals=require('./vehicle-turn-signals'),brakes=require('./vehicle-brake-lights');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
let before,model;
test.before(()=>{
  let packed;
  vm.runInNewContext(read('assets/models/g80-runtime.js'),{ManufacturerModels:{
    registerCompressed:s=>packed=JSON.parse(zlib.gunzipSync(Buffer.from(s,'base64')))
  }});
  const ctx=vm.createContext({atob,VehicleMeshes:require('./vehicle-meshes'),VehicleDRL:require('./vehicle-drl'),
    VehicleBrakeLights:brakes,VehicleTurnSignals:{prepare(data){before=data;return signals.prepare(data);}}});
  vm.runInContext(read('manufacturer-models.js'),ctx);
  ctx.ManufacturerModels.register(packed);
  model=ctx.ManufacturerModels.create('g80',{lengthMm:5005,widthMm:1925,heightMm:1465},'#eeeeee').manufacturer;
});
const get=name=>model.primitives.find(p=>p.name===name&&p.turnRanges);
function points(p,r,xyz=false){
  const stride=xyz?3:8,source=xyz?p.turnPositions:p.vertices,result=[];
  for(const i of p.indices.subarray(r.first,r.first+r.count)){
    result.push([source[i*stride],Math.abs(source[i*stride+1]),source[i*stride+2]]);
  }
  return result;
}

test('G80 front lamps use the original cover and preserve every source triangle of the fender repeaters',()=>{
  const p=get('92101T1530_75'),source=before.primitives.find(q=>q.name===p.name);
  for(const side of [-1,1]){
    const original=[];
    for(let i=0;i<source.indices.length;i+=3){
      const j=source.indices[i]*8;
      if(source.vertices[j]<1.5&&Math.sign(source.vertices[j+1])===side)original.push(...source.indices.subarray(i,i+3));
    }
    const fender=p.turnRanges.find(r=>r.side===side&&r.part==='fender-indicator');
    assert.deepEqual(Array.from(p.indices.subarray(fender.first,fender.first+fender.count)),original);
    assert.equal(fender.bulb,undefined);
    const front=p.turnRanges.find(r=>r.side===side&&r.part==='front-indicator');
    const vertices=points(p,front);
    for(const [x,y,z] of vertices){
      const h=z-.048*(y-.59);
      assert.ok(x>=1.975-1e-6&&y>=.577-1e-6&&y<=.914+1e-6);
      assert.ok(Math.min(Math.abs(h-.634),Math.abs(h-.687))<=.010001,'preserve the dark divider');
    }
    for(const h of [.634,.687]){
      const band=vertices.filter(([,y,z])=>Math.abs(z-.048*(y-.59)-h)<.010001);
      assert.ok(band.some(([,y])=>y<.68)&&band.some(([,y])=>y>.86));
    }
  }
});

test('G80 rear fills the body and trunk portions of each slot while brake, reverse and reflectors keep their original geometry',()=>{
  const guide=get('92401T1010_17'),source=before.primitives.find(p=>p.name===guide.name);
  assert.strictEqual(guide.vertices,source.vertices);
  assert.strictEqual(guide.brakeLight,source.brakeLight);
  assert.strictEqual(guide.bounds,source.bounds);
  assert.equal(guide.brakeLight.role,'stop');
  const modified=model.primitives.filter(p=>p.turnPositions);
  assert.deepEqual(Array.from(modified,p=>p.name),[guide.name]);
  for(let i=0,k=0;i<source.vertices.length;i+=8,k+=3){
    assert.equal(guide.turnPositions[k],source.vertices[i]);
    assert.equal(guide.turnPositions[k+1],source.vertices[i+1]);
    assert.ok(Math.abs(guide.turnPositions[k+2]-source.vertices[i+2])<=.006501);
  }
  const rear=model.primitives.filter(p=>p.turnRanges?.some(r=>r.part==='rear-indicator'));
  assert.deepEqual(Array.from(rear,p=>p.name).sort(),['92401T1010_13',guide.name,'92401T1010_21']);
  const cover=get('92401T1010_13');
  for(const p of rear){
    if(p!==guide)assert.equal(p.brakeLight.cover,true);
    assert.ok(p.turnRanges.filter(r=>r.side).every(r=>r.bulb[3]===-1&&r.bulb[1]>.85),'active rear diffuser tint');
  }
  for(const side of [-1,1]){
    const r=cover.turnRanges.find(r=>r.side===side);
    const guideRange=guide.turnRanges.find(r=>r.side===side);
    const coverPoints=points(cover,r),guidePoints=points(guide,guideRange,true);
    for(const [,y,z] of coverPoints){
      const upper=z>.81;
      assert.ok(Math.abs(z-(upper?.833:.785))<=.009001);
      assert.ok(upper?y<=.601001||y>=.614999:y<=.590001||y>=.604999,'trunk seam stays dark');
    }
    for(const height of [.785,.833])for(const [inboard,outboard] of [[.45,.55],[.68,.78]]){
      for(const rows of [coverPoints,guidePoints]){
        const z=rows.filter(([,y,z])=>Math.abs(z-height)<.020&&y>=inboard&&y<=outboard).map(v=>v[2]);
        assert.ok(z.length&&Math.max(...z)-Math.min(...z)>.016,'each of the four segments lights its full aperture');
      }
    }
  }
});

test('only the flashing G80 side binds expanded positions, with brake applied, and both sides return to their source draw',()=>{
  require('./vehicle-surfaces');
  const guide=get('92401T1010_17'),renderer=Object.create(globalThis.VehicleSurfaces.prototype);
  const draws=[],uploads=[],bindings=new Map(),attrs=new Map(),uniforms=new Map();
  let nextBuffer=0;
  const gl=new Proxy({
    ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,FLOAT:3,UNSIGNED_SHORT:4,UNSIGNED_INT:5,TRIANGLES:6,
    createBuffer:()=>++nextBuffer,bindBuffer:(target,b)=>bindings.set(target,b),
    bufferData:(target,data)=>uploads.push([bindings.get(target),data]),uniform1i:(u,v)=>uniforms.set(u,v),
    uniform1f:(u,v)=>uniforms.set(u,v),vertexAttribPointer:a=>attrs.set(a,bindings.get(1)),
    drawElements:(_mode,count,_type,offset)=>draws.push({count,offset,position:attrs.get('aPosition'),normal:attrs.get('aNormal'),
      lit:Boolean(uniforms.get('uIndicator')),brake:uniforms.get('uBrake')})
  },{get:(obj,k)=>k in obj?obj[k]:()=>{}});
  Object.assign(renderer,{gl,assetCache:new Map(),uintIndices:true,_bindPaint(){},_checkResource(){},
    uniforms:new Proxy({},{get:(_,k)=>k}),attributes:new Proxy({},{get:(_,k)=>k})});
  const asset={primitives:[guide]},mesh={manufacturer:asset,modelScale:[1,1,1],modelOffset:[0,0,0]};
  const draw=(side,phase,brake)=>{
    draws.length=0;
    renderer._drawAsset(mesh,{},{},false,{entry:{indicator:side,indicatorOn:phase},brakeLightState:{intensity:brake}});
    return draws;
  };
  for(const side of ['left','right'])for(const brake of [0,1]){
    draw(side,true,brake);
    const {buffer,turnPositionBuffer}=renderer.assetCache.get(asset)[0];
    const active=guide.turnRanges.find(r=>r.side===(side==='left'?-1:1));
    assert.equal(draws.length,2);
    for(const d of draws){
      assert.equal(d.lit,d.offset===active.first*guide.indexType);
      assert.equal(d.position,d.lit?turnPositionBuffer:buffer);
      assert.equal(d.normal,buffer);
      assert.equal(d.brake,brake);
    }
    draw(side,false,brake);
    assert.deepEqual(draws,[{count:guide.indices.length,offset:0,position:buffer,normal:buffer,lit:false,brake}]);
  }
  assert.equal(uploads.length,3,'one shared static upload each for source, index and active-only positions across blink cycles');
});
