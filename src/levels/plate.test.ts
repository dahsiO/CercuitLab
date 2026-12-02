/**
 * Plaque expérimentale : conventions de couleur et nombre de câbles du
 * planificateur, analyse « montage améliorable » (jamais de faux positif) et
 * jouabilité du labo 0.
 */

import { describe, expect, it } from 'vitest';
import { applyAssemblyAction, circuitCableCount, conventionAffordable, minimumCables, minimumCablesWithConvention, planAssembly, stepText, type AssemblyStep, type BenchState } from '../engine/assembly';
import type { BenchPart, Cable } from '../engine/bench';
import type { Manipulation, Schema } from '../engine/experiment';
import { applyImprovement, findImprovements } from '../engine/improvements';
import { holeColor, isHole, PLATE_RULES } from '../engine/plate';
import { firstViolation } from '../engine/constraints';
import { buildBenchGraph, compareTopology } from '../engine/topology';
import { SYLLABUS } from '../engine/training';
import { trainingLab } from '../engine/trainingLab';
import { LABS } from './index';
import { wire } from './playthroughKit';

const MANIPS: { name: string; m: Manipulation }[] = [
  ...LABS.flatMap((l) => l.manipulations.map((m) => ({ name: `${l.id} › ${m.id}`, m }))),
  ...SYLLABUS.map((x) => ({ name: `entraînement › ${x.circuit.id}`, m: trainingLab(x.circuit).manipulations[0] })),
];

function build(m: Manipulation, conventions = m.challenge !== 'min-cables'): { steps: AssemblyStep[]; end: BenchState } {
  const steps = planAssembly({ schema: m.schema, parts: [], cables: [], requiresVerification: m.requiresVerification, conventions, plateLayout: m.plateLayout });
  let end: BenchState = { parts: [], cables: [] };
  for (const s of steps) end = applyAssemblyAction(end, s);
  return { steps, end };
}

const accepted = (schema: Schema, s: BenchState) => compareTopology(schema, buildBenchGraph(s.parts, s.cables)).ok;

/**
 * Borne inférieure du nombre de câbles : chaque nœud réunit ses bornes hors
 * plaque et (au mieux) une seule borne de la plaque pour toutes ses résistances.
 */
function lowerBound(schema: Schema): number {
  const alias = (n: string) => schema.aliases?.[n] ?? n;
  const groups = new Map<string, number>();
  const plated = new Set<string>();
  for (const c of schema.components) {
    if (c.type === 'ammeter' || c.type === 'voltmeter') continue;
    for (const n of c.nodes) {
      if (!n) continue;
      if (c.type === 'resistor') plated.add(alias(n));
      else groups.set(alias(n), (groups.get(alias(n)) ?? 0) + 1);
    }
  }
  for (const n of plated) groups.set(n, (groups.get(n) ?? 0) + 1);
  return [...groups.values()].reduce((t, g) => t + Math.max(0, g - 1), 0);
}

const terminalType = (parts: BenchPart[], partId: string) => parts.find((p) => p.id === partId)?.type;

