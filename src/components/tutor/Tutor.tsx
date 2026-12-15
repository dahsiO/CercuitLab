/**
 * Tuteur de calcul pas à pas : schéma animé à gauche, frise des étapes et
 * saisie à droite (équation à la palette ou à trous, valeur avec unité, choix).
 * Correction immédiate avec diagnostic, aide en trois niveaux, fiches de
 * formules, tableau des équations et récapitulatif final.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { checkEquation, checkValue, type EquationResult } from '../../engine/tutor/checker';
import { lq, lvar } from '../../engine/tutor/format';
import { appendTokens, tokensForElement, tokensToText, type EditorToken } from '../../engine/tutor/insert';
import type { FormulaId, Template, TutorMethod, TutorSession, TutorStep, Unit } from '../../engine/tutor/types';
import { useCompetenceStore } from '../../store/competenceStore';
import { toast } from '../../store/toastStore';
import { useTrainingStore } from '../../store/trainingStore';
import { Schema, type SchemaDecor } from '../Schema';
import { FormulaCards } from './FormulaCards';
import { Mixed, Tex } from './Tex';

type Status = 'todo' | 'ok' | 'aided';

interface StepState {
  status: Status;
  hint: number;
  tokens: EditorToken[];
  blanks: Record<string, string>;
  text: string;
  unit: string;
  choice: number | null;
  result: { ok: boolean; message: string; bad: string[] } | null;
  /** La réponse a été modifiée depuis le dernier « Vérifier » : le message reste affiché, grisé. */
  stale: boolean;
  attempts: number;
}

const UNIT_OPTIONS: Record<Unit, [string, number][]> = {
  A: [
    ['mA', 1e-3],
    ['A', 1],
  ],
  Ω: [
    ['Ω', 1],
    ['kΩ', 1e3],
  ],
  V: [
    ['V', 1],
    ['mV', 1e-3],
  ],
  W: [
    ['mW', 1e-3],
    ['W', 1],
  ],
  S: [
    ['mS', 1e-3],
    ['S', 1],
  ],
};

const fresh = (st: TutorStep): StepState => ({
  status: 'todo',
  hint: 0,
  tokens: [],
  blanks: {},
  text: '',
  unit: st.answer.kind === 'value' ? UNIT_OPTIONS[st.answer.unit][0][0] : '',
  choice: null,
  result: null,
  stale: false,
  attempts: 0,
});

/* ------------------------------ Jetons → LaTeX ------------------------------ */

const OP_TEX: Record<string, string> = { '+': '+', '−': '-', '×': '\\times', '÷': '\\div', '=': '=', '(': '(', ')': ')' };

function tokenTex(k: EditorToken): string {
  switch (k.t) {
    case 'num':
      return k.v.replace(',', '{,}');
    case 'var':
      return lvar(k.v);
    case 'op':
      return OP_TEX[k.v];
    case 'unit':
      return `\\,\\mathrm{${k.v.replace('Ω', '\\Omega')}}`;
    case 'val':
      return k.label;
  }
}

/** Découpe en termes (séparés par + − = au premier niveau) pour souligner et survoler chacun. */
function segments(tokens: EditorToken[]): { sep: EditorToken | null; term: EditorToken[] }[] {
  const out: { sep: EditorToken | null; term: EditorToken[] }[] = [{ sep: null, term: [] }];
  let depth = 0;
  for (const k of tokens) {
    if (k.t === 'op' && k.v === '(') depth++;
    if (k.t === 'op' && k.v === ')') depth--;
    if (depth === 0 && k.t === 'op' && (k.v === '+' || k.v === '−' || k.v === '=')) out.push({ sep: k, term: [] });
    else out[out.length - 1].term.push(k);
  }
  return out;
}

function termRef(term: EditorToken[], circuit: boolean): string | null {
  const val = term.find((k): k is Extract<EditorToken, { t: 'val' }> => k.t === 'val');
  if (val) return val.ref;
  const v = term.find((k) => k.t === 'var');
  if (v && circuit && /^i[123]$/.test(v.v)) return `R${v.v[1]}`;
  return null;
}

/* ------------------------------ Éditeur libre ------------------------------ */

