/* Display and fitness share a fresh, untimed approach to every flying start.
 * The drive past the finish is a separate, unscored camera shot. */
(function (root) {
  'use strict';
  const TrackRace = root.TrackRace || (typeof require === 'function' ? require('./race-engine.js') : null);
  const Evolution = root.TuningEvolution || (typeof require === 'function' ? require('./tuning-evolution.js') : null);
  if (!TrackRace || !Evolution) throw new Error('Load race-engine.js and tuning-evolution.js before continuous-race.js.');
  const DT = TrackRace.FIXED_DT;
  const EPSILON = 1e-12;
  const FINISH_SECONDS = 5;
  const FORECAST_RATE = 2, FORECAST_INTERVAL_TICKS = Math.round(1 / DT);

  class ContinuousRace {
    constructor({ circuit, entrants, seed = 1234, generation = 1, stockRun = 1, laps, surface, touristLane, touristRepeat } = {}) {
      if (!Number.isSafeInteger(seed)) throw new TypeError('seed must be a safe integer.');
      if (!Number.isInteger(generation) || generation < 1 || !Number.isInteger(stockRun) || stockRun < 1)
        throw new RangeError('generation and stockRun must be positive integers.');
      if (!Array.isArray(entrants) || !entrants.length) throw new TypeError('entrants must be a nonempty array.');
      this.population = entrants;
      this.seed = seed;
      this.generation = generation;
      this.stockRun = stockRun;
      this.options = { circuit, laps, surface, touristLane, touristRepeat, flyingStart: true };
      this._startAtRest();
      this.automaticBlocked = false;
    }

    _newRace(initialSpeed) {
      return new TrackRace({ ...this.options, entrants: this.population, initialSpeed });
    }

    _startAtRest() {
      this.race = this._newRace(0);
      this._scoredRace = this.race;
      this._startDistances = this.race.cars.map(car => car.distance);
      this._forecast = null;
      this.evaluationResults = null;
      this._forecastRunning = false;
    }

    get evaluationComplete() {
      return !!this.evaluationResults || this._scoredRace.finished || !!this._forecast?.finished;
    }

    get evaluationRace() {
      if (!this._forecast || this._forecast._ticks < this._scoredRace._ticks)
        this._forecast = this._scoredRace.fork();
      return this._forecast;
    }

    _advanceEvaluation(seconds) {
      const forecast = this.evaluationRace;
      let remaining = seconds;
      while (remaining > EPSILON && !forecast.finished) {
        const chunk = Math.min(remaining, 60);
        forecast.step(chunk);
        remaining -= chunk;
      }
      if (forecast.finished && !this.evaluationResults)
        this.evaluationResults = forecast.standings();
    }

    completeEvaluation() {
      while (!this.evaluationResults) this._advanceEvaluation(60);
      return this.evaluationResults;
    }

    _forecastFinish() {
      if (this.evaluationResults || this.race.finished) return;
      if (!this._forecastRunning) {
        if (this.race !== this._scoredRace) this._forecastRunning = true;
        else {
          // Estimate time remaining from distance fractions once per simulated
          // second. Start a 2x forecast when the slowest finisher needs roughly
          // twice the leader's remaining time, including a 5% distance margin.
          if (this.race.cars.length < 2 || this.race._ticks % FORECAST_INTERVAL_TICKS) return;
          let first = 0, last = 1;
          for (const car of this.race.cars) {
            if (car.dnf) continue;
            // Include the approach here so staggered first crossings don't
            // make the trailing car appear to have an infinite time left.
            const origin = this._startDistances[car.id];
            const fraction = (car.distance - origin) / (car.totalDistance - origin);
            first = Math.max(first, fraction);
            last = Math.min(last, fraction);
          }
          if (!first) return;
          const remainingLeader = (1 - first) / first;
          const remainingField = last ? (1 - last) / last : Infinity;
          if (remainingField + .05 / first < FORECAST_RATE * remainingLeader) return;
          this._forecastRunning = true;
        }
      }
      this._advanceEvaluation(DT * FORECAST_RATE);
    }

    _watched(watchId) {
      return this.race.cars.find(car => car.id === watchId) || this.race.cars[0];
    }

    _transition(watched) {
      const previousRace = this.race, previousPopulation = this.population;
      const completedGeneration = this.generation, completedStockRun = this.stockRun;
      const results = this.completeEvaluation();
      if (!results.some(car => car.finished)) {
        this.automaticBlocked = true;
        return null;
      }
      const stock = this.population[0].budget === 0;
      if (stock) this.stockRun++;
      else {
        this.population = Evolution.breed(this.population, results, {
          seed: (this.seed + Math.imul(this.generation + 1, 104729)) >>> 0,
          generation: this.generation + 1
        });
        this.generation++;
      }
      this._startAtRest();
      return { previousRace, previousPopulation, race: this.race, population: this.population,
        generation: this.generation, stockRun: this.stockRun, completedGeneration, completedStockRun,
        results, watchedId: watched.id, initialSpeed: 0 };
    }

    get finishPlaying() {
      return this.race.finishShot?.elapsed < FINISH_SECONDS;
    }

    get complete() {
      return this.race.finished && !this.finishPlaying;
    }

    // Keep the driver's live gearbox, tyres and speed through the finish.
    // Only this single-car copy continues past the official lap count.
    _startFinishShot(run, watched) {
      const car = run.cars[0];
      run.laps++;
      car.totalDistance = run.lapEndDistanceForCar(car, run.laps);
      run.step(DT);
      this.race.finishShot = { run, car, carId: watched.id, distance: watched.totalDistance,
        speed: watched.finishSpeed, elapsed: 0 };
    }

    step(seconds, { watchId, auto = false, rate = 1, skipFinish = false } = {}) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('step duration must be finite and nonnegative.');
      if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('playback rate must be positive and finite.');
      const transitions = [];
      // Pausing must not complete an evaluation or trigger a pending transition.
      if (seconds === 0) return transitions;
      // Own the fractional input while stepping one physics tick at a time.
      // A watched finish can otherwise be hidden inside a large playback step.
      let remaining = seconds + this.race._accumulator;
      this.race._accumulator = 0;
      while (true) {
        const watched = this._watched(watchId);
        const shot = this.race.finishShot;
        if (shot && (skipFinish || shot.carId !== watched.id)) this.race.finishShot = null;
        if (this.finishPlaying) {
          // Consume five seconds of viewing time at 1×, including at 64×.
          // Other entrants continue on the same fixed ticks as the shot.
          const duration = Math.min(FINISH_SECONDS - shot.elapsed, remaining / rate);
          const ticks = shot.run._ticks;
          shot.run.step(duration);
          this.race.step((shot.run._ticks - ticks) * DT);
          remaining = Math.max(0, remaining - duration * rate);
          shot.elapsed += duration;
          if (shot.elapsed + EPSILON < FINISH_SECONDS) break;
          shot.elapsed = FINISH_SECONDS;
        }
        if (auto && !this.automaticBlocked && watched.finished && !watched.dnf) {
          const remainder = Math.max(0, Math.min(DT, watched.finishRemainderSeconds || 0));
          const transition = this._transition(watched);
          // The old tick only moved the watched car as far as the finish line.
          // Its unused fraction belongs to the next measurement, not to lost time.
          if (transition) { transitions.push(transition); remaining += remainder; }
        }
        if (this.race.finished) break;
        if (remaining + EPSILON < DT) {
          this.race._accumulator = Math.max(0, remaining);
          break;
        }
        // Fork just before the crossing tick, before race completion shuts
        // down telemetry. Allow for acceleration during the tick.
        const crossing = !skipFinish && !watched.finished && !watched.dnf &&
          watched.totalDistance - watched.distance <= (watched.speed + 1) * DT;
        const run = crossing ? this.race.fork([watched]) : null;
        this.race.step(DT);
        if (run && watched.finished) this._startFinishShot(run, watched);
        remaining = Math.max(0, remaining - DT);
        if (auto && !this.automaticBlocked) this._forecastFinish();
      }
      return transitions;
    }
  }

  root.ContinuousRace = ContinuousRace;
  if (typeof module !== 'undefined' && module.exports) module.exports = ContinuousRace;
})(typeof window !== 'undefined' ? window : globalThis);
