/**
 * Aide au montage (3 niveaux) : indice, étape suivante (une action mise en
 * surbrillance, « Faire pour moi ») et montage automatique animé (pause,
 * étape suivante / précédente, vitesse). Le plan est recalculé à partir de la
 * paillasse à chaque modification : l'aide repart toujours de l'état actuel.
 */

import { create } from 'zustand';
import { actionKey, conventionAffordable, DEFAULT_AREA, nextAssemblyStep, planAssembly, stepText, type AssemblyInput, type AssemblyStep } from '../engine/assembly';
import { findImprovements } from '../engine/improvements';
import { firstViolation } from '../engine/constraints';
import { buildBenchGraph, compareTopology } from '../engine/topology';
import { useBenchStore } from './benchStore';
import { confirmDialog } from './confirmStore';
import { currentLab, currentManip, useExperimentStore } from './experimentStore';
import { isAssisted, useNotebookStore, type AidKind } from './notebookStore';
import { useUiStore } from './uiStore';

export type AssistMode = 'idle' | 'hint' | 'step' | 'auto';
export type AssistSpeed = 0.5 | 1 | 2;

/** Animation en cours sur la paillasse (composant qui glisse depuis l'armoire, câble qui se trace). */
export type AssistAnim = { kind: 'part'; id: string; dx: number; dy: number; seq: number } | { kind: 'cable'; id: string; seq: number } | null;

interface AssistState {
  mode: AssistMode;
  hint: string | null;
  /** Action mise en surbrillance (étape suivante) ou prochaine action du montage automatique. */
  step: AssemblyStep | null;
  stepKey: string | null;
  /** Étape suivante : l'action affichée a été réalisée (par le joueur ou « Faire pour moi »). */
  stepDone: boolean;
  /** Montage automatique. */
  playing: boolean;
  speed: AssistSpeed;
  /** Actions exécutées par le montage automatique (pour « étape précédente »). */
  executed: AssemblyStep['kind'][];
  remaining: number;
  /** Dernière explication du montage automatique (action qui vient d'être faite). */
  lastText: string | null;
  anim: AssistAnim;
  /** Zone visible de la paillasse, pour placer les composants. */
  benchView: { width: number; height: number };

  showHint: () => void;
  showStep: () => Promise<void>;
  doStep: () => void;
  startAuto: () => Promise<void>;
  togglePlay: () => void;
  nextAuto: () => void;
  prevAuto: () => void;
  setSpeed: (s: AssistSpeed) => void;
  close: () => void;
  refresh: () => void;
}

/** Durée d'une étape du montage automatique à vitesse 1 (ms). */
export const AUTO_STEP_MS = 1800;

function manipKey(): string | null {
  const lab = currentLab();
  const manip = currentManip();
  return lab && manip ? `${lab.id}/${manip.id}` : null;
}

export function assemblyInput(): AssemblyInput | null {
  const manip = currentManip();
  if (!manip) return null;
  const bench = useBenchStore.getState();
  const exp = useExperimentStore.getState();
  return {
    schema: manip.schema,
    parts: bench.parts,
    cables: bench.cables,
    requiresVerification: manip.requiresVerification,
    verified: exp.verifiedSignature !== null && exp.verifiedSignature === bench.signature,
    area: useAssistStore.getState().benchView,
    minimizeCables: manip.challenge === 'min-cables',
    ...(manip.plateLayout ? { plateLayout: manip.plateLayout } : {}),
  };
}

/** Explication d'une étape : règles de la plaque en long la première fois (mémorisé), puis en bref. */
export function explain(step: AssemblyStep): string {
  return stepText(step, new Set(useNotebookStore.getState().plateRulesSeen));
}

/**
 * Message de fin (montage automatique terminé, ou rien à faire) : tient compte
 * de la vérification déjà faite.
 */
