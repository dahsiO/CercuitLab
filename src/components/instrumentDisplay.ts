import type { InstrumentModelId, Reading } from '../engine/instruments';
import { SCALE_10, SCALE_15, SCALE_30, SCALE_30_RED, type DialScale } from './CadranAnalogique';

export interface DialConfig {
  scales: DialScale[];
  active: number;
  caption: string;
}

function fmt(x: number): string {
  return Number(x.toPrecision(4)).toString().replace('.', ',');
}

/** Échelles et légende de lecture d'un appareil analogique. */
export function dialFor(model: InstrumentModelId, reading: Reading): DialConfig {
  const scales = model === 'analog-voltmeter' ? [SCALE_30, SCALE_15] : model === 'pekly' ? [SCALE_10, SCALE_30_RED] : [SCALE_10, SCALE_30];
  const range = reading.range;
  if (!range || range.kind !== 'analog') return { scales, active: 0, caption: '' };
  const active = scales.findIndex((s) => s.max === range.scaleMax);
  const mult = range.max / range.factor / range.scaleMax;
  const caption =
    mult === 1
      ? `Calibre ${range.label} : lire l’échelle 0–${range.scaleMax} (${range.unit})`
      : `Calibre ${range.label} : échelle 0–${range.scaleMax} × ${fmt(mult)} (${range.unit})`;
  return { scales, active: Math.max(0, active), caption };
}

/** Texte de l'afficheur digital. */
export function lcdText(r: Reading | undefined): { main: string; unit: string } {
  if (!r) return { main: '', unit: '' };
  switch (r.status) {
    case 'ok':
      return { main: r.text, unit: r.unit };
    case 'OL':
      return { main: 'OL', unit: r.unit };
    case 'ERR':
      return { main: 'ERR', unit: '' };
    case 'tripped':
      return { main: r.text, unit: '' };
    case 'reverse':
      return { main: '-OL', unit: r.unit };
    case 'off':
      return { main: '', unit: '' };
  }
}
