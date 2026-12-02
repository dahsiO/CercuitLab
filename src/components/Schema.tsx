/**
 * Schéma électrique dessiné à partir du JSON du labo, dans le style des
 * figures du cours (annexe A) : résistances en zigzag, sources à cercle avec
 * « + » et « − », symbole de masse, flèches de courant sur les fils.
 * Symboles : source DC, pile, résistance, potentiomètre, lampe, ampèremètre,
 * voltmètre, interrupteur, masse.
 */

import { useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { drawingNodes } from '../engine/nodes';
import type { Point, Schema as SchemaT, SchemaComponent, SchemaSymbol } from '../engine/experiment';

const INK = '#1d1b17';
/** Marge à droite avant la première mesure (étiquettes des composants verticaux au bord). */
const SCHEMA_RIGHT_MARGIN = 60;
/** Marge autour du contenu réel (traits, étiquettes, flèches). */
const SCHEMA_PAD = 6;

type Box = { x: number; y: number; w: number; h: number };

/** viewBox qui contient le dessin nominal ET tout ce qui est réellement dessiné (étiquettes comprises). */
export function schemaViewBox(width: number, height: number, content: Box | null): Box {
  if (!content) return { x: 0, y: 0, w: width + SCHEMA_RIGHT_MARGIN, h: height };
  const x0 = Math.min(0, content.x - SCHEMA_PAD);
  const y0 = Math.min(0, content.y - SCHEMA_PAD);
  const x1 = Math.max(width, content.x + content.w + SCHEMA_PAD);
  const y1 = Math.max(height, content.y + content.h + SCHEMA_PAD);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const DIR_ANGLE = { right: 0, down: 90, left: 180, up: 270 } as const;

/** « i1 » → i avec l'indice 1 ; « UAB » reste tel quel. */
function subscripted(text: string): ReactNode {
  const m = /^([a-zA-Z])(\d+)$/.exec(text);
  if (!m) return text;
  return (
    <>
      <tspan fontStyle="italic">{m[1]}</tspan>
      <tspan fontSize="0.72em" dy="0.32em">
        {m[2]}
      </tspan>
    </>
  );
}

/** Zigzag de résistance entre −w/2 et +w/2 (6 pointes, comme dans le cours). */
function zigzag(w: number, h: number): string {
  const n = 6;
  const step = w / n;
  let d = `M ${-w / 2} 0`;
  for (let k = 0; k < n; k++) {
    const x = -w / 2 + step * (k + 0.5);
    d += ` L ${x} ${k % 2 === 0 ? -h : h}`;
  }
  return `${d} L ${w / 2} 0`;
}

function Symbol({ sym, comp, others, cours }: { sym: SchemaSymbol; comp: SchemaComponent; others: SchemaSymbol[]; cours: boolean }) {
  const [x1, y1] = sym.from;
  const [x2, y2] = sym.to;
  const L = Math.hypot(x2 - x1, y2 - y1);
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const body =
    comp.type === 'resistor' || comp.type === 'potentiometer'
      ? Math.min(22, L / 2)
      : comp.type === 'battery'
        ? 6
        : comp.type === 'switch'
          ? 18
          : 15;
  const vertical = Math.abs(x2 - x1) < Math.abs(y2 - y1);
  const upright = (text: string, size = 15) => (
    <g transform={`rotate(${-ang})`}>
      <text x={0} y={0} fontSize={size} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={INK}>
        {text}
      </text>
    </g>
  );

  let shape: ReactElement;
  switch (comp.type) {
    case 'resistor':
    case 'potentiometer':
      shape = <path d={zigzag(2 * body, 6)} fill="none" stroke={INK} strokeWidth={1.6} strokeLinejoin="miter" />;
      break;
    case 'bulb':
      shape = (
        <g>
          <circle r={14} fill="#fff" stroke={INK} strokeWidth={1.6} />
          <path d="M -10 -10 L 10 10 M 10 -10 L -10 10" stroke={INK} strokeWidth={1.4} />
        </g>
      );
      break;
    case 'ammeter':
    case 'voltmeter':
      shape = (
        <g>
          <circle r={14} fill="#fff" stroke={INK} strokeWidth={1.6} />
          {upright(comp.type === 'ammeter' ? 'A' : 'V')}
        </g>
      );
      break;
    case 'dc-source':
      // Cercle avec « + » du côté de `from` et « − » de l'autre, tournés avec le symbole (comme dans le cours).
      shape = (
        <g>
          <circle r={body} fill="#fff" stroke={INK} strokeWidth={1.6} />
          <path d={`M ${-body / 2 - 4} 0 L ${-body / 2 + 4} 0 M ${-body / 2} -4 L ${-body / 2} 4`} stroke={INK} strokeWidth={1.4} />
          <path d={`M ${body / 2} -4 L ${body / 2} 4`} stroke={INK} strokeWidth={1.4} />
        </g>
      );
      break;
    case 'battery':
      shape = (
        <g>
          <line x1={-5} y1={-14} x2={-5} y2={14} stroke={INK} strokeWidth={2} />
          <line x1={5} y1={-7} x2={5} y2={7} stroke={INK} strokeWidth={5} />
        </g>
      );
      break;
    case 'switch':
      shape = (
        <g>
          <circle cx={-18} r={2.5} fill={INK} />
          <circle cx={18} r={2.5} fill={INK} />
          <line x1={-18} y1={0} x2={15} y2={-13} stroke={INK} strokeWidth={2} />
        </g>
      );
      break;
  }

  const label = comp.label ?? null;
  let labelEl: ReactElement | null = null;
  if (label && sym.labelAt) {
    const [lx, ly] = sym.labelAt;
    labelEl = (
      <text
        x={lx}
        y={ly}
        fontSize={12}
        textAnchor={sym.labelAnchor ?? 'middle'}
        dominantBaseline="central"
        fill={INK}
        transform={sym.labelRotate ? `rotate(${sym.labelRotate} ${lx} ${ly})` : undefined}
      >
        {label}
      </text>
    );
  } else if (label) {
    // Étiquette décalée perpendiculairement au symbole, du côté libre.
    const blockedRight =
      (sym.wiper !== undefined && sym.wiper[0] > mx) ||
      others.some((o) => {
        const ox = (o.from[0] + o.to[0]) / 2;
        const oy = (o.from[1] + o.to[1]) / 2;
        return o !== sym && ox > mx + 5 && ox < mx + 130 && Math.abs(oy - my) < 45;
      });
    const blockedAbove = sym.wiper !== undefined && sym.wiper[1] < my;
    const off = vertical ? { dx: blockedRight ? -26 : 26, dy: 0 } : { dx: 0, dy: blockedAbove ? 26 : -24 };
    const anchor = vertical ? (blockedRight ? 'end' : 'start') : 'middle';
    labelEl = (
      <text x={mx + off.dx} y={my + off.dy} fontSize={12} textAnchor={anchor} dominantBaseline="central" fill="#3b3326" fontWeight={600}>
        {label}
      </text>
    );
  }

  return (
    <g>
      <g transform={`translate(${mx} ${my}) rotate(${ang})`}>
        <line x1={-L / 2} y1={0} x2={-body} y2={0} stroke={INK} strokeWidth={1.6} />
        <line x1={body} y1={0} x2={L / 2} y2={0} stroke={INK} strokeWidth={1.6} />
        {shape}
      </g>
      {comp.type === 'battery' && !cours ? (
        <text x={x1 + (vertical ? -14 : 0)} y={y1 + (vertical ? 4 : -10)} fontSize={13} fontWeight={700} fill="#b3261e" textAnchor="middle">
          +
        </text>
      ) : null}
      {sym.wiper && comp.type === 'potentiometer' && (
        <g>
          <line x1={sym.wiper[0]} y1={sym.wiper[1]} x2={mx} y2={my + (sym.wiper[1] < my ? -10 : 10) * (vertical ? 0 : 1)} stroke={INK} strokeWidth={1.6} />
          <circle cx={sym.wiper[0]} cy={sym.wiper[1]} r={2.5} fill={INK} />
          <path d={arrowHead(sym.wiper, [mx, my + (vertical ? 0 : sym.wiper[1] < my ? -10 : 10)])} fill={INK} />
        </g>
      )}
      {labelEl}
    </g>
  );
}

function arrowHead(from: Point, to: Point): string {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const s = 7;
  const p1 = [to[0] - s * Math.cos(a - 0.4), to[1] - s * Math.sin(a - 0.4)];
  const p2 = [to[0] - s * Math.cos(a + 0.4), to[1] - s * Math.sin(a + 0.4)];
  return `M ${to[0]} ${to[1]} L ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} Z`;
}

/** Symbole de masse (trois traits), orienté par `angle` (0 = vers le bas). */
function Ground({ x, y, angle }: { x: number; y: number; angle: number }) {
  return (
    <g stroke={INK} strokeWidth={1.4} transform={`rotate(${angle} ${x} ${y})`}>
      <line x1={x} y1={y} x2={x} y2={y + 10} />
      <line x1={x - 9} y1={y + 10} x2={x + 9} y2={y + 10} />
      <line x1={x - 6} y1={y + 14} x2={x + 6} y2={y + 14} />
      <line x1={x - 3} y1={y + 18} x2={x + 3} y2={y + 18} />
    </g>
  );
}

/** Nœuds mis en couleur sur le schéma : tous (« Voir les nœuds ») et/ou celui de la borne survolée. */
export interface SchemaNodeOverlay {
  colors?: Map<string, string>;
  focus?: { node: string; color: string } | null;
}

export function Schema({ schema, overlay }: { schema: SchemaT; overlay?: SchemaNodeOverlay }) {
  const d = schema.drawing;
  const geometry = useMemo(() => drawingNodes(schema), [schema]);
  const contentRef = useRef<SVGGElement>(null);
  const [content, setContent] = useState<Box | null>(null);
  // Mesure du contenu après rendu : aucune étiquette (ex. « 1000 Ω » au bord droit) n'est coupée.
  useLayoutEffect(() => {
    const g = contentRef.current;
    if (!g || typeof g.getBBox !== 'function') return;
    try {
      const b = g.getBBox();
      const next = { x: b.x, y: b.y, w: b.width, h: b.height };
      setContent((prev) => (prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h ? prev : next));
    } catch {
      // getBBox indisponible (SVG non affiché) : on garde la marge par défaut.
    }
  });
  if (!d) return null;
  const cours = d.style === 'cours';
  const byId = new Map(schema.components.map((c) => [c.id, c]));
  const vb = schemaViewBox(d.width, d.height, content);
  return (
    <div className="schema-box">
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} width="100%" role="img" aria-label="Schéma du circuit" data-content-box={content ? `${content.x} ${content.y} ${content.w} ${content.h}` : undefined}>
        <g ref={contentRef}>
        {overlay &&
          [...geometry].map(([node, g]) => {
            const focused = overlay.focus?.node === node;
            const color = focused ? overlay.focus?.color : overlay.colors?.get(node);
            if (!color) return null;
            return (
              <g key={`node-${node}`} opacity={focused ? 0.85 : 0.45} pointerEvents="none">
                {g.wires.map((w, i) => (
                  <polyline key={i} points={w.join(' ')} fill="none" stroke={color} strokeWidth={focused ? 9 : 7} strokeLinejoin="round" strokeLinecap="round" />
                ))}
                {g.points.map(([x, y], i) => (
                  <circle key={`p${i}`} cx={x} cy={y} r={focused ? 7 : 5.5} fill={color} />
                ))}
                {g.labels.map(([x, y], i) => (
                  <circle key={`l${i}`} cx={x} cy={y} r={11} fill={color} />
                ))}
              </g>
            );
          })}
        {d.wires.map((w, i) => (
          <polyline key={i} points={w.join(' ')} fill="none" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
        ))}
        {d.symbols.map((s) => {
          const comp = byId.get(s.ref);
          return comp ? <Symbol key={s.ref} sym={s} comp={comp} others={d.symbols} cours={cours} /> : null;
        })}
        {(d.dots ?? []).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={4} fill={INK} />
        ))}
        {(d.grounds ?? []).map((g, i) => (
          <Ground key={i} x={g[0]} y={g[1]} angle={g.length > 2 ? (g as [number, number, number])[2] : 0} />
        ))}
        {(d.arrows ?? []).map((a, i) => {
          const [x, y] = a.at;
          const deg = typeof a.dir === 'number' ? a.dir : DIR_ANGLE[a.dir];
          const rad = (deg * Math.PI) / 180;
          const ux = Math.cos(rad);
          const uy = Math.sin(rad);
          // Petit triangle plein posé sur le fil, pointe dans le sens du courant.
          const tip: Point = [x + 5 * ux, y + 5 * uy];
          const back: Point = [x - 5 * ux, y - 5 * uy];
          const p1: Point = [back[0] - 4 * uy, back[1] + 4 * ux];
          const p2: Point = [back[0] + 4 * uy, back[1] - 4 * ux];
          const horizontal = Math.abs(uy) < 0.3;
          const [lx, ly] = a.labelAt ?? [x + (horizontal ? 0 : 14), y + (horizontal ? -12 : 0)];
          return (
            <g key={`arrow-${i}`}>
              <path d={`M ${tip[0]} ${tip[1]} L ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} Z`} fill={cours ? INK : '#1f5fbf'} />
              <text
                x={lx}
                y={ly}
                fontSize={13}
                fill={cours ? INK : '#1f5fbf'}
                textAnchor={a.labelAt || horizontal ? 'middle' : 'start'}
                dominantBaseline="central"
              >
                {subscripted(a.label)}
              </text>
            </g>
          );
        })}
        {(d.labels ?? []).map((l, i) => (
          <text key={i} x={l.at[0]} y={l.at[1]} fontSize={14} fontWeight={800} fill="#7a2c12" textAnchor="middle" dominantBaseline="central">
            {l.text}
          </text>
        ))}
        </g>
      </svg>
    </div>
  );
}
