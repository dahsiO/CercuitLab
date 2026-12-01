import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { linearRegression } from '../engine/linalg';

interface Props {
  points: { x: number; y: number }[];
  xLabel: string;
  yLabel: string;
  xUnit: string;
  yUnit: string;
  /** Affiche la droite de régression. */
  regression: boolean;
}

/** Choisit un préfixe lisible pour une série de valeurs SI. */
function scaleFor(values: number[], unit: string): { factor: number; unit: string } {
  const max = Math.max(0, ...values.map(Math.abs));
  if (max > 0 && max < 1e-3) return { factor: 1e6, unit: `µ${unit}` };
  if (max > 0 && max < 1) return { factor: 1e3, unit: `m${unit}` };
  if (max >= 1e3) return { factor: 1e-3, unit: `k${unit}` };
  return { factor: 1, unit };
}

export function Graphique({ points, xLabel, yLabel, xUnit, yUnit, regression }: Props) {
  if (points.length === 0) return <p className="muted">Le graphique apparaîtra dès le premier point validé.</p>;
  const sx = scaleFor(points.map((p) => p.x), xUnit);
  const sy = scaleFor(points.map((p) => p.y), yUnit);
  const data = points.map((p) => ({ x: p.x * sx.factor, y: p.y * sy.factor }));
  const reg = regression && points.length >= 2 ? linearRegression(points) : null;
  const xs = points.map((p) => p.x);
  const xmin = Math.min(0, ...xs);
  const xmax = Math.max(...xs);
  const line = reg
    ? [
        { x: xmin * sx.factor, fit: (reg.slope * xmin + reg.intercept) * sy.factor },
        { x: xmax * sx.factor, fit: (reg.slope * xmax + reg.intercept) * sy.factor },
      ]
    : [];

  return (
    <div style={{ width: '100%', height: 230, background: 'var(--panel)', borderRadius: 6, padding: '6px 4px 0' }}>
      <ResponsiveContainer>
        <ComposedChart margin={{ top: 8, right: 16, bottom: 18, left: 4 }}>
          <CartesianGrid stroke="#33404a" strokeDasharray="3 3" />
          <XAxis
            type="number"
            dataKey="x"
            domain={[0, 'auto']}
            stroke="#9aa3ad"
            fontSize={11}
            label={{ value: `${xLabel} (${sx.unit})`, position: 'insideBottom', offset: -10, fill: '#9aa3ad', fontSize: 11 }}
          />
          <YAxis
            type="number"
            domain={[0, 'auto']}
            stroke="#9aa3ad"
            fontSize={11}
            label={{ value: `${yLabel} (${sy.unit})`, angle: -90, position: 'insideLeft', fill: '#9aa3ad', fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{ background: '#1b1f23', border: '1px solid #353c45' }}
            formatter={(v: number) => v.toPrecision(4)}
            labelFormatter={(v: number) => `${xLabel} = ${Number(v).toPrecision(4)} ${sx.unit}`}
          />
          <Scatter data={data} dataKey="y" fill="#f0a030" name={yLabel} isAnimationActive={false} />
          {reg && <Line data={line} dataKey="fit" stroke="#5aa9e6" dot={false} strokeWidth={2} name="Régression" isAnimationActive={false} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
