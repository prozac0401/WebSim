'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { gunzipSync } = require('node:zlib');

test('KA4 fenders, hood, tailgate, rear bumper and lower doors retain the Kia showroom surfaces', () => {
  const file = fs.readFileSync(path.join(__dirname, 'assets/models/carnival-runtime.js'), 'utf8');
  const packed = file.match(/registerCompressed\("([^"]+)"\)/)[1];
  const {primitives} = JSON.parse(gunzipSync(Buffer.from(packed, 'base64')));
  // Hash complete triangles (XYZ, normals and UVs in winding order) within
  // measured bounds of the original KA4 showroom model, on both sides.
  const panels = [
    ["front fender skins", "carpaint", "carpaint", [1.15, 1.88, 0.912, 1.05, 0.42, 1.21], 958, "85eb21c4a5e2a200d5be611f0b2af2cd283b6bfeaa5b418b63a25b1e227e960a"],
    ["rear quarter skins", "carpaint", "carpaint", [-2.23, -1.21, 0.905, 1.05, 0.4, 1.18], 1712, "a83ec8e4e237ff465e1431bd65bd1f95343d033a8be84a6cb2e595b97bd1d388"],
    ["hood", "carpaint", "carpaint", [1.6, 2.48, 0, 0.72, 0.97, 1.2], 1302, "e77bcc9afba53da455335c4223c74cd19f97601b142e2f9fb67642c8e24184f5"],
    ["tailgate", "carpaint", "carpaint", [-2.59, -2.43, 0, 0.64, 0.61, 1.12], 524, "d17df5fb77f0fd0635cf349a25420a3dc4d7f202c7111084c3a4b5cec4087ed0"],
    ["rear bumper corners", "carpaint", "carpaint", [-2.49, -2.31, 0.7, 0.99, 0.43, 0.94], 526, "23e30701cec0329b48caacb92881c5de6e3dc3bb8062a5ad751cbdcac1b06d14"],
    ["central rear bumper", "GSMBiDim.30085", "bk semi", [-2.6, -1.85, 0, 1, 0.25, 0.66], 1986, "3c7f6bc0fe5af0117baf092fe8763f7c3ead096240733511ef650b9095bd713a"],
    ["rear skid plate", "carpaint", " ext chrome", [-2.59, -1.8, 0, 1, 0, 1.8], 824, "46be8ef40e6266af1ccf23836c49257a8a6f924d5e72c4cccdeae05dccd26754"],
    ["front lower door", "dr ext 1", "carpaint", [0.15, 0.9, 0.955, 1.1, 0.44, 0.69], 18, "d94348c80fa265092c3ce04bae1a249aaca22cf7777ed08752c3b1ceb10cd22e"],
    ["front lower door", "dr ext 006", "carpaint", [0.15, 0.9, 0.955, 1.1, 0.44, 0.69], 18, "53257a805962ae7029fb49c071caf429401ac3680c0f7eb6cfc4e431799b9390"],
    ["sliding lower door", "dr ext 3", "carpaint", [-0.84, -0.24, 0.955, 1.1, 0.45, 0.7], 54, "92f9757c7524634cd343a6227b2ee8f2492b7a23ddfc7a45bfd95c3acb0fbbd3"],
    ["sliding lower door", "dr ext 007", "carpaint", [-0.84, -0.24, 0.955, 1.1, 0.45, 0.7], 54, "9fa9df7cdbc87bd59d8ed48bd25d27afaf398379c0c85d4db6674b581bc8ad1d"]
  ];
  for (const [label, name, material, bounds, count, expected] of panels) {
    const panel = primitives.find(p => p.name === name && p.materialName === material);
    const bytes = Buffer.from(panel.vertices, 'base64'), indices = Buffer.from(panel.indices, 'base64');
    const faces = [];
    for (let i = 0; i < indices.length; i += panel.indexType * 3) {
      const vertices = [0, 1, 2].map(j => {
        const offset = indices.readUIntLE(i + j * panel.indexType, panel.indexType) * 32;
        return bytes.subarray(offset, offset + 32);
      });
      const inside = vertices.every(v => {
        const x = v.readFloatLE(0), y = Math.abs(v.readFloatLE(4)), z = v.readFloatLE(8);
        return x >= bounds[0] && x <= bounds[1] && y >= bounds[2] && y <= bounds[3] && z >= bounds[4] && z <= bounds[5];
      });
      if (inside) faces.push(Buffer.concat(vertices));
    }
    assert.equal(faces.length, count, label + ' / ' + name);
    const hash = createHash('sha256');
    for (const face of faces.sort(Buffer.compare)) hash.update(face);
    assert.equal(hash.digest('hex'), expected, label + ' / ' + name);
  }
});
