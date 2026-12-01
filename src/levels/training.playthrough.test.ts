/**
 * Mode entraînement, sous-mode labo : le circuit généré se câble, se vérifie
 * et chaque courant se mesure avec son signe.
 */

import { describe, expect, it } from 'vitest';
import { generateCircuit, solveTraining, SYLLABUS } from '../engine/training';
import { trainingLab } from '../engine/trainingLab';
import type { MeasureQuestion } from '../engine/experiment';
import { buildBenchGraph, compareTopology } from '../engine/topology';
import { play, wire } from './playthroughKit';

// Les 28 exercices de l'annexe (5 dispositions) et des circuits aléatoires, y compris à 3 sources.
const circuits = [
  ...SYLLABUS.map((x) => x.circuit),
  ...[11, 22, 33, 44].map((s) => generateCircuit(s, 'difficile', { twoSourcesOnly: true })),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((s) => generateCircuit(s, 'difficile')).filter((c) => c.common.e !== 0),
];

describe('Entraînement au labo', () => {
  for (const c of circuits) {
    const lab = trainingLab(c);
    const m = lab.manipulations[0];
    it(`${c.id} : le schéma câblé à l’identique est accepté`, () => {
      const b = wire(m);
      expect(compareTopology(m.schema, buildBenchGraph(b.parts, b.cables)).ok).toBe(true);
    });
    for (const q of m.questions as MeasureQuestion[]) {
      it(`${c.id} › ${q.id} : mesure signée validée, signe contrôlé`, () => {
        const expected = solveTraining(c)[q.id as 'i1' | 'i2' | 'i3'];
        const { ev, reading } = play(m, q);
        expect(ev.ok, ev.messages.join(' | ')).toBe(true);
        expect(Math.sign(reading.value)).toBe(Math.sign(expected));
        // Ampèremètre à l'envers : l'affichage change de signe, la bonne réponse reste celle du schéma.
        const rev = play(m, q, { reverseAmmeter: true });
        expect(Math.sign(rev.reading.value)).toBe(-Math.sign(expected));
        expect(rev.ev.ok).toBe(false);
        expect(rev.ev.messages[0]).toMatch(/signe/i);
      });
    }
  }
});
