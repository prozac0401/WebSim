/** Rebuild the attributed, independent G70 model for the race renderer.
 * Run from repository root after obtaining the CC BY 4.0 source documented in
 * g70-model-source.json. Tooling matches build-models.mjs. No network access.
 * This is an independent artist model, not manufacturer CAD.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { refineG70Exterior } from './g70-exterior-parts.mjs';
import { simplifyRoofSurround } from './g70-roof-surfaces.mjs';
const require = createRequire(path.resolve('output/model-tools/package.json'));
const { NodeIO } = await import(pathToFileURL(require.resolve('@gltf-transform/core')));
const { weld, simplifyPrimitive, compactPrimitive, normals } = await import(pathToFileURL(require.resolve('@gltf-transform/functions')));
const { MeshoptSimplifier } = await import(pathToFileURL(require.resolve('meshoptimizer')));
const { vec3, mat3 } = require('gl-matrix');
await MeshoptSimplifier.ready;
const folder = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.resolve(process.argv[2] || 'output/free-models/g70/g70-lucas-original.glb');
const expectedHash = '8cc0bc72c525ebc70b31b421b3a34f4ff89dda8a48b82aedd07ca774db22fcac';
const sourceBytes = fs.readFileSync(sourcePath);
assert.equal(createHash('sha256').update(sourceBytes).digest('hex'), expectedHash, 'Unexpected G70 source');
const io = new NodeIO();
const source = {
  kind: 'community-mesh', label: 'Genesis G70 · Lucas.Karlsmoen · CC BY 4.0',
  url: 'https://sketchfab.com/3d-models/genesis-g70-ded2c8428fb9499ebd2bfc69c5592b02',
  author: 'Lucas.Karlsmoen', authorUrl: 'https://sketchfab.com/Lucas.Karlsmoen',
  license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  configuration: 'Independent pre-facelift G70 exterior, published in 2019. Exact original trim not specified; shared exterior for simulated 2018/19 variants.',
  changes: 'Geometry simplified; coordinates normalized; opaque cabin glazing, dark rubber and metallic wheel/brake materials adapted for the exterior renderer. Original crest grille lattice and surround use polished chrome; the lower intakes keep their original finish; exterior trim and rear-skirt detail use tight simplification. Grille supports, body-painted mirror caps, glossy black B-pillars and dark-chrome window frames separated from original geometry. Rear bumper and trunk retain normal-aware triangulation and the inner trunk recess uses its fitted crown normals. A narrow divider follows both rear door windows. The authored roof grooves separate the closed dark sunroof glass and seal from the body-painted rear roof. Normal-aware reduction preserves the roof rails and locally rebuilds their surrounding upper body. B-pillar exterior normals follow their original surfaces. Original lamp and wheel UV textures retained.',
  redistribution: 'AllenAI Objaverse, original attribution and CC BY 4.0 license retained in the downloaded GLB.',
  downloadUrl: 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-067/ded2c8428fb9499ebd2bfc69c5592b02.glb',
  sha256: expectedHash
};
const b64 = values => Buffer.from(values.buffer, values.byteOffset, values.byteLength).toString('base64');
const textures = [], textureIds = new Map();
function textureIndex(texture) {
  if (!texture) return undefined;
  const value = `data:${texture.getMimeType()};base64,${b64(texture.getImage())}`;
  if (!textureIds.has(value)) { textureIds.set(value, textures.length); textures.push(value); }
  return textureIds.get(value);
}
function appearance(primitive) {
  const m = primitive.getMaterial(), name = m?.getName() || '';
  const base = m?.getBaseColorFactor() || [.2, .2, .2, 1];
  const paint = /^Paint/.test(name);
  let color = base.slice(0, 3).map(v => Math.pow(v, 1 / 2.2));
  let material = paint ? 0 : /^chrome/.test(name) ? 3 : 2, alpha = base[3];
  if (/^window_glass/.test(name)) { color = [.045, .065, .08]; material = 1; alpha = 1; }
  // Source tire material is untextured white; preserve its mesh but render rubber.
  if (name === 'Material__343') color = [.055, .06, .065];
  if (/^Material__34[456]$/.test(name)) { color = [.72, .75, .78]; material = 3; }
  if (name === 'Glass') { color = [.47, .56, .61]; alpha = 1; material = 3; } // mirror glass
  if (/^Material__(279|281|287|288|289|290|291|292|293|307)$/.test(name)) material = 4;
  if (/^Material__(286|289)$/.test(name)) { material = 1; alpha = .12; }
  if (name === 'Material__290') { color = [.63, .015, .035]; alpha = .78; }
  if (name === 'Material__307') { color = [.65, .02, .025]; alpha = 1; }
  return { materialName: name, color, alpha, material, paint, textureIndex: textureIndex(m?.getBaseColorTexture()) };
}
function boundsOf(nodes) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], v = vec3.create();
  for (const node of nodes) for (const primitive of node.getMesh().listPrimitives()) {
    const p = primitive.getAttribute('POSITION').getArray(), matrix = node.getWorldMatrix();
    for (let i = 0; i < p.length; i += 3) {
      vec3.transformMat4(v, p.subarray(i, i + 3), matrix);
      for (let axis = 0; axis < 3; axis++) { min[axis] = Math.min(min[axis], v[axis]); max[axis] = Math.max(max[axis], v[axis]); }
    }
  }
  return { min, max };
}
const initial = await io.read(sourcePath);
const sourceBounds = boundsOf(initial.getRoot().listNodes().filter(n => n.getMesh()));
const centerY = (sourceBounds.min[1] + sourceBounds.max[1]) / 2;
const centerX = (sourceBounds.min[0] + sourceBounds.max[0]) / 2;
function recessNormal([x,y,height],normal){
  // Smooth crown fitted to 8,944 depth samples on the artist's recessed panel.
  // Using the fitted surface's gradient keeps its lateral and vertical bow.
  // The geometry, diagonal lamp creases and lower plate ledge stay intact.
  // The retained main-mesh tire contact is 6.72 mm above the source minimum.
  const z=height-.00672, h=(z-.77)/.1, u=(y-.000945)/.4, u2=u*u;
  const edge=.312+.93*(z-.67)-Math.abs(y-.000945);
  if(z<=.670||z>=.884||edge<=0||normal[0]>=-.9)return normal;
  const crown=.0292952-.0072332*h+.0021237*h*h, shoulder=-.0070933+.0083810*h;
  const depth=-2.237329+.0131351*h+.0015523*h*h+u2*(crown+u2*shoulder);
  const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  const weight=smooth((z-.670)/.017)*smooth((.884-z)/.015)*smooth(edge/.035)*smooth((.0045-Math.abs(x-depth))/.0025);
  if(!weight)return normal;
  const dy=(2*u*crown+4*u*u2*shoulder)/.4;
  const dz=(.0131351+.0031046*h+u2*(-.0072332+.0042474*h+u2*.0083810))/.1;
  const length=Math.hypot(1,dy,dz),fitted=[-1/length,dy/length,dz/length];
  const blended=normal.map((n,i)=>n+(fitted[i]-n)*weight);
  const norm=Math.hypot(...blended);
  return blended.map(n=>n/norm);
}
function geometry(primitive, matrix) {
  compactPrimitive(primitive);
  const p = primitive.getAttribute('POSITION').getArray(), normals = primitive.getAttribute('NORMAL')?.getArray();
  const uv = primitive.getAttribute('TEXCOORD_0')?.getArray(), v = vec3.create(), normal = vec3.create();
  const normalMatrix = mat3.normalFromMat4(mat3.create(), matrix);
  const trunk=primitive.getMaterial()?.getName()==='Paint5';
  const vertices = new Float32Array(p.length / 3 * 8), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length / 3; i++) {
    vec3.transformMat4(v, p.subarray(i * 3, i * 3 + 3), matrix);
    vec3.set(normal, normals?.[i * 3] || 0, normals?.[i * 3 + 1] || 0, normals?.[i * 3 + 2] || 0);
    vec3.transformMat3(normal, normal, normalMatrix); vec3.normalize(normal, normal);
    // Source is already Z-up; +Y is the headlamp/hood end. Rotation has det +1.
    const position = [v[1] - centerY, -v[0] + centerX, v[2] - sourceBounds.min[2]];
    const originalNormal = [normal[1], -normal[0], normal[2]];
    const rotatedNormal = trunk ? recessNormal(position,originalNormal) : originalNormal;
    for (let axis = 0; axis < 3; axis++) {
      assert(Number.isFinite(position[axis]) && Number.isFinite(rotatedNormal[axis]));
      vertices[i * 8 + axis] = Math.round(position[axis] * 10000) / 10000;
      vertices[i * 8 + axis + 3] = Math.round(rotatedNormal[axis] * 1000) / 1000;
      min[axis] = Math.min(min[axis], position[axis]); max[axis] = Math.max(max[axis], position[axis]);
    }
    vertices[i * 8 + 6] = Math.round((uv?.[i * 2] || 0) * 100000) / 100000;
    vertices[i * 8 + 7] = Math.round((uv?.[i * 2 + 1] || 0) * 100000) / 100000;
  }
  const raw = primitive.getIndices()?.getArray() || Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
  const indices = p.length / 3 < 65536 ? new Uint16Array(raw) : new Uint32Array(raw);
  assert.equal(indices.length % 3, 0);
  for (const index of indices) assert(index < p.length / 3);
  return { vertices: b64(vertices), indices: b64(indices), indexType: indices.BYTES_PER_ELEMENT, triangles: indices.length / 3, bounds: { min, max } };
}
async function convert(ratio, error, fallback = false) {
  const doc = await io.read(sourcePath);
  const retainedNormals = primitive => ['Paint','Paint8','Paint3','Paint5'].includes(primitive.getMaterial()?.getName());
  const surround=doc.getRoot().listNodes().find(n=>n.getName()==='Object_48').getMesh().listPrimitives()[0];
  if (fallback) for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    if (retainedNormals(p)) continue;
    for (const semantic of p.listSemantics()) if (semantic !== 'POSITION') p.setAttribute(semantic, null);
  }
  await doc.transform(weld());
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const name = p.getMaterial()?.getName() || '';
    if (retainedNormals(p)) {
      // Near-flat faces can occupy the same plane while carrying very different
      // normals along the bumper roll, plate recess or the trunk's trailing lip.
      const roof=name==='Paint'||name==='Paint8';
      const normals=p.getAttribute('NORMAL').getArray();
      const weight=roof ? (fallback ? .08 : .65) : (fallback ? .1 : .5);
      const normalAware={simplify:(indices,positions,stride,target,tolerance,flags)=>
        MeshoptSimplifier.simplifyWithAttributes(indices,positions,stride,normals,3,
          [weight,weight,weight],null,target,tolerance,flags)};
      const lodRatio=name==='Paint' ? .012 : .008;
      const target=roof ? (fallback ? lodRatio : .30) : (fallback ? .015 : .36);
      const tolerance=roof ? (fallback ? .018 : .0008) : (fallback ? .075 : .001);
      simplifyPrimitive(p,{simplifier:normalAware,ratio:target,error:tolerance});
      continue;
    }
    if(p===surround&&!fallback){
      const normals=p.getAttribute('NORMAL').getArray();
      simplifyPrimitive(p,{ratio:.25,error:.00012,simplifier:{simplify:(indices,positions,stride,target,tolerance,flags)=>
        simplifyRoofSurround(MeshoptSimplifier,indices,positions,stride,normals,target,tolerance,flags)}});
      continue;
    }
    if (fallback) {
      simplifyPrimitive(p,{simplifier:MeshoptSimplifier,ratio,error});
      continue;
    }
    // Flat external panels need far tighter error limits than lamp internals.
    // A uniform 3.5% target creased the hood and let neighboring roof/trim
    // surfaces intersect. Preserve the source's panel shape and smooth normals.
    const outerPanel = /^Paint|^window_glass|^chrome[1234]$|^Material__(275|306|308|3190?|368)$/.test(name);
    // A sparse diagonal grille cannot be decimated like a hidden interior:
    // the previous 3.5% path collapsed its narrow diamond ribs and joins.
    if(name!=='chrome')simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: outerPanel ? .25 : ratio, error: outerPanel ? .00012 : error });
  }
  if (fallback) await doc.transform(normals({overwrite:false}));
  const primitives = [];
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getMesh()) continue;
    for (const primitive of node.getMesh().listPrimitives()) {
      if (!primitive.getAttribute('POSITION').getCount()) continue;
      const materialName = primitive.getMaterial()?.getName();
      if (materialName === 'Material__283') continue; // beige interior behind opaque glass
      if (fallback && /^Material__(278|287)$/.test(materialName)) continue; // interior reflector tessellation
      const visual = appearance(primitive);
      if (fallback) {
        delete visual.textureIndex;
        if (materialName === 'Material__286') { visual.color = [.68, .75, .78]; visual.alpha = 1; visual.material = 4; }
        if (materialName === 'Material__290') visual.alpha = 1;
      }
      primitives.push({ name: node.getName(), ...visual, ...geometry(primitive, node.getWorldMatrix()) });
    }
  }
  return primitives;
}
function placeOnGround(primitives) {
  const floor = Math.min(...primitives.map(p => p.bounds.min[2]));
  for (const p of primitives) {
    const bytes = Buffer.from(p.vertices, 'base64');
    const vertices = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    for (let i = 2; i < vertices.length; i += 8) vertices[i] -= floor;
    p.vertices = b64(vertices); p.bounds.min[2] -= floor; p.bounds.max[2] -= floor;
  }
  return primitives;
}
const primitives = refineG70Exterior(placeOnGround(await convert(.035, .0045)));
const fallbackPrimitives = refineG70Exterior(placeOnGround(await convert(.003, .055, true)));
const triangles = primitives.reduce((n, p) => n + p.triangles, 0);
const fallbackTriangles = fallbackPrimitives.reduce((n, p) => n + p.triangles, 0);
console.log(JSON.stringify({ triangles, fallbackTriangles }));
const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
for (const p of primitives) for (let axis = 0; axis < 3; axis++) {
  bounds.min[axis] = Math.min(bounds.min[axis], p.bounds.min[axis]); bounds.max[axis] = Math.max(bounds.max[axis], p.bounds.max[axis]);
}
assert(triangles < 320000, `Main triangle budget: ${triangles}`);
assert(fallbackTriangles < 6000, `Fallback triangle budget: ${fallbackTriangles}`);
assert(bounds.max[0] - bounds.min[0] > 4.6 && bounds.max[0] - bounds.min[0] < 4.8);
assert(Math.abs(bounds.min[2]) < .005);
assert(primitives.find(p => p.materialName === 'Material__281').bounds.min[0] > 1.8, 'Headlamps not at front');
assert(primitives.find(p => p.materialName === 'Material__290').bounds.max[0] < -1.7, 'Taillamps not at rear');
const payload = { id: 'g70', source, bounds, triangles, textures, primitives, fallbackTriangles, fallbackPrimitives };
const runtime = '/* Genesis G70 by Lucas.Karlsmoen, CC BY 4.0; see g70-model-source.json.\n * Simplified and adapted for WebSim; not manufacturer geometry. */\n' +
  `ManufacturerModels.registerCompressed(${JSON.stringify(gzipSync(JSON.stringify(payload), { level: 9 }).toString('base64'))});\n`;
