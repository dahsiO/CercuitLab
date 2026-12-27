/**
 * Modèles 3D du matériel, construits d'après les photos du labo (Topward 3303DS, Pekly, Wavetek 15XL, plaque pliée,
 * ampoule sur acrylique, rhéostat, potentiomètre bleu) et du syllabus (EA-3016, Fluke 112, Avometer Eight, voltmètre).
 * Sans photo de référence : interrupteur, pile, bornier.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { BenchPart } from '../../engine/bench';
import { BAND_HEX, PART_SPECS, resistorBands, type PartType } from '../../engine/catalog';
import { INSTRUMENTS, type MeasureMode, type Reading } from '../../engine/instruments';
import type { Solution } from '../../engine/solver';
import { SCALE_10, SCALE_15, SCALE_30, SCALE_30_RED } from '../CadranAnalogique';
import { lcdText } from '../instrumentDisplay';
import { supplyOutput, topwardDisplay } from '../PartGraphic';
import { BODY, localTerminal, POST, POT_KNOB_Z, POT_POST_Z, RHEO_END, WAVETEK_JACK_Z } from './geometry';
import { brushedMetal, CanvasFace, contactShadow, drawNeedle, drawScales, grainBump, rng, roundRect, sevenSeg, SPAN, text } from './textures';

/** Position d'un commutateur : angle (degrés, sens horaire depuis le haut) et calibre. */
export interface Stop {
  angle: number;
  mode: MeasureMode;
  max?: number;
}
/** Bouton que l'on peut actionner en 3D. `node` : l'objet qui tourne, glisse ou s'enfonce. */
export type Control =
  | { kind: 'power' | 'toggle' | 'voltage' | 'fine' | 'current' | 'position'; node: THREE.Object3D }
  /** `travel` : demi-course du curseur. */
  | { kind: 'slider'; node: THREE.Object3D; travel: number }
  /** `radius` : la couronne gravée se clique aussi. */
  | { kind: 'selector'; node: THREE.Object3D; radius: number; stops: Stop[] };

export interface PartModel {
  group: THREE.Group;
  controls?: Control[];
  update: (part: BenchPart, reading: Reading | undefined, sol: Solution) => void;
}

const RAD = Math.PI / 180;
type Mat = THREE.MeshStandardMaterial;
const mat = (color: string, roughness = 0.6, metalness = 0): Mat => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const metal = (color = '#d4d6d8', roughness = 0.25) => mat(color, roughness, 1);
/** Plastique ou skaï grainé. */
const grained = (color: string, roughness: number, scale: number, repeat = 3): Mat => {
  const bumpMap = grainBump().clone();
  bumpMap.repeat.set(repeat, repeat);
  return new THREE.MeshStandardMaterial({ color, roughness, bumpMap, bumpScale: scale });
};
const clear = (opacity: number) =>
  new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.04, transparent: true, opacity, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false });

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}
const box = (w: number, h: number, d: number, r = 0.03) => new RoundedBoxGeometry(w, h, d, 4, Math.min(r, h / 2.1, w / 2.1, d / 2.1));
const cyl = (r: number, h: number, r2 = r, seg = 32) => new THREE.CylinderGeometry(r, r2, h, seg);
const lathe = (pts: [number, number][], seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** Contour d'un bouton cannelé. */
function fluted(r: number, n: number, depth: number): THREE.Shape {
  const s = new THREE.Shape();
  const steps = n * 8;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const k = r - depth * Math.max(0, Math.cos(a * n)) ** 2;
    if (i === 0) s.moveTo(k, 0);
    else s.lineTo(k * Math.cos(a), k * Math.sin(a));
  }
  return s;
}
/** Cylindre cannelé dressé selon +y, posé en y = 0. */
function flutedGeo(r: number, h: number, n: number, depth: number): THREE.BufferGeometry {
  const bevel = 0.012;
  const g = new THREE.ExtrudeGeometry(fluted(r - bevel, n, depth), { depth: h - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}

const POST_HEX = { red: '#c4161c', black: '#141416', green: '#1c7a3e', yellow: '#e0b51f', grey: '#8d9094', burgundy: '#6d1420', cream: '#ded8c8' } as const;
type PostColor = keyof typeof POST_HEX;

/** Borne à vis de labo : embase, collerette métallique, bouton cannelé et douille 4 mm. */
function bindingPost(g: THREE.Object3D, x: number, y: number, z: number, color: PostColor, facing: boolean | 'left' | 'right' = false, base: PostColor = color, r = 0.088): void {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  if (facing === true) p.rotation.x = Math.PI / 2;
  else if (facing) p.rotation.z = ((facing === 'left' ? 1 : -1) * Math.PI) / 2;
  g.add(p);
  add(p, cyl(r * 1.05, 0.035), mat(POST_HEX[base], 0.4), 0, 0.017, 0);
  add(p, cyl(r * 0.6, 0.035), metal(), 0, 0.05, 0);
  const cap = mat(POST_HEX[color], 0.32);
  add(p, flutedGeo(r, POST - 0.065, 8, r * 0.16), cap, 0, 0.065, 0);
  const ring = add(p, new THREE.RingGeometry(0.03, 0.045, 28), metal('#d9c58a'), 0, POST + 0.001, 0, false);
  ring.rotation.x = -Math.PI / 2;
  const hole = add(p, new THREE.CircleGeometry(0.03, 24), mat('#040404', 1), 0, POST + 0.0012, 0, false);
  hole.rotation.x = -Math.PI / 2;
}

/** Douille de multimètre, noyée dans le boîtier : anneau de couleur et trou profond. */
function jack(g: THREE.Object3D, x: number, y: number, z: number, ring: string): void {
  const outer = add(g, new THREE.TorusGeometry(0.068, 0.014, 12, 36), mat(ring, 0.4), x, y + 0.004, z);
  outer.rotation.x = Math.PI / 2;
  const hole = add(g, new THREE.CircleGeometry(0.064, 32), mat('#050506', 0.9), x, y + 0.006, z, false);
  hole.rotation.x = -Math.PI / 2;
  const pin = add(g, new THREE.RingGeometry(0.024, 0.036, 24), metal('#cdb77a'), x, y + 0.008, z, false);
  pin.rotation.x = -Math.PI / 2;
}

function contact(g: THREE.Group, type: PartType): void {
  const { w, d, zc = 0 } = BODY[type];
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.42, d * 1.42), new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.004, zc);
  m.raycast = () => {};
  g.add(m);
}

