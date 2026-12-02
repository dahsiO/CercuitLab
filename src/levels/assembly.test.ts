/**
 * Aide au montage : pour chaque manipulation de chaque labo (et les exercices
 * d'entraînement), le montage automatique mène à un montage accepté par la
 * vérification, en partant d'une paillasse vide, d'un montage à moitié fait
 * ou d'un montage contenant une erreur.
 */

import { describe, expect, it } from 'vitest';
import { applyAssemblyAction, planAssembly, type AssemblyStep, type BenchState } from '../engine/assembly';
import type { BenchPart, Cable } from '../engine/bench';
import { PART_SPECS } from '../engine/catalog';
import type { Manipulation } from '../engine/experiment';
import { buildBenchGraph, compareTopology } from '../engine/topology';
import { SYLLABUS } from '../engine/training';
import { trainingLab } from '../engine/trainingLab';
import { LABS } from './index';
import { wire } from './playthroughKit';

const MANIPS: { name: string; m: Manipulation }[] = [
  ...LABS.flatMap((l) => l.manipulations.map((m) => ({ name: `${l.id} › ${m.id}`, m }))),
  ...SYLLABUS.map((x) => ({ name: `entraînement › ${x.circuit.id}`, m: trainingLab(x.circuit).manipulations[0] })),
];

function run(m: Manipulation, start: BenchState): { steps: AssemblyStep[]; end: BenchState } {
  const steps = planAssembly({ schema: m.schema, parts: start.parts, cables: start.cables, requiresVerification: m.requiresVerification });
  let end = start;
  for (const s of steps) end = applyAssemblyAction(end, s);
  return { steps, end };
}

/** Le montage final est accepté et les appareils du schéma sont branchés comme il faut. */
function expectAccepted(m: Manipulation, end: BenchState, steps: AssemblyStep[]) {
  const graph = buildBenchGraph(end.parts, end.cables);
  const res = compareTopology(m.schema, graph);
  expect(res.ok, res.messages.join(' | ')).toBe(true);
  const count = (t: string) => m.schema.components.filter((c) => c.type === t).length;
  expect(end.parts.filter((p) => 'state' in p && p.state.mode === 'A').length).toBeGreaterThanOrEqual(count('ammeter'));
  expect(graph.voltmeters.length + end.parts.filter((p) => 'state' in p && p.state.mode === 'V' && !graph.cabled.has(`${p.id}.COM`)).length).toBeGreaterThanOrEqual(count('voltmeter'));
  // Plus rien à faire ensuite (hors vérification déjà comptée).
  const again = planAssembly({ schema: m.schema, ...end, requiresVerification: m.requiresVerification, verified: true });
  expect(again.map((s) => s.kind)).toEqual([]);
  // La vérification est la dernière étape quand elle est exigée.
  if (m.requiresVerification && m.schema.components.length > 0) expect(steps[steps.length - 1]?.kind).toBe('verify');
  for (const s of steps) expect(s.text.length).toBeGreaterThan(10);
}

const empty = (): BenchState => ({ parts: [], cables: [] });

function rect(p: BenchPart) {
  const s = PART_SPECS[p.type];
  const turned = p.rotation === 90 || p.rotation === 270;
  const w = turned ? s.height : s.width;
  const h = turned ? s.width : s.height;
  return { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y - h / 2, y1: p.y + h / 2 };
}

