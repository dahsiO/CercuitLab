/**
 * Fixation des pièces sur la plaque expérimentale :
 * - une résistance lâchée sur la plaque s'enclenche toujours sur l'emplacement le plus proche
 *   (deux bornes voisines, dans le sens de la résistance) ;
 * - tout ce qui est sur la plaque la suit quand on la déplace ou qu'on la tourne.
 */

import { terminalPosition, type BenchPart, type Cable, type Rotation } from './bench';
import { PART_SPECS } from './catalog';
import { poseBetween, SLOTS } from './plate';

interface Bench {
  parts: BenchPart[];
  cables: Cable[];
}

/** Emplacement de la plaque visé par une résistance. */
export interface PlateSlot {
  plateId: string;
  /** Bornes de la plaque sous les pattes a et b. */
  ha: string;
  hb: string;
  /** Rang dans la pile (résistances en parallèle sur les deux mêmes bornes). */
  stack: number;
  x: number;
  y: number;
  rotation: Rotation;
}

/** Marge (unités de la paillasse) autour de la plaque où une pièce compte encore comme « dessus ». */
const EDGE = 10;
/** Pénalité de distance d'un emplacement déjà occupé : on n'empile que si l'on vise vraiment la même place. */
const OCCUPIED = 50;
/** Écart toléré entre une patte enclenchée et sa borne (empilement compris) avant de la recaler. */
const MAX_GAP = 60;

const isContactOf = (c: Cable, partId: string) => c.contact === true && (c.from.partId === partId || c.to.partId === partId);

function holePosition(plate: BenchPart, hole: string): { x: number; y: number } {
  const t = PART_SPECS.plaque.terminals.find((q) => q.id === hole);
  return t ? terminalPosition(plate, t) : { x: plate.x, y: plate.y };
}

/** Le centre de la pièce est-il au-dessus de la plaque (éventuellement tournée) ? */
function isOver(part: BenchPart, plate: BenchPart): boolean {
  const { width, height } = PART_SPECS.plaque;
  const turned = plate.rotation % 180 !== 0;
  return Math.abs(part.x - plate.x) <= (turned ? height : width) / 2 + EDGE && Math.abs(part.y - plate.y) <= (turned ? width : height) / 2 + EDGE;
}

/** Pattes de chaque résistance enclenchée sur cette plaque : id → { a: borne, b: borne }. */
function legsOn(cables: readonly Cable[], plateId: string): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const c of cables) {
    if (!c.contact || c.to.partId !== plateId) continue;
    out.set(c.from.partId, { ...out.get(c.from.partId), [c.from.terminal]: c.to.terminal });
  }
  return out;
}

/** Emplacement où la résistance s'enclencherait si on la lâchait maintenant (null : elle n'est pas sur une plaque). */
export function targetSlot(parts: readonly BenchPart[], cables: readonly Cable[], partId: string): PlateSlot | null {
  const part = parts.find((p) => p.id === partId);
  if (!part || part.type !== 'resistor') return null;
  let best: { cost: number; slot: PlateSlot } | null = null;
  for (const plate of parts) {
    if (plate.type !== 'plaque' || !isOver(part, plate)) continue;
    const others = [...legsOn(cables, plate.id)].filter(([id]) => id !== partId).map(([, legs]) => legs);
    for (const [x, y] of SLOTS) {
      const stack = others.filter((l) => (l.a === x && l.b === y) || (l.a === y && l.b === x)).length;
      for (const [ha, hb] of [
        [x, y],
        [y, x],
      ]) {
        const A = holePosition(plate, ha);
        const B = holePosition(plate, hb);
        const pose = poseBetween(A, B, stack);
        // Le sens choisi par le joueur est respecté (la touche R change d'emplacement).
        if (pose.rotation !== part.rotation) continue;
        const cost = Math.hypot((A.x + B.x) / 2 - part.x, (A.y + B.y) / 2 - part.y) + OCCUPIED * stack;
        if (!best || cost < best.cost) best = { cost, slot: { plateId: plate.id, ha, hb, stack, ...pose } };
      }
    }
  }
  return best?.slot ?? null;
}

