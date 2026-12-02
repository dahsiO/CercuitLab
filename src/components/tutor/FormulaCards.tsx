/** Fiches de formules : modale ouverte par « 📐 Formules » ou par l'aide de niveau 2. */

import { FORMULAS } from '../../content/formulas';
import type { FormulaId } from '../../engine/tutor/types';
import { Tex } from './Tex';

export function FormulaCards({ focus, onClose, onFocus }: { focus: FormulaId | null; onClose: () => void; onFocus: (id: FormulaId) => void }) {
  const card = FORMULAS.find((f) => f.id === focus) ?? FORMULAS[0];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal formula-modal" role="dialog" aria-label="Fiches de formules" onClick={(e) => e.stopPropagation()}>
        <div className="formula-head">
          <h2>📐 Formules</h2>
          <button className="small" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        <div className="formula-tabs" role="tablist">
          {FORMULAS.map((f) => (
            <button key={f.id} role="tab" aria-selected={f.id === card.id} className={f.id === card.id ? 'on' : ''} onClick={() => onFocus(f.id)}>
              {f.title}
            </button>
          ))}
        </div>
        <article className="formula-card">
          <h3>{card.title}</h3>
          <div className="formula-tex">
            <Tex src={card.latex} display />
          </div>
          <div className="formula-svg" dangerouslySetInnerHTML={{ __html: card.svg }} />
          <p>
            <b>Quand l’utiliser :</b> {card.when}
          </p>
          <p>
            <b>Exemple :</b> {card.example}
          </p>
        </article>
      </div>
    </div>
  );
}
