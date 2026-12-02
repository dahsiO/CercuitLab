/**
 * Vérification des réponses du tuteur : équations linéaires (formes
 * équivalentes acceptées) et valeurs numériques, avec diagnostic des erreurs
 * courantes. Tolérance : 1 %.
 */

import { ExprError, parseEquation, parseValue, type Linear } from './expr';

export const TOLERANCE = 0.01;

/** Équation attendue : Σ c·x + Σ sources = 0, le terme constant décomposé source par source. */
export interface ExpectedEquation {
  c: Record<string, number>;
  /** Contributions au terme constant (une par source), dans la forme « … = 0 ». */
  sources: { name: string; value: number }[];
  /** Loi des nœuds (messages adaptés : pas de sens de parcours). */
  node?: boolean;
}

export type EquationDiagnostic =
  | { kind: 'ok'; units?: 'kΩ-mA' }
  | { kind: 'syntax'; message: string }
  | { kind: 'current-sign'; variable: string }
  | { kind: 'source-sign'; source: string }
  | { kind: 'constant-sign' }
  | { kind: 'missing-term'; variable: string }
  | { kind: 'missing-source'; source: string }
  | { kind: 'extra-term'; variable: string }
  | { kind: 'wrong-coefficient'; variable: string }
  | { kind: 'wrong-constant' }
  | { kind: 'node-same-sign' }
  | { kind: 'wrong' };

export interface EquationResult {
  ok: boolean;
  diagnostic: EquationDiagnostic;
  /** Termes à souligner : noms de variables, ou « const » pour le terme constant. */
  bad: string[];
  message: string;
}

const constOf = (e: ExpectedEquation) => e.sources.reduce((a, s) => a + s.value, 0);

/** Vecteur [coefficients…, constante] sur une liste de variables. */
function vec(c: Record<string, number>, k: number, vars: string[]): number[] {
  return [...vars.map((v) => c[v] ?? 0), k];
}

/** λ des moindres carrés tel que s ≈ λ·e, en ignorant les composantes `skip`. */
function lambda(s: number[], e: number[], skip: number | null): number {
  let num = 0;
  let den = 0;
  s.forEach((x, i) => {
    if (i === skip) return;
    num += x * e[i];
    den += e[i] * e[i];
  });
  return den === 0 ? 0 : num / den;
}

/** Composante i : s_i ≈ λ·e_i à 1 % près (zéro strict si l'attendu est nul). */
function close(si: number, ei: number, lam: number, scaleS: number): boolean {
  const target = lam * ei;
  if (ei === 0) return Math.abs(si) <= 1e-9 * scaleS;
  return Math.abs(si - target) <= TOLERANCE * Math.abs(target) + 1e-12 * scaleS;
}

function proportional(s: number[], e: number[], skip: number | null = null): { ok: boolean; lam: number } {
  const lam = lambda(s, e, skip);
  if (lam === 0 || !Number.isFinite(lam)) return { ok: false, lam };
  const scaleS = Math.max(...s.map(Math.abs), 1e-300);
  const ok = s.every((x, i) => i === skip || close(x, e[i], lam, scaleS));
  return { ok, lam };
}

const nameOf = (v: string) => v.replace(/^([a-zA-Z]+)(\d)$/, '$1$2');

