'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Dynamics = require('./powertrain-dynamics.js'), Profiles = require('./powertrain-profiles.js');
const Telemetry = require('./powertrain-telemetry.js');
const Evolution = require('./tuning-evolution.js'), Race = require('./race-engine.js');
const DT = Race.FIXED_DT;
const straight = { id: 'shift-validation', lengthM: 4800,
  coordinates: [[1000, 0], [2000, 0], [2000, 400], [0, 400], [0, 0], [1000, 0]]
    .map(([x, y]) => [127 + x / (111195.08 * Math.cos(37 * Math.PI / 180)), 37 + y / 111195.08]) };
const entry = (vehicleId, variantId) => Evolution.createEntrant({ vehicleId, variantId, budget: 0 });
function carFor(vehicleId, variantId, speed = 0) {
  const entrant = entry(vehicleId, variantId), spec = entrant.spec;
  const car = { vehicleId, entrant, spec, speed, reduction: spec.reduction, driveReduction: spec.reduction };
  car.transmission = Dynamics.create(car);
  return car;
}
const makeRace = (vehicleId, variantId, initialSpeed = 0) => new Race({ circuit: straight,
  entrants: [entry(vehicleId, variantId)], initialSpeed, racingLine: false, laps: 1 });
const close = (actual, expected, tolerance = 1e-10) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test('manual upshift transmits zero torque for the full assumed duration, then restores the next ratio', () => {
  const car = carFor('avante_n', 'avante-n-2.0t-mt'), profile = Profiles.resolve(car), s = car.transmission;
  car.speed = Dynamics.gearSpeedAtRPM(car, 1, profile.shiftRPM) * 1.001;
  let elapsed = 0, deliveredTime = 0;
  do {
    const force = Dynamics.advance(car, s, DT, { accelerating: true });
    deliveredTime += force.torqueFactor * DT; elapsed += DT;
    if (s.shifting) { assert.equal(s.neutral, true); assert.equal(s.gear, 1); assert.equal(force.forceRatio, 0); }
  } while (s.shifting);
  close(elapsed, profile.shiftModel.upshiftDurationS);
  close(deliveredTime, 0);
  assert.equal(s.gear, 2); assert.equal(s.neutral, false); assert.equal(s.upshiftCount, 1);
  const restored = Dynamics.advance(car, s, DT, { accelerating: true });
  close(restored.forceRatio, Dynamics.describeGearing(car).totalRatios[1]);
  assert.equal(restored.torqueFactor, 1);
});

test('DCT handover preserves configured torque and integrates its fractional final tick without an extra upshift lock', () => {
  const car = carFor('avante_n', 'avante-n-2.0t-dct'), p = Profiles.resolve(car), s = car.transmission;
  car.speed = Dynamics.gearSpeedAtRPM(car, 1, p.shiftRPM) * 1.001;
  const ratios = Dynamics.describeGearing(car).totalRatios;
  let elapsed = 0, delivered = 0, ratioIntegral = 0;
  do {
    const force = Dynamics.advance(car, s, DT, { accelerating: true });
    elapsed += DT; delivered += force.torqueFactor * DT; ratioIntegral += force.forceRatio * DT;
    assert.equal(s.neutral, false); assert.ok(force.torqueFactor >= p.shiftModel.torqueRetention);
  } while (s.shifting);
  const duration = p.shiftModel.upshiftDurationS, retention = p.shiftModel.torqueRetention;
  close(delivered, duration * retention + elapsed - duration);
  close(ratioIntegral, duration * retention * (ratios[0] + ratios[1]) / 2 + (elapsed - duration) * ratios[1]);
  assert.ok(elapsed < .65); assert.equal(s.gear, 2);
  car.speed = Dynamics.gearSpeedAtRPM(car, 2, p.shiftRPM) * 1.001;
  Dynamics.advance(car, s, DT, { accelerating: true });
  assert.equal(s.shifting, true); assert.equal(s.toGear, 3); assert.equal(s.upshiftCount, 2);
});

