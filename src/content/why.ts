/**
 * « Pourquoi ? » : les règles du labo expliquées (3 à 5 lignes + un mini-schéma).
 * Contenu centralisé, réutilisé par les boutons « Pourquoi ? » (énoncé, multimètre),
 * les explications après une erreur, les questions du carnet et la fiche « Règles d'or ».
 */

export type WhyId =
  | 'voltmetre-parallele'
  | 'amperemetre-serie'
  | 'ohmmetre-hors-tension'
  | 'circuit-ouvert'
  | 'alim-eteinte'
  | 'limite-courant'
  | 'calibre';

export interface WhyTopic {
  id: WhyId;
  /** Règle d'or, en une phrase. */
  rule: string;
  title: string;
  /** Explication courte (3 à 5 lignes). */
  lines: string[];
  /** Ce qui se passe si on ne respecte pas la règle. */
  mistake: string;
}

export const WHY: Record<WhyId, WhyTopic> = {
  'voltmetre-parallele': {
    id: 'voltmetre-parallele',
    rule: 'Le voltmètre se branche en parallèle, aux bornes du dipôle.',
    title: 'Pourquoi le voltmètre se branche-t-il en parallèle ?',
    lines: [
      'Une tension est une différence de potentiel entre DEUX points : on pose une pointe de chaque côté du dipôle.',
      'Le voltmètre a une résistance interne très grande (≈ 10 MΩ pour le Fluke) : il ne prélève presque aucun courant.',
      'Il ne perturbe donc pas le circuit qu’il observe : la mesure est fidèle.',
    ],
    mistake: 'En série, il bloquerait le courant (10 MΩ dans la boucle) : la lampe s’éteint et il affiche ≈ la tension de la source.',
  },
  'amperemetre-serie': {
    id: 'amperemetre-serie',
    rule: 'L’ampèremètre se branche en série : on ouvre le circuit pour l’insérer.',
    title: 'Pourquoi l’ampèremètre se branche-t-il en série ?',
    lines: [
      'Le courant doit TRAVERSER l’appareil pour être mesuré : on ouvre la branche et on insère l’ampèremètre (bornes A et COM).',
      'Sa résistance interne est quasi nulle, pour ne pas freiner le courant qu’il mesure.',
      'C’est aussi pour ça qu’il est dangereux ailleurs : il se comporte comme un simple fil.',
    ],
    mistake:
      'En parallèle, c’est un court-circuit : courant énorme, fusible de l’appareil grillé, et l’alimentation passe en limitation de courant (voyant CC).',
  },
  'ohmmetre-hors-tension': {
    id: 'ohmmetre-hors-tension',
    rule: 'On mesure une résistance hors tension, composant isolé (au moins une patte débranchée).',
    title: 'Pourquoi l’ohmmètre exige-t-il un composant hors tension et isolé ?',
    lines: [
      'L’ohmmètre injecte son propre petit courant dans le composant et en déduit R = U / I.',
      'Une source externe ajoute son courant au sien : la mesure est fausse (ERR) et l’appareil peut être endommagé.',
      'Si le composant reste câblé, l’ohmmètre mesure aussi tout ce qui est en parallèle : on débranche au moins une patte.',
    ],
    mistake: 'Sous tension : ERR. Composant encore câblé : on lit la résistance équivalente de tout le réseau, pas celle du composant.',
  },
  'circuit-ouvert': {
    id: 'circuit-ouvert',
    rule: 'Le courant ne circule que dans une boucle fermée.',
    title: 'Circuit ouvert, circuit fermé',
    lines: [
      'Un courant a besoin d’une boucle fermée, de la borne + à la borne − de la source.',
      'Circuit ouvert (interrupteur ouvert, câble manquant, ampoule dévissée) : le courant est nul PARTOUT dans la boucle.',
      'Avec I = 0, la tension aux bornes des résistances est nulle (U = R·I) : toute la tension de la source se retrouve sur l’ouverture.',
    ],
    mistake: 'Piège : aux bornes d’un interrupteur ouvert, on mesure la tension de la source… alors qu’aucun courant ne passe.',
  },
  'alim-eteinte': {
    id: 'alim-eteinte',
    rule: 'On câble alimentation éteinte, on fait vérifier, puis on allume.',
    title: 'Pourquoi câbler alimentation éteinte ?',
    lines: [
      'Pendant le câblage, une fiche peut toucher la mauvaise borne : sous tension, c’est le court-circuit immédiat.',
      'On ne change ni de mode ni de calibre sous tension, surtout avec l’appareil en série : on passerait un instant par un mauvais réglage.',
      'On fait vérifier le montage AVANT d’allumer : une erreur coûte un câble à déplacer, pas un fusible.',
    ],
    mistake: 'Recâbler sous tension : court-circuit accidentel, fusible grillé, composant abîmé.',
  },
  'limite-courant': {
    id: 'limite-courant',
    rule: 'On règle la limite de courant de l’alimentation avant d’allumer.',
    title: 'À quoi sert la limite de courant (CC) ?',
    lines: [
      'La Topward ne débite jamais plus que la limite réglée : elle protège le montage et elle-même en cas d’erreur.',
      'Voyant CV (tension constante) : fonctionnement normal, la tension affichée est celle réglée.',
      'Voyant CC (courant constant) : la limite est atteinte, la tension chute. C’est le signe d’un court-circuit ou d’une charge trop gourmande.',
    ],
    mistake: 'Sans limite adaptée, une erreur de câblage fait passer un courant énorme : fusibles, résistances et ampoules grillent.',
  },
  calibre: {
    id: 'calibre',
    rule: 'On commence par le plus grand calibre, puis on descend.',
    title: 'Pourquoi commencer par le plus grand calibre ?',
    lines: [
      'Avant la mesure, on ne connaît pas l’ordre de grandeur : le plus grand calibre ne sature jamais.',
      'On descend ensuite calibre par calibre pour gagner en précision (plus de chiffres significatifs).',
      'Le bon calibre est le plus petit qui ne sature pas (pas de « OL », aiguille pas en butée).',
    ],
    mistake: 'Un calibre trop petit : affichage OL, aiguille en butée, et en ampèremètre le fusible grille.',
  },
};

