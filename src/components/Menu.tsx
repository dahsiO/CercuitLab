import { LABS } from '../levels';
import { useCompetenceStore } from '../store/competenceStore';
import { useExperimentStore } from '../store/experimentStore';

export function Menu() {
  const openLab = useExperimentStore((s) => s.openLab);
  const progress = useCompetenceStore((s) => s.labs);
  return (
    <main className="menu">
      <h1>Laboratoire d’électricité DC</h1>
      <p className="muted" style={{ maxWidth: 760 }}>
        Comme au labo : prends ton matériel dans l’armoire, câble le schéma sur la paillasse, fais vérifier ton montage avant d’allumer la source, puis
        mesure avec de vrais appareils et note tes résultats sous la forme <b>X = (X̄ ± ΔX) unité</b>.
      </p>
      <div className="menu-grid">
        {LABS.map((lab) => {
          const playable = lab.status === 'playable';
          const done = progress[lab.id]?.completed.length ?? 0;
          const total = lab.manipulations.length;
          return (
            <button key={lab.id} className={`lab-card${playable ? '' : ' soon'}`} onClick={() => playable && openLab(lab.id)} disabled={!playable}>
              <span className="num">LABO {lab.number}</span>
              <strong style={{ fontSize: 16 }}>{lab.title}</strong>
              <span className="muted" style={{ fontSize: 12.5, flex: 1 }}>
                {lab.summary}
              </span>
              {playable ? (
                <>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {done}/{total} manipulations terminées
                  </span>
                  <div className="progress" aria-hidden="true">
                    <div style={{ width: `${(100 * done) / total}%` }} />
                  </div>
                </>
              ) : (
                <span className="tag soon">À venir</span>
              )}
            </button>
          );
        })}
        <button className="lab-card soon" disabled>
          <span className="num">ENTRAÎNEMENT</span>
          <strong style={{ fontSize: 16 }}>Circuits aléatoires</strong>
          <span className="muted" style={{ fontSize: 12.5, flex: 1 }}>
            Circuits à 2 sources et 3 résistances E12 générés aléatoirement, réponses calculées par le solveur.
          </span>
          <span className="tag soon">À venir</span>
        </button>
      </div>
    </main>
  );
}
