import { useEffect } from 'react';
import { PART_SPECS } from '../engine/catalog';
import { useUiStore } from '../store/uiStore';

export function CarteIdentite() {
  const type = useUiStore((s) => s.identityCard);
  const close = useUiStore((s) => s.openCard);

  useEffect(() => {
    if (!type) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [type, close]);

  if (!type) return null;
  const card = PART_SPECS[type].card;
  const list = (items: string[]) =>
    items.length === 0 ? <span className="muted">—</span> : <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>;

  return (
    <div className="modal-backdrop" onClick={() => close(null)}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`Carte d'identité : ${card.nom}`} onClick={(e) => e.stopPropagation()}>
        <h2>Carte d’identité — {card.nom}</h2>
        <dl>
          <dt>Nom</dt>
          <dd>{card.nom}</dd>
          <dt>Genre</dt>
          <dd>{card.genre}</dd>
          <dt>Grandeurs</dt>
          <dd>{list(card.grandeurs)}</dd>
          <dt>Calibres</dt>
          <dd>{list(card.calibres)}</dd>
          <dt>Résistance interne</dt>
          <dd>{list(card.resistanceInterne)}</dd>
          <dt>Commentaires</dt>
          <dd>{list(card.commentaires)}</dd>
        </dl>
        <div style={{ textAlign: 'right', marginTop: 14 }}>
          <button className="primary" onClick={() => close(null)}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
