const test = require('node:test');
const assert = require('node:assert/strict');
const { create, WaveHistory } = require('./wave-maps.js');
const WaveField = require('./wave-engine.js');

function checkLayout({ walls, objects }) {
  const nx = 120, ny = 80;
  const points = objects.map(({x,y}) => y * nx + x);
  const visited = new Uint8Array(nx * ny);
  const queue = new Int32Array(nx * ny);
  let head = 0, tail = 1;
  queue[0] = points[0];
  visited[points[0]] = 1;
  while (head < tail) {
    const i = queue[head++];
    const x = i % nx;
    for (const j of [i - nx, i + nx, x > 0 ? i - 1 : -1, x < nx - 1 ? i + 1 : -1]) {
      if (j < 0 || j >= walls.length || walls[j] || visited[j]) continue;
      queue[tail++] = j;
      visited[j] = 1;
    }
  }
  for (const p of points) {
    assert.equal(visited[p], 1);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) assert.equal(walls[p + dy * nx + dx], 0);
    }
  }
  return visited;
}

test('all layouts leave clear, connected sources and target', () => {
  for (const key of ['center','wall','offset','double-slit','cove','free','arcade','reflectors','rings']) {
    checkLayout(create(key));
  }
});

test('room layouts are repeatable and connect the centers of all 24 rooms', () => {
  const first = create('rooms', 1);
  for (const seed of [2,3,4,5,11,42,2468,2026,9999]) {
    const layout = create('rooms', seed);
    assert.notDeepEqual(layout.walls, first.walls);
    const visited = checkLayout(layout);
    for (let y = 15; y <= 66; y += 17) {
      for (let x = 15; x <= 105; x += 18) assert.equal(visited[y * 120 + x], 1);
    }
    layout.walls.fill(0);
    assert.deepEqual(create('rooms', 1), first);
  }
});

test('map statistics preserve solver values and handle reset and opposite phases', () => {
  const map = new WaveHistory();
  const field = new WaveField();
  for (const [phase, enabledB, wavelength, sign] of [[0,true,24,1],[180,true,12,-1],[0,false,36,0]]) {
    const options = {phase, enabledB, wavelength};
    const reference = new WaveField().reset(options).step(1200);
    field.reset(options);
    map.reset(wavelength);
    const i = field.target.y * field.nx + field.target.x;
    assert.equal(map.rms(i), 0);
    assert.equal(map.interference(i), 0);
    for (let n = 0; n < 300; n++) map.step(field);
    assert.deepEqual(reference.sample(), field.sample());
    assert.deepEqual(reference.a, field.a);
    assert.deepEqual(reference.b, field.b);
    assert.ok(Math.abs(map.interference(i) - sign) < .015);
    assert.ok(Math.abs(map.rms(i) - field.sample().amplitude) < .0001);
  }
});

test('new maps yield measurable, finite signals at 24-cell wavelength', () => {
  for (const key of ['arcade','reflectors','rings','rooms']) {
    const {objects, walls} = create(key);
    const result = new WaveField().reset({
      sources:objects.slice(0,2), target:objects[2], walls, wavelength:24
    }).step(1400).sample();
    assert.ok(result.settled && Number.isFinite(result.ratio), key);
  }
});
