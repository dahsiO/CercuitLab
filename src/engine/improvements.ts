/**
 * Analyse d'un montage CORRECT mais améliorable (affichée dans l'indice, sans
 * pénalité) :
 *  - câble inutile : il ne relie rien de plus (chemin parallèle, borne vide) ;
 *  - câble évitable sur la plaque : une résistance pouvait partager la borne ;
 *  - + arrivant sur une borne non rouge, − sur une borne non noire (seulement si
 *    la convention ne coûte aucun câble : option `conventions`, décidée par l'appelant) ;
 *  - câbles qui se croisent (courbes réellement dessinées) alors qu'un échange de
 *    bornes les décroise.
 *
 * Chaque suggestion vient avec sa correction (`applyImprovement`) : les tests
 * vérifient qu'elle garde un montage accepté, avec un câble de moins pour les
 * câbles inutiles. Un câble nécessaire n'est donc jamais signalé.
 */

import { terminalPosition, type BenchPart, type Cable, type TerminalRef } from './bench';
import { PART_SPECS } from './catalog';
import type { Schema } from './experiment';
import { UnionFind } from './graph';
import { cableCrossings } from './cableGeometry';
import { adjacent, holeColor, holeName, isHole, poseBetween } from './plate';
import { buildBenchGraph, compareTopology } from './topology';

export type Improvement =
  | { kind: 'useless-cable'; cableId: string; text: string }
  | {
      kind: 'shareable';
      cableId: string;
      /** Résistances à déplacer : nouvelles bornes de leurs pattes. */
      moves: { partId: string; holes: Record<string, string> }[];
      /** Câbles à rebrancher sur la borne gardée. */
      reroutes: { cableId: string; end: 'from' | 'to'; terminal: string }[];
      text: string;
    }
  | { kind: 'convention'; cableId: string; text: string }
  | { kind: 'crossing'; cableIds: [string, string]; swap: [TerminalRef, TerminalRef][]; text: string };

const key = (r: TerminalRef) => `${r.partId}.${r.terminal}`;
const HUB_TYPES = new Set(['plaque', 'bornier']);

function union(parts: readonly BenchPart[], cables: readonly Cable[], skip: ReadonlySet<string> = new Set()): UnionFind {
  const uf = new UnionFind();
  for (const c of cables) if (!skip.has(c.id)) uf.union(key(c.from), key(c.to));
  for (const p of parts) if (p.type === 'bornier') for (const t of ['t2', 't3', 't4']) uf.union(`${p.id}.t1`, `${p.id}.${t}`);
  return uf;
}

function sourceSign(parts: readonly BenchPart[], r: TerminalRef): '+' | '−' | null {
  const p = parts.find((x) => x.id === r.partId);
  if (!p || !(p.type === 'topward' || p.type === 'grey-supply' || p.type === 'battery')) return null;
  return r.terminal === '+' ? '+' : r.terminal === '−' ? '−' : null;
}

const plateOf = (parts: readonly BenchPart[], r: TerminalRef) => {
  const p = parts.find((x) => x.id === r.partId);
  return p?.type === 'plaque' && isHole(r.terminal) ? p : null;
};

/** Le câble ne change rien : sans lui, les bornes des composants restent reliées de la même façon. */
function isUseless(parts: readonly BenchPart[], cables: readonly Cable[], c: Cable): boolean {
  const uf = union(parts, cables, new Set([c.id]));
  const a = uf.find(key(c.from));
  const b = uf.find(key(c.to));
  if (a === b) return true;
  const hubs = new Set(parts.filter((p) => HUB_TYPES.has(p.type)).map((p) => p.id));
  const real = (root: string) =>
    cables.some((x) => x.id !== c.id && [x.from, x.to].some((r) => !hubs.has(r.partId) && uf.find(key(r)) === root)) ||
    [c.from, c.to].some((r) => !hubs.has(r.partId) && uf.find(key(r)) === root);
  return !real(a) || !real(b);
}

