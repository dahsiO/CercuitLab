/** Scène 3D du labo : salle, table, éclairage, caméra. Dessinée seulement quand quelque chose change. */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BenchPart, Cable, CableColor, TerminalRef } from '../../engine/bench';
import type { PlannedPart } from '../../engine/assembly';
import { benchBounds } from '../../engine/benchDiff';
import { isInstrumentType, PART_SPECS } from '../../engine/catalog';
import type { SimulationResult } from '../../engine/simulation';
import { CABLE_HEX } from '../benchColors';
import { along, baseHeights, BODY, cablePoints, PLUG, PLUG_STACK, surfaceHeight, terminal3D, type Vec3 } from './geometry';
import { Cabinet, CABINET_BOTTOM, TRAVEL } from './cabinet';
import { BenchInput, type HoverInfo } from './interaction';
import { createPart, disposeObject, type Control, type PartModel } from './parts3d';
import type { Rect } from './placement';
import { DRAWER_D, DRAWER_W, type StockItem } from './stock';
import { blockWall, CanvasFace, colorPoster, floorTexture, laminateTexture, lawsPoster, roundRect, text } from './textures';

export type ViewId = 'table' | 'top' | 'supply' | 'meter' | 'poster';
export interface BenchState3D {
  parts: readonly BenchPart[];
  cables: readonly Cable[];
  sim: SimulationResult;
  selected: { kind: 'part' | 'cable'; id: string } | null;
}

/** Ce que l'on peut viser dans la scène. */
type PickData = { kind: 'part' | 'cable'; id: string } | { kind: 'drawer'; index: number } | { kind: 'stock'; item: StockItem };
export interface Pick3D {
  data: PickData;
  /** Objet de premier niveau (la pièce, le câble, l'article du tiroir). */
  object: THREE.Object3D;
  hit: THREE.Object3D;
  point: THREE.Vector3;
}
/** Anneau de couleur autour d'une borne : nœud, borne en attente, aide au montage. */
export interface TerminalMark {
  ref: TerminalRef;
  color: string;
  strong?: boolean;
  blink?: boolean;
}
export interface BenchMarks {
  terminals: readonly TerminalMark[];
  /** Pièce que l'aide au montage demande de poser. */
  place: PlannedPart | null;
  /** Pièce ou câble désigné par l'aide au montage. */
  alert: { kind: 'part' | 'cable'; id: string } | null;
}
const NO_MARKS: BenchMarks = { terminals: [], place: null, alert: null };
const FLY_MS = 480;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const WALL = '#dedacd';
const FLOOR_Y = -8;
/** Goulotte électrique : hauteur du centre et saillie. */
const TRUNK_Y = 2.35;
const TRUNK_D = 0.34;
const MOVE_MS = 260;
const UP = new THREE.Vector3(0, 1, 0);
/** Fiche banane du labo : manchon, corps strié puis cône souple. */
const PLUG_PROFILE = [
  [0, 0.01],
  [0.05, 0.01],
  [0.056, 0.02],
  [0.056, 0.1],
  ...Array.from({ length: 9 }, (_, i) => [
    [0.054, 0.112 + i * 0.013],
    [0.0505, 0.1185 + i * 0.013],
  ]).flat(),
  [0.05, 0.235],
  [0.046, 0.25],
  [0.03, 0.385],
  [0.022, 0.4],
  [0.019, 0.402],
].map(([x, y]) => new THREE.Vector2(x, y));