export function doneMessage(): string {
  const manip = currentManip();
  const input = assemblyInput();
  if (!manip || !input) return '';
  const hasSupply = manip.schema.components.some((c) => c.type === 'dc-source');
  const next = nextAssemblyStep(input);
  if (next && next.kind !== 'verify') return 'Le montage n’est pas encore terminé.';
  if (manip.requiresVerification && !input.verified) return 'Le montage est terminé : clique sur « Faire vérifier le montage » avant d’allumer la source.';
  if (manip.requiresVerification) return hasSupply ? 'Montage vérifié ✓, règle la source et allume-la.' : 'Montage vérifié ✓.';
  return hasSupply ? 'Montage terminé ✓, règle la source et allume-la.' : 'Montage terminé ✓.';
}

/** Indice pour la paillasse actuelle : prochaine étape, ou (montage complet) amélioration possible. */
export function computeHint(input: AssemblyInput): string {
  const step = nextAssemblyStep(input);
  // Montage juste électriquement mais pas dans la variante demandée (contrainte de la manipulation).
  const manip = currentManip();
  if (!step || step.kind === 'verify') {
    const v = firstViolation(input.schema, manip?.constraints, input.parts, input.cables);
    if (v && compareTopology(input.schema, buildBenchGraph(input.parts, input.cables)).ok) return v.message;
  }
  // Montage complet : l'indice signale (sans pénalité) ce qui pourrait être amélioré.
  const better =
    !step || step.kind === 'verify'
      ? findImprovements(input.schema, input.parts, input.cables, { conventions: conventionAffordable(input.schema, input.parts, input.cables) })[0]
      : undefined;
  return better?.text ?? step?.hint ?? 'Ton montage correspond déjà au schéma : rien à ajouter.';
}

function markSeen(step: AssemblyStep | null) {
  if (step?.rules?.length) useNotebookStore.getState().markRulesSeen(step.rules);
}

function count(kind: AidKind) {
  const key = manipKey();
  if (key) useNotebookStore.getState().countAid(key, kind);
}

/** Avant la première « étape suivante » ou le montage automatique : prévenir que la compétence ne sera pas validée. */
async function acceptPenalty(what: string): Promise<boolean> {
  const lab = currentLab();
  const manip = currentManip();
  if (!lab || !manip || isAssisted(lab.id, manip.id)) return true;
  return confirmDialog({
    title: `Utiliser « ${what} » ?`,
    message:
      'Avec cette aide, le montage de cette manipulation ne comptera pas pour la compétence « Monter en autonomie » (montage validé du premier coup, sans aide). L’indice, lui, ne pénalise rien.',
    confirmLabel: 'Utiliser l’aide',
  });
}

let timer: ReturnType<typeof setTimeout> | null = null;
let animSeq = 0;

function stopTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Exécute une action sur la paillasse avec son animation. */
function execute(step: AssemblyStep) {
  if (step.kind === 'verify') {
    useExperimentStore.getState().verify();
    return;
  }
  const bench = useBenchStore.getState();
  const before = new Set(bench.cables.map((c) => c.id));
  bench.applyAssist(step);
  const after = useBenchStore.getState();
  if (step.kind === 'place') {
    // Glisse depuis l'armoire (bord gauche de la paillasse).
    useAssistStore.setState({ anim: { kind: 'part', id: step.part.id, dx: -(step.part.x + 160), dy: 0, seq: ++animSeq } });
  } else if (step.kind === 'cable') {
    const added = after.cables.find((c) => !before.has(c.id));
    if (added) useAssistStore.setState({ anim: { kind: 'cable', id: added.id, seq: ++animSeq } });
  }
}

function scheduleTick() {
  stopTimer();
  const { mode, playing, speed } = useAssistStore.getState();
  if (mode !== 'auto' || !playing) return;
  timer = setTimeout(() => {
    timer = null;
    const st = useAssistStore.getState();
    if (st.mode !== 'auto' || !st.playing) return;
    st.nextAuto();
    if (useAssistStore.getState().playing) scheduleTick();
  }, AUTO_STEP_MS / speed);
}

