/**
 * Store de la paillasse : pièces, câbles, sélection, état des appareils et
 * résultat de la simulation (recalculé à chaque modification).
 */

import { create } from 'zustand';
import {
  anySupplyOn,
  benchToNetlist,
  isInstrumentPart,
  type BenchPart,
  type Cable,
  type CableColor,
  type Rotation,
  type TerminalRef,
} from '../engine/bench';
import { actualResistance, isInstrumentType, PART_SPECS, randomBattery, type PartType } from '../engine/catalog';
import { defaultInstrumentState, INSTRUMENTS, type MeasureMode } from '../engine/instruments';
import { simulate, type SimulationResult } from '../engine/simulation';
import { buildBenchGraph, topologySignature, type BenchGraph } from '../engine/topology';
import { useCompetenceStore } from './competenceStore';
import { currentLab, currentManip, useExperimentStore } from './experimentStore';
import { toast } from './toastStore';

/** Omit distributif : conserve les propriétés propres à chaque type de pièce. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type PartPatch = Partial<DistributiveOmit<BenchPart, 'id' | 'type'>>;

export type Selection = { kind: 'part'; id: string } | { kind: 'cable'; id: string } | null;

export interface NewPartOptions {
  nominal?: number;
}

interface BenchState {
  parts: BenchPart[];
  cables: Cable[];
  selection: Selection;
  pending: TerminalRef | null;
  cableColor: CableColor;
  sim: SimulationResult;
  graph: BenchGraph;
  signature: string;

  addPart: (type: PartType, x: number, y: number, opts?: NewPartOptions) => string;
  movePart: (id: string, x: number, y: number) => void;
  rotatePart: (id: string) => void;
  removePart: (id: string) => void;
  removeCable: (id: string) => void;
  removeSelected: () => void;
  select: (sel: Selection) => void;
  clickTerminal: (ref: TerminalRef) => void;
  cancelPending: () => void;
  setCableColor: (c: CableColor) => void;
  updatePart: (id: string, patch: PartPatch) => void;
  setOutput: (id: string, on: boolean) => void;
  setMode: (id: string, mode: MeasureMode) => void;
  setRange: (id: string, range: number | 'auto') => void;
  resetProtection: (id: string) => void;
  replaceBulb: (id: string) => void;
  clear: () => void;
  recompute: () => void;
}

const SESSION_SEED = Date.now().toString(36);
let counter = 0;
const newId = (type: string) => `${type}-${++counter}`;

export function isRealistic(): boolean {
  return useCompetenceStore.getState().realistic || currentLab()?.forceRealistic === true || currentManip()?.forceRealistic === true;
}

function defaultPart(type: PartType, id: string, x: number, y: number, opts: NewPartOptions): BenchPart {
  const base = { id, x, y, rotation: 0 as Rotation };
  if (isInstrumentType(type)) return { ...base, type, state: defaultInstrumentState(type) };
  switch (type) {
    case 'topward':
      return { ...base, type, voltage: 0, currentLimit: 1, outputOn: false };
    case 'grey-supply':
      return { ...base, type, voltage: 0, outputOn: false };
    case 'battery':
      return { ...base, type, ...randomBattery(`${SESSION_SEED}:${id}`) };
    case 'resistor': {
      const nominal = opts.nominal ?? 1000;
      return { ...base, type, nominal, actual: actualResistance(nominal, `${SESSION_SEED}:${id}`) };
    }
    case 'pot55':
    case 'pot2k2':
    case 'rheostat':
      return { ...base, type, position: 0.5 };
    case 'bulb':
      return { ...base, type, screwed: true, burned: false };
    case 'switch':
      return { ...base, type, closed: false };
    case 'bornier':
      return { ...base, type };
  }
}

const emptyGraph = buildBenchGraph([], []);
const emptySim = simulate({ elements: [], instruments: [], realistic: false });

export const useBenchStore = create<BenchState>()((set, get) => {
  /** Applique une modification puis relance la simulation. */
  const mutate = (fn: (s: BenchState) => Partial<BenchState>) => {
    set(fn(get()));
    get().recompute();
  };

  return {
    parts: [],
    cables: [],
    selection: null,
    pending: null,
    cableColor: 'red',
    sim: emptySim,
    graph: emptyGraph,
    signature: '',

    addPart: (type, x, y, opts = {}) => {
      const id = newId(type);
      mutate((s) => ({ parts: [...s.parts, defaultPart(type, id, x, y, opts)], selection: { kind: 'part', id } }));
      return id;
    },
    movePart: (id, x, y) => {
      // Déplacer une pièce ne change pas le circuit : pas de recalcul.
      set((s) => ({ parts: s.parts.map((p) => (p.id === id ? { ...p, x, y } : p)) }));
    },
    rotatePart: (id) =>
      set((s) => ({
        parts: s.parts.map((p) => (p.id === id ? { ...p, rotation: (((p.rotation + 90) % 360) as Rotation) } : p)),
      })),
    removePart: (id) =>
      mutate((s) => ({
        parts: s.parts.filter((p) => p.id !== id),
        cables: s.cables.filter((c) => c.from.partId !== id && c.to.partId !== id),
        selection: null,
        pending: s.pending?.partId === id ? null : s.pending,
      })),
    removeCable: (id) => mutate((s) => ({ cables: s.cables.filter((c) => c.id !== id), selection: null })),
    removeSelected: () => {
      const sel = get().selection;
      if (!sel) return;
      if (sel.kind === 'part') get().removePart(sel.id);
      else get().removeCable(sel.id);
    },
    select: (sel) => set({ selection: sel }),
    clickTerminal: (ref) => {
      const { pending, cableColor } = get();
      if (!pending) {
        set({ pending: ref });
        return;
      }
      if (pending.partId === ref.partId && pending.terminal === ref.terminal) {
        set({ pending: null });
        return;
      }
      const id = newId('cable');
      mutate((s) => ({
        cables: [...s.cables, { id, from: pending, to: ref, color: cableColor }],
        pending: null,
        selection: { kind: 'cable', id },
      }));
    },
    cancelPending: () => set({ pending: null }),
    setCableColor: (c) => set({ cableColor: c }),
    updatePart: (id, patch) =>
      mutate((s) => ({ parts: s.parts.map((p) => (p.id === id ? ({ ...p, ...patch } as BenchPart) : p)) })),
    setOutput: (id, on) => {
      if (on) {
        const exp = useExperimentStore.getState();
        const manip = currentManip();
        if (manip?.requiresVerification && exp.verifiedSignature !== get().signature) {
          toast('warning', 'Comme au labo : fais d’abord vérifier ton montage (bouton « Faire vérifier le montage ») avant d’allumer la source.');
          return;
        }
      }
      mutate((s) => ({
        parts: s.parts.map((p) => (p.id === id && (p.type === 'topward' || p.type === 'grey-supply') ? { ...p, outputOn: on } : p)),
      }));
    },
    setMode: (id, mode) =>
      mutate((s) => ({
        parts: s.parts.map((p) => {
          if (p.id !== id || !isInstrumentPart(p)) return p;
          const def = INSTRUMENTS[p.type];
          const range = def.autoRange ? 'auto' : 0;
          return { ...p, state: { ...p.state, mode, range: mode === p.state.mode ? p.state.range : range } };
        }),
      })),
    setRange: (id, range) =>
      mutate((s) => ({
        parts: s.parts.map((p) => (p.id === id && isInstrumentPart(p) ? { ...p, state: { ...p.state, range } } : p)),
      })),
    resetProtection: (id) =>
      mutate((s) => ({
        parts: s.parts.map((p) => (p.id === id && isInstrumentPart(p) ? { ...p, state: { ...p.state, tripped: false } } : p)),
      })),
    replaceBulb: (id) =>
      mutate((s) => ({ parts: s.parts.map((p) => (p.id === id && p.type === 'bulb' ? { ...p, burned: false, screwed: true } : p)) })),
    clear: () => mutate(() => ({ parts: [], cables: [], selection: null, pending: null })),

    recompute: () => {
      let { parts } = get();
      // (parts est réassigné plus bas si des événements destructifs surviennent)
      const { cables } = get();
      const graph = buildBenchGraph(parts, cables);
      const signature = topologySignature(graph);

      // Montage modifié après vérification : la vérification est perdue (il faudra la refaire
      // pour rallumer la source). La source n'est pas coupée : recâbler sous tension a des
      // conséquences physiques (fusible, ampoule), comme au labo.
      const exp = useExperimentStore.getState();
      const manip = currentManip();
      if (exp.verifiedSignature !== null && signature !== exp.verifiedSignature) {
        exp.invalidateVerification();
        if (manip?.requiresVerification && anySupplyOn(parts)) {
          toast('warning', 'Tu modifies le montage sous tension ! Au labo, on coupe la source avant de recâbler. Le montage devra être re-vérifié.');
        }
      }

      const sim = simulate({ ...benchToNetlist(parts, cables), realistic: isRealistic() });

      // Événements destructifs : on les inscrit dans l'état des pièces.
      if (sim.events.length > 0) {
        const tripped = new Set<string>();
        const burned = new Set<string>();
        for (const ev of sim.events) {
          if (ev.type === 'protection-tripped') {
            tripped.add(ev.instrumentId);
            const def = INSTRUMENTS[ev.model];
            if (def.protection === 'cutout') {
              toast('danger', `Le disjoncteur de l’${def.name} a sauté ! Courant ou tension trop grand pour le calibre. Corrige le branchement ou le calibre, puis réarme-le.`);
            } else {
              toast('danger', `Le fusible du ${def.name} a fondu (${ev.current.toFixed(2)} A dans le shunt) ! Un ampèremètre se branche en série, jamais en parallèle, avec un calibre suffisant. Remplace le fusible.`);
            }
            exp.recordIncident(def.protection === 'cutout' ? 'cutout' : 'fuse');
          } else {
            burned.add(ev.elementId);
            toast('danger', `L’ampoule a grillé : ${Math.abs(ev.voltage).toFixed(1)} V à ses bornes, bien plus que les 6 V indiqués sur la boîte. Remplace-la.`);
            exp.recordIncident('bulb');
          }
        }
        parts = parts.map((p) => {
          if (tripped.has(p.id) && isInstrumentPart(p)) return { ...p, state: { ...p.state, tripped: true } };
          if (burned.has(p.id) && p.type === 'bulb') return { ...p, burned: true };
          return p;
        });
      }
      set({ parts, sim, graph, signature });
    },
  };
});

export function partName(type: PartType): string {
  return PART_SPECS[type].name;
}
