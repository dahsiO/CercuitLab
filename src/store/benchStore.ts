/**
 * Store de la paillasse : pièces, câbles, sélection, état des appareils et
 * résultat de la simulation (recalculé à chaque modification).
 */

import { create } from 'zustand';
import { applyAssemblyAction, type AssemblyAction } from '../engine/assembly';
import { poseBetween } from '../engine/plate';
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
import { terminalPosition } from '../engine/bench';
import { defaultInstrumentState, INSTRUMENTS, type MeasureMode } from '../engine/instruments';
import { simulate, type SimulationResult } from '../engine/simulation';
import { buildBenchGraph, topologySignature, type BenchGraph } from '../engine/topology';
import { useCompetenceStore } from './competenceStore';
import { currentLab, currentManip, useExperimentStore } from './experimentStore';
import { toast } from './toastStore';
import { describeChange } from '../engine/benchDiff';
import { autoCableColor } from '../engine/equipment';
import { detectMistakes } from '../engine/mistakes';
import { PREDICTIONS } from '../content/pedagogy';
import { useNotebookStore } from './notebookStore';
import type { WhyId } from '../content/why';
import { useUiStore } from './uiStore';
import { loadBench, maxIdNumber, saveBench, type BenchSnapshot } from './benchPersistence';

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
  /** Couleur des prochains câbles : 'auto' = selon la borne de départ (noir depuis COM / −, rouge depuis + / VΩ / A). */
  cableColor: CableColor | 'auto';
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
  setCableColor: (c: CableColor | 'auto') => void;
  updatePart: (id: string, patch: PartPatch) => void;
  setOutput: (id: string, on: boolean) => void;
  setMode: (id: string, mode: MeasureMode) => void;
  setRange: (id: string, range: number | 'auto') => void;
  resetProtection: (id: string) => void;
  replaceBulb: (id: string) => void;
  clear: () => void;
  /** Historique (annuler / rétablir). */
  past: BenchSnapshot[];
  future: BenchSnapshot[];
  /** Mémorise l'état actuel avant une modification (pour Ctrl+Z). */
  checkpoint: () => void;
  /** Ajoute à l'historique l'état d'avant un geste (glisser, curseur), seulement s'il a changé quelque chose. */
  commitHistory: (before: BenchSnapshot) => void;
  /** Annule (avec un toast « Annulé : … » et un bouton Rétablir, sauf `silent`). */
  undo: (silent?: boolean) => void;
  redo: (silent?: boolean) => void;
  /** Charge la paillasse sauvegardée pour cette clé (labo/manipulation), si elle existe. */
  restore: (key: string) => boolean;
  /** Vide la paillasse et sa sauvegarde. */
  resetFor: (key: string) => void;
  /** Paillasse vide, sans historique (manipulation jamais montée). */
  loadEmpty: () => void;
  /** Charge un montage donné (paillasse initiale d'une manipulation), sans historique. */
  loadSnapshot: (snap: BenchSnapshot) => void;
  /** Enclenche une résistance posée sur deux bornes de la plaque expérimentale. */
  snapPart: (id: string) => void;
  /** Exécute une action de l'aide au montage (une seule entrée dans l'historique : Ctrl+Z l'annule). */
  applyAssist: (action: AssemblyAction) => void;
  recompute: () => void;
}

const SESSION_SEED = Date.now().toString(36);
let counter = 0;
const newId = (type: string) => `${type}-${++counter}`;
const HISTORY_LIMIT = 50;

/** Clé de sauvegarde de la manipulation en cours. */
export function benchKey(): string | null {
  const lab = currentLab();
  const manip = currentManip();
  return lab && manip ? `${lab.id}/${manip.id}` : null;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saveKey: string | null = null;
/** Sauvegarde différée (le curseur d'un rhéostat déclenche beaucoup de modifications). */
function scheduleSave(): void {
  saveKey = benchKey();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushBenchSave, 300);
}

/** Enregistre immédiatement la sauvegarde en attente (changement de manipulation, fermeture). */
export function flushBenchSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (!saveKey) return;
  const { parts, cables } = useBenchStore.getState();
  saveBench(saveKey, { parts, cables });
  saveKey = null;
}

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
    case 'plaque':
      return { ...base, type };
  }
}

/** Bouton « Pourquoi ? » d'un toast d'erreur. */
const why = (id: WhyId) => ({ label: 'Pourquoi ?', run: () => useUiStore.getState().openWhy(id) });
/** Erreurs de mesure en cours (signalées une fois, re-signalées si elles réapparaissent). */
const activeMistakes = new Set<string>();

