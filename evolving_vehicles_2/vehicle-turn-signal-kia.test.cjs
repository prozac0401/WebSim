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
