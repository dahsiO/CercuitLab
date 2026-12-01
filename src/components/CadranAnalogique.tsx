/**
 * Cadran d'appareil à aiguille : une ou plusieurs échelles graduées,
 * aiguille, miroir anti-parallaxe. Mode zoom centré sur la pointe de l'aiguille.
 */

export interface DialScale {
  max: number;
  divisions: number;
  /** Graduation numérotée toutes les `majorEvery` divisions. */
  majorEvery: number;
  /** Graduation moyenne (sans nombre) toutes les `midEvery` divisions. */
  midEvery?: number;
  color?: string;
}

interface Props {
  deflection: number;
  scales: DialScale[];
  /** Indice de l'échelle à lire (mise en évidence). */
  activeScale?: number;
  width?: number;
  zoom?: boolean;
  title?: string;
  caption?: string;
}

const SPAN = 50; // demi-ouverture en degrés

function fmt(v: number): string {
  return Number(v.toPrecision(4)).toString().replace('.', ',');
}

export function CadranAnalogique({ deflection, scales, activeScale = 0, width = 220, zoom = false, title, caption }: Props) {
  const W = 300;
  const H = 175;
  const cx = W / 2;
  const cy = H + 25;
  const r0 = 170;
  const pt = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
  };
  const clamped = Math.max(-0.035, Math.min(1.04, deflection));
  const needleDeg = -SPAN + 2 * SPAN * clamped;
  const tip = pt(needleDeg, r0 + 4);
  // En zoom, on centre la vue sur l'échelle lue, à l'endroit où passe l'aiguille.
  const focus = pt(needleDeg, r0 - 22 - activeScale * 30);
  const viewBox = zoom ? `${focus.x - 45} ${focus.y - 28} 90 56` : `0 0 ${W} ${H}`;
  const height = zoom ? width * (56 / 90) : width * (H / W);

  return (
    <svg width={width} height={height} viewBox={viewBox} role="img" aria-label={title ?? 'Cadran analogique'} style={{ display: 'block' }}>
      <rect x={0} y={0} width={W} height={H} rx={10} fill="#f3eedf" stroke="#6b6250" strokeWidth={2} />
      {/* Miroir anti-parallaxe */}
      <path
        d={`M ${pt(-SPAN, r0 - 4).x} ${pt(-SPAN, r0 - 4).y} A ${r0 - 4} ${r0 - 4} 0 0 1 ${pt(SPAN, r0 - 4).x} ${pt(SPAN, r0 - 4).y}`}
        fill="none"
        stroke="#c8d2d8"
        strokeWidth={5}
      />
      {scales.map((s, si) => {
        const r = r0 - 12 - si * 30;
        const active = si === activeScale;
        const color = active ? '#1c1a16' : '#8f877a';
        const ticks = [];
        for (let i = 0; i <= s.divisions; i++) {
          const deg = -SPAN + (2 * SPAN * i) / s.divisions;
          const major = i % s.majorEvery === 0;
          const mid = !major && s.midEvery !== undefined && i % s.midEvery === 0;
          const len = major ? 10 : mid ? 7 : 4;
          const a = pt(deg, r);
          const b = pt(deg, r - len);
          ticks.push(<line key={`t${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={major ? 1.3 : 0.6} />);
          if (major) {
            const l = pt(deg, r - 19);
            ticks.push(
              <text key={`l${i}`} x={l.x} y={l.y + 3.5} fontSize={10} textAnchor="middle" fill={color} fontWeight={active ? 700 : 400}>
                {fmt((s.max * i) / s.divisions)}
              </text>,
            );
          }
        }
        return (
          <g key={si}>
            <path
              d={`M ${pt(-SPAN, r).x} ${pt(-SPAN, r).y} A ${r} ${r} 0 0 1 ${pt(SPAN, r).x} ${pt(SPAN, r).y}`}
              fill="none"
              stroke={color}
              strokeWidth={active ? 1.4 : 0.8}
            />
            {ticks}
          </g>
        );
      })}
      {title && (
        <text x={cx} y={H - 42} fontSize={12} textAnchor="middle" fill="#3a352c" fontWeight={700}>
          {title}
        </text>
      )}
      {caption && (
        <text x={cx} y={H - 26} fontSize={9.5} textAnchor="middle" fill="#5a5345">
          {caption}
        </text>
      )}
      {/* Aiguille */}
      <line x1={cx} y1={cy} x2={tip.x} y2={tip.y} stroke="#b3261e" strokeWidth={zoom ? 0.5 : 1.6} />
      <circle cx={cx} cy={H - 4} r={9} fill="#2b2b2b" />
    </svg>
  );
}

/** Échelles standard. */
export const SCALE_10: DialScale = { max: 10, divisions: 50, majorEvery: 5 };
export const SCALE_30: DialScale = { max: 30, divisions: 60, majorEvery: 10, midEvery: 2 };
export const SCALE_15: DialScale = { max: 15, divisions: 75, majorEvery: 25, midEvery: 5 };

/** Échelle rouge 0–30 (ampèremètre Pekly). */
export const SCALE_30_RED: DialScale = { ...SCALE_30, color: '#d32f2f' };