interface Face {
  face: CanvasFace;
  mesh: THREE.Mesh;
  /** Point de la façade (unités du dessin) → position locale du plan. */
  at: (u: number, v: number) => [number, number];
}
function facePlane(w: number, h: number, o: { px?: number; glow?: boolean; roughness?: number } = {}): Face {
  const face = new CanvasFace(w, h, o.px ?? 380);
  const m = new THREE.MeshStandardMaterial({ map: face.texture, transparent: true, roughness: o.roughness ?? 0.55 });
  if (o.glow) {
    m.color.set('#1c1c1c');
    m.emissive.set('#ffffff');
    m.emissiveMap = face.texture;
    m.emissiveIntensity = 0.9;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.receiveShadow = true;
  return { face, mesh, at: (u, v) => [u / 100 - w / 2, h / 2 - v / 100] };
}
/** Façade posée sur le dessus d'un appareil couché. */
function topFace(g: THREE.Group, w: number, d: number, y: number): Face {
  const f = facePlane(w, d);
  f.mesh.rotation.x = -Math.PI / 2;
  f.mesh.position.y = y;
  g.add(f.mesh);
  return f;
}

type Turn = (rad: number) => void;
/** Dernier objet ajouté : le bouton qu'on vient de construire. */
const last = (o: THREE.Object3D) => o.children[o.children.length - 1];
const stopsOf = (mode: MeasureMode, list: readonly (readonly [number, number])[]): Stop[] => list.map(([max, angle]) => ({ mode, max, angle }));
/** Bouton rond moleté (axe z du parent), repère vers le haut ; angle horaire. */
function roundKnob(parent: THREE.Object3D, [x, y]: [number, number], r: number, color: string, mark: string, cap?: string): Turn {
  const p = new THREE.Group();
  p.position.set(x, y, 0);
  parent.add(p);
  const skirt = add(p, flutedGeo(r, 0.12, 20, r * 0.05), mat(color, 0.42));
  skirt.rotation.x = Math.PI / 2;
  if (cap) {
    const c = add(p, cyl(r * 0.82, 0.03), metal(cap, 0.32), 0, 0, 0.125);
    c.rotation.x = Math.PI / 2;
  }
  add(p, new THREE.BoxGeometry(r * 0.12, r * 0.62, 0.006), mat(mark, 0.6), 0, r * 0.6, cap ? 0.142 : 0.122, false);
  return (a) => {
    p.rotation.z = -a;
  };
}
/** Sélecteur de multimètre : disque et poignée en barre. */
function selector(parent: THREE.Object3D, [x, y]: [number, number], r: number, color: string, mark: string, grip = 0.42): Turn {
  const p = new THREE.Group();
  p.position.set(x, y, 0);
  parent.add(p);
  const m = grained(color, 0.5, 0.4);
  const disc = add(p, cyl(r * 0.96, 0.05, r, 56), m, 0, 0, 0.025);
  disc.rotation.x = Math.PI / 2;
  const bar = add(p, box(r * grip, 0.14, r * 1.86, 0.05), m, 0, 0, 0.08);
  bar.rotation.x = Math.PI / 2;
  const dot = add(p, new THREE.CircleGeometry(r * 0.09, 20), mat(mark, 0.5), 0, r * 0.76, 0.152, false);
  dot.scale.y = 1.7;
  return (a) => {
    p.rotation.z = -a;
  };
}
/** Petit bouton-poussoir rectangulaire. */
function button(parent: THREE.Object3D, [x, y]: [number, number], w: number, h: number, color: string): void {
  add(parent, box(w, h, 0.05, 0.02), mat(color, 0.55), x, y, 0.02);
}
function ringText(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, items: readonly [string, number, string?][], size: number, color: string): void {
  for (const [s, deg, col] of items) text(c, s, cx + r * Math.sin(deg * RAD), cy - r * Math.cos(deg * RAD), size, col ?? color, { bold: true });
}
function sector(c: CanvasRenderingContext2D, cx: number, cy: number, r1: number, r2: number, from: number, to: number, fill: string): void {
  c.beginPath();
  c.arc(cx, cy, r2, (from - 90) * RAD, (to - 90) * RAD);
  c.arc(cx, cy, r1, (to - 90) * RAD, (from - 90) * RAD, true);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
const potTurn = (k: number) => (-135 + 270 * Math.max(0, Math.min(1, k))) * RAD;
const posts = (g: THREE.Group, type: PartType, color: (id: string) => PostColor, base?: PostColor, r?: number) => {
  for (const t of PART_SPECS[type].terminals) {
    const p = localTerminal(type, t.id);
    if (!p) continue;
    const c = color(t.id);
    if (p.front) bindingPost(g, p.x, p.y, p.z - POST, c, true, base ?? c, r);
    else bindingPost(g, p.x, p.y - POST, p.z, c, false, base ?? c, r);
  }
};
const defColor = (type: PartType) => (id: string) => PART_SPECS[type].terminals.find((t) => t.id === id)?.color ?? 'black';

function feet(g: THREE.Group, w: number, d: number): void {
  for (const x of [-1, 1]) for (const z of [-1, 1]) add(g, cyl(0.06, 0.06, 0.05), mat('#19191b', 0.9), x * (w / 2 - 0.12), 0.03, z * (d / 2 - 0.12));
}

/* ------------------------------ Alimentations ------------------------------ */

/** Bouton blanc bombé de la Topward, avec sa jupe et son trait. */
function domeKnob(parent: THREE.Object3D, [x, y]: [number, number], r: number): Turn {
  const p = new THREE.Group();
  p.position.set(x, y, 0);
  parent.add(p);
  const body = add(p, lathe([[r * 1.12, 0], [r * 1.12, 0.02], [r, 0.035], [r * 0.94, 0.12], [r * 0.8, 0.145], [r * 0.4, 0.155], [0, 0.157]], 40), mat('#eeece5', 0.38));
  body.rotation.x = Math.PI / 2;
  add(p, box(r * 0.2, r * 0.9, 0.03, 0.008), mat('#dedbd2', 0.4), 0, r * 0.35, 0.15);
  add(p, new THREE.BoxGeometry(r * 0.07, r * 0.75, 0.003), mat('#8b887f', 0.6), 0, r * 0.4, 0.166, false);
  return (a) => {
    p.rotation.z = -a;
  };
}
/** Tôle perforée : rangées de petits trous sombres, par bandes. */
function perforated(w: number, h: number, bands: number): Face {
  const f = facePlane(w, h, { px: 260 });
  f.face.draw('holes', (c, fw, fh) => {
    c.fillStyle = '#24241f';
    const band = fh / bands;
    for (let b = 0; b < bands; b++) for (let y = 2; y < band - 5; y += 4.6) for (let x = 2; x < fw - 2; x += 5) c.fillRect(x, b * band + y, 2.6, 1.9);
  });
  return f;
}

function topward(): PartModel {
  const g = new THREE.Group();
  const { w, d, back, zc = 0 } = BODY.topward;
  const h = back - 0.06;
  const front = zc + d / 2;
  const cy = 0.06 + h / 2;
  const shell = mat('#cfcdc4', 0.55, 0.05);
  for (const x of [-1, 1]) for (const z of [front - 0.15, front - d + 0.3]) add(g, cyl(0.06, 0.06, 0.05), mat('#19191b', 0.9), x * (w / 2 - 0.14), 0.03, z);
  add(g, box(w - 0.02, h - 0.02, d - 0.24, 0.02), shell, 0, cy, zc + 0.04);
  add(g, box(w, h, 0.16, 0.045), mat('#dcdad1', 0.5), 0, cy, front - 0.081);
  // Tôle perforée sur les côtés et le dessus, radiateur à ailettes au dos.
  const depth = d - 0.46;
  for (const s of [-1, 1]) {
    const f = perforated(depth, 0.92, 5);
    f.mesh.rotation.y = (s * Math.PI) / 2;
    f.mesh.position.set(s * (w / 2 - 0.008), cy + 0.04, zc);
    g.add(f.mesh);
    const t = perforated(depth, 0.36, 2);
    t.mesh.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    t.mesh.position.set(s * 0.38, back - 0.008, zc);
    g.add(t.mesh);
  }
  const fin = metal('#9b9c9a', 0.5);
  for (let i = 0; i < 13; i++) add(g, new THREE.BoxGeometry(0.022, h - 0.05, 0.17), fin, -0.55 + i * 0.0917, cy + 0.02, front - d + 0.08);
  // Poignée souple entre deux embouts chromés.
  const chrome = metal('#d6d8da', 0.16);
  const z1 = zc + 0.52;
  const z2 = zc - 0.52;
  for (const z of [z1, z2]) {
    add(g, box(0.2, 0.06, 0.22, 0.015), chrome, 0, back + 0.025, z);
    const screw = add(g, cyl(0.035, 0.012), metal('#8d9092', 0.3), 0, back + 0.06, z);
    screw.castShadow = false;
  }
  const strap = new THREE.Shape();
  const arc = (t: number) => back + 0.045 + 0.15 * Math.sin(Math.PI * t) ** 0.8;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const z = z2 + 0.06 + (z1 - z2 - 0.12) * t;
    if (i === 0) strap.moveTo(z, arc(t));
    else strap.lineTo(z, arc(t));
  }
  for (let i = 24; i >= 0; i--) strap.lineTo(z2 + 0.06 + (z1 - z2 - 0.12) * (i / 24), arc(i / 24) - 0.028);
  const strapGeo = new THREE.ExtrudeGeometry(strap, { depth: 0.13, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
  strapGeo.translate(0, 0, -0.065);
  strapGeo.rotateY(-Math.PI / 2);
  add(g, strapGeo, mat('#e4e1d6', 0.5));

  const F = facePlane(w, h);
  F.mesh.position.set(0, cy, front + 0.001);
  g.add(F.mesh);
  // Vitre noire qui remonte jusque sur l'arête supérieure.
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#08080a', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  add(F.mesh, box(0.53, 1.0, 0.075, 0.034), glassMat, ...F.at(56, 48.5), 0);
  const D = facePlane(0.46, 0.86, { glow: true, roughness: 0.15 });
  D.mesh.position.set(...F.at(56, 51), 0.039);
  F.mesh.add(D.mesh);
  const power = add(F.mesh, cyl(0.066, 0.07, 0.07), mat('#efede6', 0.35), ...F.at(14, 30), 0.03);
  power.rotation.x = Math.PI / 2;
  add(F.mesh, new THREE.TorusGeometry(0.076, 0.01, 10, 36), mat('#b0aea5', 0.5), ...F.at(14, 30), 0.004, false);
  const tag = facePlane(0.32, 0.2, { roughness: 0.35 });
  tag.mesh.position.set(...F.at(105, 28), 0.002);
  tag.face.draw('tag', (c, tw, th) => {
    roundRect(c, 0, 0, tw, th, 1, '#8f9190');
    roundRect(c, 0.5, 0.5, tw - 1, th - 1, 0.8, '#c9cac6');
    c.fillStyle = '#b3202a';
    c.fillRect(2, 3.4, 2, 2);
    c.fillRect(4.6, 5.8, 2, 2);
    c.fillStyle = '#1d1d1f';
    c.fillRect(4.6, 3.4, 2, 2);
    c.fillRect(2, 5.8, 2, 2);
    text(c, 'Topward', 8, 5.8, 5.4, '#1d1d1f', { bold: true, align: 'left' });
    text(c, 'DC POWER SUPPLY', tw / 2, 11, 2.9, '#2b2b2b', { bold: true });
    text(c, '3303DS', tw / 2, 16, 4.6, '#1d1d1f', { bold: true });
  });
  F.mesh.add(tag.mesh);
  const controls: Control[] = [{ kind: 'power', node: power }];
  const volt = domeKnob(F.mesh, F.at(105, 82), 0.078);
  controls.push({ kind: 'voltage', node: last(F.mesh) });
  const fine = domeKnob(F.mesh, F.at(105, 112), 0.078);
  controls.push({ kind: 'fine', node: last(F.mesh) });
  const amp = domeKnob(F.mesh, F.at(16, 111), 0.078);
  controls.push({ kind: 'current', node: last(F.mesh) });
  // Bornes blanches cannelées sur embase de couleur.
  for (const [id, base] of [['−', 'black'], ['terre', 'green'], ['+', 'red']] as const) {
    const p = localTerminal('topward', id);
    if (p) bindingPost(g, p.x, p.y, p.z - POST, 'cream', true, base, 0.07);
  }
  contact(g, 'topward');

  return {
    group: g,
    controls,
    update: (p, _r, sol) => {
      if (p.type !== 'topward') return;
      const out = supplyOutput(p, sol);
      const s = topwardDisplay(out.u, out.i);
      volt(potTurn(p.voltage / 30));
      fine(potTurn((p.voltage % 2) / 2));
      amp(potTurn(p.currentLimit / 3));
      D.face.draw(`${s.v}|${s.a}`, (c, fw, fh) => {
        c.fillStyle = '#08080a';
        c.fillRect(0, 0, fw, fh);
        sevenSeg(c, s.v, 38, 21, 15, '#ff1f3d', '#16080b', 0.085);
        text(c, 'V', fw / 2, 38, 6, '#e8e8e8', { bold: true });
        sevenSeg(c, s.a, 38, 58, 15, '#ff1f3d', '#16080b', 0.085);
        text(c, 'A', fw / 2, 76, 6, '#e8e8e8', { bold: true });
      });
      F.face.draw(`${p.outputOn}|${out.cc}`, (c) => {
        const ink = '#3a3a38';
        text(c, 'POWER', 14, 18, 4.2, ink, { bold: true });
        text(c, 'O', 3.8, 27, 3.4, ink);
        c.fillStyle = ink;
        c.fillRect(2.2, 30, 3.6, 3.6);
        text(c, 'I', 24, 25, 3.4, ink);
        c.fillRect(22, 29, 4, 1.6);
        const led = (y: number, on: boolean, color: string, label: string) => {
          if (on) {
            c.shadowColor = color;
            c.shadowBlur = 14;
          }
          roundRect(c, 95, y - 1.1, 8, 2.2, 0.6, on ? color : '#3d2d29');
          c.shadowBlur = 0;
          text(c, label, 110, y, 3.8, ink, { bold: true });
        };
        led(48, p.outputOn && !out.cc, '#54ff3c', 'CV');
        led(56, p.outputOn && out.cc, '#ff4a30', 'CC');
        text(c, 'VOLTAGE', 105, 69, 4, ink, { bold: true });
        text(c, 'FINE', 105, 99, 3.8, ink, { bold: true });
        text(c, 'CURRENT', 16, 97, 4, ink, { bold: true });
        text(c, 'C E', 12, 127.5, 4.4, ink, { bold: true });
        text(c, '−', 33, 119, 6, ink, { bold: true });
        text(c, '+', 85, 119, 6, ink, { bold: true });
      });
      power.position.z = p.outputOn ? 0.016 : 0.04;
    },
  };
}

/** Petit galvanomètre noir à graduations blanches de l'alimentation EA. */
function blackMeter(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, max: number, unit: string, labels: number[]): void {
  roundRect(c, x, y, w, h, 1.5, '#17181a');
  roundRect(c, x + 3, y + 3, w - 6, h - 6, 1, '#08090a');
  c.save();
  c.beginPath();
  c.rect(x + 3, y + 3, w - 6, h - 6);
  c.clip();
  const cx = x + w / 2;
  const cy = y + h * 1.32;
  const r = h * 1.02;
  const span = 42 * RAD;
  c.strokeStyle = '#f4f4f0';
  for (let i = 0; i <= 30; i++) {
    const a = -span + (2 * span * i) / 30;
    const l = i % 5 === 0 ? 4 : 2.2;
    c.lineWidth = i % 5 === 0 ? 0.7 : 0.35;
    c.beginPath();
    c.moveTo(cx + r * Math.sin(a), cy - r * Math.cos(a));
    c.lineTo(cx + (r - l) * Math.sin(a), cy - (r - l) * Math.cos(a));
    c.stroke();
  }
  for (const v of labels) {
    const a = -span + (2 * span * v) / max;
    text(c, String(v).replace('.', ','), cx + (r - 7) * Math.sin(a), cy - (r - 7) * Math.cos(a), 4, '#f4f4f0', { bold: true });
  }
  text(c, unit, cx, y + h * 0.77, 5.5, '#f4f4f0', { bold: true });
  const a = -span + 2 * span * Math.max(0, Math.min(1.03, frac));
  c.strokeStyle = '#ffffff';
  c.lineWidth = 0.75;
  c.beginPath();
  c.moveTo(cx, cy);
  c.lineTo(cx + (r - 1) * Math.sin(a), cy - (r - 1) * Math.cos(a));
  c.stroke();
  c.restore();
}

function greySupply(): PartModel {
  const g = new THREE.Group();
  const { w, d, back } = BODY['grey-supply'];
  const h = back - 0.06;
  feet(g, w, d);
  const hood = grained('#5d656f', 0.6, 0.3, 6);
  add(g, box(w, h, d - 0.05, 0.03), hood, 0, 0.06 + h / 2, -0.025);
  add(g, box(w, 0.035, 0.1, 0.012), hood, 0, back - 0.018, d / 2 - 0.02);
  const vents = topFace(g, w - 0.16, d - 0.2, back + 0.001);
  vents.face.draw('vents', (c, fw, fh) => {
    c.fillStyle = '#14171a';
    for (let y = 3; y < fh; y += 5.2) for (let x = 3 + (Math.round(y / 5.2) % 2) * 3.4; x < fw; x += 6.8) roundRect(c, x, y, 4.4, 1.9, 0.9, '#14171a');
  });
  add(g, box(w - 0.06, h - 0.07, 0.03, 0.01), mat('#e8eaec', 0.45), 0, 0.06 + (h - 0.05) / 2, d / 2 - 0.013);
  const F = facePlane(w - 0.06, h - 0.07);
  F.mesh.position.set(0, 0.06 + (h - 0.05) / 2, d / 2 + 0.004);
  g.add(F.mesh);
  for (const u of [32, 132]) {
    add(F.mesh, box(0.59, 0.3, 0.03, 0.01), mat('#121315', 0.35), ...F.at(u, 18.5), -0.006);
    const glass = add(F.mesh, new THREE.PlaneGeometry(0.55, 0.26), clear(0.12), ...F.at(u, 18.5), 0.026, false);
    glass.renderOrder = 2;
  }
  const M = [32, 132].map((u) => {
    const m = facePlane(0.59, 0.3);
    m.mesh.position.set(...F.at(u, 18.5), 0.0105);
    F.mesh.add(m.mesh);
    return m;
  });
  const rocker = add(F.mesh, box(0.15, 0.12, 0.05, 0.015), mat('#0d8f45', 0.3), ...F.at(20, 56), 0.012);
  add(F.mesh, box(0.19, 0.16, 0.02, 0.01), mat('#111214', 0.4), ...F.at(20, 56), 0.002);
  const rockerMat = rocker.material as Mat;
  rockerMat.emissive.set('#12e06a');
  const volt = roundKnob(F.mesh, F.at(56, 56), 0.1, '#17181a', '#f4f4f4', '#c9cbcd');
  const controls: Control[] = [{ kind: 'power', node: rocker }, { kind: 'voltage', node: last(F.mesh) }];
  posts(g, 'grey-supply', defColor('grey-supply'));
  contact(g, 'grey-supply');
  F.face.draw('front', (c, fw) => {
    const ink = '#1b1d20';
    const cx = fw / 2;
    ['LABOR-', 'NETZGERÄT'].forEach((s, i) => text(c, s, cx, 6 + i * 5, 4.4, ink, { bold: true }));
    ['LABORATORY', 'POWER SUPPLY'].forEach((s, i) => text(c, s, cx, 18.5 + i * 5, 4.4, ink, { bold: true }));
    text(c, 'E A - 3 0 1 6', cx, 31.5, 5, ink, { bold: true });
    text(c, 'E', cx + 3, 42, 5, ink, { bold: true });
    text(c, 'A', cx + 3, 47, 5, ink, { bold: true });
    c.strokeStyle = ink;
    c.lineWidth = 0.7;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(cx - 6, 39.5 + i * 2.6);
      c.lineTo(cx - 1, 42 + i * 2.6);
      c.stroke();
    }
    c.fillStyle = ink;
    c.fillRect(cx - 1.2, 39.5, 1, 11);
    text(c, 'Made in Germany', cx, 56, 2.8, ink);
    text(c, 'U', 32, 38, 4, ink, { bold: true });
    text(c, 'I', 132, 38, 4, ink, { bold: true });
    text(c, 'Netz', 20, 44.5, 3.8, ink, { bold: true });
    text(c, 'Power', 20, 68, 3.8, ink, { bold: true });
    text(c, 'I', 33, 52, 4, ink);
    text(c, 'O', 33, 61, 4, ink);
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(56, 56, 13.5, -2.2, -0.7);
    c.stroke();
    text(c, '30 V', 74, 65, 4, ink, { bold: true });
    text(c, '0..30 V  1 A', 132.5, 73, 2.7, ink, { bold: true });
  });
  return {
    group: g,
    controls,
    update: (p, _r, sol) => {
      if (p.type !== 'grey-supply') return;
      const out = supplyOutput(p, sol);
      volt(potTurn(p.voltage / 30));
      rockerMat.emissiveIntensity = p.outputOn ? 0.75 : 0;
      M[0].face.draw(out.u.toFixed(2), (c, fw, fh) => blackMeter(c, 0, 0, fw, fh, out.u / 30, 30, 'V', [0, 5, 10, 15, 20, 25, 30]));
      M[1].face.draw(out.i.toFixed(3), (c, fw, fh) => blackMeter(c, 0, 0, fw, fh, out.i, 1, 'A', [0, 0.5, 1]));
    },
  };
}

/* ------------------------------- Multimètres ------------------------------- */

/** Contour arrondi, plus étroit en bas, d'un multimètre de poche. */
function meterShell(w: number, d: number, h: number, r: number, taper: number): THREE.BufferGeometry {
  const bevel = 0.055;
  const x = w / 2 - bevel;
  const y = d / 2 - bevel;
  const s = new THREE.Shape();
  s.moveTo(-x + r, y);
  s.lineTo(x - r, y);
  s.quadraticCurveTo(x, y, x, y - r);
  s.bezierCurveTo(x, y * 0.3, x - taper, -y * 0.2, x - taper, -y + r);
  s.quadraticCurveTo(x - taper, -y, x - taper - r, -y);
  s.lineTo(-x + taper + r, -y);
  s.quadraticCurveTo(-x + taper, -y, -x + taper, -y + r);
  s.bezierCurveTo(-x + taper, -y * 0.2, -x, y * 0.3, -x, y - r);
  s.quadraticCurveTo(-x, y, -x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 20 });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}

function lcd(c: CanvasRenderingContext2D, w: number, h: number, r: Reading | undefined, on: boolean, color: string): void {
  const grad = c.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, color);
  grad.addColorStop(1, '#8f988a');
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);
  if (!on) return;
  const { main, unit } = lcdText(r);
  const size = Math.min(h * 0.56, (w - 14) / (Math.max(4, main.replace(/[.,]/g, '').length) * 0.82 + 0.16));
  c.fillStyle = 'rgba(0,0,0,0.12)';
  sevenSeg(c, main, w - 10.5, h * 0.52 + 0.8, size, 'rgba(20,25,18,0.22)');
  sevenSeg(c, main, w - 11, h * 0.52, size, '#161a14');
  text(c, unit, w - 1.5, h * 0.7, 5, '#161a14', { bold: true, align: 'right' });
  text(c, 'DC', 5, h * 0.16, 4, '#161a14', { bold: true });
}
const nearest = (list: readonly [number, number][], max: number) =>
  list.reduce((a, b) => (Math.abs(Math.log(b[0] / max)) < Math.abs(Math.log(a[0] / max)) ? b : a))[1];

