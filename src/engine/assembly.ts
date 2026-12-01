/**
 * Aide au montage : planification des actions qui mènent de la paillasse
 * actuelle au montage du schéma attendu (TS pur, sans React ni store).
 *
 * Ordre des actions :
 *  1. couper les alimentations allumées (si le montage doit être modifié) ;
 *  2. corriger les erreurs : composants en trop / de mauvaise valeur, câbles
 *     qui relient deux nœuds différents ou une borne inutilisée ;
 *  3. poser le matériel manquant (sources d'abord, sortie éteinte), à la place
 *     qu'il occupe sur le schéma, sans chevauchement ;
 *  4. câbler la boucle principale de la borne + vers la borne − de la source,
 *     puis les autres branches ;
 *  5. poser et brancher les appareils de mesure (ampèremètre en série,
 *     voltmètre en parallèle) ;
 *  6. « Faire vérifier le montage ».
 *
 * Le plan repart toujours de l'état actuel : ce qui est déjà juste est
 * conservé. `nextAssemblyStep` donne l'action suivante ; `planAssembly`
 * enchaîne les actions sur une paillasse virtuelle jusqu'au montage complet.
 */

import { type BenchPart, type Cable, type CableColor, type Rotation, type TerminalRef } from './bench';
import { actualResistance, formatOhms, PART_SPECS, POT_RESISTANCE, randomBattery, type PartType } from './catalog';
import type { Schema, SchemaComponent, SchemaSymbol } from './experiment';
import { UnionFind } from './graph';
import { defaultInstrumentState, INSTRUMENTS, type MeasureMode } from './instruments';

/* --------------------------------- Types --------------------------------- */

export interface PlannedPart {
  id: string;
  type: PartType;
  x: number;
  y: number;
  rotation: Rotation;
  nominal?: number;
  mode?: MeasureMode;
}

export type CablePhase = 'loop' | 'branch' | 'meter';
export type RemovePartReason = 'wrong-value' | 'wrong-component' | 'extra';
export type RemoveCableReason = 'wrong-node' | 'wrong-terminal' | 'dangling';

export type AssemblyAction =
  | { kind: 'switch-off'; partId: string }
  | { kind: 'remove-part'; partId: string; reason: RemovePartReason }
  | { kind: 'remove-cable'; cableId: string; reason: RemoveCableReason }
  | { kind: 'place'; ref: string; part: PlannedPart }
  | { kind: 'set-mode'; ref: string; partId: string; mode: MeasureMode }
  | { kind: 'cable'; from: TerminalRef; to: TerminalRef; color: CableColor; node: string; phase: CablePhase }
  | { kind: 'verify' };

/** Action accompagnée de son explication (aide « étape suivante » / montage automatique) et d'un indice. */
export type AssemblyStep = AssemblyAction & { text: string; hint: string };

export interface AssemblyInput {
  schema: Schema;
  parts: readonly BenchPart[];
  cables: readonly Cable[];
  requiresVerification: boolean;
  /** Le montage actuel a déjà été validé par la vérification. */
  verified?: boolean;
  /** Zone visible de la paillasse (unités de la paillasse). */
  area?: { width: number; height: number };
}

export interface BenchState {
  parts: BenchPart[];
  cables: Cable[];
}

export const DEFAULT_AREA = { width: 1000, height: 620 };

/* ------------------------------ Rôles (schéma) ---------------------------- */

type RoleKind = 'source' | 'dipole' | 'ammeter' | 'voltmeter';

interface Role {
  comp: SchemaComponent;
  kind: RoleKind;
  /** Nœud canonique (alias résolus) de chaque borne, null = borne non utilisée. */
  nodes: (string | null)[];
}

interface Binding {
  role: Role;
  partId: string;
  type: PartType;
  /** Borne de la pièce pour chaque borne du schéma. */
  terms: string[];
  existing: boolean;
}

const COMPONENT_PART_TYPES: readonly PartType[] = ['topward', 'grey-supply', 'battery', 'resistor', 'pot55', 'pot2k2', 'rheostat', 'bulb', 'switch'];
const isMeterKind = (k: RoleKind) => k === 'ammeter' || k === 'voltmeter';
const refKey = (r: TerminalRef) => `${r.partId}.${r.terminal}`;

function roleKind(c: SchemaComponent): RoleKind {
  if (c.type === 'dc-source' || c.type === 'battery') return 'source';
  if (c.type === 'ammeter' || c.type === 'voltmeter') return c.type;
  return 'dipole';
}

/** Rôles dans l'ordre de traitement : sources, dipôles (de proche en proche depuis les sources), ampèremètres, voltmètres. */
function rolesOf(schema: Schema): { roles: Role[]; label: Map<string, string> } {
  const uf = new UnionFind();
  for (const c of schema.components) for (const n of c.nodes) if (n) uf.add(n);
  for (const [a, b] of Object.entries(schema.aliases ?? {})) uf.union(a, b);
  // Nom affiché d'un nœud canonique : la première étiquette rencontrée dans le schéma.
  const label = new Map<string, string>();
  for (const c of schema.components) for (const n of c.nodes) if (n && !label.has(uf.find(n))) label.set(uf.find(n), n);
  const all = schema.components.map((comp) => ({ comp, kind: roleKind(comp), nodes: comp.nodes.map((n) => (n ? uf.find(n) : null)) }));

  const sources = [...all.filter((r) => r.comp.type === 'dc-source'), ...all.filter((r) => r.comp.type === 'battery')];
  const dipoles = all.filter((r) => r.kind === 'dipole');
  const ordered: Role[] = [...sources];
  const seen = new Set<string>(sources.flatMap((r) => r.nodes.filter((n): n is string => n !== null)));
  const rest = [...dipoles];
  while (rest.length > 0) {
    let i = rest.findIndex((r) => r.nodes.some((n) => n !== null && seen.has(n)));
    if (i < 0) i = 0;
    const [r] = rest.splice(i, 1);
    ordered.push(r);
    for (const n of r.nodes) if (n) seen.add(n);
  }
  ordered.push(...all.filter((r) => r.kind === 'ammeter'), ...all.filter((r) => r.kind === 'voltmeter'));
  return { roles: ordered, label };
}

