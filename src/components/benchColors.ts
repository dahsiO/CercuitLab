/** Couleurs communes aux vues 2D et 3D de la paillasse. */
import type { CableColor } from '../engine/bench';
import type { TerminalDef } from '../engine/catalog';

export const CABLE_HEX: Record<CableColor, string> = {
  red: '#e0443a',
  black: '#1b1b1b',
  blue: '#3b7be0',
  yellow: '#e6c229',
  green: '#3aa85a',
};
export const TERMINAL_HEX: Record<TerminalDef['color'], string> = {
  red: '#d9342b',
  black: '#151515',
  yellow: '#e6c229',
  green: '#2f9e44',
  grey: '#9a9a9a',
};