/** Rhéostats déjà signalés en surchauffe (pour ne pas répéter l'avertissement). */
const overheated = new Set<string>();
export const RHEOSTAT_MAX_CURRENT = 2;
const PLATE_SNAP = 22;

/**
 * État restauré par annuler / rétablir : les alimentations gardent leur état
 * actuel (une alimentation qui réapparaît revient éteinte).
 */
function applySnapshot(snap: BenchSnapshot, current: readonly BenchPart[]): Pick<BenchState, 'parts' | 'cables'> {
  const parts = snap.parts.map((p) => {
    if (p.type !== 'topward' && p.type !== 'grey-supply') return p;
    const now = current.find((c) => c.id === p.id);
    return { ...p, outputOn: now && (now.type === 'topward' || now.type === 'grey-supply') ? now.outputOn : false };
  });
  return { parts, cables: snap.cables };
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
    cableColor: 'auto',
    sim: emptySim,
    graph: emptyGraph,
    signature: '',

    past: [],
    future: [],
    checkpoint: () =>
      set((s) => ({ past: [...s.past, { parts: s.parts, cables: s.cables }].slice(-HISTORY_LIMIT), future: [] })),
    commitHistory: (before) => {
      const { parts, cables } = get();
      if (before.parts === parts && before.cables === cables) return;
      set((s) => ({ past: [...s.past, before].slice(-HISTORY_LIMIT), future: [] }));
    },
    undo: (silent = false) => {
      const { past, parts, cables } = get();
      const prev = past[past.length - 1];
      if (!prev) {
        if (!silent) toast('info', 'Rien à annuler.', { key: 'history' });
        return;
      }
      if (!silent) {
        toast('info', `Annulé : ${describeChange(prev, { parts, cables })}`, {
          key: 'history',
          action: { label: 'Rétablir', run: () => get().redo() },
        });
      }
      mutate((s) => ({
        past: past.slice(0, -1),
        future: [...s.future, { parts, cables }],
        ...applySnapshot(prev, parts),
        selection: null,
        pending: null,
      }));
    },
    redo: (silent = false) => {
      const { future, parts, cables } = get();
      const next = future[future.length - 1];
      if (!next) return;
      if (!silent) {
        toast('info', `Rétabli : ${describeChange({ parts, cables }, next)}`, {
          key: 'history',
          action: { label: 'Annuler', run: () => get().undo() },
        });
      }
      mutate((s) => ({
        future: future.slice(0, -1),
        past: [...s.past, { parts, cables }],
        ...applySnapshot(next, parts),
        selection: null,
        pending: null,
      }));
    },
    restore: (key) => {
      const snap = loadBench(key);
      if (!snap) return false;
      counter = Math.max(counter, maxIdNumber(snap));
      set({ parts: snap.parts, cables: snap.cables, past: [], future: [], selection: null, pending: null });
      get().recompute();
      return true;
    },
    loadSnapshot: (snap) => {
      counter = Math.max(counter, maxIdNumber(snap));
      set({ parts: snap.parts, cables: snap.cables, past: [], future: [], selection: null, pending: null });
      get().recompute();
    },
    loadEmpty: () => {
      set({ parts: [], cables: [], past: [], future: [], selection: null, pending: null });
      get().recompute();
    },
    resetFor: (key) => {
      saveBench(key, { parts: [], cables: [] });
      set({ parts: [], cables: [], past: [], future: [], selection: null, pending: null });
      get().recompute();
    },

    addPart: (type, x, y, opts = {}) => {
      get().checkpoint();
      const id = newId(type);
      mutate((s) => ({ parts: [...s.parts, defaultPart(type, id, x, y, opts)], selection: { kind: 'part', id } }));
      return id;
    },
    movePart: (id, x, y) => {
      // Déplacer une pièce ne change pas le circuit : pas de recalcul.
      set((s) => ({ parts: s.parts.map((p) => (p.id === id ? { ...p, x, y } : p)) }));
      scheduleSave();
    },
    rotatePart: (id) => {
      get().checkpoint();
      set((s) => ({
        parts: s.parts.map((p) => (p.id === id ? { ...p, rotation: (((p.rotation + 90) % 360) as Rotation) } : p)),
      }));
      get().snapPart(id);
      scheduleSave();
    },
    removePart: (id) => {
      get().checkpoint();
      mutate((s) => ({
        parts: s.parts.filter((p) => p.id !== id),
        cables: s.cables.filter((c) => c.from.partId !== id && c.to.partId !== id),
        selection: null,
        pending: s.pending?.partId === id ? null : s.pending,
      }));
    },
    removeCable: (id) => {
      get().checkpoint();
      mutate((s) => ({ cables: s.cables.filter((c) => c.id !== id), selection: null }));
    },
    removeSelected: () => {
      const sel = get().selection;
      if (!sel) return;
      if (sel.kind === 'part') get().removePart(sel.id);
      else get().removeCable(sel.id);
    },
    select: (sel) => set({ selection: sel }),
    clickTerminal: (ref) => {
      const { pending, cableColor, parts } = get();
      if (!pending) {
        set({ pending: ref });
        return;
      }
      if (pending.partId === ref.partId && pending.terminal === ref.terminal) {
        set({ pending: null });
        return;
      }
      get().checkpoint();
      const id = newId('cable');
      mutate((s) => ({
        cables: [...s.cables, { id, from: pending, to: ref, color: cableColor === 'auto' ? autoCableColor(parts, pending, ref) : cableColor }],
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
        // « Prédis avant de mesurer » : la prédiction est demandée avant le premier allumage.
        const key = benchKey();
        if (key && PREDICTIONS[key] && !useNotebookStore.getState().predictions[key]) {
          useUiStore.getState().askPrediction({ key, partId: id });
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
        parts: s.parts.map((p) => (p.id === id && isInstrumentPart(p) ? { ...p, state: { ...p.state, tripped: false, blown: [] } } : p)),
      })),
    replaceBulb: (id) =>
      mutate((s) => ({ parts: s.parts.map((p) => (p.id === id && p.type === 'bulb' ? { ...p, burned: false, screwed: true } : p)) })),
    clear: () => {
      get().checkpoint();
      mutate(() => ({ parts: [], cables: [], selection: null, pending: null }));
    },

    snapPart: (id) => {
      const { parts, cables } = get();
      const part = parts.find((p) => p.id === id);
      if (!part || part.type !== 'resistor') return;
      const kept = cables.filter((c) => !(c.contact && (c.from.partId === id || c.to.partId === id)));
      const ends = PART_SPECS.resistor.terminals.map((t) => ({ t, pos: terminalPosition(part, t) }));
      for (const plate of parts) {
        if (plate.type !== 'plaque') continue;
        const holes = PART_SPECS.plaque.terminals.map((t) => ({ t, pos: terminalPosition(plate, t) }));
        const near = ends.map((e) => holes.find((h) => Math.hypot(h.pos.x - e.pos.x, h.pos.y - e.pos.y) <= PLATE_SNAP));
        if (!near[0] || !near[1] || near[0] === near[1]) continue;
        // Résistances en parallèle sur les deux mêmes bornes : légèrement décalées pour rester visibles.
        const pair = [near[0].t.id, near[1].t.id];
        const others = new Set(
          kept.filter((c) => c.contact && c.to.partId === plate.id && pair.includes(c.to.terminal) && c.from.partId !== id).map((c) => `${c.from.partId}:${c.to.terminal}`),
        );
        const stack = parts.filter((q) => q.id !== id && pair.every((h) => others.has(`${q.id}:${h}`))).length;
        const pose = poseBetween(near[0].pos, near[1].pos, stack);
        const contact = (k: 0 | 1) => ({
          id: newId('contact'),
          from: { partId: id, terminal: ends[k].t.id },
          to: { partId: plate.id, terminal: (near[k] as (typeof holes)[number]).t.id },
          color: 'black' as CableColor,
          contact: true,
        });
        mutate((s) => ({
          parts: s.parts.map((p) => (p.id === id ? { ...p, ...pose } : p)),
          cables: [...kept, contact(0), contact(1)],
        }));
        return;
      }
      if (kept.length !== cables.length) mutate(() => ({ cables: kept }));
    },

    applyAssist: (action) => {
      if (action.kind === 'verify') return;
      get().checkpoint();
      mutate((s) => ({ ...applyAssemblyAction({ parts: s.parts, cables: s.cables }, action, SESSION_SEED), selection: null, pending: null }));
    },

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
          toast('warning', 'Tu modifies le montage sous tension ! Au labo, on coupe la source avant de recâbler. Le montage devra être re-vérifié.', {
            action: why('alim-eteinte'),
            duration: 9000,
          });
          exp.recordIncident('error');
        }
      }

      const sim = simulate({ ...benchToNetlist(parts, cables), realistic: isRealistic() });

      // Événements destructifs : on les inscrit dans l'état des pièces.
      if (sim.events.length > 0) {
        const tripped = new Set<string>();
        const blown = new Map<string, string[]>();
        const burned = new Set<string>();
        for (const ev of sim.events) {
          if (ev.type === 'protection-tripped') {
            const def = INSTRUMENTS[ev.model];
            if (ev.terminal) {
              blown.set(ev.instrumentId, [...(blown.get(ev.instrumentId) ?? []), ev.terminal]);
              toast('danger', `Le fusible du calibre ${ev.terminal === '1' ? '1 A' : `${ev.terminal.replace('m', '')} mA`} du ${def.name} a fondu (${(ev.current * 1000).toFixed(0)} mA) ! Choisis une borne de calibre plus grand, puis remplace le fusible.`);
              exp.recordIncident('fuse');
              continue;
            }
            tripped.add(ev.instrumentId);
            if (def.protection === 'cutout') {
              toast('danger', `Le disjoncteur de l’${def.name} a sauté ! Courant ou tension trop grand pour le calibre. Corrige le branchement ou le calibre, puis réarme-le.`);
            } else {
              const cc = [...sim.solution.sourceMode.values()].includes('CC');
              toast(
                'danger',
                `Le fusible du ${def.name} a fondu (${ev.current.toFixed(2)} A dans le shunt) !${cc ? ' L’alimentation est passée en limitation de courant (CC).' : ''} Un ampèremètre se branche en série, jamais en parallèle, avec un calibre suffisant. Il reste inutilisable en A= tant que tu n’as pas remplacé le fusible.`,
                { action: why('amperemetre-serie') },
              );
            }
            exp.recordIncident(def.protection === 'cutout' ? 'cutout' : 'fuse');
          } else {
            burned.add(ev.elementId);
            toast('danger', `L’ampoule a grillé : ${Math.abs(ev.voltage).toFixed(1)} V à ses bornes, bien plus que les 6 V indiqués sur la boîte. Remplace-la.`);
            exp.recordIncident('bulb');
          }
        }
        parts = parts.map((p) => {
          if (blown.has(p.id) && isInstrumentPart(p)) return { ...p, state: { ...p.state, blown: [...(p.state.blown ?? []), ...(blown.get(p.id) ?? [])] } };
          if (tripped.has(p.id) && isInstrumentPart(p)) return { ...p, state: { ...p.state, tripped: true } };
          if (burned.has(p.id) && p.type === 'bulb') return { ...p, burned: true };
          return p;
        });
      }
      // Rhéostat 10 Ω – 2 A : surveillance du courant dans le bobinage.
      for (const p of parts) {
        if (p.type !== 'rheostat') continue;
        const i = Math.max(Math.abs(sim.solution.currents.get(`${p.id}:aw`) ?? 0), Math.abs(sim.solution.currents.get(`${p.id}:wb`) ?? 0));
        if (i > RHEOSTAT_MAX_CURRENT && !overheated.has(p.id)) {
          overheated.add(p.id);
          toast('warning', `Le rhéostat est traversé par ${i.toFixed(2)} A, plus que les 2 A admissibles : le bobinage surchauffe ! Augmente la résistance ou baisse la tension.`);
        } else if (i <= RHEOSTAT_MAX_CURRENT) overheated.delete(p.id);
      }
      // Erreurs de mesure : on laisse la conséquence physique se produire, puis on l'explique.
      const mistakes = graph.voltmeters.length + graph.ohmmeters.length > 0 ? detectMistakes(parts, cables, graph, sim, isRealistic()) : [];
      const now = new Set(mistakes.map((m) => `${m.kind}:${m.instrumentId}`));
      for (const m of mistakes) {
        const key = `${m.kind}:${m.instrumentId}`;
        if (activeMistakes.has(key)) continue;
        toast('danger', m.message, { action: why(m.topic), duration: 10000 });
        exp.recordIncident('error');
      }
      activeMistakes.clear();
      now.forEach((k) => activeMistakes.add(k));
      set({ parts, sim, graph, signature });
      scheduleSave();
    },
  };
});

export function partName(type: PartType): string {
  return PART_SPECS[type].name;
}