/* --------------------------- Correspondance pièces ------------------------ */

function cabledTerminals(cables: readonly Cable[]): Set<string> {
  const s = new Set<string>();
  for (const c of cables) {
    s.add(refKey(c.from));
    s.add(refKey(c.to));
  }
  return s;
}

/** Affectations possibles des bornes d'une pièce existante à un rôle (null : pièce incompatible). */
function fits(role: Role, p: BenchPart, cabled: Set<string>): string[][] | null {
  const c = role.comp;
  const has = (t: string) => cabled.has(`${p.id}.${t}`);
  switch (c.type) {
    case 'dc-source':
      return p.type === 'topward' || p.type === 'grey-supply' ? [['+', '−']] : null;
    case 'battery':
      return p.type === 'battery' ? [['+', '−']] : null;
    case 'resistor':
      return p.type === 'resistor' && (c.value === undefined || p.nominal === c.value)
        ? [
            ['a', 'b'],
            ['b', 'a'],
          ]
        : null;
    case 'potentiometer':
      return (p.type === 'pot55' || p.type === 'pot2k2' || p.type === 'rheostat') && (c.value === undefined || POT_RESISTANCE[p.type] === c.value)
        ? [
            ['a', 'w', 'b'],
            ['b', 'w', 'a'],
          ]
        : null;
    case 'bulb':
    case 'switch':
      return p.type === c.type
        ? [
            ['a', 'b'],
            ['b', 'a'],
          ]
        : null;
    case 'ammeter':
      if ((p.type === 'fluke' || p.type === 'wavetek') && !has('VΩ')) return [['A', 'COM']];
      if (p.type === 'avometer') return [['+', 'COM']];
      if (p.type === 'pekly') return [[['10m', '30m', '100m', '300m', '1'].find(has) ?? '1', 'COM']];
      return null;
    case 'voltmeter':
      if ((p.type === 'fluke' || p.type === 'wavetek') && !has('A')) return [['VΩ', 'COM']];
      if (p.type === 'avometer') return [['+', 'COM']];
      if (p.type === 'analog-voltmeter') return [[['3', '15', '30'].find(has) ?? '30', 'COM']];
      return null;
  }
}

/** Union-find des bornes : câbles + bornier (liaison interne). */
function cableUnion(parts: readonly BenchPart[], cables: readonly Cable[]): UnionFind {
  const uf = new UnionFind();
  for (const c of cables) uf.union(refKey(c.from), refKey(c.to));
  for (const p of parts) if (p.type === 'bornier') for (const t of ['t2', 't3', 't4']) uf.union(`${p.id}.t1`, `${p.id}.${t}`);
  return uf;
}

/**
 * Voisins directs d'une borne : bornes atteintes par les câbles, en traversant
 * les borniers et les bornes de la plaque (qui ne sont que des relais).
 */
function neighbourMap(parts: readonly BenchPart[], cables: readonly Cable[]): (key: string) => string[] {
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  };
  for (const c of cables) link(refKey(c.from), refKey(c.to));
  const relay = new Map<string, string>();
  for (const p of parts) {
    if (p.type === 'bornier') for (const t of ['t1', 't2', 't3', 't4']) relay.set(`${p.id}.${t}`, `${p.id}.t1`);
    if (p.type === 'plaque') for (const t of PART_SPECS.plaque.terminals) relay.set(`${p.id}.${t.id}`, `${p.id}.${t.id}`);
  }
  for (const p of parts) if (p.type === 'bornier') for (const t of ['t2', 't3', 't4']) link(`${p.id}.t1`, `${p.id}.${t}`);
  return (key) => {
    const out: string[] = [];
    const seen = new Set([key]);
    const stack = [key];
    while (stack.length > 0) {
      const u = stack.pop() as string;
      for (const v of adj.get(u) ?? []) {
        if (seen.has(v)) continue;
        seen.add(v);
        if (relay.has(v)) stack.push(v);
        else out.push(v);
      }
    }
    return out;
  };
}

/** Associe chaque rôle du schéma à une pièce déjà posée (la plus cohérente avec le câblage existant). */
function bindExisting(roles: Role[], parts: readonly BenchPart[], cables: readonly Cable[]): Map<string, Binding> {
  const cabled = cabledTerminals(cables);
  const neighbours = neighbourMap(parts, cables);
  const used = new Set<string>();
  const slotNode = new Map<string, string>();
  const out = new Map<string, Binding>();
  // Deux nœuds séparés par un ampèremètre du schéma : un câble direct entre eux est une simple omission de l'appareil.
  const bridged = new Set(roles.filter((r) => r.kind === 'ammeter' && r.nodes[0] && r.nodes[1]).flatMap((r) => [`${r.nodes[0]}|${r.nodes[1]}`, `${r.nodes[1]}|${r.nodes[0]}`]));
  for (const role of roles) {
    let best: { p: BenchPart; terms: string[]; score: number } | null = null;
    for (const p of parts) {
      if (used.has(p.id)) continue;
      for (const terms of fits(role, p, cabled) ?? []) {
        let score = 0;
        terms.forEach((t, i) => {
          const key = `${p.id}.${t}`;
          const node = role.nodes[i];
          if (node === null) {
            if (cabled.has(key)) score -= 1;
            return;
          }
          for (const n of neighbours(key)) {
            const other = slotNode.get(n);
            if (other !== undefined) score += other === node ? 1 : bridged.has(`${other}|${node}`) ? 0.5 : -2;
          }
        });
        if (!best || score > best.score) best = { p, terms, score };
      }
    }
    if (!best) continue;
    const chosen = best;
    used.add(chosen.p.id);
    out.set(role.comp.id, { role, partId: chosen.p.id, type: chosen.p.type, terms: chosen.terms, existing: true });
    chosen.terms.forEach((t, i) => {
      const node = role.nodes[i];
      if (node) slotNode.set(`${chosen.p.id}.${t}`, node);
    });
  }
  return out;
}