export function diagnosticMessage(d: EquationDiagnostic, node = false): string {
  if (node && d.kind === 'current-sign')
    return `Signe de ${nameOf(d.variable)} : sa flèche arrive-t-elle en N ou en part-elle ? Les courants entrants d’un côté du « = », les sortants de l’autre.`;
  if (d.kind === 'node-same-sign')
    return 'Tous tes courants ont le même signe : cela voudrait dire qu’ils arrivent tous en N (ou en partent tous), ce qui est impossible. Règle : les courants dont la flèche arrive en N d’un côté du « = », ceux dont la flèche part de N de l’autre côté (ou bien entrants avec +, sortants avec −, et « = 0 »).';
  if (node && d.kind === 'missing-term') return `Il manque ${nameOf(d.variable)} : les trois branches arrivent au nœud N.`;
  switch (d.kind) {
    case 'ok':
      return d.units ? 'Correct ✓ (écrite en kΩ et mA : c’est cohérent)' : 'Correct ✓';
    case 'syntax':
      return d.message;
    case 'current-sign':
      return `Signe de ${nameOf(d.variable)} : compare le sens de sa flèche au sens de parcours. Si on parcourt la branche dans le sens de la flèche, la tension de la résistance est +R·i ; à contre-sens, −R·i.`;
    case 'source-sign':
      return `Signe de ${d.source} : en parcourant la maille, une source compte + si on la traverse du − vers le +, et − dans l’autre sens.`;
    case 'constant-sign':
      return 'Le terme constant a le mauvais signe : vérifie de quel côté du « = » se trouvent les sources.';
    case 'missing-term':
      return `Il manque le terme en ${nameOf(d.variable)} : quelles résistances parcours-tu ?`;
    case 'missing-source':
      return `Il manque la source ${d.source} : elle fait partie de cette maille.`;
    case 'extra-term':
      return `Le terme en ${nameOf(d.variable)} n’a rien à faire ici : sa branche n’appartient pas à cette maille.`;
    case 'wrong-coefficient':
      return `Le coefficient de ${nameOf(d.variable)} est faux : vérifie la valeur de la résistance (et les unités).`;
    case 'wrong-constant':
      return 'Le terme constant est faux : additionne les f.é.m. de la maille avec leur signe.';
    case 'wrong':
      return 'Équation incorrecte : plusieurs termes ne correspondent pas. Reprends terme par terme.';
  }
}

function resultOf(diagnostic: EquationDiagnostic, bad: string[], node = false): EquationResult {
  return { ok: diagnostic.kind === 'ok', diagnostic, bad, message: diagnosticMessage(diagnostic, node) };
}

/** Compare deux formes linéaires (déjà analysées). */
export function compareEquation(student: Linear, expected: ExpectedEquation): EquationResult {
  const result = (d: EquationDiagnostic, bad: string[]) => resultOf(d, bad, expected.node);
  const vars = [...new Set([...Object.keys(expected.c), ...Object.keys(student.c)])].filter(
    (v) => (expected.c[v] ?? 0) !== 0 || (student.c[v] ?? 0) !== 0,
  );
  const k = constOf(expected);
  const s = vec(student.c, student.k, vars);
  if (s.every((x) => x === 0)) return result({ kind: 'syntax', message: 'Cette équation est vide (0 = 0).' }, []);
  const eSI = vec(expected.c, k, vars);
  // Variante kΩ / mA : coefficients des courants divisés par 1000 (R en kΩ, i en mA → U en V).
  const eK = vec(Object.fromEntries(Object.entries(expected.c).map(([v, x]) => [v, x / 1000])), k, vars);
  if (proportional(s, eSI).ok) return result({ kind: 'ok' }, []);
  // Loi des nœuds écrite avec tous les courants du même signe : on rappelle la règle au lieu d'accuser un seul courant.
  if (expected.node) {
    const sc = vars.map((v) => student.c[v] ?? 0);
    const ec = vars.map((v) => expected.c[v] ?? 0);
    const mixed = ec.some((x) => x > 0) && ec.some((x) => x < 0);
    if (mixed && sc.every((x) => x !== 0) && (sc.every((x) => x > 0) || sc.every((x) => x < 0)) && student.k === 0)
      return result({ kind: 'node-same-sign' }, vars);
  }
  if (k !== 0 && proportional(s, eK).ok) return result({ kind: 'ok', units: 'kΩ-mA' }, []);

  // Une seule composante fausse ? On cherche laquelle (dans l'écriture SI puis kΩ/mA).
  for (const e of k !== 0 ? [eSI, eK] : [eSI]) {
    for (let j = 0; j < s.length; j++) {
      const { ok, lam } = proportional(s, e, j);
      if (!ok) continue;
      const isConstant = j === s.length - 1;
      const v = vars[j];
      const target = lam * e[j];
      const sj = s[j];
      const tol = TOLERANCE * Math.max(Math.abs(target), 1e-12);
      if (isConstant) {
        if (target !== 0 && Math.abs(sj + target) <= tol) {
          // Une seule source retournée ?
          const flip = expected.sources.find((src) => Math.abs(sj - lam * (k - 2 * src.value)) <= tol * 2);
          if (flip && expected.sources.length > 1) return result({ kind: 'source-sign', source: flip.name }, ['const']);
          return result(expected.sources.length === 1 ? { kind: 'source-sign', source: expected.sources[0].name } : { kind: 'constant-sign' }, ['const']);
        }
        const flip = expected.sources.find((src) => Math.abs(sj - lam * (k - 2 * src.value)) <= tol * 2);
        if (flip) return result({ kind: 'source-sign', source: flip.name }, ['const']);
        const missing = expected.sources.find((src) => Math.abs(sj - lam * (k - src.value)) <= tol * 2);
        if (missing) return result({ kind: 'missing-source', source: missing.name }, ['const']);
        return result({ kind: 'wrong-constant' }, ['const']);
      }
      if (e[j] === 0) return result({ kind: 'extra-term', variable: v }, [v]);
      if (sj === 0) return result({ kind: 'missing-term', variable: v }, [v]);
      if (Math.abs(sj + target) <= tol) return result({ kind: 'current-sign', variable: v }, [v]);
      return result({ kind: 'wrong-coefficient', variable: v }, [v]);
    }
  }
  return result({ kind: 'wrong' }, vars.filter((_v, j) => !close(s[j], eSI[j], lambda(s, eSI, null), 1)));
}

