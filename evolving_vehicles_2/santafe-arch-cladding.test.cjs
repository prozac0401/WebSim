'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

function outsideSurface(meshes, x, z, side) {
  let hit;
  for (const { vertices: v, indices } of meshes) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = 8 * indices[i], b = 8 * indices[i + 1], c = 8 * indices[i + 2];
      const ax = v[a] - v[c], az = v[a + 2] - v[c + 2];
      const bx = v[b] - v[c], bz = v[b + 2] - v[c + 2];
      const det = ax * bz - az * bx;
      if (Math.abs(det) < 1e-12) continue;
      const dx = x - v[c], dz = z - v[c + 2];
      const u = (dx * bz - dz * bx) / det, w = (ax * dz - az * dx) / det, q = 1 - u - w;
      if (Math.min(u, w, q) < 0) continue;
      const sample = k => u * v[a + k] + w * v[b + k] + q * v[c + k];
      const depth = side * sample(1);
      if (hit && depth <= hit.depth) continue;
      const n = [sample(3), side * sample(4), sample(5)];
      const length = Math.hypot(...n);
      hit = { depth, normal: n.map(component => component / length) };
    }
  }
  return hit;
}

test('Santa Fe MX5 black wheel-arch moldings follow the stock faces and leave the openings clear', () => {
  const file = fs.readFileSync(path.join(__dirname, 'assets/models/santafe-runtime.js'), 'utf8');
  const encoded = file.match(/registerCompressed\("([^"]+)"\)/)[1];
  const { primitives } = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')));
  // Lateral depth and outward normals from the original MX5 stock model.
  // These cover the angular faces and bevels, sill and bumper joints, and both
  // edges of the rear-door split. X and Z are in metres.
  const samples = [
    [1.5, 0.84, 0.94798, 0.01414, 0.99941, 0.03122],
    [1.524, 0.816, 0.94789, -0.00136, 0.95484, -0.29712],
    [1.155, 0.796, 0.95094, 0.00074, 1, -0.00096],
    [1.911, 0.67, 0.93689, 0.08042, 0.99653, 0.02156],
    [1.01, 0.413, 0.93191, 0.01128, 0.98322, -0.18209],
    [2.063, 0.46, 0.89629, 0.46822, 0.88185, -0.05578],
    [2.036, 0.395, 0.90201, 0.41897, 0.89057, -0.17704],
    [-1.305, 0.849, 0.94861, -0.01458, 0.99963, 0.02314],
    [-0.934, 0.73, 0.95003, -0.00177, 0.99977, -0.02158],
    [-1.722, 0.722, 0.93411, -0.07952, 0.99683, -0.0023],
    [-1.802, 0.465, 0.89784, -0.17979, 0.96235, -0.20387],
    [-2.01, 0.502, 0.85848, -0.24326, 0.94355, -0.22481],
    [-1.167, 0.819, 0.95035, -0.00353, 0.99999, 0.00392],
    [-1.177, 0.832, 0.95005, -0.00126, 0.99997, 0.00739],
    [1.935, 0.648, 0.93540, 0.09069, 0.99573, 0.01756]
  ];
  for (const side of [1, -1]) {
    const names = side > 0 ? ['Object101', 'fender_caligraphy_010'] : ['Object143', 'fender_caligraphy_014'];
    const meshes = names.map(name => {
      const p = primitives.find(part => part.name === name);
      assert.ok(p && /^E_Cladding_Black_A_[12]\.001$/.test(p.materialName), name);
      assert.equal(p.paint, false, name + ' uses the molded plastic finish');
      const vb = Buffer.from(p.vertices, 'base64'), ib = Buffer.from(p.indices, 'base64');
      const Index = p.indexType === 2 ? Uint16Array : Uint32Array;
      return {
        vertices: new Float32Array(vb.buffer, vb.byteOffset, vb.length / 4),
        indices: new Index(ib.buffer, ib.byteOffset, ib.length / p.indexType)
      };
    });
    for (const [x, z, depth, nx, ny, nz] of samples) {
      const hit = outsideSurface(meshes, x, z, side), label = [side, x, z].join(', ');
      assert.ok(hit && Math.abs(hit.depth - depth) < .0002, 'stock arch depth at ' + label);
      const normal = hit.normal;
      assert.ok(nx * normal[0] + ny * normal[1] + nz * normal[2] > Math.cos(Math.PI / 180),
        'stock arch normal within one degree at ' + label);
    }
    for (const [x, z] of [[1.5, .806], [-1.313, .808], [-1.171, .818], [-1.171, .848]]) {
      assert.equal(outsideSurface(meshes, x, z, side), undefined, 'tire opening or rear-door gap at ' + [side, x, z]);
    }
    const center = outsideSurface(meshes, 1.935, .626, side);
    const rim = outsideSurface(meshes, 1.935, .642, side);
    assert.ok(rim.depth - center.depth > .0018, 'recess in the circular front arch fitting');
  }
});

test('Santa Fe Canvas wheelhouses block the sightline above each tire from behind its inside sidewall', () => {
  const { create } = require('./vehicle-meshes.js');
  const { createEntrant } = require('./tuning-evolution.js');
  for (const variantId of ['santafe-1.6hev-fwd', 'santafe-2.5t-awd']) {
    const spec = createEntrant({ vehicleId: 'santafe', variantId }).factorySpec;
    const mesh = create('santafe', spec, '#ffffff');
    for (const [hub, radius] of [[mesh.metadata.frontAxle, spec.frontTireRadiusMm / 1000],
      [mesh.metadata.rearAxle, spec.rearTireRadiusMm / 1000]]) for (const side of [-1, 1]) {
      const nearWheel = v => Math.abs(v.x - hub) < .6 && side * v.y > 0;
      const tires = mesh.faces.filter(f => f.part === 'wheels' && f.material === 'rubber')
        .flatMap(f => f.vertices).filter(nearWheel);
      const innerTire = Math.min(...tires.map(v => side * v.y));
      const liners = mesh.faces.filter(f => f.part === 'wheel-well-liners' && f.vertices.every(nearWheel));
      assert.ok(tires.length && liners.length, variantId + ' wheel and liner at ' + [hub, side]);
      const walls = liners.filter(f => f.vertices.every(v => v.y === f.vertices[0].y));
      for (const f of liners) {
        assert.equal(f.material, 'rubber');
        assert.ok(f.fill.match(/\w\w/g).every(c => parseInt(c, 16) < 65), 'dark inner liner');
        for (const v of f.vertices) {
          if (walls.includes(f)) assert.ok(side * v.y < innerTire - .01, 'back wall behind wheel');
          else assert.ok(Math.hypot(v.x - hub, v.z - radius) > radius + .015, 'liner clears tread');
        }
      }
      // Look sideways through three points in the clearance between the tire and
      // inner arch. Each sightline must hit a dark inboard partition.
      for (const dx of [-.17, 0, .17]) {
        const x = hub + dx, z = radius + Math.sqrt(radius * radius - dx * dx) + .017;
        const covered = walls.some(({ vertices }) => {
          let inside = false;
          for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
            const a = vertices[i], b = vertices[j];
            if ((a.z > z) !== (b.z > z) && x < a.x + (z - a.z) * (b.x - a.x) / (b.z - a.z)) inside = !inside;
          }
          return inside;
        });
        assert.ok(covered, 'open wheelhouse sightline at ' + [variantId, side, x, z]);
      }
    }
  }
});
