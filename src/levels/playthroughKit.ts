/**
 * Outils de la « partie automatique » (tests de jouabilité) : câbler un schéma
 * sur une paillasse virtuelle, brancher l'appareil adéquat et produire la
 * réponse parfaite à partir de l'affichage. Utilisé uniquement par les tests.
 */

import { benchToNetlist, type BenchPart, type Cable, type TerminalRef } from '../engine/bench';
import { actualResistance, POT_RESISTANCE, type PartType } from '../engine/catalog';
import { evaluateMeasure } from '../engine/evaluation';
import type { Manipulation, MeasureQuestion, Quantity, SchemaComponent } from '../engine/experiment';
import { bestRangeIndex, defaultInstrumentState, INSTRUMENTS, type Reading } from '../engine/instruments';
import { simulate } from '../engine/simulation';
import { buildBenchGraph, compareTopology } from '../engine/topology';

const at = { x: 0, y: 0, rotation: 0 as const };
const TERMS: Record<string, string[]> = {
  'dc-source': ['+', '−'],
  battery: ['+', '−'],
  resistor: ['a', 'b'],
  bulb: ['a', 'b'],
  switch: ['a', 'b'],
  potentiometer: ['a', 'w', 'b'],
};

export interface Bench {
  parts: BenchPart[];
  cables: Cable[];
  /** Première borne branchée sur chaque nœud du schéma. */
  nodeRef: Map<string, TerminalRef>;
  /** Nœud canonique (alias et ampèremètres du schéma résolus). */
  node: (n: string) => string;
}

/** Câble le schéma ; si `ammeterOn` est donné, insère un Fluke en série sur la 1re borne de ce composant. */
export function wire(m: Manipulation, ammeterOn?: string, reverseAmmeter = false): Bench {
  const comps = m.schema.components;
  const aliases = m.schema.aliases ?? {};
  const merged = new Map<string, string>();
  for (const c of comps) if (c.type === 'ammeter' && c.nodes[0] && c.nodes[1]) merged.set(c.nodes[1], c.nodes[0]);
  const node = (n: string) => {
    let x = aliases[n] ?? n;
    while (merged.has(x)) x = merged.get(x) as string;
    return aliases[x] ?? x;
  };
  const parts: BenchPart[] = [];
  const cables: Cable[] = [];
  const nodeRef = new Map<string, TerminalRef>();
  let k = 0;
  const cable = (from: TerminalRef, to: TerminalRef) => cables.push({ id: `c${k++}`, from, to, color: 'red' });
  const connect = (ref: TerminalRef, n: string | null) => {
    if (n === null) return;
    const key = node(n);
    const first = nodeRef.get(key);
    if (!first) nodeRef.set(key, ref);
    else cable(first, ref);
  };
  for (const c of comps) {
    if (c.type === 'ammeter' || c.type === 'voltmeter') continue;
    const id = `p-${c.id}`;
    parts.push(partFor(c, id));
    TERMS[c.type].forEach((t, i) => {
      const n = c.nodes[i] ?? null;
      if (i === 0 && c.id === ammeterOn && n !== null) {
        parts.push({ id: 'amm', type: 'fluke', ...at, state: { ...defaultInstrumentState('fluke'), mode: 'A' } });
        connect({ partId: 'amm', terminal: reverseAmmeter ? 'COM' : 'A' }, n);
        cable({ partId: 'amm', terminal: reverseAmmeter ? 'A' : 'COM' }, { partId: id, terminal: t });
      } else connect({ partId: id, terminal: t }, n);
    });
  }
  return { parts, cables, nodeRef, node };
}

export function partFor(c: SchemaComponent, id: string): BenchPart {
  switch (c.type) {
    case 'dc-source':
      return { id, type: 'topward', ...at, voltage: c.value ?? 5, currentLimit: 2, outputOn: true };
    case 'battery':
      return { id, type: 'battery', ...at, emf: 1.52, internalResistance: 0.4 };
    case 'resistor':
      return { id, type: 'resistor', ...at, nominal: c.value ?? 100, actual: actualResistance(c.value ?? 100, id) };
    case 'bulb':
      return { id, type: 'bulb', ...at, screwed: true, burned: false };
    case 'switch':
      return { id, type: 'switch', ...at, closed: true };
    default: {
      const type: PartType = c.value === 55 ? 'pot55' : c.value === 10 ? 'rheostat' : 'pot2k2';
      return { id, type, ...at, position: 0.5 } as BenchPart;
    }
  }
}

function endsOf(q: Quantity, m: Manipulation): [string, string] {
  if (q.kind === 'voltage-between' || q.kind === 'resistance-between') return q.nodes;
  if (!('component' in q) || q.kind === 'current-through') throw new Error('pas de bornes pour cette grandeur');
  const c = m.schema.components.find((x) => x.id === q.component) as SchemaComponent;
  const used = (c.type === 'potentiometer' ? c.nodes : c.nodes.slice(0, 2)).filter((n): n is string => n !== null);
  return [used[0], used[used.length > 2 ? 2 : 1]];
}

/** Réponse « parfaite » à partir de la lecture de l'appareil. */
export function answerFor(r: Reading): string {
  if (r.range?.kind === 'analog') {
    const grad = 2 * r.uncertainty;
    const xmin = Math.floor(r.value / grad + 1e-9) * grad;
    return `(${(xmin + grad / 2) / r.range.factor} ± ${grad / 2 / r.range.factor}) ${r.unit}`;
  }
  return `(${r.text} ± ${(r.uncertainty / (r.range?.factor ?? 1)).toPrecision(3)}) ${r.unit}`;
}

