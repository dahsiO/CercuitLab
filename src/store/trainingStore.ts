/**
 * Mode entraînement : réglages, circuit courant, réponses et statistiques
 * (sauvegardées dans localStorage).
 */

import type { TutorMethod } from '../engine/tutor/types';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  checkCurrent,
  generateCircuit,
  METHODS,
  solveTraining,
  SYLLABUS,
  type AnswerVerdict,
  type Difficulty,
  type Method,
  type TrainingCircuit,
} from '../engine/training';

export type TrainingMode = 'calcul' | 'labo' | 'pasapas';
export type CurrentKey = 'i1' | 'i2' | 'i3';
export const CURRENT_KEYS: CurrentKey[] = ['i1', 'i2', 'i3'];

export interface TrainingStats {
  /** Circuits réussis (calcul) par méthode. */
  solved: Record<Method, number>;
  /** Circuits réussis du premier coup (calcul). */
  firstTry: number;
  /** Circuits tentés (calcul). */
  attempted: number;
  /** Circuits câblés et mesurés entièrement (labo). */
  labSolved: number;
  /** Tuteur pas à pas, par méthode (« labo » : questions de calcul des labos). */
  tutor?: Record<TutorMethod, TutorStats>;
}

export interface TutorStats {
  /** Étapes réussies sans aide. */
  stepsOk: number;
  /** Étapes résolues avec l'aide de niveau 3. */
  stepsAided: number;
  /** Tuteurs terminés. */
  finished: number;
  /** Tuteurs terminés sans aide de niveau 3. */
  finishedClean: number;
}

export const TUTOR_STAT_METHODS: TutorMethod[] = ['kirchhoff', 'superposition', 'thevenin', 'millman', 'labo'];
const emptyTutor = (): Record<TutorMethod, TutorStats> =>
  Object.fromEntries(TUTOR_STAT_METHODS.map((m) => [m, { stepsOk: 0, stepsAided: 0, finished: 0, finishedClean: 0 }])) as Record<TutorMethod, TutorStats>;
export const tutorStatsOf = (s: TrainingStats): Record<TutorMethod, TutorStats> => ({ ...emptyTutor(), ...(s.tutor ?? {}) });
const emptySolved = (): Record<Method, number> => Object.fromEntries(METHODS.map((m) => [m, 0])) as Record<Method, number>;
/** Compteurs « calcul » par méthode, complétés à 0 (anciennes sauvegardes sans Millman). */
export const solvedOf = (s: TrainingStats): Record<Method, number> => {
  const out = emptySolved();
  for (const m of METHODS) {
    const v = (s.solved as Partial<Record<Method, number>> | undefined)?.[m];
    if (typeof v === 'number' && Number.isFinite(v)) out[m] = v;
  }
  return out;
};

/** Complète des statistiques sauvegardées par une version antérieure (clés de méthode manquantes). */
export function normalizeStats(s: Partial<TrainingStats> | undefined): TrainingStats {
  const base = emptyStats();
  if (!s) return base;
  return {
    solved: solvedOf(s as TrainingStats),
    firstTry: s.firstTry ?? 0,
    attempted: s.attempted ?? 0,
    labSolved: s.labSolved ?? 0,
    tutor: tutorStatsOf(s as TrainingStats),
  };
}

const emptyStats = (): TrainingStats => ({
  solved: emptySolved(),
  firstTry: 0,
  attempted: 0,
  labSolved: 0,
  tutor: emptyTutor(),
});

interface TrainingState {
  mode: TrainingMode;
  difficulty: Difficulty;
  method: Method;
  seed: number;
  /** Exercice du syllabus choisi (prioritaire sur la graine). */
  syllabusRef: string | null;
  inputs: Record<CurrentKey, string>;
  verdicts: Partial<Record<CurrentKey, AnswerVerdict>>;
  attempts: number;
  solved: boolean;
  showCorrection: boolean;
  /** Circuits labo déjà comptés dans les statistiques. */
  labCounted: string[];
  stats: TrainingStats;

  setMode: (m: TrainingMode) => void;
  setDifficulty: (d: Difficulty) => void;
  setMethod: (m: Method) => void;
  newCircuit: () => void;
  loadSyllabus: (ref: string) => void;
  setInput: (k: CurrentKey, text: string) => void;
  check: () => void;
  setShowCorrection: (v: boolean) => void;
  recordLabSuccess: (circuitId: string) => void;
  /** Étape du tuteur terminée (sans aide, ou avec l'aide de niveau 3). */
  recordTutorStep: (method: TutorMethod, aided: boolean) => void;
  /** Tuteur terminé ; `clean` = sans aide de niveau 3. */
  recordTutorFinish: (method: TutorMethod, clean: boolean) => void;
  resetStats: () => void;
}

