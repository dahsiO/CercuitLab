/**
 * Mise en forme d'un circuit d'entraînement : schéma dessiné comme les
 * figures de l'annexe A du cours (cinq dispositions) et « labo » à câbler.
 */

import type { Lab, Point, Schema, SchemaComponent, SchemaDrawing, SchemaSymbol } from './experiment';
import { arrowsOf, branchesOf, fr, LAYOUTS, type LayoutId, type TrainingCircuit } from './training';

const volts = (e: number) => `${fr(e)} V`;
const ohms = (r: number) => `${r} Ω`;

/** Emplacement d'un dipôle : borne du côté de N (`n`) et du côté de M (`m`), avec nom de nœud et point. */
interface Slot {
  n: [string, Point];
  m: [string, Point];
  label: Point;
  anchor?: 'start' | 'middle' | 'end';
  rotate?: number;
}

interface LayoutDrawing {
  width: number;
  height: number;
  wires: number[][];
  /** Résistances des branches de i1, i2, i3. */
  res: [Slot, Slot, Slot];
  /** Source de chaque branche (si la disposition en prévoit une). */
  src: [Slot | null, Slot | null, Slot | null];
  arrows: { at: Point; dir: 'up' | 'down' | 'left' | 'right' | number; labelAt: Point }[];
  grounds: [number, number, number][];
  /** Nœuds N et M : point de jonction et position de l'étiquette (affichés par le tuteur). */
  nodes: { N: [Point, Point]; M: [Point, Point] };
}

const DIAG_A = (Math.atan2(170, 130) * 180) / Math.PI; // diagonale de la disposition « diagonale »
const DIAG_T = (Math.atan2(170, 200) * 180) / Math.PI; // « triangle »
const DIAG_3 = (Math.atan2(180, 200) * 180) / Math.PI; // « trois sources »

