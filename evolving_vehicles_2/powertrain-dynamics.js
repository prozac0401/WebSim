/* Deterministic stepped-transmission physics. Shift times, torque retention,
 * WOT scheduling and instantaneous rev-matched downshifts are simulation
 * assumptions, not measured factory shift maps. No telemetry dependency. */
(function (root) {
  'use strict';
  const PROFILES = root.PowertrainProfiles || (typeof require === 'function' ? require('./powertrain-profiles.js') : null);
  if (!PROFILES) throw new Error('Load powertrain-profiles.js before powertrain-dynamics.js.');
  const internal = new WeakMap();
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
  const MODEL = Object.freeze({ minimumDownshiftIntervalSeconds: .65, downshiftFraction: .53,
    loadedDownshiftFraction: .82, loadedPreviousGearCeilingFraction: .90,
    powerMatchedKickdownFraction: .99, cruiseUpshiftForceReserve: 1.20,
    downshift: 'instantaneous rev-matched estimate; no full torque interruption' });

  function describeGearing(car) {
    const profile = PROFILES.resolve(car), spec = car.spec || car.entrant?.spec || {};
    const gearCount = Number.isInteger(profile.gearCount) ? profile.gearCount : 0;
    const finalDrives = Array.isArray(profile.finalDriveRatios) && profile.finalDriveRatios.length === gearCount
      ? profile.finalDriveRatios : Array(gearCount).fill(profile.finalDriveRatio);
    const sourced = gearCount > 0 && Array.isArray(profile.gearRatios) && profile.gearRatios.length === gearCount
      && profile.gearRatios.every(ratio => Number.isFinite(ratio) && ratio > 0)
      && finalDrives.every(ratio => Number.isFinite(ratio) && ratio > 0);
    const rear = profile.drivenAxle === 'rear' || spec.factoryDrive === 'rwd';
    const nominalRadiusM = Math.max(.15, finite(rear ? spec.rearTireRadiusMm : spec.frontTireRadiusMm, 320) / 1000);
    const rollingRadiusScale = clamp(finite(profile.rollingRadiusScale, 1), .9, 1.02);
    const factoryReduction = car.entrant?.factorySpec?.reduction;
    const tunedFinalDriveScale = factoryReduction > 0 && spec.reduction > 0 ? spec.reduction / factoryReduction : 1;
    const totalRatios = Array.from({ length: gearCount }, (_, i) => sourced
      ? profile.gearRatios[i] * finalDrives[i] * tunedFinalDriveScale
      : Math.max(1, finite(profile.total1stReduction, 13.5)) * Math.pow(clamp(finite(profile.ratioStep, .75), .5, .92), i) * tunedFinalDriveScale);
    const shiftRPM = finite(profile.shiftRPM, 6000);
    let upshiftRPMByGear = profile.upshiftRPMByGear, finalGearKickdownRPM = null;
    if (profile.matchPowerOnFinalUpshift && gearCount >= 2) {
      const powerPs = finite(car.powerPs, spec.powerPs), torqueNm = finite(car.torqueNm, spec.torqueNm);
      if (powerPs > 0 && torqueNm > 0) {
        // The race bounds wheel force by both torque and power. At P = Tω the
        // next gear can deliver full power; never hold the lower gear beyond its limiter.
        const nextGearPowerRPM = powerPs * 735.49875 / torqueNm * 60 / (2 * Math.PI);
        const lowerGearRPM = nextGearPowerRPM * totalRatios[gearCount - 2] / totalRatios[gearCount - 1];
        const threshold = clamp(lowerGearRPM, shiftRPM, profile.maxRPM);
        if (threshold > shiftRPM) {
          upshiftRPMByGear = { ...upshiftRPMByGear, [gearCount - 1]: threshold };
          finalGearKickdownRPM = threshold * MODEL.powerMatchedKickdownFraction;
        }
      }
    }
    return { totalRatios, nominalRadiusM, rollingRadiusScale, effectiveRadiusM: nominalRadiusM * rollingRadiusScale,
      tunedFinalDriveScale, ratioStatus: profile.ratioStatus || 'estimated', sourceId: profile.ratioSourceId || null,
      shiftRPM, upshiftRPMByGear, finalGearKickdownRPM,
      schedule: 'estimated-wide-open-throttle' };
  }

  function upshiftRPM(gearing, gear) {
    return gearing.upshiftRPMByGear?.[gear] ?? gearing.shiftRPM;
  }

  function shouldDownshift(gearing, gear, rpm, previousRPM, loaded) {
    if (loaded && gear === gearing.totalRatios.length && gearing.finalGearKickdownRPM !== null) {
      return previousRPM < gearing.finalGearKickdownRPM;
    }
    return loaded
      ? rpm < gearing.shiftRPM * MODEL.loadedDownshiftFraction && previousRPM < gearing.shiftRPM * MODEL.loadedPreviousGearCeilingFraction
      : rpm < gearing.shiftRPM * MODEL.downshiftFraction && previousRPM < gearing.shiftRPM * .86;
  }

  function gearSpeedAtRPM(car, gear, rpm) {
    const g = describeGearing(car), ratio = g.totalRatios[gear - 1];
    return ratio && Number.isFinite(rpm) ? rpm / ratio * (2 * Math.PI * g.effectiveRadiusM) / 60 : null;
  }

  function configuration(car) {
    const profile = PROFILES.resolve(car), gearing = describeGearing(car);
    const stepped = profile.powertrainType !== 'electric' && gearing.totalRatios.length > 0;
    const idle = stepped ? Math.max(500, finite(profile.idleRPM, 900)) : 0;
    const shiftRPM = Math.max(idle + 1000, finite(profile.shiftRPM, 6000));
    // Profiles supply the documented calibration; these defaults also keep
    // standalone callers using older profile fixtures deterministic.
    const fallback = profile.transmissionType === 'MT' ? [.45, 0] : profile.transmissionType === 'DCT' ? [.12, .85] : [.25, .65];
    return { profile, gearing, stepped, idle, shiftRPM, maxRPM: Math.max(shiftRPM, finite(profile.maxRPM, 7000)),
      duration: stepped ? clamp(finite(profile.shiftModel?.upshiftDurationS, fallback[0]), 0, 2) : 0,
      retention: stepped ? clamp(finite(profile.shiftModel?.torqueRetention, fallback[1]), 0, 1) : 1,
      sinceShift: MODEL.minimumDownshiftIntervalSeconds };
  }

  function wheelRPM(data, speed) { return Math.max(0, finite(speed)) * 60 / (2 * Math.PI * data.gearing.effectiveRadiusM); }
  function scheduledGear(data, speed) {
    if (!data.stepped) return null;
    const rpm = wheelRPM(data, speed), ratios = data.gearing.totalRatios;
    let gear = 1;
    while (gear < ratios.length && rpm * ratios[gear - 1] >= upshiftRPM(data.gearing, gear)) gear++;
    return gear;
  }

  function preview(car, speed) {
    // Pure future-speed envelope. Never borrow a current shifting/low-gear
    // state, and never advance a timer while guidance samples the road ahead.
    const data = internal.get(car.transmission) || configuration(car), gear = scheduledGear(data, speed);
    if (!gear) return null; // EV, IVT and identity-free fixtures retain their original force envelope.
    const totalRatio = data.gearing.totalRatios[gear - 1];
    const rpm = Math.max(data.idle, wheelRPM(data, speed) * totalRatio);
    return { gear, rpm, totalRatio, effectiveRadiusM: data.gearing.effectiveRadiusM,
      torqueFactor: rpm >= data.maxRPM ? 0 : 1, ratioStatus: data.gearing.ratioStatus };
  }

  function create(car) {
    const data = configuration(car), gear = scheduledGear(data, car.speed);
    const state = { transmissionType: data.profile.transmissionType, gearCount: data.gearing.totalRatios.length || null,
      gear, rpm: 0, shifting: false, fromGear: null, toGear: null, neutral: false,
      torqueFactor: 1, appliedTorqueFactor: 1, remainingSeconds: 0, durationSeconds: 0,
      shiftCount: 0, upshiftCount: 0, downshiftCount: 0,
      totalRatio: gear ? data.gearing.totalRatios[gear - 1] : finite(car.driveReduction, car.reduction || 13.5),
      effectiveRadiusM: gear ? data.gearing.effectiveRadiusM : data.gearing.nominalRadiusM,
      ratioStatus: data.gearing.ratioStatus };
    internal.set(state, data);
    updateRPM(car, state);
    return state;
  }

  function updateRPM(car, state = car.transmission) {
    const data = internal.get(state);
    if (!data || !data.stepped) return state;
    const ratios = data.gearing.totalRatios;
    const progress = state.shifting ? 1 - state.remainingSeconds / state.durationSeconds : 1;
    state.totalRatio = state.shifting ? ratios[state.fromGear - 1] + (ratios[state.toGear - 1] - ratios[state.fromGear - 1]) * progress : ratios[state.gear - 1];
    state.rpm = Math.max(data.idle, wheelRPM(data, car.speed) * state.totalRatio);
    state.neutral = state.shifting && data.profile.transmissionType === 'MT' && data.retention === 0;
    state.torqueFactor = state.rpm >= data.maxRPM ? 0 : state.shifting ? data.retention : 1;
    return state;
  }

  function automaticTarget(car, state, data, input) {
    const preparing = input.automaticPlan === 'prepareAcceleration';
    const pacing = input.automaticPlan === 'pace';
    if ((!preparing && !pacing && input.automaticPlan !== 'cruise') ||
      (state.transmissionType !== 'AT' && state.transmissionType !== 'DCT' &&
       !(pacing && state.transmissionType==='MT'))) return null;
    if (data.sinceShift + 1e-12 < MODEL.minimumDownshiftIntervalSeconds) return state.gear;
    const speed = preparing ? Math.max(car.speed, finite(input.accelerationSpeedMps)) : car.speed;
    const wheel = wheelRPM(data, speed), ratios = data.gearing.totalRatios;
    const factor = clamp(finite(input.powerFactor, 1), 0, 1);
    const efficiency = finite(car.efficiency, finite(car.spec?.efficiency, 1));
    const torque = finite(car.torqueNm, car.spec?.torqueNm) * factor * efficiency / data.gearing.effectiveRadiusM;
    const power = finite(car.activePowerPs, finite(car.powerPs, car.spec?.powerPs) * factor);
    const powerForce = power * 735.49875 * efficiency / Math.max(4, speed);
    const demand = Math.max(0, finite(input.requestedForceN));
    const cruiseRPM = pacing ? Math.max(data.idle*1.4,data.shiftRPM*.21) :
      Math.max(data.idle * 1.65, data.shiftRPM * .25);
    let cruising = null, strongest = state.gear, bestForce = 0;
    for (let gear = 1; gear <= ratios.length; gear++) {
      const rpm = wheel * ratios[gear - 1];
      // A gear beyond its scheduled WOT shift would be abandoned as soon as
      // normal acceleration resumes. Never select one past its hard limiter.
      if (rpm >= data.maxRPM || (gear < ratios.length && rpm >= upshiftRPM(data.gearing, gear))) continue;
      const force = Math.min(torque * ratios[gear - 1], powerForce);
      // Under the engine's power cap two gears can deliver exactly equal
      // force. Prefer the taller one, leaving more room before its next shift.
      if (force > 0 && force >= bestForce) { strongest = gear; bestForce = force; }
      const shiftingUp = gear > state.gear;
      if (rpm >= cruiseRPM * (shiftingUp ? 1 : .84) &&
        force >= demand * (shiftingUp ? MODEL.cruiseUpshiftForceReserve : 1)) cruising = gear;
    }
    if (preparing) return strongest;
    // If no gear can carry the requested load, keep or shorten the ratio.
    return cruising ?? Math.min(state.gear, strongest);
  }

  function advance(car, state, dt, input = {}) {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('transmission dt must be finite and nonnegative.');
    const data = internal.get(state);
    if (!data) throw new TypeError('Create transmission with PowertrainDynamics.create(car).');
    const ratios = data.gearing.totalRatios;
    updateRPM(car, state);
    if (!data.stepped || dt === 0) return { forceRatio: state.totalRatio * state.torqueFactor, torqueFactor: state.torqueFactor, effectiveRadiusM: state.effectiveRadiusM };
    const rpm = wheelRPM(data, car.speed), rpmFor = gear => Math.max(data.idle, rpm * ratios[gear - 1]);
    if (!state.shifting) {
      const target = input.automaticPlan ? automaticTarget(car, state, data, input) : null;
      if (!input.braking && state.gear < ratios.length &&
        (rpmFor(state.gear) >= upshiftRPM(data.gearing, state.gear) || (target !== null && target > state.gear))) {
        state.fromGear = state.gear; state.toGear = state.gear + 1;
        state.remainingSeconds = state.durationSeconds = data.duration;
        state.shifting = data.duration > 0;
        state.shiftCount++; state.upshiftCount++; data.sinceShift = 0;
        if (!state.shifting) state.gear = state.toGear;
      } else if (state.gear > 1 && data.sinceShift + 1e-12 >= MODEL.minimumDownshiftIntervalSeconds
        && (target === null ? shouldDownshift(data.gearing, state.gear, rpmFor(state.gear), rpmFor(state.gear - 1), input.accelerating) : target < state.gear)) {
        // Rev matching is idealised. Braking downshifts do not replay the
        // acceleration upshift's full-cut penalty.
        state.fromGear = state.gear; state.toGear = --state.gear;
        state.shiftCount++; state.downshiftCount++; data.sinceShift = 0;
      }
    }
    let forceRatio = ratios[state.gear - 1], torqueFactor = 1, phases = null;
    if (state.shifting) {
      const during = Math.min(dt, state.remainingSeconds), after = dt - during;
      const elapsed = state.durationSeconds - state.remainingSeconds;
      const from = ratios[state.fromGear - 1], to = ratios[state.toGear - 1];
      // Integrate the linear clutch handover and any normal-drive remainder
      // exactly in time, including durations that do not divide the fixed tick.
      // An overrev can persist into an upshift, particularly after a descent.
      // Integrate only the part of the handover below the existing rev limiter.
      let cut = 0;
      if (state.rpm >= data.maxRPM && from > to) {
        const secondsToLimiter = state.durationSeconds * (from - data.maxRPM / rpm) / (from - to);
        cut = clamp(secondsToLimiter - elapsed, 0, during);
      } else if (state.rpm >= data.maxRPM) cut = during;
      const powered = during - cut;
      const meanRatio = from + (to - from) * (elapsed + cut + powered * .5) / state.durationSeconds;
      const afterFactor = rpm * to >= data.maxRPM ? 0 : 1;
      forceRatio = (meanRatio * data.retention * powered + to * afterFactor * after) / dt;
      torqueFactor = (data.retention * powered + afterFactor * after) / dt;
      // Apply the tyre limit separately to the cut, clutch handover and fully
      // engaged phases; averaging them first could restore lost wheel work.
      if (after > 1e-12 || cut > 0) {
        phases = [{ fraction: powered / dt, forceRatio: meanRatio * data.retention, torqueFactor: data.retention }];
        if (cut > 0) phases.unshift({ fraction: cut / dt, forceRatio: 0, torqueFactor: 0 });
        if (after > 0) phases.push({ fraction: after / dt, forceRatio: to * afterFactor, torqueFactor: afterFactor });
      }
      state.remainingSeconds = Math.max(0, state.remainingSeconds - dt);
      if (state.remainingSeconds < 1e-12) {
        state.remainingSeconds = 0; state.shifting = false; state.gear = state.toGear;
      }
    } else if (rpmFor(state.gear) >= data.maxRPM) { forceRatio = 0; torqueFactor = 0; }
    data.sinceShift += dt;
    state.appliedTorqueFactor = torqueFactor;
    updateRPM(car, state);
    return { forceRatio, torqueFactor, effectiveRadiusM: state.effectiveRadiusM, phases };
  }

  function fork(state) {
    const copy = { ...state };
    internal.set(copy, { ...internal.get(state) });
    return copy;
  }

  const api = Object.freeze({ create, fork, advance, updateRPM, preview, describeGearing, gearSpeedAtRPM, upshiftRPM, shouldDownshift, MODEL });
  root.PowertrainDynamics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
