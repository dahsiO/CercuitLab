/**
 * Modèles des appareils de mesure : bornes, modes, calibres, résistances
 * internes, résolution d'affichage et protections (fusible / disjoncteur).
 *
 * Un appareil posé sur la paillasse est « déplié » en éléments primitifs
 * (shunt, résistance d'entrée, source de test) injectés dans la netlist, puis
 * sa lecture est calculée à partir de la solution.
 */

import type { CircuitElement, NodeId } from './netlist';
import { voltageBetween, type Solution } from './solver';

export type InstrumentModelId = 'fluke' | 'wavetek' | 'avometer' | 'analog-voltmeter' | 'pekly';
export type MeasureMode = 'off' | 'V' | 'A' | 'ohm';
export type Genre = 'digital' | 'analog';

export interface DigitalRange {
  kind: 'digital';
  /** Pleine échelle en unités SI (V, A, Ω). */
  max: number;
  unit: string;
  /** Valeur SI d'une unité affichée (ex. 1e-3 pour mA). */
  factor: number;
  decimals: number;
  /** Résistance interne sur ce calibre (shunt en A, entrée en V). */
  internalResistance: number;
  label: string;
}

export interface AnalogRange {
  kind: 'analog';
  max: number;
  unit: string;
  factor: number;
  /** Valeur maximale imprimée sur l'échelle lue (ex. 10 ou 30). */
  scaleMax: number;
  /** Nombre de divisions de l'échelle. */
  divisions: number;
  internalResistance: number;
  label: string;
}

export type RangeSpec = DigitalRange | AnalogRange;

export interface InstrumentState {
  mode: MeasureMode;
  /** Indice du calibre choisi, ou 'auto'. */
  range: number | 'auto';
  /** Fusible fondu / disjoncteur déclenché. */
  tripped: boolean;
  /** Bornes de calibre dont le fusible a fondu (ampèremètre Pekly : un fusible par calibre). */
  blown?: string[];
}

export interface IdentityCard {
  nom: string;
  genre: 'Digital' | 'Analogique';
  grandeurs: string[];
  calibres: string[];
  resistanceInterne: string[];
  commentaires: string[];
}

export interface TerminalSpec {
  id: string;
  label: string;
  color: 'black' | 'red' | 'yellow';
}

export interface InstrumentDefinition {
  id: InstrumentModelId;
  name: string;
  genre: Genre;
  terminals: TerminalSpec[];
  modes: MeasureMode[];
  autoRange: boolean;
  ranges: Partial<Record<MeasureMode, RangeSpec[]>>;
  protection: 'fuse' | 'cutout' | 'none';
  /** Calibre du fusible (A), s'il diffère du plus grand calibre de courant. */
  fuseRating?: number;
  card: IdentityCard;
}

/** Résistance d'un ampèremètre idéal (mode non réaliste). */
export const IDEAL_AMMETER_RESISTANCE = 1e-6;
/** Courant de test de l'ohmmètre. */
export const OHMMETER_TEST_CURRENT = 1e-4;

/* ----------------------------- Définitions ------------------------------ */

const dr = (max: number, unit: string, factor: number, decimals: number, internalResistance: number): DigitalRange => ({
  kind: 'digital',
  max,
  unit,
  factor,
  decimals,
  internalResistance,
  label: `${formatPlain(max / factor)} ${unit}`,
});

const ar = (
  max: number,
  unit: string,
  factor: number,
  scaleMax: number,
  divisions: number,
  internalResistance: number,
): AnalogRange => ({
  kind: 'analog',
  max,
  unit,
  factor,
  scaleMax,
  divisions,
  internalResistance,
  label: `${formatPlain(max / factor)} ${unit}`,
});

function formatPlain(x: number): string {
  return Number(x.toPrecision(6)).toString().replace('.', ',');
}

const DMM_INPUT = 10e6;

