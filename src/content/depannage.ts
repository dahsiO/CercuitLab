/**
 * Mini-labo « Dépannage » : chaque manipulation arrive déjà câblée, avec UNE panne.
 * Le joueur mesure pour la localiser, la corrige, puis note la panne et une mesure de contrôle.
 *
 * Les montages sont construits par l'aide au montage (montage correct), puis la panne est injectée.
 */

import { applyAssemblyAction, planAssembly, type BenchState } from '../engine/assembly';
import type { BenchPart, Cable } from '../engine/bench';
import type { Lab, Manipulation, Question, Schema } from '../engine/experiment';

export const DEPANNAGE_LAB_ID = 'labo-depannage';

/** Pannes possibles (choix du QCM « Quelle était la panne ? »). */
export const FAULTS = [
  'Un câble manque : le circuit est ouvert',
  'L’interrupteur K est resté ouvert',
  'L’ampèremètre est branché sur la mauvaise borne (VΩ au lieu de A)',
  'La source est branchée à l’envers (+ et − inversés)',
  'Un câble court-circuite une résistance',
  'Une résistance n’a pas la bonne valeur',
] as const;

type FaultIndex = 0 | 1 | 2 | 3 | 4 | 5;

const SRC = { width: 400, height: 250 };
/** Schéma en boucle : E à gauche (+ en haut), un dipôle en haut, un à droite, éventuellement un en bas. */
function loop(source: number, top: [string, string, string, number?], right: [string, string, string, number?], bottom?: [string, string, string, number?]): Schema {
  const comp = (c: [string, string, string, number?], nodes: [string, string]) => ({
    id: c[0],
    type: c[1] as 'resistor' | 'bulb' | 'switch' | 'ammeter',
    nodes,
    ...(c[3] !== undefined ? { value: c[3] } : {}),
    label: c[2],
  });
  const last = bottom ? 'D' : 'C';
  const components = [
    { id: 'E', type: 'dc-source' as const, nodes: ['A', last] as [string, string], value: source, label: `E = ${String(source).replace('.', ',')} V` },
    comp(top, ['A', 'B']),
    comp(right, ['B', 'C']),
    ...(bottom ? [comp(bottom, ['C', 'D'])] : []),
  ];
  return {
    components,
    drawing: {
      ...SRC,
      symbols: [
        { ref: 'E', from: [60, 100], to: [60, 160] },
        { ref: top[0], from: [130, 50], to: [250, 50] },
        { ref: right[0], from: [340, 90], to: [340, 170] },
        ...(bottom ? [{ ref: bottom[0], from: [250, 210] as [number, number], to: [130, 210] as [number, number] }] : []),
      ],
      wires: bottom
        ? [
            [60, 100, 60, 50, 130, 50],
            [250, 50, 340, 50, 340, 90],
            [340, 170, 340, 210, 250, 210],
            [130, 210, 60, 210, 60, 160],
          ]
        : [
            [60, 100, 60, 50, 130, 50],
            [250, 50, 340, 50, 340, 90],
            [340, 170, 340, 210, 60, 210, 60, 160],
          ],
      labels: [
        { text: 'A', at: [44, 44] },
        { text: 'B', at: [352, 44] },
        { text: 'C', at: [352, 226] },
        ...(bottom ? [{ text: 'D', at: [44, 226] as [number, number] }] : []),
      ],
    },
  } as Schema;
}

/** Montage correct construit par l'aide au montage, source réglée à sa consigne (éteinte). */
function assembled(schema: Schema): BenchState {
  let state: BenchState = { parts: [], cables: [] };
  const steps = planAssembly({ schema, parts: [], cables: [], requiresVerification: false, area: { width: 1000, height: 600 } });
  for (const s of steps) if (s.kind !== 'verify') state = applyAssemblyAction(state, s, 'depannage');
  const volts = schema.components.find((c) => c.type === 'dc-source')?.value ?? 0;
  return {
    parts: state.parts.map((p) => (p.type === 'topward' || p.type === 'grey-supply' ? { ...p, voltage: volts, outputOn: false } : p)),
    cables: state.cables,
  };
}

const touches = (c: Cable, partId: string) => c.from.partId === partId || c.to.partId === partId;
const byType = (s: BenchState, type: BenchPart['type']) => s.parts.filter((p) => p.type === type);