export interface PlayOptions {
  /** Ampèremètre branché à l'envers (courant entrant par COM). */
  reverseAmmeter?: boolean;
  realistic?: boolean;
  /** Modifie la paillasse avant la mesure (réglage d'une source, d'un curseur…). */
  tweak?: (parts: BenchPart[], cables: Cable[]) => void;
}

const meterIdFor = (isCurrent: boolean) => (isCurrent ? 'amm' : 'vm');

export function play(m: Manipulation, q: MeasureQuestion, opts: PlayOptions = {}) {
  const realistic = opts.realistic ?? false;
  const isCurrent = q.quantity.kind === 'current-through';
  const bench = wire(m, isCurrent && 'component' in q.quantity ? q.quantity.component : undefined, opts.reverseAmmeter);
  const { parts, cables } = bench;

  // Conditions d'état imposées par la question.
  if (q.requires) {
    const p = parts.find((x) => x.id === `p-${q.requires?.component}`);
    if (p?.type === 'switch') p.closed = q.requires.state === 'closed';
    if (p?.type === 'bulb') p.screwed = q.requires.state !== 'unscrewed';
  }
  // Réglages demandés dans la manipulation (curseur sur une valeur cible).
  for (const other of m.questions) {
    if (other.type !== 'measure' || !other.target || other.unit !== 'Ω' || !('component' in other.quantity)) continue;
    const p = parts.find((x) => x.id === `p-${(other.quantity as { component: string }).component}`);
    if (p && 'position' in p) p.position = other.target.value / POT_RESISTANCE[p.type as keyof typeof POT_RESISTANCE];
  }

  // Appareil de mesure en parallèle.
  const isOhm = q.quantity.kind === 'resistance-of' || q.quantity.kind === 'resistance-between';
  if (!isCurrent) {
    const analog = q.genre === 'analog';
    const model = analog ? 'avometer' : 'fluke';
    const [n1, n2] = endsOf(q.quantity, m);
    const ref = (n: string) => bench.nodeRef.get(bench.node(n));
    const r1 = ref(n1);
    const r2 = ref(n2);
    if (!r1 || !r2) throw new Error(`nœud introuvable ${n1}/${n2}`);
    parts.push({ id: 'vm', type: model, ...at, state: { ...defaultInstrumentState(model), mode: isOhm ? 'ohm' : 'V' } });
    const input = analog ? '+' : 'VΩ';
    cables.push({ id: 'cv1', from: { partId: 'vm', terminal: input }, to: r1, color: 'red' });
    cables.push({ id: 'cv2', from: { partId: 'vm', terminal: 'COM' }, to: r2, color: 'black' });
    if (isOhm) for (const p of parts) if (p.type === 'topward') p.outputOn = false;
    if (analog) {
      // Calibre adapté : on mesure d'abord, puis on choisit le meilleur calibre.
      const first = simulate({ ...benchToNetlist(parts, cables), realistic }).readings.get('vm') as Reading;
      const vm = parts.find((p) => p.id === 'vm');
      if (vm && 'state' in vm) vm.state = { ...vm.state, range: bestRangeIndex(INSTRUMENTS.avometer.ranges.V ?? [], first.value) };
    }
  }

  opts.tweak?.(parts, cables);
  // Tension cible (ex. U = E/2) : on règle le curseur du potentiomètre par dichotomie.
  if (q.target && q.unit === 'V' && 'component' in q.quantity) {
    const pot = parts.find((x) => x.id === `p-${(q.quantity as { component: string }).component}`);
    if (pot && 'position' in pot) {
      const read = () => (simulate({ ...benchToNetlist(parts, cables), realistic }).readings.get(meterIdFor(isCurrent)) as Reading).value;
      let lo = 0;
      let hi = 1;
      pot.position = 0;
      const atZero = read();
      for (let k = 0; k < 50; k++) {
        pot.position = (lo + hi) / 2;
        const v = read();
        if ((v - q.target.value) * (atZero - q.target.value) > 0) lo = pot.position;
        else hi = pot.position;
      }
    }
  }
  let sim = simulate({ ...benchToNetlist(parts, cables), realistic });
  // Courant de plus de 1 A (ex. 7d : 5 Ω sous 5 V) : le Fluke disjoncte, on prend le Wavetek sur son calibre 10 A.
  if (isCurrent && sim.events.some((e) => e.type === 'protection-tripped')) {
    const i = parts.findIndex((p) => p.id === 'amm');
    const ranges = INSTRUMENTS.wavetek.ranges.A ?? [];
    parts[i] = { id: 'amm', type: 'wavetek', ...at, state: { ...defaultInstrumentState('wavetek'), mode: 'A', range: ranges.length - 1 } } as BenchPart;
    sim = simulate({ ...benchToNetlist(parts, cables), realistic });
  }
  const graph = buildBenchGraph(parts, cables);
  const topo = compareTopology(m.schema, graph);
  const meterId = isCurrent ? 'amm' : 'vm';
  const reading = sim.readings.get(meterId) as Reading;
  const answer = answerFor(reading);
  const ev = evaluateMeasure(q, answer, m.schema, topo.mapping ?? null, graph, sim.readings, parts, sim.solution);
  return { reading, answer, ev, events: sim.events, sim, parts, cables };
}

