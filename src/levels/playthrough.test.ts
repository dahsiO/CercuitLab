/**
 * « Partie automatique » : pour chaque question de mesure des labos jouables,
 * on câble le schéma, on branche l'appareil adéquat (ampèremètre en série,
 * voltmètre / ohmmètre en parallèle), on lit l'affichage et on vérifie que la
 * bonne réponse est acceptée par le correcteur. Garantit que chaque labo est
 * réellement faisable de bout en bout.
 */

import { describe, expect, it } from 'vitest';
import { computeExpectation, expectationAbsoluteTolerance, type RecordedMeasure } from '../engine/evaluation';
import type { Lab } from '../engine/experiment';
import { LABS } from './index';
import { play } from './playthroughKit';

const realisticFor = (lab: Lab, manipIndex: number) => lab.forceRealistic === true || lab.manipulations[manipIndex].forceRealistic === true;

/** Joue toutes les mesures d'un labo et renvoie les valeurs validées (`qid` et `manip/qid`). */
function playAll(lab: Lab): Map<string, RecordedMeasure> {
  const all = new Map<string, RecordedMeasure>();
  lab.manipulations.forEach((m, i) => {
    for (const q of m.questions) {
      if (q.type !== 'measure') continue;
      const { ev } = play(m, q, { realistic: realisticFor(lab, i) });
      if (ev.ok && ev.parsed) all.set(`${m.id}/${q.id}`, { value: ev.parsed.value, uncertainty: ev.parsed.uncertainty });
    }
  });
  return all;
}

describe('Partie automatique des labos jouables', () => {
  for (const lab of LABS.filter((l) => l.status === 'playable')) {
    for (const m of lab.manipulations) {
      for (const q of m.questions) {
        if (q.type !== 'measure') continue;
        it(`${lab.id} › ${m.id} › ${q.id} (${q.prompt})`, () => {
          const { reading, answer, ev, events } = play(m, q, { realistic: realisticFor(lab, lab.manipulations.indexOf(m)) });
          expect(events).toEqual([]);
          expect(reading.status, `lecture ${JSON.stringify(reading)}`).toBe('ok');
          expect(ev.messages, `réponse ${answer}`).toContain('Mesure validée.');
          expect(ev.ok).toBe(true);
        });
      }
    }
  }
});

describe('Calculs des labos jouables à partir des mesures', () => {
  for (const lab of LABS.filter((l) => l.status === 'playable')) {
    it(`${lab.id} : chaque question numérique est calculable`, () => {
      const all = playAll(lab);
      for (const m of lab.manipulations) {
        const local = new Map(all);
        for (const [k, v] of all) if (k.startsWith(`${m.id}/`)) local.set(k.slice(m.id.length + 1), v);
        for (const q of m.questions) {
          if (q.type !== 'numeric' || q.expected.kind === 'slope') continue;
          const v = computeExpectation(q.expected, local, new Map());
          // Le résultat validé sert aux calculs suivants (ex. P1 + P2).
          if (v !== null) {
            local.set(q.id, { value: v, uncertainty: 0 });
            all.set(`${m.id}/${q.id}`, { value: v, uncertainty: 0 });
          }
          expect(v, `${m.id}/${q.id}`).not.toBeNull();
          expect(Number.isFinite(v)).toBe(true);
          if (q.expected.kind === 'sum' && q.expected.zero) {
            // Lois de Kirchhoff : la somme est nulle aux incertitudes près.
            const tol = expectationAbsoluteTolerance(q.expected, local) as number;
            expect(Math.abs(v as number), `${m.id}/${q.id}`).toBeLessThanOrEqual(tol);
          }
        }
      }
    });
  }

  it('labo 5 : la somme des courants partiels redonne les courants à deux sources', () => {
    const lab = LABS.find((l) => l.id === 'labo-05') as Lab;
    const all = playAll(lab);
    for (const k of ['i1', 'i2', 'i3']) {
      const sum = (all.get(`5b/${k}`)?.value ?? NaN) + (all.get(`5c/${k}`)?.value ?? NaN);
      expect(Math.abs(sum - (all.get(`5a/${k}`)?.value ?? NaN))).toBeLessThan(2e-4);
    }
    // Mode réaliste : l'ampèremètre diminue i3 par rapport à la mesure indirecte U3/R3.
    const i3a = all.get('5d/i3a')?.value as number;
    const i3i = (all.get('5d/u3')?.value as number) / (all.get('5d/r3')?.value as number);
    expect(i3a).toBeLessThan(i3i * 0.995);
  });

  it('labo 10 : le générateur équivalent redonne la tension du circuit d’origine', () => {
    const lab = LABS.find((l) => l.id === 'labo-10') as Lab;
    const all = playAll(lab);
    const ratio = (all.get('10d/u')?.value as number) / (all.get('10a/u')?.value as number);
    expect(Math.abs(ratio - 1)).toBeLessThan(0.03);
  });
});
