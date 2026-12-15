/**
 * Méthode de Millman : calcul (VN et courants) comparé au solveur MNA et à la
 * correction de Kirchhoff, correction détaillée, tuteur pas à pas (erreurs
 * ciblées) et compatibilité des statistiques sauvegardées.
 */

import { describe, expect, it, vi } from 'vitest';

const memory = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: (i: number) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size;
  },
});

import { mulberry32 } from './rng';
import { solveCircuit } from './solver';
import {
  correction,
  generateCircuit,
  kirchhoffCorrection,
  METHODS,
  millmanApplicable,
  millmanCorrection,
  millmanValues,
  SYLLABUS,
  trainingNetlist,
  type Difficulty,
  type TrainingCircuit,
} from './training';
import { checkValue } from './tutor/checker';
import { circuitSession } from './tutor/circuitTutor';
import type { TutorStep } from './tutor/types';
import { normalizeStats, solvedOf, TUTOR_STAT_METHODS, tutorStatsOf, type TrainingStats } from '../store/trainingStore';

const close = (a: number, b: number, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-9);

function mna(c: TrainingCircuit) {
  const sol = solveCircuit({ elements: trainingNetlist(c) });
  const vn = (sol.nodeVoltage.get('N') ?? NaN) - (sol.nodeVoltage.get('M') ?? 0);
  return { v: vn, i: [sol.currents.get('R1'), sol.currents.get('R2'), sol.currents.get('R3')] as number[] };
}

/** 28 exercices de l'annexe + 200 circuits aléatoires (graine fixe). */
function circuits(): TrainingCircuit[] {
  const rng = mulberry32(20261215);
  const diffs: Difficulty[] = ['facile', 'moyen', 'difficile'];
  const random = Array.from({ length: 200 }, (_, k) => generateCircuit(Math.floor(rng() * 1e9), diffs[k % 3]));
  return [...SYLLABUS.map((x) => x.circuit), ...random];
}

/** Cas de contrôle : R1 = 3300 Ω avec E1 = 12 V, R2 = 470 Ω avec E2 = 6 V, R3 = 4700 Ω seule (bornes + du côté de N). */
const CONTROL: TrainingCircuit = {
  id: 'controle-millman',
  title: 'Contrôle Millman',
  difficulty: 'moyen',
  layout: 'echelle',
  left: { r: 3300, e: 12, polarity: 1 },
  right: { r: 470, e: 6, polarity: 1 },
  common: { r: 4700, e: 0, polarity: 1 },
};

describe('Millman : calcul', () => {
  it('cas de contrôle (3300 Ω / 12 V, 470 Ω / 6 V, 4700 Ω seule) = Kirchhoff = solveur', () => {
    const m = millmanValues(CONTROL);
    expect(m.num * 1000).toBeCloseTo(16.4023, 3);
    expect(m.den * 1000).toBeCloseTo(2.64346, 4);
    expect(m.v).toBeCloseTo(6.20488, 4);
    const k = kirchhoffCorrection(CONTROL).result;
    const ref = mna(CONTROL);
    expect(close(m.v, ref.v)).toBe(true);
    [k.i1, k.i2, k.i3].forEach((x, j) => {
      expect(close(m.i[j], x), `i${j + 1} Kirchhoff`).toBe(true);
      expect(close(m.i[j], ref.i[j]), `i${j + 1} solveur`).toBe(true);
    });
    // Flèches de la disposition « échelle » : i1 vers N, i2 et i3 partent de N.
    expect(m.i[0] * 1000).toBeCloseTo(1.7561, 3);
    expect(m.i[1] * 1000).toBeCloseTo(0.4359, 3);
    expect(m.i[2] * 1000).toBeCloseTo(1.3202, 3);
  });

  it('A.1 à A.28 + 200 circuits aléatoires : VN et courants identiques au solveur et à Kirchhoff', () => {
    for (const c of circuits()) {
      expect(millmanApplicable(c).ok, c.id).toBe(true);
      const m = millmanValues(c);
      const ref = mna(c);
      const k = kirchhoffCorrection(c).result;
      expect(close(m.v, ref.v), `${c.id} VN ${m.v} ≠ ${ref.v}`).toBe(true);
      [k.i1, k.i2, k.i3].forEach((x, j) => {
        expect(close(m.i[j], ref.i[j]), `${c.id} i${j + 1} solveur`).toBe(true);
        expect(close(m.i[j], x), `${c.id} i${j + 1} Kirchhoff`).toBe(true);
      });
      const corr = millmanCorrection(c).result;
      expect(close(corr.i1, m.i[0]) && close(corr.i2, m.i[1]) && close(corr.i3, m.i[2]), c.id).toBe(true);
    }
  });

  it('les réponses officielles de l’annexe sont retrouvées (1 %)', () => {
    for (const ex of SYLLABUS) {
      const m = millmanValues(ex.circuit);
      (['i1', 'i2', 'i3'] as const).forEach((k, j) =>
        expect(Math.abs(m.i[j] * 1000 - ex.official[k]), `${ex.ref} ${k}`).toBeLessThanOrEqual(Math.max(0.01 * Math.abs(ex.official[k]), 0.0015)),
      );
    }
  });

  it('Millman est une méthode à part entière (liste, correction)', () => {
    expect(METHODS).toContain('millman');
    expect(correction(CONTROL, 'millman').method).toBe('millman');
    expect(correction(CONTROL, 'millman').steps.map((s) => s.title)).toContain('3. Dénominateur : Σ 1/R');
  });

  it('topologie : refusée si une branche n’a pas de résistance', () => {
    const bad = { ...CONTROL, common: { r: 0, e: 0, polarity: 1 as const } };
    const a = millmanApplicable(bad);
    expect(a.ok).toBe(false);
    expect(a.reason).toMatch(/résistance/);
  });
});

