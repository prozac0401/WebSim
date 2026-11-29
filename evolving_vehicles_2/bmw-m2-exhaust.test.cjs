'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const exhaust=require('./bmw-m2-exhaust');
require('./manufacturer-models');
require('./assets/models/bmw_m2-runtime');

// Project the triangles onto a plane perpendicular to the specified view.
// Trace from behind the car so an incorrectly filled mouth wins this test.
function firstHit(parts,y,z,slope=0){
  let first=Infinity,finish;
  for(const p of parts){
    const v=p.vertices;
    for(let i=0;i<p.indices.length;i+=3){
      const a=8*p.indices[i],b=8*p.indices[i+1],c=8*p.indices[i+2];
      const ay=v[a+1]-slope*(v[a]+2.195),by=v[b+1]-slope*(v[b]+2.195)-ay,cy=v[c+1]-slope*(v[c]+2.195)-ay;
      const bz=v[b+2]-v[a+2],cz=v[c+2]-v[a+2],d=by*cz-bz*cy;
      if(Math.abs(d)<1e-12)continue;
      const u=((y-ay)*cz-(z-v[a+2])*cy)/d,t=(by*(z-v[a+2])-bz*(y-ay))/d;
      if(u<0||t<0||u+t>1)continue;
      const x=v[a]+u*(v[b]-v[a])+t*(v[c]-v[a]);
      if(x<first){first=x;finish=p.stockExhaustPart;}
    }
  }
  return {x:first,finish};
}

test('both F87 LODs retain four open chrome mouths, recessed soot and the molded factory diffuser',async()=>{
  await ManufacturerModels.ready;
  const raw=ManufacturerModels.get('bmw_m2'),stock=exhaust.prepare(raw);
  for(const lod of ['primitives','fallbackPrimitives']){
    const parts=stock[lod].filter(p=>p.stockExhaustPart);
    const tube=parts.filter(p=>p.name==='Muffler');
    assert.equal(tube.length,3);
    assert.equal(tube.reduce((sum,p)=>sum+p.indices.length/3,0),lod==='primitives'?3170:741);
    const apron=parts.filter(p=>p.name==='hood_hole');
    assert.equal(apron.reduce((sum,p)=>sum+p.indices.length/3,0),lod==='primitives'?413:73);
    assert(apron.every(p=>p.bounds.max[0]<-2 && p.color.every(c=>c<.23) && !p.texture));
    assert.deepEqual(new Set(apron.map(p=>p.stockExhaustPart)),new Set(['apronEdge','apronRecess']));
    for(const [y,z] of [[-.41366,.28084],[-.31593,.28220],[.32799,.29119],[.42572,.29256]]){
      for(const slope of [-.35,0,.35]){
        const center=firstHit(tube,y,z,slope);
        assert.equal(center.finish,'bore');
        assert(center.x>(slope===0?-1.87:-2.13),'view sees inside the actual tube');
      }
      const lip=firstHit(tube,y,z+.042);
      assert.equal(lip.finish,'lip');
      assert(lip.x< -2.19);
    }
    assert.equal(tube.find(p=>p.stockExhaustPart==='lip').material,3.4);
    assert.equal(tube.find(p=>p.stockExhaustPart==='barrel').material,3.36);
    assert(tube.find(p=>p.stockExhaustPart==='bore').color.every(c=>c<.05));
    assert.equal(stock[lod].reduce((n,p)=>n+p.indices.length,0),raw[lod].reduce((n,p)=>n+p.indices.length,0));
    assert.deepEqual(exhaust.prepare(stock)[lod],stock[lod],'reprocessing does not duplicate source surfaces');
  }
  assert.strictEqual(exhaust.prepare({id:'supra'}).id,'supra');
});