describe('Plaque : minimum de câbles d’abord, convention de couleur seulement si elle est gratuite', () => {
  for (const { name, m } of MANIPS) {
    if (!m.schema.components.some((c) => c.type === 'resistor')) continue;
    it(`${name} : jamais un câble de plus que le minimum ; + sur rouge et − sur noir quand ça ne coûte rien`, () => {
      const { end, steps } = build(m);
      expect(accepted(m.schema, end)).toBe(true);
      expect(end.parts.some((p) => p.type === 'plaque')).toBe(true);
      const count = circuitCableCount(end.parts, end.cables);
      // La convention ne coûte jamais de câble : même nombre qu'en l'ignorant complètement.
      const free = build(m, false).end;
      expect(count, name).toBe(circuitCableCount(free.parts, free.cables));
      // (0c impose volontairement sa disposition pour montrer un câble entre deux bornes.)
      if (!m.plateLayout) expect(count, name).toBe(minimumCables(m.schema));
      const lb = lowerBound(m.schema);
      expect(count).toBeGreaterThanOrEqual(lb);
      if (!m.plateLayout) expect(count, name).toBeLessThanOrEqual(lb + 1);
      // Couleur « mal choisie » seulement si la respecter coûterait un câble.
      const costly = minimumCablesWithConvention(m.schema) > count;
      const alias = (n: string | null) => (n ? (m.schema.aliases?.[n] ?? n) : n);
      const srcs = m.schema.components.filter((c) => c.type === 'dc-source' || c.type === 'battery');
      const mixed = (n: string) => srcs.some((c) => alias(c.nodes[0]) === n) && srcs.some((c) => alias(c.nodes[1]) === n);
      let wrong = 0;
      for (const st of steps) {
        if (st.kind !== 'cable' || mixed(alias(st.node) as string)) continue;
        for (const [s, h] of [
          [st.from, st.to],
          [st.to, st.from],
        ]) {
          const t = terminalType(end.parts, s.partId);
          if (!(t === 'topward' || t === 'grey-supply' || t === 'battery') || terminalType(end.parts, h.partId) !== 'plaque' || !isHole(h.terminal)) continue;
          if ((s.terminal === '+' && holeColor(h.terminal) !== 'red') || (s.terminal === '−' && holeColor(h.terminal) !== 'black')) wrong++;
        }
      }
      if (!costly) expect(wrong, `${name} : convention gratuite mais non respectée`).toBe(0);
      const imps = findImprovements(m.schema, end.parts, end.cables, { conventions: conventionAffordable(m.schema, end.parts, end.cables) });
      // Aucun câble inutile ni évitable, et pas de reproche de couleur sur le montage de l'aide.
      expect(imps.filter((x) => x.kind === 'useless-cable' || x.kind === 'shareable').map((x) => x.text)).toEqual([]);
      expect(imps.filter((x) => x.kind === 'convention').map((x) => x.text)).toEqual([]);
      // Les règles de la plaque sont expliquées.
      expect(steps.some((s) => (s.rules ?? []).includes('independent'))).toBe(true);
    });
  }

  it('un circuit à une résistance se monte avec 2 câbles (la convention ne force plus un 3e câble)', () => {
    const m = LABS.find((l) => l.id === 'labo-00')?.manipulations.find((x) => x.id === '0b') as Manipulation;
    if (m.schema.components.filter((c) => c.type === 'resistor').length !== 1) return;
    expect(minimumCables(m.schema)).toBe(2);
    expect(minimumCablesWithConvention(m.schema)).toBe(3);
  });

  it('montages simples : exactement le minimum (une borne par nœud)', () => {
    for (const [lab, id] of [
      ['labo-04', '4a'],
      ['labo-04', '4b'],
      ['labo-04', '4c'],
      ['labo-04', '4d'],
      ['labo-04', '4e'],
      ['labo-00', '0b'],
      ['labo-00', '0d'],
      ['labo-00', '0e'],
    ]) {
      const m = LABS.find((l) => l.id === lab)?.manipulations.find((x) => x.id === id) as Manipulation;
      const { end } = build(m, false);
      expect(circuitCableCount(end.parts, end.cables), id).toBe(lowerBound(m.schema));
    }
  });
});

/** Applique chaque correction proposée : le montage reste accepté et s'améliore. */
function checkSafe(schema: Schema, state: BenchState) {
  const imps = findImprovements(schema, state.parts, state.cables);
  for (const imp of imps) {
    if (imp.kind === 'convention') continue;
    const after = applyImprovement(state, imp);
    expect(accepted(schema, after), `${imp.kind} ${JSON.stringify(imp)}`).toBe(true);
    if (imp.kind === 'useless-cable' || imp.kind === 'shareable') {
      expect(after.cables.filter((c) => !c.contact).length).toBe(state.cables.filter((c) => !c.contact).length - 1);
    }
  }
  return imps;
}

