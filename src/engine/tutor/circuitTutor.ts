/**
 * Étapes du tuteur pour les circuits à deux nœuds de l'entraînement (annexe A) :
 * Kirchhoff, superposition et Thévenin. Chaque étape calcule son attendu à
 * partir des résultats des étapes précédentes (enchaînement vérifié par les tests).
 *
 * Conventions (voir training.ts) : branche k (0, 1, 2) = résistance R(k+1)
 * parcourue par i(k+1) ; σk = f.é.m. signée (+ si la borne + est du côté de N) ;
 * sk = +1 si la flèche de ik va vers N. Le long de la branche k :
 * VN − VM = σk − Rk·(sk·ik).
 */

import { arrowsOf, branchesOf, LAYOUTS, type Method, type TrainingCircuit, type Triple } from '../training';
import { trainingSchema } from '../trainingLab';
import type { ExpectedEquation, Mistake } from './checker';
import { lnum, lq, lsum, lvar, q } from './format';
import type { Highlight, StepAnswer, Template, TutorSession, TutorStep, Unit } from './types';

interface Ctx {
  c: TrainingCircuit;
  R: Triple<number>;
  sig: Triple<number>;
  s: Triple<number>;
  /** Noms : R1…, i1…, E… (source de la branche, '' sinon). */
  rn: string[];
  cur: string[];
  src: string[];
}

function ctxOf(c: TrainingCircuit): Ctx {
  const B = branchesOf(c);
  const info = LAYOUTS[c.layout];
  return {
    c,
    R: B.map((b) => b.r) as Triple<number>,
    sig: B.map((b) => b.polarity * b.e) as Triple<number>,
    s: arrowsOf(c).map((x) => x as number) as Triple<number>,
    rn: ['R1', 'R2', 'R3'],
    cur: ['i1', 'i2', 'i3'],
    src: B.map((b, k) => (b.e !== 0 ? info.sourceNames[k] || `E${k + 1}` : '')),
  };
}

const par = (a: number, b: number) => (a * b) / (a + b);
const comps = (x: Ctx, ks: number[]) => ks.flatMap((k) => [x.rn[k], ...(x.src[k] ? [x.src[k]] : [])]);

function valueStep(
  id: string,
  title: string,
  instruction: string,
  highlight: Highlight,
  expected: number,
  unit: Unit,
  symbol: string,
  hints: [string, string, string],
  explanation: string,
  latex: string,
  extra: { mistakes?: Mistake[]; formula?: TutorStep['formula']; absTol?: number; details?: string[] } = {},
): TutorStep {
  return {
    id,
    title,
    instruction,
    highlight,
    answer: { kind: 'value', expected, unit, symbol, mistakes: extra.mistakes ?? [], absTol: extra.absTol },
    hints,
    details: extra.details,
    formula: extra.formula,
    explanation,
    latex,
    result: { name: symbol, value: expected },
  };
}

/** Équation attendue « Σ c·x + Σ sources = 0 » et son affichage « constantes = termes ». */
function eqAnswer(c: Record<string, number>, sources: { name: string; value: number }[], vars: string[], template: Template): StepAnswer {
  const expected: ExpectedEquation = { c, sources: sources.filter((x) => x.value !== 0) };
  return { kind: 'equation', expected, vars, template };
}

/** « σ… = Σ (−c)·x » : forme affichée avec les sources à gauche. */
function eqLatex(c: Record<string, number>, sources: { value: number }[], order: string[]): string {
  const k = sources.reduce((a, x) => a + x.value, 0);
  return `${lnum(k === 0 ? 0 : k)} = ${lsum(order.map((v) => [-(c[v] ?? 0), v] as [number, string]))}`;
}

const srcText = (x: Ctx, k: number) => (x.src[k] ? `${x.src[k]} (${q(Math.abs(x.sig[k]), 'V')})` : `pas de source dans la branche de ${x.rn[k]}`);

/** Terme « ±R·i » en LaTeX. */
const lterm = (sign: number, r: number, v: string) => `$${sign < 0 ? '-' : '+'}${lnum(r)}\\,${lvar(v)}$`;

/**
 * Explication d'une branche parcourue dans une maille (aide de niveau 3) :
 * `towardN` = on parcourt la branche de M vers N.
 */
function branchDetails(x: Ctx, k: number, towardN: boolean): string[] {
  const follow = towardN ? x.s[k] === 1 : x.s[k] === -1;
  const way = towardN ? 'de M vers N' : 'de N vers M';
  const out = [
    `On parcourt la branche de ${x.rn[k]} (${q(x.R[k], 'Ω')}) ${way}, ${follow ? 'dans le sens' : 'contre le sens'} de la flèche de ${x.cur[k]}, donc ${lterm(follow ? 1 : -1, x.R[k], x.cur[k])} à droite du « = ».`,
  ];
  if (x.src[k]) {
    // σ > 0 : borne + du côté de N.
    const gain = towardN ? x.sig[k] > 0 : x.sig[k] < 0;
    const E = Math.abs(x.sig[k]);
    out.push(
      `On traverse ${x.src[k]} (${q(E, 'V')}) ${gain ? 'du − vers le +' : 'du + vers le −'}, donc $${gain ? '+' : '-'}${lnum(E)}$ à gauche du « = ».`,
    );
  }
  return out;
}

/* -------------------------------- Kirchhoff -------------------------------- */

