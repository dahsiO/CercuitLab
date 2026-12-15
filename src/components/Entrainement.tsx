/**
 * Mode entraînement : circuits à deux sources générés aléatoirement.
 * - Calcul : le joueur saisit i1, i2, i3 (mA) ; correction détaillée selon la méthode choisie.
 * - Labo : le même circuit est câblé et mesuré sur la paillasse.
 */

import {
  correction,
  millmanApplicable,
  DIFFICULTY_LABEL,
  METHOD_LABEL,
  METHODS,
  SYLLABUS,
  type AnswerVerdict,
  type Difficulty,
  type Method,
  type TrainingCircuit,
} from '../engine/training';
import { trainingLab, trainingSchema } from '../engine/trainingLab';
import { useExperimentStore } from '../store/experimentStore';
import { CURRENT_KEYS, solvedOf, trainingCircuit, tutorStatsOf, TUTOR_STAT_METHODS, useTrainingStore, type CurrentKey } from '../store/trainingStore';
import { circuitSession } from '../engine/tutor/circuitTutor';
import type { TutorMethod } from '../engine/tutor/types';
import { lazy, Suspense } from 'react';

const Tutor = lazy(() => import('./tutor/Tutor').then((m) => ({ default: m.Tutor })));
import { Schema } from './Schema';

/** Méthodes utilisables pour ce circuit : Millman exige que toutes les branches relient les deux mêmes nœuds. */
function methodAvailability(c: TrainingCircuit, m: Method): { ok: boolean; reason: string } {
  return m === 'millman' ? millmanApplicable(c) : { ok: true, reason: '' };
}

function MethodSelect({ circuit, value, onChange, disabled }: { circuit: TrainingCircuit; value: Method; onChange: (m: Method) => void; disabled?: boolean }) {
  const current = methodAvailability(circuit, value);
  return (
    <>
      <select value={value} onChange={(e) => onChange(e.target.value as Method)} disabled={disabled}>
        {METHODS.map((m) => {
          const a = methodAvailability(circuit, m);
          return (
            <option key={m} value={m} disabled={!a.ok} title={a.ok ? undefined : a.reason}>
              {METHOD_LABEL[m]}
              {a.ok ? '' : ' (indisponible)'}
            </option>
          );
        })}
      </select>
      {!current.ok && (
        <span className="hint" role="note" title={current.reason}>
          ⚠ {METHOD_LABEL[value]} ne s’applique pas à ce circuit : {current.reason}
        </span>
      )}
    </>
  );
}

