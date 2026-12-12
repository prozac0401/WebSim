/* Room layouts and display-only samples. Neither writes to the wave solver. */
((root) => {
  'use strict';
  const NX = 120, NY = 80, SIZE = NX * NY;

  // A connected floor plan. Join all rooms with a random spanning tree,
  // then add a few openings so sound can take more than one route.
  function rooms(walls, seed) {
    let state = seed;
    function random(limit) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return Math.floor(state / 4294967296 * limit);
    }
    const cols = 6, rows = 4, width = 18, height = 17;
    const seen = new Set([0]), stack = [0];
    for (let y = 6; y <= 74; y++) {
      for (let x = 6; x <= 114; x++) {
        if ((x - 6) % width <= 1 || (y - 6) % height <= 1) walls[y * NX + x] = 1;
      }
    }
    function openDoor(a, b) {
      const room = Math.max(a, b);
      const x = 6 + (room % cols) * width, y = 6 + Math.floor(room / cols) * height;
      const vertical = Math.abs(a - b) === 1;
      const start = 3 + random(4), end = start + 6 + random(3);
      for (let k = start; k < end; k++) {
        for (let d = 0; d < 2; d++) {
          walls[(y + (vertical ? k : d)) * NX + x + (vertical ? d : k)] = 0;
        }
      }
    }
    while (stack.length) {
      const a = stack[stack.length - 1];
      const neighbors = [];
      if (a % cols > 0) neighbors.push(a - 1);
      if (a % cols < cols - 1) neighbors.push(a + 1);
      if (a >= cols) neighbors.push(a - cols);
      if (a < cols * (rows - 1)) neighbors.push(a + cols);
      const choices = neighbors.filter(b => !seen.has(b));
      if (!choices.length) { stack.pop(); continue; }
      const b = choices[random(choices.length)];
      openDoor(a, b);
      seen.add(b);
      stack.push(b);
    }
    for (let i = 0; i < 7; i++) {
      const a = random((rows - 1) * cols);
      openDoor(a, a % cols === cols - 1 || random(2) ? a + cols : a + 1);
    }
  }

  function create(name, seed = 1) {
    const walls = new Uint8Array(SIZE);
    let objects = [{x: 25, y: 25}, {x: 25, y: 55}, {x: 91, y: 40}];
    const draw = isWall => {
      for (let y = 5; y <= 74; y++) {
        for (let x = 5; x <= 114; x++) {
          if (isWall(x, y)) walls[y * NX + x] = 1;
        }
      }
    };
    switch (name) {
      case 'wall':
        draw((x, y) => x >= 57 && x < 60 && y >= 7 && y < 74 && (y < 34 || y > 46));
        break;
      case 'offset':
        objects = [{x: 23, y: 18}, {x: 24, y: 59}, {x: 94, y: 24}];
        break;
      case 'double-slit':
        draw((x, y) => x >= 57 && x <= 59 && !(y >= 20 && y <= 28) && !(y >= 52 && y <= 60));
        break;
      case 'cove':
        objects[2] = {x: 68, y: 40};
        draw((x, y) => {
          const r = Math.hypot(x - 68, y - 40);
          return r >= 22 && r <= 24 && !(x < 52 && y >= 31 && y <= 49);
        });
        break;
      case 'arcade':
        objects[2] = {x: 101, y: 40};
        draw((x, y) => {
          const col = Math.round((x - 39) / 12);
          if (col < 0 || col > 4) return false;
          const row = Math.round((y - 12 - 7 * (col % 2)) / 14);
          return row >= 0 && row <= 4 - col % 2 &&
            Math.hypot(x - 39 - col * 12, y - 12 - row * 14 - 7 * (col % 2)) <= 3.5;
        });
        break;
      case 'reflectors':
        objects = [{x: 26, y: 25}, {x: 26, y: 55}, {x: 92, y: 40}];
        draw((x, y) => {
          const offset = Math.abs(y - 40);
          const curve = Math.min(x - 10, 108 - x) - offset ** 2 / 64;
          return offset < 33 && Math.abs(curve) <= 1.3 ||
            x >= 58 && x <= 60 && offset < 12;
        });
        break;
      case 'rings':
        objects = [{x: 16, y: 21}, {x: 16, y: 59}, {x: 72, y: 40}];
        draw((x, y) => {
          const dx = x - 72, dy = y - 40, r = Math.hypot(dx, dy);
          return Math.abs(r - 32) <= 1 && Math.abs(Math.abs(dy) - 17) > 4 ||
            Math.abs(r - 22) <= 1 && Math.abs(dx) > 5 ||
            Math.abs(r - 12) <= 1 && Math.abs(dy) > 4;
        });
        break;
      case 'rooms':
        objects = [{x: 15, y: 15}, {x: 15, y: 66}, {x: 105, y: 32}];
        rooms(walls, seed);
        break;
    }
    return {objects, walls};
  }

  // The shortest selectable period is 24 ticks. Sampling every four ticks
  // gives 6–18 samples/period and a bounded two-period sliding window.
  class WaveHistory {
    constructor() {
      this.sum = new Float64Array(SIZE);
      this.separate = new Float64Array(SIZE);
      this.frames = [];
    }
    reset(wavelength) {
      this.sum.fill(0);
      this.separate.fill(0);
      this.count = this.cursor = 0;
      this.limit = wavelength;
    }
    step(field) {
      field.step(4);
      const frame = this.frames[this.cursor] ||= new Float32Array(2 * SIZE);
      const full = this.count === this.limit;
      for (let i = 0; i < SIZE; i++) {
        const a = field.a[i], b = field.b[i];
        if (full) {
          this.sum[i] -= frame[i];
          this.separate[i] -= frame[i + SIZE];
        }
        this.sum[i] += (frame[i] = (a + b) ** 2);
        this.separate[i] += (frame[i + SIZE] = a * a + b * b);
      }
      this.cursor = (this.cursor + 1) % this.limit;
      if (!full) this.count++;
    }
    rms(i) {
      return this.count ? Math.sqrt(Math.max(0, this.sum[i]) / this.count) : 0;
    }
    interference(i) {
      // Cross term divided by both sources' individual mean squares.
      // Fade unresolved regions instead of amplifying trace numerical noise.
      const power = this.separate[i];
      return (this.sum[i] - power) / Math.max(power, this.count * 1e-6, 1e-10);
    }
  }
  const maps = {create, WaveHistory};
  if (typeof module !== 'undefined' && module.exports) module.exports = maps;
  else root.WaveMaps = maps;
})(typeof window !== 'undefined' ? window : globalThis);