export const WHY_ORDER: WhyId[] = [
  'alim-eteinte',
  'voltmetre-parallele',
  'amperemetre-serie',
  'ohmmetre-hors-tension',
  'circuit-ouvert',
  'calibre',
  'limite-courant',
];

/** Sujets « Pourquoi ? » liés à une consigne d'énoncé (détection par mots-clés). */
export function whyTopicsFor(text: string): WhyId[] {
  const t = text.toLowerCase();
  const out: WhyId[] = [];
  const add = (id: WhyId) => {
    if (!out.includes(id)) out.push(id);
  };
  if (/voltmètre|tension (aux bornes|u)|mesure (la |les )?tension|mesure u\b/.test(t)) add('voltmetre-parallele');
  if (/ampèremètre|mesure (le |les )?courant|mesure i\b|courant i\b/.test(t)) add('amperemetre-serie');
  if (/ohmmètre|mode ω|résistance à froid|sans (aucune )?source|source coupée|sources coupées|à l’ohmmètre|à l'ohmmètre/.test(t)) add('ohmmetre-hors-tension');
  if (/interrupteur (est )?ouvert|k ouvert|dévisse/.test(t)) add('circuit-ouvert');
  if (/fais vérifier|vérifier le montage|allume|sortie éteinte|court-circuite jamais/.test(t)) add('alim-eteinte');
  if (/calibre/.test(t)) add('calibre');
  if (/limit|\bcc\b/.test(t)) add('limite-courant');
  return out;
}

/** Sujet « Pourquoi ? » d'un mode du multimètre. */
export const WHY_FOR_MODE: Record<'V' | 'A' | 'ohm', WhyId> = {
  V: 'voltmetre-parallele',
  A: 'amperemetre-serie',
  ohm: 'ohmmetre-hors-tension',
};