export const FLUKE: InstrumentDefinition = {
  id: 'fluke',
  name: 'Multimètre Fluke',
  genre: 'digital',
  terminals: [
    { id: 'A', label: 'A', color: 'yellow' },
    { id: 'COM', label: 'COM', color: 'black' },
    { id: 'VΩ', label: 'VΩ', color: 'red' },
  ],
  modes: ['off', 'V', 'A', 'ohm'],
  autoRange: true,
  ranges: {
    V: [
      dr(0.6, 'mV', 1e-3, 2, DMM_INPUT),
      dr(6, 'V', 1, 4, DMM_INPUT),
      dr(60, 'V', 1, 3, DMM_INPUT),
      dr(600, 'V', 1, 2, DMM_INPUT),
      dr(1000, 'V', 1, 1, DMM_INPUT),
    ],
    A: [dr(600e-6, 'µA', 1e-6, 1, 100), dr(0.06, 'mA', 1e-3, 3, 2), dr(0.4, 'mA', 1e-3, 2, 0.3)],
    ohm: [
      dr(600, 'Ω', 1, 2, 0),
      dr(6e3, 'kΩ', 1e3, 4, 0),
      dr(6e4, 'kΩ', 1e3, 3, 0),
      dr(6e5, 'kΩ', 1e3, 2, 0),
      dr(6e6, 'MΩ', 1e6, 4, 0),
      dr(5e7, 'MΩ', 1e6, 3, 0),
    ],
  },
  protection: 'fuse',
  fuseRating: 0.44,
  card: {
    nom: 'Multimètre Fluke',
    genre: 'Digital',
    grandeurs: ['Tension continue (V DC)', 'Courant continu (A DC)', 'Résistance (Ω)'],
    calibres: [
      'Calibre automatique',
      'V : 600 mV · 6 V · 60 V · 600 V · 1000 V',
      'A (borne mA/µA) : 600 µA · 60 mA · 400 mA',
      'Ω : 600 Ω · 6 kΩ · 60 kΩ · 600 kΩ · 6 MΩ · 50 MΩ',
    ],
    resistanceInterne: [
      'Voltmètre : 10 MΩ',
      'Ampèremètre : 100 Ω (600 µA) · 2 Ω (60 mA) · 0,3 Ω (400 mA)',
    ],
    commentaires: [
      'Affichage 60 000 points : ΔX = 1 unité du dernier digit affiché.',
      'Borne A protégée par un fusible de 440 mA : ne jamais brancher l’ampèremètre en parallèle !',
      'Un courant négatif signifie qu’il entre par COM au lieu de la borne A.',
    ],
  },
};

export const WAVETEK: InstrumentDefinition = {
  id: 'wavetek',
  name: 'Multimètre Wavetek',
  genre: 'digital',
  terminals: [
    { id: 'A', label: 'A', color: 'yellow' },
    { id: 'COM', label: 'COM', color: 'black' },
    { id: 'VΩ', label: 'VΩ', color: 'red' },
  ],
  modes: ['off', 'V', 'A', 'ohm'],
  autoRange: false,
  ranges: {
    V: [
      dr(0.2, 'mV', 1e-3, 1, DMM_INPUT),
      dr(2, 'V', 1, 3, DMM_INPUT),
      dr(20, 'V', 1, 2, DMM_INPUT),
      dr(200, 'V', 1, 1, DMM_INPUT),
      dr(1000, 'V', 1, 0, DMM_INPUT),
    ],
    A: [dr(0.002, 'mA', 1e-3, 3, 100), dr(0.02, 'mA', 1e-3, 2, 10), dr(0.2, 'mA', 1e-3, 1, 1), dr(10, 'A', 1, 2, 0.01)],
    ohm: [
      dr(200, 'Ω', 1, 1, 0),
      dr(2e3, 'kΩ', 1e3, 3, 0),
      dr(2e4, 'kΩ', 1e3, 2, 0),
      dr(2e5, 'kΩ', 1e3, 1, 0),
      dr(2e6, 'MΩ', 1e6, 3, 0),
      dr(2e7, 'MΩ', 1e6, 2, 0),
    ],
  },
  protection: 'fuse',
  card: {
    nom: 'Multimètre Wavetek',
    genre: 'Digital',
    grandeurs: ['Tension continue (V DC)', 'Courant continu (A DC)', 'Résistance (Ω)'],
    calibres: [
      'Calibre manuel',
      'V : 200 mV · 2 V · 20 V · 200 V · 1000 V',
      'A : 2 mA · 20 mA · 200 mA · 10 A',
      'Ω : 200 Ω · 2 kΩ · 20 kΩ · 200 kΩ · 2 MΩ · 20 MΩ',
    ],
    resistanceInterne: ['Voltmètre : 10 MΩ', 'Ampèremètre : 100 Ω (2 mA) · 10 Ω (20 mA) · 1 Ω (200 mA) · 0,01 Ω (10 A)'],
    commentaires: [
      'Affichage 2000 points (3½ digits) : un digit de moins que le Fluke.',
      'Calibre à choisir : trop petit → « OL » (ou fusible fondu en A), trop grand → mesure peu précise.',
    ],
  },
};