test('braking downshift is rev-matched immediately without a manual neutral or torque-cut interval', () => {
  const car = carFor('avante_n', 'avante-n-2.0t-mt', 23), s = car.transmission;
  assert.equal(s.gear, 2);
  car.speed = 6;
  const force = Dynamics.advance(car, s, DT, { braking: true });
  assert.equal(s.gear, 1); assert.equal(s.downshiftCount, 1); assert.equal(s.upshiftCount, 0);
  assert.equal(s.shifting, false); assert.equal(s.neutral, false); assert.equal(force.torqueFactor, 1);
  assert.ok(s.rpm < Profiles.resolve(car).shiftRPM);
});

test('a cruising automatic checks wheel-force reserve and holds its ratio under small load changes', () => {
  const car = carFor('supra', 'supra-3.0t-rz', 30 / 3.6), state = car.transmission;
  const gearing = Dynamics.describeGearing(car);
  car.efficiency = .83;
  const thirdGearForce = car.spec.torqueNm * gearing.totalRatios[2] * car.efficiency / gearing.effectiveRadiusM;
  function hold(demand) {
    for (let i = 0; i < 360; i++) Dynamics.advance(car, state, DT, { automaticPlan: 'cruise', requestedForceN: demand });
  }
  hold(thirdGearForce * .94);
  assert.equal(state.gear, 2, 'third could carry this load but lacks upshift headroom');
  hold(400);
  assert.equal(state.gear, 3);
  const count = state.shiftCount;
  for (const fraction of [.94, .99, .95, .98]) hold(thirdGearForce * fraction);
  assert.equal(state.shiftCount, count, 'small fluctuations do not undo the completed upshift');
  hold(thirdGearForce * 1.05);
  assert.equal(state.gear, 2, 'the lower ratio can carry the increased load');
});

test('the automatic preselects maximum usable wheel force at release for the actual tuned ratios', () => {
  const choices = [];
  for (const [model, variant, scale, power] of [
    ['supra', 'supra-3.0t-rz', .72], ['supra', 'supra-3.0t-rz', 1], ['supra', 'supra-3.0t-rz', 1.45],
    ['avante_n', 'avante-n-2.0t-dct', 1], ['porter2', 'porter-diesel-at', 1], ['supra', 'supra-3.0t-rz', 1, 120]
  ]) {
    const car = carFor(model, variant, 46 / 3.6);
    car.spec = { ...car.spec, reduction: car.spec.reduction * scale };
    car.powerPs = power ?? car.spec.powerPs;
    car.transmission = Dynamics.create(car);
    const state = car.transmission, gearing = Dynamics.describeGearing(car), profile = Profiles.resolve(car);
    const speed = 60 / 3.6, wheelRPM = speed * 60 / (2 * Math.PI * gearing.effectiveRadiusM);
    const available = gearing.totalRatios.map((ratio, i) => {
      const rpm = wheelRPM * ratio;
      if (rpm >= profile.maxRPM || (i + 1 < gearing.totalRatios.length && rpm >= Dynamics.upshiftRPM(gearing, i + 1))) return 0;
      return Math.min(car.spec.torqueNm * ratio / gearing.effectiveRadiusM, car.powerPs * 735.49875 / speed);
    });
    const expected = available.lastIndexOf(Math.max(...available)) + 1;
    for (let i = 0; i < 480; i++) Dynamics.advance(car, state, DT, { automaticPlan: 'cruise', requestedForceN: 350 });
    let previous = state.gear, lastShift = -Infinity;
    for (let i = 0; i < 390; i++) {
      car.speed = (46 + 14 * i / 389) / 3.6;
      Dynamics.advance(car, state, DT, { automaticPlan: 'prepareAcceleration', accelerationSpeedMps: speed });
      assert.ok(state.rpm < profile.maxRPM);
      if (state.gear !== previous) {
        assert.equal(Math.abs(state.gear - previous), 1);
        assert.ok((i - lastShift) * DT + 1e-10 >= Dynamics.MODEL.minimumDownshiftIntervalSeconds);
        if (state.gear < previous) assert.equal(state.appliedTorqueFactor, 1, 'downshift uses the existing rev match');
        previous = state.gear;
        lastShift = i;
      }
    }
    assert.equal(state.gear, expected);
    choices.push(expected);
    const shiftCount = state.shiftCount;
    for (let i = 0; i < 120; i++) Dynamics.advance(car, state, DT, { automaticPlan: 'prepareAcceleration', accelerationSpeedMps: speed });
    assert.equal(state.shiftCount, shiftCount, 'a light throttle before release does not undo preparation');
  }
  assert.deepEqual(choices.slice(0, 3), [1, 2, 3]);
  assert(choices.at(-1) > choices[1], 'power-limited gears tie at lower power and the taller one is selected');
});

