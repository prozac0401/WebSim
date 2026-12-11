'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Race=require('./race-engine.js'),Environment=require('./track-environment.js'),Pits=require('./pit-facilities.js');
const Surface=require('./terrain-surfaces.js'),Materials=require('./scenery-materials.js');
require('./scenery-texture.js');
const id='de-20832',track=Race.buildTrack(require('./circuits.js').find(c=>c.id===id));
const packaged=require('./track-environment-data.js')[id],side=require('./data/environment/overseas/de-20832-fences.json');
test('mapped roadside fences drape their actual path without obstructing road or noise walls',()=>{
  assert.deepEqual(packaged.tracksideFences,side.fences);
  const env=Environment.build(track,id,{features:[],tracksideFences:side.fences},{backgroundVegetation:false,groundHeight:(x,y)=>100+.02*x-.03*y});
  assert.ok(env.stats.tracksideFences.ways>=25&&env.stats.tracksideFences.lengthM>8500);
  assert.equal(env.faces.length,env.stats.tracksideFences.panels);assert.ok(env.faces.length<2000);
  assert.ok(!side.fences.some(f=>f.way===1547319749));
  for(const f of env.faces){
    assert.equal(f.wireMesh,true);
    const m=Materials.mappingFor(f);assert.equal(m.material,9);
    for(const p of f.vertices.slice(0,2)){
      assert.ok(env.roadDistance(p.x,p.y)>env.clearanceM);
      assert.ok(Math.abs(p.z-(100+.02*p.x-.03*p.y-.08))<1e-9);
    }
  }
});
test('wire mesh depth writes only wire pixels; distant detail resolves to posts and rails',()=>{
  const screen=(depth,material)=>({depth,material,fill:material?'#5e6666':'#ff0000',points:[
    {x:0,y:0,depth,u:0,v:1},{x:128,y:0,depth,u:3.6,v:1},{x:128,y:88,depth,u:3.6,v:0},{x:0,y:88,depth,u:0,v:0}]});
  const count=d=>{const fg=screen(d,9),bg=screen(d+3,0),a=Surface.rasterize([fg,bg],128,88),b=Surface.rasterize([bg,fg],128,88);
    assert.deepEqual(a.pixels,b.pixels);let red=0;for(let i=0;i<a.depths.length;i++)if(a.pixels[i*4]===255)red++;
    return 128*88-red;};
  const near=count(6),far=count(130);assert.ok(near>far*1.4&&far>90);assert.ok(near<128*88*.58);
});
test('T13 five open seating sections and the small roadside buildings retain mapped footprints',()=>{
  const pits=require('./pit-facility-data.js')[id],model=Pits.build(track,pits);
  assert.equal(model.stats.rejected,0);assert.equal(model.stats.grandstands,5);
  for(let i=1;i<=5;i++){
    const faces=model.faces.filter(f=>f.featureId==='t13-open-stand-'+i);
    assert.ok(faces.some(f=>f.kind==='grandstand-seat-upper'));assert.ok(!faces.some(f=>f.kind==='grandstand-canopy'));
  }
  for(const id of [1501045512,1467301164,683134847,942951383,683156264]){
    const name='trackside-building-'+id;assert.ok(pits.features.find(f=>f.id===name).properties.osmUrl.endsWith('/'+id));
    assert.ok(model.faces.some(f=>f.featureId===name&&f.kind==='pit-roof'));
  }
});
