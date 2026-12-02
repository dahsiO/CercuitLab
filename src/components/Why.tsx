/**
 * « Pourquoi ? » : bouton, panneau d'explication (texte + mini-schéma) et fiche « Règles d'or du labo ».
 */

import { useEffect, type ReactElement } from 'react';
import { WHY, WHY_ORDER, type WhyId } from '../content/why';
import { useUiStore } from '../store/uiStore';

const INK = '#1d1b17';
const OK = '#1f7a4a';
const BAD = '#b3261e';
const BLUE = '#1f5fbf';

/* ------------------------------ Petits symboles ------------------------------ */

function Wire({ d }: { d: string }) {
  return <path d={d} fill="none" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />;
}
function Source({ x, y }: { x: number; y: number }) {
  // Source verticale : + en haut.
  return (
    <g>
      <circle cx={x} cy={y} r={12} fill="#fff" stroke={INK} strokeWidth={1.6} />
      <text x={x} y={y - 2} fontSize={11} textAnchor="middle" fill={INK}>
        +
      </text>
      <text x={x} y={y + 9} fontSize={11} textAnchor="middle" fill={INK}>
        −
      </text>
    </g>
  );
}
function Resistor({ x, y, vertical = false }: { x: number; y: number; vertical?: boolean }) {
  return <rect x={vertical ? x - 6 : x - 18} y={vertical ? y - 18 : y - 6} width={vertical ? 12 : 36} height={vertical ? 36 : 12} fill="#fff" stroke={INK} strokeWidth={1.6} />;
}
function Meter({ x, y, letter, color = INK }: { x: number; y: number; letter: string; color?: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={11} fill="#fff" stroke={color} strokeWidth={2} />
      <text x={x} y={y + 4} fontSize={12} fontWeight={700} textAnchor="middle" fill={color}>
        {letter}
      </text>
    </g>
  );
}
function Tag({ x, y, text, color = INK, size = 11, anchor = 'middle' }: { x: number; y: number; text: string; color?: string; size?: number; anchor?: 'start' | 'middle' | 'end' }) {
  return (
    <text x={x} y={y} fontSize={size} textAnchor={anchor} fill={color} fontWeight={600}>
      {text}
    </text>
  );
}

