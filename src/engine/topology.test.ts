import { describe, expect, it } from 'vitest';
import { benchToNetlist, type BenchPart, type Cable, type TerminalRef } from './bench';
import { actualResistance, resistorBands } from './catalog';
import { computeExpectation, evaluateMeasure } from './evaluation';
import type { MeasureQuestion, Schema } from './experiment';
import { defaultInstrumentState, type InstrumentModelId } from './instruments';
import { checkMeasurement, parseMeasurement, parseNumber } from './notation';
import { simulate } from './simulation';
import { buildBenchGraph, compareTopology, topologySignature } from './topology';

/* -------------------------------- Helpers -------------------------------- */

const at = { x: 0, y: 0, rotation: 0 as const };
const topward = (id: string, voltage = 10, outputOn = true): BenchPart => ({ id, type: 'topward', ...at, voltage, currentLimit: 1, outputOn });
const resistor = (id: string, nominal: number): BenchPart => ({ id, type: 'resistor', ...at, nominal, actual: actualResistance(nominal, id) });
const meter = (id: string, model: InstrumentModelId, mode: 'V' | 'A' | 'ohm' | 'off' = 'V'): BenchPart => ({
  id,
  type: model,
  ...at,
  state: { ...defaultInstrumentState(model), mode },
});
let cableId = 0;
const ref = (s: string): TerminalRef => {
  const i = s.indexOf('.');
  return { partId: s.slice(0, i), terminal: s.slice(i + 1) };
};
const cable = (a: string, b: string): Cable => ({ id: `c${cableId++}`, from: ref(a), to: ref(b), color: 'red' });

const dividerSchema: Schema = {
  components: [
    { id: 'E', type: 'dc-source', value: 10, nodes: ['A', 'D'] },
    { id: 'R1', type: 'resistor', value: 1000, nodes: ['A', 'B'] },
    { id: 'R2', type: 'resistor', value: 100, nodes: ['B', 'D'] },
    { id: 'A1', type: 'ammeter', nodes: ['A', 'A2'] },
    { id: 'V2', type: 'voltmeter', nodes: ['B', 'D'] },
  ],
};

function dividerBench(opts: { reversed?: boolean; withMeters?: boolean } = {}) {
  const parts: BenchPart[] = [topward('E'), resistor('r1', 1000), resistor('r2', 100)];
  const cables: Cable[] = [
    cable(opts.reversed ? 'E.−' : 'E.+', 'r1.a'),
    cable('r1.b', 'r2.a'),
    cable('r2.b', opts.reversed ? 'E.+' : 'E.−'),
  ];
  if (opts.withMeters) {
    parts.push(meter('vm', 'fluke', 'V'), meter('am', 'wavetek', 'A'));
    // Ampèremètre inséré entre r1.b et r2.a : on remplace le câble direct.
    cables.splice(1, 1, cable('r1.b', 'am.A'), cable('am.COM', 'r2.a'));
    cables.push(cable('vm.VΩ', 'r2.a'), cable('vm.COM', 'r2.b'));
  }
  return { parts, cables };
}

/* --------------------------------- Tests --------------------------------- */

describe('Catalogue', () => {
  it('code couleur', () => {
    expect(resistorBands(100)).toEqual(['marron', 'noir', 'marron', 'or']);
    expect(resistorBands(4700)).toEqual(['jaune', 'violet', 'rouge', 'or']);
    expect(resistorBands(1e6)).toEqual(['marron', 'noir', 'vert', 'argent']);
    expect(resistorBands(10)).toEqual(['marron', 'noir', 'noir', 'or']);
    expect(resistorBands(5)).toEqual(['vert', 'noir', 'or', 'argent']);
  });
  it('valeur réelle dans la tolérance de ±5 %, déterministe', () => {
    for (let i = 0; i < 200; i++) {
      const r = actualResistance(1000, `seed${i}`);
      expect(r).toBeGreaterThan(950);
      expect(r).toBeLessThan(1050);
    }
    expect(actualResistance(220, 'x')).toBe(actualResistance(220, 'x'));
  });
});

