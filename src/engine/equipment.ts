/**
 * Matériel réellement requis par une manipulation (liseré « matériel conseillé » de l'armoire),
 * consignes de réglage des sources, et couleur automatique des câbles.
 */

import type { BenchPart, CableColor, TerminalRef } from './bench';
import { formatOhms, isInstrumentType, PART_SPECS, resistorBands, toleranceOf, type PartType } from './catalog';
import type { Lab, Manipulation } from './experiment';
import type { InstrumentModelId } from './instruments';

export interface ManipEquipment {
  /** Types de matériel conseillés. */
  types: Set<PartType>;
  /** Valeurs des résistances conseillées (Ω). */
  resistors: Set<number>;
}

const DIGITAL: InstrumentModelId[] = ['fluke', 'wavetek'];
const ANALOG: InstrumentModelId[] = ['avometer', 'analog-voltmeter', 'pekly'];

/**
 * Ce que la manipulation demande vraiment : composants du schéma (avec la valeur des résistances),
 * plaque si elle contient des résistances, et appareils de mesure utiles à ses questions.
 */
export function manipEquipment(lab: Lab, manip: Manipulation | undefined): ManipEquipment {
  const types = new Set<PartType>();
  const resistors = new Set<number>();
  if (!manip) return { types, resistors };
  let sources = 0;
  let meters = false;
  for (const c of manip.schema.components) {
    switch (c.type) {
      case 'dc-source':
        types.add(sources === 0 ? 'topward' : 'grey-supply');
        sources++;
        break;
      case 'battery':
        types.add('battery');
        break;
      case 'resistor':
        types.add('resistor');
        if (c.value !== undefined) resistors.add(c.value);
        break;
      case 'potentiometer':
        types.add(c.value === 55 ? 'pot55' : c.value === 10 ? 'rheostat' : 'pot2k2');
        break;
      case 'bulb':
      case 'switch':
        types.add(c.type);
        break;
      case 'ammeter':
      case 'voltmeter':
        meters = true;
        break;
    }
  }
  // La plaque et le bornier font partie du matériel du labo (supports, nœuds).
  if (types.has('resistor') && lab.equipment.includes('plaque')) types.add('plaque');
  if (lab.equipment.includes('bornier') && sources + types.size > 2) types.add('bornier');

  // Appareils : imposés par les questions, sinon ceux du labo.
  const measures = manip.questions.filter((q) => q.type === 'measure' || q.type === 'series');
  if (measures.length > 0 || meters) {
    const labMeters = lab.equipment.filter((t): t is InstrumentModelId => isInstrumentType(t));
    let imposed = false;
    for (const q of manip.questions) {
      if (q.type !== 'measure') continue;
      if (q.instruments?.length) {
        q.instruments.forEach((t) => types.add(t));
        imposed = true;
      } else if (q.genre) {
        const pool = (q.genre === 'analog' ? ANALOG : DIGITAL).filter((t) => labMeters.includes(t));
        (pool.length ? pool : [q.genre === 'analog' ? 'avometer' : 'fluke']).forEach((t) => types.add(t as PartType));
        imposed = true;
      }
    }
    if (!imposed) (labMeters.length ? labMeters : ['fluke' as const]).forEach((t) => types.add(t));
  }
  return { types, resistors };
}

export interface SourceSetpoint {
  ref: string;
  /** Appareil qui joue cette source sur la paillasse. */
  device: 'Topward' | 'alimentation grise';
  volts: number;
}

/** Tensions à régler (les alimentations démarrent toujours à 0 V). */
export function sourceSetpoints(manip: Manipulation | undefined): SourceSetpoint[] {
  if (!manip) return [];
  return manip.schema.components
    .filter((c) => c.type === 'dc-source' && typeof c.value === 'number')
    .map((c, i) => ({ ref: c.id, device: i === 0 ? 'Topward' : 'alimentation grise', volts: c.value as number }));
}

const fr = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');

/** « Règle la source sur 6 V » / « Règle E1 sur 10 V (Topward) et E2 sur 5 V (alimentation grise) ». */
export function setpointText(points: SourceSetpoint[]): string | null {
  if (points.length === 0) return null;
  if (points.length === 1) return `Règle la source sur ${fr(points[0].volts)} V (elle démarre à 0 V).`;
  return `Règle ${points.map((p) => `${p.ref} sur ${fr(p.volts)} V (${p.device})`).join(' et ')} : les alimentations démarrent à 0 V.`;
}

/** Polarité d'une borne : noire (COM, −), rouge (+, VΩ, A, calibres des appareils analogiques) ou neutre. */
function terminalPolarity(parts: readonly BenchPart[], ref: TerminalRef): 'black' | 'red' | null {
  const p = parts.find((q) => q.id === ref.partId);
  if (!p) return null;
  const t = PART_SPECS[p.type].terminals.find((q) => q.id === ref.terminal);
  if (!t) return null;
  if (t.id === 'COM' || t.id === '−' || t.label === '−') return 'black';
  if (t.id === '+' || t.id === 'VΩ' || t.id === 'A' || (isInstrumentType(p.type) && t.color === 'red')) return 'red';
  return null;
}

/**
 * Couleur automatique d'un câble : noir s'il part de COM ou −, rouge s'il part de +, VΩ, A ;
 * depuis une borne neutre (résistance, lampe…), on regarde l'arrivée ; sinon bleu
 * (même convention que l'aide au montage).
 */
export function autoCableColor(parts: readonly BenchPart[], from: TerminalRef, to?: TerminalRef): CableColor {
  return terminalPolarity(parts, from) ?? (to ? terminalPolarity(parts, to) : null) ?? 'blue';
}

/** « 1 kΩ ± 5 % — marron, noir, rouge, or » (option « Afficher les valeurs »). */
export function resistorTooltip(ohms: number): string {
  return `${formatOhms(ohms)} ± ${Math.round(toleranceOf(ohms) * 100)} % — ${resistorBands(ohms).join(', ')}`;
}

/**
 * Alerte « LEAD » façon Fluke : le mode choisi ne correspond pas aux bornes câblées
 * (mode A= avec la pointe dans VΩ, ou mode V= / Ω avec une pointe dans la borne A).
 */
export function leadAlert(part: BenchPart, cables: readonly { from: TerminalRef; to: TerminalRef }[]): string | null {
  if ((part.type !== 'fluke' && part.type !== 'wavetek') || !('state' in part)) return null;
  const used = new Set<string>();
  for (const c of cables) {
    if (c.from.partId === part.id) used.add(c.from.terminal);
    if (c.to.partId === part.id) used.add(c.to.terminal);
  }
  const mode = part.state.mode;
  if (mode === 'A' && used.has('VΩ') && !used.has('A')) return 'Mode A= mais le câble est dans la borne VΩ : un ampèremètre se branche sur A et COM.';
  if ((mode === 'V' || mode === 'ohm') && used.has('A')) {
    return `Mode ${mode === 'V' ? 'V=' : 'Ω'} mais un câble est dans la borne A : ${mode === 'V' ? 'un voltmètre' : 'un ohmmètre'} se branche sur VΩ et COM.`;
  }
  return null;
}