test('manual, continuously variable and single-speed drives retain their normal behavior during an automatic plan', () => {
  for (const [model, variant] of [['avante_n', 'avante-n-2.0t-mt'], ['avante', 'avante-2.0-18'], ['ioniq5', 'ioniq5-long-rwd']]) {
    const car = carFor(model, variant), control = carFor(model, variant);
    for (let i = 0; i < 480; i++) {
      car.speed = control.speed = (28 + i / 15) / 3.6;
      const input = { accelerating: i > 240 };
      const plan = { ...input, automaticPlan: i < 240 ? 'cruise' : 'prepareAcceleration', accelerationSpeedMps: 60 / 3.6 };
      const actual = Dynamics.advance(car, car.transmission, DT, plan);
      const expected = Dynamics.advance(control, control.transmission, DT, input);
      assert.deepEqual(actual, expected);
    }
    assert.deepEqual(car.transmission, control.transmission);
  }
});

test('future-speed preview is pure, advances predicted gears, and keeps EV/IVT/unknown fallbacks', () => {
  const car = carFor('supra', 'supra-3.0t-rz'), snapshot = JSON.stringify(car);
  const fast = Dynamics.preview(car, 75), slow = Dynamics.preview(car, 10);
  assert.ok(fast.gear > slow.gear && fast.totalRatio < slow.totalRatio);
  assert.equal(JSON.stringify(car), snapshot);
  for (const [vehicle, variant] of [['ioniq5', 'ioniq5-long-rwd'], ['avante', 'avante-2.0-18']]) {
    const c = carFor(vehicle, variant);
    assert.equal(Dynamics.preview(c, 30), null);
    for (let i = 0; i < 100; i++) Dynamics.advance(c, c.transmission, DT, { accelerating: true });
    assert.equal(c.transmission.shiftCount, 0);
  }
  assert.equal(Dynamics.preview({ spec: { factoryDrive: 'rwd', rearTireRadiusMm: 350 }, driveReduction: 9 }, 40), null);
});

test('rolling initialization has the correct sourced gear and RPM without replaying shifts or elapsed time', () => {
  const race = makeRace('supra', 'supra-3.0t-rz', 200 / 3.6), car = race.cars[0], s = car.transmission;
  assert.equal(s.gear, 6); assert.equal(s.shiftCount, 0); assert.equal(s.shifting, false);
  const gearing = Dynamics.describeGearing(car);
  close(s.rpm, car.speed * 60 / (2 * Math.PI * gearing.effectiveRadiusM) * gearing.totalRatios[5]);
  assert.equal(race.time, 0); assert.equal(car.distance, 0);
});