const freshAnswers = () => ({
  inputs: { i1: '', i2: '', i3: '' },
  verdicts: {},
  attempts: 0,
  solved: false,
  showCorrection: false,
});

const randomSeed = () => Math.floor(Math.random() * 1e9);

/** Circuit actuellement proposé. */
export function trainingCircuit(s: Pick<TrainingState, 'mode' | 'difficulty' | 'seed' | 'syllabusRef'>): TrainingCircuit {
  const ex = s.syllabusRef ? SYLLABUS.find((x) => x.ref === s.syllabusRef) : undefined;
  if (ex) return ex.circuit;
  return generateCircuit(s.seed, s.difficulty, { twoSourcesOnly: s.mode === 'labo' });
}

export const useTrainingStore = create<TrainingState>()(
  persist(
    (set, get) => ({
      mode: 'calcul',
      difficulty: 'facile',
      method: 'kirchhoff',
      seed: randomSeed(),
      syllabusRef: null,
      ...freshAnswers(),
      labCounted: [],
      stats: emptyStats(),

      setMode: (mode) => set({ mode, ...freshAnswers() }),
      setDifficulty: (difficulty) => set({ difficulty, syllabusRef: null, seed: randomSeed(), ...freshAnswers() }),
      setMethod: (method) => set({ method }),
      newCircuit: () => set({ seed: randomSeed(), syllabusRef: null, ...freshAnswers() }),
      loadSyllabus: (ref) => set({ syllabusRef: ref, ...freshAnswers() }),
      setInput: (k, text) => set((s) => ({ inputs: { ...s.inputs, [k]: text } })),
      check: () => {
        const s = get();
        if (s.solved) return;
        const sol = solveTraining(trainingCircuit(s));
        const verdicts: Partial<Record<CurrentKey, AnswerVerdict>> = {};
        for (const k of CURRENT_KEYS) verdicts[k] = checkCurrent(s.inputs[k], sol[k]);
        if (CURRENT_KEYS.some((k) => verdicts[k] === 'invalid')) {
          set({ verdicts });
          return;
        }
        const attempts = s.attempts + 1;
        const solved = CURRENT_KEYS.every((k) => verdicts[k] === 'ok');
        const stats = { ...s.stats, solved: solvedOf(s.stats) };
        if (attempts === 1) stats.attempted += 1;
        if (solved) {
          stats.solved[s.method] += 1;
          if (attempts === 1) stats.firstTry += 1;
        }
        set({ verdicts, attempts, solved, stats });
      },
      setShowCorrection: (v) => set({ showCorrection: v }),
      recordLabSuccess: (circuitId) => {
        if (get().labCounted.includes(circuitId)) return;
        set((s) => ({ labCounted: [...s.labCounted, circuitId], stats: { ...s.stats, labSolved: s.stats.labSolved + 1 } }));
      },
      recordTutorStep: (method, aided) =>
        set((s) => {
          const tutor = tutorStatsOf(s.stats);
          const t = { ...tutor[method] };
          if (aided) t.stepsAided += 1;
          else t.stepsOk += 1;
          return { stats: { ...s.stats, tutor: { ...tutor, [method]: t } } };
        }),
      recordTutorFinish: (method, clean) =>
        set((s) => {
          const tutor = tutorStatsOf(s.stats);
          const t = { ...tutor[method], finished: tutor[method].finished + 1, finishedClean: tutor[method].finishedClean + (clean ? 1 : 0) };
          return { stats: { ...s.stats, tutor: { ...tutor, [method]: t } } };
        }),
      resetStats: () => set({ stats: emptyStats(), labCounted: [] }),
    }),
    {
      name: 'circuitlab-training',
      storage: createJSONStorage(() => localStorage),
      version: 2,
      // v1 → v2 : ajout de la méthode de Millman (compteurs à 0).
      migrate: (persisted) => {
        const p = (persisted ?? {}) as Partial<TrainingState>;
        return { ...p, stats: normalizeStats(p.stats) } as TrainingState;
      },
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<TrainingState>;
        return { ...current, ...p, stats: normalizeStats(p.stats) };
      },
    },
  ),
);
