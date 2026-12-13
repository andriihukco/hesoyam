import type { Candle } from '../grid/engine.js';

/** The fixed forward-test strategies. Rules are frozen on purpose: no tuning after the start date. */
export type StrategySpec =
  | { id: string; name: string; kind: 'hold' }
  | { id: string; name: string; kind: 'donchian'; entry: number; exit: number }
  | { id: string; name: string; kind: 'rsi'; period: number; buyBelow: number; sellAbove: number };

export const FORWARD_STRATEGIES: StrategySpec[] = [
  { id: 'hold', name: 'Buy & hold SOL', kind: 'hold' },
  { id: 'donchian-480-120', name: 'Donchian in 480h / out 120h', kind: 'donchian', entry: 480, exit: 120 },
  { id: 'donchian-480-240', name: 'Donchian in 480h / out 240h', kind: 'donchian', entry: 480, exit: 240 },
  { id: 'rsi24-20-50', name: 'RSI24 buy<20 sell>50', kind: 'rsi', period: 24, buyBelow: 20, sellAbove: 50 },
];

/** Wilder RSI at every bar (NaN until warm). */
export function rsiSeries(c: number[], p: number): number[] {
  const out = new Array<number>(c.length).fill(NaN);
  let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i]! - c[i - 1]!;
    const G = Math.max(d, 0), L = Math.max(-d, 0);
    if (i <= p) { g += G / p; l += L / p; } else { g = (g * (p - 1) + G) / p; l = (l * (p - 1) + L) / p; }
    if (i >= p) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

/** Desired position (1 long / 0 flat) after each CLOSED bar. Pure function of the closed candles. */
export function positionSeries(spec: StrategySpec, k: Candle[]): number[] {
  const n = k.length;
  if (spec.kind === 'hold') return new Array<number>(n).fill(1);
  const pos: number[] = [];
  let on = 0;
  if (spec.kind === 'donchian') {
    for (let i = 0; i < n; i++) {
      const up = i >= spec.entry ? windowExtreme(k, i, spec.entry, 'h') : NaN;
      const dn = i >= spec.exit ? windowExtreme(k, i, spec.exit, 'l') : NaN;
      if (k[i]!.c > up) on = 1;
      else if (k[i]!.c < dn) on = 0;
      pos.push(on);
    }
    return pos;
  }
  const r = rsiSeries(k.map((x) => x.c), spec.period);
  for (let i = 0; i < n; i++) {
    if (r[i]! < spec.buyBelow) on = 1;
    else if (r[i]! > spec.sellAbove) on = 0;
    pos.push(on);
  }
  return pos;
}

/** Highest high / lowest low of the `p` bars BEFORE bar i (the current bar is excluded). */
function windowExtreme(k: Candle[], i: number, p: number, side: 'h' | 'l') {
  let m = side === 'h' ? -Infinity : Infinity;
  for (let j = i - p; j < i; j++) m = side === 'h' ? Math.max(m, k[j]!.h) : Math.min(m, k[j]!.l);
  return m;
}