/** Calibre choisi au commutateur, même sans mesure (appareil débranché, erreur). */
const chosenMax = (type: 'wavetek' | 'avometer', state: { mode: MeasureMode; range: number | 'auto' }): number | undefined =>
  INSTRUMENTS[type].ranges[state.mode]?.[state.range === 'auto' ? 0 : state.range]?.max;

function fluke(): PartModel {
  const g = new THREE.Group();
  const { w, d, lip } = BODY.fluke;
  add(g, meterShell(w, d, lip - 0.035, 0.14, 0.035), grained('#eb9d18', 0.62, 0.35, 2), 0, 0, 0);
  add(g, meterShell(w - 0.17, d - 0.24, 0.12, 0.1, 0.03), grained('#4a4d50', 0.6, 0.35, 2), 0, lip - 0.12, 0.01);
  const F = topFace(g, w, d, lip + 0.001);
  add(F.mesh, box(0.66, 0.44, 0.02, 0.03), mat('#1b1c1e', 0.25), ...F.at(47.5, 42), 0);
  const L = facePlane(0.56, 0.28, { roughness: 0.2 });
  L.mesh.position.set(...F.at(47.5, 47), 0.012);
  F.mesh.add(L.mesh);
  add(F.mesh, new THREE.PlaneGeometry(0.63, 0.41), clear(0.1), ...F.at(47.5, 42), 0.014, false);
  const strip = facePlane(0.58, 0.075);
  strip.face.draw('brand', (c) => {
    roundRect(c, 0, 0.5, 25, 6.5, 0.6, '#f0b323');
    text(c, 'FLUKE', 12.5, 4, 6, '#111111', { bold: true });
    text(c, '112', 32, 4, 5.2, '#f2f2f2', { bold: true });
    text(c, 'TRUE RMS', 47.5, 2.3, 2.9, '#f2f2f2');
    text(c, 'MULTIMETER', 47.5, 5.4, 2.9, '#f2f2f2');
  });
  strip.mesh.position.set(...F.at(47.5, 27), 0.013);
  F.mesh.add(strip.mesh);
  (['#5f7fc4', '#393b3e', '#393b3e', '#e8a81c'] as const).forEach((color, i) => button(F.mesh, F.at(21.5 + i * 17.3, 77), 0.13, 0.075, color));
  const light = add(F.mesh, cyl(0.045, 0.04), mat('#333538', 0.6), ...F.at(21.5, 88), 0.015);
  light.rotation.x = Math.PI / 2;
  const turn = selector(F.mesh, F.at(47.5, 123), 0.245, '#3a3d40', '#ffffff', 0.5);
  const node = last(F.mesh);
  for (const [id, color] of [['A', '#c4161c'], ['COM', '#101012'], ['VΩ', '#c4161c']] as const) {
    const p = localTerminal('fluke', id);
    if (p) jack(g, p.x, p.y, p.z, color);
  }
  contact(g, 'fluke');
  const angle = { off: -88, V: -42, A: 88, ohm: 0 } as const;
  return {
    group: g,
    controls: [{ kind: 'selector', node, radius: 0.37, stops: (['off', 'V', 'ohm', 'A'] as const).map((mode) => ({ mode, angle: angle[mode] })) }],
    update: (p, r) => {
      if (p.type !== 'fluke') return;
      const { mode, tripped } = p.state;
      turn(angle[mode] * RAD);
      const { main, unit } = lcdText(r);
      L.face.draw(`${main}|${unit}|${mode}`, (c, fw, fh) => lcd(c, fw, fh, r, mode !== 'off', '#b3bbab'));
      F.face.draw(`${tripped}`, (c, fw) => {
        const ink = '#f1f1ee';
        ['HOLD', 'MIN MAX', 'RANGE', 'Hz'].forEach((s, i) => text(c, s, 21.5 + i * 17.3, 68.8, 3.2, ink, { bold: true }));
        const cy = 123;
        ringText(c, 47.5, cy, 33, [['OFF', -88], ['Ṽ', -64], ['V⎓', -42], [')))', -20], ['Ω', 0], ['▸|', 20], ['⊣⊢', 42], ['Ã', 64], ['A⎓', 88]], 6, ink);
        ringText(c, 47.5, cy, 40, [['Hz', -68, '#f0b323'], ['Hz', 68, '#f0b323']], 3.6, ink);
        text(c, 'A', 25, 155, 5, ink, { bold: true });
        text(c, 'COM', 47.5, 155, 5, ink, { bold: true });
        text(c, 'VΩ ▸|', 72, 155, 5, ink, { bold: true });
        text(c, tripped ? 'FUSIBLE FONDU' : 'CAT III 600V', fw / 2, 181, tripped ? 6 : 3.6, tripped ? '#ff5a4a' : ink, { bold: true });
      });
    },
  };
}

