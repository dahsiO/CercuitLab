import { lazy, Suspense, useState } from 'react';
import type { Manipulation, MeasureQuestion, NumericQuestion, QcmQuestion, Question, SeriesQuestion } from '../engine/experiment';
import { plottedPoints } from '../engine/evaluation';
import { formatSI } from '../engine/notation';
import { currentLab, useExperimentStore } from '../store/experimentStore';
import { PlaqueFigure } from './PlaqueFigure';
import { WhyButton } from './Why';
import type { WhyId } from '../content/why';
import { answerKey, useNotebookStore, type AnswerState } from '../store/notebookStore';
import { hasLabTutor } from '../engine/tutor/labTutor';
// Recharts n'est chargé qu'à l'ouverture d'une série de mesures (bundle initial plus léger).
const Graphique = lazy(() => import('./Graphique').then((m) => ({ default: m.Graphique })));

function Feedback({ a }: { a?: AnswerState }) {
  if (!a || a.feedback.length === 0) return null;
  return (
    <ul className={`feedback ${a.status === 'correct' ? 'ok' : 'ko'}`} aria-live="polite">
      {a.feedback.filter(Boolean).map((f, i) => (
        <li key={i}>{f}</li>
      ))}
    </ul>
  );
}

function statusClass(a?: AnswerState) {
  return a?.status === 'correct' ? ' correct' : a?.status === 'wrong' ? ' wrong' : '';
}

function TextAnswer({
  a,
  placeholder,
  onSubmit,
}: {
  a?: AnswerState;
  placeholder: string;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState(a?.input ?? '');
  const done = a?.status === 'correct';
  return (
    <form
      className="answer-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text);
      }}
    >
      <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} disabled={done} aria-label="Réponse" />
      <button type="submit" disabled={done || !text.trim()}>
        {done ? '✓' : 'Valider'}
      </button>
    </form>
  );
}

function MeasureQ({ q, k }: { q: MeasureQuestion; k: string }) {
  const a = useNotebookStore((s) => s.answers[k]);
  const submit = useExperimentStore((s) => s.submitMeasure);
  const unitHint = q.unit === 'A' ? 'mA' : q.unit;
  return (
    <div className={`question${statusClass(a)}`}>
      <div className="prompt">
        {q.prompt}
        {q.genre && <span className="tag" style={{ marginLeft: 6 }}>{q.genre === 'analog' ? 'analogique' : 'digital'}</span>}
      </div>
      <TextAnswer a={a} placeholder={`(X̄ ± ΔX) ${unitHint}`} onSubmit={(t) => submit(q, t)} />
      {q.hint && <div className="hint">{q.hint}</div>}
      <Feedback a={a} />
      {a && a.attempts > 0 && <div className="hint">Essais : {a.attempts}</div>}
    </div>
  );
}

function QcmQ({ q, k }: { q: QcmQuestion; k: string }) {
  const a = useNotebookStore((s) => s.answers[k]);
  const submit = useExperimentStore((s) => s.submitQcm);
  const [choice, setChoice] = useState<number | null>(a?.choice ?? null);
  const done = a?.status === 'correct';
  return (
    <div className={`question${statusClass(a)}`}>
      <div className="prompt">
        {q.why && <span className="why-chip">Pourquoi ?</span>} {q.prompt}
      </div>
      {q.figure && <PlaqueFigure figure={q.figure} />}
      <div className="choices" role="radiogroup">
        {q.choices.map((c, i) => (
          <label key={i}>
            <input type="radio" name={k} checked={choice === i} onChange={() => setChoice(i)} disabled={done} />
            <span>{c}</span>
          </label>
        ))}
      </div>
      <div style={{ marginTop: 6 }}>
        <button onClick={() => choice !== null && submit(q, choice)} disabled={done || choice === null}>
          {done ? '✓' : 'Valider'}
        </button>
      </div>
      <Feedback a={a} />
      {q.why && a && <WhyButton id={q.why as WhyId} label="Revoir la règle" />}
    </div>
  );
}

const LabTutorOverlay = lazy(() => import('./tutor/LabTutorOverlay'));

function NumericQ({ q, k, labId, manip }: { q: NumericQuestion; k: string; labId: string; manip: Manipulation }) {
  const a = useNotebookStore((s) => s.answers[k]);
  const submit = useExperimentStore((s) => s.submitNumeric);
  const [tutor, setTutor] = useState(false);
  const lab = currentLab();
  const tutorable = hasLabTutor(labId, manip.id, q.id);
  return (
    <div className={`question${statusClass(a)}`}>
      <div className="prompt">{q.prompt}</div>
      <TextAnswer a={a} placeholder={`valeur ${q.unit}`.trim()} onSubmit={(t) => submit(q, t)} />
      {q.hint && <div className="hint">{q.hint}</div>}
      <Feedback a={a} />
      {tutorable && (
        <button className="small" style={{ marginTop: 6 }} onClick={() => setTutor(true)}>
          🧮 Résoudre pas à pas
        </button>
      )}
      {tutor && lab && (
        <Suspense fallback={null}>
          <LabTutorOverlay lab={lab} manip={manip} questionId={q.id} onClose={() => setTutor(false)} />
        </Suspense>
      )}
    </div>
  );
}

