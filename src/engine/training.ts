/**
 * Mode entraînement : circuits à deux (ou trois) sources et trois résistances,
 * sur le modèle des exercices de l'annexe du syllabus.
 *
 * Topologie (deux nœuds N en haut, G en bas, trois branches entre N et G) :
 *
 *        R1     N      R2
 *   ┌──▭▭▭──→──●──→──▭▭▭──┐
 *   │   i1     │ i3    i2  │
 *   E1        R3 ↓         E2
 *   │         (E3)         │
 *   └──────────●───────────┘
 *              G
 *
 * Conventions de signe (flèches du schéma) :
 * - i1 monte dans la branche de gauche et entre dans N ;
 * - i2 sort de N vers la branche de droite (descend dans E2) ;
 * - i3 descend dans la branche commune.
 * Donc toujours i1 = i2 + i3. Un courant négatif circule à contre-flèche.
 *
 * Polarité d'une source : +1 si sa borne + est du côté de N (en haut).
 * A.1 : E1 « + en haut » et E2 « + en bas » : les deux sources font tourner
 * le courant dans le même sens dans la maille extérieure.
 */

import type { CircuitElement } from './netlist';
import { mulberry32 } from './rng';

export type Polarity = 1 | -1;
export type Difficulty = 'facile' | 'moyen' | 'difficile';
export type Method = 'kirchhoff' | 'superposition' | 'thevenin';

export const METHODS: Method[] = ['kirchhoff', 'superposition', 'thevenin'];
export const METHOD_LABEL: Record<Method, string> = {
  kirchhoff: 'Lois de Kirchhoff',
  superposition: 'Superposition',
  thevenin: 'Thévenin',
};
export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  facile: 'Facile',
  moyen: 'Moyen',
  difficile: 'Difficile',
};

export interface Branch {
  /** Résistance (Ω). */
  r: number;
  /** F.é.m. (V), 0 = pas de source dans la branche. */
  e: number;
  polarity: Polarity;
}

export interface TrainingCircuit {
  id: string;
  title: string;
  difficulty: Difficulty;
  left: Branch;
  right: Branch;
  common: Branch;
}

export interface Currents {
  /** Courants en ampères, signés selon les flèches. */
  i1: number;
  i2: number;
  i3: number;
  /** Tension VN − VG (V). */
  v: number;
}

const signed = (b: Branch) => b.polarity * b.e;

/** Solution analytique (théorème de Millman). */
export function solveTraining(c: TrainingCircuit): Currents {
  const g = 1 / c.left.r + 1 / c.right.r + 1 / c.common.r;
  const v = (signed(c.left) / c.left.r + signed(c.right) / c.right.r + signed(c.common) / c.common.r) / g;
  return {
    v,
    i1: (signed(c.left) - v) / c.left.r,
    i2: (v - signed(c.right)) / c.right.r,
    i3: (v - signed(c.common)) / c.common.r,
  };
}

/**
 * Netlist équivalente pour le solveur MNA. Les résistances sont orientées
 * dans le sens des flèches : le courant `R1` (de a vers b) vaut i1, etc.
 */
export function trainingNetlist(c: TrainingCircuit): CircuitElement[] {
  const els: CircuitElement[] = [];
  const branch = (k: 1 | 2 | 3, b: Branch) => {
    const mid = `L${k}`;
    if (b.e === 0) els.push({ kind: 'wire', id: `W${k}`, a: mid, b: 'G' });
    else
      els.push({
        kind: 'vsource',
        id: `E${k}`,
        pos: b.polarity === 1 ? mid : 'G',
        neg: b.polarity === 1 ? 'G' : mid,
        emf: b.e,
        internalResistance: 0,
      });
    // Branche 1 : le courant monte (de L1 vers N) ; branches 2 et 3 : il descend (de N vers Lk).
    if (k === 1) els.push({ kind: 'resistor', id: 'R1', a: mid, b: 'N', resistance: b.r });
    else els.push({ kind: 'resistor', id: `R${k}`, a: 'N', b: mid, resistance: b.r });
  };
  branch(1, c.left);
  branch(2, c.right);
  branch(3, c.common);
  return els;
}

/* ------------------------------ Générateur ------------------------------ */

