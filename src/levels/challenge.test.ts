/**
 * Défi 0e (diviseur avec le moins de câbles) : depuis n'importe quel montage
 * de départ, l'aide (étape suivante = montage automatique pas à pas) aboutit à
 * un montage accepté avec exactement le nombre minimal de câbles.
 */

import { describe, expect, it } from 'vitest';
import { applyAssemblyAction, circuitCableCount, minimumCables, nextAssemblyStep, planAssembly, type BenchState } from '../engine/assembly';
import type { BenchPart, Cable } from '../engine/bench';
import { PART_SPECS } from '../engine/catalog';
import type { Manipulation } from '../engine/experiment';
import { mulberry32 } from '../engine/rng';
import { buildBenchGraph, compareTopology } from '../engine/topology';
import { LABS } from './index';
import { wire } from './playthroughKit';

const m = LABS.find((l) => l.id === 'labo-00')?.manipulations.find((x) => x.id === '0e') as Manipulation;
const MIN = minimumCables(m.schema);
const challenge = { schema: m.schema, requiresVerification: true, minimizeCables: true };

function finish(start: BenchState): { end: BenchState; steps: number } {
  const steps = planAssembly({ ...challenge, ...start });
  let end = start;
  for (const s of steps) end = applyAssemblyAction(end, s);
  return { end, steps: steps.length };
}

function expectMinimal(start: BenchState, label: string) {
  const { end } = finish(start);
  const res = compareTopology(m.schema, buildBenchGraph(end.parts, end.cables));
  expect(res.ok, `${label} : ${res.messages.join(' | ')}`).toBe(true);
  expect(circuitCableCount(end.parts, end.cables), label).toBe(MIN);
  // Ensuite, l'aide n'a plus rien à proposer.
  expect(planAssembly({ ...challenge, ...end, verified: true }), label).toEqual([]);
}

/** Montage avec la convention de couleur IMPOSÉE (ancienne règle : un câble de plus que le minimum). */
function conventional(): BenchState {
  let st: BenchState = { parts: [], cables: [] };
  for (const s of planAssembly({ schema: m.schema, parts: [], cables: [], requiresVerification: false, strictConventions: true })) st = applyAssemblyAction(st, s);
  return st;
}

/** Montages de départ aléatoires : montage partiel, câbles en double ou inutiles, résistances déplacées. */
function randomStart(seed: number): BenchState {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)];
  const base = rng() < 0.5 ? conventional() : { parts: wire(m).parts, cables: wire(m).cables };
  let parts: BenchPart[] = base.parts.map((p) => (p.type === 'topward' ? { ...p, outputOn: false } : p));
  let cables: Cable[] = [...base.cables];
  const plate = parts.find((p) => p.type === 'plaque');
  const holes = PART_SPECS.plaque.terminals.map((t) => t.id);
  // Résistances enclenchées sur des bornes tirées au hasard.
  if (plate && rng() < 0.6) {
    for (const r of parts.filter((p) => p.type === 'resistor')) {
      if (rng() < 0.5) continue;
      const [ha, hb] = [pick(holes), pick(holes)];
      if (ha === hb) continue;
      cables = cables.filter((c) => !(c.contact && c.from.partId === r.id));
      cables.push({ id: `k-${seed}-${r.id}-a`, from: { partId: r.id, terminal: 'a' }, to: { partId: plate.id, terminal: ha }, color: 'black', contact: true });
      cables.push({ id: `k-${seed}-${r.id}-b`, from: { partId: r.id, terminal: 'b' }, to: { partId: plate.id, terminal: hb }, color: 'black', contact: true });
    }
  }
  // Câbles en trop entre bornes existantes.
  const terms = parts.flatMap((p) => PART_SPECS[p.type].terminals.map((t) => ({ partId: p.id, terminal: t.id })));
  for (let k = Math.floor(rng() * 4); k > 0; k--) cables.push({ id: `x-${seed}-${k}`, from: pick(terms), to: pick(terms), color: 'blue' });
  // Câbles retirés au hasard (montage à moitié fait).
  cables = cables.filter((c) => c.contact || rng() < 0.7);
  if (rng() < 0.2) parts = parts.filter((p) => p.type !== 'plaque');
  return { parts, cables: cables.filter((c) => parts.some((p) => p.id === c.from.partId) && parts.some((p) => p.id === c.to.partId)) };
}

describe('Défi 0e : l’aide aboutit toujours au minimum de câbles', () => {
  it('le minimum du diviseur est de 2 câbles', () => expect(MIN).toBe(2));

  it('depuis une paillasse vide', () => expectMinimal({ parts: [], cables: [] }, 'vide'));

  it('l’aide ordinaire atteint déjà le minimum : la convention ne coûte plus de câble', () => {
    let st: BenchState = { parts: [], cables: [] };
    for (const s of planAssembly({ schema: m.schema, parts: [], cables: [], requiresVerification: false })) st = applyAssemblyAction(st, s);
    expect(circuitCableCount(st.parts, st.cables)).toBe(MIN);
  });

  it('depuis un montage qui impose la convention de couleur (câble en trop)', () => {
    const st = conventional();
    expect(circuitCableCount(st.parts, st.cables)).toBeGreaterThan(MIN);
    const first = nextAssemblyStep({ ...challenge, ...st });
    expect(['remove-cable', 'improve', 'move-part']).toContain(first?.kind);
    expect(first?.text).toMatch(/Défi/);
    expectMinimal(st, 'convention');
  });

  it('depuis le montage du joueur sans plaque (résistances posées sur la paillasse)', () => {
    const b = wire(m);
    expectMinimal({ parts: b.parts.map((p) => (p.type === 'topward' ? { ...p, outputOn: false } : p)), cables: b.cables }, 'sans plaque');
  });

  for (let seed = 1; seed <= 60; seed++) {
    it(`depuis un montage de départ aléatoire n°${seed}`, () => expectMinimal(randomStart(seed), `graine ${seed}`));
  }

  it('les départs aléatoires exercent bien le défi (câbles retirés, résistances déplacées ou rangées)', () => {
    const kinds = new Map<string, number>();
    for (let seed = 1; seed <= 60; seed++) {
      const st = randomStart(seed);
      for (const s of planAssembly({ ...challenge, ...st })) {
        const k = s.kind === 'remove-cable' && s.reason === 'surplus' ? 'surplus' : s.kind === 'remove-part' && s.reason === 'misplaced' ? 'misplaced' : s.kind;
        kinds.set(k, (kinds.get(k) ?? 0) + 1);
      }
    }
    expect(kinds.get('surplus') ?? 0).toBeGreaterThan(10);
    expect((kinds.get('move-part') ?? 0) + (kinds.get('improve') ?? 0)).toBeGreaterThan(3);
  });

  it('l’aide ordinaire (hors défi) n’est pas modifiée', () => {
    const st = conventional();
    const steps = planAssembly({ schema: m.schema, ...st, requiresVerification: true });
    expect(steps.map((s) => s.kind)).toEqual(['verify']);
  });
});
