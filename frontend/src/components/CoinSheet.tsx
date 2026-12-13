import { useEffect, useState } from 'react';
import { ago, call, short } from '../lib/api';
import type { Signal, Snapshot } from '../lib/types';
import { GlassBadge, GlassButton } from '@/components/liquid-glass';
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog';
import { PositionDetailSheet } from './PositionDetail';
import { HolderReportCard } from './HolderReport';

interface CoinInfo { signal: Signal | null; positionId: number | null }

const isDark = () => {
  const t = document.documentElement.getAttribute('data-theme');
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};

/**
 * Opened from a token chip in Chats. A coin the bot bought opens its position (own chart and fills);
 * any other coin gets a DexScreener chart, since the bot stores no price history for coins it skipped.
 */
export function CoinSheet({ mint, s, onClose, onError }: { mint: string; s: Snapshot; onClose: () => void; onError: (e: string) => void }) {
  const [info, setInfo] = useState<CoinInfo | null>(null);

  useEffect(() => {
    let alive = true;
    call<CoinInfo>('GET', `/api/coin/${mint}`)
      .then((r) => alive && setInfo(r))
      .catch((e) => {
        if (!alive) return;
        onError((e as Error).message);
        setInfo({ signal: null, positionId: null });
      });
    return () => {
      alive = false;
    };
  }, [mint]);

  if (info?.positionId != null) return <PositionDetailSheet id={info.positionId} s={s} onClose={onClose} onError={onError} />;

  const sig = info?.signal ?? s.signals.find((x) => x.mint === mint) ?? null;
  const name = sig?.symbol ? `$${sig.symbol}` : short(mint);
  const theme = isDark() ? 'dark' : 'light';
  const chart = `https://dexscreener.com/solana/${mint}?embed=1&loadChartSettings=0&trades=0&info=0&chartLeftToolbar=0&chartDefaultOnMobile=1&chartTheme=${theme}&theme=${theme}&chartStyle=1&chartType=usd&interval=1`;
  const failed = sig?.reasons.filter((r) => !r.pass) ?? [];

  return (
    <GlassDialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <GlassDialogContent className="w-[min(760px,calc(100%-2rem))]!">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <GlassDialogTitle className="mono truncate">{name}</GlassDialogTitle>
            {sig && <span className="relative shrink-0"><GlassBadge className="bg-neutral-500 text-white">{sig.decision.slice(0, 6)}</GlassBadge></span>}
          </div>
          <GlassButton size="sm" className="mono mt-1 max-w-full" title="Copy address" onClick={() => void navigator.clipboard?.writeText(mint)}>
            {mint.slice(0, 6)}…{mint.slice(-4)} · copy
          </GlassButton>
        </div>

        <div className="scroll-y max-h-[62dvh] min-h-0 space-y-3 pr-1">
          <div className="card overflow-hidden">
            <iframe title={`${name} price chart`} src={chart} className="block h-[min(420px,55dvh)] w-full border-0" loading="lazy"
              referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups" />
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              ['DexScreener', `https://dexscreener.com/solana/${mint}`],
              ['Pump.fun', `https://pump.fun/coin/${mint}`],
              ['GMGN', `https://gmgn.ai/sol/token/${mint}`],
            ].map(([label, href]) => (
              <GlassButton key={label} size="sm" asChild><a href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a></GlassButton>
            ))}
          </div>

          {sig ? (
            <div className="card p-4 text-[13px]">
              <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-label-2">
                <span>Score <b className="text-label">{Math.round(sig.score)}</b></span>
                <span>{sig.channels.length} channel{sig.channels.length === 1 ? '' : 's'}</span>
                <span>First seen {ago(sig.firstSeen, s.serverTime)}</span>
              </div>
              {failed.length ? (
                <ul className="space-y-1">
                  {failed.map((r) => (
                    <li key={r.name}><span className="font-medium text-neg">{r.name}</span> <span className="text-label-2">{r.detail}</span></li>
                  ))}
                </ul>
              ) : <p className="text-label-2">All checks passed.</p>}
            </div>
          ) : info && <p className="text-[13px] text-label-2">The bot has no signal record for this token yet.</p>}

          <HolderReportCard mint={mint} now={s.serverTime} />
        </div>
        <GlassDialogFooter><GlassDialogClose>Close</GlassDialogClose></GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  );
}
