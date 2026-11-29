'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib');
require('./assets/models/turn-signal-depths');
const lights=require('./vehicle-turn-signals'),shell=require('./vehicle-meshes');
function check(mesh,asset){
  const car={entry:{indicator:'left',indicatorOn:false},brakeLightState:{intensity:1}};
  assert.equal(lights.create(car,mesh,asset),null);
  for(const [indicator,sign] of [['left',-1],['right',1]]){
    Object.assign(car.entry,{indicator,indicatorOn:true});
    const lit=lights.create(car,mesh,asset);
    const id=mesh.metadata.id;
    const repeater=id==='g80'||id==='gr86'?'fender-indicator':'mirror-indicator';
    assert.deepEqual([...new Set(lit.faces.map(f=>f.part))].sort(),[repeater,'front-indicator','rear-indicator'].sort(),id+' '+indicator);
    for(const f of lit.faces)for(const p of f.vertices){
      assert(p.y*sign>0,indicator+' only');
      if(f.part==='rear-indicator')assert(p.x<-mesh.length*.24);
      else if(f.part==='front-indicator')assert(p.x>mesh.length*.24);
      else assert(p.y*sign>mesh.width*.32,id+' side lens on flank');
      assert(p.z>0&&p.z<mesh.height);
      assert.equal(f.fill,'#ffad18');
    }
    car.entry.indicatorOn=false;assert.equal(lights.create(car,mesh,asset),null);
    car.entry.indicatorOn=true;assert.strictEqual(lights.create(car,mesh,asset),lit,'reuse GPU overlay across blinks');
  }
  car.entry.indicator=null;assert.equal(lights.create(car,mesh,asset),null);
}
test('both lamp clusters follow the selected side and current displayed phase for every reference-built shell',()=>{
  for(const id of Object.keys(shell.MODELS))check(shell.create(id),false);
});
test('every selectable native body puts the three lamps on the selected side in WebGL and Canvas',()=>{
  const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
  for(const id of ['gr86','supra','staria','santafe','ioniq5','g70','g80','morning','torres','avante_n','bmw_m2','carnival','k5']){
    const ctx=vm.createContext({atob,Uint8Array,Uint16Array,Uint32Array,Float32Array,Blob,Response,DecompressionStream,
      VehicleWheels:require('./vehicle-wheels'),VehicleDRL:require('./vehicle-drl'),VehicleBrakeLights:require('./vehicle-brake-lights'),VehicleMeshes:shell});
    vm.runInContext(read('manufacturer-models.js'),ctx);
    let packed;vm.runInNewContext(read('assets/models/'+id+'-runtime.js'),{ManufacturerModels:{register:m=>{packed=m;},registerCompressed:s=>{packed=JSON.parse(zlib.gunzipSync(Buffer.from(s,'base64')));}}});
    ctx.ManufacturerModels.register(packed);
    const b=packed.bounds;
    const mesh=ctx.ManufacturerModels.create(id,{lengthMm:(b.max[0]-b.min[0])*1000,widthMm:shell.MODELS[id]?.width*1000||1850,heightMm:(b.max[2]-b.min[2])*1000},'#bcbcb7');
    check(mesh,true);check(mesh,false);
    const lit=lights.create({entry:{indicator:'left',indicatorOn:true}},mesh,true).faces;
    const lamps=part=>lit.filter(f=>f.part===part).flatMap(f=>f.vertices);
    if(id==='g80'){
      const z=lamps('fender-indicator').map(p=>p.z);
      assert(z.some(h=>h<.71)&&z.some(h=>h>.73)&&z.every(h=>h<.713||h>.724),'two separate fender bands');
      assert(lamps('rear-indicator').every(p=>p.z<.80),'turn in lower taillamp');
    }
    if(id==='gr86')assert(lamps('fender-indicator').every(p=>p.x>1.54&&Math.abs(p.y)>.82),'ahead of front wheel');
    if(id==='supra'){
      assert(lamps('mirror-indicator').every(p=>p.x<.19&&p.x>.035&&p.z>.93),'actual mirror cover');
      const wedge=lamps('rear-indicator');
      assert(wedge.every(v=>v.x< -1.89&&Math.abs(v.y)>.54&&Math.abs(v.y)<.70),'inside the outer red horseshoe');
      assert(Math.max(...wedge.map(v=>v.z))-Math.min(...wedge.map(v=>v.z))>.045,'full-height tapered turn wedge');
    }
    if(id==='g70')assert(lamps('front-indicator').every(p=>p.z<.51),'bumper lamp below headlight');
    if(id==='staria')assert(lamps('front-indicator').every(p=>p.z<.84),'headlight bank beneath upper running light');
    if(id==='santafe')assert(lamps('rear-indicator').every(p=>p.z<.64),'low rear indicator');
    const stored=globalThis.VehicleTurnSignalDepths[id];
    assert.equal(stored[0],mesh.sourceAsset.triangles);
    const samples=lights.bakeDepths(mesh,'left',true),baked=Buffer.from(stored[1],'base64');
    assert.equal(baked.length,2*samples.length);
    samples.forEach((sample,i)=>assert.equal(sample,baked.readUInt16LE(2*i),id+' baked depth'));
  }
});
