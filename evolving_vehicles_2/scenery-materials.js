/* World-space detail tiles. The vertex colours continue to supply the venue's
 * observed paint, glazing, grass and rock colours. Dimensions are in metres. */
(function (root) {
  'use strict';
  const FACADE = 1, GROUND = 2, CONCRETE = 3, METAL = 4, ASPHALT = 5;
  const asphaltTileMeters = 4, roadScale = 1 / asphaltTileMeters;
  const pavement = Object.freeze({material: ASPHALT, ux: roadScale, uy: 0, uz: 0,
    vx: 0, vy: roadScale, vz: 0, hz: roadScale});
  const tileWidth = [0, 6, 36, 6, 2.5];
  const tileHeight = [0, 4, 36, 3, 1];
  const groundSize = tileWidth[GROUND];
  const ground = Object.freeze({material: GROUND, ux: .8 / groundSize, uy: .6 / groundSize, uz: 0,
    vx: -.6 / groundSize, vy: .8 / groundSize, vz: 0, hz: 1 / groundSize});
  const tops = tileWidth.map((w, material) => material && Object.freeze({
    material, ux: 1 / w, uy: 0, uz: 0, vx: 0, vy: 1 / tileHeight[material], vz: 0
  }));
  // The Canvas submission can copy a face to add stroke state. Its immutable
  // world vertex array survives that copy and across successive frames.
  const faceMappings = tileWidth.map(() => new WeakMap());
  const foldedBeams = new WeakMap();
  const concreteBarriers = new Set(['concrete', 'concrete-safety-wall', 'photo-observed-concrete']);

  function materialFor(face) {
    switch (face?.kind) {
      case 'road-asphalt':
      case 'road-artwork':
      case 'road-asphalt-edge':
      case 'asphalt':
      case 'pit-lane':
      case 'pit-apron':
        return ASPHALT;
      case 'pit-building':
        return FACADE;
      case 'context-ground':
      case 'terrain-bank':
      case 'grass':
      case 'forest':
      case 'rock':
        return GROUND;
      case 'pit-wall':
      case 'retaining-wall':
      case 'grandstand-slab':
      case 'road-concrete':
      case 'grandstand-concourse':
      case 'grandstand-riser':
      case 'roofed-bridge-pier':
        return CONCRETE;
      case 'safety-wall':
        if (face.barrierPart === 'hazard-stripe') return 0;
        return concreteBarriers.has(face.barrierMaterial) ? CONCRETE : 0;
      case 'guardrail':
      case 'pit-garage':
      case 'pit-canopy':
      case 'pit-roof':
        return METAL;
      default:
        return 0;
    }
  }

  function mappingFor(face) {
    const material = materialFor(face);
    if (!material || !face.vertices || face.vertices.length < 3) return null;
    if (material === ASPHALT) return pavement;
    // Slopes and flats share rotated XY coordinates and the same vertical
    // scale. Oblique samples can follow exposed rock without changing phase
    // at a slope break or at the edge of a grass polygon.
    if (material === GROUND) return ground;
    if (face.kind === 'pit-roof' || face.kind === 'pit-canopy') return tops[material];
    const points = face.vertices, beam = face.barrierPart === 'beam';
    const cache = beam ? foldedBeams : faceMappings[material];
    const cached = cache.get(points);
    if (cached) return cached;

    // Sum the triangle normals in the original polygon. Some clipped panels
    // have a collapsed corner, so the first three vertices alone are unreliable.
    const a = points[0];
    let nx = 0, ny = 0, nz = 0;
    for (let i = 1; i + 1 < points.length; i++) {
      const b = points[i], c = points[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const ex = c.x - a.x, ey = c.y - a.y, ez = c.z - a.z;
      nx += dy * ez - dz * ey;
      ny += dz * ex - dx * ez;
      nz += dx * ey - dy * ex;
    }
    const horizontal = Math.hypot(nx, ny);
    let mapping = tops[material];
    // The ribs on a W-beam belong to the same vertical sheet, even where a
    // fold is nearly level. Caps and slab tops can use a plan projection.
    if (horizontal > 0 && (horizontal > Math.abs(nz) || beam)) {
      const tx = ny / horizontal, ty = -nx / horizontal;
      const sign = (Math.abs(tx) < 1e-8 ? ty : tx) < 0 ? -1 : 1;
      mapping = {material, ux: sign * tx / tileWidth[material], uy: sign * ty / tileWidth[material],
        uz: 0, vx: 0, vy: 0, vz: 1 / tileHeight[material]};
    }
    cache.set(points, mapping);
    return mapping;
  }

  const api = {materialFor, mappingFor, asphaltTileMeters};
  root.SceneryMaterials = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
