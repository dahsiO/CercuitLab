import { confirmDialog } from '../store/confirmStore';
import { COMPETENCES, useCompetenceStore } from '../store/competenceStore';
import { loadBench } from '../store/benchPersistence';
import { currentLab, useExperimentStore } from '../store/experimentStore';
import { useNotebookStore } from '../store/notebookStore';

type ManipState = 'faite' | 'en cours' | 'non faite';
const STATE_ICON: Record<ManipState, string> = { faite: '✓', 'en cours': '◐', 'non faite': '○' };

export function Competences() {
  const badges = useCompetenceStore((s) => s.badges);
  const labs = useCompetenceStore((s) => s.labs);
  const reset = useCompetenceStore((s) => s.resetProgress);
  const incidents = useExperimentStore((s) => s.incidents);
  const manipIndex = useExperimentStore((s) => s.manipIndex);
  const answers = useNotebookStore((s) => s.answers);
  const lab = currentLab();
  /** Faite = terminée ; en cours = manipulation ouverte, paillasse montée ou carnet commencé ; sinon non faite. */
  const stateOf = (manipId: string, index: number): ManipState => {
    if (!lab) return 'non faite';
    if (labs[lab.id]?.completed.includes(manipId)) return 'faite';
    if (index === manipIndex) return 'en cours';
    const prefix = `${lab.id}/${manipId}/`;
    if (Object.keys(answers).some((k) => k.startsWith(prefix))) return 'en cours';
    if ((loadBench(`${lab.id}/${manipId}`)?.parts.length ?? 0) > 0) return 'en cours';
    return 'non faite';
  };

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
          <h3>Labo {lab.number} — manipulations</h3>
          <ul className="manip-states">
            {lab.manipulations.map((m, index) => {
              const inc = incidents[`${lab.id}/${m.id}`];
              const st = stateOf(m.id, index);
              const first = labs[lab.id]?.verifiedFirstTry.includes(m.id);
              return (
                <li key={m.id}>
                  <span className={`manip-state ${st.replace(' ', '-')}`} title={st}>
                    {STATE_ICON[st]} {st}
                  </span>{' '}
                  {m.id} · {m.title} {first ? '(montage validé du 1er coup)' : ''}
                  {inc && inc.fuse + inc.cutout + inc.bulb + (inc.error ?? 0) > 0 && (
                    <span style={{ color: 'var(--danger)' }}>
                      {' '}
                      — {inc.fuse} fusible(s), {inc.cutout} disjonction(s), {inc.bulb} ampoule(s) grillée(s), {inc.error ?? 0} erreur(s) de mesure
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
