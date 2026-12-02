/**
 * Types décrivant une expérience (un « labo ») : schéma attendu, consignes,
 * questions. Les fichiers JSON de `src/levels/` respectent ces types.
 */

import type { PartType } from './catalog';
import type { Genre, InstrumentModelId } from './instruments';
import type { BenchPart, Cable } from './bench';
import type { BenchConstraint } from './constraints';

export type SchemaComponentType =
  | 'dc-source'
  | 'battery'
  | 'resistor'
  | 'potentiometer'
  | 'bulb'
  | 'switch'
  | 'ammeter'
  | 'voltmeter';

export interface SchemaComponent {
  id: string;
  type: SchemaComponentType;
  /** Valeur nominale : Ω (résistance, potentiomètre), V (source, indicatif). */
  value?: number;
  /**
   * Nœuds des bornes :
   * - dc-source / battery : [+, −]
   * - ammeter : [entrée (A ou +), COM] ; voltmeter : [+, COM]
   * - potentiometer : [a, curseur, b] (null = borne non utilisée)
   * - autres : [a, b]
   */
  nodes: (string | null)[];
  label?: string;
}

/* --------------------------- Dessin du schéma ---------------------------- */

export type Point = [number, number];

export interface SchemaSymbol {
  /** Id du composant du schéma. */
  ref: string;
  /** Extrémités du symbole (bornes 1 et 2 dans l'ordre de `nodes`, hors curseur). */
  from: Point;
  to: Point;
  /** Point où arrive le curseur d'un potentiomètre. */
  wiper?: Point;
  /** Position imposée de l'étiquette (sinon placement automatique). */
  labelAt?: Point;
  labelAnchor?: 'start' | 'middle' | 'end';
  /** Rotation de l'étiquette en degrés (composant en diagonale). */
  labelRotate?: number;
}

export interface SchemaDrawing {
  width: number;
  height: number;
  symbols: SchemaSymbol[];
  /** Fils : polylignes [x1, y1, x2, y2, …]. */
  wires: number[][];
  /** Points de jonction (nœuds) dessinés en gros points. */
  dots?: Point[];
  labels?: { text: string; at: Point }[];
  /** Symboles de masse : [x, y] (vers le bas) ou [x, y, angle en degrés]. */
  grounds?: (Point | [number, number, number])[];
  /** Flèches de courant (sens conventionnel choisi par l'énoncé) ; `dir` peut être un angle en degrés (0 = vers la droite). */
  arrows?: { at: Point; dir: 'up' | 'down' | 'left' | 'right' | number; label: string; labelAt?: Point }[];
  /** 'cours' : dessin des figures du cours (étiquettes = valeurs seules). */
  style?: 'cours';
}

export interface Schema {
  components: SchemaComponent[];
  /**
   * Alias de nœuds : deux étiquettes reliées par un simple fil désignent le même
   * nœud électrique (ex. { "B": "A" } pour mesurer U_AB = 0).
   */
  aliases?: Record<string, string>;
  drawing?: SchemaDrawing;
}

/* ------------------------------ Questions -------------------------------- */

export type Quantity =
  | { kind: 'voltage-across'; component: string }
  | { kind: 'voltage-between'; nodes: [string, string] }
  | { kind: 'current-through'; component: string }
  | { kind: 'resistance-of'; component: string }
  | { kind: 'resistance-between'; nodes: [string, string] }
  /** Calibre (pleine échelle) de l'ampèremètre branché, aux bornes duquel un voltmètre est placé. */
  | { kind: 'meter-range' }
  /** Résistance interne r = U/I de cet ampèremètre (voltmètre à ses bornes). */
  | { kind: 'meter-resistance' };

export type BaseUnit = 'V' | 'A' | 'Ω';

export type CompetenceId = 'courant' | 'tension' | 'resistance' | 'montage' | 'comprendre';

interface QuestionBase {
  id: string;
  prompt: string;
  hint?: string;
}

export interface MeasureQuestion extends QuestionBase {
  type: 'measure';
  quantity: Quantity;
  unit: BaseUnit;
  /** Appareil imposé (genre ou modèles). */
  genre?: Genre;
  instruments?: InstrumentModelId[];
  /** Valeur cible à atteindre (ex. régler le potentiomètre à 30 Ω), tolérance absolue en SI. */
  target?: { value: number; tolerance: number };
  /** État imposé d'un composant au moment de la mesure (interrupteur ouvert, ampoule dévissée…). */
  requires?: { component: string; state: 'open' | 'closed' | 'unscrewed' | 'screwed' };
  /**
   * Le signe compte : courant compté positivement de nodes[0] vers nodes[1] du
   * composant (sens de la flèche), tension U = V(nœud 1) − V(nœud 2).
   */
  signed?: boolean;
}

export interface SeriesAxis {
  label: string;
  symbol: string;
  quantity: Quantity;
  unit: BaseUnit;
}

