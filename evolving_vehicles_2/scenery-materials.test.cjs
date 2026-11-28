'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {materialFor, mappingFor} = require('./scenery-materials.js');
const circuits = require('./circuits.js');
const Race = require('./race-engine.js');
const Pits = require('./pit-facilities.js');
const Environment = require('./track-environment.js');
const environmentData = require('./track-environment-data.js');
const Terrain = require('./circuit-terrain.js');
const Relief = require('./track-relief.js');

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);
const uv = (m, p) => [p.x*m.ux + p.y*m.uy + p.z*m.uz, p.x*m.vx + p.y*m.vy + p.z*m.vz];

test('each real venue has textured pit walls while windows, graphics and paint keep their existing finishes', () => {
  const covered = new Set();
  for (const circuit of circuits) {
    const data = require('./data/pits/' + circuit.id + '.json');
    const building = data.features.find(f => f.properties.kind === 'pit-building');
    if (!building) {
      const {faces} = Pits.build(Race.buildTrack(circuit), data);
      const lane = faces.find(f => f.kind === 'pit-lane');
      assert.ok(lane, circuit.id + ' mapped pit lane');
      assert.equal(materialFor(lane), materialFor({kind: 'road-asphalt'}));
      continue;
    }
    const {faces} = Pits.build(Race.buildTrack(circuit), {...data, features: [building]});
    const expected = new Map([['pit-building',1], ['pit-roof',4], ['pit-garage',4], ['pit-window',0], ['pit-facade-accent',0]]);
    for (const [kind, material] of expected) {
      const face = faces.find(f => f.kind === kind);
      if (!face) continue;
      covered.add(kind);
      assert.equal(materialFor(face), material, circuit.id + ' ' + kind);
      assert.equal(mappingFor(face)?.material ?? 0, material);
    }
    assert.ok(faces.some(f => f.kind === 'pit-building'), circuit.id);
  }
  for (const kind of ['pit-roof','pit-garage','pit-window']) assert.ok(covered.has(kind));
  for (const kind of ['pit-facade-accent','road-marking','painted-runoff','wall-advertisement','grandstand-seat-upper','timing-gantry','tree-shadow']) {
    assert.equal(materialFor({kind}), 0, kind);
  }
});

test('actual Pocheon barriers separate concrete from hazard stripes, plastic and tires', () => {
  const track = Race.buildTrack(circuits.find(c => c.id === 'pocheon'));
  const ids = ['pocheon-concrete-pit-curve','pocheon-pvc-pit-opposite','pocheon-t9-black-tyres'];
  const data = environmentData.pocheon;
  const mesh = Environment.build(track, track.id, {...data, features: data.features.filter(f => ids.includes(f.id))}, {backgroundVegetation: false});
  const cases = [[f => f.kind === 'safety-wall' && f.barrierMaterial === 'concrete-safety-wall' && !f.barrierPart, 3],
    [f => f.barrierPart === 'hazard-stripe', 0], [f => f.barrierPart === 'corrugation', 0], [f => f.barrierPart === 'tire-side', 0]];
  for (const [matches, material] of cases) {
    const face = mesh.faces.find(matches);
    assert.ok(face);
    assert.equal(materialFor(face), material, face.featureId);
  }
});

test('Taebaek hillside triangles and draped rock share continuous metre-scaled coordinates', () => {
  const track = Race.buildTrack(circuits.find(c => c.id === 'taebaek')), data = environmentData.taebaek;
  const relief = Relief.compile(data);
  const model = Terrain.build(track, [], {groundHeight: relief.sample});
  const face = model.faces.find(f => f.kind === 'context-ground' && Math.abs(f.vertices[0].z-f.vertices[1].z) > 1);
  assert.ok(face, 'test a sloped triangle from the real height field');
  const ground = mappingFor(face);
  assert.equal(ground.material, 2);
  const selected = data.features.filter(f => f.properties.kind === 'rock' || f.id === 'taebaek-rock-face-left-armco');
  const scenery = Environment.build(track, track.id, {...data, features: selected}, {backgroundVegetation: false});
  const rock = scenery.faces.find(f => f.kind === 'rock'), beam = scenery.faces.find(f => f.barrierPart === 'beam');
  assert.ok(rock && beam);
  const paintedRock = Terrain.paintSurface(model.faces, [rock]).find(f => f.kind === 'rock');
  assert.ok(paintedRock, 'the paint cut a rock polygon into the original hillside');
  assert.equal(mappingFor(paintedRock), ground);
  assert.equal(mappingFor({...face, kind: 'terrain-bank'}), ground);
  assert.equal(mappingFor(beam).material, 4);
  const [p] = face.vertices;
  const [u,v] = uv(ground,p), [movedU,movedV] = uv(ground,{...p,x:p.x+36});
  near(Math.hypot(movedU-u,movedV-v),1);
});

test('a steep bank and the adjacent flat share all three terrain coordinates at their common edge', () => {
  const a = {x:-70,y:15,z:102}, b = {x:-62,y:13,z:102};
  const flat = mappingFor({kind:'grass',vertices:[a,b,{x:-73,y:19,z:102}]});
  const raised = {...a,y:a.y-.15,z:a.z+36};
  const bank = mappingFor({kind:'terrain-bank',vertices:[b,a,raised]});
  const coords = (mapping,p) => [...uv(mapping,p),p.z*mapping.hz];
  for (const p of [a,b]) {
    const fromFlat = coords(flat,p), fromBank = coords(bank,p);
    for (let axis=0; axis<3; axis++) near(fromFlat[axis],fromBank[axis]);
  }
  const bottom = coords(bank,a), top = coords(bank,raised);
  near(top[2]-bottom[2],1);
  assert.ok(Math.hypot(top[0]-bottom[0],top[1]-bottom[1]) < .01);
});

test('facade panels retain their phase through re-triangulation, reversed winding and Canvas face copies', () => {
  const base = {x:-104.3,y:17.5,z:28}, right = {...base,x:base.x+3.6,y:base.y+4.8};
  const top = {...base,z:base.z+4}, opposite = {...right,z:top.z};
  const face = {kind:'pit-building',vertices:[base,right,opposite,top]};
  const mapping = mappingFor(face);
  assert.equal(mappingFor({...face}),mapping);
  const a = uv(mapping,base), b = uv(mapping,right), c = uv(mapping,top);
  near(b[0]-a[0],1); near(c[1]-a[1],1);
  near(b[1],a[1]); near(c[0],a[0]);
  for (const vertices of [[base,right,opposite],[top,opposite,base],[base,base,right,top]]) {
    const split = mappingFor({...face,vertices});
    for (const p of vertices) {
      const first = uv(mapping,p), second = uv(split,p);
      near(first[0],second[0]); near(first[1],second[1]);
    }
  }
});
