const test = require('node:test');
const assert = require('node:assert/strict');
const build = require('./ink-patterns.js');
const flow = require('./ink-flow-engine.js');
const kinds = ['braid', 'lace', 'waves'];

test('analytic starts are deterministic and respond to both design parameters', () => {
  for (const domain of Object.values(flow.modes)) {
    for (const kind of kinds) {
      const original = build(kind, domain, 8, 60);
      assert.deepEqual(build(kind, domain, '8', '60'), original);
      assert.notDeepEqual(build(kind, domain, 9, 60), original);
      assert.notDeepEqual(build(kind, domain, 8, 65), original);
    }
    for (const old of ['heart', 'drops', 'stripes', 'rosette', 'galaxy', 'sunburst', 'blank']) {
      assert.equal(build(old, domain, 8, 60), null);
    }
  }
});

test('strands start inside the tank without gaps or links across colors', () => {
  for (const [mode, domain] of Object.entries(flow.modes)) {
    for (const kind of kinds) for (const repeat of [3, 8, 16]) for (const bend of [0, 60, 100]) {
      const ink = build(kind, domain, repeat, bend);
      const counts = [0, 0, 0, 0];
      for (const [i, p] of ink.entries()) {
        assert.ok(flow.contains(mode, p.x, p.y, .012));
        assert.equal(p.link, counts[p.c]++ !== 0);
        if (p.link) {
          assert.equal(p.c, ink[i-1].c);
          assert.ok(Math.hypot(p.x-ink[i-1].x, p.y-ink[i-1].y) < .06);
        }
      }
      assert.deepEqual(counts, [1280, 1280, 1280, 1280]);
    }
  }
});

test('three cycles stretch each design, then recover its initial samples without diffusion', () => {
  for (const [mode, domain] of Object.entries(flow.modes)) {
    for (const kind of kinds) {
      const ink = build(kind, domain, 11, 65);
      const rms = () => Math.sqrt(ink.reduce((s, p) => s + flow.displacementSquared(mode, p), 0) / ink.length);
      for (const p of ink) flow.advect(mode, p, 0, 3);
      assert.ok(rms() > .1);
      for (const p of ink) flow.advect(mode, p, 3, 0);
      assert.ok(rms() / domain.halfWidth * 100 < 1e-6, `${mode}/${kind}`);
    }
  }
});
