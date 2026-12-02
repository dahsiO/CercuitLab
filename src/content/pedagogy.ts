/**
 * Questions de compréhension « pourquoi » ajoutées aux carnets, et prédictions
 * « Prédis avant de mesurer ». Contenu en français, relié aux sujets de `why.ts`.
 */

import type { QcmQuestion } from '../engine/experiment';
import type { WhyId } from './why';

/** Question « pourquoi » du carnet : QCM dont l'explication s'affiche toujours après validation. */
export type WhyQuestion = QcmQuestion & { why: WhyId };

const q = (id: string, prompt: string, choices: string[], answer: number, explanation: string, why: WhyId): WhyQuestion => ({
  id: `why-${id}`,
  type: 'qcm',
  prompt,
  choices,
  answer,
  explanation,
  why,
});

/** Questions ajoutées à la fin du carnet de chaque manipulation (`labId/manipId`). */
export const WHY_QUESTIONS: Record<string, WhyQuestion[]> = {
  'labo-02/2b': [
    q(
      'ohm-isole',
      'Pourquoi as-tu mesuré les résistances débranchées, sans aucune source ?',
      [
        'Pour que la résistance refroidisse',
        'L’ohmmètre injecte son propre courant : une source fausserait la mesure, et ce qui est branché en parallèle serait mesuré aussi',
        'Parce que l’ohmmètre ne fonctionne qu’avec des piles neuves',
      ],
      1,
      'L’ohmmètre fait passer son propre petit courant et en déduit R = U/I. Une source externe fausse tout (ERR), et un composant resté câblé est mesuré avec tout ce qui est en parallèle.',
      'ohmmetre-hors-tension',
    ),
  ],
  'labo-02/2e': [
    q(
      'v-parallele',
      'Pourquoi le voltmètre se branche-t-il en parallèle sur l’ampoule ?',
      [
        'Une tension se mesure entre deux points ; sa très grande résistance interne ne prélève presque aucun courant',
        'Pour que le courant traverse le voltmètre',
        'Parce que la borne VΩ est rouge',
      ],
      0,
      'La tension est une différence de potentiel entre deux points : on pose une pointe de chaque côté. Avec ≈ 10 MΩ, le voltmètre ne perturbe pas le circuit.',
      'voltmetre-parallele',
    ),
    q(
      'a-serie',
      'Pourquoi a-t-il fallu ouvrir le circuit pour insérer l’ampèremètre ?',
      [
        'Pour éteindre l’ampoule pendant la mesure',
        'Pour que l’ampèremètre chauffe moins',
        'Le courant doit traverser l’appareil : on l’insère dans la boucle, en série',
      ],
      2,
      'L’ampèremètre compte le courant qui le TRAVERSE : il doit faire partie de la boucle. Sa résistance quasi nulle ne freine pas le courant.',
      'amperemetre-serie',
    ),
  ],
  'labo-03/3a': [
    q(
      'alim-off',
      'Pourquoi câble-t-on avec l’alimentation éteinte ?',
      [
        'Pour économiser l’électricité',
        'Une fiche mal placée sous tension peut provoquer un court-circuit : on câble éteint, on fait vérifier, puis on allume',
        'Parce que les câbles ne conduisent pas quand la source est allumée',
      ],
      1,
      'Pendant le câblage, une erreur est vite arrivée. Éteinte, elle ne coûte qu’un câble à déplacer ; allumée, c’est un court-circuit (fusible, composant grillé).',
      'alim-eteinte',
    ),
  ],
  'labo-03/3c': [
    q(
      'calibre',
      'Avant une mesure de courant inconnue, sur quel calibre commence-t-on ?',
      ['Le plus petit, pour avoir le plus de chiffres', 'N’importe lequel', 'Le plus grand, puis on descend tant que l’appareil ne sature pas'],
      2,
      'Le plus grand calibre ne sature jamais (pas de OL, pas de fusible grillé). On descend ensuite pour gagner en précision.',
      'calibre',
    ),
  ],
  'labo-04/4d': [
    q(
      'a-parallele',
      'Que se passerait-il si tu branchais l’ampèremètre en parallèle sur R1, source allumée ?',
      [
        'Il mesurerait le courant dans R1',
        'Il court-circuiterait R1 : courant énorme, fusible grillé, l’alimentation passe en CC',
        'Rien : un ampèremètre ne prélève pas de courant',
      ],
      1,
      'Un ampèremètre a une résistance quasi nulle : en parallèle, c’est un fil qui court-circuite R1. Le courant n’est plus limité que par l’alimentation (CC) et le fusible fond.',
      'amperemetre-serie',
    ),
  ],
  'labo-04/4a': [
    q(
      'req-sans-source',
      'Pourquoi mesure-t-on la résistance équivalente sans source branchée ?',
      [
        'Parce que l’ohmmètre fournit lui-même le courant de mesure : une source fausserait la lecture',
        'Parce que les résistances en série ne supportent pas la tension',
        'Pour que la résistance équivalente soit plus grande',
      ],
      0,
      'L’ohmmètre est sa propre source. Une autre source ajouterait son courant au sien : l’appareil afficherait ERR ou une valeur fausse.',
      'ohmmetre-hors-tension',
    ),
  ],
  'labo-05/5b': [
    q(
      'limite',
      'À quoi sert la limite de courant de la Topward (voyant CC) ?',
      [
        'À régler la luminosité',
        'À mesurer le courant avec précision',
        'À protéger le montage et l’alimentation : en cas d’erreur, le courant ne dépasse pas la limite',
      ],
      2,
      'Voyant CV : tout va bien, la tension est celle réglée. Voyant CC : la limite est atteinte et la tension chute, signe d’un court-circuit ou d’une charge trop gourmande.',
      'limite-courant',
    ),
  ],
};

