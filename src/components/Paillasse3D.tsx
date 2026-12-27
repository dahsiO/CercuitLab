import { worthZoom } from './bench3d/placement';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BenchPart } from '../engine/bench';
import { PART_SPECS, type PartType } from '../engine/catalog';
import { manipEquipment, resistorTooltip } from '../engine/equipment';
import { useAssistStore } from '../store/assistStore';
import { defaultPart, isRealistic, useBenchStore } from '../store/benchStore';
import { useCompetenceStore } from '../store/competenceStore';
import { currentLab, currentManip, useExperimentStore } from '../store/experimentStore';
import { useUiStore } from '../store/uiStore';
import { DRAG_MIME } from './Armoire';
import { BenchGoTo, BenchPanel3D } from './BenchPanel3D';
import { CableChoice, HistoryButtons, StatusPills } from './BenchTools';
import { setBenchCenter } from './benchView';
import { isPayload } from './dragPayload';
import type { HoverInfo } from './bench3d/interaction';
import { BenchScene, type TerminalMark, type ViewId } from './bench3d/scene';
import { DRAWERS, stockKey, type StockItem } from './bench3d/stock';
import { useBenchKeys } from './useBenchKeys';
import { useBenchNodes } from './useBenchNodes';

/** Texte de l'étiquette qui suit le pointeur. */
function hoverText(h: HoverInfo): string {
  if (h.control) return h.control;
  if (h.terminal) {
    const { partId, terminal } = h.terminal;
    const part = useBenchStore.getState().parts.find((p) => p.id === partId);
    const t = part && PART_SPECS[part.type].terminals.find((q) => q.id === terminal);
    return part ? `${PART_SPECS[part.type].name}${t?.label ? ` · borne ${t.label}` : ''}` : '';
  }
  if (h.item) {
    // Comme dans l'armoire 2D : la valeur n'est donnée que si le joueur a demandé à la voir.
    if (h.item.type !== 'resistor' || h.item.nominal === undefined) return PART_SPECS[h.item.type].name;
    return useCompetenceStore.getState().showValues && !isRealistic() ? resistorTooltip(h.item.nominal) : 'Résistance (lis son code couleur)';
  }
  return '';
}

