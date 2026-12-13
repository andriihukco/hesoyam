import { useState } from 'react';
import { call } from '../lib/api';
import type { Snapshot } from '../lib/types';
import { HugeiconsIcon } from '@hugeicons/react';
import { Delete02Icon } from '@hugeicons/core-free-icons';
import { GlassButton } from '@/components/liquid-glass';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { Group } from './ui';
import { useConfirm } from './ConfirmSheet';

/** Add or remove shared Telegram folder links (t.me/addlist/…) the bot watches. Changes apply without a restart. */
export function TelegramFolders({ s, onError }: { s: Snapshot; onError: (e: string) => void }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const folders = s.telegram.folders ?? [];
  const live = s.telegram.state === 'listening';

  const add = async () => {
    if (!link.trim()) return;
    setBusy(true);
    try {
      await call('POST', '/api/telegram/folders', { link: link.trim() });
      setLink('');
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const ask = useConfirm();
  const remove = async (l: string, name: string) => {
    if (!(await ask({ title: `Stop watching "${name}"?`, body: 'You stay in its channels on Telegram.', confirm: 'Stop watching', danger: true }))) return;
    await call('DELETE', '/api/telegram/folders', { link: l }).catch((e) => onError((e as Error).message));
  };

  return (
    <Group title="Telegram folders"
      footer={live
        ? 'In Telegram: Settings → Folders → a folder → Share folder → copy the link. New folders apply at once; removing one stops watching it but does not leave its channels.'
        : `Telegram is ${s.telegram.state}. Links are saved and load when it connects.`}>
      {folders.map((f) => {
        const name = f.title ?? f.link.replace(/^https?:\/\//, '');
        return (
          <div key={f.link} className="row-sep flex items-center gap-3 px-4 py-2 text-[15px]">
            <div className="min-w-0 flex-1">
              <div className="truncate">{name}</div>
              <div className={`truncate text-[12px] ${f.error ? 'text-neg' : 'text-label-2'}`}>
                {f.error ?? (f.title ? `${f.channels} chat${f.channels === 1 ? '' : 's'}` : 'Not loaded yet')}
              </div>
            </div>
            <GlassButton size="sm" className="w-8 shrink-0 !px-0" icon={<HugeiconsIcon icon={Delete02Icon} />}
              aria-label={`Remove folder ${name}`} onClick={() => remove(f.link, name)} />
          </div>
        );
      })}
      <form className="row-sep flex items-center gap-2 px-4 py-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <GlassInput value={link} onValueChange={(v) => setLink(v)} placeholder="https://t.me/addlist/…" aria-label="Folder link"
          inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" className="min-w-0 flex-1" />
        <GlassButton type="submit" material="tinted" className="shrink-0 bg-blue-600 text-white" disabled={busy || !link.trim()}>{busy ? 'Adding…' : 'Add'}</GlassButton>
      </form>
    </Group>
  );
}