function kirchhoff(x: Ctx): TutorStep[] {
  const { R, sig, s, cur, rn, src } = x;
  const steps: TutorStep[] = [];
  const name = (k: number) => cur[k];
  const ins = [0, 1, 2].filter((k) => s[k] === 1);
  const outs = [0, 1, 2].filter((k) => s[k] === -1);
  const describe = (inn: number[], out: number[]) =>
    `${inn.map(name).join(' et ')} ${inn.length > 1 ? 'arrivent' : 'arrive'} en N ; ${out.map(name).join(' et ')} ${out.length > 1 ? 'en partent' : 'en part'}`;
  const correct = describe(ins, outs);
  const options = [correct, describe(outs, ins), 'i1, i2 et i3 arrivent toutes en N'];
  const rot = Math.round(R[0] + R[1] + R[2]) % 3;
  const shuffled = options.map((_, i) => options[(i + rot) % 3]);
  steps.push({
    id: 'k-sens',
    title: 'Sens des courants',
    instruction: `${LAYOUTS[x.c.layout].nodeHint} Les flèches fixent le sens positif de chaque courant (on les garde même si un courant s’avère négatif). D’après les flèches, que se passe-t-il au nœud N ?`,
    highlight: { arrows: true },
    answer: {
      kind: 'choice',
      options: shuffled,
      correct: shuffled.indexOf(correct),
      diagnostics: shuffled.map((o) => (o === correct ? null : o.startsWith('i1, i2 et i3') ? 'Impossible : ce qui entre dans un nœud doit en ressortir.' : 'Regarde la pointe de chaque flèche : vers N ou vers l’autre nœud ?')),
    },
    hints: [
      'Repère le nœud N sur le schéma, puis suis chaque flèche : pointe-t-elle vers N ?',
      'Loi des nœuds : la somme des courants qui arrivent = la somme des courants qui partent.',
      `${correct}.`,
    ],
    formula: 'noeuds',
    explanation: 'Les sens des flèches sont arbitraires : un résultat négatif voudra simplement dire que le courant circule dans l’autre sens.',
    latex: `\\text{${correct.replace(/i(\d)/g, 'i$1')}}`,
  });

  const nodeC = { i1: s[0], i2: s[1], i3: s[2] };
  steps.push({
    id: 'k-noeud',
    title: 'Loi des nœuds',
    instruction: 'Écris la loi des nœuds en N avec i1, i2 et i3.',
    highlight: { arrows: true },
    answer: { ...(eqAnswer(nodeC, [], ['i1', 'i2', 'i3'], { left: ['i1', 'i2', 'i3'], right: [] }) as StepAnswer & { kind: 'equation' }), expected: { c: nodeC, sources: [], node: true } },
    hints: [
      'Ce qui arrive en N égale ce qui en part.',
      'Σ courants entrants = Σ courants sortants (les flèches donnent le sens).',
      `${ins.map(name).join(' + ')} = ${outs.map(name).join(' + ')}`,
    ],
    details: [0, 1, 2].map(
      (k) => `La flèche de ${cur[k]} ${s[k] === 1 ? 'arrive en N : il fait partie des courants entrants (à gauche du « = »)' : 'part de N : il fait partie des courants sortants (à droite du « = »)'}.`,
    ),
    formula: 'noeuds',
    explanation: 'La loi des nœuds traduit la conservation de la charge : rien ne s’accumule dans un fil.',
    latex: `${ins.map((k) => lvar(cur[k])).join(' + ')} = ${outs.map((k) => lvar(cur[k])).join(' + ')}`,
  });

  // Maille M1 : branches 0 et 2 ; maille M2 : branches 2 et 1.
  const mesh = (a: number, b: number, id: string, label: string, clockwise: boolean): TutorStep => {
    const c: Record<string, number> = { [cur[a]]: -R[a] * s[a], [cur[b]]: R[b] * s[b] };
    const sources = [
      { name: src[a] || 'E', value: sig[a] },
      { name: src[b] || 'E', value: -sig[b] },
    ];
    const ans = eqAnswer(c, sources, ['i1', 'i2', 'i3'], { left: [null], right: [cur[a], cur[b]] });
    const ltx = eqLatex(c, sources, [cur[a], cur[b]]);
    return {
      id,
      title: `Maille ${label}`,
      instruction: `Écris la loi des mailles dans la maille ${label} (branches de ${rn[a]} et ${rn[b]}). Sources : ${srcText(x, a)}, ${srcText(x, b)}. Clique sur un composant du schéma pour insérer son terme.`,
      highlight: { mesh: { components: comps(x, [a, b]), clockwise, label }, arrows: true },
      answer: ans,
      hints: [
        `Parcours la maille ${label} : chaque résistance donne ±R·i selon que tu suis ou non la flèche du courant ; chaque source compte ±E selon le sens où tu la traverses.`,
        'Σ E (avec signe) = Σ R·i (avec signe), le long de la maille.',
        `$${ltx}$`,
      ],
      details: [
        `Sens de parcours choisi : on monte de M à N par la branche de ${rn[a]}, puis on redescend de N à M par celle de ${rn[b]} (l’autre sens donne la même équation multipliée par −1, acceptée aussi).`,
        ...branchDetails(x, a, true),
        ...branchDetails(x, b, false),
        ...(src[a] || src[b] ? [] : ['Aucune source dans cette maille : le membre de gauche vaut 0.']),
      ],
      formula: 'mailles',
      explanation: 'Le sens de parcours est libre : le parcourir dans l’autre sens multiplie toute l’équation par −1, ce qui est accepté.',
      latex: ltx,
    };
  };
  steps.push(mesh(0, 2, 'k-m1', 'M1', true));
  steps.push(mesh(2, 1, 'k-m2', 'M2', true));

  // Substitution de i3 = −s3·(s1·i1 + s2·i2).
  const A1 = -s[0] * (R[0] + R[2]);
  const B1 = -R[2] * s[1];
  const k1 = sig[0] - sig[2];
  const A2 = R[2] * s[0];
  const B2 = s[1] * (R[1] + R[2]);
  const k2 = sig[2] - sig[1];
  const i3expr = `${lvar('i3')} = ${lsum([
    [-s[2] * s[0], 'i1'],
    [-s[2] * s[1], 'i2'],
  ])}`;
  const sub = (id: string, label: string, A: number, B: number, srcs: { name: string; value: number }[]): TutorStep => {
    const c = { i1: A, i2: B };
    const ltx = eqLatex(c, srcs, ['i1', 'i2']);
    return {
      id,
      title: `Substitution dans ${label}`,
      instruction: `D’après la loi des nœuds, ${i3expr.replace(/[{}_\\]/g, '')}. Remplace i3 dans l’équation de ${label} et simplifie : écris une équation avec i1 et i2 seulement.`,
      highlight: { mesh: { components: comps(x, label === 'M1' ? [0, 2] : [2, 1]), clockwise: true, label } },
      answer: eqAnswer(c, srcs, ['i1', 'i2'], { left: [null], right: ['i1', 'i2'] }),
      hints: [
        'Remplace i3 par son expression, développe, puis regroupe les termes en i1 et en i2.',
        `$${i3expr}$`,
        `$${ltx}$`,
      ],
      details: (() => {
        const [a, b] = label === 'M1' ? [0, 2] : [2, 1];
        const other = a === 2 ? b : a; // branche de i1 ou de i2 dans cette maille
        const coef3 = a === 2 ? R[2] * s[2] : -R[2] * s[2];
        return [
          `Dans ${label}, le terme de i3 est ${lterm(Math.sign(coef3), Math.abs(coef3), 'i3')} (à droite du « = »).`,
          `On remplace i3 : ${lterm(Math.sign(coef3), Math.abs(coef3), 'i3')} devient $${lsum([
            [coef3 * -s[2] * s[0], 'i1'],
            [coef3 * -s[2] * s[1], 'i2'],
          ])}$.`,
          `On ajoute ces termes à celui de ${cur[other]} déjà présent, et on regroupe : $${ltx}$.`,
        ];
      })(),
      formula: 'noeuds',
      explanation: 'Deux équations, deux inconnues : on peut maintenant éliminer i1.',
      latex: ltx,
    };
  };
  const s1 = [
    { name: src[0] || 'E', value: sig[0] },
    { name: src[2] || 'E', value: -sig[2] },
  ];
  const s2 = [
    { name: src[2] || 'E', value: sig[2] },
    { name: src[1] || 'E', value: -sig[1] },
  ];
  steps.push(sub('k-sub1', 'M1', A1, B1, s1));
  steps.push(sub('k-sub2', 'M2', A2, B2, s2));

  // Élimination de i1 : i1 = −(B1·i2 + k1)/A1.
  const f = A2 / A1;
  const ci2 = B2 - f * B1;
  const elimSources: { name: string; value: number }[] = [];
  const addSrc = (n: string, v: number) => {
    const e = elimSources.find((y) => y.name === n);
    if (e) e.value += v;
    else elimSources.push({ name: n, value: v });
  };
  s2.forEach((y) => addSrc(y.name, y.value));
  s1.forEach((y) => addSrc(y.name, -f * y.value));
  const kElim = k2 - f * k1;
  const elimLtx = `${lnum(ci2)}\\,${lvar('i2')} = ${lnum(-kElim)}`;
  steps.push({
    id: 'k-elim',
    title: 'Éliminer i1',
    instruction: 'Tire i1 de la première équation et remplace-le dans la seconde : écris l’équation qui ne contient plus que i2.',
    highlight: {},
    answer: eqAnswer({ i2: ci2 }, elimSources, ['i2'], { left: ['i2'], right: [null] }),
    hints: [
      'De la première : i1 = −(B1·i2 + k1)/A1. Remplace dans la seconde, puis regroupe.',
      `$i_{1} = ${lsum([[-B1 / A1, 'i2']])} ${-k1 / A1 >= 0 ? '+' : '-'} ${lnum(Math.abs(k1 / A1))}$`,
      `$${elimLtx}$`,
    ],
    explanation: 'Une équation, une inconnue : il ne reste qu’à diviser.',
    latex: elimLtx,
  });

  const i2 = -kElim / ci2;
  steps.push(
    valueStep(
      'k-i2',
      'Calculer i2',
      'Calcule i2 (choisis l’unité).',
      { lit: [rn[1]] },
      i2,
      'A',
      'i2',
      ['Divise le terme constant par le coefficient de i2.', `$i_{2} = ${lnum(-kElim)} / ${lnum(ci2)}$`, `$i_{2} = ${lq(i2, 'A')}$`],
      i2 < 0 ? 'i2 est négatif : le courant circule dans le sens opposé à sa flèche.' : 'i2 est positif : il circule dans le sens de sa flèche.',
      `i_{2} = ${lq(i2, 'A')}`,
      { formula: 'ohm' },
    ),
  );
  const i1 = -(B1 * i2 + k1) / A1;
  steps.push(
    valueStep(
      'k-i1',
      'Calculer i1',
      'Calcule i1 à partir de la première équation (avec i2 trouvé).',
      { lit: [rn[0]] },
      i1,
      'A',
      'i1',
      ['Remplace i2 par sa valeur dans l’équation en i1 et i2 de la maille M1.', `$${lnum(A1)}\\,i_{1} ${B1 >= 0 ? '+' : '-'} ${lnum(Math.abs(B1))}\\,i_{2} ${k1 >= 0 ? '+' : '-'} ${lnum(Math.abs(k1))} = 0$`, `$i_{1} = ${lq(i1, 'A')}$`],
      'On garde le signe : il dit si le courant suit sa flèche.',
      `i_{1} = ${lq(i1, 'A')}`,
    ),
  );
  const i3 = -s[2] * (s[0] * i1 + s[1] * i2);
  steps.push(
    valueStep(
      'k-i3',
      'Calculer i3',
      'Calcule i3 avec la loi des nœuds.',
      { lit: [rn[2]], arrows: true },
      i3,
      'A',
      'i3',
      ['Reprends la loi des nœuds et remplace i1 et i2 par leurs valeurs (avec leur signe).', `$${i3expr}$`, `$i_{3} = ${lq(i3, 'A')}$`],
      'Les trois courants sont trouvés.',
      `i_{3} = ${lq(i3, 'A')}`,
      { mistakes: [{ value: i1 + i2, message: 'Tu as additionné i1 et i2 sans regarder les flèches : reprends la loi des nœuds écrite plus haut.' }] },
    ),
  );
  const t = [sig[0], -R[0] * s[0] * i1, -sig[1], R[1] * s[1] * i2];
  const residual = t.reduce((a, b) => a + b, 0);
  steps.push(
    valueStep(
      'k-verif',
      'Vérification',
      `Vérifie sur la grande maille (branches de ${rn[0]} et ${rn[1]}) : calcule la somme des tensions le long de la maille. Elle doit être nulle (aux arrondis près).`,
      { mesh: { components: comps(x, [0, 1]), clockwise: true, label: 'M' } },
      residual,
      'V',
      'ΣU',
      [
        'Parcours la grande maille : additionne les f.é.m. et retranche les R·i, avec les signes.',
        'Σ E − Σ R·i = 0',
        `$${lnum(sig[0])} - ${lnum(R[0] * s[0])}\\times${lnum(i1)} - (${lnum(sig[1])}) + ${lnum(R[1] * s[1])}\\times${lnum(i2)} \\approx 0$`,
      ],
      'La loi des mailles est vérifiée aussi sur la grande maille : les calculs sont cohérents.',
      `\\Sigma U \\approx 0`,
      {
        absTol: 0.01 * t.reduce((a, b) => a + Math.abs(b), 0),
        formula: 'mailles',
        details: [`On monte de M à N par la branche de ${rn[0]}, puis on redescend de N à M par celle de ${rn[1]}.`, ...branchDetails(x, 0, true), ...branchDetails(x, 1, false)],
      },
    ),
  );
  return steps;
}

