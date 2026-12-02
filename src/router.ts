/**
 * Routage par URL (History API, sans dépendance) :
 *   /                     liste des labos
 *   /labo/1?m=1b          labo 1, manipulation 1b
 *   /entrainement         mode entraînement
 *   /entrainement/labo    circuit d'entraînement câblé au labo
 * Le bouton retour du navigateur fonctionne ; la reprise depuis localStorage est conservée
 * (une URL explicite l'emporte sur la dernière session).
 */

import { TRAINING_LAB_ID } from './engine/trainingLab';
import { LABS } from './levels';
import { currentLab, restoreSession, useExperimentStore } from './store/experimentStore';

export type Route =
  | { kind: 'menu' }
  | { kind: 'training' }
  | { kind: 'training-lab' }
  | { kind: 'lab'; number: number; manip: string | null };

export function parseRoute(pathname: string, search: string): Route | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { kind: 'menu' };
  if (path === '/entrainement') return { kind: 'training' };
  if (path === '/entrainement/labo') return { kind: 'training-lab' };
  const m = /^\/labo\/(\d+)$/.exec(path);
  if (m) return { kind: 'lab', number: Number(m[1]), manip: new URLSearchParams(search).get('m') };
  return null;
}

/** URL de l'état courant. */
export function routeUrl(): string {
  const s = useExperimentStore.getState();
  if (s.view === 'training') return '/entrainement';
  if (s.view === 'lab') {
    const lab = currentLab();
    if (!lab) return '/';
    if (lab.id === TRAINING_LAB_ID) return '/entrainement/labo';
    const manip = lab.manipulations[s.manipIndex];
    return `/labo/${lab.number}${manip ? `?m=${encodeURIComponent(manip.id)}` : ''}`;
  }
  return '/';
}

/** Applique une route à l'état (ouverture du labo, de la manipulation…). Renvoie false si elle est inconnue. */
export function applyRoute(route: Route | null): boolean {
  const st = useExperimentStore.getState();
  if (!route) return false;
  switch (route.kind) {
    case 'menu':
      if (st.view !== 'menu') useExperimentStore.setState({ view: 'menu' });
      return true;
    case 'training':
      if (st.view !== 'training') st.openTraining();
      return true;
    case 'training-lab':
      // Le circuit d'entraînement vit dans la session : sans lui, on revient à l'entraînement.
      if (st.dynamicLab && st.dynamicLab.id === TRAINING_LAB_ID) {
        if (st.view !== 'lab' || st.labId !== TRAINING_LAB_ID) st.openDynamicLab(st.dynamicLab);
      } else st.openTraining();
      return true;
    case 'lab': {
      const lab = LABS.find((l) => l.number === route.number && l.status === 'playable');
      if (!lab) return false;
      if (st.view !== 'lab' || st.labId !== lab.id) useExperimentStore.getState().openLab(lab.id);
      const idx = route.manip ? lab.manipulations.findIndex((m) => m.id === route.manip) : -1;
      if (idx >= 0 && useExperimentStore.getState().manipIndex !== idx) useExperimentStore.getState().setManip(idx);
      return true;
    }
  }
}

let applying = false;

/** Démarre le routage : état initial depuis l'URL (ou la session), puis synchronisation dans les deux sens. */
export function startRouter(): void {
  const initial = parseRoute(location.pathname, location.search);
  // URL racine (ou inconnue) : reprise de la dernière session ; sinon l'URL fait foi.
  if (!initial || initial.kind === 'menu') restoreSession();
  else {
    restoreSession();
    applying = true;
    if (!applyRoute(initial)) useExperimentStore.setState({ view: 'menu' });
    applying = false;
  }
  history.replaceState(null, '', routeUrl());

  // État → URL : changement de vue ou de labo = nouvelle entrée d'historique ; changement de manipulation = remplacement.
  useExperimentStore.subscribe((s, prev) => {
    if (applying) return;
    if (s.view === prev.view && s.labId === prev.labId && s.manipIndex === prev.manipIndex) return;
    const url = routeUrl();
    if (url === location.pathname + location.search) return;
    const newPage = s.view !== prev.view || s.labId !== prev.labId;
    if (newPage) history.pushState(null, '', url);
    else history.replaceState(null, '', url);
  });

  // Bouton retour / suivant du navigateur.
  window.addEventListener('popstate', () => {
    applying = true;
    const ok = applyRoute(parseRoute(location.pathname, location.search));
    applying = false;
    if (!ok) history.replaceState(null, '', routeUrl());
  });
}