describe('Montage automatique depuis une paillasse vide', () => {
  for (const { name, m } of MANIPS) {
    it(`${name} : montage accepté par la vérification`, () => {
      const { steps, end } = run(m, empty());
      expectAccepted(m, end, steps);
      // Ordre : tout le matériel hors appareils est posé avant le premier câble ; appareils de mesure en dernier.
      const kinds = steps.map((s) => s.kind);
      const firstCable = kinds.indexOf('cable');
      const placesBefore = steps.slice(0, firstCable < 0 ? steps.length : firstCable).filter((s) => s.kind === 'place').length;
      const meterCount = m.schema.components.filter((c) => c.type === 'ammeter' || c.type === 'voltmeter').length;
      expect(placesBefore).toBeGreaterThanOrEqual(steps.filter((s) => s.kind === 'place').length - meterCount);
      const firstMeterStep = steps.findIndex((s) => (s.kind === 'cable' && s.phase === 'meter') || (s.kind === 'place' && s.part.mode));
      if (firstMeterStep >= 0) expect(steps.slice(firstMeterStep).every((s) => s.kind === 'verify' || (s.kind === 'cable' && s.phase === 'meter') || s.kind === 'place')).toBe(true);
      // Source posée en premier et éteinte.
      const firstPlace = steps.find((s) => s.kind === 'place');
      if (firstPlace?.kind === 'place' && m.schema.components.some((c) => c.type === 'dc-source')) expect(firstPlace.part.type).toBe('topward');
      // Pas de chevauchement entre les pièces posées (hors résistances enclenchées sur la plaque).
      const rs = end.parts.map(rect);
      const snapped = new Set(end.cables.filter((c) => c.contact).map((c) => c.from.partId));
      for (let i = 0; i < rs.length; i++)
        for (let j = i + 1; j < rs.length; j++) {
          if (snapped.has(end.parts[i].id) || snapped.has(end.parts[j].id)) continue;
          const [a, b] = [rs[i], rs[j]];
          expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1, `${end.parts[i].id} / ${end.parts[j].id}`).toBe(false);
        }
      // Couleurs conventionnelles : rouge sur le nœud du +, noir sur celui du − (sauf nœud commun + / − entre deux sources).
      for (const s of steps) {
        if (s.kind !== 'cable') continue;
        const srcTerm = (t: string) => m.schema.components.some((c) => (c.type === 'dc-source' || c.type === 'battery') && c.nodes[t === '+' ? 0 : 1] === s.node);
        if (srcTerm('+') && !srcTerm('−')) expect(s.color).toBe('red');
        else if (srcTerm('−') && !srcTerm('+')) expect(s.color).toBe('black');
        else expect(s.color).toBe('blue');
      }
    });
  }
});

describe('Montage automatique depuis un montage à moitié fait', () => {
  for (const { name, m } of MANIPS) {
    it(`${name} : l’aide reprend là où le joueur s’est arrêté`, () => {
      const full = run(m, empty()).steps.filter((s) => s.kind !== 'verify');
      const half = Math.floor(full.length / 2);
      let state = empty();
      for (const s of full.slice(0, half)) state = applyAssemblyAction(state, s);
      const { steps, end } = run(m, state);
      expectAccepted(m, end, steps);
      // Rien n'est refait : il reste exactement les étapes non faites.
      expect(steps.filter((s) => s.kind !== 'verify').length).toBe(full.length - half);
    });

    it(`${name} : montage du joueur sans la moitié de ses câbles`, () => {
      const b = wire(m);
      const cables = b.cables.filter((_, i) => i % 2 === 0);
      const { steps, end } = run(m, { parts: b.parts, cables });
      // Seuls les câbles qui court-circuitent la place d'un ampèremètre du schéma sont retirés.
      const hasAmmeter = m.schema.components.some((c) => c.type === 'ammeter');
      expect(steps.some((s) => s.kind === 'remove-part')).toBe(false);
      if (!hasAmmeter) expect(steps.some((s) => s.kind === 'remove-cable')).toBe(false);
      for (const s of steps) if (s.kind === 'remove-cable') expect(s.text).toMatch(/ampèremètre/);
      expectAccepted(m, end, steps);
    });
  }
});

/** Un résistor (ou autre dipôle) du montage câblé à l'identique. */
const firstDipole = (parts: BenchPart[]) => parts.find((p) => p.type === 'resistor' || p.type === 'bulb' || p.type === 'switch');

