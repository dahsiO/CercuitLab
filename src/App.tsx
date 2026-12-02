import { TRAINING_LAB_ID } from './engine/trainingLab';
import { Armoire } from './components/Armoire';
import { ZoomCadran } from './components/AppareilAnalogique';
import { CarteIdentite } from './components/CarteIdentite';
import { CodeCouleur } from './components/CodeCouleur';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Dock } from './components/Dock';
import { Entrainement } from './components/Entrainement';
import { ExperiencePanel } from './components/ExperiencePanel';
import { Menu } from './components/Menu';
import { Paillasse } from './components/Paillasse';
import { Toasts } from './components/Toasts';
import { RulesSheet, WhyPanel } from './components/Why';
import { PredictionDialog } from './components/Prediction';
import { useBenchStore } from './store/benchStore';
import { COMPETENCES, useCompetenceStore } from './store/competenceStore';
import { currentLab, useExperimentStore } from './store/experimentStore';
import { useUiStore } from './store/uiStore';

export function App() {
  const view = useExperimentStore((s) => s.view);
  useExperimentStore((s) => s.labId);
  const backToMenu = useExperimentStore((s) => s.backToMenu);
  const realistic = useCompetenceStore((s) => s.realistic);
  const setRealistic = useCompetenceStore((s) => s.setRealistic);
  const showValues = useCompetenceStore((s) => s.showValues);
  const setShowValues = useCompetenceStore((s) => s.setShowValues);
  const badges = useCompetenceStore((s) => s.badges);
  const setTab = useUiStore((s) => s.setTab);
  const lab = currentLab();
  const manipIndex = useExperimentStore((s) => s.manipIndex);
  const forced = view === 'lab' && (lab?.forceRealistic === true || lab?.manipulations[manipIndex]?.forceRealistic === true);
  const earned = COMPETENCES.filter((c) => badges[c.id]).length;

  return (
    <div className="app">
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
            if (view === 'lab') setTab('competences');
          }}
          title="Compétences obtenues"
        >
          🏅 {earned}/{COMPETENCES.length}
        </button>
      </header>
      {view === 'training' ? (
        <Entrainement />
      ) : view === 'menu' || !lab ? (
        <Menu />
      ) : (
        <div className="lab-layout">
          <Armoire />
          <div className="center-col">
            <Paillasse />
            <Dock />
          </div>
          <ExperiencePanel />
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