/** Coordonnées relevées sur les figures de l'annexe. */
const DRAWINGS: Record<LayoutId, LayoutDrawing> = {
  // Figures A.1, A.5, A.6, A.8, A.12, A.13.
  echelle: {
    width: 320,
    height: 262,
    wires: [
      [60, 70, 60, 40, 130, 40],
      [190, 40, 280, 40, 280, 225, 230, 225],
      [280, 150, 190, 150],
      [130, 150, 60, 150],
      [60, 110, 60, 225, 80, 225],
      [140, 225, 190, 225],
    ],
    res: [
      { n: ['N', [190, 40]], m: ['A', [130, 40]], label: [160, 24] },
      { n: ['P', [140, 225]], m: ['M', [80, 225]], label: [110, 250] },
      { n: ['N', [190, 150]], m: ['M', [130, 150]], label: [160, 134] },
    ],
    src: [{ n: ['A', [60, 70]], m: ['M', [60, 110]], label: [32, 94], anchor: 'end' }, { n: ['N', [230, 225]], m: ['P', [190, 225]], label: [210, 255] }, null],
    arrows: [
      { at: [60, 57], dir: 'up', labelAt: [45, 55] },
      { at: [165, 225], dir: 'left', labelAt: [165, 242] },
      { at: [105, 150], dir: 'left', labelAt: [105, 166] },
    ],
    grounds: [[60, 188, 90]],
    nodes: { N: [[280, 150], [290, 146]], M: [[60, 150], [46, 168]] },
  },
  // Figures A.3, A.7, A.9, A.18, A.24, A.26, A.28.
  diagonale: {
    width: 330,
    height: 250,
    wires: [
      [60, 60, 60, 40, 170, 40],
      [60, 110, 60, 135],
      [60, 175, 60, 210, 220, 210],
      [170, 40, 170, 95],
      [170, 145, 170, 210],
      [170, 40, 215.5, 99.5],
      [248, 142, 300, 210, 260, 210],
    ],
    res: [
      { n: ['N', [60, 60]], m: ['A', [60, 110]], label: [42, 89], anchor: 'end' },
      { n: ['N', [215.5, 99.5]], m: ['P', [248, 142]], label: [248, 108], rotate: DIAG_A },
      { n: ['N', [170, 95]], m: ['M', [170, 145]], label: [152, 124], anchor: 'end' },
    ],
    src: [{ n: ['A', [60, 135]], m: ['M', [60, 175]], label: [86, 159], anchor: 'start' }, { n: ['P', [260, 210]], m: ['M', [220, 210]], label: [240, 189] }, null],
    arrows: [
      { at: [60, 47], dir: 'up', labelAt: [46, 45] },
      { at: [283, 188], dir: DIAG_A, labelAt: [298, 172] },
      { at: [170, 168], dir: 'down', labelAt: [184, 170] },
    ],
    grounds: [[170, 210, 0]],
    nodes: { N: [[170, 40], [178, 30]], M: [[170, 210], [184, 228]] },
  },
  // Figures A.4, A.10, A.11, A.16, A.17, A.19, A.20, A.21.
  pont: {
    width: 320,
    height: 250,
    wires: [
      [60, 100, 60, 40, 90, 40],
      [150, 40, 270, 40, 270, 90],
      [170, 40, 170, 90],
      [170, 150, 170, 200],
      [270, 150, 270, 200, 240, 200],
      [200, 200, 60, 200, 60, 140],
    ],
    res: [
      { n: ['N', [150, 40]], m: ['A', [90, 40]], label: [118, 24] },
      { n: ['N', [270, 90]], m: ['P', [270, 150]], label: [288, 124], anchor: 'start' },
      { n: ['N', [170, 90]], m: ['M', [170, 150]], label: [152, 124], anchor: 'end' },
    ],
    src: [{ n: ['A', [60, 100]], m: ['M', [60, 140]], label: [32, 124], anchor: 'end' }, { n: ['P', [240, 200]], m: ['M', [200, 200]], label: [220, 234] }, null],
    arrows: [
      { at: [157, 40], dir: 'right', labelAt: [166, 27] },
      { at: [270, 170], dir: 'down', labelAt: [283, 172] },
      { at: [170, 170], dir: 'down', labelAt: [183, 172] },
    ],
    grounds: [[110, 200, 0]],
    nodes: { N: [[270, 40], [282, 36]], M: [[170, 200], [182, 216]] },
  },
  // Figures A.2, A.15, A.23, A.25, A.27.
  triangle: {
    width: 320,
    height: 250,
    wires: [
      [60, 105, 60, 40, 110, 40],
      [170, 40, 260, 40, 260, 105],
      [260, 145, 260, 210, 190, 210],
      [130, 210, 60, 210, 60, 145],
      [60, 40, 140, 108],
      [180, 142, 260, 210],
    ],
    res: [
      { n: ['R', [170, 40]], m: ['M', [110, 40]], label: [140, 24] },
      { n: ['N', [190, 210]], m: ['G', [130, 210]], label: [160, 234] },
      { n: ['N', [180, 142]], m: ['M', [140, 108]], label: [172, 108], rotate: DIAG_T },
    ],
    src: [{ n: ['N', [260, 145]], m: ['R', [260, 105]], label: [284, 129], anchor: 'start' }, { n: ['G', [60, 145]], m: ['M', [60, 105]], label: [32, 129], anchor: 'end' }, null],
    arrows: [
      { at: [205, 40], dir: 'right', labelAt: [212, 27] },
      { at: [100, 210], dir: 'left', labelAt: [100, 228] },
      { at: [222, 176], dir: DIAG_T, labelAt: [234, 166] },
    ],
    grounds: [[60, 210, 0]],
    nodes: { N: [[260, 210], [272, 228]], M: [[60, 40], [44, 32]] },
  },
  // Figures A.14, A.22.
  'trois-sources': {
    width: 320,
    height: 262,
    wires: [
      [60, 60, 60, 40, 120, 40],
      [60, 110, 60, 150],
      [60, 190, 60, 222, 260, 222],
      [180, 40, 260, 40, 260, 110],
      [260, 150, 260, 222],
      [60, 40, 90, 67],
      [130, 103, 190, 157],
      [226, 189, 260, 222],
    ],
    res: [
      { n: ['N', [60, 60]], m: ['A', [60, 110]], label: [42, 89], anchor: 'end' },
      { n: ['N', [120, 40]], m: ['R', [180, 40]], label: [150, 62] },
      { n: ['N', [90, 67]], m: ['Q', [130, 103]], label: [97, 99], rotate: DIAG_3 },
    ],
    src: [
      { n: ['A', [60, 150]], m: ['M', [60, 190]], label: [32, 174], anchor: 'end' },
      { n: ['R', [260, 110]], m: ['M', [260, 150]], label: [284, 134], anchor: 'start' },
      { n: ['Q', [190, 157]], m: ['M', [226, 189]], label: [196, 200] },
    ],
    arrows: [
      { at: [60, 130], dir: 'up', labelAt: [46, 128] },
      { at: [205, 40], dir: 'right', labelAt: [210, 27] },
      { at: [168, 137], dir: DIAG_3 + 180, labelAt: [156, 152] },
    ],
    grounds: [[160, 222, 0]],
    nodes: { N: [[60, 40], [44, 32]], M: [[260, 222], [272, 240]] },
  },
};