export interface Prediction {
  /** `labId/manipId` */
  key: string;
  question: string;
  choices: string[];
  answer: number;
  /** Ce que l'expérience montre. */
  reality: string;
  explanation: string;
  topic?: WhyId;
  /** Question du carnet dont la réponse révèle la comparaison (mesure ou observation). */
  revealAfter?: string;
}

/** « Prédis avant de mesurer » : posée avant de pouvoir allumer la source. */
export const PREDICTIONS: Record<string, Prediction> = {
  'labo-01/1b': {
    key: 'labo-01/1b',
    question: 'Tu permutes la lampe et le potentiomètre (même réglage du curseur). La lampe brillera…',
    choices: ['plus fort', 'moins fort', 'pareil'],
    answer: 2,
    reality: 'La luminosité est identique.',
    explanation: 'Dans une boucle série, le même courant traverse tous les dipôles : l’ordre dans lequel on les place ne change rien.',
    revealAfter: 'perm',
  },
  'labo-01/1c': {
    key: 'labo-01/1c',
    question: 'Tu ajoutes une deuxième ampoule en série (même Uin, même réglage). Par rapport à l’ampoule seule de 1a, chacune brillera…',
    choices: ['plus fort', 'moins fort', 'pareil'],
    answer: 1,
    reality: 'Chaque ampoule brille moins fort.',
    explanation: 'Uin se partage entre le potentiomètre et deux ampoules au lieu d’une : le courant est plus faible et chaque filament moins chaud.',
    revealAfter: 'lum',
  },
  'labo-01/1d': {
    key: 'labo-01/1d',
    question: 'Deux ampoules en parallèle, en série avec le potentiomètre (même Uin). Par rapport à l’ampoule seule de 1a, chacune brillera…',
    choices: ['beaucoup plus fort', 'un peu moins fort', 'pas du tout'],
    answer: 1,
    reality: 'Chaque ampoule brille un peu moins fort, mais bien plus qu’en série.',
    explanation: 'Les deux ampoules ont la même tension. La source débite presque deux fois plus de courant, donc le potentiomètre « mange » plus de tension : il en reste un peu moins pour les ampoules.',
    revealAfter: 'lum',
  },
  'labo-03/3b': {
    key: 'labo-03/3b',
    question: 'Quand tu ouvriras l’interrupteur K, la tension mesurée aux bornes de K vaudra environ…',
    choices: ['0 V : il n’y a plus de courant', '11 V (en valeur absolue) : la tension de la source', '5,5 V : la moitié de la source'],
    answer: 1,
    reality: 'Aux bornes de K ouvert, on mesure ≈ 11 V en valeur absolue (UC1B2 ≈ −11 V), la tension de la source.',
    explanation: 'Plus de courant : U = R·I = 0 dans les résistances. Par la loi des mailles, toute la tension de la source se retrouve aux bornes de l’ouverture.',
    topic: 'circuit-ouvert',
    revealAfter: 'uk_o',
  },
  'labo-04/4c': {
    key: 'labo-04/4c',
    question: 'Diviseur E = 10 V, R1 = 1 kΩ, R2 = 100 Ω. La tension U2 aux bornes de R2 vaudra environ…',
    choices: ['0,9 V', '5 V', '9 V'],
    answer: 0,
    reality: 'U2 ≈ 0,9 V.',
    explanation: 'Le même courant traverse R1 et R2 : la tension se partage proportionnellement aux résistances. U2 = E·R2/(R1 + R2) = 10 × 100/1100 ≈ 0,91 V.',
    revealAfter: 'u2',
  },
  'labo-04/4d': {
    key: 'labo-04/4d',
    question: 'R1 = 1 kΩ et R2 = 2,2 kΩ en parallèle. Le courant total débité par la source, comparé au courant dans R1, sera…',
    choices: ['plus petit', 'égal', 'plus grand'],
    answer: 2,
    reality: 'Le courant total est plus grand que I1 : I = I1 + I2.',
    explanation: 'Au nœud, le courant de la source se partage entre les deux branches (loi des nœuds) : chaque branche n’en reçoit qu’une partie.',
    revealAfter: 'i1',
  },
};

/** Nombre de bonnes réponses du premier coup (questions « pourquoi » et prédictions) pour la compétence « Comprendre ». */
export const UNDERSTAND_REQUIRED = 5;
/** …dans au moins ce nombre de labos différents. */
export const UNDERSTAND_LABS = 3;