export const AVOMETER: InstrumentDefinition = {
  id: 'avometer',
  name: 'Avometer',
  genre: 'analog',
  terminals: [
    { id: 'COM', label: '−', color: 'black' },
    { id: '+', label: '+', color: 'red' },
  ],
  modes: ['off', 'V', 'A'],
  autoRange: false,
  ranges: {
    V: [3, 10, 30, 100, 300].map((r) =>
      ar(r, 'V', 1, scaleFor(r), divisionsFor(r), 20e3 * r),
    ),
    A: [1e-3, 1e-2, 0.1, 1, 10].map((r) =>
      r < 1 ? ar(r, 'mA', 1e-3, 10, 50, 0.25 / r) : ar(r, 'A', 1, 10, 50, 0.25 / r),
    ),
  },
  protection: 'cutout',
  card: {
    nom: 'Avometer',
    genre: 'Analogique',
    grandeurs: ['Tension continue (V DC)', 'Courant continu (A DC)'],
    calibres: ['V : 3 · 10 · 30 · 100 · 300 V', 'A : 1 mA · 10 mA · 100 mA · 1 A · 10 A'],
    resistanceInterne: [
      'Voltmètre : 20 kΩ/V (ex. 60 kΩ sur le calibre 3 V)',
      'Ampèremètre : chute de 0,25 V à pleine échelle (250 Ω sur 1 mA … 0,025 Ω sur 10 A)',
    ],
    commentaires: [
      'Lecture : repérer les graduations Xmin et Xmax qui encadrent l’aiguille.',
      'X̄ = (Xmax + Xmin)/2 et ΔX = (Xmax − Xmin)/2.',
      'Disjoncteur (cut-out) : s’ouvre si l’aiguille dépasse nettement la pleine échelle. Il faut le réarmer.',
      'Aiguille en butée à gauche : inverser les câbles.',
    ],
  },
};

const VM_FULL_SCALE_CURRENT = 1e-3; // 1 kΩ/V
const VM_MOVEMENT_RESISTANCE = 50;
const VM_RANGES = [3, 15, 30] as const;

export const ANALOG_VOLTMETER: InstrumentDefinition = {
  id: 'analog-voltmeter',
  name: 'Voltmètre analogique',
  genre: 'analog',
  terminals: [
    { id: 'COM', label: '−', color: 'black' },
    { id: '3', label: '3 V', color: 'red' },
    { id: '15', label: '15 V', color: 'red' },
    { id: '30', label: '30 V', color: 'red' },
  ],
  modes: ['V'],
  autoRange: false,
  ranges: {
    V: VM_RANGES.map((r) =>
      ar(r, 'V', 1, r === 15 ? 15 : 30, r === 15 ? 75 : 60, r / VM_FULL_SCALE_CURRENT),
    ),
  },
  protection: 'none',
  card: {
    nom: 'Voltmètre analogique',
    genre: 'Analogique',
    grandeurs: ['Tension continue (V DC)'],
    calibres: ['3 V · 15 V · 30 V (une borne par calibre)'],
    resistanceInterne: ['1 kΩ/V : 3 kΩ (3 V) · 15 kΩ (15 V) · 30 kΩ (30 V)'],
    commentaires: [
      'Le calibre est choisi par la borne rouge utilisée.',
      'Échelles : 0–30 (calibres 3 V et 30 V) et 0–15 (calibre 15 V).',
      'Sa résistance interne modeste perturbe les circuits à haute impédance (mode réaliste).',
    ],
  },
};