export function trainingSchema(c: TrainingCircuit, opts: { nodes?: boolean } = {}): Schema {
  const d = DRAWINGS[c.layout];
  const info = LAYOUTS[c.layout];
  const s = arrowsOf(c);
  const components: SchemaComponent[] = [];
  const symbols: SchemaSymbol[] = [];
  const wires = d.wires.map((w) => [...w]);
  const place = (ref: string, slot: Slot, forward: boolean): [string, string] => {
    const [a, b] = forward ? [slot.n, slot.m] : [slot.m, slot.n];
    symbols.push({ ref, from: a[1], to: b[1], labelAt: slot.label, labelAnchor: slot.anchor, labelRotate: slot.rotate });
    return [a[0], b[0]];
  };
  branchesOf(c).forEach((b, k) => {
    // Résistance orientée dans le sens de la flèche (le courant mesuré est compté de nodes[0] vers nodes[1]).
    const rNodes = place(`R${k + 1}`, d.res[k], s[k] === -1);
    components.push({ id: `R${k + 1}`, type: 'resistor', value: b.r, nodes: rNodes, label: opts.nodes ? `R${k + 1} = ${ohms(b.r)}` : ohms(b.r) });
    const slot = d.src[k];
    if (b.e !== 0 && slot) {
      // Source : nodes = [+, −] ; le « from » du symbole est la borne +.
      const name = info.sourceNames[k];
      const eNodes = place(name, slot, b.polarity === 1);
      components.push({ id: name, type: 'dc-source', value: b.e, nodes: eNodes, label: opts.nodes ? `${name} = ${volts(b.e)}` : volts(b.e) });
    } else if (slot) {
      // Pas de source dans cette branche : un simple fil à la place du symbole.
      wires.push([...slot.n[1], ...slot.m[1]]);
    }
  });
  const drawing: SchemaDrawing = {
    width: d.width,
    height: d.height,
    symbols,
    wires,
    arrows: d.arrows.map((a, k) => ({ at: a.at, dir: a.dir, label: `i${k + 1}`, labelAt: a.labelAt })),
    grounds: d.grounds,
    style: 'cours',
  };
  if (opts.nodes) {
    drawing.dots = [d.nodes.N[0], d.nodes.M[0]];
    drawing.labels = [
      { text: 'N', at: d.nodes.N[1] },
      { text: 'M', at: d.nodes.M[1] },
    ];
  }
  // Branche sans source : les deux bornes de l'emplacement sont le même nœud.
  const aliases: Record<string, string> = {};
  branchesOf(c).forEach((b, k) => {
    const slot = d.src[k];
    if (slot && b.e === 0) aliases[slot.m[0]] = slot.n[0];
  });
  return { components, drawing, ...(Object.keys(aliases).length ? { aliases } : {}) };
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
    summary: 'Circuit à deux sources de l’annexe A.',
    objectives: ['Câbler un circuit à deux sources.', 'Mesurer les trois courants avec leur signe (sens des flèches).'],
    equipment: ['topward', 'grey-supply', 'resistor', 'bornier', 'fluke', 'wavetek'],
    manipulations: [
      {
        id: c.id,
        title: c.title,
        instructions: [
          'Prends deux alimentations (Topward et alimentation grise) et les trois résistances du schéma.',
          'Règle les deux sources aux valeurs du schéma et respecte leur polarité (+ et − dessinés dans le cercle).',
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
