/**
 * « Prédis avant de mesurer » : question posée avant le premier allumage de la source,
 * puis comparaison prédiction / réalité après la mesure (ou l'observation).
 */

import { useState } from 'react';
import { PREDICTIONS } from '../content/pedagogy';

import { useBenchStore } from '../store/benchStore';
import { recordUnderstanding } from '../store/experimentStore';
import { answerKey, useNotebookStore } from '../store/notebookStore';
import { useUiStore } from '../store/uiStore';
import { WhyButton } from './Why';

/** Fenêtre de prédiction (ouverte par « Allumer la sortie », ou depuis l'énoncé). */
export function PredictionDialog() {
  const req = useUiStore((s) => s.prediction);
  const ask = useUiStore((s) => s.askPrediction);
  const [choice, setChoice] = useState<number | null>(null);
  if (!req) return null;
  const p = PREDICTIONS[req.key];
  if (!p) return null;
  const close = () => {
    setChoice(null);
    ask(null);
  };
  const confirm = () => {
    if (choice === null) return;
    const correct = choice === p.answer;
    useNotebookStore.getState().setPrediction(p.key, { choice, correct });
    if (correct) recordUnderstanding(`${p.key}/prediction`);
    close();
    // On allume la source que le joueur voulait allumer.
    if (req.partId) useBenchStore.getState().setOutput(req.partId, true);
  };
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal prediction-modal" role="dialog" aria-modal="true" aria-label="Prédis avant de mesurer" onClick={(e) => e.stopPropagation()}>
        <h2>🔮 Prédis avant de mesurer</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>
          Avant d’allumer, fais une prédiction. Tu la compareras à la réalité après la mesure.
        </p>
        <p style={{ fontWeight: 650 }}>{p.question}</p>
        <div className="choices" role="radiogroup">
          {p.choices.map((c, i) => (
            <label key={c}>
              <input type="radio" name="prediction" checked={choice === i} onChange={() => setChoice(i)} />
              <span>{c}</span>
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button onClick={close}>Plus tard</button>
          <button className="primary" disabled={choice === null} onClick={confirm}>
            {req.partId ? 'Je prédis et j’allume' : 'Je prédis'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Carte de l'énoncé : prédiction à faire, faite, puis comparée à la réalité. */
export function PredictionCard({ labId, manipId }: { labId: string; manipId: string }) {
  const key = `${labId}/${manipId}`;
  const p = PREDICTIONS[key];
  const state = useNotebookStore((s) => s.predictions[key]);
  const reveal = useNotebookStore((s) => (p?.revealAfter ? s.answers[answerKey(labId, manipId, p.revealAfter)] : undefined));
  const setPrediction = useNotebookStore((s) => s.setPrediction);
  const ask = useUiStore((s) => s.askPrediction);
  if (!p) return null;
  if (!state) {
    return (
      <div className="card prediction-card">
        <h3>🔮 Prédis avant de mesurer</h3>
        <p className="muted" style={{ margin: '0 0 8px', fontSize: 12.5 }}>
          Avant d’allumer la source, tu devras prédire le résultat.
        </p>
        <button className="small" onClick={() => ask({ key, partId: null })}>
          Faire ma prédiction
        </button>
      </div>
    );
  }
  const revealed = state.revealed || reveal?.status === 'correct';
  return (
    <div className={`card prediction-card${revealed ? (state.correct ? ' ok' : ' ko') : ''}`}>
      <h3>🔮 Ta prédiction</h3>
      <p style={{ margin: '0 0 6px' }}>
        « {p.question} » → <b>{p.choices[state.choice]}</b>
      </p>
      {revealed ? (
        <>
          <p style={{ margin: '0 0 4px' }}>
            <b>{state.correct ? '✓ Bien prédit !' : '✗ Ce n’est pas ce qui se passe.'}</b> Réalité : {p.reality}
            {reveal?.recorded && (
              <>
                {' '}
                Ta mesure : {reveal.input}.
              </>
            )}
          </p>
          <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
            {p.explanation}
          </p>
          {p.topic && <WhyButton id={p.topic} />}
        </>
      ) : (
        <div className="row" style={{ alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 12.5, flex: 1 }}>
            Fais la mesure (ou l’observation dans le carnet) pour comparer.
          </span>
          <button className="small" onClick={() => setPrediction(key, { ...state, revealed: true })}>
            Comparer maintenant
          </button>
        </div>
      )}
    </div>
  );
}
