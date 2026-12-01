/**
 * Catalogue du matériel de l'armoire : géométrie (bornes), cartes d'identité,
 * valeurs E12 et code couleur des résistances.
 */

import { INSTRUMENTS, type IdentityCard, type InstrumentModelId } from './instruments';
import { hashString, mulberry32 } from './rng';

export type ComponentPartType =
  | 'topward'
  | 'grey-supply'
  | 'battery'
  | 'resistor'
  | 'pot55'
  | 'pot2k2'
  | 'rheostat'
  | 'bulb'
  | 'switch'
  | 'bornier';

export type PartType = ComponentPartType | InstrumentModelId;

export type Category = 'sources' | 'composants' | 'appareils' | 'accessoires';

export interface TerminalDef {
  id: string;
  label: string;
  /** Position locale (pièce centrée en 0,0, non tournée). */
  x: number;
  y: number;
  color: 'red' | 'black' | 'yellow' | 'green' | 'grey';
}

export interface PartSpec {
  type: PartType;
  name: string;
  category: Category;
  width: number;
  height: number;
  terminals: TerminalDef[];
  card: IdentityCard;
}

const card = (nom: string, genre: IdentityCard['genre'], grandeurs: string[], calibres: string[], commentaires: string[], resistanceInterne: string[] = []): IdentityCard => ({
  nom,
  genre,
  grandeurs,
  calibres,
  resistanceInterne,
  commentaires,
});

const instrumentSpec = (model: InstrumentModelId, width: number, height: number, terminals: TerminalDef[]): PartSpec => ({
  type: model,
  name: INSTRUMENTS[model].name,
  category: 'appareils',
  width,
  height,
  terminals,
  card: INSTRUMENTS[model].card,
});

