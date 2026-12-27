import { describe, expect, it } from 'vitest';
import type { BenchPart, Cable } from '../../engine/bench';
import { PART_SPECS, type PartType } from '../../engine/catalog';
import { baseHeights, BODY, cablePoints, localTerminal, PLATE_TOP, POST, surfaceHeight, terminal3D } from './geometry';

const at = (type: PartType, id: string, x: number, y: number, rotation = 0) => ({ id, type, x, y, rotation }) as unknown as BenchPart;

describe('Vue 3D : géométrie', () => {
  it('une borne garde sa place de la vue 2D (rotation comprise), à la hauteur de son boîtier', () => {
    const parts = [at('switch', 'K', 300, 200, 90)];
    const p = terminal3D(parts, new Map(), { partId: 'K', terminal: 'b' });
    expect(p?.x).toBeCloseTo(3);
    expect(p?.z).toBeCloseTo(2.45);
    expect(p?.y).toBeCloseTo(BODY.switch.lip + POST);
    expect(terminal3D(parts, new Map(), { partId: 'K', terminal: '?' })).toBeNull();
  });

  it('chaque borne a sa place sur le boîtier : dessus (hors face inclinée) ou en façade', () => {
    for (const [type, spec] of Object.entries(PART_SPECS)) {
      const body = BODY[type as PartType];
      for (const t of spec.terminals) {
        const p = localTerminal(type as PartType, t.id);
        if (!p) throw new Error(`${type} ${t.id}`);
        expect(Math.abs(p.x), `${type} ${t.id}`).toBeLessThanOrEqual(body.w / 2 + 0.01);
        if (p.front) expect(p.z).toBeCloseTo((body.zc ?? 0) + body.d / 2 + POST);
        else if (p.y <= body.back) expect(p.z, `${type} ${t.id}`).toBeGreaterThan(body.lipFrom);
      }
    }
  });

  it('une fiche en façade sort vers l’avant de l’appareil, même tourné', () => {
    const p = terminal3D([at('topward', 'E', 0, 0, 90)], new Map(), { partId: 'E', terminal: '+' });
    expect(p?.dir.x).toBeCloseTo(-1);
    expect(p?.x).toBeCloseTo(-((BODY.topward.zc ?? 0) + BODY.topward.d / 2 + POST));
  });

  it('les bornes du potentiomètre à curseur sortent sur les flancs, chacune à sa hauteur', () => {
    const parts = [at('pot55', 'R', 0, 0, 90)];
    const t = (terminal: string) => terminal3D(parts, new Map(), { partId: 'R', terminal });
    expect(t('a')?.dir.z).toBeCloseTo(-1);
    expect(t('b')?.dir.z).toBeCloseTo(1);
    expect(t('w')?.z).toBeCloseTo(t('b')?.z ?? NaN);
    expect((t('w')?.y ?? 0) - (t('b')?.y ?? 0)).toBeGreaterThan(0.3);
  });

  it('une pièce posée sur la plaque est surélevée, une pièce à côté non', () => {
    const parts = [at('plaque', 'P', 400, 300), at('resistor', 'R', 400, 250), at('bulb', 'L', 900, 300)];
    const cables: Cable[] = [
      { id: 'k', from: { partId: 'R', terminal: 'a' }, to: { partId: 'P', terminal: 'p2' }, color: 'black', contact: true },
      { id: 'l', from: { partId: 'R', terminal: 'b' }, to: { partId: 'P', terminal: 'p3' }, color: 'black', contact: true },
    ];
    const bases = baseHeights(parts, cables);
    expect(bases.get('R')).toBe(PLATE_TOP);
    expect(bases.has('L')).toBe(false);
  });

  it('un câble part et arrive exactement sur ses fiches, sans traverser la table ni un appareil', () => {
    const parts = [at('topward', 'E', 600, 300)];
    const height = (x: number, z: number) => surfaceHeight(parts, new Map(), x, z);
    const a = { x: 3, y: 0.5, z: 2.8 };
    const b = { x: 9, y: 0.6, z: 2.6 };
    const pts = cablePoints(a, b, height);
    expect(pts[0]).toEqual(a);
    expect(pts[pts.length - 1]).toEqual(b);
    for (const p of pts) expect(p.y).toBeGreaterThan(height(p.x, p.z));
    expect(height(6, 2.6)).toBeCloseTo(BODY.topward.back);
    expect(height(0, 0)).toBe(0);
  });
});
