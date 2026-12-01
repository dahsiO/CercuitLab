import { describe, expect, it } from 'vitest';
import { solveCircuit } from './solver';
import {
  checkCurrent,
  correction,
  generateCircuit,
  isPlayable,
  LAYOUTS,
  METHODS,
  parseMilliamps,
  solveTraining,
  SYLLABUS,
  trainingNetlist,
  type Difficulty,
  type TrainingCircuit,
} from './training';

function solverCurrents(c: TrainingCircuit) {
  const sol = solveCircuit({ elements: trainingNetlist(c) });
  expect(sol.ok).toBe(true);
  return {
    i1: sol.currents.get('R1') as number,
    i2: sol.currents.get('R2') as number,
    i3: sol.currents.get('R3') as number,
  };
}

describe('Exercices de l’annexe du syllabus', () => {
  it('les 28 exercices de l’annexe A sont encodés', () => {
    expect(SYLLABUS.map((x) => x.ref)).toEqual(Array.from({ length: 28 }, (_, k) => `A.${k + 1}`));
  });
  for (const ex of SYLLABUS) {
    it(`${ex.ref} donne les réponses officielles (solveur et trois méthodes)`, () => {
      const s = solverCurrents(ex.circuit);
      const off = ex.official;
      // Réponses officielles arrondies au µA.
      expect(s.i1 * 1000).toBeCloseTo(off.i1, 2);
      expect(s.i2 * 1000).toBeCloseTo(off.i2, 2);
      expect(s.i3 * 1000).toBeCloseTo(off.i3, 2);
      expect(Math.abs(s.i1 * 1000 - off.i1)).toBeLessThan(1.5e-3);
      expect(Math.abs(s.i2 * 1000 - off.i2)).toBeLessThan(1.5e-3);
      expect(Math.abs(s.i3 * 1000 - off.i3)).toBeLessThan(1.5e-3);
      for (const m of METHODS) {
        const r = correction(ex.circuit, m).result;
        expect(Math.abs(r.i1 * 1000 - off.i1), m).toBeLessThan(1.5e-3);
        expect(Math.abs(r.i2 * 1000 - off.i2), m).toBeLessThan(1.5e-3);
        expect(Math.abs(r.i3 * 1000 - off.i3), m).toBeLessThan(1.5e-3);
      }
      // La réponse officielle est acceptée, son opposé est signalé comme erreur de signe.
      expect(checkCurrent(String(off.i3), solveTraining(ex.circuit).i3)).toBe('ok');
      expect(checkCurrent(String(-off.i1), solveTraining(ex.circuit).i1)).toBe('sign');
    });
  }
});

describe('Générateur de circuits', () => {
  const difficulties: Difficulty[] = ['facile', 'moyen', 'difficile'];
  for (const d of difficulties) {
    it(`${d} : 100 circuits jouables, corrections conformes au solveur (graine fixe)`, () => {
      let threeSources = 0;
      let opposed = 0;
      const layouts = new Set<string>();
      for (let seed = 1; seed <= 100; seed++) {
        const c = generateCircuit(seed * 7919, d);
        expect(isPlayable(c)).toBe(true);
        expect(c.left.e).toBeGreaterThanOrEqual(2);
        expect(c.left.e).toBeLessThanOrEqual(12);
        for (const b of [c.left, c.right, c.common]) {
          expect(b.r).toBeGreaterThanOrEqual(100);
          expect(b.r).toBeLessThanOrEqual(8200);
        }
        layouts.add(c.layout);
        if (c.common.e !== 0) threeSources++;
        const course = LAYOUTS[c.layout].coursePolarity;
        if (c.common.e === 0 && (c.left.polarity !== course[0] || c.right.polarity !== course[1])) opposed++;
        const s = solverCurrents(c);
        for (const m of METHODS) {
          const r = correction(c, m).result;
          for (const k of ['i1', 'i2', 'i3'] as const) {
            expect(Math.abs(r[k] - s[k]), `${c.id} ${m} ${k}`).toBeLessThan(1e-9);
          }
        }
        expect(correction(c, 'kirchhoff').steps.length).toBeGreaterThan(3);
      }
      // Les circuits sont dessinés dans les dispositions du cours.
      for (const l of ['echelle', 'diagonale', 'pont', 'triangle']) expect(layouts.has(l)).toBe(true);
      if (d === 'difficile') {
        expect(threeSources).toBeGreaterThan(20);
        expect(opposed).toBeGreaterThan(20);
      } else {
        expect(threeSources).toBe(0);
        expect(opposed).toBe(0);
      }
    });
  }

  it('est déterministe et peut se limiter à deux sources', () => {
    expect(generateCircuit(42, 'moyen')).toEqual(generateCircuit(42, 'moyen'));
    for (let seed = 1; seed <= 50; seed++) expect(generateCircuit(seed, 'difficile', { twoSourcesOnly: true }).common.e).toBe(0);
  });

  it('facile : valeurs rondes', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const c = generateCircuit(seed, 'facile');
      expect([100, 220, 470, 1000, 2200, 3300, 4700]).toContain(c.left.r);
      // Polarités dessinées comme dans le cours.
      expect([c.left.polarity, c.right.polarity]).toEqual(LAYOUTS[c.layout].coursePolarity.slice(0, 2));
    }
  });
});

describe('Saisie des réponses', () => {
  it('lit les mA en notation française', () => {
    expect(parseMilliamps('1,433')).toBe(1.433);
    expect(parseMilliamps('-0.247 mA')).toBe(-0.247);
    expect(parseMilliamps('−0,247')).toBe(-0.247);
    expect(parseMilliamps('abc')).toBeNull();
  });
  it('tolérance de 1 %', () => {
    expect(checkCurrent('1.43', 1.433e-3)).toBe('ok');
    expect(checkCurrent('1.40', 1.433e-3)).toBe('wrong');
    expect(checkCurrent('', 1.433e-3)).toBe('invalid');
  });
});
