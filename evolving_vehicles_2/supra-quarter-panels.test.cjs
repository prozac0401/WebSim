'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const panels=require('./supra-quarter-panels');
require('./manufacturer-models');require('./assets/models/supra-runtime');

test('the A90 has one curved fuel flap on the physical right and keeps the production quarter panes in both LODs',async()=>{
  await ManufacturerModels.ready;
  const mesh=ManufacturerModels.create('supra',{lengthMm:4380,widthMm:1865,heightMm:1290},'#aaa');
  const main=mesh.manufacturer.primitives,low=mesh.manufacturer.fallbackPrimitives;
  for(const parts of [main,low]){
    const seams=parts.filter(p=>p.name==='Supra right fuel flap seam');
    assert.equal(seams.length,1);
    const seam=seams[0],v=seam.vertices,body=parts.find(p=>p.paint&&p.materialName==='body.012');
    assert.equal(seam.indices.length/3,96);assert.ok(!seam.paint);
    for(let i=0;i<v.length;i+=8){
      const x=v[i],y=v[i+1],z=v[i+2];assert.ok(y*mesh.modelScale[1]>.80);
      assert.ok(x> -1.23&&x< -1.0&&z>.71&&z<.89);
      const exterior=-depth(body,-1,x,z);
      assert.ok(Math.abs(exterior-y-.0008)<.00002,'outline follows this detail level’s painted fender');
    }
    const panes=parts.find(p=>p.name==='Supra quarter panes');
    assert.ok(panes.bounds.min[0]< -1.10&&panes.material===1);
    for(const side of [-1,1]){
      const points=Array.from(new Set(panes.indices)).map(n=>panes.vertices.subarray(8*n,8*n+3)).filter(q=>q[1]*side>0);
      const tip=points.reduce((a,b)=>a[0]<b[0]?a:b);
      assert.ok(tip[2]>1.05&&tip[2]<1.07);
      assert.ok(points.some(q=>q[0]-tip[0]>.08&&q[2]<tip[2]-.06),'lower edge slopes down and forward');
      assert.ok(points.some(q=>q[0]-tip[0]>.22&&q[2]>tip[2]+.05),'upper edge meets the same tip');
    }
    assert.ok(parts.some(p=>p.name==='Supra quarter window division'&&p.material===2));
  }
  // The lining's long facets sit immediately under the more finely
  // tessellated C-pillar. Neither side may break through the paint.
  const pillar=main.find(p=>p.paint&&p.materialName==='body.012'),lining=main.find(p=>p.materialName==='mat_mt');
  function depth(p,side,x,z){
    let out=-Infinity;
    for(let i=0;i<p.indices.length;i+=3){
      const a=8*p.indices[i],b=8*p.indices[i+1],c=8*p.indices[i+2],v=p.vertices;
      const bx=v[b]-v[a],bz=v[b+2]-v[a+2],cx=v[c]-v[a],cz=v[c+2]-v[a+2],den=bx*cz-bz*cx;
      if(Math.abs(den)<1e-10)continue;
      const dx=x-v[a],dz=z-v[a+2],u=(dx*cz-dz*cx)/den,t=(bx*dz-bz*dx)/den;
      if(u>=0&&t>=0&&u+t<=1)out=Math.max(out,side*(v[a+1]+u*(v[b+1]-v[a+1])+t*(v[c+1]-v[a+1])));
    }
    return out;
  }
  for(const side of [-1,1])for(const [x,z] of [[-1.1618,1.0793],[-1.1933,1.0746],[-1.1805,1.0698]]){
    assert.ok(depth(pillar,side,x,z)>depth(lining,side,x,z)+.001);
  }
  assert.strictEqual(panels.prepare(mesh.manufacturer),mesh.manufacturer);
  assert.ok(mesh.faces.some(f=>f.fill==='#121110'&&f.vertices.every(p=>p.y>0)),'software car includes the right-hand seam');
  assert.ok(!mesh.faces.some(f=>f.fill==='#121110'&&f.vertices.some(p=>p.y<0)),'opposite fender is unbroken');
});
