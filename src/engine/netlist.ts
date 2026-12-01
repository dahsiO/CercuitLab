/**
 * Types de la netlist : description purement électrique d'un circuit.
 * Les nœuds sont des chaînes libres ; deux bornes portant le même identifiant
 * de nœud sont connectées.
 */

import type { BulbModel } from './bulb';

export type NodeId = string;

interface ElementCommon {
  id: string;
  /** Identifiant de l'appareil de mesure qui a généré cet élément (le cas échéant). */
  owner?: string;
}

/**
 * Source de tension. `internalResistance = 0` → source idéale (variable MNA),
 * sinon source réelle (modèle de Norton équivalent).
 * `currentLimit` : limitation de courant (alimentations de labo) → passage en
 * mode courant constant (CC) quand le courant débité dépasse la limite.
 */
export interface VoltageSourceElement extends ElementCommon {
  kind: 'vsource';
  pos: NodeId;
  neg: NodeId;
  emf: number;
  internalResistance: number;
  currentLimit?: number;
}

/**
 * Source de courant : débite `current` (A) qui sort par `to` et revient par `from`.
 * `probe` = source de test d'un ohmmètre (ne compte pas comme "circuit alimenté").
 */
export interface CurrentSourceElement extends ElementCommon {
  kind: 'isource';
  from: NodeId;
  to: NodeId;
  current: number;
  probe?: boolean;
}

export interface ResistorElement extends ElementCommon {
  kind: 'resistor';
  a: NodeId;
  b: NodeId;
  resistance: number;
}

/** Potentiomètre : piste a–b de résistance totale `resistance`, curseur en `position` ∈ [0,1] depuis a. */
export interface PotentiometerElement extends ElementCommon {
  kind: 'potentiometer';
  a: NodeId;
  b: NodeId;
  wiper: NodeId;
  resistance: number;
  position: number;
}

/** Fil idéal (résistance nulle) : les deux nœuds sont fusionnés. */
export interface WireElement extends ElementCommon {
  kind: 'wire';
  a: NodeId;
  b: NodeId;
}

export interface SwitchElement extends ElementCommon {
  kind: 'switch';
  a: NodeId;
  b: NodeId;
  closed: boolean;
}

/** Ampoule à filament de tungstène (non linéaire). */
export interface BulbElement extends ElementCommon {
  kind: 'bulb';
  a: NodeId;
  b: NodeId;
  model: BulbModel;
}

export type CircuitElement =
  | VoltageSourceElement
  | CurrentSourceElement
  | ResistorElement
  | PotentiometerElement
  | WireElement
  | SwitchElement
  | BulbElement;

export interface Netlist {
  elements: CircuitElement[];
}

/** Liste des nœuds référencés par un élément. */
export function elementNodes(e: CircuitElement): NodeId[] {
  switch (e.kind) {
    case 'vsource':
      return [e.pos, e.neg];
    case 'isource':
      return [e.from, e.to];
    case 'potentiometer':
      return [e.a, e.b, e.wiper];
    default:
      return [e.a, e.b];
  }
}
