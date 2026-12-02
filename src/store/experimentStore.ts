/**
 * Expérience en cours : labo, manipulation, vérification du montage, incidents
 * et correction des réponses du carnet.
 */

import { create } from 'zustand';
import {
  computeExpectation,
  evaluateMeasure,
  expectationAbsoluteTolerance,
  maximumInterval,
  plottedPoints,
  type RecordedMeasure,
} from '../engine/evaluation';
import type {
  CompetenceId,
  Lab,
  Manipulation,
  MeasureQuestion,
  NumericQuestion,
  QcmQuestion,
  Quantity,
  SeriesQuestion,
} from '../engine/experiment';
import { linearRegression } from '../engine/linalg';
import { formatSI, parseNumber } from '../engine/notation';
import { circuitCableCount, minimumCables } from '../engine/assembly';
import { compareTopology } from '../engine/topology';
import { firstViolation } from '../engine/constraints';
import { TRAINING_LAB_ID } from '../engine/trainingLab';
import { LABS } from '../levels';
import { benchKey, flushBenchSave, useBenchStore } from './benchStore';
import { loadSession, saveSession } from './benchPersistence';
import { useCompetenceStore } from './competenceStore';
import { answerKey, isAssisted, useNotebookStore, type AnswerState } from './notebookStore';
import { toast } from './toastStore';
import { useTrainingStore } from './trainingStore';

/** Incidents d'une manipulation ; `error` = erreur de mesure laissée faire puis expliquée (voltmètre en série…). */
export type IncidentKind = 'fuse' | 'cutout' | 'bulb' | 'error';
export type Incidents = Record<IncidentKind, number>;

interface ExperimentState {
  view: 'menu' | 'lab' | 'training';
  labId: string | null;
  /** Labo construit à la volée (mode entraînement, sous-mode labo). */
  dynamicLab: Lab | null;
  manipIndex: number;
  lastVerification: { ok: boolean; messages: string[] } | null;
  verifiedSignature: string | null;
  verifyAttempts: Record<string, number>;
  incidents: Record<string, Incidents>;

  openLab: (id: string) => void;
  openDynamicLab: (lab: Lab) => void;
  openTraining: () => void;
  backToMenu: () => void;
  /** Recommencer la manipulation : paillasse vide, réponses et vérification effacées. */
  restartManip: () => void;
  setManip: (index: number) => void;
  verify: () => void;
  invalidateVerification: () => void;
  recordIncident: (kind: IncidentKind) => void;

  submitMeasure: (q: MeasureQuestion, input: string) => void;
  submitQcm: (q: QcmQuestion, choice: number) => void;
  submitNumeric: (q: NumericQuestion, input: string) => void;
  addSeriesPoint: (q: SeriesQuestion, xText: string, yText: string) => void;
  submitSlope: (q: SeriesQuestion, input: string) => void;
}

export function currentLab(): Lab | undefined {
  const { labId, dynamicLab } = useExperimentStore.getState();
  if (dynamicLab && dynamicLab.id === labId) return dynamicLab;
  return LABS.find((l) => l.id === labId);
}

export function currentManip(): Manipulation | undefined {
  const lab = currentLab();
  return lab?.manipulations[useExperimentStore.getState().manipIndex];
}

const manipKey = (lab: Lab, manip: Manipulation) => `${lab.id}/${manip.id}`;

/** Nombre de montages validés du premier coup exigés pour la compétence « montage ». */
export const MONTAGE_REQUIRED = 3;

/** Montages validés du premier coup, tous labos confondus (une manipulation compte une fois). */
export function countFirstTryMontages(): number {
  return Object.values(useCompetenceStore.getState().labs).reduce((n, l) => n + l.verifiedFirstTry.length, 0);
}

/**
 * Paillasse de la manipulation courante : sa sauvegarde, sinon une paillasse
 * vide. Chaque manipulation (et chaque exercice d'entraînement) a la sienne.
 */
function restoreBench(): boolean {
  const key = benchKey();
  const bench = useBenchStore.getState();
  if (key && bench.restore(key)) return true;
  const initial = currentManip()?.initialBench;
  if (initial) bench.loadSnapshot(initial);
  else bench.loadEmpty();
  return false;
}

