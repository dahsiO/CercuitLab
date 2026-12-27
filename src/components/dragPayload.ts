import { PART_SPECS } from '../engine/catalog';
import type { DragPayload } from './Armoire';

/** Contenu d'un glisser depuis l'armoire. */
export function isPayload(x: unknown): x is DragPayload {
  return typeof x === 'object' && x !== null && 'type' in x && typeof (x as { type: unknown }).type === 'string' && (x as { type: string }).type in PART_SPECS;
}