/** Câble entre deux bornes de la plaque, évitable en faisant partager une borne. */
function shareable(parts: readonly BenchPart[], cables: readonly Cable[], c: Cable, conventions = true): Improvement | null {
  const plate = plateOf(parts, c.from);
  if (!plate || plateOf(parts, c.to)?.id !== plate.id) return null;
  for (const [keep, drop] of [
    [c.from.terminal, c.to.terminal],
    [c.to.terminal, c.from.terminal],
  ]) {
    const at = (h: string) => cables.filter((x) => x.id !== c.id && ((x.to.partId === plate.id && x.to.terminal === h) || (x.from.partId === plate.id && x.from.terminal === h)));
    const here = at(drop);
    if (here.length === 0) continue;
    const moves: { partId: string; holes: Record<string, string> }[] = [];
    const reroutes: { cableId: string; end: 'from' | 'to'; terminal: string }[] = [];
    let ok = true;
    for (const x of here) {
      const end: 'from' | 'to' = x.to.partId === plate.id && x.to.terminal === drop ? 'to' : 'from';
      const other = end === 'to' ? x.from : x.to;
      if (x.contact) {
        // Patte enclenchée : la résistance doit pouvoir se poser entre la borne gardée et son autre borne.
        const otherLeg = cables.find((y) => y.contact && y.id !== x.id && (y.from.partId === other.partId || y.to.partId === other.partId));
        const legHole = otherLeg ? (otherLeg.to.partId === plate.id ? otherLeg.to.terminal : otherLeg.from.terminal) : null;
        if (!legHole || legHole === keep || !adjacent(keep, legHole)) {
          ok = false;
          break;
        }
        const legTerm = otherLeg?.from.partId === other.partId ? otherLeg.from.terminal : (otherLeg?.to.terminal as string);
        moves.push({ partId: other.partId, holes: { [other.terminal]: keep, [legTerm]: legHole } });
      } else {
        // Une fiche se rebranche sur la borne gardée, sauf si elle y perd la convention de couleur.
        const sign = sourceSign(parts, other);
        if (conventions && ((sign === '+' && holeColor(drop) === 'red' && holeColor(keep) !== 'red') || (sign === '−' && holeColor(drop) === 'black' && holeColor(keep) !== 'black'))) {
          ok = false;
          break;
        }
        reroutes.push({ cableId: x.id, end, terminal: keep });
      }
    }
    if (!ok) continue;
    const what = moves.length > 0 ? 'pose la résistance directement sur cette borne : les deux composants la partagent' : 'branche directement la fiche sur cette borne (les fiches s’empilent)';
    return {
      kind: 'shareable',
      cableId: c.id,
      moves,
      reroutes,
      text: `Ton montage est correct, mais le câble entre la ${holeName(keep)} et la ${holeName(drop)} de la plaque peut être évité : ${what}.`,
    };
  }
  return null;
}

type P = { x: number; y: number };
const pos = (parts: readonly BenchPart[], r: TerminalRef): P | null => {
  const p = parts.find((x) => x.id === r.partId);
  const t = p ? PART_SPECS[p.type].terminals.find((x) => x.id === r.terminal) : undefined;
  return p && t ? terminalPosition(p, t) : null;
};
/** Croisements entre deux câbles, sur leurs courbes réellement dessinées. */
function crosses(a: P, b: P, c: P, d: P): number {
  return cableCrossings(a, b, c, d);
}

/** Nombre total de croisements (points d'intersection des courbes) entre les câbles donnés. */
function crossingCount(parts: readonly BenchPart[], segs: [TerminalRef, TerminalRef][]): number {
  let n = 0;
  const pts = segs.map(([u, v]) => [pos(parts, u), pos(parts, v)] as const);
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const [a, b] = pts[i];
      const [c, d] = pts[j];
      if (a && b && c && d) n += crosses(a, b, c, d);
    }
  return n;
}

function conventionBroken(parts: readonly BenchPart[], u: TerminalRef, v: TerminalRef): boolean {
  for (const [s, h] of [
    [u, v],
    [v, u],
  ]) {
    const sign = sourceSign(parts, s);
    if (sign && plateOf(parts, h) && holeColor(h.terminal) !== (sign === '+' ? 'red' : 'black')) return true;
  }
  return false;
}

/** Échange de bornes qui décroise deux câbles sans changer le circuit. */
function uncross(parts: readonly BenchPart[], cables: readonly Cable[], c1: Cable, c2: Cable): Improvement | null {
  const visible = cables.filter((c) => !c.contact);
  const base = crossingCount(
    parts,
    visible.map((c) => [c.from, c.to]),
  );
  const uf0 = union(parts, cables, new Set([c1.id, c2.id]));
  const [p, q, r, s] = [c1.from, c1.to, c2.from, c2.to];
  const old = (() => {
    const u = union(parts, cables);
    return [p, q, r, s].map((x) => [p, q, r, s].map((y) => u.same(key(x), key(y))));
  })();
  for (const pairing of [
    [
      [p, r],
      [q, s],
    ],
    [
      [p, s],
      [q, r],
    ],
  ] as [TerminalRef, TerminalRef][][]) {
    if (pairing.some(([x, y]) => key(x) === key(y))) continue;
    const u = union(parts, []);
    for (const k of uf0.keys()) u.union(k, uf0.find(k));
    for (const [x, y] of pairing) u.union(key(x), key(y));
    const same = [p, q, r, s].every((x, i) => [p, q, r, s].every((y, j) => u.same(key(x), key(y)) === old[i][j]));
    if (!same) continue;
    if (pairing.some(([x, y]) => conventionBroken(parts, x, y))) continue;
    const segs = visible.filter((c) => c.id !== c1.id && c.id !== c2.id).map((c) => [c.from, c.to] as [TerminalRef, TerminalRef]);
    if (crossingCount(parts, [...segs, ...pairing]) >= base) continue;
    return {
      kind: 'crossing',
      cableIds: [c1.id, c2.id],
      swap: pairing,
      text: 'Ton montage est correct, mais deux câbles se croisent alors qu’en échangeant leurs extrémités (mêmes nœuds) ils ne se croiseraient plus : le montage serait plus lisible.',
    };
  }
  return null;
}

