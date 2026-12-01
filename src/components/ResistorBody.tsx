import { BAND_HEX, resistorBands } from '../engine/catalog';

/** Corps de résistance avec ses anneaux de couleur (centré en 0,0). */
export function ResistorBody({ ohms, width = 56, height = 16 }: { ohms: number; width?: number; height?: number }) {
  const bands = resistorBands(ohms);
  const x0 = -width / 2;
  const positions = [0.2, 0.34, 0.48, 0.78];
  return (
    <g>
      <rect x={x0} y={-height / 2} width={width} height={height} rx={height / 2.4} fill="#d8c49a" stroke="#8c7853" />
      {bands.map((b, i) => (
        <rect key={i} x={x0 + positions[i] * width - 2.5} y={-height / 2 + 0.5} width={5} height={height - 1} fill={BAND_HEX[b]} />
      ))}
    </g>
  );
}

export function ResistorIcon({ ohms }: { ohms: number }) {
  return (
    <svg width="74" height="20" viewBox="-37 -10 74 20" aria-hidden="true">
      <line x1={-37} y1={0} x2={37} y2={0} stroke="#bbb" strokeWidth={2} />
      <ResistorBody ohms={ohms} width={48} height={14} />
    </svg>
  );
}