/** Ampèremètre analogique Pekly : une borne rouge (et un fusible) par calibre. */
export const PEKLY_RANGES: readonly { terminal: string; max: number }[] = [
  { terminal: '10m', max: 0.01 },
  { terminal: '30m', max: 0.03 },
  { terminal: '100m', max: 0.1 },
  { terminal: '300m', max: 0.3 },
  { terminal: '1', max: 1 },
];
/** Chute de tension à pleine échelle aux bornes du shunt. */
const PEKLY_BURDEN = 0.1;
/** Le fusible d'un calibre fond au-delà de 1,5 × la pleine échelle. */
export const PEKLY_FUSE_FACTOR = 1.5;

export const PEKLY: InstrumentDefinition = {
  id: 'pekly',
  name: 'Ampèremètre Pekly',
  genre: 'analog',
  terminals: [
    { id: 'COM', label: 'COM', color: 'black' },
    ...PEKLY_RANGES.map((r) => ({ id: r.terminal, label: r.max < 1 ? `${r.max * 1000} mA` : `${r.max} A`, color: 'red' as const })),
  ],
  modes: ['A'],
  autoRange: false,
  ranges: {
    A: PEKLY_RANGES.map((r) => {
      const three = String(r.max * 1000).startsWith('3');
      return r.max < 1
        ? ar(r.max, 'mA', 1e-3, three ? 30 : 10, three ? 60 : 50, PEKLY_BURDEN / r.max)
        : ar(r.max, 'A', 1, 10, 50, PEKLY_BURDEN / r.max);
    }),
  },
  protection: 'fuse',
  card: {
    nom: 'Ampèremètre analogique Pekly',
    genre: 'Analogique',
    grandeurs: ['Courant continu (A DC)'],
    calibres: ['10 mA · 30 mA · 100 mA · 300 mA · 1 A (une borne rouge par calibre)'],
    resistanceInterne: ['Shunt : chute de 0,1 V à pleine échelle (10 Ω sur 10 mA … 0,1 Ω sur 1 A)'],
    commentaires: [
      'Gros boîtier noir incliné : borne noire commune (COM) et une borne rouge par calibre.',
      'Deux échelles : noire 0–10 (calibres 10 mA, 100 mA, 1 A) et rouge 0–30 (calibres 30 mA, 300 mA).',
      'Au-delà du calibre, l’aiguille part en butée ; au-delà de 1,5 × le calibre, le fusible de cette borne fond.',
      'Le courant doit entrer par la borne rouge : sinon l’aiguille part en butée à gauche.',
    ],
  },
};

function scaleFor(range: number): number {
  return String(range).startsWith('3') ? 30 : 10;
}
function divisionsFor(range: number): number {
  return String(range).startsWith('3') ? 60 : 50;
}

export const INSTRUMENTS: Record<InstrumentModelId, InstrumentDefinition> = {
  fluke: FLUKE,
  wavetek: WAVETEK,
  avometer: AVOMETER,
  'analog-voltmeter': ANALOG_VOLTMETER,
  pekly: PEKLY,
};

export function defaultInstrumentState(model: InstrumentModelId): InstrumentState {
  const def = INSTRUMENTS[model];
  if (model === 'analog-voltmeter') return { mode: 'V', range: 0, tripped: false };
  if (model === 'pekly') return { mode: 'A', range: 0, tripped: false, blown: [] };
  return { mode: 'off', range: def.autoRange ? 'auto' : 0, tripped: false };
}

/* ------------------------------ Instances ------------------------------- */

