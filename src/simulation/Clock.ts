export type SimSpeed = 1 | 2 | 3;

export interface ClockOptions {
  fixedDt?: number; // seconds per simulation step
  maxStepsPerFrame?: number;
}

export class SimClock {
  readonly fixedDt: number;
  readonly maxStepsPerFrame: number;
  private _paused = true;
  private _speed: SimSpeed = 1;
  private accumulator = 0;
  private _simTime = 0; // total simulated seconds
  private _stepCount = 0;

  constructor(options: ClockOptions = {}) {
    this.fixedDt = options.fixedDt ?? 1 / 30;
    this.maxStepsPerFrame = options.maxStepsPerFrame ?? 12;
  }

  get paused(): boolean {
    return this._paused;
  }

  get speed(): SimSpeed {
    return this._speed;
  }

  get simTime(): number {
    return this._simTime;
  }

  get stepCount(): number {
    return this._stepCount;
  }

  setPaused(paused: boolean): void {
    this._paused = paused;
  }

  togglePause(): void {
    this._paused = !this._paused;
  }

  setSpeed(speed: SimSpeed): void {
    if (speed !== 1 && speed !== 2 && speed !== 3) return;
    this._speed = speed;
  }

  /**
   * Advance the clock by real delta seconds. Returns the number of fixed steps
   * to simulate this frame (0 when paused). Each step is `fixedDt` simulated seconds.
   */
  advance(realDtSeconds: number): number {
    if (this._paused) return 0;
    const safeDt = Math.min(Math.max(0, realDtSeconds), 1.0); // ignore huge tab-switch deltas
    this.accumulator += safeDt * this._speed;
    let steps = 0;
    const eps = 1e-9;
    while (this.accumulator + eps >= this.fixedDt && steps < this.maxStepsPerFrame) {
      this.accumulator -= this.fixedDt;
      this._simTime += this.fixedDt;
      this._stepCount += 1;
      steps++;
    }
    if (this.accumulator < eps) this.accumulator = 0;
    // If we hit the cap, drop excess accumulator to prevent runaway backlog.
    if (steps === this.maxStepsPerFrame && this.accumulator >= this.fixedDt) {
      this.accumulator = 0;
    }
    return steps;
  }

  /** Directly step the simulation by N fixed ticks (useful for tests). */
  stepN(n: number): void {
    for (let i = 0; i < n; i++) {
      this._simTime += this.fixedDt;
      this._stepCount += 1;
    }
  }

  reset(): void {
    this.accumulator = 0;
    this._simTime = 0;
    this._stepCount = 0;
  }
}
