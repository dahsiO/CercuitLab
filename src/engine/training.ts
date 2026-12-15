/**
 * Mode entraînement : circuits à deux (ou trois) sources et trois résistances,
 * dessinés comme les figures de l'annexe A du cours (exercices A.1 à A.28).
 *
 * Électriquement, toutes les figures de l'annexe sont des circuits à DEUX
 * nœuds, N et M, reliés par trois branches. La branche k contient la
 * résistance Rk (parcourue par ik) et éventuellement une source.
 *
 *   - Polarité d'une source : +1 si sa borne + est du côté de N.
 *   - Flèche de ik : +1 si elle est orientée vers N dans sa branche, −1 sinon.
 *   - Loi des nœuds en N : Σ (flèche k) · ik = 0.
 *
 * Les cinq dispositions du cours (voir `LAYOUTS`) fixent le dessin, le sens
 * des flèches et la place des sources ; elles ont été vérifiées sur les
 * réponses officielles des 28 exercices (tests).
 */

import type { CircuitElement } from './netlist';
import { mulberry32 } from './rng';

export type Polarity = 1 | -1;
export type Difficulty = 'facile' | 'moyen' | 'difficile';
export type Method = 'kirchhoff' | 'superposition' | 'thevenin' | 'millman';

export const METHODS: Method[] = ['kirchhoff', 'superposition', 'thevenin', 'millman'];
export const METHOD_LABEL: Record<Method, string> = {
  kirchhoff: 'Lois de Kirchhoff',
  superposition: 'Superposition',
  thevenin: 'Thévenin',
  millman: 'Millman',
};
export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  facile: 'Facile',
  moyen: 'Moyen',
  difficile: 'Difficile',
};

/* ------------------------------ Dispositions ----------------------------- */

/**
 * Dispositions des figures de l'annexe :
 * - `echelle` (A.1, A.5…) : source à gauche, résistance en haut, branche horizontale au milieu, source dans le fil du bas ;
 * - `diagonale` (A.3, A.9, A.18…) : résistance + source à gauche, résistance verticale au milieu, résistance en diagonale, source dans le fil du bas ;
 * - `pont` (A.4, A.10…) : source à gauche, résistance en haut, deux résistances verticales, source dans le fil du bas ;
 * - `triangle` (A.2, A.15…) : sources verticales à gauche et à droite, résistance en diagonale ;
 * - `trois-sources` (A.14, A.22) : trois sources, dont une sur la diagonale.
 */
export type LayoutId = 'echelle' | 'diagonale' | 'pont' | 'triangle' | 'trois-sources';
export type Triple<T> = [T, T, T];

export interface LayoutInfo {
  id: LayoutId;
  /** Sens des flèches i1, i2, i3 (+1 = vers N). */
  arrows: Triple<Polarity>;
  /** Nom de la source de chaque branche ('' = pas de source possible). */
  sourceNames: Triple<string>;
  /** Polarités dessinées dans le cours. */
  coursePolarity: Triple<Polarity>;
  /** Où se trouvent N et M sur le dessin (pour la correction). */
  nodeHint: string;
}

export const LAYOUTS: Record<LayoutId, LayoutInfo> = {
  echelle: {
    id: 'echelle',
    arrows: [1, -1, -1],
    sourceNames: ['E1', 'E2', ''],
    coursePolarity: [1, -1, 1],
    nodeHint: 'N = le fil vertical de droite, où se rejoignent les trois branches ; M = le fil de gauche, relié à la masse.',
  },
  diagonale: {
    id: 'diagonale',
    arrows: [1, -1, -1],
    sourceNames: ['E1', 'E2', ''],
    coursePolarity: [1, -1, 1],
    nodeHint: 'N = le nœud du haut, où partent la résistance du milieu et la diagonale ; M = le fil du bas, relié à la masse.',
  },
  pont: {
    id: 'pont',
    arrows: [1, -1, -1],
    sourceNames: ['E1', 'E2', ''],
    coursePolarity: [1, 1, 1],
    nodeHint: 'N = le fil du haut, à droite de la première résistance ; M = le fil du bas à gauche de la source, relié à la masse.',
  },
  triangle: {
    id: 'triangle',
    arrows: [1, -1, 1],
    sourceNames: ['E2', 'E1', ''],
    coursePolarity: [-1, -1, 1],
    nodeHint: 'N = le coin en bas à droite, où arrive la diagonale ; M = le coin en haut à gauche (la masse est en bas à gauche, sous la source de gauche).',
  },
  'trois-sources': {
    id: 'trois-sources',
    arrows: [1, -1, 1],
    sourceNames: ['E1', 'E2', 'E3'],
    coursePolarity: [1, -1, 1],
    nodeHint: 'N = le coin en haut à gauche, d’où partent la diagonale et la résistance du haut ; M = le fil du bas, relié à la masse.',
  },
};

