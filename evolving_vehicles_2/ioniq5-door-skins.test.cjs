'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { gunzipSync } = require('node:zlib');

test('IONIQ 5 doors follow the four stock side panels across the diagonal and shoulder', () => {
  let skin;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'assets/models/ioniq5-runtime.js'), 'utf8'), {
    ManufacturerModels: { registerCompressed(encoded) {
      const data = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')));
      skin = data.primitives.find(p => p.name === 'ExteriorBaseModel' && p.paint);
    } }
  });
  const bytes = Buffer.from(skin.vertices, 'base64'), v = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const index = Buffer.from(skin.indices, 'base64');
  // Raycast sideways at positions from the original MY26 Hyundai stock GLB.
  // The change of sign in the vertical normal on the front door is the stamped diagonal.
  const probes = [
    [.12, .62, .91452, -.0180, .9987, .0483], [.12, .73, .91445, .0194, .9982, -.0575],
    [.48, .95, .89370, .0372, .9330, .3579], [-.55, .62, .91679, .0158, .9957, -.0917],
    [-.55, .73, .92435, .0072, .9993, -.0353], [-.55, .95, .90952, -.0025, .9810, .1937]
  ];
  for (const side of [-1, 1]) for (const [x, z, expectedY, nx, ny, nz] of probes) {
    let outer = -Infinity, alignment = 0;
    for (let i = 0; i < index.length; i += skin.indexType * 3) {
      const at = j => index.readUIntLE(i + j * skin.indexType, skin.indexType) * 8;
      const a = at(0), b = at(1), c = at(2);
      const ax = v[a] - v[c], az = v[a + 2] - v[c + 2], bx = v[b] - v[c], bz = v[b + 2] - v[c + 2];
      const det = ax * bz - az * bx;
      if (Math.abs(det) < 1e-12) continue;
      const dx = x - v[c], dz = z - v[c + 2];
      const u = (dx * bz - dz * bx) / det, w = (ax * dz - az * dx) / det, q = 1 - u - w;
      if (Math.min(u, w, q) < 0) continue;
      const mix = k => u * v[a + k] + w * v[b + k] + q * v[c + k];
      if (mix(1) * side <= outer) continue;
      outer = mix(1) * side;
      const normal = [mix(3), mix(4) * side, mix(5)];
      alignment = (nx * normal[0] + ny * normal[1] + nz * normal[2]) / Math.hypot(...normal);
    }
    assert.ok(Math.abs(outer - expectedY) < .0004, 'door depth at ' + [side, x, z]);
    assert.ok(alignment > Math.cos(Math.PI / 180), 'door reflection within one degree at ' + [side, x, z]);
  }
});