/** Vérifie une équation saisie (texte). */
export function checkEquation(input: string, expected: ExpectedEquation, allowed: readonly string[]): EquationResult {
  try {
    return compareEquation(parseEquation(input, allowed), expected);
  } catch (e) {
    if (e instanceof ExprError) return resultOf({ kind: 'syntax', message: e.message }, []);
    throw e;
  }
}

/* --------------------------------- Valeurs --------------------------------- */

/** Erreur courante prévue pour une étape : valeur qu'on obtient en la commettant. */
export interface Mistake {
  value: number;
  message: string;
}

export type ValueVerdict = 'ok' | 'sign' | 'unit' | 'mistake' | 'wrong' | 'invalid';

export interface ValueResult {
  ok: boolean;
  verdict: ValueVerdict;
  message: string;
  value: number | null;
}

const near = (v: number, target: number, absTol: number) => Math.abs(v - target) <= Math.max(TOLERANCE * Math.abs(target), absTol);

/**
 * Compare une valeur (SI) à l'attendu. `absTol` sert pour les attendus nuls
 * (vérification d'une somme). Les erreurs prévues sont testées en premier.
 */
export function compareValue(v: number, expected: number, mistakes: readonly Mistake[] = [], absTol = 0, unitWord = 'unité'): ValueResult {
  if (!Number.isFinite(v)) return { ok: false, verdict: 'invalid', message: 'Écris un nombre.', value: null };
  if (near(v, expected, absTol)) return { ok: true, verdict: 'ok', message: 'Correct ✓', value: v };
  for (const m of mistakes) {
    if (!near(m.value, expected, absTol) && near(v, m.value, absTol)) return { ok: false, verdict: 'mistake', message: m.message, value: v };
  }
  if (expected !== 0 && near(-v, expected, absTol))
    return { ok: false, verdict: 'sign', message: 'La valeur est juste mais le signe est faux : regarde le sens de la flèche (ou du parcours).', value: v };
  if (expected !== 0 && (near(v / 1000, expected, 0) || near(v * 1000, expected, 0)))
    return {
      ok: false,
      verdict: 'unit',
      message: `Facteur 1000 : confusion d’${unitWord} (mA/A, kΩ/Ω ou mV/V). Vérifie l’unité choisie.`,
      value: v,
    };
  return { ok: false, verdict: 'wrong', message: 'Valeur incorrecte (tolérance 1 %).', value: v };
}

/** Vérifie une valeur saisie : texte (éventuellement avec unité) et facteur de l'unité choisie. */
export function checkValue(input: string, unitFactor: number, expected: number, mistakes: readonly Mistake[] = [], absTol = 0): ValueResult {
  try {
    const { value, unit } = parseValue(input);
    return compareValue(unit ? value : value * unitFactor, expected, mistakes, absTol);
  } catch (e) {
    if (e instanceof ExprError) return { ok: false, verdict: 'invalid', message: e.message, value: null };
    throw e;
  }
}
