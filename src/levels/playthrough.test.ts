/**
 * « Partie automatique » : pour chaque question de mesure des labos jouables,
 * on câble le schéma, on branche l'appareil adéquat (ampèremètre en série,
 * voltmètre / ohmmètre en parallèle), on lit l'affichage et on vérifie que la
 * bonne réponse est acceptée par le correcteur. Garantit que chaque labo est
 * réellement faisable de bout en bout.
 */

import { describe, expect, it } from 'vitest';
import { LABS } from './index';
import { play } from './playthroughKit';

describe('Partie automatique des labos jouables', () => {
  for (const lab of LABS.filter((l) => l.status === 'playable')) {
    for (const m of lab.manipulations) {
      for (const q of m.questions) {
        if (q.type !== 'measure') continue;
        it(`${lab.id} › ${m.id} › ${q.id} (${q.prompt})`, () => {
          const { reading, answer, ev, events } = play(m, q);
          expect(events).toEqual([]);
          expect(reading.status, `lecture ${JSON.stringify(reading)}`).toBe('ok');
          expect(ev.messages, `réponse ${answer}`).toContain('Mesure validée.');
          expect(ev.ok).toBe(true);
        });
      }
    }
  }
});