describe('Analyse « montage améliorable »', () => {
  for (const { name, m } of MANIPS) {
    it(`${name} : aucune suggestion ne casse le montage ; un câble en double est repéré`, () => {
      const planned = build(m).end;
      checkSafe(m.schema, planned);
      const b = wire(m);
      const player = { parts: b.parts, cables: b.cables };
      checkSafe(m.schema, player);
      // Câble en double (parallèle à un câble existant) : inutile.
      const c = player.cables[0];
      if (!c) return;
      const dup: Cable = { ...c, id: 'doublon' };
      const imps = checkSafe(m.schema, { parts: player.parts, cables: [...player.cables, dup] });
      expect(imps.some((x) => x.kind === 'useless-cable')).toBe(true);
      // Câble vers une borne vide de la plaque : inutile aussi.
      const plate: BenchPart = { id: 'pl', type: 'plaque', x: 500, y: 300, rotation: 0 };
      const dangling: Cable = { id: 'vide', from: c.from, to: { partId: 'pl', terminal: 'p8' }, color: 'blue' };
      const imps2 = checkSafe(m.schema, { parts: [...player.parts, plate], cables: [...player.cables, dangling] });
      expect(imps2.some((x) => x.kind === 'useless-cable' && x.cableId === 'vide')).toBe(true);
    });
  }

  it('repère un câble évitable entre deux bornes (une résistance pouvait partager la borne) et le + sur une borne noire', () => {
    const m = LABS.find((l) => l.id === 'labo-00')?.manipulations.find((x) => x.id === '0b') as Manipulation;
    const parts: BenchPart[] = [
      { id: 'E', type: 'topward', x: 150, y: 300, rotation: 0, voltage: 10, currentLimit: 1, outputOn: false },
      { id: 'pl', type: 'plaque', x: 550, y: 300, rotation: 0 },
      { id: 'R1', type: 'resistor', x: 450, y: 250, rotation: 0, nominal: 1000, actual: 1000 },
      { id: 'R2', type: 'resistor', x: 600, y: 300, rotation: 270, nominal: 2200, actual: 2200 },
    ];
    const k = (id: string, part: string, t: string, h: string): Cable => ({ id, from: { partId: part, terminal: t }, to: { partId: 'pl', terminal: h }, color: 'black', contact: true });
    const cables: Cable[] = [
      k('k1', 'R1', 'a', 'p1'),
      k('k2', 'R1', 'b', 'p2'),
      k('k3', 'R2', 'a', 'p7'),
      k('k4', 'R2', 'b', 'p3'),
      { id: 'pont', from: { partId: 'pl', terminal: 'p2' }, to: { partId: 'pl', terminal: 'p7' }, color: 'blue' },
      { id: 'plus', from: { partId: 'E', terminal: '+' }, to: { partId: 'pl', terminal: 'p1' }, color: 'red' },
      { id: 'moins', from: { partId: 'E', terminal: '−' }, to: { partId: 'pl', terminal: 'p3' }, color: 'black' },
    ];
    expect(accepted(m.schema, { parts, cables })).toBe(true);
    const imps = checkSafe(m.schema, { parts, cables });
    expect(imps.find((x) => x.kind === 'shareable')).toMatchObject({ cableId: 'pont' });
    expect(imps.filter((x) => x.kind === 'convention').map((x) => x.cableId).sort()).toEqual(['moins', 'plus']);
  });

  it('un câble nécessaire n’est jamais signalé : montages câblés au hasard puis complétés', () => {
    // Montages du planificateur sans convention, avec ses câbles de bornes réordonnés : rien d'inutile.
    for (const { m } of MANIPS.slice(0, 60)) {
      const { end } = build(m, false);
      const imps = findImprovements(m.schema, end.parts, end.cables);
      expect(imps.filter((x) => x.kind === 'useless-cable' || x.kind === 'shareable')).toEqual([]);
    }
  });
});

