import { useEffect, useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Refresh01Icon } from '@hugeicons/core-free-icons';
import { GlassBadge, GlassButton, GlassTabs } from '@/components/liquid-glass';
import { call, pct, tone } from '../lib/api';
import { LineChart } from '../components/LineChart';
import { Card } from '../components/ui';

interface Lane {
  id: string; name: string; equity: number; returnPct: number; drawdownPct: number;
  inPosition: boolean; trades: number; halted: boolean; haltReason: string | null;
}
interface Trade { lane: string; ts: number; side: 'buy' | 'sell'; price: number; qty: number; quote: number; reason: string }
interface ForwardData {
  disabled?: boolean; startedAt: number; price: number | null; lastTickAt: number | null; lastError: string | null;
  options: { capital: number; costPct: number; dailyLossPct: number; totalLossPct: number };
  lanes: Lane[]; trades: Trade[]; curve: { ts: number; lane: string; equity: number }[];
}

/** Forward paper test: fixed rules on live SOL/USDT hourly prices, next to buy-and-hold. */
export function Forward({ onError }: { onError: (e: string) => void }) {
  const [data, setData] = useState<ForwardData | null>(null);
  const [laneId, setLaneId] = useState<string>('all');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    try {
      setData(await call<ForwardData>('GET', '/api/forward'));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lanes = data?.lanes ?? [];
  const shown = laneId === 'all' ? lanes : lanes.filter((l) => l.id === laneId);
  const series = useMemo(() => {
    const m = new Map<string, { ts: number; v: number }[]>();
    for (const p of data?.curve ?? []) {
      if (!m.has(p.lane)) m.set(p.lane, []);
      m.get(p.lane)!.push({ ts: p.ts, v: p.equity });
    }
    return m;
  }, [data]);

  if (!data) return <div className="py-16 text-center text-label-2">Loading forward test…</div>;
  if (data.disabled) return <div className="py-16 text-center text-label-2">Forward test is off. Set FORWARD_TEST_ENABLED=true.</div>;

  const days = Math.max(0, (Date.now() - data.startedAt) / 86_400_000);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-[22px] font-bold tracking-tight">Forward test</h2>
          <p className="text-[13px] text-label-2">
            SOL/USDT {data.price ? `$${data.price.toFixed(2)}` : '—'} · day {days.toFixed(1)} · rules frozen · {data.options.capital} USDC per lane, cost {data.options.costPct}% per side
          </p>
        </div>
        <GlassButton className="w-10 !px-0" icon={<HugeiconsIcon icon={Refresh01Icon} />} aria-label="Refresh" disabled={busy} onClick={() => void load()} />
      </div>

      {data.lastError && <div role="alert" className="rounded-xl bg-neg-solid/15 px-4 py-2.5 text-[13px] text-neg">Price feed: {data.lastError}</div>}

      <GlassTabs
        aria-label="Lane" size="md" value={laneId} onValueChange={setLaneId}
        options={[{ value: 'all', label: 'All' }, ...lanes.map((l) => ({ value: l.id, label: l.id === 'hold' ? 'Hold' : l.id.startsWith('donchian') ? `D ${l.id.slice(9)}` : 'RSI24' }))]}
      />

      <div className="grid gap-4 md:grid-cols-2">
        {shown.map((l) => (
          <Card key={l.id} title={l.name} right={
            l.halted ? <GlassBadge className="bg-rose-600 text-white">Halted</GlassBadge>
              : l.id === 'hold' ? null
              : <GlassBadge className={l.inPosition ? 'bg-emerald-600 text-white' : 'bg-neutral-500 text-white'}>{l.inPosition ? 'Long' : 'Flat'}</GlassBadge>
          }>
            <div className="p-4">
              <div className="flex items-baseline justify-between">
                <span className={`text-[28px] font-semibold ${tone(l.returnPct)}`}>{pct(l.returnPct)}</span>
                <span className="text-[13px] text-label-2">{l.equity.toFixed(2)} USDC</span>
              </div>
              <LineChart points={series.get(l.id) ?? []} height={90} label={l.name} />
              <div className="flex justify-between pt-2 text-[12px] text-label-2">
                <span>{l.trades} trades</span><span>max drawdown {l.drawdownPct.toFixed(1)}%</span>
              </div>
              {l.halted && l.haltReason && <p className="pt-1 text-[12px] text-neg">{l.haltReason}</p>}
            </div>
          </Card>
        ))}
      </div>

      <Card title="Recent trades">
        {data.trades.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] text-label-2">No trades yet. Breakout strategies can stay flat for weeks.</p>
        ) : (
          <ul>
            {data.trades.filter((t) => laneId === 'all' || t.lane === laneId).map((t, i) => (
              <li key={`${t.lane}${t.ts}${i}`} className="row-sep flex items-center gap-3 px-4 py-2 text-[13px]">
                <span className={`w-10 font-semibold uppercase ${t.side === 'buy' ? 'text-pos' : 'text-neg'}`}>{t.side}</span>
                <span className="flex-1 truncate">{t.lane}</span>
                <span className="mono">${t.price.toFixed(2)}</span>
                <span className="w-32 text-right text-label-2">{new Date(t.ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="px-1 text-[12px] leading-snug text-label-2">
        Paper only. No real slippage or failed fills. Loss caps: {data.options.dailyLossPct}% per day, {data.options.totalLossPct}% total. Judge after months, not days.
      </p>
    </div>
  );
}
