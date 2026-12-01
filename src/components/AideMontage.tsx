import type { Lab, Manipulation } from '../engine/experiment';
import { doneMessage, explain, useAssistStore, type AssistSpeed } from '../store/assistStore';
import { useBenchStore } from '../store/benchStore';
import { useExperimentStore } from '../store/experimentStore';
import { useNotebookStore } from '../store/notebookStore';

const SPEEDS: AssistSpeed[] = [0.5, 1, 2];

/** Bouton « Aide au montage » de l'énoncé : indice, étape suivante, montage automatique. */
export function AideMontage({ lab, manip }: { lab: Lab; manip: Manipulation }) {
  const a = useAssistStore();
  // Le message de fin dépend de la vérification : on suit son état.
  useExperimentStore((s) => s.verifiedSignature);
  useBenchStore((s) => s.signature);
  const aids = useNotebookStore((s) => s.aids[`${lab.id}/${manip.id}`]);
  const assisted = (aids?.step ?? 0) + (aids?.auto ?? 0) > 0;
  if (manip.schema.components.length === 0) return null;
  const total = a.executed.length + a.remaining;

  return (
    <div className="card assist">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h3 style={{ margin: 0 }}>Aide au montage</h3>
        {a.mode !== 'idle' && (
          <button className="small" onClick={a.close} aria-label="Fermer l’aide">
            ✕
          </button>
        )}
      </div>
      <div className="assist-buttons">
        <button className="small" onClick={a.showHint} title="Une phrase pour t’orienter, sans la solution. Gratuit.">
          1 · Indice
        </button>
        <button className="small" onClick={() => void a.showStep()} title="Montre une seule action sur la paillasse.">
          2 · Étape suivante
        </button>
        <button className="small" onClick={() => void a.startAuto()} title="Réalise tout le montage, étape par étape.">
          3 · Montage automatique
        </button>
      </div>
      <p className={`assist-rule${assisted ? ' used' : ''}`}>
        {assisted
          ? 'Aide utilisée : ce montage ne compte plus pour la compétence « Monter en autonomie ».'
          : 'L’indice ne pénalise rien. « Étape suivante » et « Montage automatique » : ce montage ne comptera plus pour la compétence « Monter en autonomie ».'}
      </p>

      {a.mode === 'hint' && a.hint && (
        <div className="assist-box" aria-live="polite">
          <b>Indice :</b> {a.hint}
        </div>
      )}

      {a.mode === 'step' && (
        <div className="assist-box" aria-live="polite">
          {a.stepDone ? (
            <>Étape réalisée ✓ — clique à nouveau sur « Étape suivante » pour la prochaine.</>
          ) : a.step ? (
            <>
              <div>{explain(a.step)}</div>
              <button className="primary small" style={{ marginTop: 6 }} onClick={a.doStep}>
                Faire pour moi
              </button>
            </>
          ) : (
            <>Le montage correspond déjà au schéma : rien à faire. {doneMessage()}</>
          )}
        </div>
      )}

      {a.mode === 'auto' && (
        <div className="assist-box" aria-live="polite">
          <div className="assist-progress">
            <span>
              Étape {Math.min(a.executed.length + (a.step ? 1 : 0), total)} / {total}
            </span>
            <span className="bar" aria-hidden="true">
              <span style={{ width: `${total ? (100 * a.executed.length) / total : 100}%` }} />
            </span>
          </div>
          <div>{a.step ? explain(a.step) : doneMessage()}</div>
          <div className="assist-controls">
            <button className="small" onClick={a.prevAuto} disabled={a.executed.length === 0} title="Étape précédente (annule la dernière action)" aria-label="Étape précédente">
              ⏮
            </button>
            <button className="small" onClick={a.togglePlay} disabled={!a.step} aria-label={a.playing ? 'Pause' : 'Lecture'}>
              {a.playing ? '⏸ Pause' : '▶ Lecture'}
            </button>
            <button className="small" onClick={a.nextAuto} disabled={!a.step} title="Étape suivante" aria-label="Étape suivante">
              ⏭
            </button>
            <span className="speed" role="group" aria-label="Vitesse">
              {SPEEDS.map((s) => (
                <button key={s} className={`small${a.speed === s ? ' active' : ''}`} onClick={() => a.setSpeed(s)}>
                  ×{String(s).replace('.', ',')}
                </button>
              ))}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
