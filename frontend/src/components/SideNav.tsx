import { GlassTabs } from '@/components/liquid-glass';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ChartLineData01Icon, Compass01Icon, Home01Icon, ListViewIcon, Settings01Icon, SlidersHorizontalIcon, TestTube01Icon,
} from '@hugeicons/core-free-icons';
import { TABS, tabLabels, type Tab } from './TabBar';

const icons = {
  home: Home01Icon, discover: Compass01Icon, portfolio: ChartLineData01Icon, logs: ListViewIcon,
  strategies: SlidersHorizontalIcon, forward: TestTube01Icon, settings: Settings01Icon,
};

/** Desktop navigation (lg and up): a vertical glass tab column. Phones use the bottom tab row. */
export function SideNav({ tab, setTab, openPositions }: { tab: Tab; setTab: (t: Tab) => void; openPositions: number }) {
  return (
    <nav aria-label="Sections" className="hidden w-[196px] shrink-0 px-3 pt-3 lg:block">
      <GlassTabs
        aria-label="Sections" orientation="vertical" size="md" value={tab} onValueChange={setTab} className="w-full"
        options={TABS.map((t) => ({
          value: t,
          label: t === 'home' && openPositions > 0 ? `${tabLabels[t]} · ${openPositions}` : tabLabels[t],
          icon: <HugeiconsIcon icon={icons[t]} />,
        }))}
      />
    </nav>
  );
}
