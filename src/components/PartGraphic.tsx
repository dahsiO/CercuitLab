/**
 * Dessin SVG d'une pièce de la paillasse, en coordonnées locales (centrée en
 * 0,0, non tournée). Les bornes sont dessinées par la paillasse.
 */

import type { BenchPart } from '../engine/bench';
import { PART_SPECS } from '../engine/catalog';
import { INSTRUMENTS, type Reading } from '../engine/instruments';
import type { BulbState, Solution } from '../engine/solver';
import { CadranAnalogique, SCALE_10, SCALE_30 } from './CadranAnalogique';
import { dialFor, lcdText } from './instrumentDisplay';
import { ResistorBody } from './ResistorBody';

interface Props {
  part: BenchPart;
  reading?: Reading;
  solution: Solution;
}

function Box({ w, h, fill, stroke = '#0008', rx = 8 }: { w: number; h: number; fill: string; stroke?: string; rx?: number }) {
  return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={rx} fill={fill} stroke={stroke} strokeWidth={2} />;
}

function supplyOutput(part: BenchPart, sol: Solution): { u: number; i: number; cc: boolean } {
  const vp = sol.nodeVoltage.get(`${part.id}.+`);
  const vn = sol.nodeVoltage.get(`${part.id}.−`);
  const on = (part.type === 'topward' || part.type === 'grey-supply') && part.outputOn;
  if (!on || vp === undefined || vn === undefined) return { u: 0, i: 0, cc: false };
  return { u: vp - vn, i: Math.max(0, sol.currents.get(part.id) ?? 0), cc: sol.sourceMode.get(part.id) === 'CC' };
}

