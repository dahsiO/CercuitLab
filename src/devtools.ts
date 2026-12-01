/** Accès aux stores depuis la console, en développement uniquement (tests manuels). */
import { useBenchStore } from './store/benchStore';
import { useExperimentStore } from './store/experimentStore';
import { useNotebookStore } from './store/notebookStore';

declare global {
  interface Window {
    circuitlab?: {
      bench: typeof useBenchStore;
      experiment: typeof useExperimentStore;
      notebook: typeof useNotebookStore;
    };
  }
}

if (import.meta.env.DEV) {
  window.circuitlab = { bench: useBenchStore, experiment: useExperimentStore, notebook: useNotebookStore };
}
