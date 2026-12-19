const test = require('node:test');
const assert = require('node:assert/strict');
const CircuitRenderer = require('./circuit-renderer.js');

function fixture() {
  const listeners = new Map(), captured = new Set();
  let selections = 0;
  const canvas = {
    style: {}, getContext: () => ({}), focus() {},
    getBoundingClientRect: () => ({ left: 20, top: 40, width: 900, height: 565 }),
    addEventListener(type, fn) { listeners.set(type, fn); }, removeEventListener() {},
    setPointerCapture(id) { captured.add(id); }, hasPointerCapture: id => captured.has(id),
    releasePointerCapture(id) { captured.delete(id); }
  };
  const renderer = new CircuitRenderer(canvas, { onSelect() { selections++; } });
  renderer.race = {
    track: { points: [{x:0,y:0,z:30},{x:100,y:20,z:31},{x:0,y:40,z:30}], bounds: { minX: -100, maxX: 400, minY: -250, maxY: 500, width: 500, height: 750 }, elevationMin: 30, elevationMax: 100 },
    cars: [{ id: 0, distance: 0, spec: { lengthMm: 5000 } }],
    sample: distance => ({ x: distance, y: 20 + distance * .2, elevation: 40 + distance * .01, angle: Math.atan2(.2, 1) })
  };
  const event = (type, id, x, y, extras = {}) => listeners.get(type)({
    type, pointerId: id, pointerType: 'mouse', button: 0, clientX: x + 20, clientY: y + 40,
    preventDefault() {}, ...extras
  });
  return { renderer, captured, event, selections: () => selections };
}
function near(actual, expected, epsilon = 1e-8) { assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`); }

test('a marker from the previous selection cannot select its car after a watch change', () => {
  const {renderer, event, selections} = fixture();
  renderer.markerPositions = [{id: 0, x: 300, y: 220, anchorX: 300, anchorY: 240, radius: 20, length: 30}];
  for (const watch of [1, 0]) {
    renderer.watch = watch;
    event('pointerdown', 1, 300, 220);
    event('pointerup', 1, 300, 220);
    assert.equal(selections(), watch === 0 ? 1 : 0);
  }
});

test('screen-ground intersection inverts projection through rotated and top cameras', () => {
  const { renderer: r } = fixture();
  for (const pitch of [.18, .7, 1.1, Math.PI / 2 - .008]) for (const yaw of [-2, 0, 1.2]) {
    r.pitch = pitch; r.yaw = yaw;
    const camera = r._interactionCamera();
    for (const screen of [{ x: 450, y: 277 }, { x: 650, y: 420 }, { x: 200, y: 350 }]) {
      const world = r._groundPoint(screen.x, screen.y, camera);
      const projected = r._project(world, camera);
      near(projected.x, screen.x); near(projected.y, screen.y);
    }
  }
});

test('drag pans the grabbed point by exact screen pixels and survives zoom/orbit', () => {
  const { renderer: r } = fixture();
  for (const mode of ['overview', 'follow', 'follow-classic', 'top']) {
    r.setView(mode);
    const anchor = { x: 390, y: mode === 'follow' ? 510 : 330 }, original = r._groundPoint(anchor.x, anchor.y, r._interactionCamera());
    r.pan(83, -31, anchor);
    const p = r._project(original, r._interactionCamera());
    near(p.x, anchor.x + 83); near(p.y, anchor.y - 31);
    const offset = { ...r.panOffset };
    r.zoom(1.5); r.orbit(15, -2);
    assert.deepEqual(r.panOffset, offset);
    assert.deepEqual(r.getState().pan, offset);
    r.recenter(); assert.deepEqual(r.panOffset, { x: 0, y: 0, z: 0 });
    near(r.zoomLevel, 1.5);
  }
});

test('wheel/pinch zoom keeps the cursor world anchor stationary', () => {
  const { renderer: r } = fixture();
  for (const mode of ['overview', 'follow', 'follow-classic', 'top']) {
    r.setView(mode); r.pan(-65, 12);
    const anchor = { x: 650, y: mode === 'follow' ? 420 : 380 }, world = r._groundPoint(anchor.x, anchor.y, r._interactionCamera());
    for (const factor of [1.7, .4, 20, .6]) {
      r.zoom(factor, anchor);
      const projected = r._project(world, r._interactionCamera());
      near(projected.x, anchor.x); near(projected.y, anchor.y);
    }
  }
});

test('mouse pan controls preserve rotation and never select a vehicle after a drag', () => {
  for (const extras of [{ button: 2 }, { button: 1 }, { shiftKey: true }, {}]) {
    const { renderer: r, event, captured, selections } = fixture();
    if (!Object.keys(extras).length) r.setInteractionMode('pan');
    r.markerPositions = [{ id: 0, x: 500, y: 350, anchorX: 500, anchorY: 350, radius: 50, length: 10 }];
    const yaw = r.yaw, pitch = r.pitch;
    event('pointerdown', 1, 440, 320, extras);
    event('pointermove', 1, 500, 350, extras);
    event('pointerup', 1, 500, 350, extras);
    assert.notEqual(r.panOffset.x, 0); near(r.yaw, yaw); near(r.pitch, pitch);
    assert.equal(selections(), 0); assert.equal(captured.size, 0); assert.equal(r.pointers.size, 0);
  }
});

test('two fingers translate and pinch, remaining finger resumes, cancellation clears capture', () => {
  const { renderer: r, event, captured, selections } = fixture();
  const touch = { pointerType: 'touch' };
  event('pointerdown', 1, 300, 320, touch); event('pointerdown', 2, 500, 320, touch);
  event('pointermove', 1, 320, 350, touch); event('pointermove', 2, 540, 350, touch);
  assert.notEqual(r.panOffset.x, 0); assert.ok(r.zoomLevel > 1); near(r.yaw, -.42);
  event('pointerup', 2, 540, 350, touch);
  const yaw = r.yaw;
  event('pointermove', 1, 330, 350, touch); assert.notEqual(r.yaw, yaw);
  event('pointercancel', 1, 330, 350, touch);
  assert.equal(r.pointers.size, 0); assert.equal(captured.size, 0); assert.equal(r.drag, null); assert.equal(selections(), 0);
  event('pointerdown', 3, 300, 350, touch); event('lostpointercapture', 3, 300, 350, touch);
  assert.equal(r.pointers.size, 0); assert.equal(r.drag, null);
});

test('follow camera retains world pan as its vehicle moves; view buttons recenter', () => {
  const { renderer: r } = fixture();
  r.setView('follow'); r.pan(80, 40);
  const before = r._interactionCamera().target, offset = { ...r.panOffset };
  r.race.cars[0].distance += 100;
  r.advanceCamera(0, { snap: true });
  const after = r._interactionCamera().target;
  near(after.x - before.x, 100); near(after.y - before.y, 20); near(after.z - before.z, 1.75);
  assert.deepEqual(r.panOffset, offset);
  r.setView('overview'); assert.deepEqual(r.panOffset, { x: 0, y: 0, z: 0 }); near(r.zoomLevel, 1);
});

test('near-horizon drag and invalid zoom stay finite', () => {
  const { renderer: r } = fixture();
  r.pitch = .18; r.pan(20, -12, { x: 450, y: 0 });
  r.zoom(2, { x: 450, y: 0 });
  for (const value of Object.values(r.panOffset)) assert.ok(Number.isFinite(value));
  const zoom = r.zoomLevel;
  for (const factor of [0, -1, NaN, Infinity]) r.zoom(factor);
  near(r.zoomLevel, zoom);
});

function eye(camera) {
  return { x: camera.target.x - Math.sin(camera.yaw) * camera.distance * camera.cosPitch,
    y: camera.target.y + Math.cos(camera.yaw) * camera.distance * camera.cosPitch,
    z: camera.target.z + camera.distance * camera.sinPitch };
}

test('lower telephoto reveals the horizon while preserving body area on mobile and desktop', t => {
  const reports = [];
  for (const [width, height] of [[346,346], [390, 565], [390, 844], [1200, 700]]) for(const [length,bodyWidth,bodyHeight]of [[4.265,1.775,1.310],[4.379,1.854,1.292],[4.995,1.925,1.465]]) {
    const { renderer: r } = fixture(); r.width = width; r.height = height;
    r.race.cars[0].spec={lengthMm:length*1000,widthMm:bodyWidth*1000,heightMm:bodyHeight*1000};
    r.race.sample = s => ({x:s,y:0,elevation:10,angle:0});
    const bounds=camera=>{
      const points=[];
      for(const x of [-length/2,length/2])for(const y of [-bodyWidth/2,bodyWidth/2])for(const z of [0,bodyHeight])points.push(r._project({x,y,z:r._displayHeight(10)+z},camera));
      assert(points.every(Boolean));
      return {points,width:Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),height:Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))};
    };
    r.setView('follow-classic');const classic=bounds(r._interactionCamera());
    r.setView('follow');
    const camera = r._interactionCamera(), position = eye(camera);
    near(r.followYaw, 0); near(r.pitch, 0);
    assert(position.z-r._displayHeight(10)>=1.15&&position.z-r._displayHeight(10)<3.5,'low eye retains road clearance without the old roof-heavy height');near(camera.target.z - r._displayHeight(10), .65);
    near(2 * Math.atan(height / (2 * camera.f)) * 180 / Math.PI, 32);
    near(camera.cy / height, .64);
    near(camera.pitch,6*Math.PI/180);
    const horizon=camera.cy-camera.f*Math.tan(camera.pitch);
    assert(horizon>height*.45&&horizon<height*.52,'flat sky and horizon occupy the upper half of the frame');
    const current=bounds(camera),areaRatio=current.width*current.height/(classic.width*classic.height);
    const portrait=height>width*1.8;
    near(areaRatio,portrait?.36:1,1e-7);
    assert(current.width/classic.width>(portrait?.64:.78)&&current.width/classic.width<1.2,'horizontal framing retains space for a broadside car');
    // Lowering the eye intentionally shows less roof, so rear-bounding-box
    // height alone cannot define apparent size. Area, horizontal size and all
    // eight projected corners protect composition without preserving 12°.
    assert(current.points.every(p=>p.x>12&&p.x<width-12&&p.y>12&&p.y<height-12));
    reports.push({width,height,length,distance:+camera.distance.toFixed(3),heightAboveRoad:+(position.z-r._displayHeight(10)).toFixed(3),bodyWidthPixels:+current.width.toFixed(2),rearViewWidthPixels:+classic.width.toFixed(2),areaRatio:+areaRatio.toFixed(6)});
  }
  t.diagnostic(JSON.stringify(reports));
});

test('classic rear view restores the released lens, target, pitch, responsive distance and framing', () => {
  for(const [width,height]of [[346,346],[390,844],[1200,700]]){
    const {renderer:r}=fixture();r.width=width;r.height=height;r.setView('follow-classic');
    const car=r.race.cars[0],p=r.race.sample(car.distance),camera=r._interactionCamera(),f=height/(2*Math.tan(29*Math.PI/180));
    near(camera.f,f);near(camera.pitch,.24);near(camera.target.x,p.x);near(camera.target.y,p.y);near(camera.target.z,r._displayHeight(p.elevation)+.8);
    near(camera.distance,Math.max(6.6,5*1.72,1.85*f/Math.max(105,Math.min(190,width*.36))));
    near(camera.cx,width*.5);near(camera.cy,height*.64);near(camera.yaw,p.angle+Math.PI/2);
    const info=r.getState().followCamera;assert.equal(info.positionMode,'heading-orbit');near(info.verticalFovDegrees,58);
    r.orbit(0,-1000);near(r.pitch,.18);r.zoom(100);near(r.zoomLevel,6);
  }
});

test('both rear lenses widen the visible road at speed and retain the car at phone and desktop sizes', () => {
  for (const [mode, slowFov, fastFov] of [['follow', 32, 42], ['follow-classic', 58, 64]]) {
    for (const [width, height] of [[346, 346], [390, 844], [1200, 700]]) {
      const {renderer: r} = fixture(), car = r.race.cars[0];
      r.canvas.getBoundingClientRect = () => ({width, height});
      r.resize();
      r.race.sample = x => ({x, y: 0, elevation: 30, angle: 0});
      r.setView(mode);
      r.zoom(1.1);
      const slow = r._interactionCamera();
      const ground = r._groundPoint(width, height * .8, slow);
      near(r.getState().followCamera.verticalFovDegrees, slowFov);
      car.speed = 80 / 3.6;
      r.advanceCamera(0, {snap:true});
      near(r.getState().followCamera.verticalFovDegrees, slowFov);
      car.speed = 120 / 3.6;
      r.advanceCamera(0, {snap: true});
      near(r.getState().followCamera.verticalFovDegrees, (slowFov + fastFov) / 2);
      car.speed = 160 / 3.6;
      r.advanceCamera(0, {snap: true});
      const fast = r._interactionCamera();
      near(r.getState().followCamera.verticalFovDegrees, fastFov);
      assert(fast.cy/height > slow.cy/height + .025, mode+' looks farther down the straight');
      near(slow.distance, fast.distance);
      near(r.zoomLevel, 1.1);
      near(r._project(ground, fast).x, width * (1 + fast.f / slow.f) / 2);
      const corners = [];
      for (const x of [-2.5, 2.5]) for (const y of [-.925, .925]) for (const z of [0, 1.6]) {
        const p = r._project({x, y, z: 30 + z}, fast);
        assert(p && p.x > 8 && p.x < width - 8 && p.y > 8 && p.y < height - 8);
        corners.push(p.x);
      }
      assert(Math.max(...corners) - Math.min(...corners) > 40, 'car remains easy to see');
    }
  }
});

test('rear lens responds smoothly to acceleration and braking at different frame rates', () => {
  for (const [mode, base, max] of [['follow', 32, 42], ['follow-classic', 58, 64]]) {
    const views = [fixture().renderer, fixture().renderer];
    const fov = r => r.getState().followCamera.verticalFovDegrees;
    for (const r of views) { r.setView(mode); near(fov(r), base); r.race.cars[0].speed=60; }
    for (const [i, r] of views.entries()) for (let frame=0; frame<3*(i+1); frame++) r.advanceCamera(.2/(3*(i+1)));
    const accelerating = fov(views[0]);
    assert(accelerating > base && accelerating < max);
    near(accelerating, fov(views[1]));
    for (const r of views) {
      r.race.cars[0].speed=0;
      r.canvas.getBoundingClientRect=()=>({width:390,height:844});r.resize();
      near(fov(r), accelerating);
      r.pan(5, 3);r.zoom(1.05);r.orbit(5, 1);near(fov(r), accelerating);
    }
    views[0].advanceCamera(.2);
    for (let i=0;i<12;i++) views[1].advanceCamera(1/60);
    const braking = fov(views[0]);
    assert(braking > base && braking < accelerating);
    near(braking, fov(views[1]));
    const r = views[0];
    r.race.cars.push({...r.race.cars[0],id:1,speed:60});
    r.watch=1;near(fov(r),max);
    r.motionPreference={matches:true};
    r.advanceCamera(1/60);near(fov(r),base);
    r.setView('overview');
    const overviewFocal=r._interactionCamera().f;
    r.race.cars[1].speed=0;r.advanceCamera(.2);near(r._interactionCamera().f,overviewFocal);
    assert.equal(r.getState().followCamera,null);
  }
});

test('the gaze extends with speed and follows grades in the circuit display scale', () => {
  const {renderer:r}=fixture(),car=r.race.cars[0];
  let grade=0;
  r.race.sample=s=>({x:s,y:0,elevation:30+s*grade,angle:0});
  r.setView('follow-classic');
  const measure=speed=>{
    car.speed=speed;
    r.advanceCamera(0,{snap:true});
    return r.getState().followCamera;
  };
  const slow=measure(7),fast=measure(45);
  near(slow.lookAheadM,11.2); near(fast.lookAheadM,72);
  assert(fast.centerY>slow.centerY+.025);
  near(measure(80).lookAheadM,90);
  grade=.09; const up=measure(44); grade=-.09; const down=measure(46);
  assert(up.centerY>fast.centerY && down.centerY<fast.centerY);
  r.motionPreference={matches:true};
  const reduced=measure(45);
  near(reduced.lookAheadM,0); near(reduced.centerX,.5); near(reduced.centerY,.64);
});

test('both chase views anticipate each side of Monza Rettifilo in driving order', t=>{
  const previous=global.DrivingPose;
  t.after(()=>{if(previous===undefined)delete global.DrivingPose;else global.DrivingPose=previous;});
  global.DrivingPose=require('./driving-pose.js');
  const Race=require('./race-engine.js'), circuit=require('./circuits.js').find(c=>c.id==='monza');
  const {renderer:r}=fixture();
  r.race=new Race({circuit,vehicleIds:['g80'],racingLine:true,laps:1});
  const car=r.race.cars[0];car.speed=45;
  const frameAt=distance=>{
    car.distance=distance;r.advanceCamera(0,{snap:true});
    return r.getState().followCamera;
  };
  for(const mode of ['follow','follow-classic']){
    r.setView(mode);
    const straight=frameAt(300),entry=frameAt(590),change=frameAt(620),exit=frameAt(650);
    near(straight.centerX,.5,.02);
    assert(entry.centerX<.495 && change.centerX<.5 && exit.centerX>.505,mode+' anticipates right, then left');
    assert(change.lookAheadM<entry.lookAheadM && entry.lookAheadM<straight.lookAheadM);
    for(const distance of [590,650]){
      const info=frameAt(distance),camera=r._interactionCamera();
      const point=r._displayPose(global.DrivingPose.sampleCar(r.race,car,distance+info.lookAheadM),car);
      const active=r._project(point,camera),neutral=r._project(point,{...camera,cx:r.width/2});
      assert(Math.abs(active.x-r.width/2)<Math.abs(neutral.x-r.width/2),'upcoming path moves towards the screen centre');
    }
    r.orbit(Math.PI/.007,0);
    const rearFacing=r.getState().followCamera;
    near(rearFacing.centerX,.5);near(rearFacing.centerY,.64);
  }
});

test('the car stays near the centre without a fast sideways sweep through linked turns', t => {
  const previous = global.DrivingPose;
  t.after(() => { if (previous === undefined) delete global.DrivingPose; else global.DrivingPose = previous; });
  global.DrivingPose = require('./driving-pose.js');
  const Race = require('./race-engine.js'), circuits = require('./circuits.js');
  const courses = [['monza', 580, 695, 16], ['de-20832', 5170, 5350, 26]];
  for (const [id, start, end, speed] of courses) {
    const race = new Race({circuit: circuits.find(c => c.id === id), vehicleIds:['supra'], racingLine:true, touristEntry:false});
    const car = race.cars[0];
    for (const [width, height] of [[900,565], [390,844]]) for (const mode of ['follow','follow-classic']) for (const playback of [1,2]) {
      const distancePerSecond = speed * playback;
      const checkpoints = [];
      for (const cadence of [[1/60], [1/30, 1/45, 1/90]]) {
        const {renderer:r} = fixture();
        r.race = race; r.width = width; r.height = height;
        const origin = start - 60, duration = (end - origin) / distancePerSecond;
        car.distance = origin; car.speed = speed; r.setView(mode);
        const projectedCarX = camera => r._project(r._followSample(car, car.distance), camera).x / width;
        let previousCamera = r._interactionCamera(), last = projectedCarX(previousCamera);
        let min = 1, max = 0, peakRate = 0, time = 0, frame = 0;
        let previousFlow = null, previousDt = 0, peakHorizonAcceleration = 0;
        const positions = [];
        while (time < duration - 1e-9) {
          const checkpoint = Math.min(duration, Math.floor(time + 1e-8) + 1);
          const dt = Math.min(checkpoint - time, cadence[frame++ % cadence.length]);
          time += dt; car.distance = origin + time * distancePerSecond; r.advanceCamera(dt);
          const camera = r._interactionCamera(), x = projectedCarX(camera);
          if (car.distance >= start) {
            min = Math.min(min, x); max = Math.max(max, x);
            peakRate = Math.max(peakRate, Math.abs(x - last) / dt);
            // A distant point fixed in the world measures the scenery sweeping
            // through the image, including both rig rotation and lens shift.
            const horizon = {x:previousCamera.target.x + previousCamera.sinYaw * 10000,
              y:previousCamera.target.y - previousCamera.cosYaw * 10000, z:previousCamera.target.z};
            const flow = (r._project(horizon, camera).x - r._project(horizon, previousCamera).x) / (height * dt);
            if (previousFlow !== null) {
              const acceleration = Math.abs(flow - previousFlow) / ((dt + previousDt) / 2);
              peakHorizonAcceleration = Math.max(peakHorizonAcceleration, acceleration);
            }
            previousFlow = flow; previousDt = dt;
          }
          if (Math.abs(time - checkpoint) < 1e-8) positions.push(x);
          last = x; previousCamera = camera;
        }
        const context = id + ' ' + mode + ' ' + width + '×' + height + ' ' + playback + 'x';
        assert(min < .495 && max > .505, context + ' shows both sides of the turn');
        assert(min > .425 && max < .575, context + ' projected car range ' + min + '..' + max);
        assert(peakRate < .25, context + ' lateral speed in frame widths per second ' + peakRate);
        assert(peakHorizonAcceleration / playback ** 2 < 2.5, context + ' abrupt sweep of the horizon');
        if (checkpoints.length) positions.forEach((x,i) => near(x,checkpoints[i],.005));
        else checkpoints.push(...positions);
      }
    }
  }
});

test('lower telephoto keeps the long lens and frames Supra below the old elevated eye', () => {
  const {renderer:r}=fixture();r.width=346;r.height=346;r.race.cars[0].spec={lengthMm:4379,widthMm:1854};
  r.race.sample=s=>({x:s,y:0,elevation:40,angle:0});r.setView('follow');
  const camera=r._interactionCamera(),telephotoEye=eye(camera);assert(telephotoEye.z>=r._displayHeight(40)+1.15&&telephotoEye.z<r._displayHeight(40)+3.5);
  near(camera.pitch,6*Math.PI/180);
  near(r.getState().followCamera.verticalFovDegrees,32);
  r.setView('follow-classic');near(r._interactionCamera().pitch,.24);
});

test('classic angular spring preserves the original elapsed-time response and read-only camera controls', () => {
  const {renderer:a}=fixture(),{renderer:b}=fixture();let heading=0;
  for(const r of [a,b]){r.race.sample=s=>({x:s*Math.cos(heading),y:s*Math.sin(heading),elevation:40,angle:heading});r.setView('follow-classic');r._interactionCamera();}
  heading=.2;a.advanceCamera(.1);for(let i=0;i<6;i++)b.advanceCamera(1/60);
  const omega=9.5,t=.1,expected=.2*(1-(1+omega*t)*Math.exp(-omega*t));
  near(a._classicFollowState.heading,expected);near(a._classicFollowState.headingVelocity,.2*omega*omega*t*Math.exp(-omega*t));
  for(const key of ['x','y','z','heading','headingVelocity'])near(a._classicFollowState[key],b._classicFollowState[key]);
  const state={...a._classicFollowState};a._interactionCamera();a.pan(10,20);a.zoom(1.1);a.orbit(5,2);assert.deepEqual(a._classicFollowState,state);
  for(let i=0;i<300;i++)a.advanceCamera(1/60);near(a._classicFollowState.heading,.2);near(a._classicFollowState.headingVelocity,0);
  assert.equal(a.advanceCamera(1/60),false);
});

test('switching rear presets resets only camera state and each preset survives an idle resize', () => {
  const {renderer:r}=fixture();let size={width:346,height:346};
  r.canvas.getBoundingClientRect=()=>({left:0,top:0,...size});r.resize();
  for(const mode of ['follow','follow-classic','follow','follow-classic']){
    r.setView(mode);assert.equal(r.mode,mode);near(r.zoomLevel,1);near(r.followYaw,0);assert.deepEqual(r.panOffset,{x:0,y:0,z:0});
    const camera=r._interactionCamera();near(2*Math.atan(r.height/(2*camera.f))*180/Math.PI,mode==='follow'?32:58);
    r.orbit(12,2);r.pan(7,5);r.zoom(1.1);
    const pan={...r.panOffset},yaw=r.followYaw,zoom=r.zoomLevel,pitch=r.pitch;
    size={width:390,height:844};r.resize();
    const resized=r._interactionCamera();near(resized.cx,195);near(resized.cy,844*.64);
    near(r.followYaw,yaw);near(r.zoomLevel,zoom);near(r.pitch,pitch);assert.deepEqual(r.panOffset,pan);
    if(mode==='follow')near(r._followState.trail,r._followDistance(r.race.cars[0]));
    size={width:346,height:346};r.resize();
  }
});

test('classic watched vehicle and race changes reset state while a flying lap keeps angular continuity', () => {
  const {renderer:r}=fixture(),car=r.race.cars[0];r.race.circuit={id:'fixture'};car.totalDistance=1000;
  car.distance=1000;r.setView('follow-classic');r._interactionCamera();const state=r._classicFollowState;
  r.setRace({...r.race,cars:[{...car,distance:0}]},{preserveCamera:true});assert.equal(r._classicFollowState,state);near(state.distance,0);
  r.race.cars.push({...car,id:1,distance:300});r.watch=1;near(r._interactionCamera().target.x,300);assert.equal(r._classicFollowState.id,1);
  r._makeRoad=()=>{};r.setRace({...r.race,cars:[{...car,distance:100}]});near(r._interactionCamera().target.x,100);assert.equal(r._classicFollowState.id,0);
});

test('both rear presets use close scenery and pit queries, keep tree shadows and omit the overview inset', () => {
  const {renderer:r}=fixture();let inset=0;const queries=[],queued=[];
  r.ctx={setTransform(){}};r._background=r._paintWorld=r._startLine=r._drawVehicle=r._label=r._compass=r._caption=r._queueWorldFaces=()=>{};
  r._inset=()=>{inset++;};r._queue=f=>queued.push(f);r._mesh=()=>({length:4.4,width:1.9});
  r.environment={query(_x,_y,radius){queries.push(radius);return[{faces:[{kind:'tree-shadow'}]}];}};
  r.pits={query(_x,_y,radius){queries.push(radius);return[];}};
  for(const mode of ['follow','follow-classic'])r.render({mode});
  assert.equal(inset,0);assert.equal(queued.length,2);assert(queries.every(radius=>radius===440));
});

test('path-follow heading crosses the signed-angle seam by the short arc', () => {
  const { renderer: r } = fixture(), car = r.race.cars[0], radius = 50;
  r.race.sample = s => ({x:radius*Math.sin(s/radius),y:radius*(1-Math.cos(s/radius)),elevation:10,angle:s/radius});
  car.speed=10;car.distance=Math.PI*radius;r.setView('follow');
  let previous=r._interactionCamera().yaw;
  for(let i=0;i<180;i++) {
    car.distance+=car.speed/60;r.advanceCamera(1/60);
    const yaw=r._interactionCamera().yaw;
    assert(yaw>=previous && yaw-previous<.01, 'no signed-angle flip');previous=yaw;
  }
});

test('distance damping uses elapsed time and settles without idle drift', () => {
  const { renderer: a } = fixture(), { renderer: b } = fixture();
  for(const r of [a,b]) { r.setView('follow');r._interactionCamera();r.race.cars[0].distance=3; }
  a.advanceCamera(.1);for(let frame=0;frame<6;frame++)b.advanceCamera(1/60);
  for(const key of ['x','y','z','eyeX','eyeY','eyeZ','eyeDistance','eyeVelocity'])near(a._followState[key],b._followState[key]);
  assert(a._followState.eyeDistance<a._followState.goalEyeDistance);
  for(let frame=0;frame<300;frame++)a.advanceCamera(1/60);
  near(a._followState.eyeDistance,a._followState.goalEyeDistance);near(a._followState.eyeVelocity,0);
  const settled={...a._followState};assert.equal(a.advanceCamera(1/60),false);assert.deepEqual(a._followState,settled);
});

test('camera reads and pointer controls never advance a pending follow interpolation', () => {
  const { renderer: r } = fixture();
  r.setView('follow'); r.advanceCamera(0);
  r.race.cars[0].distance=.5;r.advanceCamera(1/60);
  const state={...r._followState},anchor={x:490,y:510};
  const world=r._groundPoint(anchor.x,anchor.y,r._interactionCamera());
  r.pan(31,12,anchor);
  let p=r._project(world,r._interactionCamera());near(p.x,anchor.x+31);near(p.y,anchor.y+12);
  const zoomAnchor={x:550,y:510},zoomWorld=r._groundPoint(zoomAnchor.x,zoomAnchor.y,r._interactionCamera());
  r.zoom(1.4,zoomAnchor);r._interactionCamera();r._interactionCamera();
  p=r._project(zoomWorld,r._interactionCamera());near(p.x,zoomAnchor.x);near(p.y,zoomAnchor.y);
  assert.deepEqual(r._followState,state);
});

test('the lower rig anchors the car exactly above a climbing road and clears a bank floor', () => {
  const { renderer:r }=fixture(),car=r.race.cars[0];car.speed=30;
  r.race.sample=s=>({x:s,y:0,elevation:10+s*.08,angle:0});
  r.setView('follow');r._interactionCamera();car.distance=5;r.advanceCamera(1/60);
  const goal=r._followGoal(car),pose=r._followState,camera=r._interactionCamera(),position=eye(camera);
  for(const key of ['x','y','z'])near(pose[key],goal[key]);
  const screen=r._project(goal,camera);near(screen.x,camera.cx);near(screen.y,camera.cy);
  assert(position.z-r._displayHeight(10+pose.sampleDistance*.08)>=1.15);
  assert(Number.isFinite(camera.pitch),'uphill gaze stays finite; ground clearance, not a fixed world pitch, governs safety');
  r.terrainGeometry={sampleHeight:()=>position.z+2};r.advanceCamera(0,{snap:true});
  const raised=eye(r._interactionCamera());assert(raised.z>=position.z+2.65-1e-8);
});

test('large playback steps bound trailing lag; explicit timeline jumps remove it', () => {
  const {renderer:r}=fixture(),car=r.race.cars[0];
  car.speed=40;r.setView('follow');r._interactionCamera();car.distance=1000;
  assert.equal(r.advanceCamera(1/60),true);
  const pose=r._followState;near(r._interactionCamera().target.x,1000);
  assert(car.distance-pose.sampleDistance<=pose.trail*1.35+1e-8);
  assert(car.distance-pose.sampleDistance>=pose.trail*.65-1e-8);
  assert.equal(r.advanceCamera(0,{snap:true}),true);
  near(r._followState.eyeDistance,r._followState.goalEyeDistance);near(r._followState.eyeVelocity,0);
  const state=r._followState;assert.equal(r.advanceCamera(0,{snap:true}),false);assert.equal(r._followState,state);
});

test('new race, view and watched vehicle reset stale follow state', () => {
  const {renderer:r}=fixture();r.setView('follow');r._interactionCamera();r.race.cars[0].distance=10;r.advanceCamera(1/60);
  r._makeRoad=()=>{};r.setRace({...r.race,cars:[{...r.race.cars[0],distance:100}]});
  near(r._interactionCamera().target.x,100);
  r.race.cars[0].distance=200;r.setView('overview');r.setView('follow');
  near(r._interactionCamera().target.x,200);near(r.followYaw,0);
  r.race.cars.push({...r.race.cars[0],id:1,distance:300});r.watch=1;
  near(r._interactionCamera().target.x,300);
});

test('the last crossing fixes the view while the displayed car drives on for five seconds', () => {
  for(const mode of ['follow','follow-classic','overview','top']){
    const {renderer:r}=fixture(), race=r.race, car=race.cars[0];
    r.ctx={setTransform(){}};
    r._background=r._paintWorld=r._startLine=r._label=r._compass=r._caption=r._queueWorldFaces=r._inset=()=>{};
    r._mesh=()=>({length:4.4,width:1.9});
    r._drawRoadMotionBlur=r._queueRacingGuidance=()=>assert.fail('no driving effects on the fixed view');
    let drawn;
    r._drawVehicle=entry=>{drawn=entry;};
    r.setView(mode);
    car.distance=98;car.speed=20;
    r.advanceCamera(0,{snap:true});
    Object.assign(car,{distance:100,speed:45,finished:true,totalDistance:100});
    const moving={...car,finished:false};
    race.finishShot={carId:car.id,distance:100,speed:45,car:moving};
    r.advanceCamera(.05);
    const first=r._interactionCamera(),info=r.getState().followCamera;
    if(info)near(first.target.x,100);
    for(const seconds of [0,.1,1,5]){
      moving.distance=100+seconds*40;
      moving.speed=45-seconds*4;
      moving.brakeLightState={on:seconds>=1};
      assert.equal(r.advanceCamera(.05,{snap:seconds===1}),false);
      drawn=null;
      assert.equal(r.render({motionBlur:true,showLine:true}),false);
      assert.deepEqual(r._lastCamera,first);
      assert.deepEqual(r.getState().followCamera,info);
      assert.equal(r.startCue,null);
      assert.equal(drawn?.car,moving);
      near(drawn.position.x,moving.distance);
      assert.equal(r.getBrakeInfo()[0].active,seconds>=1);
      near(car.distance,100);
    }
    if(info){
      r.setRace({...race,finishShot:null,cars:[{...car,distance:-250,finished:false}]},{preserveCamera:true});
      r.advanceCamera(0,{snap:true});
      near(r._interactionCamera().target.x,-250);
    }
  }
});

test('redrawing a finish before camera advance uses the line and releases for another watch',()=>{
  const {renderer:r}=fixture(),race=r.race,car=race.cars[0];
  r.setView('follow');r._interactionCamera();
  race.finishShot={carId:0,distance:100,speed:40};
  car.distance=160;
  near(r._interactionCamera().target.x,100);
  race.cars.push({...car,id:1,distance:33});
  r.watch=1;
  r.advanceCamera(0,{snap:true});
  near(r._interactionCamera().target.x,33);
  race.cars[1].distance+=5;r.advanceCamera(.05);
  near(r._interactionCamera().target.x,38);
});

test('a flying generation preserves the same eye and distance damping across the lap seam', () => {
  const {renderer:r}=fixture(),length=1000,radius=length/(2*Math.PI),car=r.race.cars[0];
  r.race.circuit={id:'ring'};r.race.totalDistance=length;car.totalDistance=length;car.speed=20;
  r.race.sample=s=>({x:radius*Math.sin(s/radius),y:radius*(1-Math.cos(s/radius)),elevation:40,angle:s/radius});
  car.distance=length-.2;r.setView('follow');r._interactionCamera();car.distance=length+.2;r.advanceCamera(.02);
  const before=eye(r._interactionCamera()),oldDistance=r._followState.eyeDistance;
  r.setRace({...r.race,cars:[{...car,distance:.2,standingStartDistance:null}]},{preserveCamera:true});
  assert.deepEqual(eye(r._interactionCamera()),before);near(r._followState.eyeDistance,oldDistance-length);
  r.race.cars[0].distance+=.4;r.advanceCamera(.02);
  const after=eye(r._interactionCamera());assert(Math.hypot(after.x-before.x,after.y-before.y)<.5);
});

test('a fresh standing grid uses the exact start tangent and stays still while paused', t => {
  const previous=global.DrivingPose;t.after(()=>{if(previous===undefined)delete global.DrivingPose;else global.DrivingPose=previous;});
  global.DrivingPose=require('./driving-pose.js');
  const Race=require('./race-engine.js'),circuit=require('./circuits.js').find(c=>c.id==='taebaek'),{renderer:r}=fixture();
  r.race=new Race({circuit,vehicleIds:['supra'],racingLine:true,laps:1});r.setView('follow');
  const car=r.race.cars[0],body=global.DrivingPose.sampleCar(r.race,car),camera=r._interactionCamera(),position=eye(camera);
  near(camera.target.x,body.x);near(camera.target.y,body.y);near(wrap(camera.yaw-Math.PI/2-body.angle),0);
  near((position.x-body.x)*Math.cos(body.angle)+(position.y-body.y)*Math.sin(body.angle),-r._followDistance(car));
  const state={...r._followState};for(let i=0;i<60;i++)assert.equal(r.advanceCamera(1/60),false);
  assert.deepEqual(r._followState,state);near(r.getState().followCamera.verticalFovDegrees,32);
});

test('the chase eye occupies the actual past path instead of a rotated car-centred offset', () => {
  const {renderer:r}=fixture(),car=r.race.cars[0],radius=25;
  r.race.sample=s=>({x:radius*Math.sin(s/radius),y:radius*(1-Math.cos(s/radius)),elevation:10,angle:s/radius});
  car.speed=12;r.setView('follow');r._interactionCamera();
  for(let i=1;i<180;i++){
    car.distance=i/60*car.speed;r.advanceCamera(1/60);
    const pose=r._followState,prior=r.race.sample(pose.sampleDistance),position=eye(r._interactionCamera());
    near(position.x,prior.x);near(position.y,prior.y);assert(position.z>=r._displayHeight(10)+1.15-1e-8);assert(Number.isFinite(r._interactionCamera().pitch));
    const current=r.race.sample(car.distance),rigid={x:current.x-Math.cos(current.angle)*pose.trail,y:current.y-Math.sin(current.angle)*pose.trail};
    assert(Math.hypot(position.x-rigid.x,position.y-rigid.y)>2,'past-trajectory eye must differ from yaw-pivot orbit');
  }
});

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const rms = values => Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length);
function chase(r, speed, start, framePattern, duration, collectAfter=0, playback=1) {
  const car=r.race.cars[0];car.speed=speed;car.distance=start;r.setView('follow');r._interactionCamera();
  const frames=[],checkpoints=[];let elapsed=0,index=0,previous=r._followState.heading;
  while(elapsed<duration-1e-9){
    const checkpoint=Math.min(duration,Math.floor(elapsed+1e-8)+1);
    const dt=Math.min(framePattern[index++%framePattern.length],checkpoint-elapsed);
    elapsed+=dt;car.distance=start+elapsed*speed*playback;r.advanceCamera(dt);
    const heading=r._followState.heading;
    if(elapsed>collectAfter)frames.push({heading,rate:wrap(heading-previous)/dt,distance:car.distance});
    if(Math.abs(elapsed-checkpoint)<1e-8)checkpoints.push(heading);
    previous=heading;
  }
  return {frames,checkpoints};
}

test('millimetre-scale path ripples do not produce repeated straight/turn camera pulses', t => {
  const sample=s=>{
    const radius=250,k=2*Math.PI/10;
    return {x:radius*Math.sin(s/radius),y:radius*(1-Math.cos(s/radius))+.008*Math.sin(k*s),elevation:10,
      angle:Math.atan2(Math.sin(s/radius)+.008*k*Math.cos(k*s),Math.cos(s/radius))};
  };
  const results=[];
  for(const pattern of [[1/30],[1/60],[1/120,1/45,1/80,1/28]]){
    const {renderer:a}=fixture();a.race.sample=sample;
    const current=chase(a,100/3.6,-60,pattern,8,3),legacy={frames:current.frames.map(f=>({...f,rate:(wrap(sample(f.distance+.001).angle-sample(f.distance-.001).angle))/.002*(100/3.6)}))};
    const changes=frames=>frames.slice(1).map((v,i)=>v.rate-frames[i].rate);
    const ratio=rms(changes(current.frames))/rms(changes(legacy.frames));
    assert.ok(ratio<.20,'remove short direction pulses at every cadence, ratio '+ratio);
    assert.ok(current.frames.every(f=>f.rate>.06&&f.rate<.15),'continue turning through a gentle bend');
    results.push({pattern,ratio,checkpoints:current.checkpoints});
  }
  for(const result of results.slice(1))result.checkpoints.forEach((heading,i)=>{
    assert.ok(Math.abs(wrap(heading-results[0].checkpoints[i]))<.0025,'camera follows elapsed time across fixed/variable frame rates');
  });
  t.diagnostic(JSON.stringify(results.map(({pattern,ratio})=>({pattern,angularRippleRatio:+ratio.toFixed(5)}))));
});

test('sharp-course camera target has no adaptation-switch direction kinks', t => {
  const previous = global.DrivingPose;
  t.after(() => { if (previous === undefined) delete global.DrivingPose; else global.DrivingPose = previous; });
  global.DrivingPose = require('./driving-pose.js');
  const TrackRace = require('./race-engine.js'), circuits = require('./circuits.js');
  // Maximum change of direction gradient (rad/m²) over the actual bends.
  // These limits distinguish a smooth change of bend radius from a cusp
  // caused by switching the dominant look-ahead chord or quadrature count.
  const corners = [
    ['everland', 3860, .004], ['inje', 220, .005], ['yeongam', 3670, .012],
    ['yeongam-permanent', 145, .009], ['taebaek', 540, .004],
    ['bmw-incheon', 2385, .012], ['hmg-taean', 1940, .002],
    ['pocheon', 2730, .04], ['monza', 655, .008], ['silverstone', 4055, .004], ['spa', 240, .01]
  ];
  const reports = [];
  for (const [id, center, limit] of corners) {
    const { renderer: r } = fixture();
    r.race = new TrackRace({ circuit: circuits.find(c => c.id === id), vehicleIds: ['g80'], racingLine: true, laps: 1 });
    const car = r.race.cars[0]; car.speed = 12;
    const headings = [];
    for (let s = center - 30; s <= center + 30; s += .1) {
      car.distance = s;
      const goal = r._followGoal(car), body = global.DrivingPose.sampleCar(r.race, car, s);
      headings.push(goal.heading);
      assert.ok(Math.abs(wrap(goal.heading - body.angle)) < Math.PI*.5, id + ': do not look around the return leg');
    }
    const maximum = Math.max(...headings.slice(2).map((h, i) => Math.abs(wrap(h - headings[i + 1]) - wrap(headings[i + 1] - headings[i])) / .01));
    assert.ok(maximum < limit, id + ': abrupt camera direction-gradient change ' + maximum);
    reports.push({ id, maximumGradientChange: +maximum.toFixed(5) });
  }
  t.diagnostic(JSON.stringify(reports));
});

// A long lens on the driven path can briefly see a car's side at the end of
// a tiny hairpin. Enforce a bounded, continuous path-based view rather than
// moving the eye off-road just to stay in the car's local rear hemisphere.
test('actual sharp corners keep bounded viewing angles and cadence-independent motion at 1x, 2x and 3x', t => {
  const previous = global.DrivingPose;
  t.after(() => { if (previous === undefined) delete global.DrivingPose; else global.DrivingPose = previous; });
  global.DrivingPose = require('./driving-pose.js');
  const TrackRace = require('./race-engine.js'), circuits = require('./circuits.js');
  const reports = [], patterns = [[1 / 30], [1 / 60], [1 / 120, 1 / 45, 1 / 80, 1 / 28]];
  for (const [id, center] of [['everland', 3860], ['yeongam', 3670], ['pocheon', 2730], ['taebaek', 540], ['spa', 240]]) {
    const race = new TrackRace({ circuit: circuits.find(c => c.id === id), vehicleIds: ['g80'], racingLine: true, laps: 1 });
    for (const playback of [1, 2, 3]) {
      let reference = null, worstOffset = 0;
      for (const pattern of patterns) {
        const { renderer: r } = fixture(); r.race = race;
        const run = chase(r, 12, center - 45, pattern, 90 / (12 * playback), 0, playback);
        for (const frame of run.frames) {
          const body = global.DrivingPose.sampleCar(race, race.cars[0], frame.distance);
          worstOffset = Math.max(worstOffset, Math.abs(wrap(frame.heading - body.angle)));
        }
        const car = race.cars[0], goal = r._followGoal(car);
        for (const key of ['x', 'y', 'z']) near(r._followState[key], goal[key]);
        if (reference) run.checkpoints.forEach((heading, i) => {
          assert.ok(Math.abs(wrap(heading - reference[i])) < .012, id + ' ' + playback + 'x: fixed/uneven frame agreement');
        }); else reference = run.checkpoints;
      }
      assert.ok(worstOffset < Math.PI*.75, id + ' ' + playback + 'x: path-follow view remains bounded through the return leg');
      reports.push({ id, playback, maximumBodyOffsetDegrees: +(worstOffset * 180 / Math.PI).toFixed(2) });
    }
  }
  t.diagnostic(JSON.stringify(reports));
});

test('tight hairpins follow the trailing path without excessive early rotation or heading flips', () => {
  for(const radius of [6,12,25]){
    const {renderer:r}=fixture(),car=r.race.cars[0],length=Math.PI*radius;car.speed=radius*.8;
    r.race.sample=s=>s<0?{x:s,y:0,elevation:10,angle:0}:s>length?{x:-(s-length),y:radius*2,elevation:10,angle:Math.PI}:
      {x:radius*Math.sin(s/radius),y:radius*(1-Math.cos(s/radius)),elevation:10,angle:s/radius};
    let previous=null;
    for(let s=-40;s<length+40;s+=.25){
      car.distance=s;const goal=r._followGoal(car),actual=r.race.sample(s);
      assert.ok(Math.abs(wrap(goal.heading-actual.angle))<Math.PI*.75,'remain behind the car on radius '+radius+' at '+s);
      if(s<=-20)assert.ok(Math.abs(goal.heading)<.025,'do not rotate around an unseen return leg');
      if(previous!==null)assert.ok(Math.abs(wrap(goal.heading-previous))<.09,'no hairpin heading flip');
      previous=goal.heading;
    }
  }
});

test('Everland reported gentle corner maintains steady angular velocity at 30/60 Hz and uneven frames', t => {
  const previous=global.DrivingPose;
  t.after(()=>{if(previous===undefined)delete global.DrivingPose;else global.DrivingPose=previous;});
  global.DrivingPose=require('./driving-pose.js');
  const TrackRace=require('./race-engine.js'),circuit=require('./circuits.js').find(c=>c.id==='everland');
  const reports=[];
  for(const pattern of [[1/30],[1/60],[1/120,1/45,1/80,1/28]]){
    const {renderer:r}=fixture();r.race=new TrackRace({circuit,vehicleIds:['g80'],racingLine:true,laps:1});
    const run=chase(r,100/3.6,2490,pattern,6.1),frames=run.frames.filter(f=>f.distance>=2530&&f.distance<=2645);
    const rates=frames.map(f=>Math.abs(f.rate)),minimum=Math.min(...rates),maximum=Math.max(...rates);
    assert.ok(minimum>.065&&maximum<.155,'reported corner must neither straighten nor suddenly tighten: '+minimum+'..'+maximum);
    assert.ok(maximum/minimum<1.65,'reported corner turn-rate range: '+maximum/minimum);
    reports.push({pattern,minimum,maximum,checkpoints:run.checkpoints});
  }
  for(const report of reports.slice(1))report.checkpoints.forEach((heading,i)=>{
    assert.ok(Math.abs(wrap(heading-reports[0].checkpoints[i]))<.006,'real corner camera is stable across frame cadence');
  });
  t.diagnostic(JSON.stringify(reports.map(({pattern,minimum,maximum})=>({pattern,minDegreesPerSecond:+(minimum*180/Math.PI).toFixed(3),maxDegreesPerSecond:+(maximum*180/Math.PI).toFixed(3)}))));
});

test('Taebaek and Spa T1 keep the complete car framed in both rear presets at every cadence', t => {
  const previous=global.DrivingPose;t.after(()=>{if(previous===undefined)delete global.DrivingPose;else global.DrivingPose=previous;});
  global.DrivingPose=require('./driving-pose.js');
  const Race=require('./race-engine.js'),circuits=require('./circuits.js'),reports=[];
  for(const [id,center]of [['taebaek',540],['spa',240]])for(const [width,height]of [[346,346],[390,844],[1200,700]])for(const mode of ['follow','follow-classic']){
    const race=new Race({circuit:circuits.find(c=>c.id===id),vehicleIds:['supra'],racingLine:true,laps:1});
    const runs=[];
    for(const pattern of [[1/30],[1/60],[1/120,1/45,1/80,1/28]]){
      const {renderer:r}=fixture();r.race=race;r.width=width;r.height=height;
      const car=race.cars[0];car.speed=12;car.distance=center-45;r.setView(mode);r._interactionCamera();
      const checkpoints=[];let time=0,frame=0,minEdge=Infinity,maxPitch=0,maxEyeStep=0,lastEye=eye(r._interactionCamera());
      while(time<7.5-1e-9){
        const next=Math.min(7.5,Math.floor(time+1e-8)+1),dt=Math.min(pattern[frame++%pattern.length],next-time);
        time+=dt;car.distance=center-45+time*12;r.advanceCamera(dt);
        const camera=r._interactionCamera(),position=eye(camera),body=r._followSample(car,car.distance),pose=mode==='follow'?r._followState:r._classicFollowState;
        if(mode==='follow'){const past=r._followSample(car,pose.sampleDistance);near(position.x,past.x);near(position.y,past.y);assert(position.z>=past.z+1.15-1e-8);assert(Number.isFinite(camera.pitch));}else near(camera.pitch,.24);
        maxEyeStep=Math.max(maxEyeStep,Math.hypot(position.x-lastEye.x,position.y-lastEye.y)/dt);lastEye=position;
        maxPitch=Math.max(maxPitch,Math.abs(camera.pitch));
        const L=(car.spec.lengthMm||4500)/2000,W=(car.spec.widthMm||1900)/2000,H=(car.spec.heightMm||1400)/1000;
        for(const x of [-L,L])for(const y of [-W,W])for(const z of [0,H]){
          const slope=Math.atan(body.grade),longitudinal=x*Math.cos(slope)-z*Math.sin(slope);
          const p=r._project({x:body.x+Math.cos(body.angle)*longitudinal-Math.sin(body.angle)*y,y:body.y+Math.sin(body.angle)*longitudinal+Math.cos(body.angle)*y,z:body.z+.055+x*Math.sin(slope)+z*Math.cos(slope)},camera);
          // The composition retains a 10 px reserve around the whole
          // body, including the unusually tall 390 x 844 canvas at Spa T1.
          const margin=mode==='follow'?10:0;
          assert(p&&p.x>margin&&p.x<width-margin&&p.y>margin&&p.y<height-margin,id+' '+width+' '+mode+' distance='+car.distance+': complete body stays visible '+JSON.stringify(p));
          minEdge=Math.min(minEdge,p.x,width-p.x,p.y,height-p.y);
        }
        if(Math.abs(time-next)<1e-8)checkpoints.push({eye:position,heading:pose.heading});
      }
      runs.push(checkpoints);reports.push({id,width,height,mode,cadence:pattern.length===1?1/pattern[0]:'uneven',minimumFrameMarginPx:+minEdge.toFixed(2),maximumPitchDegrees:+(maxPitch*180/Math.PI).toFixed(2),maximumEyeSpeed:+maxEyeStep.toFixed(2)});
    }
    for(const run of runs.slice(1))run.forEach((p,i)=>{assert(Math.hypot(p.eye.x-runs[0][i].eye.x,p.eye.y-runs[0][i].eye.y)<(mode==='follow'?.002:.10),'camera position is cadence independent');assert(Math.abs(wrap(p.heading-runs[0][i].heading))<(mode==='follow'?.0002:.012));});
  }
  t.diagnostic(JSON.stringify(reports));
});

test('lower follow eye smoothly clears the actual road top planes under the car on Taebaek and Spa', t => {
  const previous=global.DrivingPose,previousRoad=global.CircuitRoad;
  t.after(()=>{if(previous===undefined)delete global.DrivingPose;else global.DrivingPose=previous;if(previousRoad===undefined)delete global.CircuitRoad;else global.CircuitRoad=previousRoad;});
  global.DrivingPose=require('./driving-pose.js');global.CircuitRoad=require('./circuit-road.js');
  const Race=require('./race-engine.js'),circuits=require('./circuits.js'),reports=[];
  const contains=(p,a,b,c)=>{
    const side=(u,v)=>(v.x-u.x)*(p.y-u.y)-(v.y-u.y)*(p.x-u.x),s=[side(a,b),side(b,c),side(c,a)];
    return s.every(v=>v>=-1e-7)||s.every(v=>v<=1e-7);
  };
  for(const [id,center]of [['taebaek',535],['spa',240]])for(const [width,height]of [[348,348],[390,844],[1200,700]]){
    const {renderer:r}=fixture();r.width=width;r.height=height;
    r.setRace(new Race({circuit:circuits.find(c=>c.id===id),vehicleIds:['supra'],racingLine:true,laps:1}));
    const car=r.race.cars[0];car.speed=12;car.distance=center-25;r.setView('follow');
    const heights=[];let maximumLift=0,minimumClearance=Infinity,checked=0,centerLift=0,centerMinimumLift=0;
    for(let s=center-25;s<=center+25;s+=.1){
      car.distance=s;r.advanceCamera(0,{snap:true});const camera=r._interactionCamera(),position=eye(camera),p=r._followSample(car,s),past=r._followSample(car,r._followState.sampleDistance);
      near(position.x,past.x);near(position.y,past.y);heights.push(position.z);maximumLift=Math.max(maximumLift,r._followState.eyeSafetyLiftM);
      if(Math.abs(s-center)<.05)centerLift=r._followState.eyeSafetyLiftM;
      const L=(car.spec.lengthMm||4500)/2000,W=(car.spec.widthMm||1900)/2000;
      const wheels=[{x:p.x,y:p.y},...[-.7,.7].flatMap(x=>[-.8,.8].map(y=>({x:p.x+Math.cos(p.angle)*x*L-Math.sin(p.angle)*y*W,y:p.y+Math.sin(p.angle)*x*L+Math.cos(p.angle)*y*W})))];
      for(let i=0;i<r.roadEdges.length;i++){
        const a=r.roadEdges[i],b=r.roadEdges[(i+1)%r.roadEdges.length];
        if(!wheels.some(w=>contains(w,a.left,b.left,b.right)||contains(w,a.left,b.right,a.right)))continue;
        const u={x:b.left.x-a.left.x,y:b.left.y-a.left.y,z:b.left.z-a.left.z},v={x:b.right.x-a.left.x,y:b.right.y-a.left.y,z:b.right.z-a.left.z};
        let nx=u.y*v.z-u.z*v.y,ny=u.z*v.x-u.x*v.z,nz=u.x*v.y-u.y*v.x;if(nz<0){nx=-nx;ny=-ny;nz=-nz;}
        if(Math.abs(nz)<1e-9)continue;
        const clearance=(nx*(position.x-a.left.x)+ny*(position.y-a.left.y)+nz*(position.z-a.left.z))/Math.hypot(nx,ny,nz);
        assert(clearance>.05,id+' '+width+' s='+s+': watched road top must face the camera, clearance '+clearance);
        minimumClearance=Math.min(minimumClearance,clearance);checked++;
        if(Math.abs(s-center)<.05)centerMinimumLift=Math.max(centerMinimumLift,r._followState.eyeSafetyLiftM-clearance*Math.hypot(nx,ny,nz)/nz+.25);
      }
    }
    const maximumHeightSecondDifference=Math.max(...heights.slice(2).map((z,i)=>Math.abs(z-2*heights[i+1]+heights[i])));
    assert(checked>500);assert(maximumHeightSecondDifference<.035,'camera elevation must not pop between local road faces: '+maximumHeightSecondDifference);
    reports.push({id,width,height,centerLiftM:+centerLift.toFixed(3),centerRequiredLiftM:+centerMinimumLift.toFixed(3),maximumLiftM:+maximumLift.toFixed(3),minimumPlaneClearanceM:+minimumClearance.toFixed(3),maximumHeightSecondDifferenceM:+maximumHeightSecondDifference.toFixed(5)});
  }
  const {renderer:flat}=fixture();flat.race.sample=s=>({x:s,y:0,elevation:40,angle:0});
  flat.roadEdges=[{left:{x:-100,y:-5,z:40},right:{x:-100,y:5,z:40}},{left:{x:100,y:-5,z:40},right:{x:100,y:5,z:40}}];
  flat.setView('follow');const state=flat._followPose(flat.race.cars[0]);near(state.eyeSafetyLiftM,0);const originalEyeZ=state.eyeZ;assert(originalEyeZ>=flat._displayHeight(40)+1.15&&originalEyeZ<flat._displayHeight(40)+3.5);
  // A separate upper return leg overlaps this road in XY. Its plane must not
  // raise the low camera on the lower road by twenty metres.
  const ground=flat._displayHeight(40);
  flat.roadEdges=[[-100,ground],[100,ground],[100,ground+20],[-100,ground+20]].map(([x,z])=>({left:{x,y:-5,z},right:{x,y:5,z}}));
  flat.advanceCamera(0,{snap:true});near(flat._followState.eyeSafetyLiftM,0);near(flat._followState.eyeZ,originalEyeZ);
  t.diagnostic(JSON.stringify(reports));
});

test('lower portrait camera frames the actual tuned Supra and displayed road through Spa and Taebaek', t => {
  const previous=global.DrivingPose,previousRoad=global.CircuitRoad;
  t.after(()=>{if(previous===undefined)delete global.DrivingPose;else global.DrivingPose=previous;if(previousRoad===undefined)delete global.CircuitRoad;else global.CircuitRoad=previousRoad;});
  global.DrivingPose=require('./driving-pose.js');global.CircuitRoad=require('./circuit-road.js');
  const Race=require('./race-engine.js'),Evolution=require('./tuning-evolution.js'),circuits=require('./circuits.js'),reports=[];
  for(const [id,from,to]of [['spa',200,285],['taebaek',500,580]]){
    const {renderer:r}=fixture();r.width=388;r.height=842;
    // Use the selected 418.2 PS entrant, its own racing line, and the actual
    // road surface. A stock-car fixture without setRace misses this framing.
    r.setRace(new Race({circuit:circuits.find(c=>c.id===id),entrants:Evolution.createPopulation({vehicleId:'supra',count:8,seed:31415,budget:30}),laps:1,surface:'dry'}));
    const car=r.race.cars[0];car.speed=12;car.standingStartDistance=null;r.setView('follow');let minimumMargin=Infinity,minimumAt=null;
    for(let s=from;s<=to;s+=.25){
      car.distance=s;r.advanceCamera(0,{snap:true});const body=r._followSample(car,s),camera=r._camera(car),slope=Math.atan(body.grade);
      for(const x of [-car.spec.lengthMm/2000,car.spec.lengthMm/2000])for(const y of [-car.spec.widthMm/2000,car.spec.widthMm/2000])for(const z of [0,car.spec.heightMm/1000]){
        const px=x*Math.cos(slope)-z*Math.sin(slope),p=r._project({x:body.x+Math.cos(body.angle)*px-Math.sin(body.angle)*y,y:body.y+Math.sin(body.angle)*px+Math.cos(body.angle)*y,z:body.z+.055+x*Math.sin(slope)+z*Math.cos(slope)},camera);
        assert(p,'all body corners project in front of the eye');const margin=Math.min(p.x,r.width-p.x,p.y,r.height-p.y);
        if(margin<minimumMargin){minimumMargin=margin;minimumAt=s;}
      }
    }
    assert(minimumMargin>10,id+': tuned car keeps 10 px portrait reserve, got '+minimumMargin+' at '+minimumAt+' m');
    reports.push({id,minimumMarginPx:minimumMargin,minimumAtM:minimumAt});
  }
  t.diagnostic(JSON.stringify(reports));
});

test('low follow camera clears actual terrain through natural uphill and downhill laps without changing physics', t => {
  const modules={DrivingPose:'driving-pose',CircuitRoad:'circuit-road',TrackEnvironment:'track-environment',CircuitTerrain:'circuit-terrain'};
  const previous=Object.fromEntries(Object.keys(modules).map(key=>[key,global[key]]));
  t.after(()=>{for(const [key,value]of Object.entries(previous)){if(value===undefined)delete global[key];else global[key]=value;}});
  for(const [key,file]of Object.entries(modules))global[key]=require('./'+file+'.js');
  const Race=require('./race-engine.js'),Evolution=require('./tuning-evolution.js'),circuits=require('./circuits.js'),reports=[];
  for(const id of ['taebaek','spa']){
    const entrant=Evolution.createPopulation({vehicleId:'supra',count:8,seed:31415,budget:30})[0];
    const race=new Race({circuit:circuits.find(c=>c.id===id),entrants:[entrant],laps:1,surface:'dry'}),car=race.cars[0];
    const {renderer:r}=fixture();r.width=388;r.height=842;r.setRace(race);r.setView('follow');r.advanceCamera(0);
    assert(r.terrainGeometry&&typeof r.terrainGeometry.sampleHeight==='function','actual terrain envelope is present');
    const snapshot=()=>JSON.stringify([race.time,race._ticks,race._accumulator,car.distance,car.speed,car.acceleration,car.lap,car.lapTimes,car.finished,car.finishTime,car.transmission,car.telemetry]);
    let frames=0,uphill=0,downhill=0,minimumRoadClearance=Infinity,minimumTerrainClearance=Infinity,minHorizon=Infinity,maxHorizon=-Infinity,levelSamples=0,visibleLevelHorizon=0;
    const hiddenLevelSamples=[];
    while(!race.finished&&race.time<400){
      // Frame-cadence equivalence is covered above; sample two complete,
      // naturally driven laps at 10 Hz to keep this terrain check inexpensive.
      const dt=.1;race.step(dt);const before=snapshot();
      r.advanceCamera(dt);const camera=r._camera(car),position=eye(camera),pose=r._followState,past=r._followSample(car,pose.sampleDistance),body=r._followSample(car,car.distance);
      assert.equal(snapshot(),before,'camera clock must not change physical progress or gearbox state');
      near(position.x,past.x);near(position.y,past.y);
      const roadClearance=position.z-past.z,floor=r.terrainGeometry.sampleHeight(position.x,position.y);
      assert(roadClearance>=1.15-1e-8,id+' road clearance at '+car.distance);
      assert(Number.isFinite(floor)&&position.z-floor>=.65-1e-8,id+' terrain clearance at '+car.distance);
      assert(Number.isFinite(camera.pitch));
      const anchor=r._project({x:body.x,y:body.y,z:body.z+.65},camera);assert(anchor);near(anchor.x,camera.cx);near(anchor.y,camera.cy);
      minimumRoadClearance=Math.min(minimumRoadClearance,roadClearance);minimumTerrainClearance=Math.min(minimumTerrainClearance,position.z-floor);
      uphill+=Number(body.grade>.03);downhill+=Number(body.grade<-.03);
      const horizon=(camera.cy-camera.f*Math.tan(camera.pitch))/r.height;minHorizon=Math.min(minHorizon,horizon);maxHorizon=Math.max(maxHorizon,horizon);
      if(Math.abs(body.grade)<.015&&Math.abs(body.curvature)<.0018){levelSamples++;visibleLevelHorizon+=Number(horizon>.05&&horizon<.60);if(!(horizon>.05&&horizon<.60)&&hiddenLevelSamples.length<5)hiddenLevelSamples.push({distance:car.distance,horizon,bodyGrade:body.grade,pastGrade:past.grade,safetyLift:pose.eyeSafetyLiftM});}
      frames++;
    }
    assert(car.finished&&!car.dnf,'natural standing-start lap completes');
    assert(uphill>20&&downhill>20,'actual course covers sustained climbing and descending');
    reports.push({id,frames,uphill,downhill,minimumRoadClearance,minimumTerrainClearance,minHorizon,maxHorizon,levelSamples,visibleLevelHorizonFraction:visibleLevelHorizon/levelSamples,hiddenLevelSamples,finishTime:car.finishTime});
  }
  t.diagnostic(JSON.stringify(reports));
});