/** Mini-schémas : à gauche le bon branchement (✓), parfois à droite l'erreur (✗). */
const DIAGRAMS: Record<WhyId, () => ReactElement> = {
  'voltmetre-parallele': () => (
    <svg viewBox="0 0 260 130" role="img" aria-label="Voltmètre branché aux bornes de la résistance">
      <Wire d="M 30 95 L 30 40 L 90 40 M 126 40 L 170 40 L 170 95 L 30 95" />
      <Source x={30} y={68} />
      <Resistor x={108} y={40} />
      <Wire d="M 90 40 L 90 14 L 97 14 M 119 14 L 126 14 L 126 40" />
      <Meter x={108} y={14} letter="V" color={OK} />
      <Tag x={215} y={50} text="✓ en parallèle" color={OK} />
      <Tag x={215} y={68} text="R ≈ 10 MΩ :" size={10} />
      <Tag x={215} y={82} text="I ≈ 0 dans V" size={10} />
    </svg>
  ),
  'amperemetre-serie': () => (
    <svg viewBox="0 0 260 130" role="img" aria-label="Ampèremètre inséré dans la boucle">
      <Wire d="M 30 95 L 30 40 L 90 40 M 126 40 L 170 40 L 170 95 L 111 95 M 89 95 L 30 95" />
      <Source x={30} y={68} />
      <Resistor x={108} y={40} />
      <Meter x={100} y={95} letter="A" color={OK} />
      <path d="M 140 95 l -8 -4 v 8 z" fill={BLUE} />
      <Tag x={142} y={112} text="I" color={BLUE} />
      <Tag x={215} y={50} text="✓ en série" color={OK} />
      <Tag x={215} y={68} text="R ≈ 0 Ω :" size={10} />
      <Tag x={215} y={82} text="I le traverse" size={10} />
    </svg>
  ),
  'ohmmetre-hors-tension': () => (
    <svg viewBox="0 0 260 130" role="img" aria-label="Résistance isolée mesurée à l'ohmmètre, source débranchée">
      <Wire d="M 30 95 L 30 40 L 60 40" />
      <Source x={30} y={68} />
      <path d="M 14 52 L 46 84 M 46 52 L 14 84" stroke={BAD} strokeWidth={2} />
      <Tag x={30} y={118} text="source coupée" color={BAD} size={10} />
      <circle cx={74} cy={40} r={2.5} fill={INK} />
      <Tag x={74} y={30} text="patte débranchée" size={9} />
      <Wire d="M 78 40 L 90 40 M 126 40 L 140 40" />
      <Resistor x={108} y={40} />
      <Wire d="M 90 40 L 90 80 L 97 80 M 119 80 L 126 80 L 126 40" />
      <Meter x={108} y={80} letter="Ω" color={OK} />
      <Tag x={210} y={58} text="✓ composant isolé" color={OK} />
      <Tag x={210} y={74} text="l’ohmmètre injecte" size={10} />
      <Tag x={210} y={88} text="son propre courant" size={10} />
    </svg>
  ),
  'circuit-ouvert': () => (
    <svg viewBox="0 0 260 130" role="img" aria-label="Interrupteur ouvert : courant nul, tension de la source à ses bornes">
      <Wire d="M 30 95 L 30 40 L 90 40 M 126 40 L 170 40 L 170 95 L 125 95 M 95 95 L 30 95" />
      <Source x={30} y={68} />
      <Resistor x={108} y={40} />
      <circle cx={95} cy={95} r={2.5} fill={INK} />
      <circle cx={125} cy={95} r={2.5} fill={INK} />
      <line x1={95} y1={95} x2={122} y2={82} stroke={INK} strokeWidth={2} />
      <Wire d="M 95 95 L 95 118 L 99 118 M 121 118 L 125 118 L 125 95" />
      <Meter x={110} y={118} letter="V" color={BLUE} />
      <Tag x={215} y={50} text="I = 0 partout" color={BAD} />
      <Tag x={215} y={70} text="U(R) = R·0 = 0" size={10} />
      <Tag x={215} y={86} text="U(K) = E !" size={10} color={BLUE} />
    </svg>
  ),
  'alim-eteinte': () => (
    <svg viewBox="0 0 260 130" role="img" aria-label="Câbler, vérifier, puis allumer">
      {[
        ['1', 'Câbler', 'sortie OFF'],
        ['2', 'Faire vérifier', 'le montage'],
        ['3', 'Allumer', 'puis mesurer'],
      ].map(([n, a, b], i) => (
        <g key={n} transform={`translate(${16 + i * 82} 30)`}>
          <rect width={70} height={62} rx={8} fill="#fff" stroke={i === 2 ? OK : INK} strokeWidth={1.6} />
          <text x={35} y={20} fontSize={15} fontWeight={800} textAnchor="middle" fill={i === 2 ? OK : INK}>
            {n}
          </text>
          <text x={35} y={38} fontSize={10.5} fontWeight={700} textAnchor="middle" fill={INK}>
            {a}
          </text>
          <text x={35} y={52} fontSize={9.5} textAnchor="middle" fill={INK}>
            {b}
          </text>
        </g>
      ))}
      <Tag x={130} y={116} text="jamais recâbler ni changer de mode sous tension" color={BAD} size={10} />
    </svg>
  ),
  'limite-courant': () => (
    <svg viewBox="0 0 260 130" role="img" aria-label="Caractéristique de l'alimentation : tension constante puis courant constant">
      <line x1={40} y1={110} x2={230} y2={110} stroke={INK} strokeWidth={1.4} />
      <line x1={40} y1={110} x2={40} y2={14} stroke={INK} strokeWidth={1.4} />
      <Tag x={232} y={124} text="I" anchor="end" />
      <Tag x={30} y={20} text="U" />
      <path d="M 40 40 L 170 40 L 170 110" fill="none" stroke={BLUE} strokeWidth={3} />
      <Tag x={100} y={34} text="CV : U = consigne" color={OK} size={10} />
      <Tag x={176} y={80} text="CC : I = limite" color={BAD} size={10} anchor="start" />
      <Tag x={170} y={124} text="I limite" size={9} />
    </svg>
  ),
  calibre: () => (
    <svg viewBox="0 0 260 130" role="img" aria-label="Du plus grand calibre au plus petit qui ne sature pas">
      {[
        ['400 mA', '012.4', OK],
        ['60 mA', '12.43', OK],
        ['6 mA', 'OL', BAD],
      ].map(([r, v, c], i) => (
        <g key={r} transform={`translate(${14 + i * 82} 26)`}>
          <rect width={72} height={44} rx={6} fill="#a7b597" stroke="#4d5446" strokeWidth={2} />
          <text x={66} y={30} fontSize={15} fontFamily="monospace" fontWeight={700} textAnchor="end" fill="#182015">
            {v}
          </text>
          <text x={36} y={64} fontSize={10.5} fontWeight={700} textAnchor="middle" fill={c}>
            {r} {c === OK ? '✓' : '✗'}
          </text>
        </g>
      ))}
      <path d="M 90 48 l 6 0 m -3 -3 l 3 3 l -3 3 M 172 48 l 6 0 m -3 -3 l 3 3 l -3 3" stroke={INK} strokeWidth={1.6} fill="none" />
      <Tag x={130} y={118} text="on descend jusqu’au plus petit calibre qui ne sature pas" size={10} />
    </svg>
  ),
};

