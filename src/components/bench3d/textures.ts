/** Textures dessinées à la volée : bois, affiches du mur, façades et cadrans des appareils. */

import * as THREE from 'three';
import { BAND_COLORS, BAND_HEX } from '../../engine/catalog';
import type { DialScale } from '../CadranAnalogique';

/** Pixels par unité 3D. */
export const PX = 256;
const FONT = 'system-ui, "Segoe UI", sans-serif';

export class CanvasFace {
  readonly texture: THREE.CanvasTexture;
  readonly ctx: CanvasRenderingContext2D;
  private key: string | null = null;
  constructor(
    readonly w: number,
    readonly h: number,
    px = PX,
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * px);
    canvas.height = Math.round(h * px);
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.ctx.scale(px / 100, px / 100);
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }
  /** Redessine (en unités de la paillasse, origine en haut à gauche) seulement si `key` a changé. */
  draw(key: string, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void): void {
    if (key === this.key) return;
    this.key = key;
    this.ctx.clearRect(0, 0, this.w * 100, this.h * 100);
    paint(this.ctx, this.w * 100, this.h * 100);
    this.texture.needsUpdate = true;
  }
}

export function text(
  c: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: { align?: CanvasTextAlign; bold?: boolean; mono?: boolean } = {},
): void {
  c.font = `${o.bold ? 700 : 400} ${size}px ${o.mono ? 'Consolas, monospace' : FONT}`;
  c.textAlign = o.align ?? 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(s, x, y);
}

export function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}

const SEG: Record<string, string> = {
  '0': 'abcdef', O: 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
  '-': 'g', '−': 'g', L: 'fed', E: 'afged', R: 'eg', ' ': '',
};

/** Afficheur 7 segments, aligné à droite sur `x`, centré sur `y`, chiffres de hauteur `h`. */
export function sevenSeg(c: CanvasRenderingContext2D, s: string, x: number, y: number, h: number, color: string, ghost?: string, thickness = 0.12): void {
  if ([...s].some((ch) => !(ch in SEG) && ch !== '.' && ch !== ',')) {
    text(c, s, x, y, h * 0.8, color, { align: 'right', mono: true, bold: true });
    return;
  }
  const w = h * 0.5;
  const step = h * 0.8;
  const t = h * thickness;
  c.save();
  c.translate(x, y);
  c.transform(1, 0, -0.09, 1, 0, 0);
  const bar = (x1: number, y1: number, x2: number, y2: number) => {
    const hor = y1 === y2;
    const g = t * 0.55;
    c.beginPath();
    if (hor) {
      c.moveTo(x1 + g, y1);
      c.lineTo(x1 + g + t / 2, y1 - t / 2);
      c.lineTo(x2 - g - t / 2, y1 - t / 2);
      c.lineTo(x2 - g, y1);
      c.lineTo(x2 - g - t / 2, y1 + t / 2);
      c.lineTo(x1 + g + t / 2, y1 + t / 2);
    } else {
      c.moveTo(x1, y1 + g);
      c.lineTo(x1 + t / 2, y1 + g + t / 2);
      c.lineTo(x1 + t / 2, y2 - g - t / 2);
      c.lineTo(x1, y2 - g);
      c.lineTo(x1 - t / 2, y2 - g - t / 2);
      c.lineTo(x1 - t / 2, y1 + g + t / 2);
    }
    c.fill();
  };
  const top = -h / 2;
  const bot = h / 2;
  let right = 0;
  for (const ch of [...s].reverse()) {
    if (ch === '.' || ch === ',') {
      c.fillStyle = color;
      c.beginPath();
      // La virgule a sa propre place : elle change la lecture, elle doit se voir de loin.
      c.arc(right + (step - w) * 0.5 - h * 0.08, bot - h * 0.024, h * 0.1, 0, 7);
      c.fill();
      right -= h * 0.16;
      continue;
    }
    const l = right - w;
    const r = right;
    const lines: Record<string, [number, number, number, number]> = {
      a: [l, top, r, top],
      b: [r, top, r, 0],
      c: [r, 0, r, bot],
      d: [l, bot, r, bot],
      e: [l, 0, l, bot],
      f: [l, top, l, 0],
      g: [l, 0, r, 0],
    };
    for (const [seg, p] of Object.entries(lines)) {
      const on = SEG[ch].includes(seg);
      if (!on && !ghost) continue;
      c.fillStyle = on ? color : (ghost as string);
      bar(...p);
    }
    right -= step;
  }
  c.restore();
}

export const SPAN = (50 * Math.PI) / 180;
export interface ArcScale {
  scale: DialScale;
  r: number;
  color: string;
  /** Nombres au-dessus de l'arc plutôt qu'en dessous. */
  outside?: boolean;
  size: number;
}

