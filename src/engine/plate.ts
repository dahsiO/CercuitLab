/**
 * Plaque expérimentale : 8 bornes indépendantes en 2 rangées (noir, jaune,
 * vert, rouge), espacées de la longueur d'une résistance.
 *
 * - géométrie (bornes, emplacements d'une résistance, pose avec empilement) ;
 * - recherche de la disposition des résistances sur la plaque qui minimise le
 *   nombre de câbles (bornes partagées), en respectant (si demandé) la
 *   convention + sur une borne rouge, − sur une borne noire ;
 * - textes des règles expliquées par l'aide au montage.
 */

import type { Rotation } from './bench';
import { PLATE_PITCH } from './catalog';

export const HOLES = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] as const;
export type HoleId = (typeof HOLES)[number];
export type HoleColor = 'black' | 'yellow' | 'green' | 'red';
const COLORS: HoleColor[] = ['black', 'yellow', 'green', 'red'];
export const HOLE_COLOR_FR: Record<HoleColor, string> = { black: 'noire', yellow: 'jaune', green: 'verte', red: 'rouge' };

export const holeIndex = (h: string) => HOLES.indexOf(h as HoleId);
export const holeCol = (h: string) => holeIndex(h) % 4;
export const holeRow = (h: string) => Math.floor(holeIndex(h) / 4);
export const holeColor = (h: string): HoleColor => COLORS[holeCol(h)];
export const isHole = (t: string) => holeIndex(t) >= 0;

/** « la borne rouge du haut ». */
export function holeName(h: string): string {
  return `borne ${HOLE_COLOR_FR[holeColor(h)]} du ${holeRow(h) === 0 ? 'haut' : 'bas'}`;
}

/** Position locale d'une borne (plaque non tournée, centrée en 0,0). */
export function holeLocal(h: string): { x: number; y: number } {
  return { x: -150 + PLATE_PITCH * holeCol(h), y: ((holeRow(h) === 0 ? -1 : 1) * PLATE_PITCH) / 2 };
}

/** Emplacements d'une résistance : deux bornes voisines (même rangée) ou en face (même couleur). */
export const SLOTS: [HoleId, HoleId][] = [
  ['p1', 'p2'],
  ['p2', 'p3'],
  ['p3', 'p4'],
  ['p5', 'p6'],
  ['p6', 'p7'],
  ['p7', 'p8'],
  ['p1', 'p5'],
  ['p2', 'p6'],
  ['p3', 'p7'],
  ['p4', 'p8'],
];

export const slotKey = (a: string, b: string) => [a, b].sort().join('-');
export const adjacent = (a: string, b: string) => SLOTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Décalage d'une résistance empilée (parallèle sur les deux mêmes bornes). */
export const STACK_OFFSET = 16;

/**
 * Pose d'une résistance dont la borne a tombe sur le point A et la borne b sur
 * le point B (coordonnées de la paillasse, plaque éventuellement tournée).
 */
export function poseBetween(A: { x: number; y: number }, B: { x: number; y: number }, stack = 0): { x: number; y: number; rotation: Rotation } {
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const rotation: Rotation = horizontal ? (dx >= 0 ? 0 : 180) : dy >= 0 ? 90 : 270;
  return {
    x: (A.x + B.x) / 2 + (horizontal ? 0 : STACK_OFFSET * stack),
    y: (A.y + B.y) / 2 - (horizontal ? STACK_OFFSET * stack : 0),
    rotation,
  };
}

/* ------------------------------ Disposition ------------------------------ */

export interface PlateResistor {
  id: string;
  /** Nœuds des bornes a et b. */
  a: string;
  b: string;
  /** Emplacement imposé (énoncé du labo 0) : [borne de a, borne de b]. */
  forced?: [string, string];
}

export interface PlateProblem {
  /** Résistances à poser (dans l'ordre). */
  resistors: PlateResistor[];
  /** Bornes déjà attribuées à un nœud (résistances posées, câbles existants). */
  fixed: Map<string, string>;
  /** Emplacements déjà occupés : clé d'emplacement → paire de nœuds triée et nombre de résistances. */
  occupied: Map<string, { pair: string; count: number }>;
  /** Bornes hors plaque à relier à chaque nœud (sources, ampoules, résistances hors plaque…). */
  offPlate: Map<string, number>;
  /** Convention de couleur demandée pour un nœud : + (rouge) ou − (noir). */
  convention: Map<string, 'red' | 'black'>;
  /**
   * Ancienne règle (convention imposée, quitte à ajouter une borne et un câble).
   * Ne sert plus qu'à savoir combien coûterait la convention imposée.
   */
  strictConvention?: boolean;
}