/** Wavetek Meterman 15XL du labo : façade rouge dans une gaine de caoutchouc noir à nervures. */
function wavetek(): PartModel {
  const g = new THREE.Group();
  const { w, d, lip } = BODY.wavetek;
  const rubber = grained('#1b1b1d', 0.78, 0.35, 2);
  add(g, meterShell(w, d, lip - 0.05, 0.16, 0.0), rubber);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) add(g, box(0.1, lip - 0.03, 0.2, 0.05), rubber, -0.32 + i * 0.16, (lip - 0.03) / 2 + 0.005, s * (d / 2 - 0.085));
  const PW = 0.84;
  const PD = 1.5;
  const pz = -0.07;
  add(g, box(PW, 0.16, PD, 0.05), grained('#e2301f', 0.5, 0.15, 2), 0, lip - 0.08, pz);
  const F = topFace(g, PW, PD, lip + 0.001);
  F.mesh.position.z = pz;
  add(F.mesh, box(0.62, 0.32, 0.02, 0.02), mat('#1b1c1d', 0.3), ...F.at(39, 20), -0.001);
  const L = facePlane(0.56, 0.26, { roughness: 0.2 });
  L.mesh.position.set(...F.at(39, 20), 0.0105);
  F.mesh.add(L.mesh);
  add(F.mesh, new THREE.PlaneGeometry(0.6, 0.3), clear(0.1), ...F.at(39, 20), 0.013, false);
  const turn = selector(F.mesh, F.at(42, 75), 0.215, '#de2f1f', '#101010', 0.42);
  const node = last(F.mesh);
  turn(-48 * RAD);
  for (const [x, ring] of [[-0.3, '#8d1512'], [-0.1, '#161616'], [0.1, '#e3a21a'], [0.3, '#e3a21a']] as const) jack(g, x, lip, WAVETEK_JACK_Z, ring);
  contact(g, 'wavetek');
  const V: [number, number][] = [[1000, -20], [200, -34], [20, -48], [2, -62], [0.2, -76]];
  const O: [number, number][] = [[2e9, -98], [2e7, -110], [2e6, -122], [2e5, -134], [2e4, -146], [2e3, -158], [200, -170]];
  const A: [number, number][] = [[2e-4, 40], [2e-3, 56], [2e-2, 72], [0.2, 88], [10, 104]];
  return {
    group: g,
    controls: [{ kind: 'selector', node, radius: 0.33, stops: [{ mode: 'off', angle: 0 }, ...stopsOf('V', V), ...stopsOf('A', A), ...stopsOf('ohm', O)] }],
    update: (p, r) => {
      if (p.type !== 'wavetek') return;
      const { mode, tripped } = p.state;
      const max = chosenMax('wavetek', p.state) ?? 20;
      turn((mode === 'off' ? 0 : nearest(mode === 'V' ? V : mode === 'A' ? A : O, max)) * RAD);
      const { main, unit } = lcdText(r);
      L.face.draw(`${main}|${unit}|${mode}`, (c, fw, fh) => lcd(c, fw, fh, r, mode !== 'off', '#a3aa9b'));
      F.face.draw(`${tripped}`, (c) => {
        const ink = '#141414';
        const cx = 42;
        const cy = 75;
        text(c, 'WAVETEK', 7, 41, 4.6, ink, { bold: true, align: 'left' });
        text(c, 'Meterman', 7, 45.6, 4.4, ink, { bold: true, align: 'left' });
        text(c, '15XL', 77, 41, 5, ink, { bold: true, align: 'right' });
        sector(c, cx, cy, 23.5, 32, 0, 360, '#e94a38');
        sector(c, cx, cy, 23.5, 32, -9, 9, '#141414');
        sector(c, cx, cy, 23.5, 32, -178, -91, '#141414');
        sector(c, cx, cy, 23.5, 32, 33, 111, '#141414');
        const white = '#f6f6f4';
        ringText(c, cx, cy, 27.8, [['OFF', 0], ['2000M', -98], ['20M', -110], ['2M', -122], ['200k', -134], ['20k', -146], ['2k', -158], ['200', -170], ['200µ', 40], ['2m', 56], ['20m', 72], ['200m', 88], ['10A', 104]], 3.2, white);
        ringText(c, cx, cy, 27.8, [['1000', -20], ['200', -34], ['20', -48], ['2', -62], ['200m', -76], ['750', 18], ['▸|', 122], ['Hz', 140], ['1,5V', 158]], 3.2, ink);
        ringText(c, cx, cy, 36, [['V⎓', -48], ['V∼', 24], ['A⎓', 72], ['Ω', -140]], 5.4, ink);
        const gold = '#f7b32b';
        (['VΩ', 'COM', '200mA', '10A'] as const).forEach((s, i) => text(c, s, 12 + i * 20, 136, 4, gold, { bold: true }));
        c.strokeStyle = gold;
        c.lineWidth = 0.5;
        c.beginPath();
        c.moveTo(12, 138.5);
        c.lineTo(12, 142);
        c.lineTo(30, 142);
        c.lineTo(30, 138.5);
        c.moveTo(34, 138.5);
        c.lineTo(34, 142);
        c.lineTo(72, 142);
        c.lineTo(72, 138.5);
        c.moveTo(52, 138.5);
        c.lineTo(52, 142);
        c.stroke();
        text(c, tripped ? 'FUSIBLE FONDU' : 'CAT II 1000V       10A MAX FUSED', cx, 145.5, tripped ? 4.6 : 2.6, tripped ? '#ffffff' : gold, { bold: true });
      });
    },
  };
}

/* ---------------------------- Appareils à aiguille --------------------------- */

/** Boîtier incliné : profil extrudé sur la largeur. */
function wedge(g: THREE.Group, type: 'analog-voltmeter', m: Mat): THREE.Group {
  const b = BODY[type];
  const bevel = 0.03;
  const zb = -b.d / 2 + bevel;
  const s = new THREE.Shape();
  s.moveTo(zb, bevel);
  s.lineTo(zb, b.back * 0.72);
  s.quadraticCurveTo(zb, b.back - bevel, b.slopeFrom - 0.1, b.back - bevel);
  s.lineTo(b.slopeFrom, b.back - bevel);
  s.lineTo(b.lipFrom - 0.06, b.lip + 0.05);
  s.quadraticCurveTo(b.lipFrom, b.lip - bevel, b.lipFrom + 0.1, b.lip - bevel);
  s.lineTo(b.d / 2 - bevel, b.lip - bevel);
  s.lineTo(b.d / 2 - bevel, bevel);
  const geo = new THREE.ExtrudeGeometry(s, { depth: b.w - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4 });
  geo.translate(0, 0, -b.w / 2 + bevel);
  geo.rotateY(-Math.PI / 2);
  add(g, geo, m);
  const phi = Math.atan2(b.lipFrom - b.slopeFrom, b.back - b.lip);
  const panel = new THREE.Group();
  panel.rotation.x = -phi;
  const out = 0.03;
  panel.position.set(0, (b.back + b.lip) / 2 + 0.03 + Math.sin(phi) * out, (b.slopeFrom + b.lipFrom) / 2 + Math.cos(phi) * out);
  g.add(panel);
  return panel;
}

