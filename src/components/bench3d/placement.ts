/** Où poser une pièce sortie de l'armoire : la place libre la plus proche du point voulu. */

import type { BenchPart } from '../../engine/bench';
import { PART_SPECS, type PartType } from '../../engine/catalog';
import { BODY, POST, UNIT } from './geometry';

export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const GAP = 26;

/** Pièces sans rien à régler ni à lire : s'en approcher n'apporterait rien. */
const PLAIN: readonly PartType[] = ['resistor', 'bulb', 'battery', 'bornier'];

/** Vrai si une vue rapprochée est utile (boutons, curseur, écran, aiguille ou trous de la plaque). */
export const worthZoom = (type: PartType): boolean => !PLAIN.includes(type);

/** Vrai si un simple clic suffit à s'approcher : la plaque se touche sans arrêt en montant, elle attend « Zoom ». */
export const zoomsOnClick = (type: PartType): boolean => worthZoom(type) && type !== 'plaque';

/** Place habituelle de chaque appareil : sources à gauche, plaque au milieu, mesures à droite. */
export const HOME: Record<PartType, { x: number; y: number }> = {
  topward: { x: 20, y: 260 },
  'grey-supply': { x: 60, y: 240 },
  battery: { x: 0, y: 480 },
  switch: { x: 200, y: 620 },
  bornier: { x: 380, y: 640 },
  plaque: { x: 520, y: 400 },
  resistor: { x: 520, y: 580 },
  bulb: { x: 640, y: 620 },
  pot55: { x: 480, y: 180 },
  rheostat: { x: 480, y: 180 },
  pot2k2: { x: 700, y: 180 },
  fluke: { x: 860, y: 540 },
  wavetek: { x: 980, y: 540 },
  avometer: { x: 1120, y: 540 },
  'analog-voltmeter': { x: 940, y: 260 },
  pekly: { x: 1160, y: 260 },
};

/** Place occupée sur la table (unités de la paillasse) : l'encombrement 2D et le boîtier 3D réunis. */
export function footprint(p: { type: PartType; x: number; y: number; rotation: number }): Rect {
  const s = PART_SPECS[p.type];
  const b = BODY[p.type];
  const zc = b.zc ?? 0;
  const hw = Math.max(s.width / 2, (b.w / 2) * UNIT);
  const back = Math.min(-s.height / 2, (zc - b.d / 2) * UNIT);
  const front = Math.max(s.height / 2, (zc + b.d / 2 + (p.type === 'topward' || p.type === 'grey-supply' ? POST : 0)) * UNIT);
  const a = (p.rotation * Math.PI) / 180;
  const pts = [[-hw, back], [hw, back], [hw, front], [-hw, front]].map(([x, y]) => [p.x + x * Math.cos(a) - y * Math.sin(a), p.y + x * Math.sin(a) + y * Math.cos(a)]);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 + GAP && b.x0 < a.x1 + GAP && a.y0 < b.y1 + GAP && b.y0 < a.y1 + GAP;

/** Ramène une pièce entièrement sur la table. */
export function clampToTable(p: { type: PartType; x: number; y: number; rotation: number }, table: Rect): { x: number; y: number } {
  const f = footprint(p);
  const dx = Math.max(table.x0 - f.x0, Math.min(table.x1 - f.x1, 0));
  const dy = Math.max(table.y0 - f.y0, Math.min(table.y1 - f.y1, 0));
  return { x: p.x + dx, y: p.y + dy };
}

export function freeSpot(parts: readonly BenchPart[], type: PartType, near: { x: number; y: number }, table: Rect): { x: number; y: number } {
  const taken = parts.map(footprint);
  let best: { x: number; y: number; cost: number } | null = null;
  for (let x = Math.ceil(table.x0 / 20) * 20; x <= table.x1; x += 20) {
    for (let y = Math.ceil(table.y0 / 20) * 20; y <= table.y1; y += 20) {
      const cost = Math.hypot(x - near.x, y - near.y);
      if (best && cost >= best.cost) continue;
      const f = footprint({ type, x, y, rotation: 0 });
      if (f.x0 < table.x0 || f.x1 > table.x1 || f.y0 < table.y0 || f.y1 > table.y1 || taken.some((t) => overlap(f, t))) continue;
      best = { x, y, cost };
    }
  }
  // Table pleine : on pose quand même, le joueur fera de la place.
  return best ? { x: best.x, y: best.y } : clampToTable({ type, ...near, rotation: 0 }, table);
}