export interface PlateSolution {
  /** Résistance → [borne de a, borne de b, rang dans la pile] ; absente = hors plaque. */
  placed: Map<string, { ha: string; hb: string; stack: number }>;
  /** Bornes de chaque nœud (y compris la borne ajoutée pour la convention). */
  holes: Map<string, string[]>;
  /** Borne principale de chaque nœud : celle où arrivent les câbles (rouge pour le +, noire pour le −). */
  hub: Map<string, string>;
  /** Nombre de câbles du montage (hors appareils de mesure). */
  cables: number;
}

const MAX_SEARCH = 6;

/** Nombre de câbles d'une attribution des bornes : Σ (groupes du nœud − 1). */
function cost(assign: Map<string, string>, offPlate: Map<string, number>, offRes: Map<string, number>): number {
  const holes = new Map<string, number>();
  for (const n of assign.values()) holes.set(n, (holes.get(n) ?? 0) + 1);
  const nodes = new Set([...holes.keys(), ...offPlate.keys(), ...offRes.keys()]);
  let c = 0;
  for (const n of nodes) {
    const groups = (holes.get(n) ?? 0) + (offPlate.get(n) ?? 0) + (offRes.get(n) ?? 0);
    if (groups > 0) c += groups - 1;
  }
  return c;
}

/** Nœuds dont aucune borne n'a la couleur de la convention (nœuds sans borne sur la plaque : rien à respecter). */
function violations(assign: Map<string, string>, convention: Map<string, 'red' | 'black'>): number {
  let v = 0;
  for (const [node, color] of convention) {
    const mine = [...assign].filter(([, n]) => n === node).map(([h]) => h);
    if (mine.length > 0 && !mine.some((h) => holeColor(h) === color)) v++;
  }
  return v;
}

/** Borne libre de la couleur voulue ajoutée aux nœuds qui n'en ont pas (convention imposée). */
function withConvention(assign: Map<string, string>, convention: Map<string, 'red' | 'black'>): Map<string, string> | null {
  const out = new Map(assign);
  for (const [node, color] of convention) {
    const mine = [...out].filter(([, n]) => n === node).map(([h]) => h);
    if (mine.length === 0 || mine.some((h) => holeColor(h) === color)) continue;
    const free = HOLES.find((h) => !out.has(h) && holeColor(h) === color);
    if (!free) return null;
    out.set(free, node);
  }
  return out;
}

/**
 * Disposition optimale des résistances sur la plaque (séparation et évaluation) :
 * le moins de câbles possible d'abord, toutes les résistances sur la plaque tant qu'il
 * y a de la place, puis la convention de couleur (+ sur rouge, − sur noir) SEULEMENT
 * entre dispositions à nombre de câbles égal, puis le moins de bornes utilisées.
 */