function voltmeter(): PartModel {
  const g = new THREE.Group();
  const type = 'analog-voltmeter';
  const b = BODY[type];
  const panel = wedge(g, type, grained('#17181a', 0.42, 0.12, 3));
  const W = 1.46;
  const H = 1.08;
  add(panel, box(W - 0.05, H - 0.05, 0.03, 0.02), mat('#eceff1', 0.5), 0, 0, 0);
  const card = facePlane(W - 0.08, H - 0.08);
  card.mesh.position.z = 0.017;
  panel.add(card.mesh);
  // Capot en acrylique transparent, tenu par deux vis laiton.
  const cover = add(panel, box(W, H, 0.13, 0.035), clear(0.14), 0, 0, 0.055, false);
  cover.renderOrder = 3;
  for (const x of [-0.53, 0.53]) {
    const s = add(panel, cyl(0.045, 0.1), metal('#c49a4a', 0.35), x, -0.2, 0.07);
    s.rotation.x = Math.PI / 2;
  }
  const prism = add(panel, box(0.62, 0.3, 0.04, 0.01), new THREE.MeshPhysicalMaterial({ color: '#cfd4d8', roughness: 0.25, metalness: 0.35, bumpMap: grainBump(), bumpScale: 1.5, clearcoat: 1 }), 0, -0.36, 0.03, false);
  prism.renderOrder = 1;
  const screw = add(panel, cyl(0.05, 0.05), mat('#0c0c0d', 0.3), 0, -0.3, 0.115);
  screw.rotation.x = Math.PI / 2;
  const slot = add(panel, new THREE.BoxGeometry(0.012, 0.08, 0.004), mat('#3a3a3c'), 0, -0.3, 0.141, false);
  slot.rotation.z = 0.2;
  const plate = topFace(g, 1.36, 0.42, b.lip + 0.003);
  plate.mesh.position.z = 0.53;
  plate.face.draw('plate', (c, w, h) => {
    roundRect(c, 0, 0, w, h, 1.5, '#e9edf2');
    roundRect(c, 1.4, 1.4, w - 2.8, h - 2.8, 1, '#1d3a86');
    ['−', '3', '15', '30'].forEach((s, i) => text(c, s, w / 2 - 48 + i * 32, 32.5, 9, '#ffffff', { bold: true }));
  });
  posts(g, type, defColor(type));
  contact(g, type);
  return {
    group: g,
    update: (p, r) => {
      if (p.type !== 'analog-voltmeter') return;
      const k = p.state.tripped || p.state.mode === 'off' ? 0 : (r?.deflection ?? 0);
      card.face.draw(k.toFixed(4), (c, w) => {
        const cx = w / 2;
        const cy = 96;
        c.fillStyle = '#f4f6f7';
        c.fillRect(0, 0, w, 100);
        drawScales(c, cx, cy, [
          { scale: SCALE_15, r: 76, color: '#121315', outside: true, size: 6 },
          { scale: SCALE_30, r: 74, color: '#121315', size: 6 },
        ]);
        text(c, 'V', cx, 50, 13, '#121315', { bold: true });
        c.fillStyle = '#121315';
        c.fillRect(cx - 5, 58, 10, 1.3);
        drawNeedle(c, cx, cy, 24, 58, k, '#55585c', 0.55);
        drawNeedle(c, cx, cy, 58, 82, k, '#d01f26', 0.9);
      });
    },
  };
}

/** Ampèremètre Pekly : pupitre en bakélite noire, bornes sur l'arête supérieure, cadran sous verre à bande striée. */
function pekly(): PartModel {
  const g = new THREE.Group();
  const b = BODY.pekly;
  const bevel = 0.045;
  const zb = -b.d / 2 + bevel;
  const s = new THREE.Shape();
  s.moveTo(zb, bevel);
  s.lineTo(zb + 0.03, b.back - bevel);
  s.lineTo(b.slopeFrom, b.back - bevel);
  s.lineTo(b.lipFrom - 0.02, b.lip);
  s.lineTo(b.d / 2 - bevel, b.lip - 0.09);
  s.lineTo(b.d / 2 - bevel, bevel);
  const geo = new THREE.ExtrudeGeometry(s, { depth: b.w - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6 });
  geo.translate(0, 0, -b.w / 2 + bevel);
  geo.rotateY(-Math.PI / 2);
  // Flancs évasés : la base est plus large que le dessus.
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * (1 - (0.11 * pos.getY(i)) / b.back));
  geo.computeVertexNormals();
  add(g, geo, new THREE.MeshPhysicalMaterial({ color: '#0d0d0e', roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.18 }));
  const topPlate = topFace(g, 1.7, 0.4, b.back + 0.003);
  topPlate.mesh.position.z = -0.5;

  const dz = b.lipFrom - b.slopeFrom;
  const dy = b.back - b.lip;
  const phi = Math.atan2(dz, dy);
  const panel = new THREE.Group();
  panel.rotation.x = -phi;
  panel.position.set(0, (b.back + b.lip) / 2 + Math.sin(phi) * 0.012, (b.slopeFrom + b.lipFrom) / 2 + Math.cos(phi) * 0.012);
  g.add(panel);
  const W = 1.5;
  const H = 1.14;
  add(panel, box(W + 0.05, H + 0.05, 0.05, 0.022), metal('#8e9294', 0.3), 0, 0, 0);
  const card = facePlane(W - 0.03, H - 0.03, { roughness: 0.7 });
  card.mesh.position.z = 0.027;
  panel.add(card.mesh);
  const prism = facePlane(W - 0.05, 0.36, { roughness: 0.18 });
  prism.mesh.position.set(0, -H / 2 + 0.2, 0.05);
  prism.face.draw('prism', (c, pw, ph) => {
    const gr = c.createLinearGradient(0, 0, pw, ph);
    gr.addColorStop(0, '#c9cdce');
    gr.addColorStop(0.5, '#aeb3b5');
    gr.addColorStop(1, '#e6e9ea');
    c.fillStyle = gr;
    c.fillRect(0, 0, pw, ph);
    for (let y = 0; y < ph; y += 1.1) {
      c.fillStyle = y % 2.2 < 1.1 ? 'rgba(255,255,255,0.4)' : 'rgba(60,65,68,0.25)';
      c.fillRect(0, y, pw, 0.55);
    }
  });
  panel.add(prism.mesh);
  add(panel, box(W, H, 0.09, 0.035), clear(0.13), 0, 0, 0.045, false).renderOrder = 3;
  const screw = add(panel, cyl(0.045, 0.03), mat('#0c0c0d', 0.3), 0, -H / 2 + 0.385, 0.1);
  screw.rotation.x = Math.PI / 2;
  const slot = add(panel, new THREE.BoxGeometry(0.014, 0.07, 0.004), mat('#77797b', 0.4), 0, -H / 2 + 0.385, 0.116, false);
  slot.rotation.z = 0.5;
  posts(g, 'pekly', defColor('pekly'), undefined, 0.078);
  contact(g, 'pekly');
  return {
    group: g,
    update: (p, r) => {
      if (p.type !== 'pekly') return;
      const { blown = [], tripped } = p.state;
      const k = tripped || r?.status === 'tripped' ? 0 : (r?.deflection ?? 0);
      card.face.draw(k.toFixed(4), (c, w, h) => {
        const cx = w / 2;
        const cy = 92;
        c.fillStyle = '#f1f0ea';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#8e989d';
        c.lineWidth = 2.6;
        c.beginPath();
        c.arc(cx, cy, 65.4, -Math.PI / 2 - SPAN, -Math.PI / 2 + SPAN);
        c.stroke();
        drawScales(c, cx, cy, [
          { scale: SCALE_10, r: 67.5, color: '#17171a', outside: true, size: 5.6 },
          { scale: SCALE_30_RED, r: 63, color: '#cf3a3a', size: 5.2 },
        ]);
        text(c, 'A', cx, 50, 12, '#17171a', { bold: true });
        text(c, 'PEKLY', cx, 62, 6.6, '#17171a', { bold: true });
        text(c, 'PARIS', cx, 68, 3.4, '#17171a');
        drawNeedle(c, cx, cy, 0, 74, k, '#131313', 0.7);
      });
      topPlate.face.draw(blown.join(), (c, w) => {
        INSTRUMENTS.pekly.terminals.forEach((t, i) => {
          const bad = blown.includes(t.id);
          text(c, bad ? 'FONDU' : t.label, w / 2 - 72 + i * 28.8, 34, bad ? 5.4 : 5.8, bad ? '#ff5a4a' : '#eceae2', { bold: true });
        });
      });
    },
  };
}

