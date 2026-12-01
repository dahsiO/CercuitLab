/**
 * « Faire vérifier le montage » : comparaison de la topologie de la paillasse
 * avec le schéma attendu, par isomorphisme de graphe, en ignorant les
 * appareils de mesure (un ampèremètre = un fil, un voltmètre = rien).
 *
 * Les messages signalent les erreurs sans donner la solution.
 */

import { terminalNode, type BenchPart, type Cable } from './bench';
import { POT_RESISTANCE } from './catalog';
import type { Schema, SchemaComponent, SchemaComponentType } from './experiment';
import { UnionFind } from './graph';
import type { NodeId } from './netlist';

export interface PlayerComponent {
  partId: string;
  type: SchemaComponentType;
  value?: number;
  /** Nœuds des bornes dans l'ordre du schéma ([+, −], [a, curseur, b], [a, b]). */
  terminals: NodeId[];
}

export interface MeterConnection {
  partId: string;
  input: NodeId;
  com: NodeId;
}

export interface BenchGraph {
  components: PlayerComponent[];
  /** Pièces sans aucun câble (posées sur la paillasse mais pas montées). */
  isolated: Set<string>;
  /** Fusion : câbles + borniers + ampèremètres. */
  reduced: UnionFind;
  /** Fusion : câbles + borniers uniquement. */
  full: UnionFind;
  ammeters: MeterConnection[];
  voltmeters: MeterConnection[];
  ohmmeters: MeterConnection[];
  /** Bornes câblées. */
  cabled: Set<NodeId>;
}

export function buildBenchGraph(parts: readonly BenchPart[], cables: readonly Cable[]): BenchGraph {
  const full = new UnionFind();
  const reduced = new UnionFind();
  const cabled = new Set<NodeId>();
  const join = (a: NodeId, b: NodeId) => {
    full.union(a, b);
    reduced.union(a, b);
  };
  for (const c of cables) {
    const a = terminalNode(c.from);
    const b = terminalNode(c.to);
    cabled.add(a);
    cabled.add(b);
    join(a, b);
  }
  const n = (partId: string, t: string) => terminalNode({ partId, terminal: t });
  const components: PlayerComponent[] = [];
  const isolated = new Set<string>();
  const ammeters: MeterConnection[] = [];
  const voltmeters: MeterConnection[] = [];
  const ohmmeters: MeterConnection[] = [];

  for (const p of parts) {
    const touches = (ids: string[]) => ids.some((t) => cabled.has(n(p.id, t)));
    switch (p.type) {
      case 'bornier': {
        const ids = ['t1', 't2', 't3', 't4'];
        for (const t of ids.slice(1)) join(n(p.id, 't1'), n(p.id, t));
        break;
      }
      case 'topward':
      case 'grey-supply':
      case 'battery': {
        const comp: PlayerComponent = {
          partId: p.id,
          type: p.type === 'battery' ? 'battery' : 'dc-source',
          terminals: [n(p.id, '+'), n(p.id, '−')],
        };
        components.push(comp);
        if (!touches(['+', '−'])) isolated.add(p.id);
        break;
      }
      case 'resistor':
        components.push({ partId: p.id, type: 'resistor', value: p.nominal, terminals: [n(p.id, 'a'), n(p.id, 'b')] });
        if (!touches(['a', 'b'])) isolated.add(p.id);
        break;
      case 'pot55':
      case 'pot2k2':
      case 'rheostat':
        components.push({
          partId: p.id,
          type: 'potentiometer',
          value: POT_RESISTANCE[p.type],
          terminals: [n(p.id, 'a'), n(p.id, 'w'), n(p.id, 'b')],
        });
        if (!touches(['a', 'w', 'b'])) isolated.add(p.id);
        break;
      case 'bulb':
      case 'switch':
        components.push({ partId: p.id, type: p.type, terminals: [n(p.id, 'a'), n(p.id, 'b')] });
        if (!touches(['a', 'b'])) isolated.add(p.id);
        break;
      case 'fluke':
      case 'wavetek': {
        const com = n(p.id, 'COM');
        if (cabled.has(n(p.id, 'A'))) {
          ammeters.push({ partId: p.id, input: n(p.id, 'A'), com });
          if (!p.state.tripped) reduced.union(n(p.id, 'A'), com);
        }
        if (cabled.has(n(p.id, 'VΩ'))) {
          const conn = { partId: p.id, input: n(p.id, 'VΩ'), com };
          if (p.state.mode === 'ohm') ohmmeters.push(conn);
          else voltmeters.push(conn);
        }
        break;
      }
      case 'avometer': {
        const conn = { partId: p.id, input: n(p.id, '+'), com: n(p.id, 'COM') };
        if (p.state.mode === 'A') {
          ammeters.push(conn);
          if (!p.state.tripped) reduced.union(conn.input, conn.com);
        } else voltmeters.push(conn);
        break;
      }
      case 'pekly': {
        const blown = p.state.blown ?? [];
        const term = ['10m', '30m', '100m', '300m', '1'].find((t) => cabled.has(n(p.id, t)));
        if (term) {
          const conn = { partId: p.id, input: n(p.id, term), com: n(p.id, 'COM') };
          ammeters.push(conn);
          if (!blown.includes(term)) reduced.union(conn.input, conn.com);
        }
        break;
      }
      case 'plaque':
        break;
      case 'analog-voltmeter': {
        const term = ['3', '15', '30'].find((t) => cabled.has(n(p.id, t)));
        voltmeters.push({ partId: p.id, input: n(p.id, term ?? '30'), com: n(p.id, 'COM') });
        break;
      }
    }
  }
  return { components, isolated, reduced, full, ammeters, voltmeters, ohmmeters, cabled };
}

