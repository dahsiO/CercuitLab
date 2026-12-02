import { describe, expect, it } from 'vitest';
import { cableCrossings, cablePath, sampleCable } from './cableGeometry';

describe('géométrie des câbles (courbes dessinées)', () => {
  it('l’échantillonnage suit la courbe dessinée : extrémités exactes, ventre sous les fiches', () => {
    const pts = sampleCable({ x: 0, y: 0 }, { x: 200, y: 0 });
    expect(pts).toHaveLength(21);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[20].x).toBeCloseTo(200);
    // sag = 30 + 200 × 0,25 = 80 → au milieu, la courbe descend de 0,75 × 80 = 60.
    expect(pts[10].y).toBeCloseTo(60);
    expect(cablePath({ x: 0, y: 0 }, { x: 200, y: 0 })).toBe('M 0 0 C 0 80, 200 80, 200 0');
  });

  it('croisement vu sur les courbes alors que les segments droits ne se coupent pas', () => {
    // Segment droit de A : y = 0 ; segment de B : x = 100, de y = 40 à 100. Ils ne se coupent pas,
    // mais la courbe de A pend jusqu'à y = 60 sous x = 100.
    expect(cableCrossings({ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 100, y: 40 }, { x: 100.5, y: 100 })).toBeGreaterThan(0);
  });

  it('deux câbles l’un au-dessus de l’autre ne se croisent pas', () => {
    expect(cableCrossings({ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 0, y: 100 }, { x: 200, y: 100 })).toBe(0);
  });

  it('deux câbles qui partent de la même borne ne se croisent pas à cette borne', () => {
    expect(cableCrossings({ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 0, y: 0 }, { x: -150, y: 0 })).toBe(0);
  });
});