describe('Montage automatique depuis un montage contenant une erreur', () => {
  for (const { name, m } of MANIPS) {
    const b0 = wire(m);
    const target = firstDipole(b0.parts);
    if (!target || b0.cables.length === 0) continue;

    it(`${name} : câble en trop (dipôle court-circuité) retiré d’abord`, () => {
      const b = wire(m);
      const extra: Cable = { id: 'oops', from: { partId: target.id, terminal: 'a' }, to: { partId: target.id, terminal: 'b' }, color: 'blue' };
      const { steps, end } = run(m, { parts: b.parts, cables: [...b.cables, extra] });
      const kinds = steps.map((s) => s.kind);
      // L'alimentation du kit est allumée : on la coupe, puis on retire le câble fautif.
      if (b.parts.some((p) => p.type === 'topward')) expect(kinds[0]).toBe('switch-off');
      // Le câble fautif est retiré (après, le cas échéant, celui qui prend la place d'un ampèremètre du schéma), avant tout nouveau câble.
      expect(steps.some((s) => s.kind === 'remove-cable' && s.cableId === 'oops')).toBe(true);
      const lastRemove = kinds.lastIndexOf('remove-cable');
      const firstCable = kinds.indexOf('cable');
      if (firstCable >= 0) expect(lastRemove).toBeLessThan(firstCable);
      expectAccepted(m, end, steps);
    });

    it(`${name} : mauvaise borne (câble déplacé sur la terre de l’alimentation)`, () => {
      const b = wire(m);
      const src = b.parts.find((p) => p.type === 'topward');
      const c = b.cables.find((x) => x.from.partId === target.id || x.to.partId === target.id);
      if (!src || !c) return;
      const moved = { ...c, from: { partId: src.id, terminal: 'terre' } };
      const { steps, end } = run(m, { parts: b.parts, cables: b.cables.map((x) => (x === c ? moved : x)) });
      expect(steps.find((s) => s.kind === 'remove-cable')).toMatchObject({ cableId: c.id, reason: 'wrong-terminal' });
      expectAccepted(m, end, steps);
    });

    if (target.type === 'resistor') {
      it(`${name} : résistance de mauvaise valeur remplacée`, () => {
        const b = wire(m);
        const values = new Set(m.schema.components.map((c) => c.value));
        const wrongValue = [330, 470, 680, 820].find((v) => !values.has(v)) as number;
        const parts = b.parts.map((p) => (p.id === target.id && p.type === 'resistor' ? { ...p, nominal: wrongValue } : p));
        const { steps, end } = run(m, { parts, cables: b.cables });
        const rm = steps.find((s) => s.kind === 'remove-part');
        expect(rm).toMatchObject({ partId: target.id, reason: 'wrong-value' });
        expect(steps.some((s) => s.kind === 'place' && s.part.type === 'resistor')).toBe(true);
        expectAccepted(m, end, steps);
      });
    }
  }
});

describe('Indices et explications', () => {
  it('l’indice n’affiche pas la solution, l’explication nomme les composants', () => {
    const m = LABS.find((l) => l.id === 'labo-04')?.manipulations.find((x) => x.id === '4c') as Manipulation;
    const steps = run(m, empty()).steps;
    const place = steps.find((s) => s.kind === 'place' && s.ref === 'R1');
    expect(place?.text).toMatch(/R1/);
    expect(steps.find((s) => s.kind === 'cable')?.hint).not.toMatch(/R1|R2/);
    expect(steps[0]).toMatchObject({ kind: 'place', part: { type: 'topward' } });
    expect(steps[1]).toMatchObject({ kind: 'place', part: { type: 'plaque' } });
    // Minimum de câbles d'abord : 2 câbles (le + arrive sur une borne rouge, le − sur une borne noire).
    expect(steps.filter((s) => s.kind === 'cable').map((s) => (s.kind === 'cable' ? s.color : ''))).toEqual(['red', 'black']);
  });

  it('un ampèremètre est inséré en série, un voltmètre en parallèle', () => {
    const m = LABS.find((l) => l.id === 'labo-03')?.manipulations.find((x) => x.id === '3d') as Manipulation;
    const { steps, end } = run(m, empty());
    const g = buildBenchGraph(end.parts, end.cables);
    expect(g.ammeters).toHaveLength(1);
    expect(g.voltmeters).toHaveLength(1);
    expect(steps.some((s) => /en série/.test(s.text))).toBe(true);
    expect(steps.some((s) => /en parallèle/.test(s.text))).toBe(true);
  });
});