/** Restaure la position du joueur et sa paillasse au chargement de la page. */
export function restoreSession(): void {
  const s = loadSession();
  if (!s) return;
  const labExists = s.dynamicLab?.id === s.labId || LABS.some((l) => l.id === s.labId);
  if (s.view === 'lab' && s.labId && labExists) {
    useExperimentStore.setState({ view: 'lab', labId: s.labId, dynamicLab: s.dynamicLab, manipIndex: s.manipIndex });
    if (!currentManip()) useExperimentStore.setState({ manipIndex: 0 });
    restoreBench();
  } else if (s.view === 'training') {
    useExperimentStore.setState({ view: 'training', dynamicLab: s.dynamicLab });
  }
}
const noIncidents = (): Incidents => ({ fuse: 0, cutout: 0, bulb: 0, error: 0 });

function competenceOf(q: Quantity): CompetenceId {
  if (q.kind === 'current-through') return 'courant';
  if (q.kind === 'resistance-of' || q.kind === 'resistance-between') return 'resistance';
  return 'tension';
}

const COMPETENCE_LABEL: Record<CompetenceId, string> = {
  courant: 'Mesurer un courant',
  tension: 'Mesurer une tension',
  resistance: 'Mesurer une résistance',
  montage: 'Monter en autonomie',
  comprendre: 'Comprendre',
};

/** Réponse juste du premier coup à une question « pourquoi » ou une prédiction : compétence « Comprendre ». */
export function recordUnderstanding(key: string): void {
  if (useCompetenceStore.getState().recordUnderstanding(key)) toast('success', `Compétence obtenue : ${COMPETENCE_LABEL.comprendre} !`);
}

/** Mesures validées du labo (pour les calculs) : `qid` (manipulation courante) et `manip/qid`. */
function recordedMeasures(lab: Lab, manip: Manipulation): Map<string, RecordedMeasure> {
  const answers = useNotebookStore.getState().answers;
  const out = new Map<string, RecordedMeasure>();
  for (const m of lab.manipulations) {
    for (const q of m.questions) {
      const a = answers[answerKey(lab.id, m.id, q.id)];
      if (a?.status !== 'correct' || !a.recorded) continue;
      out.set(`${m.id}/${q.id}`, a.recorded);
      if (m.id === manip.id) out.set(q.id, a.recorded);
    }
  }
  return out;
}

function seriesPoints(lab: Lab, manip: Manipulation): Map<string, { x: number; y: number }[]> {
  const series = useNotebookStore.getState().series;
  const out = new Map<string, { x: number; y: number }[]>();
  for (const q of manip.questions) {
    if (q.type !== 'series') continue;
    const s = series[answerKey(lab.id, manip.id, q.id)];
    out.set(q.id, (s?.points ?? []).map((p) => ({ x: p.x.value, y: p.y.value })));
  }
  return out;
}

/** Une question est-elle terminée ? */
export function questionDone(lab: Lab, manip: Manipulation, qid: string): boolean {
  const q = manip.questions.find((x) => x.id === qid);
  if (!q) return false;
  const key = answerKey(lab.id, manip.id, q.id);
  const nb = useNotebookStore.getState();
  if (q.type === 'series') {
    const s = nb.series[key];
    const enough = (s?.points.length ?? 0) >= q.minPoints;
    return q.analysis !== 'none' ? enough && s?.slope?.status === 'correct' : enough;
  }
  return nb.answers[key]?.status === 'correct';
}

function checkCompletion(lab: Lab, manip: Manipulation): void {
  if (manip.questions.length === 0) return;
  if (manip.questions.every((q) => questionDone(lab, manip, q.id))) {
    const already = useCompetenceStore.getState().labs[lab.id]?.completed.includes(manip.id);
    useCompetenceStore.getState().markCompleted(lab.id, manip.id);
    if (lab.id === TRAINING_LAB_ID) useTrainingStore.getState().recordLabSuccess(manip.id);
    if (!already) toast('success', `Manipulation « ${manip.title} » terminée !`);
  }
}

