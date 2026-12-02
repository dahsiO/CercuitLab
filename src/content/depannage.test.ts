import { describe, expect, it } from 'vitest';
import { benchToNetlist } from '../engine/bench';
import { simulate } from '../engine/simulation';
import { buildBenchGraph, compareTopology } from '../engine/topology';
import { DEPANNAGE_LAB, FAULTS } from './depannage';

describe('labo « Dépannage »', () => {
  it('au moins 5 pannes différentes', () => {
    const faults = new Set(DEPANNAGE_LAB.manipulations.map((m) => m.questions.find((q) => q.id === 'panne')).map((q) => (q?.type === 'qcm' ? q.answer : -1)));
    expect(faults.size).toBeGreaterThanOrEqual(5);
    expect([...faults].every((f) => f >= 0 && f < FAULTS.length)).toBe(true);
  });

  for (const m of DEPANNAGE_LAB.manipulations) {
    it(`${m.id} : le montage de départ est câblé, source éteinte et réglée, et il est bien en panne`, () => {
      const bench = m.initialBench;
      expect(bench).toBeDefined();
      if (!bench) return;
      expect(bench.parts.length).toBeGreaterThanOrEqual(3);
      const src = bench.parts.find((p) => p.type === 'topward');
      expect(src && src.type === 'topward' && !src.outputOn && src.voltage > 0).toBe(true);
      // Panne : soit la topologie ne correspond plus au schéma, soit une valeur / un réglage est faux.
      const topo = compareTopology(m.schema, buildBenchGraph(bench.parts, bench.cables));
      const wrongValue = bench.parts.some((p) => p.type === 'resistor' && !m.schema.components.some((c) => c.type === 'resistor' && c.value === p.nominal));
      const openSwitch = bench.parts.some((p) => p.type === 'switch' && !p.closed);
      const lead = bench.cables.some((c) => [c.from, c.to].some((r) => r.terminal === 'VΩ'));
      expect(!topo.ok || wrongValue || openSwitch || lead).toBe(true);
      // Allumée, la source ne provoque aucun incident destructif (on peut chercher la panne en mesurant).
      const on = bench.parts.map((p) => (p.type === 'topward' ? { ...p, outputOn: true } : p));
      expect(simulate({ ...benchToNetlist(on, bench.cables), realistic: false }).events).toEqual([]);
    });
  }
});