/** Enclenche la résistance sur la plaque, ou la détache si elle n'est plus dessus. Même objet si rien ne change. */
export function attachResistor(bench: Bench, partId: string, newId: () => string): Bench {
  if (bench.parts.find((p) => p.id === partId)?.type !== 'resistor') return bench;
  const slot = targetSlot(bench.parts, bench.cables, partId);
  const kept = bench.cables.filter((c) => !isContactOf(c, partId));
  if (!slot) return kept.length === bench.cables.length ? bench : { parts: bench.parts, cables: kept };
  const contact = (terminal: string, hole: string): Cable => ({
    id: newId(),
    from: { partId, terminal },
    to: { partId: slot.plateId, terminal: hole },
    color: 'black',
    contact: true,
  });
  return {
    parts: bench.parts.map((p) => (p.id === partId ? { ...p, x: slot.x, y: slot.y, rotation: slot.rotation } : p)),
    cables: [...kept, contact('a', slot.ha), contact('b', slot.hb)],
  };
}

/** Enclenche les résistances posées sur une plaque sans y être reliées. */
export function attachLoose(bench: Bench, newId: () => string): Bench {
  let out = bench;
  for (const p of bench.parts) {
    if (p.type === 'resistor' && !out.cables.some((c) => isContactOf(c, p.id))) out = attachResistor(out, p.id, newId);
  }
  return out;
}

/** Pièces qui suivent la plaque : celles qui y sont enclenchées et celles qui sont posées dessus. */
export function platePassengers(parts: readonly BenchPart[], cables: readonly Cable[], plateId: string): string[] {
  const plate = parts.find((p) => p.id === plateId);
  if (!plate || plate.type !== 'plaque') return [];
  const legs = legsOn(cables, plateId);
  const elsewhere = (id: string) => cables.some((c) => c.contact && c.from.partId === id && c.to.partId !== plateId);
  return parts.filter((p) => p.type !== 'plaque' && (legs.has(p.id) || (isOver(p, plate) && !elsewhere(p.id)))).map((p) => p.id);
}

/** Tourne la plaque d'un quart de tour avec tout ce qu'elle porte. */
export function rotatePlate(parts: readonly BenchPart[], cables: readonly Cable[], plateId: string): BenchPart[] {
  const plate = parts.find((p) => p.id === plateId);
  if (!plate) return [...parts];
  const riders = new Set(platePassengers(parts, cables, plateId));
  return parts.map((p) => {
    if (p.id !== plateId && !riders.has(p.id)) return p;
    return { ...p, x: plate.x - (p.y - plate.y), y: plate.y + (p.x - plate.x), rotation: ((p.rotation + 90) % 360) as Rotation };
  });
}

/**
 * Répare une paillasse enregistrée avant cette règle : les résistances restées en arrière d'une plaque
 * déplacée reviennent sur leurs bornes, celles posées sans être reliées s'enclenchent.
 */
export function repairPlates(bench: Bench, newId: () => string): Bench {
  let parts = bench.parts;
  for (const plate of bench.parts) {
    if (plate.type !== 'plaque') continue;
    const count = new Map<string, number>();
    for (const [id, { a, b }] of legsOn(bench.cables, plate.id)) {
      const part = parts.find((p) => p.id === id);
      if (!part || part.type !== 'resistor' || !a || !b) continue;
      const key = [a, b].sort().join('-');
      const stack = count.get(key) ?? 0;
      count.set(key, stack + 1);
      const A = holePosition(plate, a);
      const B = holePosition(plate, b);
      const [ta, tb] = PART_SPECS.resistor.terminals.map((t) => terminalPosition(part, t));
      if (Math.hypot(ta.x - A.x, ta.y - A.y) <= MAX_GAP && Math.hypot(tb.x - B.x, tb.y - B.y) <= MAX_GAP) continue;
      const pose = poseBetween(A, B, stack);
      parts = parts.map((p) => (p.id === id ? { ...p, ...pose } : p));
    }
  }
  return attachLoose({ parts, cables: bench.cables }, newId);
}
