/**
 * Tuteur pas à pas pour les questions de calcul simples des labos : loi d'Ohm,
 * résistances équivalentes série/parallèle, diviseurs, puissance, Thévenin.
 * Les valeurs viennent du schéma de la manipulation ; le résultat final est
 * celui attendu par la question (vérifié par les tests).
 */

import type { Lab, Manipulation } from '../experiment';
import type { Mistake } from './checker';
import { lq, q } from './format';
import type { FormulaId, Highlight, TutorSession, TutorStep, Unit } from './types';

const par = (a: number, b: number) => (a * b) / (a + b);

interface V {
  /** Valeur d'un composant du schéma. */
  (id: string): number;
}

function vstep(
  id: string,
  title: string,
  instruction: string,
  lit: string[],
  expected: number,
  unit: Unit,
  symbol: string,
  formula: FormulaId,
  hints: [string, string],
  mistakes: Mistake[] = [],
  extra: Partial<Highlight> = {},
): TutorStep {
  return {
    id,
    title,
    instruction,
    highlight: { lit, ...extra },
    answer: { kind: 'value', expected, unit, symbol, mistakes },
    hints: [hints[0], hints[1], `${symbol} = ${q(expected, unit)}`],
    formula,
    explanation: `${symbol} = ${q(expected, unit)}.`,
    latex: `\\mathrm{${symbol.replace(/ /g, '\\ ')}} = ${lq(expected, unit)}`,
    result: { name: symbol, value: expected },
  };
}

function choiceStep(id: string, title: string, instruction: string, lit: string[], options: string[], diag: string, formula: FormulaId): TutorStep {
  return {
    id,
    title,
    instruction,
    highlight: { lit },
    answer: { kind: 'choice', options, correct: 0, diagnostics: options.map((_, i) => (i === 0 ? null : diag)) },
    hints: ['Regarde à quels nœuds arrive chaque patte.', 'Série : un seul chemin, même courant. Parallèle : mêmes deux nœuds, même tension.', options[0]],
    formula,
    explanation: options[0],
    latex: `\\text{${options[0]}}`,
  };
}

const seriesOrParallel = (a: string, b: string, parallel: boolean, formula: FormulaId) =>
  choiceStep(
    'sp',
    'Série ou parallèle ?',
    `${a} et ${b} sont-elles en série ou en parallèle ?`,
    [a, b],
    parallel ? ['En parallèle : elles relient les deux mêmes nœuds', 'En série : le même courant les traverse'] : ['En série : le même courant les traverse', 'En parallèle : elles relient les deux mêmes nœuds'],
    'Suis le fil : partagent-elles leurs deux nœuds (parallèle) ou un seul, sans dérivation (série) ?',
    formula,
  );

type Builder = (v: V) => TutorStep[];