function newPartType(role: Role, taken: PartType[]): PartType {
  const c = role.comp;
  switch (c.type) {
    case 'dc-source':
      return !taken.includes('topward') ? 'topward' : !taken.includes('grey-supply') ? 'grey-supply' : 'topward';
    case 'battery':
      return 'battery';
    case 'resistor':
      return 'resistor';
    case 'potentiometer':
      return c.value === 55 ? 'pot55' : c.value === 10 ? 'rheostat' : 'pot2k2';
    case 'bulb':
    case 'switch':
      return c.type;
    case 'ammeter':
      return !taken.includes('fluke') ? 'fluke' : 'wavetek';
    case 'voltmeter':
      return !taken.includes('wavetek') ? 'wavetek' : 'fluke';
  }
}

const meterMode = (role: Role): MeasureMode | undefined => (role.kind === 'ammeter' ? 'A' : role.kind === 'voltmeter' ? 'V' : undefined);

/* -------------------------------- Disposition ----------------------------- */

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const MARGIN = 14;

function rectOf(type: PartType, x: number, y: number, rotation: Rotation): Rect {
  const spec = PART_SPECS[type];
  const turned = rotation === 90 || rotation === 270;
  const hw = (turned ? spec.height : spec.width) / 2 + MARGIN;
  const hh = (turned ? spec.width : spec.height) / 2 + MARGIN;
  return { x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh };
}

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const snap10 = (v: number) => Math.round(v / 10) * 10;

/** Orientation qui met la borne 1 du composant du côté de `from` sur le schéma. */
function rotationFor(type: PartType, sym: SchemaSymbol | undefined): Rotation {
  if (!sym || !['resistor', 'switch', 'battery', 'pot55', 'pot2k2', 'rheostat'].includes(type)) return 0;
  const dx = sym.to[0] - sym.from[0];
  const dy = sym.to[1] - sym.from[1];
  // La pile a sa borne + (borne 1 du schéma) à droite : rotation opposée.
  const flip = type === 'battery' ? 180 : 0;
  const base = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 180) : dy >= 0 ? 90 : 270;
  return ((base + flip) % 360) as Rotation;
}

/** Positions des pièces à poser : disposition du schéma, mise à l'échelle de la paillasse, sans chevauchement. */
function layout(schema: Schema, toPlace: { role: Role; type: PartType }[], parts: readonly BenchPart[], area: { width: number; height: number }): Map<string, { x: number; y: number; rotation: Rotation }> {
  const W = area.width;
  const H = area.height;
  const symbols = new Map((schema.drawing?.symbols ?? []).map((s) => [s.ref, s]));
  const hasMeters = schema.components.some((c) => c.type === 'ammeter' || c.type === 'voltmeter');
  const box = { x0: 70, y0: 100, x1: W - 70, y1: hasMeters ? H - 230 : H - 80 };
  if (box.y1 - box.y0 < 160) box.y1 = box.y0 + 160;

  // Repère du schéma (symboles des composants hors appareils de mesure).
  const pts = schema.components
    .filter((c) => c.type !== 'ammeter' && c.type !== 'voltmeter')
    .flatMap((c) => {
      const s = symbols.get(c.id);
      return s ? [s.from, s.to] : [];
    });
  let map = (_: [number, number]) => ({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 });
  if (pts.length > 0) {
    const minX = Math.min(...pts.map((p) => p[0]));
    const maxX = Math.max(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1]));
    const maxY = Math.max(...pts.map((p) => p[1]));
    const sx = maxX > minX ? (box.x1 - box.x0) / (maxX - minX) : Infinity;
    const sy = maxY > minY ? (box.y1 - box.y0) / (maxY - minY) : Infinity;
    const s = Math.min(sx, sy, 3);
    const s2 = Number.isFinite(s) ? s : 1;
    const ox = (box.x0 + box.x1) / 2 - ((minX + maxX) / 2) * s2;
    const oy = (box.y0 + box.y1) / 2 - ((minY + maxY) / 2) * s2;
    map = (p) => ({ x: ox + p[0] * s2, y: oy + p[1] * s2 });
  }

  const obstacles = parts.map((p) => rectOf(p.type, p.x, p.y, p.rotation));
  const out = new Map<string, { x: number; y: number; rotation: Rotation }>();
  let fallback = 0;
  for (const { role, type } of toPlace) {
    const sym = symbols.get(role.comp.id);
    const rotation = rotationFor(type, sym);
    let ideal: { x: number; y: number };
    if (isMeterKind(role.kind)) {
      const base = sym ? map([(sym.from[0] + sym.to[0]) / 2, (sym.from[1] + sym.to[1]) / 2]) : { x: W - 120, y: H - 110 };
      ideal = { x: base.x, y: H - 110 };
    } else if (sym) {
      ideal = map([(sym.from[0] + sym.to[0]) / 2, (sym.from[1] + sym.to[1]) / 2]);
    } else {
      ideal = { x: box.x0 + 80 + 160 * (fallback % 5), y: box.y0 + 60 + 140 * Math.floor(fallback / 5) };
      fallback++;
    }
    const spec = PART_SPECS[type];
    const inside = (r: Rect) => r.x0 + MARGIN >= 0 && r.x1 - MARGIN <= W && r.y0 + MARGIN >= 70 && r.y1 - MARGIN <= H;
    const free = (x: number, y: number) => {
      const r = rectOf(type, x, y, rotation);
      return inside(r) && !obstacles.some((o) => overlaps(o, r));
    };
    let pos = { x: snap10(ideal.x), y: snap10(ideal.y) };
    if (!free(pos.x, pos.y)) {
      let found = false;
      for (let rad = 20; rad <= 1400 && !found; rad += 20) {
        const n = Math.max(8, Math.round(rad / 10));
        for (let k = 0; k < n && !found; k++) {
          const a = (2 * Math.PI * k) / n;
          const x = snap10(ideal.x + rad * Math.cos(a));
          const y = snap10(ideal.y + rad * Math.sin(a));
          if (free(x, y)) {
            pos = { x, y };
            found = true;
          }
        }
      }
      if (!found) {
        pos = {
          x: snap10(Math.max(spec.width / 2, Math.min(W - spec.width / 2, ideal.x))),
          y: snap10(Math.max(spec.height / 2 + 40, Math.min(H - spec.height / 2, ideal.y))),
        };
      }
    }
    obstacles.push(rectOf(type, pos.x, pos.y, rotation));
    out.set(role.comp.id, { ...pos, rotation });
  }
  return out;
}