function avometer(): PartModel {
  const g = new THREE.Group();
  const { w, d, lip } = BODY.avometer;
  const skin = grained('#1a1a1c', 0.62, 1.1, 5);
  add(g, box(w, lip - 0.03, d, 0.09), skin, 0, (lip - 0.03) / 2, 0);
  add(g, box(w - 0.09, 0.06, d - 0.09, 0.05), skin, 0, lip - 0.032, 0);
  // Sangle de transport, rabattue derrière l'appareil.
  const strap = new THREE.Shape();
  strap.absarc(0, 0, w / 2 + 0.03, 0, Math.PI, false);
  strap.absarc(0, 0, w / 2 - 0.02, Math.PI, 0, true);
  const strapGeo = new THREE.ExtrudeGeometry(strap, { depth: 0.16, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 40 });
  strapGeo.scale(1, 0.34, 1);
  strapGeo.rotateX(-Math.PI / 2);
  add(g, strapGeo, mat('#101011', 0.6), 0, 0.2, -d / 2 + 0.05);

  const F = topFace(g, w, d, lip + 0.003);
  const X = 77;
  const Y = 87;
  const win = facePlane(w, 0.78, { px: 460, roughness: 0.35 });
  win.mesh.position.set(...F.at(77.5, 39), 0.002);
  F.mesh.add(win.mesh);
  [16, 32, 48].forEach((u) => {
    const k = add(F.mesh, flutedGeo(0.045, 0.07, 14, 0.005), mat('#0c0c0d', 0.4), ...F.at(u, 96), 0);
    k.rotation.x = Math.PI / 2;
  });
  const cut = add(F.mesh, box(0.13, 0.075, 0.07, 0.03), mat('#c4161c', 0.4), ...F.at(117, 93), 0.02);
  add(F.mesh, box(0.13, 0.075, 0.07, 0.03), mat('#c4161c', 0.4), ...F.at(140, 93), 0.02);
  const L: [number, number] = [43, 138];
  const R: [number, number] = [112, 138];
  const left = selector(F.mesh, F.at(...L), 0.2, '#0f0f10', '#ffffff', 0.5);
  const node = last(F.mesh);
  selector(F.mesh, F.at(...R), 0.2, '#0f0f10', '#ffffff', 0.5)(0);
  posts(g, 'avometer', defColor('avometer'));
  contact(g, 'avometer');
  const V = [[1000, 32], [600, 48], [300, 64], [100, 84], [30, 104], [10, 124], [3, 143]] as const;
  const A = [[10, -38], [1, -58], [0.1, -78], [0.01, -100], [0.001, -120]] as const;
  F.face.draw('front', (c) => {
    const ink = '#ececec';
    roundRect(c, 8, 80, 139, 22, 4, '#0b0b0c');
    ['Ω×1', 'Ω×100', 'Ω×10k'].forEach((s, i) => text(c, s, 16 + i * 16, 84.5, 3.6, ink, { bold: true }));
    text(c, 'Cut Out', 117, 84, 3.8, ink, { bold: true });
    text(c, 'Rev MC', 140, 84, 3.8, ink, { bold: true });
    c.strokeStyle = '#c98a3c';
    c.lineWidth = 0.7;
    c.beginPath();
    c.ellipse(82, 86, 5, 3.6, 0, 0, 7);
    c.stroke();
    text(c, 'AVO', 82, 86.2, 3.4, '#c98a3c', { bold: true });
    text(c, 'AVOMETER EIGHT', 82, 93, 5, '#c98a3c', { bold: true });
    text(c, 'Mk.7', 82, 98.5, 4.6, '#c98a3c', { bold: true });
    const ring = ([cx, cy]: [number, number]) => sector(c, cx, cy, 20.5, 30, 0, 360, '#0d0d0e');
    ring(L);
    sector(c, ...L, 28.6, 30, 24, 152, '#8b979f');
    sector(c, ...L, 28.6, 30, -152, -30, '#c4161c');
    sector(c, ...L, 20.5, 30, 2, 24, '#e9e9e6');
    sector(c, ...L, 20.5, 30, -28, 2, '#e9e9e6');
    sector(c, ...L, 20.5, 30, 165, 195, '#e9e9e6');
    ringText(c, ...L, 25, [['1k', 32], ['600', 48], ['300', 64], ['100', 84], ['30', 104], ['10', 124], ['3', 143], ['10', -38], ['1', -58], ['0,1', -78], ['10', -100], ['1', -120], ['0,3', -140]], 4, ink);
    ringText(c, ...L, 25.5, [['AC', 13], ['off', -13], ['Ω', 180]], 4.6, '#121212');
    ringText(c, ...L, 34, [['V⎓', 40], ['A⎓', -48], ['mA⎓', -128]], 4.6, ink);
    ring(R);
    sector(c, ...R, 28.6, 30, -150, -24, '#8b979f');
    sector(c, ...R, 28.6, 30, 24, 100, '#c4161c');
    sector(c, ...R, 20.5, 30, -12, 12, '#e9e9e6');
    ringText(c, ...R, 25.3, [['DC', 0]], 4.8, '#121212');
    ringText(c, ...R, 25, [['1k', -32], ['600', -48], ['300', -64], ['100', -84], ['30', -104], ['10', -124], ['3', -143], ['10', 32], ['1', 52], ['0,1', 72], ['0,01', 92], ['×1', 112], ['×100', 132], ['×10k', 152]], 3.8, ink);
    ringText(c, ...R, 34, [['V∼', -40], ['A∼', 42]], 4.6, ink);
    text(c, 'DC+&AC', 33, 172, 4, ink, { bold: true });
    text(c, 'COMMON', 120, 172, 4, ink, { bold: true });
  });
  return {
    group: g,
    controls: [{ kind: 'selector', node, radius: 0.3, stops: [{ mode: 'off', angle: -13 }, ...stopsOf('V', V), ...stopsOf('A', A)] }],
    update: (p, r) => {
      if (p.type !== 'avometer') return;
      const { mode, tripped } = p.state;
      const max = chosenMax('avometer', p.state);
      left((mode === 'off' || max === undefined ? -13 : nearest((mode === 'A' ? A : V) as unknown as [number, number][], max)) * RAD);
      cut.position.z = tripped ? 0.075 : 0.02;
      const k = tripped || mode === 'off' ? 0 : (r?.deflection ?? 0);
      win.face.draw(`${k.toFixed(4)}|${tripped}`, (c) => {
        const end = 57 * RAD;
        const outline = (r1: number, r2: number) => {
          const m = (r1 + r2) / 2;
          const q = (r2 - r1) / 2;
          c.beginPath();
          c.arc(X, Y, r2, -Math.PI / 2 - end, -Math.PI / 2 + end);
          c.arc(X + m * Math.sin(end), Y - m * Math.cos(end), q, -Math.PI / 2 + end, Math.PI / 2 + end);
          c.arc(X, Y, r1, -Math.PI / 2 + end, -Math.PI / 2 - end, true);
          c.arc(X - m * Math.sin(end), Y - m * Math.cos(end), q, Math.PI / 2 - end, -Math.PI / 2 - end);
          c.closePath();
        };
        outline(37, 80);
        c.fillStyle = '#e4e6e4';
        c.fill();
        c.strokeStyle = '#39393b';
        c.lineWidth = 1.2;
        c.stroke();
        drawScales(c, X, Y, [
          { scale: SCALE_10, r: 68, color: '#151515', outside: true, size: 4.4 },
          { scale: SCALE_30, r: 67, color: '#151515', size: 4 },
        ]);
        c.strokeStyle = '#1b1c1e';
        c.lineWidth = 3.2;
        c.lineCap = 'round';
        c.beginPath();
        c.arc(X, Y, 55, -Math.PI / 2 - SPAN, -Math.PI / 2 + SPAN);
        c.stroke();
        c.lineCap = 'butt';
        text(c, 'FUSE PROTECTED ON ALL RANGES', X, 40.5, 2.7, '#151515', { bold: true });
        text(c, 'Check continuity before and after measurement', X, 44, 2, '#151515');
        if (tripped) text(c, 'CUT-OUT DÉCLENCHÉ', X, 50, 4, '#c4161c', { bold: true });
        drawNeedle(c, X, Y, 38, 71, k, '#0b0b0b', 0.6);
      });
    },
  };
}

/* -------------------------------- Composants -------------------------------- */

/** Zone de clic invisible. */
function touchBox(g: THREE.Group, w: number, h: number, d: number, y: number): void {
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
  box.position.y = y;
  g.add(box);
}

function resistor(part: BenchPart): PartModel {
  const g = new THREE.Group();
  const y = 0.13;
  const wire = metal('#cfd2d4', 0.35);
  const path = new THREE.CatmullRomCurve3([-0.5, -0.49, -0.44, -0.3, 0].map((x, i) => new THREE.Vector3(x, [0.012, 0.07, 0.12, y, y][i], 0)));
  for (const side of [1, -1]) {
    const lead = add(g, new THREE.TubeGeometry(path, 40, 0.013, 10), wire);
    lead.rotation.y = side === 1 ? 0 : Math.PI;
  }
  // Corps en « os » : deux renflements aux extrémités.
  const profile: [number, number][] = [[0.0, -0.25], [0.05, -0.248], [0.085, -0.225], [0.092, -0.19], [0.085, -0.15], [0.07, -0.125], [0.07, 0.125], [0.085, 0.15], [0.092, 0.19], [0.085, 0.225], [0.05, 0.248], [0, 0.25]];
  const body = add(g, lathe(profile, 40), new THREE.MeshPhysicalMaterial({ color: '#d9bd8a', roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 }), 0, y, 0);
  body.rotation.z = -Math.PI / 2;
  if (part.type === 'resistor') {
    resistorBands(part.nominal).forEach((b, i) => {
      const end = i === 0 || i === 3;
      const m = b === 'or' || b === 'argent' ? metal(BAND_HEX[b], 0.35) : mat(BAND_HEX[b], 0.42);
      const band = add(g, cyl(end ? 0.0935 : 0.0715, end ? 0.034 : 0.036), m, [-0.19, -0.085, 0.0, 0.19][i], y, 0);
      band.rotation.z = Math.PI / 2;
    });
  }
  // Le corps réel est trop fin pour être visé facilement.
  touchBox(g, 0.72, 0.2, 0.32, y);
  return { group: g, update: () => {} };
}

function battery(): PartModel {
  const g = new THREE.Group();
  add(g, box(1.3, 0.12, 0.44), grained('#1c1d1f', 0.55, 0.3), 0, 0.06, 0);
  const cell = add(g, cyl(0.165, 0.62), mat('#16171a', 0.28, 0.2), 0.04, 0.29, 0);
  cell.rotation.z = Math.PI / 2;
  const cap = add(g, cyl(0.166, 0.2), metal('#c8803a', 0.28), 0.2, 0.29, 0);
  cap.rotation.z = Math.PI / 2;
  for (const [x, r, h] of [[0.36, 0.055, 0.03], [-0.275, 0.12, 0.02]] as const) add(g, cyl(r, h), metal(), x, 0.29, 0).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) add(g, box(0.02, 0.3, 0.24, 0.008), metal('#c9ccce', 0.3), s * 0.36 + 0.03, 0.26, 0);
  posts(g, 'battery', defColor('battery'));
  contact(g, 'battery');
  return { group: g, update: () => {} };
}

