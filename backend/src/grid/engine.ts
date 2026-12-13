/**
 * Spot grid engine (long-only, USDC <-> SOL). Pure and deterministic: used by the
 * backtester now and by the paper runner later, so both behave identically.
 *
 * The range [lower, upper] is cut into `levels` intervals. Each interval is a slot:
 * buy at its lower edge, sell at its upper edge. One action per slot per candle.
 * Fills happen at the limit price (conservative: no gap improvement), minus fee + slippage.
 */
export interface Candle { t: number; o: number; h: number; l: number; c: number }

export interface GridParams {
  lower: number;
  upper: number;
  levels: number;
  spacing: 'arith' | 'geo';
  /** Total quote (USDC) allocated. */
  capital: number;
  /** Per-side fee, percent (e.g. 0.1). */
  feePct: number;
  /** Per-side slippage, percent. */
  slipPct: number;
  /** Close everything when price closes this % below `lower`. null = hold bags. */
  stopBelowPct: number | null;
  /** After price leaves the range (above, or below the stop), rebuild centred on price. */
  recenter: boolean;
}

export interface GridState {
  params: GridParams;
  prices: number[];
  holding: boolean[];
  qty: number[];
  usdc: number;
  sol: number;
  trades: number;
  rebuilds: number;
  halted: boolean;
}

export function buildLevels(lower: number, upper: number, levels: number, spacing: 'arith' | 'geo'): number[] {
  if (!(lower > 0 && upper > lower && levels >= 2)) throw new Error('invalid grid range');
  const out: number[] = [];
  for (let i = 0; i <= levels; i++) {
    const f = i / levels;
    out.push(spacing === 'arith' ? lower + (upper - lower) * f : lower * Math.pow(upper / lower, f));
  }
  return out;
}

const cost = (p: GridParams) => (p.feePct + p.slipPct) / 100;

/** Start a grid at market price `p0`: slots whose buy edge is at or above p0 start holding SOL. */
export function startGrid(params: GridParams, p0: number, capitalNow = params.capital): GridState {
  const prices = buildLevels(params.lower, params.upper, params.levels, params.spacing);
  const perSlot = capitalNow / params.levels;
  const holding: boolean[] = [];
  const qty: number[] = [];
  let usdc = capitalNow;
  let sol = 0;
  let trades = 0;
  for (let i = 0; i < params.levels; i++) {
    const buyEdge = prices[i]!;
    if (buyEdge >= p0) {
      const q = (perSlot * (1 - cost(params))) / p0;
      holding.push(true); qty.push(q);
      usdc -= perSlot; sol += q; trades++;
    } else { holding.push(false); qty.push(0); }
  }
  return { params, prices, holding, qty, usdc, sol, trades, rebuilds: 0, halted: false };
}

export const equity = (s: GridState, price: number) => s.usdc + s.sol * price;

function liquidate(s: GridState, price: number) {
  if (s.sol > 0) { s.usdc += s.sol * price * (1 - cost(s.params)); s.sol = 0; s.trades++; }
  s.holding.fill(false); s.qty.fill(0);
}

/** Advance one candle. Mutates and returns the state. */
export function stepGrid(s: GridState, k: Candle): GridState {
  if (s.halted) return s;
  const p = s.params;
  const perSlot = p.capital / p.levels;
  for (let i = 0; i < p.levels; i++) {
    const buy = s.prices[i]!, sell = s.prices[i + 1]!;
    if (s.holding[i]) {
      if (k.h >= sell) {
        s.usdc += s.qty[i]! * sell * (1 - cost(p)); s.sol -= s.qty[i]!;
        s.holding[i] = false; s.qty[i] = 0; s.trades++;
      }
    } else if (k.l <= buy && s.usdc >= perSlot * 0.999) {
      const q = (perSlot * (1 - cost(p))) / buy;
      s.usdc -= perSlot; s.sol += q; s.holding[i] = true; s.qty[i] = q; s.trades++;
    }
  }
  const stopLine = p.stopBelowPct === null ? null : p.lower * (1 - p.stopBelowPct / 100);
  const above = k.c > p.upper;
  const stopped = stopLine !== null && k.c < stopLine;
  if (above || stopped) {
    if (stopped || p.recenter) liquidate(s, k.c);
    if (p.recenter) {
      const ratio = Math.sqrt(p.upper / p.lower);
      const np: GridParams = { ...p, capital: s.usdc, lower: k.c / ratio, upper: k.c * ratio };
      const ns = startGrid(np, k.c);
      ns.rebuilds = s.rebuilds + 1; ns.trades += s.trades;
      return ns;
    }
    if (stopped) s.halted = true;
  }
  return s;
}
