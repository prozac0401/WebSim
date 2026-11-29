'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Renderer = require('./circuit-renderer.js');

function scene(mode = 'follow-classic') {
  const events = [], buffers = [];
  const size = {width: 800, height: 460};
  function context(name) {
    return {
      setTransform() {}, save() {}, restore() {},
      drawImage(source, ...rect) { events.push({name, source, rect, alpha: this.globalAlpha}); }
    };
  }
  const main = context('blend');
  const canvas = {
    style: {}, addEventListener() {}, getBoundingClientRect: () => size, getContext: () => main,
    ownerDocument: {createElement() {
      const copy = context('copy');
      const layer = {getContext: () => copy};
      buffers.push(layer);
      return layer;
    }}
  };
  const renderer = new Renderer(canvas);
  renderer.setView(mode);
  const car = {id: 0, speed: 45}; // m/s
  const pose = {x: 0, y: 0, z: 0, elevation: 0, grade: 0, angle: 0};
  renderer.race = {cars: [car], track: {bounds: {width: 100, height: 100}}, sample: () => pose};
  renderer._camera = () => renderer._createCamera(pose, 10, Math.PI / 2 + renderer.followYaw,
    renderer.pitch, 400, renderer.width / 2, renderer.height * .64);
  renderer._mesh = () => ({width: 2, length: 4});
  renderer._background = () => ({strength: 1});
  renderer._drawVisibleFlare = () => events.push({name:'flare'});
  renderer._startLine = () => {};
  renderer.roadFaces = [];
  for (const [method, name] of Object.entries({
    _paintWorld: 'scene', _drawVehicle: 'cars', _label: 'labels', _compass: 'compass', _caption: 'caption', _inset: 'inset'
  })) renderer[method] = () => events.push({name});
  return {renderer, canvas, size, car, events, buffers};
}

for (const mode of ['follow-classic', 'follow']) test(mode + ' blends the road once before flare, car and labels', () => {
  const {renderer, canvas, size, events, buffers} = scene(mode);
  assert.equal(renderer.render({motionBlur: true}), true);
  const copy = events.filter(event => event.name === 'copy');
  const blend = events.filter(event => event.name === 'blend');
  assert.equal(copy.length, 1);
  assert.equal(blend.length, 1);
  assert.equal(copy[0].source, canvas);
  assert.equal(blend[0].source, buffers[0]);
  assert.ok(blend[0].alpha > 0 && blend[0].alpha < .5, 'original road detail remains visible');
  assert.ok(copy[0].rect[1] > 0, 'skip the top of the scene');
  assert.ok(buffers[0].width < canvas.width && buffers[0].height < canvas.height);
  const names = events.map(e => e.name);
  assert.ok(names.lastIndexOf('scene') < names.indexOf('copy'));
  assert.ok(names.indexOf('copy') < names.indexOf('blend'));
  assert.ok(names.indexOf('blend') < names.indexOf('flare'));
  assert.ok(names.indexOf('flare') < names.indexOf('cars'));
  assert.ok(names.indexOf('cars') < names.indexOf('labels'));

  renderer.render({motionBlur: true});
  size.width = 350;
  size.height = 280;
  renderer.resize();
  renderer.render({motionBlur: true});
  assert.equal(events.filter(e => e.name === 'blend').length, 3);
  assert.equal(buffers.length, 1, 'reuse the same canvas across frames and resizes');
  assert.ok(buffers[0].width <= canvas.width && buffers[0].height <= canvas.height);
});

test('inactive, slow, sideways, stationary-camera and reduced-motion views skip all copies', () => {
  const {renderer, buffers, car, events} = scene();
  const frame = {motionBlur: true};
  assert.equal(renderer.render(), false);
  assert.equal(renderer.render({motionBlur: false}), false);
  car.speed = 60 / 3.6;
  renderer.render(frame);
  car.speed = 45;
  renderer.followYaw = Math.PI / 2;
  renderer.render(frame);
  renderer.setView('overview');
  renderer.render(frame);
  renderer.setView('follow');
  car.finished = true;
  renderer.render(frame);
  car.finished = false;
  car.dnf = true;
  renderer.render(frame);
  car.dnf = false;
  renderer.motionPreference = {matches: true};
  renderer.render(frame);
  assert.equal(buffers.length, 0, 'bypassed frames never allocate the scratch canvas');
  assert.ok(events.every(event => event.name !== 'copy' && event.name !== 'blend'));
});
