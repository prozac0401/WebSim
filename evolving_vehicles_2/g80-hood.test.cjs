'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Meshes = require('./vehicle-meshes.js');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { gunzipSync } = require('node:zlib');

test('G80 Canvas hood descends smoothly from cowl to nose without transverse hollows', () => {
  const spec = { lengthMm: 5005, widthMm: 1925, heightMm: 1465 }, paint = '#456789';
  const mesh = Meshes.create('g80', spec, paint), length = spec.lengthMm / 1000;
  const spine = new Map();
  for (const face of mesh.faces) {
    if (face.part !== 'body' || face.fill !== paint) continue;
    for (const p of face.vertices) {
      if (Math.abs(p.y) < 1e-9 && p.x >= .225 * length - 1e-9 && p.x < .48 * length && p.z > .9) spine.set(p.x, p.z);
    }
  }
  const points = [...spine].sort((a, b) => a[0] - b[0]);
  assert.ok(points.length > 30, 'sample the rendered centre panels from windshield to nose');
  let previousSlope = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i], [lastX, lastZ] = points[i - 1];
    const slope = (z - lastZ) / (x - lastX);
    assert.ok(slope <= previousSlope + 1e-6, 'longitudinal fall increases smoothly at x=' + x);
    previousSlope = slope;
  }
});

test('G80 manufacturer skin preserves the narrow longitudinal crease and its smooth flanks', () => {
  let part;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'assets/models/g80-runtime.js'), 'utf8'), {
    ManufacturerModels: { registerCompressed(encoded) {
      const model = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')));
      part = model.primitives.find(p => p.name === 'model_body_paint');
    } }
  });
  const decode = (s, Type) => {
    const bytes = Buffer.from(s, 'base64');
    return new Type(bytes.buffer, bytes.byteOffset, bytes.byteLength / Type.BYTES_PER_ELEMENT);
  };
  const vertices = decode(part.vertices, Float32Array), indices = decode(part.indices, Uint32Array);
  // Positions (m) and unit normals sampled on the full MY26 G80 source sheet,
  // along both creases and the broad, shallow panels immediately beside them.
  for (const [x, y, z, nx, ny, nz] of [
    [1.49, .20, 1.0199, .0782, -.3223, .9434], [1.49, -.20, 1.0199, .0785, .3203, .9441],
    [1.66, .17, .9982, .1305, .0251, .9911], [1.66, -.17, .9983, .1304, -.0248, .9912],
    [1.97, .17, .9517, .1563, -.3614, .9192], [1.97, -.17, .9520, .1584, .3398, .9271],
    [2.12, .14, .9135, .2497, -.0320, .9678], [2.12, -.14, .9134, .2508, .0298, .9676]
  ]) {
    let height = -Infinity, alignment = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 8, b = indices[i + 1] * 8, c = indices[i + 2] * 8;
      const ax = vertices[a] - vertices[c], ay = vertices[a + 1] - vertices[c + 1];
      const bx = vertices[b] - vertices[c], by = vertices[b + 1] - vertices[c + 1];
      const det = ax * by - ay * bx;
      if (Math.abs(det) < 1e-12) continue;
      const dx = x - vertices[c], dy = y - vertices[c + 1];
      const u = (dx * by - dy * bx) / det, v = (ax * dy - ay * dx) / det, w = 1 - u - v;
      if (Math.min(u, v, w) < 0) continue;
      const mix = k => u * vertices[a + k] + v * vertices[b + k] + w * vertices[c + k];
      if (mix(2) <= height) continue;
      height = mix(2);
      const normal = [mix(3), mix(4), mix(5)];
      alignment = (normal[0] * nx + normal[1] * ny + normal[2] * nz) / Math.hypot(...normal);
    }
    assert.ok(Math.abs(height - z) < .0015, 'factory hood height at ' + [x, y]);
    assert.ok(alignment > Math.cos(2 * Math.PI / 180), 'factory hood normal within two degrees at ' + [x, y]);
  }
});
