/**
 * Les labos JSON sont valides et chaque manipulation jouable est réalisable :
 * on câble automatiquement le schéma attendu sur une paillasse virtuelle et on
 * vérifie que la vérification topologique l'accepte.
 */

import { describe, expect, it } from 'vitest';
import type { BenchPart, Cable } from '../engine/bench';
import { actualResistance, type PartType } from '../engine/catalog';
import type { SchemaComponent } from '../engine/experiment';
import { buildBenchGraph, compareTopology } from '../engine/topology';
import { LABS } from './index';

const at = { x: 0, y: 0, rotation: 0 as const };

/** Construit une paillasse qui réalise exactement le schéma (sans appareils). */
function benchFor(components: SchemaComponent[], aliases: Record<string, string> = {}): { parts: BenchPart[]; cables: Cable[] } {
  const parts: BenchPart[] = [];
  const cables: Cable[] = [];
  const canon = (n: string) => aliases[n] ?? n;
  // Ampèremètres du schéma : leurs deux nœuds sont fusionnés.
  const merged = new Map<string, string>();
  for (const c of components) if (c.type === 'ammeter' && c.nodes[0] && c.nodes[1]) merged.set(canon(c.nodes[1]), canon(c.nodes[0]));
  const node = (n: string) => {
    let x = canon(n);
    while (merged.has(x)) x = merged.get(x) as string;
    return x;
  };
  const firstTerminal = new Map<string, { partId: string; terminal: string }>();
  let k = 0;
  const connect = (partId: string, terminal: string, n: string | null) => {
    if (n === null) return;
    const key = node(n);
    const first = firstTerminal.get(key);
    if (!first) firstTerminal.set(key, { partId, terminal });
    else cables.push({ id: `c${k++}`, from: first, to: { partId, terminal }, color: 'red' });
  };
  for (const c of components) {
    const id = `p-${c.id}`;
    const terms: Record<string, string[]> = {
      'dc-source': ['+', '−'],
      battery: ['+', '−'],
      resistor: ['a', 'b'],
      bulb: ['a', 'b'],
      switch: ['a', 'b'],
      potentiometer: ['a', 'w', 'b'],
    };
    if (c.type === 'ammeter' || c.type === 'voltmeter') continue;
    if (c.type === 'dc-source') parts.push({ id, type: 'topward', ...at, voltage: c.value ?? 5, currentLimit: 1, outputOn: false });
    else if (c.type === 'battery') parts.push({ id, type: 'battery', ...at, emf: 1.5, internalResistance: 0.5 });
    else if (c.type === 'resistor') parts.push({ id, type: 'resistor', ...at, nominal: c.value ?? 100, actual: actualResistance(c.value ?? 100, id) });
    else if (c.type === 'bulb') parts.push({ id, type: 'bulb', ...at, screwed: true, burned: false });
    else if (c.type === 'switch') parts.push({ id, type: 'switch', ...at, closed: true });
    else {
      const type: PartType = c.value === 55 ? 'pot55' : c.value === 10 ? 'rheostat' : 'pot2k2';
      parts.push({ id, type, ...at, position: 0.5 } as BenchPart);
    }
    terms[c.type].forEach((t, i) => connect(id, t, c.nodes[i] ?? null));
  }
  return { parts, cables };
}

describe('Labos JSON', () => {
  it('12 labos, du tutoriel (labo 0) au labo 10, plus le Dépannage (11), tous jouables', () => {
    expect(LABS.map((l) => l.number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(LABS.filter((l) => l.status === 'playable').map((l) => l.number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  for (const lab of LABS) {
    for (const m of lab.manipulations) {
      const comps = m.schema.components.filter((c) => c.type !== 'ammeter' && c.type !== 'voltmeter');
      const connected = comps.every((c) => c.nodes.some((n) => n !== null && m.schema.components.some((o) => o !== c && o.nodes.includes(n))));
      if (!m.requiresVerification || !connected || comps.length === 0) continue;
      it(`${lab.id} › ${m.id} : le schéma câblé à l'identique est accepté`, () => {
        const { parts, cables } = benchFor(m.schema.components, m.schema.aliases);
        const res = compareTopology(m.schema, buildBenchGraph(parts, cables));
        expect(res.messages).toEqual(['Montage conforme au schéma. Tu peux allumer la source.']);
      });
    }
  }
});