export function solvePlate(p: PlateProblem): PlateSolution {
  const rs = p.resistors.slice(0, MAX_SEARCH);
  const offRes = new Map<string, number>();
  for (const r of p.resistors.slice(MAX_SEARCH)) for (const n of [r.a, r.b]) offRes.set(n, (offRes.get(n) ?? 0) + 1);
  const assign = new Map(p.fixed);
  const occupied = new Map([...p.occupied].map(([k, v]) => [k, { ...v }]));
  const placed = new Map<string, { ha: string; hb: string; stack: number }>();
  let best: { score: number[]; placed: Map<string, { ha: string; hb: string; stack: number }>; assign: Map<string, string> } | null = null;

  const better = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };

  const options = (r: PlateResistor): [string, string][] => {
    if (r.forced) return [r.forced];
    const out: [string, string][] = [];
    for (const [x, y] of SLOTS) out.push([x, y], [y, x]);
    // D'abord les bornes déjà attribuées aux nœuds de la résistance (bornes partagées).
    const shares = (o: [string, string]) => Number(assign.get(o[0]) === r.a) + Number(assign.get(o[1]) === r.b);
    return out.sort((u, v) => shares(v) - shares(u));
  };

  const rec = (k: number) => {
    const base = cost(assign, p.offPlate, offRes);
    if (best && base > best.score[0]) return;
    if (k === rs.length) {
      if (p.strictConvention) {
        const full = withConvention(assign, p.convention);
        const c = full ? cost(full, p.offPlate, offRes) : base + 100;
        const score = [c, rs.length - placed.size, 0, (full ?? assign).size];
        if (!best || better(score, best.score)) best = { score, placed: new Map(placed), assign: new Map(full ?? assign) };
        return;
      }
      const score = [base, rs.length - placed.size, violations(assign, p.convention), assign.size];
      if (!best || better(score, best.score)) best = { score, placed: new Map(placed), assign: new Map(assign) };
      return;
    }
    const r = rs[k];
    let feasible = false;
    for (const [ha, hb] of options(r)) {
      const na = assign.get(ha);
      const nb = assign.get(hb);
      if ((na !== undefined && na !== r.a) || (nb !== undefined && nb !== r.b) || r.a === r.b) continue;
      const key = slotKey(ha, hb);
      const pair = [r.a, r.b].sort().join('|');
      const occ = occupied.get(key);
      if (occ && (occ.pair !== pair || occ.count >= 3)) continue;
      const stack = occ?.count ?? 0;
      feasible = true;
      if (na === undefined) assign.set(ha, r.a);
      if (nb === undefined) assign.set(hb, r.b);
      occupied.set(key, { pair, count: stack + 1 });
      placed.set(r.id, { ha, hb, stack });
      rec(k + 1);
      placed.delete(r.id);
      if (occ) occupied.set(key, occ);
      else occupied.delete(key);
      if (na === undefined) assign.delete(ha);
      if (nb === undefined) assign.delete(hb);
    }
    // Résistance laissée hors de la plaque, seulement s'il n'y a plus de place pour elle.
    if (!r.forced && !feasible) {
      for (const n of [r.a, r.b]) offRes.set(n, (offRes.get(n) ?? 0) + 1);
      rec(k + 1);
      for (const n of [r.a, r.b]) offRes.set(n, (offRes.get(n) ?? 0) - 1);
    }
  };
  rec(0);

  const sol = best ?? { score: [cost(assign, p.offPlate, offRes)], placed, assign };
  const holes = new Map<string, string[]>();
  for (const h of HOLES) {
    const n = sol.assign.get(h);
    if (n !== undefined) holes.set(n, [...(holes.get(n) ?? []), h]);
  }
  const hub = new Map<string, string>();
  for (const [n, hs] of holes) {
    const color = p.convention.get(n);
    hub.set(n, hs.find((h) => color && holeColor(h) === color) ?? hs[0]);
  }
  return { placed: sol.placed, holes, hub, cables: sol.score[0] };
}

/* -------------------------------- Règles --------------------------------- */

export type PlateRule = 'independent' | 'two-nodes' | 'shared' | 'series' | 'parallel' | 'colors' | 'stack';

export const PLATE_RULES: Record<PlateRule, { long: string; short: string }> = {
  independent: {
    long: 'Chaque borne de la plaque est un point de connexion indépendant (un nœud du schéma). Les bornes ne sont PAS reliées entre elles à l’intérieur de la plaque.',
    short: 'Rappel : les bornes de la plaque ne sont pas reliées entre elles.',
  },
  'two-nodes': {
    long: 'Une résistance se pose entre deux bornes : ses deux pattes = deux nœuds différents.',
    short: 'Deux pattes, deux bornes, deux nœuds.',
  },
  shared: {
    long: 'Deux composants qui partagent une borne sont déjà reliés : pas besoin de câble.',
    short: 'Borne partagée : pas de câble.',
  },
  series: {
    long: 'En série : les composants se suivent, chacun partage une borne avec le suivant.',
    short: 'En série : une borne commune avec le suivant.',
  },
  parallel: {
    long: 'En parallèle : les composants sont posés entre les deux mêmes bornes, ou entre bornes reliées par des câbles.',
    short: 'En parallèle : mêmes bornes (ou bornes reliées).',
  },
  colors: {
    long: 'Les couleurs des bornes ne changent rien électriquement. Par convention, si c’est possible sans câble en plus, fais arriver le + sur une borne rouge et le − sur une borne noire.',
    short: '+ sur le rouge, − sur le noir (si ça ne coûte pas de câble).',
  },
  stack: {
    long: 'Plusieurs fiches peuvent s’empiler sur une même borne.',
    short: 'Fiches empilées sur la même borne.',
  },
};
