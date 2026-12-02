/**
 * Insertion d'un terme par clic sur un élément du schéma.
 * - Équation : une résistance insère « R·i » (sa valeur fois le courant de sa
 *   branche), une source insère sa f.é.m. ; le signe reste au choix de l'élève.
 * - Valeur : un composant insère sa valeur (Ω ou V).
 */

import type { TutorSession, TutorStep } from './types';

export type EditorToken =
  | { t: 'num'; v: string }
  | { t: 'var'; v: string }
  | { t: 'op'; v: '+' | '−' | '×' | '÷' | '=' | '(' | ')' }
  | { t: 'unit'; v: 'Ω' | 'kΩ' | 'V' | 'mV' | 'A' | 'mA' | 'W' | 'mW' }
  /** Valeur d'un composant du circuit (en unité SI), affichée avec son nom. */
  | { t: 'val'; v: string; label: string; ref: string };

/** Courant de la branche d'une résistance « Rk » dans un circuit d'entraînement. */
function currentOf(session: TutorSession, ref: string): string | null {
  const m = /^R([123])$/.exec(ref);
  return m && session.variables.includes(`i${m[1]}`) ? `i${m[1]}` : null;
}

/** Jetons insérés quand on clique sur l'élément `ref` pendant l'étape `step`. */
export function tokensForElement(session: TutorSession, step: TutorStep, ref: string): EditorToken[] {
  const el = session.elements[ref];
  if (!el) return [];
  const val: EditorToken = { t: 'val', v: el.text, label: el.latex, ref };
  if (step.answer.kind !== 'equation') return [val];
  const cur = currentOf(session, ref);
  if (cur && step.answer.vars.includes(cur)) return [val, { t: 'op', v: '×' }, { t: 'var', v: cur }];
  return [val];
}

/** Texte analysable (expr.ts) d'une suite de jetons. */
export function tokensToText(tokens: readonly EditorToken[]): string {
  return tokens
    .map((k) => {
      switch (k.t) {
        case 'num':
          return k.v.replace(',', '.');
        case 'var':
          return ` ${k.v} `;
        case 'op':
          return { '+': ' + ', '−': ' - ', '×': ' * ', '÷': ' / ', '=': ' = ', '(': ' ( ', ')': ' ) ' }[k.v];
        case 'unit':
          return k.v;
        case 'val':
          return ` ${k.v} `;
      }
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Ajoute des jetons en insérant un « + » si deux termes se suivraient sans opérateur. */
export function appendTokens(tokens: readonly EditorToken[], add: readonly EditorToken[]): EditorToken[] {
  const last = tokens[tokens.length - 1];
  const needsPlus = last && add[0] && (last.t === 'val' || last.t === 'var' || last.t === 'unit' || last.t === 'num' || (last.t === 'op' && last.v === ')'));
  return needsPlus ? [...tokens, { t: 'op', v: '+' }, ...add] : [...tokens, ...add];
}