/** Échelles graduées (mêmes divisions que la vue 2D) autour du pivot (cx, cy). */
export function drawScales(c: CanvasRenderingContext2D, cx: number, cy: number, scales: ArcScale[]): void {
  for (const { scale: s, r, color, outside, size } of scales) {
    c.strokeStyle = color;
    const sign = outside ? 1 : -1;
    for (let i = 0; i <= s.divisions; i++) {
      const a = -SPAN + (2 * SPAN * i) / s.divisions;
      const major = i % s.majorEvery === 0;
      const mid = s.midEvery !== undefined && i % s.midEvery === 0;
      const len = size * (major ? 1 : mid ? 0.7 : 0.45) * sign;
      c.lineWidth = size * (major ? 0.14 : 0.07);
      c.beginPath();
      c.moveTo(cx + r * Math.sin(a), cy - r * Math.cos(a));
      c.lineTo(cx + (r + len) * Math.sin(a), cy - (r + len) * Math.cos(a));
      c.stroke();
      if (!major) continue;
      const rr = r + sign * size * 1.75;
      c.save();
      c.translate(cx + rr * Math.sin(a), cy - rr * Math.cos(a));
      c.rotate(a);
      text(c, String(Number(((s.max * i) / s.divisions).toPrecision(4))).replace('.', ','), 0, 0, size, color, { bold: true });
      c.restore();
    }
  }
}

export function drawNeedle(c: CanvasRenderingContext2D, cx: number, cy: number, r1: number, r2: number, deflection: number, color: string, width: number): void {
  const a = -SPAN + 2 * SPAN * Math.max(-0.035, Math.min(1.04, deflection));
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(cx + r1 * Math.sin(a), cy - r1 * Math.cos(a));
  c.lineTo(cx + r2 * Math.sin(a), cy - r2 * Math.cos(a));
  c.stroke();
}

const lazy = <T,>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};
export function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Relief granuleux (skaï de l'Avometer, plastique) : carte de relief partagée. */
export const grainBump = lazy(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  const rnd = rng(11);
  c.fillStyle = '#808080';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const v = Math.round(70 + rnd() * 120);
    c.fillStyle = `rgba(${v},${v},${v},0.55)`;
    c.beginPath();
    c.ellipse(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 2, rnd() * 3, 0, 7);
    c.fill();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
});

/** Ombre de contact floue sous un objet posé. */
export const contactShadow = lazy(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  c.filter = 'blur(9px)';
  c.fillStyle = 'rgba(0,0,0,0.62)';
  c.fillRect(19, 19, 90, 90);
  return new THREE.CanvasTexture(canvas);
});

/** Aluminium brossé, légèrement rayé, de la plaque expérimentale. */
export function brushedMetal(w: number, h: number): CanvasFace {
  const face = new CanvasFace(w, h, 200);
  face.draw('alu', (c, fw, fh) => {
    const rnd = rng(5);
    c.fillStyle = '#c9cbcd';
    c.fillRect(0, 0, fw, fh);
    for (let i = 0; i < 1500; i++) {
      const v = rnd() > 0.5 ? 255 : 90;
      c.fillStyle = `rgba(${v},${v},${v},${rnd() * 0.12})`;
      c.fillRect(rnd() * fw - 60, rnd() * fh, 40 + rnd() * 160, 0.3 + rnd() * 0.5);
    }
    c.strokeStyle = 'rgba(70,72,75,0.28)';
    for (let i = 0; i < 26; i++) {
      const x = rnd() * fw;
      const y = rnd() * fh;
      c.lineWidth = 0.15 + rnd() * 0.3;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 24);
      c.stroke();
    }
  });
  return face;
}

function tiled(w: number, h: number, px: number, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void, color = true): THREE.Texture {
  const face = new CanvasFace(w, h, px);
  face.draw('tile', paint);
  face.texture.wrapS = face.texture.wrapT = THREE.RepeatWrapping;
  if (!color) face.texture.colorSpace = THREE.NoColorSpace;
  return face.texture;
}

/** Plan de travail stratifié gris des tables du labo. */
export const laminateTexture = () =>
  tiled(4, 4, 200, (c) => {
    const rnd = rng(7);
    c.fillStyle = '#b3b7b4';
    c.fillRect(0, 0, 400, 400);
    for (let i = 0; i < 7000; i++) {
      c.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(60,64,62,0.05)';
      c.fillRect(rnd() * 400, rnd() * 400, 0.6 + rnd() * 2, 0.5 + rnd());
    }
  });

/** Sol souple lilas moucheté. */
export const floorTexture = () =>
  tiled(4, 4, 160, (c) => {
    const rnd = rng(19);
    c.fillStyle = '#aaa3ae';
    c.fillRect(0, 0, 400, 400);
    for (let i = 0; i < 5200; i++) {
      c.fillStyle = ['rgba(240,234,244,0.55)', 'rgba(110,92,122,0.4)', 'rgba(150,130,165,0.5)'][Math.floor(rnd() * 3)];
      c.beginPath();
      c.arc(rnd() * 400, rnd() * 400, 0.5 + rnd() * 1.3, 0, 7);
      c.fill();
    }
  });