export interface SeriesQuestion extends QuestionBase {
  type: 'series';
  x: SeriesAxis;
  y: SeriesAxis;
  minPoints: number;
  /**
   * 'slope' : le joueur donne la pente de la droite de régression ;
   * 'maximum' : il donne l'abscisse (tracée) du point où la grandeur tracée est maximale.
   */
  analysis: 'slope' | 'none' | 'maximum';
  /**
   * 'power' : x = I et y = U sont mesurés, on trace P = U·I en fonction de la
   * charge X = U/I (adaptation d'impédance).
   */
  transform?: 'power';
  /** Axe des abscisses en échelle logarithmique. */
  logX?: boolean;
  slopeUnit?: string;
  slopePrompt?: string;
}

/** « Capture » d'une plaque expérimentale (QCM du labo 0) : résistances et câbles entre bornes p1…p8. */
export interface PlateFigure {
  resistors: { label: string; holes: [string, string] }[];
  cables?: { holes: [string, string]; color?: 'red' | 'black' | 'blue' }[];
}

export interface QcmQuestion extends QuestionBase {
  type: 'qcm';
  choices: string[];
  answer: number;
  explanation: string;
  figure?: PlateFigure;
  /** Question « pourquoi » (sujet de `content/why.ts`) : l'explication s'affiche toujours après validation. */
  why?: string;
}

/**
 * Les identifiants de mesures (`of`, `numerator`…) désignent une question de la
 * même manipulation (`u1`) ou d'une autre manipulation du labo (`5a/i1`).
 */
export type NumericExpectation =
  | { kind: 'constant'; value: number }
  /** Précision relative ΔX/X̄ (en %) d'une mesure saisie. */
  | { kind: 'relative-precision'; of: string }
  /** Quotient de deux mesures saisies (ex. R = U / I). */
  | { kind: 'quotient'; numerator: string; denominator: string }
  /** Produit de deux mesures saisies (ex. P = U·I). */
  | { kind: 'product'; a: string; b: string }
  /** Pente de la régression d'une série (multipliée par `scale`, ex. −1 pour r = −pente). */
  | { kind: 'slope'; of: string; scale?: number }
  /** Résistance interne d'une source : r = (E − U) / I. */
  | { kind: 'internal-resistance'; emf: string; voltage: string; current: string }
  /**
   * Somme algébrique de mesures (lois de Kirchhoff, superposition). Tolérance
   * absolue = somme des ΔX. `zero` : la somme doit être compatible avec 0.
   */
  | { kind: 'sum'; terms: { of: string; sign: 1 | -1 }[]; zero?: boolean }
  /** Reprend une mesure déjà validée (ex. RTH pour la charge optimale). */
  | { kind: 'measured'; of: string }
  /** Température du filament à partir de U, I (chaud) et R0 (à froid). */
  | { kind: 'filament-temperature'; voltage: string; current: string; coldResistance: string };

export interface NumericQuestion extends QuestionBase {
  type: 'numeric';
  /** Unité attendue (texte libre, ex. "Ω", "%", "°C"). */
  unit: string;
  expected: NumericExpectation;
  /** Tolérance relative (0,05 = 5 %). */
  tolerance: number;
  explanation?: string;
}

export type Question = MeasureQuestion | SeriesQuestion | QcmQuestion | NumericQuestion;

export interface Manipulation {
  id: string;
  title: string;
  instructions: string[];
  schema: Schema;
  /** Faut-il faire vérifier le montage avant d'allumer la source ? */
  requiresVerification: boolean;
  questions: Question[];
  notes?: string[];
  /** Mode réaliste imposé pour cette manipulation. */
  forceRealistic?: boolean;
  /** Emplacements imposés sur la plaque pour l'aide au montage : résistance → [borne de a, borne de b]. */
  plateLayout?: Record<string, [string, string]>;
  /** Défi : monter avec le moins de câbles possible (score affiché à la vérification). */
  challenge?: 'min-cables';
  /** Paillasse déjà câblée au premier chargement (labo « Dépannage » : montage avec une panne). */
  initialBench?: { parts: BenchPart[]; cables: Cable[] };
  /** Contraintes de paillasse vérifiées en plus de la topologie (ex. 0d : bornes partagées ou non). */
  constraints?: BenchConstraint[];
}

export interface Lab {
  id: string;
  number: number;
  title: string;
  status: 'playable' | 'coming-soon';
  summary: string;
  objectives: string[];
  /** Matériel conseillé (mis en avant dans l'armoire). */
  equipment: PartType[];
  /** Mode réaliste imposé (résistances internes des appareils). */
  forceRealistic?: boolean;
  /** Affichage des nœuds activé par défaut (tutoriel de la plaque). */
  showNodes?: boolean;
  manipulations: Manipulation[];
}