function SeriesQ({ q, k }: { q: SeriesQuestion; k: string }) {
  const s = useNotebookStore((st) => st.series[k]);
  const removePoint = useNotebookStore((st) => st.removePoint);
  const addPoint = useExperimentStore((st) => st.addSeriesPoint);
  const submitSlope = useExperimentStore((st) => st.submitSlope);
  const [xt, setXt] = useState('');
  const [yt, setYt] = useState('');
  const points = s?.points ?? [];
  const enough = points.length >= q.minPoints;
  const done = enough && (q.analysis === 'none' || s?.slope?.status === 'correct');
  const power = q.transform === 'power';
  const plotted = plottedPoints(
    points.map((p) => ({ x: p.x.value, y: p.y.value })),
    q.transform,
  );
  return (
    <div className={`question${done ? ' correct' : ''}`}>
      <div className="prompt">
        {q.prompt} — au moins {q.minPoints} points
      </div>
      <table className="series">
        <thead>
          <tr>
            <th>#</th>
            <th>{q.x.symbol}</th>
            <th>{q.y.symbol}</th>
            {power && <th>X = U/I</th>}
            {power && <th>P = U·I</th>}
            <th />
          </tr>
        </thead>
        <tbody>
          {points.map((p, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{p.xText}</td>
              <td>{p.yText}</td>
              {power && <td>{formatSI(Math.abs(p.y.value / p.x.value), 'Ω', 3)}</td>}
              {power && <td>{formatSI(Math.abs(p.x.value * p.y.value), 'W', 3)}</td>}
              <td>
                <button className="small" onClick={() => removePoint(k, i)} aria-label={`Supprimer le point ${i + 1}`}>
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="answer-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!xt.trim() || !yt.trim()) return;
          addPoint(q, xt, yt);
        }}
        style={{ flexWrap: 'wrap' }}
      >
        <input
          type="text"
          value={xt}
          onChange={(e) => setXt(e.target.value)}
          placeholder={q.x.quantity.kind === 'meter-range' ? `${q.x.symbol} (ex. 10 mA)` : `${q.x.symbol} = (X̄ ± ΔX) ${q.x.unit === 'A' ? 'mA' : q.x.unit}`}
          aria-label={q.x.label}
        />
        <input type="text" value={yt} onChange={(e) => setYt(e.target.value)} placeholder={`${q.y.symbol} = (X̄ ± ΔX) ${q.y.unit}`} aria-label={q.y.label} />
        <button type="submit">Ajouter le point</button>
      </form>
      {s && s.feedback.length > 0 && (
        <ul className={`feedback ${s.feedback[0]?.startsWith('Point ajouté') ? 'ok' : 'ko'}`}>
          {s.feedback.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      )}
      <div style={{ marginTop: 8 }}>
        <Suspense fallback={<p className="muted">Chargement du graphique…</p>}>
        <Graphique
          points={plotted}
          xLabel={power ? 'X' : q.x.symbol}
          yLabel={power ? 'P' : q.y.symbol}
          xUnit={power ? 'Ω' : q.x.unit}
          yUnit={power ? 'W' : q.y.unit}
          regression={q.analysis === 'slope'}
          logX={q.logX === true}
        />
        </Suspense>
      </div>
      {q.analysis !== 'none' && (
        <div style={{ marginTop: 8 }}>
          <div className="prompt">{q.slopePrompt ?? (q.analysis === 'slope' ? 'Pente de la droite' : 'Abscisse du maximum')}</div>
          <TextAnswer a={s?.slope} placeholder={`valeur ${q.slopeUnit ?? ''}`} onSubmit={(t) => submitSlope(q, t)} />
          <Feedback a={s?.slope} />
        </div>
      )}
      {points.length > 0 && (
        <div className="hint">
          Dernier point : {q.x.symbol} = {formatSI(points[points.length - 1].x.value, q.x.unit)}, {q.y.symbol} = {formatSI(points[points.length - 1].y.value, q.y.unit)}
        </div>
      )}
    </div>
  );
}

function QuestionView({ q, labId, manip }: { q: Question; labId: string; manip: Manipulation }) {
  const k = answerKey(labId, manip.id, q.id);
  switch (q.type) {
    case 'measure':
      return <MeasureQ q={q} k={k} />;
    case 'qcm':
      return <QcmQ q={q} k={k} />;
    case 'numeric':
      return <NumericQ q={q} k={k} labId={labId} manip={manip} />;
    case 'series':
      return <SeriesQ q={q} k={k} />;
  }
}

export function CarnetLabo() {
  const manipIndex = useExperimentStore((s) => s.manipIndex);
  const lab = currentLab();
  const manip = lab?.manipulations[manipIndex];
  const aids = useNotebookStore((s) => (lab && manip ? s.aids[`${lab.id}/${manip.id}`] : undefined));
  if (!lab || !manip) return null;
  const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  return (
    <div>
      <div className="card">
        <h3>
          Carnet — {manip.id} · {manip.title}
        </h3>
        <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
          Mesures au format <b>X = (X̄ ± ΔX) unité</b>, par ex. <code>(14,42 ± 0,01) mA</code>. La mesure est validée si l’intervalle contient la
          valeur affichée par l’appareil <i>branché au moment de la saisie</i> et si ΔX correspond à cet appareil.
        </p>
        <p className="muted" style={{ margin: '6px 0 0', fontSize: 12.5 }}>
          <b>Aides au montage utilisées :</b>{' '}
          {aids && aids.hint + aids.step + aids.auto > 0
            ? [
                aids.hint > 0 && plural(aids.hint, 'indice', 'indices'),
                aids.step > 0 && plural(aids.step, 'étape suivante', 'étapes suivantes'),
                aids.auto > 0 && plural(aids.auto, 'montage automatique', 'montages automatiques'),
              ]
                .filter(Boolean)
                .join(', ')
            : 'aucune'}
        </p>
      </div>
      {manip.questions.map((q) => (
        <QuestionView key={`${manip.id}/${q.id}`} q={q} labId={lab.id} manip={manip} />
      ))}
    </div>
  );
}