/* --------------------------------- Circuit -------------------------------- */

export interface Branch {
  /** Résistance (Ω). */
  r: number;
  /** F.é.m. (V), 0 = pas de source dans la branche. */
  e: number;
  /** +1 si la borne + de la source est du côté de N. */
  polarity: Polarity;
}

export interface TrainingCircuit {
  id: string;
  title: string;
  difficulty: Difficulty;
  layout: LayoutId;
  /** Branches de i1, i2 et i3. */
  left: Branch;
  right: Branch;
  common: Branch;
}

export interface Currents {
  /** Courants en ampères, signés selon les flèches. */
  i1: number;
  i2: number;
  i3: number;
  /** Tension VN − VM (V). */
  v: number;
}

export const branchesOf = (c: TrainingCircuit): Triple<Branch> => [c.left, c.right, c.common];
export const arrowsOf = (c: TrainingCircuit): Triple<Polarity> => LAYOUTS[c.layout].arrows;
const signed = (b: Branch) => b.polarity * b.e;

/** Solution analytique (théorème de Millman). */
export function solveTraining(c: TrainingCircuit): Currents {
  const B = branchesOf(c);
  const s = arrowsOf(c);
  const g = B.reduce((a, b) => a + 1 / b.r, 0);
  const v = B.reduce((a, b) => a + signed(b) / b.r, 0) / g;
  const i = B.map((b, k) => (s[k] * (signed(b) - v)) / b.r);
  return { v, i1: i[0], i2: i[1], i3: i[2] };
}

/**
 * Netlist équivalente pour le solveur MNA (nœuds N et M). Chaque résistance
 * est orientée dans le sens de sa flèche : le courant `Rk` (de a vers b) vaut ik.
 */
export function trainingNetlist(c: TrainingCircuit): CircuitElement[] {
  const els: CircuitElement[] = [];
  const s = arrowsOf(c);
  branchesOf(c).forEach((b, idx) => {
    const k = idx + 1;
    const mid = `L${k}`;
    if (b.e === 0) els.push({ kind: 'wire', id: `W${k}`, a: mid, b: 'M' });
    else
      els.push({
        kind: 'vsource',
        id: `E${k}`,
        pos: b.polarity === 1 ? mid : 'M',
        neg: b.polarity === 1 ? 'M' : mid,
        emf: b.e,
        internalResistance: 0,
      });
    els.push(
      s[idx] === 1
        ? { kind: 'resistor', id: `R${k}`, a: mid, b: 'N', resistance: b.r }
        : { kind: 'resistor', id: `R${k}`, a: 'N', b: mid, resistance: b.r },
    );
  });
  return els;
}

/* ------------------------------ Générateur ------------------------------ */

export const E12_RANGE: readonly number[] = [
  100, 120, 150, 180, 220, 270, 330, 390, 470, 560, 680, 820, 1000, 1200, 1500, 1800, 2200, 2700, 3300, 3900, 4700, 5600,
  6800, 8200,
];
const ROUND_R: readonly number[] = [100, 220, 470, 1000, 2200, 3300, 4700];
const ROUND_E: readonly number[] = [2, 4, 5, 6, 8, 10, 12];
const TWO_SOURCE_LAYOUTS: readonly LayoutId[] = ['echelle', 'diagonale', 'pont', 'triangle'];

/** Bornes de jouabilité : courants mesurables et puissance raisonnable dans les résistances (¼ W). */
export const MIN_CURRENT = 0.05e-3;
export const MAX_CURRENT = 50e-3;
export const MAX_POWER = 0.25;

export function isPlayable(c: TrainingCircuit): boolean {
  const s = solveTraining(c);
  const ok = (i: number, r: number) =>
    Number.isFinite(i) && Math.abs(i) >= MIN_CURRENT && Math.abs(i) <= MAX_CURRENT && i * i * r <= MAX_POWER;
  return ok(s.i1, c.left.r) && ok(s.i2, c.right.r) && ok(s.i3, c.common.r);
}

