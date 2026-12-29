import { useEffect } from 'react';
import { useExperimentStore } from '../store/experimentStore';
import { useUiStore } from '../store/uiStore';

/** `navigator.keyboard` n'existe que sur Chrome et Edge. */
type KeyboardLock = { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
const keyboard = () => (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;

/** Le labo occupe toute la page, puis tout l'écran si le navigateur l'accepte (pas sur iPhone, par exemple). */
export async function enterImmersion(): Promise<void> {
  useUiStore.getState().setImmersive(true);
  // Petit écran : l'armoire recouvrirait le montage.
  if (window.matchMedia('(max-width: 1100px)').matches) useUiStore.getState().togglePanel('armoire', false);
  try {
    await document.documentElement.requestFullscreen();
    // Échap sert à annuler un câble : il ne quitte le plein écran que si on le maintient.
    await keyboard()?.lock?.(['Escape']);
  } catch {
    // Refusé : le labo reste en pleine page.
  }
}

export function leaveImmersion(): void {
  useUiStore.getState().setImmersive(false);
  keyboard()?.unlock?.();
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

/** Quitter le plein écran du navigateur, ou le labo, ramène la page normale. */
export function useImmersionSync(): void {
  const view = useExperimentStore((s) => s.view);
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && useUiStore.getState().immersive) leaveImmersion();
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => {
    if (view !== 'lab' && useUiStore.getState().immersive) leaveImmersion();
  }, [view]);
}

/** Onglets du plein écran : chacun affiche ou ferme son panneau, à côté du montage. */
export function ImmersionRail() {
  const view3d = useUiStore((s) => s.view3d);
  const panels = useUiStore((s) => s.panels);
  const toggle = useUiStore((s) => s.togglePanel);
  const devices = panels.devices ?? !view3d;
  const tab = (id: 'sheet' | 'devices' | 'armoire', open: boolean, icon: string, label: string) => (
    <button className={`rail-tab${open ? ' active' : ''}`} aria-expanded={open} onClick={() => toggle(id, !open)} title={open ? `Fermer : ${label}` : `Afficher : ${label}`}>
      <span aria-hidden="true">{icon}</span>
      <span className="rail-label">{label}</span>
    </button>
  );
  return (
    <nav className="immersion-rail" aria-label="Panneaux du plein écran">
      <button className="rail-exit" onClick={leaveImmersion} aria-label="Quitter le plein écran" title="Quitter le plein écran">
        ✕
      </button>
      {tab('sheet', panels.sheet, '📋', 'Consigne')}
      {tab('devices', devices, '🎛', 'Appareils')}
      {/* En 3D, le matériel se prend dans les tiroirs de la table. */}
      {!view3d && tab('armoire', panels.armoire, '🧰', 'Armoire')}
    </nav>
  );
}
