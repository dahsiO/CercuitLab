import { isInstrumentPart } from '../engine/bench';
import { useBenchStore } from '../store/benchStore';
import { AlimentationGrise, AlimentationTopward } from './AlimentationTopward';
import { AppareilAnalogique } from './AppareilAnalogique';
import { Inspector } from './Inspector';
import { Multimetre } from './Multimetre';

/** Panneau des sources et appareils de mesure présents sur la paillasse. */
export function Dock() {
  const parts = useBenchStore((s) => s.parts);
  const selection = useBenchStore((s) => s.selection);
  const sel = (id: string) => selection?.kind === 'part' && selection.id === id;
  const devices = parts.filter((p) => p.type === 'topward' || p.type === 'grey-supply' || isInstrumentPart(p));

  return (
    <section className="dock" aria-label="Sources et appareils de mesure">
      <Inspector />
      {devices.length === 0 && !selection && <div className="dock-empty">Les commandes des sources et des appareils de mesure apparaîtront ici.</div>}
      {devices.map((p) => {
        if (p.type === 'topward') return <AlimentationTopward key={p.id} part={p} selected={sel(p.id)} />;
        if (p.type === 'grey-supply') return <AlimentationGrise key={p.id} part={p} selected={sel(p.id)} />;
        if (!isInstrumentPart(p)) return null;
        if (p.type === 'fluke' || p.type === 'wavetek') return <Multimetre key={p.id} part={p} selected={sel(p.id)} />;
        return <AppareilAnalogique key={p.id} part={p} selected={sel(p.id)} />;
      })}
    </section>
  );
}
