/** Contenu des trois tiroirs de l'armoire 3D : tout le matériel du catalogue, chacun à sa place. */

import { RESISTOR_VALUES, type PartType } from '../../engine/catalog';

export interface StockItem {
  type: PartType;
  nominal?: number;
  /** Place dans le tiroir : x depuis le milieu, z depuis le fond. */
  x: number;
  z: number;
}
export interface DrawerDef {
  title: string;
  short: string;
  items: StockItem[];
}

/** Intérieur d'un tiroir (largeur, profondeur). */
export const DRAWER_W = 4.36;
export const DRAWER_D = 4.5;

const it = (type: PartType, x: number, z: number, nominal?: number): StockItem => ({ type, x, z, nominal });

export const DRAWERS: readonly DrawerDef[] = [
  {
    title: 'ALIMENTATIONS · COMPOSANTS',
    short: 'Sources et composants',
    items: [
      it('plaque', 0, 0.9),
      it('topward', -1.5, 3.12),
      it('grey-supply', 0.08, 2.4),
      it('bulb', 1.62, 2.3),
      it('battery', -0.12, 3.5),
      it('switch', 1.45, 3.22),
      it('bornier', 1.35, 3.72),
    ],
  },
  {
    title: 'RÉSISTANCES',
    short: 'Résistances',
    items: [
      ...RESISTOR_VALUES.map((v, i) => it('resistor', -1.605 + (i % 4) * 1.07, 0.26 + Math.floor(i / 4) * 0.33, v)),
      it('pot55', -1, 2.85),
      it('rheostat', -1, 3.72),
      it('pot2k2', 1.3, 3.4),
    ],
  },
  {
    title: 'APPAREILS DE MESURE',
    short: 'Appareils de mesure',
    items: [it('fluke', -1.62, 1.08), it('wavetek', -0.5, 1.08), it('avometer', 1.05, 1.05), it('analog-voltmeter', -1.25, 3.15), it('pekly', 0.95, 3.15)],
  },
];

/** Clé d'un article (la valeur compte pour une résistance). */
export const stockKey = (type: PartType, nominal?: number) => (type === 'resistor' ? `resistor:${nominal}` : type);
/** Tiroir où se range ce matériel. */
export const drawerOf = (type: PartType) => DRAWERS.findIndex((d) => d.items.some((i) => i.type === type));
