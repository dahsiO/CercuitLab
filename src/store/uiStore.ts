import { create } from 'zustand';
import type { PartType } from '../engine/catalog';
import type { WhyId } from '../content/why';

export type ExpTab = 'enonce' | 'carnet' | 'competences';

interface UiState {
  identityCard: PartType | null;
  zoomInstrument: string | null;
  tab: ExpTab;
  showCurrent: boolean;
  colorPoster: boolean;
  /** « Voir les nœuds » : null = réglage par défaut du labo. */
  showNodes: boolean | null;
  /** Borne survolée sur la paillasse et nœud du schéma correspondant. */
  hover: { terminal: string; node: string | null } | null;
  setShowNodes: (v: boolean | null) => void;
  setHover: (h: { terminal: string; node: string | null } | null) => void;
  setColorPoster: (v: boolean) => void;
  openCard: (t: PartType | null) => void;
  openZoom: (id: string | null) => void;
  setTab: (t: ExpTab) => void;
  setShowCurrent: (v: boolean) => void;
  /** Panneau « Pourquoi ? » ouvert. */
  why: WhyId | null;
  openWhy: (id: WhyId) => void;
  closeWhy: () => void;
  /** Fiche « Règles d'or du labo ». */
  rulesOpen: boolean;
  setRulesOpen: (v: boolean) => void;
  /** Petit écran : tiroir ouvert (armoire à gauche, énoncé / carnet à droite). */
  drawer: 'armoire' | 'enonce' | null;
  setDrawer: (d: 'armoire' | 'enonce' | null) => void;
  /** Prédiction demandée avant d'allumer la source `partId`. */
  prediction: { key: string; partId: string | null } | null;
  askPrediction: (p: { key: string; partId: string | null } | null) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  identityCard: null,
  zoomInstrument: null,
  tab: 'enonce',
  showCurrent: true,
  colorPoster: false,
  showNodes: null,
  hover: null,
  setShowNodes: (v) => set({ showNodes: v }),
  setHover: (h) => set({ hover: h }),
  setColorPoster: (v) => set({ colorPoster: v }),
  openCard: (t) => set({ identityCard: t }),
  openZoom: (id) => set({ zoomInstrument: id }),
  setTab: (t) => set({ tab: t }),
  setShowCurrent: (v) => set({ showCurrent: v }),
  why: null,
  openWhy: (id) => set({ why: id }),
  closeWhy: () => set({ why: null }),
  rulesOpen: false,
  setRulesOpen: (v) => set({ rulesOpen: v }),
  drawer: null,
  setDrawer: (d) => set({ drawer: d }),
  prediction: null,
  askPrediction: (p) => set({ prediction: p }),
}));
