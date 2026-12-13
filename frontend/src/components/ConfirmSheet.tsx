import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import {
  createAlertDialogController, GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';

export interface ConfirmOpts { title: string; body?: ReactNode; confirm: string; danger?: boolean }
type Ask = (o: ConfirmOpts) => Promise<boolean>;

const Ctx = createContext<Ask>(async () => false);

/** One alert dialog for the whole app. Cancel is first and the way out; Escape also cancels. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOpts | null>(null);
  const [controller] = useState(() => createAlertDialogController());
  const ask = useCallback<Ask>(
    async (o) => {
      setOpts(o);
      const { returnValue } = await controller.open();
      return returnValue === 'confirm';
    },
    [controller],
  );
  return (
    <Ctx.Provider value={ask}>
      {children}
      <GlassDialog alert controller={controller}>
        <GlassDialogContent>
          <GlassDialogTitle>{opts?.title}</GlassDialogTitle>
          {opts?.body && <GlassDialogDescription>{opts.body}</GlassDialogDescription>}
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant={opts?.danger ? 'destructive' : 'solid'} value="confirm">{opts?.confirm}</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </Ctx.Provider>
  );
}

export const useConfirm = () => useContext(Ctx);