describe('Vérification du montage (isomorphisme)', () => {
  it('montage conforme', () => {
    const { parts, cables } = dividerBench();
    const res = compareTopology(dividerSchema, buildBenchGraph(parts, cables));
    expect(res.ok).toBe(true);
    expect(res.mapping?.components.get('R1')).toBe('r1');
  });

  it('les appareils de mesure sont ignorés (ampèremètre = fil, voltmètre = rien)', () => {
    const { parts, cables } = dividerBench({ withMeters: true });
    expect(compareTopology(dividerSchema, buildBenchGraph(parts, cables)).ok).toBe(true);
  });

  it('une pièce posée mais non câblée est ignorée', () => {
    const { parts, cables } = dividerBench();
    parts.push(resistor('spare', 220));
    expect(compareTopology(dividerSchema, buildBenchGraph(parts, cables)).ok).toBe(true);
  });

  it('résistances inversées dans l’ordre : toujours conforme si la topologie est la même', () => {
    // R1 et R2 permutées physiquement → topologie différente (pas le bon diviseur).
    const parts: BenchPart[] = [topward('E'), resistor('r1', 1000), resistor('r2', 100)];
    const cables = [cable('E.+', 'r2.a'), cable('r2.b', 'r1.a'), cable('r1.b', 'E.−')];
    const res = compareTopology(dividerSchema, buildBenchGraph(parts, cables));
    expect(res.ok).toBe(false);
  });

  it('polarité inversée détectée sans donner la solution', () => {
    const { parts, cables } = dividerBench({ reversed: true });
    const res = compareTopology(dividerSchema, buildBenchGraph(parts, cables));
    expect(res.ok).toBe(false);
    expect(res.messages.join(' ')).toMatch(/polarité/);
  });

  it('mauvaise valeur de résistance', () => {
    const parts: BenchPart[] = [topward('E'), resistor('r1', 1000), resistor('r2', 220)];
    const cables = [cable('E.+', 'r1.a'), cable('r1.b', 'r2.a'), cable('r2.b', 'E.−')];
    const res = compareTopology(dividerSchema, buildBenchGraph(parts, cables));
    expect(res.ok).toBe(false);
    expect(res.messages.join(' ')).toMatch(/code couleur/);
  });

  it('ampèremètre en parallèle détecté', () => {
    const { parts, cables } = dividerBench();
    parts.push(meter('am', 'fluke', 'A'));
    cables.push(cable('am.A', 'r2.a'), cable('am.COM', 'r2.b'));
    const res = compareTopology(dividerSchema, buildBenchGraph(parts, cables));
    expect(res.ok).toBe(false);
    expect(res.messages.join(' ')).toMatch(/ampèremètre semble branché en parallèle/);
  });

  it('voltmètre en série détecté', () => {
    const parts: BenchPart[] = [topward('E'), resistor('r1', 1000), resistor('r2', 100), meter('vm', 'fluke', 'V')];
    const cables = [cable('E.+', 'r1.a'), cable('r1.b', 'vm.VΩ'), cable('vm.COM', 'r2.a'), cable('r2.b', 'E.−')];
    const res = compareTopology(dividerSchema, buildBenchGraph(parts, cables));
    expect(res.ok).toBe(false);
    expect(res.messages.join(' ')).toMatch(/voltmètre semble branché en série/);
  });

  it('potentiomètre en rhéostat (borne libre)', () => {
    const schema: Schema = {
      components: [
        { id: 'E', type: 'dc-source', nodes: ['A', 'C'] },
        { id: 'P', type: 'potentiometer', value: 55, nodes: ['A', 'B', null] },
        { id: 'L', type: 'bulb', nodes: ['B', 'C'] },
      ],
    };
    const parts: BenchPart[] = [
      topward('E', 6),
      { id: 'p', type: 'pot55', ...at, position: 0.5 },
      { id: 'L', type: 'bulb', ...at, screwed: true, burned: false },
    ];
    // Extrémité b + curseur (symétrie a/b acceptée).
    const ok = compareTopology(schema, buildBenchGraph(parts, [cable('E.+', 'p.b'), cable('p.w', 'L.a'), cable('L.b', 'E.−')]));
    expect(ok.ok).toBe(true);
    // a et b utilisés (pas de curseur) → non conforme.
    const ko = compareTopology(schema, buildBenchGraph(parts, [cable('E.+', 'p.a'), cable('p.b', 'L.a'), cable('L.b', 'E.−')]));
    expect(ko.ok).toBe(false);
  });

  it('la signature ignore les appareils de mesure', () => {
    const a = dividerBench();
    const b = dividerBench({ withMeters: true });
    expect(topologySignature(buildBenchGraph(a.parts, a.cables))).toBe(topologySignature(buildBenchGraph(b.parts, b.cables)));
  });
});

