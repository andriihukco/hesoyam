import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';

export interface SliderSpec { label: string; min: number; max: number; step: number; unit: string; zeroOff?: boolean }

/** One settings row: a Liquid Glass RangeSlider whose label carries the unit and, where it applies, "0 = off". */
export function SliderRow({ spec, value, onChange, error }: { spec: SliderSpec; value: number; onChange: (v: number) => void; error?: string }) {
  const label = `${spec.label}${spec.unit ? ` (${spec.unit})` : ''}${spec.zeroOff ? ' · 0 = off' : ''}`;
  return (
    <div className="row-sep px-4 pb-2 pt-3">
      <RangeSlider label={label} min={spec.min} max={spec.max} step={spec.step} value={value} onChange={onChange} size="sm" />
      {error && <span role="alert" className="block pt-1 text-[12px] text-neg">{error}</span>}
    </div>
  );
}