const REGISTRY: Record<string, Builder> = {
  'labo-04/4a/req_th': (v) => {
    const req = v('R1') + v('R2') + v('R3');
    return [
      choiceStep('sp', 'Série ou parallèle ?', 'Comment sont associées R1, R2 et R3 ?', ['R1', 'R2', 'R3'], ['En série : le même courant les traverse', 'En parallèle', 'Ni l’un ni l’autre'], 'Elles se suivent sur un seul chemin, sans dérivation.', 'serie'),
      vstep('req', 'Req', 'Calcule la résistance équivalente.', ['R1', 'R2', 'R3'], req, 'Ω', 'Req', 'serie', ['En série, les résistances s’additionnent.', 'Req = R1 + R2 + R3'], [
        { value: 1 / (1 / v('R1') + 1 / v('R2') + 1 / v('R3')), message: 'Tu as utilisé la formule du parallèle : en série, on additionne simplement.' },
      ]),
    ];
  },
  'labo-04/4b/req_th': (v) => [
    seriesOrParallel('R1', 'R2', true, 'parallele'),
    vstep('req', 'Req', 'Calcule la résistance équivalente des deux résistances.', ['R1', 'R2'], par(v('R1'), v('R2')), 'Ω', 'Req', 'parallele', ['En parallèle, Req est plus petite que la plus petite des deux.', 'Req = R1·R2/(R1 + R2)'], [
      { value: v('R1') + v('R2'), message: 'Tu as additionné les résistances au lieu d’appliquer la formule du parallèle.' },
    ], { merge: { components: ['R1', 'R2'], label: 'R1 ∥ R2' } }),
  ],
  'labo-04/4c/u2_th': (v) => {
    const I = v('E') / (v('R1') + v('R2'));
    return [
      vstep('i', 'Courant', 'Calcule le courant I qui traverse R1 et R2 (en série).', ['E', 'R1', 'R2'], I, 'A', 'I', 'ohm', ['Même courant dans R1 et R2 : la source voit R1 + R2.', 'I = E/(R1 + R2)'], [
        { value: v('E') / v('R2'), message: 'Le courant traverse R1 ET R2 : divise par R1 + R2.' },
      ]),
      vstep('u2', 'U2', 'Calcule la tension U2 aux bornes de R2.', ['R2'], v('R2') * I, 'V', 'U2', 'diviseur-tension', ['Loi d’Ohm sur R2 seule.', 'U2 = R2·I = E·R2/(R1 + R2)'], [
        { value: v('R1') * I, message: 'C’est la tension aux bornes de R1 : au numérateur du diviseur, mets R2.' },
      ]),
    ];
  },
  'labo-04/4d/i1_th': (v) => [
    choiceStep('tension', 'Tension de R1', 'Quelle tension a R1 à ses bornes ?', ['E', 'R1'], ['Toute la tension de la source : R1 est branchée directement sur E', 'La moitié de E', 'E·R1/(R1 + R2)'], 'R1 et R2 sont en parallèle sur la source : chacune reçoit toute la tension.', 'parallele'),
    vstep('i1', 'I1', 'Calcule le courant I1 dans R1.', ['R1'], v('E') / v('R1'), 'A', 'I1', 'ohm', ['Loi d’Ohm sur R1.', 'I1 = E/R1'], [
      { value: v('E') / (v('R1') + v('R2')), message: 'R1 et R2 ne sont pas en série : R1 reçoit toute la tension E.' },
    ]),
  ],
  'labo-04/4e/req_th': (v) => {
    const p = par(v('R1'), v('R2'));
    return [
      vstep('p', 'R1 ∥ R2', 'R1 et R2 sont en parallèle : calcule leur équivalente.', ['R1', 'R2'], p, 'Ω', 'R12', 'parallele', ['Mêmes deux nœuds : formule du parallèle.', 'R12 = R1·R2/(R1 + R2)'], [
        { value: v('R1') + v('R2'), message: 'R1 et R2 sont en parallèle : n’additionne pas, utilise R1·R2/(R1 + R2).' },
      ], { merge: { components: ['R1', 'R2'], label: 'R1 ∥ R2' } }),
      vstep('req', 'Req', 'Ajoute R3, en série avec ce groupe.', ['R3'], v('R3') + p, 'Ω', 'Req', 'serie', ['R3 est en série avec le groupe R1 ∥ R2 : tout le courant I la traverse.', 'Req = R3 + R12'], [
        { value: v('R1') + v('R2') + v('R3'), message: 'Tu as tout additionné : R1 et R2 sont en parallèle.' },
      ], { merge: { components: ['R1', 'R2', 'R3'], label: 'Req' } }),
    ];
  },
  'labo-06/6a/i_th': (v) => {
    const sumR = v('R1') + v('R2') + v('R3');
    const sumE = v('E1') - v('E2');
    return [
      {
        id: 'ohmgen',
        title: 'Loi d’Ohm généralisée',
        instruction: 'Une seule maille : écris la loi d’Ohm généralisée avec le courant I (sens de la flèche). Clique sur les composants pour insérer leurs valeurs.',
        highlight: { mesh: { components: ['E1', 'R1', 'R2', 'E2', 'R3'], clockwise: true, label: 'M' }, arrows: true },
        answer: { kind: 'equation', expected: { c: { I: -sumR }, sources: [{ name: 'E1', value: v('E1') }, { name: 'E2', value: -v('E2') }] }, vars: ['I'], template: { left: [null], right: ['I'] } },
        hints: ['Σ E (avec signe) = (Σ R)·I. Les deux sources sont en opposition.', 'E1 − E2 = (R1 + R2 + R3)·I', `${q(sumE)} = ${q(sumR)}·I`],
        formula: 'mailles',
        explanation: 'Les f.é.m. en opposition se soustraient ; les résistances en série s’additionnent.',
        latex: `${v('E1')} - ${v('E2')} = ${sumR}\\,I`,
      },
      vstep('i', 'Courant', 'Calcule I.', ['R1', 'R2', 'R3'], sumE / sumR, 'A', 'I', 'ohm', ['Divise la somme des f.é.m. par la somme des résistances.', 'I = (E1 − E2)/(R1 + R2 + R3)'], [
        { value: (v('E1') + v('E2')) / sumR, message: 'Les sources sont en opposition : leurs f.é.m. se soustraient.' },
      ]),
    ];
  },
  'labo-09/9a/pmax': (v) => {
    const I = v('E') / (2 * v('r'));
    return [
      vstep('i', 'Courant', 'À la puissance maximale, X = r. Calcule le courant.', ['E', 'r', 'X'], I, 'A', 'I', 'ohm', ['La source voit r + X = 2r.', 'I = E/(2r)'], [{ value: v('E') / v('r'), message: 'Avec X = r, la résistance totale vaut 2r.' }]),
      vstep('p', 'Puissance', 'Calcule la puissance reçue par X.', ['X'], v('r') * I * I, 'W', 'Pmax', 'puissance', ['P = R·I² dans la charge (X = r).', 'Pmax = r·I² = E²/(4r)'], [{ value: v('E') * I, message: 'E·I est la puissance fournie par la source : la charge n’en reçoit que la moitié.' }]),
    ];
  },
  'labo-10/10b/eth_th': (v) => {
    const I0 = (v('E1') - v('E2')) / (v('R1') + v('R2'));
    return [
      vstep('i0', 'Courant de boucle', 'Charge retirée : il reste une boucle E1, R1, R2, E2. Calcule son courant I0 (de E1 vers E2).', ['E1', 'R1', 'R2', 'E2'], I0, 'A', 'I0', 'mailles', ['Les deux sources sont tête-bêche dans la boucle.', 'I0 = (E1 − E2)/(R1 + R2)'], [
        { value: (v('E1') + v('E2')) / (v('R1') + v('R2')), message: 'Signe des sources : dans la boucle, E1 et E2 s’opposent.' },
      ], { hidden: ['R3'], mesh: { components: ['E1', 'R1', 'R2', 'E2'], clockwise: true, label: 'boucle' } }),
      vstep('eth', 'ETH', 'Calcule ETH = UAB à vide.', ['E1', 'R1'], v('E1') - v('R1') * I0, 'V', 'ETH', 'thevenin', ['Pars de B, monte par E1 puis descends la chute dans R1.', 'ETH = E1 − R1·I0'], [
        { value: v('E1') + v('R1') * I0, message: 'Dans le sens du courant, la tension baisse dans R1 : retranche R1·I0.' },
      ], { hidden: ['R3'] }),
    ];
  },
  'labo-10/10c/rth_th': (v) => [
    vstep('rth', 'RTH', 'Sources remplacées par des fils : R1 et R2 relient A à B. Calcule RTH.', ['R1', 'R2'], par(v('R1'), v('R2')), 'Ω', 'RTH', 'parallele', ['R1 et R2 sont en parallèle entre A et B.', 'RTH = R1·R2/(R1 + R2)'], [
      { value: v('R1') + v('R2'), message: 'R1 et R2 sont en parallèle : utilise la formule du parallèle, pas la somme.' },
    ], { merge: { components: ['R1', 'R2'], label: 'R1 ∥ R2' } }),
  ],
  'labo-10/10f/eth': (v) => {
    const I = v('E') / (v('R1') + v('R2'));
    return [
      vstep('i', 'Courant à vide', 'Charge retirée : calcule le courant dans R1 et R2 (en série).', ['E', 'R1', 'R2'], I, 'A', 'I', 'ohm', ['À vide, R1 et R2 sont en série.', 'I = E/(R1 + R2)'], [], { hidden: ['R3'] }),
      vstep('eth', 'ETH', 'Calcule ETH, la tension à vide aux bornes de R2.', ['R2'], v('R2') * I, 'V', 'ETH', 'diviseur-tension', ['Diviseur de tension.', 'ETH = E·R2/(R1 + R2)'], [{ value: v('R1') * I, message: 'Au numérateur : R2, la résistance aux bornes de laquelle on mesure.' }], { hidden: ['R3'] }),
    ];
  },
  'labo-10/10f/rth': (v) => [
    vstep('rth', 'RTH', 'Source remplacée par un fil, charge retirée : calcule RTH vue de A et B.', ['R1', 'R2'], par(v('R1'), v('R2')), 'Ω', 'RTH', 'parallele', ['Source éteinte : R1 et R2 relient toutes deux A à B.', 'RTH = R1·R2/(R1 + R2)'], [
      { value: v('R1') + v('R2'), message: 'R1 et R2 sont en parallèle vues de A et B : utilise la formule du parallèle.' },
    ], { hidden: ['R3'], wired: ['E'], merge: { components: ['R1', 'R2'], label: 'R1 ∥ R2' } }),
  ],
  'labo-10/10f/uc_th': (v) => {
    const eth = (v('E') * v('R2')) / (v('R1') + v('R2'));
    const rth = par(v('R1'), v('R2'));
    const I = eth / (rth + v('R3'));
    return [
      vstep('eth', 'ETH', 'Rappel : calcule ETH du diviseur.', ['E', 'R1', 'R2'], eth, 'V', 'ETH', 'diviseur-tension', ['Diviseur de tension à vide.', 'ETH = E·R2/(R1 + R2)'], [], { hidden: ['R3'] }),
      vstep('rth', 'RTH', 'Rappel : calcule RTH.', ['R1', 'R2'], rth, 'Ω', 'RTH', 'parallele', ['Source éteinte : parallèle.', 'RTH = R1·R2/(R1 + R2)'], [{ value: v('R1') + v('R2'), message: 'Parallèle, pas série.' }], { hidden: ['R3'], wired: ['E'] }),
      vstep('i', 'Courant de charge', 'Branche la charge sur le générateur de Thévenin : calcule le courant.', ['R3'], I, 'A', 'I', 'thevenin', ['Une seule maille : ETH, RTH, Rcharge.', 'I = ETH/(RTH + Rcharge)'], [{ value: eth / v('R3'), message: 'Tu as oublié RTH en série avec la charge.' }]),
      vstep('u', 'UAB', 'Calcule UAB aux bornes de la charge.', ['R3'], v('R3') * I, 'V', 'UAB', 'diviseur-tension', ['Loi d’Ohm sur la charge.', 'UAB = Rcharge·I = ETH·Rcharge/(RTH + Rcharge)'], [{ value: rth * I, message: 'C’est la chute dans RTH : on veut la tension aux bornes de la charge.' }]),
    ];
  },
  'labo-10/10f/rmax': (v) => [
    vstep('rmax', 'Rcharge optimale', 'Quelle valeur de Rcharge reçoit la puissance maximale ?', ['R3'], par(v('R1'), v('R2')), 'Ω', 'Rcharge', 'puissance', ['Transfert maximal : la charge est égale à la résistance interne du générateur.', 'Rcharge = RTH'], [
      { value: v('R3'), message: 'C’est la charge actuelle ; la puissance est maximale quand Rcharge = RTH.' },
    ]),
  ],
};