test('stock Supra shifts from sixth into the published power band before the limiter and holds seventh', () => {
  const car = carFor('supra', 'supra-3.0t-rz', 240 / 3.6), state = car.transmission;
  const profile = Profiles.resolve(car), gearing = Dynamics.describeGearing(car);
  assert.deepEqual(profile.ratedPowerRangeRPM, [5000, 6500]);
  assert.ok(profile.verifiedFields.includes('ratedPowerRangeRPM'));
  assert.ok(profile.estimatedFields.includes('upshiftRPMByGear'));
  const threshold = Dynamics.gearSpeedAtRPM(car, 6, Dynamics.upshiftRPM(gearing, 6));
  close(threshold * 3.6, 241.73634944, 1e-7);
  assert.equal(state.gear, 6);
  car.speed = threshold * (1 - 1e-8);
  Dynamics.advance(car, state, DT, { accelerating: true });
  assert.equal(state.shifting, false);
  assert.equal(Dynamics.preview(car, car.speed).gear, 6);
  car.speed = threshold * (1 + 1e-8);
  const preview = Dynamics.preview(car, car.speed);
  assert.equal(preview.gear, 7); close(preview.rpm, 5000, .001);
  Dynamics.advance(car, state, DT, { braking: true });
  assert.equal(state.shifting, false);
  do {
    Dynamics.advance(car, state, DT, { accelerating: true });
  } while (state.shifting);
  assert.equal(state.gear, 7); close(state.rpm, preview.rpm);
  for (let i = 0; i < 4 / DT; i++) {
    car.speed = threshold + .5 * Math.sin(3 * i * DT);
    Dynamics.advance(car, state, DT, { accelerating: true });
  }
  assert.equal(state.gear, 7); assert.equal(state.shiftCount, 1);
  assert.equal(Dynamics.preview(car, 250 / 3.6).gear, 7);
  car.speed = 230 / 3.6;
  Dynamics.advance(car, state, DT, { accelerating: true });
  assert.equal(state.gear, 6, 'renewed demand below the kickdown threshold can recover sixth');
  const rolling = carFor('supra', 'supra-3.0t-rz', 245 / 3.6);
  assert.equal(rolling.transmission.gear, 7); assert.equal(rolling.transmission.shiftCount, 0);
});

test('estimated Grandeur 2.5 and K5 LPG final upshifts preserve wheel power within the rev limit', () => {
  const longStraight = { id: 'stock-terminal-speed', lengthM: 30000, coordinates:
    [[400, 0], [14500, 0], [14500, 500], [0, 500], [0, 0], [400, 0]].map(([x,y]) => [x / 111195.08, y / 111195.08]) };
  for (const [id, variant, shiftRPM, flatKph] of [
    ['grandeur', 'grandeur-2.5', 6919.78697, 225], ['k5', 'k5-2.0lpg', 7000, 207.73731]
  ]) {
    const race = new Race({ circuit: longStraight, entrants: [entry(id, variant)], laps: 1, racingLine: false, conditions: false });
    const car = race.cars[0], gearing = Dynamics.describeGearing(car), last = car.transmission.gearCount, lower = last - 1;
    const profile = Profiles.resolve(car);
    assert.equal(profile.ratioStatus, 'estimated'); assert.ok(profile.estimatedFields.includes('matchPowerOnFinalUpshift'));
    close(Dynamics.upshiftRPM(gearing, lower), shiftRPM, .001);
    for (let gear = 1; gear < lower; gear++) assert.equal(Dynamics.upshiftRPM(gearing, gear), profile.shiftRPM);
    for (let i = 0; i < 20; i++) race.step(10);
    close(car.speed * 3.6, flatKph, .03); close(car.targetSpeed * 3.6, flatKph, .001);
    assert.equal(car.transmission.gear, lower); assert.ok(car.transmission.rpm < profile.maxRPM);

    const shiftSpeed = Dynamics.gearSpeedAtRPM(car, lower, Dynamics.upshiftRPM(gearing, lower));
    const rolling = carFor(id, variant, shiftSpeed * .998);
    const hudOnly = { ...rolling, transmission: null }, hud = Telemetry.create(hudOnly);
    assert.equal(rolling.transmission.gear, lower); assert.equal(hud.gear, lower);
    assert.equal(Dynamics.preview(rolling, shiftSpeed * 1.001).gear, last);
    rolling.speed = hudOnly.speed = shiftSpeed * 1.001;
    Dynamics.advance(rolling, rolling.transmission, DT, { braking: true });
    if (shiftRPM === profile.maxRPM) assert.equal(rolling.transmission.torqueFactor, 0, 'no drive beyond the limiter');
    hudOnly.acceleration = 1;
    const tickBoth = (speed, ticks) => {
      rolling.speed = hudOnly.speed = speed;
      for (let i = 0; i < ticks; i++) {
        Dynamics.advance(rolling, rolling.transmission, DT, { accelerating: true });
        Telemetry.update(hudOnly, hud, DT, { drivePowerW: 200000 });
      }
    };
    tickBoth(shiftSpeed * 1.001, 120);
    assert.equal(rolling.transmission.gear, last); assert.equal(hud.gear, last);
    tickBoth(shiftSpeed * .996, 120);
    assert.equal(rolling.transmission.gear, last); assert.equal(hud.gear, last);
    tickBoth(shiftSpeed * .985, 120);
    assert.equal(rolling.transmission.gear, lower); assert.equal(hud.gear, lower);
    assert.equal(rolling.transmission.shiftCount, 2); assert.ok(rolling.transmission.rpm < profile.maxRPM);
  }
});

