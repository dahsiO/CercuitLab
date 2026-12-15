/** Mise en forme des nombres pour le tuteur (texte et LaTeX). */

import { fr } from '../training';
import type { Unit } from './types';

/** Valeur avec l'unité la plus lisible : 0,0143 A → « 14,3 mA », 3300 Ω → « 3,3 kΩ ». */
export function q(x: number, unit: Unit | 'none' = 'none', digits = 4): string {
  if (unit === 'A' && x !== 0 && Math.abs(x) < 1) return `${fr(x * 1000, digits)} mA`;
  if (unit === 'Ω' && Math.abs(x) >= 1000) return `${fr(x / 1000, digits)} kΩ`;
  if (unit === 'W' && x !== 0 && Math.abs(x) < 1) return `${fr(x * 1000, digits)} mW`;
  if (unit === 'S' && x !== 0 && Math.abs(x) < 1) return `${fr(x * 1000, digits)} mS`;
  return unit === 'none' ? fr(x, digits) : `${fr(x, digits)} ${unit}`;
}

/** Nombre en LaTeX (virgule décimale, signe moins typographique). */
export function lnum(x: number, digits = 4): string {
  return fr(x, digits).replace('−', '-').replace(',', '{,}');
}

/** Valeur avec unité en LaTeX. */
export function lq(x: number, unit: Unit | 'none' = 'none', digits = 4): string {
  return q(x, unit, digits)
    .replace('−', '-')
    .replace(',', '{,}')
    .replace(/ (k?Ω|m?A|m?W|m?S|V)$/, (_m, u: string) => `\\,\\mathrm{${u.replace('Ω', '\\Omega')}}`);
}

/** Nom de variable en LaTeX : « i1 » → « i_{1} », « ETH » → « E_{TH} ». */
export function lvar(v: string): string {
  const m = /^([a-zA-Z])(\d+|TH|eq)$/.exec(v);
  if (m) return `${m[1]}_{${/\d/.test(m[2]) ? m[2] : `\\mathrm{${m[2]}}`}}`;
  return v.length > 1 ? `\\mathrm{${v}}` : v;
}

/** Somme de termes « coef·var » (coef = 1 ou −1 affiché sans nombre), en LaTeX. */
export function lsum(terms: [number, string | null][]): string {
  const parts = terms.filter(([c]) => c !== 0);
  if (parts.length === 0) return '0';
  return parts
    .map(([c, v], i) => {
      const sign = c < 0 ? '-' : i === 0 ? '' : '+';
      const a = Math.abs(c);
      const body = v === null ? lnum(a) : a === 1 ? lvar(v) : `${lnum(a)}\\,${lvar(v)}`;
      return `${i === 0 ? sign : ` ${sign} `}${body}`;
    })
    .join('');
}