export interface GenerateOptions {
  /** Limiter à deux sources (mode labo : une Topward et l'alimentation grise). */
  twoSourcesOnly?: boolean;
}

/**
 * Génère un circuit jouable, de manière déterministe à partir de la graine,
 * dans l'une des dispositions du cours.
 * - facile : valeurs rondes, polarités du cours ;
 * - moyen : série E12 complète, polarités du cours ;
 * - difficile : une source retournée par rapport au cours, ou trois sources.
 */
export function generateCircuit(seed: number, difficulty: Difficulty, opts: GenerateOptions = {}): TrainingCircuit {
  const rng = mulberry32(seed >>> 0);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
  const volts = () => (difficulty === 'facile' ? pick(ROUND_E) : 2 + Math.floor(rng() * 11));
  const res = () => (difficulty === 'facile' ? pick(ROUND_R) : pick(E12_RANGE));
  for (let attempt = 0; attempt < 500; attempt++) {
    const three = difficulty === 'difficile' && !opts.twoSourcesOnly && rng() < 0.4;
    const layout: LayoutId = three ? 'trois-sources' : pick(TWO_SOURCE_LAYOUTS);
    const info = LAYOUTS[layout];
    const pol: Triple<Polarity> = [...info.coursePolarity];
    if (difficulty === 'difficile') {
      if (three) for (let k = 0; k < 3; k++) pol[k] = rng() < 0.5 ? 1 : -1;
      else {
        const k = rng() < 0.5 ? 0 : 1;
        pol[k] = pol[k] === 1 ? -1 : 1;
      }
    }
    const branch = (k: number): Branch => ({ r: res(), e: info.sourceNames[k] ? volts() : 0, polarity: pol[k] });
    const c: TrainingCircuit = {
      id: `${difficulty}-${seed}`,
      title: `Circuit n° ${seed % 10000}`,
      difficulty,
      layout,
      left: branch(0),
      right: branch(1),
      common: branch(2),
    };
    if (isPlayable(c)) return c;
  }
  // Repli (statistiquement jamais atteint) : l'exercice A.1.
  return { ...SYLLABUS[0].circuit, id: `${difficulty}-${seed}`, difficulty };
}

/* ------------------------- Exercices du syllabus ------------------------ */

export interface SyllabusExercise {
  ref: string;
  circuit: TrainingCircuit;
  /** Réponses officielles (mA). */
  official: { i1: number; i2: number; i3: number };
}

/**
 * Un exercice de l'annexe : disposition, R1, R2, R3 (résistances de i1, i2, i3),
 * sources dans l'ordre E1, E2 (, E3) du cours, réponses officielles (mA).
 * Les polarités sont celles dessinées dans le cours pour cette disposition.
 */
function syl(ref: string, layout: LayoutId, r: Triple<number>, sources: number[], off: Triple<number>): SyllabusExercise {
  const info = LAYOUTS[layout];
  const e: Triple<number> = [0, 0, 0];
  sources.forEach((v, j) => {
    const k = info.sourceNames.indexOf(`E${j + 1}`);
    e[k] = v;
  });
  const b = (k: number): Branch => ({ r: r[k], e: e[k], polarity: info.coursePolarity[k] });
  return {
    ref,
    circuit: { id: `syllabus-${ref}`, title: `Exercice ${ref}`, difficulty: 'moyen', layout, left: b(0), right: b(1), common: b(2) },
    official: { i1: off[0], i2: off[1], i3: off[2] },
  };
}