/* ------------------------------- Textes ----------------------------------- */

interface Noun {
  art: 'le' | 'la' | 'l’';
  text: string;
  fem: boolean;
}

const de = (n: Noun) => (n.art === 'le' ? `du ${n.text}` : `de ${n.art === 'l’' ? 'l’' : 'la '}${n.text}`);
const a = (n: Noun) => (n.art === 'le' ? `au ${n.text}` : `à ${n.art === 'l’' ? 'l’' : 'la '}${n.text}`);
const the = (n: Noun) => `${n.art === 'l’' ? 'l’' : `${n.art} `}${n.text}`;

function fmtValue(c: SchemaComponent): string {
  if (c.value === undefined) return '';
  if (c.type === 'resistor' || c.type === 'potentiometer') return ` (${formatOhms(c.value)})`;
  if (c.type === 'dc-source') return ` (${String(c.value).replace('.', ',')} V)`;
  return '';
}

function roleNoun(role: Role): Noun {
  const c = role.comp;
  const v = fmtValue(c);
  switch (c.type) {
    case 'dc-source':
      return { art: 'l’', text: `alimentation ${c.id}${v}`, fem: true };
    case 'battery':
      return { art: 'la', text: `pile ${c.id}`, fem: true };
    case 'resistor':
      return { art: 'la', text: `résistance ${c.id}${v}`, fem: true };
    case 'potentiometer':
      return { art: 'le', text: `potentiomètre ${c.id}${v}`, fem: false };
    case 'bulb':
      return { art: 'l’', text: `ampoule ${c.id}`, fem: true };
    case 'switch':
      return { art: 'l’', text: `interrupteur ${c.id}`, fem: false };
    case 'ammeter':
      return { art: 'l’', text: `ampèremètre ${c.id}`, fem: false };
    case 'voltmeter':
      return { art: 'le', text: `voltmètre ${c.id}`, fem: false };
  }
}

function partNoun(p: BenchPart): Noun {
  if (p.type === 'resistor') return { art: 'la', text: `résistance de ${formatOhms(p.nominal)}`, fem: true };
  const name = PART_SPECS[p.type].name;
  const fem = /^(Alimentation|Ampoule|Plaque)/.test(name);
  const vowel = /^[AEIOUÉ]/i.test(name);
  return { art: vowel ? 'l’' : fem ? 'la' : 'le', text: name.charAt(0).toLowerCase() + name.slice(1), fem };
}

/** « la borne + de l’alimentation E », « la résistance R1 », « la borne COM de l’ampèremètre A1 ». */
function slotPhrase(b: Binding, idx: number): Noun {
  const n = roleNoun(b.role);
  const t = b.terms[idx];
  const spec = PART_SPECS[b.type].terminals.find((x) => x.id === t);
  switch (b.role.comp.type) {
    case 'resistor':
    case 'bulb':
    case 'switch':
      return n;
    case 'potentiometer':
      return { art: 'la', text: `borne ${t === 'w' ? 'c (curseur)' : t} ${de(n)}`, fem: true };
    default:
      return { art: 'la', text: `borne ${spec?.label || t} ${de(n)}`, fem: true };
  }
}

function terminalPhrase(parts: readonly BenchPart[], bindings: Map<string, Binding>, ref: TerminalRef): string {
  for (const b of bindings.values()) {
    const i = b.terms.indexOf(ref.terminal);
    if (b.partId === ref.partId && i >= 0) return the(slotPhrase(b, i));
  }
  const p = parts.find((x) => x.id === ref.partId);
  if (!p) return 'une borne disparue';
  const spec = PART_SPECS[p.type].terminals.find((x) => x.id === ref.terminal);
  const bound = [...bindings.values()].find((b) => b.partId === p.id);
  const owner = bound ? roleNoun(bound.role) : partNoun(p);
  if (p.type === 'pot55' || p.type === 'pot2k2' || p.type === 'rheostat') return `la borne ${ref.terminal === 'w' ? 'c (curseur)' : ref.terminal} ${de(owner)}`;
  if (p.type === 'topward' && ref.terminal === 'terre') return `la borne de terre (verte) ${de(owner)}`;
  if (p.type === 'bornier' || p.type === 'plaque') return the(owner);
  return `la borne ${spec?.label || ref.terminal} ${de(owner)}`;
}

/* --------------------------- Calcul de l'étape ---------------------------- */

type Classified = { kind: 'slot'; node: string } | { kind: 'forbidden' } | { kind: 'hub'; group: string } | { kind: 'doomed' } | { kind: 'missing' };

interface Analysis {
  roles: Role[];
  label: Map<string, string>;
  bindings: Map<string, Binding>;
  doomed: { part: BenchPart; reason: RemovePartReason }[];
  badCables: { cable: Cable; reason: RemoveCableReason; nodes?: [string, string] }[];
  classify: (r: TerminalRef) => Classified;
}