/* ------------------------------ Isomorphisme ----------------------------- */

export interface TopologyMapping {
  /** Composant du schéma → pièce de la paillasse. */
  components: Map<string, string>;
  /** Nœud du schéma → représentant (graphe réduit) de la paillasse. */
  nodes: Map<string, string>;
}

export interface TopologyResult {
  ok: boolean;
  messages: string[];
  mapping?: TopologyMapping;
}

const TYPE_NAMES: Record<SchemaComponentType, string> = {
  'dc-source': 'alimentation',
  battery: 'pile',
  resistor: 'résistance',
  potentiometer: 'potentiomètre',
  bulb: 'ampoule',
  switch: 'interrupteur',
  ammeter: 'ampèremètre',
  voltmeter: 'voltmètre',
};

function describe(type: SchemaComponentType, value?: number): string {
  if (type === 'resistor' && value !== undefined) return `une résistance de ${fmtOhm(value)}`;
  if (type === 'potentiometer' && value !== undefined) return `un potentiomètre de ${fmtOhm(value)}`;
  const name = TYPE_NAMES[type];
  const fem = ['alimentation', 'pile', 'résistance', 'ampoule'].includes(name);
  return `${fem ? 'une' : 'un'} ${name}`;
}

function fmtOhm(v: number): string {
  if (v >= 1e6) return `${v / 1e6} MΩ`.replace('.', ',');
  if (v >= 1e3) return `${v / 1e3} kΩ`.replace('.', ',');
  return `${v} Ω`.replace('.', ',');
}

export function compatible(e: SchemaComponent, p: PlayerComponent): boolean {
  if (e.type !== p.type) return false;
  if ((e.type === 'resistor' || e.type === 'potentiometer') && e.value !== undefined) return p.value === e.value;
  return true;
}

export function permutations(type: SchemaComponentType, relaxPolarity: boolean): number[][] {
  switch (type) {
    case 'dc-source':
    case 'battery':
      return relaxPolarity
        ? [
            [0, 1],
            [1, 0],
          ]
        : [[0, 1]];
    case 'potentiometer':
      return [
        [0, 1, 2],
        [2, 1, 0],
      ];
    default:
      return [
        [0, 1],
        [1, 0],
      ];
  }
}

interface MatchInput {
  expected: SchemaComponent[];
  expNode: (name: string) => string;
  player: PlayerComponent[];
  isolated: Set<string>;
  rep: (n: NodeId) => string;
  degree: Map<string, number>;
  relaxPolarity: boolean;
}