fs.writeFileSync(path.join(folder, 'g70-runtime.js'), runtime);
const summarize = ({ vertices, indices, ...p }) => p;
const summary = { ...payload, sourceBounds, runtimeBytes: Buffer.byteLength(runtime), textures: textures.map(t => ({ bytes: t.length })),
  simplification: { detailRatio: .035, detailError: .0045, externalPanelRatio: .25, externalPanelError: .00012,roofRatio:.30,roofNormalWeight:.65,roofError:.0008, rearPaintRatio:.36,rearPaintNormalWeight:.5,grilleMeshPreserved:true, refinedRearMaterials:['Material__275','Material__306','Material__308'], paintTriangles: primitives.filter(p => p.paint).reduce((n, p) => n + p.triangles, 0) },
  validation: { finiteVertices: true, validIndices: true, groundZero: true, headlampsPositiveX: true, taillampsNegativeX: true },
  primitives: primitives.map(summarize), fallbackPrimitives: fallbackPrimitives.map(summarize) };
fs.writeFileSync(path.join(folder, 'g70-runtime-summary.json'), JSON.stringify(summary, null, 2) + '\n');
const sourceMetadataPath = path.join(folder, 'g70-model-source.json');
const sourceMetadata = JSON.parse(fs.readFileSync(sourceMetadataPath, 'utf8'));
sourceMetadata.conversion = {
  ...sourceMetadata.conversion,
  mainTriangles: triangles,
  paintTriangles: summary.simplification.paintTriangles,
  fallbackTriangles,
  runtimeBytes: summary.runtimeBytes,
  validation: 'Source-position and normal regression tests, unchanged exterior buffers, both divider meshes and same-angle WebGL captures of the rear and both flanks.',
  grilleReference: 'https://www.genesis.com/kr/ko/support/pr-center/detail.html?seq=0000000180',
  sunroofReference: 'https://www.auto-brochures.com/makes/genesis/G70/Genesis_int%20G70_2019.pdf#page=23',
  rearWindowReference: { dimensionedProfile: "https://www.auto-brochures.com/makes/genesis/G70/Genesis_int%20G70_2019.pdf#page=26", genesisNYIAS2018Photo26: "https://content.presspage.com/uploads/2934/3b3e1271-1c81-4393-8660-438350510b43/180328-genesispremieresthe2019g70atthenewyorkinternationalautoshow-26.jpg" },
  runtimeSha256: createHash('sha256').update(runtime).digest('hex'),
  quality: 'Main mesh preserves the original 33,915-triangle grille lattice and separates the polished crest from the lower intakes. Exterior chrome, mirror/pillar pieces and rear exhaust/diffuser use ratio 0.25 / relative error 0.00012. Rear bumper Paint3 and trunk Paint5 use normal-aware simplification on both mesh levels, retaining the original plate recess and lid edge. The trunk recess crown is fitted to the original depth, with original vertices and perimeter folds retained. Both rear side window dividers follow their glazing. Original roof grooves define the closed front sunroof, narrow front glass and seal while the rear roof and side rails retain paint. Roof rails and glazing use normal-aware simplification, and surrounding upper-body panels are joined along shared original edges. The exterior B-pillar normals follow their original surfaces. Original lamp/wheel/glass geometry and textures are preserved. The Canvas fallback has lower grille fidelity.'
};
fs.writeFileSync(sourceMetadataPath, JSON.stringify(sourceMetadata, null, 2) + '\n');
console.log(JSON.stringify({ id: 'g70', triangles, fallbackTriangles, runtimeBytes: summary.runtimeBytes, bounds }));
