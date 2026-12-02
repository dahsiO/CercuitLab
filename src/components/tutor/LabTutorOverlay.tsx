/** Tuteur pas à pas d'une question de calcul d'un labo, en surimpression plein écran. */

import { useEffect } from 'react';
import type { Lab, Manipulation } from '../../engine/experiment';
import { labSession } from '../../engine/tutor/labTutor';
import { Tutor } from './Tutor';

export default function LabTutorOverlay({ lab, manip, questionId, onClose }: { lab: Lab; manip: Manipulation; questionId: string; onClose: () => void }) {
  const session = labSession(lab, manip, questionId);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.formula-modal') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!session) return null;
  return (
    <div className="tutor-overlay" role="dialog" aria-label="Résoudre pas à pas">
      <div className="tutor-overlay-head">
        <h2 style={{ margin: 0 }}>Résoudre pas à pas</h2>
        <button onClick={onClose}>← Retour au carnet</button>
      </div>
      <Tutor key={session.id} session={session} onClose={onClose} />
    </div>
  );
}
