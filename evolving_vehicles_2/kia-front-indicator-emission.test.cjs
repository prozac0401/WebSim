'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
require('./vehicle-drl');
require('./vehicle-brake-lights');
require('./vehicle-turn-signal-kia');
require('./vehicle-turn-signal-fleet');
require('./vehicle-turn-signals');
require('./manufacturer-models');

for(const id of ['k5','carnival','morning']){
  test(id+' emits bright amber from the original front turn optics on either side',async()=>{
    require('./assets/models/'+id+'-runtime');
    await ManufacturerModels.ready;
    const asset=ManufacturerModels.get(id);
    for(const parts of [asset.primitives,asset.fallbackPrimitives].filter(Boolean)){
      const sides=new Set();
      for(const p of parts)for(const range of p.turnRanges||[]){
        if(range.part!=='front-indicator')continue;
        if(id==='morning')assert.equal(p.name,'Ext_headlights_GTL_chrome__squares001');
        else assert.equal(p.drl?.vehicle,id,'day and turn states use the same guide');
        const [red,green,blue,mode]=range.bulb;
        assert.equal(mode,-1,'uniform emitter on the physical lens');
        assert.ok(red>=green&&green>=.78&&blue<=.32,'bright amber core');
        assert.equal(p.turnPositions.length,p.vertices.length/8*3);
        let moved=0;
        for(const i of p.indices.subarray(range.first,range.first+range.count)){
          const dx=p.turnPositions[3*i]-p.vertices[8*i];
          const dy=Math.abs(p.turnPositions[3*i+1]-p.vertices[8*i+1]);
          const dz=Math.abs(p.turnPositions[3*i+2]-p.vertices[8*i+2]);
          assert.ok(dy<.0091&&dz<.0101,'the aperture hugs its original outline');
          if(id!=='carnival')assert.ok(dx>.002,'the lit optic reaches the headlamp cover');
          if(dy+dz>.001)moved++;
        }
        assert.ok(moved>0,'lit silhouette has its own aperture at driving distance');
        sides.add(range.side);
      }
      assert.deepEqual([...sides].sort(),[-1,1]);
    }
    if(id==='k5'){
      const mesh=ManufacturerModels.create(id,{},'#ffffff');
      for(const side of [-1,1]){
        const guide=mesh.faces.filter(f=>f.turnPart==='front-indicator'&&f.turnSide===side);
        assert.ok(guide.length>0);
        for(const f of guide){
          assert.ok(f.drl&&f.fill!==f.turnFill,'original white daytime face is preserved');
          assert.equal(f.turnVertices.length,f.vertices.length);
          assert.ok(f.turnVertices.every((q,j)=>q.x>f.vertices[j].x),'amber is visible at the clear cover in Canvas');
          const green=parseInt(f.turnFill.slice(3,5),16),blue=parseInt(f.turnFill.slice(5,7),16);
          assert.ok(green>=198&&blue<90,'Canvas uses the selected emitter RGB on that same face');
        }
      }
    }
  });
}
