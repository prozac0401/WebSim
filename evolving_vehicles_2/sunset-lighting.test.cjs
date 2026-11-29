'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lighting = require('./sunset-lighting.js');
const pits = require('./pit-facilities.js');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), zlib = require('node:zlib');
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const fill = '#808080';

test('the world sun is unit length at seven degrees in the WNW', () => {
  const [x, y, z] = lighting.direction;
  assert.ok(x < y && y < 0);
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-12);
  assert.ok(Math.abs(Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI - 7) < 1e-12);
  assert.ok(Math.abs(z / Math.hypot(x, y) - lighting.slope) < 1e-12);
});

test('terrain relief warms the sun-facing slope and retains coplanar colors at clipped seams', () => {
  const make = grade => [[0, 0], [8, 0], [0, 8]].map(([x, y]) =>
    ({x, y, z: -grade * (lighting.east * x + lighting.south * y)}));
  const face = {vertices: make(.5), fill, stroke: fill, kind: 'terrain-bank'};
  const lit = lighting.shadeFace(face);
  const shade = lighting.shadeFace({...face, vertices: make(-.5)});
  assert.ok(rgb(lit.fill)[0] > 128 && rgb(lit.fill)[2] < 128);
  assert.ok(rgb(shade.fill)[0] < 128 && rgb(shade.fill)[2] >= 128);
  assert.equal(lit.stroke, lit.fill);
  assert.equal(lit.vertices, face.vertices);
  assert.equal(face.fill, fill);
  assert.equal(lit.fill, lighting.shadeFace({...face, vertices: [...face.vertices].reverse()}).fill);
  const mid = {x: 4, y: 0, z: face.vertices[1].z * .5};
  assert.equal(lit.fill, lighting.shadeFace({...face, vertices: [mid, mid, ...face.vertices.slice(1)]}).fill);
  const flat = {...face, vertices: make(0)};
  assert.equal(lighting.shadeFace(flat), flat);
  for (const kind of ['road-asphalt', 'pit-marking', 'tree-shadow', 'wall-advertisement']) {
    const excluded = {...face, kind};
    assert.equal(lighting.shadeFace(excluded), excluded);
  }
  const stripe = {...face, kind: 'safety-wall', barrierMaterial: 'concrete', barrierPart: 'hazard-stripe'};
  assert.equal(lighting.shadeFace(stripe), stripe);
});

test('real pit-building walls face outward with either footprint winding', () => {
  const corners = [[0, 0], [16, 0], [16, 8], [0, 8]];
  const track = {points: [{x: -8, y: -2, z: 0}, {x: 32, y: -2, z: 0}]};
  for (const ring of [corners, [...corners].reverse()]) {
    const facility = pits.build(track, {coordinateSystem: 'local-metres', sources: [{id: 'test'}], features: [{
      id: 'garage', geometry: {type: 'Polygon', coordinates: [[...ring, ring[0]]]},
      properties: {kind: 'pit-building', sourceId: 'test', evidence: 'fixture', wallColor: fill, sideColor: fill}
    }]});
    for (const [x, towardSun] of [[0, true], [16, false]]) {
      const face = facility.faces.find(f => f.kind === 'pit-building' && f.vertices.every(p => p.x === x));
      assert.ok(face);
      const [red, , blue] = rgb(lighting.shadeFace(face).fill);
      assert.ok(towardSun ? red > blue : red < blue);
    }
  }
});

test('Canvas glass glints at the reflected world sun and leaves light materials unchanged', () => {
  const vertices = [{x: 0, y: 0, z: 0}, {x: 0, y: -1, z: 0}, {x: 0, y: -1, z: 1}];
  const [x, y, z] = lighting.direction;
  const reflectedEye = {x: x * 10, y: -y * 10, z: -z * 10};
  const offAxisEye = {x: -1, y: -12, z: 6};
  const reflected = lighting.shadeVehicle(fill, 'glass', vertices, reflectedEye);
  const away = lighting.shadeVehicle(fill, 'glass', vertices, offAxisEye);
  assert.ok(rgb(reflected)[0] > rgb(away)[0] + 35);
  assert.equal(lighting.shadeVehicle(fill, 'light', vertices, reflectedEye), fill);
  assert.equal(lighting.shadeVehicle(fill, 'paint', [vertices[0]], reflectedEye), fill);
});

test('the reflected horizon moves across glossy body paint and preserves factory matte and trim in Canvas', () => {
  const paints = require('./vehicle-paints.js').get('supra');
  const glossy = paints.find(p => p.code === 'D04'), matte = paints.find(p => p.code === 'D08');
  const panel = [{x: 0, y: -1, z: 0}, {x: 0, y: 1, z: 0}, {x: 0, y: 0, z: 3}];
  const sky = {x: 10, y: 0, z: 0}, ground = {x: 10, y: 0, z: 5};
  const shaded = (eye, finish, material = 'paint') => lighting.shadeVehicle(glossy.hex, material, panel, eye, finish);
  const bright = rgb(shaded(sky, glossy)), dark = rgb(shaded(ground, glossy));
  // RGB measured with the same black panel before the gloss change and at full polish.
  const original = [23, 26, 32], polishedSky = [93, 101, 111], polishedGround = [20, 23, 28];
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(bright[i] - (original[i] + polishedSky[i]) / 2) <= 1);
    assert.ok(Math.abs(dark[i] - (original[i] + polishedGround[i]) / 2) <= 1);
  }
  for (const eye of [sky, ground]) {
    assert.equal(shaded(eye, matte), shaded(eye, undefined));
    for (const material of ['glass', 'trim', 'rubber', 'light']) {
      assert.equal(shaded(eye, glossy, material), shaded(eye, undefined, material));
    }
  }
});

