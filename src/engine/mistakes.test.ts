import { describe, expect, it } from 'vitest';
import { benchToNetlist, type BenchPart, type Cable } from './bench';
import { defaultInstrumentState, type MeasureMode } from './instruments';
import { detectMistakes } from './mistakes';
import { simulate } from './simulation';
import { buildBenchGraph } from './topology';

const supply = (on = true): BenchPart => ({ id: 'E', type: 'topward', x: 0, y: 0, rotation: 0, voltage: 6, currentLimit: 1, outputOn: on });
const bulb: BenchPart = { id: 'L', type: 'bulb', x: 0, y: 0, rotation: 0, screwed: true, burned: false };
const r = (id: string, ohms: number): BenchPart => ({ id, type: 'resistor', x: 0, y: 0, rotation: 0, nominal: ohms, actual: ohms });
const meter = (mode: MeasureMode): BenchPart => ({ id: 'M', type: 'fluke', x: 0, y: 0, rotation: 0, state: { ...defaultInstrumentState('fluke'), mode } });
let k = 0;
const c = (a: string, b: string): Cable => {
  const [pa, ta] = a.split('.');
  const [pb, tb] = b.split('.');
  return { id: `c${k++}`, from: { partId: pa, terminal: ta }, to: { partId: pb, terminal: tb }, color: 'red' };
};

function run(parts: BenchPart[], cables: Cable[]) {
  const sim = simulate({ ...benchToNetlist(parts, cables), realistic: false });
  return { sim, mistakes: detectMistakes(parts, cables, buildBenchGraph(parts, cables), sim, false) };
}

describe('erreurs de mesure laissées faire puis expliquées', () => {
  it('voltmètre en série : la lampe s’éteint, il affiche ≈ E, erreur signalée', () => {
    const parts = [supply(), bulb, meter('V')];
    const { sim, mistakes } = run(parts, [c('E.+', 'L.a'), c('L.b', 'M.VΩ'), c('M.COM', 'E.−')]);
    expect(Math.abs(sim.solution.currents.get('L') ?? 0)).toBeLessThan(1e-6);
    expect(sim.readings.get('M')?.value ?? 0).toBeCloseTo(6, 1);
    expect(mistakes.map((m) => m.kind)).toEqual(['voltmeter-series']);
  });
  it('voltmètre en parallèle sur la lampe : aucune erreur', () => {
    const parts = [supply(), bulb, meter('V')];
    expect(run(parts, [c('E.+', 'L.a'), c('L.b', 'E.−'), c('L.a', 'M.VΩ'), c('L.b', 'M.COM')]).mistakes).toEqual([]);
  });
  it('voltmètre aux bornes d’une source seule, ou d’un interrupteur ouvert : pas une erreur', () => {
    expect(run([supply(), meter('V')], [c('E.+', 'M.VΩ'), c('E.−', 'M.COM')]).mistakes).toEqual([]);
    const k1: BenchPart = { id: 'K', type: 'switch', x: 0, y: 0, rotation: 0, closed: false };
    const parts = [supply(), r('R1', 1000), k1, meter('V')];
    expect(run(parts, [c('E.+', 'K.a'), c('K.b', 'R1.a'), c('R1.b', 'E.−'), c('K.a', 'M.VΩ'), c('K.b', 'M.COM')]).mistakes).toEqual([]);
  });
  it('ohmmètre sous tension : ERR + erreur', () => {
    const parts = [supply(), r('R1', 1000), meter('ohm')];
    const { mistakes } = run(parts, [c('E.+', 'R1.a'), c('R1.b', 'E.−'), c('R1.a', 'M.VΩ'), c('R1.b', 'M.COM')]);
    expect(mistakes.map((m) => m.kind)).toEqual(['ohm-live']);
  });
  it('ohmmètre sur une résistance encore câblée en parallèle : résistance équivalente + erreur', () => {
    const parts = [r('R1', 1000), r('R2', 1000), meter('ohm')];
    // R2 relie les deux bornes de R1 via des câbles, R1 est la seule mesurée « directement ».
    const { sim, mistakes } = run(parts, [c('R1.a', 'R2.a'), c('R1.b', 'R2.b'), c('M.VΩ', 'R1.a'), c('M.COM', 'R1.b')]);
    expect(sim.readings.get('M')?.value ?? 0).toBeCloseTo(500, -1);
    // R1 et R2 sont toutes deux entre les pointes : c'est « la résistance équivalente », pas une erreur de ce type.
    expect(mistakes).toEqual([]);
    const parts3 = [r('R1', 1000), r('R2', 1000), r('R3', 1000), meter('ohm')];
    const res = run(parts3, [c('R1.a', 'R2.a'), c('R2.b', 'R3.a'), c('R3.b', 'R1.b'), c('M.VΩ', 'R1.a'), c('M.COM', 'R1.b')]);
    expect(res.mistakes.map((m) => m.kind)).toEqual(['ohm-in-circuit']);
  });
  it('ohmmètre sur une résistance isolée : pas d’erreur', () => {
    expect(run([r('R1', 1000), meter('ohm')], [c('M.VΩ', 'R1.a'), c('M.COM', 'R1.b')]).mistakes).toEqual([]);
  });
});