/** Injecte la panne dans le montage correct. */
function inject(state: BenchState, fault: FaultIndex): BenchState {
  const { parts, cables } = state;
  switch (fault) {
    case 0: {
      // Câble manquant : on retire un câble de la lampe (pas celui qui va à K).
      const bulb = byType(state, 'bulb')[0];
      const sw = byType(state, 'switch')[0];
      const victim = cables.find((c) => !c.contact && touches(c, bulb.id) && !(sw && touches(c, sw.id))) ?? cables.find((c) => !c.contact && touches(c, bulb.id));
      return { parts, cables: cables.filter((c) => c !== victim) };
    }
    case 1:
      return { parts: parts.map((p) => (p.type === 'switch' ? { ...p, closed: false } : p)), cables };
    case 2: {
      const meter = parts.find((p) => p.type === 'fluke' || p.type === 'wavetek');
      if (!meter) return state;
      const move = (r: Cable['from']) => (r.partId === meter.id && r.terminal === 'A' ? { ...r, terminal: 'VΩ' } : r);
      return { parts, cables: cables.map((c) => ({ ...c, from: move(c.from), to: move(c.to) })) };
    }
    case 3: {
      const src = byType(state, 'topward')[0];
      const swap = (r: Cable['from']) => (r.partId !== src.id ? r : { ...r, terminal: r.terminal === '+' ? '−' : r.terminal === '−' ? '+' : r.terminal });
      return { parts, cables: cables.map((c) => ({ ...c, from: swap(c.from), to: swap(c.to) })) };
    }
    case 4: {
      // Câble en trop entre les deux bornes de la dernière résistance (R2).
      const r2 = byType(state, 'resistor').find((p) => p.type === 'resistor' && p.nominal === 2200) ?? byType(state, 'resistor')[0];
      const short: Cable = { id: 'panne-court-circuit', from: { partId: r2.id, terminal: 'a' }, to: { partId: r2.id, terminal: 'b' }, color: 'blue' };
      return { parts, cables: [...cables, short] };
    }
    case 5: {
      // 2,2 kΩ remplacée par une 220 Ω (rouge – rouge – marron au lieu de rouge – rouge – rouge).
      return {
        parts: parts.map((p) => (p.type === 'resistor' && p.nominal === 2200 ? { ...p, nominal: 220, actual: (p.actual / 2200) * 220 } : p)),
        cables,
      };
    }
  }
}

const INSTRUCTIONS = [
  'Ce montage a été câblé par un camarade, mais il ne fonctionne pas comme le schéma le prévoit. Il contient UNE panne.',
  'Allume la source (la consigne est déjà réglée) et MESURE pour localiser la panne : courant dans la boucle, tension aux bornes de chaque dipôle… Ne te fie pas qu’à tes yeux.',
  'Coupe la source, corrige la panne, rallume et fais la mesure de contrôle du carnet.',
];

function faultQcm(fault: FaultIndex, explanation: string): Question {
  return { id: 'panne', type: 'qcm', prompt: 'Quelle était la panne ?', choices: [...FAULTS], answer: fault, explanation };
}

interface DepannageSpec {
  id: string;
  title: string;
  schema: Schema;
  fault: FaultIndex;
  explanation: string;
  check: Question;
}

