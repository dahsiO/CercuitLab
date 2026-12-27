import type { CableColor } from '../engine/bench';
import { isRealistic, useBenchStore } from '../store/benchStore';
import { confirmDialog } from '../store/confirmStore';
import { CABLE_HEX } from './benchColors';

/** Câbles disponibles au labo (fiches bananes empilables). */
const CABLE_CHOICES: CableColor[] = ['red', 'black', 'blue'];
const CABLE_NAMES: Record<CableColor, string> = { red: 'rouge', black: 'noir', blue: 'bleu', yellow: 'jaune', green: 'vert' };

/** Couleur des prochains câbles (vues 2D et 3D). */
export function CableChoice() {
  const cableColor = useBenchStore((s) => s.cableColor);
  const actions = useBenchStore.getState();
  return (
      <span className="pill">
        Câble :
        <button
          className={`small swatch-auto${cableColor === 'auto' ? ' on' : ''}`}
          onClick={() => actions.setCableColor('auto')}
          aria-pressed={cableColor === 'auto'}
          title="Couleur automatique : noir depuis COM ou −, rouge depuis + / VΩ / A, bleu sinon"
        >
          Auto
        </button>
        {CABLE_CHOICES.map((c) => (
          <button
            key={c}
            className={`swatch${cableColor === c ? ' on' : ''}`}
            style={{ background: CABLE_HEX[c] }}
            onClick={() => actions.setCableColor(c)}
            aria-label={`Câble ${CABLE_NAMES[c]}`}
            title={`Forcer les câbles en ${CABLE_NAMES[c]} (fiches bananes empilables : plusieurs câbles par borne)`}
          />
        ))}
      </span>
  );
}

/** Annuler, rétablir, tout ranger. */
export function HistoryButtons() {
  const past = useBenchStore((s) => s.past.length);
  const future = useBenchStore((s) => s.future.length);
  const parts = useBenchStore((s) => s.parts);
  const actions = useBenchStore.getState();
  return (
    <>
      <button className="small" onClick={() => actions.undo()} disabled={past === 0} title="Annuler (Ctrl+Z)" aria-label="Annuler">
        ↶
      </button>
      <button className="small" onClick={() => actions.redo()} disabled={future === 0} title="Rétablir (Ctrl+Y)" aria-label="Rétablir">
        ↷
      </button>
      <button
        className="small"
        onClick={() => {
          if (parts.length === 0) return;
          void confirmDialog({
            title: 'Tout ranger ?',
            message: 'Tout le matériel et les câbles retournent dans l’armoire (Ctrl+Z pour annuler).',
            confirmLabel: 'Tout ranger',
          }).then((ok) => ok && actions.clear());
        }}
      >
        Tout ranger
      </button>
    </>
  );
}

/** Messages d'état du montage. */
export function StatusPills() {
  const pending = useBenchStore((s) => s.pending);
  const parts = useBenchStore((s) => s.parts);
  const sim = useBenchStore((s) => s.sim);
  const shortCircuit = sim.solution.issues.some((i) => i.kind === 'short-circuit') || !sim.solution.ok;
  const cc = [...sim.solution.sourceMode.entries()].some(([id, m]) => m === 'CC' && parts.some((p) => p.id === id));
  const open = sim.solution.issues.some((i) => i.kind === 'open-circuit');
  const realistic = isRealistic();
  return (
    <>
      {pending && <span className="pill warn">Clique sur une seconde borne pour terminer le câble (Échap pour annuler)</span>}
      {realistic && <span className="pill warn">Mode réaliste : résistances internes des appareils actives</span>}
      {shortCircuit && <span className="pill danger">Court-circuit !</span>}
      {cc && <span className="pill warn">Une alimentation est en limitation de courant (CC)</span>}
      {open && !shortCircuit && <span className="pill muted">Circuit ouvert</span>}
    </>
  );
}
