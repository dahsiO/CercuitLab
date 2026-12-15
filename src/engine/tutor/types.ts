/** Types du tuteur de calcul pas à pas. */

import type { Schema } from '../experiment';
import type { ExpectedEquation, Mistake } from './checker';

export type TutorMethod = 'kirchhoff' | 'superposition' | 'thevenin' | 'millman' | 'labo';

export type FormulaId =
  | 'ohm'
  | 'noeuds'
  | 'mailles'
  | 'serie'
  | 'parallele'
  | 'diviseur-tension'
  | 'diviseur-courant'
  | 'superposition'
  | 'thevenin'
  | 'millman'
  | 'puissance';

/** Ce que le schéma met en évidence pendant une étape. */
export interface Highlight {
  /** Composants allumés. */
  lit?: string[];
  /** Sources remplacées par un fil (animation source → fil). */
  wired?: string[];
  /** Composants retirés du circuit (charge enlevée). */
  hidden?: string[];
  /** Maille parcourue : composants, sens et nom (flèche animée). */
  mesh?: { components: string[]; clockwise: boolean; label: string };
  /** Regroupement série / parallèle (animation de fusion). */
  merge?: { components: string[]; label: string };
  /** Mettre en avant les flèches de courant. */
  arrows?: boolean;
}

export type Unit = 'A' | 'V' | 'Ω' | 'W' | 'S';

/** Partie d'une équation à trous : un coefficient devant une variable, ou une constante (variable null). */
export interface Template {
  left: (string | null)[];
  right: (string | null)[];
}

export type StepAnswer =
  | { kind: 'equation'; expected: ExpectedEquation; vars: string[]; template: Template }
  | { kind: 'value'; expected: number; unit: Unit; symbol: string; mistakes: Mistake[]; absTol?: number }
  | { kind: 'choice'; options: string[]; correct: number; diagnostics: (string | null)[] };

export interface TutorStep {
  id: string;
  /** Titre court (frise des étapes). */
  title: string;
  /** Consigne. */
  instruction: string;
  highlight: Highlight;
  answer: StepAnswer;
  /** Trois niveaux d'aide : piste, formule, étape résolue. */
  hints: [string, string, string];
  /** Aide de niveau 3 : explication terme par terme (signe de chaque terme). Texte avec « $…$ » en KaTeX. */
  details?: string[];
  formula?: FormulaId;
  /** Explication montrée après une bonne réponse. */
  explanation: string;
  /** Réponse attendue en LaTeX (tableau des équations, récapitulatif, aide niveau 3). */
  latex: string;
  /** Valeur produite par l'étape (pour enchaîner les suivantes). */
  result?: { name: string; value: number };
}

export interface TutorSession {
  id: string;
  title: string;
  method: TutorMethod;
  schema: Schema;
  steps: TutorStep[];
  /** Valeurs des composants cliquables : id → terme inséré (LaTeX + texte). */
  elements: Record<string, { text: string; latex: string }>;
  /** Variables utilisables (i1, i2, i3…). */
  variables: string[];
  /** Résultat final attendu (pour le récapitulatif). */
  final: { name: string; value: number; unit: Unit }[];
}