/** Améliorations possibles d'un montage conforme au schéma (vide si le montage n'est pas conforme). */
export function findImprovements(schema: Schema, parts: readonly BenchPart[], cables: readonly Cable[], opts: { conventions?: boolean } = {}): Improvement[] {
  const conventions = opts.conventions !== false;
  if (!compareTopology(schema, buildBenchGraph(parts, cables)).ok) return [];
  const out: Improvement[] = [];
  const visible = cables.filter((c) => !c.contact);
  for (const c of visible) {
    if (isUseless(parts, cables, c)) {
      out.push({ kind: 'useless-cable', cableId: c.id, text: 'Ton montage est correct, mais un câble ne sert à rien : ses deux bornes sont déjà reliées autrement (ou il n’arrive sur rien). Tu peux le retirer.' });
      continue;
    }
    // Un câble de moins prime sur la couleur : la convention n'empêche jamais de partager une borne.
    const sh = shareable(parts, cables, c, false);
    if (sh) out.push(sh);
  }
  for (const c of conventions ? visible : []) {
    for (const [s, h] of [
      [c.from, c.to],
      [c.to, c.from],
    ]) {
      const sign = sourceSign(parts, s);
      if (!sign || !plateOf(parts, h)) continue;
      const want = sign === '+' ? 'red' : 'black';
      if (holeColor(h.terminal) === want) continue;
      out.push({
        kind: 'convention',
        cableId: c.id,
        text: `Ton montage est correct, mais le ${sign} de l’alimentation arrive sur une borne ${h.terminal ? holeName(h.terminal).split(' ')[1] : ''} de la plaque, alors qu’une disposition avec le même nombre de câbles respecte la convention. Par convention, si c’est possible sans câble en plus, fais arriver le + sur une borne rouge et le − sur une borne noire.`,
      });
    }
  }
  for (let i = 0; i < visible.length; i++)
    for (let j = i + 1; j < visible.length; j++) {
      const a = [pos(parts, visible[i].from), pos(parts, visible[i].to)];
      const b = [pos(parts, visible[j].from), pos(parts, visible[j].to)];
      if (!a[0] || !a[1] || !b[0] || !b[1] || crosses(a[0], a[1], b[0], b[1]) === 0) continue;
      const imp = uncross(parts, cables, visible[i], visible[j]);
      if (imp) out.push(imp);
    }
  return out;
}

/** Applique la correction proposée (tests, et bouton éventuel « Améliorer pour moi »). */
export function applyImprovement(state: { parts: BenchPart[]; cables: Cable[] }, imp: Improvement): { parts: BenchPart[]; cables: Cable[] } {
  switch (imp.kind) {
    case 'useless-cable':
      return { parts: state.parts, cables: state.cables.filter((c) => c.id !== imp.cableId) };
    case 'convention':
      return state;
    case 'crossing': {
      const [a, b] = imp.cableIds;
      const cables = state.cables.map((c) => (c.id === a ? { ...c, from: imp.swap[0][0], to: imp.swap[0][1] } : c.id === b ? { ...c, from: imp.swap[1][0], to: imp.swap[1][1] } : c));
      return { parts: state.parts, cables };
    }
    case 'shareable': {
      let cables = state.cables.filter((c) => c.id !== imp.cableId);
      cables = cables.map((c) => {
        const r = imp.reroutes.find((x) => x.cableId === c.id);
        return r ? { ...c, [r.end]: { ...c[r.end], terminal: r.terminal } } : c;
      });
      let parts = state.parts;
      for (const mv of imp.moves) {
        cables = cables.map((c) => {
          if (!c.contact || c.from.partId !== mv.partId) return c;
          return { ...c, to: { ...c.to, terminal: mv.holes[c.from.terminal] ?? c.to.terminal } };
        });
        const plateId = cables.find((c) => c.contact && c.from.partId === mv.partId)?.to.partId;
        const plate = parts.find((p) => p.id === plateId);
        if (!plate) continue;
        const hp = (h: string) => terminalPosition(plate, PART_SPECS.plaque.terminals.find((t) => t.id === h) ?? PART_SPECS.plaque.terminals[0]);
        const pose = poseBetween(hp(mv.holes.a), hp(mv.holes.b));
        parts = parts.map((p) => (p.id === mv.partId ? { ...p, ...pose } : p));
      }
      return { parts, cables };
    }
  }
}
