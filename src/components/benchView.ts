/**
 * Centre de la vue de la paillasse (mis à jour par la paillasse) : on y pose les pièces
 * ajoutées depuis l'armoire par double-clic ou par tap, pour qu'elles soient visibles même sur petit écran.
 */

const center = { x: 400, y: 260 };

export function setBenchCenter(x: number, y: number): void {
  center.x = x;
  center.y = y;
}

/** Position d'ajout d'une pièce : centre de la vue, légèrement décalé au hasard pour ne pas empiler. */
export function dropPoint(): { x: number; y: number } {
  const jitter = () => (Math.round(Math.random() * 8) - 4) * 10;
  return { x: Math.round(center.x / 10) * 10 - 60 + jitter(), y: Math.round(center.y / 10) * 10 - 40 + jitter() };
}