function EquationView({ tokens, bad, circuit, onHover }: { tokens: EditorToken[]; bad: string[]; circuit: boolean; onHover: (ref: string | null) => void }) {
  if (tokens.length === 0) return <span className="eq-placeholder">Clique sur le schéma ou utilise la palette…</span>;
  return (
    <>
      {segments(tokens).map((seg, i) => {
        const vars = seg.term.filter((k) => k.t === 'var').map((k) => k.v);
        const isBad = vars.some((v) => bad.includes(v)) || (vars.length === 0 && seg.term.length > 0 && bad.includes('const'));
        const ref = termRef(seg.term, circuit);
        return (
          <span key={i}>
            {seg.sep && <Tex src={` ${tokenTex(seg.sep)} `} className="eq-op" />}
            {seg.term.length > 0 && (
              <span className={`eq-term${isBad ? ' bad' : ''}`} onMouseEnter={() => onHover(ref)} onMouseLeave={() => onHover(null)}>
                <Tex src={seg.term.map(tokenTex).join(' ')} />
              </span>
            )}
          </span>
        );
      })}
    </>
  );
}

function pushDigit(tokens: EditorToken[], d: string): EditorToken[] {
  const last = tokens[tokens.length - 1];
  if (last?.t === 'num') {
    if (d === ',' && last.v.includes(',')) return tokens;
    return [...tokens.slice(0, -1), { t: 'num', v: last.v + d }];
  }
  return [...tokens, { t: 'num', v: d === ',' ? '0,' : d }];
}

function backspace(tokens: EditorToken[]): EditorToken[] {
  const last = tokens[tokens.length - 1];
  if (last?.t === 'num' && last.v.length > 1) return [...tokens.slice(0, -1), { t: 'num', v: last.v.slice(0, -1) }];
  return tokens.slice(0, -1);
}

/* ----------------------------- Équation à trous ----------------------------- */

function templateText(t: Template, blanks: Record<string, string>): string {
  const side = (parts: (string | null)[], key: string) =>
    parts.length === 0
      ? '0'
      : parts
          .map((v, i) => {
            const x = (blanks[`${key}${i}`] ?? '').trim();
            if (!x) throw new Error('Remplis toutes les cases (0 si le terme n’existe pas).');
            return v ? `(${x}) * ${v}` : `(${x})`;
          })
          .join(' + ');
  return `${side(t.left, 'l')} = ${side(t.right, 'r')}`;
}