export const PART_SPECS: Record<PartType, PartSpec> = {
  topward: {
    type: 'topward',
    name: 'Alimentation Topward',
    category: 'sources',
    width: 200,
    height: 120,
    terminals: [
      { id: '+', label: '+', x: 30, y: 42, color: 'red' },
      { id: '−', label: '−', x: 60, y: 42, color: 'black' },
      { id: 'terre', label: '⏚', x: 88, y: 42, color: 'green' },
    ],
    card: card(
      'Alimentation Topward',
      'Digital',
      ['Fournit une tension continue réglable', 'Affiche la tension et le courant débités'],
      ['0 – 30 V', 'Limitation de courant réglable 0 – 3 A'],
      [
        'Toujours faire vérifier le montage avant d’allumer la sortie.',
        'Si le courant atteint la limite, l’alimentation passe en mode CC (courant constant) et la tension chute.',
        'La borne verte est la terre ; elle n’est pas reliée au − en interne.',
      ],
      ['≈ 0 Ω (source quasi idéale tant que la limite n’est pas atteinte)'],
    ),
  },
  'grey-supply': {
    type: 'grey-supply',
    name: 'Alimentation grise',
    category: 'sources',
    width: 170,
    height: 120,
    terminals: [
      { id: '+', label: '+', x: 40, y: 42, color: 'red' },
      { id: '−', label: '−', x: 70, y: 42, color: 'black' },
    ],
    card: card(
      'Alimentation grise',
      'Analogique',
      ['Tension continue réglable', 'Tension et courant indiqués par des aiguilles'],
      ['0 – 30 V', 'Courant limité à 1 A'],
      ['Deuxième source pour les circuits à deux sources.', 'Les cadrans à aiguilles ne servent qu’à surveiller : on mesure avec un multimètre.'],
    ),
  },
  battery: {
    type: 'battery',
    name: 'Bornier à pile LR20',
    category: 'sources',
    width: 110,
    height: 44,
    terminals: [
      { id: '+', label: '+', x: 55, y: 0, color: 'red' },
      { id: '−', label: '−', x: -55, y: 0, color: 'black' },
    ],
    card: card(
      'Pile 1,5 V LR20 sur bornier',
      'Analogique',
      ['Source réelle : f.é.m. E et résistance interne r'],
      ['E nominale 1,5 V'],
      [
        'Chaque pile est différente : f.é.m. entre 1,40 et 1,60 V, certaines un peu déchargées.',
        'Résistance interne entre 0,2 et 1 Ω : la tension chute quand la pile débite (U = E − r·I).',
        'Une pile est toujours « allumée » : la débrancher avant d’utiliser l’ohmmètre.',
      ],
      ['0,2 – 1 Ω'],
    ),
  },
  resistor: {
    type: 'resistor',
    name: 'Résistance',
    category: 'composants',
    width: 100,
    height: 30,
    terminals: [
      { id: 'a', label: '', x: -50, y: 0, color: 'grey' },
      { id: 'b', label: '', x: 50, y: 0, color: 'grey' },
    ],
    card: card(
      'Résistance (série E12)',
      'Analogique',
      ['Dipôle linéaire : U = R·I'],
      ['10 Ω … 1 MΩ'],
      [
        'La valeur n’est pas écrite : lire le code couleur (4 anneaux, le dernier or = ±5 %).',
        'La valeur réelle diffère de la valeur nominale, dans la tolérance de ±5 %.',
      ],
    ),
  },
  pot55: {
    type: 'pot55',
    name: 'Potentiomètre 55 Ω',
    category: 'composants',
    width: 110,
    height: 56,
    terminals: [
      { id: 'a', label: 'a', x: -55, y: 14, color: 'grey' },
      { id: 'w', label: 'c', x: 0, y: -28, color: 'yellow' },
      { id: 'b', label: 'b', x: 55, y: 14, color: 'grey' },
    ],
    card: card(
      'Potentiomètre 0 – 55 Ω',
      'Analogique',
      ['Résistance variable à 3 bornes : extrémités a et b, curseur c'],
      ['0 – 55 Ω'],
      ['Entre a et c : résistance réglable de 0 à 55 Ω (montage rhéostat).', 'Entre a et b : toujours 55 Ω.', 'Le curseur n’a pas de graduation : on règle en mesurant.'],
    ),
  },
  pot2k2: {
    type: 'pot2k2',
    name: 'Potentiomètre 2,2 kΩ',
    category: 'composants',
    width: 110,
    height: 56,
    terminals: [
      { id: 'a', label: 'a', x: -55, y: 14, color: 'grey' },
      { id: 'w', label: 'c', x: 0, y: -28, color: 'yellow' },
      { id: 'b', label: 'b', x: 55, y: 14, color: 'grey' },
    ],
    card: card(
      'Potentiomètre 0 – 2,2 kΩ',
      'Analogique',
      ['Résistance variable à 3 bornes'],
      ['0 – 2,2 kΩ'],
      ['Utilisable en diviseur de tension (a et b sur la source, tension prise sur c).'],
    ),
  },
  rheostat: {
    type: 'rheostat',
    name: 'Rhéostat 10 Ω – 2 A',
    category: 'composants',
    width: 130,
    height: 56,
    terminals: [
      { id: 'a', label: 'a', x: -65, y: 14, color: 'grey' },
      { id: 'w', label: 'c', x: 0, y: -28, color: 'yellow' },
      { id: 'b', label: 'b', x: 65, y: 14, color: 'grey' },
    ],
    card: card(
      'Rhéostat 10 Ω – 2 A',
      'Analogique',
      ['Résistance variable de puissance'],
      ['0 – 10 Ω', 'Courant maximal 2 A'],
      ['Pour les forts courants (ex. mise en charge d’une pile).'],
    ),
  },
  bulb: {
    type: 'bulb',
    name: 'Ampoule + douille',
    category: 'composants',
    width: 70,
    height: 80,
    terminals: [
      { id: 'a', label: '', x: -30, y: 30, color: 'grey' },
      { id: 'b', label: '', x: 30, y: 30, color: 'grey' },
    ],
    card: card(
      'Ampoule à incandescence (6 V – 0,1 A)',
      'Analogique',
      ['Dipôle NON linéaire : sa résistance augmente avec la température du filament'],
      ['Tension maximale : 6 V (indiquée sur la boîte)'],
      [
        'R(T) = R0·(1 + α(T − T0)), α = 0,0047 /°C (tungstène).',
        'Au-delà de ~7,8 V, le filament grille : il faut remplacer l’ampoule.',
        'On peut dévisser l’ampoule de sa douille (circuit ouvert).',
      ],
    ),
  },
  switch: {
    type: 'switch',
    name: 'Interrupteur K',
    category: 'composants',
    width: 90,
    height: 40,
    terminals: [
      { id: 'a', label: '', x: -45, y: 0, color: 'grey' },
      { id: 'b', label: '', x: 45, y: 0, color: 'grey' },
    ],
    card: card('Interrupteur K', 'Analogique', ['Ouvre ou ferme une branche'], ['—'], ['Cliquer sur le levier pour l’ouvrir ou le fermer.']),
  },
  bornier: {
    type: 'bornier',
    name: 'Bornier (plaque de connexion)',
    category: 'accessoires',
    width: 120,
    height: 30,
    terminals: [-42, -14, 14, 42].map((x, i) => ({ id: `t${i + 1}`, label: '', x, y: 0, color: 'grey' as const })),
    card: card(
      'Bornier / plaque expérimentale',
      'Analogique',
      ['Point de connexion commun'],
      ['4 bornes reliées entre elles'],
      ['Pratique pour réaliser un nœud où arrivent plusieurs câbles.'],
    ),
  },
  fluke: instrumentSpec('fluke', 130, 190, [
    { id: 'A', label: 'A', x: -40, y: 78, color: 'yellow' },
    { id: 'COM', label: 'COM', x: 0, y: 78, color: 'black' },
    { id: 'VΩ', label: 'VΩ', x: 40, y: 78, color: 'red' },
  ]),
  wavetek: instrumentSpec('wavetek', 130, 190, [
    { id: 'A', label: 'A', x: -40, y: 78, color: 'yellow' },
    { id: 'COM', label: 'COM', x: 0, y: 78, color: 'black' },
    { id: 'VΩ', label: 'VΩ', x: 40, y: 78, color: 'red' },
  ]),
  avometer: instrumentSpec('avometer', 170, 180, [
    { id: 'COM', label: '−', x: -30, y: 72, color: 'black' },
    { id: '+', label: '+', x: 30, y: 72, color: 'red' },
  ]),
  'analog-voltmeter': instrumentSpec('analog-voltmeter', 170, 160, [
    { id: 'COM', label: '−', x: -60, y: 62, color: 'black' },
    { id: '3', label: '3V', x: -20, y: 62, color: 'red' },
    { id: '15', label: '15V', x: 20, y: 62, color: 'red' },
    { id: '30', label: '30V', x: 60, y: 62, color: 'red' },
  ]),
};

