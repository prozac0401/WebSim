'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Race = require('./race-engine.js');
const Evolution = require('./tuning-evolution.js');
const Pose = require('./driving-pose.js');
const circuits = require('./circuits.js');
const DT = Race.FIXED_DT;
const entrant = (vehicleId = 'supra', variantId = 'supra-3.0t-rz') =>
  Evolution.createEntrant({ vehicleId, variantId, budget: 0 });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b);

test('every regular circuit accelerates along its flying line before the clock starts', () => {
  for (const circuit of circuits.filter(c => c.id !== 'de-20832')) {
    const race = new Race({ circuit, entrants: [entrant()], laps: 1, flyingStart: true });
    const car = race.cars[0];
    assert.equal(race.entryRoute, null);
    assert.equal(car.flyingStart, true);
    assert.equal(car.standingStartDistance, null);
    assert.equal(car.speed, 0);
    assert.ok(car.distance < 0 && car.distance > -car.trackLength, circuit.id);
    assert.equal(car.firstLapLength, car.trackLength);
    assert.equal(car.totalDistance, car.trackLength);
    const initial = Pose.sampleCar(race, car);
    const previousLap = race.sampleForCar(car, car.trackLength + car.distance);
    near(initial.x, previousLap.x);
    near(initial.y, previousLap.y);
    near(race._target(car, car.distance), race._target(car, car.trackLength + car.distance));

    let before, distance, speed;
    while (car.distance < 0 && race.time < 60) {
      assert.equal(car.timingStartedAt, null);
      assert.equal(race.elapsedForCar(car), 0);
      assert.equal(race.lapElapsedForCar(car), 0);
      assert.equal(race.progressForCar(car), 0);
      before = race.time;
      distance = car.distance;
      speed = car.speed;
      race.step(DT);
    }
    assert.ok(car.speed > 5 && car.timingStartedAt > 6, circuit.id);
    assert.equal(car.lap, 0);
    assert.equal(car.lapTimes.length, 0);
    const crossing = car.timingStartedAt - before;
    assert.ok(crossing > 0 && crossing <= DT, circuit.id);
    near(distance + speed * crossing + car.acceleration * crossing ** 2 / 2, 0);
    near(race.elapsedForCar(car), DT - crossing);
    near(race.lapElapsedForCar(car), DT - crossing);
    near(race.progressForCar(car), car.distance / car.trackLength);
  }
});

test('only the requested laps count and the second lap starts on the first finish tick', () => {
  const circuit = circuits.find(c => c.id === 'taebaek');
  const race = new Race({ circuit, entrants: [entrant()], surface: 'wet', laps: 2, flyingStart: true });
  const car = race.cars[0];
  while (car.lap < 1 && race.time < 300) race.step(.25);
  assert.equal(car.lap, 1);
  assert.ok(car.speed > 5);
  const start = car.timingStartedAt;
  near(car.lastLapAt, start + car.lapTimes[0]);
  near(race.elapsedForCar(car), race.time - start);
  near(race.lapElapsedForCar(car), race.time - start - car.lapTimes[0]);
  while (!race.finished && race.time < 600) race.step(30);
  assert.equal(car.finished, true);
  assert.equal(car.timingStartedAt, start);
  assert.equal(car.lapTimes.length, 2);
  near(car.finishTime, car.finishedAt - start);
  near(car.finishTime, car.lapTimes[0] + car.lapTimes[1]);
  near(car.lapConditions[0].time, car.lapTimes[0]);
  near(car.lapConditions[1].time, car.finishTime);
  near(race.elapsedForCar(car), car.finishTime);
  near(race.lapElapsedForCar(car), car.lapTimes[1]);
  near(race.progressForCar(car), 2);
});

test('Spa boost zone spanning the line allows a new pass at the end of the timed lap', () => {
  const circuit = circuits.find(c => c.id === 'spa');
  const race = new Race({ circuit, entrants: [entrant('avante_n', 'avante-n-2.0t-dct')], laps: 1, flyingStart: true });
  const car = race.cars[0], passes = [];
  while (!race.finished && race.time < 500) {
    const count = car.ngs.activationCount;
    race.step(.1);
    if (car.ngs.activationCount > count && car.ngs.zoneId === 'spa-pit-straight') passes.push(car.distance);
  }
  assert.equal(passes.length, 2);
  assert.ok(passes[0] < 0 && passes[1] > car.trackLength - 300);
});
