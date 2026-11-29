'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
require('./bmw-m2-exhaust');
require('./bmw-m2-bumpers');
const brakes=require('./vehicle-brake-lights');
require('./manufacturer-models');
require('./assets/models/bmw_m2-runtime');

test('F87 passive rear reflectors follow both bumper corners and grille cells retain their own finish',async()=>{
  await ManufacturerModels.ready;
  const model=ManufacturerModels.get('bmw_m2');
  for(const lod of ['primitives','fallbackPrimitives']){
    const parts=model[lod],lens=parts.find(p=>p.bumperReflector==='lens');
    assert.ok(lens&&!lens.brakeLight&&!lens.turnRanges&&lens.material===2);
    assert.ok(lens.color[0]>8*lens.color[1]);
    const positions=new Set();
    for(let i=0;i<lens.vertices.length;i+=8){
      const [x,y,z,nx]=lens.vertices.subarray(i,i+4);
      assert.ok(x< -1.8&&Math.abs(y)>.7&&Math.abs(y)<.82);
      assert.ok(z>.38&&z<.65&&nx<0);
      positions.add(Math.sign(y));
    }
    assert.deepEqual([...positions].sort(),[-1,1]);
    const backing=parts.filter(p=>p.stockIntakeBacking);
    assert.deepEqual(new Set(backing.flatMap(p=>p.sourceParts.map(s=>s.name))),new Set(['Side_radiator','Big_radiator']));
    assert.ok(backing.every(p=>p.material===2&&Math.max(...p.color)<=.24));
    assert.ok(parts.some(p=>!p.stockIntakeBacking&&p.sourceParts?.some(s=>s.name==='Bumper_Grid')));
  }
});
test('F87 upper brake-force lamps only join the normal brake lamps during strong service braking',()=>{
  const car={massKg:1500,serviceBrakeForceN:4500,brakeLightState:{intensity:.9}};
  assert.equal(brakes.intensity(car,{}),.9);
  assert.equal(brakes.intensity(car,{minDeceleration:5}),0);
  car.serviceBrakeForceN=8000;
  assert.equal(brakes.intensity(car,{minDeceleration:5}),.9);
  car.brakeLightState.intensity=0;
  assert.equal(brakes.intensity(car,{minDeceleration:5}),0);
});

function firstSurface(parts,target,dir){
  // Intersect the horizontal viewing ray in (sideways,height) image space.
  const [dx,dy]=dir,u0=-dy*target[0]+dx*target[1],z0=target[2];
  let first=null,depth=-Infinity;
  for(const p of parts){
    const v=p.vertices;
    for(let i=0;i<p.indices.length;i+=3){
      const a=p.indices[i]*8,b=p.indices[i+1]*8,c=p.indices[i+2]*8;
      const uA=-dy*v[a]+dx*v[a+1],uB=-dy*v[b]+dx*v[b+1]-uA,uC=-dy*v[c]+dx*v[c+1]-uA;
      const zB=v[b+2]-v[a+2],zC=v[c+2]-v[a+2],det=uB*zC-uC*zB;
      if(Math.abs(det)<1e-12)continue;
      const h=((u0-uA)*zC-(z0-v[a+2])*uC)/det,k=(uB*(z0-v[a+2])-zB*(u0-uA))/det;
      if(h<0||k<0||h+k>1)continue;
      const x=v[a]+h*(v[b]-v[a])+k*(v[c]-v[a]),y=v[a+1]+h*(v[b+1]-v[a+1])+k*(v[c+1]-v[a+1]);
      const t=x*dx+y*dy;
      if(t>depth){depth=t;first=p;}
    }
  }
  return first;
}
test('the F87 diffuser screens both long barrels from each flank and leaves the four rear mouths open',async()=>{
  await ManufacturerModels.ready;
  const data=ManufacturerModels.get('bmw_m2');
  for(const lod of ['primitives','fallbackPrimitives']){
    const components=data[lod].filter(p=>p.stockExhaustPart||p.diffuserReturn);
    const shroud=components.find(p=>p.diffuserReturn);
    assert.ok(shroud&&shroud.triangles<250);
    for(const side of [-1,1]){
      const y=side<0?-.414:.426,z=side<0?.281:.293;
      for(const x of [-2.13,-2.07,-2.0])for(const oblique of [0,-.70,-1]){
        const hit=firstSurface(components,[x,y,z],[oblique,side]);
        assert.ok(hit?.diffuserReturn||hit?.stockExhaustPart?.startsWith('apron'),'exposed '+hit?.stockExhaustPart+' in '+[lod,x,y,oblique]);
      }
    }
    for(const [y,z] of [[-.414,.281],[-.316,.282],[.328,.291],[.426,.293]]){
      assert.equal(firstSurface(components,[-2.195,y,z],[-1,0]).stockExhaustPart,'bore');
      assert.equal(firstSurface(components,[-2.195,y,z+.042],[-1,0]).stockExhaustPart,'lip');
    }
  }
});
