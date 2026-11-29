'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./vehicle-drl');
require('./vehicle-brake-lights');
require('./vehicle-turn-signal-kia');
require('./vehicle-turn-signals');
require('./manufacturer-models');
require('./vehicle-details');
const shells = require('./vehicle-meshes');

for (const id of ['k5', 'carnival']) {
  test(id + ' lights the day guide, rear signal cells and mirror lenses of each native LOD', async () => {
    require('./assets/models/' + id + '-runtime');
    await ManufacturerModels.ready;
    const data = ManufacturerModels.get(id);
    for (const parts of [data.primitives, data.fallbackPrimitives].filter(Boolean)) {
      for (const side of [-1, 1]) {
        const selected = {};
        for (const primitive of parts) {
          for (const range of primitive.turnRanges || []) {
            if (range.side !== side) continue;
            const indices = primitive.indices.subarray(range.first, range.first + range.count);
            const target = selected[range.part] ||= [];
            assert.ok(!primitive.brakeLight, 'separate stop lamps');
            if (range.part === 'front-indicator') assert.ok(primitive.drl, 'shared day/amber guide');
            for (const i of indices) {
              const v = primitive.vertices.subarray(i * 8, i * 8 + 3);
              assert.ok(v[1] * side > 0, 'opposite flank is unlit');
              target.push(v);
            }
          }
        }
        const day = parts.filter(p => p.drl).flatMap(p => Array.from(p.indices, i => p.vertices[i * 8 + 1]));
        assert.equal(selected['front-indicator'].length, day.filter(y => side * y > 0).length);
        const rear = selected['rear-indicator'];
        if (id === 'k5') {
          assert.equal(rear.length / 3, 236, 'complete inner and outer sections');
          assert.ok(rear.every(v => v[2] > .907 && v[2] < .933));
          assert.ok(rear.some(v => Math.abs(v[1]) < .45) && rear.some(v => Math.abs(v[1]) > .70));
        } else {
          assert.equal(rear.length / 3, 154);
          const bands = [.973, 1.004, 1.036, 1.068];
          for (const low of bands) assert.ok(rear.some(v => v[2] > low && v[2] < low + .014));
          assert.ok(rear.every(v => bands.some(low => v[2] > low - .001 && v[2] < low + .015)));
        }
        assert.ok(selected['mirror-indicator'].every(v => Math.abs(v[1]) > (id === 'k5' ? .97 : 1.05)));
      }
    }
  });
}

test('Carnival fallback has four separate lenses per flank in its own combination lamp', () => {
  const mesh = shells.create('carnival');
  for (const side of [-1, 1]) {
    const faces = mesh.faces.filter(f => f.part === 'rear-indicator' && f.vertices[0].y * side > 0);
    const rows = new Set(faces.map(f => Math.round(Math.min(...f.vertices.map(v => v.z / mesh.height)) * 1000)));
    assert.deepEqual([...rows].sort(), [542, 560, 578, 596]);
    assert.ok(faces.every(f => f.vertices.every(v => v.x < -mesh.length * .35)));
  }
});

