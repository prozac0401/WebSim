const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const { test } = require('node:test');

const folder = path.join(__dirname, 'assets/models');
const runtime = fs.readFileSync(path.join(folder, 'g70-runtime.js'));
let model;
vm.runInNewContext(runtime.toString(), { ManufacturerModels: {
  registerCompressed(s) { model = JSON.parse(gunzipSync(Buffer.from(s, 'base64'))); }
} });
const sha = s => createHash('sha256').update(s).digest('hex');
const partDigest = (parts, filter) => sha(JSON.stringify(parts.filter(filter).map(p => [p.name, p.vertices, p.indices, p.textureIndex])));
const count = parts => parts.reduce((sum, p) => sum + p.triangles, 0);
const roles = (parts, name) => parts.filter(p => p.exteriorRole === name);
const dark = p => p.color.every(c => c < .07);
function triangleDigest(parts,include=()=>true) {
  // Grouping/vertex indices may change. Compare the oriented triangle soup,
  // including original position, normal and UV bytes, independent of groups.
  const hashes = [];
  for (const p of parts) {
    const v = Buffer.from(p.vertices, 'base64'), b = Buffer.from(p.indices, 'base64');
    const ix = p.indexType === 2 ? new Uint16Array(b.buffer, b.byteOffset, b.length / 2) : new Uint32Array(b.buffer, b.byteOffset, b.length / 4);
    for (let i = 0; i < ix.length; i += 3) {
      if(include(v,ix,i))hashes.push(sha(Buffer.concat([0, 1, 2].map(a => v.subarray(ix[i + a] * 32, (ix[i + a] + 1) * 32)))));
    }
  }
  return sha(hashes.sort().join(''));
}

test('G70 repairs preserve other painted bodywork, optics, wheels and glazing', () => {
  // Remaining painted bodywork and optics retain their released vertex/UV buffers.
  const body = p => /^Paint/.test(p.materialName) && !['Paint3', 'Paint5', 'Paint8'].includes(p.materialName) && !['Object_24','Object_48'].includes(p.name);
  const optics = p => /^Material__(278|279|280|281|286|287|288|289|290|291|292|293|307|343|344|345|346)$|^window_glass|^Glass$/.test(p.materialName);
  assert.equal(partDigest(model.primitives, body), 'ad93203de93214f3264afabdd349f9666ec6eb02212a6e3c492dfd79573e95dd');
  assert.equal(partDigest(model.fallbackPrimitives, body), 'ff6f61d8e8cecb5946021ad3a36c9f9d63aed562d85d87aa4d32ee01dd2ffea6');
  // Object_48 shares the roof-side material with lower bodywork. The 17,026
  // original triangles lying below the window belt remain byte-identical.
  const lower=(v,ix,i)=>[0,1,2].every(k=>v.readFloatLE(ix[i+k]*32+8)<.88);
  assert.equal(triangleDigest(model.primitives.filter(p=>p.name==='Object_48'),lower),'56ccf658f7dd4779ef4e0e05473e6f5b63da4f8fd3534c9db8b878ac152ecc00');
  assert.equal(partDigest(model.primitives, optics), '3d87d17d52997b1434b2c1144282db2c5fed4ffc118b2ab0f6cbb03afb46d10d');
  assert.equal(partDigest(model.fallbackPrimitives, optics), '3b1b8187246869d73e3989dfe3465199db62ed51d721e4f9380b27e0d5aee98b');
  assert.equal(sha(JSON.stringify(model.textures)), '8d7a2a3e6960fb4024059e6654bb9a6820c68eb29d196fc9d6f700f379f87941');
});