const SPECS: DepannageSpec[] = [
  {
    id: 'D1',
    title: 'La lampe reste éteinte',
    schema: loop(6, ['K', 'switch', 'K'], ['L', 'bulb', 'L']),
    fault: 0,
    explanation: 'Courant nul partout, et toute la tension de la source se retrouve entre l’extrémité du câble et la borne restée libre : la boucle n’est pas fermée.',
    check: { id: 'u_l', type: 'measure', prompt: 'Après réparation : tension aux bornes de la lampe', quantity: { kind: 'voltage-across', component: 'L' }, unit: 'V', requires: { component: 'K', state: 'closed' } },
  },
  {
    id: 'D2',
    title: 'Aucun courant dans les résistances',
    schema: loop(10, ['K', 'switch', 'K'], ['R1', 'resistor', 'R1 = 1 kΩ', 1000], ['R2', 'resistor', 'R2 = 2,2 kΩ', 2200]),
    fault: 1,
    explanation: 'I = 0 dans R1 et R2 (tension nulle à leurs bornes) et ≈ 10 V aux bornes de K : c’est l’interrupteur qui ouvre la boucle.',
    check: { id: 'i', type: 'measure', prompt: 'Après réparation : courant dans R1', quantity: { kind: 'current-through', component: 'R1' }, unit: 'A', requires: { component: 'K', state: 'closed' } },
  },
  {
    id: 'D3',
    title: 'L’ampèremètre affiche 0',
    schema: loop(10, ['R1', 'resistor', 'R1 = 1 kΩ', 1000], ['Am', 'ammeter', 'A']),
    fault: 2,
    explanation: 'En mode A=, la borne VΩ n’est pas reliée au shunt : la boucle est ouverte dans l’appareil (alerte LEAD). Le câble doit arriver sur la borne A.',
    check: { id: 'i', type: 'measure', prompt: 'Après réparation : courant dans R1', quantity: { kind: 'current-through', component: 'R1' }, unit: 'A' },
  },
  {
    id: 'D4',
    title: 'Des tensions négatives',
    schema: loop(10, ['R1', 'resistor', 'R1 = 1 kΩ', 1000], ['R2', 'resistor', 'R2 = 100 Ω', 100]),
    fault: 3,
    explanation: 'Les valeurs sont justes en module mais toutes de signe opposé (VΩ sur le premier nœud, COM sur le second) : le + de la source arrive en C au lieu de A.',
    check: {
      id: 'u2',
      type: 'measure',
      prompt: 'Après réparation : tension U(BC) aux bornes de R2 (VΩ en B, COM en C), avec son signe',
      quantity: { kind: 'voltage-across', component: 'R2' },
      unit: 'V',
      signed: true,
    },
  },
  {
    id: 'D5',
    title: 'R2 ne reçoit aucune tension',
    schema: loop(10, ['R1', 'resistor', 'R1 = 1 kΩ', 1000], ['R2', 'resistor', 'R2 = 2,2 kΩ', 2200]),
    fault: 4,
    explanation: 'U(R2) = 0 alors que le courant est plus grand que prévu (≈ E/R1) : un câble relie les deux bornes de R2 et la court-circuite.',
    check: { id: 'u2', type: 'measure', prompt: 'Après réparation : tension aux bornes de R2', quantity: { kind: 'voltage-across', component: 'R2' }, unit: 'V' },
  },
  {
    id: 'D6',
    title: 'Un courant trop grand',
    schema: loop(10, ['R1', 'resistor', 'R1 = 1 kΩ', 1000], ['R2', 'resistor', 'R2 = 2,2 kΩ', 2200]),
    fault: 5,
    explanation: 'Le courant vaut ≈ 8 mA au lieu de ≈ 3 mA et U(R2) est bien trop petite : R2 vaut 220 Ω (rouge – rouge – marron) au lieu de 2,2 kΩ (rouge – rouge – rouge). Mesure-la débranchée à l’ohmmètre ou lis son code couleur.',
    check: { id: 'i', type: 'measure', prompt: 'Après réparation : courant dans la boucle (dans R1)', quantity: { kind: 'current-through', component: 'R1' }, unit: 'A' },
  },
];

function build(spec: DepannageSpec): Manipulation {
  const bench = inject(assembled(spec.schema), spec.fault);
  return {
    id: spec.id,
    title: spec.title,
    instructions: INSTRUCTIONS,
    schema: spec.schema,
    // Pas de vérification : elle donnerait la panne. On dépanne en mesurant.
    requiresVerification: false,
    questions: [faultQcm(spec.fault, spec.explanation), spec.check],
    initialBench: bench,
  };
}

export const DEPANNAGE_LAB: Lab = {
  id: DEPANNAGE_LAB_ID,
  number: 11,
  title: 'Dépannage',
  status: 'playable',
  summary: 'Des montages déjà câblés… mais en panne. Mesure pour trouver la panne, corrige-la, puis vérifie par une mesure.',
  objectives: [
    'Localiser une panne par des mesures (courant, tensions) plutôt qu’à l’œil.',
    'Reconnaître les signatures des pannes classiques : circuit ouvert, court-circuit, appareil mal branché, polarité inversée, mauvaise valeur.',
    'Corriger le montage et contrôler la réparation par une mesure.',
  ],
  equipment: ['topward', 'resistor', 'bulb', 'switch', 'fluke', 'wavetek'],
  manipulations: SPECS.map(build),
};
