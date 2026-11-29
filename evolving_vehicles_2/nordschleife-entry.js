/* Nürburgring tourist access and Bridge-to-Gantry. Source coordinates are WGS84;
 * the geometry and source notes are recorded in data/environment/NORDSCHLEIFE-ENTRY.md.
 * © OpenStreetMap contributors, ODbL 1.0. DGM1 © GeoBasis-DE / LVermGeoRP 2026,
 * dl-de/by-2-0 (Daten bearbeitet). */
(function (root) {
  'use strict';
  const cache = new WeakMap();
  const width = 3.4;
  // Western approach along the one-way return lane, through the centre toll lane, onto the circuit.
  // Coordinates are [longitude, latitude, elevation AMSL]. Endpoints are shared OSM circuit nodes.
  const access = [
    [6.9679841,50.3467539,563.154], [6.9676811,50.3466841,564.358], [6.9673476,50.3466162,565.713],
    [6.9664234,50.3462461,569.670], [6.9663310,50.3462091,570.064], [6.9661841,50.3461920,570.658],
    [6.9657153,50.3459997,572.381], [6.9653522,50.3458592,573.621], [6.9652615,50.3457470,573.962],
    [6.9651126,50.3456546,574.464], [6.9646876,50.3454266,576.085]
  ];
  // Centimetres added to the surveyed roadbed to meet the shipped, coarser
  // terrain mesh. Uniform stations over the return lane; both circuit joins are fixed.
  const deckAdjustmentCm = [
    0,10,14,18,23,27,32,36,40,45,49,54,58,62,67,71,76,71,67,67,71,71,67,68,
    68,64,60,55,51,46,42,38,33,29,24,20,16,11,7,8,9,10,11,13,13,9,10,10,
    10,10,11,11,10,11,10,11,10,8,6,3,6,7,7,6,5,5,4,4,2,1,1,0
  ];
  const gateIndex = 6;
  const names = ['left', 'middle', 'right'];
  const gateMarks = [[6.9657432,50.3459721,572.287], access[gateIndex], [6.9656896,50.3460330,572.457]];
  // Limits of the fan of paved toll lanes, tracing the two outer mapped lane centrelines.
  const apronLeft = [access[4],[6.9662091,50.3461626,570.580],gateMarks[0],[6.9653660,50.3458226,573.596],access[8]];
  const apronRight = [access[4],access[5],[6.9660839,50.3461904,570.989],gateMarks[2],[6.9654742,50.3459448,573.162],
    [6.9653925,50.3458875,573.457],access[7],access[8]];
  // Adjacent surface car park, OpenStreetMap way 123174921 v5.
  const parkingBoundary = [
    [6.9656023,50.3465825,573.070],
    [6.9652188,50.3464311,574.780],
    [6.9651759,50.3463397,574.560],
    [6.9652778,50.3462337,574.320],
    [6.9654444,50.3460604,572.940],
    [6.9660360,50.3462920,571.080],
    [6.9658854,50.3464499,572.430],
    [6.9657739,50.3465647,573.070]
  ];
  // Track-side mesh fence, OSM way 437726498 v1, in the direction of travel.
  const fenceLine = [
    [6.9673791,50.3465780,565.710], [6.9658931,50.3459832,571.820],
    [6.9653406,50.3457590,573.800]
  ];
  const bridgeAxis = [[6.9599658,50.3436787,588.866],[6.9604685,50.3431959,591.999]];
  const gantryAxis = [[6.9806809,50.3518473,551.629],[6.9808548,50.3516536,551.891]];
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function unit(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    return {x: dx / length, y: dy / length};
  }

  function project(projection, [lon, lat, z]) {
    const {origin, metresPerDegree, latitudeRad, offset, scale} = projection;
    return {
      x: ((lon - origin[0]) * metresPerDegree * Math.cos(latitudeRad) - offset.x) * scale,
      y: (-(lat - origin[1]) * metresPerDegree - offset.y) * scale,
      z
    };
  }

  function closest(track, point, estimate) {
    const {points, centerlineSpacing: step} = track;
    const first = Math.max(0, Math.floor(estimate / step) - 16);
    const last = Math.min(points.length - 2, Math.ceil(estimate / step) + 16);
    let bestDistance = Infinity, best;
    for (let i = first; i <= last; i++) {
      const a = points[i], b = points[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dot = (point.x - a.x) * dx + (point.y - a.y) * dy;
      const t = clamp(dot / (dx * dx + dy * dy), 0, 1);
      const x = a.x + t * dx, y = a.y + t * dy;
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = {x, y, z: mix(a.z, b.z, t), s: step * (i + t), direction: unit(a, b)};
      }
    }
    return best;
  }

  function crossing(track, [a, b], estimate) {
    const {points, centerlineSpacing: step} = track;
    const dx = b.x - a.x, dy = b.y - a.y;
    for (let i = Math.floor(estimate / step) - 8; i <= Math.ceil(estimate / step) + 8; i++) {
      const p = points[i], q = points[i + 1];
      const px = q.x - p.x, py = q.y - p.y, det = px * dy - py * dx;
      if (Math.abs(det) < 1e-8) continue;
      const t = ((a.x - p.x) * dy - (a.y - p.y) * dx) / det;
      const u = ((a.x - p.x) * py - (a.y - p.y) * px) / det;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return (i + t) * step;
    }
    throw new Error('Mapped BTG timing structure no longer crosses the Nordschleife centreline.');
  }

  function sampleLine(points, distance) {
    const s = clamp(distance, 0, points.at(-1).s);
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].s <= s) lo = mid;
      else hi = mid;
    }
    const a = points[lo], b = points[hi], t = (s - a.s) / (b.s - a.s);
    const z = mix(a.z, b.z, t);
    // The southwest-bound road stays within one continuous heading interval.
    return {
      x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z, elevation: z, s,
      angle: mix(a.angle, b.angle, t), curvature: mix(a.curvature, b.curvature, t),
      grade: mix(a.grade, b.grade, t), centerS: mix(a.centerS, b.centerS, t)
    };
  }

  function build(track, lane = 'middle') {
    if (track?.id !== 'de-20832') return null;
    const selected = names.includes(lane) ? lane : 'middle';
    if (cache.has(track)) return cache.get(track)[selected];
    const world = coords => project(track.projection, coords);
    const sharedNodes = access.map(world);
    const exit = closest(track, sharedNodes[0], 19176);
    const merge = closest(track, sharedNodes.at(-1), 19454);
    sharedNodes[0] = exit;
    sharedNodes[sharedNodes.length - 1] = merge;
    // Shared OSM junction nodes keep the same approach and departure tangent
    // when an outer lane branches from or rejoins the common roadway.
    const shared = new Map(access.map((coords, i) => {
      const point = sharedNodes[i];
      return [coords, {point, direction: point.direction || unit(sharedNodes[i - 1], sharedNodes[i + 1])}];
    }));
    const middle = makeLane(track, 'middle', access, shared, exit, merge);
    const lanePath = outer => [...access.slice(0, 4), ...outer, ...access.slice(9)];
    const left = makeLane(track, 'left', lanePath(apronLeft), shared, exit, merge, middle.returnRoute);
    const right = makeLane(track, 'right', lanePath(apronRight), shared, exit, merge, middle.returnRoute);
    const lanes = {left, middle, right};

    function boundary(coords, side) {
      const row = coords.map(world);
      return row.map((p, i) => {
        const tangent = unit(row[Math.max(0, i - 1)], row[Math.min(row.length - 1, i + 1)]);
        const offset = side * width / 2;
        return {x: p.x - offset * tangent.y, y: p.y + offset * tangent.x, z: p.z};
      });
    }
    const apronEdges = {left: boundary(apronLeft, -1), right: boundary(apronRight, 1)};
    const bridge = {ends: bridgeAxis.map(world)}, gantry = {ends: gantryAxis.map(world)};
    const timingStartCenterS = crossing(track, bridge.ends, 19843);
    const timingFinishCenterS = crossing(track, gantry.ends, 18108);
    const fixtures = {
      apronEdges, apron: [...apronEdges.left, ...apronEdges.right.slice().reverse()],
      parkingApron: parkingBoundary.map(world), tracksideFence: fenceLine.map(world),
      bridge, gantry, timingStartCenterS, timingFinishCenterS, exitCenterS: exit.s,
      timedLength: track.centerlineLength - timingStartCenterS + timingFinishCenterS
    };
    const gatePoses = names.map(name => lanes[name].sample(lanes[name].gateDistance));
    for (const name of names) {
      const route = lanes[name];
      Object.assign(route, fixtures);
      route.gates = gatePoses.map((p, i) => ({
        x: p.x, y: p.y, z: p.z, angle: p.angle, active: names[i] === name, lane: names[i]
      }));
      // A non-enumerable navigation link keeps this graph out of serialized state.
      Object.defineProperty(route, 'lanes', {value: lanes});
    }
    Object.defineProperty(lanes, 'center', {value: middle});
    cache.set(track, lanes);
    return lanes[selected];
  }

  function makeLane(track, lane, coordinates, shared, exit, merge, middleRoad) {
    const nodes = coordinates.map(q => shared.get(q)?.point || project(track.projection, q));
    const tangents = coordinates.map((q, i) => shared.get(q)?.direction || unit(nodes[i - 1], nodes[i + 1]));
    const gateNode = gateMarks[names.indexOf(lane)];
    const points = [];
    let gateDistance = 0, station = exit.s;

    // Cubic Hermite interpolation passes through each mapped node, matching the
    // main circuit's heading at each junction. Distances follow the resulting road.
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i], b = nodes[i + 1];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const count = Math.ceil(length / 2);
      for (let j = i === 0 ? 0 : 1; j <= count; j++) {
        const t = j / count, smooth = t * t * (3 - 2 * t);
        const from = t * (1 - t) ** 2 * length, to = -t * t * (1 - t) * length;
        const x = mix(a.x, b.x, smooth) + tangents[i].x * from + tangents[i + 1].x * to;
        const y = mix(a.y, b.y, smooth) + tangents[i].y * from + tangents[i + 1].y * to;
        const prev = points.at(-1);
        const s = prev ? prev.s + Math.hypot(x - prev.x, y - prev.y) : 0;
        station = closest(track, {x, y}, station).s;
        points.push({x, y, z: mix(a.z, b.z, t), s, centerS: station});
        if (coordinates[i + 1] === gateNode && j === count) gateDistance = s;
      }
    }

    // Reference all three clearance profiles to the same surveyed station.
    // Shared segments then have identical elevations even though each route is a different length.
    const correctionLine = middleRoad?.points || points;
    const length = correctionLine.at(-1).s;
    let segment = 0;
    for (const p of points) {
      while (segment + 2 < correctionLine.length && correctionLine[segment + 1].centerS < p.centerS) segment++;
      const a = correctionLine[segment], b = correctionLine[segment + 1];
      const ratio = (p.centerS - a.centerS) / (b.centerS - a.centerS);
      const at = mix(a.s, b.s, ratio) / length * (deckAdjustmentCm.length - 1);
      const i = Math.min(Math.floor(at), deckAdjustmentCm.length - 2);
      p.z += mix(deckAdjustmentCm[i], deckAdjustmentCm[i + 1], at - i) * .01;
    }
    for (let i = 0; i < points.length; i++) {
      const before = points[Math.max(0, i - 1)], after = points[Math.min(i + 1, points.length - 1)];
      points[i].angle = Math.atan2(after.y - before.y, after.x - before.x);
      points[i].grade = (after.z - before.z) / (after.s - before.s);
    }
    points[0].angle = Math.atan2(exit.direction.y, exit.direction.x);
    points.at(-1).angle = Math.atan2(merge.direction.y, merge.direction.x);
    for (let i = 0; i < points.length; i++) {
      const before = points[Math.max(0, i - 1)], after = points[Math.min(i + 1, points.length - 1)];
      points[i].curvature = (after.angle - before.angle) / (after.s - before.s);
    }

    function makeRoute(list, gateS) {
      return {
        lane, points: list, length: list.at(-1).s, gateDistance: gateS, mergeCenterS: merge.s,
        width, mergeIndicator: 'left', sample: s => sampleLine(list, s)
      };
    }
    const approachLength = 28;
    const split = gateDistance - approachLength;
    const queue = [{...sampleLine(points, split), s: 0}];
    for (const p of points) {
      if (p.s > split) queue.push({...p, s: p.s - split});
    }
    const route = makeRoute(queue, approachLength);
    route.returnRoute = {...makeRoute(points, gateDistance), joinDistance: split};
    return route;
  }

  const api = Object.freeze({build});
  root.NordschleifeEntry = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
