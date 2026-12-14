import { describe, expect, it } from 'vitest';
import { SimClock } from '../src/simulation/Clock';

describe('SimClock', () => {
  it('does not advance when paused', () => {
    const clock = new SimClock({ fixedDt: 1 / 30 });
    clock.setPaused(true);
    const steps = clock.advance(1.0);
    expect(steps).toBe(0);
    expect(clock.simTime).toBe(0);
    expect(clock.stepCount).toBe(0);
  });

  it('advances at 1x speed', () => {
    const clock = new SimClock({ fixedDt: 0.1, maxStepsPerFrame: 100 });
    clock.setPaused(false);
    clock.setSpeed(1);
    const steps = clock.advance(1.0); // 1 second real time => 10 steps of 0.1
    expect(steps).toBe(10);
    expect(clock.simTime).toBeCloseTo(1.0, 5);
  });

  it('advances at 2x speed', () => {
    const clock = new SimClock({ fixedDt: 0.1, maxStepsPerFrame: 100 });
    clock.setPaused(false);
    clock.setSpeed(2);
    const steps = clock.advance(1.0); // 1 second real * 2x => 2 sim seconds => 20 steps
    expect(steps).toBe(20);
    expect(clock.simTime).toBeCloseTo(2.0, 5);
  });

  it('advances at 3x speed', () => {
    const clock = new SimClock({ fixedDt: 0.1, maxStepsPerFrame: 100 });
    clock.setPaused(false);
    clock.setSpeed(3);
    const steps = clock.advance(1.0);
    expect(steps).toBe(30);
    expect(clock.simTime).toBeCloseTo(3.0, 5);
  });

  it('pause stops time then resume continues', () => {
    const clock = new SimClock({ fixedDt: 0.1, maxStepsPerFrame: 100 });
    clock.setPaused(false);
    clock.setSpeed(1);
    clock.advance(0.5);
    expect(clock.simTime).toBeCloseTo(0.5, 5);

    clock.setPaused(true);
    clock.advance(2.0);
    expect(clock.simTime).toBeCloseTo(0.5, 5); // no change

    clock.setPaused(false);
    clock.advance(0.5);
    expect(clock.simTime).toBeCloseTo(1.0, 5);
  });

  it('accumulates partial frames', () => {
    const clock = new SimClock({ fixedDt: 0.1, maxStepsPerFrame: 100 });
    clock.setPaused(false);
    clock.setSpeed(1);
    expect(clock.advance(0.06)).toBe(0);
    expect(clock.advance(0.06)).toBe(1); // total 0.12 >= 0.1
    expect(clock.simTime).toBeCloseTo(0.1, 5);
  });
});
