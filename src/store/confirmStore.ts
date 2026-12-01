/**
 * Boîte de confirmation maison (remplace window.confirm) : `await confirmDialog({…})`.
 */

import { create } from 'zustand';

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface ConfirmState {
  request: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null;
  answer: (ok: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>()((set, get) => ({
  request: null,
  answer: (ok) => {
    const r = get().request;
    set({ request: null });
    r?.resolve(ok);
  },
}));

export function confirmDialog(req: ConfirmRequest): Promise<boolean> {
  // Une demande en cours est annulée par la nouvelle.
  useConfirmStore.getState().request?.resolve(false);
  return new Promise((resolve) => useConfirmStore.setState({ request: { ...req, resolve } }));
}
