import { Armoire } from './components/Armoire';
import { ZoomCadran } from './components/AppareilAnalogique';
import { CarteIdentite } from './components/CarteIdentite';
import { Dock } from './components/Dock';
import { ExperiencePanel } from './components/ExperiencePanel';
import { Menu } from './components/Menu';
import { Paillasse } from './components/Paillasse';
import { Toasts } from './components/Toasts';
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
  const badges = useCompetenceStore((s) => s.badges);
  const setTab = useUiStore((s) => s.setTab);
  const lab = currentLab();
  const forced = lab?.forceRealistic === true && view === 'lab';
  const earned = COMPETENCES.filter((c) => badges[c.id]).length;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          Circuit<span>Lab</span>
        </div>
        {view === 'lab' && lab && (
          <>
            <button className="small" onClick={backToMenu}>
              ← Labos
            </button>
            <strong>
              Labo {lab.number} — {lab.title}
            </strong>
          </>
        )}
        <span className="spacer" />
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
      {view === 'menu' || !lab ? (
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
      <ZoomCadran />
      <Toasts />
    </div>
  );
}
