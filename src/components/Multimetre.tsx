import type { InstrumentPart } from '../engine/bench';
import { INSTRUMENTS, type MeasureMode } from '../engine/instruments';
import { useBenchStore } from '../store/benchStore';
import { useEffect } from 'react';
import { leadAlert } from '../engine/equipment';
import { useCompetenceStore } from '../store/competenceStore';
import { beep } from './beep';
import { WHY_FOR_MODE } from '../content/why';
import { WhyButton } from './Why';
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
  const cables = useBenchStore((s) => s.cables);
  const sound = useCompetenceStore((s) => s.sound);
  const setSound = useCompetenceStore((s) => s.setSound);
  const lead = leadAlert(part, cables);
  // Bip à l'apparition de l'alerte (comme le « lead alert » d'un Fluke).
  useEffect(() => {
    if (lead && sound) beep();
  }, [lead, sound]);

  return (
    <div className={`device${selected ? ' selected' : ''}`} onClick={() => actions.select({ kind: 'part', id: part.id })} style={{ width: 250 }}>
      <div className="device-title">
        {def.name}
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 11 }}>
          {def.terminals.map((x) => x.label).join(' · ')}
        </span>
        <button
          className="small sound-toggle"
          onClick={(e) => {
            e.stopPropagation();
            setSound(!sound);
          }}
          aria-pressed={sound}
          title={sound ? 'Couper les bips des appareils' : 'Activer les bips des appareils'}
          aria-label={sound ? 'Couper les bips' : 'Activer les bips'}
        >
          {sound ? '🔊' : '🔇'}
        </button>
      </div>
      <div className={`lcd${lead ? ' lead-alert' : ''}`} aria-live="polite">
        {lead && <span className="lead-tag">LEAD</span>}
        <span className="ann">
          {mode !== 'off' && !(tripped && mode === 'A') ? `${range === 'auto' ? 'AUTO ' : ''}${MODE_LABEL[mode]} ${reading?.rangeLabel ?? ''}` : ''}
        </span>
        {tripped && mode === 'A' ? 'FUSE' : t.main || ' '}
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
      {lead && (
        <div className="lead-msg" role="alert">
          ⚠ {lead}
        </div>
      )}
      {tripped && (
        <>
          <span className="lead-msg">Fusible grillé : le mode A= est inutilisable (V= et Ω fonctionnent encore).</span>
          <button className="primary" onClick={() => actions.resetProtection(part.id)}>
            Remplacer le fusible
          </button>
        </>
      )}
      {!(tripped && mode === 'A') && (
        <span className="muted mode-hint" style={{ fontSize: 11 }}>
          {mode === 'A' ? 'Ampèremètre : en série, bornes A et COM.' : mode === 'V' ? 'Voltmètre : en parallèle, bornes VΩ et COM.' : mode === 'ohm' ? 'Ohmmètre : composant hors tension, bornes VΩ et COM.' : 'Choisis un mode.'}
          {mode !== 'off' && <WhyButton id={WHY_FOR_MODE[mode]} compact />}
        </span>
      )}
    </div>
  );
}
