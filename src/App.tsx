import { lazy, Suspense } from 'react';
import { TRAINING_LAB_ID } from './engine/trainingLab';
import { Armoire } from './components/Armoire';
import { ZoomCadran } from './components/AppareilAnalogique';
import { CarteIdentite } from './components/CarteIdentite';
import { CodeCouleur } from './components/CodeCouleur';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Dock } from './components/Dock';
import { Entrainement } from './components/Entrainement';
import { ExperiencePanel } from './components/ExperiencePanel';
import { enterImmersion, ImmersionRail, useImmersionSync } from './components/Immersion';
import { Menu } from './components/Menu';
import { Paillasse } from './components/Paillasse';
import { Toasts } from './components/Toasts';
import { RulesSheet, WhyPanel } from './components/Why';
import { PredictionDialog } from './components/Prediction';
import { useBenchStore } from './store/benchStore';
import { COMPETENCES, useCompetenceStore } from './store/competenceStore';
import { currentLab, useExperimentStore } from './store/experimentStore';
import { useUiStore } from './store/uiStore';

/** Vue 3D chargée à la demande (Three.js est lourd). */
const Paillasse3D = lazy(() => import('./components/Paillasse3D'));

export function App() {
  const view3d = useUiStore((s) => s.view3d);
  const view = useExperimentStore((s) => s.view);
  useExperimentStore((s) => s.labId);
  const backToMenu = useExperimentStore((s) => s.backToMenu);
  const realistic = useCompetenceStore((s) => s.realistic);
  const setRealistic = useCompetenceStore((s) => s.setRealistic);
  const showValues = useCompetenceStore((s) => s.showValues);
  const setShowValues = useCompetenceStore((s) => s.setShowValues);
  const badges = useCompetenceStore((s) => s.badges);
  const setTab = useUiStore((s) => s.setTab);
  const drawer = useUiStore((s) => s.drawer);
  const setDrawer = useUiStore((s) => s.setDrawer);
  const immersive = useUiStore((s) => s.immersive);
  const panels = useUiStore((s) => s.panels);
  useImmersionSync();
  // En plein écran, chaque panneau fermé reste monté : la saisie et le défilement sont conservés.
  const closed = immersive ? `${panels.sheet ? '' : ' no-sheet'}${(panels.devices ?? !view3d) ? '' : ' no-devices'}${panels.armoire && !view3d ? '' : ' no-armoire'}` : '';
  const lab = currentLab();
  const manipIndex = useExperimentStore((s) => s.manipIndex);
  const forced = view === 'lab' && (lab?.forceRealistic === true || lab?.manipulations[manipIndex]?.forceRealistic === true);
  const earned = COMPETENCES.filter((c) => badges[c.id]).length;

  return (
    <div className={`app${immersive ? ' immersive' : ''}`}>
      <header className="topbar">
        <div className="brand">
          Circuit<span>Lab</span>
        </div>
        {view === 'training' && (
          <button className="small" onClick={() => useExperimentStore.setState({ view: 'menu' })}>
            ← Labos
          </button>
        )}
        {view === 'lab' && lab && (
          <>
            <button className="small" onClick={backToMenu}>
              {lab.id === TRAINING_LAB_ID ? '← Entraînement' : '← Labos'}
            </button>
            <strong>{lab.id === TRAINING_LAB_ID ? lab.title : `Labo ${lab.number} — ${lab.title}`}</strong>
          </>
        )}
        {view === 'lab' && lab && (
          <span className="drawer-btns">
            <button className={`small${drawer === 'armoire' ? ' active' : ''}`} onClick={() => setDrawer(drawer === 'armoire' ? null : 'armoire')} aria-expanded={drawer === 'armoire'}>
              🧰 Armoire
            </button>
            <button className={`small${drawer === 'enonce' ? ' active' : ''}`} onClick={() => setDrawer(drawer === 'enonce' ? null : 'enonce')} aria-expanded={drawer === 'enonce'}>
              📋 Énoncé
            </button>
          </span>
        )}
        {view === 'lab' && lab && (
          <button className="small" onClick={() => void enterImmersion()} title="Le labo prend tout l’écran ; la consigne s’ouvre et se ferme avec un onglet">
            ⛶ Plein écran
          </button>
        )}
        <span className="spacer" />
        <button className="small rules-btn" onClick={() => useUiStore.getState().setRulesOpen(true)} title="Les règles de sécurité et de mesure du labo, expliquées">
          📘 Règles d’or
        </button>
        <label className="toggle" title="Les résistances internes des appareils sont injectées dans le circuit">
          <input
            type="checkbox"
            checked={realistic || forced}
            disabled={forced}
            onChange={(e) => {
              setRealistic(e.target.checked);
              useBenchStore.getState().recompute();
            }}
          />
          Mode réaliste{forced ? ' (imposé)' : ''}
        </label>
        <label
          className="toggle"
          title={
            realistic || forced
              ? 'Indisponible en mode réaliste : lis le code couleur, ou mesure !'
              : 'Au survol d’une résistance : sa valeur et son code couleur décodé'
          }
        >
          <input type="checkbox" checked={showValues && !(realistic || forced)} disabled={realistic || forced} onChange={(e) => setShowValues(e.target.checked)} />
          Afficher les valeurs
        </label>
        <button
          className="small"
          onClick={() => {
            if (view === 'lab') {
              setTab('competences');
              if (window.matchMedia('(max-width: 1100px)').matches) setDrawer('enonce');
            }
          }}
          title="Compétences obtenues"
        >
          🏅 {earned}/{COMPETENCES.length}
        </button>
        <details className="topbar-more">
          <summary aria-label="Options">⋯</summary>
          <div className="topbar-more-menu">
            <button className="small" onClick={() => useUiStore.getState().setRulesOpen(true)}>
              📘 Règles d’or
            </button>
            <label className="toggle">
              <input
                type="checkbox"
                checked={realistic || forced}
                disabled={forced}
                onChange={(e) => {
                  setRealistic(e.target.checked);
                  useBenchStore.getState().recompute();
                }}
              />
              Mode réaliste{forced ? ' (imposé)' : ''}
            </label>
            <label className="toggle">
              <input type="checkbox" checked={showValues && !(realistic || forced)} disabled={realistic || forced} onChange={(e) => setShowValues(e.target.checked)} />
              Afficher les valeurs
            </label>
          </div>
        </details>
      </header>
      {view === 'training' ? (
        <Entrainement />
      ) : view === 'menu' || !lab ? (
        <Menu />
      ) : (
        <div className={`lab-layout${drawer ? ` drawer-${drawer}` : ''}${closed}`}>
          {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(null)} aria-hidden="true" />}
          <Armoire />
          <div className="center-col">
            {view3d ? (
              <Suspense fallback={<div className="paillasse bench-loading">Installation du labo 3D…</div>}>
                <Paillasse3D />
              </Suspense>
            ) : (
              <Paillasse />
            )}
            <Dock />
          </div>
          <ExperiencePanel />
          {immersive && <ImmersionRail />}
        </div>
      )}
      <CarteIdentite />
      <CodeCouleur />
      <ConfirmDialog />
      <ZoomCadran />
      <WhyPanel />
      <RulesSheet />
      <PredictionDialog />
      <Toasts />
    </div>
  );
}
