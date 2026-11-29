/* EV2 world coordinates are east, south, up. Keep the sun at infinity so
 * reflections, terrain relief, the sky disc and cast shadows agree during orbits. */
(function (root) {
  'use strict';
  const azimuth = Math.atan2(-.13, -.20), elevation = 7 * Math.PI / 180;
  const east = Math.cos(azimuth), south = Math.sin(azimuth), slope = Math.tan(elevation);
  const direction = Object.freeze([east * Math.cos(elevation), south * Math.cos(elevation), Math.sin(elevation)]);
  const ground = new Set(['context-ground', 'terrain-bank', 'grass', 'forest', 'rock']);
  const roofs = new Set(['pit-roof', 'pit-canopy', 'roofed-bridge-roof']);
  const facades = new Set(['pit-building', 'pit-garage', 'pit-window', 'pit-wall', 'retaining-wall']);
  const concrete = new Set(['concrete', 'concrete-safety-wall', 'photo-observed-concrete']);
  const hex = /^#[\da-f]{6}$/i;
  const byte = value => Math.max(0, Math.min(255, Math.round(value)));

  function normal(vertices) {
    if (!vertices || vertices.length < 3) return null;
    const a = vertices[0];
    let x = 0, y = 0, z = 0;
    for (let i = 1; i + 1 < vertices.length; i++) {
      const b = vertices[i], c = vertices[i + 1];
      const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
      const cx = c.x - a.x, cy = c.y - a.y, cz = c.z - a.z;
      x += by * cz - bz * cy;
      y += bz * cx - bx * cz;
      z += bx * cy - by * cx;
    }
    const length = Math.sqrt(x * x + y * y + z * z);
    return length > 1e-9 ? [x / length, y / length, z / length] : null;
  }

  function incidence(n) {
    return n[0] * direction[0] + n[1] * direction[1] + n[2] * direction[2];
  }

  function tint(fill, exposure, reflection = 0, transmission = 1, skyReflection = 0) {
    const rgb = parseInt(fill.slice(1), 16);
    const warm = Math.max(0, exposure), shade = Math.min(1, Math.max(0, -exposure));
    const r = transmission * ((rgb >> 16) * (1 + .19 * warm - .16 * shade) + 5 * warm) + reflection + .88 * skyReflection;
    const g = transmission * ((rgb >> 8 & 255) * (1 + .046 * warm - .083 * shade) + 2 * warm) + .70 * reflection + .94 * skyReflection;
    const b = transmission * (rgb & 255) * (1 - .083 * warm + .013 * shade) + .43 * reflection + skyReflection;
    return '#' + ((byte(r) << 16) + (byte(g) << 8) + byte(b)).toString(16).padStart(6, '0');
  }

  // Apply once to the generated scene, before either renderer batches faces.
  // Markings, safety lettering and the authored shadows keep their original contrast.
  function shadeFace(face) {
    const kind = face.kind;
    const land = ground.has(kind) || roofs.has(kind);
    const barrier = kind === 'safety-wall' && concrete.has(face.barrierMaterial) && !face.barrierPart;
    if ((!land && !facades.has(kind) && !barrier) || !hex.test(face.fill)) return face;
    const n = normal(face.vertices);
    if (!n) return face;
    // The long walls are ribbons extruded from clockwise footprints. Source
    // building footprints can have either winding; their generator supplies it.
    const ribbon = barrier || kind === 'pit-wall' || kind === 'retaining-wall';
    const sign = land || Math.abs(n[2]) > .98 ? Math.sign(n[2]) || 1 : ribbon ? -1 : face.wallNormalSign || 1;
    const exposure = sign * incidence(n) - direction[2];
    if (Math.abs(exposure) < .012) return face;
    const fill = tint(face.fill, exposure);
    if (fill === face.fill) return face;
    return face.stroke === face.fill ? {...face, fill, stroke: fill} : {...face, fill};
  }

  function shadeVehicle(fill, material, vertices, eye, finish) {
    if ((material !== 'paint' && material !== 'glass' && material !== 'gloss-black' && material !== 'polished-chrome') || !hex.test(fill)) return fill;
    const n = normal(vertices);
    if (!n) return fill;
    let facing = incidence(n), glint = 0, transmission = 1, skyReflection = 0;
    if (eye) {
      // The vector from the panel centre is independent of which corner
      // starts its ring. Its scale cancels in both dot products below.
      let x = 0, y = 0, z = 0;
      for (const p of vertices) { x += eye.x - p.x; y += eye.y - p.y; z += eye.z - p.z; }
      const length = Math.sqrt(x * x + y * y + z * z);
      if (length > 1e-6) {
        const ndv = (n[0] * x + n[1] * y + n[2] * z) / length;
        const vds = (direction[0] * x + direction[1] * y + direction[2] * z) / length;
        const alignment = Math.min(1, Math.max(0, 2 * ndv * facing - vds));
        glint = material === 'glass' ? 56 * alignment ** 14 : 26 * alignment ** 28;
        if (material === 'polished-chrome') {
          const reflectedZ = 2 * ndv * n[2] - z / length;
          const edge = Math.max(0, Math.min(1, (reflectedZ + .055) / .14));
          const fresnel = (1 - Math.min(1, Math.abs(ndv))) ** 4;
          transmission = .13;
          skyReflection = (16 + 205 * edge * edge * (3 - 2 * edge)) * (.69 + .23 * fresnel);
          glint = 185 * alignment ** 110;
        } else if (material === 'gloss-black') {
          const reflectedZ = 2 * ndv * n[2] - z / length;
          const edge = Math.max(0, Math.min(1, (reflectedZ + .08) / .20));
          const fresnel = (1 - Math.min(1, Math.abs(ndv))) ** 4;
          const band = Math.max(0, Math.min(1, (Math.abs(reflectedZ - .025) - .005) / .10));
          transmission = .34;
          skyReflection = (8 + 105 * edge * edge * (3 - 2 * edge)) *
            (.15 + .45 * fresnel + .20 * (1 - band * band * (3 - 2 * band)));
          glint = 88 * alignment ** 110;
        }
        if (material === 'paint' && finish && finish.finish !== 'matte' && finish.clearcoat > 0) {
          const reflection = finish.coatReflection ?? 1;
          const coat = finish.clearcoat * (reflection > 1 ? 1 + .25 * (reflection - 1) : .5);
          const reflectedZ = 2 * ndv * n[2] - z / length;
          const edge = Math.max(0, Math.min(1, (reflectedZ + .065) / .11));
          const sky = edge * edge * (3 - 2 * edge);
          const falloff = Math.max(0, Math.min(1, (reflectedZ - .045) / .275));
          const horizonBand = sky * (1 - falloff * falloff * (3 - 2 * falloff));
          const fresnel = (1 - Math.min(1, Math.abs(ndv))) ** 4;
          transmission = 1 - coat * (.30 - .20 * sky);
          skyReflection = coat * (5 + sky * (36 + 42 * fresnel) + 46 * horizonBand);
          glint += coat * 72 * alignment ** 74;
        }
        if (ndv < 0) facing = -facing;
      }
    }
    return tint(fill, facing - direction[2], glint, transmission, skyReflection);
  }

  const api = Object.freeze({azimuth, slope, east, south, direction, shadeFace, shadeVehicle});
  root.SunsetLighting = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
