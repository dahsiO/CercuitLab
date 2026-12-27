import { worthZoom } from './bench3d/placement';
import { isInstrumentPart, type BenchPart } from '../engine/bench';
import { PART_SPECS, type TerminalDef } from '../engine/catalog';
import { INSTRUMENTS, type MeasureMode } from '../engine/instruments';
import { useBenchStore } from '../store/benchStore';
import { useUiStore } from '../store/uiStore';

const DOT = { red: '#e0332a', black: '#17191c', yellow: '#e8b91c', green: '#2f9e4f', grey: '#a9adb2' } as const;
const MODE_LABEL: Record<MeasureMode, string> = { off: 'OFF', V: 'V⎓', A: 'A⎓', ohm: 'Ω' };

const terminalName = (t: TerminalDef) => t.label || t.id;
const volts = (v: number) => Math.round(Math.max(0, Math.min(30, v)) * 100) / 100;

/**
 * Panneau de la vue 3D : tout ce qu'on peut faire avec la pièce choisie, en gros boutons.
 * On peut câbler et régler sans viser une borne ou un bouton dans la scène.
 */
export function BenchPanel3D({ onZoom }: { onZoom: (id: string) => void }) {
  const parts = useBenchStore((s) => s.parts);
  const selection = useBenchStore((s) => s.selection);
  const pending = useBenchStore((s) => s.pending);
  const st = useBenchStore.getState();
  const part = selection?.kind === 'part' ? parts.find((p) => p.id === selection.id) : undefined;
  const start = pending ? parts.find((p) => p.id === pending.partId) : undefined;
  const startTerminal = start && PART_SPECS[start.type].terminals.find((t) => t.id === pending?.terminal);
  const goTo = (id: string) => {
    st.select({ kind: 'part', id });
    onZoom(id);
  };
  if (!part && !start && selection?.kind !== 'cable') return null;

  return (
    <div className="bench-panel" role="group" aria-label="Pièce choisie">
      {start && startTerminal && (
        <section>
          <div className="bench-panel-title">
            <strong>
              Câble depuis {PART_SPECS[start.type].name}, borne {terminalName(startTerminal)}
            </strong>
            <button className="small" onClick={() => st.cancelPending()}>
              Annuler
            </button>
          </div>
          <div className="muted">Choisis où il arrive :</div>
          <div className="bench-panel-row">
            {parts.map((p) => (
              <button key={p.id} className={`small${p.id === part?.id ? ' active' : ''}`} onClick={() => goTo(p.id)}>
                {PART_SPECS[p.type].name}
              </button>
            ))}
          </div>
        </section>
      )}
      {part && <PartSection part={part} wiring={pending !== null} onZoom={onZoom} />}
    </div>
  );
}

/** Passer d'un appareil à l'autre, ou revenir à la table, sans chercher dans la scène. */
export function BenchGoTo({ onZoom, onTable }: { onZoom: (id: string) => void; onTable: () => void }) {
  const parts = useBenchStore((s) => s.parts);
  const selection = useBenchStore((s) => s.selection);
  const st = useBenchStore.getState();
  return (
    <div className="bench-goto" role="group" aria-label="Aller à un appareil">
      <button
        className="small"
        onClick={() => {
          st.select(null);
          onTable();
        }}
      >
        ⌂ Toute la table
      </button>
      {parts.map((p) => (
        <button
          key={p.id}
          className={`small${selection?.id === p.id ? ' active' : ''}`}
          onClick={() => {
            st.select({ kind: 'part', id: p.id });
            onZoom(p.id);
          }}
        >
          {PART_SPECS[p.type].name}
        </button>
      ))}
    </div>
  );
}

function PartSection({ part, wiring, onZoom }: { part: BenchPart; wiring: boolean; onZoom: (id: string) => void }) {
  const pending = useBenchStore((s) => s.pending);
  const cables = useBenchStore((s) => s.cables);
  const st = useBenchStore.getState();
  const hover = (t: string | null) => useUiStore.getState().setHover(t ? { terminal: `${part.id}.${t}`, node: null } : null);
  // Même disposition que sur l'appareil : de l'arrière vers l'avant, puis de gauche à droite.
  const terminals = [...PART_SPECS[part.type].terminals].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = new Set(terminals.map((t) => t.y));
  const columns = rows.size === 2 && terminals.length === 8 ? 4 : undefined;

  return (
    <section>
      <div className="bench-panel-title">
        <strong>{PART_SPECS[part.type].name}</strong>
        <button className="small" aria-label="Fermer" onClick={() => st.select(null)}>
          ×
        </button>
      </div>
      {!wiring && (
        <div className="bench-panel-row">
          {worthZoom(part.type) && (
            <button onClick={() => onZoom(part.id)} title="Se remettre en face">
              Zoom
            </button>
          )}
          <button onClick={() => st.rotatePart(part.id)} title="Touche R">
            Tourner
          </button>
          <button className="danger" onClick={() => st.removePart(part.id)} title="Touche Suppr">
            Ranger
          </button>
        </div>
      )}

      <div className="muted">{wiring ? 'Brancher le câble sur la borne :' : 'Tirer un câble depuis la borne :'}</div>
      <div className="bench-panel-terminals" style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}>
        {terminals.map((t) => {
          const n = cables.filter((c) => !c.contact && [c.from, c.to].some((r) => r.partId === part.id && r.terminal === t.id)).length;
          const on = pending?.partId === part.id && pending.terminal === t.id;
          return (
            <button
              key={t.id}
              className={on ? 'active' : ''}
              onClick={() => {
                st.clickTerminal({ partId: part.id, terminal: t.id });
                hover(null);
              }}
              onPointerEnter={() => hover(t.id)}
              onPointerLeave={() => hover(null)}
              title={n > 0 ? `${n} câble${n > 1 ? 's' : ''} sur cette borne` : 'Borne libre'}
            >
              <span className="dot" style={{ background: DOT[t.color] }} />
              {terminalName(t)}
              {n > 0 && <span className="count">{n}</span>}
            </button>
          );
        })}
      </div>
      {!wiring && <Settings part={part} />}
    </section>
  );
}

