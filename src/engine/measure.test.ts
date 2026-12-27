import { describe, expect, it } from 'vitest';
import { LAB_BULB } from './bulb';
import type { CircuitElement, Netlist } from './netlist';
import { measure } from './measure';
import { simulate } from './simulation';

const R = (id: string, a: string, b: string, resistance: number): CircuitElement => ({ kind: 'resistor', id, a, b, resistance });
const E = (id: string, pos: string, neg: string, emf: number, internalResistance = 0): CircuitElement => ({
  kind: 'vsource',
  id,
  pos,
  neg,
  emf,
  internalResistance,
});

/** 10 V, 1 kΩ (haut) + 100 Ω (bas). */
const divider: Netlist = { elements: [E('E', 'a', '0', 10), R('R1', 'a', 'b', 1000), R('R2', 'b', '0', 100)] };
/** Circuit série 10 V – 1 kΩ, ouvert entre x et y pour y insérer un ampèremètre. */
const seriesOpen: Netlist = { elements: [E('E', 'a', '0', 10), R('R', 'a', 'x', 1000), { kind: 'wire', id: 'w', a: 'y', b: '0' }] };

describe('measure() — multimètres digitaux', () => {
  it('Fluke en V : valeur arrondie, ΔX = 1 digit, valeur vraie', () => {
    const m = measure(divider, { com: '0', input: 'b' }, { model: 'fluke', state: { mode: 'V' } });
    expect(m.reading.status).toBe('ok');
    expect(m.reading.text).toBe('0.9091');
    expect(m.reading.unit).toBe('V');
    expect(m.reading.uncertainty).toBeCloseTo(1e-4, 12);
    expect(m.trueValue).toBeCloseTo(10 / 11, 9);
    expect(m.reading.adequateRange).toBe(true);
  });

  it('signe négatif si COM est du mauvais côté', () => {
    const m = measure(divider, { com: 'b', input: '0' }, { model: 'fluke', state: { mode: 'V' } });
    expect(m.reading.value).toBeCloseTo(-0.9091, 4);
  });

  it('Wavetek : un digit de moins, calibre trop petit → OL, trop grand → peu précis', () => {
    const ok = measure(divider, { com: '0', input: 'a' }, { model: 'wavetek', state: { mode: 'V', range: 2 } });
    expect(ok.reading.text).toBe('10.00');
    expect(ok.reading.uncertainty).toBeCloseTo(0.01, 12);
    const ol = measure(divider, { com: '0', input: 'a' }, { model: 'wavetek', state: { mode: 'V', range: 1 } });
    expect(ol.reading.status).toBe('OL');
    const coarse = measure(divider, { com: '0', input: 'b' }, { model: 'wavetek', state: { mode: 'V', range: 3 } });
    expect(coarse.reading.text).toBe('0.9');
    expect(coarse.reading.adequateRange).toBe(false);
  });

  it('ampèremètre en série : courant positif de A vers COM', () => {
    const m = measure(seriesOpen, { input: 'x', com: 'y' }, { model: 'fluke', state: { mode: 'A' } });
    expect(m.reading.status).toBe('ok');
    expect(m.reading.unit).toBe('mA');
    expect(m.reading.text).toBe('10.000');
    expect(m.trueValue).toBeCloseTo(0.01, 9);
    const reversed = measure(seriesOpen, { input: 'y', com: 'x' }, { model: 'fluke', state: { mode: 'A' } });
    expect(reversed.reading.value).toBeCloseTo(-0.01, 6);
  });

  it('ampèremètre en parallèle sur une source : le fusible fond', () => {
    const m = measure(divider, { input: 'a', com: '0' }, { model: 'fluke', state: { mode: 'A' } });
    expect(m.events.some((e) => e.type === 'protection-tripped')).toBe(true);
    expect(m.reading.status).toBe('tripped');
  });

  it('ampèremètre Fluke en parallèle sur une alimentation limitée à 1 A : le fusible de 440 mA fond', () => {
    const limited: Netlist = { elements: [{ kind: 'vsource', id: 'E', pos: 'a', neg: '0', emf: 6, internalResistance: 0, currentLimit: 1 }] };
    const m = measure(limited, { input: 'a', com: '0' }, { model: 'fluke', state: { mode: 'A' } });
    expect(m.reading.status).toBe('tripped');
  });

  it('courant supérieur au calibre manuel : le fusible fond (Wavetek 2 mA)', () => {
    const m = measure(seriesOpen, { input: 'x', com: 'y' }, { model: 'wavetek', state: { mode: 'A', range: 0 } });
    expect(m.reading.status).toBe('tripped');
  });

  it('mode réaliste : la résistance interne du shunt perturbe la mesure', () => {
    const net: Netlist = { elements: [E('E', 'a', '0', 1), R('R', 'a', 'x', 10), { kind: 'wire', id: 'w', a: 'y', b: '0' }] };
    const ideal = measure(net, { input: 'x', com: 'y' }, { model: 'wavetek', state: { mode: 'A', range: 2 } });
    const real = measure(net, { input: 'x', com: 'y' }, { model: 'wavetek', state: { mode: 'A', range: 2 } }, { realistic: true });
    expect(ideal.reading.value).toBeCloseTo(0.1, 6);
    expect(real.reading.value).toBeCloseTo(1 / 11, 4); // shunt de 1 Ω en série avec 10 Ω
    expect(real.trueValue).toBeCloseTo(0.1, 6);
  });

  it.each(['fluke', 'wavetek'] as const)('ohmmètre %s débranché : OL, sans erreur de circuit', (model) => {
    for (const realistic of [false, true]) {
      const state = { mode: 'ohm' as const, range: model === 'fluke' ? ('auto' as const) : 2, tripped: false };
      const nodes = { A: 'm.A', COM: 'm.COM', 'VΩ': 'm.V', '200mA': 'm.200mA', '10A': 'm.10A' };
      const r = simulate({ elements: [], instruments: [{ id: 'm', model, nodes, state }], realistic });
      expect(r.solution.ok).toBe(true);
      expect(r.readings.get('m')?.status).toBe('OL');
    }
  });

  it('ohmmètre : hors tension OK, sous tension ERR, circuit ouvert OL', () => {
    const passive: Netlist = { elements: [R('R', 'a', 'b', 1000)] };
    const ok = measure(passive, { input: 'a', com: 'b' }, { model: 'fluke', state: { mode: 'ohm' } });
    expect(ok.reading.status).toBe('ok');
    expect(ok.reading.unit).toBe('kΩ');
    expect(ok.reading.text).toBe('1.0000');
    const powered = measure(divider, { input: 'b', com: '0' }, { model: 'fluke', state: { mode: 'ohm' } });
    expect(powered.reading.status).toBe('ERR');
    const open = measure(passive, { input: 'a', com: 'z' }, { model: 'fluke', state: { mode: 'ohm' } });
    expect(open.reading.status).toBe('OL');
    const big = measure({ elements: [R('R', 'a', 'b', 1e6)] }, { input: 'a', com: 'b' }, { model: 'fluke', state: { mode: 'ohm' } });
    expect(big.reading.text).toBe('1.0000');
    expect(big.reading.unit).toBe('MΩ');
  });
});