test('the GR86 Canvas mesh lights its cabin windows while preserving headlamp and tail lens faces', () => {
  const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
  let model;
  vm.runInNewContext(read('assets/models/gr86-runtime.js'), {ManufacturerModels: {
    registerCompressed: data => { model = JSON.parse(zlib.gunzipSync(Buffer.from(data, 'base64'))); }
  }});
  const glazing = model.fallbackPrimitives.filter(p => p.material === 1);
  assert.equal(glazing.length, 2);
  const mixed = glazing.find(p => p.materialName === 'Wind1Mtl');
  const covers = [{photoProjected: true}, {photoPaint: true}, {drlCover: true}, {brakeLight: {role: 'stop'}}];
  const triangle = Buffer.from(mixed.indices, 'base64').subarray(0, mixed.indexType * 3).toString('base64');
  model.fallbackPrimitives = [...glazing, ...covers.map(flags => ({
    ...mixed, name: 'window', ...flags, indices: triangle
  }))];
  model.primitives = [];
  const context = {atob, Uint8Array, Uint16Array, Uint32Array, Float32Array};
  vm.runInNewContext(read('manufacturer-models.js'), context);
  context.ManufacturerModels.register(model);
  const faces = context.ManufacturerModels.create('gr86', {}, fill).faces;
  let index = 0, windows = 0, headlamps = 0, tail = 0;
  for (const primitive of glazing) {
    // Registration decodes the primitive arrays into the registry's owned data.
    const p = model.fallbackPrimitives.find(item => item.name === primitive.name);
    for (let i = 0; i < p.indices.length; i += 3) {
      const xs = [0, 1, 2].map(j => p.vertices[8 * p.indices[i + j]]);
      if (p.materialName !== 'Wind1Mtl') { tail++; assert.equal(faces[index++].material, 'trim'); }
      else if (Math.max(...xs) < 1) { windows++; assert.equal(faces[index++].material, 'glass'); }
      else { headlamps++; assert.ok(Math.min(...xs) > 1.5); assert.equal(faces[index++].material, 'trim'); }
    }
  }
  assert.ok(windows > 200 && headlamps > 100 && tail > 100);
  assert.ok(faces.slice(index).every(face => face.material === 'trim'));
  assert.equal(faces.length - index, covers.length);
});

test('all four M2 paints retain the previous full clearcoat in sky and ground reflections', () => {
  const paints = require('./vehicle-paints.js').get('bmw_m2');
  const references = {C16:['#64c0f4','#115274'], '300':['#ffffff','#85919d'],
    '475':['#6b7584','#171b22'], B39:['#9dadbe','#3b444c']};
  const panel = [{x:0,y:-1,z:0},{x:0,y:1,z:0},{x:0,y:0,z:3}];
  for (const paint of paints) {
    const colors = [{x:10,y:0,z:0},{x:10,y:0,z:5}].map(eye =>
      lighting.shadeVehicle(paint.hex,'paint',panel,eye,paint));
    assert.deepEqual(colors, references[paint.code]);
  }
});

test('black pillar lacquer follows the viewer independently of the body finish', () => {
  const panel = [{x:0,y:-1,z:0},{x:0,y:1,z:0},{x:0,y:0,z:3}];
  const finishes = require('./vehicle-paints.js').get('g80');
  const glossy = finishes.find(p => p.finish === 'metallic'), matte = finishes.find(p => p.finish === 'matte');
  const colors = finish => [{x:10,y:0,z:0},{x:10,y:0,z:5}].map(eye =>
    lighting.shadeVehicle('#151516','gloss-black',panel,eye,finish));
  const [sky, ground] = colors(glossy);
  assert.deepEqual(colors(matte), [sky,ground]);
  assert.ok(rgb(sky)[2] > rgb(ground)[2] + 15);
});

test('the crest chrome reflects the sky across its bevels while the grille backing stays dark', () => {
  const panel = [{x:0,y:-1,z:0},{x:0,y:1,z:0},{x:0,y:0,z:3}];
  const eyes = [{x:10,y:0,z:0},{x:10,y:0,z:5}];
  const [sky, road] = eyes.map(eye => rgb(lighting.shadeVehicle('#d6dbe0','polished-chrome',panel,eye)));
  assert(sky.every((v,i)=>v>road[i]+110));
  for(const eye of eyes)assert.equal(lighting.shadeVehicle('#050607','trim',panel,eye),'#050607');
});