export interface InstrumentInstance {
  id: string;
  model: InstrumentModelId;
  state: InstrumentState;
  /** Nœud de chaque borne (borne non câblée → nœud propre isolé). */
  nodes: Record<string, NodeId>;
}

/** Calibre effectif (résout 'auto' via l'indice proposé par le calibre automatique). */
export function effectiveRangeIndex(inst: InstrumentInstance, autoIndex: number | undefined): number {
  const ranges = INSTRUMENTS[inst.model].ranges[inst.state.mode] ?? [];
  if (inst.state.range === 'auto') return autoIndex ?? ranges.length - 1;
  return Math.min(inst.state.range, Math.max(0, ranges.length - 1));
}

const shuntId = (id: string) => `${id}:shunt`;
const inputId = (id: string) => `${id}:rv`;
const probeId = (id: string) => `${id}:probe`;

/**
 * Éléments électriques internes de l'appareil.
 * @param autoIndex calibre retenu par le calibre automatique (pour le shunt en A).
 */
export function expandInstrument(
  inst: InstrumentInstance,
  realistic: boolean,
  autoIndex: number | undefined,
): CircuitElement[] {
  const def = INSTRUMENTS[inst.model];
  const { mode, tripped } = inst.state;
  const out: CircuitElement[] = [];
  const owner = inst.id;
  const N = inst.nodes;

  if (def.id === 'fluke' || def.id === 'wavetek') {
    const aRanges = def.ranges.A as RangeSpec[];
    // La borne A est toujours reliée au shunt (protégé par le fusible), quel que soit le mode.
    if (!tripped) {
      const idx = mode === 'A' ? effectiveRangeIndex(inst, autoIndex) : aRanges.length - 1;
      const r = realistic ? aRanges[idx].internalResistance : IDEAL_AMMETER_RESISTANCE;
      out.push({ kind: 'resistor', id: shuntId(inst.id), owner, a: N.A, b: N.COM, resistance: r });
    }
    if (mode === 'V' && realistic) {
      out.push({ kind: 'resistor', id: inputId(inst.id), owner, a: N['VΩ'], b: N.COM, resistance: DMM_INPUT });
    }
    if (mode === 'ohm') {
      out.push({
        kind: 'isource',
        id: probeId(inst.id),
        owner,
        from: N.COM,
        to: N['VΩ'],
        current: OHMMETER_TEST_CURRENT,
        probe: true,
      });
    }
    return out;
  }

  if (def.id === 'avometer') {
    if (tripped || mode === 'off') return out;
    const ranges = def.ranges[mode] as RangeSpec[];
    const range = ranges[effectiveRangeIndex(inst, autoIndex)];
    if (mode === 'A') {
      out.push({
        kind: 'resistor',
        id: shuntId(inst.id),
        owner,
        a: N['+'],
        b: N.COM,
        resistance: realistic ? range.internalResistance : IDEAL_AMMETER_RESISTANCE,
      });
    } else if (mode === 'V' && realistic) {
      out.push({ kind: 'resistor', id: inputId(inst.id), owner, a: N['+'], b: N.COM, resistance: range.internalResistance });
    }
    return out;
  }

  if (def.id === 'pekly') {
    const blown = inst.state.blown ?? [];
    for (const r of PEKLY_RANGES) {
      if (blown.includes(r.terminal)) continue;
      out.push({
        kind: 'resistor',
        id: `${inst.id}:s${r.terminal}`,
        owner,
        a: N[r.terminal],
        b: N.COM,
        resistance: realistic ? PEKLY_BURDEN / r.max : IDEAL_AMMETER_RESISTANCE,
      });
    }
    return out;
  }

  // Voltmètre analogique : une résistance série par borne de calibre, puis l'équipage mobile.
  if (realistic) {
    const movement = `${inst.id}:movement`;
    for (const r of VM_RANGES) {
      out.push({
        kind: 'resistor',
        id: `${inst.id}:r${r}`,
        owner,
        a: N[String(r)],
        b: movement,
        resistance: r / VM_FULL_SCALE_CURRENT - VM_MOVEMENT_RESISTANCE,
      });
    }
    out.push({ kind: 'resistor', id: `${inst.id}:rm`, owner, a: movement, b: N.COM, resistance: VM_MOVEMENT_RESISTANCE });
  }
  return out;
}

