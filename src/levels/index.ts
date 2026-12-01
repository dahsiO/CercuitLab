/**
 * Catalogue des labos. Pour ajouter un labo : créer `labo-XX.json` puis
 * l'ajouter à la liste ci-dessous (voir README).
 */

import type { Lab } from '../engine/experiment';
import labo00 from './labo-00.json';
import labo01 from './labo-01.json';
import labo02 from './labo-02.json';
import labo03 from './labo-03.json';
import labo04 from './labo-04.json';
import labo05 from './labo-05.json';
import labo06 from './labo-06.json';
import labo07 from './labo-07.json';
import labo08 from './labo-08.json';
import labo09 from './labo-09.json';
import labo10 from './labo-10.json';
import { asLab } from './validate';

const RAW: [string, unknown][] = [
  ['labo-00.json', labo00],
  ['labo-01.json', labo01],
  ['labo-02.json', labo02],
  ['labo-03.json', labo03],
  ['labo-04.json', labo04],
  ['labo-05.json', labo05],
  ['labo-06.json', labo06],
  ['labo-07.json', labo07],
  ['labo-08.json', labo08],
  ['labo-09.json', labo09],
  ['labo-10.json', labo10],
];

export const LABS: Lab[] = RAW.map(([file, raw]) => asLab(raw, file)).sort((a, b) => a.number - b.number);

export function getLab(id: string): Lab | undefined {
  return LABS.find((l) => l.id === id);
}
