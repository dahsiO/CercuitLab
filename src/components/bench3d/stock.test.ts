import { describe, expect, it } from 'vitest';
import type { BenchPart } from '../../engine/bench';
import { PART_SPECS, RESISTOR_VALUES, type PartType } from '../../engine/catalog';
import { BODY } from './geometry';
import { clampToTable, footprint, freeSpot } from './placement';
import { DRAWER_D, DRAWER_W, drawerOf, DRAWERS } from './stock';

const table = { x0: -80, x1: 1280, y0: -80, y1: 760 };

describe('Armoire 3D', () => {
  it('contient tout le matériel du catalogue et toutes les valeurs de résistance', () => {
    for (const type of Object.keys(PART_SPECS) as PartType[]) expect(drawerOf(type), type).toBeGreaterThanOrEqual(0);
    const values = DRAWERS.flatMap((d) => d.items).flatMap((i) => (i.type === 'resistor' ? [i.nominal] : []));
    expect(values).toEqual([...RESISTOR_VALUES]);
  });

  it('chaque objet tient dans son tiroir, sans en toucher un autre, et le tiroir peut se fermer', () => {
    for (const d of DRAWERS) {
      const boxes = d.items.map((i) => {
        const b = BODY[i.type];
        const z = i.z + (b.zc ?? 0);
        return { t: `${i.type} ${i.nominal ?? ''}`, x0: i.x - b.w / 2, x1: i.x + b.w / 2, z0: z - b.d / 2, z1: z + b.d / 2, h: b.back };
      });
      boxes.forEach((a, k) => {
        expect(Math.max(-a.x0, a.x1), a.t).toBeLessThanOrEqual(DRAWER_W / 2);
        expect(a.z0, a.t).toBeGreaterThanOrEqual(0);
        expect(a.z1, a.t).toBeLessThanOrEqual(DRAWER_D);
        expect(a.h, a.t).toBeLessThan(1.6);
        for (const b of boxes.slice(k + 1)) expect(a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1, `${a.t} / ${b.t}`).toBe(false);
      });
    }
  });

  it('pose chaque nouvel appareil à une place libre, entièrement sur la table', () => {
    const parts: BenchPart[] = [];
    for (const type of ['plaque', 'topward', 'fluke', 'pekly', 'bulb', 'resistor', 'pot55'] as PartType[]) {
      const at = freeSpot(parts, type, { x: 600, y: 400 }, table);
      const f = footprint({ type, ...at, rotation: 0 });
      expect(f.x0).toBeGreaterThanOrEqual(table.x0);
      expect(f.y1).toBeLessThanOrEqual(table.y1);
      for (const p of parts) {
        const q = footprint(p);
        expect(f.x0 < q.x1 && q.x0 < f.x1 && f.y0 < q.y1 && q.y0 < f.y1, `${type} / ${p.type}`).toBe(false);
      }
      parts.push({ id: type, type, rotation: 0, ...at } as unknown as BenchPart);
    }
  });

  it('une pièce glissée hors de la table est ramenée au bord', () => {
    const at = clampToTable({ type: 'fluke', x: 5000, y: -900, rotation: 0 }, table);
    const f = footprint({ type: 'fluke', ...at, rotation: 0 });
    expect(f.x1).toBeCloseTo(table.x1);
    expect(f.y0).toBeCloseTo(table.y0);
  });
});