/* ------------------------------- Lectures ------------------------------- */

export type ReadingStatus = 'ok' | 'OL' | 'ERR' | 'off' | 'tripped' | 'reverse';

export interface Reading {
  status: ReadingStatus;
  quantity: 'V' | 'A' | 'ohm' | null;
  /** Valeur affichée (digital : arrondie ; analogique : position exacte de l'aiguille), en SI. */
  value: number;
  /** ΔX en SI : 1 digit (digital) ou ½ graduation (analogique). */
  uncertainty: number;
  /** Texte de l'afficheur (digital). */
  text: string;
  unit: string;
  rangeIndex: number;
  rangeLabel: string;
  /** Déviation de l'aiguille (1 = pleine échelle), analogique uniquement. */
  deflection?: number;
  range?: RangeSpec;
  /** Le calibre est le plus petit qui ne déborde pas. */
  adequateRange: boolean;
  /** Borne d'entrée utilisée (calibre du voltmètre analogique). */
  inputTerminal?: string;
}

const emptyReading = (status: ReadingStatus, quantity: Reading['quantity'], text: string): Reading => ({
  status,
  quantity,
  value: 0,
  uncertainty: 0,
  text,
  unit: '',
  rangeIndex: -1,
  rangeLabel: '',
  adequateRange: false,
});

/** Plus petit calibre dont la pleine échelle contient |x|. */
export function bestRangeIndex(ranges: readonly RangeSpec[], x: number): number {
  const ax = Math.abs(x);
  for (let i = 0; i < ranges.length; i++) if (ax < fullScale(ranges[i])) return i;
  return ranges.length - 1;
}

function fullScale(r: RangeSpec): number {
  // Digital : dernière valeur affichable ; analogique : pleine échelle (léger dépassement toléré).
  return r.kind === 'digital' ? r.max - r.factor * Math.pow(10, -r.decimals) / 2 : r.max * 1.02;
}

function quantityOf(mode: MeasureMode): Reading['quantity'] {
  return mode === 'V' ? 'V' : mode === 'A' ? 'A' : mode === 'ohm' ? 'ohm' : null;
}

/** Grandeur brute vue par l'appareil (avant arrondi), en SI ; null si non définie. */
export function rawQuantity(inst: InstrumentInstance, sol: Solution): number | null | 'ERR' {
  const def = INSTRUMENTS[inst.model];
  const N = inst.nodes;
  const mode = inst.state.mode;
  if (def.id === 'fluke' || def.id === 'wavetek') {
    if (mode === 'V') return voltageBetween(sol, N['VΩ'], N.COM) ?? 0;
    if (mode === 'A') return sol.currents.get(shuntId(inst.id)) ?? 0;
    if (mode === 'ohm') {
      const c1 = sol.componentOf.get(N['VΩ']);
      const c2 = sol.componentOf.get(N.COM);
      if ((c1 !== undefined && sol.poweredComponents.has(c1)) || (c2 !== undefined && sol.poweredComponents.has(c2))) {
        return 'ERR';
      }
      const u = voltageBetween(sol, N['VΩ'], N.COM);
      return u === null ? Infinity : u / OHMMETER_TEST_CURRENT;
    }
    return null;
  }
  if (def.id === 'avometer') {
    if (mode === 'V') return voltageBetween(sol, N['+'], N.COM) ?? 0;
    if (mode === 'A') return sol.currents.get(shuntId(inst.id)) ?? 0;
    return null;
  }
  return null; // voltmètre analogique : traité à part (dépend de la borne)
}

/** Borne de calibre du voltmètre analogique effectivement utilisée. */
function analogVoltmeterTerminal(inst: InstrumentInstance, sol: Solution): number | null {
  for (const r of VM_RANGES) if (sol.circuitNodes.has(inst.nodes[String(r)])) return r;
  return null;
}