/** Potentiomètre à curseur du labo : flasques en fonte ajourés, long tube bobiné, rail et gros bouton noir. */
function slidingRheostat(part: BenchPart): PartModel {
  const g = new THREE.Group();
  const iron = grained('#7b776e', 0.5, 0.45, 3);
  iron.metalness = 0.35;
  const X = RHEO_END;
  const flange = new THREE.Shape();
  flange.moveTo(-0.32, 0);
  flange.lineTo(-0.32, 0.62);
  flange.bezierCurveTo(-0.32, 0.84, -0.2, 0.93, 0, 0.93);
  flange.bezierCurveTo(0.2, 0.93, 0.32, 0.84, 0.32, 0.62);
  flange.lineTo(0.32, 0);
  flange.closePath();
  const diamond = (x: number, y: number, r: number) => {
    const p = new THREE.Path();
    p.moveTo(x + r, y);
    p.lineTo(x, y + r * 1.2);
    p.lineTo(x - r, y);
    p.lineTo(x, y - r * 1.2);
    p.closePath();
    flange.holes.push(p);
  };
  for (const x of [-0.24, 0.24]) for (const y of [0.55, 0.66]) diamond(x, y, 0.032);
  for (const x of [-0.13, 0.13]) diamond(x, 0.74, 0.026);
  // Fente en croissant sous l'axe du tube.
  const slot = new THREE.Path();
  slot.moveTo(-0.23, 0.44);
  slot.quadraticCurveTo(0, 0.27, 0.23, 0.44);
  slot.lineTo(0.23, 0.4);
  slot.quadraticCurveTo(0, 0.22, -0.23, 0.4);
  slot.closePath();
  flange.holes.push(slot);
  const flangeGeo = new THREE.ExtrudeGeometry(flange, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 24 });
  flangeGeo.translate(0, 0, -0.015);
  flangeGeo.rotateY(Math.PI / 2);
  // Pied découpé en deux lobes.
  const foot = new THREE.Shape();
  foot.moveTo(-0.32, 0);
  foot.lineTo(-0.36, 0.2);
  foot.quadraticCurveTo(-0.36, 0.28, -0.27, 0.27);
  foot.quadraticCurveTo(-0.18, 0.17, 0, 0.17);
  foot.quadraticCurveTo(0.18, 0.17, 0.27, 0.27);
  foot.quadraticCurveTo(0.36, 0.28, 0.36, 0.2);
  foot.lineTo(0.32, 0);
  foot.closePath();
  const footGeo = new THREE.ExtrudeGeometry(foot, { depth: 0.025, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 16 });
  footGeo.rotateX(-Math.PI / 2);
  for (const s of [-1, 1]) {
    add(g, flangeGeo.clone(), iron, s * X, 0.012, 0);
    add(g, footGeo.clone(), iron, s * X, 0.008, 0).rotation.y = (-s * Math.PI) / 2;
    const nut = add(g, cyl(0.036, 0.04, 0.036, 6), metal('#c8b27a', 0.3), s * (X + 0.035), 0.5, 0);
    nut.rotation.z = Math.PI / 2;
    const rivet = add(g, cyl(0.022, 0.03), metal(), s * (X + 0.03), 0.3, 0.1);
    rivet.rotation.z = Math.PI / 2;
  }
  flangeGeo.dispose();
  footGeo.dispose();
  // Tube en céramique et fil résistant enroulé, spires serrées.
  add(g, box(2 * X - 0.05, 0.42, 0.42, 0.13), mat('#b19468', 0.8), 0, 0.5, 0);
  const L = 2 * X - 0.13;
  const winding = new CanvasFace(L, 0.42, 420);
  winding.draw('coil', (c, w, h) => {
    const rnd = rng(31);
    for (let x = 0; x < w; x += 0.8) {
      const v = 66 + Math.round(rnd() * 22);
      c.fillStyle = `rgb(${v + 3},${v},${v - 3})`;
      c.fillRect(x, 0, 0.55, h);
      c.fillStyle = '#2a2826';
      c.fillRect(x + 0.55, 0, 0.25, h);
    }
  });
  add(g, box(L, 0.436, 0.436, 0.135), new THREE.MeshStandardMaterial({ map: winding.texture, roughness: 0.55, metalness: 0.25 }), 0, 0.5, 0);
  // Piste dénudée sous le curseur, puis rail carré.
  add(g, box(L - 0.04, 0.006, 0.05, 0.002), metal('#8d857a', 0.4), 0, 0.72, 0, false);
  add(g, box(2 * X, 0.05, 0.05, 0.006), metal('#a3998a', 0.45), 0, 0.8, 0);
  const cursor = new THREE.Group();
  const nickel = metal('#bdb6a6', 0.32);
  add(cursor, box(0.15, 0.085, 0.12, 0.01), nickel, 0, 0.8, 0);
  for (const z of [-1, 1]) {
    const blade = add(cursor, box(0.09, 0.014, 0.2, 0.005), nickel, 0, 0.755, z * 0.13);
    blade.rotation.x = z * 0.55;
    const screw = add(cursor, cyl(0.02, 0.02), metal('#8d8a82', 0.3), 0, 0.8, z * 0.066);
    screw.rotation.x = Math.PI / 2;
  }
  const black = new THREE.MeshPhysicalMaterial({ color: '#0c0c0d', roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.12 });
  add(cursor, cyl(0.04, 0.05), nickel, 0, 0.86, 0);
  add(cursor, lathe([[0, 0], [0.19, 0], [0.203, 0.01], [0.205, 0.022], [0.196, 0.032], [0.17, 0.026], [0.09, 0.036], [0, 0.04]], 56), black, 0, 0.88, 0);
  const grip = new THREE.Group();
  grip.position.y = 0.96;
  grip.rotation.y = 0.55;
  add(grip, box(0.085, 0.13, 0.32, 0.035), black);
  add(grip, new THREE.BoxGeometry(0.008, 0.003, 0.13), mat('#e8e8e4', 0.6), 0, 0.066, 0.08, false);
  cursor.add(grip);
  g.add(cursor);
  for (const id of ['a', 'b', 'c', 'w']) {
    const p = localTerminal(part.type, id);
    if (!p?.side) continue;
    bindingPost(g, p.x - p.side * POST, p.y, p.z, p.y > 0.5 ? 'burgundy' : 'black', p.side === 1 ? 'right' : 'left', p.y > 0.5 ? 'burgundy' : 'black', 0.07);
  }
  contact(g, part.type);
  // On voit la table entre le tube et la tige : ce vide se clique aussi.
  touchBox(g, 2 * X, BODY.pot55.back * 0.9, 0.04, BODY.pot55.back * 0.5);
  return {
    group: g,
    controls: [{ kind: 'slider', node: cursor, travel: X - 0.22 }],
    update: (p) => {
      if ('position' in p) cursor.position.x = (X - 0.22) * (2 * p.position - 1);
    },
  };
}

/** Potentiomètre du labo : tôle bleue pliée rivetée sur une semelle, bouton en aluminium poli, trois bornes noires côte à côte. */
function rotaryPot(): PartModel {
  const g = new THREE.Group();
  const { w, d, lip } = BODY.pot2k2;
  const blue = new THREE.MeshPhysicalMaterial({ color: '#0f63ad', roughness: 0.38, metalness: 0.2, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const bare = metal('#c3c7c9', 0.35);
  const T = 0.022;
  const deck = 0.41;
  const y0 = 0.022;
  add(g, box(w + 0.03, 0.02, d + 0.02, 0.004), metal('#9b9fa1', 0.5), 0, 0.011, 0);
  // La tôle est un seul profil plié : semelle, flanc, dessus, flanc, semelle ; sa tranche reste en aluminium nu.
  const s = new THREE.Shape();
  const e = d / 2;
  const r = 0.018;
  s.moveTo(-e, y0);
  s.lineTo(-e, y0 + T);
  s.lineTo(-deck, y0 + T);
  s.lineTo(-deck, lip - r);
  s.quadraticCurveTo(-deck, lip, -deck + r, lip);
  s.lineTo(deck - r, lip);
  s.quadraticCurveTo(deck, lip, deck, lip - r);
  s.lineTo(deck, y0 + T);
  s.lineTo(e, y0 + T);
  s.lineTo(e, y0);
  s.lineTo(deck - T, y0);
  s.lineTo(deck - T, lip - T);
  s.lineTo(-deck + T, lip - T);
  s.lineTo(-deck + T, y0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 6 });
  geo.translate(0, 0, -w / 2);
  geo.rotateY(-Math.PI / 2);
  const sheet = new THREE.Mesh(geo, [bare, blue]);
  sheet.castShadow = sheet.receiveShadow = true;
  g.add(sheet);
  const inside = mat('#6d7376', 0.6, 0.3);
  add(g, new THREE.BoxGeometry(w - 0.006, 0.004, 2 * deck - 2 * T), inside, 0, lip - T - 0.003, 0, false);
  for (const k of [-1, 1]) {
    add(g, new THREE.BoxGeometry(w - 0.006, lip - 0.06, 0.004), inside, 0, lip / 2, k * (deck - T - 0.003), false);
    add(g, new THREE.BoxGeometry(w, T, 0.004), bare, 0, y0 + T / 2, k * (e + 0.001), false);
    // Rivets creux.
    for (const x of [-1, 1]) {
      const px = x * (w / 2 - 0.12);
      const pz = k * (deck + (e - deck) * 0.52);
      add(g, lathe([[0.038, 0], [0.03, 0.013], [0.02, 0.015], [0.015, 0.004]], 28), metal('#d5d7d8', 0.25), px, y0 + T, pz);
      add(g, cyl(0.016, 0.004), mat('#15171a', 0.9), px, y0 + T + 0.003, pz, false);
    }
  }
  // Sous la tôle : corps du potentiomètre et fils, visibles par les côtés ouverts.
  add(g, cyl(0.13, 0.12), metal('#8a8d8f', 0.45), 0, lip - 0.09, POT_KNOB_Z);
  for (const [x, color] of [[-0.24, '#1f9a57'], [0, '#c7a51d'], [0.24, '#1f9a57']] as const) {
    const wire = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, lip - 0.04, POT_POST_Z),
      new THREE.Vector3(x * 1.35, 0.17, POT_POST_Z - 0.03),
      new THREE.Vector3(x * 1.2, 0.12, POT_POST_Z - 0.16),
      new THREE.Vector3(x * 0.4, lip - 0.12, POT_KNOB_Z + 0.12),
    ]);
    add(g, new THREE.TubeGeometry(wire, 30, 0.009, 8), mat(color, 0.5), 0, 0, 0, false);
  }

  const F = topFace(g, w - 0.02, 2 * deck - 0.05, lip + 0.0015);
  F.face.draw('scale', (c, fw, fh) => {
    const cx = fw / 2;
    const cy = fh / 2 + POT_KNOB_Z * 100;
    const ink = '#0a1524';
    c.strokeStyle = ink;
    for (let i = 0; i <= 50; i++) {
      const a = (-135 + 5.4 * i) * RAD;
      const long = i % 5 === 0;
      c.lineWidth = long ? 0.8 : 0.45;
      c.beginPath();
      c.moveTo(cx + 14.6 * Math.sin(a), cy - 14.6 * Math.cos(a));
      c.lineTo(cx + (long ? 16.6 : 15.8) * Math.sin(a), cy - (long ? 16.6 : 15.8) * Math.cos(a));
      c.stroke();
    }
    ringText(c, cx, cy, 18.4, Array.from({ length: 11 }, (_, i): [string, number] => [String(i), -135 + 27 * i]), 3.8, ink);
    // Schéma gravé, à gauche des bornes.
    c.lineWidth = 0.4;
    c.strokeRect(6, cy + 17, 10, 3.4);
    c.beginPath();
    c.moveTo(3, cy + 18.7);
    c.lineTo(6, cy + 18.7);
    c.moveTo(16, cy + 18.7);
    c.lineTo(19, cy + 18.7);
    c.moveTo(7, cy + 22.5);
    c.lineTo(15, cy + 15);
    c.stroke();
    text(c, '2,2 kΩ', fw - 11, cy + 19, 4.2, ink, { bold: true });
  });

  // Bouton : cylindre d'aluminium poli, trait noir gravé sur le flanc et le dessus.
  const knob = new THREE.Group();
  knob.position.set(0, lip, POT_KNOB_Z);
  const polished = metal('#e2e5e8', 0.16);
  add(knob, cyl(0.05, 0.02), mat('#1a1b1d', 0.5), 0, 0.01, 0);
  add(knob, lathe([[0.1, 0.016], [0.127, 0.018], [0.13, 0.024], [0.13, 0.272], [0.122, 0.282], [0, 0.282]], 64), polished);
  const cap = new CanvasFace(0.24, 0.24, 700);
  cap.draw('cap', (c, cw) => {
    const m = cw / 2;
    const cone = c.createConicGradient(0.4, m, m);
    for (let i = 0; i <= 8; i++) cone.addColorStop(i / 8, i % 2 ? '#8f959a' : '#fbfcfd');
    c.fillStyle = cone;
    c.fillRect(0, 0, cw, cw);
    c.lineWidth = 0.12;
    for (let k = 0.6; k < m; k += 0.45) {
      c.strokeStyle = Math.round(k / 0.45) % 2 ? 'rgba(255,255,255,0.25)' : 'rgba(70,76,82,0.2)';
      c.beginPath();
      c.arc(m, m, k, 0, 7);
      c.stroke();
    }
    c.fillStyle = '#0b0b0c';
    c.fillRect(m - 0.45, 0, 0.9, m * 0.75);
  });
  const lid = add(knob, new THREE.CircleGeometry(0.12, 56), new THREE.MeshStandardMaterial({ map: cap.texture, roughness: 0.3, metalness: 0.55 }), 0, 0.2826, 0, false);
  lid.rotation.x = -Math.PI / 2;
  add(knob, new THREE.BoxGeometry(0.009, 0.25, 0.006), mat('#0b0b0c', 0.6), 0, 0.148, -0.1285, false);
  g.add(knob);

  for (const id of ['a', 'w', 'b']) {
    const p = localTerminal('pot2k2', id);
    if (p) bindingPost(g, p.x, p.y - POST, p.z, 'black', false, 'black', 0.105);
  }
  contact(g, 'pot2k2');
  return {
    group: g,
    controls: [{ kind: 'position', node: knob }],
    update: (p) => {
      if ('position' in p) knob.rotation.y = -potTurn(p.position);
    },
  };
}

