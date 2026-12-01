/** Générateur pseudo-aléatoire déterministe (mulberry32) et hachage de chaînes. */

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Tirage uniforme dans [min, max] à partir d'une graine textuelle. */
export function seededUniform(seed: string, min: number, max: number): number {
  const r = mulberry32(hashString(seed))();
  return min + (max - min) * r;
}
