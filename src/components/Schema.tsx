/**
 * Schéma électrique normalisé dessiné à partir du JSON du labo.
 * Symboles : source DC, pile, résistance, potentiomètre, lampe, ampèremètre,
 * voltmètre, interrupteur, terre.
 */

import type { ReactElement } from 'react';
import type { Schema as SchemaT, SchemaComponent, SchemaSymbol } from '../engine/experiment';

const INK = '#1d1b17';

function fmtValue(c: SchemaComponent): string | null {
  return c.label ?? null;
}

function Symbol({ sym, comp, others }: { sym: SchemaSymbol; comp: SchemaComponent; others: SchemaSymbol[] }) {
  const [x1, y1] = sym.from;
  const [x2, y2] = sym.to;
  const L = Math.hypot(x2 - x1, y2 - y1);
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const body = comp.type === 'resistor' || comp.type === 'potentiometer' ? 22 : comp.type === 'battery' ? 6 : comp.type === 'switch' ? 18 : 14;
  const vertical = Math.abs(x2 - x1) < Math.abs(y2 - y1);
  const upright = (text: string, dx: number, dy: number, size = 12, weight = 600) => (
    <g transform={`rotate(${-ang})`}>
      <text x={dx} y={dy} fontSize={size} fontWeight={weight} textAnchor="middle" dominantBaseline="central" fill={INK}>
        {text}
      </text>
    </g>
  );

  let shape: ReactElement;
  switch (comp.type) {
    case 'resistor':
    case 'potentiometer':
      shape = <rect x={-22} y={-8} width={44} height={16} fill="#fff" stroke={INK} strokeWidth={2} />;
      break;
    case 'bulb':
      shape = (
        <g>
          <circle r={14} fill="#fff" stroke={INK} strokeWidth={2} />
          <path d="M -10 -10 L 10 10 M 10 -10 L -10 10" stroke={INK} strokeWidth={1.6} />
        </g>
      );
      break;
    case 'ammeter':
    case 'voltmeter':
      shape = (
        <g>
          <circle r={14} fill="#fff" stroke={INK} strokeWidth={2} />
          {upright(comp.type === 'ammeter' ? 'A' : 'V', 0, 0, 15, 700)}
        </g>
      );
      break;
    case 'dc-source':
      shape = (
        <g>
          <circle r={14} fill="#fff" stroke={INK} strokeWidth={2} />
          <line x1={-14} y1={0} x2={14} y2={0} stroke={INK} strokeWidth={1.6} />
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

  const label = fmtValue(comp);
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
  return (
    <g>
      <g transform={`translate(${mx} ${my}) rotate(${ang})`}>
        <line x1={-L / 2} y1={0} x2={-body} y2={0} stroke={INK} strokeWidth={2} />
        <line x1={body} y1={0} x2={L / 2} y2={0} stroke={INK} strokeWidth={2} />
        {shape}
      </g>
      {comp.type === 'dc-source' || comp.type === 'battery' ? (
        <text x={x1 + (vertical ? -14 : 0)} y={y1 + (vertical ? 4 : -10)} fontSize={13} fontWeight={700} fill="#b3261e" textAnchor="middle">
          +
        </text>
      ) : null}
      {sym.wiper && comp.type === 'potentiometer' && (
        <g>
          <line x1={sym.wiper[0]} y1={sym.wiper[1]} x2={mx} y2={my + (sym.wiper[1] < my ? -10 : 10) * (vertical ? 0 : 1)} stroke={INK} strokeWidth={2} />
          <circle cx={sym.wiper[0]} cy={sym.wiper[1]} r={2.5} fill={INK} />
          <path
            d={arrowHead(sym.wiper, [mx, my + (vertical ? 0 : sym.wiper[1] < my ? -10 : 10)])}
            fill={INK}
          />
        </g>
      )}
      {label && (
        <text
          x={mx + off.dx}
          y={my + off.dy}
          fontSize={12}
          textAnchor={anchor}
          dominantBaseline="central"
          fill="#3b3326"
          fontWeight={600}
        >
          {label}
        </text>
      )}
    </g>
  );
}

function arrowHead(from: [number, number], to: [number, number]): string {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const s = 7;
  const p1 = [to[0] - s * Math.cos(a - 0.4), to[1] - s * Math.sin(a - 0.4)];
  const p2 = [to[0] - s * Math.cos(a + 0.4), to[1] - s * Math.sin(a + 0.4)];
  return `M ${to[0]} ${to[1]} L ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} Z`;
}

export function Schema({ schema }: { schema: SchemaT }) {
  const d = schema.drawing;
  if (!d) return null;
  const byId = new Map(schema.components.map((c) => [c.id, c]));
  return (
    <div className="schema-box">
      <svg viewBox={`0 0 ${d.width} ${d.height}`} width="100%" role="img" aria-label="Schéma du circuit">
        {d.wires.map((w, i) => (
          <polyline key={i} points={w.join(' ')} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        ))}
        {d.symbols.map((s) => {
          const comp = byId.get(s.ref);
          return comp ? <Symbol key={s.ref} sym={s} comp={comp} others={d.symbols} /> : null;
        })}
        {(d.dots ?? []).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={4} fill={INK} />
        ))}
        {(d.grounds ?? []).map(([x, y], i) => (
          <g key={i} stroke={INK} strokeWidth={2}>
            <line x1={x} y1={y} x2={x} y2={y + 10} />
            <line x1={x - 12} y1={y + 10} x2={x + 12} y2={y + 10} />
            <line x1={x - 8} y1={y + 15} x2={x + 8} y2={y + 15} />
            <line x1={x - 4} y1={y + 20} x2={x + 4} y2={y + 20} />
          </g>
        ))}
        {(d.arrows ?? []).map((a, i) => {
          const [x, y] = a.at;
          const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[a.dir];
          const tip: [number, number] = [x + 7 * v[0], y + 7 * v[1]];
          const tail: [number, number] = [x - 7 * v[0], y - 7 * v[1]];
          const horizontal = v[1] === 0;
          return (
            <g key={`arrow-${i}`}>
              <path
                d={`M ${tip[0] + 4 * v[0]} ${tip[1] + 4 * v[1]} L ${tail[0] - v[1] * 7} ${tail[1] + v[0] * 7} L ${tail[0] + v[1] * 7} ${tail[1] - v[0] * 7} Z`}
                fill="#1f5fbf"
              />
              <text
                x={x + (horizontal ? 0 : 14)}
                y={y + (horizontal ? -12 : 0)}
                fontSize={13}
                fontWeight={700}
                fontStyle="italic"
                fill="#1f5fbf"
                textAnchor={horizontal ? 'middle' : 'start'}
                dominantBaseline="central"
              >
                {a.label}
              </text>
            </g>
          );
        })}
        {(d.labels ?? []).map((l, i) => (
          <text key={i} x={l.at[0]} y={l.at[1]} fontSize={14} fontWeight={800} fill="#7a2c12" textAnchor="middle" dominantBaseline="central">
            {l.text}
          </text>
        ))}
      </svg>
    </div>
  );
}
