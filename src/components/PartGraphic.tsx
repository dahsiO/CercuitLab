/**
 * Dessin SVG d'une pièce de la paillasse, en coordonnées locales (centrée en
 * 0,0, non tournée). Les bornes sont dessinées par la paillasse.
 */

import type { PointerEvent as ReactPointerEvent } from 'react';
import type { BenchPart } from '../engine/bench';
import { PART_SPECS } from '../engine/catalog';
import { INSTRUMENTS, type Reading } from '../engine/instruments';
import type { BulbState, Solution } from '../engine/solver';
import { CadranAnalogique, SCALE_10, SCALE_30, SCALE_30_RED } from './CadranAnalogique';
import { dialFor, lcdText } from './instrumentDisplay';
import { ResistorBody } from './ResistorBody';

interface Props {
  part: BenchPart;
  reading?: Reading;
  solution: Solution;
  /** Début du glissement du curseur d'un rhéostat. */
  onSliderDown?: (e: ReactPointerEvent) => void;
}

/** Afficheurs de la Topward 3303DS : tension à 1 décimale (09.9), courant en A à 2 décimales (0.17). */
export function topwardDisplay(u: number, i: number): { v: string; a: string } {
  return { v: Math.max(0, u).toFixed(1).padStart(4, '0'), a: Math.max(0, i).toFixed(2) };
}

/** Course du curseur le long de la tige (coordonnées locales). */
export const SLIDER_MIN = -52;
export const SLIDER_MAX = 52;

function Box({ w, h, fill, stroke = '#0008', rx = 8 }: { w: number; h: number; fill: string; stroke?: string; rx?: number }) {
  return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={rx} fill={fill} stroke={stroke} strokeWidth={2} />;
}

export function supplyOutput(part: BenchPart, sol: Solution): { u: number; i: number; cc: boolean } {
  const vp = sol.nodeVoltage.get(`${part.id}.+`);
  const vn = sol.nodeVoltage.get(`${part.id}.−`);
  const on = (part.type === 'topward' || part.type === 'grey-supply') && part.outputOn;
  if (!on || vp === undefined || vn === undefined) return { u: 0, i: 0, cc: false };
  return { u: vp - vn, i: Math.max(0, sol.currents.get(part.id) ?? 0), cc: sol.sourceMode.get(part.id) === 'CC' };
}

