/**
 * Gestes sur la paillasse 3D : ouvrir un tiroir, sortir le matériel, le déplacer, tirer un câble d'une borne
 * à l'autre, tourner un bouton. Chaque geste appelle les mêmes actions du store que la vue 2D.
 */

import * as THREE from 'three';
import type { BenchPart, TerminalRef } from '../../engine/bench';
import { autoCableColor } from '../../engine/equipment';
import { INSTRUMENTS } from '../../engine/instruments';
import { platePassengers, targetSlot } from '../../engine/plateAttach';
import type { BenchSnapshot } from '../../store/benchPersistence';
import { useBenchStore, type PartPatch } from '../../store/benchStore';
import type { Control } from './parts3d';
import { clampToTable, freeSpot, HOME, zoomsOnClick } from './placement';
import type { BenchScene, Pick3D } from './scene';
import type { StockItem } from './stock';

/** Déplacement (pixels) à partir duquel un appui devient un glisser. */
const SLOP = 6;
/** Pixels à parcourir pour tourner un bouton d'une butée à l'autre. */
const FULL_TURN = 260;

type Gesture =
  | { kind: 'tap'; pick: Pick3D | null }
  | { kind: 'wire'; moved: boolean }
  | { kind: 'done' }
  | { kind: 'stock'; item: StockItem; from: THREE.Vector3 }
  | { kind: 'part'; id: string; plane: number; dx: number; dy: number; before: BenchSnapshot | null; passengers: string[]; moved: boolean }
  | { kind: 'control'; id: string; control: Control; start: number; grab: number; before: BenchSnapshot };

export interface HoverInfo {
  x: number;
  y: number;
  terminal: TerminalRef | null;
  item: StockItem | null;
  control: string | null;
}

