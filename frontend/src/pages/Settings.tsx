import { useEffect, useState } from 'react';
import { call, setToken } from '../lib/api';
import type { HardLimits, Snapshot, Strategy } from '../lib/types';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { Group } from '../components/ui';
import { SliderRow, type SliderSpec } from '../components/SliderRow';
import { TelegramFolders } from '../components/TelegramFolders';
import { useConfirm } from '../components/ConfirmSheet';

type SecKey = 'mode' | 'telegram' | 'rpc' | 'costs' | 'security' | 'limits' | 'danger';
type InfraKey = 'priorityFeeSol' | 'jitoTipSol' | 'pumpFeeBps' | 'simulatedLatencyMs';
type Infra = Pick<Strategy, InfraKey | 'rpc'>;

const costs: (SliderSpec & { key: InfraKey })[] = [
  { key: 'priorityFeeSol', label: 'Priority fee', min: 0, max: 0.01, step: 0.0001, unit: 'SOL' },
  { key: 'jitoTipSol', label: 'Jito tip', min: 0, max: 0.01, step: 0.0001, unit: 'SOL' },
  { key: 'pumpFeeBps', label: 'Pump.fun fee', min: 0, max: 300, step: 5, unit: 'bps' },
  { key: 'simulatedLatencyMs', label: 'Paper latency', min: 0, max: 3000, step: 50, unit: 'ms' },
];

const pick = (s: Strategy): Infra => ({
  rpc: s.rpc, priorityFeeSol: s.priorityFeeSol, jitoTipSol: s.jitoTipSol, pumpFeeBps: s.pumpFeeBps, simulatedLatencyMs: s.simulatedLatencyMs,
});

const limitRows: { key: keyof HardLimits; label: string; unit: string }[] = [
  { key: 'maxBuySol', label: 'Max live buy', unit: 'SOL' },
  { key: 'maxDailyLossSol', label: 'Max live loss per day', unit: 'SOL' },
  { key: 'maxOpen', label: 'Max open live positions', unit: '' },
  { key: 'canaryBuySol', label: 'Canary buy size', unit: 'SOL' },
  { key: 'rollbackLossSol', label: 'Rollback after loss of', unit: 'SOL' },
];