describe('measure() — appareils analogiques', () => {
  it('Avometer : ΔX = ½ graduation, aiguille en butée si calibre trop petit', () => {
    const m = measure(divider, { com: '0', input: 'a' }, { model: 'avometer', state: { mode: 'V', range: 1 } });
    expect(m.reading.status).toBe('ok');
    expect(m.reading.deflection).toBeCloseTo(1, 6);
    expect(m.reading.uncertainty).toBeCloseTo(10 / 50 / 2, 12);
    const small = measure(divider, { com: '0', input: 'b' }, { model: 'avometer', state: { mode: 'V', range: 0 } });
    expect(small.reading.value).toBeCloseTo(0.909, 3);
    expect(small.reading.uncertainty).toBeCloseTo(3 / 60 / 2, 12);
  });

  it('Avometer branché à l’envers : aiguille en butée à gauche', () => {
    const m = measure(divider, { com: 'a', input: '0' }, { model: 'avometer', state: { mode: 'V', range: 2 } });
    expect(m.reading.status).toBe('reverse');
  });

  it('Avometer en ampèremètre sur une source : le disjoncteur saute', () => {
    const m = measure(divider, { com: '0', input: 'a' }, { model: 'avometer', state: { mode: 'A', range: 2 } });
    expect(m.reading.status).toBe('tripped');
    expect(m.reading.text).toBe('CUT-OUT');
  });

  it('voltmètre analogique : le calibre dépend de la borne, perturbation en mode réaliste', () => {
    // Diviseur à haute impédance : 2 × 1 MΩ sous 10 V.
    const hiZ: Netlist = { elements: [E('E', 'a', '0', 10), R('R1', 'a', 'b', 1e6), R('R2', 'b', '0', 1e6)] };
    const ideal = measure(hiZ, { com: '0', input: 'b', terminal: '15' }, { model: 'analog-voltmeter' });
    expect(ideal.reading.value).toBeCloseTo(5, 4);
    expect(ideal.reading.uncertainty).toBeCloseTo(0.1, 12);
    expect(ideal.reading.inputTerminal).toBe('15');
    const real = measure(hiZ, { com: '0', input: 'b', terminal: '15' }, { model: 'analog-voltmeter' }, { realistic: true });
    // 15 kΩ en parallèle sur 1 MΩ : la tension s'effondre (≈ 0,147 V).
    const rp = 1 / (1 / 1e6 + 1 / 15e3);
    expect(real.reading.value).toBeCloseTo((10 * rp) / (1e6 + rp), 4);
    expect(real.trueValue).toBeCloseTo(5, 4);
  });
});

