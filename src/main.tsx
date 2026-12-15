import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { App } from './App';
import './styles.css';
import './devtools';
import { flushBenchSave } from './store/benchStore';
import { startRouter } from './router';

// URL (/labo/1?m=1b…) ou, à défaut, reprise là où le joueur s'était arrêté (labo, manipulation, paillasse).
startRouter();
window.addEventListener('beforeunload', flushBenchSave);

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');

createRoot(root).render(
  <StrictMode>
    <App />
    <Analytics />
  </StrictMode>,
);