const snap = (v: number) => Math.round(v / 10) * 10;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class BenchInput {
  private gesture: Gesture | null = null;
  private pointerId = -1;
  private down = { x: 0, y: 0 };
  private at = { x: 0, y: 0 };
  private hoverFrame = 0;
  /** Le pointeur est-il au-dessus de la scène (et non d'un panneau) ? */
  private inside = false;

  constructor(
    private readonly s: BenchScene,
    private readonly host: HTMLElement,
    private readonly onHover: (h: HoverInfo | null) => void,
  ) {
    // Phase de capture : le geste est reconnu avant que la caméra ne réagisse au même appui.
    host.addEventListener('pointerdown', this.onDown, true);
    host.addEventListener('pointermove', this.onMove, true);
    host.addEventListener('pointerup', this.onUp, true);
    host.addEventListener('pointercancel', this.onCancel, true);
    host.addEventListener('pointerleave', this.onLeave);
  }

  dispose(): void {
    cancelAnimationFrame(this.hoverFrame);
    this.host.removeEventListener('pointerdown', this.onDown, true);
    this.host.removeEventListener('pointermove', this.onMove, true);
    this.host.removeEventListener('pointerup', this.onUp, true);
    this.host.removeEventListener('pointercancel', this.onCancel, true);
    this.host.removeEventListener('pointerleave', this.onLeave);
  }

  private take(e: PointerEvent): void {
    this.s.controls.enabled = false;
    this.s.canvas.setPointerCapture(e.pointerId);
  }

  private readonly onDown = (e: PointerEvent) => {
    if (e.target !== this.s.canvas) return;
    if (!e.isPrimary) {
      // Deuxième doigt : on laisse la caméra zoomer, sauf si un geste est en cours.
      if (this.gesture && this.gesture.kind !== 'tap') e.stopPropagation();
      else this.gesture = null;
      return;
    }
    if (e.button !== 0) return;
    this.pointerId = e.pointerId;
    this.inside = true;
    this.down = this.at = { x: e.clientX, y: e.clientY };
    const { x, y } = this.down;
    const store = useBenchStore.getState();

    const { term, pick } = this.aim(x, y, e.pointerType !== 'mouse');
    if (term) {
      const first = store.pending === null;
      store.clickTerminal(term);
      this.gesture = first ? { kind: 'wire', moved: false } : { kind: 'done' };
      this.take(e);
      this.preview();
      return;
    }
    const o = pick?.data;
    if (o?.kind === 'stock') {
      this.gesture = { kind: 'stock', item: o.item, from: pick!.object.getWorldPosition(new THREE.Vector3()) };
      this.take(e);
    } else if (o?.kind === 'part') {
      const part = store.parts.find((p) => p.id === o.id);
      if (!part) return;
      store.select({ kind: 'part', id: part.id });
      const control = this.control(part.id, pick!);
      const before = { parts: store.parts, cables: store.cables };
      if (control) {
        this.gesture = { kind: 'control', id: part.id, control, start: controlValue(part, control), grab: this.sliderX(part.id, x, y, pick!.point.y), before };
        if (control.kind === 'selector') this.select(part.id, control);
      } else {
        this.gesture = this.grab(part, pick!.point.x * 100, pick!.point.z * 100, pick!.point.y, before);
      }
      this.take(e);
    } else this.gesture = { kind: 'tap', pick };
  };

  private control(id: string, pick: Pick3D): Control | null {
    return this.s.isClose(id, pick.point) ? this.s.controlAt(id, pick) : null;
  }

  /** Borne ou objet visé. Un bouton sous le pointeur l'emporte sur une borne voisine. */
  private aim(x: number, y: number, wide: boolean): { term: TerminalRef | null; pick: Pick3D | null } {
    const pick = this.s.pickAt(x, y);
    const near = this.s.terminalAt(x, y, wide);
    if (!near) return { term: null, pick };
    const d = pick?.data;
    const onControl = d?.kind === 'part' && this.control(d.id, pick!) !== null;
    // De loin, un clic sur une pièce sert à la choisir ou à s'en approcher : il faut viser la borne elle-même pour la câbler.
    // Avec un câble déjà en main, on cherche au contraire une borne : elle s'attrape de loin.
    const approach = d?.kind === 'part' && useBenchStore.getState().pending === null && !this.s.isClose(d.id, pick!.point);
    return { term: (onControl || approach) && !this.s.terminalAt(x, y, false, approach ? 4 : 7) ? null : near, pick };
  }

  private grab(part: BenchPart, x: number, y: number, plane: number, before: BenchSnapshot | null): Gesture {
    const { parts, cables } = useBenchStore.getState();
    return { kind: 'part', id: part.id, plane, dx: x - part.x, dy: y - part.y, before, passengers: platePassengers(parts, cables, part.id), moved: false };
  }

  private readonly onMove = (e: PointerEvent) => {
    this.at = { x: e.clientX, y: e.clientY };
    const g = this.gesture;
    if (!g) {
      const inside = e.target === this.s.canvas;
      if (this.inside && !inside) {
        this.inside = false;
        this.reset();
        this.preview();
      }
      this.inside = inside;
      if (e.target === this.s.canvas && !this.hoverFrame && e.buttons === 0) this.hoverFrame = requestAnimationFrame(this.hover);
      return;
    }
    if (e.pointerId !== this.pointerId) return;
    const { x, y } = this.at;
    const far = Math.hypot(x - this.down.x, y - this.down.y) > SLOP;
    if (g.kind === 'wire') {
      if (far) g.moved = true;
      this.preview();
    } else if (g.kind === 'stock') {
      const p = far ? this.s.tablePoint(x, y) : null;
      if (!p) return;
      // Le matériel sort du tiroir dès qu'il passe au-dessus de la table.
      const id = this.add(g.item, { x: snap(p.x), y: snap(p.y) }, null);
      const part = useBenchStore.getState().parts.find((q) => q.id === id);
      if (part) this.gesture = { ...this.grab(part, part.x, part.y, 0, null), moved: true } as Gesture;
    } else if (g.kind === 'part') {
      if (!far && !g.moved) return;
      const p = this.s.planePoint(x, y, g.plane);
      const st = useBenchStore.getState();
      const part = st.parts.find((q) => q.id === g.id);
      if (!p || !part) return;
      g.moved = true;
      const to = clampToTable({ ...part, x: snap(p.x - g.dx), y: snap(p.y - g.dy) }, this.s.tableRect);
      st.movePart(g.id, to.x, to.y, g.passengers);
      const { parts, cables } = useBenchStore.getState();
      const slot = targetSlot(parts, cables, g.id);
      this.s.setSlot(slot ? [slot.ha, slot.hb].map((terminal) => ({ partId: slot.plateId, terminal })) : []);
      this.host.style.cursor = this.s.drawerAt(x, y) ? 'alias' : 'grabbing';
    } else if (g.kind === 'control') this.turn(g, e);
  };

  private turn(g: Extract<Gesture, { kind: 'control' }>, e: PointerEvent): void {
    const st = useBenchStore.getState();
    const c = g.control;
    if (c.kind === 'selector') return this.select(g.id, c);
    if (c.kind === 'power' || c.kind === 'toggle') return;
    let k = (e.clientX - this.down.x - (e.clientY - this.down.y)) / FULL_TURN;
    if (c.kind === 'slider') k = (this.sliderX(g.id, e.clientX, e.clientY, c.node.getWorldPosition(new THREE.Vector3()).y) - g.grab) / (2 * c.travel);
    const fine = e.shiftKey ? 0.1 : 1;
    let patch: PartPatch;
    if (c.kind === 'voltage') patch = { voltage: round(clamp(g.start + k * 30 * fine, 0, 30), fine < 1 ? 0.01 : 0.1) };
    else if (c.kind === 'fine') patch = { voltage: round(clamp(g.start + k * 2 * fine, 0, 30), 0.01) };
    else if (c.kind === 'current') patch = { currentLimit: round(clamp(g.start + k * 3 * fine, 0.01, 3), 0.01) };
    else patch = { position: clamp(g.start + k * (c.kind === 'slider' ? 1 : fine), 0, 1) };
    st.updatePart(g.id, patch);
    this.tell({ control: controlText(useBenchStore.getState().parts.find((p) => p.id === g.id), c) });
  }

  /** Clic sans glisser : un cran, vers le haut à droite du bouton, vers le bas à gauche. */
  private step(part: BenchPart, c: Control): void {
    if (c.kind === 'selector' || c.kind === 'power' || c.kind === 'toggle') return;
    const d = this.at.x >= this.s.screenX(c.node) ? 1 : -1;
    const now = controlValue(part, c);
    const patch: PartPatch =
      c.kind === 'voltage'
        ? { voltage: round(clamp(now + d, 0, 30), 0.01) }
        : c.kind === 'fine'
          ? { voltage: round(clamp(now + d * 0.1, 0, 30), 0.01) }
          : c.kind === 'current'
            ? { currentLimit: round(clamp(now + d * 0.1, 0.01, 3), 0.01) }
            : { position: clamp(now + d * 0.05, 0, 1) };
    useBenchStore.getState().updatePart(part.id, patch);
  }

  /** Abscisse du pointeur le long du rail, dans le repère de la pièce. */
  private sliderX(id: string, x: number, y: number, height: number): number {
    const p = this.s.planePoint(x, y, height);
    const m = this.s.modelOf(id);
    return p && m ? m.worldToLocal(new THREE.Vector3(p.x / 100, height, p.y / 100)).x : 0;
  }

  /** Commutateur : il se place sur le calibre visé par le pointeur. */
  private select(id: string, c: Extract<Control, { kind: 'selector' }>): void {
    const st = useBenchStore.getState();
    const part = st.parts.find((p) => p.id === id);
    const a = this.s.angleAround(c.node, this.at.x, this.at.y);
    if (!part || a === null || !('state' in part)) return;
    const gap = (b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
    const stop = c.stops.reduce((m, q) => (gap(q.angle) < gap(m.angle) ? q : m));
    if (part.state.mode !== stop.mode) st.setMode(id, stop.mode);
    const ranges = INSTRUMENTS[part.type].ranges[stop.mode] ?? [];
    if (stop.max !== undefined && ranges.length > 0) {
      const want = stop.max;
      const i = ranges.reduce((m, r, k) => (Math.abs(Math.log(r.max / want)) < Math.abs(Math.log(ranges[m].max / want)) ? k : m), 0);
      const now = useBenchStore.getState().parts.find((p) => p.id === id);
      if (now && 'state' in now && now.state.range !== i) st.setRange(id, i);
    }
    this.tell({ control: controlText(useBenchStore.getState().parts.find((p) => p.id === id), c) });
  }

  private add(item: StockItem, at: { x: number; y: number }, from: THREE.Vector3 | null): string {
    const st = useBenchStore.getState();
    // L'aide au montage attend justement cette pièce : on la pose à la place prévue.
    const planned = from ? this.s.plannedFor(item) : null;
    const id = st.addPart(item.type, planned?.x ?? at.x, planned?.y ?? at.y, { nominal: item.nominal });
    if (planned && planned.rotation !== 0) st.updatePart(id, { rotation: planned.rotation });
    if (from) {
      this.s.flyIn(id, from);
      st.snapPart(id);
    }
    return id;
  }

  private readonly onUp = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g || e.pointerId !== this.pointerId) return;
    this.release();
    const st = useBenchStore.getState();
    const { x, y } = this.at;
    const moved = Math.hypot(x - this.down.x, y - this.down.y) > SLOP;
    if (g.kind === 'wire' && g.moved) {
      const t = this.s.terminalAt(x, y, true);
      const from = st.pending;
      if (t && from && !(t.partId === from.partId && t.terminal === from.terminal)) st.clickTerminal(t);
      else st.cancelPending();
      this.preview();
    } else if (g.kind === 'stock' && !moved) {
      const spot = freeSpot(st.parts, g.item.type, HOME[g.item.type], this.s.tableRect);
      this.add(g.item, spot, g.from);
    } else if (g.kind === 'part' && !g.moved) {
      // Simple clic : la caméra vient devant un appareil à régler ou à lire ; les autres pièces sont juste choisies.
      const part = st.parts.find((p) => p.id === g.id);
      if (part && this.s.focused !== part.id && zoomsOnClick(part.type)) this.s.focus(part);
      // Déjà devant : l'interrupteur bascule d'un clic n'importe où.
      else if (part?.type === 'switch') st.updatePart(part.id, { closed: !part.closed });
    } else if (g.kind === 'part') {
      if (this.s.drawerAt(x, y)) {
        // Lâché dans un tiroir ouvert : la pièce est rangée (Ctrl+Z la ramène où elle était).
        if (g.before) useBenchStore.setState({ parts: g.before.parts });
        st.removePart(g.id);
        return;
      }
      if (useBenchStore.getState().parts !== g.before?.parts) st.snapPart(g.id);
      if (g.before) st.commitHistory(g.before);
    } else if (g.kind === 'control') {
      const part = st.parts.find((p) => p.id === g.id);
      if (g.control.kind === 'power' && !moved && part && 'outputOn' in part) st.setOutput(g.id, !part.outputOn);
      else if (g.control.kind === 'toggle' && !moved && part?.type === 'switch') st.updatePart(g.id, { closed: !part.closed });
      else {
        if (!moved && part) this.step(part, g.control);
        if (g.control.kind === 'slider' || g.control.kind === 'position') st.commitHistory(g.before);
      }
    } else if (g.kind === 'tap' && !moved) {
      const d = g.pick?.data;
      if (d?.kind === 'drawer') {
        // Seule la façade se pousse : un clic à côté d'un objet, au fond du tiroir, ne le referme pas.
        if (g.pick?.hit.name === 'front') this.s.toggleDrawer(d.index);
      }
      else if (d?.kind === 'cable') st.select({ kind: 'cable', id: d.id });
      else {
        // À côté : on lâche la pièce et on revoit toute la table (le câble en cours reste en main).
        const back = this.s.focused !== null;
        st.select(null);
        if (back) this.s.view('table');
        else st.cancelPending();
        this.preview();
      }
    }
  };

  private release(): void {
    this.gesture = null;
    this.s.controls.enabled = true;
    this.s.setSlot([]);
    this.host.style.cursor = '';
    this.onHover(null);
  }

  private readonly onCancel = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g || e.pointerId !== this.pointerId) return;
    this.release();
    if (g.kind === 'wire') useBenchStore.getState().cancelPending();
    if ((g.kind === 'part' || g.kind === 'control') && g.before) useBenchStore.getState().commitHistory(g.before);
    this.preview();
  };

  /** La vue change d'un coup : l'étiquette ne désigne plus rien. */
  reset(): void {
    this.onHover(null);
  }

  private readonly onLeave = () => {
    if (this.gesture) return;
    this.inside = false;
    this.reset();
    this.preview();
  };

  private tell(h: Partial<HoverInfo>): void {
    const r = this.host.getBoundingClientRect();
    this.onHover({ x: this.at.x - r.left, y: this.at.y - r.top, terminal: null, item: null, control: null, ...h });
  }

  private readonly hover = () => {
    this.hoverFrame = 0;
    if (this.gesture || !this.inside) return;
    const { x, y } = this.at;
    const store = useBenchStore.getState();
    const { term: terminal, pick } = this.aim(x, y, false);
    const d = pick?.data;
    if (store.pending) this.preview(terminal);
    if (terminal) {
      this.host.style.cursor = 'crosshair';
      this.tell({ terminal });
      return;
    }
    if (d?.kind === 'stock') {
      this.host.style.cursor = 'pointer';
      this.tell({ item: d.item });
      return;
    }
    const control = d?.kind === 'part' ? this.control(d.id, pick!) : null;
    const inside = d?.kind === 'drawer' && pick?.hit.name !== 'front';
    this.host.style.cursor = control ? 'pointer' : d?.kind === 'part' ? 'grab' : d && !inside ? 'pointer' : '';
    if (control && d?.kind === 'part') this.tell({ control: controlText(store.parts.find((p) => p.id === d.id), control) });
    else this.onHover(null);
  };

  /** Câble en cours : de la première borne jusqu'au pointeur (ou à la borne visée). */
  preview(aimed: TerminalRef | null = this.inside ? this.s.terminalAt(this.at.x, this.at.y, true) : null): void {
    const { pending, parts, cableColor } = useBenchStore.getState();
    if (!pending || !this.inside) return this.s.setPreview(null);
    const same = aimed && aimed.partId === pending.partId && aimed.terminal === pending.terminal;
    this.s.setPreview({ from: pending, to: same ? null : aimed, at: this.at, color: cableColor === 'auto' ? autoCableColor(parts, pending) : cableColor });
  }
}