function findIsomorphism(input: MatchInput): TopologyMapping | null {
  const { expected, player, isolated, rep, degree, expNode, relaxPolarity } = input;
  const candidates = expected.map((e) => player.filter((p) => compatible(e, p)));
  const order = expected.map((_, i) => i).sort((a, b) => candidates[a].length - candidates[b].length);
  const used = new Set<string>();
  const e2p = new Map<string, string>();
  const p2e = new Map<string, string>();
  const compMap = new Map<string, string>();
  const mustBeDangling: string[] = [];
  const nonIsolated = player.filter((p) => !isolated.has(p.partId)).length;

  const assign = (k: number): boolean => {
    if (k === order.length) {
      const usedNonIsolated = [...used].filter((id) => !isolated.has(id)).length;
      if (usedNonIsolated !== nonIsolated) return false;
      return mustBeDangling.every((r) => (degree.get(r) ?? 0) <= 1);
    }
    const e = expected[order[k]];
    for (const p of candidates[order[k]]) {
      if (used.has(p.partId)) continue;
      for (const perm of permutations(e.type, relaxPolarity)) {
        const added: string[] = [];
        const danglingAdded: number[] = [];
        let fail = false;
        for (let t = 0; t < perm.length && !fail; t++) {
          const expName = e.nodes[t];
          const r = rep(p.terminals[perm[t]]);
          if (expName === null || expName === undefined) {
            if (p2e.has(r)) fail = true;
            else {
              mustBeDangling.push(r);
              danglingAdded.push(1);
            }
            continue;
          }
          const en = expNode(expName);
          const cur = e2p.get(en);
          if (cur === undefined) {
            if (p2e.has(r) || mustBeDangling.includes(r)) fail = true;
            else {
              e2p.set(en, r);
              p2e.set(r, en);
              added.push(en);
            }
          } else if (cur !== r) fail = true;
        }
        if (!fail) {
          used.add(p.partId);
          compMap.set(e.id, p.partId);
          if (assign(k + 1)) return true;
          used.delete(p.partId);
          compMap.delete(e.id);
        }
        for (const en of added) {
          p2e.delete(e2p.get(en) as string);
          e2p.delete(en);
        }
        for (let i = 0; i < danglingAdded.length; i++) mustBeDangling.pop();
      }
    }
    return false;
  };

  if (!assign(0)) return null;
  const nodes = new Map<string, string>();
  for (const c of expected) for (const name of c.nodes) if (name) nodes.set(name, e2p.get(expNode(name)) as string);
  return { components: new Map(compMap), nodes };
}

/** Compare la paillasse au schéma attendu. */
export function compareTopology(schema: Schema, graph: BenchGraph): TopologyResult {
  const expected = schema.components.filter((c) => c.type !== 'ammeter' && c.type !== 'voltmeter');
  const expUf = new UnionFind();
  for (const c of schema.components) for (const nd of c.nodes) if (nd) expUf.add(nd);
  for (const c of schema.components) if (c.type === 'ammeter' && c.nodes[0] && c.nodes[1]) expUf.union(c.nodes[0], c.nodes[1]);
  for (const [alias, target] of Object.entries(schema.aliases ?? {})) expUf.union(alias, target);

  const rep = (node: NodeId) => graph.reduced.find(node);
  const used = graph.components.filter((p) => !graph.isolated.has(p.partId));
  const degree = new Map<string, number>();
  for (const p of used) for (const t of p.terminals) degree.set(rep(t), (degree.get(rep(t)) ?? 0) + 1);

  const base = {
    expected,
    expNode: (s: string) => expUf.find(s),
    player: graph.components,
    isolated: graph.isolated,
    rep,
    degree,
  };
  const mapping = findIsomorphism({ ...base, relaxPolarity: false });
  if (mapping) {
    for (const c of schema.components) {
      for (const name of c.nodes) {
        if (name && !mapping.nodes.has(name)) {
          const r = [...mapping.nodes.entries()].find(([k]) => expUf.same(k, name));
          if (r) mapping.nodes.set(name, r[1]);
        }
      }
    }
    for (const alias of Object.keys(schema.aliases ?? {})) {
      const r = [...mapping.nodes.entries()].find(([k]) => expUf.same(k, alias));
      if (r) mapping.nodes.set(alias, r[1]);
    }
  }
  if (mapping) return { ok: true, messages: ['Montage conforme au schéma. Tu peux allumer la source.'], mapping };
  return { ok: false, messages: diagnoseMismatch(schema, expected, graph, base, used, degree) };
}

