import { describe, expect, it } from 'vitest';
import { buildLevels, equity, startGrid, stepGrid, type Candle, type GridParams } from '../src/grid/engine.js';

const base: GridParams = {
  lower: 90, upper: 110, levels: 4, spacing: 'arith', capital: 1000,
  feePct: 0, slipPct: 0, stopBelowPct: null, recenter: false,
};
const k = (o: number, h: number, l: number, c: number): Candle => ({ t: 0, o, h, l, c });

describe('grid engine', () => {
  it('builds arithmetic and geometric levels', () => {
    expect(buildLevels(90, 110, 4, 'arith')).toEqual([90, 95, 100, 105, 110]);
    const g = buildLevels(100, 400, 2, 'geo');
    expect(g[1]).toBeCloseTo(200);
  });

  it('rejects an invalid range', () => {
    expect(() => buildLevels(100, 90, 4, 'arith')).toThrow();
  });

  it('starts with slots above price holding SOL', () => {
    const s = startGrid(base, 100);
    expect(s.holding).toEqual([false, false, true, true]);
    expect(equity(s, 100)).toBeCloseTo(1000);
  });

  it('earns the grid step on a round trip with no fees', () => {
    let s = startGrid(base, 100);
    s = stepGrid(s, k(100, 100, 94, 96));   // slot 1 buys at 95
    s = stepGrid(s, k(96, 101, 96, 100));   // slot 1 sells at 100
    expect(equity(s, 100)).toBeGreaterThan(1000);
  });

  it('fees reduce equity on a round trip', () => {
    const run = (fee: number) => {
      let s = startGrid({ ...base, feePct: fee }, 100);
      s = stepGrid(s, k(100, 100, 94, 96));
      s = stepGrid(s, k(96, 101, 96, 100));
      return equity(s, 100);
    };
    expect(run(0.5)).toBeLessThan(run(0));
  });

  it('does one action per slot per candle', () => {
    let s = startGrid(base, 100);
    const t0 = s.trades;
    s = stepGrid(s, k(100, 106, 94, 100)); // spans slot 1 buy and slot 2 sell
    expect(s.trades - t0).toBe(2);
  });

  it('stop-loss liquidates and halts without recenter', () => {
    let s = startGrid({ ...base, stopBelowPct: 5 }, 100);
    s = stepGrid(s, k(100, 100, 80, 80));
    expect(s.halted).toBe(true);
    expect(s.sol).toBe(0);
    expect(equity(s, 80)).toBeLessThan(1000);
  });

  it('recenters after price leaves the top of the range', () => {
    let s = startGrid({ ...base, recenter: true }, 100);
    s = stepGrid(s, k(100, 120, 100, 120));
    expect(s.rebuilds).toBe(1);
    expect(s.params.lower).toBeLessThan(120);
    expect(s.params.upper).toBeGreaterThan(120);
  });
});