/** Ampoule du labo : petite lampe sur socle rond noir, vissée sur une plaque d'acrylique. */
function bulb(): PartModel {
  const g = new THREE.Group();
  const { w, d, lip } = BODY.bulb;
  const sheet = add(g, box(w, 0.03, d, 0.004), new THREE.MeshPhysicalMaterial({ color: '#dfe9ec', roughness: 0.05, transparent: true, opacity: 0.32, clearcoat: 1, depthWrite: false }), 0, lip - 0.015, 0);
  sheet.castShadow = false;
  const edge = new THREE.BoxGeometry(w, 0.03, d);
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(edge), new THREE.LineBasicMaterial({ color: '#8fa0a6', transparent: true, opacity: 0.7 }));
  edge.dispose();
  lines.position.y = lip - 0.015;
  g.add(lines);
  const black = mat('#0f0f10', 0.25);
  add(g, lathe([[0, 0], [0.19, 0], [0.195, 0.02], [0.18, 0.05], [0.085, 0.06], [0.078, 0.19], [0.066, 0.2], [0, 0.2]], 48), black, 0, lip, 0);
  for (const x of [-0.13, 0.13]) add(g, cyl(0.03, 0.03), metal(), x, lip + 0.06, 0);
  add(g, cyl(0.022, 0.02), metal('#d0a545', 0.3), 0, lip + 0.06, 0.13);
  for (const s of [-1, 1]) {
    const wire = add(g, cyl(0.008, 0.2, 0.008, 8), metal('#b9bcbe', 0.35), s * 0.24, lip + 0.07, 0);
    wire.rotation.z = Math.PI / 2;
    add(g, cyl(0.03, lip - 0.03), metal(), s * 0.35, (lip - 0.03) / 2, 0);
  }
  const lamp = new THREE.Group();
  lamp.position.y = lip;
  add(lamp, cyl(0.055, 0.06), metal('#a59a80', 0.35), 0, 0.22, 0);
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transparent: true, opacity: 0.24, clearcoat: 1, emissive: '#ff8a3c', emissiveIntensity: 0, depthWrite: false });
  add(lamp, lathe([[0.05, 0.245], [0.056, 0.27], [0.082, 0.31], [0.09, 0.35], [0.082, 0.395], [0.05, 0.43], [0, 0.44]], 40), glass, 0, 0, 0, false).renderOrder = 2;
  const filament = mat('#77736d', 0.4, 0.6);
  filament.emissive.set('#ffb45e');
  const pts = Array.from({ length: 60 }, (_, i) => new THREE.Vector3(-0.035 + (0.07 * i) / 59, 0.35 + 0.007 * Math.cos(i * 0.9), 0.007 * Math.sin(i * 0.9)));
  const coil = add(lamp, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.004, 5), filament, 0, 0, 0, false);
  for (const x of [-0.035, 0.035]) add(lamp, cyl(0.004, 0.11, 0.004, 6), metal('#8a8d90', 0.4), x, 0.295, 0, false);
  const halo = new THREE.PointLight('#ffa860', 0, 1.4, 1.7);
  halo.position.y = 0.4;
  lamp.add(halo);
  g.add(lamp);
  posts(g, 'bulb', (id) => (id === 'a' ? 'burgundy' : 'black'), undefined, 0.075);
  contact(g, 'bulb');
  return {
    group: g,
    update: (p, _r, sol) => {
      if (p.type !== 'bulb') return;
      const b = p.burned || !p.screwed ? 0 : (sol.bulbs.get(p.id)?.brightness ?? 0);
      glass.color.set(p.burned ? '#1f1b18' : '#ffffff');
      glass.opacity = p.burned ? 0.85 : 0.24 + 0.4 * b;
      glass.emissiveIntensity = 1.5 * b;
      filament.emissiveIntensity = 10 * b;
      halo.intensity = 1.8 * b;
      coil.visible = !p.burned;
      lamp.position.y = lip + (p.screwed ? 0 : 0.09);
    },
  };
}

function knifeSwitch(): PartModel {
  const g = new THREE.Group();
  add(g, box(1.1, 0.14, 0.42), grained('#26282b', 0.5, 0.25), 0, 0.07, 0);
  const copper = metal('#c98548', 0.3);
  for (const x of [-0.24, 0.24]) for (const z of [-0.035, 0.035]) add(g, box(0.09, 0.16, 0.014, 0.005), copper, x, 0.21, z);
  const lever = new THREE.Group();
  lever.position.set(-0.24, 0.24, 0);
  add(lever, box(0.56, 0.055, 0.03, 0.008), copper, 0.24, 0, 0);
  const grip = add(lever, lathe([[0, 0], [0.035, 0], [0.045, 0.05], [0.04, 0.14], [0.05, 0.2], [0.03, 0.23], [0, 0.235]]), mat('#101011', 0.3), 0.5, 0, 0);
  grip.rotation.z = -Math.PI / 2;
  const pivot = add(lever, cyl(0.02, 0.12, 0.02, 16), metal(), 0, 0, 0);
  pivot.rotation.x = Math.PI / 2;
  g.add(lever);
  posts(g, 'switch', defColor('switch'));
  contact(g, 'switch');
  return {
    group: g,
    controls: [{ kind: 'toggle', node: lever }],
    update: (p) => {
      if (p.type === 'switch') lever.rotation.z = p.closed ? 0 : 50 * RAD;
    },
  };
}

/** Plaque expérimentale : tôle d'aluminium pliée en U, une couleur de bornes par paire. */
function plate(): PartModel {
  const g = new THREE.Group();
  const { w, d, lip } = BODY.plaque;
  const alu = brushedMetal(w, d);
  const side = metal('#b0b3b5', 0.45);
  const t = 0.03;
  add(g, box(w, t, d, 0.012), side, 0, lip - t / 2 - 0.001, 0);
  for (const s of [-1, 1]) add(g, box(w, lip - 0.004, t, 0.012), side, 0, lip / 2 - 0.002, s * (d / 2 - t / 2));
  const top = add(g, new THREE.PlaneGeometry(w - 0.02, d - 0.03), new THREE.MeshStandardMaterial({ map: alu.texture, roughness: 0.42, metalness: 0.75 }), 0, lip + 0.001, 0);
  top.rotation.x = -Math.PI / 2;
  top.castShadow = false;
  for (const p of PART_SPECS.plaque.terminals) {
    bindingPost(g, p.x / 100, lip, p.y / 100, p.color === 'red' ? 'burgundy' : p.color, false, p.color === 'red' ? 'burgundy' : p.color, 0.095);
    add(g, cyl(0.035, 0.09, 0.035, 6), metal('#c2b48c', 0.35), p.x / 100, lip - 0.07, p.y / 100);
  }
  contact(g, 'plaque');
  return { group: g, update: () => {} };
}
function bornier(): PartModel {
  const g = new THREE.Group();
  add(g, box(1.2, 0.16, 0.3), grained('#26282b', 0.5, 0.25), 0, 0.08, 0);
  posts(g, 'bornier', () => 'black');
  contact(g, 'bornier');
  return { group: g, update: () => {} };
}

export function createPart(part: BenchPart): PartModel {
  switch (part.type) {
    case 'topward':
      return topward();
    case 'grey-supply':
      return greySupply();
    case 'battery':
      return battery();
    case 'resistor':
      return resistor(part);
    case 'pot55':
    case 'rheostat':
      return slidingRheostat(part);
    case 'pot2k2':
      return rotaryPot();
    case 'bulb':
      return bulb();
    case 'switch':
      return knifeSwitch();
    case 'bornier':
      return bornier();
    case 'plaque':
      return plate();
    case 'fluke':
      return fluke();
    case 'wavetek':
      return wavetek();
    case 'avometer':
      return avometer();
    case 'pekly':
      return pekly();
    case 'analog-voltmeter':
      return voltmeter();
  }
}

/** Libère la mémoire graphique d'un objet et de ses enfants. */
export function disposeObject(o: THREE.Object3D): void {
  o.traverse((n) => {
    if (!(n instanceof THREE.Mesh || n instanceof THREE.LineSegments)) return;
    n.geometry.dispose();
    for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
      if (m instanceof THREE.MeshStandardMaterial) {
        m.map?.dispose();
        m.bumpMap?.dispose();
      }
      m.dispose();
    }
  });
  o.removeFromParent();
}
