'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const textures = require('./scenery-texture.js');

test('the asphalt tile is lazy, repeatable and independent of scenery generation order', () => {
  const tile = textures.getAsphalt();
  assert.strictEqual(textures.getAsphalt(), tile);
  assert.equal(tile.size & (tile.size - 1), 0);
  assert.ok(tile.pixels instanceof Uint8Array);
  assert.equal(tile.pixels.length, tile.size ** 2 * 4);
  const context = {window: {}};
  vm.runInNewContext(fs.readFileSync(require.resolve('./scenery-texture.js'), 'utf8'), context);
  const browser = context.window.SceneryTexture;
  assert.deepEqual(Buffer.from(browser.get().pixels), Buffer.from(textures.get().pixels));
  assert.deepEqual(Buffer.from(browser.getAsphalt().pixels), Buffer.from(tile.pixels));
  assert.notStrictEqual(tile, textures.get());
});

test('aggregate and film repeat without edge jumps and minify to a neutral tone', () => {
  const {size, pixels} = textures.getAsphalt(), statistics = [];
  for (const channel of [0, 1]) {
    let sum = 0, squareSum = 0, gradients = 0, seamX = 0, seamY = 0;
    const sample = (x, y) => pixels[4 * ((y % size) * size + x % size) + channel];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = sample(x, y), dx = Math.abs(v - sample(x + 1, y)), dy = Math.abs(v - sample(x, y + 1));
        sum += v; squareSum += v * v; gradients += dx + dy;
        if (x === size - 1) seamX += dx;
        if (y === size - 1) seamY += dy;
      }
    }
    const mean = sum / (size * size), variability = Math.sqrt(squareSum / (size * size) - mean * mean);
    const gradient = gradients / (2 * size * size);
    assert.ok(Math.abs(mean - 128) < 1, 'the last mip leaves base albedo and wetness neutral');
    assert.ok(variability > 10, 'nearby material variation must survive quantization');
    assert.ok(Math.max(seamX, seamY) / size < gradient * 1.5, 'wrapped edge differences stay within ordinary material contrast');
    statistics.push({gradient, variability});
  }
  assert.ok(statistics[0].gradient > 7 * statistics[1].gradient, 'pavement contains finer spatial detail than the film');
  assert.ok(statistics[1].variability > statistics[0].variability, 'film varies across broad damp and dry patches');
});