function diagnoseMismatch(
  _schema: Schema,
  expected: SchemaComponent[],
  graph: BenchGraph,
  base: Omit<MatchInput, 'relaxPolarity'>,
  used: PlayerComponent[],
  degree: Map<string, number>,
): string[] {
  const msgs: string[] = [];
  const rep = base.rep;

  // 1. Inventaire : composants manquants / en trop.
  const key = (t: SchemaComponentType, v?: number) => `${t}|${v ?? ''}`;
  const need = new Map<string, number>();
  for (const e of expected) {
    const k = key(e.type, e.type === 'resistor' || e.type === 'potentiometer' ? e.value : undefined);
    need.set(k, (need.get(k) ?? 0) + 1);
  }
  const have = new Map<string, number>();
  for (const p of graph.components) {
    const k = key(p.type, p.type === 'resistor' || p.type === 'potentiometer' ? p.value : undefined);
    have.set(k, (have.get(k) ?? 0) + 1);
  }
  const haveUsed = new Map<string, number>();
  for (const p of used) {
    const k = key(p.type, p.type === 'resistor' || p.type === 'potentiometer' ? p.value : undefined);
    haveUsed.set(k, (haveUsed.get(k) ?? 0) + 1);
  }
  let valueHint = false;
  for (const [k, cnt] of need) {
    const [t, v] = k.split('|') as [SchemaComponentType, string];
    const h = have.get(k) ?? 0;
    if (h < cnt) {
      const sameType = [...have.keys()].some((hk) => hk.startsWith(`${t}|`) && hk !== k);
      if (sameType && (t === 'resistor' || t === 'potentiometer')) valueHint = true;
      msgs.push(`Il manque ${describe(t, v ? Number(v) : undefined)} dans ton montage.`);
    }
  }
  for (const [k, cnt] of haveUsed) {
    const [t, v] = k.split('|') as [SchemaComponentType, string];
    if (cnt > (need.get(k) ?? 0)) msgs.push(`Il y a ${describe(t, v ? Number(v) : undefined)} en trop dans le circuit.`);
  }
  if (valueHint) msgs.push('Vérifie le code couleur des résistances : une valeur ne correspond pas.');

  // 2. Composants court-circuités (bornes sur le même nœud).
  for (const p of used) {
    const ends = p.type === 'potentiometer' ? [p.terminals[0], p.terminals[2]] : p.terminals.slice(0, 2);
    if (rep(ends[0]) === rep(ends[1])) {
      const viaFull = graph.full.find(ends[0]) === graph.full.find(ends[1]);
      if (!viaFull) msgs.push(`Un ampèremètre semble branché en parallèle sur ${describe(p.type, p.value)} : il le court-circuite.`);
      else if (p.type === 'dc-source' || p.type === 'battery') msgs.push('Attention : une source est court-circuitée (ses deux bornes sont reliées) !');
      else msgs.push(`Un composant (${describe(p.type, p.value)}) est court-circuité : ses deux bornes sont reliées par un câble.`);
    }
  }

  // 3. Voltmètre en série : une borne de composant n'est reliée qu'à un voltmètre.
  for (const v of graph.voltmeters) {
    for (const node of [v.input, v.com]) {
      if (!graph.cabled.has(node)) continue;
      const r = rep(node);
      if ((degree.get(r) ?? 0) === 1) {
        msgs.push('Un voltmètre semble branché en série : un voltmètre se branche en parallèle, aux bornes du dipôle.');
        break;
      }
    }
  }

  // 4. Bornes libres.
  const expectsDangling = expected.some((e) => e.nodes.some((nd) => nd === null));
  if (!expectsDangling) {
    const dangling = used.filter((p) => p.terminals.some((t) => (degree.get(rep(t)) ?? 0) === 1 && !meterOn(graph, rep(t))));
    if (dangling.length > 0) msgs.push('Une borne d’un composant n’est reliée à rien : le circuit est ouvert.');
  }

  // 5. Polarité.
  if (msgs.length === 0 && findIsomorphism({ ...base, relaxPolarity: true })) {
    msgs.push('La polarité d’une source est inversée : vérifie les bornes + et −.');
  }
  if (msgs.length === 0) msgs.push('Les connexions ne correspondent pas au schéma. Compare nœud par nœud : quels dipôles arrivent sur chaque nœud ?');
  return [...new Set(msgs)];
}

function meterOn(graph: BenchGraph, r: string): boolean {
  return graph.voltmeters.some((v) => graph.reduced.find(v.input) === r || graph.reduced.find(v.com) === r);
}


/**
 * Signature de la topologie (hors appareils de mesure) : sert à savoir si le
 * montage a été modifié depuis la dernière vérification.
 */
export function topologySignature(graph: BenchGraph): string {
  const rep = (n: NodeId) => graph.reduced.find(n);
  const used = graph.components.filter((p) => !graph.isolated.has(p.partId));
  // Renommage canonique des nœuds par ordre d'apparition.
  const names = new Map<string, number>();
  const nm = (n: NodeId) => {
    const r = rep(n);
    if (!names.has(r)) names.set(r, names.size);
    return names.get(r) as number;
  };
  return used
    .slice()
    .sort((a, b) => (a.partId < b.partId ? -1 : 1))
    .map((p) => `${p.partId}:${p.terminals.map(nm).join(',')}`)
    .join(';');
}