/** Les 28 exercices de l'annexe A (figures A.1 à A.28). */
export const SYLLABUS: SyllabusExercise[] = [
  syl('A.1', 'echelle', [3300, 2200, 680], [5, 2], [1.433, 1.033, 0.4]),
  syl('A.2', 'triangle', [560, 2700, 820], [3, 8], [-6.141, -0.578, 5.562]),
  syl('A.3', 'diagonale', [6800, 150, 820], [3, 3], [0.799, 3.768, -2.969]),
  syl('A.4', 'pont', [1200, 270, 2700], [3, 10], [-4.214, -7.198, 2.984]),
  syl('A.5', 'echelle', [2700, 820, 3300], [9, 4], [3.636, 3.883, -0.247]),
  syl('A.6', 'echelle', [470, 3300, 390], [2, 2], [2.701, 0.827, 1.873]),
  syl('A.7', 'diagonale', [1200, 150, 2200], [8, 8], [11.556, 14.222, -2.667]),
  syl('A.8', 'echelle', [180, 5600, 330], [3, 8], [7.008, 1.739, 5.269]),
  syl('A.9', 'diagonale', [1500, 330, 2200], [9, 5], [7.47, 8.472, -1.002]),
  syl('A.10', 'pont', [5600, 4700, 1800], [6, 12], [0.388, -1.739, 2.127]),
  syl('A.11', 'pont', [390, 1200, 820], [4, 2], [3.635, 0.485, 3.149]),
  syl('A.12', 'echelle', [3300, 4700, 470], [8, 4], [2.244, 0.978, 1.266]),
  syl('A.13', 'echelle', [100, 3900, 1200], [3, 6], [4.335, 2.197, 2.139]),
  syl('A.14', 'trois-sources', [1800, 2200, 390], [5, 5, 2], [1.902, 2.989, 1.087]),
  syl('A.15', 'triangle', [8200, 820, 4700], [10, 10], [-0.167, 1.669, 1.836]),
  syl('A.16', 'pont', [8200, 220, 330], [9, 6], [0.648, -10.52, 11.168]),
  syl('A.17', 'pont', [470, 150, 560], [2, 4], [-1.963, -7.182, 5.219]),
  syl('A.18', 'diagonale', [470, 390, 120], [10, 6], [20.314, 16.545, 3.77]),
  syl('A.19', 'pont', [390, 8200, 1200], [12, 2], [8.174, 0.831, 7.343]),
  syl('A.20', 'pont', [270, 120, 470], [3, 6], [-4.868, -14.047, 9.179]),
  syl('A.21', 'pont', [1000, 3900, 4700], [6, 2], [1.567, 0.624, 0.943]),
  syl('A.22', 'trois-sources', [120, 680, 1500], [6, 4, 2], [13.826, 12.266, -1.561]),
  syl('A.23', 'triangle', [2200, 4700, 180], [10, 4], [-1.53, 1.993, 3.523]),
  syl('A.24', 'diagonale', [1800, 8200, 6800], [2, 10], [1.184, 1.203, -0.019]),
  syl('A.25', 'triangle', [4700, 4700, 3900], [2, 2], [-0.16, 0.16, 0.32]),
  syl('A.26', 'diagonale', [1200, 220, 6800], [4, 4], [5.573, 5.968, -0.395]),
  syl('A.27', 'triangle', [820, 180, 820], [4, 4], [-0.744, 3.39, 4.134]),
  syl('A.28', 'diagonale', [5600, 6800, 150], [12, 3], [2.099, 0.477, 1.622]),
];

/* ----------------------------- Vérification ----------------------------- */