export function PartGraphic({ part, reading, solution }: Props) {
  const spec = PART_SPECS[part.type];
  const { width: w, height: h } = spec;

  switch (part.type) {
    case 'topward': {
      const out = supplyOutput(part, solution);
      return (
        <g>
          <Box w={w} h={h} fill="#2d3a4a" />
          <text x={-88} y={-44} fontSize={11} fill="#cfd8e3" fontWeight={700}>
            TOPWARD
          </text>
          <rect x={-90} y={-36} width={84} height={30} rx={3} fill="#1a0a08" />
          <text x={-12} y={-15} fontSize={18} fill="#ff5a3c" textAnchor="end" fontFamily="monospace">
            {out.u.toFixed(2)}
          </text>
          <text x={-2} y={-24} fontSize={9} fill="#cfd8e3">V</text>
          <rect x={6} y={-36} width={84} height={30} rx={3} fill="#07160c" />
          <text x={80} y={-15} fontSize={18} fill="#4dff88" textAnchor="end" fontFamily="monospace">
            {out.i.toFixed(3)}
          </text>
          <text x={86} y={-38} fontSize={9} fill="#cfd8e3">A</text>
          <circle cx={-82} cy={12} r={5} fill={part.outputOn ? '#4dff88' : '#2a3a2a'} />
          <text x={-72} y={16} fontSize={10} fill="#cfd8e3">{part.outputOn ? 'OUTPUT ON' : 'OUTPUT OFF'}</text>
          {out.cc && (
            <text x={-2} y={16} fontSize={11} fill="#ffcb6b" fontWeight={700}>
              CC
            </text>
          )}
          <text x={-88} y={38} fontSize={9.5} fill="#9fb0c3">{`consigne ${part.voltage.toFixed(1)} V`}</text>
        </g>
      );
    }
    case 'grey-supply': {
      const out = supplyOutput(part, solution);
      return (
        <g>
          <Box w={w} h={h} fill="#8b8f94" />
          <g transform="translate(-80,-56)">
            <CadranAnalogique deflection={out.u / 30} scales={[{ max: 30, divisions: 30, majorEvery: 10, midEvery: 5 }]} width={78} />
          </g>
          <g transform="translate(2,-56)">
            <CadranAnalogique deflection={out.i / 1} scales={[{ max: 1, divisions: 20, majorEvery: 10, midEvery: 5 }]} width={78} />
          </g>
          <text x={-60} y={8} fontSize={9} fill="#222">V</text>
          <text x={20} y={8} fontSize={9} fill="#222">A</text>
          <circle cx={-70} cy={30} r={5} fill={part.outputOn ? '#7dff7d' : '#3a4a3a'} />
          <text x={-60} y={34} fontSize={9} fill="#222">{`${part.voltage.toFixed(1)} V`}</text>
        </g>
      );
    }
    case 'battery':
      return (
        <g>
          <Box w={w} h={h} fill="#3b3f45" rx={6} />
          <rect x={-38} y={-13} width={70} height={26} rx={5} fill="#2b5fae" />
          <rect x={32} y={-7} width={6} height={14} rx={2} fill="#c9c9c9" />
          <text x={-2} y={5} fontSize={11} fill="#fff" textAnchor="middle" fontWeight={700}>
            1,5 V LR20
          </text>
          <text x={44} y={-12} fontSize={12} fill="#ff8a80">+</text>
        </g>
      );
    case 'resistor':
      return (
        <g>
          <line x1={-50} y1={0} x2={50} y2={0} stroke="#c9c9c9" strokeWidth={3} />
          <ResistorBody ohms={part.nominal} width={60} height={18} />
        </g>
      );
    case 'pot55':
    case 'pot2k2':
    case 'rheostat': {
      const angle = -135 + 270 * part.position;
      const label = part.type === 'pot55' ? '55 Ω' : part.type === 'pot2k2' ? '2,2 kΩ' : '10 Ω 2 A';
      return (
        <g>
          <Box w={w} h={h} fill="#4a3b2a" />
          <rect x={-w / 2 + 12} y={8} width={w - 24} height={8} rx={3} fill="#7d6a4b" />
          <g transform={`rotate(${angle})`}>
            <circle r={15} fill="#222" stroke="#999" strokeWidth={2} />
            <line x1={0} y1={0} x2={0} y2={-13} stroke="#ffcb6b" strokeWidth={3} />
          </g>
          <text x={-w / 2 + 6} y={-12} fontSize={10} fill="#e8d6b5">
            {label}
          </text>
        </g>
      );
    }
    case 'bulb':
      return <BulbGraphic state={solution.bulbs.get(part.id)} screwed={part.screwed} burned={part.burned} />;
    case 'switch':
      return (
        <g>
          <Box w={w} h={h} fill="#30343a" rx={6} />
          <circle cx={-26} cy={0} r={4} fill="#ccc" />
          <circle cx={26} cy={0} r={4} fill="#ccc" />
          {part.closed ? (
            <line x1={-26} y1={0} x2={26} y2={0} stroke="#f0a030" strokeWidth={4} strokeLinecap="round" />
          ) : (
            <line x1={-26} y1={0} x2={18} y2={-16} stroke="#f0a030" strokeWidth={4} strokeLinecap="round" />
          )}
          <text x={-40} y={-10} fontSize={10} fill="#ddd">
            K
          </text>
        </g>
      );
    case 'bornier':
      return <Box w={w} h={h} fill="#5a4a3a" rx={4} />;
    case 'fluke':
    case 'wavetek': {
      const t = lcdText(reading);
      const isFluke = part.type === 'fluke';
      const modeLabel = { off: 'OFF', V: 'V⎓', A: 'A⎓', ohm: 'Ω' }[part.state.mode];
      return (
        <g>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={14} fill={isFluke ? '#e8b82a' : '#5f6670'} stroke="#0008" strokeWidth={2} />
          <rect x={-w / 2 + 8} y={-h / 2 + 8} width={w - 16} height={h - 16} rx={10} fill={isFluke ? '#3b3b3b' : '#2f343a'} />
          <text x={0} y={-h / 2 + 24} fontSize={11} fill="#ddd" textAnchor="middle" fontWeight={700}>
            {isFluke ? 'FLUKE' : 'WAVETEK'}
          </text>
          <rect x={-50} y={-h / 2 + 30} width={100} height={36} rx={4} fill="#a7b597" />
          <text x={34} y={-h / 2 + 57} fontSize={19} fill="#182015" textAnchor="end" fontFamily="monospace" fontWeight={700}>
            {t.main}
          </text>
          <text x={46} y={-h / 2 + 57} fontSize={9} fill="#182015" textAnchor="end">
            {t.unit}
          </text>
          <circle cx={0} cy={10} r={24} fill="#1d1d1d" stroke="#888" strokeWidth={2} />
          <text x={0} y={15} fontSize={13} fill="#ffcb6b" textAnchor="middle" fontWeight={700}>
            {modeLabel}
          </text>
          {!isFluke && part.state.mode !== 'off' && reading && (
            <text x={0} y={48} fontSize={9} fill="#ccc" textAnchor="middle">
              {reading.rangeLabel}
            </text>
          )}
          {part.state.tripped && (
            <text x={0} y={60} fontSize={10} fill="#ff6b60" textAnchor="middle" fontWeight={700}>
              FUSIBLE FONDU
            </text>
          )}
        </g>
      );
    }
    case 'avometer':
    case 'analog-voltmeter': {
      const isAvo = part.type === 'avometer';
      const dial = reading ? dialFor(part.type, reading) : { scales: isAvo ? [SCALE_10, SCALE_30] : [SCALE_30], active: 0, caption: '' };
      return (
        <g>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={10} fill={isAvo ? '#1f1f1f' : '#3a3530'} stroke="#0008" strokeWidth={2} />
          <g transform={`translate(${-w / 2 + 10}, ${-h / 2 + 8})`}>
            <CadranAnalogique deflection={reading?.deflection ?? 0} scales={dial.scales} activeScale={dial.active} width={w - 20} />
          </g>
          <text x={0} y={isAvo ? 44 : 36} fontSize={10} fill="#ddd" textAnchor="middle" fontWeight={700}>
            {isAvo ? `AVOMETER ${part.state.mode === 'off' ? 'OFF' : `${part.state.mode} ${reading?.rangeLabel ?? ''}`}` : 'VOLTMÈTRE'}
          </text>
          {part.state.tripped && (
            <text x={0} y={58} fontSize={10} fill="#ff6b60" textAnchor="middle" fontWeight={700}>
              CUT-OUT
            </text>
          )}
          <text x={0} y={-h / 2 - 4} fontSize={9} fill="#9aa" textAnchor="middle">
            {INSTRUMENTS[part.type].name}
          </text>
        </g>
      );
    }
  }
}

