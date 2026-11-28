'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Renderer = require('./circuit-renderer.js');

const origin = {x: 0, y: 0, z: 0};
const mesh = {length: 4.6, width: 1.9, height: 1.5};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);

function setup() {
  const ctx = {
    createLinearGradient: () => ({addColorStop() {}}),
    createRadialGradient: () => ({addColorStop() {}}),
    setTransform() {}, fillRect() {}, beginPath() {}, rect() {}, clip() {}, arc() {},
    fill() {}, save() {}, restore() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, drawImage() {}
  };
  const canvas = {ownerDocument: {createElement: () => ({getContext: () => ctx})}};
  return Object.assign(Object.create(Renderer.prototype), {
    ctx, canvas, width: 800, height: 460, mode: 'follow', dpr: 1,
    race: {cars: [{id: 0}], sample: () => ({...origin, elevation: 0}),
      track: {bounds: {width: 200, height: 200}}},
    contextGround: [], roadFaces: [], supports: [], panOffset: {z: 0},
    _line() {}, _startLine() {}, _drawVehicles() {}, _labels() {}, _compass() {}, _caption() {},
    _displayPose: p => p, _mesh: () => mesh
  });
}

function view(r, yaw = -Math.PI / 2, pitch = 0, target = origin, distance = 12) {
  return r._createCamera(target, distance, yaw, pitch, 320, r.width / 2, r.height / 2);
}

test('the sunset stays above the horizon and the flare requires a sun-facing follow camera', () => {
  const r = setup(), west = view(r);
  const sun = r._background(west);
  assert.ok(sun && sun.strength > 0);
  assert.ok(sun.y > 0 && sun.y < west.cy, 'the sun should be above a level horizon');

  const moved = r._background(view(r, west.yaw, west.pitch, {x: 4000, y: -90, z: 200}, 380));
  close(moved.x, sun.x);
  close(moved.y, sun.y);
  r.mode = 'follow-classic';
  assert.ok(r._background(west)?.strength > 0, 'the classic follow camera also sees the sun');
  assert.equal(r._background(view(r, west.yaw + Math.PI)), null, 'looking away');
  assert.equal(r._background(view(r, west.yaw, 1.2)), null, 'only ground in view');
  r.mode = 'overview';
  assert.equal(r._background(west), null, 'the map stays free of lens reflections');
});

test('a scene face crossing the visible sun blocks the lens reflection', () => {
  const r = setup(), camera = view(r);
  r._camera = () => camera;
  let reflections = 0;
  r._lensFlare = function (sun) {
    Renderer.prototype._lensFlare.call(this, sun);
    reflections++;
  };
  r.render();
  assert.equal(reflections, 1, 'open sky');

  // The camera looks west. This tall wall faces it from the west of the origin.
  const wall = {center: {x: -32, y: 0}, fill: '#606060', vertices: [
    {x: -32, y: -80, z: 0}, {x: -32, y: 80, z: 0},
    {x: -32, y: 80, z: 50}, {x: -32, y: -80, z: 50}
  ]};
  r.contextGround = [wall];
  r.render();
  assert.equal(reflections, 1, 'terrain eclipses the sun');
  r.contextGround = [];
  r.pits = {faces: [wall]};
  r.render();
  assert.equal(reflections, 1, 'a building eclipses the sun');
  r.pits = null;
  r.render();
  assert.equal(reflections, 2, 'the reflection returns as soon as the view clears');
});

test('cast shadows point away from the rendered sun across vehicle headings and detail levels', () => {
  const r = setup(), camera = view(r), sun = r._background(camera);
  // On a level camera this screen offset gives the horizontal ray toward the sun.
  const right = (sun.x - camera.cx) / camera.f;
  const sunX = camera.sinYaw + right * camera.cosYaw;
  const sunY = -camera.cosYaw + right * camera.sinYaw;
  r._queue = (face, camera, queue) => queue.push(face);
  for (const angle of [0, Math.PI / 2, Math.PI]) {
    const p = {x: 14, y: 21, z: 80, elevation: 80, grade: .15, angle};
    for (const distant of [false, true]) {
      const faces = [];
      r._queueVehicleShadow(mesh, p, camera, faces, distant);
      const offsets = faces.map(({vertices}) => {
        const dx = vertices.map(v => v.x - p.x), dy = vertices.map(v => v.y - p.y);
        const ground = vertices.map((v, i) =>
          v.z - p.grade * (dx[i] * Math.cos(angle) + dy[i] * Math.sin(angle)));
        for (const z of ground) close(z, ground[0]);
        const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
        return {x: mean(dx), y: mean(dy)};
      });
      const cast = offsets.find(v => Math.hypot(v.x, v.y) > .01);
      assert.ok(cast, 'a cast shadow extends away from the car');
      assert.ok(cast.x * sunX + cast.y * sunY < 0);
      close(cast.x * sunY - cast.y * sunX, 0);
      if (!distant) assert.ok(offsets.some(v => Math.hypot(v.x, v.y) < 1e-7), 'contact stays beneath the car');
    }
  }
});
