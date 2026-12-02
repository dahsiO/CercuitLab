/** Accès aux stores depuis la console, en développement uniquement (tests manuels). */
import { useAssistStore } from './store/assistStore';
import { useBenchStore } from './store/benchStore';
import { useExperimentStore } from './store/experimentStore';
import { useNotebookStore } from './store/notebookStore';
import { useTrainingStore } from './store/trainingStore';

declare global {
  interface Window {
    circuitlab?: {
      bench: typeof useBenchStore;
      experiment: typeof useExperimentStore;
      notebook: typeof useNotebookStore;
      assist: typeof useAssistStore;
      training: typeof useTrainingStore;
    };
  }
}

if (import.meta.env.DEV) {
  window.circuitlab = { bench: useBenchStore, experiment: useExperimentStore, notebook: useNotebookStore, assist: useAssistStore, training: useTrainingStore };
}
