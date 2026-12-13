import type { Db } from '../db/db.js';
import type { Candle } from '../grid/engine.js';
import { errMsg, log } from '../lib/util.js';
import { laneEquity, newLane, stepLane, type LaneConfig, type LaneState, type TradeRow } from './lanes.js';
import { FORWARD_STRATEGIES, positionSeries, type StrategySpec } from './signals.js';

export interface ForwardOptions {
  symbol: string;
  capital: number;
  costPct: number;
  dailyLossPct: number;
  totalLossPct: number;
  pollMs: number;
}
export const DEFAULT_FORWARD: ForwardOptions = { symbol: 'SOLUSDT', capital: 1000, costPct: 0.15, dailyLossPct: 15, totalLossPct: 40, pollMs: 60_000 };

export type CandleFetcher = (symbol: string) => Promise<Candle[]>;

/** Binance public klines, last 1000 hourly bars; the final bar is still open. */
export const binanceHourly: CandleFetcher = async (symbol) => {
  const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1h&limit=1000`);
  if (!r.ok) throw new Error(`binance ${r.status}`);
  const rows = (await r.json()) as (string | number)[][];
  return rows.map((b) => ({ t: Number(b[0]), o: Number(b[1]), h: Number(b[2]), l: Number(b[3]), c: Number(b[4]) }));
};

interface Persisted { startedAt: number; opts: ForwardOptions; lanes: LaneState[] }
const KEY = 'forward:state';

/**
 * Forward paper test: fixed rules, live prices, no tuning. Each lane trades the same SOL/USDT hourly feed
 * with its own paper wallet; a buy-and-hold lane is the benchmark. Decisions use only CLOSED bars and fill
 * at the open of the next one, exactly as the backtest does.
 */
export class ForwardTest {
  private timer: NodeJS.Timeout | null = null;
  private persisted: Persisted;
  private busy = false;
  lastError: string | null = null;
  lastPrice: number | null = null;
  lastTickAt: number | null = null;

  constructor(private db: Db, private fetchCandles: CandleFetcher = binanceHourly, opts: Partial<ForwardOptions> = {}, private specs: StrategySpec[] = FORWARD_STRATEGIES) {
    db.sql.exec(`
      CREATE TABLE IF NOT EXISTS forward_trades (id INTEGER PRIMARY KEY AUTOINCREMENT, lane TEXT NOT NULL, ts INTEGER NOT NULL,
        side TEXT NOT NULL, price REAL NOT NULL, qty REAL NOT NULL, quote REAL NOT NULL, reason TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS forward_equity (ts INTEGER NOT NULL, lane TEXT NOT NULL, equity REAL NOT NULL, price REAL NOT NULL);
      CREATE INDEX IF NOT EXISTS forward_equity_ts ON forward_equity(ts);`);
    const saved = db.getSetting<Persisted>(KEY);
    // Saved options win: changing the rules after the start would invalidate the test.
    const o = saved?.opts ?? { ...DEFAULT_FORWARD, ...opts };
    this.persisted = saved ?? { startedAt: Date.now(), opts: o, lanes: specs.map((s) => newLane(s.id, o.capital)) };
    for (const s of specs) if (!this.persisted.lanes.some((l) => l.id === s.id)) this.persisted.lanes.push(newLane(s.id, o.capital));
    this.save();
  }

  private save() { this.db.setSetting(KEY, this.persisted); }
  private cfg(id: string): LaneConfig {
    const o = this.persisted.opts;
    const bench = id === 'hold';
    return { id, costPct: o.costPct, dailyLossPct: bench ? 0 : o.dailyLossPct, totalLossPct: bench ? 0 : o.totalLossPct };
  }

  start() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.persisted.opts.pollMs);
    log('forward', `paper forward test started: ${this.specs.map((s) => s.id).join(', ')}`);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const all = await this.fetchCandles(this.persisted.opts.symbol);
      if (all.length < 2) throw new Error('not enough candles');
      const open = all[all.length - 1]!;           // current, still-forming bar
      const closed = all.slice(0, -1);
      const lastClosed = closed[closed.length - 1]!;
      this.lastPrice = open.c; this.lastTickAt = Date.now(); this.lastError = null;
      for (const spec of this.specs) {
        const idx = this.persisted.lanes.findIndex((l) => l.id === spec.id);
        const lane = this.persisted.lanes[idx]!;
        if (lane.lastBar === lastClosed.t) continue;      // already decided on this bar
        const target = positionSeries(spec, closed)[closed.length - 1]!;
        const { state, trade } = stepLane(lane, this.cfg(spec.id), { closedBarT: lastClosed.t, openT: open.t, price: open.o, target });
        this.persisted.lanes[idx] = state;
        if (trade) this.logTrade(trade);
        this.db.sql.prepare('INSERT INTO forward_equity(ts, lane, equity, price) VALUES(?,?,?,?)').run(open.t, spec.id, laneEquity(state, open.o), open.o);
      }
      this.save();
    } catch (e) {
      this.lastError = errMsg(e);
      log('forward', `tick failed: ${this.lastError}`);
    } finally { this.busy = false; }
  }

  private logTrade(t: TradeRow) {
    this.db.sql.prepare('INSERT INTO forward_trades(lane, ts, side, price, qty, quote, reason) VALUES(?,?,?,?,?,?,?)').run(t.lane, t.ts, t.side, t.price, t.qty, t.quote, t.reason);
    log('forward', `${t.lane} ${t.side} @ ${t.price} (${t.reason})`);
  }

  snapshot() {
    const price = this.lastPrice;
    const o = this.persisted.opts;
    const lanes = this.persisted.lanes.map((l) => {
      const spec = this.specs.find((s) => s.id === l.id);
      const eq = price === null ? l.cash : laneEquity(l, price);
      return {
        id: l.id, name: spec?.name ?? l.id, equity: eq, returnPct: (eq / l.startCapital - 1) * 100,
        drawdownPct: l.peak > 0 ? Math.max(0, (1 - eq / Math.max(l.peak, eq)) * 100) : 0,
        inPosition: l.qty > 0, trades: l.trades, halted: l.halted, haltReason: l.haltReason, lastBar: l.lastBar,
      };
    });
    const trades = this.db.sql.prepare('SELECT lane, ts, side, price, qty, quote, reason FROM forward_trades ORDER BY id DESC LIMIT 50').all();
    const curve = this.db.sql.prepare('SELECT ts, lane, equity FROM forward_equity ORDER BY ts').all();
    return { startedAt: this.persisted.startedAt, options: o, price, lastTickAt: this.lastTickAt, lastError: this.lastError, lanes, trades, curve };
  }
}