describe('Notation de labo', () => {
  it('analyse des formats usuels', () => {
    const a = parseMeasurement('(14,42 ± 0,01) mA');
    expect(a.ok && a.measurement.value).toBeCloseTo(0.01442, 12);
    expect(a.ok && a.measurement.uncertainty).toBeCloseTo(1e-5, 15);
    const b = parseMeasurement('U = (1.5 +/- 0.1) V');
    expect(b.ok && b.measurement.unit).toBe('V');
    const c = parseMeasurement('(2,2 ± 0,1) kΩ');
    expect(c.ok && c.measurement.value).toBeCloseTo(2200, 9);
    expect(parseMeasurement('(1,5 ± 0,1)').ok).toBe(false);
    expect(parseMeasurement('1,5 V').ok).toBe(false);
    expect(parseNumber('12,5 %')).toEqual({ value: 12.5, unit: '%' });
    expect(parseNumber('2,2 kΩ')?.value).toBeCloseTo(2200, 9);
  });
});

describe('Correction des mesures', () => {
  const voltQ: MeasureQuestion = { type: 'measure', id: 'u2', prompt: 'U2', quantity: { kind: 'voltage-across', component: 'R2' }, unit: 'V' };
  const currQ: MeasureQuestion = { type: 'measure', id: 'i', prompt: 'I', quantity: { kind: 'current-through', component: 'R1' }, unit: 'A' };

  function setup() {
    const { parts, cables } = dividerBench({ withMeters: true });
    // Calibre du Wavetek : 20 mA.
    const am = parts.find((p) => p.id === 'am');
    if (am && 'state' in am) am.state = { ...am.state, range: 1 };
    const net = benchToNetlist(parts, cables);
    const sim = simulate({ ...net, realistic: false });
    const graph = buildBenchGraph(parts, cables);
    const topo = compareTopology(dividerSchema, graph);
    return { parts, cables, sim, graph, mapping: topo.mapping ?? null };
  }

  it('tension : réponse correcte validée, ΔX faux refusé, lecture fausse refusée', () => {
    const { parts, sim, graph, mapping } = setup();
    const r = sim.readings.get('vm');
    expect(r?.status).toBe('ok');
    const text = (r?.text ?? '').replace('.', ',');
    const good = evaluateMeasure(voltQ, `(${text} ± 0,0001) V`, dividerSchema, mapping, graph, sim.readings, parts);
    expect(good.ok).toBe(true);
    const badDelta = evaluateMeasure(voltQ, `(${text} ± 0,01) V`, dividerSchema, mapping, graph, sim.readings, parts);
    expect(badDelta.ok).toBe(false);
    expect(badDelta.errorKind).toBe('incertitude');
    const badValue = evaluateMeasure(voltQ, '(5,0000 ± 0,0001) V', dividerSchema, mapping, graph, sim.readings, parts);
    expect(badValue.errorKind).toBe('lecture');
    const badUnit = evaluateMeasure(voltQ, `(${text} ± 0,0001) A`, dividerSchema, mapping, graph, sim.readings, parts);
    expect(badUnit.errorKind).toBe('unite');
  });

  it('courant : l’ampèremètre en série dans la branche est retrouvé', () => {
    const { parts, sim, graph, mapping } = setup();
    const r = sim.readings.get('am');
    expect(r?.status).toBe('ok');
    expect(r?.unit).toBe('mA');
    const text = (r?.text ?? '').replace('.', ',');
    const ev = evaluateMeasure(currQ, `(${text} ± 0,01) mA`, dividerSchema, mapping, graph, sim.readings, parts);
    expect(ev.ok).toBe(true);
    expect(ev.instrumentId).toBe('am');
  });

  it('grandeur non mesurée : indice de branchement', () => {
    const { parts, cables } = dividerBench();
    const graph = buildBenchGraph(parts, cables);
    const sim = simulate({ ...benchToNetlist(parts, cables), realistic: false });
    const ev = evaluateMeasure(voltQ, '(1 ± 0,1) V', dividerSchema, compareTopology(dividerSchema, graph).mapping ?? null, graph, sim.readings, parts);
    expect(ev.ok).toBe(false);
    expect(ev.errorKind).toBe('branchement');
  });

  it('lecture analogique : Xmin et Xmax doivent être des graduations voisines', () => {
    const reading = {
      status: 'ok' as const,
      quantity: 'V' as const,
      value: 7.3,
      uncertainty: 0.1,
      text: '',
      unit: 'V',
      rangeIndex: 1,
      rangeLabel: '10 V',
      adequateRange: true,
      range: { kind: 'analog' as const, max: 10, unit: 'V', factor: 1, scaleMax: 10, divisions: 50, internalResistance: 2e5, label: '10 V' },
    };
    const parse = (s: string) => {
      const p = parseMeasurement(s);
      if (!p.ok) throw new Error(p.error);
      return p.measurement;
    };
    expect(checkMeasurement(parse('(7,3 ± 0,1) V'), 'V', reading).ok).toBe(true); // 7,2 – 7,4
    expect(checkMeasurement(parse('(7,25 ± 0,1) V'), 'V', reading).ok).toBe(false); // pas sur les graduations
    expect(checkMeasurement(parse('(7,3 ± 0,2) V'), 'V', reading).uncertaintyOk).toBe(false);
  });

  it('attentes calculées', () => {
    const measures = new Map([
      ['u', { value: 6, uncertainty: 0.01 }],
      ['i', { value: 0.1, uncertainty: 0.001 }],
      ['r0', { value: 4.74, uncertainty: 0.01 }],
    ]);
    expect(computeExpectation({ kind: 'quotient', numerator: 'u', denominator: 'i' }, measures, new Map())).toBeCloseTo(60, 9);
    expect(computeExpectation({ kind: 'relative-precision', of: 'i' }, measures, new Map())).toBeCloseTo(1, 9);
    const t = computeExpectation({ kind: 'filament-temperature', voltage: 'u', current: 'i', coldResistance: 'r0' }, measures, new Map());
    expect(t).toBeGreaterThan(2400);
    expect(
      computeExpectation({ kind: 'slope', of: 's' }, new Map(), new Map([['s', [{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }]]])),
    ).toBeCloseTo(2, 12);
  });
});

