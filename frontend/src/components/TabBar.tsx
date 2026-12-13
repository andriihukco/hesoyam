import { HugeiconsIcon } from '@hugeicons/react';
import {
  ChartLineData01Icon, Compass01Icon, Home01Icon, ListViewIcon, Settings01Icon, SlidersHorizontalIcon, TestTube01Icon,
} from '@hugeicons/core-free-icons';
import { GlassTabs } from '@/components/liquid-glass';

export type Tab = 'home' | 'discover' | 'portfolio' | 'logs' | 'strategies' | 'forward' | 'settings';
export const TABS: Tab[] = ['home', 'discover', 'portfolio', 'logs', 'strategies', 'forward', 'settings'];

export const tabLabels: Record<Tab, string> = {
  home: 'Positions', discover: 'Discover', portfolio: 'Portfolio', logs: 'Logs', strategies: 'Strategies', forward: 'Forward test', settings: 'Settings',
};
const tabIcons = {
  home: Home01Icon, discover: Compass01Icon, portfolio: ChartLineData01Icon, logs: ListViewIcon,
  strategies: SlidersHorizontalIcon, forward: TestTube01Icon, settings: Settings01Icon,
};

const options = (openPositions: number, iconOnly: boolean) =>
  TABS.map((t) => ({
    value: t,
    label: iconOnly ? '' : tabLabels[t],
    'aria-label': t === 'home' && openPositions > 0 ? `${tabLabels[t]}, ${openPositions} open` : tabLabels[t],
    icon: <HugeiconsIcon icon={tabIcons[t]} />,
  }));

/** Phones and small tablets: one glass tab row along the bottom, icons only. */
export function TabBar({ tab, setTab, openPositions }: { tab: Tab; setTab: (t: Tab) => void; openPositions: number }) {
  return (
    <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden">
      <GlassTabs aria-label="Sections" size="sm" value={tab} onValueChange={setTab} options={options(openPositions, true)} />
    </nav>
  );
}
