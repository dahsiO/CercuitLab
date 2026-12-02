import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'warning' | 'danger';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
  /** Bouton d'action (ex. « Rétablir »). */
  action?: ToastAction;
  /** Un toast de même clé remplace le précédent (ex. annulations successives). */
  key?: string;
}

export interface ToastOptions {
  action?: ToastAction;
  key?: string;
  duration?: number;
}

interface ToastState {
  toasts: Toast[];
  push: (kind: ToastKind, text: string, opts?: ToastOptions) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>()((set, get) => ({
  toasts: [],
  push: (kind, text, opts = {}) => {
    // Évite les doublons consécutifs.
    if (!opts.key && get().toasts.some((t) => t.text === text)) return;
    const id = nextId++;
    set((s) => ({
      toasts: [...s.toasts.filter((t) => !opts.key || t.key !== opts.key).slice(-4), { id, kind, text, action: opts.action, key: opts.key }],
    }));
    setTimeout(() => get().dismiss(id), opts.duration ?? (kind === 'danger' ? 9000 : 6000));
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (kind: ToastKind, text: string, opts?: ToastOptions) => useToastStore.getState().push(kind, text, opts);