describe('Extensions du schéma', () => {
  it('alias de nœuds : U_AB d’un fil est mesurable et vaut 0', () => {
    const schema: Schema = {
      components: [
        { id: 'E', type: 'dc-source', nodes: ['A', 'D'] },
        { id: 'R', type: 'resistor', value: 1000, nodes: ['B', 'C'] },
      ],
      aliases: { B: 'A', C: 'D' },
    };
    const parts: BenchPart[] = [topward('E'), resistor('r', 1000), meter('vm', 'fluke', 'V')];
    const cables = [cable('E.+', 'r.a'), cable('r.b', 'E.−'), cable('vm.VΩ', 'E.+'), cable('vm.COM', 'r.a')];
    const graph = buildBenchGraph(parts, cables);
    const topo = compareTopology(schema, graph);
    expect(topo.ok).toBe(true);
    expect(topo.mapping?.nodes.get('B')).toBe(topo.mapping?.nodes.get('A'));
    const sim = simulate({ ...benchToNetlist(parts, cables), realistic: false });
    expect(sim.readings.get('vm')?.text).toBe('0.00');
    const q: MeasureQuestion = { type: 'measure', id: 'uab', prompt: '', quantity: { kind: 'voltage-between', nodes: ['A', 'B'] }, unit: 'V' };
    const ev = evaluateMeasure(q, '(0,00 ± 0,01) mV', schema, topo.mapping ?? null, graph, sim.readings, parts);
    expect(ev.ok).toBe(true);
  });

  it('résistance isolée mesurée à l’ohmmètre sans montage complet', () => {
    const schema: Schema = {
      components: [
        { id: 'R1', type: 'resistor', value: 100, nodes: ['A', 'B'] },
        { id: 'R2', type: 'resistor', value: 1000, nodes: ['C', 'D'] },
      ],
    };
    const parts: BenchPart[] = [resistor('r', 100), meter('om', 'fluke', 'ohm')];
    const cables = [cable('om.VΩ', 'r.a'), cable('om.COM', 'r.b')];
    const graph = buildBenchGraph(parts, cables);
    expect(compareTopology(schema, graph).ok).toBe(false);
    const sim = simulate({ ...benchToNetlist(parts, cables), realistic: false });
    const r = sim.readings.get('om');
    const q: MeasureQuestion = { type: 'measure', id: 'r1', prompt: '', quantity: { kind: 'resistance-of', component: 'R1' }, unit: 'Ω' };
    const ev = evaluateMeasure(q, `(${r?.text} ± 0.01) Ω`, schema, null, graph, sim.readings, parts);
    expect(ev.ok).toBe(true);
  });
});

