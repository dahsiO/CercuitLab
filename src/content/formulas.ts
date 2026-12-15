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
  /** Rappel court (une ligne). */
  example: string;
  /** Exemple chiffré complet : données, étapes de calcul, résultat (texte avec « $…$ » en KaTeX). */
  worked: { data: string; steps: string[]; result: string };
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
    worked: {
      data: 'Une résistance R = 2,2 kΩ a U = 11 V à ses bornes. Quel courant la traverse ?',
      steps: [
        'Loi d’Ohm : $I = U / R$.',
        'En unités SI : R = 2,2 kΩ = 2200 Ω.',
        '$I = 11 / 2200 = 0{,}005$ A.',
        'Vérification : $U = R \\cdot I = 2200 \\times 0{,}005 = 11$ V ✓',
      ],
      result: 'I = 5 mA',
    },
  },
  {
    id: 'noeuds',
    title: 'Loi des nœuds',
    latex: '\\sum I_{\\text{entrants}} = \\sum I_{\\text{sortants}}',
    svg: svg(W('M20 45 H80 M80 45 L140 15 M80 45 L140 75') + '<circle cx="80" cy="45" r="4" fill="currentColor"/>' + T(45, 38, 'i₁ →') + T(122, 20, 'i₂') + T(122, 78, 'i₃') + T(80, 64, 'N')),
    when: 'À chaque nœud : la charge ne s’accumule pas. Les flèches fixent le sens positif de chaque courant.',
    example: 'i₁ arrive en N, i₂ et i₃ en partent : i₁ = i₂ + i₃. Si i₁ = 3 mA et i₂ = 1 mA, alors i₃ = 2 mA.',
    worked: {
      data: 'Au nœud N, i₁ = 12 mA arrive (flèche vers N), i₂ = 4,5 mA en part. i₃ part aussi de N. Que vaut i₃ ?',
      steps: [
        'Entrants = sortants : $i_1 = i_2 + i_3$.',
        'On isole i₃ : $i_3 = i_1 - i_2$.',
        '$i_3 = 12 - 4{,}5 = 7{,}5$ mA.',
        'Si on avait trouvé un nombre négatif, i₃ circulerait simplement contre sa flèche.',
      ],
      result: 'i₃ = 7,5 mA',
    },
  },
  {
    id: 'mailles',
    title: 'Loi des mailles',
    latex: '\\sum_{\\text{maille}} E = \\sum_{\\text{maille}} R\\,I',
    svg: svg(SRC(30, 45) + W('M30 35 V12 H60') + R(60, 12) + W('M108 12 H135 V30') + R(135, 30, true) + W('M135 78 V82 H30 V55') + '<path d="M82 52 a14 14 0 1 1 1 0" fill="none" stroke="currentColor" stroke-dasharray="3 3"/><path d="M78 50 l6 3 l-1 -6z" fill="currentColor"/>' + T(82, 49, 'M')),
    when: 'Le long d’une boucle fermée : la somme algébrique des tensions est nulle.',
    example: 'Parcours dans le sens horaire : une source traversée du − vers le + compte +E ; une résistance parcourue dans le sens de sa flèche compte +R·i (à droite du « = »), à contre-sens −R·i.',
    worked: {
      data: 'Une maille contient E₁ = 12 V traversée du − vers le +, R₁ = 100 Ω parcourue dans le sens de i₁, R₂ = 200 Ω parcourue contre la flèche de i₂, et E₂ = 3 V traversée du + vers le −. On sait que i₂ = 15 mA. Que vaut i₁ ?',
      steps: [
        'Sources, avec leur signe : $+12 - 3 = 9$ V.',
        'Résistances : $+100\\,i_1$ (dans le sens de la flèche), $-200\\,i_2$ (contre la flèche).',
        'Loi des mailles : $9 = 100\\,i_1 - 200\\,i_2$.',
        'Avec $i_2 = 0{,}015$ A : $100\\,i_1 = 9 + 200 \\times 0{,}015 = 12$, donc $i_1 = 0{,}12$ A.',
      ],
      result: 'i₁ = 120 mA',
    },
  },
  {
    id: 'serie',
    title: 'Résistances en série',
    latex: 'R_{\\mathrm{eq}} = R_1 + R_2 + \\dots',
    svg: svg(W('M10 45 H20') + R(20, 45) + W('M68 45 H82') + R(82, 45) + W('M130 45 H150') + T(44, 30, 'R₁') + T(106, 30, 'R₂')),
    when: 'Un seul chemin, sans dérivation entre elles : le même courant les traverse.',
    example: '100 Ω + 220 Ω + 470 Ω = 790 Ω.',
    worked: {
      data: 'R₁ = 100 Ω, R₂ = 220 Ω et R₃ = 470 Ω sont en série sur une source de 7,9 V. Courant, et tension aux bornes de R₂ ?',
      steps: [
        '$R_{eq} = 100 + 220 + 470 = 790$ Ω.',
        '$I = 7{,}9 / 790 = 0{,}01$ A : le même courant traverse les trois résistances.',
        '$U_2 = R_2 \\cdot I = 220 \\times 0{,}01 = 2{,}2$ V.',
        'Vérification : $1 + 2{,}2 + 4{,}7 = 7{,}9$ V ✓',
      ],
      result: 'Req = 790 Ω, I = 10 mA, U₂ = 2,2 V',
    },
  },
  {
    id: 'parallele',
    title: 'Résistances en parallèle',
    latex: '\\dfrac{1}{R_{\\mathrm{eq}}} = \\dfrac{1}{R_1} + \\dfrac{1}{R_2} \\quad\\Longrightarrow\\quad R_{\\mathrm{eq}} = \\dfrac{R_1 R_2}{R_1 + R_2}',
    svg: svg(W('M10 45 H50 M50 20 V70 M110 20 V70 M110 45 H150 M50 20 H56 M104 20 H110 M50 70 H56 M104 70 H110') + R(56, 20) + R(56, 70) + T(80, 12, 'R₁') + T(80, 88, 'R₂')),
    when: 'Les résistances relient les DEUX MÊMES nœuds : elles ont la même tension. Req est plus petite que la plus petite.',
    example: '1 kΩ ∥ 2,2 kΩ = 1000 × 2200 / 3200 = 687,5 Ω (et non 3,2 kΩ !).',
    worked: {
      data: 'R₁ = 1 kΩ et R₂ = 2,2 kΩ relient les deux mêmes nœuds. Résistance équivalente ?',
      steps: [
        'Produit : $1000 \\times 2200 = 2\\,200\\,000$.',
        'Somme : $1000 + 2200 = 3200$.',
        '$R_{eq} = 2\\,200\\,000 / 3200 = 687{,}5$ Ω.',
        'Contrôle : 687,5 Ω est bien plus petit que la plus petite des deux (1 kΩ) ✓',
      ],
      result: 'Req = 687,5 Ω',
    },
  },
  {
    id: 'diviseur-tension',
    title: 'Diviseur de tension',
    latex: 'U_2 = E\\,\\dfrac{R_2}{R_1 + R_2}',
    svg: svg(SRC(25, 45) + W('M25 35 V8 H110 V14 M25 55 V84 H110 V78') + R(110, 14, true) + '<path d="M110 62 V30" fill="none"/>' + T(130, 30, 'R₁') + T(130, 66, 'R₂') + '<circle cx="110" cy="46" r="2.5" fill="currentColor"/>'),
    when: 'Deux résistances en série sur une source, SANS charge branchée en sortie.',
    example: 'E = 10 V, R₁ = 1 kΩ, R₂ = 100 Ω : U₂ = 10 × 100/1100 ≈ 0,91 V.',
    worked: {
      data: 'E = 10 V, R₁ = 1 kΩ et R₂ = 100 Ω en série, sans charge. Tensions U₁ et U₂ ?',
      steps: [
        '$R_1 + R_2 = 1100$ Ω, donc $I = 10 / 1100 \\approx 9{,}09$ mA.',
        '$U_2 = E \\cdot R_2 / (R_1 + R_2) = 10 \\times 100 / 1100 \\approx 0{,}909$ V.',
        '$U_1 = 10 \\times 1000 / 1100 \\approx 9{,}09$ V.',
        'Vérification : $U_1 + U_2 = 10$ V ✓',
      ],
      result: 'U₁ ≈ 9,09 V, U₂ ≈ 0,91 V',
    },
  },
  {
    id: 'diviseur-courant',
    title: 'Diviseur de courant',
    latex: 'I_1 = I\\,\\dfrac{R_2}{R_1 + R_2}',
    svg: svg(W('M10 45 H50 M50 20 V70 M110 20 V70 M110 45 H150 M50 20 H56 M104 20 H110 M50 70 H56 M104 70 H110') + R(56, 20) + R(56, 70) + T(80, 12, 'R₁ : I₁') + T(80, 88, 'R₂ : I₂') + T(28, 38, 'I →')),
    when: 'Un courant I se partage entre deux résistances en parallèle. Au numérateur : la résistance de l’AUTRE branche.',
    example: 'I = 10 mA, R₁ = 1 kΩ, R₂ = 3 kΩ : I₁ = 10 × 3/4 = 7,5 mA (la branche la moins résistante reçoit le plus).',
    worked: {
      data: 'I = 10 mA se partage entre R₁ = 1 kΩ et R₂ = 3 kΩ en parallèle. Courants I₁ et I₂ ?',
      steps: [
        '$I_1 = I \\cdot R_2 / (R_1 + R_2) = 10 \\times 3000 / 4000 = 7{,}5$ mA (au numérateur : l’AUTRE résistance).',
        '$I_2 = 10 \\times 1000 / 4000 = 2{,}5$ mA.',
        'Vérification : $I_1 + I_2 = 10$ mA ✓, et même tension : $1000 \\times 0{,}0075 = 3000 \\times 0{,}0025 = 7{,}5$ V ✓',
      ],
      result: 'I₁ = 7,5 mA, I₂ = 2,5 mA',
    },
  },
  {
    id: 'superposition',
    title: 'Superposition',
    latex: 'i_k = \\sum_{\\text{sources } j} i_k^{(j)}',
    svg: svg(SRC(25, 45) + W('M25 35 V12 H135 V35 M25 55 V80 H135 V55 M80 12 V30 M80 62 V80') + R(80, 30, true) + '<path d="M128 45 H142" stroke="currentColor" stroke-width="2"/>' + T(135, 30, 'fil') + T(48, 45, 'E₁ seule')),
    when: 'Circuit linéaire à plusieurs sources : on garde une source à la fois (les autres sources de tension sont remplacées par un fil), puis on additionne les courants partiels AVEC leur signe.',
    example: 'E₁ seule donne +2 mA dans R₃, E₂ seule −0,5 mA (contre la flèche) : i₃ = 2 − 0,5 = 1,5 mA.',
    worked: {
      data: 'Figure 5.1 : E₁ = 10 V avec R₁ = 100 Ω, E₂ = 5 V avec R₂ = 20 Ω, R₃ = 10 Ω. Courant i₃ dans R₃ ?',
      steps: [
        'E₁ seule (E₂ → fil) : $R_{eq} = 100 + 20 \\parallel 10 = 106{,}67$ Ω, $I = 10 / 106{,}67 = 93{,}75$ mA.',
        'Diviseur de courant : $i_3\' = 93{,}75 \\times 20 / 30 = 62{,}5$ mA (dans le sens de la flèche).',
        'E₂ seule (E₁ → fil) : $R_{eq} = 20 + 100 \\parallel 10 = 29{,}09$ Ω, $I = 5 / 29{,}09 = 171{,}9$ mA.',
        '$i_3\'\' = 171{,}9 \\times 100 / 110 = 156{,}25$ mA (dans le sens de la flèche).',
        'Somme avec les signes : $i_3 = 62{,}5 + 156{,}25 = 218{,}75$ mA.',
      ],
      result: 'i₃ ≈ 218,8 mA',
    },
  },
  {
    id: 'thevenin',
    title: 'Théorème de Thévenin',
    latex: 'I_{\\text{charge}} = \\dfrac{E_{\\mathrm{TH}}}{R_{\\mathrm{TH}} + R_{\\text{charge}}}',
    svg: svg(SRC(25, 45) + W('M25 35 V12 H40 M88 12 H130 V25 M130 65 V80 H25 V55') + R(40, 12) + R(130, 25, true) + T(64, 30, 'R_TH') + T(30, 74, '') + T(12, 48, 'E') + T(150, 48, 'Rc')),
    when: 'Vu d’une charge, tout circuit linéaire équivaut à une source ETH (tension à vide) en série avec RTH (résistance vue, sources éteintes).',
    example: 'ETH = 7,75 V, RTH = 687,5 Ω, charge 390 Ω : I = 7,75 / 1077,5 ≈ 7,19 mA.',
    worked: {
      data: 'Figure 10.2 : E₁ = 9 V avec R₁ = 1 kΩ, E₂ = 5 V avec R₂ = 2,2 kΩ, charge 390 Ω entre A et B. Courant dans la charge ?',
      steps: [
        'Charge retirée : une boucle, $I_0 = (9 - 5) / (1000 + 2200) = 1{,}25$ mA.',
        '$E_{TH} = U_{AB}$ à vide $= 9 - 1000 \\times 0{,}00125 = 7{,}75$ V.',
        'Sources → fils : $R_{TH} = 1000 \\parallel 2200 = 687{,}5$ Ω.',
        'Charge rebranchée : $I = 7{,}75 / (687{,}5 + 390) = 7{,}75 / 1077{,}5 \\approx 7{,}19$ mA.',
        'Tension de la charge : $U = 390 \\times 0{,}00719 \\approx 2{,}80$ V.',
      ],
      result: 'I ≈ 7,19 mA, U ≈ 2,80 V',
    },
  },
  {
    id: 'millman',
    title: 'Théorème de Millman',
    latex: '\\begin{gathered} V_{N} = \\dfrac{\\sum \\pm \\frac{E_k}{R_k} + \\sum \\pm I_k}{\\sum \\frac{1}{R_k}} \\\\[6pt] i_k = \\dfrac{\\pm E_k - V_{N}}{R_k} \\end{gathered}',
    svg: svg(
      W('M20 15 H140 M20 80 H140 M20 15 V35 M20 55 V80 M80 15 V22 M80 64 V80 M140 15 V22 M140 64 V80') +
        SRC(20, 45) +
        R(80, 22, true) +
        R(140, 22, true) +
        T(80, 10, 'N') +
        T(80, 90, 'M (masse)') +
        T(36, 48, 'E1') +
        T(96, 48, 'R'),
    ),
    when: 'Toutes les branches relient les deux mêmes nœuds N et M (masse en M). Signe de E : + si sa borne + est du côté de N, − sinon. Une branche sans source compte E = 0 au numérateur, mais 1/R au dénominateur. Une source de courant compte au numérateur seulement (+ si elle entre dans N).',
    example: 'E1 = 12 V avec 3,3 kΩ, E2 = 6 V avec 470 Ω, 4,7 kΩ seule : VN = 16,40 mA / 2,643 mS ≈ 6,205 V.',
    worked: {
      data: 'R₁ = 3300 Ω avec E₁ = 12 V, R₂ = 470 Ω avec E₂ = 6 V, R₃ = 4700 Ω sans source ; les deux bornes + sont du côté de N, flèches de i₁ et i₂ vers N, de i₃ vers M. Tension VN et courants ?',
      steps: [
        'Numérateur : $+\\frac{12}{3300} + \\frac{6}{470} = 3{,}636 + 12{,}766 = 16{,}40$ mA (R₃ : 0, pas de source).',
        'Dénominateur : $\\frac{1}{3300} + \\frac{1}{470} + \\frac{1}{4700} = 0{,}3030 + 2{,}1277 + 0{,}2128 = 2{,}643$ mS (R₃ compte !).',
        '$V_N = 16{,}40 / 2{,}643 \\approx 6{,}205$ V.',
        '$i_1 = (12 - 6{,}205) / 3300 = 1{,}756$ mA ; $i_2 = (6 - 6{,}205) / 470 = -0{,}436$ mA (contre sa flèche).',
        'Vers N dans la branche de R₃ : $(0 - 6{,}205) / 4700 = -1{,}320$ mA ; la flèche de i₃ part de N, donc $i_3 = +1{,}320$ mA.',
        'Vérification (nœud N) : $1{,}756 + (-0{,}436) = 1{,}320$ mA ✓',
      ],
      result: 'VN ≈ 6,205 V, i₁ ≈ 1,756 mA, i₂ ≈ −0,436 mA, i₃ ≈ 1,320 mA',
    },
  },
  {
    id: 'puissance',
    title: 'Puissance',
    latex: 'P = U\\,I = R\\,I^2 = \\dfrac{U^2}{R} \\qquad P_{\\max} = \\dfrac{E^2}{4\\,r}',
    svg: svg(SRC(25, 45) + W('M25 35 V12 H60 M108 12 H130 V25 M130 65 V80 H25 V55') + R(60, 12) + R(130, 25, true) + T(84, 30, 'r') + T(150, 48, 'X')),
    when: 'Énergie dissipée par seconde. Transfert maximal : la charge X égale la résistance interne r (rendement 50 %).',
    example: 'E = 10 V, r = 100 Ω : Pmax = 100 / 400 = 0,25 W, obtenue pour X = 100 Ω.',
    worked: {
      data: 'E = 10 V, résistance interne r = 100 Ω, charge X = 100 Ω. Puissance reçue par X, rendement ?',
      steps: [
        '$I = E / (r + X) = 10 / 200 = 0{,}05$ A.',
        '$P_X = X \\cdot I^2 = 100 \\times 0{,}0025 = 0{,}25$ W.',
        'Puissance fournie par E : $E \\cdot I = 0{,}5$ W, donc rendement $\\eta = 0{,}25 / 0{,}5 = 50$ %.',
        'Avec X = 300 Ω : $I = 25$ mA, $P_X = 300 \\times 0{,}025^2 \\approx 0{,}19$ W, moins que 0,25 W : le maximum est bien en X = r.',
      ],
      result: 'P = 0,25 W (maximum), η = 50 %',
    },
  },
];

export const formulaById = (id: FormulaId): FormulaCard => FORMULAS.find((f) => f.id === id) as FormulaCard;
