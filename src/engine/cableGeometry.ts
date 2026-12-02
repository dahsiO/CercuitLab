/**
 * Géométrie des câbles telle qu'elle est DESSINÉE sur la paillasse : une courbe de Bézier
 * cubique qui pend sous ses deux fiches. Les croisements sont calculés sur cette courbe,
 * échantillonnée (une vingtaine de points), et non sur le segment droit entre les bornes.
 */

export interface Pt {
  x: number;
  y: number;
}

/** Points de contrôle de la courbe d'un câble entre deux bornes. */
export function cableControls(a: Pt, b: Pt): [Pt, Pt, Pt, Pt] {
  const sag = Math.min(120, 30 + Math.hypot(b.x - a.x, b.y - a.y) * 0.25);
  return [a, { x: a.x, y: a.y + sag }, { x: b.x, y: b.y + sag }, b];
}

/** Attribut `d` du chemin SVG d'un câble. */
export function cablePath(a: Pt, b: Pt): string {
  const [, c1, c2] = cableControls(a, b);
  return `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`;
}

export const CABLE_SAMPLES = 20;

/** La courbe échantillonnée en `n` segments (n + 1 points, extrémités comprises). */
export function sampleCable(a: Pt, b: Pt, n = CABLE_SAMPLES): Pt[] {
  const [p0, p1, p2, p3] = cableControls(a, b);
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const w0 = u * u * u;
    const w1 = 3 * u * u * t;
    const w2 = 3 * u * t * t;
    const w3 = t * t * t;
    out.push({ x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x, y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y });
  }
  return out;
}

/** Point d'intersection propre de deux segments [p, q] et [r, s] (null s'ils ne se coupent pas). */
function segmentHit(p: Pt, q: Pt, r: Pt, s: Pt): Pt | null {
  const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x);
  if (Math.abs(d) < 1e-12) return null;
  const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d;
  const u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
  if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return null;
  return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
}

const near = (u: Pt, v: Pt, r: number) => Math.hypot(u.x - v.x, u.y - v.y) < r;

/**
 * Nombre de croisements entre deux câbles (courbes dessinées). Deux câbles qui partent de
 * la même borne ne se « croisent » pas à cet endroit : les intersections proches d'une
 * extrémité commune sont ignorées.
 */
export function cableCrossings(a1: Pt, b1: Pt, a2: Pt, b2: Pt): number {
  const shared = [a1, b1].filter((e) => near(e, a2, 1) || near(e, b2, 1));
  const c1 = sampleCable(a1, b1);
  const c2 = sampleCable(a2, b2);
  let n = 0;
  for (let i = 0; i < c1.length - 1; i++)
    for (let j = 0; j < c2.length - 1; j++) {
      const hit = segmentHit(c1[i], c1[i + 1], c2[j], c2[j + 1]);
      if (hit && !shared.some((e) => near(e, hit, 8))) n++;
    }
  return n;
}

/** Les deux câbles se croisent-ils (au moins une fois) ? */
export function cablesCross(a1: Pt, b1: Pt, a2: Pt, b2: Pt): boolean {
  return cableCrossings(a1, b1, a2, b2) > 0;
}