/** Calcule la lecture d'un appareil à partir de la solution du circuit. */
export function readInstrument(
  inst: InstrumentInstance,
  sol: Solution,
  realistic: boolean,
  autoIndex?: number,
): Reading {
  const def = INSTRUMENTS[inst.model];
  const mode = inst.state.mode;
  const q = quantityOf(mode);
  // Fusible grillé d'un multimètre digital : seul le calibre A= est hors service (le fusible protège
  // la borne A) ; V= et Ω restent utilisables, comme sur un vrai Fluke.
  const dmm = def.id === 'fluke' || def.id === 'wavetek';
  if (inst.state.tripped && (!dmm || mode === 'A')) {
    return emptyReading('tripped', q, def.protection === 'cutout' ? 'CUT-OUT' : 'FUSE');
  }
  if (mode === 'off') return emptyReading('off', null, '');
  if (!sol.ok) return emptyReading('ERR', q, 'ERR');

  // Ampèremètre Pekly : la borne de calibre qui débite le plus.
  if (def.id === 'pekly') {
    const ranges = def.ranges.A as AnalogRange[];
    const used = peklyTerminal(inst, sol);
    if (!used) {
      const r = ranges[0];
      return { ...emptyReading('ok', 'A', ''), deflection: 0, range: r, rangeIndex: 0, rangeLabel: r.label, unit: r.unit, uncertainty: r.max / r.divisions / 2, adequateRange: false };
    }
    const idx = PEKLY_RANGES.findIndex((r) => r.terminal === used);
    if ((inst.state.blown ?? []).includes(used)) {
      return { ...emptyReading('tripped', 'A', 'FUSIBLE'), rangeIndex: idx, rangeLabel: ranges[idx].label, inputTerminal: used };
    }
    const value = sol.currents.get(`${inst.id}:s${used}`) ?? 0;
    return analogReading(value, ranges[idx], idx, ranges, 'A', used);
  }

  // Voltmètre analogique.
  if (def.id === 'analog-voltmeter') {
    const ranges = def.ranges.V as AnalogRange[];
    const term = analogVoltmeterTerminal(inst, sol);
    if (term === null) {
      const r = ranges[0];
      return { ...emptyReading('ok', 'V', ''), deflection: 0, range: r, rangeIndex: 0, rangeLabel: r.label, unit: r.unit, uncertainty: r.max / r.divisions / 2, adequateRange: false };
    }
    const idx = VM_RANGES.indexOf(term as 3 | 15 | 30);
    const range = ranges[idx];
    let value: number;
    if (realistic) {
      const im = sol.currents.get(`${inst.id}:rm`) ?? 0;
      value = (im / VM_FULL_SCALE_CURRENT) * range.max;
    } else {
      value = voltageBetween(sol, inst.nodes[String(term)], inst.nodes.COM) ?? 0;
    }
    return analogReading(value, range, idx, ranges, 'V', String(term));
  }

  const ranges = def.ranges[mode] as RangeSpec[];
  const raw = rawQuantity(inst, sol);
  if (raw === 'ERR') return emptyReading('ERR', q, 'ERR');
  if (raw === null) return emptyReading('off', q, '');
  const idx = effectiveRangeIndex(inst, autoIndex ?? (def.autoRange ? bestRangeIndex(ranges, raw) : undefined));
  const range = ranges[idx];

  if (range.kind === 'analog') return analogReading(raw, range, idx, ranges, q);

  // Digital.
  const best = bestRangeIndex(ranges, raw);
  if (!Number.isFinite(raw) || Math.abs(raw) >= fullScale(range)) {
    return { ...emptyReading('OL', q, 'OL'), unit: range.unit, rangeIndex: idx, rangeLabel: range.label, range };
  }
  const step = Math.pow(10, -range.decimals);
  const shown = Math.round(raw / range.factor / step) * step;
  const text = (Object.is(shown, -0) ? 0 : shown).toFixed(range.decimals);
  return {
    status: 'ok',
    quantity: q,
    value: Number(text) * range.factor,
    uncertainty: step * range.factor,
    text,
    unit: range.unit,
    rangeIndex: idx,
    rangeLabel: range.label,
    range,
    adequateRange: idx === best,
  };
}