/* ------------------------------- Superposition ------------------------------- */

function superposition(x: Ctx): TutorStep[] {
  const { R, sig, s, rn, src, cur } = x;
  const steps: TutorStep[] = [];
  const active = [0, 1, 2].filter((k) => sig[k] !== 0);
  const contrib: number[][] = [];
  for (const j of active) {
    const [a, b] = [0, 1, 2].filter((k) => k !== j);
    const others = active.filter((k) => k !== j).map((k) => src[k]);
    const E = Math.abs(sig[j]);
    const sj = src[j];
    const p = par(R[a], R[b]);
    const req = R[j] + p;
    const wiredH = { wired: others, lit: [rn[j], sj] };
    steps.push(
      valueStep(
        `s-${sj}-req`,
        `${sj} seule : Req`,
        `${sj} agit seule : ${others.length ? `${others.join(' et ')} ${others.length > 1 ? 'sont remplacées' : 'est remplacée'} par un fil` : 'les autres branches n’ont pas de source'}. Calcule la résistance équivalente Req vue par ${sj}.`,
        { ...wiredH, merge: { components: [rn[a], rn[b]], label: `${rn[a]} ∥ ${rn[b]}` } },
        req,
        'Ω',
        `Req(${sj})`,
        [
          `${rn[a]} et ${rn[b]} relient les deux mêmes nœuds : elles sont en parallèle. ${rn[j]} est en série avec la source.`,
          `Req = ${rn[j]} + ${rn[a]}·${rn[b]}/(${rn[a]} + ${rn[b]})`,
          `$R_{eq} = ${lq(R[j], 'Ω')} + ${lq(p, 'Ω')} = ${lq(req, 'Ω')}$`,
        ],
        `Vue de ${sj}, le circuit se réduit à ${q(req, 'Ω')}.`,
        `R_{eq}(${sj}) = ${lq(req, 'Ω')}`,
        {
          formula: 'parallele',
          mistakes: [
            { value: R[0] + R[1] + R[2], message: `Tu as additionné les trois résistances : ${rn[a]} et ${rn[b]} relient les deux mêmes nœuds N et M, elles sont en parallèle. Utilise ${rn[a]}·${rn[b]}/(${rn[a]} + ${rn[b]}), puis ajoute ${rn[j]}.` },
            { value: p, message: `Tu as oublié ${rn[j]}, en série avec la source.` },
          ],
        },
      ),
    );
    const I = E / req;
    steps.push(
      valueStep(
        `s-${sj}-i`,
        `${sj} seule : courant total`,
        `Calcule le courant total I débité par ${sj} (qui sort de sa borne +).`,
        { ...wiredH, merge: { components: [rn[a], rn[b]], label: `${rn[a]} ∥ ${rn[b]}` } },
        I,
        'A',
        `I(${sj})`,
        ['Loi d’Ohm sur le circuit réduit.', 'I = E / Req', `$I = ${lq(E, 'V')} / ${lq(req, 'Ω')} = ${lq(I, 'A')}$`],
        `${sj} débite ${q(I, 'A')} dans ${rn[j]}.`,
        `I(${sj}) = ${lq(I, 'A')}`,
        { formula: 'ohm', mistakes: [{ value: E / R[j], message: `Le courant dépend de toute la résistance vue par ${sj} (Req), pas seulement de ${rn[j]}.` }] },
      ),
    );
    const Ia = (I * R[b]) / (R[a] + R[b]);
    steps.push(
      valueStep(
        `s-${sj}-ia`,
        `${sj} seule : diviseur`,
        `Ce courant se partage entre ${rn[a]} et ${rn[b]}. Calcule l’intensité dans ${rn[a]} (diviseur de courant).`,
        { ...wiredH, lit: [rn[a]] },
        Ia,
        'A',
        `I(${rn[a]})`,
        [
          'Diviseur de courant : la branche la moins résistante reçoit le plus de courant.',
          `I(${rn[a]}) = I · ${rn[b]} / (${rn[a]} + ${rn[b]})`,
          `$I_{${rn[a]}} = ${lq(I, 'A')} \\times ${lq(R[b], 'Ω')} / ${lq(R[a] + R[b], 'Ω')} = ${lq(Ia, 'A')}$`,
        ],
        'Au numérateur : la résistance de l’AUTRE branche.',
        `I(${rn[a]}) = ${lq(Ia, 'A')}`,
        {
          formula: 'diviseur-courant',
          mistakes: [
            { value: (I * R[a]) / (R[a] + R[b]), message: `Mauvaise branche au numérateur : pour le courant dans ${rn[a]}, on multiplie par ${rn[b]} (l’autre branche).` },
            { value: I / 2, message: 'Le courant ne se partage en deux moitiés que si les deux résistances sont égales.' },
          ],
        },
      ),
    );
    const Ib = I - Ia;
    steps.push(
      valueStep(
        `s-${sj}-ib`,
        `${sj} seule : autre branche`,
        `Calcule l’intensité dans ${rn[b]}.`,
        { ...wiredH, lit: [rn[b]] },
        Ib,
        'A',
        `I(${rn[b]})`,
        ['Loi des nœuds : le courant total se partage entre les deux branches.', `I(${rn[b]}) = I − I(${rn[a]})`, `$I_{${rn[b]}} = ${lq(Ib, 'A')}$`],
        'Les deux courants partiels redonnent bien le courant total.',
        `I(${rn[b]}) = ${lq(Ib, 'A')}`,
        { formula: 'diviseur-courant', mistakes: Math.abs(Ia - Ib) > 0.02 * I ? [{ value: Ia, message: `C’est le courant de ${rn[a]} : celui de ${rn[b]} est le reste.` }] : [] },
      ),
    );
    // Sens des courants partiels : le courant sort de la borne + de la source.
    const toN = Math.sign(sig[j]);
    const row = [0, 0, 0];
    row[j] = s[j] * toN * I;
    row[a] = s[a] * -toN * Ia;
    row[b] = s[b] * -toN * Ib;
    contrib.push(row);
  }
  for (let k = 0; k < 3; k++) {
    const total = contrib.reduce((acc, r) => acc + r[k], 0);
    const abs = contrib.reduce((acc, r) => acc + Math.abs(r[k]), 0);
    const parts = contrib.map((r, idx) => `${src[active[idx]]} : ${q(r[k], 'A')}`).join(' ; ');
    steps.push(
      valueStep(
        `s-somme-${cur[k]}`,
        `Somme : ${cur[k]}`,
        `Additionne les contributions de chaque source au courant ${cur[k]}, avec leur signe : + si le courant partiel suit la flèche de ${cur[k]}, − sinon.`,
        { lit: [rn[k]], arrows: true },
        total,
        'A',
        cur[k],
        [
          'Pour chaque source, regarde le sens du courant partiel dans cette branche par rapport à la flèche.',
          `${cur[k]} = Σ contributions (avec signe)`,
          `Contributions : ${parts}. Donc ${cur[k]} = ${q(total, 'A')}.`,
        ],
        total < 0 ? `${cur[k]} est négatif : il circule contre sa flèche.` : `${cur[k]} circule dans le sens de sa flèche.`,
        `${lvar(cur[k])} = ${lq(total, 'A')}`,
        {
          formula: 'superposition',
          details: contrib.map(
            (r, idx) =>
              `Avec ${src[active[idx]]} seule, le courant dans la branche de ${rn[k]} vaut ${q(Math.abs(r[k]), 'A')} et circule ${r[k] >= 0 ? 'dans le sens' : 'contre le sens'} de la flèche de ${cur[k]} : il compte ${r[k] >= 0 ? '+' : '−'}${q(Math.abs(r[k]), 'A')}.`,
          ),
          mistakes: Math.abs(abs - Math.abs(total)) > 0.02 * abs ? [{ value: abs, message: 'Tu as additionné les valeurs absolues : un courant partiel compte négativement s’il circule contre la flèche.' }] : [],
        },
      ),
    );
  }
  return steps;
}