test('K5 LPG redline cut lasts until interpolated clutch RPM drops below the limit', () => {
  const car = carFor('k5', 'k5-2.0lpg', 200 / 3.6), profile = Profiles.resolve(car), gearing = Dynamics.describeGearing(car);
  const from = gearing.totalRatios[4], to = gearing.totalRatios[5];
  const halfwayRatio = from + (to - from) * .5 * DT / profile.shiftModel.upshiftDurationS;
  car.speed = profile.maxRPM * 2 * Math.PI * gearing.effectiveRadiusM / (60 * halfwayRatio);
  const crossing = Dynamics.advance(car, car.transmission, DT, { accelerating: true });
  assert.equal(car.transmission.toGear, 6);
  close(crossing.phases[0].fraction, .5);
  assert.equal(crossing.phases[0].forceRatio, 0);
  close(crossing.torqueFactor, .5 * profile.shiftModel.torqueRetention);
  assert.ok(car.transmission.rpm < profile.maxRPM);
  const overrun = carFor('k5', 'k5-2.0lpg', 200 / 3.6);
  overrun.speed = Dynamics.gearSpeedAtRPM(overrun, 6, profile.maxRPM) * 1.01;
  const cut = Dynamics.advance(overrun, overrun.transmission, 1, { accelerating: true });
  assert.equal(cut.torqueFactor, 0); assert.equal(cut.forceRatio, 0);
  assert.equal(overrun.transmission.gear, 6); assert.equal(overrun.transmission.torqueFactor, 0);
});

test('actual manual shift keeps time, distance and resistive coasting active instead of adding a time penalty', () => {
  const race = makeRace('avante_n', 'avante-n-2.0t-mt'), car = race.cars[0];
  for (let i = 0; i < 2000 && !car.transmission.shifting; i++) race.step(DT);
  assert.equal(car.transmission.neutral, true);
  const speed = car.speed, distance = car.distance, time = race.time;
  const drag = .5 * 1.225 * car.dragArea * speed * speed;
  const resistance = drag + car.rollingCoefficient * car.massKg * 9.81;
  race.step(DT);
  close(car.acceleration, -resistance / car.massKg, 1e-9);
  close(car.speed, speed - resistance / car.massKg * DT, 1e-9);
  close(car.distance - distance, (speed + car.speed) * .5 * DT, 1e-9);
  close(race.time - time, DT);
  assert.ok(car.distance > distance && car.speed > 0);
});

