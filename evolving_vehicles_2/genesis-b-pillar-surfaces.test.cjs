'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');

function decode(encoded, Type) {
  const bytes = Buffer.from(encoded, 'base64');
  return new Type(bytes.buffer, bytes.byteOffset, bytes.length / Type.BYTES_PER_ELEMENT);
}
function exteriorNormal(pieces, x, z, side) {
  let depth = .5, normal;
  for (const {vertices:v, indices} of pieces) for (let i=0;i<indices.length;i+=3) {
    const a=indices[i]*8, b=indices[i+1]*8, c=indices[i+2]*8;
    const ax=v[a]-v[c], az=v[a+2]-v[c+2], bx=v[b]-v[c], bz=v[b+2]-v[c+2];
    const det=ax*bz-az*bx;
    if (Math.abs(det)<1e-12) continue;
    const dx=x-v[c], dz=z-v[c+2], u=(dx*bz-dz*bx)/det, w=(ax*dz-az*dx)/det, q=1-u-w;
    if (Math.min(u,w,q)<0) continue;
    const at=k=>u*v[a+k]+w*v[b+k]+q*v[c+k], outward=side*at(1);
    if (outward<=depth) continue;
    depth=outward;
    normal=[at(3),side*at(4),at(5)];
  }
  return normal;
}

// Source-space contacts on both the front and rear B-pillar cover. The same
// ray must hit its own side in the low detail mesh, including the left rear cover.
const probes = {
  g70: [
    [-.276,1.03,.0067,.9098,.4150],[-.210,1.03,.0149,.9116,.4109],
    [-.314,1.14,-.0050,.8804,.4743],[-.218,1.14,.0025,.8834,.4687],
    [-.310,1.20,-.0117,.8614,.5077],[-.254,1.20,-.0039,.8636,.5042],
    [-.318,1.25,-.0171,.8376,.5460],[-.250,1.25,-.0098,.8417,.5398]
  ],
  g80: [
    [-.264,1.03,-.0153,.9586,.2844],[-.134,1.03,-.0109,.9590,.2834],
    [-.252,1.08,-.0135,.9462,.3232],[-.148,1.08,-.0109,.9468,.3215],
    [-.278,1.20,-.0142,.9092,.4161],[-.208,1.20,-.0121,.9103,.4138],
    [-.288,1.25,-.0144,.8906,.4545],[-.224,1.25,-.0124,.8914,.4531]
  ]
};
for (const [id, contacts] of Object.entries(probes)) {
  test(id.toUpperCase() + ' B-pillar reflections follow both original curved cover halves', () => {
    const file = fs.readFileSync(path.join(__dirname,'assets/models/'+id+'-runtime.js'),'utf8');
    const model=JSON.parse(gunzipSync(Buffer.from(file.match(/registerCompressed\("([^"]+)"\)/)[1],'base64')));
    const levels=[{pieces:model.primitives,mount:0,angle:.5}];
    if (model.fallbackPrimitives) levels.push({pieces:model.fallbackPrimitives,mount:.017,angle:1.8});
    for (const {pieces,mount,angle} of levels) {
      const parts=pieces.filter(p=>id==='g70'?p.exteriorRole==='b-pillar':p.name==='82250T1000_1'&&p.materialName==='S_GARNISH_923')
        .map(p=>({vertices:decode(p.vertices,Float32Array),indices:decode(p.indices,p.indexType===2?Uint16Array:Uint32Array)}));
      for (const side of [-1,1]) for (const [x,z,...ref] of contacts) {
        const n=exteriorNormal(parts,x,z-mount,side), label=[id,side,x,z,mount].join('/');
        assert.ok(n,'outer B-pillar surface at '+label);
        const dot=n.reduce((sum,v,k)=>sum+v*ref[k],0)/(Math.hypot(...n)*Math.hypot(...ref));
        assert.ok(dot>Math.cos(angle*Math.PI/180),'original reflection at '+label);
      }
    }
  });
}