/* --------------------------------- Thévenin --------------------------------- */

function thevenin(x: Ctx): TutorStep[] {
  const { R, sig, s, rn, src } = x;
  const steps: TutorStep[] = [];
  const load = [rn[2], ...(src[2] ? [src[2]] : [])];
  const loopSrc = [src[0], src[1]].filter(Boolean);
  const I0 = (sig[0] - sig[1]) / (R[0] + R[1]);
  steps.push(
    valueStep(
      't-i0',
      'Retirer la charge',
      `On cherche le générateur de Thévenin vu par la branche de ${rn[2]} (la charge), qu’on retire. Il reste une seule boucle : calcule le courant I0 qui la parcourt, compté vers N dans la branche de ${rn[0]}.`,
      { hidden: load, mesh: { components: comps(x, [0, 1]), clockwise: true, label: 'boucle' } },
      I0,
      'A',
      'I0',
      [
        'Une seule maille : loi d’Ohm généralisée, Σ E = Σ R · I0.',
        `I0 = (E de ${rn[0]} − E de ${rn[1]}) / (${rn[0]} + ${rn[1]}), avec les signes des sources`,
        `$I_{0} = (${lnum(sig[0])} - (${lnum(sig[1])})) / ${lq(R[0] + R[1], 'Ω')} = ${lq(I0, 'A')}$`,
      ],
      'Sans la charge, les deux branches restantes sont en série.',
      `I_{0} = ${lq(I0, 'A')}`,
      {
        formula: 'mailles',
        mistakes: sig[1] !== 0 ? [{ value: (sig[0] + sig[1]) / (R[0] + R[1]), message: 'Signe des sources : en parcourant la boucle, vérifie dans quel sens tu traverses chacune (du − vers le + : +E).' }] : [],
      },
    ),
  );
  const eth = sig[0] - R[0] * I0;
  steps.push(
    valueStep(
      't-eth',
      'ETH',
      'Calcule ETH = VN − VM, la tension à vide entre les bornes de la charge.',
      { hidden: load, lit: [rn[0], ...(src[0] ? [src[0]] : [])] },
      eth,
      'V',
      'ETH',
      [
        `Pars de M, remonte la branche de ${rn[0]} jusqu’à N : tu gagnes la f.é.m., tu perds R·I0.`,
        `ETH = E − ${rn[0]}·I0 (branche de ${rn[0]})`,
        `$E_{TH} = ${lnum(sig[0])} - ${lq(R[0], 'Ω')} \\times ${lq(I0, 'A')} = ${lq(eth, 'V')}$`,
      ],
      'ETH est la tension que mesurerait un voltmètre à la place de la charge.',
      `E_{\\mathrm{TH}} = ${lq(eth, 'V')}`,
      {
        formula: 'thevenin',
        mistakes: [
          { value: sig[0] + R[0] * I0, message: `Signe de la chute dans ${rn[0]} : en suivant le courant, la tension baisse de R·I0.` },
          ...(R[0] * I0 !== 0 ? [{ value: sig[0], message: `Tu as oublié la chute de tension dans ${rn[0]}.` }] : []),
        ],
      },
    ),
  );
  const rth = par(R[0], R[1]);
  steps.push(
    valueStep(
      't-rth',
      'RTH',
      `Éteins les sources (${loopSrc.join(' et ') || 'aucune'} → fil). Réduis le circuit pas à pas : calcule la résistance RTH vue entre N et M.`,
      { hidden: load, wired: loopSrc, merge: { components: [rn[0], rn[1]], label: `${rn[0]} ∥ ${rn[1]}` } },
      rth,
      'Ω',
      'RTH',
      [
        `Sources éteintes, ${rn[0]} et ${rn[1]} relient toutes les deux N à M.`,
        `Deux résistances en parallèle : RTH = ${rn[0]}·${rn[1]}/(${rn[0]} + ${rn[1]}).`,
        `$R_{TH} = ${lq(R[0], 'Ω')} \\parallel ${lq(R[1], 'Ω')} = ${lq(rth, 'Ω')}$`,
      ],
      'Le générateur de Thévenin est trouvé : ETH en série avec RTH.',
      `R_{\\mathrm{TH}} = ${lq(rth, 'Ω')}`,
      { formula: 'parallele', mistakes: [{ value: R[0] + R[1], message: `${rn[0]} et ${rn[1]} relient toutes les deux N à M : elles sont en parallèle, pas en série. Utilise ${rn[0]}·${rn[1]}/(${rn[0]} + ${rn[1]}).` }] },
    ),
  );
  const iN = (sig[2] - eth) / (R[2] + rth);
  const i3 = s[2] * iN;
  steps.push(
    valueStep(
      't-i3',
      'Courant de charge',
      `Rebranche la charge (${rn[2]}${src[2] ? ` et ${src[2]}` : ''}) sur le générateur de Thévenin et calcule i3 (signé selon sa flèche).`,
      { lit: load, wired: loopSrc, merge: { components: [rn[0], rn[1]], label: 'ETH, RTH' }, arrows: true },
      i3,
      'A',
      'i3',
      [
        'Une seule maille : ETH, RTH et la charge en série.',
        'I = (ΣE) / (RTH + Rcharge)',
        `$i_{3} = ${lq(i3, 'A')}$`,
      ],
      'C’est tout l’intérêt de Thévenin : un circuit compliqué vu par une charge devient une seule maille.',
      `i_{3} = ${lq(i3, 'A')}`,
      {
        formula: 'thevenin',
        mistakes: [{ value: (s[2] * (sig[2] - eth)) / R[2], message: 'Tu as oublié RTH : elle est en série avec la charge.' }],
      },
    ),
  );
  const v = sig[2] - R[2] * iN;
  steps.push(
    valueStep(
      't-v',
      'Tension VN − VM',
      'Calcule la tension VN − VM aux bornes de la charge.',
      { lit: load },
      v,
      'V',
      'U',
      ['Le long de la branche de la charge : VN − VM = E − R·I (vers N).', 'U = ETH − RTH·I', `$U = ${lq(v, 'V')}$`],
      'Avec cette tension, on retrouve les autres courants.',
      `V_{N} - V_{M} = ${lq(v, 'V')}`,
      { formula: 'ohm' },
    ),
  );
  for (const k of [0, 1]) {
    const ik = (s[k] * (sig[k] - v)) / R[k];
    steps.push(
      valueStep(
        `t-i${k + 1}`,
        `Retour : i${k + 1}`,
        `Retour au circuit complet : calcule i${k + 1} dans la branche de ${rn[k]}.`,
        { lit: [rn[k], ...(src[k] ? [src[k]] : [])], arrows: true },
        ik,
        'A',
        `i${k + 1}`,
        ['Loi d’Ohm sur la branche : la tension aux bornes de la résistance est E − (VN − VM).', `i = (E − U) / ${rn[k]} (signe selon la flèche)`, `$i_{${k + 1}} = ${lq(ik, 'A')}$`],
        'Les trois courants sont trouvés.',
        `i_{${k + 1}} = ${lq(ik, 'A')}`,
        { formula: 'ohm' },
      ),
    );
  }
  return steps;
}

