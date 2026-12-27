/**
 * Passage de la paillasse 2D à la scène 3D (calculs purs, sans Three.js).
 * 100 unités de la paillasse = 1 unité 3D (≈ 10 cm) ; x reste x, y (vers le bas) devient z (vers le joueur), y 3D = hauteur.
 */

import type { BenchPart, Cable, TerminalRef } from '../../engine/bench';
import { PART_SPECS, type PartType } from '../../engine/catalog';
import { platePassengers } from '../../engine/plateAttach';

export const UNIT = 100;
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
/** Borne dans la scène, avec la direction dans laquelle la fiche en sort. */
export interface Terminal3D extends Vec3 {
  dir: Vec3;
}

/** Boîtier vu de côté : hauteur au fond, face inclinée de `slopeFrom` à `lipFrom` (z local), hauteur à l'avant. */
export interface Body {
  /** Largeur et profondeur réelles du boîtier (l'appareil 2D peut être plus large). */
  w: number;
  d: number;
  back: number;
  slopeFrom: number;
  lipFrom: number;
  lip: number;
  /** Hauteur des bornes à vis au-dessus du boîtier. */
  post: number;
  /** Centre du boîtier en z (0 : centré sur la pièce 2D). */
  zc?: number;
  /** Hauteur que les câbles doivent franchir au milieu de la pièce, si elle dépasse le socle. */
  over?: number;
}
export const POST = 0.24;
const flat = (w: number, d: number, h: number, post = POST): Body => ({ w, d, back: h, slopeFrom: -9, lipFrom: -9, lip: h, post });
/** Dimensions relevées sur les photos du syllabus et du labo. */
export const BODY: Record<PartType, Body> = {
  topward: { ...flat(1.25, 1.9, 1.4), zc: -0.35 },
  'grey-supply': flat(1.7, 1.15, 0.86),
  battery: flat(1.3, 0.44, 0.12),
  resistor: flat(1, 0.24, 0.03, 0),
  pot55: { ...flat(2.2, 0.74, 0.05), over: 1 },
  rheostat: { ...flat(2.2, 0.74, 0.05), over: 1 },
  pot2k2: flat(0.86, 1.22, 0.42),
  bulb: flat(0.92, 0.92, 0.1),
  switch: flat(1.1, 0.42, 0.14),
  bornier: flat(1.2, 0.3, 0.16),
  plaque: flat(3.6, 1.6, 0.26),
  fluke: flat(0.95, 1.95, 0.4, 0),
  wavetek: flat(0.98, 2, 0.42, 0),
  avometer: flat(1.55, 1.78, 0.6),
  'analog-voltmeter': { w: 1.5, d: 1.55, back: 1.2, slopeFrom: -0.42, lipFrom: 0.22, lip: 0.28, post: POST },
  pekly: { w: 2, d: 1.6, back: 1.35, slopeFrom: -0.26, lipFrom: 0.74, lip: 0.32, post: POST },
};

/** Bornes placées comme sur l'appareil réel quand la vue 2D les simplifie.
 * `front` : borne en façade, fiche horizontale ; `side` : borne sur le flanc gauche (−1) ou droit (1). */
interface Place extends Vec3 {
  front?: boolean;
  side?: 1 | -1;
}
const top = (type: PartType, x: number, z: number): Place => ({ x, y: BODY[type].lip + BODY[type].post, z });
const front = (type: PartType, x: number, y: number): Place => ({ x, y, z: (BODY[type].zc ?? 0) + BODY[type].d / 2 + POST, front: true });
export const WAVETEK_JACK_Z = 0.42;
export const POT_KNOB_Z = -0.18;
export const POT_POST_Z = 0.17;
/** Curseur : abscisse des flasques ; bornes du tube en bas de chaque flasque, borne du rail en haut à droite. */
export const RHEO_END = 0.82;
const side = (s: 1 | -1, y: number): Place => ({ x: s * (RHEO_END + 0.02 + POST), y, z: 0, side: s });
const SLIDER_PLACES = { a: side(-1, 0.17), b: side(1, 0.17), w: side(1, 0.8) };
export const PLACES: Partial<Record<PartType, Record<string, Place>>> = {
  topward: { '−': front('topward', -0.17, 0.2), terre: front('topward', 0, 0.3), '+': front('topward', 0.17, 0.2) },
  'grey-supply': { '+': front('grey-supply', 0.33, 0.26), '−': front('grey-supply', 0.68, 0.26) },
  fluke: { A: top('fluke', -0.225, 0.685), COM: top('fluke', 0, 0.685), VΩ: top('fluke', 0.225, 0.685) },
  wavetek: { VΩ: top('wavetek', -0.3, WAVETEK_JACK_Z), COM: top('wavetek', -0.1, WAVETEK_JACK_Z), A: top('wavetek', 0.3, WAVETEK_JACK_Z) },
  bulb: { a: top('bulb', -0.35, 0), b: top('bulb', 0.35, 0) },
  pot2k2: { a: top('pot2k2', -0.24, POT_POST_Z), w: top('pot2k2', 0, POT_POST_Z), b: top('pot2k2', 0.24, POT_POST_Z) },
  pot55: SLIDER_PLACES,
  rheostat: SLIDER_PLACES,
  avometer: { '+': top('avometer', -0.62, 0.74), COM: top('avometer', 0.62, 0.74) },
  'analog-voltmeter': {
    COM: top('analog-voltmeter', -0.48, 0.44),
    '3': top('analog-voltmeter', -0.16, 0.44),
    '15': top('analog-voltmeter', 0.16, 0.44),
    '30': top('analog-voltmeter', 0.48, 0.44),
  },
  pekly: Object.fromEntries(['COM', '10m', '30m', '100m', '300m', '1'].map((id, i) => [id, { x: -0.72 + 0.288 * i, y: BODY.pekly.back + POST, z: -0.54 }])),
};

