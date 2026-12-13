import { describe, expect, it } from 'vitest';
import { Db } from '../src/db/db.js';
import type { Candle } from '../src/grid/engine.js';
import { laneEquity, newLane, stepLane, type LaneConfig } from '../src/forward/lanes.js';
import { ForwardTest } from '../src/forward/runner.js';
import { FORWARD_STRATEGIES, positionSeries, rsiSeries } from '../src/forward/signals.js';

const cfg: LaneConfig = { id: 'x', costPct: 0.15, dailyLossPct: 15, totalLossPct: 40 };
const H = 3600_000;
const bar = (i: number, price: number, target: number) => ({ closedBarT: i * H, openT: (i + 1) * H, price, target });
const mk = (n: number, f: (i: number) => number): Candle[] =>
  Array.from({ length: n }, (_, i) => { const c = f(i); return { t: i * H, o: c, h: c * 1.001, l: c * 0.999, c }; });

describe('stepLane', () => {
  it('buys with cost, then sells with cost', () => {
    const a = stepLane(newLane('x', 1000), cfg, bar(0, 100, 1));
    expect(a.trade?.side).toBe('buy');
    expect(a.state.qty).toBeCloseTo((1000 * 0.9985) / 100);
    const b = stepLane(a.state, cfg, bar(1, 100, 0));
    expect(b.trade?.side).toBe('sell');
    expect(b.state.cash).toBeCloseTo(1000 * 0.9985 * 0.9985);
  });

  it('does nothing when the wish equals the position', () => {
    const a = stepLane(newLane('x', 1000), cfg, bar(0, 100, 0));
    expect(a.trade).toBeNull();
  });

  it('total loss cap sells and halts for good', () => {
    let s = stepLane(newLane('x', 1000), cfg, bar(0, 100, 1)).state;
    const r = stepLane(s, cfg, bar(1, 50, 1)); // -50% equity
    expect(r.state.halted).toBe(true);
    expect(r.trade?.side).toBe('sell');
    s = stepLane(r.state, cfg, bar(2, 200, 1)).state;
    expect(s.qty).toBe(0);
  });

  it('daily loss cap pauses until the next UTC day', () => {
    let s = stepLane(newLane('x', 1000), { ...cfg, totalLossPct: 0 }, bar(0, 100, 1)).state;
    const r = stepLane(s, { ...cfg, totalLossPct: 0 }, bar(1, 80, 1)); // -20% same day
    expect(r.trade?.side).toBe('sell');
    expect(r.state.pausedDay).not.toBeNull();
    s = stepLane(r.state, { ...cfg, totalLossPct: 0 }, bar(2, 80, 1)).state;
    expect(s.qty).toBe(0);
    const next = stepLane(s, { ...cfg, totalLossPct: 0 }, { closedBarT: 30 * H, openT: 31 * H, price: 80, target: 1 });
    expect(next.trade?.side).toBe('buy');
  });

  it('equity marks the position at the given price', () => {
    const s = stepLane(newLane('x', 1000), cfg, bar(0, 100, 1)).state;
    expect(laneEquity(s, 110)).toBeGreaterThan(1000);
  });
});

describe('positionSeries', () => {
  it('hold is always long', () => {
    expect(new Set(positionSeries(FORWARD_STRATEGIES[0]!, mk(50, () => 1)))).toEqual(new Set([1]));
  });

  it('donchian enters on a breakout and exits on a breakdown', () => {
    const spec = { id: 'd', name: 'd', kind: 'donchian', entry: 20, exit: 10 } as const;
    const k = mk(120, (i) => (i < 40 ? 100 : i < 80 ? 100 + (i - 39) * 2 : 180 - (i - 79) * 3));
    const p = positionSeries(spec, k);
    expect(p[30]).toBe(0);
    expect(p[60]).toBe(1);
    expect(p[119]).toBe(0);
  });

  it('RSI is high in a rally and low in a slump', () => {
    const up = rsiSeries(mk(60, (i) => 100 + i).map((x) => x.c), 14);
    const dn = rsiSeries(mk(60, (i) => 200 - i).map((x) => x.c), 14);
    expect(up[59]).toBeGreaterThan(90);
    expect(dn[59]).toBeLessThan(10);
  });
});

describe('ForwardTest runner', () => {
  const feed = (n: number): Candle[] => mk(n, (i) => 100 + i * 0.5); // steady uptrend, last bar still open
  it('decides once per closed bar and persists state across restarts', async () => {
    const db = new Db(':memory:');
    let candles = feed(700);
    const f = new ForwardTest(db, async () => candles, {});
    await f.tick();
    const first = f.snapshot();
    expect(first.lanes.find((l) => l.id === 'hold')?.inPosition).toBe(true);
    await f.tick(); // same closed bar: no second decision
    expect(f.snapshot().trades.length).toBe(first.trades.length);
    candles = feed(701);
    await f.tick();
    expect(f.snapshot().curve.length).toBeGreaterThan(first.curve.length);
    const again = new ForwardTest(db, async () => candles, { costPct: 5 }); // saved options must win
    expect(again.snapshot().options.costPct).toBe(0.15);
  });

  it('keeps the previous state when the feed fails', async () => {
    const db = new Db(':memory:');
    const f = new ForwardTest(db, async () => { throw new Error('boom'); }, {});
    await f.tick();
    expect(f.snapshot().lastError).toBe('boom');
  });
});
