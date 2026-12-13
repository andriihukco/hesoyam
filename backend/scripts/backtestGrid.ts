/**
 * Grid backtest on 30-day windows vs buy-and-hold, with a walk-forward split:
 * configs are ranked on the first windows (train) and judged on the last ones (test).
 * Usage: tsx scripts/backtestGrid.ts [SOLUSDT-5m] [feePct] [slipPct]
 */
import { readFileSync } from 'node:fs';
import { equity, startGrid, stepGrid, type Candle, type GridParams } from '../src/grid/engine.js';

const file = process.argv[2] ?? 'SOLUSDT-5m';
const feePct = Number(process.argv[3] ?? 0.1);
const slipPct = Number(process.argv[4] ?? 0.05);
const rows = JSON.parse(readFileSync(new URL(`../../data/candles/${file}.json`, import.meta.url), 'utf8')) as number[][];
const candles: Candle[] = rows.map((r) => ({ t: r[0]!, o: r[1]!, h: r[2]!, l: r[3]!, c: r[4]! }));
const WIN = 30 * 288; // 30 days of 5m candles
const windows: Candle[][] = [];
for (let i = 0; i + WIN <= candles.length; i += WIN) windows.push(candles.slice(i, i + WIN));

interface Res { ret: number; bh: number; dd: number; trades: number }
function run(w: Candle[], cfg: Omit<GridParams, 'lower' | 'upper' | 'capital' | 'feePct' | 'slipPct'> & { widthPct: number }): Res {
  const p0 = w[0]!.o;
  const params: GridParams = {
    levels: cfg.levels, spacing: cfg.spacing, stopBelowPct: cfg.stopBelowPct, recenter: cfg.recenter,
    lower: p0 * (1 - cfg.widthPct / 100), upper: p0 * (1 + cfg.widthPct / 100), capital: 1000, feePct, slipPct,
  };
  let s = startGrid(params, p0);
  let peak = 1000, dd = 0;
  for (const k of w) {
    s = stepGrid(s, k);
    const e = equity(s, k.c);
    peak = Math.max(peak, e); dd = Math.max(dd, (peak - e) / peak);
  }
  const last = w.at(-1)!.c;
  return { ret: (equity(s, last) / 1000 - 1) * 100, bh: (last / p0 - 1) * 100, dd: dd * 100, trades: s.trades };
}

const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] ?? 0; };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);

interface Cfg { widthPct: number; levels: number; spacing: 'arith' | 'geo'; stopBelowPct: number | null; recenter: boolean }
const cfgs: Cfg[] = [];
for (const widthPct of [3, 5, 10, 20]) for (const levels of [10, 20, 40, 80])
  for (const spacing of ['arith', 'geo'] as const) for (const stopBelowPct of [null, 10, 20])
    for (const recenter of [false, true]) cfgs.push({ widthPct, levels, spacing, stopBelowPct, recenter });

const split = Math.floor(windows.length * 2 / 3);
const rowsOut = cfgs.map((c) => {
  const rs = windows.map((w) => run(w, c));
  const tr = rs.slice(0, split), te = rs.slice(split);
  return { c, rs, trainMean: mean(tr.map((r) => r.ret - r.bh)), trainRet: mean(tr.map((r) => r.ret)),
    testRet: mean(te.map((r) => r.ret)), testBh: mean(te.map((r) => r.bh)), testDd: mean(te.map((r) => r.dd)),
    beatBh: rs.filter((r) => r.ret > r.bh).length / rs.length, positive: rs.filter((r) => r.ret > 0).length / rs.length,
    medRet: med(rs.map((r) => r.ret)), worst: Math.min(...rs.map((r) => r.ret)), trades: mean(rs.map((r) => r.trades)) };
});

const bh = windows.map((w) => (w.at(-1)!.c / w[0]!.o - 1) * 100);
console.log(`${candles.length} candles, ${windows.length} windows x 30d, fee ${feePct}% + slip ${slipPct}% per side`);
console.log(`Buy-and-hold per window %: ${bh.map((x) => x.toFixed(0)).join(' ')}  (mean ${mean(bh).toFixed(1)}, positive ${bh.filter((x) => x > 0).length}/${bh.length})`);
const hdr = 'width lvls spc  stop  rec | trainRet testRet testBH testDD | win>BH win>0 medRet worst trades';
const fmt = (r: (typeof rowsOut)[number]) =>
  `${String(r.c.widthPct).padStart(4)}% ${String(r.c.levels).padStart(4)} ${r.c.spacing.padEnd(5)} ${String(r.c.stopBelowPct ?? '-').padStart(3)} ${r.c.recenter ? ' y' : ' n'} | ` +
  `${r.trainRet.toFixed(1).padStart(8)} ${r.testRet.toFixed(1).padStart(7)} ${r.testBh.toFixed(1).padStart(6)} ${r.testDd.toFixed(1).padStart(6)} | ` +
  `${(r.beatBh * 100).toFixed(0).padStart(6)}% ${(r.positive * 100).toFixed(0).padStart(4)}% ${r.medRet.toFixed(1).padStart(6)} ${r.worst.toFixed(1).padStart(6)} ${r.trades.toFixed(0).padStart(6)}`;
console.log('\nTop 8 by TRAIN excess return over buy-and-hold (judged on the held-out TEST windows):\n' + hdr);
for (const r of [...rowsOut].sort((a, b) => b.trainMean - a.trainMean).slice(0, 8)) console.log(fmt(r));
console.log('\nTop 5 by overall median window return:\n' + hdr);
for (const r of [...rowsOut].sort((a, b) => b.medRet - a.medRet).slice(0, 5)) console.log(fmt(r));
console.log(`\nConfigs with positive mean return on BOTH train and test: ${rowsOut.filter((r) => r.trainRet > 0 && r.testRet > 0).length}/${rowsOut.length}`);
console.log(`Configs beating buy-and-hold on test: ${rowsOut.filter((r) => r.testRet > r.testBh).length}/${rowsOut.length}`);
