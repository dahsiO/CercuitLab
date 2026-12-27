import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent as RPointerEvent } from 'react';
import { autoCableColor, resistorTooltip } from '../engine/equipment';
import { useCompetenceStore } from '../store/competenceStore';
import { benchBounds, boundsVisible, clampZoom, fitView, zoomAround } from '../engine/benchDiff';
import type { BenchSnapshot } from '../store/benchPersistence';
import { terminalPosition, type BenchPart, type Cable, type TerminalRef } from '../engine/bench';
import { PART_SPECS, type PartType } from '../engine/catalog';
import { AUTO_STEP_MS, useAssistStore } from '../store/assistStore';
import { isRealistic, useBenchStore } from '../store/benchStore';
import { currentLab, currentManip, useExperimentStore } from '../store/experimentStore';
import { useUiStore } from '../store/uiStore';
import { useBenchNodes } from './useBenchNodes';
import { DRAG_MIME } from './Armoire';
import { CABLE_HEX, TERMINAL_HEX } from './benchColors';
import { isPayload } from './dragPayload';
import { CableChoice, HistoryButtons, StatusPills } from './BenchTools';
import { setBenchCenter } from './benchView';
import { isTyping, useBenchKeys } from './useBenchKeys';
import { cablePath } from '../engine/cableGeometry';
import { platePassengers, targetSlot } from '../engine/plateAttach';

import { PartGraphic, SLIDER_MAX, SLIDER_MIN } from './PartGraphic';

/** Étendue maximale de la paillasse (unités = pixels à zoom 1). */
const BENCH_W = 2400;
const BENCH_H = 1600;
const SNAP = 10;
/** Facteur d'un cran de zoom (boutons + / −). */
const ZOOM_STEP = 1.15;

const snap = (v: number) => Math.round(v / SNAP) * SNAP;

function terminalXY(parts: readonly BenchPart[], ref: TerminalRef): { x: number; y: number } | null {
  const p = parts.find((q) => q.id === ref.partId);
  if (!p) return null;
  const t = PART_SPECS[p.type].terminals.find((q) => q.id === ref.terminal);
  return t ? terminalPosition(p, t) : null;
}


