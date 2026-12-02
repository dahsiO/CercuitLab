import { isInstrumentType, PART_SPECS } from '../engine/catalog';
import { useBenchStore } from '../store/benchStore';
import { useUiStore } from '../store/uiStore';

function CloseButton() {
  return (
    <button className="small close-x" onClick={() => useBenchStore.getState().select(null)} title="Fermer (Échap)" aria-label="Fermer">
      ×
    </button>
  );
}

/** Panneau de réglage de la pièce sélectionnée (dans le panneau du bas : il ne recouvre jamais la paillasse). */
export function Inspector() {
  const selection = useBenchStore((s) => s.selection);
  const parts = useBenchStore((s) => s.parts);
  const cables = useBenchStore((s) => s.cables);
  const actions = useBenchStore.getState();
  const openCard = useUiStore((s) => s.openCard);

  if (!selection) return null;
  if (selection.kind === 'cable') {
    const c = cables.find((x) => x.id === selection.id);
    if (!c) return null;
    return (
      <div className="inspector" onPointerDown={(e) => e.stopPropagation()}>
        <div className="row">
          <h4 style={{ flex: 1 }}>Câble</h4>
          <CloseButton />
        </div>
        <button className="danger small" onClick={() => actions.removeCable(c.id)}>
          Retirer le câble (Suppr)
        </button>
      </div>
    );
  }
  const part = parts.find((p) => p.id === selection.id);
  if (!part) return null;
  const spec = PART_SPECS[part.type];

  return (
    <div className="inspector" onPointerDown={(e) => e.stopPropagation()}>
      <div className="row">
        <h4 style={{ flex: 1 }}>{spec.name}</h4>
        <button className="small" onClick={() => openCard(part.type)} title="Carte d'identité">
          i
        </button>
        <CloseButton />
      </div>

      {(part.type === 'pot55' || part.type === 'pot2k2' || part.type === 'rheostat') && (
        <div className="row">
          <label htmlFor="pot">Curseur</label>
          <input
            id="pot"
            type="range"
            min={0}
            max={1}
            step={0.0005}
            value={part.position}
            onChange={(e) => actions.updatePart(part.id, { position: Number(e.target.value) })}
            style={{ flex: 1 }}
          />
        </div>
      )}
      {part.type === 'pot55' || part.type === 'pot2k2' || part.type === 'rheostat' ? (
        <span className="muted" style={{ fontSize: 11 }}>
          Aucune graduation : règle-le en mesurant.
        </span>
      ) : null}

      {part.type === 'switch' && (
        <button onClick={() => actions.updatePart(part.id, { closed: !part.closed })}>{part.closed ? 'Ouvrir K' : 'Fermer K'}</button>
      )}

      {part.type === 'bulb' &&
        (part.burned ? (
          <button className="primary" onClick={() => actions.replaceBulb(part.id)}>
            Remplacer l’ampoule grillée
          </button>
        ) : (
          <button onClick={() => actions.updatePart(part.id, { screwed: !part.screwed })}>{part.screwed ? 'Dévisser' : 'Revisser'}</button>
        ))}

      {part.type === 'resistor' && <span className="muted" style={{ fontSize: 12 }}>Valeur : lis le code couleur.</span>}
      {part.type === 'battery' && <span className="muted" style={{ fontSize: 12 }}>Pile LR20 – f.é.m. et r inconnues : à mesurer !</span>}
      {(isInstrumentType(part.type) || part.type === 'topward' || part.type === 'grey-supply') && (
        <span className="muted" style={{ fontSize: 12 }}>Réglages dans le panneau des appareils, sous la paillasse.</span>
      )}

      <div className="row">
        <button className="small" onClick={() => actions.rotatePart(part.id)}>
          Rotation (R)
        </button>
        <button className="small danger" onClick={() => actions.removePart(part.id)}>
          Ranger (Suppr)
        </button>
      </div>
    </div>
  );
}