/** Paillasse en 3D : même store que la vue 2D. Tout le montage peut s'y faire, du tiroir au dernier câble. */
export default function Paillasse3D() {
  const boxRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BenchScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawer, setDrawer] = useState(-1);
  const parts = useBenchStore((s) => s.parts);
  const cables = useBenchStore((s) => s.cables);
  const sim = useBenchStore((s) => s.sim);
  const selected = useBenchStore((s) => s.selection);
  const pending = useBenchStore((s) => s.pending);
  const setView3d = useUiStore((s) => s.setView3d);
  const labId = useExperimentStore((s) => s.labId);
  const manipIndex = useExperimentStore((s) => s.manipIndex);
  const lab = currentLab();
  const manip = currentManip();
  const showNodesPref = useUiStore((s) => s.showNodes);
  const showNodes = showNodesPref ?? lab?.showNodes === true;
  const hover = useUiStore((s) => s.hover);
  const nodes = useBenchNodes(parts, cables, manip);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const assist = useAssistStore((s) => ((s.mode === 'step' && !s.stepDone) || s.mode === 'auto' ? s.step : null));
  useBenchKeys();

  useEffect(() => {
    const host = boxRef.current;
    if (!host) return;
    const onHover = (h: HoverInfo | null) => {
      const tip = tipRef.current;
      const label = h ? hoverText(h) : '';
      if (tip) {
        tip.hidden = label === '';
        tip.textContent = label;
        if (h) {
          // Près du bord droit, l'étiquette passe à gauche du pointeur.
          const x = h.x + 14 + tip.offsetWidth > host.clientWidth - 250 ? h.x - 14 - tip.offsetWidth : h.x + 14;
          tip.style.transform = `translate(${Math.round(Math.max(4, x))}px, ${Math.round(h.y + 16)}px)`;
        }
      }
      const ui = useUiStore.getState();
      const key = h?.terminal ? `${h.terminal.partId}.${h.terminal.terminal}` : null;
      if ((ui.hover?.terminal ?? null) === key) return;
      ui.setHover(key ? { terminal: key, node: nodesRef.current.schemaNode.get(nodesRef.current.classOf(key)) ?? null } : null);
    };
    const sample = (item: StockItem): BenchPart => defaultPart(item.type, `stock-${stockKey(item.type, item.nominal)}`, 0, 0, { nominal: item.nominal });
    try {
      sceneRef.current = new BenchScene(host, { hover: onHover, center: setBenchCenter, drawer: setDrawer, sample });
    } catch {
      setFailed(true);
      return;
    }
    if (import.meta.env.DEV) Object.assign(window, { bench3d: sceneRef.current });
    // L'aide au montage place le matériel sur la table 3D.
    useAssistStore.setState({ benchView: { width: 1200, height: 740 } });
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
      useUiStore.getState().setHover(null);
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.update({ parts, cables, sim, selected });
  }, [parts, cables, sim, selected]);

  // Câble en attente : il suit le pointeur ; il disparaît dès qu'il est terminé ou annulé.
  useEffect(() => {
    sceneRef.current?.input.preview();
  }, [pending]);

  // Repères : nœuds colorés, borne survolée ou en attente, aide au montage.
  useEffect(() => {
    const marks = new Map<string, TerminalMark>();
    const mark = (partId: string, terminal: string, color: string, o: Partial<TerminalMark> = {}) => marks.set(`${partId}.${terminal}`, { ref: { partId, terminal }, color, ...o });
    const hovered = hover ? nodes.classOf(hover.terminal) : null;
    for (const p of parts) {
      for (const t of PART_SPECS[p.type].terminals) {
        const key = `${p.id}.${t.id}`;
        const cls = nodes.classOf(key);
        const color = nodes.color.get(cls);
        if (cls === hovered) mark(p.id, t.id, color ?? '#ffcb6b', { strong: true });
        else if (showNodes && color) mark(p.id, t.id, color);
      }
    }
    if (pending) mark(pending.partId, pending.terminal, '#ffcb6b', { strong: true });
    if (assist?.kind === 'cable') for (const r of [assist.from, assist.to]) mark(r.partId, r.terminal, '#ffb030', { strong: true, blink: true });
    const cableId = assist?.kind === 'remove-cable' ? assist.cableId : assist?.kind === 'improve' && 'cableId' in assist.improvement ? assist.improvement.cableId : null;
    const partId = assist && 'partId' in assist ? assist.partId : null;
    sceneRef.current?.setMarks({
      terminals: [...marks.values()],
      place: assist?.kind === 'place' ? assist.part : null,
      alert: cableId ? { kind: 'cable', id: cableId } : partId ? { kind: 'part', id: partId } : null,
    });
  }, [parts, nodes, hover, showNodes, pending, assist]);

  // Tiroirs : contour orange du matériel conseillé, ou de celui que l'aide demande.
  const suggested = useMemo(() => {
    const need = lab ? manipEquipment(lab, currentManip()) : null;
    return new Set<string>(need ? [...[...need.types].filter((t) => t !== 'resistor'), ...[...need.resistors].map((v) => stockKey('resistor', v))] : []);
  }, [lab, labId, manipIndex]);
  const target = assist?.kind === 'place' ? stockKey(assist.part.type, assist.part.nominal) : null;
  useEffect(() => {
    sceneRef.current?.setStockMarks(suggested, target);
  }, [suggested, target]);

  const goto = (id: ViewId, label: string, title: string) => (
    <button
      className="small"
      onClick={() => {
        sceneRef.current?.openDrawer(-1);
        sceneRef.current?.view(id);
      }}
      disabled={(id === 'supply' || id === 'meter') && BenchScene.targets(parts, id).length === 0}
      title={title}
    >
      {label}
    </button>
  );

  const zoomOn = (id: string) => {
    const p = parts.find((q) => q.id === id);
    if (!p) return;
    // Rien à voir de près sur une résistance ou une lampe : on la montre sur la table.
    if (worthZoom(p.type)) sceneRef.current?.focus(p);
    else sceneRef.current?.view('table');
  };

  return (
    <div
      className="paillasse paillasse-3d"
      ref={boxRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        let payload: unknown = null;
        try {
          payload = JSON.parse(e.dataTransfer.getData(DRAG_MIME));
        } catch {
          return;
        }
        const at = sceneRef.current?.tablePoint(e.clientX, e.clientY);
        if (!isPayload(payload) || !at) return;
        const bench = useBenchStore.getState();
        const round = (v: number) => Math.round(v / 10) * 10;
        bench.snapPart(bench.addPart(payload.type as PartType, round(at.x), round(at.y), { nominal: payload.nominal }));
      }}
    >
      {failed && (
        <div className="bench-empty">
          <div>La 3D n’est pas disponible sur cet appareil (WebGL). Repasse en vue 2D.</div>
        </div>
      )}
      <div className="bench-tip" ref={tipRef} hidden />
      <div className="bench-toolbar">
        <button className="small" onClick={() => setView3d(false)} title="Passer à la vue 2D (même montage)">
          ▦ Vue 2D
        </button>
        <span className="pill">
          Tiroirs :
          {DRAWERS.map((d, i) => (
            <button key={d.short} className={`small${drawer === i ? ' active' : ''}`} aria-pressed={drawer === i} onClick={() => sceneRef.current?.toggleDrawer(i)} title="Ouvrir ce tiroir, puis cliquer sur un objet pour le poser sur la table">
              {d.short}
            </button>
          ))}
        </span>
        <span className="pill">
          Vue :{goto('table', 'Table', 'Voir tout le montage')}
          {goto('top', 'Dessus', 'Voir la table d’en haut : toutes les bornes sont visibles, pratique pour câbler')}
          {goto('supply', 'Alimentation', 'S’approcher de la source')}
          {goto('meter', 'Mesures', 'S’approcher d’un appareil de mesure (clique encore pour le suivant)')}
          {goto('poster', 'Code couleurs', 'Lire l’affiche du code couleur')}
        </span>
        <CableChoice />
        <button
          className={`small${showNodes ? ' active' : ''}`}
          aria-pressed={showNodes}
          onClick={() => useUiStore.getState().setShowNodes(!showNodes)}
          title="Colore chaque nœud du montage (bornes reliées entre elles), avec la même couleur sur le schéma"
        >
          {showNodes ? '● Nœuds' : '○ Nœuds'}
        </button>
        <HistoryButtons />
      </div>
      <BenchPanel3D onZoom={zoomOn} />
      {!pending && drawer < 0 && selected?.kind === 'part' && <BenchGoTo onZoom={zoomOn} onTable={() => sceneRef.current?.view('table')} />}
      <div className="bench-pad" role="group" aria-label="Déplacer la vue">
        {(
          [
            ['⟲', 'Tourner la vue à gauche', { turn: -0.4 }],
            ['▲', 'Vue vers le fond', { up: 1 }],
            ['⟳', 'Tourner la vue à droite', { turn: 0.4 }],
            ['◀', 'Vue à gauche', { right: -1 }],
            ['▼', 'Vue vers l’avant', { up: -1 }],
            ['▶', 'Vue à droite', { right: 1 }],
            ['−', 'Reculer', { zoom: 1.35 }],
            ['⌂', 'Voir toute la table', null],
            ['+', 'S’approcher', { zoom: 0.74 }],
          ] as const
        ).map(([icon, label, move]) => (
          <button key={icon} aria-label={label} title={label} onClick={() => {
              const s = sceneRef.current;
              if (move) s?.nudge(move);
              else {
                s?.openDrawer(-1);
                s?.view('table');
              }
            }}>
            {icon}
          </button>
        ))}
      </div>
      <div className="bench-status" aria-live="polite">
        <StatusPills />
        {!pending && (drawer >= 0 || selected?.kind !== 'part') && (
          <span className="pill muted">
            {drawer >= 0
              ? 'Clique sur un objet : il se pose sur la table · ⌂ pour revenir à la table'
              : 'Clique sur un appareil pour le voir de près · sur deux bornes pour tirer un câble · glisse pour déplacer · à côté pour revenir'}
          </span>
        )}
      </div>
    </div>
  );
}
