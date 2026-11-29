/* Automatic viewing across generations, with independent, comparable GA
 * evaluations. Every new generation or stock measurement starts every entrant
 * from rest, using the same standing-start conditions as its fitness race. */
(function (root) {
  'use strict';
  const TrackRace = root.TrackRace || (typeof require === 'function' ? require('./race-engine.js') : null);
  const Evolution = root.TuningEvolution || (typeof require === 'function' ? require('./tuning-evolution.js') : null);
  if (!TrackRace || !Evolution) throw new Error('Load race-engine.js and tuning-evolution.js before continuous-race.js.');
  const DT = TrackRace.FIXED_DT;
  const EPSILON = 1e-12;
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
      this.options = { circuit, laps, surface, touristLane, touristRepeat };
      this._startAtRest();
      this.automaticBlocked = false;
    }

    _newRace(initialSpeed) {
      return new TrackRace({ ...this.options, entrants: this.population, initialSpeed });
    }

    _startAtRest() {
      this.race = this._newRace(0);
      this._standingRace = this.race;
      this._forecast = null;
      this.evaluationResults = null;
      this._forecastRunning = false;
    }

    get evaluationComplete() {
      return !!this.evaluationResults || this._standingRace.finished || !!this._forecast?.finished;
    }

    get evaluationRace() {
      // Normally the displayed race is the canonical standing start. A caller
      // can install a rolling display without contributing its momentum to fitness.
      if (!this._forecast || this._forecast._ticks < this._standingRace._ticks)
        this._forecast = this._standingRace.fork();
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
        if (this.race !== this._standingRace) this._forecastRunning = true;
        else {
          // Estimate time remaining from distance fractions once per simulated
          // second. Start a 2x forecast when the slowest finisher needs roughly
          // twice the leader's remaining time, including a 5% distance margin.
          if (this.race.cars.length < 2 || this.race._ticks % FORECAST_INTERVAL_TICKS) return;
          let first = 0, last = 1;
          for (const car of this.race.cars) {
            if (car.dnf) continue;
            const fraction = car.distance / car.totalDistance;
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

    step(seconds, { watchId, auto = false } = {}) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('step duration must be finite and nonnegative.');
      const transitions = [];
      // Pausing must not complete an evaluation or trigger a pending transition.
      if (seconds === 0) return transitions;
      // Own the fractional input while stepping one physics tick at a time.
      // A watched finish can otherwise be hidden inside a large playback step.
      let remaining = seconds + this.race._accumulator;
      this.race._accumulator = 0;
      while (true) {
        const watched = this._watched(watchId);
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
        this.race.step(DT);
        remaining = Math.max(0, remaining - DT);
        if (auto && !this.automaticBlocked) this._forecastFinish();
      }
      return transitions;
    }
  }

  root.ContinuousRace = ContinuousRace;
  if (typeof module !== 'undefined' && module.exports) module.exports = ContinuousRace;
})(typeof window !== 'undefined' ? window : globalThis);