export function PartGraphic({ part, reading, solution, onSliderDown }: Props) {
  const spec = PART_SPECS[part.type];
  const { width: w, height: h } = spec;

  switch (part.type) {
    case 'topward': {
      const out = supplyOutput(part, solution);
      const d = topwardDisplay(out.u, out.i);
      const on = part.outputOn;
      return (
        <g>
          <Box w={w} h={h} fill="#d9dcd6" />
          <text x={-88} y={-44} fontSize={10} fill="#1f3b6b" fontWeight={800}>
            TOPWARD 3303DS
          </text>
          <rect x={-90} y={-36} width={84} height={30} rx={3} fill="#1a0a08" />
          <text x={-12} y={-14} fontSize={20} fill="#ff4a2c" textAnchor="end" fontFamily="monospace">
            {d.v}
          </text>
          <text x={-2} y={-24} fontSize={9} fill="#333">V</text>
          <rect x={6} y={-36} width={84} height={30} rx={3} fill="#1a0a08" />
          <text x={78} y={-14} fontSize={20} fill="#ff4a2c" textAnchor="end" fontFamily="monospace">
            {d.a}
          </text>
          <text x={86} y={-38} fontSize={9} fill="#333">A</text>
          <circle cx={-84} cy={6} r={4.5} fill={on && !out.cc ? '#3dff6e' : '#334033'} />
          <text x={-76} y={10} fontSize={9} fill="#333" fontWeight={700}>CV</text>
          <circle cx={-52} cy={6} r={4.5} fill={on && out.cc ? '#ff3b30' : '#402f2f'} />
          <text x={-44} y={10} fontSize={9} fill="#333" fontWeight={700}>CC</text>
          <rect x={-16} y={-1} width={22} height={12} rx={2} fill={on ? '#ffb020' : '#888'} />
          <text x={12} y={9} fontSize={8.5} fill="#333">{on ? 'OUTPUT ON' : 'OUTPUT OFF'}</text>
          <text x={-88} y={30} fontSize={8.5} fill="#555">{`consigne ${part.voltage.toFixed(1)} V`}</text>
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
    case 'rheostat': {
      const sx = SLIDER_MIN + (SLIDER_MAX - SLIDER_MIN) * part.position;
      const label = part.type === 'pot55' ? '0 – 55 Ω' : '10 Ω – 2 A';
      return (
        <g>
          {/* Socle et flasques */}
          <rect x={-74} y={-10} width={8} height={40} rx={2} fill="#3a3a3a" />
          <rect x={66} y={-30} width={8} height={60} rx={2} fill="#3a3a3a" />
          {/* Tube bobiné */}
          <rect x={-66} y={6} width={132} height={26} rx={12} fill="#b08a4e" stroke="#5a4320" strokeWidth={1.5} />
          {Array.from({ length: 33 }, (_, k) => (
            <line key={k} x1={-62 + k * 4} y1={7} x2={-60 + k * 4} y2={31} stroke="#7a5a2a" strokeWidth={1} />
          ))}
          {/* Tige du curseur */}
          <line x1={-66} y1={-22} x2={70} y2={-22} stroke="#c9c9c9" strokeWidth={4} strokeLinecap="round" />
          {/* Curseur (à faire glisser) */}
          <g
            onPointerDown={onSliderDown}
            style={{ cursor: 'ew-resize' }}
            role="slider"
            aria-label="Curseur du rhéostat"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(part.position * 100)}
          >
            <rect x={sx - 14} y={-32} width={28} height={20} rx={3} fill="#2b2b2b" stroke="#ffcb6b" strokeWidth={1.5} />
            <rect x={sx - 3} y={-12} width={6} height={20} fill="#d8d8d8" />
            <rect x={sx - 18} y={-40} width={36} height={52} fill="transparent" />
          </g>
          <text x={-60} y={-36} fontSize={9.5} fill="#e8d6b5">
            {label}
          </text>
        </g>
      );
    }
    case 'pot2k2': {
      const angle = -135 + 270 * part.position;
      const label = '2,2 kΩ';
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
    case 'plaque':
      return (
        <g>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={6} fill="#b9bfc4" stroke="#6d757c" strokeWidth={2} />
          <rect x={-w / 2 + 6} y={-h / 2 + 6} width={w - 12} height={h - 12} rx={4} fill="none" stroke="#d9dee2" strokeWidth={1} />
          {[-150, -50, 50, 150].map((x) =>
            [-50, 50].map((y) => <circle key={`${x}.${y}`} cx={x} cy={y} r={13} fill="#9aa1a7" stroke="#7a8288" />),
          )}
          <text x={0} y={4} fontSize={10} fill="#4a5056" textAnchor="middle">
            PLAQUE EXPÉRIMENTALE
          </text>
        </g>
      );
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
    case 'pekly': {
      const dial = reading ? dialFor('pekly', reading) : { scales: [SCALE_10, SCALE_30_RED], active: 0, caption: '' };
      const blown = part.state.blown ?? [];
      return (
        <g>
          <path d={`M ${-w / 2} ${h / 2} L ${-w / 2 + 14} ${-h / 2} L ${w / 2 - 14} ${-h / 2} L ${w / 2} ${h / 2} Z`} fill="#141414" stroke="#000" strokeWidth={2} />
          <g transform={`translate(${-w / 2 + 34}, ${-h / 2 + 8})`}>
            <CadranAnalogique deflection={reading?.status === 'tripped' ? 0 : (reading?.deflection ?? 0)} scales={dial.scales} activeScale={dial.active} width={w - 68} />
          </g>
          <text x={0} y={40} fontSize={10} fill="#ddd" textAnchor="middle" fontWeight={700}>
            PEKLY · mA / A
          </text>
          {blown.length > 0 && (
            <text x={0} y={-h / 2 - 4} fontSize={10} fill="#ff6b60" textAnchor="middle" fontWeight={700}>
              {`Fusible fondu : ${blown.map((t) => INSTRUMENTS.pekly.terminals.find((x) => x.id === t)?.label ?? t).join(', ')}`}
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
      {/* Platine transparente */}
      <rect x={-45} y={-45} width={90} height={90} rx={6} fill="rgba(200, 225, 240, 0.18)" stroke="rgba(220, 240, 255, 0.55)" strokeWidth={1.5} />
      <circle cx={0} cy={8} r={15} fill="#555" stroke="#888" />
      {b > 0.02 && <circle cx={0} cy={-12} r={30 + 25 * b} fill="#ffd36b" opacity={0.18 + 0.35 * b} filter="url(#glow)" />}
      <g transform={`translate(0, ${dy})`}>
        <rect x={-12} y={2} width={24} height={14} fill="#b5b5b5" />
        <circle cx={0} cy={-14} r={20} fill={glass} stroke="#ddd" strokeWidth={1.2} />
        {burned ? (
          <path d="M -8 -18 L 8 -8 M 8 -18 L -8 -8" stroke="#111" strokeWidth={2} />
        ) : (
          <path d="M -6 0 L -6 -12 Q 0 -22 6 -12 L 6 0" fill="none" stroke={b > 0.05 ? '#fff6c8' : '#777'} strokeWidth={1.5} />
        )}
      </g>
      <text x={0} y={36} fontSize={9} fill="#ddd" textAnchor="middle">
        {burned ? 'GRILLÉE' : screwed ? '6 V – 0,1 A' : 'dévissée'}
      </text>
    </g>
  );
}