export function Paillasse() {
  const parts = useBenchStore((s) => s.parts);
  const cables = useBenchStore((s) => s.cables);
  const selection = useBenchStore((s) => s.selection);
  const pending = useBenchStore((s) => s.pending);
  const sim = useBenchStore((s) => s.sim);
  const cableColor = useBenchStore((s) => s.cableColor);
  const actions = useBenchStore.getState();
  // Aide au montage : action en surbrillance et animation en cours.
  const assist = useAssistStore((s) => ((s.mode === 'step' && !s.stepDone) || s.mode === 'auto' ? s.step : null));
  const anim = useAssistStore((s) => s.anim);
  const speed = useAssistStore((s) => s.speed);
  const animMs = Math.round((AUTO_STEP_MS * 0.45) / speed);
  // Nœuds : survol d'une borne et « Voir les nœuds » (mêmes couleurs que sur le schéma).
  useExperimentStore((s) => s.manipIndex);
  const lab = currentLab();
  const manip = currentManip();
  const showNodesPref = useUiStore((s) => s.showNodes);
  const showNodes = showNodesPref ?? lab?.showNodes === true;
  const hover = useUiStore((s) => s.hover);
  const setHover = useUiStore((s) => s.setHover);
  const nodes = useBenchNodes(parts, cables, manip);
  const hoverClass = hover ? nodes.classOf(hover.terminal) : null;
  const hoverColor = hoverClass ? (nodes.color.get(hoverClass) ?? 'var(--accent-2)') : null;
  const nodeTint = (key: string): string | null => {
    const c = nodes.classOf(key);
    if (c === hoverClass) return hoverColor;
    return showNodes ? (nodes.color.get(c) ?? null) : null;
  };

  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 600 });
  /** Vue : zoom et coin haut-gauche (unités de la paillasse). */
  const [view, setView] = useState({ zoom: 0.9, x: 0, y: 0 });
  const zoom = view.zoom;
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; before: BenchSnapshot; passengers: string[] } | null>(null);
  /** Déplacement de la vue (glisser sur le fond, ou Espace + glisser). */
  const pan = useRef<{ cx: number; cy: number; x: number; y: number; moved: boolean; pointerId: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const sliderBefore = useRef<BenchSnapshot | null>(null);
  const [slider, setSlider] = useState<string | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  /** Câble tiré en glissant d'une borne à l'autre (en plus du clic-clic). */
  const wire = useRef<{ pointerId: number; cx: number; cy: number; moved: boolean } | null>(null);
  const [wiring, setWiring] = useState(false);
  /** Borne visée pendant le glisser (halo). */
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const showValues = useCompetenceStore((s) => s.showValues);

  const toLocal = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }, []);

  // La vue suit la taille du conteneur : 1 unité = 1 pixel × zoom.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    setMeasured(true);
    return () => ro.disconnect();
  }, []);
  const viewW = size.w / zoom;
  const viewH = size.h / zoom;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  setBenchCenter(view.x + viewW / 2, view.y + viewH / 2);

  /** Ajuste la vue pour voir tout le montage. */
  const recenter = useCallback(() => {
    setView(fitView(benchBounds(useBenchStore.getState().parts), sizeRef.current));
  }, []);
  /** Zoom autour d'un point de l'écran (curseur), ou du centre de la vue. */
  const zoomBy = useCallback((factor: number, client?: { x: number; y: number }) => {
    const svg = svgRef.current;
    const rect = client && svg ? svg.getBoundingClientRect() : null;
    setView((v) => {
      const nz = clampZoom(v.zoom * factor);
      if (nz === v.zoom) return v;
      const at =
        client && rect
          ? { x: v.x + (client.x - rect.left) / v.zoom, y: v.y + (client.y - rect.top) / v.zoom }
          : { x: v.x + sizeRef.current.w / 2 / v.zoom, y: v.y + sizeRef.current.h / 2 / v.zoom };
      return { zoom: nz, ...zoomAround(v, v.zoom, nz, at) };
    });
  }, []);

  // Molette : zoom centré sur le curseur (écouteur non passif pour bloquer le défilement de la page).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomBy(Math.pow(1.0015, -delta), { x: e.clientX, y: e.clientY });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  // Nouvelle manipulation (ou reprise) : vue par défaut, recentrée si une partie du montage serait hors de l'écran.
  const manipKey = `${lab?.id ?? ''}/${manip?.id ?? ''}`;
  const [measured, setMeasured] = useState(false);
  useEffect(() => {
    if (!measured) return;
    const b = benchBounds(useBenchStore.getState().parts);
    const z = 0.9;
    const { w, h } = sizeRef.current;
    const visible = boundsVisible(b, { x: 0, y: 40 / z, w: w / z, h: (h - 40) / z });
    setView(visible ? { zoom: z, x: 0, y: 0 } : fitView(b, sizeRef.current));
  }, [manipKey, measured]);

  // Pièce posée par l'aide au montage hors de la vue : on recentre.
  const partCount = parts.length;
  const prevCount = useRef(partCount);
  useEffect(() => {
    if (partCount > prevCount.current) {
      const b = benchBounds(useBenchStore.getState().parts);
      if (!boundsVisible(b, { x: view.x, y: view.y, w: viewW, h: viewH })) recenter();
    }
    prevCount.current = partCount;
  }, [partCount]); // eslint-disable-line react-hooks/exhaustive-deps
  // L'aide au montage place les composants dans la partie visible de la paillasse.
  useEffect(() => {
    useAssistStore.setState({ benchView: { width: Math.round(viewW), height: Math.round(viewH) } });
  }, [viewW, viewH]);
  const blinkTerminals = new Set(assist?.kind === 'cable' ? [`${assist.from.partId}.${assist.from.terminal}`, `${assist.to.partId}.${assist.to.terminal}`] : []);
  const blinkPart = assist && (assist.kind === 'remove-part' || assist.kind === 'switch-off' || assist.kind === 'set-mode' || assist.kind === 'move-part') ? assist.partId : null;
  const blinkCable = assist?.kind === 'remove-cable' ? assist.cableId : assist?.kind === 'improve' && 'cableId' in assist.improvement ? assist.improvement.cableId : null;

  useBenchKeys();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (isTyping(el)) return;
      if (e.key !== ' ' || e.ctrlKey || e.metaKey) return;
      // Espace maintenu : glisser déplace la vue (comme dans les logiciels de dessin).
      if (el && (el.tagName === 'BUTTON' || el.tagName === 'A')) return;
      setSpaceDown(true);
      e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpaceDown(false);
    };
    const onBlur = () => setSpaceDown(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) return;
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isPayload(payload)) return;
    const { x, y } = toLocal(e.clientX, e.clientY);
    const id = actions.addPart(payload.type as PartType, snap(x), snap(y), { nominal: payload.nominal });
    actions.snapPart(id);
  };

  const startPan = (e: RPointerEvent) => {
    pan.current = { cx: e.clientX, cy: e.clientY, x: view.x, y: view.y, moved: false, pointerId: e.pointerId };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: RPointerEvent) => {
    const pn = pan.current;
    if (pn && pn.pointerId === e.pointerId) {
      const dx = e.clientX - pn.cx;
      const dy = e.clientY - pn.cy;
      if (!pn.moved && Math.hypot(dx, dy) < 4) return;
      if (!pn.moved) setPanning(true);
      pn.moved = true;
      setView((v) => ({ ...v, x: pn.x - dx / v.zoom, y: pn.y - dy / v.zoom }));
      return;
    }
    const p = toLocal(e.clientX, e.clientY);
    if (pending) setPointer(p);
    const w = wire.current;
    if (w && w.pointerId === e.pointerId) {
      if (!w.moved && Math.hypot(e.clientX - w.cx, e.clientY - w.cy) > 6) {
        w.moved = true;
        setWiring(true);
      }
      const t = terminalAt(e.clientX, e.clientY);
      setDropTarget(t ? `${t.partId}.${t.terminal}` : null);
      return;
    }
    if (slider) {
      const part = parts.find((q) => q.id === slider);
      if (part && 'position' in part) {
        // Coordonnée le long de la tige, dans le repère (tourné) de la pièce.
        const rad = (-part.rotation * Math.PI) / 180;
        const lx = (p.x - part.x) * Math.cos(rad) - (p.y - part.y) * Math.sin(rad);
        const pos = Math.max(0, Math.min(1, (lx - SLIDER_MIN) / (SLIDER_MAX - SLIDER_MIN)));
        if (Math.abs(pos - part.position) > 0.002) actions.updatePart(part.id, { position: pos });
      }
      return;
    }
    if (drag) {
      const spec = PART_SPECS[parts.find((q) => q.id === drag.id)?.type ?? 'resistor'];
      // La pièce reste dans la partie visible de la paillasse (sous la barre d'outils).
      const x = Math.max(view.x + spec.width / 2, Math.min(view.x + viewW - spec.width / 2, snap(p.x - drag.dx)));
      const y = Math.max(view.y + spec.height / 2 + 40 / zoom, Math.min(view.y + viewH - spec.height / 2, snap(p.y - drag.dy)));
      actions.movePart(drag.id, x, y, drag.passengers);
    }
  };

  const startDrag = (e: RPointerEvent, part: BenchPart) => {
    e.stopPropagation();
    actions.select({ kind: 'part', id: part.id });
    const p = toLocal(e.clientX, e.clientY);
    const st = useBenchStore.getState();
    setDrag({ id: part.id, dx: p.x - part.x, dy: p.y - part.y, before: { parts: st.parts, cables: st.cables }, passengers: platePassengers(st.parts, st.cables, part.id) });
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  /** Borne sous le pointeur (zone de clic élargie comprise). */
  const terminalAt = (clientX: number, clientY: number): TerminalRef | null => {
    const el = document.elementFromPoint(clientX, clientY)?.closest('[data-term]');
    const key = el?.getAttribute('data-term');
    if (!key) return null;
    const [partId, terminal] = key.split('|');
    return { partId, terminal };
  };

  /** Emplacement de la plaque où la résistance glissée va s'enclencher. */
  const dropSlot = drag ? targetSlot(parts, cables, drag.id) : null;
  /** Pièces enclenchées : leurs bornes passent sous celles de la plaque, dont la couleur reste visible. */
  const plugged = new Set(cables.filter((c) => c.contact).map((c) => c.from.partId));
  const pendingXY = pending ? terminalXY(parts, pending) : null;
  const pendingColor = pending ? (cableColor === 'auto' ? autoCableColor(parts, pending) : cableColor) : 'red';
  const valuesOn = showValues && !isRealistic();
  /** Zone de clic invisible : au moins 24 px de diamètre à l'écran, quel que soit le zoom. */
  const hitR = Math.max(12, 12 / zoom);

  return (
    <div className="paillasse" ref={boxRef} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <svg
        ref={svgRef}
        viewBox={`${view.x} ${view.y} ${viewW} ${viewH}`}
        preserveAspectRatio="xMinYMin meet"
        className={panning ? 'panning' : spaceDown ? 'pan-ready' : undefined}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => {
          const pn = pan.current;
          if (pn && pn.pointerId === e.pointerId) {
            pan.current = null;
            setPanning(false);
            // Simple clic sur le fond : on désélectionne (comme avant).
            if (!pn.moved) {
              actions.select(null);
              actions.cancelPending();
            }
            return;
          }
          const w = wire.current;
          if (w && w.pointerId === e.pointerId) {
            wire.current = null;
            setWiring(false);
            setDropTarget(null);
            if (w.moved) {
              // Glisser borne → borne : le câble se termine sur la borne lâchée (ou est abandonné ailleurs).
              const target = terminalAt(e.clientX, e.clientY);
              const from = useBenchStore.getState().pending;
              if (target && from && !(target.partId === from.partId && target.terminal === from.terminal)) actions.clickTerminal(target);
              else actions.cancelPending();
            }
            // Simple clic : la borne reste en attente (clic-clic, ou tap-tap au toucher).
            return;
          }
          // Simple clic sans déplacement : rien à enclencher ni à mémoriser.
          if (drag && useBenchStore.getState().parts !== drag.before.parts) {
            actions.snapPart(drag.id);
            actions.commitHistory(drag.before);
          }
          if (slider && sliderBefore.current) actions.commitHistory(sliderBefore.current);
          sliderBefore.current = null;
          setDrag(null);
          setSlider(null);
        }}
        onPointerDownCapture={(e) => {
          // Espace maintenu ou bouton du milieu : déplacement de la vue, même au-dessus d'une pièce.
          if (spaceDown || e.button === 1) {
            e.stopPropagation();
            e.preventDefault();
            startPan(e);
          }
        }}
        onPointerDown={(e) => startPan(e)}
        role="application"
        aria-label="Paillasse de laboratoire"
      >
        <defs>
          <pattern id="grid" width={40} height={40} patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="var(--bench-grid)" strokeWidth={1} />
          </pattern>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={8} />
          </filter>
        </defs>
        <rect x={-BENCH_W} y={-BENCH_H} width={3 * BENCH_W} height={3 * BENCH_H} fill="url(#grid)" />

        {[...parts.filter((p) => p.type === 'plaque'), ...parts.filter((p) => p.type !== 'plaque')].map((p) => {
          const sel = selection?.kind === 'part' && selection.id === p.id;
          const spec = PART_SPECS[p.type];
          const sliding = anim?.kind === 'part' && anim.id === p.id;
          return (
            <g key={p.id} transform={`translate(${p.x} ${p.y}) rotate(${p.rotation})`}>
              <g
                key={sliding ? `slide-${anim.seq}` : 'still'}
                className={sliding ? 'assist-slide' : undefined}
                style={sliding ? ({ '--dx': `${anim.dx}px`, '--dy': `${anim.dy}px`, '--dur': `${animMs}ms` } as CSSProperties) : undefined}
              >
              <g onPointerDown={(e) => startDrag(e, p)} style={{ cursor: drag?.id === p.id ? 'grabbing' : 'grab' }}>
                {blinkPart === p.id && (
                  <rect
                    className="assist-blink"
                    x={-spec.width / 2 - 10}
                    y={-spec.height / 2 - 10}
                    width={spec.width + 20}
                    height={spec.height + 20}
                    rx={12}
                    fill="none"
                    stroke={assist?.kind === 'remove-part' ? 'var(--danger)' : 'var(--accent-2)'}
                    strokeWidth={3}
                  />
                )}
                {sel && (
                  <rect
                    x={-spec.width / 2 - 6}
                    y={-spec.height / 2 - 6}
                    width={spec.width + 12}
                    height={spec.height + 12}
                    rx={10}
                    fill="none"
                    stroke="var(--accent)"
                    strokeDasharray="6 4"
                    strokeWidth={2}
                  />
                )}
                {p.type === 'resistor' && valuesOn && <title>{resistorTooltip(p.nominal)}</title>}
                <PartGraphic
                  part={p}
                  reading={sim.readings.get(p.id)}
                  solution={sim.solution}
                  onSliderDown={(e) => {
                    e.stopPropagation();
                    actions.select({ kind: 'part', id: p.id });
                    const st = useBenchStore.getState();
                    sliderBefore.current = { parts: st.parts, cables: st.cables };
                    setSlider(p.id);
                    svgRef.current?.setPointerCapture(e.pointerId);
                  }}
                />
              </g>
              </g>
            </g>
          );
        })}

        {/* Aide au montage : emplacement du composant à poser */}
        {assist?.kind === 'place' &&
          (() => {
            const spec = PART_SPECS[assist.part.type];
            return (
              <g transform={`translate(${assist.part.x} ${assist.part.y}) rotate(${assist.part.rotation})`} pointerEvents="none" className="assist-blink">
                <rect x={-spec.width / 2} y={-spec.height / 2} width={spec.width} height={spec.height} rx={8} fill="rgba(255,203,107,0.12)" stroke="var(--accent-2)" strokeWidth={2.5} strokeDasharray="8 5" />
                <text y={4} fontSize={13} fontWeight={700} textAnchor="middle" fill="var(--accent-2)" transform={`rotate(${-assist.part.rotation})`}>
                  {assist.ref === '#plaque' ? 'Plaque' : assist.ref}
                </text>
              </g>
            );
          })()}

        {/* Survol d'une borne : composants reliés à ce nœud */}
        {hoverClass &&
          parts
            .filter((p) => p.type !== 'plaque' && (nodes.members.get(hoverClass) ?? []).some((k) => k.startsWith(`${p.id}.`)))
            .map((p) => {
              const spec = PART_SPECS[p.type];
              return (
                <rect
                  key={`hov-${p.id}`}
                  transform={`translate(${p.x} ${p.y}) rotate(${p.rotation})`}
                  x={-spec.width / 2 - 8}
                  y={-spec.height / 2 - 8}
                  width={spec.width + 16}
                  height={spec.height + 16}
                  rx={10}
                  fill="none"
                  stroke={hoverColor ?? undefined}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  pointerEvents="none"
                />
              );
            })}

        {/* Câbles au-dessus des pièces */}
        {cables.map((c: Cable) => {
          if (c.contact) return null;
          const a = terminalXY(parts, c.from);
          const b = terminalXY(parts, c.to);
          if (!a || !b) return null;
          const sel = selection?.kind === 'cable' && selection.id === c.id;
          const d = cablePath(a, b);
          const tracing = anim?.kind === 'cable' && anim.id === c.id;
          const traceKey = tracing ? `trace-${anim.seq}` : 'still';
          const traceProps = tracing ? { pathLength: 1, className: 'assist-trace', style: { '--dur': `${animMs}ms` } as CSSProperties } : {};
          return (
            <g
              key={c.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                actions.select({ kind: 'cable', id: c.id });
              }}
              style={{ cursor: 'pointer' }}
            >
              <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
              {(() => {
                const tint = nodeTint(`${c.from.partId}.${c.from.terminal}`);
                const strong = hoverClass !== null && nodes.classOf(`${c.from.partId}.${c.from.terminal}`) === hoverClass;
                return tint ? <path d={d} fill="none" stroke={tint} strokeWidth={strong ? 14 : 11} opacity={strong ? 0.85 : 0.55} pointerEvents="none" /> : null;
              })()}
              {sel && <path d={d} fill="none" stroke="var(--accent)" strokeWidth={9} opacity={0.6} />}
              {blinkCable === c.id && <path className="assist-blink" d={d} fill="none" stroke="var(--danger)" strokeWidth={12} opacity={0.8} />}
              <path key={`s-${traceKey}`} d={d} fill="none" stroke="#0007" strokeWidth={6} {...traceProps} />
              <path key={`c-${traceKey}`} d={d} fill="none" stroke={CABLE_HEX[c.color]} strokeWidth={4} strokeLinecap="round" {...traceProps} />
            </g>
          );
        })}

        {/* Bornes */}
        {[...parts.filter((p) => plugged.has(p.id)), ...parts.filter((p) => !plugged.has(p.id))].map((p) =>
          PART_SPECS[p.type].terminals.map((t) => {
            const pos = terminalPosition(p, t);
            const isPending = pending?.partId === p.id && pending.terminal === t.id;
            const key = `${p.id}.${t.id}`;
            const aimed = dropTarget === key || (!wiring && hover?.terminal === key);
            return (
              <g
                key={key}
                data-term={`${p.id}|${t.id}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const hadPending = useBenchStore.getState().pending !== null;
                  actions.clickTerminal({ partId: p.id, terminal: t.id });
                  setPointer(toLocal(e.clientX, e.clientY));
                  // Premier appui : on peut aussi glisser jusqu'à la seconde borne.
                  if (!hadPending) {
                    wire.current = { pointerId: e.pointerId, cx: e.clientX, cy: e.clientY, moved: false };
                    svgRef.current?.setPointerCapture(e.pointerId);
                  }
                }}
                onPointerEnter={() => {
                  const key = `${p.id}.${t.id}`;
                  setHover({ terminal: key, node: nodes.schemaNode.get(nodes.classOf(key)) ?? null });
                }}
                onPointerLeave={() => setHover(null)}
                style={{ cursor: 'crosshair' }}
              >
                <circle cx={pos.x} cy={pos.y} r={hitR} fill="transparent" />
                {aimed && <circle className="terminal-halo" cx={pos.x} cy={pos.y} r={13} fill="rgba(255,203,107,0.22)" stroke="var(--accent-2)" strokeWidth={2.5} pointerEvents="none" />}
                {(() => {
                  const tint = nodeTint(`${p.id}.${t.id}`);
                  const strong = hoverClass !== null && nodes.classOf(`${p.id}.${t.id}`) === hoverClass;
                  return tint ? (
                    <circle cx={pos.x} cy={pos.y} r={strong ? 14 : 11.5} fill={strong ? tint : 'none'} fillOpacity={0.35} stroke={tint} strokeWidth={3} pointerEvents="none" />
                  ) : null;
                })()}
                {blinkTerminals.has(`${p.id}.${t.id}`) && (
                  <circle className="assist-blink" cx={pos.x} cy={pos.y} r={15} fill="rgba(255,203,107,0.25)" stroke="var(--accent-2)" strokeWidth={3} pointerEvents="none" />
                )}
                <circle cx={pos.x} cy={pos.y} r={7.5} fill={TERMINAL_HEX[t.color]} stroke={isPending ? '#ffcb6b' : '#d9d9d9'} strokeWidth={isPending ? 3 : 1.5} />
                <circle cx={pos.x} cy={pos.y} r={2.5} fill="#000" />
                {t.label && (
                  <text x={pos.x} y={pos.y + 21} fontSize={10} fill="#dfe6e0" textAnchor="middle" pointerEvents="none">
                    {t.label}
                  </text>
                )}
              </g>
            );
          }),
        )}

        {/* Résistance au-dessus de la plaque : bornes où elle va s'enclencher */}
        {dropSlot &&
          [dropSlot.ha, dropSlot.hb].map((h) => {
            const pos = terminalXY(parts, { partId: dropSlot.plateId, terminal: h });
            return pos && <circle key={h} cx={pos.x} cy={pos.y} r={14} fill="none" stroke="var(--accent-2)" strokeWidth={4} pointerEvents="none" />;
          })}

        {pendingXY && pointer && (
          <path
            d={cablePath(pendingXY, pointer)}
            fill="none"
            stroke={CABLE_HEX[pendingColor]}
            strokeWidth={wiring ? 4 : 3}
            strokeDasharray={wiring ? undefined : '8 6'}
            strokeLinecap="round"
            pointerEvents="none"
          />
        )}
      </svg>

      {parts.length === 0 && (
        <div className="bench-empty">
          <div>
            Paillasse vide.
            <br />
            Glisse du matériel depuis l’armoire, puis clique sur une borne et sur une autre pour tirer un câble.
          </div>
        </div>
      )}

      <div className="bench-toolbar">
        <button className="small" onClick={() => useUiStore.getState().setView3d(true)} title="Voir le montage en 3D, comme sur une vraie table de labo">
          ◈ Vue 3D
        </button>
        <button
          className={`small${showNodes ? ' active' : ''}`}
          aria-pressed={showNodes}
          onClick={() => useUiStore.getState().setShowNodes(!showNodes)}
          title="Colore chaque nœud du montage (bornes reliées entre elles), avec la même couleur sur le schéma"
        >
          {showNodes ? '● Nœuds affichés' : '○ Voir les nœuds'}
        </button>
        <CableChoice />
        <span className="pill muted kbd-hints">
          <span className="kbd">R</span> rotation · <span className="kbd">Suppr</span> ranger · <span className="kbd">Échap</span> annuler ·{' '}
          <span className="kbd">Ctrl+Z</span> / <span className="kbd">Ctrl+Y</span>
        </span>
        <span style={{ flex: 1 }} />
        <span className="pill">
          <button className="small" onClick={() => zoomBy(1 / ZOOM_STEP)} aria-label="Dézoomer" title="Dézoomer (ou molette)">
            −
          </button>
          <span className="zoom-value">{Math.round(zoom * 100)} %</span>
          <button className="small" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Zoomer" title="Zoomer (ou molette)">
            +
          </button>
        </span>
        <button className="small" onClick={recenter} title="Ajuste la vue pour voir tout le montage. Glisse sur le fond (ou Espace + glisser) pour déplacer la vue.">
          ⌖ Recentrer
        </button>
        <HistoryButtons />
      </div>

      {/* Messages d'état en surimpression : la barre d'outils ne bouge pas quand ils apparaissent. */}
      <div className="bench-status" aria-live="polite">
        <StatusPills />
      </div>
    </div>
  );
}
