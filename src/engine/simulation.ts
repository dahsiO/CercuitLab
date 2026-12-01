/**
 * Simulation complète d'un montage : circuit + appareils de mesure.
 * Gère les événements « destructifs » (fusible, disjoncteur, ampoule grillée)
 * et le calibre automatique, en re-résolvant jusqu'à stabilité.
 */

import {
  autoRangeFor,
  peklyBlownTerminal,
  expandInstrument,
  protectionTrips,
  readInstrument,
  type InstrumentInstance,
  type InstrumentModelId,
  type Reading,
} from './instruments';
import type { CircuitElement } from './netlist';
import { solveCircuit, type Solution } from './solver';

export interface SimulationInput {
  elements: CircuitElement[];
  instruments: InstrumentInstance[];
  realistic: boolean;
}

export type SimulationEvent =
  | { type: 'protection-tripped'; instrumentId: string; model: InstrumentModelId; current: number; terminal?: string }
  | { type: 'bulb-burned'; elementId: string; voltage: number };

export interface SimulationResult {
  solution: Solution;
  readings: Map<string, Reading>;
  events: SimulationEvent[];
  autoRanges: Map<string, number>;
}

export function simulate(input: SimulationInput): SimulationResult {
  const tripped = new Set<string>(input.instruments.filter((i) => i.state.tripped).map((i) => i.id));
  const blown = new Map<string, string[]>(input.instruments.map((i) => [i.id, i.state.blown ?? []]));
  const burned = new Set<string>();
  const autoRanges = new Map<string, number>();
  const events: SimulationEvent[] = [];
  let solution: Solution | null = null;
  let instruments: InstrumentInstance[] = input.instruments;
  let autoChanges = 0;

  for (let pass = 0; pass < 20; pass++) {
    instruments = input.instruments.map((i) => {
      const b = blown.get(i.id) ?? [];
      const st = tripped.has(i.id) && !i.state.tripped ? { ...i.state, tripped: true } : i.state;
      return b.length !== (i.state.blown ?? []).length || st !== i.state ? { ...i, state: { ...st, blown: b } } : i;
    });
    const elements: CircuitElement[] = input.elements.filter((e) => !burned.has(e.id));
    for (const inst of instruments) elements.push(...expandInstrument(inst, input.realistic, autoRanges.get(inst.id)));
    solution = solveCircuit({ elements });

    // 1. Protections des appareils (réaction la plus rapide).
    let fuseBlown = false;
    for (const i of instruments) {
      const b = peklyBlownTerminal(i, solution);
      if (!b) continue;
      blown.set(i.id, [...(blown.get(i.id) ?? []), b.terminal]);
      events.push({ type: 'protection-tripped', instrumentId: i.id, model: i.model, current: b.current, terminal: b.terminal });
      fuseBlown = true;
    }
    if (fuseBlown) continue;
    const newlyTripped = instruments.filter((i) => protectionTrips(i, solution as Solution));
    if (newlyTripped.length > 0) {
      for (const i of newlyTripped) {
        tripped.add(i.id);
        events.push({
          type: 'protection-tripped',
          instrumentId: i.id,
          model: i.model,
          current: Math.abs(solution.currents.get(`${i.id}:shunt`) ?? 0),
        });
      }
      continue;
    }

    // 2. Calibre automatique (le shunt dépend du calibre).
    let rangeChanged = false;
    if (autoChanges < 6) {
      for (const inst of instruments) {
        const idx = autoRangeFor(inst, solution);
        if (idx !== undefined && autoRanges.get(inst.id) !== idx) {
          autoRanges.set(inst.id, idx);
          rangeChanged = true;
        }
      }
    }
    if (rangeChanged) {
      autoChanges++;
      continue;
    }

    // 3. Ampoules en surtension.
    let burnedNow = false;
    for (const e of input.elements) {
      if (e.kind !== 'bulb' || burned.has(e.id)) continue;
      const st = solution.bulbs.get(e.id);
      if (st && Math.abs(st.voltage) > e.model.burnFactor * e.model.ratedVoltage) {
        burned.add(e.id);
        events.push({ type: 'bulb-burned', elementId: e.id, voltage: st.voltage });
        burnedNow = true;
      }
    }
    if (burnedNow) continue;
    break;
  }

  const sol = solution as Solution;
  const readings = new Map<string, Reading>();
  for (const inst of instruments) readings.set(inst.id, readInstrument(inst, sol, input.realistic, autoRanges.get(inst.id)));
  return { solution: sol, readings, events, autoRanges };
}