describe('Plaque expérimentale et code couleur', () => {
  it('les bornes de la plaque sont indépendantes ; une résistance posée dessus est reliée par contact', async () => {
    const { benchToNetlist } = await import('./bench');
    const { simulate } = await import('./simulation');
    const at = { x: 0, y: 0, rotation: 0 as const };
    const parts = [
      { id: 'PL', type: 'plaque' as const, ...at },
      { id: 'R', type: 'resistor' as const, ...at, nominal: 1000, actual: 1000 },
      { id: 'E', type: 'topward' as const, ...at, voltage: 10, currentLimit: 1, outputOn: true },
    ];
    const cables = [
      { id: 'k1', from: { partId: 'R', terminal: 'a' }, to: { partId: 'PL', terminal: 'p1' }, color: 'black' as const, contact: true },
      { id: 'k2', from: { partId: 'R', terminal: 'b' }, to: { partId: 'PL', terminal: 'p2' }, color: 'black' as const, contact: true },
      { id: 'c1', from: { partId: 'E', terminal: '+' }, to: { partId: 'PL', terminal: 'p1' }, color: 'red' as const },
      { id: 'c2', from: { partId: 'E', terminal: '−' }, to: { partId: 'PL', terminal: 'p2' }, color: 'black' as const },
    ];
    const sim = simulate({ ...benchToNetlist(parts, cables), realistic: false });
    expect(sim.solution.currents.get('R')).toBeCloseTo(0.01, 9);
    // Sans les contacts, la plaque ne relie rien : circuit ouvert.
    const open = simulate({ ...benchToNetlist(parts, cables.slice(2)), realistic: false });
    expect(Math.abs(open.solution.currents.get('E') ?? 0)).toBeLessThan(1e-9);
  });

  it('anneau de tolérance or (±5 %) ou argent (±10 %)', async () => {
    const { resistorBands, actualResistance } = await import('./catalog');
    expect(resistorBands(4700)).toEqual(['jaune', 'violet', 'rouge', 'or']);
    expect(resistorBands(1e6)).toEqual(['marron', 'noir', 'vert', 'argent']);
    expect(resistorBands(4700, 0.1)[3]).toBe('argent');
    for (let k = 0; k < 50; k++) {
      const r = actualResistance(1e6, `s${k}`);
      expect(Math.abs(r / 1e6 - 1)).toBeLessThanOrEqual(0.1);
    }
  });
});