/** Infrastructure, costs, read-only hard limits and destructive actions. Strategy values live on the Strategies page. */
export function Settings({ s, onError }: { s: Snapshot; onError: (e: string) => void }) {
  const ask = useConfirm();
  const [draft, setDraft] = useState<Infra>(pick(s.strategy));
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setDraft(pick(s.strategy));
  }, [s.strategy, dirty]);
  const set = <K extends keyof Infra>(k: K, v: Infra[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setDirty(true);
  };
  const save = () => call('PUT', '/api/strategy', draft).then(() => setDirty(false), (e) => onError((e as Error).message));
  const reset = async () => {
    if (!(await ask({ title: 'Reset the paper wallet?', body: 'Sets the paper wallet back to 10 SOL and deletes all paper trade history. This cannot be undone.', confirm: 'Reset', danger: true }))) return;
    await call('POST', '/api/paper/reset').catch((e) => onError((e as Error).message));
  };
  const hl = s.hardLimits;
  const [shown, setShown] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const rotate = async () => {
    if (!(await ask({
      title: 'Rotate the dashboard token?',
      body: 'A new token is created and the current one stops working right away. Dashboards open now switch automatically; other devices need the new token.',
      confirm: 'Rotate', danger: true,
    }))) return;
    try {
      const r = await call<{ token: string }>('POST', '/api/token/rotate');
      setToken(r.token);
      setCopied(false);
      setShown(r.token);
    } catch (e) {
      onError((e as Error).message);
    }
  };
  const copy = () => void navigator.clipboard?.writeText(shown ?? '').then(() => setCopied(true));
  const ts = s.tokenStatus;
  const [sec, setSec] = useState<SecKey | null>(null);
  // A freshly rotated token is shown only until the user leaves the Security page.
  useEffect(() => { if (sec !== 'security') setShown(null); }, [sec]);
  const sections: { key: SecKey; label: string; summary: string }[] = [
    { key: 'mode', label: 'Trading mode', summary: s.mode === 'paper' ? 'Paper' : 'Live' },
    { key: 'telegram', label: 'Telegram folders', summary: `${s.telegram.folders.length} folder${s.telegram.folders.length === 1 ? '' : 's'} · ${s.telegram.state}` },
    { key: 'rpc', label: 'RPC', summary: draft.rpc },
    { key: 'costs', label: 'Costs', summary: `${draft.pumpFeeBps} bps · ${draft.simulatedLatencyMs} ms` },
    { key: 'security', label: 'Security', summary: ts.source === 'rotated' ? 'token rotated' : ts.source === 'env' ? 'token from .env' : 'no token' },
    { key: 'limits', label: 'Hard limits', summary: hl.agentLiveEnabled ? 'agents may trade live' : 'agents paper only' },
    { key: 'danger', label: 'Danger zone', summary: 'reset paper wallet' },
  ];

  return (
    <div className="flex flex-col gap-5">
      {sec ? (
        <div className="px-4">
          <GlassButton size="sm" className="mb-2" icon={<HugeiconsIcon icon={ArrowLeft01Icon} />} iconPosition="start" onClick={() => setSec(null)}>Settings</GlassButton>
          <h2 className="text-[22px] font-bold tracking-tight">{sections.find((x) => x.key === sec)!.label}</h2>
        </div>
      ) : (
        <>
          <h2 className="px-4 text-[22px] font-bold tracking-tight">Settings</h2>
          <Group>
            {sections.map((x) => (
              <button key={x.key} type="button" onClick={() => setSec(x.key)}
                className={`row-sep flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] active:bg-fill ${x.key === 'danger' ? 'text-neg' : ''}`}>
                <span className="flex-1">{x.label}</span>
                <span className="max-w-[55%] truncate text-[13px] text-label-2">{x.summary}</span>
                <span className="text-label-3" aria-hidden>›</span>
              </button>
            ))}
          </Group>
        </>
      )}

      {sec === 'mode' && (<>
      <Group title="Mode" footer="Paper mode uses a virtual wallet. Fills use live curve state and Jupiter quotes; failed transactions and MEV are not modelled.">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-[15px]">
          Trading
          <GlassTabs aria-label="Trading mode" size="sm" value={s.mode}
            onValueChange={(m) => m === 'paper' && void call('POST', '/api/mode', { mode: m }).catch((e) => onError((e as Error).message))}
            options={s.liveAvailable ? [{ value: 'paper', label: 'Paper' }, { value: 'live', label: 'Live' }] : [{ value: 'paper', label: 'Paper' }]} />
        </div>
        {!s.liveAvailable && <div className="row-sep px-4 py-2 text-[13px] text-label-2">Live engine not built yet.</div>}
      </Group>
      </>)}

      {sec === 'telegram' && <TelegramFolders s={s} onError={onError} />}

      {sec === 'rpc' && (<>
      <Group title="RPC" footer="Public RPC is rate-limited; holder checks fall back to RugCheck.">
        <div className="px-4 py-3">
          <GlassSelect label="Endpoint" className="w-full" value={draft.rpc} onValueChange={(v) => v && set('rpc', v)}
            options={s.rpc.options.map((o) => ({ value: o.name, label: o.name }))} />
        </div>
      </Group>
      </>)}

      {sec === 'costs' && (<>
      <Group title="Costs" footer="Used by paper fills so results match what live trading would pay. Paper latency is the wait between quote and fill.">
        {costs.map((c) => <SliderRow key={c.key} spec={c} value={draft[c.key]} onChange={(v) => set(c.key, v)} />)}
      </Group>
      </>)}

      {sec === 'limits' && (<>
      <Group title="Hard limits" footer="Set in .env. Agents and this page cannot change them.">
        <div className="row-sep flex items-center justify-between px-4 py-2.5 text-[15px]">
          Agents may trade live
          <span className="text-label-2">{hl.agentLiveEnabled ? 'Yes' : 'No'}</span>
        </div>
        {limitRows.map((r) => {
          const v = hl[r.key] as number | null;
          return (
            <div key={r.key} className="row-sep flex items-center justify-between px-4 py-2.5 text-[15px]">
              {r.label}
              <span className="text-label-2">{v === null ? 'not set' : `${v}${r.unit && ` ${r.unit}`}`}</span>
            </div>
          );
        })}
      </Group>
      </>)}

      {sec === 'security' && (<>
      <Group title="Security" footer="New token = 32 random bytes as hex (like openssl rand -hex 32). Only its hash is stored. Locked out? Set DASHBOARD_TOKEN_RESET=1, restart, log in with DASHBOARD_TOKEN, then remove the flag.">
        <div className="row-sep flex items-center justify-between px-4 py-2.5 text-[15px]">
          Dashboard token
          <span className="text-label-2">
            {ts.source === 'rotated' && ts.rotatedAt ? `rotated ${new Date(ts.rotatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
              : ts.source === 'env' ? 'from .env' : 'none (open access)'}
          </span>
        </div>
        {shown && (
          <div className="row-sep space-y-2 px-4 py-3">
            <p className="text-[13px] text-label-2">New token. Shown once: save it in your password manager for other devices. This browser already uses it.</p>
            <div className="flex items-center gap-2">
              <code className="mono min-w-0 flex-1 break-all rounded-lg bg-fill px-2 py-1.5 text-[12px]">{shown}</code>
              <GlassButton size="sm" className="shrink-0" onClick={copy}>{copied ? 'Copied' : 'Copy'}</GlassButton>
            </div>
            <GlassButton size="sm" onClick={() => setShown(null)}>Hide</GlassButton>
          </div>
        )}
        <div className="row-sep px-4 py-3"><GlassButton material="tinted" className="bg-rose-600 text-white" onClick={() => void rotate()}>Rotate token now</GlassButton></div>
      </Group>
      </>)}

      {sec === 'danger' && (<>
      <Group title="Danger zone">
        <div className="px-4 py-3"><GlassButton material="tinted" className="bg-rose-600 text-white" onClick={() => void reset()}>Reset paper wallet</GlassButton></div>
      </Group>
      </>)}

      {dirty && (
        <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 lg:bottom-2">
          <div className="card flex items-center gap-2 px-4 py-2 shadow-lg ring-1 ring-sep">
            <span className="mr-auto text-[13px] text-label-2">Unsaved changes</span>
            <GlassButton onClick={() => setDirty(false)}>Cancel</GlassButton>
            <GlassButton material="tinted" className="bg-blue-600 text-white" onClick={() => void save()}>Save</GlassButton>
          </div>
        </div>
      )}
    </div>
  );
}
