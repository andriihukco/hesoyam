/** Paper accounting for one forward-test lane. Pure: no I/O, so it is unit-tested directly. */
export interface LaneConfig {
  id: string;
  /** Per-side cost, percent (fee + slippage). */
  costPct: number;
  /** Stop for the rest of the UTC day when equity falls this % below the day's start. 0 = off. */
  dailyLossPct: number;
  /** Halt for good (flat) when equity falls this % below the starting capital. 0 = off. */
  totalLossPct: number;
}

export interface LaneState {
  id: string;
  startCapital: number;
  cash: number;
  qty: number;
  /** Open time of the last closed bar this lane has decided on. */
  lastBar: number | null;
  peak: number;
  day: string;
  dayStartEquity: number;
  pausedDay: string | null;
  halted: boolean;
  trades: number;
  haltReason: string | null;
}

export interface TradeRow { lane: string; ts: number; side: 'buy' | 'sell'; price: number; qty: number; quote: number; reason: string }

export const newLane = (id: string, capital: number): LaneState => ({
  id, startCapital: capital, cash: capital, qty: 0, lastBar: null, peak: capital, day: '', dayStartEquity: capital,
  pausedDay: null, halted: false, trades: 0, haltReason: null,
});

export const laneEquity = (s: LaneState, price: number) => s.cash + s.qty * price;

const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * One decision at the open of a new bar. `target` is the strategy's wish after the last closed bar;
 * `price` is that new bar's open (our fill price, before cost). Risk caps may override the wish with flat.
 */
export function stepLane(s: LaneState, cfg: LaneConfig, bar: { closedBarT: number; openT: number; price: number; target: number }): { state: LaneState; trade: TradeRow | null } {
  const st: LaneState = { ...s, lastBar: bar.closedBarT };
  const cost = cfg.costPct / 100;
  const eq = laneEquity(st, bar.price);
  const day = utcDay(bar.openT);
  if (day !== st.day) { st.day = day; st.dayStartEquity = eq; }
  st.peak = Math.max(st.peak, eq);

  let target = bar.target;
  let reason = 'signal';
  if (cfg.totalLossPct > 0 && eq <= st.startCapital * (1 - cfg.totalLossPct / 100) && !st.halted) {
    st.halted = true; st.haltReason = `total loss cap ${cfg.totalLossPct}%`;
  }
  if (cfg.dailyLossPct > 0 && eq <= st.dayStartEquity * (1 - cfg.dailyLossPct / 100) && st.pausedDay !== day) {
    st.pausedDay = day;
  }
  if (st.halted) { target = 0; reason = st.haltReason ?? 'halted'; }
  else if (st.pausedDay === day) { target = 0; reason = `daily loss cap ${cfg.dailyLossPct}%`; }

  let trade: TradeRow | null = null;
  if (target === 1 && st.qty === 0 && st.cash > 0) {
    const quote = st.cash;
    const qty = (quote * (1 - cost)) / bar.price;
    st.qty = qty; st.cash = 0; st.trades++;
    trade = { lane: st.id, ts: bar.openT, side: 'buy', price: bar.price, qty, quote, reason };
  } else if (target === 0 && st.qty > 0) {
    const quote = st.qty * bar.price * (1 - cost);
    trade = { lane: st.id, ts: bar.openT, side: 'sell', price: bar.price, qty: st.qty, quote, reason };
    st.cash += quote; st.qty = 0; st.trades++;
  }
  return { state: st, trade };
}
