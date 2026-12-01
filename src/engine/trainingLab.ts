/**
 * Mise en forme d'un circuit d'entraînement : schéma normalisé (avec les
 * flèches de courant) et « labo » à câbler et mesurer.
 */

import type { Lab, Point, Schema, SchemaComponent, SchemaSymbol } from './experiment';
import { fr, type TrainingCircuit } from './training';

const volts = (e: number) => `${fr(e)} V`;
const ohms = (r: number) => (r >= 1000 ? `${fr(r / 1000)} kΩ` : `${fr(r)} Ω`);

/** Symbole vertical d'une source : `from` est la borne +. */
function sourceSymbol(ref: string, x: number, top: number, bottom: number, polarity: 1 | -1): SchemaSymbol {
  const a: Point = [x, top];
  const b: Point = [x, bottom];
  return polarity === 1 ? { ref, from: a, to: b } : { ref, from: b, to: a };
}

export function trainingSchema(c: TrainingCircuit): Schema {
  const has3 = c.common.e !== 0;
  const components: SchemaComponent[] = [
    { id: 'E1', type: 'dc-source', value: c.left.e, nodes: c.left.polarity === 1 ? ['P1', 'G'] : ['G', 'P1'], label: `E1 = ${volts(c.left.e)}` },
    { id: 'R1', type: 'resistor', value: c.left.r, nodes: ['P1', 'N'], label: `R1 = ${ohms(c.left.r)}` },
    { id: 'R2', type: 'resistor', value: c.right.r, nodes: ['N', 'P2'], label: `R2 = ${ohms(c.right.r)}` },
    { id: 'E2', type: 'dc-source', value: c.right.e, nodes: c.right.polarity === 1 ? ['P2', 'G'] : ['G', 'P2'], label: `E2 = ${volts(c.right.e)}` },
    { id: 'R3', type: 'resistor', value: c.common.r, nodes: has3 ? ['N', 'P3'] : ['N', 'G'], label: `R3 = ${ohms(c.common.r)}` },
  ];
  if (has3) {
    components.push({
      id: 'E3',
      type: 'dc-source',
      value: c.common.e,
      nodes: c.common.polarity === 1 ? ['P3', 'G'] : ['G', 'P3'],
      label: `E3 = ${volts(c.common.e)}`,
    });
  }
  const symbols: SchemaSymbol[] = [
    sourceSymbol('E1', 60, 110, 170, c.left.polarity),
    { ref: 'R1', from: [110, 50], to: [200, 50] },
    { ref: 'R2', from: [280, 50], to: [370, 50] },
    sourceSymbol('E2', 420, 110, 170, c.right.polarity),
    has3 ? { ref: 'R3', from: [240, 80], to: [240, 140] } : { ref: 'R3', from: [240, 100], to: [240, 180] },
  ];
  const wires: number[][] = [
    [60, 110, 60, 50, 110, 50],
    [200, 50, 280, 50],
    [370, 50, 420, 50, 420, 110],
    [420, 170, 420, 230, 60, 230, 60, 170],
  ];
  if (has3) {
    symbols.push(sourceSymbol('E3', 240, 160, 210, c.common.polarity));
    wires.push([240, 50, 240, 80], [240, 140, 240, 160], [240, 210, 240, 230]);
  } else {
    wires.push([240, 50, 240, 100], [240, 180, 240, 230]);
  }
  return {
    components,
    drawing: {
      width: 540,
      height: 260,
      symbols,
      wires,
      dots: [
        [240, 50],
        [240, 230],
      ],
      labels: [
        { text: 'N', at: [240, 34] },
        { text: 'G', at: [240, 248] },
      ],
      arrows: [
        { at: [85, 50], dir: 'right', label: 'i1' },
        { at: [395, 50], dir: 'right', label: 'i2' },
        { at: [240, has3 ? 66 : 86], dir: 'down', label: 'i3' },
      ],
    },
  };
}

export const TRAINING_LAB_ID = 'entrainement';

/** « Labo » d'entraînement : câbler le circuit et mesurer i1, i2, i3 avec leur signe. */
export function trainingLab(c: TrainingCircuit): Lab {
  const schema = trainingSchema(c);
  const meas = (k: 1 | 2 | 3) => ({
    type: 'measure' as const,
    id: `i${k}`,
    prompt: `Courant i${k} (signé selon la flèche du schéma)`,
    quantity: { kind: 'current-through' as const, component: `R${k}` },
    unit: 'A' as const,
    signed: true,
    hint: 'Pour un courant positif, il doit entrer dans l’ampèremètre par la borne A (ou +) en suivant la flèche.',
  });
  return {
    id: TRAINING_LAB_ID,
    number: 0,
    title: `Entraînement — ${c.title}`,
    status: 'playable',
    summary: 'Circuit à deux sources généré aléatoirement.',
    objectives: ['Câbler un circuit à deux sources.', 'Mesurer les trois courants avec leur signe (sens des flèches).'],
    equipment: ['topward', 'grey-supply', 'resistor', 'bornier', 'fluke', 'wavetek'],
    manipulations: [
      {
        id: c.id,
        title: c.title,
        instructions: [
          'Prends deux alimentations (Topward et alimentation grise) et les trois résistances du schéma.',
          'Règle E1 et E2 aux valeurs du schéma et respecte la polarité (borne + repérée sur le schéma).',
          'Fais vérifier le montage, allume les sources, puis mesure i1, i2 et i3 en insérant l’ampèremètre dans chaque branche.',
          'Le signe compte : un courant négatif circule en sens inverse de la flèche.',
        ],
        schema,
        requiresVerification: true,
        questions: [meas(1), meas(2), meas(3)],
      },
    ],
  };
}