/** Vérifie la condition d'état imposée par une question (interrupteur ouvert…). */
function requirementProblem(q: MeasureQuestion, manip: Manipulation): string | null {
  if (!q.requires) return null;
  const bench = useBenchStore.getState();
  const topo = compareTopology(manip.schema, bench.graph);
  const comp = manip.schema.components.find((c) => c.id === q.requires?.component);
  const partId = topo.mapping?.components.get(q.requires.component);
  const part =
    bench.parts.find((p) => p.id === partId) ??
    bench.parts.find((p) => (comp?.type === 'switch' && p.type === 'switch') || (comp?.type === 'bulb' && p.type === 'bulb'));
  if (!part) return `Le composant ${q.requires.component} est introuvable sur la paillasse.`;
  const label = comp?.label ?? q.requires.component;
  switch (q.requires.state) {
    case 'open':
      return part.type === 'switch' && part.closed ? `Pour cette mesure, l’interrupteur ${label} doit être ouvert.` : null;
    case 'closed':
      return part.type === 'switch' && !part.closed ? `Pour cette mesure, l’interrupteur ${label} doit être fermé.` : null;
    case 'unscrewed':
      return part.type === 'bulb' && part.screwed ? `Pour cette mesure, l’ampoule ${label} doit être dévissée.` : null;
    case 'screwed':
      return part.type === 'bulb' && !part.screwed ? `Pour cette mesure, l’ampoule ${label} doit être vissée.` : null;
  }
}