test('actual DCT and AT handovers retain positive wheel work and never become neutral', () => {
  for (const [vehicle, variant] of [['avante_n', 'avante-n-2.0t-dct'], ['supra', 'supra-3.0t-rz'], ['g80', 'g80-2.5t-rwd']]) {
    const race = makeRace(vehicle, variant), car = race.cars[0];
    for (let i = 0; i < 2400 && !car.transmission.shifting; i++) race.step(DT);
    assert.equal(car.transmission.shifting, true, variant);
    assert.equal(car.transmission.neutral, false);
    const resistance = .5 * 1.225 * car.dragArea * car.speed ** 2 + car.rollingCoefficient * car.massKg * 9.81;
    race.step(DT);
    assert.ok(car.massKg * car.acceleration + resistance > 0, variant + ' wheel work');
    assert.ok(car.transmission.torqueFactor >= .65);
  }
});

test('high-gear wheel torque uses that gear rather than the first-gear envelope', () => {
  const race = makeRace('avante_n', 'avante-n-2.0t-mt', 50), car = race.cars[0], oldSpeed = car.speed;
  car.torqueNm = 20; car.powerPs = 1000;
  const predicted = Dynamics.preview(car, oldSpeed), gear = car.transmission.gear;
  assert.ok(gear > 1);
  const resistance = .5 * 1.225 * car.dragArea * oldSpeed ** 2 + car.rollingCoefficient * car.massKg * 9.81;
  const force = car.torqueNm * predicted.totalRatio * car.efficiency / predicted.effectiveRadiusM;
  race.step(DT);
  assert.equal(car.transmission.gear, gear);
  close(car.acceleration, (force - resistance) / car.massKg, 1e-9);
  assert.ok(force < car.torqueNm * car.driveReduction * car.efficiency / predicted.effectiveRadiusM / 2);
});

test('a fractional AT completion tick respects traction separately before and after clutch engagement', () => {
  const race = makeRace('supra', 'supra-3.0t-rz'), car = race.cars[0], state = car.transmission;
  for (let i = 0; i < 2400 && !(state.shifting && state.remainingSeconds < DT); i++) race.step(DT);
  assert.ok(state.shifting && state.remainingSeconds > 0 && state.remainingSeconds < DT);
  const oldSpeed = car.speed, resistance = .5 * 1.225 * car.dragArea * oldSpeed ** 2 + car.rollingCoefficient * car.massKg * 9.81;
  const traction = race._tractionAcceleration(car, oldSpeed, 0, resistance / car.massKg) * car.massKg;
  const gearing = Dynamics.describeGearing(car), nextRatio = gearing.totalRatios[state.toGear - 1];
  // Set full engine delivery to 120% of tyre capacity. At 80% retention the
  // clutch portion is below that capacity, while the engaged portion is above.
  car.torqueNm = traction * 1.2 * gearing.effectiveRadiusM / (nextRatio * car.efficiency);
  car.powerPs = 2000;
  const activeFraction = state.remainingSeconds / DT;
  assert.ok(activeFraction > .19 && activeFraction < .21, 'ZF .16 s ends 20% into this tick');
  race.step(DT);
  const actualDrive = car.massKg * car.acceleration + resistance;
  assert.ok(actualDrive > traction * .99 && actualDrive < traction * .995,
    'roughly 9.92 kN per 10 kN capacity; averaging before traction would incorrectly give 10 kN');
  assert.equal(state.shifting, false); assert.equal(state.torqueFactor, 1);
  close(state.appliedTorqueFactor, .96, 1e-10);
});

test('physical shift state and trajectories are identical for large and fractional playback batches', () => {
  const a = makeRace('avante_n', 'avante-n-2.0t-mt'), b = makeRace('avante_n', 'avante-n-2.0t-mt');
  a.step(12);
  for (let i = 0; i < 1440; i++) b.step(DT / 3), b.step(DT * 2 / 3);
  assert.equal(a.time, b.time);
  assert.deepEqual(a.cars[0].transmission, b.cars[0].transmission);
  assert.deepEqual([a.cars[0].speed, a.cars[0].distance], [b.cars[0].speed, b.cars[0].distance]);
  const snapshot = JSON.stringify(a.cars[0].transmission); a.step(0);
  assert.equal(JSON.stringify(a.cars[0].transmission), snapshot);
});