function analyse(input: AssemblyInput): Analysis {
  const { schema, parts, cables } = input;
  const { roles, label } = rolesOf(schema);
  const bindings = bindExisting(roles, parts, cables);
  const boundIds = new Set([...bindings.values()].map((b) => b.partId));
  const slotNode = new Map<string, string>();
  for (const b of bindings.values()) b.terms.forEach((t, i) => b.role.nodes[i] && slotNode.set(`${b.partId}.${t}`, b.role.nodes[i] as string));

  const doomed: Analysis['doomed'] = [];
  for (const p of parts) {
    if (boundIds.has(p.id) || !COMPONENT_PART_TYPES.includes(p.type)) continue;
    const sameKind = roles.some((r) => fits({ ...r, comp: { ...r.comp, value: undefined } }, p, new Set()) !== null);
    const sameValue = roles.some((r) => fits(r, p, new Set()) !== null);
    doomed.push({ part: p, reason: sameValue ? 'extra' : sameKind ? 'wrong-value' : 'wrong-component' });
  }
  const doomedIds = new Set(doomed.map((d) => d.part.id));
  const partById = new Map(parts.map((p) => [p.id, p]));
  const cabled = cabledTerminals(cables);

  const classify = (r: TerminalRef): Classified => {
    const key = refKey(r);
    const node = slotNode.get(key);
    if (node) return { kind: 'slot', node };
    const p = partById.get(r.partId);
    if (!p) return { kind: 'missing' };
    if (doomedIds.has(p.id)) return { kind: 'doomed' };
    if (boundIds.has(p.id)) return { kind: 'forbidden' };
    if (p.type === 'bornier') return { kind: 'hub', group: p.id };
    if (p.type === 'plaque') return { kind: 'hub', group: key };
    // Appareil de mesure hors schéma : un ampèremètre est un fil (comme pour la vérification), un voltmètre ne relie rien.
    if (p.type === 'fluke' || p.type === 'wavetek') {
      const amm = cabled.has(`${p.id}.A`) && !p.state.tripped;
      return { kind: 'hub', group: amm && (r.terminal === 'A' || r.terminal === 'COM') ? `${p.id}:amm` : key };
    }
    if (p.type === 'avometer') return { kind: 'hub', group: p.state.mode === 'A' && !p.state.tripped ? `${p.id}:amm` : key };
    if (p.type === 'pekly') {
      const blown = p.state.blown ?? [];
      return { kind: 'hub', group: blown.includes(r.terminal) ? key : `${p.id}:amm` };
    }
    return { kind: 'hub', group: key };
  };

  // Étiquette (nœud) de chaque groupe de bornes « libres » : majorité des bornes du schéma qui y sont câblées.
  const votes = new Map<string, Map<string, number>>();
  const hubEdges: [string, string][] = [];
  for (const c of cables) {
    const A = classify(c.from);
    const B = classify(c.to);
    const vote = (h: Classified, s: Classified) => {
      if (h.kind !== 'hub' || s.kind !== 'slot') return;
      const m = votes.get(h.group) ?? new Map<string, number>();
      m.set(s.node, (m.get(s.node) ?? 0) + 1);
      votes.set(h.group, m);
    };
    vote(A, B);
    vote(B, A);
    if (A.kind === 'hub' && B.kind === 'hub') hubEdges.push([A.group, B.group]);
  }
  const hubLabel = new Map<string, string>();
  for (const [g, m] of votes) {
    let best: [string, number] | null = null;
    for (const e of m) if (!best || e[1] > best[1]) best = e;
    if (best) hubLabel.set(g, best[0]);
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (const [g1, g2] of hubEdges) {
      const l1 = hubLabel.get(g1);
      const l2 = hubLabel.get(g2);
      if (l1 && !l2) hubLabel.set(g2, l1);
      else if (l2 && !l1) hubLabel.set(g1, l2);
      else continue;
      changed = true;
    }
  }
  const nodeOf = (c: Classified) => (c.kind === 'slot' ? c.node : c.kind === 'hub' ? hubLabel.get(c.group) : undefined);

  const badCables: Analysis['badCables'] = [];
  for (const c of cables) {
    const A = classify(c.from);
    const B = classify(c.to);
    if (A.kind === 'doomed' || B.kind === 'doomed') continue;
    if (A.kind === 'missing' || B.kind === 'missing') badCables.push({ cable: c, reason: 'dangling' });
    else if (A.kind === 'forbidden' || B.kind === 'forbidden') badCables.push({ cable: c, reason: 'wrong-terminal' });
    else {
      const na = nodeOf(A);
      const nb = nodeOf(B);
      if (na && nb && na !== nb) badCables.push({ cable: c, reason: 'wrong-node', nodes: [na, nb] });
    }
  }
  return { roles, label, bindings, doomed, badCables, classify };
}

/** Union-find du câblage restant, tel que le voit la vérification (ampèremètres hors schéma = fils). */
function wiringUnion(an: Analysis, parts: readonly BenchPart[], cables: readonly Cable[]): UnionFind {
  const uf = cableUnion(parts, cables);
  for (const p of parts) {
    for (const t of PART_SPECS[p.type].terminals) {
      const c = an.classify({ partId: p.id, terminal: t.id });
      if (c.kind === 'hub') uf.union(`hub:${c.group}`, `${p.id}.${t.id}`);
    }
  }
  return uf;
}

interface Visit {
  b: Binding;
  order: number[];
  phase: CablePhase;
}

