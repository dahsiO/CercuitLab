import { describe, expect, it } from 'vitest';
import { LAB_BULB } from './bulb';
import { linearRegression, solveLinearSystem } from './linalg';
import type { CircuitElement, Netlist } from './netlist';
import { solveCircuit, voltageBetween } from './solver';

const R = (id: string, a: string, b: string, resistance: number): CircuitElement => ({ kind: 'resistor', id, a, b, resistance });
const E = (id: string, pos: string, neg: string, emf: number, internalResistance = 0, currentLimit?: number): CircuitElement => ({
  kind: 'vsource',
  id,
  pos,
  neg,
  emf,
  internalResistance,
  currentLimit,
});
const W = (id: string, a: string, b: string): CircuitElement => ({ kind: 'wire', id, a, b });
const cur = (net: Netlist, id: string) => solveCircuit(net).currents.get(id) as number;

const TOL_A = 1e-5;

describe('Gauss avec pivot partiel', () => {
  it('résout un système nécessitant un pivotage', () => {
    const x = solveLinearSystem(
      [
        [0, 2, 1],
        [1, 1, 1],
        [2, 1, 0],
      ],
      [7, 6, 4],
    );
    expect(x).not.toBeNull();
    const [a, b, c] = x as number[];
    expect(a).toBeCloseTo(1, 10);
    expect(b).toBeCloseTo(2, 10);
    expect(c).toBeCloseTo(3, 10);
  });
  it('détecte une matrice singulière', () => {
    expect(
      solveLinearSystem(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });
});

describe('Lois de base', () => {
  it('loi d’Ohm : 10 V sur 1 kΩ → 10 mA', () => {
    const net: Netlist = { elements: [E('E', 'a', 'gnd', 10), R('R', 'a', 'gnd', 1000)] };
    const sol = solveCircuit(net);
    expect(sol.ok).toBe(true);
    expect(sol.currents.get('R')).toBeCloseTo(0.01, 9);
    expect(sol.currents.get('E')).toBeCloseTo(0.01, 9);
  });

  it('les fils fusionnent les nœuds sans résistance', () => {
    const net: Netlist = {
      elements: [E('E', 'p', 'n', 5), W('w1', 'p', 'x'), R('R', 'x', 'y', 500), W('w2', 'y', 'n')],
    };
    const sol = solveCircuit(net);
    expect(sol.currents.get('R')).toBeCloseTo(0.01, 9);
    expect(voltageBetween(sol, 'x', 'p')).toBeCloseTo(0, 9);
  });

  it('résistances en série et en parallèle', () => {
    const series: Netlist = { elements: [E('E', 'a', '0', 12), R('R1', 'a', 'b', 100), R('R2', 'b', '0', 200)] };
    expect(cur(series, 'R1')).toBeCloseTo(0.04, 9);
    const parallel: Netlist = { elements: [E('E', 'a', '0', 12), R('R1', 'a', '0', 100), R('R2', 'a', '0', 300)] };
    expect(cur(parallel, 'E')).toBeCloseTo(12 / 75, 9);
  });
});

describe('Valeurs de référence du labo', () => {
  /**
   * Deux sources, trois branches reliées entre le nœud N et la masse 0 :
   *  - branche 1 : E1 (+ vers R1) puis R1 → N        (courant i1 de E1 vers N)
   *  - branche 2 : N → R2 → borne − de E2, borne + de E2 à la masse (i2 de N vers E2)
   *  - branche commune : R3 entre N et la masse        (i3 = i1 − i2)
   */
  const twoSources = (e1: number, r1: number, e2: number, r2: number, r3: number): Netlist => ({
    elements: [
      E('E1', 'p1', '0', e1),
      R('R1', 'p1', 'N', r1),
      E('E2', '0', 'p2', e2),
      R('R2', 'N', 'p2', r2),
      R('R3', 'N', '0', r3),
    ],
  });

  it('5 V / 3300 Ω, 2 V / 2200 Ω, commune 680 Ω', () => {
    const net = twoSources(5, 3300, 2, 2200, 680);
    expect(Math.abs(cur(net, 'R1') - 1.433e-3)).toBeLessThan(TOL_A);
    expect(Math.abs(cur(net, 'R2') - 1.033e-3)).toBeLessThan(TOL_A);
    expect(Math.abs(cur(net, 'R3') - 0.4e-3)).toBeLessThan(TOL_A);
  });

  it('8 V / 3300 Ω, 4 V / 4700 Ω, commune 470 Ω', () => {
    const net = twoSources(8, 3300, 4, 4700, 470);
    expect(Math.abs(cur(net, 'R1') - 2.244e-3)).toBeLessThan(TOL_A);
    expect(Math.abs(cur(net, 'R2') - 0.978e-3)).toBeLessThan(TOL_A);
    expect(Math.abs(cur(net, 'R3') - 1.266e-3)).toBeLessThan(TOL_A);
  });

  it('diviseur de tension 10 V, 1 kΩ + 100 Ω → U2 = 0,909 V', () => {
    const net: Netlist = { elements: [E('E', 'a', '0', 10), R('R1', 'a', 'b', 1000), R('R2', 'b', '0', 100)] };
    const sol = solveCircuit(net);
    expect(voltageBetween(sol, 'b', '0')).toBeCloseTo(0.909, 3);
  });

  it('diviseur de courant 1 kΩ // 2,2 kΩ sous 10 V', () => {
    const net: Netlist = { elements: [E('E', 'a', '0', 10), R('R1', 'a', '0', 1000), R('R2', 'a', '0', 2200)] };
    const sol = solveCircuit(net);
    const i1 = sol.currents.get('R1') as number;
    const i2 = sol.currents.get('R2') as number;
    const it = sol.currents.get('E') as number;
    expect(Math.abs(i1 - 10e-3)).toBeLessThan(TOL_A);
    expect(Math.abs(i2 - 4.545e-3)).toBeLessThan(TOL_A);
    expect(Math.abs(it - 14.545e-3)).toBeLessThan(TOL_A);
    // Règle du diviseur de courant : I1 = I · R2 / (R1 + R2).
    expect(i1).toBeCloseTo((it * 2200) / 3200, 9);
  });

  it('adaptation d’impédance : E = 10 V, r = 100 Ω, X = 100 Ω → P = 250 mW (maximum)', () => {
    const power = (x: number) => {
      const sol = solveCircuit({ elements: [E('E', 'a', '0', 10, 100), R('X', 'a', '0', x)] });
      const i = sol.currents.get('X') as number;
      return i * i * x;
    };
    expect(power(100)).toBeCloseTo(0.25, 9);
    let bestX = 0;
    let bestP = 0;
    for (let x = 1; x <= 1500; x += 1) {
      const p = power(x);
      if (p > bestP) {
        bestP = p;
        bestX = x;
      }
    }
    expect(bestX).toBe(100);
    expect(power(90)).toBeLessThan(0.25);
    expect(power(110)).toBeLessThan(0.25);
  });

  it('ampoule : la caractéristique U(I) n’est pas une droite', () => {
    const points: { x: number; y: number }[] = [];
    for (let u = 0.5; u <= 6; u += 0.5) {
      const sol = solveCircuit({ elements: [E('E', 'a', '0', u), { kind: 'bulb', id: 'L', a: 'a', b: '0', model: LAB_BULB }] });
      expect(sol.ok).toBe(true);
      points.push({ x: sol.currents.get('L') as number, y: u });
    }
    // La résistance U/I augmente fortement avec le courant (filament qui chauffe).
    const rFirst = points[0].y / points[0].x;
    const rLast = points[points.length - 1].y / points[points.length - 1].x;
    expect(rLast / rFirst).toBeGreaterThan(2);
    // Une droite passant par les points aurait r² ≈ 1 et une ordonnée à l'origine nulle.
    const reg = linearRegression(points);
    expect(reg).not.toBeNull();
    expect(Math.abs((reg as { intercept: number }).intercept)).toBeGreaterThan(0.3);
    // Point nominal : 6 V → 100 mA.
    expect(points[points.length - 1].x).toBeCloseTo(0.1, 4);
  });
});

describe('Composants', () => {
  it('source réelle (pile) : U = E − r·I', () => {
    const sol = solveCircuit({ elements: [E('P', 'a', '0', 1.5, 0.5), R('R', 'a', '0', 10)] });
    const i = sol.currents.get('P') as number;
    expect(i).toBeCloseTo(1.5 / 10.5, 9);
    expect(voltageBetween(sol, 'a', '0')).toBeCloseTo(1.5 - 0.5 * i, 9);
  });

  it('potentiomètre : curseur = diviseur de tension', () => {
    const sol = solveCircuit({
      elements: [
        E('E', 'a', '0', 10),
        { kind: 'potentiometer', id: 'P', a: 'a', b: '0', wiper: 'w', resistance: 2200, position: 0.25 },
      ],
    });
    expect(voltageBetween(sol, 'w', '0')).toBeCloseTo(7.5, 6);
  });

  it('interrupteur ouvert / fermé', () => {
    const net = (closed: boolean): Netlist => ({
      elements: [E('E', 'a', '0', 10), { kind: 'switch', id: 'K', a: 'a', b: 'b', closed }, R('R', 'b', '0', 1000)],
    });
    expect(cur(net(true), 'R')).toBeCloseTo(0.01, 9);
    expect(Math.abs(cur(net(false), 'R'))).toBeLessThan(1e-12);
    expect(solveCircuit(net(false)).issues.some((i) => i.kind === 'open-circuit')).toBe(true);
  });

  it('limitation de courant : passage en mode CC', () => {
    const sol = solveCircuit({ elements: [E('E', 'a', '0', 10, 0, 0.05), R('R', 'a', '0', 10)] });
    expect(sol.sourceMode.get('E')).toBe('CC');
    expect(sol.currents.get('E')).toBeCloseTo(0.05, 9);
    expect(voltageBetween(sol, 'a', '0')).toBeCloseTo(0.5, 9);
  });
});

describe('Diagnostics', () => {
  it('court-circuit franc d’une source idéale', () => {
    const sol = solveCircuit({ elements: [E('E', 'a', '0', 10), W('w', 'a', '0')] });
    expect(sol.ok).toBe(false);
    expect(sol.issues.some((i) => i.kind === 'short-circuit')).toBe(true);
  });

  it('court-circuit d’une alimentation limitée : courant = limite, tension nulle', () => {
    const sol = solveCircuit({ elements: [E('E', 'a', '0', 10, 0, 1), W('w', 'a', '0'), R('R', 'a', 'b', 10)] });
    expect(sol.ok).toBe(true);
    expect(sol.currents.get('E')).toBeCloseTo(1, 9);
    expect(sol.issues.some((i) => i.kind === 'short-circuit')).toBe(true);
  });

  it('circuit ouvert et nœuds flottants', () => {
    const sol = solveCircuit({ elements: [E('E', 'a', '0', 10), R('R1', 'a', 'b', 100), R('R2', 'c', '0', 100)] });
    expect(sol.ok).toBe(true);
    expect(sol.issues.some((i) => i.kind === 'open-circuit')).toBe(true);
    const floating = sol.issues.find((i) => i.kind === 'floating-node');
    expect(floating?.nodes).toEqual(expect.arrayContaining(['b', 'c']));
  });

  it('deux sources idéales en parallèle direct → singulier', () => {
    const sol = solveCircuit({ elements: [E('E1', 'a', '0', 10), E('E2', 'a', '0', 5)] });
    expect(sol.ok).toBe(false);
    expect(sol.issues.some((i) => i.kind === 'singular')).toBe(true);
  });

  it('composantes isolées : chacune sa masse', () => {
    const sol = solveCircuit({
      elements: [E('E1', 'a', 'g1', 10), R('R1', 'a', 'g1', 10), E('E2', 'b', 'g2', 3), R('R2', 'b', 'g2', 10)],
    });
    expect(voltageBetween(sol, 'b', 'g2')).toBeCloseTo(3, 9);
    expect(voltageBetween(sol, 'a', 'b')).toBeNull();
  });
});

describe('Calibrage de l’ampoule sur le labo réel', () => {
  it('deux ampoules en parallèle + 25 Ω sous 7,4 V : environ 0,17 A (±15 %)', () => {
    const sol = solveCircuit({
      elements: [
        E('E', 'a', 'g', 7.4),
        R('R', 'a', 'b', 25),
        { kind: 'bulb', id: 'L1', a: 'b', b: 'g', model: LAB_BULB },
        { kind: 'bulb', id: 'L2', a: 'b', b: 'g', model: LAB_BULB },
      ],
    });
    expect(sol.ok).toBe(true);
    const i = sol.currents.get('E') as number;
    expect(i).toBeGreaterThan(0.17 * 0.85);
    expect(i).toBeLessThan(0.17 * 1.15);
  });
});