function BulbGraphic({ state, screwed, burned }: { state?: BulbState; screwed: boolean; burned: boolean }) {
  const b = burned || !screwed ? 0 : (state?.brightness ?? 0);
  const glass = burned ? '#3a3a3a' : `rgba(255, ${200 + 55 * b}, ${120 + 100 * b}, ${0.25 + 0.75 * b})`;
  const dy = screwed ? 0 : -10;
  return (
    <g>
      {b > 0.02 && <circle cx={0} cy={-12} r={30 + 25 * b} fill="#ffd36b" opacity={0.18 + 0.35 * b} filter="url(#glow)" />}
      <rect x={-33} y={14} width={66} height={26} rx={4} fill="#2d2d2d" stroke="#0008" />
      <g transform={`translate(0, ${dy})`}>
        <rect x={-12} y={2} width={24} height={14} fill="#b5b5b5" />
        <circle cx={0} cy={-14} r={20} fill={glass} stroke="#ddd" strokeWidth={1.2} />
        {burned ? (
          <path d="M -8 -18 L 8 -8 M 8 -18 L -8 -8" stroke="#111" strokeWidth={2} />
        ) : (
          <path d="M -6 0 L -6 -12 Q 0 -22 6 -12 L 6 0" fill="none" stroke={b > 0.05 ? '#fff6c8' : '#777'} strokeWidth={1.5} />
        )}
      </g>
      <text x={0} y={33} fontSize={9} fill="#ccc" textAnchor="middle">
        {burned ? 'GRILLÉE' : screwed ? '6 V – 0,1 A' : 'dévissée'}
      </text>
    </g>
  );
}