test('G70 main grille keeps source diamond lattice and separates dark supports from metallic rim', () => {
  const p = model.primitives;
  assert.equal(count(p.filter(x => x.materialName === 'chrome')), 33915);
  const frame = roles(p, 'grille-frame'), support = roles(p, 'grille-support');
  assert.equal(frame.length, 1);
  assert(frame[0].material === 3.4 && frame[0].color.every(c => c > .8));
  for(const parts of [p,model.fallbackPrimitives]){
    const grille=roles(parts,'crest-lattice');
    assert.equal(grille.length,1);
    assert.equal(grille[0].material,3.4);
    assert(grille[0].bounds.min[0]>2.25 && grille[0].bounds.min[2]>.30);
    assert(parts.some(x=>x.materialName==='chrome' && x.material===3 && x.bounds.max[2]<.322),
      'The lower intakes retain their original metal finish');
  }
  const b = frame[0].bounds, ratio = (b.max[1] - b.min[1]) / (b.max[2] - b.min[2]);
  assert(ratio > 2.3 && ratio < 2.8, `Pre-facelift broad crest aspect ${ratio}`);
  assert(support.length && support.every(x => dark(x) && x.material === 2 && !x.paint));
  assert(roles(p, 'grille-backing').every(dark));
  assert(count(support) > 2000, 'Broad original support/closing surfaces must not remain silver');
});

for (const [label, parts] of [['main', model.primitives], ['fallback', model.fallbackPrimitives]]) {
  test(`G70 ${label} mirrors follow body paint while pillars and window perimeter keep separate finishes`, () => {
    const caps = roles(parts, 'mirror-cap'), underside = roles(parts, 'mirror-underside');
    assert.equal(caps.length, 2);
    assert(caps.every(p => p.paint && p.material === 0 && p.bounds.min[0] > .49));
    assert(caps.some(p => p.bounds.min[1] > .81) && caps.some(p => p.bounds.max[1] < -.81));
    assert(underside.length === 2 && underside.every(p => !p.paint && p.material === 2 && dark(p)));
    assert(roles(parts, 'b-pillar').length >= 2);
    assert(roles(parts, 'b-pillar').every(p => !p.paint && p.material === 1 && p.alpha === 1 && dark(p)));
    const trim = roles(parts, 'window-frame');
    assert(trim.length >= 2 && trim.every(p => !p.paint && p.material === 3 && p.color.every(c => c >= .14 && c <= .18)));
    assert(parts.filter(p => p.paint && !/^Paint/.test(p.materialName)).every(p => p.exteriorRole === 'mirror-cap'));
    assert(parts.some(p => /^chrome[34]$/.test(p.materialName) && p.exteriorRole === 'original'), 'Door handles/indicator trim remain separate');
  });
  test(`G70 ${label} rear door division bars follow both panes just forward of the door handles`, () => {
    const [bar]=roles(parts,'rear-window-divider'),glass=parts.find(p=>p.name==='Object_59');
    assert(bar && !bar.paint && bar.sourcePart===glass.name && dark(bar));
    const bytes=Buffer.from(bar.vertices,'base64'),v=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
    for(const side of [-1,1]){
      const points=[];
      for(let i=0;i<v.length;i+=8)if(Math.sign(v[i+1])===side)points.push([v[i],v[i+2]]);
      const bottom=Math.min(...points.map(p=>p[1])),top=Math.max(...points.map(p=>p[1]));
      assert(top-bottom>.245 && top-bottom<.32,'division extends from the beltline to the roof seal');
      // Verified against the 2019 brochure dimensioned side view and the 2018
      // NYIAS studio photograph. The rear axle is at x=-1.28 m in the model.
      for(const [x,z] of points){
        const center=-.900-(z-.975)*.016/.277;
        assert(Math.abs(x-center)<.0121,'24 mm wide, nearly vertical division bar');
      }
      assert(Math.min(...points.map(p=>p[0]))>-.94 && Math.max(...points.map(p=>p[0]))<-.88);
    }
  });
  test(`G70 ${label} movable roof glass ends at the original seam ahead of painted rear metal`, () => {
    const moving=roles(parts,'sunroof-glass')[0],fixed=roles(parts,'sunroof-front-glass')[0],seal=roles(parts,'sunroof-seal')[0];
    const metal=parts.find(p=>p.name==='Object_30__original'),rail=parts.find(p=>p.name==='Object_24');
    for(const glass of [moving,fixed]){
      assert(glass.materialName==='sunroof_glazing'&&glass.material===1&&!glass.paint&&glass.alpha===1);
      assert(glass.color.every(n=>n<.09));
    }
    assert(seal.material===2&&!seal.paint&&seal.color.every(n=>n<.04));
    assert(metal.paint&&rail.paint);
    assert(Math.abs(metal.bounds.max[0]+.6155)<.00001);
    assert(Math.abs(moving.bounds.min[0]+.6095)<.00001,'6 mm gasket at the original rear groove');
    assert(moving.bounds.max[0]>.195&&moving.bounds.max[0]<.202);
    assert(fixed.bounds.min[0]>.15&&fixed.bounds.max[0]<.31);
    const areas=parts.filter(p=>p.sourcePart==='Object_30').map(p=>{
      const vb=Buffer.from(p.vertices,'base64'),ib=Buffer.from(p.indices,'base64');
      const v=new Float32Array(vb.buffer,vb.byteOffset,vb.length/4),ix=new Uint16Array(ib.buffer,ib.byteOffset,ib.length/2);
      let area=0;
      for(let i=0;i<ix.length;i+=3){
        const a=8*ix[i],b=8*ix[i+1],c=8*ix[i+2];
        const u=[0,1,2].map(k=>v[b+k]-v[a+k]),w=[0,1,2].map(k=>v[c+k]-v[a+k]);
        area+=.5*Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]);
      }
      return area;
    });
    const area=areas.reduce((s,a)=>s+a,0),sourceArea=1.44743492;
    const areaTolerance=label==='main' ? .001 : .004;
    assert(Math.abs(area-sourceArea)<areaTolerance,'closed roof area matches the original unreduced roof');
  });
}

