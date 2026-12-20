/**
 * Description en français d'une modification de la paillasse (toast « Annulé : … »)
 * et géométrie de la vue (cadre englobant le montage, pour « Recentrer »).
 */

import type { BenchPart, Cable, TerminalRef } from './bench';
import { PART_SPECS, type PartType } from './catalog';
import { holeName, isHole } from './plate';

/** Nom court d'une pièce, avec article : « le Fluke », « la lampe ». */
const SHORT: Record<PartType, string> = {
  topward: 'la Topward',
  'grey-supply': 'l’alimentation grise',
  battery: 'la pile',
  resistor: 'la résistance',
  pot55: 'le potentiomètre 55 Ω',
  pot2k2: 'le potentiomètre 2,2 kΩ',
  rheostat: 'le rhéostat',
  bulb: 'la lampe',
  switch: 'l’interrupteur K',
  bornier: 'le bornier',
  plaque: 'la plaque',
  fluke: 'le Fluke',
  wavetek: 'le Wavetek',
  avometer: 'l’Avometer',
  'analog-voltmeter': 'le voltmètre analogique',
  pekly: 'le Pekly',
};

/** « le Fluke » → « Fluke » (sans article, pour « câble COM → lampe »). */
export function bareName(type: PartType): string {
  return SHORT[type].replace(/^(le |la |l’|les )/, '');
}

export function partShortName(type: PartType): string {
  return SHORT[type];
}

/** Nom d'une borne : « COM du Fluke », « + de la Topward », « lampe », « borne rouge du haut (plaque) ». */
export function terminalName(parts: readonly BenchPart[], ref: TerminalRef): string {
  const p = parts.find((q) => q.id === ref.partId);
  if (!p) return '?';
  const name = bareName(p.type);
  if (p.type === 'plaque' && isHole(ref.terminal)) return `${holeName(ref.terminal)} (plaque)`;
  const t = PART_SPECS[p.type].terminals.find((q) => q.id === ref.terminal);
  const label = t?.label ?? '';
  // Dipôles à deux bornes sans étiquette (lampe, résistance, K) : le nom suffit.
  return label ? `${label} ${de(SHORT[p.type])}` : name;
}

function cableText(parts: readonly BenchPart[], c: Cable): string {
  return `${terminalName(parts, c.from)} → ${terminalName(parts, c.to)}`;
}

interface Snap {
  parts: readonly BenchPart[];
  cables: readonly Cable[];
}

/**
 * Ce qui a changé de `before` à `after`, vu par le joueur : « câble COM Fluke → lampe »,
 * « pose du Fluke », « rangement de la lampe », « déplacement de la résistance »…
 */
export function describeChange(before: Snap, after: Snap): string {
  const bParts = new Map(before.parts.map((p) => [p.id, p]));
  const aParts = new Map(after.parts.map((p) => [p.id, p]));
  const added = after.parts.filter((p) => !bParts.has(p.id));
  const removed = before.parts.filter((p) => !aParts.has(p.id));
  // Les contacts d'une résistance enclenchée sur la plaque ne sont pas des câbles du joueur.
  const real = (cs: readonly Cable[]) => cs.filter((c) => !c.contact);
  const bCables = new Set(real(before.cables).map((c) => c.id));
  const aCables = new Set(real(after.cables).map((c) => c.id));
  const newCables = real(after.cables).filter((c) => !bCables.has(c.id));
  const goneCables = real(before.cables).filter((c) => !aCables.has(c.id));

  if (removed.length > 1 && after.parts.length === 0) return 'tout ranger';
  if (added.length + removed.length + newCables.length + goneCables.length > 2) {
    const n = added.length + removed.length + newCables.length + goneCables.length;
    return `${n} modifications (aide au montage)`;
  }
  if (added.length === 1) return `pose ${de(SHORT[added[0].type])}`;
  if (removed.length === 1) return `rangement ${de(SHORT[removed[0].type])}`;
  if (newCables.length === 1 && goneCables.length === 0) return `câble ${cableText(after.parts, newCables[0])}`;
  if (goneCables.length === 1 && newCables.length === 0) return `retrait du câble ${cableText(before.parts, goneCables[0])}`;
  if (newCables.length + goneCables.length > 0) return 'modification des câbles';
  // La plaque d'abord : les pièces qu'elle porte bougent avec elle.
  for (const a of [...after.parts].sort((p, q) => Number(q.type === 'plaque') - Number(p.type === 'plaque'))) {
    const b = bParts.get(a.id);
    if (!b || a === b) continue;
    if (a.rotation !== b.rotation) return `rotation ${de(SHORT[a.type])}`;
    if (a.x !== b.x || a.y !== b.y) return `déplacement ${de(SHORT[a.type])}`;
    if ('position' in a && 'position' in b && a.position !== b.position) return `réglage du curseur ${de(SHORT[a.type])}`;
    return `réglage ${de(SHORT[a.type])}`;
  }
  return 'dernière action';
}

/** « le Fluke » → « du Fluke », « la lampe » → « de la lampe », « l’Avometer » → « de l’Avometer ». */
function de(withArticle: string): string {
  if (withArticle.startsWith('le ')) return `du ${withArticle.slice(3)}`;
  return `de ${withArticle}`;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Cadre englobant toutes les pièces (rotation comprise), étiquettes des bornes incluses. */
export function benchBounds(parts: readonly BenchPart[]): Box | null {
  if (parts.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of parts) {
    const spec = PART_SPECS[p.type];
    const turned = p.rotation === 90 || p.rotation === 270;
    // + 26 : étiquettes (COM, VΩ…) dessinées sous les bornes.
    const hw = (turned ? spec.height : spec.width) / 2 + 26;
    const hh = (turned ? spec.width : spec.height) / 2 + 26;
    x0 = Math.min(x0, p.x - hw);
    x1 = Math.max(x1, p.x + hw);
    y0 = Math.min(y0, p.y - hh);
    y1 = Math.max(y1, p.y + hh);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2;
export const clampZoom = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

/**
 * Vue (zoom, coin haut-gauche) qui montre tout le montage dans un conteneur de
 * `size` pixels, en laissant `top` pixels libres pour la barre d'outils.
 */
export function fitView(bounds: Box | null, size: { w: number; h: number }, top = 48, maxZoom = 1.15): { zoom: number; x: number; y: number } {
  if (!bounds) return { zoom: 0.9, x: 0, y: 0 };
  const pad = 24;
  const availW = Math.max(100, size.w - 2 * pad);
  const availH = Math.max(100, size.h - top - pad);
  const zoom = clampZoom(Math.min(maxZoom, availW / bounds.w, availH / bounds.h));
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  // Centre du montage au centre de la zone utile (sous la barre d'outils).
  const x = cx - size.w / 2 / zoom;
  const y = cy - (top + (size.h - top) / 2) / zoom;
  return { zoom, x, y };
}

/** Le montage est-il entièrement visible dans la vue ? */
export function boundsVisible(bounds: Box | null, view: Box): boolean {
  if (!bounds) return true;
  return bounds.x >= view.x && bounds.y >= view.y && bounds.x + bounds.w <= view.x + view.w && bounds.y + bounds.h <= view.y + view.h;
}

/** Zoom autour d'un point fixe (curseur ou centre) : nouveau coin haut-gauche. */
export function zoomAround(origin: { x: number; y: number }, oldZoom: number, newZoom: number, at: { x: number; y: number }): { x: number; y: number } {
  const k = oldZoom / newZoom;
  return { x: at.x - (at.x - origin.x) * k, y: at.y - (at.y - origin.y) * k };
}
