/**
 * Contraintes de paillasse propres à une manipulation, vérifiées EN PLUS de la
 * vérification topologique (qui ne regarde que les nœuds). Exemple : au labo 0,
 * deux résistances en parallèle doivent d'abord partager leurs deux bornes de la
 * plaque (empilées), puis n'en partager aucune et être reliées par des câbles.
 */

import type { BenchPart, Cable } from './bench';
import type { Schema } from './experiment';

export type BenchConstraint =
  /** Les composants (du schéma) partagent leurs DEUX bornes de la plaque : ils sont empilés. */
  | { kind: 'share-both'; components: [string, string] }
  /** Les composants ne partagent AUCUNE borne de la plaque : ils sont reliés par des câbles. */
  | { kind: 'share-none'; components: [string, string] };

export interface ConstraintResult {
  ok: boolean;
  message: string;
}

/** Pièces de la paillasse qui correspondent à un composant du schéma (résistance : par valeur). */
function partsFor(schema: Schema, compId: string, parts: readonly BenchPart[]): BenchPart[] {
  const comp = schema.components.find((c) => c.id === compId);
  if (!comp) return [];
  if (comp.type === 'resistor') return parts.filter((p) => p.type === 'resistor' && p.nominal === comp.value);
  return [];
}

/** Bornes de la plaque où s'enclenchent les pattes d'une pièce. */
function plateHoles(partId: string, cables: readonly Cable[]): string[] {
  return cables.filter((c) => c.contact && c.from.partId === partId).map((c) => c.to.terminal);
}

const name = (schema: Schema, id: string) => schema.components.find((c) => c.id === id)?.id ?? id;

/** Vérifie une contrainte ; `ok` vrai si elle est respectée. */
export function checkConstraint(schema: Schema, constraint: BenchConstraint, parts: readonly BenchPart[], cables: readonly Cable[]): ConstraintResult {
  const [a, b] = constraint.components;
  const pa = partsFor(schema, a, parts)[0];
  const pb = partsFor(schema, b, parts)[0];
  const na = name(schema, a);
  const nb = name(schema, b);
  if (!pa || !pb) return { ok: false, message: `Pose ${na} et ${nb} sur la plaque expérimentale.` };
  const ha = plateHoles(pa.id, cables);
  const hb = plateHoles(pb.id, cables);
  if (ha.length < 2 || hb.length < 2) {
    return { ok: false, message: `Pour cette étape, ${na} et ${nb} doivent être posées sur la plaque expérimentale (leurs pattes enclenchées sur des bornes).` };
  }
  const shared = ha.filter((h) => hb.includes(h)).length;
  if (constraint.kind === 'share-both') {
    return shared === 2
      ? { ok: true, message: `${na} et ${nb} partagent leurs deux bornes : elles sont en parallèle sans aucun câble entre elles.` }
      : {
          ok: false,
          message: `Pour cette étape, ${nb} doit être posée sur les DEUX MÊMES bornes que ${na} (elle s’empile dessus). Ici elles partagent ${shared === 0 ? 'aucune borne' : 'une seule borne'}. Le montage est peut-être juste électriquement, mais ce n’est pas la variante demandée.`,
        };
  }
  return shared === 0
    ? { ok: true, message: `${na} et ${nb} ne partagent aucune borne : ce sont les câbles qui les mettent en parallèle.` }
    : {
        ok: false,
        message: `Pour cette étape, ${na} et ${nb} ne doivent partager AUCUNE borne : pose ${nb} sur deux autres bornes et relie-les à celles de ${na} par des câbles. Ici elles partagent ${shared === 2 ? 'leurs deux bornes' : 'une borne'}.`,
      };
}

/** Toutes les contraintes d'une manipulation : la première non respectée, sinon null. */
export function firstViolation(schema: Schema, constraints: readonly BenchConstraint[] | undefined, parts: readonly BenchPart[], cables: readonly Cable[]): ConstraintResult | null {
  for (const c of constraints ?? []) {
    const r = checkConstraint(schema, c, parts, cables);
    if (!r.ok) return r;
  }
  return null;
}