describe('Millman : tuteur pas à pas', () => {
  const steps = circuitSession(CONTROL, 'millman').steps;
  const st = (id: string) => steps.find((s) => s.id === id) as TutorStep;
  const val = (id: string, text: string, factor = 1) => {
    const a = st(id).answer;
    if (a.kind !== 'value') throw new Error(id);
    return checkValue(text, factor, a.expected, a.mistakes, a.absTol);
  };

  it('7 étapes dans l’ordre demandé, chacune avec 3 indices', () => {
    expect(steps.map((s) => s.id)).toEqual(['m-noeud', 'm-branche-1', 'm-branche-2', 'm-branche-3', 'm-num', 'm-den', 'm-vn', 'm-i1', 'm-i2', 'm-i3', 'm-verif']);
    for (const s of steps) expect(s.hints).toHaveLength(3);
  });

  it('QCM : signe de la source lu dans le modèle ; branche sans source oubliée', () => {
    const b1 = st('m-branche-1').answer;
    if (b1.kind !== 'choice') throw new Error();
    expect(b1.options[b1.correct]).toMatch(/^\+E1\/R1/);
    const wrongSign = b1.options.findIndex((o) => o.startsWith('−E1'));
    expect(b1.diagnostics[wrongSign]).toMatch(/Signe de source inversé/);
    // Source retournée : le signe attendu suit la polarité.
    const flipped = circuitSession({ ...CONTROL, left: { ...CONTROL.left, polarity: -1 } }, 'millman').steps.find((s) => s.id === 'm-branche-1')?.answer;
    if (flipped?.kind !== 'choice') throw new Error();
    expect(flipped.options[flipped.correct]).toMatch(/^−E1\/R1/);
    const b3 = st('m-branche-3').answer;
    if (b3.kind !== 'choice') throw new Error();
    const forget = b3.options.findIndex((o) => o.startsWith('Rien'));
    expect(b3.diagnostics[forget]).toMatch(/Branche oubliée/);
  });

  it('numérateur : bonne valeur en mA ou en A, signe inversé diagnostiqué', () => {
    expect(val('m-num', '16,402', 1e-3).ok).toBe(true);
    expect(val('m-num', '0,016402').ok).toBe(true);
    expect(val('m-num', '16,402 mA').ok).toBe(true);
    // E2 retournée : 3,636 − 12,766 = −9,13 mA.
    expect(val('m-num', '-9,130', 1e-3).message).toMatch(/Signe de E2 inversé/);
    // kΩ au lieu de Ω, saisi en A : facteur 1000.
    expect(val('m-num', '16,402').verdict).toBe('unit');
  });

  it('dénominateur : Σ R, 1/Σ R et branche sans source oubliée sont diagnostiqués', () => {
    expect(val('m-den', '2,6435', 1e-3).ok).toBe(true);
    expect(val('m-den', '2,6435 mS').ok).toBe(true);
    expect(val('m-den', '8470').message).toMatch(/additionné les résistances/);
    expect(val('m-den', String(1 / 8470)).message).toMatch(/additionner les inverses/);
    expect(val('m-den', String(1 / 3300 + 1 / 470)).message).toMatch(/Branche sans source oubliée/);
    expect(val('m-den', '2,6435').verdict).toBe('unit');
  });

  it('VN puis courants : mauvais sens et unité diagnostiqués', () => {
    expect(val('m-vn', '6,205').ok).toBe(true);
    expect(val('m-i3', '1,3202', 1e-3).ok).toBe(true);
    // (0 − VN)/R3 = −1,32 mA vers N, mais la flèche de i3 part de N.
    expect(val('m-i3', '-1,3202', 1e-3).message).toMatch(/Mauvais sens/);
    expect(val('m-i1', '1,7561', 1e-3).ok).toBe(true);
    expect(val('m-i1', '1756', 1e-3).verdict).toBe('unit');
    expect(val('m-verif', '0').ok).toBe(true);
  });
});

describe('Statistiques : Millman et anciennes sauvegardes', () => {
  it('une sauvegarde sans Millman est complétée à 0, sans NaN', () => {
    const old = { solved: { kirchhoff: 3, superposition: 1, thevenin: 2 }, firstTry: 2, attempted: 5, labSolved: 1 } as unknown as TrainingStats;
    const s = normalizeStats(old);
    expect(s.solved).toEqual({ kirchhoff: 3, superposition: 1, thevenin: 2, millman: 0 });
    expect(solvedOf(old).millman).toBe(0);
    expect(tutorStatsOf(old).millman).toEqual({ stepsOk: 0, stepsAided: 0, finished: 0, finishedClean: 0 });
    expect(TUTOR_STAT_METHODS).toContain('millman');
    expect(normalizeStats(undefined).solved.millman).toBe(0);
  });

  it('le store compte Millman et « Remettre à zéro » le vide', async () => {
    const { useTrainingStore } = await import('../store/trainingStore');
    const s = useTrainingStore.getState();
    s.recordTutorStep('millman', false);
    s.recordTutorFinish('millman', true);
    expect(tutorStatsOf(useTrainingStore.getState().stats).millman.finished).toBe(1);
    useTrainingStore.getState().resetStats();
    const after = useTrainingStore.getState().stats;
    expect(tutorStatsOf(after).millman).toEqual({ stepsOk: 0, stepsAided: 0, finished: 0, finishedClean: 0 });
    expect(after.solved.millman).toBe(0);
  });
});
