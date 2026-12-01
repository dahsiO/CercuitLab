/**
 * Affiche du code couleur des résistances, comme au mur du labo :
 * 3 anneaux de valeur (2 chiffres + multiplicateur) et 1 anneau de tolérance.
 */

import { useEffect } from 'react';
import { BAND_COLORS, BAND_HEX, type BandColor } from '../engine/catalog';
import { useUiStore } from '../store/uiStore';
import { ResistorBody } from './ResistorBody';

const MULT = ['× 1', '× 10', '× 100', '× 1 k', '× 10 k', '× 100 k', '× 1 M', '× 10 M', '', ''];

function Swatch({ c }: { c: BandColor }) {
  return <span className="swatch-cell" style={{ background: BAND_HEX[c] }} aria-hidden="true" />;
}

export function CodeCouleur() {
  const open = useUiStore((s) => s.colorPoster);
  const close = useUiStore((s) => s.setColorPoster);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={() => close(false)}>
      <div className="modal poster" role="dialog" aria-modal="true" aria-label="Code couleur des résistances" onClick={(e) => e.stopPropagation()}>
        <h2>Code couleur des résistances</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Lecture de gauche à droite, l’anneau de tolérance (or ou argent) à droite : 1<sup>er</sup> chiffre, 2<sup>e</sup> chiffre, multiplicateur,
          tolérance.
        </p>
        <svg viewBox="-80 -22 160 44" width={260} role="img" aria-label="Exemple : jaune, violet, rouge, or = 4,7 kΩ ± 5 %">
          <line x1={-78} y1={0} x2={78} y2={0} stroke="#c9c9c9" strokeWidth={3} />
          <ResistorBody ohms={4700} width={100} height={30} />
        </svg>
        <p style={{ margin: '4px 0 12px' }}>
          Exemple : <b>jaune (4) – violet (7) – rouge (× 100) – or (± 5 %)</b> → 47 × 100 = <b>4,7 kΩ ± 5 %</b>
        </p>
        <table className="poster-table">
          <thead>
            <tr>
              <th>Couleur</th>
              <th>Chiffre</th>
              <th>Multiplicateur</th>
              <th>Tolérance</th>
            </tr>
          </thead>
          <tbody>
            {BAND_COLORS.map((c, i) => (
              <tr key={c}>
                <td>
                  <Swatch c={c} /> {c}
                </td>
                <td className="num">{i}</td>
                <td className="num">{MULT[i]}</td>
                <td />
              </tr>
            ))}
            <tr>
              <td>
                <Swatch c="or" /> or
              </td>
              <td />
              <td className="num">× 0,1</td>
              <td className="num">± 5 %</td>
            </tr>
            <tr>
              <td>
                <Swatch c="argent" /> argent
              </td>
              <td />
              <td className="num">× 0,01</td>
              <td className="num">± 10 %</td>
            </tr>
          </tbody>
        </table>
        <div style={{ textAlign: 'right', marginTop: 12 }}>
          <button className="primary" onClick={() => close(false)}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
