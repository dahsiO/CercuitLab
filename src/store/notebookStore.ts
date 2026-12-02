/**
 * Carnet de labo : réponses saisies et séries de mesures, sauvegardées dans
 * localStorage. Les clés sont `${labId}/${manipId}/${questionId}`.
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { RecordedMeasure } from '../engine/evaluation';

export type AnswerStatus = 'pending' | 'correct' | 'wrong';

export interface AnswerState {
  status: AnswerStatus;
  attempts: number;
  input: string;
  feedback: string[];
  /** Mesure validée (SI), pour les calculs suivants. */
  recorded?: RecordedMeasure;
  choice?: number;
}

export interface SeriesPoint {
  x: RecordedMeasure;
  y: RecordedMeasure;
  xText: string;
  yText: string;
}

export interface SeriesState {
  points: SeriesPoint[];
  feedback: string[];
  slope?: AnswerState;
}

/** Aides au montage utilisées pour une manipulation. */
export interface AidCount {
  hint: number;
  step: number;
  auto: number;
}
export type AidKind = keyof AidCount;

interface NotebookState {
  answers: Record<string, AnswerState>;
  series: Record<string, SeriesState>;
  /** Aides au montage par manipulation (`${labId}/${manipId}`) ; conservées quand on recommence la manipulation. */
  aids: Record<string, AidCount>;
  countAid: (manipKey: string, kind: AidKind) => void;
  /** Règles de la plaque déjà expliquées en version longue par l'aide au montage. */
  plateRulesSeen: string[];
  markRulesSeen: (rules: readonly string[]) => void;
  setAnswer: (key: string, a: AnswerState) => void;
  addPoint: (key: string, p: SeriesPoint) => void;
  removePoint: (key: string, index: number) => void;
  /** Efface les réponses et séries d'une manipulation. */
  clearManip: (labId: string, manipId: string) => void;
  setSeriesFeedback: (key: string, feedback: string[]) => void;
  setSlope: (key: string, a: AnswerState) => void;
  clearLab: (labId: string) => void;
  /** Prédictions « Prédis avant de mesurer » (`labId/manipId`). */
  predictions: Record<string, PredictionState>;
  setPrediction: (key: string, p: PredictionState) => void;
}

export interface PredictionState {
  choice: number;
  correct: boolean;
  /** Comparaison avec la réalité affichée. */
  revealed?: boolean;
}

export const answerKey = (labId: string, manipId: string, questionId: string) => `${labId}/${manipId}/${questionId}`;

const emptySeries = (): SeriesState => ({ points: [], feedback: [] });

/** L'étape suivante ou le montage automatique ont-ils été utilisés pour cette manipulation ? */
export function isAssisted(labId: string, manipId: string): boolean {
  const a = useNotebookStore.getState().aids[`${labId}/${manipId}`];
  return (a?.step ?? 0) + (a?.auto ?? 0) > 0;
}

export const useNotebookStore = create<NotebookState>()(
  persist(
    (set) => ({
      answers: {},
      series: {},
      aids: {},
      plateRulesSeen: [],
      predictions: {},
      setPrediction: (key, p) => set((s) => ({ predictions: { ...s.predictions, [key]: p } })),
      markRulesSeen: (rules) =>
        set((s) => (rules.every((r) => s.plateRulesSeen.includes(r)) ? s : { plateRulesSeen: [...new Set([...s.plateRulesSeen, ...rules])] })),
      countAid: (manipKey, kind) =>
        set((s) => {
          const cur = s.aids[manipKey] ?? { hint: 0, step: 0, auto: 0 };
          return { aids: { ...s.aids, [manipKey]: { ...cur, [kind]: cur[kind] + 1 } } };
        }),
      setAnswer: (key, a) => set((s) => ({ answers: { ...s.answers, [key]: a } })),
      addPoint: (key, p) =>
        set((s) => {
          const cur = s.series[key] ?? emptySeries();
          return { series: { ...s.series, [key]: { ...cur, points: [...cur.points, p] } } };
        }),
      removePoint: (key, index) =>
        set((s) => {
          const cur = s.series[key] ?? emptySeries();
          return { series: { ...s.series, [key]: { ...cur, points: cur.points.filter((_, i) => i !== index) } } };
        }),
      setSeriesFeedback: (key, feedback) =>
        set((s) => ({ series: { ...s.series, [key]: { ...(s.series[key] ?? emptySeries()), feedback } } })),
      setSlope: (key, a) => set((s) => ({ series: { ...s.series, [key]: { ...(s.series[key] ?? emptySeries()), slope: a } } })),
      clearManip: (labId, manipId) =>
        set((s) => {
          const prefix = `${labId}/${manipId}/`;
          return {
            answers: Object.fromEntries(Object.entries(s.answers).filter(([k]) => !k.startsWith(prefix))),
            series: Object.fromEntries(Object.entries(s.series).filter(([k]) => !k.startsWith(prefix))),
          };
        }),
      clearLab: (labId) =>
        set((s) => ({
          answers: Object.fromEntries(Object.entries(s.answers).filter(([k]) => !k.startsWith(`${labId}/`))),
          series: Object.fromEntries(Object.entries(s.series).filter(([k]) => !k.startsWith(`${labId}/`))),
        })),
    }),
    { name: 'circuitlab-notebook', storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);
