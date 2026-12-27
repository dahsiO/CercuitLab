/** Les trois tiroirs de l'armoire, sous la table : on les ouvre, on y prend le matériel. */

import * as THREE from 'three';
import type { BenchPart } from '../../engine/bench';
import type { Solution } from '../../engine/solver';
import { BODY } from './geometry';
import { createPart, disposeObject } from './parts3d';
import { DRAWER_D, DRAWER_W, DRAWERS, stockKey, type StockItem } from './stock';
import { CanvasFace, text } from './textures';

const PITCH = 4.6;
const TOP = -0.3;
const BOTTOM = -2.75;
const FLOOR = -2;
/** Le tiroir sort un peu plus que sa profondeur : le bord de la table ne cache pas la rangée du fond. */
export const TRAVEL = DRAWER_D + 0.7;
const OPEN_MS = 420;
export const CABINET_BOTTOM = BOTTOM;

interface Drawer {
  group: THREE.Group;
  stock: THREE.Group;
  outlines: Map<string, THREE.LineSegments>;
  face: THREE.MeshStandardMaterial;
  built: boolean;
  /** 0 fermé, 1 ouvert. */
  k: number;
  open: boolean;
}

export class Cabinet {
  readonly group = new THREE.Group();
  private readonly drawers: Drawer[];
  private last = 0;
  private marks: { suggested: ReadonlySet<string>; target: string | null } = { suggested: new Set(), target: null };

  constructor(private readonly sample: (item: StockItem) => BenchPart) {
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.55, ...o });
    const wall = std({ color: '#d4d4d2' });
    const liner = std({ color: '#8d9298', roughness: 0.9 });
    const alu = std({ color: '#c9ccce', roughness: 0.28, metalness: 0.9 });
    this.drawers = DRAWERS.map((def, index) => {
      const group = new THREE.Group();
      group.userData.pick = { kind: 'drawer', index };
      const put = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        o.position.set(x, y, z);
        o.castShadow = o.receiveShadow = true;
        group.add(o);
        return o;
      };
      const face = std({ color: '#a7a3ac', roughness: 0.5 });
      put(PITCH - 0.05, TOP - BOTTOM, 0.1, face, 0, (TOP + BOTTOM) / 2, DRAWER_D + 0.05).name = 'front';
      put(DRAWER_W + 0.1, 0.06, DRAWER_D, liner, 0, FLOOR - 0.03, DRAWER_D / 2);
      for (const s of [-1, 1]) put(0.05, 1.1, DRAWER_D, wall, s * (DRAWER_W / 2 + 0.05), FLOOR + 0.5, DRAWER_D / 2);
      put(DRAWER_W + 0.1, 1.1, 0.05, wall, 0, FLOOR + 0.5, 0.025);
      const bar = put(1.7, 0.16, 0.05, alu, 0, -0.72, DRAWER_D + 0.24);
      bar.name = 'front';
      for (const x of [-0.75, 0.75]) put(0.07, 0.1, 0.16, alu, x, -0.72, DRAWER_D + 0.16).name = 'front';
      const label = new CanvasFace(2.5, 0.34, 260);
      label.draw(def.title, (c, w, h) => {
        c.fillStyle = '#f4f3ee';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#8b8d90';
        c.lineWidth = 2;
        c.strokeRect(0, 0, w, h);
        text(c, def.title, w / 2, h / 2 + 1, 14, '#1c1e21', { bold: true });
      });
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.34), std({ map: label.texture, roughness: 0.6 }));
      tag.position.set(0, -1.2, DRAWER_D + 0.104);
      tag.name = 'front';
      group.add(tag);
      this.group.add(group);
      return { group, stock: new THREE.Group(), outlines: new Map(), face, built: false, k: 0, open: false };
    });
  }

  /** Place les tiroirs sous la table (milieu et façade du meuble). */
  place(cx: number, front: number): void {
    this.group.position.set(cx, 0, front);
    this.drawers.forEach((_, i) => this.pose(i));
  }

  private pose(i: number): void {
    const d = this.drawers[i];
    const e = d.k * d.k * (3 - 2 * d.k);
    d.group.position.set((i - 1) * PITCH, 0, -DRAWER_D + TRAVEL * e);
  }

  /** Milieu du tiroir (x), dans la salle. */
  centerX(i: number): number {
    return this.group.position.x + (i - 1) * PITCH;
  }
  get frontZ(): number {
    return this.group.position.z;
  }
  get opened(): number {
    return this.drawers.findIndex((d) => d.open);
  }

  /** Ouvre ce tiroir (et referme les autres), ou les referme tous avec −1. */
  open(index: number, sol: Solution): void {
    this.last = performance.now();
    this.drawers.forEach((d, i) => {
      d.open = i === index;
      if (!d.open) return;
      if (!d.built) this.fill(i, sol);
      // Tiroir fermé : son contenu est retiré de la scène (rien à dessiner ni à viser).
      if (!d.stock.parent) d.group.add(d.stock);
    });
  }

  private fill(i: number, sol: Solution): void {
    const d = this.drawers[i];
    d.built = true;
    d.stock.position.y = FLOOR;
    for (const item of DRAWERS[i].items) {
      const part = this.sample(item);
      const m = createPart(part);
      m.update(part, undefined, sol);
      m.group.position.set(item.x, 0, item.z);
      m.group.userData.pick = { kind: 'stock', item };
      d.stock.add(m.group);
      const b = BODY[item.type];
      const plane = new THREE.PlaneGeometry(b.w + 0.06, b.d + 0.06);
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(plane), new THREE.LineBasicMaterial({ color: '#ffb030' }));
      plane.dispose();
      line.rotation.x = -Math.PI / 2;
      line.position.set(item.x, 0.02, item.z + (b.zc ?? 0));
      line.raycast = () => {};
      d.outlines.set(stockKey(item.type, item.nominal), line);
      d.stock.add(line);
    }
    this.showMarks();
  }

  /** Matériel conseillé pour la manipulation, et celui que l'aide au montage demande maintenant. */
  setMarks(suggested: ReadonlySet<string>, target: string | null): void {
    this.marks = { suggested, target };
    this.showMarks();
  }
  private showMarks(): void {
    const { suggested, target } = this.marks;
    this.drawers.forEach((d, i) => {
      for (const [key, line] of d.outlines) {
        line.visible = key === target || (target === null && suggested.has(key));
      }
      const wanted = target !== null && DRAWERS[i].items.some((it) => stockKey(it.type, it.nominal) === target);
      d.face.emissive.set(wanted ? '#c06a00' : '#000000');
      d.face.emissiveIntensity = 0.5;
    });
  }

  /** Avance l'animation ; vrai tant qu'un tiroir bouge. */
  step(now: number, instant: boolean): boolean {
    const dt = instant ? 1 : Math.min(0.2, (now - this.last) / OPEN_MS);
    this.last = now;
    let moving = false;
    this.drawers.forEach((d, i) => {
      const goal = d.open ? 1 : 0;
      if (d.k === goal) return;
      moving = true;
      d.k = d.open ? Math.min(1, d.k + dt) : Math.max(0, d.k - dt);
      this.pose(i);
      if (d.k === 0) d.stock.removeFromParent();
    });
    return moving;
  }

  dispose(): void {
    for (const d of this.drawers) disposeObject(d.stock);
  }
}