export const E12_RANGE: readonly number[] = [
  100, 120, 150, 180, 220, 270, 330, 390, 470, 560, 680, 820, 1000, 1200, 1500, 1800, 2200, 2700, 3300, 3900, 4700, 5600,
  6800, 8200,
];
const ROUND_R: readonly number[] = [100, 220, 470, 1000, 2200, 3300, 4700];
const ROUND_E: readonly number[] = [2, 4, 5, 6, 8, 10, 12];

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

/** Génère un circuit jouable, de manière déterministe à partir de la graine. */
export function generateCircuit(seed: number, difficulty: Difficulty, opts: GenerateOptions = {}): TrainingCircuit {
  const rng = mulberry32(seed >>> 0);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
  const volts = () => (difficulty === 'facile' ? pick(ROUND_E) : 2 + Math.floor(rng() * 11));
  const res = () => (difficulty === 'facile' ? pick(ROUND_R) : pick(E12_RANGE));
  for (let attempt = 0; attempt < 500; attempt++) {
    let rightPolarity: Polarity = -1;
    let common: Branch = { r: res(), e: 0, polarity: 1 };
    if (difficulty === 'difficile') {
      const threeSources = !opts.twoSourcesOnly && rng() < 0.5;
      if (threeSources) common = { r: common.r, e: volts(), polarity: rng() < 0.5 ? 1 : -1 };
      // Sources opposées dans la maille extérieure (ou au hasard s'il y a trois sources).
      rightPolarity = threeSources ? (rng() < 0.5 ? 1 : -1) : 1;
    }
    const c: TrainingCircuit = {
      id: `${difficulty}-${seed}`,
      title: `Circuit n° ${seed % 10000}`,
      difficulty,
      left: { r: res(), e: volts(), polarity: 1 },
      right: { r: res(), e: volts(), polarity: rightPolarity },
      common,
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

const syl = (ref: string, l: [number, number], r: [number, number], common: number, off: [number, number, number]): SyllabusExercise => ({
  ref,
  circuit: {
    id: `syllabus-${ref}`,
    title: `Exercice ${ref} du syllabus`,
    difficulty: 'moyen',
    left: { e: l[0], r: l[1], polarity: 1 },
    right: { e: r[0], r: r[1], polarity: -1 },
    common: { e: 0, r: common, polarity: 1 },
  },
  official: { i1: off[0], i2: off[1], i3: off[2] },
});

/**
 * Exercices de l'annexe. Pour A.18 et A.28, la seule topologie à deux nœuds qui
 * reproduit les réponses officielles place la plus grande source dans la branche
 * de i1 (voir DECISIONS.md).
 */
export const SYLLABUS: SyllabusExercise[] = [
  syl('A.1', [5, 3300], [2, 2200], 680, [1.433, 1.033, 0.4]),
  syl('A.5', [9, 2700], [4, 820], 3300, [3.636, 3.883, -0.247]),
  syl('A.12', [8, 3300], [4, 4700], 470, [2.244, 0.978, 1.266]),
  syl('A.13', [3, 100], [6, 3900], 1200, [4.335, 2.197, 2.139]),
  syl('A.18', [10, 470], [6, 390], 120, [20.314, 16.545, 3.77]),
  syl('A.28', [12, 5600], [3, 6800], 150, [2.099, 0.477, 1.622]),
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
/** Terme ±E d'une équation (« + 5 V », « − 2 V »). */
const term = (x: number) => (x < 0 ? `− ${fr(-x)}` : `+ ${fr(x)}`);

function resultLines(i1: number, i2: number, i3: number): string[] {
  const sens = (i: number, name: string) =>
    i < 0 ? `${name} = ${mA(i)} : négatif, le courant circule en sens inverse de la flèche.` : `${name} = ${mA(i)}`;
  return [sens(i1, 'i1'), sens(i2, 'i2'), sens(i3, 'i3'), `Vérification (loi des nœuds) : i2 + i3 = ${mA(i2 + i3)} = i1.`];
}

function describeSources(c: TrainingCircuit): string[] {
  const lines = [
    `Branche de gauche : E1 = ${volt(c.left.e)} (+ ${c.left.polarity === 1 ? 'en haut' : 'en bas'}), R1 = ${ohm(c.left.r)} ; flèche i1 vers N.`,
    `Branche de droite : E2 = ${volt(c.right.e)} (+ ${c.right.polarity === 1 ? 'en haut' : 'en bas'}), R2 = ${ohm(c.right.r)} ; flèche i2 depuis N.`,
    c.common.e === 0
      ? `Branche commune : R3 = ${ohm(c.common.r)} ; flèche i3 vers le bas.`
      : `Branche commune : E3 = ${volt(c.common.e)} (+ ${c.common.polarity === 1 ? 'en haut' : 'en bas'}), R3 = ${ohm(c.common.r)} ; flèche i3 vers le bas.`,
  ];
  return lines;
}

export function kirchhoffCorrection(c: TrainingCircuit): Correction {
  const R1 = c.left.r;
  const R2 = c.right.r;
  const R3 = c.common.r;
  const e1 = signed(c.left);
  const e2 = signed(c.right);
  const e3 = signed(c.common);
  // Maille gauche : e1 − e3 = R1·i1 + R3·i3 ; maille droite : e3 − e2 = R2·i2 − R3·i3.
  const A = e1 - e3;
  const B = e3 - e2;
  // i1 = i2 + i3 → R1·i2 + (R1 + R3)·i3 = A ; R2·i2 − R3·i3 = B.
  const det = R1 * -R3 - (R1 + R3) * R2;
  const i2 = (A * -R3 - (R1 + R3) * B) / det;
  const i3 = (R1 * B - R2 * A) / det;
  const i1 = i2 + i3;
  const srcLeft = c.common.e === 0 ? `${term(e1)} V` : `${term(e1)} ${term(-e3)} V`;
  const srcRight = c.common.e === 0 ? `${term(-e2)} V` : `${term(e3)} ${term(-e2)} V`;
  return {
    method: 'kirchhoff',
    steps: [
      { title: 'Données et conventions', lines: describeSources(c) },
      {
        title: '1. Loi des nœuds (nœud N)',
        lines: ['Ce qui entre en N = ce qui en sort :', 'i1 = i2 + i3   (1)'],
      },
      {
        title: '2. Loi des mailles',
        lines: [
          'On parcourt chaque maille dans le sens des flèches ; une f.é.m. compte + si on la traverse de − vers +.',
          `Maille de gauche (E1, R1, R3) : ${srcLeft} = ${fr(R1)}·i1 + ${fr(R3)}·i3   (2)`,
          `Maille de droite (R3, R2, E2) : ${srcRight} = ${fr(R2)}·i2 − ${fr(R3)}·i3   (3)`,
        ],
      },
      {
        title: '3. Résolution',
        lines: [
          `On remplace i1 par i2 + i3 dans (2) : ${fr(R1)}·i2 + ${fr(R1 + R3)}·i3 = ${fr(A)}`,
          `et (3) : ${fr(R2)}·i2 − ${fr(R3)}·i3 = ${fr(B)}`,
          `Déterminant (Cramer) : Δ = ${fr(R1)}·(−${fr(R3)}) − ${fr(R1 + R3)}·${fr(R2)} = ${fr(det)}`,
          `i2 = [${fr(A)}·(−${fr(R3)}) − ${fr(R1 + R3)}·${fr(B)}] / Δ = ${mA(i2)}`,
          `i3 = [${fr(R1)}·${fr(B)} − ${fr(R2)}·${fr(A)}] / Δ = ${mA(i3)}`,
          `i1 = i2 + i3 = ${mA(i1)}`,
        ],
      },
      { title: 'Résultat', lines: resultLines(i1, i2, i3) },
    ],
    result: { i1, i2, i3 },
  };
}

export function superpositionCorrection(c: TrainingCircuit): Correction {
  const branches = [c.left, c.right, c.common];
  const names = ['E1', 'E2', 'E3'];
  const R = branches.map((b) => b.r);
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
  branches.forEach((b, k) => {
    if (b.e === 0) return;
    const [a, d] = [0, 1, 2].filter((j) => j !== k);
    const rPar = (R[a] * R[d]) / (R[a] + R[d]);
    const iSource = b.e / (R[k] + rPar);
    // Courants « montants » (de G vers N) dans chaque branche.
    const up = [0, 0, 0];
    up[k] = b.polarity * iSource;
    up[a] = -up[k] * (R[d] / (R[a] + R[d]));
    up[d] = -up[k] * (R[a] / (R[a] + R[d]));
    // Conversion vers les flèches : i1 monte, i2 et i3 descendent.
    const partial = [up[0], -up[1], -up[2]];
    partial.forEach((x, j) => (total[j] += x));
    const p = "'".repeat(steps.length - 1);
    steps.push({
      title: `${names[k]} seule (les autres sources remplacées par un fil)`,
      lines: [
        `Les deux autres branches sont en parallèle : R${a + 1} // R${d + 1} = ${fr(R[a])}·${fr(R[d])} / (${fr(R[a])} + ${fr(R[d])}) = ${ohm(rPar)}`,
        `Résistance vue par ${names[k]} : R${k + 1} + R${a + 1} // R${d + 1} = ${ohm(R[k] + rPar)}`,
        `Courant débité par ${names[k]} : I = ${volt(b.e)} / ${ohm(R[k] + rPar)} = ${mA(iSource)} (il sort par la borne +, donc ${b.polarity === 1 ? 'monte' : 'descend'} dans sa branche)`,
        `Diviseur de courant : I·R${d + 1}/(R${a + 1} + R${d + 1}) = ${mA(iSource * (R[d] / (R[a] + R[d])))} dans R${a + 1}, I·R${a + 1}/(R${a + 1} + R${d + 1}) = ${mA(iSource * (R[a] / (R[a] + R[d])))} dans R${d + 1}`,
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
  steps.push({ title: 'Résultat', lines: resultLines(total[0], total[1], total[2]) });
  return { method: 'superposition', steps, result: { i1: total[0], i2: total[1], i3: total[2] } };
}

export function theveninCorrection(c: TrainingCircuit): Correction {
  const R1 = c.left.r;
  const R2 = c.right.r;
  const R3 = c.common.r;
  const e1 = signed(c.left);
  const e2 = signed(c.right);
  const e3 = signed(c.common);
  // Branche commune retirée : courant de maille I0 (monte à gauche, descend à droite).
  const i0 = (e1 - e2) / (R1 + R2);
  const eth = e1 - R1 * i0;
  const rth = (R1 * R2) / (R1 + R2);
  const i3 = (eth - e3) / (rth + R3);
  const v = R3 * i3 + e3;
  const i1 = (e1 - v) / R1;
  const i2 = (v - e2) / R2;
  return {
    method: 'thevenin',
    steps: [
      { title: 'Données et conventions', lines: describeSources(c) },
      {
        title: '1. Générateur de Thévenin vu par la branche commune',
        lines: [
          'On retire la branche commune (R3' + (c.common.e ? ' et E3' : '') + ') et on remplace le reste par ETH en série avec RTH, entre N et G.',
        ],
      },
      {
        title: '2. ETH : tension à vide entre N et G',
        lines: [
          `Sans la branche commune, une seule maille : I0 = (${fr(e1)} − (${fr(e2)})) / (${fr(R1)} + ${fr(R2)}) = ${mA(i0)}`,
          `ETH = VN − VG = ${fr(e1)} − R1·I0 = ${fr(e1)} − ${fr(R1)}·${fr(i0, 5)} = ${volt(eth)}`,
        ],
      },
      {
        title: '3. RTH : sources remplacées par des fils',
        lines: [`R1 et R2 se retrouvent en parallèle entre N et G : RTH = ${fr(R1)}·${fr(R2)} / (${fr(R1)} + ${fr(R2)}) = ${ohm(rth)}`],
      },
      {
        title: '4. Courant dans la branche commune',
        lines: [
          c.common.e === 0
            ? `i3 = ETH / (RTH + R3) = ${volt(eth)} / ${ohm(rth + R3)} = ${mA(i3)}`
            : `i3 = (ETH − (${fr(e3)})) / (RTH + R3) = ${volt(eth - e3)} / ${ohm(rth + R3)} = ${mA(i3)}`,
        ],
      },
      {
        title: '5. Retour au circuit complet',
        lines: [
          `Tension VN − VG = R3·i3${c.common.e ? ` ${term(e3)}` : ''} = ${volt(v)}`,
          `i1 = (${fr(e1)} − ${fr(v)}) / ${fr(R1)} = ${mA(i1)}`,
          `i2 = (${fr(v)} − (${fr(e2)})) / ${fr(R2)} = ${mA(i2)}`,
        ],
      },
      { title: 'Résultat', lines: resultLines(i1, i2, i3) },
    ],
    result: { i1, i2, i3 },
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
  }
}