/** Ordre de câblage : boucle principale (+ → −), autres branches, appareils de mesure. */
function visitOrder(bindings: Binding[]): Visit[] {
  const nonMeters = bindings.filter((b) => !isMeterKind(b.role.kind));
  const primary = nonMeters.find((b) => b.role.kind === 'source');
  const visits: Visit[] = [];
  const done = new Set<string>();
  const visited = new Set<string>();
  const used = (idx: number[], b: Binding) => idx.filter((i) => b.role.nodes[i] !== null);
  const mark = (b: Binding, order: number[]) => {
    for (const i of order) if (b.role.nodes[i]) visited.add(b.role.nodes[i] as string);
  };

  if (primary) {
    const [plus, minus] = primary.role.nodes as [string, string];
    // Plus court chemin de + vers − (ampèremètres en série compris), sans repasser par la source principale.
    const edges = bindings
      .filter((b) => b !== primary && b.role.kind !== 'voltmeter')
      .flatMap((b) => {
        const idx = b.role.nodes.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
        const out: { b: Binding; i: number; j: number }[] = [];
        for (const i of idx) for (const j of idx) if (i !== j && b.role.nodes[i] !== b.role.nodes[j]) out.push({ b, i, j });
        return out;
      });
    const prev = new Map<string, { b: Binding; i: number; j: number; from: string }>();
    const queue = [plus];
    const seen = new Set([plus]);
    while (queue.length > 0 && !seen.has(minus)) {
      const u = queue.shift() as string;
      for (const e of edges) {
        if (e.b.role.nodes[e.i] !== u) continue;
        const v = e.b.role.nodes[e.j] as string;
        if (seen.has(v) || [...prev.values()].some((x) => x.b === e.b)) continue;
        seen.add(v);
        prev.set(v, { ...e, from: u });
        queue.push(v);
      }
    }
    const path: { b: Binding; i: number; j: number }[] = [];
    if (plus !== minus && seen.has(minus)) {
      for (let v = minus; v !== plus; ) {
        const e = prev.get(v) as { b: Binding; i: number; j: number; from: string };
        path.unshift(e);
        v = e.from;
      }
    }
    visits.push({ b: primary, order: [0], phase: 'loop' });
    visited.add(plus);
    for (const e of path) {
      if (isMeterKind(e.b.role.kind)) continue;
      const rest = used(
        e.b.role.nodes.map((_, k) => k).filter((k) => k !== e.i && k !== e.j),
        e.b,
      );
      const order = [e.i, e.j, ...rest];
      visits.push({ b: e.b, order, phase: 'loop' });
      mark(e.b, order);
      done.add(e.b.partId);
    }
    visits.push({ b: primary, order: [1], phase: 'loop' });
    visited.add(minus);
    done.add(primary.partId);
  }

  const rest = nonMeters.filter((b) => !done.has(b.partId));
  while (rest.length > 0) {
    let k = rest.findIndex((b) => b.role.nodes.some((n) => n !== null && visited.has(n)));
    if (k < 0) k = 0;
    const [b] = rest.splice(k, 1);
    const idx = used(
      b.role.nodes.map((_, i) => i),
      b,
    );
    const order = [...idx.filter((i) => visited.has(b.role.nodes[i] as string)), ...idx.filter((i) => !visited.has(b.role.nodes[i] as string))];
    visits.push({ b, order, phase: 'branch' });
    mark(b, order);
  }
  for (const b of bindings.filter((x) => isMeterKind(x.role.kind))) visits.push({ b, order: used([0, 1], b), phase: 'meter' });
  return visits;
}

/** Câbles à tirer pour ces pièces, dans l'ordre de câblage. */
function neededCables(bindings: Binding[], uf: UnionFind) {
  const last = new Map<string, { ref: TerminalRef; b: Binding; idx: number }>();
  const out: { from: { ref: TerminalRef; b: Binding; idx: number }; to: { ref: TerminalRef; b: Binding; idx: number }; node: string; phase: CablePhase }[] = [];
  for (const v of visitOrder(bindings)) {
    for (const idx of v.order) {
      const node = v.b.role.nodes[idx];
      if (!node) continue;
      const cur = { ref: { partId: v.b.partId, terminal: v.b.terms[idx] }, b: v.b, idx };
      const prev = last.get(node);
      if (prev && !uf.same(refKey(prev.ref), refKey(cur.ref))) {
        out.push({ from: prev, to: cur, node, phase: v.phase });
        uf.union(refKey(prev.ref), refKey(cur.ref));
      }
      last.set(node, cur);
    }
  }
  return out;
}

function cableColor(roles: Role[], node: string): CableColor {
  const sources = roles.filter((r) => r.kind === 'source');
  const plus = sources.some((r) => r.nodes[0] === node);
  const minus = sources.some((r) => r.nodes[1] === node);
  return plus && !minus ? 'red' : minus && !plus ? 'black' : 'blue';
}

const COLOR_NAME: Record<CableColor, string> = { red: 'rouge', black: 'noir', blue: 'bleu', yellow: 'jaune', green: 'vert' };

function uniqueId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (let k = 2; ; k++) if (!taken.has(`${base}-${k}`)) return `${base}-${k}`;
}

function placeText(role: Role, type: PartType): string {
  const n = roleNoun(role);
  switch (role.kind) {
    case 'source':
      return type === 'battery'
        ? `Pose la pile sur son bornier : c’est la pile ${role.comp.id} du schéma.`
        : `Pose d’abord la source : ${PART_SPECS[type].name.toLowerCase()}, sortie éteinte. C’est ${the(n)} du schéma ; tu régleras sa tension une fois le montage vérifié.`;
    case 'ammeter':
      return `Pose un multimètre (${PART_SPECS[type].name}) réglé en ampèremètre : c’est ${the(n)}. Il sera inséré en série, en dernier.`;
    case 'voltmeter':
      return `Pose un multimètre (${PART_SPECS[type].name}) réglé en voltmètre : c’est ${the(n)}. Il se branchera en parallèle, en dernier.`;
    default:
      return `Prends dans l’armoire ${the(n)} et pose-${n.fem ? 'la' : 'le'} à sa place sur le schéma.`;
  }
}

function placeHint(role: Role): string {
  if (role.kind === 'source') return 'Commence par la source : pose-la sur la paillasse, sortie éteinte.';
  if (isMeterKind(role.kind)) return 'Le schéma comporte aussi un appareil de mesure : lequel, et comment se branche-t-il ?';
  return 'Il te manque encore du matériel : compte les dipôles du schéma et compare avec ta paillasse.';
}

