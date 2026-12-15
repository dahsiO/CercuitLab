import { LABS } from '../levels';
import { useCompetenceStore } from '../store/competenceStore';
import { useExperimentStore } from '../store/experimentStore';
import { solvedOf, useTrainingStore } from '../store/trainingStore';

export function Menu() {
  const openLab = useExperimentStore((s) => s.openLab);
  const openTraining = useExperimentStore((s) => s.openTraining);
  const stats = useTrainingStore((s) => s.stats);
  const trainingSolved = Object.values(solvedOf(stats)).reduce((a, n) => a + n, 0);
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
        <button className="lab-card training-card" onClick={openTraining}>
          <span className="num">ENTRAÎNEMENT</span>
          <strong style={{ fontSize: 16 }}>Circuits à deux sources</strong>
          <span className="muted" style={{ fontSize: 12.5, flex: 1 }}>
            Circuits aléatoires (2 ou 3 sources, résistances E12) : calcul de i1, i2, i3 avec correction détaillée (Kirchhoff, superposition,
            Thévenin, Millman), ou câblage et mesure au labo.
          </span>
          <span className="muted" style={{ fontSize: 12 }}>
            {trainingSolved} circuit{trainingSolved > 1 ? 's' : ''} calculé{trainingSolved > 1 ? 's' : ''} · {stats.labSolved} mesuré
            {stats.labSolved > 1 ? 's' : ''}
          </span>
        </button>
      </div>
    </main>
  );
}