export function isInstrumentType(t: PartType): t is InstrumentModelId {
  return t === 'fluke' || t === 'wavetek' || t === 'avometer' || t === 'analog-voltmeter';
}

/* ----------------------------- Résistances ------------------------------ */

/** Valeurs disponibles dans l'armoire (Ω). */
export const RESISTOR_VALUES: readonly number[] = [
  5, 10, 20, 100, 120, 150, 180, 220, 270, 330, 390, 470, 560, 680, 820, 1000, 1200, 1500, 1800, 2200, 2700, 3300, 3900, 4700,
  5600, 6800, 8200, 1e6,
];

export const RESISTOR_TOLERANCE = 0.05;

export const BAND_COLORS = ['noir', 'marron', 'rouge', 'orange', 'jaune', 'vert', 'bleu', 'violet', 'gris', 'blanc'] as const;
export type BandColor = (typeof BAND_COLORS)[number] | 'or' | 'argent';

export const BAND_HEX: Record<BandColor, string> = {
  noir: '#111111',
  marron: '#7a4a1f',
  rouge: '#d22b2b',
  orange: '#f08a24',
  jaune: '#f2d43a',
  vert: '#2f9e44',
  bleu: '#2b6fd2',
  violet: '#8a3fd1',
  gris: '#8d8d8d',
  blanc: '#f4f4f4',
  or: '#c9a227',
  argent: '#c0c0c0',
};

/** Code couleur à 4 anneaux (2 chiffres significatifs, multiplicateur, tolérance or). */
export function resistorBands(ohms: number): BandColor[] {
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let digits = Math.round(ohms / Math.pow(10, exp));
  if (digits >= 100) {
    digits = Math.round(digits / 10);
    exp += 1;
  }
  const d1 = Math.floor(digits / 10);
  const d2 = digits % 10;
  const mult: BandColor = exp >= 0 ? BAND_COLORS[exp] : exp === -1 ? 'or' : 'argent';
  return [BAND_COLORS[d1], BAND_COLORS[d2], mult, 'or'];
}

export function formatOhms(ohms: number): string {
  if (ohms >= 1e6) return `${trim(ohms / 1e6)} MΩ`;
  if (ohms >= 1e3) return `${trim(ohms / 1e3)} kΩ`;
  return `${trim(ohms)} Ω`;
}

function trim(x: number): string {
  return Number(x.toPrecision(4)).toString().replace('.', ',');
}

/** Valeur réelle d'une résistance, tirée dans la tolérance de manière déterministe. */
export function actualResistance(nominal: number, seed: string): number {
  const r = mulberry32(hashString(`R:${seed}`))();
  return nominal * (1 + RESISTOR_TOLERANCE * (2 * r - 1) * 0.98);
}

/** Pile LR20 : f.é.m. 1,40–1,60 V (≈ 1 sur 4 un peu déchargée), r entre 0,2 et 1 Ω. */
export function randomBattery(seed: string): { emf: number; internalResistance: number } {
  const rng = mulberry32(hashString(`P:${seed}`));
  const discharged = rng() < 0.25;
  const emf = discharged ? 1.4 + 0.08 * rng() : 1.48 + 0.12 * rng();
  const internalResistance = 0.2 + 0.8 * rng();
  return { emf, internalResistance };
}

export const POT_RESISTANCE: Record<'pot55' | 'pot2k2' | 'rheostat', number> = {
  pot55: 55,
  pot2k2: 2200,
  rheostat: 10,
};
