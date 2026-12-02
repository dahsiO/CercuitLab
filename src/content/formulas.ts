/**
 * Fiches de formules du tuteur (bouton « 📐 Formules ») : formule KaTeX,
 * petit schéma SVG, quand l'utiliser et exemple résolu.
 */

import type { FormulaId } from '../engine/tutor/types';

export interface FormulaCard {
  id: FormulaId;
  title: string;
  /** Formule en LaTeX (KaTeX). */
  latex: string;
  /** Schéma SVG (viewBox 0 0 160 90, traits en currentColor). */
  svg: string;
  when: string;
  example: string;
}

const R = (x: number, y: number, vertical = false) =>
  vertical
    ? `<path d="M${x} ${y} l0 6 l-5 3 l10 6 l-10 6 l10 6 l-10 6 l5 3 l0 6" fill="none" stroke="currentColor" stroke-width="1.6"/>`
    : `<path d="M${x} ${y} l6 0 l3 -5 l6 10 l6 -10 l6 10 l6 -10 l3 5 l6 0" fill="none" stroke="currentColor" stroke-width="1.6"/>`;
const SRC = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="10" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="${x}" y="${y - 1}" font-size="10" text-anchor="middle" fill="currentColor">+</text><text x="${x}" y="${y + 9}" font-size="10" text-anchor="middle" fill="currentColor">−</text>`;
const W = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6"/>`;
const T = (x: number, y: number, s: string) => `<text x="${x}" y="${y}" font-size="11" text-anchor="middle" fill="currentColor">${s}</text>`;
const svg = (inner: string) => `<svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;

export const FORMULAS: FormulaCard[] = [
  {
    id: 'ohm',
    title: 'Loi d’Ohm',
    latex: 'U = R\\,I \\qquad I = \\dfrac{U}{R}',
    svg: svg(W('M20 45 H55') + R(55, 45) + W('M103 45 H140') + T(80, 30, 'R') + T(80, 72, 'U = R·I') + '<path d="M30 40 l8 5 l-8 5z" fill="currentColor"/>' + T(30, 35, 'I')),
    when: 'Pour un seul dipôle (résistance) : relie la tension à ses bornes et le courant qui le traverse.',
    example: 'R = 1 kΩ traversée par 5 mA : U = 1000 × 0,005 = 5 V.',
  },
  {
    id: 'noeuds',
    title: 'Loi des nœuds',
    latex: '\\sum I_{\\text{entrants}} = \\sum I_{\\text{sortants}}',
    svg: svg(W('M20 45 H80 M80 45 L140 15 M80 45 L140 75') + '<circle cx="80" cy="45" r="4" fill="currentColor"/>' + T(45, 38, 'i₁ →') + T(122, 20, 'i₂') + T(122, 78, 'i₃') + T(80, 64, 'N')),
    when: 'À chaque nœud : la charge ne s’accumule pas. Les flèches fixent le sens positif de chaque courant.',
    example: 'i₁ arrive en N, i₂ et i₃ en partent : i₁ = i₂ + i₃. Si i₁ = 3 mA et i₂ = 1 mA, alors i₃ = 2 mA.',
  },
  {
    id: 'mailles',
    title: 'Loi des mailles',
    latex: '\\sum_{\\text{maille}} E = \\sum_{\\text{maille}} R\\,I',
    svg: svg(SRC(30, 45) + W('M30 35 V12 H60') + R(60, 12) + W('M108 12 H135 V30') + R(135, 30, true) + W('M135 78 V82 H30 V55') + '<path d="M82 52 a14 14 0 1 1 1 0" fill="none" stroke="currentColor" stroke-dasharray="3 3"/><path d="M78 50 l6 3 l-1 -6z" fill="currentColor"/>' + T(82, 49, 'M')),
    when: 'Le long d’une boucle fermée : la somme algébrique des tensions est nulle.',
    example: 'Parcours dans le sens horaire : une source traversée du − vers le + compte +E ; une résistance parcourue dans le sens de sa flèche compte +R·i (à droite du « = »), à contre-sens −R·i.',
  },
  {
    id: 'serie',
    title: 'Résistances en série',
    latex: 'R_{\\mathrm{eq}} = R_1 + R_2 + \\dots',
    svg: svg(W('M10 45 H20') + R(20, 45) + W('M68 45 H82') + R(82, 45) + W('M130 45 H150') + T(44, 30, 'R₁') + T(106, 30, 'R₂')),
    when: 'Un seul chemin, sans dérivation entre elles : le même courant les traverse.',
    example: '100 Ω + 220 Ω + 470 Ω = 790 Ω.',
  },
  {
    id: 'parallele',
    title: 'Résistances en parallèle',
    latex: '\\dfrac{1}{R_{\\mathrm{eq}}} = \\dfrac{1}{R_1} + \\dfrac{1}{R_2} \\quad\\Longrightarrow\\quad R_{\\mathrm{eq}} = \\dfrac{R_1 R_2}{R_1 + R_2}',
    svg: svg(W('M10 45 H50 M50 20 V70 M110 20 V70 M110 45 H150 M50 20 H56 M104 20 H110 M50 70 H56 M104 70 H110') + R(56, 20) + R(56, 70) + T(80, 12, 'R₁') + T(80, 88, 'R₂')),
    when: 'Les résistances relient les DEUX MÊMES nœuds : elles ont la même tension. Req est plus petite que la plus petite.',
    example: '1 kΩ ∥ 2,2 kΩ = 1000 × 2200 / 3200 = 687,5 Ω (et non 3,2 kΩ !).',
  },
  {
    id: 'diviseur-tension',
    title: 'Diviseur de tension',
    latex: 'U_2 = E\\,\\dfrac{R_2}{R_1 + R_2}',
    svg: svg(SRC(25, 45) + W('M25 35 V8 H110 V14 M25 55 V84 H110 V78') + R(110, 14, true) + '<path d="M110 62 V30" fill="none"/>' + T(130, 30, 'R₁') + T(130, 66, 'R₂') + '<circle cx="110" cy="46" r="2.5" fill="currentColor"/>'),
    when: 'Deux résistances en série sur une source, SANS charge branchée en sortie.',
    example: 'E = 10 V, R₁ = 1 kΩ, R₂ = 100 Ω : U₂ = 10 × 100/1100 ≈ 0,91 V.',
  },
  {
    id: 'diviseur-courant',
    title: 'Diviseur de courant',
    latex: 'I_1 = I\\,\\dfrac{R_2}{R_1 + R_2}',
    svg: svg(W('M10 45 H50 M50 20 V70 M110 20 V70 M110 45 H150 M50 20 H56 M104 20 H110 M50 70 H56 M104 70 H110') + R(56, 20) + R(56, 70) + T(80, 12, 'R₁ : I₁') + T(80, 88, 'R₂ : I₂') + T(28, 38, 'I →')),
    when: 'Un courant I se partage entre deux résistances en parallèle. Au numérateur : la résistance de l’AUTRE branche.',
    example: 'I = 10 mA, R₁ = 1 kΩ, R₂ = 3 kΩ : I₁ = 10 × 3/4 = 7,5 mA (la branche la moins résistante reçoit le plus).',
  },
  {
    id: 'superposition',
    title: 'Superposition',
    latex: 'i_k = \\sum_{\\text{sources } j} i_k^{(j)}',
    svg: svg(SRC(25, 45) + W('M25 35 V12 H135 V35 M25 55 V80 H135 V55 M80 12 V30 M80 62 V80') + R(80, 30, true) + '<path d="M128 45 H142" stroke="currentColor" stroke-width="2"/>' + T(135, 30, 'fil') + T(48, 45, 'E₁ seule')),
    when: 'Circuit linéaire à plusieurs sources : on garde une source à la fois (les autres sources de tension sont remplacées par un fil), puis on additionne les courants partiels AVEC leur signe.',
    example: 'E₁ seule donne +2 mA dans R₃, E₂ seule −0,5 mA (contre la flèche) : i₃ = 2 − 0,5 = 1,5 mA.',
  },
  {
    id: 'thevenin',
    title: 'Théorème de Thévenin',
    latex: 'I_{\\text{charge}} = \\dfrac{E_{\\mathrm{TH}}}{R_{\\mathrm{TH}} + R_{\\text{charge}}}',
    svg: svg(SRC(25, 45) + W('M25 35 V12 H40 M88 12 H130 V25 M130 65 V80 H25 V55') + R(40, 12) + R(130, 25, true) + T(64, 30, 'R_TH') + T(30, 74, '') + T(12, 48, 'E') + T(150, 48, 'Rc')),
    when: 'Vu d’une charge, tout circuit linéaire équivaut à une source ETH (tension à vide) en série avec RTH (résistance vue, sources éteintes).',
    example: 'ETH = 7,75 V, RTH = 687,5 Ω, charge 390 Ω : I = 7,75 / 1077,5 ≈ 7,19 mA.',
  },
  {
    id: 'puissance',
    title: 'Puissance',
    latex: 'P = U\\,I = R\\,I^2 = \\dfrac{U^2}{R} \\qquad P_{\\max} = \\dfrac{E^2}{4\\,r}',
    svg: svg(SRC(25, 45) + W('M25 35 V12 H60 M108 12 H130 V25 M130 65 V80 H25 V55') + R(60, 12) + R(130, 25, true) + T(84, 30, 'r') + T(150, 48, 'X')),
    when: 'Énergie dissipée par seconde. Transfert maximal : la charge X égale la résistance interne r (rendement 50 %).',
    example: 'E = 10 V, r = 100 Ω : Pmax = 100 / 400 = 0,25 W, obtenue pour X = 100 Ω.',
  },
];

export const formulaById = (id: FormulaId): FormulaCard => FORMULAS.find((f) => f.id === id) as FormulaCard;
