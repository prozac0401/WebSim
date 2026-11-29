/* Nürburgring tourist access and Bridge-to-Gantry. Source coordinates are WGS84;
 * the geometry and source notes are recorded in data/environment/NORDSCHLEIFE-ENTRY.md.
 * © OpenStreetMap contributors, ODbL 1.0. DGM1 © GeoBasis-DE / LVermGeoRP 2026,
 * dl-de/by-2-0 (Daten bearbeitet). */
(function (root) {
  'use strict';
  const cache = new WeakMap();
  const width = 3.4;
  // OSM nodes of the common one-way lane and the three mapped lift gates.
  // WGS84 lon/lat and DGM1 elevation in metres above sea level.
  const inbound = [
    [6.9679841,50.3467539,563.154], [6.9676811,50.3466841,564.358],
    [6.9673476,50.3466162,565.713], [6.9664234,50.3462461,569.670]
  ];
  const outbound = [[6.9651126,50.3456546,574.464], [6.9646876,50.3454266,576.085]];
  const names = ['left', 'middle', 'right'];
  const gateMarks = [[6.9657432,50.3459721,572.287], [6.9657153,50.3459997,572.381], [6.9656896,50.3460330,572.457]];
  // Lane centres follow DOP20 paint on both sides of the gates. The outer
  // paths start merging only once their solid dividing line has ended.
  const tollLanes = {
    left: [
      [6.96633085,50.34620907,570.065], [6.96616526,50.34613993,570.741],
      [6.96583789,50.34600959,571.965], gateMarks[0],
      [6.96564722,50.34593396,572.593], [6.96543272,50.34584887,573.347],
      [6.96537457,50.34582377,573.573], [6.96528852,50.34576798,573.852],
      [6.96521661,50.34571463,574.109]
    ],
    middle: [
      [6.96626916,50.34619437,570.333], [6.96613634,50.34616956,570.833], [6.96599898,50.34611553,571.364],
      [6.9658106,50.34603755,572.068], gateMarks[1],
      [6.96562,50.34596185,572.689], [6.96540513,50.34587714,573.426],
      [6.96534824,50.34585075,573.648], [6.96529197,50.34580678,573.822],
      [6.96523491,50.34574669,574.031], [6.96517976,50.34570158,574.221]
    ],
    right: [
      [6.9663049,50.34620857,570.174], [6.96617066,50.34621061,570.694],
      [6.96606772,50.34618059,571.05], [6.96580607,50.34607609,572.066],
      gateMarks[2], [6.96559203,50.34599053,572.795], [6.96549789,50.34595149,573.095],
      [6.96538111,50.34590514,573.5], [6.96532846,50.34587948,573.679],
      [6.96527978,50.34583621,573.835], [6.96522492,50.34576539,574.042],
      [6.96516525,50.34569951,574.24]
    ]
  };
  const lanePath = name => [...inbound, ...tollLanes[name], ...outbound];
  const access = lanePath('middle');
  // Outer edges of the plaza read from the DOP20 orthophoto.
  const apronLeft = [
    [6.96634823,50.34619804,570.022], [6.9661842,50.34612899,570.674],
    [6.96584096,50.3459895,571.971], [6.96568625,50.34592785,572.484],
    [6.96542477,50.34582315,573.394], [6.96534097,50.34577352,573.735],
    [6.96525156,50.3457127,574.04], [6.96512508,50.34564243,574.469]
  ];
  const apronRight = [
    [6.9663239,50.34622297,570.096], [6.96621423,50.34623372,570.528],
    [6.96609777,50.34620908,570.934], [6.96585356,50.34611209,571.88],
    [6.96567562,50.34604036,572.515], [6.96548889,50.34596408,573.107],
    [6.96533738,50.34590422,573.672], [6.9652706,50.34587949,573.965],
    [6.96524372,50.34583929,573.93], [6.96520789,50.34579131,574.058],
    [6.96517276,50.34572569,574.227], [6.96510098,50.34566713,574.446]
  ];
  // DGM1 samples at 29 equally spaced stations along the middle return road.
  // The transverse slope is the height difference across its 2.30 m wheel corridor.
  const roadElevations = [
    563.154, 563.691, 564.202, 564.723, 565.268, 565.841, 566.359,
    566.870, 567.378, 567.879, 568.388, 568.900, 569.434, 569.946,
    570.468, 570.955, 571.422, 571.866, 572.293, 572.678, 573.090,
    573.515, 573.835, 574.114, 574.440, 574.851, 575.267, 575.683,
    576.085
  ];
  const roadCrossfalls = [
    -0.0100, -0.0291, -0.0217, -0.0252, -0.0122, 0.0178, 0.0387, 0.0474, 0.0400,
    0.0270, 0.0335, 0.0335, 0.0317, 0.0261, 0.0043, 0.0265, 0.0209, 0.0148,
    0.0200, 0.0230, 0.0143, 0.0152, 0.0287, 0.0222, -0.0009, -0.0013, -0.0117,
    -0.0030, -0.0030
  ];
  function profileAt(values, station) {
    const last = values.length - 1, t = clamp(station, 0, 1) * last;
    const i = Math.min(last - 1, Math.floor(t)), u = t - i;
    const a = values[i], b = values[i + 1];
    const startSlope = i ? (b - values[i - 1]) / 2 : b - a;
    const endSlope = i + 2 <= last ? (values[i + 2] - a) / 2 : b - a;
    return mix(a, b, u * u * (3 - 2 * u)) + u * (1 - u) * ((1 - u) * startSlope - u * endSlope);
  }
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
    // Headings are unwrapped when the path is built, including the right-hand fork.
    return {
      x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z, elevation: z, s,
      crossfall: mix(a.crossfall, b.crossfall, t),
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
    const left = makeLane(track, 'left', lanePath('left'), shared, exit, merge, middle.returnRoute);
    const right = makeLane(track, 'right', lanePath('right'), shared, exit, merge, middle.returnRoute);
    const lanes = {left, middle, right};

    const apronEdges = {left: apronLeft.map(world), right: apronRight.map(world)};
    const bridge = {ends: bridgeAxis.map(world)}, gantry = {ends: gantryAxis.map(world)};
    const timingStartCenterS = crossing(track, bridge.ends, 19843);
    const timingFinishCenterS = crossing(track, gantry.ends, 18108);
    // The DOP20 cross-line is 6 m before the nearest OSM start/finish node.
    // Sample the same display centreline used to draw the white T13 stripe.
    const timingT13CenterS = 20826;
    const poses = root.DrivingPose || (typeof require === 'function' && require('./driving-pose.js'));
    const p = poses.sample({pathPoints:track.points,track:{
      ...track,length:track.centerlineLength,spacing:track.centerlineSpacing
    }},timingT13CenterS);
    const t13 = {ends:[-track.width/2,track.width/2].map(d=>({
      x:p.x-Math.sin(p.angle)*d,y:p.y+Math.cos(p.angle)*d,z:p.z
    }))};
    const fixtures = {
      apronEdges, apron: [...apronEdges.left, ...apronEdges.right.slice().reverse()],
      parkingApron: parkingBoundary.map(world), tracksideFence: fenceLine.map(world),
      bridge, gantry, t13, timingT13CenterS, timingStartCenterS, timingFinishCenterS, exitCenterS: exit.s,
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

    const roadbed = middleRoad?.roadbed || makeRoadbed(points, track, exit, merge);
    for (const p of points) Object.assign(p, roadbed(p.x, p.y));
    for (let i = 0; i < points.length; i++) {
      const before = points[Math.max(0, i - 1)], after = points[Math.min(i + 1, points.length - 1)];
      points[i].angle = Math.atan2(after.y - before.y, after.x - before.x);
      points[i].grade = (after.z - before.z) / (after.s - before.s);
    }
    points[0].angle = Math.atan2(exit.direction.y, exit.direction.x);
    points.at(-1).angle = Math.atan2(merge.direction.y, merge.direction.x);
    for (let i = 1; i < points.length; i++) {
      const previous = points[i - 1].angle, delta = points[i].angle - previous;
      points[i].angle = previous + Math.atan2(Math.sin(delta), Math.cos(delta));
    }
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
    route.returnRoute = {...makeRoute(points, gateDistance), roadbed, joinDistance: split};
    return route;
  }

  // Heights in all three lanes and the baked ground use the same surveyed
  // cross sections. The straight axis gives every XY a continuous station
  // through the fork, even where the three paths have different headings.
  function makeRoadbed(reference, track, exit, merge) {
    const axis = unit(exit, merge);
    const along = (x,y) => (x-exit.x)*axis.x + (y-exit.y)*axis.y;
    const stations = reference.map(p => along(p.x,p.y));
    const length = reference.at(-1).s;
    return function roadbed(x,y) {
      const forward = along(x,y);
      let lo=0, hi=stations.length-1;
      while (hi-lo>1) {
        const mid=(hi+lo)>>1;
        if(stations[mid]<=forward)lo=mid;else hi=mid;
      }
      const a=reference[lo], b=reference[hi];
      const t=clamp((forward-stations[lo])/(stations[hi]-stations[lo]),0,1);
      const station=mix(a.s,b.s,t)/length, dx=b.x-a.x, dy=b.y-a.y;
      const lateral=(-(x-a.x)*dy+(y-a.y)*dx)/Math.hypot(dx,dy);
      const crossfall=profileAt(roadCrossfalls,station);
      const joinOffset=mix(exit.z-roadElevations[0],merge.z-roadElevations.at(-1),station);
      const measured=profileAt(roadElevations,station)+joinOffset+lateral*crossfall;
      const main=closest(track,{x,y},mix(a.centerS,b.centerS,t));
      const outside=Math.hypot(main.x-x,main.y-y)-track.width/2-Math.min(1.1,track.width*.065);
      const u=clamp(outside/4,0,1), weight=u*u*(3-2*u);
      return {z:mix(main.z,measured,weight),crossfall:crossfall*weight};
    };
  }
  const api = Object.freeze({build});
  root.NordschleifeEntry = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
