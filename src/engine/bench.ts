/**
 * Paillasse : pièces posées et câbles tirés entre leurs bornes.
 * Conversion en netlist + instances d'appareils pour la simulation.
 */

import { LAB_BULB } from './bulb';
import { isInstrumentType, PART_SPECS, POT_RESISTANCE, type PartType, type TerminalDef } from './catalog';
import type { InstrumentInstance, InstrumentModelId, InstrumentState } from './instruments';
import type { CircuitElement, NodeId } from './netlist';

export type Rotation = 0 | 90 | 180 | 270;

interface BasePart {
  id: string;
  x: number;
  y: number;
  rotation: Rotation;
}

export interface TopwardPart extends BasePart {
  type: 'topward';
  voltage: number;
  currentLimit: number;
  outputOn: boolean;
}
export interface GreySupplyPart extends BasePart {
  type: 'grey-supply';
  voltage: number;
  outputOn: boolean;
}
export interface BatteryPart extends BasePart {
  type: 'battery';
  emf: number;
  internalResistance: number;
}
export interface ResistorPart extends BasePart {
  type: 'resistor';
  nominal: number;
  actual: number;
}
export interface PotPart extends BasePart {
  type: 'pot55' | 'pot2k2' | 'rheostat';
  /** Position du curseur depuis la borne a, ∈ [0, 1]. */
  position: number;
}
export interface BulbPart extends BasePart {
  type: 'bulb';
  screwed: boolean;
  burned: boolean;
}
export interface SwitchPart extends BasePart {
  type: 'switch';
  closed: boolean;
}
export interface BornierPart extends BasePart {
  type: 'bornier';
}
/** Plaque expérimentale : 8 bornes indépendantes (aucune liaison interne). */
export interface PlaquePart extends BasePart {
  type: 'plaque';
}
export interface InstrumentPart extends BasePart {
  type: InstrumentModelId;
  state: InstrumentState;
}

export type BenchPart =
  | TopwardPart
  | GreySupplyPart
  | BatteryPart
  | ResistorPart
  | PotPart
  | BulbPart
  | SwitchPart
  | BornierPart
  | PlaquePart
  | InstrumentPart;

export interface TerminalRef {
  partId: string;
  terminal: string;
}

export type CableColor = 'red' | 'black' | 'blue' | 'yellow' | 'green';

export interface Cable {
  id: string;
  from: TerminalRef;
  to: TerminalRef;
  color: CableColor;
  /** Contact direct (patte d'une résistance posée sur une borne de la plaque) : pas de câble dessiné. */
  contact?: boolean;
}

export const EARTH_NODE = 'EARTH';
export const GREY_SUPPLY_LIMIT = 1;

export function terminalNode(ref: TerminalRef): NodeId {
  return `${ref.partId}.${ref.terminal}`;
}

export function isInstrumentPart(p: BenchPart): p is InstrumentPart {
  return isInstrumentType(p.type);
}

/** Position absolue d'une borne (rotation autour du centre de la pièce). */
export function terminalPosition(part: Pick<BenchPart, 'x' | 'y' | 'rotation' | 'type'>, t: TerminalDef): { x: number; y: number } {
  const rad = (part.rotation * Math.PI) / 180;
  const c = Math.round(Math.cos(rad));
  const s = Math.round(Math.sin(rad));
  return { x: part.x + t.x * c - t.y * s, y: part.y + t.x * s + t.y * c };
}

export function partTerminals(part: Pick<BenchPart, 'type'>): TerminalDef[] {
  return PART_SPECS[part.type as PartType].terminals;
}

export interface BenchNetlist {
  elements: CircuitElement[];
  instruments: InstrumentInstance[];
}

/** Netlist électrique de la paillasse (sans les éléments internes des appareils). */
export function benchToNetlist(parts: readonly BenchPart[], cables: readonly Cable[]): BenchNetlist {
  const elements: CircuitElement[] = [];
  const instruments: InstrumentInstance[] = [];
  const n = (partId: string, terminal: string) => terminalNode({ partId, terminal });

  for (const c of cables) elements.push({ kind: 'wire', id: c.id, a: terminalNode(c.from), b: terminalNode(c.to) });

  for (const p of parts) {
    switch (p.type) {
      case 'topward':
        if (p.outputOn) {
          elements.push({
            kind: 'vsource',
            id: p.id,
            pos: n(p.id, '+'),
            neg: n(p.id, '−'),
            emf: p.voltage,
            internalResistance: 0,
            currentLimit: p.currentLimit,
          });
        }
        elements.push({ kind: 'wire', id: `${p.id}:earth`, a: n(p.id, 'terre'), b: EARTH_NODE });
        break;
      case 'grey-supply':
        if (p.outputOn) {
          elements.push({
            kind: 'vsource',
            id: p.id,
            pos: n(p.id, '+'),
            neg: n(p.id, '−'),
            emf: p.voltage,
            internalResistance: 0,
            currentLimit: GREY_SUPPLY_LIMIT,
          });
        }
        break;
      case 'battery':
        elements.push({
          kind: 'vsource',
          id: p.id,
          pos: n(p.id, '+'),
          neg: n(p.id, '−'),
          emf: p.emf,
          internalResistance: p.internalResistance,
        });
        break;
      case 'resistor':
        elements.push({ kind: 'resistor', id: p.id, a: n(p.id, 'a'), b: n(p.id, 'b'), resistance: p.actual });
        break;
      case 'pot55':
      case 'pot2k2':
      case 'rheostat':
        elements.push({
          kind: 'potentiometer',
          id: p.id,
          a: n(p.id, 'a'),
          b: n(p.id, 'b'),
          wiper: n(p.id, 'w'),
          resistance: POT_RESISTANCE[p.type],
          position: p.position,
        });
        break;
      case 'bulb':
        if (p.screwed && !p.burned) elements.push({ kind: 'bulb', id: p.id, a: n(p.id, 'a'), b: n(p.id, 'b'), model: LAB_BULB });
        break;
      case 'switch':
        elements.push({ kind: 'switch', id: p.id, a: n(p.id, 'a'), b: n(p.id, 'b'), closed: p.closed });
        break;
      case 'plaque':
        break;
      case 'bornier': {
        const ts = partTerminals(p);
        for (let i = 1; i < ts.length; i++) {
          elements.push({ kind: 'wire', id: `${p.id}:bus${i}`, a: n(p.id, ts[0].id), b: n(p.id, ts[i].id) });
        }
        break;
      }
      default: {
        const nodes: Record<string, NodeId> = {};
        for (const t of partTerminals(p)) nodes[t.id] = n(p.id, t.id);
        instruments.push({ id: p.id, model: p.type, state: p.state, nodes });
      }
    }
  }
  return { elements, instruments };
}

/** Une alimentation (hors piles) est-elle allumée ? */
export function anySupplyOn(parts: readonly BenchPart[]): boolean {
  return parts.some((p) => (p.type === 'topward' || p.type === 'grey-supply') && p.outputOn);
}