export const labTutorKey = (labId: string, manipId: string, questionId: string) => `${labId}/${manipId}/${questionId}`;

export function hasLabTutor(labId: string, manipId: string, questionId: string): boolean {
  return labTutorKey(labId, manipId, questionId) in REGISTRY;
}

export const LAB_TUTOR_KEYS = Object.keys(REGISTRY);

/** Session du tuteur pour une question de calcul d'un labo, ou null si elle n'en a pas. */
export function labSession(lab: Lab, manip: Manipulation, questionId: string): TutorSession | null {
  const build = REGISTRY[labTutorKey(lab.id, manip.id, questionId)];
  if (!build) return null;
  const values = new Map(manip.schema.components.map((c) => [c.id, c.value ?? NaN]));
  const v: V = (id) => {
    const x = values.get(id);
    if (x === undefined || Number.isNaN(x)) throw new Error(`${lab.id}/${manip.id} : valeur de ${id} inconnue`);
    return x;
  };
  const steps = build(v);
  const elements: TutorSession['elements'] = {};
  for (const c of manip.schema.components) {
    if (c.value === undefined) continue;
    const unit: Unit = c.type === 'dc-source' || c.type === 'battery' ? 'V' : 'Ω';
    elements[c.id] = { text: String(c.value), latex: lq(c.value, unit) };
  }
  const q0 = manip.questions.find((x) => x.id === questionId);
  const last = steps[steps.length - 1];
  const res = last.result as { name: string; value: number };
  const unit = last.answer.kind === 'value' ? last.answer.unit : 'V';
  return {
    id: labTutorKey(lab.id, manip.id, questionId),
    title: `${manip.title} — ${q0?.prompt ?? questionId}`,
    method: 'labo',
    schema: manip.schema,
    steps,
    elements,
    variables: steps.some((s) => s.answer.kind === 'equation') ? ['I'] : [],
    final: [{ name: res.name, value: res.value, unit }],
  };
}