function TemplateEditor({ t, blanks, bad, onChange, onSubmit }: { t: Template; blanks: Record<string, string>; bad: string[]; onChange: (b: Record<string, string>) => void; onSubmit: () => void }) {
  const side = (parts: (string | null)[], key: string) =>
    parts.length === 0 ? (
      <Tex src="0" />
    ) : (
      parts.map((v, i) => (
        <span key={i} className="tpl-part">
          {i > 0 && <Tex src="+" className="eq-op" />}
          <input
            className={`tpl-blank${(v ? bad.includes(v) : bad.includes('const')) ? ' bad' : ''}`}
            inputMode="decimal"
            aria-label={v ? `coefficient de ${v}` : 'constante'}
            value={blanks[`${key}${i}`] ?? ''}
            placeholder="□"
            onChange={(e) => onChange({ ...blanks, [`${key}${i}`]: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
          />
          {v && <Tex src={`\\cdot ${lvar(v)}`} />}
        </span>
      ))
    );
  return (
    <div className="tpl">
      {side(t.left, 'l')}
      <Tex src="=" className="eq-op" />
      {side(t.right, 'r')}
    </div>
  );
}

/* --------------------------------- Tuteur --------------------------------- */

export interface TutorProps {
  session: TutorSession;
  /** Autres méthodes proposées en fin de parcours. */
  otherMethods?: { method: TutorMethod; label: string }[];
  onOtherMethod?: (m: TutorMethod) => void;
  onClose?: () => void;
}

export function Tutor({ session, otherMethods = [], onOtherMethod, onClose }: TutorProps) {
  const [states, setStates] = useState<StepState[]>(() => session.steps.map(fresh));
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<'libre' | 'trous'>('trous');
  const [hover, setHover] = useState<string | null>(null);
  const [formula, setFormula] = useState<FormulaId | null>(null);
  const [formulasOpen, setFormulasOpen] = useState(false);
  const pending = useRef<string | null>(null);
  const finished = useRef(false);
  const recordStep = useTrainingStore((s) => s.recordTutorStep);
  const recordFinish = useTrainingStore((s) => s.recordTutorFinish);
  const step = session.steps[index];
  const ss = states[index];
  const circuit = session.method !== 'labo';
  const done = states.every((s) => s.status !== 'todo');
  const maxReached = Math.max(0, states.findIndex((s) => s.status === 'todo'));

  const update = (patch: Partial<StepState>, i = index) => setStates((all) => all.map((s, k) => (k === i ? { ...s, ...patch } : s)));

  useEffect(() => {
    if (!done || finished.current) return;
    finished.current = true;
    const clean = states.every((s) => s.status === 'ok');
    recordFinish(session.method, clean);
    if (clean) {
      const got = useCompetenceStore.getState().recordUnderstanding(`tuteur-${session.method}/${session.id}`);
      if (got) toast('success', 'Compétence « Comprendre » obtenue !');
    }
  }, [done, states, session, recordFinish]);

  const decor: SchemaDecor = useMemo(() => {
    const h = step?.highlight ?? {};
    return {
      lit: new Set(h.lit ?? []),
      wired: new Set(h.wired ?? []),
      hidden: new Set(h.hidden ?? []),
      hover,
      mesh: h.mesh,
      merge: h.merge,
      arrowsLit: h.arrows,
      onComponentHover: setHover,
      onComponentClick: (ref: string) => {
        if (!step || ss.status !== 'todo') return;
        const add = tokensForElement(session, step, ref);
        if (add.length === 0) return;
        if (step.answer.kind === 'equation') {
          setMode('libre');
          update({ tokens: appendTokens(ss.tokens, add), stale: true });
        } else if (step.answer.kind === 'value') update({ text: (ss.text + ' ' + tokensToText(add)).trim(), stale: true });
      },
    };
  }, [step, hover, ss, session]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!step) return null;

  const succeed = (message: string) => {
    update({ status: 'ok', result: { ok: true, message, bad: [] }, stale: false, attempts: ss.attempts + 1 });
    recordStep(session.method, false);
  };
  const fail = (message: string, bad: string[] = []) => update({ result: { ok: false, message, bad }, stale: false, attempts: ss.attempts + 1 });

  const submit = () => {
    if (ss.status !== 'todo') return;
    const a = step.answer;
    if (a.kind === 'equation') {
      let text: string;
      try {
        text = mode === 'libre' ? tokensToText(ss.tokens) : templateText(a.template, ss.blanks);
      } catch (e) {
        fail((e as Error).message);
        return;
      }
      if (!text) return fail('Écris d’abord une équation.');
      const r: EquationResult = checkEquation(text, a.expected, a.vars);
      if (r.ok) succeed(r.message);
      else fail(r.message, r.bad);
    } else if (a.kind === 'value') {
      if (!ss.text.trim()) return fail('Écris une valeur.');
      const factor = UNIT_OPTIONS[a.unit].find(([u]) => u === ss.unit)?.[1] ?? 1;
      const r = checkValue(ss.text, factor, a.expected, a.mistakes, a.absTol);
      if (r.ok) succeed(r.message);
      else fail(r.message);
    } else {
      if (ss.choice === null) return fail('Choisis une réponse.');
      if (ss.choice === a.correct) succeed('Correct ✓');
      else fail(a.diagnostics[ss.choice] ?? 'Non.');
    }
  };

  const nextHint = () => {
    const level = Math.min(3, ss.hint + 1);
    if (level === 2 && step.formula) {
      setFormula(step.formula);
      setFormulasOpen(true);
    }
    if (level === 3 && ss.status === 'todo') {
      update({ hint: 3, status: 'aided', stale: false, result: { ok: true, message: 'Étape résolue par l’aide : elle est marquée « aidée ».', bad: [] } });
      recordStep(session.method, true);
      return;
    }
    update({ hint: level });
  };

  const goNext = () => setIndex((i) => Math.min(session.steps.length - 1, i + 1));
  const restart = () => {
    setStates(session.steps.map(fresh));
    setIndex(0);
    finished.current = false;
  };

  const onEditorKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = e.key;
    let t = ss.tokens;
    const p = pending.current;
    pending.current = null;
    if (p === 'i' && /^[1-3]$/.test(k)) t = [...t, { t: 'var', v: `i${k}` }];
    else if (p === 'm' && /^[aAvVwW]$/.test(k)) t = [...t, { t: 'unit', v: k.toLowerCase() === 'a' ? 'mA' : k.toLowerCase() === 'v' ? 'mV' : 'mW' }];
    else if (/^[0-9]$/.test(k)) t = pushDigit(t, k);
    else if (k === ',' || k === '.') t = pushDigit(t, ',');
    else if (k === 'i') {
      pending.current = 'i';
      e.preventDefault();
      return;
    } else if (k === 'm') {
      pending.current = 'm';
      e.preventDefault();
      return;
    } else if (k === 'I' && session.variables.includes('I')) t = [...t, { t: 'var', v: 'I' }];
    else if (k === 'o' || k === 'O') t = [...t, { t: 'unit', v: 'Ω' }];
    else if (k === 'k' || k === 'K') t = [...t, { t: 'unit', v: 'kΩ' }];
    else if (k === 'v' || k === 'V') t = [...t, { t: 'unit', v: 'V' }];
    else if (k === 'a' || k === 'A') t = [...t, { t: 'unit', v: 'A' }];
    else if (k === '+') t = [...t, { t: 'op', v: '+' }];
    else if (k === '-') t = [...t, { t: 'op', v: '−' }];
    else if (k === '*' || k === 'x') t = [...t, { t: 'op', v: '×' }];
    else if (k === '/') t = [...t, { t: 'op', v: '÷' }];
    else if (k === '=' || k === '(' || k === ')') t = [...t, { t: 'op', v: k }];
    else if (k === 'Backspace') t = backspace(t);
    else if (k === 'Delete' || k === 'Escape') t = [];
    else if (k === 'Enter') {
      e.preventDefault();
      submit();
      return;
    } else return;
    e.preventDefault();
    update({ tokens: t, stale: true });
  };

  const a = step.answer;
  const bad = ss.result && !ss.result.ok && !ss.stale ? ss.result.bad : [];
  const press = (tok: EditorToken) => update({ tokens: [...ss.tokens, tok], stale: true });
  const vars = a.kind === 'equation' ? a.vars : [];
  const pad = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', ','];

  return (
    <div className="tutor">
      <div className="tutor-left">
        <div className="card tutor-schema">
          <div className="tutor-schema-head">
            <h3>{session.title}</h3>
            <button
              className="small"
              onClick={() => {
                setFormula(step.formula ?? null);
                setFormulasOpen(true);
              }}
            >
              📐 Formules
            </button>
          </div>
          <div key={step.id} className="tutor-schema-anim">
            <Schema schema={session.schema} decor={decor} />
          </div>
          <p className="muted small-text">
            {circuit ? 'Clique sur une résistance pour insérer R·i, sur une source pour insérer sa f.é.m. ' : 'Clique sur un composant pour insérer sa valeur. '}
            Survole un terme de ton équation pour le voir sur le schéma.
          </p>
        </div>
        <div className="card tutor-table">
          <h3>Équations et résultats</h3>
          {states.some((s) => s.status !== 'todo') ? (
            <table>
              <tbody>
                {session.steps.map((st, i) =>
                  states[i].status === 'todo' ? null : (
                    <tr key={st.id} className={states[i].status}>
                      <td className="muted">{st.title}</td>
                      <td>
                        <Tex src={st.latex} />
                      </td>
                      <td>{states[i].status === 'ok' ? <span className="ok-text">✓</span> : <span className="tag">aidée</span>}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          ) : (
            <p className="muted small-text">Chaque étape réussie vient s’ajouter ici.</p>
          )}
        </div>
      </div>

      <div className="tutor-right">
        <ol className="tutor-timeline" aria-label="Étapes">
          {session.steps.map((st, i) => (
            <li key={st.id}>
              <button
                className={`${states[i].status}${i === index ? ' current' : ''}`}
                disabled={i > maxReached && states[i].status === 'todo' && !done}
                onClick={() => setIndex(i)}
                title={st.title}
              >
                <span className="dot">{states[i].status === 'ok' ? '✓' : states[i].status === 'aided' ? '?' : i + 1}</span>
                <span className="lbl">{st.title}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="card tutor-step" aria-live="polite">
          <h3>
            Étape {index + 1}/{session.steps.length} · {step.title}
          </h3>
          <p className="tutor-instruction">{step.instruction}</p>

          {a.kind === 'equation' && (
            <>
              <div className="segmented small" role="radiogroup" aria-label="Mode de saisie">
                <button role="radio" aria-checked={mode === 'trous'} className={mode === 'trous' ? 'on' : ''} onClick={() => setMode('trous')}>
                  À trous
                </button>
                <button role="radio" aria-checked={mode === 'libre'} className={mode === 'libre' ? 'on' : ''} onClick={() => setMode('libre')}>
                  Libre (palette)
                </button>
              </div>
              {mode === 'trous' ? (
                <TemplateEditor t={a.template} blanks={ss.blanks} bad={bad} onChange={(b) => update({ blanks: b, stale: true })} onSubmit={submit} />
              ) : (
                <>
                  <div className="eq-editor" tabIndex={0} onKeyDown={onEditorKey} role="textbox" aria-label="Équation">
                    <EquationView tokens={ss.tokens} bad={bad} circuit={circuit} onHover={setHover} />
                    <span className="caret" />
                  </div>
                  <div className="palette">
                    {vars.map((v) => (
                      <button key={v} onClick={() => press({ t: 'var', v })}>
                        <Tex src={lvar(v)} />
                      </button>
                    ))}
                    {(['+', '−', '×', '÷', '=', '(', ')'] as const).map((o) => (
                      <button key={o} onClick={() => press({ t: 'op', v: o })}>
                        {o}
                      </button>
                    ))}
                    <button onClick={() => update({ tokens: backspace(ss.tokens), stale: true })} aria-label="Effacer le dernier">
                      ⌫
                    </button>
                    <button onClick={() => update({ tokens: [], stale: true })}>Effacer</button>
                  </div>
                  <div className="palette values">
                    {Object.entries(session.elements).map(([ref, el]) => (
                      <button
                        key={ref}
                        onClick={() => update({ tokens: appendTokens(ss.tokens, tokensForElement(session, step, ref)), stale: true })}
                        onMouseEnter={() => setHover(ref)}
                        onMouseLeave={() => setHover(null)}
                      >
                        {ref} <Tex src={el.latex} />
                      </button>
                    ))}
                  </div>
                  <div className="palette pad">
                    {pad.map((d) => (
                      <button key={d} onClick={() => update({ tokens: pushDigit(ss.tokens, d), stale: true })}>
                        {d}
                      </button>
                    ))}
                    {(['Ω', 'kΩ', 'V', 'mA', 'A'] as const).map((u) => (
                      <button key={u} onClick={() => press({ t: 'unit', v: u })}>
                        {u}
                      </button>
                    ))}
                  </div>
                  <p className="muted small-text kbd-hints">Clavier : i1 → i₁, o → Ω, k → kΩ, * → ×, virgule ou point, Entrée pour vérifier.</p>
                </>
              )}
            </>
          )}

          {a.kind === 'value' && (
            <>
              <div className="value-field">
                <Tex src={`${a.symbol.replace(/\(([^)]*)\)/, '_{\\mathrm{$1}}').replace(/^([A-Za-z])(\d|TH|eq)$/, '$1_{$2}')} =`} />
                <input
                  inputMode="decimal"
                  value={ss.text}
                  disabled={ss.status !== 'todo'}
                  onChange={(e) => update({ text: e.target.value, stale: true })}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                  aria-label={`Valeur de ${a.symbol}`}
                  placeholder="valeur"
                />
                <select value={ss.unit} onChange={(e) => update({ unit: e.target.value, stale: true })} aria-label="Unité" disabled={ss.status !== 'todo'}>
                  {UNIT_OPTIONS[a.unit].map(([u]) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </div>
              <div className="palette pad">
                {[...pad, '−'].map((d) => (
                  <button key={d} disabled={ss.status !== 'todo'} onClick={() => update({ text: ss.text + (d === '−' ? '-' : d), stale: true })}>
                    {d}
                  </button>
                ))}
                <button disabled={ss.status !== 'todo'} onClick={() => update({ text: ss.text.slice(0, -1), stale: true })} aria-label="Effacer le dernier">
                  ⌫
                </button>
              </div>
              <p className="muted small-text">Tu peux taper un calcul (« 5/3300 ») ou une unité (« 1,5 mA ») : elle remplace celle du menu.</p>
            </>
          )}

          {a.kind === 'choice' && (
            <div className="choices">
              {a.options.map((o, i) => (
                <button key={i} className={ss.choice === i ? 'on' : ''} disabled={ss.status !== 'todo'} onClick={() => update({ choice: i, stale: true })}>
                  {o}
                </button>
              ))}
            </div>
          )}

          <div className="tutor-actions">
            {ss.status === 'todo' ? (
              <>
                <button className="primary" onClick={submit}>
                  Vérifier
                </button>
                <button onClick={nextHint}>{['Un indice', 'La formule', 'Voir la solution'][ss.hint] ?? 'Voir la solution'}</button>
              </>
            ) : index < session.steps.length - 1 ? (
              <button className="primary" onClick={goNext}>
                Étape suivante →
              </button>
            ) : null}
            {onClose && (
              <button className="small" onClick={onClose}>
                Fermer
              </button>
            )}
          </div>
          {/* Place toujours réservée : le bouton « Vérifier » ne bouge pas quand le message apparaît ou change. */}
          <div className="tutor-feedback-slot" aria-live="polite">
            {ss.result && (
              <div className={`tutor-feedback ${ss.result.ok ? 'ok' : 'ko'}${ss.stale ? ' stale' : ''}`}>
                {ss.result.message}
                {ss.stale && !ss.result.ok && <span className="stale-note"> (réponse modifiée : clique sur « Vérifier »)</span>}
              </div>
            )}
          </div>
          {ss.status !== 'todo' && (
            <div className="tutor-solution">
              <Tex src={step.latex} display />
              <p className="muted small-text">{step.explanation}</p>
            </div>
          )}

          {ss.hint > 0 && (
            <div className="tutor-hints">
              {step.hints.slice(0, ss.hint).map((h, i) => (
                <p key={i}>
                  <b>{['Piste', 'Formule', 'Solution'][i]} :</b> <Mixed text={h} />
                  {i === 2 && step.details && step.details.length > 0 && (
                    <ul className="tutor-details">
                      {step.details.map((d, j) => (
                        <li key={j}>
                          <Mixed text={d} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {i === 1 && step.formula && (
                    <button
                      className="link"
                      onClick={() => {
                        setFormula(step.formula ?? null);
                        setFormulasOpen(true);
                      }}
                    >
                      (voir la fiche)
                    </button>
                  )}
                </p>
              ))}
            </div>
          )}

        </div>

        {done && (
          <div className="card tutor-recap">
            <h3>Récapitulatif</h3>
            <p>
              {states.filter((s) => s.status === 'ok').length} étape(s) réussie(s) sans aide sur {states.length}
              {states.some((s) => s.status === 'aided') ? ` ; ${states.filter((s) => s.status === 'aided').length} aidée(s).` : ' : bravo, aucune aide de niveau 3 !'}
            </p>
            <div className="recap-values">
              {session.final.map((f) => (
                <Tex key={f.name} src={`${lvar(f.name)} = ${lq(f.value, f.unit)}`} display />
              ))}
            </div>
            <div className="tutor-actions">
              {otherMethods.map((m) => (
                <button key={m.method} className="primary" onClick={() => onOtherMethod?.(m.method)}>
                  Refaire avec une autre méthode : {m.label}
                </button>
              ))}
              <button onClick={restart}>Recommencer</button>
            </div>
          </div>
        )}
      </div>
      {formulasOpen && <FormulaCards focus={formula} onFocus={setFormula} onClose={() => setFormulasOpen(false)} />}
    </div>
  );
}
