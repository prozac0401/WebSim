/* Perspective renderer. The surveyed Nordschleife uses true-scale relief. Other tracks use 1.75x while
 * source elevations and race physics retain real metres AMSL. Off-road heights and
 * individual tree shapes remain estimates. Vehicle assets carry their sources. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const TURN_SIGNALS = root.VehicleTurnSignals || (typeof require === 'function' ? require('./vehicle-turn-signals.js') : null);
  const ENTRY_PLAZA = root.NordschleifeEntryPlaza || (typeof require === 'function' ? require('./nordschleife-entry-plaza.js') : null);
  const ENTRY_SCENE = root.TouristEntryScene || (typeof require === 'function' ? require('./tourist-entry-scene.js') : null);
  const START_CUES = root.NordschleifeStartCues || (typeof require === 'function' ? require('./nordschleife-start-cues.js') : null);
  // Local axes are east and south. The low WNW sun also matches the existing tree shadows.
  const lighting = root.SunsetLighting || (typeof require === 'function' ? require('./sunset-lighting.js') : null);
  const SUN_SLOPE = lighting?.slope ?? Math.tan(7 * Math.PI / 180);
  const SUN_EAST = lighting?.east ?? -.20 / Math.hypot(.20,.13), SUN_SOUTH = lighting?.south ?? -.13 / Math.hypot(.20,.13);
  const roadSun = {x: SUN_EAST, y: SUN_SOUTH, z: SUN_SLOPE};
  const ELEVATION_EXAGGERATION = 1.75;
  const PAINTS = root.VehiclePaints || (typeof require === 'function' ? require('./vehicle-paints.js') : null);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const REAR_LENSES = {
    follow: { baseFov: 32, fastFov: 42 },
    'follow-classic': { baseFov: 58, fastFov: 64 }
  };
  const focalPixels = (height, verticalFov) => height / (2 * Math.tan(verticalFov * Math.PI / 360));
  function smoothRange(value, from, to) {
    const t = clamp((value - from) / (to - from), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function followPreview(sample, distance, speed, elevationScale) {
    const range = Math.min(90, speed * 1.6);
    if (range < .1) return {lookAheadM:0, side:0, rise:0};
    const origin = sample(distance), step = range / 12;
    let last = origin, heading = origin.angle, previousHeading = heading;
    let left = 0, right = 0, visibility = 1, lookAheadM = 0;
    for (let i = 1; i <= 12; i++) {
      const next = sample(distance + i * step);
      const bearing = Math.atan2(next.y - last.y, next.x - last.x);
      heading ??= bearing;
      const delta = bearing - (previousHeading ?? heading);
      const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
      right += Math.max(0, turn);
      left += Math.max(0, -turn);
      const bend = Math.max(left, right);
      // Fade the horizon at the first bend's exit, a reversal, or a return leg.
      // Partial steps avoid switching the aim abruptly between sampled points.
      const exit = smoothRange(bend, .12, .40) * (1 - smoothRange(Math.abs(turn) / step, .0015, .008));
      visibility *= Math.exp(-step * exit / 9);
      visibility = Math.min(visibility, 1 - smoothRange(bend, .72, 1.25),
        1 - smoothRange(Math.min(left, right), .035, .14));
      lookAheadM += step * visibility;
      if (visibility < .001) break;
      previousHeading = bearing;
      last = next;
    }
    const focus = sample(distance + lookAheadM), dx = focus.x - origin.x, dy = focus.y - origin.y;
    // The rig is still rotating through the previous corner at a chicane.
    // Read the next bend relative to the car, independently of that rotation.
    const forward = Math.max(0, dx * Math.cos(heading) + dy * Math.sin(heading));
    const side = -dx * Math.sin(heading) + dy * Math.cos(heading);
    const rise = (focus.elevation ?? focus.z ?? 0) - (origin.elevation ?? origin.z ?? 0);
    const gain = smoothRange(speed, 0, 25);
    // Frame the exit in fractions of the viewport. When both turn directions
    // are visible, keep the car closer to centre as it changes direction.
    const reversal = smoothRange(Math.min(left, right), .035, .14);
    const lateralLimit = .065 - .035 * reversal;
    const bearing = Math.atan2(side, 10 + forward);
    return {lookAheadM, side:gain * lateralLimit * Math.tanh(bearing / .30),
      rise:gain * (.075 + rise * elevationScale / (10 + forward))};
  }
  // Screen-space extents about the unpanned rig anchor. A long chassis viewed
  // from behind needs much less vertical or lateral space than a bounding sphere.
  function rearBodyBounds(spec, pose, camera) {
    const body=pose.body, yaw=(body.angle??pose.heading)-camera.yaw, sy=Math.sin(yaw), cy=Math.cos(yaw);
    const slope=Math.atan(body.grade||0), sp=Math.sin(slope), cp=Math.cos(slope);
    const halfLength=(spec?.lengthMm||4800)/2000, width=(spec?.widthMm||1850)/1000, height=(spec?.heightMm||1600)/1000;
    // Enclose both the level and banked body, including small roof/trim offsets.
    const bank=Math.abs(Math.sin(body.roll||0)), halfWidth=width/2+height*bank+.04;
    const zPadding=width/2*bank+.04, ground=(body.elevation??body.z??0)+.055-pose.z;
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    for(const x of [-halfLength,halfLength])for(const y of [-halfWidth,halfWidth])for(const z of [-zPadding,height+zPadding]){
      const along=x*cp-z*sp, dz=x*sp+z*cp+ground;
      const right=cy*along-sy*y, ahead=-sy*along-cy*y;
      const depth=camera.distance+ahead*camera.cosPitch-dz*camera.sinPitch;
      if(depth<=.3)return null;
      const sx=right*camera.f/depth, syScreen=(-ahead*camera.sinPitch-dz*camera.cosPitch)*camera.f/depth;
      minX=Math.min(minX,sx); maxX=Math.max(maxX,sx);minY=Math.min(minY,syScreen);maxY=Math.max(maxY,syScreen);
    }
    return {minX,maxX,minY,maxY};
  }
  const MODELS = {
    ray: { width: 1.595, type: 'box', roof: [-.43, .24], cabin: [-.47, .36], lamps: 'vertical', grille: 'small' },
    morning: { width: 1.595, type: 'hatch', roof: [-.24, .16], cabin: [-.40, .33], lamps: 'tiger', grille: 'small' },
    avante: { width: 1.825, type: 'sedan', roof: [-.18, .10], cabin: [-.34, .28], lamps: 'angular', grille: 'wide' },
    k5: { width: 1.860, type: 'sedan', roof: [-.22, .08], cabin: [-.37, .27], lamps: 'zigzag', grille: 'wide' },
    g80: { width: 1.925, type: 'sedan', roof: [-.22, .07], cabin: [-.35, .25], lamps: 'dual', grille: 'shield' },
    grandeur: { width: 1.880, type: 'sedan', roof: [-.22, .07], cabin: [-.35, .27], lamps: 'bar', grille: 'wide' },
    ioniq5: { width: 1.890, type: 'hatch', roof: [-.28, .15], cabin: [-.43, .31], lamps: 'pixels', grille: 'closed' },
    santafe: { width: 1.900, type: 'suv', roof: [-.40, .16], cabin: [-.45, .29], lamps: 'h', grille: 'wide', rails: true },
    torres: { width: 1.890, type: 'suv', roof: [-.37, .14], cabin: [-.44, .28], lamps: 'short', grille: 'slots', rails: true },
    carnival: { width: 1.995, type: 'van', roof: [-.40, .20], cabin: [-.46, .33], lamps: 'vertical', grille: 'wide', rails: true },
    staria: { width: 1.995, type: 'van', roof: [-.43, .32], cabin: [-.47, .44], lamps: 'bar', grille: 'wide' },
    musso_ev: { width: 1.920, type: 'pickup', roof: [-.07, .17], cabin: [-.16, .30], lamps: 'pixels', grille: 'closed', rails: true },
    porter2: { width: 1.740, type: 'truck', roof: [.15, .38], cabin: [.10, .46], lamps: 'vertical', grille: 'small' }
  };
  function tint(hex, amount) {
    let c = String(hex || '#79a7bd').replace('#', '');
    if (c.length === 3) c = c.split('').map(s => s + s).join('');
    if (!/^[0-9a-f]{6}$/i.test(c)) c = '79a7bd';
    const n = parseInt(c, 16), t = amount > 0 ? 255 : 0, a = Math.abs(amount);
    return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (t - v) * a).toString(16).padStart(2, '0')).join('');
  }
  const point = (x, y, z) => ({ x, y, z });
  const SHADOW_RING = Array.from({length: 24}, (_, i) => [Math.cos(i * TAU / 24), Math.sin(i * TAU / 24)]);
  const DISTANT_SHADOW = [[-1,-1],[1,-1],[1,1],[-1,1]];

  // The sun is at infinity: panning and zooming the camera target cannot move it.
  function projectSun(camera) {
    const right = SUN_EAST * camera.cosYaw + SUN_SOUTH * camera.sinYaw;
    const forward = SUN_EAST * camera.sinYaw - SUN_SOUTH * camera.cosYaw;
    const depth = forward * camera.cosPitch - SUN_SLOPE * camera.sinPitch;
    if (depth < .2) return null;
    const scale = camera.f / depth;
    return { x: camera.cx + right * scale,
      y: camera.cy - (forward * camera.sinPitch + SUN_SLOPE * camera.cosPitch) * scale, scale };
  }

  // Bake the broad solar glow and the two lens reflections once, including their soft edges.
  function createSunSprites(doc) {
    const size = 128, radius = size / 2;
    const atlas = doc.createElement('canvas');
    atlas.width = size * 3; atlas.height = size;
    const ctx = atlas.getContext('2d');
    const ramps = [
      [[0,'#fff9ddeb'],[.055,'#fff5cbd4'],[.16,'#ffe3a792'],[.46,'#ffb3784d'],[1,'#ffa37600']],
      [[0,'#ffdb9252'],[.72,'#ffb79137'],[.89,'#ffcca34d'],[1,'#ffcb9d00']],
      [[0,'#bee7dc17'],[.72,'#a7d8ce26'],[.88,'#c0e5da55'],[1,'#bce7dd00']]
    ];
    ramps.forEach((stops, i) => {
      const x = size * i + radius;
      const gradient = ctx.createRadialGradient(x, radius, 0, x, radius, radius);
      for (const [position, color] of stops) gradient.addColorStop(position, color);
      ctx.fillStyle = gradient; ctx.fillRect(size * i, 0, size, size);
    });
    return atlas;
  }
  function vehicleMesh(id, spec, color) {
    const m = MODELS[id] || MODELS.g80;
    const L = (spec.lengthMm || 4800) / 1000, W = (spec.widthMm || m.width * 1000) / 1000;
    const H = (spec.heightMm || 1500) / 1000, WB = (spec.wheelbaseMm || L * .6 * 1000) / 1000;
    const radius = (spec.frontTireRadiusMm || 335) / 1000;
    const faces = [], paint = color || '#8eb0b4', dark = tint(paint, -.26), light = tint(paint, .23);
    const glass = '#233e48', rubber = '#172126', chrome = '#c6d3d5';
    function face(vertices, fill, stroke, width) { faces.push({ vertices, fill, stroke, width: width || .45 }); }
    function quad(a, b, c, d, fill, stroke) { face([a, b, c, d], fill, stroke); }
    function box(x0, x1, y0, y1, z0, z1, fill, edge) {
      const a = point(x0, y0, z0), b = point(x1, y0, z0), c = point(x1, y1, z0), d = point(x0, y1, z0);
      const A = point(x0, y0, z1), B = point(x1, y0, z1), C = point(x1, y1, z1), D = point(x0, y1, z1);
      quad(a,b,B,A,tint(fill,-.18),edge); quad(b,c,C,B,tint(fill,-.06),edge);
      quad(c,d,D,C,tint(fill,-.30),edge); quad(d,a,A,D,tint(fill,-.16),edge); quad(A,B,C,D,tint(fill,.08),edge);
    }
    // Actual wheelbase positions and radii; visible cylindrical tyres and rims.
    for (const axle of [-1, 1]) for (const side of [-1, 1]) {
      const x = axle * WB / 2 + (m.type === 'truck' ? .26 : 0), y = side * W * .465;
      const r = axle < 0 ? (spec.rearTireRadiusMm || radius * 1000) / 1000 : radius;
      const tw = m.type === 'truck' && axle < 0 ? .30 : .21;
      const ring = [], ring2 = [];
      for (let j = 0; j < 12; j++) {
        const a = TAU * j / 12;
        ring.push(point(x + Math.cos(a) * r, y - tw / 2, r + Math.sin(a) * r));
        ring2.push(point(x + Math.cos(a) * r, y + tw / 2, r + Math.sin(a) * r));
      }
      for (let j = 0; j < 12; j++) quad(ring[j], ring[(j + 1) % 12], ring2[(j + 1) % 12], ring2[j], j > 5 ? '#10191c' : '#293338');
      face(ring, rubber); face(ring2, rubber);
      const outer = y + side * (tw / 2 + .005);
      face(Array.from({ length: 12 }, (_, j) => point(x + Math.cos(TAU * j / 12) * r * .65, outer, r + Math.sin(TAU * j / 12) * r * .65)), '#a7b6bd', '#4c5c64');
      for (let j = 0; j < 5; j++) {
        const a = TAU * j / 5;
        face([point(x,outer+side*.005,r), point(x+Math.cos(a)*r*.56,outer+side*.005,r+Math.sin(a)*r*.56), point(x+Math.cos(a+.27)*r*.56,outer+side*.005,r+Math.sin(a+.27)*r*.56)], '#42535b');
      }
    }
    const truck = m.type === 'truck', pickup = m.type === 'pickup';
    const shoulder = truck ? H * .49 : H * (m.type === 'box' ? .48 : .57);
    const bottom = Math.max(.22, radius * .72);
    const stations = [-.50,-.43,-.27,0,.27,.43,.50];
    const breadth = m.type === 'suv' || m.type === 'van' || truck || pickup ? [.91,1,1,1,1,.98,.91] : [.76,.96,1,1,.98,.89,.73];
    const topHeight = [shoulder*.87,shoulder*.97,shoulder,shoulder,shoulder,shoulder*.92,shoulder*.82];
    for (let i = 0; i < stations.length - 1; i++) {
      const x0=stations[i]*L,x1=stations[i+1]*L,y0=W*.5*breadth[i],y1=W*.5*breadth[i+1];
      for (const side of [-1,1]) quad(point(x0,side*y0,bottom),point(x1,side*y1,bottom),point(x1,side*y1,topHeight[i+1]),point(x0,side*y0,topHeight[i]),side<0?dark:paint,'#26373b');
      quad(point(x0,-y0,topHeight[i]),point(x1,-y1,topHeight[i+1]),point(x1,y1,topHeight[i+1]),point(x0,y0,topHeight[i]),light);
    }
    quad(point(-.5*L,-W*.455,bottom),point(-.5*L,W*.455,bottom),point(-.5*L,W*.455,topHeight[0]),point(-.5*L,-W*.455,topHeight[0]),dark);
    quad(point(.5*L,-W*.455,bottom),point(.5*L,W*.455,bottom),point(.5*L,W*.455,topHeight[6]),point(.5*L,-W*.455,topHeight[6]),paint);
    // Roof / windscreen shape defines sedan, box, hatch, van and cab-over bodies.
    const [c0,c1]=m.cabin.map(v=>v*L),[r0,r1]=m.roof.map(v=>v*L);
    const cw=W*.445,rw=W*(m.type==='sedan'?.34:m.type==='hatch'?.37:.405),rz=H*.985;
    const A=point(c0,-cw,shoulder+.015),B=point(c1,-cw,shoulder+.015),C=point(c1,cw,shoulder+.015),D=point(c0,cw,shoulder+.015);
    const a=point(r0,-rw,rz),b=point(r1,-rw,rz),c=point(r1,rw,rz),d=point(r0,rw,rz);
    quad(B,C,c,b,glass,chrome); quad(D,A,a,d,glass,chrome);
    quad(A,B,b,a,glass,chrome); quad(C,D,d,c,glass,chrome);
    // Rounded roof shoulders distinguish the smooth van from the squared SUV;
    // a cross-section mesh gives the sheet metal volume in an orbiting view.
    const roofRows=[0,.055,.22,.78,.945,1],roofColumns=[-1,-.86,0,.86,1];
    const softRoof=id==='staria'||id==='carnival'||m.type==='sedan';
    const roofVertex=(f,t)=>{
      const end=Math.min(f,1-f),bevel=clamp(end/.055,0,1),side=Math.abs(t);
      return point(r0+(r1-r0)*f,t*rw*(.93+.07*bevel),rz+(1-side)*.028-(1-bevel)*(softRoof?.055:.022)-(side>.86?(side-.86)/.14*(softRoof?.055:.018):0));
    };
    for(let i=0;i<roofRows.length-1;i++)for(let j=0;j<roofColumns.length-1;j++){
      const t=(roofColumns[j]+roofColumns[j+1])/2;
      const panoramic=(m.type==='sedan'||id==='ioniq5')&&i>0&&i<4&&j>0&&j<3;
      quad(roofVertex(roofRows[i],roofColumns[j]),roofVertex(roofRows[i+1],roofColumns[j]),roofVertex(roofRows[i+1],roofColumns[j+1]),roofVertex(roofRows[i],roofColumns[j+1]),panoramic?'#20363e':tint(paint,t<-.8?-.08:t>.8?.10:.23));
    }
    // Reflection strips live on the glass surfaces, not a flat photograph.
    quad(point(c1*.83+r1*.17,-cw*.80,shoulder+(rz-shoulder)*.17),point(c1*.72+r1*.28,-cw*.80,shoulder+(rz-shoulder)*.28),point(c1*.72+r1*.28,cw*.70,shoulder+(rz-shoulder)*.28),point(c1*.83+r1*.17,cw*.70,shoulder+(rz-shoulder)*.17),'#57767c');
    const pillars=m.type==='van'?3:truck?0:1;
    for(const side of [-1,1])for(let j=0;j<=pillars;j++){
      const f0=j/(pillars+1)+.025,f1=(j+1)/(pillars+1)-.025;
      const xb0=c0+(c1-c0)*f0,xb1=c0+(c1-c0)*f1,xt0=r0+(r1-r0)*f0,xt1=r0+(r1-r0)*f1;
      quad(point(xb0,side*(cw+.007),shoulder+.045),point(xb1,side*(cw+.007),shoulder+.045),point(xt1,side*(rw+.007),rz-.045),point(xt0,side*(rw+.007),rz-.045),j%2?'#29434b':'#34515a','#182d35');
      // Narrow diagonal glass reflection; B-pillars stay visible between panes.
      face([point(xb0,side*(cw+.010),shoulder+.05),point(xb0+(xb1-xb0)*.22,side*(cw+.010),shoulder+.05),point(xt0+(xt1-xt0)*.35,side*(rw+.010),rz-.05),point(xt0,side*(rw+.010),rz-.05)],'#4b6770');
    }
    for(let j=1;j<=pillars;j++) {
      const f=j/(pillars+1),xb=c0+(c1-c0)*f,xt=r0+(r1-r0)*f;
      for(const side of [-1,1])quad(point(xb-.045,side*(cw+.005),shoulder),point(xb+.045,side*(cw+.005),shoulder),point(xt+.045,side*(rw+.005),rz-.05),point(xt-.045,side*(rw+.005),rz-.05),'#1c3037');
    }
    if(m.rails) for(const side of [-1,1])box(r0+.08,r1-.06,side*rw-.025,side*rw+.025,rz+.025,rz+.07,'#677b82');
    // Door seams, handles, mirrors and hood crease lines.
    for(const side of [-1,1]) {
      if(!truck) {
        const mid=(c0+c1)*.5;
        face([point(mid,side*W*.501,bottom+.03),point(mid,side*W*.501,shoulder-.05)],null,tint(paint,-.4));
        for(const x of [c0+.14*L,(c0+c1)*.5+.09*L])box(x-.09,x+.05,side*W*.502-.008,side*W*.502+.008,shoulder-.11,shoulder-.075,chrome);
      }
      box(c1-.14,c1+.10,side*(cw+.11)-.09,side*(cw+.11)+.09,shoulder+.14,shoulder+.23,paint,'#253940');
      face([point(c1+.06,side*W*.27,shoulder+.012),point(L*.43,side*W*.31,shoulder*.925+.013)],null,tint(paint,-.25));
    }
    if(truck||pickup) {
      const rear=-L*.475,front=truck?L*.08:-L*.185,bedZ=shoulder+.02,wallZ=truck?H*.48:shoulder+.18;
      box(rear,front,-W*.44,W*.44,bedZ,bedZ+.025,'#374c53');
      for(const side of [-1,1])box(rear,front,side*W*.46-.045,side*W*.46+.045,bedZ,wallZ,paint,'#30474d');
      box(rear,rear+.07,-W*.46,W*.46,bedZ,wallZ,paint);
      for(let i=-3;i<=3;i++)face([point(rear+.08,i*W*.105,bedZ+.03),point(front-.06,i*W*.105,bedZ+.03)],null,'#708087',.7);
      if(truck)for(const x of [rear+.15,(rear+front)*.5,front-.15])for(const side of [-1,1])box(x-.025,x+.025,side*W*.505-.009,side*W*.505+.009,bottom+.08,wallZ-.03,chrome);
    }
    // Front fascia: model-specific shield, closed EV mask, grille bars or slots.
    const fx=L*.501,noseZ=topHeight[6],frontY=W*.37;
    if(m.grille==='shield')face([point(fx,-frontY*.53,noseZ-.03),point(fx,frontY*.53,noseZ-.03),point(fx,frontY*.43,bottom+.16),point(fx,0,bottom+.05),point(fx,-frontY*.43,bottom+.16)],'#1d2a30',chrome);
    else box(fx,fx+.008,-frontY*(m.grille==='small'?.55:.90),frontY*(m.grille==='small'?.55:.90),bottom+.10,noseZ-.10,m.grille==='closed'?dark:'#1c2c32');
    if(m.grille==='slots')for(let i=-3;i<=3;i++)box(fx+.01,fx+.018,i*W*.075-.025,i*W*.075+.025,bottom+.15,noseZ-.13,'#b0bbbd');
    else if(m.grille!=='closed')for(let j=0;j<3;j++)face([point(fx+.02,-frontY*.75,bottom+.17+j*.11),point(fx+.02,frontY*.75,bottom+.17+j*.11)],null,'#6d7b80',.6);
    function lamp(x,y0,y1,z0,z1,fill) { quad(point(x,y0,z0),point(x,y1,z0),point(x,y1,z1),point(x,y0,z1),fill); }
    if(m.lamps==='bar') {
      lamp(fx+.024,-W*.43,W*.43,noseZ-.015,noseZ+.035,'#f3fbeb');
      for(const s of [-1,1])lamp(fx+.025,s*W*.34-.08,s*W*.34+.08,bottom+.22,bottom+.42,'#d6e3df');
    } else for(const side of [-1,1]) {
      const y=side*W*.32;
      if(m.lamps==='dual')for(const dz of [0,.085])lamp(fx+.024,y-W*.12,y+W*.12,noseZ-.11+dz,noseZ-.08+dz,'#f1f7e2');
      else if(m.lamps==='pixels')for(let i=-1;i<=1;i++)lamp(fx+.024,y+i*.105-.04,y+i*.105+.04,noseZ-.13,noseZ-.045,'#f2f8d8');
      else if(m.lamps==='h') {
        lamp(fx+.024,y-.15,y-.105,noseZ-.20,noseZ+.02,'#f3f7df');lamp(fx+.024,y+.105,y+.15,noseZ-.20,noseZ+.02,'#f3f7df');lamp(fx+.025,y-.15,y+.15,noseZ-.105,noseZ-.065,'#f3f7df');
      } else if(m.lamps==='vertical'||m.lamps==='tiger')lamp(fx+.024,y-.055,y+.055,noseZ-.24,noseZ+.01,'#f2f7df');
      else lamp(fx+.024,y-.16,y+.16,noseZ-.07,noseZ+.005,'#f4f8e7');
      // The upper light surface is visible from straight overhead.
      quad(point(fx-.13,y-.15,noseZ+.025),point(fx-.025,y-.15,noseZ+.025),point(fx-.025,y+.15,noseZ+.025),point(fx-.13,y+.15,noseZ+.025),'#f2f7e0');
      const rearX=-L*.501;
      for(let j=0;j<(m.lamps==='dual'?2:1);j++)lamp(rearX,side*W*.33-.13,side*W*.33+.13,topHeight[0]-.13+j*.075,topHeight[0]-.085+j*.075,'#df5953');
      quad(point(-L*.49,side*W*.32-.14,topHeight[0]+.012),point(-L*.40,side*W*.32-.14,topHeight[1]+.012),point(-L*.40,side*W*.32+.14,topHeight[1]+.012),point(-L*.49,side*W*.32+.14,topHeight[0]+.012),'#d75c50');
    }
    if(['grandeur','ioniq5','avante','k5'].includes(id))lamp(-L*.502,-W*.38,W*.38,topHeight[0]-.08,topHeight[0]-.04,'#d4524d');
    return { faces, length:L,width:W,height:H,wheelbase:WB,type:m.type };
  }

  class CircuitRenderer {
    constructor(canvas, options={}) {
      if(!canvas||typeof canvas.getContext!=='function')throw new TypeError('CircuitRenderer requires a canvas.');
      this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});this.options=options;
      this.width=900;this.height=565;this.dpr=1;this.mode='overview';this.yaw=-.42;this.pitch=.90;this.zoomLevel=1;
      this.followYaw=0;this.watch=0;this._followState=null;this._classicFollowState=null;this.markerPositions=[];this.meshCache=new Map();this.pointers=new Map();this.listeners=[];
      this.panOffset={x:0,y:0,z:0};this.interactionMode='orbit';
      this.motionPreference = root.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.canvas.style.touchAction='none';this.canvas.style.cursor='grab';
      if (root.Image) {
        this.clouds = new root.Image();
        this.clouds.onload = () => this._changed();
        this.clouds.src = 'assets/sunset-clouds.webp';
      }
      this._bind();this.resize();
    }
    _listen(type,fn,options) {this.canvas.addEventListener(type,fn,options);this.listeners.push([type,fn,options]);}
    _bind() {
      this._listen('pointerdown',e=>{
        if(e.pointerType==='mouse'&&![0,1,2].includes(e.button))return;
        e.preventDefault();
        if(!this.pointers.size)this.drag={x:e.clientX,y:e.clientY,moved:false,id:e.pointerId,button:e.button,
          operation:e.button===1||e.button===2||e.shiftKey||this.interactionMode==='pan'?'pan':'orbit'};
        this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(this.pointers.size>1&&this.drag)this.drag.moved=true;
        try{this.canvas.setPointerCapture(e.pointerId);}catch(_e){}
        if(e.pointerType==='mouse')this.canvas.focus({preventScroll:true});
        this.canvas.style.cursor='grabbing';
      });
      this._listen('pointermove',e=>{
        if(!this.pointers.has(e.pointerId))return;
        e.preventDefault();
        const previous=this.pointers.get(e.pointerId),oldPoints=[...this.pointers.values()];
        this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        const rect=this.canvas.getBoundingClientRect();
        if(this.pointers.size>1){
          const p=[...this.pointers.values()],oldMid={x:(oldPoints[0].x+oldPoints[1].x)/2-rect.left,y:(oldPoints[0].y+oldPoints[1].y)/2-rect.top},
            mid={x:(p[0].x+p[1].x)/2-rect.left,y:(p[0].y+p[1].y)/2-rect.top},
            oldDistance=Math.hypot(oldPoints[0].x-oldPoints[1].x,oldPoints[0].y-oldPoints[1].y),distance=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);
          this.pan(mid.x-oldMid.x,mid.y-oldMid.y,oldMid);
          if(oldDistance>1&&distance>1)this.zoom(distance/oldDistance,mid);
          if(this.drag)this.drag.moved=true;
          return;
        }
        if(!this.drag)return;
        if(Math.hypot(e.clientX-this.drag.x,e.clientY-this.drag.y)>4)this.drag.moved=true;
        if(this.drag.moved){
          const dx=e.clientX-previous.x,dy=e.clientY-previous.y;
          if(this.drag.operation==='pan'||e.shiftKey)this.pan(dx,dy,{x:previous.x-rect.left,y:previous.y-rect.top});
          else this.orbit(dx,dy);
        }
      });
      const release=e=>{
        if(!this.pointers.has(e.pointerId))return;
        const wasPinch=this.pointers.size>1;this.pointers.delete(e.pointerId);
        if(this.drag&&!this.drag.moved&&!wasPinch&&this.drag.button===0&&e.type==='pointerup'){
          const rect=this.canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
          const hit=this.markerPositions.find(p=>p.id===this.watch&&(Math.hypot(p.x-x,p.y-y)<Math.max(16,p.radius||0)||Math.hypot(p.anchorX-x,p.anchorY-y)<Math.max(12,p.length*.42)));
          if(hit&&this.options.onSelect)this.options.onSelect(hit.id);
        }
        try{if(this.canvas.hasPointerCapture(e.pointerId))this.canvas.releasePointerCapture(e.pointerId);}catch(_e){}
        if(this.pointers.size){
          const [id,p]=this.pointers.entries().next().value;
          this.drag={id,x:p.x,y:p.y,moved:true,button:0,operation:this.interactionMode};
        }else{this.drag=null;this.canvas.style.cursor=this.interactionMode==='pan'?'move':'grab';}
      };
      this._listen('pointerup',release);this._listen('pointercancel',release);this._listen('lostpointercapture',release);
      this._listen('contextmenu',e=>e.preventDefault());
      this._listen('wheel',e=>{
        e.preventDefault();const rect=this.canvas.getBoundingClientRect(),pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.height:1);
        this.zoom(Math.exp(-clamp(pixels,-120,120)*.0025),{x:e.clientX-rect.left,y:e.clientY-rect.top});
      },{passive:false});
    }
    _changed(){if(this.options.onChange)this.options.onChange(this.getState());}
    resize(){
      const rect=this.canvas.getBoundingClientRect(),width=Math.max(1,rect.width||900),height=Math.max(1,rect.height||565);
      // Reframe the close lens immediately on an idle fullscreen/resize. Keep
      // user orbit/pan/zoom and the classic view's angular inertia unchanged.
      if(width!==this.width||height!==this.height)this._followState=null;
      this.width=width;this.height=height;
      this.dpr=clamp(root.devicePixelRatio||1,1,2);this.canvas.width=Math.round(this.width*this.dpr);this.canvas.height=Math.round(this.height*this.dpr);
    }
    clearVehicleModels(){this.meshCache.clear();this.surfaceRenderer?.clearGeometry();}
    _displayHeight(z){const datum=this.race?.track.elevationMin||0;return datum+(z-datum)*this.elevationScale;}
    _displayPose(p,car){
      let z=this._displayHeight(p.elevation??p.z??0),grade=(p.grade||0)*this.elevationScale,roll=0;
      if(p.pathKind==='entry' && this.entryScene){
        const support=this.entryScene.surface,half=(car?.wheelbaseM||car?.spec?.wheelbaseMm/1000||2.6)/2;
        const c=Math.cos(p.angle),s=Math.sin(p.angle);
        const front=support(p.x+half*c,p.y+half*s,z+half*grade),rear=support(p.x-half*c,p.y-half*s,z-half*grade);
        const lateral=(car?.trackWidthM||1.6)/2;
        const left=support(p.x+s*lateral,p.y-c*lateral,z),right=support(p.x-s*lateral,p.y+c*lateral,z);
        z=(front.z+rear.z)/2;grade=(front.z-rear.z)/(2*half);roll=Math.atan2(right.z-left.z,2*lateral);
        return {...p,z,elevation:z,grade,roll};
      }
      const surface=(q,seed)=>root.DrivingPose?.surfaceAt?.(this.roadGeometry,q,seed),center=surface({...p,z,elevation:z});
      if(center){
        z=center.z;grade=center.grade;
        const half=(car?.wheelbaseM||car?.spec?.wheelbaseMm/1000||0)/2;
        const wheelTrack=car?.trackWidthM||1.6;
        if(half>0 && this.roadGeometry.nearBank?.(center.s, 2*half+wheelTrack)){
          // Place all four wheel contacts using the same roll-then-pitch
          // rotation as the vehicle mesh. Axle and side means fit the rigid
          // chassis even where the two axles straddle the slab differently.
          const ca=Math.cos(p.angle),sa=Math.sin(p.angle);
          for(let i=0;i<8;i++){
            const cp=1/Math.hypot(1,grade),sp=grade*cp,cr=Math.cos(roll),sr=Math.sin(roll);
            const heights=[];
            for(const along of [-half,half]) for(const side of [-wheelTrack/2,wheelTrack/2]){
              const forward=along*cp-side*sr*sp,lateral=side*cr;
              const q=surface({...p,x:p.x+forward*ca-lateral*sa,y:p.y+forward*sa+lateral*ca,z,elevation:z},center.s);
              if(q)heights.push(q.z);
            }
            if(heights.length!==4)break;
            const [rearLeft,rearRight,frontLeft,frontRight]=heights;
            const pitch=Math.asin(clamp((frontLeft+frontRight-rearLeft-rearRight)/(4*half),-.999,.999));
            const nextRoll=Math.asin(clamp((rearRight+frontRight-rearLeft-frontLeft)/(2*wheelTrack*Math.cos(pitch)),-.999,.999));
            const nextGrade=Math.tan(pitch),delta=Math.max(Math.abs(nextGrade-grade),Math.abs(nextRoll-roll));
            grade=nextGrade;roll=nextRoll;z=(rearLeft+rearRight+frontLeft+frontRight)/4;
            if(delta<1e-7)break;
          }
        }else if(half>0){
          // A rigid body rests on a finite wheelbase, not one tangent point.
          // Use the current support heights, without temporal pitch/height lag.
          let front,rear;
          for(let i=0;i<3;i++){
            const run=half/Math.hypot(1,grade),dx=run*Math.cos(p.angle),dy=run*Math.sin(p.angle);
            front=surface({...p,x:p.x+dx,y:p.y+dy,z,elevation:z},center.s);rear=surface({...p,x:p.x-dx,y:p.y-dy,z,elevation:z},center.s);
            if(!front||!rear)break;
            grade=(front.z-rear.z)/(2*run);
          }
          if(front&&rear)z=(front.z+rear.z)/2;
        }
      }else if(this.roadGeometry?.stats?.method==='legacy-offset-fallback'){
        const support=root.DrivingPose?.curveBodySupport?.(this.race,car,p,this.elevationScale);
        if(support){z=this._displayHeight(support.z);grade=support.grade;}
      }
      return {...p,z,elevation:p.elevation==null?null:z,grade,roll};
    }
    setRace(race,{preserveCamera=false}={}){
      this._guidanceGeometry=null;
      this._finishAnchor=null;
      if(preserveCamera&&this.race?.circuit===race.circuit){
        const oldCar=this.race.cars.find(c=>c.id===this.watch)||this.race.cars[0];
        if(race.entryRoute){this._followState=null;this._classicFollowState=null;this._speedLens=null;}
        if(this._followState&&oldCar){const lap=oldCar.totalDistance??this.race.totalDistance;for(const key of ['distance','eyeDistance','goalEyeDistance','sampleDistance'])this._followState[key]-=lap;}
        if(this._classicFollowState&&oldCar)this._classicFollowState.distance-=oldCar.totalDistance??this.race.totalDistance;
        this.race=race;return;
      }
      this._speedLens=null;
      if(this.race?.cars[0]?.vehicleId!==race.cars[0]?.vehicleId)this.clearVehicleModels();
      // Wetness and car selection change shader uniforms and dynamic meshes.
      // The immutable circuit, its spatial index and GPU upload can be reused.
      if(this._staticWorldScene?.spatialLOD && this.race?.track.points===race.track.points){
        this.race=race;this.markerPositions=[];this._lastCamera=null;
        this._followState=null;this._classicFollowState=null;return;
      }
      this.race=race;
      const metadata=root.TrackEnvironmentData?.[race.track.id]?.metadata;
      this.elevationScale=(metadata?.terrainVerticalScale??race.circuit?.terrainVerticalScale)===1?1:ELEVATION_EXAGGERATION;
      // Scale only ground elevation. Scenery is rebuilt on this display track,
      // so cars, trees and buildings retain their original physical dimensions.
      this.displayTrack={...race.track,bankHeightScale:this.elevationScale,points:race.track.points.map(p=>({...p,z:this._displayHeight(p.z||0)})),
        elevationMin:this._displayHeight(race.track.elevationMin||0),elevationMax:this._displayHeight(race.track.elevationMax||0)};
      this._makeRoad();
      this._distantGround=root.TerrainSurfaces?.distantGroundColor?.(this.roadEdgeStyle?.defaultGroundColor||'#829569');
      const relief=root.TrackRelief||(typeof require==='function'?require('./track-relief.js'):null);
      this.reliefField=relief?.compile(root.TrackEnvironmentData?.[race.track.id],z=>this._displayHeight(z),this.displayTrack)||null;
      const pitData=root.PitFacilityData?.[race.track.id];
      // The packaged Nordschleife mesh already contains the whole pit area.
      // Other circuits need preliminary footprints to establish terrain bounds.
      const bakedGround=race.track.id==='de-20832' && this.elevationScale===1 &&
        root.NordschleifeTerrainMesh && root.CircuitTerrain && root.TrackEnvironment;
      this.pits=bakedGround?null:root.PitFacilities?.build(this.displayTrack,pitData)||null;
      this.environment=root.TrackEnvironment?.build(this.displayTrack,race.track.id,undefined,{forestGeometry:!bakedGround,guardrailGeometry:!bakedGround,excludeTree:(x,y,r)=>this.pits?.contains(x,y,r)})||null;
      this._makeContextGround();
      // Pit footprints help build the terrain. Seat the final foundations on its actual faces.
      if(this.terrainGeometry && root.PitFacilities && pitData){
        const terrain=this.terrainGeometry;
        this.pits=root.PitFacilities.build(this.displayTrack,pitData,(x,y)=>terrain.sampleHeight(x,y));
      }
      const accessRoadEdge=(s,x,y)=>{
        const main=this.roadGeometry?.sample(s);if(!main)return null;
        const offset=-(x-main.x)*Math.sin(main.angle)+(y-main.y)*Math.cos(main.angle);
        return {distance:offset-this.displayTrack.width/2-Math.min(1.1,this.displayTrack.width*.065),z:main.z};
      };
      const accessGround=(x,y)=>this.terrainGeometry?.sampleHeight(x,y);
      const plaza=race.entryRoute ? ENTRY_PLAZA?.build(race.track,race.entryRoute,accessGround) : null;
      this.entryScene=ENTRY_SCENE?.build(race.entryRoute,accessGround,accessRoadEdge,race.track.points,plaza)||null;
      this.markerPositions=[];this._lastCamera=null;this._followState=null;this._classicFollowState=null;this.landmark=null;
      if((this.reliefField||metadata?.groundSceneryOnTerrain===true)&&this.terrainGeometry&&this.environment){
        const fallback=this.environment.groundHeight,terrain=this.terrainGeometry;
        this.environment=root.TrackEnvironment.build(this.displayTrack,race.track.id,undefined,{excludeTree:(x,y,r)=>this.pits?.contains(x,y,r)||this.entryScene?.contains(x,y,r),groundHeight:(x,y)=>terrain.sampleHeight(x,y)??fallback(x,y)});
      }
      // The spatial index and the static batch share these per-race faces.
      // Bake their directional colour once, after the terrain is draped.
      if(lighting)for(const faces of [this.contextGround,this.environment?.faces,this.pits?.faces,plaza?.faces]){
        for(const face of faces||[]){
          const shaded=lighting.shadeFace(face);
          if(shaded!==face){face.fill=shaded.fill;if(face.stroke)face.stroke=shaded.stroke;}
        }
      }
      // Registered courses have immutable scenery, including the trees formerly
      // collected by a radius query on Inje. Keep flat overlays when there is
      // no corresponding paint in the terrain mesh.
      this._sceneryFollowFaces=metadata&&this.environment?.faces
        ?this.environment.faces.filter(f=>!f.terrainDrape||!(metadata.conservativeSceneryVisibility||this._drapedFeatures?.has(f.featureId)))
          .map(f=>({...f,stroke:f.fill,width:1}))
        :null;
      this._sceneryOverviewFaces=this._sceneryFollowFaces?.filter(f=>f.kind!=='tree-shadow');
      const boards=root.TracksideBoards||(typeof require==='function'?require('./trackside-boards.js'):null);
      this.tracksideBoards=boards&&this.roadGeometry&&this.environment?boards.build({...this.roadGeometry,length:this.roadSourceTrack.centerlineLength||this.roadSourceTrack.length},metadata,{groundHeight:this.environment.groundHeight,roadDistance:this.environment.roadDistance,roadClearance:this.environment.clearanceM}):null;
      const nordProps=root.NordschleifeTrackside||(typeof require==='function'?require('./nordschleife-trackside.js'):null);
      this.nordTrackside=nordProps?.build(this.displayTrack,this.roadGeometry,this.environment?.groundHeight);
      this._staticWorldScene=metadata?{
        spatialLOD:true,
        terrainGrid:this.terrainGeometry?{...this.terrainGeometry.grid,minX:this.terrainGeometry.bounds.minX,minY:this.terrainGeometry.bounds.minY}:null,
        faces:[...this.contextGround,...(this._sceneryFollowFaces||[]),...this.roadFaces,...(this.pits?.faces||[]),...(this.tracksideBoards?.faces||[]),...(this.nordTrackside?.faces||[]),...(this.entryScene?.faces||[])]
      }:null;
    }
    _isFollowView(){return this.mode==='follow'||this.mode==='follow-classic';}
    _finishShot(id=this.watch){
      const shot=this.race?.finishShot;
      return shot?.carId===id ? shot : null;
    }
    _displayRace(){return this._finishShot()?.run||this.race;}
    _displayCar(){return this._finishShot()?.car||this.race?.cars.find(c=>c.id===this.watch);}
    _hasAtmosphere(){return this._isFollowView()||this.mode==='pits'||this.mode==='eau-rouge';}
    setView(mode){
      if(!['overview','follow','follow-classic','top','eau-rouge','pits'].includes(mode))return;
      if(mode==='eau-rouge'&&this.race?.track.id!=='spa')mode='follow-classic';
      if(mode==='pits'&&!this.pits?.focus)mode='overview';
      this.mode=mode;this.zoomLevel=1;this.panOffset={x:0,y:0,z:0};this._lastCamera=null;this._followState=null;this._classicFollowState=null;
      this._speedLens=null;
      if(mode==='top'){this.pitch=Math.PI/2-.008;this.yaw=0;}
      else if(mode==='overview'){this.pitch=.90;this.yaw=-.42;}
      else if(mode==='pits'){this.pitch=.48;this.yaw=this.pits.focus.yaw;}
      else if(mode==='eau-rouge'){
        const projection=this.race.track.projection;
        const xy=(lon,lat)=>({x:((lon-projection.origin[0])*projection.metresPerDegree*Math.cos(projection.latitudeRad)-projection.offset.x)*projection.scale,y:(-(lat-projection.origin[1])*projection.metresPerDegree-projection.offset.y)*projection.scale});
        const nearest=geo=>this.race.pathPoints.reduce((best,p)=>Math.hypot(p.x-geo.x,p.y-geo.y)<Math.hypot(best.x-geo.x,best.y-geo.y)?p:best);
        const low=this._displayPose(nearest(xy(5.970788,50.442385))),high=this._displayPose(nearest(xy(5.972132,50.440815)));
        this.landmark={target:point((low.x+high.x)/2,(low.y+high.y)/2,(low.z+high.z)/2),distance:Math.max(230,Math.hypot(high.x-low.x,high.y-low.y)*1.28),low,high};
        this.pitch=.25;this.yaw=Math.atan2(high.y-low.y,high.x-low.x)+Math.PI/2-.42;
      }else {this.pitch=mode==='follow-classic'?.24:0;this.followYaw=0;}
    }
    orbit(dx,dy){
      const delta=dx*.007;
      if(this._isFollowView())this.followYaw+=delta;else this.yaw+=delta;
      this.pitch=clamp(this.pitch+dy*.005,this.mode==='follow'?-.12:.18,Math.PI/2-.008);this._changed();
    }
    setInteractionMode(mode){
      if(!['orbit','pan'].includes(mode))return;
      this.interactionMode=mode;if(!this.pointers.size)this.canvas.style.cursor=mode==='pan'?'move':'grab';this._changed();
    }
    _interactionCamera(){
      const car=this.race?.cars.find(c=>c.id===this.watch)||this.race?.cars[0];
      return car?this._camera(car):null;
    }
    // Intersect a screen ray with the horizontal plane through the target.
    // This makes a grabbed road point follow the pointer even after orbiting.
    _groundPoint(x,y,camera){
      const u=(x-camera.cx)/camera.f,v=(y-camera.cy)/camera.f,den=camera.sinPitch+v*camera.cosPitch;
      if(Math.abs(den)<.005||den*camera.sinPitch<=0)return null; // Sky rays parallel to, or pointing away from, the target plane.
      const right=camera.distance*camera.sinPitch*u/den,forward=camera.distance*v/den;
      return {x:camera.target.x+right*camera.cosYaw-forward*camera.sinYaw,
        y:camera.target.y+right*camera.sinYaw+forward*camera.cosYaw,z:camera.target.z};
    }
    pan(dx,dy,anchor){
      if(!Number.isFinite(dx)||!Number.isFinite(dy)||(!dx&&!dy))return;
      const camera=this._interactionCamera();if(!camera)return;
      const start=anchor||{x:camera.cx,y:camera.cy},a=this._groundPoint(start.x,start.y,camera),b=this._groundPoint(start.x+dx,start.y+dy,camera);
      if(a&&b){this.panOffset.x+=a.x-b.x;this.panOffset.y+=a.y-b.y;}
      else{
        // Above the horizon, use the finite tangent at the target instead.
        const right=-dx*camera.distance/camera.f,forward=-dy*camera.distance/(camera.f*Math.max(.12,Math.abs(camera.sinPitch)));
        this.panOffset.x+=right*camera.cosYaw-forward*camera.sinYaw;
        this.panOffset.y+=right*camera.sinYaw+forward*camera.cosYaw;
      }
      this._changed();
    }
    recenter(){this.panOffset={x:0,y:0,z:0};this._lastCamera=null;this._changed();}
    resetPan(){this.recenter();}
    _followSample(car,distance){return this._displayPose(root.DrivingPose?.sampleCar?.(this.race,car,distance)||root.DrivingPose?.sample(this.race,distance)||this.race.sampleForCar?.(car,distance)||this.race.sample(distance),car);}
    _followDistance(car){
      const length=(car.spec?.lengthMm||4800)/1000,width=(car.spec?.widthMm||1850)/1000,height=(car.spec?.heightMm||1600)/1000;
      const key=[this.width,this.height,length,width,height].join(':');
      if(this._followFraming?.key===key)return this._followFraming.trail;
      const f=focalPixels(this.height,REAR_LENSES.follow.baseFov),classicF=focalPixels(this.height,REAR_LENSES['follow-classic'].baseFov),pitch=6*Math.PI/180;
      const classicDistance=Math.max(6.6,length*1.72,width*classicF/Math.max(105,Math.min(190,this.width*.36)));
      // Match the rear view's projected body area, including perspective at
      // the nearest bumper. A focal-length ratio alone overfills the frame.
      const area=(distance,angle,focal,targetHeight)=>{
        let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
        for(const x of [-length/2,length/2])for(const y of [-width/2,width/2])for(const z of [0,height]){
          const dz=z-targetHeight,depth=distance+x*Math.cos(angle)-dz*Math.sin(angle);
          if(depth<=.1)return Infinity;
          const sx=y*focal/depth,sy=(-x*Math.sin(angle)-dz*Math.cos(angle))*focal/depth;
          minX=Math.min(minX,sx);maxX=Math.max(maxX,sx);minY=Math.min(minY,sy);maxY=Math.max(maxY,sy);
        }
        return (maxX-minX)*(maxY-minY);
      };
      // The lower gaze shows more of a broadside car in a hairpin. Reserve
      // extra width only on unusually tall canvases; ordinary mobile squares
      // and desktop retain the same body area without bend-dependent zoom.
      const target=area(classicDistance,.24,classicF,.8)*(this.height>this.width*1.8?.36:1);let low=length/2+.5,high=classicDistance*f/classicF*2;
      for(let i=0;i<28;i++){const mid=(low+high)/2;if(area(mid,pitch,f,.65)>target)low=mid;else high=mid;}
      const trail=(low+high)/2*Math.cos(pitch);this._followFraming={key,trail};return trail;
    }
    _followAnchor(car){
      const p=this._followSample(car,car.distance),trail=this._followDistance(car),eyeDistance=car.distance-trail;
      return {id:car.id,x:p.x,y:p.y,z:(p.elevation??p.z??0)+.65,body:p,distance:car.distance,trail,eyeDistance,goalEyeDistance:eyeDistance,eyeVelocity:0};
    }
    _followGoal(car){return this._followEye(car,this._followAnchor(car));}
    // The original 58-degree rear view retains its own angular spring state.
    _classicFollowGoal(car){
      const sample=distance=>root.DrivingPose?.sampleCar?.(this.race,car,distance)||root.DrivingPose?.sample(this.race,distance)||this.race.sampleForCar?.(car,distance)||this.race.sample(distance);
      const p=this._displayPose(sample(car.distance),car),speed=Math.max(0,Number(car.speed)||0),desired=clamp(8+speed*.25,8,20);
      const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
      // Estimate bend size from chords, not the instantaneous spline curvature.
      // The neighbouring chords also see a tight bend before a wide filter
      // could accidentally average across its return leg.
      const probes=[sample(car.distance-2*desired),sample(car.distance-desired),p,sample(car.distance+desired),sample(car.distance+2*desired)];
      const directions=probes.slice(1).map((q,i)=>Math.atan2(q.y-probes[i].y,q.x-probes[i].x));
      // A smooth norm avoids a kink when a different chord becomes dominant.
      const curvature=Math.pow(directions.slice(1).reduce((sum,angle,i)=>sum+Math.pow(wrap(angle-directions[i]),4),0),.25)/desired;
      const sigma=desired/Math.sqrt(1+(desired*curvature/.85)**2),anticipation=Math.min(8,speed*.2)/Math.sqrt(1+(8*curvature)**2);
      // A Gaussian derivative of positions averages the whole local road
      // direction. Retaining any raw tangent here reintroduces the short
      // straight/turn pulses even when the position curve itself is C2.
      // Keep enough spatial averaging through tight bends instead of collapsing
      // the window exactly where heading changes fastest. About .2 seconds of
      // lead also offsets the existing angular spring's lag; widening alone
      // makes the camera catch up later. Both remain bend-limited, with at most
      // eight metres of lead. The car position and its tangent are unchanged.
      let dx=0,dy=0;
      // Fixed quadrature keeps the direction continuous as the window narrows.
      const samples=24;
      for(let i=1;i<=samples;i++){
        const u=3*i/samples,weight=u*Math.exp(-.5*u*u),offset=u*sigma;
        const a=sample(car.distance+anticipation-offset),b=sample(car.distance+anticipation+offset);
        dx+=(b.x-a.x)*weight;dy+=(b.y-a.y)*weight;
      }
      const tangent=Number.isFinite(p.angle)?p.angle:directions[1];
      // Degenerate loops must never put the chase camera in front of the car.
      const filteredHeading=Math.hypot(dx,dy)>.001&&dx*Math.cos(tangent)+dy*Math.sin(tangent)>0?Math.atan2(dy,dx):tangent;
      const heading=tangent+wrap(filteredHeading-tangent)*(root.DrivingPose?.startBlend?.(car)??1);
      return {id:car.id,x:p.x,y:p.y,z:(p.elevation??p.z??0)+.8,body:p,heading,distance:car.distance};
    }
    _classicFollowPose(car){
      if(!this._classicFollowState||this._classicFollowState.id!==car.id){const goal=this._classicFollowGoal(car);this._classicFollowState={...goal,goalHeading:goal.heading,headingVelocity:0};}
      return this._classicFollowState;
    }
    _advanceClassicCamera(car,seconds,snap){
      const goal=this._classicFollowGoal(car);
      if(!this._classicFollowState||this._classicFollowState.id!==car.id){this._classicFollowState={...goal,goalHeading:goal.heading,headingVelocity:0};return true;}
      const previous=this._classicFollowState;
      if(snap){
        const angle=Math.atan2(Math.sin(goal.heading-previous.heading),Math.cos(goal.heading-previous.heading));
        const changed=['x','y','z'].some(key=>Math.abs(goal[key]-previous[key])>1e-10)||Math.abs(angle)>1e-10||Math.abs(previous.headingVelocity)>1e-10;
        if(changed)this._classicFollowState={...goal,goalHeading:goal.heading,headingVelocity:0};return changed;
      }
      const dt=Number.isFinite(seconds)?clamp(seconds,0,.25):0;if(!dt)return false;
      const pose=this._classicFollowState,before={...pose};
      // Follow the shared car anchor exactly: independent XY/height filters
      // make the car slide across the frame and can cut across hairpins.
      pose.x=goal.x;pose.y=goal.y;pose.z=goal.z;pose.body=goal.body;
      const travel=Math.abs(goal.distance-pose.distance)/dt,physicalSpeed=Math.max(0,Number(car.speed)||0);
      const playback=physicalSpeed>.5?travel/physicalSpeed:1,omega=9.5*Math.sqrt(clamp(playback,1,16));
      const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
      const moving=physicalSpeed>.5&&travel>1e-8;
      const targetStep=moving?wrap(goal.heading-(pose.goalHeading??pose.heading)):0,targetRate=targetStep/dt;
      const error=wrap(pose.heading-(goal.heading-targetStep))+2*targetRate/omega;
      const velocity=(pose.headingVelocity||0)-targetRate,j=velocity+omega*error,decay=Math.exp(-omega*dt);
      // Exact critically damped spring with a linearly moving angular target.
      // Treating each new target as an instantaneous step creates a visible
      // velocity pulse when frame durations vary, even on a perfect circle.
      pose.heading=pose.heading-error+targetStep+(error+j*dt)*decay;
      pose.headingVelocity=targetRate+(velocity-omega*j*dt)*decay;pose.distance=goal.distance;pose.goalHeading=goal.heading;
      const remaining=Math.atan2(Math.sin(goal.heading-pose.heading),Math.cos(goal.heading-pose.heading));
      if(Math.abs(remaining)<1e-6&&Math.abs(pose.headingVelocity)<1e-5){pose.heading+=remaining;pose.headingVelocity=0;}
      return ['x','y','z','heading','headingVelocity'].some(key=>Math.abs(pose[key]-before[key])>1e-10);
    }
    _followRoadLift(car,pose){
      const edges=this.roadEdges;if(!edges?.length)return 0;
      let cache=this._followRoadPlanes;
      if(cache?.source!==edges){
        const cells=new Map(),cell=32;
        for(let i=0;i<edges.length;i++){
          const a=edges[i],b=edges[(i+1)%edges.length],vertices=[a.left,b.left,b.right,a.right],p=vertices[0],q=vertices[1],r=vertices[2];
          const ux=q.x-p.x,uy=q.y-p.y,uz=q.z-p.z,vx=r.x-p.x,vy=r.y-p.y,vz=r.z-p.z,nz=ux*vy-uy*vx;
          if(Math.abs(nz)<1e-9)continue;
          const plane={vertices,p,gx:-(uy*vz-uz*vy)/nz,gy:-(uz*vx-ux*vz)/nz};
          const xs=vertices.map(v=>v.x),ys=vertices.map(v=>v.y);
          for(let x=Math.floor(Math.min(...xs)/cell);x<=Math.floor(Math.max(...xs)/cell);x++)for(let y=Math.floor(Math.min(...ys)/cell);y<=Math.floor(Math.max(...ys)/cell);y++){
            const key=x+','+y;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(plane);
          }
        }
        cache=this._followRoadPlanes={source:edges,cells,cell};
      }
      const core=Math.hypot((car.spec?.lengthMm||4800)/2000,(car.spec?.widthMm||1850)/2000)+.1,radius=core+4,candidates=new Set();
      for(let x=Math.floor((pose.x-radius)/cache.cell);x<=Math.floor((pose.x+radius)/cache.cell);x++)for(let y=Math.floor((pose.y-radius)/cache.cell);y<=Math.floor((pose.y+radius)/cache.cell);y++)for(const p of cache.cells.get(x+','+y)||[])candidates.add(p);
      let power=0;
      for(const plane of candidates){
        let inside=false,squared=Infinity;
        for(let i=0,j=3;i<4;j=i++){
          const a=plane.vertices[j],b=plane.vertices[i],dx=b.x-a.x,dy=b.y-a.y;
          if((a.y>pose.y)!==(b.y>pose.y)&&pose.x<(b.x-a.x)*(pose.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
          const t=clamp(((pose.x-a.x)*dx+(pose.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
          squared=Math.min(squared,(pose.x-a.x-t*dx)**2+(pose.y-a.y-t*dy)**2);
        }
        const distance=inside?0:Math.sqrt(squared);if(distance>=radius)continue;
        const t=clamp((distance-core)/4,0,1);
        // A bridge/return leg can share XY bounds without supporting this car.
        // Reject its different height with the same C2 fade, not a face switch.
        const separation=Math.abs(plane.p.z+plane.gx*(pose.x-plane.p.x)+plane.gy*(pose.y-plane.p.y)-(pose.z-.65));
        const h=clamp((separation-.75)/2,0,1),weight=(1-t*t*t*(10+t*(-15+6*t)))*(1-h*h*h*(10+h*(-15+6*h)));
        const wanted=plane.p.z+plane.gx*(pose.eyeX-plane.p.x)+plane.gy*(pose.eyeY-plane.p.y)+.25-pose.eyeZ;
        // C2 upper approximation to max(0,wanted), exactly zero below -20 cm.
        // The high-order norm stays above every footprint plane but joins
        // neighbouring planes smoothly instead of switching a nearest face.
        const u=clamp((wanted+.2)/.4,0,1),lift=wanted>=.2?wanted:.4*(u*u*u-.5*u*u*u*u);
        power+=(weight*lift)**16;
      }
      return power**(1/16);
    }
    _followEye(car,pose){
      // Filter a distance along the driven path, never free XY coordinates.
      // This keeps the eye over the road through hairpins instead of cutting
      // across the inside bank. A smooth bound prevents runaway playback lag.
      const limit=pose.trail*.35;
      pose.sampleDistance=pose.goalEyeDistance+limit*Math.tanh((pose.eyeDistance-pose.goalEyeDistance)/limit);
      // Move back along the road before computing bridge and terrain clearance.
      const motion=this._kickMotion(car);
      if(motion)pose.sampleDistance-=Math.min(1.35,pose.trail*.065)*motion.lag;
      const rear=this._followSample(car,pose.sampleDistance);
      pose.eyeX=rear.x;pose.eyeY=rear.y;
      // Keep the eye at a steady height relative to the watched car. The
      // 6-degree downward gaze keeps a near-level chase view through the long
      // lens; the framing solve above uses the same angle to retain body size.
      // A shorter chord through a bend naturally looks down more steeply.
      // No bend-dependent height branch introduces a pitch-rate kink.
      const rise=pose.trail*Math.tan(6*Math.PI/180);
      pose.eyeZ=Math.max((rear.elevation??rear.z??0)+1.15,pose.z+rise);
      const floor=this.terrainGeometry?.sampleHeight?.(pose.eyeX,pose.eyeY);
      if(Number.isFinite(floor))pose.eyeZ=Math.max(pose.eyeZ,floor+.65);
      pose.eyeSafetyLiftM=this._followRoadLift(car,pose);pose.eyeZ+=pose.eyeSafetyLiftM;
      const heading=Math.atan2(pose.y-pose.eyeY,pose.x-pose.eyeX);
      pose.heading=Number.isFinite(pose.heading)?pose.heading+Math.atan2(Math.sin(heading-pose.heading),Math.cos(heading-pose.heading)):heading;
      return pose;
    }
    _followPose(car){
      if(!this._followState||this._followState.id!==car.id)this._followState=this._followGoal(car);
      return this._followState;
    }
    _rearLens(car){
      const speed=this.motionPreference?.matches || !Number.isFinite(car.speed) ? 0 : Math.max(0,car.speed);
      const lens=this._speedLens || (this._speedLens={});
      const changedCar=lens.id!==car.id;
      if(changedCar || lens.previewRace!==this.race || lens.distance!==car.distance || lens.speed!==speed){
        // The path spline already accounts for the watched car and tourist entry.
        // Forecasting needs no wheel contact solves or GPU geometry lookups.
        const sample=distance=>root.DrivingPose?.sampleCar?.(this.race,car,distance)||root.DrivingPose?.sample?.(this.race,distance)||this.race.sampleForCar?.(car,distance)||this.race.sample(distance);
        lens.goal=followPreview(sample,car.distance,speed,this.elevationScale);
        lens.goal.amount=smoothRange(speed*3.6,80,160);
        if(changedCar){lens.amount=lens.goal.amount;lens.side=lens.goal.side;lens.rise=lens.goal.rise;}
        Object.assign(lens,{id:car.id,previewRace:this.race,distance:car.distance,speed});
      }
      return lens;
    }
    advanceCamera(seconds,{watch=this.watch,snap=false}={}){
      if(!this._isFollowView()||!this.race)return false;
      let car=this.race.cars.find(c=>c.id===watch)||this.race.cars[0];if(!car)return false;
      // Advance the springs and the speed-sensitive lens up to the timing line
      // once. Letting either settle while the car drives away moves the view.
      const shot=this._finishShot(car.id);
      if(shot){
        if(this._finishAnchor?.shot===shot)return false;
        car={...car,distance:shot.distance??car.distance,speed:shot.speed??car.finishSpeed??car.speed,finished:true};
        this._finishAnchor={shot,car};
        if(!(seconds>0))snap=true;
      }else this._finishAnchor=null;
      let moved=this.mode==='follow-classic'?this._advanceClassicCamera(car,seconds,snap):this._advancePathCamera(car,seconds,snap);
      const lens=this._rearLens(car);
      const dt=Number.isFinite(seconds)?clamp(seconds,0,.25):0;
      // The lens and exit framing ease in display time, independent of playback.
      const immediate=snap || this.motionPreference?.matches;
      for(const key of ['amount','side','rise']){
        const responseSeconds = key === 'side' ? .48 : .22;
        const blend = immediate ? 1 : -Math.expm1(-dt / responseSeconds);
        const previous=lens[key], delta=lens.goal[key]-previous;
        if(!delta || !blend)continue;
        lens[key]=Math.abs(delta)<.00001?lens.goal[key]:previous+delta*blend;
        moved=true;
      }
      return moved;
    }
    _advancePathCamera(car,seconds,snap){
      if(!this._followState||this._followState.id!==car.id){this._followState=this._followGoal(car);return true;}
      const pose=this._followState;
      if(snap){
        const goal=this._followGoal(car);
        const changed=['x','y','z','eyeX','eyeY','eyeZ','eyeVelocity'].some(key=>Math.abs(goal[key]-pose[key])>1e-10);
        if(changed)this._followState=goal;return changed;
      }
      const dt=Number.isFinite(seconds)?clamp(seconds,0,.25):0;if(!dt)return false;
      // Only the filtered eye is displayed. Sample the terrain clearance once,
      // after the spring advances, including when the sightline turns across a bend.
      const goal=this._followAnchor(car);
      const before={...pose},travel=Math.abs(goal.distance-pose.distance)/dt,physicalSpeed=Math.max(0,Number(car.speed)||0);
      const playback=physicalSpeed>.5?travel/physicalSpeed:1,omega=10*Math.sqrt(clamp(playback,1,16));
      const moving=physicalSpeed>.5&&travel>1e-8,targetStep=moving?goal.goalEyeDistance-pose.goalEyeDistance:0,targetRate=targetStep/dt;
      const error=pose.eyeDistance-(goal.goalEyeDistance-targetStep)+2*targetRate/omega;
      const velocity=pose.eyeVelocity-targetRate,j=velocity+omega*error,decay=Math.exp(-omega*dt);
      // Exact critically damped spring for a linearly moving distance target;
      // elapsed time, not frame count, determines the trailing motion.
      pose.eyeDistance=pose.eyeDistance-error+targetStep+(error+j*dt)*decay;
      pose.eyeVelocity=targetRate+(velocity-omega*j*dt)*decay;
      for(const key of ['x','y','z','body','distance','trail','goalEyeDistance'])pose[key]=goal[key];
      if(Math.abs(pose.eyeDistance-goal.goalEyeDistance)<1e-6&&Math.abs(pose.eyeVelocity)<1e-5){pose.eyeDistance=goal.goalEyeDistance;pose.eyeVelocity=0;}
      this._followEye(car,pose);
      return ['x','y','z','eyeX','eyeY','eyeZ','eyeVelocity'].some(key=>Math.abs(pose[key]-before[key])>1e-10);
    }
    zoom(factor,anchor){
      if(!Number.isFinite(factor)||factor<=0)return;
      const before=anchor&&this._interactionCamera(),fixed=before&&this._groundPoint(anchor.x,anchor.y,before);
      this.zoomLevel=clamp(this.zoomLevel*factor,.20,this._isFollowView()?6:120);
      if(fixed){
        const after=this._interactionCamera(),moved=this._groundPoint(anchor.x,anchor.y,after);
        if(moved){this.panOffset.x+=fixed.x-moved.x;this.panOffset.y+=fixed.y-moved.y;}
      }
      this._changed();
    }
    _followCameraInfo(){
      if(!this._isFollowView()||!this.race)return null;
      const classic=this.mode==='follow-classic',camera=this._interactionCamera(),pose=classic?this._classicFollowState:this._followState;if(!camera||!pose)return null;
      return {positionMode:classic?'heading-orbit':'past-driven-path',verticalFovDegrees:2*Math.atan(this.height/(2*camera.f))*180/Math.PI,distanceM:camera.distance,trailDistanceM:classic?camera.distance*camera.cosPitch:pose.distance-pose.sampleDistance,eyeSafetyLiftM:classic?0:pose.eyeSafetyLiftM,
        pitchDegrees:camera.pitch*180/Math.PI,lookAheadM:this._speedLens.goal.lookAheadM,centerX:camera.cx/this.width,centerY:camera.cy/this.height,
        eye:{x:camera.target.x-camera.sinYaw*camera.distance*camera.cosPitch,y:camera.target.y+camera.cosYaw*camera.distance*camera.cosPitch,z:camera.target.z+camera.distance*camera.sinPitch},target:{...camera.target}};
    }
    getModelInfo(){
      const car=this.race?.cars.find(c=>c.id===this.watch)||this.race?.cars[0],asset=car&&root.ManufacturerModels?.get(car.vehicleId);
      if(car&&root.ManufacturerModels?.isLoading(car.vehicleId))return {kind:'loading',label:'정밀 3D 외형 불러오는 중…'};
      if(asset&&(this.surfaceRenderer?.available||asset.fallbackPrimitives))return {kind:asset.source.kind,label:asset.source.label+(this.surfaceRenderer?.available?'':' · 저해상도 외형'),triangles:this.surfaceRenderer?.available?asset.triangles:asset.fallbackPrimitives.reduce((n,p)=>n+p.indices.length/3,0),url:asset.source.url,license:asset.source.license,licenseUrl:asset.source.licenseUrl};
      if(car&&root.ManufacturerModels?.requiresAsset(car.vehicleId))return {kind:'unavailable',label:'3D 외형을 불러오지 못했습니다. 화면의 다시 불러오기를 눌러 주세요.'};
      return {kind:'photo-reference',label:'제조사 사진·제원 기반 외형'};
    }
    getState(){const source=this.getModelInfo(),appearance={'manufacturer-mesh':'manufacturer-geometry','dealer-mesh':'dealer-geometry','community-mesh':'community-geometry','photo-reconstruction':'photo-reconstructed-geometry',loading:'loading',unavailable:'unavailable'}[source.kind]||'manufacturer-reference-meshes';return {renderer:'perspective-mesh',surfaceRenderer:this.surfaceRenderer?.available?'webgl-smooth':'canvas2d',terrainRenderer:this.terrainRenderer?.kind||'canvas-painter',terrain:this.terrainGeometry?.stats||null,skidmarks:this.skidmarks?.stats||null,threeDimensional:true,mode:this.mode,interactionMode:this.interactionMode,pan:{...this.panOffset},yaw:this._isFollowView()?this.followYaw:this.yaw,pitch:this.pitch,zoom:this.zoomLevel,followCamera:this._followCameraInfo(),metresPerUnit:1,elevationExaggeration:this.elevationScale,sceneVisibility:this.terrainRenderer?.sceneStats||null,carModels:root.TrackRace?.VEHICLES?.length||Object.keys(MODELS).length,carAppearance:appearance,modelSource:source,markerPositions:this.markerPositions.map(p=>({id:p.id,x:Math.round(p.x),y:Math.round(p.y),labelVisible:!!p.labelVisible}))};}
    destroy(){for(const [type,fn,opts]of this.listeners)this.canvas.removeEventListener(type,fn,opts);this.listeners=[];this.pointers.clear();this.meshCache.clear();this.surfaceRenderer?.dispose();this.terrainRenderer?.dispose();}
    _makeRoad(){
      this.roadFaces=[];this.supports=[];this.roadEdgeStyle=null;this.skidmarks=null;if(!this.race)return;
      const track=this.displayTrack,pts=track.points,n=pts.length,step=n>1300?2:1;
      const builder=root.CircuitRoad||(typeof require==='function'?require('./circuit-road.js'):null);
      this.roadSourceTrack=track;this.roadGeometry=builder?.build(track)||null;
      const edges=this.roadGeometry?.edges||[];
      const half=track.width/2,curb=Math.min(1.1,track.width*.065),datum=(track.elevationMin||0)-4;
      if(this.roadGeometry)this.displayTrack={...track,points:this.roadGeometry.points};
      else for(let i=0;i<n;i+=step){
        const a=pts[(i-1+n)%n],b=pts[(i+1)%n],p=pts[i],l=Math.hypot(b.x-a.x,b.y-a.y)||1,nx=-(b.y-a.y)/l,ny=(b.x-a.x)/l;
        const at=(d,z=0)=>point(p.x+nx*d,p.y+ny*d,(p.z||0)+z);
        edges.push({left:at(-half),right:at(half),outerLeft:at(-half-curb),outerRight:at(half+curb),p,index:i,s:i*(track.centerlineSpacing||track.spacing)});
      }
      const edgeModule=root.RoadEdgeStyle||(typeof require==='function'?require('./road-edge-style.js'):null);
      const edgeStyle=edgeModule?.compile(root.TrackEnvironmentData?.[track.id]?.metadata,track.centerlineLength||track.length);
      this.roadEdgeStyle=edgeStyle;
      const roadFill=edgeStyle?.roadSurfaceColor||'#465250';
      const curbColor=s=>{const stripe=Math.floor(s/(edgeStyle?.curbBlockLengthM||8))%2;return edgeStyle?.curbColors?edgeStyle.curbColors[stripe?1:0]:stripe?(track.id==='spa'?'#dec847':'#f0ecdf'):'#ba6759';};
      const blend=(inner,outer,t)=>point(inner.x+(outer.x-inner.x)*t,inner.y+(outer.y-inner.y)*t,inner.z+(outer.z-inner.z)*t);
      const addEdge=(a,b,side,endS,split=true)=>{
        if(split){
          const cuts=edgeStyle?.splits(a.s,endS,side)||[];
          if(cuts.length){
            let previous=a;
            for(const s of [...cuts,endS]){
              const fraction=(s-a.s)/(endS-a.s),next=s===endS?b:{s};
              if(next!==b)for(const key of ['left','right','outerLeft','outerRight'])next[key]=blend(a[key],b[key],fraction);
              addEdge(previous,next,side,s,false);previous=next;
            }
            return;
          }
        }
        const left=side==='left',innerA=left?a.left:a.right,innerB=left?b.left:b.right,outerA=left?a.outerLeft:a.outerRight,outerB=left?b.outerLeft:b.outerRight;
        const face=(iA,iB,oA,oB,fill,kind)=>{
          const strip={vertices:left?[oA,oB,iB,iA]:[iA,iB,oB,oA],fill,road:true};
          if(kind)strip.kind=kind;
          this.roadFaces.push(strip);
        };
        const style=edgeStyle?.styleAt(a.s,side)||'curb';
        if(style==='white-line'){
          // Partition the original strip: no coplanar overlay, height lift or
          // change to the road/terrain boundary. The inner 12 cm is paint.
          const fraction=Math.min(1,.12/curb),midA=blend(innerA,outerA,fraction),midB=blend(innerB,outerB,fraction);
          face(innerA,innerB,midA,midB,'#edf0e5');face(midA,midB,outerA,outerB,roadFill,'road-asphalt-edge');
        }else if(style==='curb'&&edgeStyle?.splitCurbBlocks){
          // Paint block boundaries along the existing longitudinal edges. No
          // extra centreline sampling moves the asphalt or terrain boundary.
          const band=edgeStyle.bandAt((a.s+endS)*.5,side),block=band?.blockLengthM||edgeStyle.curbBlockLengthM,origin=band?.redBlockStartM||0,span=endS-a.s,cuts=[];
          for(let s=origin+(Math.floor((a.s-origin+1e-9)/block)+1)*block;s<endS-1e-9;s+=block)cuts.push((s-a.s)/span);
          cuts.push(1);let start=0,iA=innerA,oA=outerA;
          for(const end of cuts){const iB=end===1?innerB:blend(innerA,innerB,end),oB=end===1?outerB:blend(outerA,outerB,end);
            const middle=a.s+span*(start+end)*.5,index=((Math.floor((middle-origin)/block)%2)+2)%2;
            face(iA,iB,oA,oB,band&&edgeStyle.curbColors?edgeStyle.curbColors[index]:curbColor(middle));start=end;iA=iB;oA=oB;
          }
        }else if(style==='asphalt')face(innerA,innerB,outerA,outerB,roadFill,'road-asphalt-edge');
        else face(innerA,innerB,outerA,outerB,style==='grass'?'#829569':curbColor(a.s));
      };
      for(let i=0;i<edges.length;i++){
        const a=edges[i],b=edges[(i+1)%edges.length],endS=i+1<edges.length?b.s:track.centerlineLength||track.length;
        if(i===0||Math.floor(a.s/120)>Math.floor(edges[i-1].s/120))this.supports.push([point(a.p.x,a.p.y,datum),point(a.p.x,a.p.y,a.p.z||0)]);
        const bands=this.roadGeometry?.pavementBands(a,b)||[[a.left,b.left,b.right,a.right]];
        for(const vertices of bands)this.roadFaces.push({vertices,fill:roadFill,stroke:roadFill,width:.55,road:true,kind:'road-asphalt'});
        addEdge(a,b,'left',endS);addEdge(a,b,'right',endS);
      }
      this.roadEdges=edges;this.datum=datum;
      const asphalt=this.roadFaces;
      const markings=root.RoadMarkings||(typeof require==='function'?require('./road-markings.js'):null);
      const painted=markings?.apply(this.roadFaces,{...this.roadGeometry,length:track.centerlineLength||track.length},root.TrackEnvironmentData?.[track.id]?.metadata,track.width);
      if(painted){this.roadFaces=painted.faces;this.roadMarkingStats=painted.stats;}else this.roadMarkingStats=null;
      const rubber=root.RoadSkidmarks||(typeof require==='function'?require('./road-skidmarks.js'):null);
      this.skidmarks=rubber?.build(asphalt,this.roadGeometry,{length:track.centerlineLength||track.length,width:track.width,id:track.id,protectedFaces:this.roadFaces.filter(f=>f.kind==='road-marking'||f.kind==='road-concrete'||f.kind==='road-artwork')})||null;
      if(this.skidmarks?.faces.length)this.roadFaces.push(...this.skidmarks.faces);
    }
    _makeContextGround(){
      this.contextGround=[];this.terrainGeometry=null;this._drapedFeatures=new Set();if(!this.race||!this.environment&&!this.pits)return;
      // User-requested default grass fills unclassified ground. Its height and
      // material are illustrative; photographed land cover is drawn above it.
      const road=this.race.track.bounds,pit=this.pits?.bounds,b={minX:Math.min(road.minX,pit?.minX??road.minX),maxX:Math.max(road.maxX,pit?.maxX??road.maxX),minY:Math.min(road.minY,pit?.minY??road.minY),maxY:Math.max(road.maxY,pit?.maxY??road.maxY)};
      const gridAnchor=this.reliefField?{x:b.minX-180,y:b.minY-180}:null;
      if(this.reliefField){const g=this.reliefField.bounds;b.minX=Math.min(b.minX,g.minX+180);b.maxX=Math.max(b.maxX,g.maxX-180);b.minY=Math.min(b.minY,g.minY+180);b.maxY=Math.max(b.maxY,g.maxY-180);}
      b.width=b.maxX-b.minX;b.height=b.maxY-b.minY;
      if(root.CircuitTerrain){
        const options={bounds:b,groundHeight:this.environment?.groundHeight||this.pits.groundHeight,gradedShoulder:this.environment?.source?.gradedShoulder===true};
        if(this.reliefField?.hasCrossSections){
          // Retain the measured slope on both sides. The short transition
          // accommodates horizontal registration error at the outer kerb.
          Object.assign(options,{gridAnchor,groundHeight:this.reliefField.sample,gradedShoulder:true,measuredShoulder:true,reliefRoadBlendM:4});
        }else if(this.reliefField){
          Object.assign(options,{gridAnchor,relief:(x,y,z)=>this.pits?.contains(x,y,100)?0:this.reliefField.delta(x,y,z),reliefRoadBlendM:40});
        }
        let baked;
        if(this.race.track.id==='de-20832' && this.elevationScale===1){
          baked=root.NordschleifeTerrainMesh;
          if(!baked && typeof require==='function') baked=require('./data/terrain/de-20832-mesh.js');
        }
        this.terrainGeometry=baked?root.CircuitTerrain.unpack(baked,root.TrackEnvironmentData?.[this.displayTrack.id]?.railGrades):root.CircuitTerrain.build(this.displayTrack,this.roadEdges,options);
        this.contextGround=this.terrainGeometry.faces;
        const groundColor=this.roadEdgeStyle?.defaultGroundColor;
        const landCoverColor=this.environment?.baseTerrainColor;
        if(groundColor||landCoverColor)this.contextGround=this.contextGround.map(f=>{
          if(f.kind!=='context-ground'&&f.kind!=='terrain-bank')return f;
          const landCover=landCoverColor?.(f.center.x,f.center.y),fill=landCover||groundColor;
          return fill?{...f,fill,landCover,...(f.stroke?{stroke:fill}:{})}:f;
        });
        const overlays=this.environment?.terrainOverlays;
        if(overlays?.length&&root.CircuitTerrain.paintSurface){
          // Paint on the exact ground triangles. An independently triangulated
          // paved sheet can intersect undulating terrain and expose grass shards.
          this.contextGround=root.CircuitTerrain.paintSurface(this.contextGround,overlays);
          this._drapedFeatures=new Set(overlays.map(f=>f.featureId));
        }
        return;
      }
      const cell=clamp(Math.max(b.width,b.height)/64,24,55),margin=180,ground=this.environment?.groundHeight||this.pits.groundHeight;
      const nx=Math.ceil((b.width+2*margin)/cell),ny=Math.ceil((b.height+2*margin)/cell),vertices=[];
      for(let j=0;j<=ny;j++){const row=[];for(let i=0;i<=nx;i++){const x=b.minX-margin+i*cell,y=b.minY-margin+j*cell;row.push(point(x,y,ground(x,y)-.22));}vertices.push(row);}
      for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const a=vertices[j][i],b=vertices[j][i+1],c=vertices[j+1][i+1],d=vertices[j+1][i];
        for(const points of [[a,b,c],[a,c,d]])this.contextGround.push({kind:'context-ground',vertices:points,fill:'#829569',stroke:'#829569',width:.7,center:{x:(a.x+c.x)/2,y:(a.y+c.y)/2}});
      }
    }
    _kickMotion(car){
      return this.motionPreference?.matches ? null : START_CUES?.motion(this.race,car);
    }
    _camera(watch){
      const shot=this._finishShot(watch.id);
      if(shot&&this._isFollowView()){
        // A redraw (including a manual time step) may precede the next RAF.
        if(this._finishAnchor?.shot!==shot)this.advanceCamera(0,{watch:watch.id,snap:true});
        watch=this._finishAnchor.car;
      }
      const track=this.displayTrack||this.race.track,b=track.bounds,classic=this.mode==='follow-classic',lens=REAR_LENSES[this.mode];
      // Reserve space for the car with the base lens. Reframing the eye at
      // every speed would cancel the optical change on narrow screens.
      const baseF=lens?focalPixels(this.height,lens.baseFov):this.height*1.15;
      let target={x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,z:((track.elevationMin||0)+(track.elevationMax||0))/2};
      let distance=Math.max(b.width*baseF/(this.width*.67),b.height*baseF/(this.height*.63),Math.hypot(b.width,b.height)*.70)+(track.elevationMax-track.elevationMin||0)*.7;
      let yaw=this.yaw,pitch=this.pitch;
      if(this.mode==='follow'){
        const p=this._followPose(watch);target={x:p.x,y:p.y,z:p.z};
        const horizontal=Math.max(.5,Math.hypot(p.x-p.eyeX,p.y-p.eyeY)),vertical=p.eyeZ-p.z;
        distance=Math.hypot(horizontal,vertical);yaw=p.heading+Math.PI/2+this.followYaw;pitch=clamp(Math.atan2(vertical,horizontal)+this.pitch,-.65,Math.PI/2-.008);
      }
      if(classic){
        const p=this._classicFollowPose(watch);target={x:p.x,y:p.y,z:p.z};
        distance=Math.max(6.6,((watch.spec?.lengthMm||4800)/1000)*1.72,((watch.spec?.widthMm||1850)/1000)*baseF/Math.max(105,Math.min(190,this.width*.36)));yaw=p.heading+Math.PI/2+this.followYaw;
      }
      if(this.mode==='eau-rouge'&&this.landmark){target={...this.landmark.target};distance=this.landmark.distance;}
      if(this.mode==='pits'&&this.pits?.focus){target={...this.pits.focus.target};distance=this.pits.focus.distance*Math.max(1,this.height/this.width*1.25);}
      target.x+=this.panOffset.x;target.y+=this.panOffset.y;target.z+=this.panOffset.z;
      const lag=lens ? this._kickMotion(watch)?.lag || 0 : 0;
      if(classic)distance+=Math.min(.68,distance*.07)*lag;
      const camera=this._createCamera(target,distance/this.zoomLevel,yaw,pitch,baseF,this.width/2,this.height*(lens ? .64 : .49));
      if(lens){
        const pose=classic?this._classicFollowState:this._followState;
        const focus=this._rearLens(watch);
        if(!this.motionPreference?.matches){
          camera.f=focalPixels(this.height,lens.baseFov+(lens.fastFov-lens.baseFov)*focus.amount);
          camera.f*=1-.042*lag;
          // Keep the eye on the rig and give the exit side more of the frame.
          const weight=Math.max(0,Math.cos(this.followYaw))**4*Math.cos(pitch);
          if(weight>0 && pose.body && (focus.side || focus.rise)){
            const box=rearBodyBounds(watch.spec,pose,camera);
            if(box){
              const lateralRoom=focus.side>0?camera.cx+box.minX:this.width-camera.cx-box.maxX;
              const verticalRoom=focus.rise>0?this.height-camera.cy-box.maxY:camera.cy+box.minY;
              const lateralPixels=Math.min(Math.abs(focus.side)*this.width*weight, Math.max(0,lateralRoom-12));
              camera.cx-=Math.sign(focus.side)*lateralPixels;
              const verticalLimit=Math.min(this.height*.09,verticalRoom-12);
              if(verticalLimit>0)camera.cy+=verticalLimit*Math.tanh(focus.rise*camera.f*weight/verticalLimit);
            }
          }
        }
      }
      return camera;
    }
    _createCamera(target,distance,yaw,pitch,f,cx,cy){return {target,distance,yaw,pitch,f,cx,cy,cosYaw:Math.cos(yaw),sinYaw:Math.sin(yaw),cosPitch:Math.cos(pitch),sinPitch:Math.sin(pitch)};}
    _project(p,camera){
      const dx=p.x-camera.target.x,dy=p.y-camera.target.y,dz=p.z-camera.target.z;
      const horizontal=-dx*camera.sinYaw+dy*camera.cosYaw,depth=camera.distance-horizontal*camera.cosPitch-dz*camera.sinPitch;
      if(depth<Math.max(.3,camera.distance*.018))return null;
      return {x:camera.cx+(dx*camera.cosYaw+dy*camera.sinYaw)*camera.f/depth,y:camera.cy+(horizontal*camera.sinPitch-dz*camera.cosPitch)*camera.f/depth,depth,scale:camera.f/depth};
    }
    _queueWorldFaces(faces,camera,queue,outline=false){
      if(!faces?.length)return;
      const builder=root.WorldFaceBatches||(typeof require==='function'?require('./world-face-batches.js'):null);
      const enqueue=face=>this._queue(face,camera,queue,outline ? .55 : 0);
      if(!builder){for(const face of faces)enqueue(face);return;}
      this._worldFaceBatches??=new WeakMap();
      let batches=this._worldFaceBatches.get(faces);
      if(!batches||batches.stats.faces!==faces.length){batches=builder.build(faces);this._worldFaceBatches.set(faces,batches);}
      for(const face of batches.query(camera,this.width,this.height))enqueue(face);
    }
    _queue(face,camera,queue,outlineWidth=0){
      if(face.vertices.length<3)return;
      // Asphalt/curbs are top surfaces, not a two-sided ribbon. Their underside
      // is concealed by the conforming earth beneath them, never painted road.
      if(face.road||face.topSurface){
        const [a,b,c]=face.vertices,u={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},v={x:c.x-a.x,y:c.y-a.y,z:c.z-a.z};
        let nx=u.y*v.z-u.z*v.y,ny=u.z*v.x-u.x*v.z,nz=u.x*v.y-u.y*v.x;
        if(nz<0){nx=-nx;ny=-ny;nz=-nz;}
        const eye={x:camera.target.x-camera.sinYaw*camera.cosPitch*camera.distance,y:camera.target.y+camera.cosYaw*camera.cosPitch*camera.distance,z:camera.target.z+camera.sinPitch*camera.distance};
        if(nx*(eye.x-a.x)+ny*(eye.y-a.y)+nz*(eye.z-a.z)<=0)return;
      }
      // Clip at the eye plane instead of discarding an entire roadside polygon
      // as one of its corners passes behind the camera.
      const near=Math.max(.3,camera.distance*.018)+.001;
      const depth=v=>camera.distance-(-(v.x-camera.target.x)*camera.sinYaw+(v.y-camera.target.y)*camera.cosYaw)*camera.cosPitch-(v.z-camera.target.z)*camera.sinPitch;
      const vertices=face.vertices,firstDepth=depth(vertices[0]);
      let clipped=vertices,da=firstDepth;
      for(let i=0;i<vertices.length;i++){
        const a=vertices[i],b=vertices[(i+1)%vertices.length],db=i+1===vertices.length?firstDepth:depth(b);
        if(clipped===vertices&&(da<near||db<near))clipped=vertices.slice(0,i);
        if(clipped!==vertices){
          if(da>=near)clipped.push(a);
          if((da>=near)!==(db>=near)){
            const t=(near-da)/(db-da);
            clipped.push(point(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t));
          }
        }
        da=db;
      }
      if(clipped.length<3)return;
      const p=clipped.map(v=>this._project(v,camera));if(p.some(v=>!v))return;
      if(p.every(v=>v.x<-20)||p.every(v=>v.x>this.width+20)||p.every(v=>v.y<-20)||p.every(v=>v.y>this.height+20))return;
      const projected={points:p,depth:p.reduce((s,v)=>s+v.depth,0)/p.length,fill:face.fill,stroke:outlineWidth?face.fill:face.stroke,width:outlineWidth||face.width||.5,priority:face.priority||0};
      if(face.kind&&root.SceneryMaterials){
        const mapping=root.SceneryMaterials.mappingFor(face);
        if(mapping)root.TerrainSurfaces?.attachMapping(projected,clipped,mapping);
      }
      queue.push(projected);
    }
    _paint(queue){
      const ctx=this.ctx;queue.sort((a,b)=>b.depth-a.depth||a.priority-b.priority);
      for(const face of queue){ctx.beginPath();face.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));if(face.points.length>2)ctx.closePath();
        if(face.fill){ctx.fillStyle=face.fill;ctx.fill();}
        if(face.stroke){ctx.strokeStyle=face.stroke;ctx.lineWidth=face.width;ctx.stroke();}
      }
    }
    _paintWorld(queue,camera,useStatic=false,subjectFar=0,present=true){
      if(!this.terrainRenderer&&root.TerrainSurfaces)this.terrainRenderer=new root.TerrainSurfaces();
      if(this.terrainRenderer){
        // Keep the subject of the trackside camera and the nearest 90 m clear.
        const hazeStart=this._hasAtmosphere()?Math.max(90,camera.distance+15):0;
        const options={camera,surface:this.race?.surface,sun:roadSun,showShadows:this._isFollowView(),hazeStart,subjectFar};
        const layer=useStatic
          ?this.terrainRenderer.renderScene(this._staticWorldScene,camera,queue,this.width,this.height,this.dpr,options)
          :this.terrainRenderer.render(queue,this.width,this.height,this.dpr,options);
        if(present)this.ctx.drawImage(layer,0,0,this.width,this.height);return layer;
      }
      this._paint(queue);
    }
    _line(vertices,camera,color,width,dashed){
      const ctx=this.ctx;ctx.beginPath();let drawing=false;
      for(const v of vertices){const p=this._project(v,camera);if(!p){drawing=false;continue;}if(!drawing){ctx.moveTo(p.x,p.y);drawing=true;}else ctx.lineTo(p.x,p.y);}
      ctx.strokeStyle=color;ctx.lineWidth=width;if(dashed)ctx.setLineDash(dashed);ctx.stroke();ctx.setLineDash([]);
    }
    getPaintInfo(car){
      if(!car)return null;
      const id=car.vehicleId||car.spec?.id,index=car.index??car.id??0;
      const selected=this.paintChoices?.get(id+'|'+index);
      const variant=car.entrant?.variantId||car.spec;
      return PAINTS?.get(id,variant).find(p=>p.id===selected)||PAINTS?.choose(id,index,variant)||null;
    }
    setPaint(car,paintId){
      if(!car||!PAINTS?.get(car.vehicleId,car.entrant?.variantId||car.spec).some(p=>p.id===paintId))return false;
      if(!this.paintChoices)this.paintChoices=new Map();
      this.paintChoices.set(car.vehicleId+'|'+(car.index??car.id??0),paintId);this._changed();return true;
    }
    _mesh(car){
      const finishes=['#d9dcdb','#526573','#8c979e','#303a46','#776a63','#8a3f43','#6b7770','#b3b0a7'];
      const id=car.vehicleId||car.spec?.id||'g80',spec=car.spec||root.CircuitVehicleSpecs?.[id]||root.VehicleSpecs?.[id]||{},asset=root.ManufacturerModels?.get(id)||null,finish=this.getPaintInfo(car)||asset?.paintReference||null,paint=finish?.hex||finishes[(car.index??car.id??0)%finishes.length],key=[id,finish?.id,paint,spec.variantId,spec.lengthMm,spec.heightMm,spec.widthMm,spec.wheelbaseMm,spec.frontTireRadiusMm,spec.rearTireRadiusMm,spec.wheelInches].join('|');
      // An empty/procedural mesh may have been drawn while its asset loaded.
      // Refresh by source identity even if the race changed before completion.
      const cached=this.meshCache.get(key);
      if(cached&&(cached.sourceAsset||cached.manufacturer||null)!==asset)this.meshCache.delete(key);
      if(!this.meshCache.has(key)){
        const mesh=root.ManufacturerModels?.create(id,spec,paint)||(root.ManufacturerModels?.requiresAsset(id)?{length:spec.lengthMm/1000,width:spec.widthMm/1000,height:spec.heightMm/1000,faces:[],metadata:{id}}:root.VehicleMeshes?root.VehicleMeshes.create(id,spec,paint):vehicleMesh(id,spec,paint));
        mesh.paintFinish=finish;this.meshCache.set(key,mesh);
      }
      return this.meshCache.get(key);
    }
    getPatrolInfo(){
      const car=this._displayCar();
      if(car?.vehicleId!=='g70')return [];
      const mesh=this._mesh(car),state=root.G70PatrolLights?.sample(this._displayRace(),car,mesh);
      return [{id:car.id,paint:mesh.paint,active:!!state,red:!!state?.red,blue:!!state?.blue}];
    }
    getBrakeInfo(){
      const car=this._displayCar();
      return car?[{id:car.id,vehicleId:car.vehicleId,active:!!car.brakeLightState?.on,intensity:car.brakeLightState?.intensity||0,brakeForceN:car.serviceBrakeForceN||0}]:[];
    }
    _drawVehicle({car,mesh,position},camera,restoreWorld){
      if(car.id!==this.watch)return;
      const projected=this._project(point(position.x,position.y,position.elevation||0),camera),queue=[];
      const world=this.terrainRenderer?.frameDepth?.camera===camera?this.terrainRenderer:null;
      if((!world||world.available)&&(!projected||mesh.length*projected.scale>=9)){
        if(!this.surfaceRenderer&&root.VehicleSurfaces)this.surfaceRenderer=new root.VehicleSurfaces(()=>this._changed(),lighting,this.terrainRenderer);
        const effect=root.G70PatrolLights?.create(this._displayRace(),car,mesh);
        const turnSignal=this.surfaceRenderer?.available&&TURN_SIGNALS?.create(car,mesh,true);
        const shared=world&&world===this.surfaceRenderer?.worldSurface;
        const attempted=shared&&this.surfaceRenderer.available;
        const layer=(!world||shared)&&this.surfaceRenderer?.render([{car,mesh,position,selected:true,effect,turnSignal}],camera,this.width,this.height,this.dpr,shared?world.frameDepth:null);
        if(layer){
          if(!world){this._queueVehicleShadow(mesh,position,camera,queue,false);this._paint(queue);}
          this.ctx.drawImage(layer,0,0,this.width,this.height);return;
        }
        // An allocation failure can occur after some native triangles have
        // written depth. Rebuild just this failed frame before the fallback.
        if(attempted)restoreWorld?.();
      }
      this._carFaces(car,position,camera,queue,true,!world);
      if(world)this.ctx.drawImage(world.renderVehicleFaces(queue,this.width,this.height),0,0,this.width,this.height);
      else this._paint(queue);
    }
    _queueVehicleShadow(mesh,p,camera,queue,distant){
      const c=Math.cos(p.angle||0),s=Math.sin(p.angle||0);
      const along=-SUN_EAST*c-SUN_SOUTH*s,across=SUN_EAST*s-SUN_SOUTH*c;
      const world=Number.isFinite(p.z);
      const height=world?(mesh.height??mesh.width*.8):0;
      const surface=(q,seed)=>root.DrivingPose?.surfaceAt?.(this.roadGeometry,q,seed);
      // Inset models have no world z. Their neutral shadow stays on the preview floor.
      const entry=p.pathKind==='entry'&&this.entryScene;
      const center=world&&!distant&&!entry?surface(p):null;
      const ground=(dx,dy)=>{
        const q=point(p.x+dx,p.y+dy,(p.elevation??p.z??0)+(dx*c+dy*s)*(p.grade||0));
        const support=center&&surface({...q,angle:p.angle},center.s);
        q.z=(entry?entry.surface(q.x,q.y,q.z).z:support?.z??q.z)+.025;
        return q;
      };
      const cast=[],contact=[];
      const halfLength=mesh.length*(distant?.5:.51),halfWidth=mesh.width*(distant?.53:.62);
      const castScale=distant?1:1.08;
      for(const [u,v] of distant?DISTANT_SHADOW:SHADOW_RING){
        const x=u*halfLength,y=v*halfWidth,dx=x*c-y*s,dy=x*s+y*c;
        // The edge facing the sun remains under the body. The opposite edge stretches outward.
        const reach=height*(distant?.25:.55*(1+u*along+v*across));
        cast.push(ground(dx*castScale-reach*SUN_EAST,dy*castScale-reach*SUN_SOUTH));
        if(!distant)contact.push(ground(dx*.94,dy*.94));
      }
      this._queue({kind:'vehicle-cast-shadow',vertices:cast,fill:'rgba(44,37,52,.17)'},camera,queue);
      if(contact.length)this._queue({kind:'vehicle-contact-shadow',vertices:contact,fill:'rgba(23,28,34,.22)'},camera,queue);
    }
    _carFaces(car,position,camera,queue,selected=false,includeShadow=true){
      const mesh=this._mesh(car),angle=position.angle||0,c=Math.cos(angle),s=Math.sin(angle),grade=Math.atan(position.grade||0),cg=Math.cos(grade),sg=Math.sin(grade);
      const cr=Math.cos(position.roll||0),sr=Math.sin(position.roll||0);
      const transform=v=>{const y=v.y*cr-v.z*sr,z=v.y*sr+v.z*cr,x=v.x*cg-z*sg;return point(position.x+x*c-y*s,position.y+x*s+y*c,(position.elevation||0)+v.x*sg+z*cg+.05);};
      if(includeShadow)this._queueVehicleShadow(mesh,position,camera,queue,true);
      const apparent=this._project(point(position.x,position.y,position.elevation||0),camera);
      if(apparent&&mesh.length*apparent.scale<9){
        this._queue({vertices:[point(-mesh.length*.5,-mesh.width*.40,.5),point(mesh.length*.45,-mesh.width*.42,.5),point(mesh.length*.5,0,.5),point(mesh.length*.45,mesh.width*.42,.5),point(-mesh.length*.5,mesh.width*.40,.5)].map(transform),fill:car.color||'#aacbb9'},camera,queue);
        if(mesh.length*apparent.scale>=4 && selected && car.id===this.watch){
          for(const lamp of TURN_SIGNALS?.distantFaces(car,mesh)||[]){
            this._queue({...lamp,fill:'#ffb52b',vertices:lamp.vertices.map(transform),stroke:'#ffb52b',width:.6,priority:1},camera,queue);
          }
        }
        return mesh;
      }
      root.VehicleWheels?.prepareFaces(mesh);
      const effect=selected&&car.id===this.watch?root.G70PatrolLights?.create(this._displayRace(),car,mesh):null;
      const eye=lighting&&camera.target?point(camera.target.x-camera.sinYaw*camera.cosPitch*camera.distance,
        camera.target.y+camera.cosYaw*camera.cosPitch*camera.distance,camera.target.z+camera.sinPitch*camera.distance):null;
      const signal=selected&&car.id===this.watch?TURN_SIGNALS?.create(car,mesh,false):null;
      const turnSide=signal?TURN_SIGNALS.activeSide(car):0;
      const turnStage=turnSide?TURN_SIGNALS.activeStage(car):0;
      const faces=effect||signal?mesh.faces.concat(effect?.faces||[],signal?.faces||[]):mesh.faces;
      for(const face of faces){
        const brake=face.brakeLight?(root.VehicleBrakeLights?.intensity?.(car,face.brakeLight)??clamp(car.brakeLightState?.intensity||0,0,1)):0;
        const brakeOnlyOverlay=face.brakeLight?.overlay&&!face.brakeLight.position&&!face.brakeLight.restingLens;
        const turning=turnSide&&face.turnSide===turnSide&&!(face.turnStage>turnStage);
        if(brakeOnlyOverlay&&!brake&&!turning)continue;
        const wheel=face.wheel&&root.VehicleWheels?.localWheel(mesh,face.wheel),spin=wheel?root.VehicleWheels.angle(mesh,face.wheel,car):0;
        const spring=!face.wheel&&!face.unsprung&&position.suspension;
        const vertices=(turning&&face.turnVertices||face.vertices).map(v=>{
          if(spin)v=root.VehicleWheels.rotate(v,wheel,spin,face.wheel.space==='mesh'?undefined:mesh.modelScale);
          if(spring){
            const dz=v.z-.35;
            v={x:v.x*spring.cos-dz*spring.sin,y:v.y,z:.35+v.x*spring.sin+dz*spring.cos+spring.heave};
          }
          return transform(v);
        });let fill=face.fill;
        // Reference meshes include physical trim ribbons. Skip their duplicate
        // stroke-only representation, and seal antialiased polygon seams below.
        if(root.VehicleMeshes&&!fill)continue;
        if(lighting&&(face.material==='paint'||face.material==='glass'||face.material==='gloss-black'||face.material==='polished-chrome')&&!face.brakeLight)fill=lighting.shadeVehicle(fill,face.material,vertices,eye,mesh.paintFinish);
        if(face.brakeLight?.restScale!==undefined&&face.brakeLight.restScale!==1&&/^#[0-9a-f]{6}$/i.test(fill||'')){
          const n=parseInt(fill.slice(1),16),scale=face.brakeLight.restScale;
          fill='#'+[n>>16&255,n>>8&255,n&255].map(c=>Math.round(c*scale).toString(16).padStart(2,'0')).join('');
        }
        if(brake){
          const base=parseInt(String(fill).replace('#',''),16),amount=brake*.94;
          const target=face.brakeLight.tint?face.brakeLight.tint.map(c=>c*255):face.brakeLight.boost?[255,46,15]:[255,14,6];
          const channels=[base>>16&255,base>>8&255,base&255].map((value,i)=>Math.round(value*(1-amount)+target[i]*amount));
          fill='rgba('+channels.join(',')+','+(brakeOnlyOverlay?brake:1)+')';
        }
        if(turning)fill=face.turnFill||'#ffb52b';
        this._queue({...face,fill,vertices,stroke:face.stroke||(fill?fill:undefined),width:face.stroke?face.width:.6,priority:selected?1:0},camera,queue);
      }
      return mesh;
    }
    _sunset(camera,horizon){
      const ctx = this.ctx, w = this.width, f = camera.f;
      const sky = ctx.createLinearGradient(0, horizon - .56 * f, 0, horizon);
      sky.addColorStop(0, '#8598bd'); sky.addColorStop(.38, '#b7acc5');
      sky.addColorStop(.70, '#ecbaac'); sky.addColorStop(.91, '#ffd39c'); sky.addColorStop(1, '#ffe7bb');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, horizon);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, horizon); ctx.clip();
      const sun = projectSun(camera);
      if (sun) {
        const glowRadius = .47 * sun.scale;
        if (sun.x > -glowRadius && sun.x < w + glowRadius && sun.y > -glowRadius) {
          this.sunSprites ||= createSunSprites(this.canvas.ownerDocument);
          ctx.drawImage(this.sunSprites, 0, 0, 128, 128, sun.x - glowRadius, sun.y - glowRadius, glowRadius * 2, glowRadius * 2);
          ctx.fillStyle = '#fff5d2'; ctx.beginPath(); ctx.arc(sun.x, sun.y, .014 * sun.scale, 0, TAU); ctx.fill();
        }
      }
      if (this.clouds?.complete && this.clouds.naturalWidth) {
        // Two seamless repeats per revolution; race time keeps the wind still when paused.
        const tileWidth = Math.PI * f, tileHeight = tileWidth * this.clouds.naturalHeight / this.clouds.naturalWidth;
        const offset = camera.cx - (camera.yaw - this._displayRace().time * .0013) * f;
        const start = ((offset % tileWidth) + tileWidth) % tileWidth - tileWidth;
        const top = horizon - .10 * f - tileHeight;
        for (let x = start; x < w; x += tileWidth) ctx.drawImage(this.clouds, x, top, tileWidth, tileHeight);
      }
      ctx.restore();
      if (!sun || !this._isFollowView()) return null;
      const margin = Math.min(sun.x, w - sun.x, sun.y, this.height - sun.y);
      if (margin <= 0) return null;
      sun.strength = clamp(margin / (.13 * this.height), 0, 1);
      return sun;
    }
    _drawVisibleFlare(sun,world,queue){
      if(!world){
        // The standalone Canvas painter already has clipped screen polygons.
        // Measure transmission through faces covering the centre of the disc.
        let transmission=1;
        for(const {points,fill} of queue){
          if(!fill)continue;
          let inside=false;
          for(let i=0,j=points.length-1;i<points.length;j=i++){
            const a=points[i],b=points[j];
            if((a.y>sun.y)!==(b.y>sun.y)&&sun.x<(b.x-a.x)*(sun.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
          }
          if(!inside)continue;
          const rgba=/^rgba\([^,]+,[^,]+,[^,]+,\s*([.\d]+)\s*\)$/i.exec(fill);
          if(!rgba)return;
          transmission*=1-clamp(Number(rgba[1]),0,1);
          if(transmission<=0)return;
        }
        this._lensFlare({...sun,strength:sun.strength*transmission});
        return;
      }
      // Reduce the world alpha across the centre of the solar disc to one
      // coverage pixel. Keep it on the drawing surfaces to avoid a synchronous
      // GPU readback. The world layer includes only the geometry in this view.
      if(!this.flareMask){
        const doc=this.canvas.ownerDocument||root.document;
        this.flareMask=doc.createElement('canvas');
        this.flareMask.width=this.flareMask.height=1;
        this.flareAtlas=doc.createElement('canvas');
        this.flareAtlas.width=this.sunSprites.width;this.flareAtlas.height=this.sunSprites.height;
      }
      const mask=this.flareMask.getContext('2d'),r=Math.max(1,.007*sun.scale);
      const x=Math.max(0,sun.x-r),y=Math.max(0,sun.y-r);
      const w=Math.min(this.width,sun.x+r)-x,h=Math.min(this.height,sun.y+r)-y;
      mask.clearRect(0,0,1,1);
      // The software depth buffer and the WebGL surface can have different DPRs.
      const sx=world.width/this.width,sy=world.height/this.height;
      mask.drawImage(world,x*sx,y*sy,w*sx,h*sy,0,0,1,1);
      const atlas=this.flareAtlas.getContext('2d');
      // Just the two small ghost sprites are attenuated; the sun's broad halo
      // is already drawn behind the world, and needs no compositing here.
      atlas.globalCompositeOperation='copy';
      atlas.drawImage(this.sunSprites,128,0,256,128,128,0,256,128);
      atlas.globalCompositeOperation='destination-out';
      atlas.drawImage(this.flareMask,128,0,256,128);
      this._lensFlare(sun,this.ctx,this.flareAtlas);
    }
    _lensFlare(sun,ctx=this.ctx,sprites=this.sunSprites){
      const h = this.height, dx = this.width / 2 - sun.x, dy = h / 2 - sun.y;
      ctx.save();
      ctx.globalAlpha = .55 * sun.strength;
      const ghost = (sprite, along, radius) => {
        const x = sun.x + along * dx, y = sun.y + along * dy, r = radius * h;
        ctx.drawImage(sprites, sprite * 128, 0, 128, 128, x - r, y - r, 2 * r, 2 * r);
      };
      ghost(1, .52, .014); ghost(1, .79, .031); ghost(2, 1.36, .051);
      ctx.restore();
    }
    _background(camera){
      const ctx=this.ctx,w=this.width,h=this.height;
      ctx.fillStyle=this.contextGround?.length&&this._hasAtmosphere()&&this._distantGround||'#829569';
      ctx.fillRect(0,0,w,h);
      // Keep the blue sky above the camera's actual horizon when orbiting.
      const horizon=clamp(camera.cy-camera.f*Math.tan(camera.pitch),0,h);
      const sun=horizon>0?this._sunset(camera,horizon):null;
      if(this.contextGround?.length)return sun;
      const b=this.race.track.bounds,span=Math.max(b.width,b.height)*1.1,center=camera.target;
      const grid=this._isFollowView()?10:Math.pow(10,Math.floor(Math.log10(Math.max(b.width,b.height)/7)));
      const range=this._isFollowView()?Math.min(span,camera.distance*2):span;
      const gridZ=this._isFollowView()?camera.target.z-this.panOffset.z-2.8:this.datum;
      const x0=Math.floor((center.x-range)/grid)*grid,x1=Math.ceil((center.x+range)/grid)*grid,y0=Math.floor((center.y-range)/grid)*grid,y1=Math.ceil((center.y+range)/grid)*grid;
      for(let x=x0;x<=x1;x+=grid)this._line([point(x,y0,gridZ),point(x,y1,gridZ)],camera,'rgba(103,130,94,.13)',.7);
      for(let y=y0;y<=y1;y+=grid)this._line([point(x0,y,gridZ),point(x1,y,gridZ)],camera,'rgba(103,130,94,.13)',.7);
      if(!this._isFollowView())for(const support of this.supports)this._line(support,camera,'rgba(100,123,90,.15)',.75);
      return sun;
    }
    _startLine(camera,queue){
      if(root.TrackEnvironmentData?.[this.race.track.id]?.metadata?.replaceSimulationStartPaint)return;
      const source=this.roadSourceTrack||this.displayTrack,line=source.points[0],next=source.points[1];
      const angle=Math.atan2(next.y-line.y,next.x-line.x),dx=Math.cos(angle),dy=Math.sin(angle),width=this.race.track.width;
      for(let j=0;j<2;j++)for(let i=0;i<8;i++){
        const a=-width/2+i*width/8,b=a+width/8,x=j*.65;
        const v=(s,l)=>point(line.x+dx*s-dy*l,line.y+dy*s+dx*l,line.z+.06);
        this._queue({vertices:[v(x,a),v(x+.65,a),v(x+.65,b),v(x,b)],fill:(i+j)%2?'#eef3eb':'#263632',topSurface:true},camera,queue);
      }
    }
    _racingGuidanceTriangle(car,distance){
      const pose=s=>root.DrivingPose?.sampleCar?.(this.race,car,s)||root.DrivingPose?.sample(this.race,s)||this.race.sampleForCar?.(car,s)||this.race.sample(s);
      // Both the tip and base follow the same curve as the watched car. The
      // world-space width fits inside the path's existing road-edge allowance.
      const rear=pose(distance-2),tip=this._displayPose(pose(distance+2.6)),halfWidth=Math.min(.72,this.race.track.width*.08);
      const nx=-Math.sin(rear.angle)*halfWidth,ny=Math.cos(rear.angle)*halfWidth;
      const left=this._displayPose({...rear,x:rear.x+nx,y:rear.y+ny}),right=this._displayPose({...rear,x:rear.x-nx,y:rear.y-ny});
      return [point(tip.x,tip.y,tip.z+.11),point(left.x,left.y,left.z+.11),point(right.x,right.y,right.z+.11)];
    }
    _queueRacingGuidance(car,camera,queue){
      if(!root.RacingGuidance)return;
      const length=car.trackLength||this.race.track.length,count=Math.ceil(length/7.5),step=length/count;
      // Keep fifteen road-fixed arrows ahead of the watched car in every view.
      // Absolute distance preserves the flying path at later lap boundaries;
      // spacing stays uniform as the trailing arrow is replaced at the front.
      const first=Math.ceil((car.distance+5)/step),distances=Array.from({length:15},(_,i)=>(first+i)*step);
      const preview=root.RacingGuidance.displayPreview(this.race,car,distances);
      this.guidanceArrows=preview.map((p,i)=>p?{distance:distances[i],fill:p.fill,forecastAcceleration:p.forecastAcceleration,
        yellowWeight:p.displayYellowWeight,phase:p.displayPhase,transitionBands:p.displayTransitionBands}:null);
      // Colour follows live grip and braking, but these vertices are fixed on
      // the same road. Keep just the current window as the vehicle advances.
      let cache=this._guidanceGeometry;
      const path=car.motionTrajectory||car.pathPoints||this.race.pathPoints;
      if(!cache || cache.car!==car || cache.race!==this.race || cache.road!==this.roadGeometry ||
        cache.path!==path || cache.start!==car.standingStartDistance){
        cache=this._guidanceGeometry={car,race:this.race,road:this.roadGeometry,path,start:car.standingStartDistance,slots:[]};
      }
      for(let index=0;index<distances.length;index++){
        const distance=distances[index],guidance=preview[index];if(!guidance)continue;
        const slot=(first+index)%distances.length;
        let arrow=cache.slots[slot];
        if(!arrow || arrow.distance!==distance)arrow=cache.slots[slot]={distance,vertices:this._racingGuidanceTriangle(car,distance)};
        this._queue({vertices:arrow.vertices,fill:guidance.fill,stroke:guidance.fill,width:.45,priority:2,topSurface:true},camera,queue);
      }
    }
    _drawRoadMotionBlur(camera, car, pose) {
      if (!this._isFollowView() || !pose || !(car.speed > 60 / 3.6) ||
          car.finished || car.dnf || this.motionPreference?.matches) return false;
      // Project the forward road tangent to infinity. Fading towards side views
      // keeps a radial smear from pointing the wrong way while orbiting.
      const yaw = camera.yaw - pose.angle;
      const forward = Math.sin(yaw), grade = pose.grade || 0;
      const depth = forward * camera.cosPitch - grade * camera.sinPitch;
      if (forward < .85 || depth < .5) return false;
      const strength = clamp((car.speed * 3.6 - 60) / 85, 0, 1) * clamp((forward - .85) / .12, 0, 1);
      const focusX = camera.cx + Math.cos(yaw) * camera.f / depth;
      const focusY = camera.cy - (forward * camera.sinPitch + grade * camera.cosPitch) * camera.f / depth;
      const w = this.width, h = this.height;
      const top = Math.ceil(Math.max(h * .50, focusY));
      if (top >= h - 1 || strength < .03) return false;
      // Keep both the copy and composite below the horizon. Buffer dimensions
      // depend only on the viewport so hills never trigger a canvas reallocation.
      const scale = Math.min(.5, 480 / w, 270 / h);
      const bw = Math.max(1, Math.round(w * scale)), bh = Math.max(1, Math.ceil(h * .5 * scale));
      if (!this.roadBlurCanvas) {
        this.roadBlurCanvas = (this.canvas.ownerDocument || root.document).createElement('canvas');
        this.roadBlurContext = this.roadBlurCanvas.getContext('2d', {alpha:false});
      }
      const buffer = this.roadBlurCanvas;
      if (!this.roadBlurContext) return false;
      if (buffer.width !== bw) buffer.width = bw;
      if (buffer.height !== bh) buffer.height = bh;
      const sy = Math.round(top * this.dpr);
      this.roadBlurContext.drawImage(this.canvas, 0, sy, this.canvas.width, this.canvas.height - sy, 0, 0, bw, bh);
      const spread = (2 + 2 * strength) / Math.max(w / 2, h - focusY, 1);
      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = .28 * strength;
      ctx.drawImage(buffer, -focusX * spread, top + (top - focusY) * spread, w * (1 + spread), (h - top) * (1 + spread));
      ctx.restore();
      return true;
    }
    render({watch=this.watch,mode=this.mode,showLine=false,motionBlur=false}={}){
      this.guidanceArrows=[];
      if(!this.race){this.markerPositions=[];return false;}
      if(mode!==this.mode)this.setView(mode);
      this.markerPositions=[];
      const watched=this.race.cars.find(c=>c.id===watch)||this.race.cars[0];if(!watched)return false;
      this.watch=watched.id;
      const shot=this._finishShot(),car=shot?.car||watched;
      this.startCue=shot ? null : START_CUES?.sample(this.race,car) ?? null;
      const ctx=this.ctx;ctx.setTransform(this.dpr,0,0,this.dpr,0,0);const camera=this._camera(watched);this._lastCamera=camera;
      const sun=this._background(camera),queue=[];
      if(!this.terrainRenderer&&root.TerrainSurfaces&&root.document)this.terrainRenderer=new root.TerrainSurfaces();
      const useStatic=!!(this._staticWorldScene&&(this.terrainRenderer?.available||this._staticWorldScene.spatialLOD)&&this.terrainRenderer?.renderScene);
      // The complete ground and road share one depth buffer, including distant
      // return legs. Drawing background grass first exposed roads behind hills.
      if(!useStatic){
      this._queueWorldFaces(this.contextGround,camera,queue);
      if(this._sceneryFollowFaces)this._queueWorldFaces(this._isFollowView()?this._sceneryFollowFaces:this._sceneryOverviewFaces,camera,queue);
      else{
        const scenery=this.environment?.query(camera.target.x,camera.target.y,this._isFollowView()?Math.max(440,camera.distance*6):Math.max(this.race.track.bounds.width,this.race.track.bounds.height)*2)||[];
        for(const group of scenery)for(const face of group.faces){if(face.terrainDrape&&this._drapedFeatures?.has(face.featureId)||!this._isFollowView()&&face.kind==='tree-shadow')continue;this._queue(face,camera,queue,1);}
      }
      this._queueWorldFaces(this.roadFaces,camera,queue);
      // Long grandstands and distant hotel facades must remain visible in the
      // camera frustum rather than appearing abruptly at a 440 m radius.
      this._queueWorldFaces(this.pits?.faces,camera,queue,true);
      this._queueWorldFaces(this.tracksideBoards?.faces,camera,queue);
      this._queueWorldFaces(this.nordTrackside?.faces,camera,queue);
      this._queueWorldFaces(this.entryScene?.faces,camera,queue);
      }
      if(this.entryScene){
        const gate=this._project(this.entryScene.location,camera);
        if(gate && gate.scale*this.race.entryRoute.width>=1 && gate.x>=-gate.scale*6 && gate.x<=this.width+gate.scale*6 &&
          gate.y>=-gate.scale*6 && gate.y<=this.height+gate.scale*6){
          for(const f of this.entryScene.armFaces(car.entry?.gateOpen||0,car.entry?.lane))this._queue(f,camera,queue);
        }
      }
      this._startLine(camera,queue);
      if(!shot&&showLine&&this.mode!=='pits'&&(!car.entry||car.entry.phase==='timed'))this._queueRacingGuidance(car,camera,queue);
      const sample=root.DrivingPose?.sampleCar?.(this.race,car)||root.DrivingPose?.sample(this.race,car.distance)||this.race.sampleForCar?.(car,car.distance)||this.race.sample(car.distance);
      const position=this._displayPose(sample,car),view=this._project(point(position.x,position.y,(position.elevation??position.z)+.7),camera);
      const suspension=this._kickMotion(car);
      if(suspension)position.suspension=suspension;
      const visible=view&&view.x>-120&&view.x<this.width+120&&view.y>-120&&view.y<this.height+120;
      const mesh=visible?this._mesh(car):null;
      if(mesh&&this.terrainRenderer?.renderVehicleFaces)this._queueVehicleShadow(mesh,position,camera,queue,mesh.length*view.scale<9);
      const subjectFar=mesh?view.depth+Math.hypot(mesh.length,mesh.width,mesh.height||0)+1:0;
      const world=this._paintWorld(queue,camera,useStatic,subjectFar);
      const blurred = motionBlur && !shot && this._drawRoadMotionBlur(camera,car,position);
      if(sun)this._drawVisibleFlare(sun,world,queue);
      if(visible){
        this._drawVehicle({car,mesh,position},camera,()=>this._paintWorld(queue,camera,useStatic,subjectFar,false));
        if(!(shot&&this._isFollowView())&&view.x>-60&&view.x<this.width+60&&view.y>-60&&view.y<this.height+60)this._label(car,view,mesh);
      }
      if(!this._isFollowView()&&this.mode!=='eau-rouge'&&this.mode!=='pits')this._inset(car);
      this._compass(camera);this._caption();
      START_CUES?.draw(ctx,this.width,this.height,this.startCue,this.motionPreference?.matches);
      return blurred;
    }
    _label(car,view,mesh){
      const ctx=this.ctx,length=mesh.length*view.scale,label=(car.speed*3.6).toFixed(0)+' km/h';
      ctx.font='600 10px system-ui,sans-serif';
      const width=Math.max(48,Math.ceil(ctx.measureText(label).width)+14),margin=width/2+4;
      const countdown=this.startCue;
      const x=countdown ? this.width/2 : clamp(view.x,margin,this.width-margin);
      const y=countdown ? Math.max(56,this.height*.18) : clamp(view.y-Math.max(14,length*.55),29,this.height-75);
      if(!countdown){
        ctx.strokeStyle='#355b45';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(view.x,view.y);ctx.lineTo(x,y+7);ctx.stroke();
      }
      ctx.fillStyle='#254d3d';ctx.beginPath();ctx.roundRect(x-width/2,y-10,width,20,5);ctx.fill();
      ctx.strokeStyle=car.color||'#81b57a';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,x,y+.5);
      ctx.textAlign='left';ctx.textBaseline='alphabetic';
      this.markerPositions.push({id:car.id,x,y,anchorX:view.x,anchorY:view.y,color:car.color,length,radius:Math.max(18,width/2),labelVisible:true});
    }
    _inset(car){
      if(car.id!==this.watch)return;
      const ctx=this.ctx,w=this.width<450?127:159,h=this.width<450?101:121,x=this.width-w-13,y=13;
      ctx.save();ctx.fillStyle='rgba(250,252,246,.93)';ctx.strokeStyle='rgba(112,138,99,.23)';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(x,y,w,h,10);ctx.fill();ctx.stroke();ctx.clip();
      ctx.fillStyle='#597052';ctx.font='600 9px system-ui,sans-serif';ctx.textAlign='left';ctx.fillText('관찰 차량 · 3D 외형',x+11,y+17);
      const mesh=this._mesh(car),camera=this._createCamera(point(0,0,mesh.height*.4),mesh.length*2.8,-.69,1.08,w*1.65,x+w*.50,y+h*.55),queue=[];
      this._drawVehicle({car,mesh,position:{x:0,y:0,elevation:0,angle:0,grade:0}},camera);
      const exteriorKind=this.getModelInfo().kind;
      const exteriorLabel={'manufacturer-mesh':'제조사 3D 모델','dealer-mesh':'딜러 제공 3D 모델','community-mesh':'커뮤니티 3D 모델 · CC BY 4.0','photo-reconstruction':'공식 사진 기반 3D 재구성',loading:'3D 외형 불러오는 중…',unavailable:'3D 외형을 불러오지 못했습니다'}[exteriorKind]||'제조사 사진 · 제원 기반';
      ctx.fillStyle='#73806c';ctx.font='8px system-ui,sans-serif';ctx.fillText(exteriorLabel,x+11,y+h-9);ctx.restore();
    }
    _compass(camera){
      const ctx=this.ctx,x=29,y=37,dx=-Math.sin(camera.yaw),dy=-Math.cos(camera.yaw)*Math.sin(camera.pitch),length=Math.hypot(dx,dy)||1;
      ctx.strokeStyle='#55794b';ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(x-dx/length*8,y-dy/length*8);ctx.lineTo(x+dx/length*12,y+dy/length*12);ctx.stroke();
      ctx.fillStyle='#355d43';ctx.font='700 10px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText('N',x+dx/length*21,y+dy/length*21+3);ctx.textAlign='left';
    }
    _caption(){
      const ctx=this.ctx;
      // Narrow layouts already show gestures below the canvas; keep the lower HUD clear.
      if(this.width>600){ctx.fillStyle='rgba(245,249,237,.91)';ctx.beginPath();ctx.roundRect(11,this.height-61,310,16,4);ctx.fill();ctx.fillStyle='#5e7554';ctx.font='9px system-ui,sans-serif';
      ctx.fillText(this.width<450?(this.interactionMode==='pan'?'드래그 이동 · 두 손가락 이동/확대':'드래그 회전 · 두 손가락 이동/확대'):(this.interactionMode==='pan'?'드래그 이동 · 휠 확대 · 중앙 버튼으로 복귀':'드래그 회전 · 우클릭/Shift+드래그 이동 · 휠 확대'),18,this.height-(this.width<450?82:50));
      }
      if(this.mode==='eau-rouge'&&this.landmark){ctx.fillStyle='#294936';ctx.font='600 11px system-ui,sans-serif';ctx.fillText('EAU ROUGE → RAIDILLON · 고저차 '+ELEVATION_EXAGGERATION+'배',18,76);}
      if(this.mode==='pits'){ctx.fillStyle='#294936';ctx.font='600 11px system-ui,sans-serif';ctx.fillText('피트·서비스 구역 · 사진 참고 재구성',18,76);}
    }
  }
  CircuitRenderer.MODELS=Object.freeze(MODELS);
  // Projection helpers share the default until setRace selects a course scale.
  CircuitRenderer.prototype.elevationScale=ELEVATION_EXAGGERATION;
  CircuitRenderer.ELEVATION_EXAGGERATION=ELEVATION_EXAGGERATION;
  root.CircuitRenderer=CircuitRenderer;
  if(typeof module!=='undefined'&&module.exports)module.exports=CircuitRenderer;
})(typeof window!=='undefined'?window:globalThis);
