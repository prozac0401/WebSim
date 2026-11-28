'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib');
const lights=require('./vehicle-turn-signals'),shell=require('./vehicle-meshes');
function check(mesh,asset){
  const car={entry:{indicator:'left',indicatorOn:false},brakeLightState:{intensity:1}};
  assert.equal(lights.create(car,mesh,asset),null);
  for(const [indicator,sign] of [['left',-1],['right',1]]){
    Object.assign(car.entry,{indicator,indicatorOn:true});
    const lit=lights.create(car,mesh,asset);
    assert.deepEqual([...new Set(lit.faces.map(f=>f.part))].sort(),['front-indicator','rear-indicator']);
    for(const f of lit.faces)for(const p of f.vertices){
      assert(p.y*sign>0,indicator+' only');
      assert((f.part==='front-indicator'?p.x:-p.x)>mesh.length*.24);
      assert(p.z>0&&p.z<mesh.height);
      assert.equal(f.fill,'#ffad18');
    }
    car.entry.indicatorOn=false;assert.equal(lights.create(car,mesh,asset),null);
    car.entry.indicatorOn=true;assert.strictEqual(lights.create(car,mesh,asset),lit,'reuse GPU overlay across blinks');
  }
  car.entry.indicator=null;assert.equal(lights.create(car,mesh,asset),null);
}
test('both lamp clusters follow the selected side and simulation phase for every reference-built shell',()=>{
  for(const id of Object.keys(shell.MODELS))check(shell.create(id),false);
});
test('actual handedness-corrected GR86 and reflected Supra assets illuminate the same physical side in GPU and Canvas models',()=>{
  const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
  const ctx=vm.createContext({atob,Uint8Array,Uint16Array,Uint32Array,Float32Array,Blob,Response,DecompressionStream,
    VehicleWheels:require('./vehicle-wheels'),VehicleDRL:require('./vehicle-drl'),VehicleBrakeLights:require('./vehicle-brake-lights'),VehicleMeshes:shell});
  vm.runInContext(read('manufacturer-models.js'),ctx);
  for(const id of ['gr86','supra']){
    let packed;vm.runInNewContext(read('assets/models/'+id+'-runtime.js'),{ManufacturerModels:{registerCompressed:s=>{packed=JSON.parse(zlib.gunzipSync(Buffer.from(s,'base64')));}}});
    ctx.ManufacturerModels.register(packed);
    const mesh=ctx.ManufacturerModels.create(id,{lengthMm:4380,widthMm:1850,heightMm:1320},'#bcbcb7');
    assert.equal(Math.sign(mesh.modelScale[1]),id==='supra'?-1:1);
    check(mesh,true);check(mesh,false);
  }
});
