/* Tourist access followed by continuous T13 laps or fixed-gate BTG attempts.
 * Each car's odometer crosses zero at its first timing line, after the outlap. */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mod = (v, l) => ((v % l) + l) % l;
  const APPROACH = 12 / 3.6, ACCESS = 30 / 3.6;
  // The three ticket posts display 30 km/h for the next 300 m (Lärmschutz).
  // The subsequent roll-on to 60 is the simulated driver's acceleration policy.
  const NOISE_ZONE_M = 300, ROLL_ON_ACCEL = 1.3, ROLL_ON_SPEED = 60 / 3.6;
  // Distances along this driver's line, measured back from the first T13 beam.
  // Use the full racing envelope before the Hohenrain braking zone.
  const BUILD_PACE_M = 550, FULL_PACE_M = 330;
  const smooth = x => {const t=clamp(x,0,1);return t*t*(3-2*t);};
  const ROLL_ON_M = (ROLL_ON_SPEED ** 2 - ACCESS ** 2) / (2 * ROLL_ON_ACCEL);
  // Begin choosing the full-throttle gear while the driver is still rolling on.
  // 3.25 s allows several rev-matched downshifts at the modeled 0.65 s interval.
  const PRESELECT_SPEED = ROLL_ON_SPEED - ROLL_ON_ACCEL * 3.25;
  const PRESELECT_M = (PRESELECT_SPEED ** 2 - ACCESS ** 2) / (2 * ROLL_ON_ACCEL);
  const CHECK_SECONDS = 1.0, LIFT_SECONDS = 1.6, CLOSE_SECONDS = 1.6;
  const SIGNAL_PERIOD_MS = 720;

  // Each car has a different racing line and horizontal arc length. Invert
  // its canonical station map instead of treating source metres as odometer metres.
  function atStation(sample, length, station) {
    if (station === 0) return 0;
    let low = 0, high = length;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) * .5;
      if (sample(mid).centerS < station) low = mid; else high = mid;
    }
    return (low + high) * .5;
  }

  // A gantry can be oblique to the road. Locate the crossing of the actual
  // beam axis with this car's curve within the mapped station neighbourhood.
  function atBeam(sample, estimate, structure) {
    const [a,b] = structure.ends;
    const signed = d => {
      const p=sample(d);
      return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
    };
    let lo=estimate-25, hi=estimate+25;
    const direction=Math.sign(signed(hi));
    if (!direction || Math.sign(signed(lo))===direction) throw new Error('BTG timing beam does not cross the driving line.');
    for (let i=0;i<38;i++) {
      const mid=(lo+hi)*.5;
      if (signed(mid)*direction>=0) hi=mid; else lo=mid;
    }
    return (lo+hi)*.5;
  }

  // Match position, tangent and signed curvature at both ends so steering
  // unwinds continuously between the access lane and each car's flying line.
  function join(a, b, circuitLength) {
    const scale = Math.max(1, Math.hypot(a.x-b.x, a.y-b.y));
    function endpoint(p) {
      const dx = Math.cos(p.angle), dy = Math.sin(p.angle), k = p.curvature || 0;
      return [
        [p.x, dx * scale, -dy * k * scale ** 2],
        [p.y, dy * scale, dx * k * scale ** 2],
        [p.z ?? p.elevation ?? 0, (p.grade || 0) * scale, 0]
      ];
    }
    const end = endpoint(b);
    const coefficients = endpoint(a).map(([start, velocity, accel], i) => {
      const positionGap = end[i][0] - start - velocity - accel / 2;
      const velocityGap = end[i][1] - velocity - accel;
      const accelGap = end[i][2] - accel;
      return [start, velocity, accel / 2, 10 * positionGap - 4 * velocityGap + accelGap / 2,
        -15 * positionGap + 7 * velocityGap - accelGap, 6 * positionGap - 3 * velocityGap + accelGap / 2];
    });
    function position(t) {
      return coefficients.map(([p,q,r,s,u,v]) => p+t*(q+t*(r+t*(s+t*(u+t*v)))));
    }
    const count = Math.ceil(scale * 2), arc = [0];
    let previous = position(0);
    for (let i=1; i<=count; i++) {
      const next = position(i/count);
      arc.push(arc[i-1]+Math.hypot(next[0]-previous[0], next[1]-previous[1]));
      previous=next;
    }
    let cs = (b.centerS ?? a.centerS) - (a.centerS ?? b.centerS);
    if (cs > circuitLength/2) cs -= circuitLength;
    if (cs < -circuitLength/2) cs += circuitLength;
    const length = arc[count];
    return { length, sample(distance) {
      const s = clamp(distance,0,length);
      let lo=0, hi=count;
      while (lo+1<hi) { const m=(lo+hi)>>1; if (arc[m]<=s) lo=m; else hi=m; }
      const t=(lo+(s-arc[lo])/(arc[hi]-arc[lo]))/count;
      const [x,y,z] = position(t);
      const velocity=coefficients.map(([,q,r,s,u,v])=>q+t*(2*r+t*(3*s+t*(4*u+5*v*t))));
      const [dx,dy,dz]=velocity, speed=Math.hypot(dx,dy);
      const [ddx,ddy]=coefficients.map(([,,r,s,u,v])=>2*r+t*(6*s+t*(12*u+20*v*t)));
      return {x,y,z,elevation:z,angle:Math.atan2(dy,dx),grade:dz/speed,curvature:(dx*ddy-dy*ddx)/speed**3,
        centerS:mod((a.centerS ?? b.centerS)+cs*t,circuitLength)};
    } };
  }

  function timingFor(route,repeatMode,circuitLength) {
    return Object.freeze(repeatMode==='continuous'
      ? {format:'T13',startCenterS:route.timingT13CenterS,finishCenterS:route.timingT13CenterS,lengthM:circuitLength}
      : {format:'BTG',startCenterS:route.timingStartCenterS,finishCenterS:route.timingFinishCenterS,lengthM:route.timedLength});
  }

  function create(route, car, sample, circuitLength, timing=timingFor(route,'gate',circuitLength)) {
    const length=car.trackLength, station=s=>atStation(sample,length,s);
    const fullLap=timing.format==='T13';
    const start=atBeam(sample,station(timing.startCenterS),fullLap?route.t13:route.bridge);
    const finish=fullLap?start:atBeam(sample,station(timing.finishCenterS),route.gantry);
    const timedLength=fullLap?length:mod(finish-start,length);
    // Once the two strips of asphalt overlap, unwind the approach angle on the
    // right half of the straight. Following the access-road survey node all the
    // way to the middle forced the driver to straighten in the last few metres.
    const road=route.returnRoute, merge=station(route.mergeCenterS+72), exit=station(route.exitCenterS)-32;
    const drivingLane=route.drivingPath || route, drivingRoad=drivingLane.returnRoute;
    const laneEnd=atStation(drivingLane.sample,drivingLane.length,route.mergeCenterS-31);
    const returnLaneEnd=drivingRoad.joinDistance+laneEnd;
    const middle=route.sample(route.length), rightOffset=1.6;
    const right={...middle, x:middle.x-Math.sin(middle.angle)*rightOffset,
      y:middle.y+Math.cos(middle.angle)*rightOffset, angle:middle.angle-1.8*Math.PI/180, curvature:0};
    const unwind=join(drivingLane.sample(laneEnd),right,circuitLength), settle=join(right,sample(merge),circuitLength);
    const firstTail={length:unwind.length+settle.length, sample(s) {
      return s<unwind.length?unwind.sample(s):settle.sample(s-unwind.length);
    }}, returnTail=firstTail;
    const diverge=join(sample(exit),{...road.sample(0),centerS:route.exitCenterS},circuitLength);
    const joinToStart=mod(start-merge,length);
    const firstDistance=-(laneEnd+firstTail.length+joinToStart);
    const exitStart=timedLength+mod(exit-finish,length), returnStart=exitStart+diverge.length;
    const cycle=fullLap?length:returnStart+returnLaneEnd+returnTail.length+joinToStart;
    const layout=Object.freeze({start, timedLength, firstDistance, firstTail, route, road, drivingLane, drivingRoad, laneEnd, returnLaneEnd, exitStart,
      diverge, returnStart, returnTail, merge, cycle, halfCarLength:(car.spec.lengthMm||4500)/2000});
    return {layout,timing,repeatMode:fullLap?'continuous':'gate',lane:route.lane ?? 'middle',phase:'approach',gateOpen:0,routeDistance:0,visit:0,waitingSince:null,clearedAt:null,
      kickdown:null,
      indicator:null,indicatorOn:false,indicatorSinceMs:0,indicatorClockMs:null};
  }

  function locate(entry,d) {
    const g=entry.layout, first=d<0, visit=first?0:Math.floor(d/g.cycle)+1;
    const local=first?d-g.firstDistance:d-(visit-1)*g.cycle;
    if (!first && (entry.repeatMode==='continuous' || local < g.exitStart)) return {flying:g.start+local, local,visit,
      section:local<g.timedLength?'timed':'between',progress:visit-1+Math.min(1,local/g.timedLength)};
    if (!first && local < g.returnStart) return {path:g.diverge,s:local-g.exitStart,section:'diverge',visit,progress:visit};
    const route=first?g.drivingLane:g.drivingRoad, tail=first?g.firstTail:g.returnTail;
    const s=first?local:local-g.returnStart;
    const laneEnd=first?g.laneEnd:g.returnLaneEnd;
    const fromGate=s-route.gateDistance;
    if (s < laneEnd) return {path:route,route,s,fromGate,visit,section:'lane',progress:visit};
    if (s < laneEnd+tail.length) return {path:tail,s:s-laneEnd,fromGate,visit,section:'merge',progress:visit};
    return {flying:g.merge+s-laneEnd-tail.length,fromGate,visit,section:'outlap',progress:visit};
  }

  function accessPose(pos,d) {
    const p=pos.path.sample(Math.max(0,pos.s)), back=Math.min(0,pos.s);
    const z=(p.z ?? p.elevation ?? 0)+back*(p.grade||0);
    return {...p, x:p.x+back*Math.cos(p.angle), y:p.y+back*Math.sin(p.angle), z,elevation:z,
      curvature:p.curvature||0,centerS:p.centerS ?? pos.route?.mergeCenterS, s:pos.s,absoluteDistance:d,pathKind:'entry'};
  }

  function gateStop(car,route) { return route.gateDistance-car.entry.layout.halfCarLength-.8; }

  function updateIndicator(entry,side,clockMs) {
    if (side!==entry.indicator) {
      entry.indicator=side;
      entry.indicatorSinceMs=clockMs;
    }
    entry.indicatorPhaseMs=side===null?0:(clockMs-entry.indicatorSinceMs)%SIGNAL_PERIOD_MS;
    entry.indicatorOn=side!==null && entry.indicatorPhaseMs<SIGNAL_PERIOD_MS/2;
  }

  // The display supplies unscaled elapsed time even on frames with no physics
  // tick. Headless races without a playback clock run their signals at 1x.
  function setIndicatorClock(entry,clockMs) {
    entry.indicatorClockMs=clockMs;
    updateIndicator(entry,entry.indicator,clockMs);
  }

  function state(car,now) {
    const entry=car.entry, pos=locate(entry,car.distance), g=entry.layout;
    let side=null, phase=pos.section;
    if (pos.section==='lane') {
      const {route,s}=pos, stop=gateStop(car,route);
      if (pos.visit!==entry.visit) {entry.visit=pos.visit;entry.waitingSince=null;entry.clearedAt=null;entry.gateOpen=0;}
      entry.routeDistance=Math.max(0,s);
      if (entry.waitingSince===null && s>=stop-1e-6 && car.speed<.01) entry.waitingSince=now;
      if (entry.waitingSince!==null) {
        entry.gateOpen=clamp((now-entry.waitingSince-CHECK_SECONDS)/LIFT_SECONDS,0,1);
        if (s>route.gateDistance+g.halfCarLength+.8 && entry.clearedAt===null) entry.clearedAt=now;
      }
      phase=entry.waitingSince===null ? (pos.visit?'returning':'approach') :
        entry.gateOpen===0?'waiting':entry.gateOpen<1?'opening':'released';
      if (s>route.gateDistance && entry.waitingSince!==null) side=route.mergeIndicator;
      else if (pos.visit && s<12) side='right';
    } else {
      if (pos.section==='diverge') entry.routeDistance=0;
      if (pos.section==='merge' || pos.section==='outlap') entry.routeDistance=pos.visit?g.returnLaneEnd:g.laneEnd;
      if (pos.section==='diverge') {phase='returning';side='right';}
      if (pos.section==='merge') {phase='released';side=g.route.mergeIndicator;}
      if (pos.section==='between' && entry.repeatMode!=='continuous' && pos.local>=g.exitStart-45) side='right';
    }
    if (entry.clearedAt!==null)
      entry.gateOpen=1-clamp((now-entry.clearedAt-.4)/CLOSE_SECONDS,0,1);
    if (car.finished || car.dnf) {phase=car.finished?'finished':'dnf';side=null;}
    updateIndicator(entry,side,entry.indicatorClockMs ?? now*1000);
    entry.phase=phase;
    entry.noiseZoneRemainingM=Number.isFinite(pos.fromGate) && pos.fromGate>=0 && pos.fromGate<NOISE_ZONE_M
      ? NOISE_ZONE_M-pos.fromGate : null;
    entry.rollingOn=pos.fromGate>=NOISE_ZONE_M && pos.fromGate<NOISE_ZONE_M+ROLL_ON_M;
    return pos;
  }

  // Estimate a comfortable access speed: slow in front of the scanner,
  // stop with the nose short of the arm, and accelerate on the exit lane.
  function speedLimit(car,pos) {
    const entry=car.entry, g=entry.layout;
    if (pos.section==='lane') {
      const stop=gateStop(car,pos.route), gap=stop-pos.s;
      if (entry.waitingSince===null || (entry.clearedAt===null && entry.gateOpen<1))
        return Math.min(ACCESS, Math.sqrt(APPROACH**2+2*1.3*Math.max(0,gap-28)), Math.sqrt(2*1.5*Math.max(0,gap)));
      return pos.s<pos.route.gateDistance+9?APPROACH:ACCESS;
    }
    if (pos.section==='diverge') return ACCESS;
    // Odometer distance follows this vehicle's chosen lane, including a BTG
    // return. Cones end before the noise restriction on the straight does.
    if (pos.fromGate < NOISE_ZONE_M) return ACCESS;
    if (pos.fromGate < NOISE_ZONE_M + ROLL_ON_M)
      return Math.sqrt(ACCESS**2 + 2*ROLL_ON_ACCEL*(pos.fromGate-NOISE_ZONE_M));
    // Brake for the mapped access-road turn only after crossing the BTG finish.
    if (pos.section==='between' && entry.repeatMode!=='continuous') return Math.sqrt(ACCESS**2+2*2.2*Math.max(0,g.exitStart-pos.local));
    return Infinity;
  }

  function automaticPlan(pos,car) {
    if (pos?.fromGate>=0 && car?.entry.timing.format==='T13' && car.distance < -BUILD_PACE_M)
      return 'pace';
    if (!(pos?.fromGate>=0 && pos.fromGate<NOISE_ZONE_M+ROLL_ON_M)) return undefined;
    return pos.fromGate<NOISE_ZONE_M+PRESELECT_M?'cruise':'prepareAcceleration';
  }

  // The posted limit is fixed. Model small, smooth pedal corrections underneath
  // it using distance, so a replay or a different frame rate has the same speed.
  function driverTarget(car,pos,distance,limit) {
    const s=pos.fromGate;
    if (s>30 && s<NOISE_ZONE_M) {
      const phase=(car.id+pos.visit)*1.73;
      const drift=.76+.53*Math.sin(.147*s+phase)+.23*Math.sin(.281*s-phase);
      const taper=smooth((s-30)/15)*smooth((NOISE_ZONE_M-s)/12);
      return Math.min(limit,ACCESS-drift*taper/3.6);
    }
    if (distance < -FULL_PACE_M && pos.section==='outlap' && car.entry.timing.format==='T13'
        && s>=NOISE_ZONE_M+ROLL_ON_M) {
      if (distance <= -BUILD_PACE_M) {
        const cruise=(98.7+.75*Math.sin(s*.047)+.45*Math.sin(s*.091))/3.6;
        return Math.min(limit,cruise);
      }
      // Scale the corner and braking profile together. Once the driver commits,
      // the same tyre, grade, condition and power limits apply as on a timed lap.
      const progress=smooth((BUILD_PACE_M+distance)/(BUILD_PACE_M-FULL_PACE_M));
      // A lower-powered car may already be above 78% at the handover.
      // Releasing cruise must not by itself command a brake application.
      const initial=Math.min(limit,Math.max(100/3.6,limit*.78));
      return initial+(limit-initial)*progress;
    }
    return limit;
  }

  const api=Object.freeze({timingFor,create,locate,accessPose,gateStop,state,speedLimit,setIndicatorClock,
    automaticPlan,driverTarget,buildPaceM:BUILD_PACE_M,fullPaceM:FULL_PACE_M,rollOnSpeedMps:ROLL_ON_SPEED});
  root.NordschleifeTouristRun=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