const round = (v: number, step: number) => Math.round(Math.round(v / step) * step * 100) / 100;

function controlValue(p: BenchPart, c: Control): number {
  if ((c.kind === 'voltage' || c.kind === 'fine') && 'voltage' in p) return p.voltage;
  if (c.kind === 'current' && 'currentLimit' in p) return p.currentLimit;
  return 'position' in p ? p.position : 0;
}

const MODE = { off: 'OFF', V: 'V⎓', A: 'A⎓', ohm: 'Ω' } as const;

/** Ce que dit l'étiquette d'un bouton (rien de plus que ce qu'on lirait sur l'appareil réel). */
function controlText(p: BenchPart | undefined, c: Control): string {
  if (!p) return '';
  const nb = (v: number, d: number) => v.toFixed(d).replace('.', ',');
  if (c.kind === 'power' && 'outputOn' in p) return p.outputOn ? 'Clique pour éteindre' : 'Clique pour allumer';
  if (c.kind === 'toggle' && p.type === 'switch') return p.closed ? 'Clique pour ouvrir K' : 'Clique pour fermer K';
  if (p.type === 'topward' && (c.kind === 'voltage' || c.kind === 'fine')) return `Tension réglée : ${nb(p.voltage, 2)} V`;
  if (p.type === 'topward' && c.kind === 'current') return `Limite de courant : ${nb(p.currentLimit, 2)} A`;
  if (p.type === 'grey-supply') return 'Tension : glisse pour tourner (mesure-la au multimètre)';
  if (c.kind === 'selector' && 'state' in p) {
    const { mode, range } = p.state;
    const r = typeof range === 'number' ? INSTRUMENTS[p.type].ranges[mode]?.[range]?.label : 'automatique';
    return mode === 'off' ? 'OFF' : `${MODE[mode]} · calibre ${r ?? ''}`;
  }
  return 'Curseur : glisse pour régler';
}

