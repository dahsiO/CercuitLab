/**
 * Nœuds électriques : sur la paillasse (bornes reliées par des câbles, des
 * borniers ou une patte enclenchée sur la plaque) et sur le dessin du schéma
 * (fils et bornes des symboles), pour les mettre en couleur ensemble.
 */

import type { BenchPart, Cable } from './bench';
import { PART_SPECS } from './catalog';
import type { Point, Schema } from './experiment';
import { UnionFind } from './graph';

/** Couleurs des nœuds (lisibles sur la paillasse sombre et sur le schéma blanc). */
export const NODE_PALETTE = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#9a6324', '#469990', '#808000'];

/** Nom canonique d'un nœud du schéma (alias résolus, comme l'aide au montage). */
export function canonicalNode(schema: Schema): (n: string) => string {
  const uf = new UnionFind();
  for (const c of schema.components) for (const n of c.nodes) if (n) uf.add(n);
  for (const [a, b] of Object.entries(schema.aliases ?? {})) uf.union(a, b);
  return (n) => uf.find(n);
}

/** Nœuds canoniques du schéma, dans l'ordre d'apparition (pour attribuer les couleurs). */
export function schemaNodeOrder(schema: Schema): string[] {
  const canon = canonicalNode(schema);
  const out: string[] = [];
  for (const c of schema.components) for (const n of c.nodes) if (n && !out.includes(canon(n))) out.push(canon(n));
  return out;
}

export function nodeColor(schema: Schema): (canonical: string) => string {
  const order = schemaNodeOrder(schema);
  return (n) => NODE_PALETTE[Math.max(0, order.indexOf(n)) % NODE_PALETTE.length];
}

/** Classes de bornes reliées sur la paillasse : borne `part.terminal` → représentant. */
export function benchClasses(parts: readonly BenchPart[], cables: readonly Cable[]): UnionFind {
  const uf = new UnionFind();
  for (const p of parts) for (const t of PART_SPECS[p.type].terminals) uf.add(`${p.id}.${t.id}`);
  for (const c of cables) uf.union(`${c.from.partId}.${c.from.terminal}`, `${c.to.partId}.${c.to.terminal}`);
  for (const p of parts) if (p.type === 'bornier') for (const t of ['t2', 't3', 't4']) uf.union(`${p.id}.t1`, `${p.id}.${t}`);
  return uf;
}

/* ---------------------------- Dessin du schéma ---------------------------- */

export interface DrawingNode {
  /** Fils (polylignes) du nœud. */
  wires: number[][];
  /** Bornes des symboles sur ce nœud. */
  points: Point[];
  /** Étiquettes (A, B…) de ce nœud. */
  labels: Point[];
}

function onSegment(p: Point, a: Point, b: Point): boolean {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]) < 1.5;
  if (Math.abs(cross) / len > 1.5) return false;
  const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len);
  return t >= -0.01 && t <= 1.01;
}

const onWire = (p: Point, w: number[]) => {
  for (let i = 0; i + 3 < w.length; i += 2) if (onSegment(p, [w[i], w[i + 1]], [w[i + 2], w[i + 3]])) return true;
  return false;
};

/** Géométrie de chaque nœud (canonique) sur le dessin du schéma. */
export function drawingNodes(schema: Schema): Map<string, DrawingNode> {
  const d = schema.drawing;
  const out = new Map<string, DrawingNode>();
  if (!d) return out;
  const canon = canonicalNode(schema);
  const byId = new Map(schema.components.map((c) => [c.id, c]));
  // Bornes des symboles : from = borne 1, to = dernière borne (hors curseur), wiper = curseur.
  const pins: { p: Point; node: string }[] = [];
  for (const s of d.symbols) {
    const c = byId.get(s.ref);
    if (!c) continue;
    const pot = c.type === 'potentiometer';
    const add = (p: Point | undefined, n: string | null | undefined) => p && n && pins.push({ p, node: canon(n) });
    add(s.from, c.nodes[0]);
    add(s.to, pot ? c.nodes[2] : c.nodes[1]);
    if (pot) add(s.wiper, c.nodes[1]);
  }
  // Fils reliés entre eux (une extrémité posée sur l'autre fil).
  const uf = new UnionFind();
  d.wires.forEach((_, i) => uf.add(String(i)));
  d.wires.forEach((w, i) =>
    d.wires.forEach((v, j) => {
      if (i >= j) return;
      const ends = (x: number[]): Point[] => [
        [x[0], x[1]],
        [x[x.length - 2], x[x.length - 1]],
      ];
      if (ends(w).some((p) => onWire(p, v)) || ends(v).some((p) => onWire(p, w))) uf.union(String(i), String(j));
    }),
  );
  const groupNode = new Map<string, string>();
  d.wires.forEach((w, i) => {
    const pin = pins.find((x) => onWire(x.p, w));
    if (pin && !groupNode.has(uf.find(String(i)))) groupNode.set(uf.find(String(i)), pin.node);
  });
  const get = (n: string) => {
    let x = out.get(n);
    if (!x) out.set(n, (x = { wires: [], points: [], labels: [] }));
    return x;
  };
  d.wires.forEach((w, i) => {
    const n = groupNode.get(uf.find(String(i)));
    if (n) get(n).wires.push(w);
  });
  for (const pin of pins) get(pin.node).points.push(pin.p);
  const names = new Set(schema.components.flatMap((c) => c.nodes.filter((n): n is string => n !== null)));
  for (const l of d.labels ?? []) if (names.has(l.text)) get(canon(l.text)).labels.push(l.at);
  return out;
}