/** Mur en blocs de béton peints en blanc cassé : couleur et relief (piqûres, joints creux). Un motif : 7,8 × 3,8. */
export function blockWall(): { map: THREE.Texture; bump: THREE.Texture } {
  const paint = (relief: boolean) => (c: CanvasRenderingContext2D, w: number, h: number) => {
    const rnd = rng(23);
    c.fillStyle = relief ? '#c0c0c0' : '#dedacd';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = rnd();
      c.fillStyle = relief ? `rgba(${v > 0.5 ? 255 : 90},${v > 0.5 ? 255 : 90},${v > 0.5 ? 255 : 90},0.09)` : `rgba(${v > 0.5 ? 255 : 120},${v > 0.5 ? 253 : 114},${v > 0.5 ? 246 : 98},0.05)`;
      c.beginPath();
      c.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 9, 2 + rnd() * 6, rnd() * 3, 0, 7);
      c.fill();
    }
    // Piqûres du béton, plus ou moins bouchées par la peinture.
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 0.3 + rnd() ** 4 * 1.7;
      c.fillStyle = relief ? 'rgba(60,60,60,0.5)' : `rgba(140,132,114,${0.08 + rnd() * 0.2})`;
      c.beginPath();
      c.ellipse(x, y, r * (1 + rnd()), r, rnd() * 3, 0, 7);
      c.fill();
    }
    const joint = (x: number, y: number, jw: number, jh: number) => {
      c.fillStyle = relief ? '#4a4a4a' : 'rgba(150,143,126,0.5)';
      c.fillRect(x, y, jw, jh);
      c.fillStyle = relief ? '#eeeeee' : 'rgba(255,254,248,0.55)';
      c.fillRect(x, y + jh, jw, jh > jw ? 0 : 1.2);
    };
    for (const y of [0, h / 2]) joint(0, y, w, 3);
    for (const [x, y] of [[0, 0], [w / 2, 0], [w / 4, h / 2], [(3 * w) / 4, h / 2]]) joint(x, y, 3, h / 2);
  };
  return { map: tiled(7.8, 3.8, 150, paint(false)), bump: tiled(7.8, 3.8, 150, paint(true), false) };
}

const MULT = ['× 1', '× 10', '× 100', '× 1 k', '× 10 k', '× 100 k', '× 1 M', '× 10 M', '', ''];

/** Affiche murale du code couleur (mêmes données que la fiche « Code couleur »). */
export function colorPoster(): CanvasFace {
  const face = new CanvasFace(3.4, 2.7, 300);
  face.draw('poster', (c, w, h) => {
    c.fillStyle = '#fbfaf5';
    c.fillRect(0, 0, w, h);
    text(c, 'CODE COULEUR DES RÉSISTANCES', w / 2, 18, 14, '#1d2a35', { bold: true });
    ['Couleur', 'Chiffre', 'Multiplicateur', 'Tolérance'].forEach((s, i) => text(c, s, [58, 140, 212, 292][i], 38, 9.5, '#5a6670', { bold: true }));
    const rows = [...BAND_COLORS.map((name, i) => [name, String(i), MULT[i], '']), ['or', '', '× 0,1', '± 5 %'], ['argent', '', '× 0,01', '± 10 %']];
    rows.forEach(([name, digit, mult, tol], i) => {
      const y = 48 + i * 17.8;
      c.fillStyle = i % 2 ? '#f1efe6' : '#ffffff';
      c.fillRect(12, y, w - 24, 17.8);
      c.fillStyle = BAND_HEX[name as keyof typeof BAND_HEX];
      c.fillRect(16, y + 2, 30, 13.8);
      c.strokeStyle = '#0003';
      c.lineWidth = 0.6;
      c.strokeRect(16, y + 2, 30, 13.8);
      text(c, name, 54, y + 9.4, 10.5, '#1d2a35', { align: 'left' });
      text(c, digit, 140, y + 9.4, 11, '#1d2a35', { bold: true });
      text(c, mult, 212, y + 9.4, 10.5, '#1d2a35');
      text(c, tol, 292, y + 9.4, 10.5, '#1d2a35');
    });
  });
  return face;
}

/** Seconde affiche : rappel des lois de base. */
export function lawsPoster(): CanvasFace {
  const face = new CanvasFace(2, 2.7);
  face.draw('laws', (c, w, h) => {
    c.fillStyle = '#1f3b4d';
    c.fillRect(0, 0, w, h);
    text(c, 'CircuitLab', w / 2, 26, 20, '#ffcb6b', { bold: true });
    const rows = [
      ['Loi d’Ohm', 'U = R · I'],
      ['Loi des nœuds', 'Σ I = 0'],
      ['Loi des mailles', 'Σ U = 0'],
      ['Puissance', 'P = U · I'],
    ];
    rows.forEach(([a, b], i) => {
      text(c, a, w / 2, 68 + i * 50, 11, '#a9c4d2');
      text(c, b, w / 2, 88 + i * 50, 21, '#ffffff', { bold: true });
    });
  });
  return face;
}
