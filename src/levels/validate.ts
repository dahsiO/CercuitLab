/**
 * Validation à l'exécution des fichiers JSON de labo : on transforme un
 * `unknown` en `Lab` typé en vérifiant la structure, et on signale clairement
 * les erreurs de saisie quand on ajoute un labo.
 */

import { PART_SPECS } from '../engine/catalog';
import type { Lab, Question, SchemaComponentType } from '../engine/experiment';

const COMPONENT_TYPES: readonly SchemaComponentType[] = [
  'dc-source',
  'battery',
  'resistor',
  'potentiometer',
  'bulb',
  'switch',
  'ammeter',
  'voltmeter',
];
const QUESTION_TYPES: readonly Question['type'][] = ['measure', 'series', 'qcm', 'numeric'];

const HOLE_RE = /^p[1-8]$/;

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function fail(where: string, msg: string): never {
  throw new Error(`[labo invalide] ${where} : ${msg}`);
}

export function asLab(raw: unknown, file: string): Lab {
  if (!isObject(raw)) fail(file, 'la racine doit être un objet');
  for (const k of ['id', 'title', 'summary'] as const) if (typeof raw[k] !== 'string') fail(file, `champ « ${k} » manquant`);
  if (typeof raw.number !== 'number') fail(file, 'champ « number » manquant');
  if (raw.status !== 'playable' && raw.status !== 'coming-soon') fail(file, 'status doit valoir "playable" ou "coming-soon"');
  if (!Array.isArray(raw.objectives)) fail(file, 'objectives doit être une liste');
  if (!Array.isArray(raw.equipment)) fail(file, 'equipment doit être une liste');
  for (const e of raw.equipment) if (typeof e !== 'string' || !(e in PART_SPECS)) fail(file, `matériel inconnu « ${String(e)} »`);
  if (!Array.isArray(raw.manipulations)) fail(file, 'manipulations doit être une liste');

  const manipIds = new Set<string>();
  raw.manipulations.forEach((m: unknown, i: number) => {
    const where = `${file} › manipulation ${i + 1}`;
    if (!isObject(m)) fail(where, 'doit être un objet');
    if (typeof m.id !== 'string' || manipIds.has(m.id)) fail(where, 'id manquant ou dupliqué');
    manipIds.add(m.id);
    if (!isObject(m.schema) || !Array.isArray(m.schema.components)) fail(where, 'schema.components manquant');
    const compIds = new Set<string>();
    for (const c of m.schema.components) {
      if (!isObject(c) || typeof c.id !== 'string') fail(where, 'composant sans id');
      if (!COMPONENT_TYPES.includes(c.type as SchemaComponentType)) fail(where, `type de composant inconnu « ${String(c.type)} »`);
      if (!Array.isArray(c.nodes)) fail(where, `nœuds manquants pour ${c.id}`);
      compIds.add(c.id);
    }
    const drawing = m.schema.drawing;
    if (drawing !== undefined) {
      if (!isObject(drawing) || !Array.isArray(drawing.symbols)) fail(where, 'drawing.symbols manquant');
      for (const s of drawing.symbols) {
        if (!isObject(s) || typeof s.ref !== 'string' || !compIds.has(s.ref)) fail(where, `symbole sans composant correspondant (${isObject(s) ? String(s.ref) : '?'})`);
      }
    }
    if (m.plateLayout !== undefined) {
      if (!isObject(m.plateLayout)) fail(where, 'plateLayout doit être un objet');
      for (const [r, holes] of Object.entries(m.plateLayout)) {
        if (!compIds.has(r)) fail(where, `plateLayout : composant inconnu « ${r} »`);
        if (!Array.isArray(holes) || holes.length !== 2 || !holes.every((h) => typeof h === 'string' && HOLE_RE.test(h))) fail(where, `plateLayout : bornes invalides pour ${r}`);
      }
    }
    if (m.constraints !== undefined) {
      if (!Array.isArray(m.constraints)) fail(where, 'constraints doit être une liste');
      for (const c of m.constraints) {
        if (!isObject(c) || (c.kind !== 'share-both' && c.kind !== 'share-none')) fail(where, 'contrainte inconnue');
        if (!Array.isArray(c.components) || c.components.length !== 2 || !c.components.every((x) => typeof x === 'string' && compIds.has(x))) fail(where, 'contrainte : composants invalides');
      }
    }
    if (!Array.isArray(m.questions)) fail(where, 'questions manquantes');
    const qIds = new Set<string>();
    for (const q of m.questions) {
      if (!isObject(q) || typeof q.id !== 'string' || qIds.has(q.id)) fail(where, 'question sans id ou id dupliqué');
      qIds.add(q.id);
      if (!QUESTION_TYPES.includes(q.type as Question['type'])) fail(where, `type de question inconnu « ${String(q.type)} »`);
      if (q.type === 'qcm' && (!Array.isArray(q.choices) || typeof q.answer !== 'number' || q.answer >= q.choices.length)) {
        fail(where, `QCM ${q.id} mal formé`);
      }
      if (q.type === 'qcm' && q.figure !== undefined) {
        const f = q.figure as { resistors?: unknown; cables?: unknown };
        const pairs = [...(Array.isArray(f.resistors) ? f.resistors : []), ...(Array.isArray(f.cables) ? f.cables : [])] as { holes?: unknown }[];
        if (!Array.isArray(f.resistors) || pairs.some((x) => !Array.isArray(x.holes) || !x.holes.every((h) => typeof h === 'string' && HOLE_RE.test(h)))) {
          fail(where, `figure du QCM ${q.id} mal formée (bornes p1 à p8)`);
        }
      }
      const refs: unknown[] = [];
      if (q.type === 'measure' && isObject(q.quantity)) refs.push(q.quantity.component);
      if (q.type === 'series' && isObject(q.x) && isObject(q.y) && isObject(q.x.quantity) && isObject(q.y.quantity)) {
        refs.push(q.x.quantity.component, q.y.quantity.component);
      }
      for (const r of refs) if (r !== undefined && (typeof r !== 'string' || !compIds.has(r))) fail(where, `la question ${q.id} référence un composant inconnu « ${String(r)} »`);
    }
  });
  return raw as unknown as Lab;
}
