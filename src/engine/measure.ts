/**
 * `measure()` : mesure ponctuelle d'une grandeur par un appareil branché entre
 * deux nœuds d'une netlist. Renvoie la valeur affichée (arrondie selon la
 * résolution et le calibre) ET la valeur vraie (sans perturbation de
 * l'appareil), utilisée pour la correction.
 */

import {
  defaultInstrumentState,
  INSTRUMENTS,
  OHMMETER_TEST_CURRENT,
  type InstrumentModelId,
  type InstrumentState,
  type Reading,
} from './instruments';
import type { Netlist, NodeId } from './netlist';
import { simulate, type SimulationEvent } from './simulation';
import { solveCircuit, voltageBetween } from './solver';

export interface Probes {
  /** Nœud relié à la borne COM (ou −). */
  com: NodeId;
  /** Nœud relié à la borne d'entrée. */
  input: NodeId;
  /** Borne d'entrée utilisée ('VΩ', 'A', '+', '3', '15', '30'…). Par défaut : selon le mode. */
  terminal?: string;
}

export interface InstrumentSettings {
  model: InstrumentModelId;
  state?: Partial<InstrumentState>;
}

export interface MeasureResult {
  reading: Reading;
  /** Valeur vraie (SI) de la grandeur, sans l'appareil ; null si non définie. */
  trueValue: number | null;
  events: SimulationEvent[];
}

function defaultTerminal(model: InstrumentModelId, mode: InstrumentState['mode']): string {
  if (model === 'fluke' || model === 'wavetek') return mode === 'A' ? 'A' : 'VΩ';
  if (model === 'avometer') return '+';
  if (model === 'pekly') return '1';
  return '30';
}

export function measure(
  netlist: Netlist,
  probes: Probes,
  instrument: InstrumentSettings,
  options: { realistic: boolean } = { realistic: false },
): MeasureResult {
  const def = INSTRUMENTS[instrument.model];
  const state: InstrumentState = { ...defaultInstrumentState(instrument.model), ...instrument.state };
  const terminal = probes.terminal ?? defaultTerminal(instrument.model, state.mode);
  const id = '__meter';
  const nodes: Record<string, NodeId> = {};
  for (const t of def.terminals) nodes[t.id] = `${id}.${t.id}`;
  nodes.COM = probes.com;
  nodes[terminal] = probes.input;

  const sim = simulate({
    elements: netlist.elements,
    instruments: [{ id, model: instrument.model, state, nodes }],
    realistic: options.realistic,
  });
  const reading = sim.readings.get(id) as Reading;

  // Valeur vraie.
  let trueValue: number | null = null;
  if (state.mode === 'V') {
    trueValue = voltageBetween(solveCircuit(netlist), probes.input, probes.com);
  } else if (state.mode === 'A') {
    const sol = solveCircuit({
      elements: [...netlist.elements, { kind: 'resistor', id: '__true', a: probes.input, b: probes.com, resistance: 1e-9 }],
    });
    trueValue = sol.ok ? (sol.currents.get('__true') ?? null) : null;
  } else if (state.mode === 'ohm') {
    const sol = solveCircuit({
      elements: [
        ...netlist.elements,
        { kind: 'isource', id: '__true', from: probes.com, to: probes.input, current: OHMMETER_TEST_CURRENT, probe: true },
      ],
    });
    const u = voltageBetween(sol, probes.input, probes.com);
    trueValue = u === null ? null : u / OHMMETER_TEST_CURRENT;
  }
  return { reading, trueValue, events: sim.events };
}