/** Lit une réponse en mA (« 1,433 », « -0.247 mA », « 1.433e0 »). */
export function parseMilliamps(input: string): number | null {
  const t = input.trim().replace(/\s*m?A$/i, '').replace(',', '.').replace(/\s+/g, '').replace('−', '-');
  if (t === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  return Number(t);
}

export const ANSWER_TOLERANCE = 0.01;

export type AnswerVerdict = 'ok' | 'sign' | 'wrong' | 'invalid';

/** Compare une réponse (mA) au courant attendu (A) : tolérance 1 %, le signe compte. */
export function checkCurrent(input: string, expected: number): AnswerVerdict {
  const v = parseMilliamps(input);
  if (v === null) return 'invalid';
  const exp = expected * 1000;
  const tol = Math.max(ANSWER_TOLERANCE * Math.abs(exp), 0.0015);
  if (Math.abs(v - exp) <= tol) return 'ok';
  if (Math.abs(-v - exp) <= tol) return 'sign';
  return 'wrong';
}

/* ------------------------- Corrections détaillées ----------------------- */

export interface CorrectionStep {
  title: string;
  lines: string[];
}

export interface Correction {
  method: Method;
  steps: CorrectionStep[];
  /** Courants obtenus par la méthode (A). */
  result: { i1: number; i2: number; i3: number };
}

/** Nombre en notation française (4 chiffres significatifs). */
export function fr(x: number, digits = 4): string {
  if (x === 0) return '0';
  const s = Number(x.toPrecision(digits)).toString();
  return s.replace('-', '−').replace('.', ',');
}
const mA = (i: number) => `${fr(i * 1000)} mA`;
const ohm = (r: number) => `${fr(r)} Ω`;
const volt = (u: number) => `${fr(u)} V`;
/** « a·i2 + b·i3 » avec les bons signes. */
function lin(terms: [number, string][]): string {
  const parts = terms.filter(([c]) => c !== 0);
  if (parts.length === 0) return '0';
  return parts
    .map(([c, v], i) => {
      const sign = c < 0 ? (i === 0 ? '−' : ' − ') : i === 0 ? '' : ' + ';
      return `${sign}${fr(Math.abs(c))}·${v}`;
    })
    .join('');
}
/** Somme de f.é.m. : « 5 − 2 V », « 0 V ». */
function emfSum(terms: [number, string][]): string {
  const parts = terms.filter(([v]) => v !== 0);
  if (parts.length === 0) return '0 V';
  return (
    parts
      .map(([v], i) => {
        const sign = v < 0 ? (i === 0 ? '−' : ' − ') : i === 0 ? '' : ' + ';
        return `${sign}${fr(Math.abs(v))}`;
      })
      .join('') + ' V'
  );
}

const CUR = ['i1', 'i2', 'i3'] as const;

function resultLines(i: Triple<number>, s: Triple<Polarity>): string[] {
  const line = (k: number) =>
    i[k] < 0
      ? `${CUR[k]} = ${mA(i[k])} : négatif, le courant circule en sens inverse de la flèche.`
      : `${CUR[k]} = ${mA(i[k])}`;
  const entering = [0, 1, 2].filter((k) => s[k] === 1);
  const leaving = [0, 1, 2].filter((k) => s[k] === -1);
  const sum = (ks: number[]) => ks.reduce((a, k) => a + i[k], 0);
  return [
    line(0),
    line(1),
    line(2),
    `Vérification (loi des nœuds en N) : ${entering.map((k) => CUR[k]).join(' + ')} = ${mA(sum(entering))} et ${leaving.map((k) => CUR[k]).join(' + ')} = ${mA(sum(leaving))}.`,
  ];
}

function sourceName(c: TrainingCircuit, k: number): string {
  return LAYOUTS[c.layout].sourceNames[k] || `E${k + 1}`;
}

function describeSources(c: TrainingCircuit): string[] {
  const s = arrowsOf(c);
  const lines = branchesOf(c).map((b, k) => {
    const src = b.e === 0 ? 'pas de source' : `${sourceName(c, k)} = ${volt(b.e)}, borne + du côté de ${b.polarity === 1 ? 'N' : 'M'}`;
    return `Branche de ${CUR[k]} : R${k + 1} = ${ohm(b.r)}, ${src} ; la flèche de ${CUR[k]} ${s[k] === 1 ? 'va vers N' : 'part de N'}.`;
  });
  return [LAYOUTS[c.layout].nodeHint, ...lines];
}

/** Loi des nœuds écrite avec les flèches : courants entrants = courants sortants. */
function nodeLaw(s: Triple<Polarity>): string {
  const ins = [0, 1, 2].filter((k) => s[k] === 1).map((k) => CUR[k]);
  const outs = [0, 1, 2].filter((k) => s[k] === -1).map((k) => CUR[k]);
  return `${ins.join(' + ')} = ${outs.join(' + ')}`;
}

export function kirchhoffCorrection(c: TrainingCircuit): Correction {
  const B = branchesOf(c);
  const s = arrowsOf(c);
  const [R1, R2, R3] = B.map((b) => b.r);
  const [e1, e2, e3] = B.map(signed);
  // Le long de chaque branche : VN − VM = ek − Rk·(sk·ik).
  // Maille A (branches 1 et 3) : e1 − e3 = R1·s1·i1 − R3·s3·i3.
  // Maille B (branches 3 et 2) : e3 − e2 = R3·s3·i3 − R2·s2·i2.
  const A = e1 - e3;
  const Bv = e3 - e2;
  // Nœud : s1·i1 + s2·i2 + s3·i3 = 0 → i1 = −s1·(s2·i2 + s3·i3).
  const a11 = -R1 * s[1];
  const a12 = -s[2] * (R1 + R3);
  const a21 = -R2 * s[1];
  const a22 = R3 * s[2];
  const det = a11 * a22 - a12 * a21;
  const i2 = (A * a22 - a12 * Bv) / det;
  const i3 = (a11 * Bv - a21 * A) / det;
  const i1 = -s[0] * (s[1] * i2 + s[2] * i3);
  const n = (k: number) => sourceName(c, k);
  const emfA = emfSum([
    [e1, n(0)],
    [-e3, n(2)],
  ]);
  const emfB = emfSum([
    [e3, n(2)],
    [-e2, n(1)],
  ]);
  return {
    method: 'kirchhoff',
    steps: [
      { title: 'Données et conventions', lines: describeSources(c) },
      {
        title: '1. Loi des nœuds (nœud N)',
        lines: ['Ce qui entre en N = ce qui en sort (d’après les flèches) :', `${nodeLaw(s)}   (1)`],
      },
      {
        title: '2. Loi des mailles',
        lines: [
          'Dans chaque branche, VN − VM = (f.é.m. comptée + si sa borne + est du côté de N) − R × (courant vers N).',
          'En égalant VN − VM pour deux branches, on obtient l’équation de la maille qu’elles forment :',
          `Maille des branches de i1 et i3 : ${emfA} = ${lin([
            [R1 * s[0], 'i1'],
            [-R3 * s[2], 'i3'],
          ])}   (2)`,
          `Maille des branches de i3 et i2 : ${emfB} = ${lin([
            [R3 * s[2], 'i3'],
            [-R2 * s[1], 'i2'],
          ])}   (3)`,
        ],
      },
      {
        title: '3. Résolution',
        lines: [
          `D’après (1) : i1 = ${lin([
            [-s[0] * s[1], 'i2'],
            [-s[0] * s[2], 'i3'],
          ])}`,
          `On remplace dans (2) : ${lin([
            [a11, 'i2'],
            [a12, 'i3'],
          ])} = ${fr(A)}`,
          `et (3) s’écrit : ${lin([
            [a21, 'i2'],
            [a22, 'i3'],
          ])} = ${fr(Bv)}`,
          `Déterminant (Cramer) : Δ = (${fr(a11)})·(${fr(a22)}) − (${fr(a12)})·(${fr(a21)}) = ${fr(det)}`,
          `i2 = [${fr(A)}·(${fr(a22)}) − (${fr(a12)})·${fr(Bv)}] / Δ = ${mA(i2)}`,
          `i3 = [(${fr(a11)})·${fr(Bv)} − (${fr(a21)})·${fr(A)}] / Δ = ${mA(i3)}`,
          `i1 = ${mA(i1)}`,
        ],
      },
      { title: 'Résultat', lines: resultLines([i1, i2, i3], s) },
    ],
    result: { i1, i2, i3 },
  };
}

export function superpositionCorrection(c: TrainingCircuit): Correction {
  const B = branchesOf(c);
  const s = arrowsOf(c);
  const R = B.map((b) => b.r);
  const steps: CorrectionStep[] = [
    { title: 'Données et conventions', lines: describeSources(c) },
    {
      title: 'Principe',
      lines: [
        'On laisse agir une source à la fois, les autres étant remplacées par un fil (court-circuit).',
        'On calcule les courants partiels, on les oriente selon les flèches du schéma, puis on les additionne algébriquement.',
      ],
    },
  ];
  const total = [0, 0, 0];
  let nth = 0;
  B.forEach((b, k) => {
    if (b.e === 0) return;
    nth++;
    const [a, d] = [0, 1, 2].filter((j) => j !== k);
    const rPar = (R[a] * R[d]) / (R[a] + R[d]);
    const iSource = b.e / (R[k] + rPar);
    // Courants « vers N » dans chaque branche.
    const up = [0, 0, 0];
    up[k] = b.polarity * iSource;
    up[a] = -up[k] * (R[d] / (R[a] + R[d]));
    up[d] = -up[k] * (R[a] / (R[a] + R[d]));
    const partial = up.map((x, j) => s[j] * x);
    partial.forEach((x, j) => (total[j] += x));
    const p = "'".repeat(nth);
    const name = sourceName(c, k);
    steps.push({
      title: `${name} seule (les autres sources remplacées par un fil)`,
      lines: [
        `Les deux autres branches sont en parallèle : R${a + 1} // R${d + 1} = ${fr(R[a])}·${fr(R[d])} / (${fr(R[a])} + ${fr(R[d])}) = ${ohm(rPar)}`,
        `Résistance vue par ${name} : R${k + 1} + R${a + 1} // R${d + 1} = ${ohm(R[k] + rPar)}`,
        `Courant débité par ${name} : I = ${volt(b.e)} / ${ohm(R[k] + rPar)} = ${mA(iSource)} ; il sort par la borne + et va donc ${b.polarity === 1 ? 'vers N' : 'vers M'} dans sa branche.`,
        `Diviseur de courant : I·R${d + 1}/(R${a + 1} + R${d + 1}) = ${mA(iSource * (R[d] / (R[a] + R[d])))} dans R${a + 1}, I·R${a + 1}/(R${a + 1} + R${d + 1}) = ${mA(iSource * (R[a] / (R[a] + R[d])))} dans R${d + 1} (ils reviennent vers la source).`,
        `Selon les flèches : i1${p} = ${mA(partial[0])}, i2${p} = ${mA(partial[1])}, i3${p} = ${mA(partial[2])}`,
      ],
    });
  });
  steps.push({
    title: 'Somme algébrique',
    lines: [
      'Chaque courant est la somme des courants partiels (avec leur signe) :',
      `i1 = ${mA(total[0])}`,
      `i2 = ${mA(total[1])}`,
      `i3 = ${mA(total[2])}`,
    ],
  });
  steps.push({ title: 'Résultat', lines: resultLines([total[0], total[1], total[2]], s) });
  return { method: 'superposition', steps, result: { i1: total[0], i2: total[1], i3: total[2] } };
}

export function theveninCorrection(c: TrainingCircuit): Correction {
  const B = branchesOf(c);
  const s = arrowsOf(c);
  const [R1, R2, R3] = B.map((b) => b.r);
  const [e1, e2, e3] = B.map(signed);
  // Branche de i3 retirée : courant de maille I0, vers N dans la branche 1, vers M dans la branche 2.
  const i0 = (e1 - e2) / (R1 + R2);
  const eth = e1 - R1 * i0;
  const rth = (R1 * R2) / (R1 + R2);
  // Courant de N vers M dans la branche 3.
  const down = (eth - e3) / (rth + R3);
  const v = R3 * down + e3;
  const i1 = (s[0] * (e1 - v)) / R1;
  const i2 = (s[1] * (e2 - v)) / R2;
  const i3 = -s[2] * down;
  const n3 = sourceName(c, 2);
  return {
    method: 'thevenin',
    steps: [
      { title: 'Données et conventions', lines: describeSources(c) },
      {
        title: '1. Générateur de Thévenin vu par la branche de i3',
        lines: [`On retire la branche de i3 (R3${c.common.e ? ` et ${n3}` : ''}) et on remplace le reste par ETH en série avec RTH, entre N et M.`],
      },
      {
        title: '2. ETH : tension à vide VN − VM',
        lines: [
          'f.é.m. comptées + quand la borne + est du côté de N.',
          `Sans la branche de i3, une seule maille : I0 = (${fr(e1)} − (${fr(e2)})) / (${fr(R1)} + ${fr(R2)}) = ${mA(i0)} (vers N dans la branche de i1)`,
          `ETH = ${fr(e1)} − R1·I0 = ${fr(e1)} − ${fr(R1)}·${fr(i0, 5)} = ${volt(eth)}`,
        ],
      },
      {
        title: '3. RTH : sources remplacées par des fils',
        lines: [`R1 et R2 se retrouvent en parallèle entre N et M : RTH = ${fr(R1)}·${fr(R2)} / (${fr(R1)} + ${fr(R2)}) = ${ohm(rth)}`],
      },
      {
        title: '4. Courant dans la branche de i3',
        lines: [
          c.common.e === 0
            ? `Courant de N vers M : I = ETH / (RTH + R3) = ${volt(eth)} / ${ohm(rth + R3)} = ${mA(down)}`
            : `Courant de N vers M : I = (ETH − (${fr(e3)})) / (RTH + R3) = ${volt(eth - e3)} / ${ohm(rth + R3)} = ${mA(down)}`,
          `La flèche de i3 ${s[2] === 1 ? 'va vers N : i3 = −I' : 'part de N : i3 = I'} = ${mA(i3)}`,
        ],
      },
      {
        title: '5. Retour au circuit complet',
        lines: [
          `VN − VM = ${c.common.e ? `R3·I + (${fr(e3)})` : 'R3·I'} = ${volt(v)}`,
          `Courant vers N dans la branche de i1 : (${fr(e1)} − ${fr(v)}) / ${fr(R1)} → i1 = ${mA(i1)}`,
          `Courant vers N dans la branche de i2 : (${fr(e2)} − ${fr(v)}) / ${fr(R2)} → i2 = ${mA(i2)}`,
        ],
      },
      { title: 'Résultat', lines: resultLines([i1, i2, i3], s) },
    ],
    result: { i1, i2, i3 },
  };
}

/* --------------------------------- Millman -------------------------------- */

/**
 * Millman s'applique quand toutes les branches relient les deux mêmes nœuds
 * (N et M) : vrai pour toutes les dispositions de l'annexe, mais on le vérifie
 * pour ne jamais proposer un calcul faux (résistance nulle ou absente, etc.).
 */
export function millmanApplicable(c: TrainingCircuit): { ok: boolean; reason: string } {
  const B = branchesOf(c);
  if (!LAYOUTS[c.layout] || B.length !== 3)
    return { ok: false, reason: 'Millman demande des branches toutes branchées entre les deux mêmes nœuds : ce circuit n’a pas cette forme.' };
  if (B.some((b) => !Number.isFinite(b.r) || b.r <= 0 || !Number.isFinite(b.e)))
    return { ok: false, reason: 'Millman divise par chaque résistance de branche : une branche sans résistance (fil seul) rend la formule inutilisable.' };
  return { ok: true, reason: '' };
}

/** Valeurs intermédiaires de Millman (VM = 0) : numérateur Σ ±E/R (A), dénominateur Σ 1/R (S), VN, courants selon les flèches. */
export function millmanValues(c: TrainingCircuit): { num: number; den: number; v: number; i: Triple<number> } {
  const B = branchesOf(c);
  const s = arrowsOf(c);
  const num = B.reduce((a, b) => a + signed(b) / b.r, 0);
  const den = B.reduce((a, b) => a + 1 / b.r, 0);
  const v = num / den;
  const i = B.map((b, k) => (s[k] * (signed(b) - v)) / b.r) as Triple<number>;
  return { num, den, v, i };
}

const siemens = (g: number) => (Math.abs(g) < 1 ? `${fr(g * 1000)} mS` : `${fr(g)} S`);

export function millmanCorrection(c: TrainingCircuit): Correction {
  const B = branchesOf(c);
  const s = arrowsOf(c);
  const { num, den, v, i } = millmanValues(c);
  const term = (k: number) => {
    const b = B[k];
    if (b.e === 0) return `R${k + 1} : pas de source, 0 au numérateur`;
    const sg = signed(b) > 0 ? '+' : '−';
    return `${sg}${sourceName(c, k)}/R${k + 1} = ${sg}${fr(b.e)} / ${fr(b.r)} = ${mA(signed(b) / b.r)} (borne + du côté de ${b.polarity === 1 ? 'N' : 'M'})`;
  };
  return {
    method: 'millman',
    steps: [
      { title: 'Données et conventions', lines: describeSources(c) },
      {
        title: '1. Principe',
        lines: [
          'Les trois branches relient les deux mêmes nœuds N et M : elles sont en parallèle. On prend M comme masse (VM = 0) ; la seule inconnue est VN.',
          'VN = (Σ ±Ek/Rk) / (Σ 1/Rk) : + si la borne + de la source est du côté de N, − sinon ; une branche sans source compte 0 au numérateur mais sa résistance compte au dénominateur.',
        ],
      },
      {
        title: '2. Numérateur : Σ ±E/R',
        lines: [...[0, 1, 2].map(term), `Somme : ${mA(num)}`],
      },
      {
        title: '3. Dénominateur : Σ 1/R',
        lines: [`1/${fr(B[0].r)} + 1/${fr(B[1].r)} + 1/${fr(B[2].r)} = ${siemens(den)}`],
      },
      {
        title: '4. Tension VN',
        lines: [`VN = ${mA(num)} / ${siemens(den)} = ${volt(v)}`],
      },
      {
        title: '5. Courants',
        lines: [0, 1, 2].map(
          (k) =>
            `Branche de ${CUR[k]} : (${fr(signed(B[k]))} − ${fr(v)}) / ${fr(B[k].r)} = ${mA(s[k] * i[k])} vers N ; la flèche de ${CUR[k]} ${s[k] === 1 ? 'va vers N : ' : 'part de N, on change le signe : '}${CUR[k]} = ${mA(i[k])}`,
        ),
      },
      { title: 'Résultat', lines: resultLines(i, s) },
    ],
    result: { i1: i[0], i2: i[1], i3: i[2] },
  };
}

export function correction(c: TrainingCircuit, method: Method): Correction {
  switch (method) {
    case 'kirchhoff':
      return kirchhoffCorrection(c);
    case 'superposition':
      return superpositionCorrection(c);
    case 'thevenin':
      return theveninCorrection(c);
    case 'millman':
      return millmanCorrection(c);
  }
}