const VERDICT_TEXT: Record<AnswerVerdict, string> = {
  ok: 'Correct',
  sign: 'Valeur juste mais signe faux : regarde le sens de la flèche',
  wrong: 'Incorrect',
  invalid: 'Écris un nombre (en mA)',
};

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Stats() {
  const stats = useTrainingStore((s) => s.stats);
  const reset = useTrainingStore((s) => s.resetStats);
  return (
    <div className="card">
      <h3>Statistiques</h3>
      <table className="stats-table">
        <tbody>
          {METHODS.map((m) => (
            <tr key={m}>
              <td>{METHOD_LABEL[m]}</td>
              <td className="num">{solvedOf(stats)[m]}</td>
            </tr>
          ))}
          <tr>
            <td>Réussis du premier coup</td>
            <td className="num">
              {stats.firstTry}/{stats.attempted}
            </td>
          </tr>
          <tr>
            <td>Circuits câblés et mesurés (labo)</td>
            <td className="num">{stats.labSolved}</td>
          </tr>
        </tbody>
      </table>
      <h4 style={{ margin: '12px 0 4px' }}>Pas à pas</h4>
      <table className="stats-table">
        <thead>
          <tr>
            <th />
            <th className="num" title="Étapes réussies sans aide">sans aide</th>
            <th className="num" title="Étapes résolues par l’aide de niveau 3">aidées</th>
            <th className="num" title="Tuteurs terminés (sans aide de niveau 3)">terminés</th>
          </tr>
        </thead>
        <tbody>
          {TUTOR_STAT_METHODS.map((m) => {
            const t = tutorStatsOf(stats)[m];
            return (
              <tr key={m}>
                <td>{m === 'labo' ? 'Questions des labos' : METHOD_LABEL[m]}</td>
                <td className="num">{t.stepsOk}</td>
                <td className="num">{t.stepsAided}</td>
                <td className="num">
                  {t.finished} ({t.finishedClean})
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button className="small" onClick={reset} style={{ marginTop: 8 }}>
        Remettre à zéro
      </button>
    </div>
  );
}

function CalculPanel() {
  const st = useTrainingStore();
  const circuit = trainingCircuit(st);
  const hasError = Object.values(st.verdicts).some((v) => v === 'wrong' || v === 'sign');
  const corr = st.showCorrection && methodAvailability(circuit, st.method).ok ? correction(circuit, st.method) : null;
  return (
    <>
      <div className="card">
        <h3>Tes réponses</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>
          Calcule i1, i2 et i3 sur papier, en mA (tolérance 1 %). Le signe compte : un courant négatif circule en sens inverse de la flèche.
        </p>
        <label className="field">
          Méthode utilisée
          <MethodSelect circuit={circuit} value={st.method} onChange={st.setMethod} disabled={st.attempts > 0} />
        </label>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            st.check();
          }}
        >
          {CURRENT_KEYS.map((k: CurrentKey) => {
            const v = st.verdicts[k];
            return (
              <div key={k} className={`answer-line${v === 'ok' ? ' correct' : v ? ' wrong' : ''}`}>
                <label htmlFor={`ans-${k}`}>
                  <i>{k}</i> =
                </label>
                <input
                  id={`ans-${k}`}
                  type="text"
                  inputMode="decimal"
                  value={st.inputs[k]}
                  onChange={(e) => st.setInput(k, e.target.value)}
                  disabled={st.solved}
                  placeholder="ex. 1,433"
                />
                <span className="unit">mA</span>
                {v && <span className="verdict">{VERDICT_TEXT[v]}</span>}
              </div>
            );
          })}
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="submit" className="primary" disabled={st.solved}>
              {st.solved ? 'Réussi ✓' : 'Vérifier'}
            </button>
            {(hasError || st.solved) && (
              <button type="button" onClick={() => st.setShowCorrection(!st.showCorrection)}>
                {st.showCorrection ? 'Masquer la correction' : `Voir la correction (${METHOD_LABEL[st.method]})`}
              </button>
            )}
            {st.solved && (
              <button type="button" onClick={st.newCircuit}>
                Circuit suivant →
              </button>
            )}
          </div>
          {st.attempts > 0 && <div className="hint">Essais : {st.attempts}</div>}
        </form>
      </div>
      {corr && (
        <div className="card correction" aria-live="polite">
          <h3>Correction détaillée — {METHOD_LABEL[corr.method]}</h3>
          {corr.steps.map((step) => (
            <section key={step.title}>
              <h4>{step.title}</h4>
              {step.lines.map((l, i) => (
                <p key={i} className={/[=]/.test(l) ? 'eq' : ''}>
                  {l}
                </p>
              ))}
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function PasAPasPanel() {
  const st = useTrainingStore();
  const circuit = trainingCircuit(st);
  const usable = methodAvailability(circuit, st.method).ok;
  const session = circuitSession(circuit, usable ? st.method : 'kirchhoff');
  const others = METHODS.filter((m) => m !== st.method && methodAvailability(circuit, m).ok).map((m) => ({ method: m as TutorMethod, label: METHOD_LABEL[m] }));
  return (
    <>
      <div className="card">
        <label className="field inline">
          Méthode
          <MethodSelect circuit={circuit} value={st.method} onChange={st.setMethod} />
        </label>
        <p className="muted" style={{ margin: '6px 0 0', fontSize: 12.5 }}>
          Le tuteur te guide étape par étape : chaque équation ou valeur est vérifiée aussitôt, avec une explication si elle est fausse.
        </p>
      </div>
      <Suspense fallback={<p className="muted">Chargement du tuteur…</p>}>
        <Tutor key={session.id} session={session} otherMethods={others} onOtherMethod={(m) => st.setMethod(m as Method)} />
      </Suspense>
    </>
  );
}

function LaboPanel() {
  const st = useTrainingStore();
  const openDynamicLab = useExperimentStore((s) => s.openDynamicLab);
  const circuit = trainingCircuit(st);
  return (
    <div className="card">
      <h3>Au labo</h3>
      <p style={{ marginTop: 0 }}>
        Câble ce circuit sur la paillasse avec la Topward (E1) et l’alimentation grise (E2), fais vérifier le montage, puis mesure i1, i2 et i3 avec
        un ampèremètre et note-les dans le carnet sous la forme <b>(X̄ ± ΔX) unité</b>, avec leur signe.
      </p>
      <button className="primary" onClick={() => openDynamicLab(trainingLab(circuit))}>
        Câbler ce circuit sur la paillasse →
      </button>
      {st.labCounted.includes(circuit.id) && <p className="ok-text">Ce circuit a déjà été mesuré entièrement ✓</p>}
    </div>
  );
}

export function Entrainement() {
  const st = useTrainingStore();
  const circuit = trainingCircuit(st);
  const schema = trainingSchema(circuit);
  return (
    <main className="menu training">
      <h1>Entraînement : circuits à deux sources</h1>
      <div className="training-toolbar">
        <Segmented
          label="Sous-mode"
          value={st.mode}
          options={[
            ['calcul', 'Calcul'],
            ['pasapas', 'Pas à pas'],
            ['labo', 'Labo'],
          ]}
          onChange={st.setMode}
        />
        <Segmented<Difficulty>
          label="Difficulté"
          value={st.difficulty}
          options={(['facile', 'moyen', 'difficile'] as Difficulty[]).map((d) => [d, DIFFICULTY_LABEL[d]])}
          onChange={st.setDifficulty}
        />
        <button onClick={st.newCircuit}>Nouveau circuit</button>
        <label className="field inline">
          Exercice du syllabus
          <select value={st.syllabusRef ?? ''} onChange={(e) => (e.target.value ? st.loadSyllabus(e.target.value) : st.newCircuit())}>
            <option value="">— circuit aléatoire —</option>
            {SYLLABUS.map((x) => (
              <option key={x.ref} value={x.ref}>
                {x.ref}
              </option>
            ))}
          </select>
        </label>
      </div>
      {st.mode === 'pasapas' ? (
        <>
          <PasAPasPanel />
          <Stats />
        </>
      ) : (
        <div className="training-grid">
          <div>
            <div className="card">
              <h3>
                {circuit.title}
                {!st.syllabusRef && <span className="tag" style={{ marginLeft: 8 }}>{DIFFICULTY_LABEL[circuit.difficulty]}</span>}
              </h3>
              <Schema schema={schema} />
              <p className="muted" style={{ fontSize: 12.5 }}>
                Schéma dessiné comme les figures de l’annexe A du cours. Les flèches fixent le sens positif de i1, i2 et i3.
              </p>
            </div>
            <Stats />
          </div>
          <div>{st.mode === 'calcul' ? <CalculPanel /> : <LaboPanel />}</div>
        </div>
      )}
    </main>
  );
}
