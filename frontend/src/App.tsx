import { useEffect, useState } from 'react';
import { setToken, useSnapshot } from './lib/api';
import { useTheme } from './lib/theme';
import { Header, StatusStrip } from './components/Header';
import { AlphaLog } from './components/AlphaLog';
import { Positions } from './components/Positions';
import { Strategies } from './pages/Strategies';
import { TabBar, TABS, type Tab } from './components/TabBar';
import { SideNav } from './components/SideNav';
import { PositionDetailSheet } from './components/PositionDetail';
import { ConfirmProvider } from './components/ConfirmSheet';
import { Settings } from './pages/Settings';
import { Portfolio } from './pages/Portfolio';
import { Discovery } from './pages/Discovery';
import { Forward } from './pages/Forward';
import { GlassButton } from '@/components/liquid-glass';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';

const TAB_KEY = '1mbot.tab';
const readTab = (): Tab => {
  try {
    const t = localStorage.getItem(TAB_KEY);
    if (t === 'strategy') return 'strategies';
    return TABS.includes(t as Tab) ? (t as Tab) : 'home';
  } catch {
    return 'home';
  }
};

export default function App() {
  return (
    <ConfirmProvider>
      <Shell />
    </ConfirmProvider>
  );
}

function Shell() {
  const { snap, online, needToken } = useSnapshot();
  const [theme, setTheme] = useTheme();
  const [tab, setTab] = useState<Tab>(readTab);
  const [detailId, setDetailId] = useState<number | null>(null);
  const onError = (e: string) => {
    toast.error('Something went wrong', { description: e });
  };
  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* private mode */
    }
    window.scrollTo({ top: 0 });
  }, [tab]);

  if (needToken) {
    return (
      <form
        className="mx-auto mt-32 max-w-sm space-y-3 px-4"
        onSubmit={(e) => {
          e.preventDefault();
          setToken(new FormData(e.currentTarget).get('t') as string);
          location.reload();
        }}
      >
        <h1 className="text-[28px] font-bold">Dashboard token</h1>
        <GlassInput name="t" type="password" autoComplete="current-password" aria-label="Dashboard token" size="lg" className="w-full" />
        <GlassButton type="submit" size="lg" material="tinted" className="w-full bg-blue-600 text-white">Continue</GlassButton>
      </form>
    );
  }
  if (!snap) return <div className="grid min-h-dvh place-items-center text-label-2">Connecting to bot…</div>;

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <Header s={snap} online={online} theme={theme} setTheme={setTheme} onError={onError} />
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 lg:min-h-0">
        <SideNav tab={tab} setTab={setTab} openPositions={snap.positions.length} />
        <main className="min-w-0 flex-1 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-3 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-4">
          {tab === 'home' && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:h-full xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <section aria-label="Positions" className="flex min-h-0 flex-col gap-4">
                <div className="lg:hidden"><StatusStrip s={snap} /></div>
                {snap.arena.enabled && (
                  <div role="status" className="rounded-xl bg-warn-solid/15 px-4 py-2.5 text-[13px] font-medium text-warn">
                    Arena is running: main strategy is not opening new trades.
                  </div>
                )}
                <Positions s={snap} onError={onError} onOpen={setDetailId} />
              </section>
              <section aria-label="Logs" className="hidden min-h-0 flex-col xl:flex">
                <AlphaLog s={snap} onError={onError} />
              </section>
            </div>
          )}
          {tab === 'discover' && (
            <section aria-label="Discover" className="mx-auto max-w-[1400px]">
              <Discovery s={snap} onError={onError} />
            </section>
          )}
          {tab === 'portfolio' && (
            <section aria-label="Portfolio" className="mx-auto max-w-[1100px]">
              <Portfolio s={snap} onError={onError} onOpen={setDetailId} />
            </section>
          )}
          {tab === 'logs' && (
            <section aria-label="Logs" className="flex min-h-[70dvh] flex-col lg:h-full">
              <AlphaLog s={snap} onError={onError} />
            </section>
          )}
          {tab === 'strategies' && (
            <section aria-label="Strategies" className="mx-auto max-w-[760px]">
              <Strategies s={snap} onError={onError} />
            </section>
          )}
          {tab === 'forward' && (
            <section aria-label="Forward test" className="mx-auto max-w-[900px]"><Forward onError={onError} /></section>
          )}
          {tab === 'settings' && (
            <section aria-label="Settings" className="mx-auto max-w-[640px]"><Settings s={snap} onError={onError} /></section>
          )}
        </main>
      </div>
      {detailId !== null && <PositionDetailSheet id={detailId} s={snap} onClose={() => setDetailId(null)} onError={onError} />}
      <TabBar tab={tab} setTab={setTab} openPositions={snap.positions.length} />
      <GlassToaster />
    </div>
  );
}