test('K5 rear amber reaches its own smoked lens and keeps the trunk split at both native LODs', async () => {
  require('./assets/models/k5-runtime');
  await ManufacturerModels.ready;
  const asset=ManufacturerModels.get('k5');
  for(const parts of [asset.primitives,asset.fallbackPrimitives]){
    const glass=parts.find(p=>p.name==='lights glass_Material #2125716590_0');
    const guide=parts.find(p=>p.turnRanges?.some(r=>r.part==='rear-indicator'));
    assert.ok(glass&&!glass.turnRanges&&guide.turnPositions&&!guide.brakeLight);
    const components=VehicleDRL.componentMask(guide,b=>{
      const inside=Math.min(Math.abs(b.min[1]),Math.abs(b.max[1]));
      const outside=Math.max(Math.abs(b.min[1]),Math.abs(b.max[1]));
      return b.min[2]>.907&&b.max[2]<.933&&inside>.42&&outside<.72&&outside-inside>.085;
    });
    for(const range of guide.turnRanges)for(let i=range.first;i<range.first+range.count;i+=3){
      assert.equal(!!range.side,components[i/3],'only the disconnected trunk and quarter guides use the active buffer');
      if(!range.side)assert.equal(range.bulb,undefined,'the bumper reflectors and red chevrons keep their resting material');
    }
    const stops=parts.filter(p=>p.brakeLight?.vehicle==='k5');
    assert.ok(stops.length&&stops.every(p=>!p.turnRanges&&!p.turnPositions),'stop lights retain separate geometry during an amber flash');
    for(const side of [-1,1]){
      const range=guide.turnRanges.find(r=>r.side===side&&r.part==='rear-indicator');
      const [red,green,blue,mode]=range.bulb;
      assert.ok(mode===-1&&red===1&&green>.8&&green<.94&&blue<.25,'uniform amber across both sections');
      const selected=[...new Set(guide.indices.subarray(range.first,range.first+range.count))];
      for(const index of selected){
        const k=index*3,j=index*8,x=guide.turnPositions[k],y=guide.turnPositions[k+1],z=guide.turnPositions[k+2];
        assert.equal(y,guide.vertices[j+1],'the trunk seam keeps its original width');
        assert.ok(Math.abs(z-guide.vertices[j+2])<.0056&&x<guide.vertices[j]-.001);
      }
      // Sample each half independently against real triangles of the released
      // glass, rather than checking only the material/offset configuration.
      for(const lateral of [.52,.67]){
        const index=selected.reduce((a,b)=>Math.abs(Math.abs(guide.turnPositions[a*3+1])-lateral)<
          Math.abs(Math.abs(guide.turnPositions[b*3+1])-lateral)?a:b),k=index*3;
        const [x,y,z]=guide.turnPositions.subarray(k,k+3),v=glass.vertices;
        let outer=Infinity;
        for(let i=0;i<glass.indices.length;i+=3){
          const a=glass.indices[i]*8,b=glass.indices[i+1]*8,c=glass.indices[i+2]*8;
          const by=v[b+1]-v[a+1],bz=v[b+2]-v[a+2],cy=v[c+1]-v[a+1],cz=v[c+2]-v[a+2],den=by*cz-bz*cy;
          if(Math.abs(den)<1e-10)continue;
          const u=((y-v[a+1])*cz-(z-v[a+2])*cy)/den,w=(by*(z-v[a+2])-bz*(y-v[a+1]))/den;
          if(u>=-1e-5&&w>=-1e-5&&u+w<=1.00001)outer=Math.min(outer,v[a]+u*(v[b]-v[a])+w*(v[c]-v[a]));
        }
        assert.ok(Math.abs(outer-x-.0008)<.00002,'amber stays within one millimetre of the physical cover');
      }
    }
  }
});

test('K5 authored body lights both parts of its lower rear guide with a break at the trunk seam', () => {
  const mesh=shells.create('k5');
  for(const [indicator,side] of [['left',-1],['right',1]]){
    const car={entry:{indicator,indicatorOn:true},brakeLightState:{intensity:1}};
    const lit=VehicleTurnSignals.create(car,mesh,false).faces.filter(f=>f.part==='rear-indicator');
    const seam=.589;
    let area=0,inner=0,outer=0;
    for(const f of lit){
      const [a,b,c]=f.vertices;
      assert.equal(f.material,'indicator-diffuser');
      assert.equal(f.fill,'#ffca43');
      const lens=mesh.faces.find(base=>base.vertices===f.vertices);
      assert.equal(lens.turnSide,side);
      assert.equal(lens.turnFill,f.fill,'coplanar resting and lit samples resolve to the same amber');
      if(f.vertices.every(p=>p.y*side<seam))inner++;
      else if(f.vertices.every(p=>p.y*side>seam))outer++;
      else assert.fail('a rear guide must not bridge the trunk gap');
      area+=Math.abs((b.y-a.y)*(c.z-a.z)-(c.y-a.y)*(b.z-a.z))/2;
    }
    assert.ok(inner&&outer);
    assert.ok(area>.0045&&area<.006,'the split diffuser exposes about 50 square centimetres per side');
  }
});
