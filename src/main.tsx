import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './devtools';
import { flushBenchSave } from './store/benchStore';
import { restoreSession } from './store/experimentStore';

// Reprise là où le joueur s'était arrêté (labo, manipulation, paillasse).
restoreSession();
window.addEventListener('beforeunload', flushBenchSave);

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
