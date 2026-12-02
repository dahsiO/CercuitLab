import { describe, expect, it } from 'vitest';
import type { BenchPart, Cable } from './bench';
import { benchBounds, boundsVisible, describeChange, fitView, zoomAround } from './benchDiff';
import { defaultInstrumentState } from './instruments';

const fluke: BenchPart = { id: 'fluke-1', type: 'fluke', x: 200, y: 200, rotation: 0, state: defaultInstrumentState('fluke') };
const bulb: BenchPart = { id: 'bulb-1', type: 'bulb', x: 600, y: 200, rotation: 0, screwed: true, burned: false };
const topward: BenchPart = { id: 'topward-1', type: 'topward', x: 300, y: 500, rotation: 0, voltage: 0, currentLimit: 1, outputOn: false };
const cable: Cable = { id: 'cable-1', from: { partId: 'fluke-1', terminal: 'COM' }, to: { partId: 'bulb-1', terminal: 'a' }, color: 'black' };

describe('describeChange (toast « Annulé : … »)', () => {
  it('nomme un câble par ses bornes', () => {
    expect(describeChange({ parts: [fluke, bulb], cables: [] }, { parts: [fluke, bulb], cables: [cable] })).toBe('câble COM du Fluke → lampe');
  });
  it('pose, rangement, déplacement, rotation', () => {
    expect(describeChange({ parts: [bulb], cables: [] }, { parts: [bulb, fluke], cables: [] })).toBe('pose du Fluke');
    expect(describeChange({ parts: [bulb, fluke], cables: [] }, { parts: [fluke], cables: [] })).toBe('rangement de la lampe');
    expect(describeChange({ parts: [bulb], cables: [] }, { parts: [{ ...bulb, x: 700 }], cables: [] })).toBe('déplacement de la lampe');
    expect(describeChange({ parts: [topward], cables: [] }, { parts: [{ ...topward, rotation: 90 }], cables: [] })).toBe('rotation de la Topward');
    expect(describeChange({ parts: [fluke, bulb], cables: [cable] }, { parts: [fluke, bulb], cables: [] })).toBe('retrait du câble COM du Fluke → lampe');
  });
  it('tout ranger', () => {
    expect(describeChange({ parts: [fluke, bulb, topward], cables: [cable] }, { parts: [], cables: [] })).toBe('tout ranger');
  });
});

describe('vue de la paillasse', () => {
  it('Recentrer : tout le montage est visible sous la barre d’outils', () => {
    const parts = [fluke, bulb, { ...topward, x: 1900, y: 1300 }];
    const size = { w: 900, h: 500 };
    const v = fitView(benchBounds(parts), size);
    const view = { x: v.x, y: v.y + 48 / v.zoom, w: size.w / v.zoom, h: (size.h - 48) / v.zoom };
    expect(boundsVisible(benchBounds(parts), view)).toBe(true);
  });
  it('le zoom garde fixe le point sous le curseur', () => {
    const origin = { x: 100, y: 50 };
    const at = { x: 400, y: 300 };
    const o2 = zoomAround(origin, 0.9, 1.35, at);
    // Position à l'écran du point « at » avant et après.
    expect((at.x - o2.x) * 1.35).toBeCloseTo((at.x - origin.x) * 0.9);
    expect((at.y - o2.y) * 1.35).toBeCloseTo((at.y - origin.y) * 0.9);
  });
});
