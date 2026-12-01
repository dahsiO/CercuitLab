import { create } from 'zustand';
import type { PartType } from '../engine/catalog';

export type ExpTab = 'enonce' | 'carnet' | 'competences';

interface UiState {
  identityCard: PartType | null;
  zoomInstrument: string | null;
  tab: ExpTab;
  showCurrent: boolean;
  colorPoster: boolean;
  setColorPoster: (v: boolean) => void;
  openCard: (t: PartType | null) => void;
  openZoom: (id: string | null) => void;
  setTab: (t: ExpTab) => void;
  setShowCurrent: (v: boolean) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  identityCard: null,
  zoomInstrument: null,
  tab: 'enonce',
  showCurrent: true,
  colorPoster: false,
  setColorPoster: (v) => set({ colorPoster: v }),
  openCard: (t) => set({ identityCard: t }),
  openZoom: (id) => set({ zoomInstrument: id }),
  setTab: (t) => set({ tab: t }),
  setShowCurrent: (v) => set({ showCurrent: v }),
}));