/* --------------------------------- Millman --------------------------------- */

/** Mélange déterministe (même rotation que l'étape « sens des courants » de Kirchhoff). */
function rotate<T>(xs: T[], seed: number): T[] {
  const r = Math.round(seed) % xs.length;
  return xs.map((_, i) => xs[(i + r) % xs.length]);
}

function millman(x: Ctx): TutorStep[] {
  const { R, sig, s, rn, src, cur } = x;
  const steps: TutorStep[] = [];
  const all = comps(x, [0, 1, 2]);

  // 1. Choix du nœud.
  const good = 'M est la masse (VM = 0) : la seule inconnue est VN, la tension commune aux trois branches.';
  const opts = [good, 'Il faut trois inconnues, i1, i2 et i3, comme avec Kirchhoff.', 'Chaque branche a sa propre tension : il faut une inconnue par branche.'];
  const shuffled = rotate(opts, R[0] + R[1] + R[2]);
  steps.push({
    id: 'm-noeud',
    title: 'Choix du nœud',
    instruction: `${LAYOUTS[x.c.layout].nodeHint} Les trois branches relient toutes N à M. Pour appliquer Millman, que choisit-on comme référence et comme inconnue ?`,
    highlight: { lit: all },
    answer: {
      kind: 'choice',
      options: shuffled,
      correct: shuffled.indexOf(good),
      diagnostics: shuffled.map((o) =>
        o === good
          ? null
          : o.startsWith('Il faut trois')
            ? 'C’est la démarche de Kirchhoff. Millman ramène tout à une seule inconnue : la tension VN, avec M comme masse.'
            : 'Les trois branches sont branchées entre les deux mêmes nœuds N et M : elles sont en parallèle et ont toutes la même tension VN − VM.',
      ),
    },
    hints: [
      'Regarde où arrivent les trois branches : aux deux mêmes nœuds.',
      'Des branches en parallèle ont la même tension. Avec VM = 0, cette tension vaut VN.',
      good,
    ],
    formula: 'millman',
    explanation: 'Une seule inconnue (VN) au lieu de trois courants : c’est tout l’intérêt de Millman pour les circuits à deux nœuds.',
    latex: 'V_{M} = 0,\\ \\text{inconnue : } V_{N}',
  });

  // 2. Identifier chaque branche (signe de la source vu depuis N).
  for (let k = 0; k < 3; k++) {
    if (src[k]) {
      const E = Math.abs(sig[k]);
      const plus = `+${src[k]}/${rn[k]} : la borne + de ${src[k]} est du côté de N`;
      const minus = `−${src[k]}/${rn[k]} : la borne + de ${src[k]} est du côté de M`;
      const zero = `0 : ${src[k]} est en série avec ${rn[k]}, elle ne compte pas`;
      const correct = sig[k] > 0 ? plus : minus;
      const options = rotate([plus, minus, zero], R[k]);
      steps.push({
        id: `m-branche-${k + 1}`,
        title: `Branche de ${rn[k]}`,
        instruction: `Branche de ${rn[k]} (${q(R[k], 'Ω')}) avec la source ${src[k]} (${q(E, 'V')}). Avec quel signe ce terme entre-t-il au numérateur de Millman ?`,
        highlight: { lit: [rn[k], src[k]] },
        answer: {
          kind: 'choice',
          options,
          correct: options.indexOf(correct),
          diagnostics: options.map((o) =>
            o === correct
              ? null
              : o === zero
                ? `Chaque source compte au numérateur, divisée par la résistance de sa branche : ${src[k]}/${rn[k]}.`
                : `Signe de source inversé : regarde de quel côté se trouve la borne + de ${src[k]} sur le schéma. Borne + du côté de N : la source pousse VN vers le haut, signe +.`,
          ),
        },
        hints: [
          `Repère la borne + de ${src[k]} : est-elle tournée vers N ou vers M ?`,
          'Signe + si la source pousse le potentiel de N vers le haut (borne + du côté de N), − sinon.',
          `${correct}.`,
        ],
        details: [
          `${src[k]} a sa borne + du côté de ${sig[k] > 0 ? 'N' : 'M'} : en allant de M vers N dans sa branche, on ${sig[k] > 0 ? 'gagne' : 'perd'} ${q(E, 'V')}, donc le terme vaut $${sig[k] > 0 ? '+' : '-'}${lnum(E)} / ${lnum(R[k])}$.`,
        ],
        formula: 'millman',
        explanation: `Ce terme vaut ${sig[k] > 0 ? '+' : '−'}${q(E, 'V')} / ${q(R[k], 'Ω')} = ${q(sig[k] / R[k], 'A')}.`,
        latex: `${sig[k] > 0 ? '+' : '-'}\\dfrac{${lvar(src[k])}}{${lvar(rn[k])}}`,
      });
    } else {
      const correct = `0 au numérateur, mais 1/${rn[k]} compte au dénominateur`;
      const forget = `Rien : sans source, la branche de ${rn[k]} ne compte pas`;
      const options = rotate([correct, forget, `${rn[k]} au numérateur`], R[k]);
      steps.push({
        id: `m-branche-${k + 1}`,
        title: `Branche de ${rn[k]}`,
        instruction: `La branche de ${rn[k]} (${q(R[k], 'Ω')}) n’a pas de source. Comment compte-t-elle dans la formule de Millman ?`,
        highlight: { lit: [rn[k]] },
        answer: {
          kind: 'choice',
          options,
          correct: options.indexOf(correct),
          diagnostics: options.map((o) =>
            o === correct
              ? null
              : o === forget
                ? `Branche oubliée : même sans source, ${rn[k]} laisse passer du courant entre N et M. Elle compte avec E = 0 au numérateur, mais 1/${rn[k]} reste au dénominateur.`
                : `Le numérateur additionne des E/R (des courants) : sans source, E = 0 et le terme est nul. ${rn[k]} intervient au dénominateur, sous forme de 1/${rn[k]}.`,
          ),
        },
        hints: ['Une branche sans source, c’est une source de 0 V.', 'Terme du numérateur : 0/R = 0. Terme du dénominateur : 1/R.', `${correct}.`],
        formula: 'millman',
        explanation: `Oublier ${rn[k]} au dénominateur est l’erreur la plus fréquente avec Millman.`,
        latex: `\\dfrac{0}{${lvar(rn[k])}},\\ \\dfrac{1}{${lvar(rn[k])}}`,
      });
    }
  }

  // 3. Numérateur Σ ±E/R (A).
  const num = sig.reduce((a, e, k) => a + e / R[k], 0);
  const withSrc = [0, 1, 2].filter((k) => src[k]);
  const numTex = withSrc.map((k, j) => `${sig[k] < 0 ? '-' : j ? '+' : ''} \\dfrac{${lvar(src[k])}}{${lvar(rn[k])}}`).join(' ');
  steps.push(
    valueStep(
      'm-num',
      'Numérateur',
      'Calcule le numérateur de Millman : la somme des ±E/R de chaque branche (choisis l’unité).',
      { lit: all },
      num,
      'A',
      'ΣE/R',
      [
        'Chaque source divisée par la résistance de sa branche, avec le signe trouvé à l’étape précédente.',
        `$\\Sigma = ${numTex}$`,
        `$\\Sigma = ${withSrc.map((k, i) => `${sig[k] < 0 ? '-' : i ? '+' : ''} ${lnum(Math.abs(sig[k]))}/${lnum(R[k])}`).join(' ')} = ${lq(num, 'A')}$`,
      ],
      'Le numérateur est un courant : c’est le courant qui circulerait de M vers N si l’on reliait N à M par un fil.',
      `\\Sigma \\tfrac{E}{R} = ${lq(num, 'A')}`,
      {
        formula: 'millman',
        details: withSrc.map((k) => `${src[k]} : borne + du côté de ${sig[k] > 0 ? 'N' : 'M'}, donc $${sig[k] > 0 ? '+' : '-'}${lnum(Math.abs(sig[k]))} / ${lnum(R[k])} = ${lq(sig[k] / R[k], 'A')}$.`),
        mistakes: [
          ...withSrc.map((k) => ({ value: num - (2 * sig[k]) / R[k], message: `Signe de ${src[k]} inversé : sa borne + est du côté de ${sig[k] > 0 ? 'N, le terme est positif' : 'M, le terme est négatif'}.` })),
          ...(withSrc.length > 1 ? [{ value: -num, message: 'Tous les signes sont inversés : + quand la borne + est du côté de N.' }] : []),
          { value: sig.reduce((a, e) => a + e, 0), message: 'Tu as additionné les tensions : chaque source doit être divisée par la résistance de sa branche (E/R).' },
        ],
      },
    ),
  );

  // 4. Dénominateur Σ 1/R (S).
  const den = R.reduce((a, r) => a + 1 / r, 0);
  const sumR = R[0] + R[1] + R[2];
  const noSrc = [0, 1, 2].filter((k) => !src[k]);
  steps.push(
    valueStep(
      'm-den',
      'Dénominateur',
      'Calcule le dénominateur : la somme des conductances 1/R des trois branches (en siemens, S).',
      { lit: x.rn },
      den,
      'S',
      'Σ1/R',
      [
        'Toutes les branches comptent, avec ou sans source.',
        `$\\Sigma = \\dfrac{1}{${lvar('R1')}} + \\dfrac{1}{${lvar('R2')}} + \\dfrac{1}{${lvar('R3')}}$`,
        `$\\Sigma = 1/${lnum(R[0])} + 1/${lnum(R[1])} + 1/${lnum(R[2])} = ${lq(den, 'S')}$`,
      ],
      'Le dénominateur est la conductance totale entre N et M, sources éteintes.',
      `\\Sigma \\tfrac{1}{R} = ${lq(den, 'S')}`,
      {
        formula: 'millman',
        details: [0, 1, 2].map((k) => `${rn[k]} : $1/${lnum(R[k])} = ${lq(1 / R[k], 'S')}$${src[k] ? '' : ' (branche sans source : elle compte quand même)'}.`),
        mistakes: [
          ...noSrc.map((k) => ({ value: den - 1 / R[k], message: `Branche sans source oubliée : ${rn[k]} compte aussi au dénominateur (1/${rn[k]}), même si elle n’a pas de source.` })),
          { value: sumR, message: 'Tu as additionné les résistances : le dénominateur est la somme des conductances 1/R, pas des R.' },
          { value: 1 / sumR, message: 'Tu as pris 1/(R1 + R2 + R3) : il faut additionner les inverses, 1/R1 + 1/R2 + 1/R3.' },
        ],
      },
    ),
  );

  // 5. VN.
  const v = num / den;
  steps.push(
    valueStep(
      'm-vn',
      'Tension VN',
      'Calcule VN = numérateur / dénominateur (M est la masse).',
      { lit: all, arrows: false },
      v,
      'V',
      'VN',
      ['Divise le numérateur (A) par le dénominateur (S) : A / S = V.', `$V_{N} = \\dfrac{\\Sigma \\pm E/R}{\\Sigma 1/R}$`, `$V_{N} = ${lq(num, 'A')} / ${lq(den, 'S')} = ${lq(v, 'V')}$`],
      v < 0 ? 'VN est négatif : le nœud N est plus bas que la masse.' : 'VN est la tension commune aux trois branches.',
      `V_{N} = ${lq(v, 'V')}`,
      {
        formula: 'millman',
        mistakes: [
          { value: num * den, message: 'Tu as multiplié : VN = numérateur ÷ dénominateur.' },
          { value: num * sumR, message: 'Le dénominateur est Σ 1/R : diviser par Σ 1/R n’est pas multiplier par Σ R.' },
          { value: den / num, message: 'Fraction retournée : VN = (Σ ±E/R) / (Σ 1/R).' },
        ],
      },
    ),
  );

  // 6. Courants selon les flèches.
  for (let k = 0; k < 3; k++) {
    const toward = (sig[k] - v) / R[k]; // courant vers N dans la branche
    const ik = s[k] * toward;
    const mistakes: Mistake[] = [{ value: -ik, message: `Mauvais sens : (${src[k] ? '±E' : '0'} − VN)/${rn[k]} donne le courant qui va vers N dans la branche. La flèche de ${cur[k]} ${s[k] === 1 ? 'va vers N : on garde ce signe' : 'part de N : on change le signe'}.` }];
    if (src[k]) {
      mistakes.push({ value: (s[k] * (-sig[k] - v)) / R[k], message: `Signe de ${src[k]} inversé dans (±E − VN) : sa borne + est du côté de ${sig[k] > 0 ? 'N, on compte +E' : 'M, on compte −E'}.` });
      mistakes.push({ value: (s[k] * -v) / R[k], message: `Tu as oublié ${src[k]} : dans cette branche, la tension aux bornes de ${rn[k]} est ±E − VN.` });
    }
    steps.push(
      valueStep(
        `m-i${k + 1}`,
        `Calculer ${cur[k]}`,
        `Calcule ${cur[k]} dans la branche de ${rn[k]}, signé selon sa flèche.`,
        { lit: [rn[k], ...(src[k] ? [src[k]] : [])], arrows: true },
        ik,
        'A',
        cur[k],
        [
          `La tension aux bornes de ${rn[k]} est ${src[k] ? '±E' : '0'} − VN ; la loi d’Ohm donne le courant vers N. Compare ensuite au sens de la flèche.`,
          `${cur[k]} = ${s[k] === 1 ? '' : '−'}(${src[k] ? `${sig[k] > 0 ? '+' : '−'}${src[k]}` : '0'} − VN) / ${rn[k]}`,
          `$${lvar(cur[k])} = ${s[k] === 1 ? '' : '-'}(${lnum(sig[k])} - (${lnum(v)})) / ${lnum(R[k])} = ${lq(ik, 'A')}$`,
        ],
        ik < 0 ? `${cur[k]} est négatif : le courant circule contre sa flèche (on garde la flèche).` : `${cur[k]} circule dans le sens de sa flèche.`,
        `${lvar(cur[k])} = ${lq(ik, 'A')}`,
        {
          formula: 'millman',
          details: [
            `Vers N dans la branche : $(${lnum(sig[k])} - (${lnum(v)})) / ${lnum(R[k])} = ${lq(toward, 'A')}$.`,
            `La flèche de ${cur[k]} ${s[k] === 1 ? 'va vers N : même sens, on garde le signe' : 'part de N : sens opposé, on change le signe'}, donc ${cur[k]} = ${q(ik, 'A')}.`,
          ],
          mistakes,
        },
      ),
    );
  }

  // 7. Vérification : loi des nœuds en N.
  const i = [0, 1, 2].map((k) => (s[k] * (sig[k] - v)) / R[k]);
  const ins = [0, 1, 2].filter((k) => s[k] === 1);
  const outs = [0, 1, 2].filter((k) => s[k] === -1);
  const residual = ins.reduce((a, k) => a + i[k], 0) - outs.reduce((a, k) => a + i[k], 0);
  steps.push(
    valueStep(
      'm-verif',
      'Vérification',
      `Vérifie la loi des nœuds en N : calcule (${ins.map((k) => cur[k]).join(' + ')}) − (${outs.map((k) => cur[k]).join(' + ')}). Le résultat doit être nul (aux arrondis près).`,
      { arrows: true },
      residual,
      'A',
      'ΣI',
      [
        'Les courants dont la flèche arrive en N, moins ceux dont la flèche en part.',
        `${ins.map((k) => cur[k]).join(' + ')} − (${outs.map((k) => cur[k]).join(' + ')}) = 0`,
        `$${ins.map((k) => `(${lnum(i[k] * 1000)})`).join(' + ')} - (${outs.map((k) => `(${lnum(i[k] * 1000)})`).join(' + ')}) \\approx 0\\,\\mathrm{mA}$`,
      ],
      'La loi des nœuds est vérifiée : VN et les trois courants sont cohérents.',
      `\\Sigma I \\approx 0`,
      {
        absTol: 0.01 * i.reduce((a, b) => a + Math.abs(b), 0),
        formula: 'noeuds',
        details: [0, 1, 2].map((k) => `La flèche de ${cur[k]} ${s[k] === 1 ? 'arrive en N : on compte +' : 'part de N : on compte −'}${cur[k]}, avec ${cur[k]} = ${q(i[k], 'A')} (signe compris).`),
      },
    ),
  );
  return steps;
}

