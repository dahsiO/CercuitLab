import { describe, expect, it } from 'vitest';
import { LABS } from '../levels';
import type { BenchPart } from './bench';
import { autoCableColor, leadAlert, manipEquipment, resistorTooltip, setpointText, sourceSetpoints } from './equipment';
import { defaultInstrumentState } from './instruments';

const lab = (id: string) => {
  const l = LABS.find((x) => x.id === id);
  if (!l) throw new Error(id);
  return l;
};
const manip = (labId: string, manipId: string) => lab(labId).manipulations.find((m) => m.id === manipId);

describe('matériel conseillé (liseré de l’armoire)', () => {
  it('0a : seulement la résistance de 1 kΩ, pas toutes les résistances', () => {
    const eq = manipEquipment(lab('labo-00'), manip('labo-00', '0a'));
    expect([...eq.resistors]).toEqual([1000]);
    expect(eq.types.has('topward')).toBe(true);
    expect(eq.types.has('plaque')).toBe(true);
    expect(eq.types.has('fluke')).toBe(true);
    expect(eq.types.has('bulb')).toBe(false);
  });
  it('1a : source, potentiomètre 55 Ω et ampoule ; aucune résistance', () => {
    const eq = manipEquipment(lab('labo-01'), manip('labo-01', '1a'));
    expect(eq.resistors.size).toBe(0);
    expect(eq.types.has('pot55')).toBe(true);
    expect(eq.types.has('bulb')).toBe(true);
    expect(eq.types.has('resistor')).toBe(false);
  });
  it('chaque résistance conseillée existe dans l’armoire, partout', () => {
    for (const l of LABS) for (const m of l.manipulations) for (const r of manipEquipment(l, m).resistors) expect(r).toBeGreaterThan(0);
  });
});

describe('consigne des sources', () => {
  it('1b : « Règle la source sur 6 V »', () => {
    expect(setpointText(sourceSetpoints(manip('labo-01', '1b')))).toBe('Règle la source sur 6 V (elle démarre à 0 V).');
  });
  it('5a : deux sources', () => {
    expect(setpointText(sourceSetpoints(manip('labo-05', '5a')))).toContain('E1 sur 10 V (Topward) et E2 sur 5 V (alimentation grise)');
  });
  it('sans source : pas de consigne', () => {
    expect(setpointText(sourceSetpoints(manip('labo-02', '2b')))).toBeNull();
  });
});

const fluke: BenchPart = { id: 'f', type: 'fluke', x: 0, y: 0, rotation: 0, state: { ...defaultInstrumentState('fluke'), mode: 'A' } };
const topward: BenchPart = { id: 't', type: 'topward', x: 0, y: 0, rotation: 0, voltage: 0, currentLimit: 1, outputOn: false };
const bulb: BenchPart = { id: 'b', type: 'bulb', x: 0, y: 0, rotation: 0, screwed: true, burned: false };

describe('couleur automatique des câbles', () => {
  const parts = [fluke, topward, bulb];
  it('noir depuis COM ou −, rouge depuis + / VΩ / A', () => {
    expect(autoCableColor(parts, { partId: 'f', terminal: 'COM' })).toBe('black');
    expect(autoCableColor(parts, { partId: 't', terminal: '−' })).toBe('black');
    expect(autoCableColor(parts, { partId: 't', terminal: '+' })).toBe('red');
    expect(autoCableColor(parts, { partId: 'f', terminal: 'VΩ' })).toBe('red');
    expect(autoCableColor(parts, { partId: 'f', terminal: 'A' })).toBe('red');
  });
  it('depuis une borne neutre : selon l’arrivée, sinon bleu', () => {
    expect(autoCableColor(parts, { partId: 'b', terminal: 'a' }, { partId: 't', terminal: '−' })).toBe('black');
    expect(autoCableColor(parts, { partId: 'b', terminal: 'a' }, { partId: 'b', terminal: 'b' })).toBe('blue');
  });
});

describe('alerte LEAD', () => {
  it('mode A= avec le câble dans VΩ', () => {
    const cables = [{ from: { partId: 'f', terminal: 'VΩ' }, to: { partId: 'b', terminal: 'a' } }];
    expect(leadAlert(fluke, cables)).toMatch(/A et COM/);
    expect(leadAlert(fluke, [{ from: { partId: 'f', terminal: 'A' }, to: { partId: 'b', terminal: 'a' } }])).toBeNull();
  });
  it('mode V= avec un câble dans A', () => {
    const v: BenchPart = { ...fluke, state: { ...defaultInstrumentState('fluke'), mode: 'V' } } as BenchPart;
    expect(leadAlert(v, [{ from: { partId: 'f', terminal: 'A' }, to: { partId: 'b', terminal: 'a' } }])).toMatch(/VΩ et COM/);
  });
});

it('infobulle des valeurs : valeur et code couleur décodé', () => {
  expect(resistorTooltip(1000)).toBe('1 kΩ ± 5 % — marron, noir, rouge, or');
});