test('G70 rear skirt keeps source mesh detail and dark exhaust cavities inside metallic lips', () => {
  const parts = model.primitives, tips = roles(parts, 'exhaust-tip'), inside = roles(parts, 'exhaust-interior');
  assert(tips.length && inside.length);
  assert(tips.every(p => p.material === 3 && !p.paint && p.bounds.max[0] < -2.1));
  assert(inside.every(p => p.material === 2 && !p.paint && dark(p)));
  assert(count(inside) > count(tips), 'Recessed source closing surfaces are cavities, not bright solid plugs');
  assert(count(roles(parts, 'rear-mesh')) > 19000, 'Preserve fine source lower-bumper lattice');
  assert(roles(parts, 'rear-diffuser').every(p => !p.paint && p.material === 1 && dark(p)));
  assert(roles(parts, 'rear-backing').every(dark));
});

test('G70 fallback preserves every original triangle outside the revised rear panels, roof and dividers', () => {
  assert(model.fallbackTriangles < 6000);
  const stable=p=>!['Paint3','Paint5','Paint8','sunroof_glazing','sunroof_weatherstrip','rear_window_divider'].includes(p.materialName)&&p.name!=='Object_24'&&p.exteriorRole!=='b-pillar';
  assert.equal(triangleDigest(model.fallbackPrimitives.filter(stable)), '62ccee3134cff6c4ea52cc23f973cde2fcc339d65bca67d6fd5d0940e06d75a9');
  assert.equal(triangleDigest(model.fallbackPrimitives.filter(p => p.materialName === 'chrome')), '1d9e9ed5d1609ffcff40313ad17fe76bac8852e6fcc144e9a7bd01291ae90bc4');
});

test('G70 reproducible source record matches delivered geometry, bytes and license', () => {
  const source = JSON.parse(fs.readFileSync(path.join(folder, 'g70-model-source.json')));
  assert.equal(source.conversion.mainTriangles, model.triangles);
  assert.equal(source.conversion.paintTriangles, count(model.primitives.filter(p => p.paint)));
  assert.equal(source.conversion.fallbackTriangles, model.fallbackTriangles);
  assert.equal(source.conversion.runtimeBytes, runtime.length);
  assert.equal(source.conversion.runtimeSha256, sha(runtime));
  assert.equal(source.sourceSha256, model.source.sha256);
  assert.equal(source.license, 'CC BY 4.0');
  assert.match(source.conversion.quality, /lower grille fidelity/);
});