export class BenchScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
  readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight('#fff8ee', 2.1);
  private readonly partsRoot = new THREE.Group();
  private readonly cablesRoot = new THREE.Group();
  private readonly models = new Map<string, PartModel & { key: string }>();
  private readonly marksRoot = new THREE.Group();
  private readonly previewRoot = new THREE.Group();
  private readonly cabinet: Cabinet;
  readonly input: BenchInput;
  private marks: BenchMarks = NO_MARKS;
  /** Pièce que la caméra regarde de près. */
  focused: string | null = null;
  private slot: TerminalRef[] = [];
  /** Pièces en vol, du tiroir vers la table. */
  private readonly flying = new Map<string, { from: THREE.Vector3; t0: number }>();
  private readonly ro: ResizeObserver;
  private readonly env: THREE.Texture;
  private room: THREE.Group | null = null;
  private table = new THREE.Box2(new THREE.Vector2(0, 0), new THREE.Vector2(0, 0));
  private halo: THREE.LineSegments | null = null;
  private state: BenchState3D | null = null;
  private cableKey = '';
  private bases = new Map<string, number>();
  /** Prises libres de la goulotte (x), pour les cordons secteur. */
  private sockets: number[] = [];
  private wallZ = 0;
  private dirty = true;
  private frame = 0;
  private flight: { t0: number; p0: THREE.Vector3; p1: THREE.Vector3; c0: THREE.Vector3; c1: THREE.Vector3; s0: THREE.Vector2; s1: THREE.Vector2 } | null = null;
  /** Décalage de l'image (pixels) : l'appareil regardé reste bien de face, à côté du panneau. */
  private readonly shift = new THREE.Vector2();
  private readonly turns = { supply: 0, meter: 0 };

  constructor(
    private readonly host: HTMLElement,
    private readonly on: { hover: (h: HoverInfo | null) => void; center: (x: number, y: number) => void; drawer: (index: number) => void; sample: (item: StockItem) => BenchPart },
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.74;
    const el = this.renderer.domElement;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'Paillasse de laboratoire en 3D');
    host.prepend(el);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.env = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.55;
    this.scene.background = new THREE.Color(WALL);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 5;
    this.cabinet = new Cabinet(this.on.sample);
    this.scene.add(this.sun, this.sun.target, this.partsRoot, this.cablesRoot, this.marksRoot, this.previewRoot, this.cabinet.group);

    this.controls = new OrbitControls(this.camera, el);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 38;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minAzimuthAngle = -Math.PI * 0.42;
    this.controls.maxAzimuthAngle = Math.PI * 0.42;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', this.onCamera);
    this.controls.addEventListener('start', this.stopFlight);

    this.input = new BenchInput(this, host, this.on.hover);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly onCamera = () => {
    this.dirty = true;
    // Point de pose de l'armoire 2D (double-clic) : le centre de la vue, ramené sur la table.
    const t = this.controls.target;
    const { x0, x1, y0, y1 } = this.tableRect;
    this.on.center(Math.max(x0 + 150, Math.min(x1 - 150, t.x * 100)), Math.max(y0 + 150, Math.min(y1 - 150, t.z * 100)));
  };
  private setShift(s: THREE.Vector2): void {
    this.shift.copy(s);
    const { width: w, height: h } = this.canvas.getBoundingClientRect();
    if (s.lengthSq() < 0.01 || w < 1 || h < 1) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, s.x, s.y, w, h);
    this.dirty = true;
  }
  private readonly stopFlight = () => {
    this.flight = null;
  };
  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }
  /** Dessus de table utilisable, en unités de la paillasse. */
  get tableRect(): Rect {
    const { min, max } = this.table;
    return { x0: min.x * 100 + 10, x1: max.x * 100 - 10, y0: min.y * 100 + 10, y1: max.y * 100 - 10 };
  }
  modelOf(id: string): THREE.Object3D | null {
    return this.models.get(id)?.group ?? null;
  }

  /** Ce qui se trouve sous le pointeur. */
  pickAt(x: number, y: number): Pick3D | null {
    const hits = this.ray(x, y).intersectObjects([this.partsRoot, this.cablesRoot, this.cabinet.group, ...(this.room ? [this.room] : [])], true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o) return { data: o.userData.pick as PickData, object: o, hit: h.object, point: h.point };
      // La table, le mur ou un cordon secteur cachent ce qu'il y a derrière.
      return null;
    }
    return null;
  }
  /** Un tiroir ouvert est-il sous le pointeur (pour y ranger une pièce) ? */
  drawerAt(x: number, y: number): boolean {
    if (this.cabinet.opened < 0) return false;
    const hit = this.ray(x, y).intersectObjects([this.cabinet.group, ...(this.room ? [this.room] : [])], true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.pick) o = o.parent;
    return o !== null;
  }
  controlAt(id: string, pick: Pick3D): Control | null {
    for (const c of this.models.get(id)?.controls ?? []) {
      let o: THREE.Object3D | null = pick.hit;
      while (o && o !== c.node) o = o.parent;
      if (o) return c;
      if (c.kind !== 'selector' || !c.node.parent) continue;
      const p = c.node.parent.worldToLocal(pick.point.clone()).sub(c.node.position);
      if (Math.hypot(p.x, p.y) < c.radius && Math.abs(p.z) < 0.2) return c;
    }
    return null;
  }
  /** Abscisse d'un bouton à l'écran. */
  screenX(node: THREE.Object3D): number {
    const r = this.canvas.getBoundingClientRect();
    const p = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3()).project(this.camera);
    return r.left + ((p.x + 1) / 2) * r.width;
  }
  /** Direction du pointeur autour d'un commutateur : degrés, sens horaire depuis le haut. */
  angleAround(node: THREE.Object3D, x: number, y: number): number | null {
    if (!node.parent) return null;
    const center = node.getWorldPosition(new THREE.Vector3());
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(node.parent.matrixWorld);
    const p = this.ray(x, y).ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, center), new THREE.Vector3());
    if (!p) return null;
    const l = node.parent.worldToLocal(p).sub(node.position);
    return Math.hypot(l.x, l.y) < 0.02 ? null : (Math.atan2(l.x, l.y) * 180) / Math.PI;
  }

  /** Borne la plus proche du pointeur, si elle n'est pas cachée par un autre appareil. */
  terminalAt(x: number, y: number, wide: boolean, max = Infinity): TerminalRef | null {
    if (!this.state) return null;
    const { parts, cables } = this.state;
    const r = this.canvas.getBoundingClientRect();
    const perUnit = r.height / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    // Patte enclenchée sur la plaque : c'est la borne de la plaque que l'on vise.
    const plugged = new Set(cables.filter((c) => c.contact).map((c) => `${c.from.partId}.${c.from.terminal}`));
    let best: { ref: TerminalRef; px: number; p: THREE.Vector3 } | null = null;
    for (const part of parts) {
      for (const t of PART_SPECS[part.type].terminals) {
        if (plugged.has(`${part.id}.${t.id}`)) continue;
        const ref = { partId: part.id, terminal: t.id };
        const q = terminal3D(parts, this.bases, ref);
        if (!q) continue;
        const p = new THREE.Vector3(q.x, q.y, q.z);
        const s = p.clone().project(this.camera);
        if (s.z > 1) continue;
        const px = Math.hypot(r.left + ((s.x + 1) / 2) * r.width - x, r.top + ((1 - s.y) / 2) * r.height - y);
        const reach = Math.max(wide ? 22 : 9, Math.min(26, (0.13 * perUnit) / p.distanceTo(this.camera.position)));
        if (px < Math.min(reach, max) && (!best || px < best.px)) best = { ref, px, p };
      }
    }
    if (!best) return null;
    const dir = best.p.clone().sub(this.camera.position);
    const far = dir.length();
    const hit = new THREE.Raycaster(this.camera.position, dir.normalize(), 0, far - 0.3).intersectObjects([this.partsRoot, this.cabinet.group], true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.pick) o = o.parent;
    const by = o?.userData.pick as PickData | undefined;
    return by && !(by.kind === 'part' && by.id === best.ref.partId) ? null : best.ref;
  }

  /** Les boutons d'une pièce ne répondent que de près : de loin, un clic sert d'abord à s'approcher. */
  isClose(id: string, p: THREE.Vector3): boolean {
    return this.focused === id || p.distanceTo(this.camera.position) < 5.5;
  }

  private ray(clientX: number, clientY: number): THREE.Raycaster {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    return ray;
  }

  /** Point d'un plan horizontal sous le pointeur, en unités de la paillasse. */
  planePoint(clientX: number, clientY: number, height: number): { x: number; y: number } | null {
    const p = this.ray(clientX, clientY).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    return p && { x: p.x * 100, y: p.z * 100 };
  }
  /** Point de la table sous le pointeur (null : à côté de la table). */
  tablePoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const p = this.planePoint(clientX, clientY, 0);
    const { x0, x1, y0, y1 } = this.tableRect;
    return p && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 ? p : null;
  }

  // --- Armoire ---
  toggleDrawer(index: number): void {
    this.openDrawer(this.cabinet.opened === index ? -1 : index);
  }
  openDrawer(index: number): void {
    if (!this.state || this.cabinet.opened === index) return;
    this.focused = null;
    this.cabinet.open(index, this.state.sim.solution);
    this.on.drawer(index);
    if (index < 0) this.view('table');
    else {
      // Juste au-dessus du tiroir, cadré en entier sous la barre d'outils : aucun objet n'en cache un autre.
      const look = new THREE.Vector3(this.cabinet.centerX(index), -1.6, this.cabinet.frontZ + TRAVEL - DRAWER_D / 2 - 0.3);
      this.frameOn(look, new THREE.Vector3(0, 1, 0.1), DRAWER_W + 0.6, DRAWER_D + 1.2, false);
    }
    this.dirty = true;
  }
  setStockMarks(suggested: ReadonlySet<string>, target: string | null): void {
    this.cabinet.setMarks(suggested, target);
    this.dirty = true;
  }
  plannedFor(item: StockItem): PlannedPart | null {
    const p = this.marks.place;
    return p && p.type === item.type && (p.type !== 'resistor' || p.nominal === item.nominal) ? p : null;
  }
  flyIn(id: string, from: THREE.Vector3): void {
    if (!reduced()) this.flying.set(id, { from, t0: performance.now() });
  }

  // --- Repères ---
  setMarks(marks: BenchMarks): void {
    this.marks = marks;
    this.drawMarks();
  }
  /** Bornes de la plaque où la résistance glissée va s'enclencher. */
  setSlot(refs: TerminalRef[]): void {
    if (refs.length === 0 && this.slot.length === 0) return;
    this.slot = refs;
    this.drawMarks();
  }
  private drawMarks(): void {
    for (const c of [...this.marksRoot.children]) disposeObject(c);
    const parts = this.state?.parts ?? [];
    const slot: TerminalMark[] = this.slot.map((ref) => ({ ref, color: '#ffcb6b', strong: true }));
    for (const m of [...this.marks.terminals, ...slot]) {
      const t = terminal3D(parts, this.bases, m.ref);
      if (!t) continue;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(m.strong ? 0.13 : 0.115, m.strong ? 0.026 : 0.017, 10, 36), new THREE.MeshBasicMaterial({ color: m.color, depthTest: false, transparent: true, opacity: 0.95 }));
      ring.position.set(t.x + t.dir.x * 0.02, t.y + t.dir.y * 0.02, t.z + t.dir.z * 0.02);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(t.dir.x, t.dir.y, t.dir.z));
      ring.renderOrder = 10;
      ring.userData.blink = m.blink === true;
      this.marksRoot.add(ring);
    }
    const { place, alert } = this.marks;
    const alerted = alert?.kind === 'part' ? parts.find((p) => p.id === alert.id) : undefined;
    for (const [p, color] of [[place, '#ffb030'], [alerted, '#ff5a4a']] as const) {
      if (!p) continue;
      const line = this.outline(p, color, 0.02);
      line.userData.blink = true;
      this.marksRoot.add(line);
    }
    this.dirty = true;
  }
  /** Contour au sol d'une pièce. */
  private outline(p: { type: BenchPart['type']; x: number; y: number; rotation: number }, color: string, y: number): THREE.LineSegments {
    const s = BODY[p.type];
    const plane = new THREE.PlaneGeometry(s.w + 0.22, s.d + 0.22);
    plane.translate(0, -(s.zc ?? 0), 0);
    const line = new THREE.LineSegments(new THREE.EdgesGeometry(plane), new THREE.LineBasicMaterial({ color, depthTest: false }));
    plane.dispose();
    line.rotation.set(-Math.PI / 2, 0, (-p.rotation * Math.PI) / 180);
    line.position.set(p.x / 100, y, p.y / 100);
    return line;
  }

  /** Câble que l'on est en train de tirer. */
  setPreview(o: { from: TerminalRef; to: TerminalRef | null; at: { x: number; y: number }; color: CableColor } | null): void {
    if (!o && this.previewRoot.children.length === 0) return;
    for (const c of [...this.previewRoot.children]) disposeObject(c);
    this.dirty = true;
    const parts = this.state?.parts ?? [];
    const a = o && terminal3D(parts, this.bases, o.from);
    if (!o || !a) return;
    const t = o.to && terminal3D(parts, this.bases, o.to);
    const free = this.planePoint(o.at.x, o.at.y, 0.6);
    const b = t ? { foot: t as Vec3, dir: t.dir } : free ? { foot: { x: free.x / 100, y: 0.6, z: free.y / 100 }, dir: { x: 0, y: 1, z: 0 } } : null;
    if (!b) return;
    const g = this.cable({ foot: a, dir: a.dir }, b, o.color, (x, z) => surfaceHeight(parts, this.bases, x, z), null);
    this.previewRoot.add(g);
  }

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.setShift(this.shift.clone());
  }

  private readonly tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const f = this.flight;
    if (f) {
      const k = Math.min(1, (now - f.t0) / MOVE_MS);
      const e = k * k * (3 - 2 * k);
      this.camera.position.lerpVectors(f.p0, f.p1, e);
      this.controls.target.lerpVectors(f.c0, f.c1, e);
      this.setShift(new THREE.Vector2().lerpVectors(f.s0, f.s1, e));
      if (k >= 1) this.flight = null;
    }
    this.controls.update();
    if (this.cabinet.step(now, reduced())) this.dirty = true;
    for (const [id, v] of this.flying) {
      const m = this.models.get(id);
      const p = this.state?.parts.find((q) => q.id === id);
      if (!m || !p) {
        if (now - v.t0 > 2000) this.flying.delete(id);
        continue;
      }
      const k = Math.max(0, Math.min(1, (now - v.t0) / FLY_MS));
      const e = k * k * (3 - 2 * k);
      const home = new THREE.Vector3(p.x / 100, this.bases.get(id) ?? 0, p.y / 100);
      m.group.position.lerpVectors(v.from, home, e);
      m.group.position.y += Math.sin(Math.PI * k) * 1.8;
      if (k >= 1) this.flying.delete(id);
      this.dirty = true;
    }
    if (this.marksRoot.children.some((c) => c.userData.blink) && !reduced()) {
      const s = 0.5 + 0.5 * Math.sin(now / 170);
      for (const c of this.marksRoot.children) {
        if (!c.userData.blink) continue;
        if (c instanceof THREE.LineSegments) c.visible = s > 0.3;
        else c.scale.setScalar(1 + 0.35 * s);
      }
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  };


  /** Table et salle, agrandies si le montage dépasse. */
  private buildRoom(parts: readonly BenchPart[]): void {
    const b = benchBounds(parts);
    const want = new THREE.Box2(new THREE.Vector2(-2, -0.9), new THREE.Vector2(14, 7.8));
    if (b) {
      want.expandByPoint(new THREE.Vector2(b.x / 100 - 0.6, b.y / 100 - 0.95));
      want.expandByPoint(new THREE.Vector2((b.x + b.w) / 100 + 0.6, (b.y + b.h) / 100 + 0.8));
    }
    if (this.room && this.table.containsBox(want)) return;
    this.table = this.room ? this.table.union(want) : want;
    if (this.room) disposeObject(this.room);
    const room = new THREE.Group();
    const { min, max } = this.table;
    const w = max.x - min.x;
    const d = max.y - min.y;
    const cx = (min.x + max.x) / 2;
    const cz = (min.y + max.y) / 2;
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
    const put = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, cast = false) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      mesh.castShadow = cast;
      room.add(mesh);
      return mesh;
    };
    const top = laminateTexture();
    top.repeat.set(w / 4, d / 4);
    put(new THREE.BoxGeometry(w, 0.22, d), std({ map: top, roughness: 0.48 }), cx, -0.11, cz);
    // Chant noir, caissons gris lilas et poignées en aluminium.
    const edge = std({ color: '#141517', roughness: 0.4 });
    put(new THREE.BoxGeometry(w + 0.04, 0.2, 0.05), edge, cx, -0.112, max.y + 0.02);
    for (const x of [min.x - 0.02, max.x + 0.02]) put(new THREE.BoxGeometry(0.05, 0.2, d), edge, x, -0.112, cz);
    const front = max.y - 0.18;
    put(new THREE.BoxGeometry(w - 0.3, 6.9, d - 0.2), std({ color: '#a7a3ac', roughness: 0.5 }), cx, -3.68, cz - 0.1, true);
    put(new THREE.BoxGeometry(w - 0.5, 0.9, d - 0.5), edge, cx, -7.55, cz - 0.2);
    const seam = std({ color: '#2a282d' });
    // Derrière les tiroirs : le trou sombre du meuble.
    put(new THREE.BoxGeometry(13.8, 2.44, 0.01), std({ color: '#1d1c1f' }), cx, -1.525, front + 0.002);
    this.cabinet.place(cx, front);
    const alu = std({ color: '#c9ccce', roughness: 0.28, metalness: 0.9 });
    const doors = Math.max(2, Math.round((w - 0.3) / 4.4));
    const dw = (w - 0.3) / doors;
    for (let i = 0; i < doors; i++) {
      const x = min.x + 0.15 + dw * i;
      const h = CABINET_BOTTOM + 7.13;
      if (i > 0) put(new THREE.BoxGeometry(0.03, h, 0.02), seam, x, CABINET_BOTTOM - h / 2, front + 0.004);
      put(new THREE.BoxGeometry(1.5, 0.16, 0.14), alu, x + dw / 2, CABINET_BOTTOM - 0.4, front + 0.07, true);
    }
    const floor = floorTexture();
    floor.repeat.set((w + 60) / 4, 15);
    put(new THREE.PlaneGeometry(w + 60, 60), std({ map: floor, roughness: 0.5 }), cx, FLOOR_Y, cz + 10).rotation.x = -Math.PI / 2;

    const wallZ = min.y;
    this.wallZ = wallZ;
    const block = blockWall();
    const ww = 78;
    const wh = 30.4;
    for (const t of [block.map, block.bump]) {
      t.repeat.set(ww / 7.8, wh / 3.8);
      t.anisotropy = 8;
    }
    put(new THREE.PlaneGeometry(ww, wh), std({ map: block.map, bumpMap: block.bump, bumpScale: 2.2, roughness: 0.7 }), cx, wh / 2 - 8, wallZ);

    // Goulotte : corps, deux rebords, couvercles jointifs.
    const pvc = std({ color: '#e9e8e4', roughness: 0.4 });
    const tz = wallZ + TRUNK_D;
    put(new THREE.BoxGeometry(ww, 0.86, TRUNK_D), pvc, cx, TRUNK_Y, wallZ + TRUNK_D / 2, true);
    for (const y of [-0.45, 0.45]) put(new THREE.BoxGeometry(ww, 0.09, TRUNK_D + 0.06), pvc, cx, TRUNK_Y + y, wallZ + TRUNK_D / 2 + 0.03, true);
    const frameMat = std({ color: '#ddd6bf', roughness: 0.45 });
    const flapMat = std({ color: '#f6f6f3', roughness: 0.35 });
    const socket = new CanvasFace(0.44, 0.44, 300);
    socket.draw('socket', (c) => {
      c.fillStyle = '#f4f4f1';
      c.fillRect(0, 0, 44, 44);
      const g = c.createRadialGradient(22, 19, 6, 22, 22, 18);
      g.addColorStop(0, '#c4c4bf');
      g.addColorStop(1, '#e9e9e5');
      c.fillStyle = g;
      c.beginPath();
      c.arc(22, 22, 17, 0, 7);
      c.fill();
      c.fillStyle = '#1d1d20';
      for (const x of [14.5, 29.5]) {
        c.beginPath();
        c.arc(x, 24, 2.2, 0, 7);
        c.fill();
      }
      c.fillStyle = '#a9abad';
      c.beginPath();
      c.arc(22, 12, 2.4, 0, 7);
      c.fill();
    });
    const socketMat = std({ map: socket.texture, roughness: 0.4 });
    this.sockets = [];
    for (let x = cx - 6.1; x < cx + 5; x += 5.6) {
      for (let k = 0; k < 3; k++) {
        const fx = x + k * 1.22;
        put(new THREE.BoxGeometry(1.2, 0.72, 0.05), frameMat, fx, TRUNK_Y, tz + 0.02);
        for (const s of [-0.24, 0.24]) {
          // Une prise sur deux montre son volet ouvert.
          const open = (k + (s > 0 ? 1 : 0)) % 2 === 0;
          if (open) {
            put(new THREE.PlaneGeometry(0.44, 0.44), socketMat, fx + s, TRUNK_Y - 0.06, tz + 0.047);
            const flap = put(new THREE.BoxGeometry(0.44, 0.42, 0.02), flapMat, fx + s, TRUNK_Y + 0.33, tz + 0.14, true);
            flap.rotation.x = 0.5;
            this.sockets.push(fx + s);
          } else put(new THREE.BoxGeometry(0.45, 0.45, 0.045), flapMat, fx + s, TRUNK_Y - 0.06, tz + 0.055);
        }
      }
      if (x + 4.4 > cx + 7) continue;
      const boxFace = new CanvasFace(0.86, 0.84, 260);
      boxFace.draw('box', (c, bw, bh) => {
        c.fillStyle = '#a4a7aa';
        c.fillRect(0, 0, bw, bh);
        roundRect(c, 12, 8, bw - 24, 30, 1, '#f2c21a');
        c.strokeStyle = '#1a1a1a';
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(24, 12);
        c.lineTo(34, 33);
        c.lineTo(14, 33);
        c.closePath();
        c.stroke();
        text(c, 'ϟ', 24, 26, 13, '#1a1a1a', { bold: true });
        text(c, '230V/400 V', 54, 18, 6.6, '#1a1a1a', { bold: true });
        text(c, '50Hz', 54, 28, 6.6, '#1a1a1a', { bold: true });
      });
      put(new THREE.BoxGeometry(0.88, 0.86, 0.22), std({ color: '#9da0a3', roughness: 0.45 }), x + 4.2, TRUNK_Y + 0.02, tz + 0.1, true);
      put(new THREE.PlaneGeometry(0.86, 0.84), std({ map: boxFace.texture, roughness: 0.45 }), x + 4.2, TRUNK_Y + 0.02, tz + 0.212);
    }

    // Écran sur bras mural et affiches.
    const mx = cx + 4.6;
    put(new THREE.BoxGeometry(4.6, 2.75, 0.14), std({ color: '#0c0d0f', roughness: 0.3 }), mx, 5, wallZ + 0.75, true);
    put(new THREE.PlaneGeometry(4.45, 2.55), std({ color: '#050607', roughness: 0.12 }), mx, 5.02, wallZ + 0.822);
    put(new THREE.BoxGeometry(0.5, 0.5, 0.7), edge, mx, 4.8, wallZ + 0.35);
    const code = colorPoster();
    put(new THREE.PlaneGeometry(code.w, code.h), std({ map: code.texture }), cx - 3, 4.6, wallZ + 0.03).name = 'poster';
    const laws = lawsPoster();
    put(new THREE.PlaneGeometry(laws.w, laws.h), std({ map: laws.texture }), cx + 0.2, 4.6, wallZ + 0.03);
    this.scene.add(room);
    this.room = room;

    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx - 5, 11, cz + 5);
    const s = this.sun.shadow.camera;
    const r = Math.hypot(w, d + DRAWER_D) / 2 + 0.5;
    s.left = s.bottom = -r;
    s.right = s.top = r;
    s.far = 30;
    s.updateProjectionMatrix();
  }

  update(state: BenchState3D): void {
    const first = this.state === null;
    this.state = state;
    const { parts, cables, sim } = state;
    this.buildRoom(parts);
    const bases = baseHeights(parts, cables);
    this.bases = bases;
    const alive = new Set(parts.map((p) => p.id));
    for (const [id, m] of this.models) {
      if (alive.has(id)) continue;
      disposeObject(m.group);
      this.models.delete(id);
    }
    for (const p of parts) {
      const key = `${p.type}|${p.type === 'resistor' ? p.nominal : ''}`;
      let m = this.models.get(p.id);
      if (!m || m.key !== key) {
        if (m) disposeObject(m.group);
        m = { ...createPart(p), key };
        m.group.userData.pick = { kind: 'part', id: p.id };
        this.models.set(p.id, m);
        this.partsRoot.add(m.group);
      }
      m.group.position.set(p.x / 100, bases.get(p.id) ?? 0, p.y / 100);
      m.group.rotation.y = (-p.rotation * Math.PI) / 180;
      m.update(p, sim.readings.get(p.id), sim.solution);
    }
    this.drawCables(state, bases);
    this.drawSelection(state, bases);
    this.drawMarks();
    // La pièce regardée vient d'être rangée : retour à la table.
    if (this.focused && !parts.some((p) => p.id === this.focused)) this.view('table');
    this.dirty = true;
    if (first) this.view('table', true);
  }

  private drawCables({ parts, cables, selected }: BenchState3D, bases: Map<string, number>): void {
    const alert = this.marks.alert?.kind === 'cable' ? this.marks.alert.id : '';
    const key = JSON.stringify([alert, this.wallZ, parts.map((p) => [p.id, p.x, p.y, p.rotation]), cables, selected?.kind === 'cable' ? selected.id : '']);
    if (key === this.cableKey) return;
    this.cableKey = key;
    for (const c of [...this.cablesRoot.children]) disposeObject(c);
    const stack = new Map<string, number>();
    const height = (x: number, z: number) => surfaceHeight(parts, bases, x, z);
    const plugAt = (ref: Cable['from']): { foot: Vec3; dir: Vec3 } | null => {
      const t = terminal3D(parts, bases, ref);
      if (!t) return null;
      // Bornes au même endroit (patte sur la plaque) : les fiches s'empilent.
      const at = `${Math.round(t.x * 20)}|${Math.round(t.y * 5)}|${Math.round(t.z * 20)}`;
      const n = stack.get(at) ?? 0;
      stack.set(at, n + 1);
      return { foot: along(t, t.dir, PLUG_STACK * n), dir: t.dir };
    };
    const used = new Set<number>();
    for (const p of parts) if (p.type === 'topward' || p.type === 'grey-supply') this.drawCord(p, height, used);
    for (const c of cables) {
      if (c.contact) continue;
      const a = plugAt(c.from);
      const b = plugAt(c.to);
      if (!a || !b) continue;
      const g = this.cable(a, b, c.color, height, c.id === alert ? '#ff3020' : selected?.kind === 'cable' && selected.id === c.id ? '#ffb347' : null);
      g.userData.pick = { kind: 'cable', id: c.id };
      this.cablesRoot.add(g);
    }
  }

  /** Un câble et ses deux fiches bananes empilables. */
  private cable(a: { foot: Vec3; dir: Vec3 }, b: { foot: Vec3; dir: Vec3 }, color: CableColor, height: (x: number, z: number) => number, glow: string | null): THREE.Group {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: CABLE_HEX[color], roughness: 0.42, emissive: glow ?? '#000000', emissiveIntensity: 0.55 });
    const curve = new THREE.CatmullRomCurve3(cablePoints(along(a.foot, a.dir, PLUG), along(b.foot, b.dir, PLUG), height, a.dir, b.dir).map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    const mesh = (geo: THREE.BufferGeometry, mt: THREE.Material = m) => {
      const o = new THREE.Mesh(geo, mt);
      o.castShadow = o.receiveShadow = true;
      g.add(o);
      return o;
    };
    mesh(new THREE.TubeGeometry(curve, 140, 0.02, 12));
    const brass = new THREE.MeshStandardMaterial({ color: '#d6c28a', roughness: 0.3, metalness: 1 });
    for (const e of [a, b]) {
      // Fiche : manchon isolant, gorge, passe-fil, et le contact métallique au ras de la borne.
      const plug = mesh(new THREE.LatheGeometry(PLUG_PROFILE, 28));
      const pin = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 18), brass);
      for (const o of [plug, pin]) {
        o.position.set(e.foot.x, e.foot.y, e.foot.z);
        o.quaternion.setFromUnitVectors(UP, new THREE.Vector3(e.dir.x, e.dir.y, e.dir.z));
      }
    }
    return g;
  }

  /** Cordon secteur d'une alimentation : du dos de l'appareil à une prise de la goulotte. */
  private drawCord(p: BenchPart, height: (x: number, z: number) => number, used: Set<number>): void {
    const free = this.sockets.filter((x) => !used.has(x));
    if (free.length === 0) return;
    const b = BODY[p.type];
    const a = (p.rotation * Math.PI) / 180;
    const back = (b.zc ?? 0) - b.d / 2;
    const at = (lx: number, y: number, lz: number) => new THREE.Vector3(p.x / 100 + lx * Math.cos(a) - lz * Math.sin(a), y, p.y / 100 + lx * Math.sin(a) + lz * Math.cos(a));
    const start = at(0.35, 0.3, back + 0.05);
    const sx = free.reduce((m, x) => (Math.abs(x - start.x - 0.8) < Math.abs(m - start.x - 0.8) ? x : m));
    used.add(sx);
    const wall = this.wallZ;
    const out = at(0.38, 0.12, back - 0.16);
    out.z = Math.max(out.z, wall + 0.12);
    const mid = new THREE.Vector3((out.x + sx) / 2 + 0.15, 0, Math.max(wall + 0.2, Math.min(out.z, wall + 0.5)));
    mid.y = height(mid.x, mid.z) + 0.05;
    const face = wall + TRUNK_D + 0.05;
    const points = [start, out, mid, new THREE.Vector3(sx + 0.12, 1.0, wall + 0.3), new THREE.Vector3(sx, 1.75, face + 0.3), new THREE.Vector3(sx, TRUNK_Y - 0.24, face + 0.16)];
    const g = new THREE.Group();
    const rubber = new THREE.MeshStandardMaterial({ color: '#131314', roughness: 0.5 });
    const parts: [THREE.BufferGeometry, number, number, boolean][] = [
      [new THREE.CylinderGeometry(0.17, 0.18, 0.2, 32), TRUNK_Y - 0.06, face + 0.09, true],
      [new THREE.CylinderGeometry(0.08, 0.045, 0.24, 20), TRUNK_Y - 0.26, face + 0.15, false],
    ];
    for (const [geo, y, z, flat] of parts) {
      const m = new THREE.Mesh(geo, rubber);
      m.position.set(sx, y, z);
      if (flat) m.rotation.x = Math.PI / 2;
      m.castShadow = true;
      g.add(m);
    }
    const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 90, 0.038, 12), rubber);
    cord.castShadow = cord.receiveShadow = true;
    g.add(cord);
    this.cablesRoot.add(g);
  }

  private drawSelection({ parts, selected }: BenchState3D, bases: Map<string, number>): void {
    if (this.halo) disposeObject(this.halo);
    this.halo = null;
    const p = selected?.kind === 'part' ? parts.find((q) => q.id === selected.id) : undefined;
    if (!p) return;
    this.halo = this.outline(p, '#f0a030', (bases.get(p.id) ?? 0) + 0.015);
    this.scene.add(this.halo);
  }

  /** Y a-t-il de quoi cadrer cette vue ? */
  static targets(parts: readonly BenchPart[], id: ViewId): BenchPart[] {
    if (id === 'supply') return parts.filter((p) => PART_SPECS[p.type].category === 'sources');
    if (id === 'meter') return parts.filter((p) => isInstrumentType(p.type));
    return [];
  }

  /** Vue prédéfinie ; « meter » passe d'un appareil de mesure au suivant à chaque clic. */
  view(id: ViewId, instant = false): void {
    this.focused = null;
    const parts = this.state?.parts ?? [];
    let look = new THREE.Vector3();
    let dir = new THREE.Vector3(0, 0.72, 1);
    let w = 1;
    let h = 1;
    if (id === 'poster') {
      const poster = this.room?.getObjectByName('poster');
      if (!poster) return;
      look = poster.position.clone();
      dir = new THREE.Vector3(0, 0.05, 1);
      w = 3.8;
      h = 3.1;
    } else if (id === 'top') {
      // À la verticale : toutes les bornes sont visibles, rien ne cache rien.
      const b = benchBounds(parts) ?? { x: 100, y: 100, w: 900, h: 500 };
      look.set((b.x + b.w / 2) / 100, 0.3, (b.y + b.h / 2) / 100);
      dir = new THREE.Vector3(0, 1, 0.06);
      w = Math.max(5, b.w / 100 + 1);
      h = Math.max(3.2, b.h / 100 + 2);
    } else if (id === 'table') {
      const b = benchBounds(parts) ?? { x: 100, y: 100, w: 900, h: 500 };
      look.set((b.x + b.w / 2) / 100, 0.2, (b.y + b.h / 2) / 100);
      w = Math.max(7, b.w / 100 + 0.8);
      h = Math.max(4, b.h / 125 + 1.4);
      if (parts.length === 0) {
        // Table vide : on montre la table et l'armoire, d'où sort le matériel.
        look.set(6, -0.6, this.table.max.y - 1.5);
        w = 11.5;
        h = 6;
      }
    } else {
      const list = BenchScene.targets(parts, id);
      if (list.length === 0) return;
      return this.focus(list[this.turns[id]++ % list.length], instant);
    }
    if ((id === 'table' || id === 'top') && parts.length > 0) {
      // À droite, la place du panneau de la pièce choisie.
      look.x += w * 0.13;
      w *= 1.26;
    }
    this.frameOn(look, dir, w, h, instant);
  }

  /** S'approche d'une pièce, face à ses commandes et à ses bornes. */
  focus(p: BenchPart, instant = false): void {
    if (this.cabinet.opened >= 0) this.openDrawer(-1);
    this.focused = p.id;
    const s = BODY[p.type];
    const flat = p.type === 'fluke' || p.type === 'wavetek' || p.type === 'avometer';
    const box = p.type === 'topward' || p.type === 'grey-supply';
    // Face à l'écran : au-dessus d'un appareil couché, presque à hauteur d'yeux devant une façade.
    const dir = flat ? new THREE.Vector3(0, 1, 0.5) : box ? new THREE.Vector3(0, 0.3, 1) : p.type === 'pot2k2' || p.type === 'plaque' || p.type === 'resistor' ? new THREE.Vector3(0, 1.7, 1) : new THREE.Vector3(0, 0.75, 1);
    if (p.rotation !== 0) dir.applyAxisAngle(UP, (-p.rotation * Math.PI) / 180);
    const look = new THREE.Vector3(p.x / 100, flat ? s.lip : s.back / 2, p.y / 100);
    // Une petite pièce garde un peu de décor autour d'elle ; le panneau et la barre d'outils restent dégagés.
    this.frameOn(look, dir, Math.max(2.2, s.w + 0.3), Math.max(1.6, flat ? s.d : s.back + (box ? 0.35 : 0.9)), instant, { left: 160, right: 250, top: 84, bottom: 16 });
  }

  /** Boutons de la caméra : tout se fait aussi sans molette ni clic droit. */
  nudge(o: { zoom?: number; right?: number; up?: number; turn?: number }): void {
    const look = this.controls.target.clone();
    const off = this.camera.position.clone().sub(look);
    const dist = off.length() * (o.zoom ?? 1);
    if (o.turn) off.applyAxisAngle(UP, o.turn);
    const ahead = new THREE.Vector3(-off.x, 0, -off.z).normalize();
    const side = new THREE.Vector3(-ahead.z, 0, ahead.x);
    look.addScaledVector(side, (o.right ?? 0) * dist * 0.18).addScaledVector(ahead, (o.up ?? 0) * dist * 0.18);
    this.fly(look, off, Math.max(1.6, dist), false, this.shift.clone());
  }

  /** Cadre une zone (w × h) ; `margin` : pixels déjà pris par les panneaux. */
  private frameOn(look: THREE.Vector3, dir: THREE.Vector3, w: number, h: number, instant: boolean, margin = { left: 0, right: 0, top: 0, bottom: 0 }): void {
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const r = this.canvas.getBoundingClientRect();
    const right = Math.min(margin.right, r.width * 0.35);
    const left = Math.min(margin.left, r.width * 0.2);
    const free = Math.max(80, r.height - margin.top - margin.bottom);
    const px = Math.max(h / free, w / Math.max(80, r.width - right - left));
    // Taille d'un pixel dans la salle × hauteur de l'image = hauteur vue.
    const tight = margin.right > 0 ? 0.15 : 0.5;
    this.fly(look, dir, Math.max(2, (r.height * px) / 2 / tan) + tight, instant, new THREE.Vector2((right - left) / 2, (margin.bottom - margin.top) / 2));
  }

  private fly(look: THREE.Vector3, dir: THREE.Vector3, dist: number, instant = false, shift = new THREE.Vector2()): void {
    this.input.reset();
    const pos = look.clone().addScaledVector(dir.normalize(), Math.min(37, dist));
    if (instant || reduced()) {
      this.flight = null;
      this.camera.position.copy(pos);
      this.controls.target.copy(look);
      this.setShift(shift);
      return;
    }
    this.flight = { t0: performance.now(), p0: this.camera.position.clone(), p1: pos, c0: this.controls.target.clone(), c1: look, s0: this.shift.clone(), s1: shift };
  }

  dispose(): void {
    this.input.dispose();
    this.cabinet.dispose();
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.controls.dispose();
    disposeObject(this.scene);
    this.env.dispose();
    this.sun.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