/* --------------------------------- Session --------------------------------- */

export const TUTOR_METHODS: Method[] = ['kirchhoff', 'superposition', 'thevenin', 'millman'];

export function circuitSession(c: TrainingCircuit, method: Method): TutorSession {
  const x = ctxOf(c);
  const steps =
    method === 'kirchhoff' ? kirchhoff(x) : method === 'superposition' ? superposition(x) : method === 'millman' ? millman(x) : thevenin(x);
  const elements: TutorSession['elements'] = {};
  x.R.forEach((r, k) => {
    elements[x.rn[k]] = { text: String(r), latex: lq(r, 'Ω') };
  });
  x.src.forEach((n, k) => {
    if (n) elements[n] = { text: String(Math.abs(x.sig[k])), latex: lq(Math.abs(x.sig[k]), 'V') };
  });
  const last = (name: string) => [...steps].reverse().find((st) => st.result?.name === name)?.result?.value ?? NaN;
  return {
    id: `${c.id}/${method}`,
    title: c.title,
    method,
    schema: trainingSchema(c, { nodes: true }),
    steps,
    elements,
    variables: ['i1', 'i2', 'i3'],
    final: ['i1', 'i2', 'i3'].map((n) => ({ name: n, value: last(n), unit: 'A' as Unit })),
  };
}

/** Branche (0, 1, 2) parcourue par le courant d'une variable « ik ». */
export const branchOfVar = (v: string): number | null => (/^i[123]$/.test(v) ? Number(v[1]) - 1 : null);
