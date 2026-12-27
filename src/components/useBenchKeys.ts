import { useEffect } from 'react';
import { useBenchStore } from '../store/benchStore';

/** Le joueur est-il en train d'écrire dans un champ ? */
export const isTyping = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

/** Raccourcis de la paillasse (2D et 3D) : R (rotation), Suppr (retour à l'armoire), Échap, Ctrl+Z / Ctrl+Y. */
export function useBenchKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target as HTMLElement | null)) return;
      const st = useBenchStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const z = e.key === 'z' || e.key === 'Z';
      if (mod && z && !e.shiftKey) {
        st.undo();
        e.preventDefault();
        return;
      }
      if (mod && (e.key === 'y' || e.key === 'Y' || (z && e.shiftKey))) {
        st.redo();
        e.preventDefault();
        return;
      }
      if (mod) return;
      if ((e.key === 'r' || e.key === 'R') && st.selection?.kind === 'part') {
        st.rotatePart(st.selection.id);
        e.preventDefault();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selection) {
          st.removeSelected();
          e.preventDefault();
        }
      } else if (e.key === 'Escape') {
        st.cancelPending();
        st.select(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
