/**
 * Séries de mesures des labos 7, 8 et 9 : r = f(calibre), droite U(I) d'une
 * pile, courbe P(X) et son maximum.
 */

import { describe, expect, it } from 'vitest';
import { benchToNetlist, type BenchPart, type Cable } from '../engine/bench';
import { evaluateMeasure, maximumInterval, meterPairs, meterResistance, plottedPoints } from '../engine/evaluation';
import type { Lab, MeasureQuestion, SeriesAxis, SeriesQuestion } from '../engine/experiment';
import { defaultInstrumentState, type Reading } from '../engine/instruments';
import { linearRegression } from '../engine/linalg';
import { simulate } from '../engine/simulation';
import { buildBenchGraph } from '../engine/topology';
import { LABS } from './index';
import { play } from './playthroughKit';

const lab = (id: string) => LABS.find((l) => l.id === id) as Lab;
const asQuestion = (a: SeriesAxis): MeasureQuestion => ({ type: 'measure', id: a.symbol, prompt: a.label, quantity: a.quantity, unit: a.unit });

/** Mesure un point (x, y) d'une série après avoir réglé le curseur du potentiomètre `pot`. */
function point(labId: string, manipId: string, qid: string, pot: string, position: number) {
  const m = lab(labId).manipulations.find((x) => x.id === manipId);
  if (!m) throw new Error(manipId);
  const q = m.questions.find((x) => x.id === qid) as SeriesQuestion;
  const tweak = (parts: BenchPart[]) => {
    for (const p of parts) {
      if (p.id === `p-${pot}` && 'position' in p) p.position = position;
      if (p.type === 'switch') p.closed = true;
    }
  };
  const ex = play(m, asQuestion(q.x), { tweak });
  const ey = play(m, asQuestion(q.y), { tweak });
  expect(ex.ev.ok, ex.ev.messages.join()).toBe(true);
  expect(ey.ev.ok, ey.ev.messages.join()).toBe(true);
  return { x: ex.ev.parsed?.value as number, y: ey.ev.parsed?.value as number };
}

describe('Labo 8 : droite U(I) de la pile', () => {
  it('la pente de la régression vaut −r (pile du test : r = 0,4 Ω)', () => {
    const pts = [0.1, 0.3, 0.5, 0.7, 0.9].map((pos) => point('labo-08', '8a', 'ui', 'Rh', pos));
    const reg = linearRegression(pts);
    expect(reg).not.toBeNull();
    expect(-(reg?.slope as number)).toBeGreaterThan(0.3);
    expect(-(reg?.slope as number)).toBeLessThan(0.5);
  });
});

describe('Labo 9 : courbe P(X)', () => {
  it('le maximum de P(X) est encadré autour de X = r = 100 Ω', () => {
    const positions = [0.005, 0.015, 0.03, 0.04, 0.05, 0.07, 0.15, 0.4, 0.8];
    const pts = positions.map((pos) => point('labo-09', '9a', 'px', 'X', pos));
    const plotted = plottedPoints(pts, 'power');
    const max = maximumInterval(plotted);
    expect(max).not.toBeNull();
    expect(max?.lo as number).toBeLessThan(100);
    expect(max?.hi as number).toBeGreaterThan(100);
    expect(max?.best.y as number).toBeGreaterThan(0.24);
    expect(max?.best.y as number).toBeLessThan(0.27); // r réel à ±5 %
  });
});

describe('Labo 7 : résistance interne de l’Avometer selon le calibre', () => {
  const q = lab('labo-07').manipulations.find((m) => m.id === '7b')?.questions.find((x) => x.id === 'rc') as SeriesQuestion;
  const cases: [number, number, number][] = [
    // [indice du calibre, E (V), R (Ω)]
    [0, 1, 1000],
    [1, 10, 1000],
    [2, 10, 120],
    [3, 10, 10],
  ];
  for (const [range, e, r] of cases) {
    it(`calibre ${range} : C et r = U/I validés, r·C ≈ 0,25 V`, () => {
      const at = { x: 0, y: 0, rotation: 0 as const };
      const parts: BenchPart[] = [
        { id: 'E', type: 'topward', ...at, voltage: e, currentLimit: 3, outputOn: true },
        { id: 'R', type: 'resistor', ...at, nominal: r, actual: r },
        { id: 'AV', type: 'avometer', ...at, state: { mode: 'A', range, tripped: false } },
        { id: 'VM', type: 'fluke', ...at, state: { ...defaultInstrumentState('fluke'), mode: 'V' } },
      ];
      const c = (id: string, a: [string, string], b: [string, string]): Cable => ({
        id,
        from: { partId: a[0], terminal: a[1] },
        to: { partId: b[0], terminal: b[1] },
        color: 'red',
      });
      const cables = [
        c('1', ['E', '+'], ['AV', '+']),
        c('2', ['AV', 'COM'], ['R', 'a']),
        c('3', ['R', 'b'], ['E', '−']),
        c('4', ['VM', 'VΩ'], ['AV', '+']),
        c('5', ['VM', 'COM'], ['AV', 'COM']),
      ];
      const sim = simulate({ ...benchToNetlist(parts, cables), realistic: true });
      expect(sim.events).toEqual([]);
      const graph = buildBenchGraph(parts, cables);
      const pair = meterPairs(graph, sim.readings)[0];
      expect(pair).toBeDefined();
      const res = meterResistance(pair);
      expect(res).not.toBeNull();
      const C = (sim.readings.get('AV') as Reading).range?.max as number;
      expect((res?.value as number) * C).toBeCloseTo(0.25, 1);
      const cText = C < 1 ? `${C * 1000} mA` : `${C} A`;
      const ex = evaluateMeasure(asQuestion(q.x), cText, { components: [] }, null, graph, sim.readings, parts);
      expect(ex.ok, ex.messages.join()).toBe(true);
      const rAnswer = `(${res?.value} ± ${res?.uncertainty}) Ω`;
      const ey = evaluateMeasure(asQuestion(q.y), rAnswer, { components: [] }, null, graph, sim.readings, parts);
      expect(ey.ok, ey.messages.join()).toBe(true);
      // Un mauvais calibre est refusé.
      expect(evaluateMeasure(asQuestion(q.x), '5 A', { components: [] }, null, graph, sim.readings, parts).ok).toBe(false);

    });
  }
});
