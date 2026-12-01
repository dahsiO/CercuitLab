import { confirmDialog } from '../store/confirmStore';
import { COMPETENCES, useCompetenceStore } from '../store/competenceStore';
import { currentLab, useExperimentStore } from '../store/experimentStore';

export function Competences() {
  const badges = useCompetenceStore((s) => s.badges);
  const labs = useCompetenceStore((s) => s.labs);
  const reset = useCompetenceStore((s) => s.resetProgress);
  const incidents = useExperimentStore((s) => s.incidents);
  useExperimentStore((s) => s.manipIndex);
  const lab = currentLab();

  return (
    <div>
      <div className="card">
        <h3>Compétences</h3>
        <p className="muted" style={{ margin: '0 0 8px', fontSize: 12.5 }}>
          Une compétence se valide en réussissant un défi sans erreur : bonne mesure du premier coup, bon branchement, calibre adapté, bonne notation et
          aucun fusible grillé pendant la manipulation.
        </p>
        <div className="badge-grid">
          {COMPETENCES.map((c) => {
            const b = badges[c.id];
            return (
              <div key={c.id} className={`badge${b ? ' earned' : ''}`}>
                <div className="medal" aria-hidden="true">
                  {b ? '🏅' : '○'}
                </div>
                <strong>{c.title}</strong>
                <div className="muted" style={{ fontSize: 12 }}>
                  {c.description}
                </div>
                {b && (
                  <div style={{ fontSize: 11, marginTop: 4, color: 'var(--accent-2)' }}>
                    Obtenue : {b.detail}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {lab && (
        <div className="card">
          <h3>Labo {lab.number} — incidents</h3>
          <ul>
            {lab.manipulations.map((m) => {
              const inc = incidents[`${lab.id}/${m.id}`];
              const done = labs[lab.id]?.completed.includes(m.id);
              const first = labs[lab.id]?.verifiedFirstTry.includes(m.id);
              return (
                <li key={m.id}>
                  {m.id} · {m.title} {done ? '✓' : ''} {first ? '(montage validé du 1er coup)' : ''}
                  {inc && inc.fuse + inc.cutout + inc.bulb > 0 && (
                    <span style={{ color: 'var(--danger)' }}>
                      {' '}
                      — {inc.fuse} fusible(s), {inc.cutout} disjonction(s), {inc.bulb} ampoule(s) grillée(s)
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <button
        className="danger small"
        onClick={() => {
          void confirmDialog({
            title: 'Réinitialiser la progression ?',
            message: 'Les compétences obtenues et les manipulations terminées seront effacées. Cette action est définitive.',
            confirmLabel: 'Tout effacer',
            danger: true,
          }).then((ok) => ok && reset());
        }}
      >
        Réinitialiser la progression
      </button>
    </div>
  );
}