export const useExperimentStore = create<ExperimentState>()((set, get) => {
  const context = () => {
    const lab = currentLab();
    const manip = currentManip();
    return lab && manip ? { lab, manip } : null;
  };

  const runMeasure = (q: MeasureQuestion, input: string, manip: Manipulation) => {
    const bench = useBenchStore.getState();
    const topo = compareTopology(manip.schema, bench.graph);
    return evaluateMeasure(q, input, manip.schema, topo.mapping ?? null, bench.graph, bench.sim.readings, bench.parts, bench.sim.solution);
  };

  return {
    view: 'menu',
    labId: null,
    dynamicLab: null,
    manipIndex: 0,
    lastVerification: null,
    verifiedSignature: null,
    verifyAttempts: {},
    incidents: {},

    openLab: (id) => {
      flushBenchSave();
      set({ view: 'lab', labId: id, manipIndex: 0, lastVerification: null, verifiedSignature: null });
      restoreBench();
    },
    openDynamicLab: (lab) => {
      flushBenchSave();
      set({ view: 'lab', labId: lab.id, dynamicLab: lab, manipIndex: 0, lastVerification: null, verifiedSignature: null });
      restoreBench();
    },
    restartManip: () => {
      const ctx = context();
      const key = benchKey();
      if (!ctx || !key) return;
      useBenchStore.getState().resetFor(key);
      // Dépannage : on retrouve le montage en panne de départ.
      if (ctx.manip.initialBench) useBenchStore.getState().loadSnapshot(ctx.manip.initialBench);
      useNotebookStore.getState().clearManip(ctx.lab.id, ctx.manip.id);
      set({ lastVerification: null, verifiedSignature: null });
    },
    openTraining: () => set({ view: 'training' }),
    backToMenu: () => set((s) => ({ view: s.view === 'lab' && s.labId === TRAINING_LAB_ID ? 'training' : 'menu' })),
    setManip: (index) => {
      flushBenchSave();
      set({ manipIndex: index, lastVerification: null, verifiedSignature: null });
      // Paillasse sauvegardée de cette manipulation, sinon paillasse vide.
      restoreBench();
    },

    verify: () => {
      const ctx = context();
      if (!ctx) return;
      const { lab, manip } = ctx;
      const key = manipKey(lab, manip);
      const attempts = (get().verifyAttempts[key] ?? 0) + 1;
      const bench = useBenchStore.getState();
      const topo = compareTopology(manip.schema, bench.graph);
      // Contraintes propres à la manipulation (ex. 0d : bornes partagées ou non), en plus des nœuds.
      const violation = topo.ok ? firstViolation(manip.schema, manip.constraints, bench.parts, bench.cables) : null;
      const res = violation ? { ok: false, messages: [violation.message] } : topo;
      // Défi « moins de câbles » : score du joueur et minimum possible.
      const messages = [...res.messages];
      if (res.ok && manip.challenge === 'min-cables') {
        const n = circuitCableCount(bench.parts, bench.cables);
        const best = minimumCables(manip.schema);
        messages.push(
          n <= best
            ? `Défi réussi : ${n} câble${n > 1 ? 's' : ''}, c’est le minimum possible !`
            : `Défi : ${n} câbles. Le minimum possible est ${best} : fais partager des bornes aux composants pour économiser des câbles.`,
        );
      }
      set((s) => ({
        verifyAttempts: { ...s.verifyAttempts, [key]: attempts },
        lastVerification: { ok: res.ok, messages },
        verifiedSignature: res.ok ? bench.signature : null,
      }));
      if (!res.ok) return;
      // Montage réalisé avec l'aide (étape suivante / montage automatique) : il ne compte pas pour la compétence « montage ».
      const assisted = isAssisted(lab.id, manip.id);
      const firstTry = attempts === 1 && !assisted;
      const comp = useCompetenceStore.getState();
      comp.markVerified(lab.id, manip.id, firstTry);
      toast(
        'success',
        assisted
          ? `Montage validé, réalisé avec l’aide : il ne compte pas pour la compétence « ${COMPETENCE_LABEL.montage} ».`
          : firstTry
            ? 'Montage validé du premier coup !'
            : 'Montage validé.',
      );
      // Compétence 4 : au moins 3 montages validés du premier coup, dans des manipulations différentes.
      const firstTries = countFirstTryMontages();
      if (firstTry && firstTries < MONTAGE_REQUIRED) {
        toast('info', `Montages validés du premier coup : ${firstTries}/${MONTAGE_REQUIRED} pour la compétence « ${COMPETENCE_LABEL.montage} ».`);
      }
      if (firstTries >= MONTAGE_REQUIRED) {
        if (comp.award('montage', `${firstTries} montages validés du premier coup (manipulations différentes)`)) {
          toast('success', `Compétence obtenue : ${COMPETENCE_LABEL.montage} !`);
        }
      }
    },

    invalidateVerification: () => set({ verifiedSignature: null, lastVerification: null }),

    recordIncident: (kind) => {
      const ctx = context();
      if (!ctx) return;
      const key = manipKey(ctx.lab, ctx.manip);
      set((s) => {
        const cur = s.incidents[key] ?? noIncidents();
        return { incidents: { ...s.incidents, [key]: { ...noIncidents(), ...cur, [kind]: (cur[kind] ?? 0) + 1 } } };
      });
    },

    submitMeasure: (q, input) => {
      const ctx = context();
      if (!ctx) return;
      const { lab, manip } = ctx;
      const key = answerKey(lab.id, manip.id, q.id);
      const nb = useNotebookStore.getState();
      const prev = nb.answers[key];
      if (prev?.status === 'correct') return;
      const req = requirementProblem(q, manip);
      if (req) {
        nb.setAnswer(key, { status: prev?.status ?? 'pending', attempts: prev?.attempts ?? 0, input, feedback: [req] });
        return;
      }
      const ev = runMeasure(q, input, manip);
      const attempts = (prev?.attempts ?? 0) + 1;
      const answer: AnswerState = {
        status: ev.ok ? 'correct' : 'wrong',
        attempts,
        input,
        feedback: ev.messages,
        recorded: ev.ok && ev.parsed ? { value: ev.parsed.value, uncertainty: ev.parsed.uncertainty } : undefined,
      };
      nb.setAnswer(key, answer);
      if (!ev.ok) return;
      const incidents = get().incidents[manipKey(lab, manip)] ?? noIncidents();
      const clean = incidents.fuse + incidents.cutout + incidents.bulb + (incidents.error ?? 0) === 0;
      if (attempts === 1 && ev.adequateRange && clean) {
        const c = competenceOf(q.quantity);
        if (useCompetenceStore.getState().award(c, `${lab.title} — ${q.prompt}`)) {
          toast('success', `Compétence obtenue : ${COMPETENCE_LABEL[c]} !`);
        }
      }
      checkCompletion(lab, manip);
    },

    submitQcm: (q, choice) => {
      const ctx = context();
      if (!ctx) return;
      const { lab, manip } = ctx;
      const key = answerKey(lab.id, manip.id, q.id);
      const nb = useNotebookStore.getState();
      const prev = nb.answers[key];
      if (prev?.status === 'correct') return;
      const ok = choice === q.answer;
      const attempts = (prev?.attempts ?? 0) + 1;
      // Question « pourquoi » : l'explication s'affiche toujours, bonne ou mauvaise réponse.
      const feedback = q.why
        ? ok
          ? ['Bonne réponse.', q.explanation]
          : [`Ce n’est pas la bonne réponse. La bonne réponse : « ${q.choices[q.answer]} ».`, q.explanation]
        : ok
          ? ['Bonne réponse.', q.explanation]
          : ['Ce n’est pas la bonne réponse. Réfléchis encore (ou fais l’expérience !).'];
      nb.setAnswer(key, { status: ok ? 'correct' : 'wrong', attempts, input: String(choice), choice, feedback });
      if (ok && q.why && attempts === 1) recordUnderstanding(key);
      if (ok) checkCompletion(lab, manip);
    },

    submitNumeric: (q, input) => {
      const ctx = context();
      if (!ctx) return;
      const { lab, manip } = ctx;
      const key = answerKey(lab.id, manip.id, q.id);
      const nb = useNotebookStore.getState();
      const prev = nb.answers[key];
      if (prev?.status === 'correct') return;
      const measures = recordedMeasures(lab, manip);
      const expected = computeExpectation(q.expected, measures, seriesPoints(lab, manip));
      const absTol = expectationAbsoluteTolerance(q.expected, measures);
      const parsed = parseNumber(input);
      let feedback: string[];
      let ok = false;
      if (expected === null) {
        feedback = ['Il faut d’abord valider les mesures nécessaires à ce calcul.'];
      } else if (!parsed) {
        feedback = [`Écris un nombre suivi de l’unité (${q.unit}).`];
      } else {
        if (absTol !== null) {
          // Somme algébrique : l'écart toléré est la somme des incertitudes des termes.
          const tol = Math.max(absTol, 1e-12) + Math.abs(expected) * q.tolerance;
          ok = Math.abs(parsed.value - expected) <= tol;
          const zero = q.expected.kind === 'sum' && q.expected.zero;
          feedback = ok
            ? [
                'Calcul correct.',
                ...(zero
                  ? [
                      Math.abs(expected) <= absTol
                        ? `|Σ| = ${formatSI(Math.abs(expected), q.unit)} ≤ ΣΔX = ${formatSI(absTol, q.unit)} : la somme est nulle aux erreurs de mesure près.`
                        : `|Σ| = ${formatSI(Math.abs(expected), q.unit)} dépasse ΣΔX = ${formatSI(absTol, q.unit)} : vérifie les signes de tes mesures.`,
                    ]
                  : []),
                ...(q.explanation ? [q.explanation] : []),
              ]
            : [`Ce n’est pas la somme algébrique de tes mesures (attention aux signes et aux unités).`];
        } else {
          const err = expected === 0 ? Math.abs(parsed.value) : Math.abs(parsed.value - expected) / Math.abs(expected);
          ok = err <= q.tolerance;
          feedback = ok
            ? ['Calcul correct.', ...(q.explanation ? [q.explanation] : [])]
            : [`Valeur incorrecte (écart de ${(err * 100).toFixed(1)} %, tolérance ${(q.tolerance * 100).toFixed(0)} %). Vérifie ton calcul et tes unités.`];
        }
      }
      nb.setAnswer(key, {
        status: expected === null ? (prev?.status ?? 'pending') : ok ? 'correct' : 'wrong',
        attempts: (prev?.attempts ?? 0) + (expected === null ? 0 : 1),
        input,
        feedback,
        recorded: ok && parsed ? { value: parsed.value, uncertainty: 0 } : undefined,
      });
      if (ok) checkCompletion(lab, manip);
    },

    addSeriesPoint: (q, xText, yText) => {
      const ctx = context();
      if (!ctx) return;
      const { lab, manip } = ctx;
      const key = answerKey(lab.id, manip.id, q.id);
      const nb = useNotebookStore.getState();
      const asQuestion = (axis: SeriesQuestion['x']): MeasureQuestion => ({
        type: 'measure',
        id: `${q.id}:${axis.symbol}`,
        prompt: axis.label,
        quantity: axis.quantity,
        unit: axis.unit,
      });
      const ex = runMeasure(asQuestion(q.x), xText, manip);
      const ey = runMeasure(asQuestion(q.y), yText, manip);
      if (!ex.ok || !ey.ok || !ex.parsed || !ey.parsed) {
        nb.setSeriesFeedback(key, [
          ...(ex.ok ? [] : ex.messages.map((m) => `${q.x.symbol} : ${m}`)),
          ...(ey.ok ? [] : ey.messages.map((m) => `${q.y.symbol} : ${m}`)),
        ]);
        return;
      }
      const points = nb.series[key]?.points ?? [];
      const x = ex.parsed;
      if (points.some((p) => Math.abs(p.x.value - x.value) <= Math.max(p.x.uncertainty, x.uncertainty))) {
        nb.setSeriesFeedback(key, ['Ce point est déjà dans le tableau : modifie le réglage (potentiomètre, tension…) avant de noter un nouveau point.']);
        return;
      }
      nb.addPoint(key, {
        x: { value: x.value, uncertainty: x.uncertainty },
        y: { value: ey.parsed.value, uncertainty: ey.parsed.uncertainty },
        xText,
        yText,
      });
      nb.setSeriesFeedback(key, [`Point ajouté (${points.length + 1}/${q.minPoints}).`]);
      checkCompletion(lab, manip);
    },

    submitSlope: (q, input) => {
      const ctx = context();
      if (!ctx) return;
      const { lab, manip } = ctx;
      const key = answerKey(lab.id, manip.id, q.id);
      const nb = useNotebookStore.getState();
      const pts = (nb.series[key]?.points ?? []).map((p) => ({ x: p.x.value, y: p.y.value }));
      const prev = nb.series[key]?.slope;
      if (pts.length < q.minPoints) {
        nb.setSlope(key, { status: 'pending', attempts: prev?.attempts ?? 0, input, feedback: [`Il faut au moins ${q.minPoints} points.`] });
        return;
      }
      const parsed = parseNumber(input);
      if (q.analysis === 'maximum') {
        const plotted = plottedPoints(pts, q.transform);
        const max = maximumInterval(plotted);
        if (!max) {
          nb.setSlope(key, {
            status: 'pending',
            attempts: prev?.attempts ?? 0,
            input,
            feedback: ['Le maximum n’est pas encadré : ajoute des points de part et d’autre du point le plus haut.'],
          });
          return;
        }
        const ok = parsed !== null && parsed.value >= max.lo && parsed.value <= max.hi;
        nb.setSlope(key, {
          status: ok ? 'correct' : 'wrong',
          attempts: (prev?.attempts ?? 0) + 1,
          input,
          feedback: ok
            ? [`Correct : d’après ton tableau, le maximum se situe entre ${formatSI(max.lo, q.slopeUnit ?? '')} et ${formatSI(max.hi, q.slopeUnit ?? '')}.`]
            : ['Lis sur ton graphique l’abscisse du point le plus haut de la courbe (avec son unité).'],
        });
        if (ok) checkCompletion(lab, manip);
        return;
      }
      const reg = linearRegression(pts);
      if (!reg || !parsed) {
        nb.setSlope(key, { status: 'wrong', attempts: (prev?.attempts ?? 0) + 1, input, feedback: [`Écris la pente avec son unité (${q.slopeUnit ?? ''}).`] });
        return;
      }
      const err = Math.abs(parsed.value - reg.slope) / Math.abs(reg.slope);
      const ok = err <= 0.03;
      nb.setSlope(key, {
        status: ok ? 'correct' : 'wrong',
        attempts: (prev?.attempts ?? 0) + 1,
        input,
        feedback: ok
          ? [`Pente correcte : la régression donne ${formatSI(reg.slope, q.slopeUnit ?? '')} (r² = ${reg.r2.toFixed(4)}).`]
          : ['Ce n’est pas la pente de la droite de régression de tes points. Pente = ΔY/ΔX, attention aux unités (mA → A).'],
      });
      if (ok) checkCompletion(lab, manip);
    },
  };
});

// Position du joueur sauvegardée à chaque changement (restaurée au rechargement).
useExperimentStore.subscribe((s, prev) => {
  if (s.view === prev.view && s.labId === prev.labId && s.manipIndex === prev.manipIndex && s.dynamicLab === prev.dynamicLab) return;
  saveSession({ view: s.view, labId: s.labId, manipIndex: s.manipIndex, dynamicLab: s.dynamicLab });
});
