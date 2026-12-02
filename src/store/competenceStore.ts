/**
 * Compétences (badges) et progression, sauvegardées dans localStorage.
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CompetenceId } from '../engine/experiment';
import { UNDERSTAND_LABS, UNDERSTAND_REQUIRED } from '../content/pedagogy';

export interface Badge {
  earnedAt: string;
  detail: string;
}

export interface LabProgress {
  verified: string[];
  verifiedFirstTry: string[];
  completed: string[];
}

export const COMPETENCES: { id: CompetenceId; title: string; description: string }[] = [
  { id: 'courant', title: 'Mesurer un courant', description: 'Mesurer adéquatement le courant dans une branche donnée.' },
  { id: 'tension', title: 'Mesurer une tension', description: 'Mesurer adéquatement la tension aux bornes d’un dipôle donné.' },
  { id: 'resistance', title: 'Mesurer une résistance', description: 'Établir et mesurer adéquatement une résistance donnée.' },
  { id: 'montage', title: 'Monter en autonomie', description: 'Faire valider du premier coup au moins 3 montages, dans des manipulations différentes.' },
  {
    id: 'comprendre',
    title: 'Comprendre',
    description: 'Répondre juste du premier coup à au moins 5 questions « pourquoi » ou prédictions, dans au moins 3 labos différents.',
  },
];

interface CompetenceState {
  realistic: boolean;
  /** Option « Afficher les valeurs » des résistances (désactivée par défaut et en mode réaliste). */
  showValues: boolean;
  /** Bips des appareils (alerte de branchement façon Fluke). */
  sound: boolean;
  /** Questions « pourquoi » et prédictions réussies du premier coup (`labId/…`). */
  understood: string[];
  /** Enregistre une compréhension réussie du premier coup ; renvoie true si la compétence « Comprendre » vient d'être obtenue. */
  recordUnderstanding: (key: string) => boolean;
  setShowValues: (v: boolean) => void;
  setSound: (v: boolean) => void;
  badges: Partial<Record<CompetenceId, Badge>>;
  labs: Record<string, LabProgress>;
  setRealistic: (v: boolean) => void;
  /** Renvoie true si le badge vient d'être obtenu. */
  award: (id: CompetenceId, detail: string) => boolean;
  markVerified: (labId: string, manipId: string, firstTry: boolean) => void;
  markCompleted: (labId: string, manipId: string) => void;
  resetProgress: () => void;
}

const emptyLab = (): LabProgress => ({ verified: [], verifiedFirstTry: [], completed: [] });
const addOnce = (list: string[], x: string) => (list.includes(x) ? list : [...list, x]);

export const useCompetenceStore = create<CompetenceState>()(
  persist(
    (set, get) => ({
      realistic: false,
      understood: [],
      recordUnderstanding: (key) => {
        const understood = addOnce(get().understood ?? [], key);
        set({ understood });
        const labs = new Set(understood.map((k) => k.split('/')[0]));
        if (understood.length >= UNDERSTAND_REQUIRED && labs.size >= UNDERSTAND_LABS) {
          return get().award('comprendre', `${understood.length} réponses justes du premier coup dans ${labs.size} labos`);
        }
        return false;
      },
      showValues: false,
      sound: true,
      setShowValues: (v) => set({ showValues: v }),
      setSound: (v) => set({ sound: v }),
      badges: {},
      labs: {},
      setRealistic: (v) => set({ realistic: v }),
      award: (id, detail) => {
        if (get().badges[id]) return false;
        set((s) => ({ badges: { ...s.badges, [id]: { earnedAt: new Date().toISOString(), detail } } }));
        return true;
      },
      markVerified: (labId, manipId, firstTry) =>
        set((s) => {
          const lab = s.labs[labId] ?? emptyLab();
          return {
            labs: {
              ...s.labs,
              [labId]: {
                ...lab,
                verified: addOnce(lab.verified, manipId),
                verifiedFirstTry: firstTry ? addOnce(lab.verifiedFirstTry, manipId) : lab.verifiedFirstTry,
              },
            },
          };
        }),
      markCompleted: (labId, manipId) =>
        set((s) => {
          const lab = s.labs[labId] ?? emptyLab();
          return { labs: { ...s.labs, [labId]: { ...lab, completed: addOnce(lab.completed, manipId) } } };
        }),
      resetProgress: () => set({ badges: {}, labs: {}, understood: [] }),
    }),
    { name: 'circuitlab-progress', storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);