function analogReading(
  value: number,
  range: AnalogRange,
  idx: number,
  ranges: readonly RangeSpec[],
  q: Reading['quantity'],
  inputTerminal?: string,
): Reading {
  const deflection = value / range.max;
  const status: ReadingStatus = deflection > 1.02 ? 'OL' : deflection < -0.02 ? 'reverse' : 'ok';
  const best = bestRangeIndex(ranges, value);
  return {
    status,
    quantity: q,
    value,
    uncertainty: range.max / range.divisions / 2,
    text: '',
    unit: range.unit,
    rangeIndex: idx,
    rangeLabel: range.label,
    deflection,
    range,
    adequateRange: idx === best,
    inputTerminal,
  };
}

/**
 * Protection : renvoie true si le fusible fond / le disjoncteur saute.
 * - Multimètres digitaux : courant dans le shunt supérieur au calibre (manuel)
 *   ou au calibre maximal (automatique ou borne A utilisée hors mode A).
 * - Avometer : aiguille nettement au-delà de la pleine échelle.
 */
export function protectionTrips(inst: InstrumentInstance, sol: Solution): boolean {
  const def = INSTRUMENTS[inst.model];
  if (inst.state.tripped || !sol.ok) return false;
  if (def.protection === 'fuse') {
    const i = Math.abs(sol.currents.get(shuntId(inst.id)) ?? 0);
    const aRanges = def.ranges.A as RangeSpec[];
    const limit =
      inst.state.mode === 'A' && inst.state.range !== 'auto'
        ? aRanges[Math.min(inst.state.range, aRanges.length - 1)].max
        : (def.fuseRating ?? aRanges[aRanges.length - 1].max);
    return i > limit;
  }
  if (def.protection === 'cutout') {
    const mode = inst.state.mode;
    if (mode !== 'V' && mode !== 'A') return false;
    const raw = rawQuantity(inst, sol);
    if (typeof raw !== 'number') return false;
    const range = (def.ranges[mode] as RangeSpec[])[effectiveRangeIndex(inst, undefined)];
    return Math.abs(raw) / range.max > 1.2;
  }
  return false;
}

/** Borne de calibre du Pekly branchée dans le circuit (celle qui débite le plus). */
export function peklyTerminal(inst: InstrumentInstance, sol: Solution): string | null {
  let best: string | null = null;
  let bestI = -1;
  for (const r of PEKLY_RANGES) {
    if (!sol.circuitNodes.has(inst.nodes[r.terminal])) continue;
    const i = Math.abs(sol.currents.get(`${inst.id}:s${r.terminal}`) ?? 0);
    if (i > bestI) {
      best = r.terminal;
      bestI = i;
    }
  }
  return best;
}

/** Pekly : borne dont le fusible fond (courant > 1,5 × calibre), sinon null. */
export function peklyBlownTerminal(inst: InstrumentInstance, sol: Solution): { terminal: string; current: number } | null {
  if (inst.model !== 'pekly' || !sol.ok) return null;
  const blown = inst.state.blown ?? [];
  for (const r of PEKLY_RANGES) {
    if (blown.includes(r.terminal)) continue;
    const i = Math.abs(sol.currents.get(`${inst.id}:s${r.terminal}`) ?? 0);
    if (i > PEKLY_FUSE_FACTOR * r.max) return { terminal: r.terminal, current: i };
  }
  return null;
}

/** Indice de calibre que choisirait le calibre automatique pour la grandeur mesurée. */
export function autoRangeFor(inst: InstrumentInstance, sol: Solution): number | undefined {
  const def = INSTRUMENTS[inst.model];
  if (!def.autoRange || inst.state.range !== 'auto') return undefined;
  const ranges = def.ranges[inst.state.mode];
  if (!ranges) return undefined;
  const raw = rawQuantity(inst, sol);
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return ranges.length - 1;
  return bestRangeIndex(ranges, raw);
}