export const useAssistStore = create<AssistState>()((set, get) => ({
  mode: 'idle',
  hint: null,
  step: null,
  stepKey: null,
  stepDone: false,
  playing: false,
  speed: 1,
  executed: [],
  remaining: 0,
  lastText: null,
  anim: null,
  benchView: DEFAULT_AREA,

  showHint: () => {
    const input = assemblyInput();
    if (!input) return;
    stopTimer();
    count('hint');
    set({
      mode: 'hint',
      hint: computeHint(input),
      step: null,
      stepKey: null,
      playing: false,
    });
  },

  showStep: async () => {
    if (!(await acceptPenalty('Étape suivante'))) return;
    const input = assemblyInput();
    if (!input) return;
    stopTimer();
    const step = nextAssemblyStep(input);
    count('step');
    set({ mode: 'step', step, stepKey: step ? actionKey(step) : null, stepDone: false, hint: null, playing: false });
  },

  doStep: () => {
    const { step, mode, stepDone } = get();
    if (mode !== 'step' || !step || stepDone) return;
    markSeen(step);
    execute(step);
    set({ stepDone: true, step: null });
  },

  startAuto: async () => {
    if (!(await acceptPenalty('Montage automatique'))) return;
    count('auto');
    set({ mode: 'auto', playing: true, executed: [], hint: null, stepDone: false, lastText: null });
    get().refresh();
    scheduleTick();
  },

  togglePlay: () => {
    set((s) => ({ playing: !s.playing }));
    if (get().playing) scheduleTick();
    else stopTimer();
  },

  nextAuto: () => {
    const { mode, step } = get();
    if (mode !== 'auto' || !step) {
      set({ playing: false });
      return;
    }
    set((s) => ({ executed: [...s.executed, step.kind], lastText: explain(step) }));
    markSeen(step);
    execute(step);
    get().refresh();
    if (!get().step) set({ playing: false });
  },

  prevAuto: () => {
    const { executed } = get();
    const last = executed[executed.length - 1];
    if (!last) return;
    stopTimer();
    set({ executed: executed.slice(0, -1), playing: false, lastText: null, anim: null });
    if (last !== 'verify') useBenchStore.getState().undo(true);
    get().refresh();
  },

  setSpeed: (speed) => {
    set({ speed });
    if (get().playing) scheduleTick();
  },

  close: () => {
    stopTimer();
    set({ mode: 'idle', hint: null, step: null, stepKey: null, stepDone: false, playing: false, executed: [], lastText: null });
  },

  refresh: () => {
    const { mode, stepKey, stepDone } = get();
    if (mode !== 'step' && mode !== 'auto' && mode !== 'hint') return;
    const input = assemblyInput();
    if (!input) return;
    // L'indice affiché suit la paillasse : jamais de message périmé (pas d'aide supplémentaire comptée).
    if (mode === 'hint') {
      set({ hint: computeHint(input) });
      return;
    }
    if (mode === 'step') {
      if (stepDone) return;
      const next = nextAssemblyStep(input);
      // Le joueur a réalisé l'action (ou en a fait une autre) : la surbrillance s'arrête.
      if (!next || actionKey(next) !== stepKey) {
        markSeen(get().step);
        set({ stepDone: true, step: null });
      }
      return;
    }
    const plan = planAssembly(input);
    set({ step: plan[0] ?? null, remaining: plan.length });
  },
}));

// Le plan suit la paillasse et la vérification ; changer de manipulation ferme l'aide.
useBenchStore.subscribe((s, prev) => {
  if (s.parts !== prev.parts || s.cables !== prev.cables) useAssistStore.getState().refresh();
});
useExperimentStore.subscribe((s, prev) => {
  if (s.labId !== prev.labId) useUiStore.getState().setShowNodes(null);
  if (s.labId !== prev.labId || s.manipIndex !== prev.manipIndex || s.view !== prev.view) useAssistStore.getState().close();
  else if (s.verifiedSignature !== prev.verifiedSignature) useAssistStore.getState().refresh();
});