/** Borne dans le repère de la pièce (null : borne inconnue). */
export function localTerminal(type: PartType, id: string): Place | null {
  const t = PART_SPECS[type].terminals.find((q) => q.id === id);
  if (!t) return null;
  return PLACES[type]?.[id] ?? top(type, t.x / UNIT, t.y / UNIT);
}

/** Une pièce sur la plaque repose sur le haut des bornes. */
export const PLATE_TOP = BODY.plaque.lip + POST;

/** Hauteur à laquelle chaque pièce est posée : sur la table, ou sur une plaque expérimentale. */
export function baseHeights(parts: readonly BenchPart[], cables: readonly Cable[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of parts) if (p.type === 'plaque') for (const id of platePassengers(parts, cables, p.id)) out.set(id, PLATE_TOP);
  return out;
}

/** Sommet d'une borne dans la scène (null : pièce ou borne inconnue). */
export function terminal3D(parts: readonly BenchPart[], bases: ReadonlyMap<string, number>, ref: TerminalRef): Terminal3D | null {
  const part = parts.find((p) => p.id === ref.partId);
  const t = part && localTerminal(part.type, ref.terminal);
  if (!part || !t) return null;
  const a = (part.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    x: part.x / UNIT + t.x * cos - t.z * sin,
    y: (bases.get(part.id) ?? 0) + t.y,
    z: part.y / UNIT + t.x * sin + t.z * cos,
    dir: t.side ? { x: t.side * cos, y: 0, z: t.side * sin } : t.front ? { x: -sin, y: 0, z: cos } : { x: 0, y: 1, z: 0 },
  };
}

/** Hauteur du matériel sous un point (0 : la table), pour que les câbles passent par-dessus. */
export function surfaceHeight(parts: readonly BenchPart[], bases: ReadonlyMap<string, number>, x: number, z: number): number {
  let h = 0;
  for (const p of parts) {
    const rad = (-p.rotation * Math.PI) / 180;
    const dx = x - p.x / UNIT;
    const dz = z - p.y / UNIT;
    const lx = dx * Math.cos(rad) - dz * Math.sin(rad);
    const lz = dx * Math.sin(rad) + dz * Math.cos(rad);
    const b = BODY[p.type];
    if (Math.abs(lx) > b.w / 2 + 0.05 || Math.abs(lz - (b.zc ?? 0)) > b.d / 2 + 0.05) continue;
    const k = Math.max(0, Math.min(1, (lz - b.slopeFrom) / (b.lipFrom - b.slopeFrom || 1)));
    const own = p.type === 'plaque' ? PLATE_TOP : b.back === b.lip ? b.lip : b.back + (b.lip - b.back) * k;
    const tall = b.over !== undefined && Math.abs(lx) < b.w / 2 - 0.25 ? b.over : 0;
    h = Math.max(h, (bases.get(p.id) ?? 0) + Math.max(own, tall));
  }
  return h;
}

/** Longueur d'une fiche banane, et décalage des fiches empilées sur une même borne. */
export const PLUG = 0.4;
export const PLUG_STACK = 0.2;

export const along = (p: Vec3, dir: Vec3, k: number): Vec3 => ({ x: p.x + dir.x * k, y: p.y + dir.y * k, z: p.z + dir.z * k });
const UP: Vec3 = { x: 0, y: 1, z: 0 };

/**
 * Points de passage d'un câble souple entre deux fiches : il sort dans l'axe de chaque fiche, retombe vers
 * la table (du côté du joueur, comme en 2D) et passe par-dessus le matériel.
 */
export function cablePoints(a: Vec3, b: Vec3, height: (x: number, z: number) => number, da: Vec3 = UP, db: Vec3 = UP, n = 16): Vec3[] {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const sag = Math.min(0.9, 0.2 + dist * 0.18);
  const s = along(a, da, 0.12);
  const e = along(b, db, 0.12);
  // Raideur du câble : il prolonge l'axe de la fiche avant de se courber.
  const stiff = Math.min(2.4, 0.9 + dist * 0.45);
  const out: Vec3[] = [a, s];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const arch = 4 * t * (1 - t);
    const ka = stiff * t * (1 - t) ** 2;
    const kb = stiff * t * t * (1 - t);
    const x = s.x + (e.x - s.x) * t + da.x * ka + db.x * kb;
    const z = s.z + (e.z - s.z) * t + sag * arch + da.z * ka + db.z * kb;
    // Entre les deux fiches, le câble descend jusqu'à reposer sur ce qu'il y a dessous.
    const free = s.y + (e.y - s.y) * t + da.y * ka + db.y * kb;
    const rest = height(x, z) + 0.04;
    const drop = Math.min(1, arch * 1.2) ** 1.7 * Math.min(1, dist / 1.2);
    out.push({ x, y: Math.max(rest, free + (rest - free) * drop), z });
  }
  out.push(e, b);
  return out;
}
