/**
 * Long/flat strategy sweep on hourly candles. Signal on bar i close -> position held from open i+1 to open i+2
 * (no lookahead). Cost charged on every position change. Walk-forward: first 60% train, last 40% test.
 * Usage: tsx scripts/backtestStrategies.ts [SOLUSDT-1h] [costPctPerSide]
 */
import { readFileSync } from 'node:fs';
import { equity, startGrid, stepGrid, type Candle } from '../src/grid/engine.js';

const file = process.argv[2] ?? 'SOLUSDT-1h';
const cost = Number(process.argv[3] ?? 0.15) / 100;
const rows = JSON.parse(readFileSync(new URL(`../../data/candles/${file}.json`, import.meta.url), 'utf8')) as number[][];
const K: Candle[] = rows.map((r) => ({ t: r[0]!, o: r[1]!, h: r[2]!, l: r[3]!, c: r[4]! }));
const n = K.length, c = K.map((k) => k.c);

const sma = (p: number) => { const o = new Array<number>(n).fill(NaN); let s = 0; for (let i = 0; i < n; i++) { s += c[i]!; if (i >= p) s -= c[i - p]!; if (i >= p - 1) o[i] = s / p; } return o; };
const ema = (p: number) => { const o = new Array<number>(n).fill(NaN); const a = 2 / (p + 1); let e = c[0]!; for (let i = 0; i < n; i++) { e = i === 0 ? c[0]! : a * c[i]! + (1 - a) * e; if (i >= p) o[i] = e; } return o; };
const rsi = (p: number) => { const o = new Array<number>(n).fill(NaN); let g = 0, l = 0; for (let i = 1; i < n; i++) { const d = c[i]! - c[i - 1]!; const G = Math.max(d, 0), L = Math.max(-d, 0); if (i <= p) { g += G / p; l += L / p; } else { g = (g * (p - 1) + G) / p; l = (l * (p - 1) + L) / p; } if (i >= p) o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; };
const hh = (p: number) => { const o = new Array<number>(n).fill(NaN); for (let i = p; i < n; i++) { let m = -Infinity; for (let j = i - p; j < i; j++) m = Math.max(m, K[j]!.h); o[i] = m; } return o; };
const ll = (p: number) => { const o = new Array<number>(n).fill(NaN); for (let i = p; i < n; i++) { let m = Infinity; for (let j = i - p; j < i; j++) m = Math.min(m, K[j]!.l); o[i] = m; } return o; };

/** pos[i] = 1 means long from open of bar i+1. */
type Pos = number[];
interface Strat { name: string; pos: Pos }
const strats: Strat[] = [];
for (const p of [24, 72, 168, 336, 720, 1200]) { const m = sma(p); strats.push({ name: `trend SMA${p}h`, pos: c.map((x, i) => (x > m[i]! ? 1 : 0)) }); }
for (const [f, s] of [[12, 48], [24, 96], [48, 200], [100, 400], [200, 800]] as const) { const a = ema(f), b = ema(s); strats.push({ name: `EMA ${f}/${s}h cross`, pos: c.map((_, i) => (a[i]! > b[i]! ? 1 : 0)) }); }
for (const p of [48, 120, 240, 480, 960]) for (const q of [p / 4, p / 2]) {
  const up = hh(p), dn = ll(q); let on = 0; const pos: Pos = [];
  for (let i = 0; i < n; i++) { if (c[i]! > up[i]!) on = 1; else if (c[i]! < dn[i]!) on = 0; pos.push(on); }
  strats.push({ name: `Donchian in${p}/out${q}h`, pos });
}
for (const p of [6, 14, 24]) for (const lo of [20, 30]) for (const hi of [50, 60, 70]) {
  const r = rsi(p); let on = 0; const pos: Pos = [];
  for (let i = 0; i < n; i++) { if (r[i]! < lo) on = 1; else if (r[i]! > hi) on = 0; pos.push(on); }
  strats.push({ name: `RSI${p} buy<${lo} sell>${hi}`, pos });
}
for (const p of [24, 168, 720]) { const m = sma(p); const pos = c.map((x, i) => (x > m[i]! * 0.97 ? 1 : 0)); strats.push({ name: `trend SMA${p}h -3% band`, pos }); }

interface Res { ret: number; dd: number; changes: number; yearly: Record<string, number> }
function evalPos(pos: Pos, from: number, to: number): Res {
  let eq = 1, peak = 1, dd = 0, changes = 0, prev = 0; const yr: Record<string, number> = {}; let yStart = 1, yKey = '';
  for (let i = from; i < to - 1; i++) {
    const p = pos[i]!;
    if (p !== prev) { eq *= 1 - cost; changes++; prev = p; }
    if (p) eq *= K[i + 2 > n - 1 ? n - 1 : i + 2]!.o / K[i + 1]!.o;
    peak = Math.max(peak, eq); dd = Math.max(dd, 1 - eq / peak);
    const y = new Date(K[i]!.t).getUTCFullYear().toString();
    if (y !== yKey) { if (yKey) yr[yKey] = (eq / yStart - 1) * 100; yKey = y; yStart = eq; }
  }
  if (yKey) yr[yKey] = (eq / yStart - 1) * 100;
  return { ret: (eq - 1) * 100, dd: dd * 100, changes, yearly: yr };
}
const warm = 1300;
const split = warm + Math.floor((n - warm) * 0.6);
const bhPos: Pos = new Array(n).fill(1);
const bh = (a: number, b: number) => ((K[b - 1]!.o / K[a + 1]!.o) - 1) * 100;
const bhFull = evalPos(bhPos, warm, n), bhTrain = evalPos(bhPos, warm, split), bhTest = evalPos(bhPos, split, n);

const fmtD = (t: number) => new Date(t).toISOString().slice(0, 10);
console.log(`${n} hourly candles; train ${fmtD(K[warm]!.t)}→${fmtD(K[split]!.t)}, test ${fmtD(K[split]!.t)}→${fmtD(K[n - 1]!.t)}; cost ${(cost * 100).toFixed(2)}%/side; ${strats.length + 1} strategies tested`);
console.log(`BUY&HOLD  train ${bhTrain.ret.toFixed(0)}% (maxDD ${bhTrain.dd.toFixed(0)}%)  test ${bhTest.ret.toFixed(0)}% (maxDD ${bhTest.dd.toFixed(0)}%)  full ${bhFull.ret.toFixed(0)}%`);
console.log('Buy&hold by year %:', Object.entries(bhFull.yearly).map(([y, v]) => `${y}:${v.toFixed(0)}`).join(' '));

const table = strats.map((s) => ({ s, tr: evalPos(s.pos, warm, split), te: evalPos(s.pos, split, n), full: evalPos(s.pos, warm, n) }));
const line = (r: (typeof table)[number]) => `${r.s.name.padEnd(26)} train ${r.tr.ret.toFixed(0).padStart(5)}% dd${r.tr.dd.toFixed(0).padStart(3)} | TEST ${r.te.ret.toFixed(0).padStart(5)}% dd${r.te.dd.toFixed(0).padStart(3)} trades ${String(r.te.changes).padStart(4)} | full ${r.full.ret.toFixed(0).padStart(5)}% dd${r.full.dd.toFixed(0).padStart(3)}`;
console.log('\nTop 8 by TRAIN return -> what they did on TEST:');
for (const r of [...table].sort((a, b) => b.tr.ret - a.tr.ret).slice(0, 8)) console.log(line(r));
console.log('\nTop 8 by TEST max-drawdown-adjusted return (ret/dd), for reference (look-back, overfit-prone):');
for (const r of [...table].sort((a, b) => b.te.ret / (b.te.dd + 5) - a.te.ret / (a.te.dd + 5)).slice(0, 8)) console.log(line(r));
const pos = table.filter((r) => r.te.ret > 0).length;
console.log(`\nStrategies positive on TEST: ${pos}/${table.length}; beating buy&hold on TEST return: ${table.filter((r) => r.te.ret > bhTest.ret).length}/${table.length}; beating B&H on TEST drawdown: ${table.filter((r) => r.te.dd < bhTest.dd).length}/${table.length}`);
console.log(`Positive on BOTH train and test: ${table.filter((r) => r.te.ret > 0 && r.tr.ret > 0).length}/${table.length}`);
const best = [...table].sort((a, b) => b.tr.ret - a.tr.ret)[0]!;
console.log('\nBest-by-train by year %:', Object.entries(best.full.yearly).map(([y, v]) => `${y}:${v.toFixed(0)}`).join(' '));

// Trend-gated grid: run the grid only while price > SMA(p); liquidate when the trend turns off.
console.log('\nTrend-gated grid (1h candles understate grid fills; widthPct x levels):');
const gated: { name: string; tr: number; te: number; ted: number }[] = [];
for (const p of [168, 720]) for (const w of [5, 10, 20]) for (const lv of [10, 20]) {
  const m = sma(p);
  const run = (from: number, to: number) => {
    let eq = 1000, peak = 1000, dd = 0; let g: ReturnType<typeof startGrid> | null = null;
    for (let i = from; i < to; i++) {
      const on = c[i - 1]! > m[i - 1]!;
      if (on && !g) { const p0 = K[i]!.o; g = startGrid({ lower: p0 * (1 - w / 100), upper: p0 * (1 + w / 100), levels: lv, spacing: 'arith', capital: eq * (1 - cost), feePct: cost * 100 * 0.67, slipPct: cost * 100 * 0.33, stopBelowPct: 10, recenter: true }, p0); }
      if (g) {
        g = stepGrid(g, K[i]!);
        if (!on) { eq = (g.usdc + g.sol * K[i]!.o * (1 - cost)); g = null; } else eq = equity(g, K[i]!.c);
      }
      peak = Math.max(peak, eq); dd = Math.max(dd, 1 - eq / peak);
    }
    return { ret: (eq / 1000 - 1) * 100, dd: dd * 100 };
  };
  const tr = run(warm, split), te = run(split, n);
  gated.push({ name: `gated SMA${p}h ±${w}% x${lv}`, tr: tr.ret, te: te.ret, ted: te.dd });
}
for (const r of gated) console.log(`${r.name.padEnd(26)} train ${r.tr.toFixed(0).padStart(5)}% | TEST ${r.te.toFixed(0).padStart(5)}% dd${r.ted.toFixed(0).padStart(3)}`);
void bh;
