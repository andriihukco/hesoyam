/** Download Binance spot klines (public, no key). Usage: tsx scripts/fetchCandles.ts SOLUSDT 5m 365 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const [symbol = 'SOLUSDT', interval = '5m', daysArg = '365'] = process.argv.slice(2);
const stepMs: Record<string, number> = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3 };
const step = stepMs[interval];
if (!step) throw new Error(`unsupported interval ${interval}`);
const end = Date.now();
let from = end - Number(daysArg) * 86400e3;
const rows: number[][] = [];
while (from < end) {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&startTime=${from}&limit=1000`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  const batch = (await r.json()) as (string | number)[][];
  if (!batch.length) break;
  for (const b of batch) rows.push([Number(b[0]), Number(b[1]), Number(b[2]), Number(b[3]), Number(b[4])]);
  from = Number(batch[batch.length - 1]![0]) + step;
  await new Promise((r) => setTimeout(r, 120));
}
const out = new URL(`../../data/candles/${symbol}-${interval}.json`, import.meta.url).pathname;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(rows));
console.log(`${rows.length} candles ${new Date(rows[0]![0]!).toISOString()} → ${new Date(rows.at(-1)![0]!).toISOString()} → ${out}`);