describe('simulate() — événements', () => {
  it('un ampèremètre en série ferme la boucle : pas de « circuit ouvert »', () => {
    const sim = simulate({
      elements: seriesOpen.elements,
      instruments: [{ id: 'm', model: 'fluke', state: { mode: 'A', range: 'auto', tripped: false }, nodes: { A: 'x', COM: 'y', 'VΩ': 'm.v' } }],
      realistic: false,
    });
    expect(sim.solution.issues.some((i) => i.kind === 'open-circuit')).toBe(false);
  });

  it('ampoule en surtension : elle grille et le circuit s’ouvre', () => {
    const sim = simulate({
      elements: [
        E('E', 'a', '0', 12),
        { kind: 'bulb', id: 'L', a: 'a', b: '0', model: LAB_BULB },
      ],
      instruments: [],
      realistic: false,
    });
    expect(sim.events).toEqual([expect.objectContaining({ type: 'bulb-burned', elementId: 'L' })]);
    expect(sim.solution.currents.get('E')).toBeCloseTo(0, 9);
  });
});

describe('Ampèremètre analogique Pekly', () => {
  const inst = (terminal: string, state: Partial<{ blown: string[] }> = {}) => ({
    id: 'PK',
    model: 'pekly' as const,
    state: { mode: 'A' as const, range: 0, tripped: false, blown: state.blown ?? [] },
    nodes: { COM: 'y', '10m': terminal === '10m' ? 'x' : 'PK.10m', '30m': terminal === '30m' ? 'x' : 'PK.30m', '100m': terminal === '100m' ? 'x' : 'PK.100m', '300m': terminal === '300m' ? 'x' : 'PK.300m', '1': terminal === '1' ? 'x' : 'PK.1' },
  });

  it('le calibre est celui de la borne rouge utilisée ; double échelle 10 / 30', () => {
    const r = simulate({ elements: seriesOpen.elements, instruments: [inst('30m')], realistic: false }).readings.get('PK');
    expect(r?.status).toBe('ok');
    expect(r?.value).toBeCloseTo(0.01, 6);
    expect(r?.rangeLabel).toBe('30 mA');
    expect(r?.range?.kind === 'analog' && r.range.scaleMax).toBe(30);
    expect(r?.uncertainty).toBeCloseTo(0.03 / 60 / 2, 9);
  });

  it('mode réaliste : shunt de 0,1 V à pleine échelle (10 Ω sur 10 mA)', () => {
    const sim = simulate({ elements: seriesOpen.elements, instruments: [inst('100m')], realistic: true });
    expect(sim.readings.get('PK')?.value).toBeCloseTo(10 / 1001, 6);
  });

  it('aiguille en butée au-delà du calibre, fusible de la borne au-delà de 1,5 × le calibre', () => {
    const pegged = simulate({ elements: [E('E', 'a', '0', 12), R('R', 'a', 'x', 1000), { kind: 'wire', id: 'w', a: 'y', b: '0' }], instruments: [inst('10m')], realistic: false });
    expect(pegged.readings.get('PK')?.status).toBe('OL');
    expect(pegged.events).toEqual([]);
    const blown = simulate({ elements: seriesOpen.elements.map((e) => (e.id === 'R' ? R('R', 'a', 'x', 500) : e)), instruments: [inst('10m')], realistic: false });
    expect(blown.events[0]).toMatchObject({ type: 'protection-tripped', terminal: '10m' });
    expect(blown.readings.get('PK')?.status).toBe('tripped');
    // Le fusible du 30 mA est indépendant : la borne 30 mA fonctionne toujours.
    const other = simulate({ elements: seriesOpen.elements, instruments: [inst('30m', { blown: ['10m'] })], realistic: false });
    expect(other.readings.get('PK')?.status).toBe('ok');
  });
});
