import type { InstrumentPart } from '../engine/bench';
import { INSTRUMENTS, type MeasureMode } from '../engine/instruments';
import { useBenchStore } from '../store/benchStore';
import { lcdText } from './instrumentDisplay';

const MODE_LABEL: Record<MeasureMode, string> = { off: 'OFF', V: 'V⎓', A: 'A⎓', ohm: 'Ω' };

/** Multimètre digital (Fluke, Wavetek). */
export function Multimetre({ part, selected }: { part: InstrumentPart; selected: boolean }) {
  const reading = useBenchStore((s) => s.sim.readings.get(part.id));
  const actions = useBenchStore.getState();
  const def = INSTRUMENTS[part.type];
  const { mode, range, tripped } = part.state;
  const ranges = def.ranges[mode] ?? [];
  const t = lcdText(reading);

  return (
    <div className={`device${selected ? ' selected' : ''}`} onClick={() => actions.select({ kind: 'part', id: part.id })} style={{ width: 250 }}>
      <div className="device-title">
        {def.name}
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 11 }}>
          {def.terminals.map((x) => x.label).join(' · ')}
        </span>
      </div>
      <div className="lcd" aria-live="polite">
        <span className="ann">
          {mode !== 'off' && !tripped ? `${range === 'auto' ? 'AUTO ' : ''}${MODE_LABEL[mode]} ${reading?.rangeLabel ?? ''}` : ''}
        </span>
        {tripped ? 'FUSE' : t.main || ' '}
        <span className="unit">{t.unit}</span>
      </div>
      <div className="seg-row" role="radiogroup" aria-label="Mode">
        {def.modes.map((m) => (
          <button key={m} className={`small${mode === m ? ' active' : ''}`} onClick={() => actions.setMode(part.id, m)} role="radio" aria-checked={mode === m}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      {mode !== 'off' && (
        <div className="row">
          <label htmlFor={`${part.id}-range`}>Calibre</label>
          <select
            id={`${part.id}-range`}
            value={String(range)}
            onChange={(e) => actions.setRange(part.id, e.target.value === 'auto' ? 'auto' : Number(e.target.value))}
            style={{ flex: 1 }}
          >
            {def.autoRange && <option value="auto">Automatique</option>}
            {ranges.map((r, i) => (
              <option key={r.label} value={i}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {tripped ? (
        <button className="primary" onClick={() => actions.resetProtection(part.id)}>
          Remplacer le fusible
        </button>
      ) : (
        <span className="muted" style={{ fontSize: 11 }}>
          {mode === 'A' ? 'Ampèremètre : en série, bornes A et COM.' : mode === 'V' ? 'Voltmètre : en parallèle, bornes VΩ et COM.' : mode === 'ohm' ? 'Ohmmètre : composant hors tension, bornes VΩ et COM.' : 'Choisis un mode.'}
        </span>
      )}
    </div>
  );
}
