import { useEffect } from 'react';
import type { InstrumentPart } from '../engine/bench';
import { INSTRUMENTS, type MeasureMode } from '../engine/instruments';
import { useBenchStore } from '../store/benchStore';
import { useUiStore } from '../store/uiStore';
import { CadranAnalogique } from './CadranAnalogique';
import { dialFor } from './instrumentDisplay';

const MODE_LABEL: Record<MeasureMode, string> = { off: 'OFF', V: 'V⎓', A: 'A⎓', ohm: 'Ω' };

function statusText(status: string | undefined, isAvo: boolean): string | null {
  if (status === 'OL') return 'Aiguille en butée à droite : calibre trop petit !';
  if (status === 'reverse') return 'Aiguille en butée à gauche : inverse les câbles.';
  if (status === 'tripped') return isAvo ? 'Disjoncteur déclenché (cut-out).' : null;
  return null;
}

/** Avometer et voltmètre analogique. */
export function AppareilAnalogique({ part, selected }: { part: InstrumentPart; selected: boolean }) {
  const reading = useBenchStore((s) => s.sim.readings.get(part.id));
  const actions = useBenchStore.getState();
  const openZoom = useUiStore((s) => s.openZoom);
  const def = INSTRUMENTS[part.type];
  const isAvo = part.type === 'avometer';
  const isPekly = part.type === 'pekly';
  const { mode, range, tripped } = part.state;
  const blown = part.state.blown ?? [];
  const dial = reading ? dialFor(part.type, reading) : null;
  const msg = statusText(reading?.status, isAvo);

  return (
    <div className={`device${selected ? ' selected' : ''}`} onClick={() => actions.select({ kind: 'part', id: part.id })} style={{ width: 290 }}>
      <div className="device-title">
        {def.name}
        <span className="spacer" />
        <button
          className="small"
          onClick={(e) => {
            e.stopPropagation();
            openZoom(part.id);
          }}
        >
          Zoom
        </button>
      </div>
      <CadranAnalogique
        deflection={tripped || mode === 'off' ? 0 : (reading?.deflection ?? 0)}
        scales={dial?.scales ?? []}
        activeScale={dial?.active ?? 0}
        width={270}
        caption={dial?.caption}
      />
      {isAvo && (
        <>
          <div className="seg-row">
            {def.modes.map((m) => (
              <button key={m} className={`small${mode === m ? ' active' : ''}`} onClick={() => actions.setMode(part.id, m)}>
                {MODE_LABEL[m]}
              </button>
            ))}
            {mode !== 'off' && (
              <select
                value={String(range)}
                onChange={(e) => actions.setRange(part.id, Number(e.target.value))}
                aria-label="Calibre"
                style={{ marginLeft: 'auto' }}
              >
                {(def.ranges[mode] ?? []).map((r, i) => (
                  <option key={r.label} value={i}>
                    {r.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </>
      )}
      {!isAvo && !isPekly && <span className="muted" style={{ fontSize: 11 }}>Calibre = borne rouge utilisée (3 V, 15 V ou 30 V).</span>}
      {isPekly && (
        <span className="muted" style={{ fontSize: 11 }}>
          Calibre = borne rouge utilisée (10 mA, 30 mA, 100 mA, 300 mA ou 1 A). Échelle noire 0–10, rouge 0–30.
        </span>
      )}
      {isPekly && blown.length > 0 && (
        <button className="primary" onClick={() => actions.resetProtection(part.id)}>
          Remplacer les fusibles ({blown.length})
        </button>
      )}
      {msg && <span style={{ color: 'var(--warn)', fontSize: 12 }}>{msg}</span>}
      {tripped && (
        <button className="primary" onClick={() => actions.resetProtection(part.id)}>
          Réarmer le disjoncteur
        </button>
      )}
    </div>
  );
}

/** Fenêtre de zoom sur le cadran (lecture précise de l'aiguille). */
export function ZoomCadran() {
  const id = useUiStore((s) => s.zoomInstrument);
  const close = useUiStore((s) => s.openZoom);
  const part = useBenchStore((s) => s.parts.find((p) => p.id === id));
  const reading = useBenchStore((s) => (id ? s.sim.readings.get(id) : undefined));

  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, close]);

  if (!id || !part || !reading || (part.type !== 'avometer' && part.type !== 'analog-voltmeter' && part.type !== 'pekly')) return null;
  const dial = dialFor(part.type, reading);
  const off = part.state.tripped || part.state.mode === 'off';
  return (
    <div className="modal-backdrop" onClick={() => close(null)}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Zoom sur le cadran" onClick={(e) => e.stopPropagation()} style={{ width: 'min(640px, 94vw)' }}>
        <h2>Lecture du cadran — {INSTRUMENTS[part.type].name}</h2>
        <p className="muted">
          {dial.caption}. Repère les deux graduations qui encadrent l’aiguille (Xmin, Xmax) : X̄ = (Xmax + Xmin)/2 et ΔX = (Xmax − Xmin)/2.
        </p>
        <CadranAnalogique deflection={off ? 0 : (reading.deflection ?? 0)} scales={dial.scales} activeScale={dial.active} width={590} zoom />
        <div style={{ marginTop: 10 }}>
          <CadranAnalogique deflection={off ? 0 : (reading.deflection ?? 0)} scales={dial.scales} activeScale={dial.active} width={300} caption={dial.caption} />
        </div>
        <div style={{ textAlign: 'right' }}>
          <button className="primary" onClick={() => close(null)}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