describe('Labo 0 — la plaque expérimentale', () => {
  const lab = LABS.find((l) => l.id === 'labo-00');
  it('6 manipulations guidées, nœuds affichés par défaut, un QCM « série ou parallèle » avec capture de plaque', () => {
    expect(lab?.number).toBe(0);
    expect(lab?.showNodes).toBe(true);
    expect(lab?.manipulations.map((m) => m.id)).toEqual(['0a', '0b', '0c', '0d', '0d2', '0e']);
    for (const m of lab?.manipulations ?? []) {
      const q = m.questions.find((x) => x.type === 'qcm' && x.figure);
      expect(q, m.id).toBeDefined();
      if (q?.type === 'qcm') expect(q.answer).toBeLessThan(q.choices.length);
    }
  });

  it('chaque manipulation se monte avec l’aide et est acceptée', () => {
    for (const m of lab?.manipulations ?? []) {
      const { end, steps } = build(m);
      expect(accepted(m.schema, end), m.id).toBe(true);
      expect(steps[steps.length - 1].kind).toBe('verify');
    }
  });

  it('0b : les deux résistances partagent une borne (aucun câble entre elles)', () => {
    const m = lab?.manipulations[1] as Manipulation;
    const { end } = build(m);
    const holesOf = (id: string) => end.cables.filter((c) => c.contact && c.from.partId === id).map((c) => c.to.terminal);
    const r = end.parts.filter((p) => p.type === 'resistor').map((p) => holesOf(p.id));
    expect(r[0].filter((h) => r[1].includes(h))).toHaveLength(1);
  });

  it('0c : disposition imposée, un câble relie les deux bornes du nœud B', () => {
    const m = lab?.manipulations[2] as Manipulation;
    const { end, steps } = build(m);
    expect(end.cables.filter((c) => c.contact).map((c) => c.to.terminal).sort()).toEqual(['p3', 'p4', 'p5', 'p6']);
    const bridge = steps.find((s) => s.kind === 'cable' && isHole(s.from.terminal) && isHole(s.to.terminal));
    expect(bridge && bridge.kind === 'cable' ? [bridge.from.terminal, bridge.to.terminal].sort() : null).toEqual(['p3', 'p6']);
    expect(stepText(bridge as AssemblyStep)).toContain(PLATE_RULES.independent.long);
  });

  const manip = (id: string) => lab?.manipulations.find((x) => x.id === id) as Manipulation;

  it('0d : les deux résistances sont empilées sur les mêmes bornes (parallèle)', () => {
    const m = manip('0d');
    const { steps } = build(m);
    const places = steps.filter((s) => s.kind === 'place' && s.part.plate);
    expect(places).toHaveLength(2);
    expect(places[1].rules).toContain('parallel');
  });

  it('0d puis 0d2 : deux variantes validées séparément par les contraintes de paillasse', () => {
    const stacked = build(manip('0d')).end;
    const cabled = build(manip('0d2')).end;
    // Chaque montage de l'aide respecte sa propre contrainte…
    expect(firstViolation(manip('0d').schema, manip('0d').constraints, stacked.parts, stacked.cables)).toBeNull();
    expect(firstViolation(manip('0d2').schema, manip('0d2').constraints, cabled.parts, cabled.cables)).toBeNull();
    // … et pas celle de l'autre variante, bien que les deux soient justes électriquement.
    expect(accepted(manip('0d2').schema, stacked)).toBe(true);
    expect(accepted(manip('0d').schema, cabled)).toBe(true);
    const v1 = firstViolation(manip('0d2').schema, manip('0d2').constraints, stacked.parts, stacked.cables);
    expect(v1?.message).toMatch(/ne doivent partager AUCUNE borne/);
    const v2 = firstViolation(manip('0d').schema, manip('0d').constraints, cabled.parts, cabled.cables);
    expect(v2?.message).toMatch(/DEUX MÊMES bornes/);
    expect(v2?.message).toMatch(/aucune borne/);
    // 0d2 : les résistances ne partagent aucune borne, deux câbles les relient.
    expect(circuitCableCount(cabled.parts, cabled.cables)).toBeGreaterThan(circuitCableCount(stacked.parts, stacked.cables));
  });

  it('contrainte : résistances hors de la plaque → message clair', () => {
    const m = manip('0d');
    const b = wire(m);
    expect(firstViolation(m.schema, m.constraints, b.parts, b.cables)?.message).toMatch(/sur la plaque/);
  });

  it('0e : défi, le minimum est de 2 câbles', () => {
    const m = manip('0e');
    expect(m.challenge).toBe('min-cables');
    expect(minimumCables(m.schema)).toBe(2);
  });

  it('les règles sont expliquées en long la première fois, puis en bref', () => {
    const m = lab?.manipulations[1] as Manipulation;
    const { steps } = build(m);
    const seen = new Set<string>();
    const texts = steps.map((s) => {
      const t = stepText(s, seen);
      for (const r of s.rules ?? []) seen.add(r);
      return t;
    });
    const all = texts.join(' ');
    expect(all.split(PLATE_RULES.colors.long).length - 1).toBe(1);
    expect(all).toContain(PLATE_RULES.colors.short);
  });
});

describe('Textes de l’aide sur la plaque', () => {
  it('un câble erroné entre deux bornes de la plaque nomme les deux bornes', () => {
    const m = LABS.find((l) => l.id === 'labo-00')?.manipulations.find((x) => x.id === '0b') as Manipulation;
    const { end } = build(m);
    // Les deux bornes de la résistance : deux nœuds différents, le câble la court-circuite.
    const legs = end.cables.filter((c) => c.contact && c.to.partId === 'aide-plaque');
    const [h1, h2] = [legs[0].to.terminal, legs.find((c) => c.from.partId === legs[0].from.partId && c !== legs[0])?.to.terminal ?? 'p4'];
    const wrong: Cable = { id: 'faux', from: { partId: 'aide-plaque', terminal: h1 }, to: { partId: 'aide-plaque', terminal: h2 }, color: 'blue' };
    const plan = planAssembly({ schema: m.schema, parts: end.parts, cables: [...end.cables, wrong], requiresVerification: true });
    const rm = plan.find((s) => s.kind === 'remove-cable');
    expect(rm?.text).toMatch(/borne \S+ du (haut|bas) de la plaque et la borne \S+ du (haut|bas) de la plaque/);
  });
});