function Settings({ part }: { part: BenchPart }) {
  const st = useBenchStore.getState();
  if (isInstrumentPart(part)) {
    const def = INSTRUMENTS[part.type];
    const { mode, range } = part.state;
    const modes = (['off', 'V', 'A', 'ohm'] as const).filter((m) => m === 'off' || def.ranges[m]);
    // Voltmètre et ampèremètre de table : le calibre se choisit par la borne, il n'y a pas de commutateur.
    if (part.type === 'analog-voltmeter' || part.type === 'pekly') return <div className="muted">Le calibre dépend de la borne rouge utilisée.</div>;
    const ranges = def.ranges[mode] ?? [];
    return (
      <>
        <div className="muted">Mode :</div>
        <div className="bench-panel-row">
          {modes.map((m) => (
            <button key={m} className={m === mode ? 'active' : ''} aria-pressed={m === mode} onClick={() => st.setMode(part.id, m)}>
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
        {ranges.length > 0 && (
          <>
            <div className="muted">Calibre :</div>
            <div className="bench-panel-row">
              {def.autoRange && (
                <button className={`small${range === 'auto' ? ' active' : ''}`} onClick={() => st.setRange(part.id, 'auto')}>
                  Auto
                </button>
              )}
              {ranges.map((r, i) => (
                <button key={r.label} className={`small${range === i ? ' active' : ''}`} onClick={() => st.setRange(part.id, i)}>
                  {r.label}
                </button>
              ))}
            </div>
          </>
        )}
      </>
    );
  }
  if (part.type === 'topward' || part.type === 'grey-supply') {
    return (
      <>
        <div className="muted">
          Tension{part.type === 'topward' ? ` réglée : ${part.voltage.toFixed(2).replace('.', ',')} V` : ' (à mesurer au multimètre)'}
        </div>
        <div className="bench-panel-steps">
          {[-1, -0.1, 0.1, 1].map((d) => (
            <button key={d} onClick={() => st.updatePart(part.id, { voltage: volts(part.voltage + d) })}>
              {d > 0 ? '+' : '−'}
              {String(Math.abs(d)).replace('.', ',')} V
            </button>
          ))}
        </div>
        {part.type === 'topward' && (
          <>
            <div className="muted">Limite de courant : {part.currentLimit.toFixed(2).replace('.', ',')} A</div>
            <div className="bench-panel-steps">
              {[-0.1, -0.01, 0.01, 0.1].map((d) => (
                <button key={d} onClick={() => st.updatePart(part.id, { currentLimit: Math.round(Math.max(0.01, Math.min(3, part.currentLimit + d)) * 100) / 100 })}>
                  {d > 0 ? '+' : '−'}
                  {String(Math.abs(d)).replace('.', ',')} A
                </button>
              ))}
            </div>
          </>
        )}
        <div className="bench-panel-row">
          <button className={part.outputOn ? 'active' : ''} onClick={() => st.setOutput(part.id, !part.outputOn)}>
            {part.outputOn ? 'Éteindre' : 'Allumer'}
          </button>
        </div>
      </>
    );
  }
  if (part.type === 'switch') {
    return (
      <div className="bench-panel-row">
        <button onClick={() => st.updatePart(part.id, { closed: !part.closed })}>{part.closed ? 'Ouvrir K' : 'Fermer K'}</button>
      </div>
    );
  }
  if ('position' in part) {
    const move = (d: number) => st.updatePart(part.id, { position: Math.max(0, Math.min(1, part.position + d)) });
    return (
      <>
        <div className="muted">Curseur :</div>
        <div className="bench-panel-row">
          <button onClick={() => move(-0.1)}>◀◀</button>
          <button onClick={() => move(-0.01)}>◀</button>
          <button onClick={() => move(0.01)}>▶</button>
          <button onClick={() => move(0.1)}>▶▶</button>
        </div>
      </>
    );
  }
  return null;
}