export function WhyDiagram({ id }: { id: WhyId }) {
  const D = DIAGRAMS[id];
  return (
    <div className="why-diagram">
      <D />
    </div>
  );
}

/** Bouton « Pourquoi ? » qui ouvre le panneau d'explication. */
export function WhyButton({ id, label = 'Pourquoi ?', compact = false }: { id: WhyId; label?: string; compact?: boolean }) {
  const open = useUiStore((s) => s.openWhy);
  return (
    <button
      className={`why-btn${compact ? ' compact' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        open(id);
      }}
      title={WHY[id].title}
      aria-label={`${label} — ${WHY[id].title}`}
    >
      {compact ? '?' : label}
    </button>
  );
}

function useEscape(active: boolean, close: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, close]);
}

/** Panneau d'explication d'un sujet. */
export function WhyPanel() {
  const id = useUiStore((s) => s.why);
  const close = useUiStore((s) => s.closeWhy);
  useEscape(id !== null, close);
  if (!id) return null;
  const w = WHY[id];
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal why-modal" role="dialog" aria-modal="true" aria-label={w.title} onClick={(e) => e.stopPropagation()}>
        <h2>{w.title}</h2>
        <p className="why-rule">{w.rule}</p>
        <WhyDiagram id={id} />
        <ul className="why-lines">
          {w.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="why-mistake">
          <b>Et sinon ?</b> {w.mistake}
        </p>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
          <button
            className="small"
            onClick={() => {
              close();
              useUiStore.getState().setRulesOpen(true);
            }}
          >
            Toutes les règles d’or
          </button>
          <button className="primary" onClick={close}>
            Compris
          </button>
        </div>
      </div>
    </div>
  );
}

/** Fiche « Règles d'or du labo » (bouton permanent de l'en-tête). */
export function RulesSheet() {
  const open = useUiStore((s) => s.rulesOpen);
  const setOpen = useUiStore((s) => s.setRulesOpen);
  useEscape(open, () => setOpen(false));
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal rules-sheet" role="dialog" aria-modal="true" aria-label="Règles d'or du labo" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: 'center' }}>
          <h2 style={{ flex: 1 }}>Règles d’or du labo</h2>
          <button className="small close-x" onClick={() => setOpen(false)} aria-label="Fermer" title="Fermer (Échap)">
            ×
          </button>
        </div>
        <ol className="rules-list">
          {WHY_ORDER.map((id) => {
            const w = WHY[id];
            return (
              <li key={id}>
                <details>
                  <summary>
                    <b>{w.rule}</b>
                  </summary>
                  <div className="rules-body">
                    <WhyDiagram id={id} />
                    <ul className="why-lines">
                      {w.lines.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                    <p className="why-mistake">
                      <b>Et sinon ?</b> {w.mistake}
                    </p>
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
