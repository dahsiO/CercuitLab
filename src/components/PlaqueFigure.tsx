import type { PlateFigure } from '../engine/experiment';
import { holeColor, holeLocal, poseBetween, slotKey } from '../engine/plate';

const HOLE_HEX = { black: '#151515', yellow: '#e6c229', green: '#2f9e44', red: '#d9342b' } as const;
const CABLE_HEX = { red: '#e0443a', black: '#1b1b1b', blue: '#3b7be0' } as const;
const HOLES = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];

/** « Capture » d'une plaque expérimentale pour un QCM : résistances et câbles entre bornes. */
export function PlaqueFigure({ figure }: { figure: PlateFigure }) {
  const W = 420;
  const H = 230;
  const ox = W / 2;
  const oy = H / 2 + 6;
  const at = (h: string) => {
    const p = holeLocal(h);
    return { x: ox + p.x, y: oy + p.y };
  };
  const stacks = new Map<string, number>();
  return (
    <svg className="plaque-figure" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Capture d’une plaque expérimentale">
      <rect x={ox - 185} y={oy - 85} width={370} height={170} rx={10} fill="#b9bec4" stroke="#7d848c" strokeWidth={2} />
      {HOLES.map((h) => {
        const p = at(h);
        return (
          <g key={h}>
            <circle cx={p.x} cy={p.y} r={11} fill={HOLE_HEX[holeColor(h)]} stroke="#eee" strokeWidth={1.5} />
            <circle cx={p.x} cy={p.y} r={3} fill="#000" />
          </g>
        );
      })}
      {figure.resistors.map((r, i) => {
        const key = slotKey(r.holes[0], r.holes[1]);
        const k = stacks.get(key) ?? 0;
        stacks.set(key, k + 1);
        const pose = poseBetween(at(r.holes[0]), at(r.holes[1]), k);
        const vertical = pose.rotation === 90 || pose.rotation === 270;
        return (
          <g key={i} transform={`translate(${pose.x} ${pose.y}) rotate(${vertical ? 90 : 0})`}>
            <line x1={-50} y1={0} x2={50} y2={0} stroke="#888" strokeWidth={3} />
            <rect x={-26} y={-11} width={52} height={22} rx={8} fill="#e2c9a0" stroke="#7a5a2e" strokeWidth={1.5} />
            <text y={4.5} fontSize={13} fontWeight={700} textAnchor="middle" fill="#3a2a12" transform={vertical ? 'rotate(-90)' : undefined}>
              {r.label}
            </text>
          </g>
        );
      })}
      {(figure.cables ?? []).map((c, i) => {
        const a = at(c.holes[0]);
        const b = at(c.holes[1]);
        const sag = 45;
        return (
          <path
            key={i}
            d={`M ${a.x} ${a.y} C ${a.x} ${a.y + sag}, ${b.x} ${b.y + sag}, ${b.x} ${b.y}`}
            fill="none"
            stroke={CABLE_HEX[c.color ?? 'blue']}
            strokeWidth={4}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}