/** Prochaine action pour aller de la paillasse actuelle au montage du schéma (null : rien à faire). */
export function nextAssemblyStep(input: AssemblyInput): AssemblyStep | null {
  const { parts } = input;
  const an = analyse(input);
  const step = workStep(input, an);
  if (step) {
    const on = parts.find((p) => (p.type === 'topward' || p.type === 'grey-supply') && p.outputOn);
    if (on) {
      return {
        kind: 'switch-off',
        partId: on.id,
        text: `Coupe la sortie ${de(partNoun(on))} : on ne modifie jamais un montage sous tension.`,
        hint: 'Avant de toucher au montage, pense à la sécurité : la source doit être éteinte.',
      };
    }
    return step;
  }
  if (input.requiresVerification && !input.verified && input.schema.components.length > 0) {
    return {
      kind: 'verify',
      text: 'Le montage est terminé : clique sur « Faire vérifier le montage » avant d’allumer la source.',
      hint: 'Ton montage semble complet : fais-le vérifier.',
    };
  }
  return null;
}

function workStep(input: AssemblyInput, an: Analysis): AssemblyStep | null {
  const { parts, cables } = input;
  const label = (n: string) => an.label.get(n) ?? n;

  // 1. Composants en trop ou de mauvaise valeur.
  const d = an.doomed[0];
  if (d) {
    const n = partNoun(d.part);
    const pron = n.fem ? 'range-la' : 'range-le';
    const text =
      d.reason === 'wrong-value'
        ? `${cap(the(n))} n’a pas la valeur demandée par le schéma : ${pron} dans l’armoire.`
        : d.reason === 'wrong-component'
          ? `${cap(the(n))} ne figure pas dans le schéma : ${pron} dans l’armoire.`
          : `${cap(the(n))} est en trop : le schéma n’en demande pas autant. ${cap(pron)} dans l’armoire.`;
    const hint =
      d.reason === 'wrong-value'
        ? 'Relis le code couleur (ou la valeur) des composants posés : l’un d’eux n’a pas la valeur du schéma.'
        : 'Compare le matériel de ta paillasse avec le schéma : il y a quelque chose en trop.';
    return { kind: 'remove-part', partId: d.part.id, reason: d.reason, text, hint };
  }

  // 2. Câbles erronés.
  const bad = an.badCables[0];
  if (bad) {
    const c = bad.cable;
    const ends = `${terminalPhrase(parts, an.bindings, c.from)} et ${terminalPhrase(parts, an.bindings, c.to)}`;
    const gap = bad.nodes ? an.roles.find((r) => r.kind === 'ammeter' && r.nodes.includes(bad.nodes?.[0] ?? null) && r.nodes.includes(bad.nodes?.[1] ?? null)) : undefined;
    const text = gap
      ? `Ce câble relie directement ${ends} : sur le schéma, ${the(roleNoun(gap))} est inséré entre ces deux points (nœuds ${label(bad.nodes?.[0] ?? '')} et ${label(bad.nodes?.[1] ?? '')}). Retire-le pour pouvoir brancher l’ampèremètre en série.`
      : bad.reason === 'dangling'
        ? 'Ce câble n’est plus relié à rien : retire-le.'
        : bad.reason === 'wrong-terminal'
          ? `Ce câble relie ${ends} : une de ces bornes ne doit pas être branchée dans ce montage. Retire-le.`
          : `Ce câble relie ${ends}, qui ne sont pas au même nœud du schéma (${label(bad.nodes?.[0] ?? '')} et ${label(bad.nodes?.[1] ?? '')}). Retire-le.`;
    const hint = gap
      ? 'Le schéma comporte un ampèremètre : il doit être inséré en série, à la place d’un câble.'
      : bad.reason === 'wrong-terminal'
        ? 'Un câble est branché sur une borne qui ne sert pas dans ce montage.'
        : 'Un câble relie deux points qui ne sont pas au même nœud du schéma : reprends le schéma nœud par nœud.';
    return { kind: 'remove-cable', cableId: c.id, reason: bad.reason, text, hint };
  }

  // 3. Matériel à poser (sources d'abord), à l'emplacement du schéma.
  const bound = [...an.bindings.values()];
  const taken: PartType[] = bound.map((b) => b.type);
  const missing: { role: Role; type: PartType }[] = [];
  for (const role of an.roles) {
    if (an.bindings.has(role.comp.id)) continue;
    const type = newPartType(role, taken);
    taken.push(type);
    missing.push({ role, type });
  }
  const area = input.area ?? DEFAULT_AREA;
  const ids = new Set(parts.map((p) => p.id));
  const placeStep = (m: { role: Role; type: PartType }): AssemblyStep => {
    const pos = layout(input.schema, missing, parts, area).get(m.role.comp.id) as { x: number; y: number; rotation: Rotation };
    const c = m.role.comp;
    const part: PlannedPart = {
      id: uniqueId(`aide-${c.id}`, ids),
      type: m.type,
      ...pos,
      ...(m.type === 'resistor' ? { nominal: c.value ?? 1000 } : {}),
      ...(meterMode(m.role) ? { mode: meterMode(m.role) } : {}),
    };
    return { kind: 'place', ref: c.id, part, text: placeText(m.role, m.type), hint: placeHint(m.role) };
  };
  const firstMissing = missing.find((m) => !isMeterKind(m.role.kind));
  if (firstMissing) return placeStep(firstMissing);

  // 4. Câblage des composants (boucle principale puis branches), puis des appareils un par un.
  const uf = wiringUnion(an, parts, cables);
  const cableStep = (need: ReturnType<typeof neededCables>[number]): AssemblyStep => {
    const color = cableColor(an.roles, need.node);
    const from = the(slotPhrase(need.from.b, need.from.idx));
    const to = a(slotPhrase(need.to.b, need.to.idx));
    const node = label(need.node);
    const what = `Relie ${from} ${to} (nœud ${node}) avec un câble ${COLOR_NAME[color]}.`;
    const meter = need.phase === 'meter' ? need.to.b.role.kind : null;
    const text =
      meter === 'ammeter'
        ? `L’ampèremètre se branche en série, dans la branche à mesurer. ${what}`
        : meter === 'voltmeter'
          ? `Le voltmètre se branche en parallèle, aux bornes du dipôle. ${what}`
          : need.phase === 'loop'
            ? `Boucle principale, de la borne + vers la borne − de la source. ${what}`
            : `Branche suivante. ${what}`;
    const hint =
      meter === 'ammeter'
        ? 'Il reste à insérer l’ampèremètre : en série ou en parallèle ?'
        : meter === 'voltmeter'
          ? 'Il reste à brancher le voltmètre : en série ou en parallèle ?'
          : need.phase === 'loop'
            ? 'Pars de la borne + de la source et suis la boucle principale : quel dipôle vient ensuite ?'
            : `Regarde le nœud ${node} du schéma : tous les dipôles qui y arrivent doivent être reliés entre eux.`;
    return { kind: 'cable', from: need.from.ref, to: need.to.ref, color, node, phase: need.phase, text, hint };
  };
  const nonMeters = bound.filter((b) => !isMeterKind(b.role.kind));
  const first = neededCables(nonMeters, uf)[0];
  if (first) return cableStep(first);

  for (const role of an.roles.filter((r) => isMeterKind(r.kind))) {
    const b = an.bindings.get(role.comp.id);
    if (!b) return placeStep(missing.find((m) => m.role === role) as { role: Role; type: PartType });
    const part = parts.find((p) => p.id === b.partId);
    const mode = meterMode(role) as MeasureMode;
    if (part && 'state' in part && part.state.mode !== mode && INSTRUMENTS[part.type as keyof typeof INSTRUMENTS].modes.includes(mode)) {
      return {
        kind: 'set-mode',
        ref: role.comp.id,
        partId: b.partId,
        mode,
        text: `Règle ${the(partNoun(part))} sur la fonction ${mode === 'A' ? 'ampèremètre (A)' : 'voltmètre (V)'} : c’est ${the(roleNoun(role))} du schéma.`,
        hint: 'Vérifie la fonction choisie sur ton multimètre.',
      };
    }
    const need = neededCables([...nonMeters, b], wiringUnion(an, parts, cables)).find((x) => x.to.b === b || x.from.b === b);
    if (need) return cableStep(need);
  }
  return null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ------------------------- Application d'une action ----------------------- */

function makePart(p: PlannedPart, seed: string): BenchPart {
  const base = { id: p.id, x: p.x, y: p.y, rotation: p.rotation };
  switch (p.type) {
    case 'topward':
      return { ...base, type: 'topward', voltage: 0, currentLimit: 1, outputOn: false };
    case 'grey-supply':
      return { ...base, type: 'grey-supply', voltage: 0, outputOn: false };
    case 'battery':
      return { ...base, type: 'battery', ...randomBattery(`${seed}:${p.id}`) };
    case 'resistor': {
      const nominal = p.nominal ?? 1000;
      return { ...base, type: 'resistor', nominal, actual: actualResistance(nominal, `${seed}:${p.id}`) };
    }
    case 'pot55':
    case 'pot2k2':
    case 'rheostat':
      return { ...base, type: p.type, position: 0.5 };
    case 'bulb':
      return { ...base, type: 'bulb', screwed: true, burned: false };
    case 'switch':
      return { ...base, type: 'switch', closed: false };
    case 'bornier':
    case 'plaque':
      return { ...base, type: p.type };
    default: {
      const state = defaultInstrumentState(p.type);
      const def = INSTRUMENTS[p.type];
      return { ...base, type: p.type, state: p.mode && def.modes.includes(p.mode) ? { ...state, mode: p.mode, range: def.autoRange ? 'auto' : 0 } : state };
    }
  }
}

/** Applique une action à une paillasse (copie), comme le ferait le joueur. */
export function applyAssemblyAction(state: BenchState, action: AssemblyAction, seed = 'aide'): BenchState {
  const { parts, cables } = state;
  switch (action.kind) {
    case 'switch-off':
      return { cables, parts: parts.map((p) => (p.id === action.partId && (p.type === 'topward' || p.type === 'grey-supply') ? { ...p, outputOn: false } : p)) };
    case 'remove-part':
      return { parts: parts.filter((p) => p.id !== action.partId), cables: cables.filter((c) => c.from.partId !== action.partId && c.to.partId !== action.partId) };
    case 'remove-cable':
      return { parts, cables: cables.filter((c) => c.id !== action.cableId) };
    case 'place':
      return { cables, parts: [...parts, makePart(action.part, seed)] };
    case 'set-mode':
      return {
        cables,
        parts: parts.map((p) => {
          if (p.id !== action.partId || !('state' in p)) return p;
          const def = INSTRUMENTS[p.type];
          return { ...p, state: { ...p.state, mode: action.mode, range: def.autoRange ? 'auto' : 0 } };
        }),
      };
    case 'cable': {
      const ids = new Set(cables.map((c) => c.id));
      const id = uniqueId(`aide-c${cables.length + 1}`, ids);
      return { parts, cables: [...cables, { id, from: action.from, to: action.to, color: action.color }] };
    }
    case 'verify':
      return state;
  }
}

/** Toutes les actions restantes, de l'état actuel jusqu'au montage vérifié. */
export function planAssembly(input: AssemblyInput, maxSteps = 200): AssemblyStep[] {
  const steps: AssemblyStep[] = [];
  let state: BenchState = { parts: [...input.parts], cables: [...input.cables] };
  for (let k = 0; k < maxSteps; k++) {
    const step = nextAssemblyStep({ ...input, ...state });
    if (!step) break;
    steps.push(step);
    if (step.kind === 'verify') break;
    state = applyAssemblyAction(state, step);
  }
  return steps;
}

/** Identité stable d'une action (pour savoir si le joueur l'a réalisée). */
export function actionKey(a: AssemblyAction): string {
  switch (a.kind) {
    case 'switch-off':
    case 'remove-part':
      return `${a.kind}:${a.partId}`;
    case 'remove-cable':
      return `${a.kind}:${a.cableId}`;
    case 'place':
      return `${a.kind}:${a.ref}:${a.part.type}`;
    case 'set-mode':
      return `${a.kind}:${a.partId}:${a.mode}`;
    case 'cable':
      return `${a.kind}:${[refKey(a.from), refKey(a.to)].sort().join('|')}`;
    case 'verify':
      return 'verify';
  }
}
