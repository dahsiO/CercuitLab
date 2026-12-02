import { describe, expect, it } from 'vitest';
import { LABS } from '../../levels';
import { mulberry32 } from '../rng';
import { solveCircuit } from '../solver';
import { generateCircuit, METHODS, SYLLABUS, trainingNetlist, type Difficulty, type TrainingCircuit } from '../training';
import { checkEquation, checkValue, compareEquation, type ExpectedEquation, type Mistake } from './checker';
import { circuitSession } from './circuitTutor';
import { parseEquation, parseValue } from './expr';
import { appendTokens, tokensForElement, tokensToText, type EditorToken } from './insert';
import { LAB_TUTOR_KEYS, labSession } from './labTutor';
import type { TutorStep } from './types';

function solver(c: TrainingCircuit) {
  const sol = solveCircuit({ elements: trainingNetlist(c) });
  return { i1: sol.currents.get('R1') as number, i2: sol.currents.get('R2') as number, i3: sol.currents.get('R3') as number };
}

/** 28 exercices + 100 circuits aléatoires (graine fixe). */
function circuits(): TrainingCircuit[] {
  const rng = mulberry32(20261202);
  const diffs: Difficulty[] = ['facile', 'moyen', 'difficile'];
  const random = Array.from({ length: 100 }, (_, k) => generateCircuit(Math.floor(rng() * 1e9), diffs[k % 3]));
  return [...SYLLABUS.map((x) => x.circuit), ...random];
}

const relClose = (a: number, b: number, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-9);

describe('Tuteur : enchaîner toutes les réponses attendues redonne le solveur', () => {
  const all = circuits();
  for (const method of METHODS) {
    it(`${method} : 28 exercices + 100 circuits aléatoires`, () => {
      for (const c of all) {
        const ref = solver(c);
        const sess = circuitSession(c, method);
        const got = Object.fromEntries(sess.final.map((f) => [f.name, f.value]));
        for (const k of ['i1', 'i2', 'i3'] as const) expect(relClose(got[k], ref[k]), `${c.id} ${method} ${k} : ${got[k]} ≠ ${ref[k]}`).toBe(true);
        for (const st of sess.steps) {
          if (st.answer.kind === 'equation') {
            // Les vrais courants vérifient chaque équation attendue.
            const e = st.answer.expected;
            const terms = Object.entries(e.c).map(([v, x]) => x * (ref as Record<string, number>)[v]);
            const k = e.sources.reduce((a, s) => a + s.value, 0);
            const scale = [...terms, k].reduce((a, x) => a + Math.abs(x), 0) || 1;
            expect(Math.abs(terms.reduce((a, x) => a + x, 0) + k) / scale, `${c.id} ${st.id}`).toBeLessThan(1e-7);
          }
          if (st.answer.kind === 'value') {
            // La réponse attendue, écrite telle quelle, est acceptée.
            expect(checkValue(String(st.answer.expected), 1, st.answer.expected, st.answer.mistakes, st.answer.absTol).ok, `${c.id} ${st.id}`).toBe(true);
          }
          if (st.answer.kind === 'choice') expect(st.answer.correct).toBeGreaterThanOrEqual(0);
          expect(st.hints).toHaveLength(3);
        }
        if (method === 'kirchhoff') {
          const v = sess.steps.find((s) => s.id === 'k-verif') as TutorStep;
          expect(v.answer.kind === 'value' && Math.abs(v.answer.expected) < 1e-9).toBe(true);
        }
      }
    });
  }

  it('les réponses officielles de l’annexe sont retrouvées (1 %)', () => {
    for (const ex of SYLLABUS) {
      for (const method of METHODS) {
        const got = Object.fromEntries(circuitSession(ex.circuit, method).final.map((f) => [f.name, f.value * 1000]));
        for (const k of ['i1', 'i2', 'i3'] as const) expect(Math.abs(got[k] - ex.official[k]), `${ex.ref} ${method} ${k}`).toBeLessThanOrEqual(Math.max(0.01 * Math.abs(ex.official[k]), 0.0015));
      }
    }
  });
});

/* A.1 : R1 = 3,3 kΩ, R2 = 2,2 kΩ, R3 = 680 Ω, E1 = 5 V, E2 = 2 V. */
const A1 = SYLLABUS[0].circuit;
const kSteps = circuitSession(A1, 'kirchhoff').steps;
const step = (id: string) => kSteps.find((s) => s.id === id) as TutorStep;
const exp = (id: string) => (step(id).answer as { expected: ExpectedEquation }).expected;
const V3 = ['i1', 'i2', 'i3'];

describe('Vérificateur d’équations : formes équivalentes', () => {
  const cases: [string, string[], string[]][] = [
    [
      'k-noeud',
      [
        'i1 = i2 + i3',
        'i2 + i3 = i1',
        'i1 - i2 - i3 = 0',
        '0 = i2 + i3 - i1',
        '-i1 + i2 + i3 = 0',
        'i3 = i1 - i2',
        'i2 = i1 - i3',
        '2 i1 = 2 i2 + 2 i3',
        'i₁ = i₂ + i₃',
        'i1 − (i2 + i3) = 0',
        'i1 - i2 = i3',
      ],
      ['i1 + i2 = i3', 'i1 = i2 - i3', 'i1 = i2'],
    ],
    [
      'k-m1',
      [
        '5 = 3300 i1 + 680 i3',
        '5 = 680 i3 + 3300 i1',
        '3300 i1 + 680 i3 = 5',
        '-5 = -3300 i1 - 680 i3',
        '3300·i₁ + 680·i₃ − 5 = 0',
        '5 = 3,3 kΩ × i1 + 0,68 kΩ × i3',
        '5 = 3,3 i1 + 0,68 i3',
        '10 = 6600 i1 + 1360 i3',
        '5 - 3300 i1 = 680 i3',
        '5 V = 3.3k i1 + 680 Ω i3',
        '0 = 3300 i1 + 680 i3 - 5',
        '5 = 3300(i1) + 680*i3',
        '5 = 3290 i1 + 682 i3',
      ],
      ['5 = 3300 i1 - 680 i3', '-5 = 3300 i1 + 680 i3', '5 = 3300 i1', '5 = 3300 i1 + 680 i3 + 2200 i2'],
    ],
    [
      'k-m2',
      [
        '2 = 2200 i2 - 680 i3',
        '2200 i2 - 680 i3 = 2',
        '-680 i3 + 2200 i2 = 2',
        '680 i3 - 2200 i2 = -2',
        '2 + 680 i3 = 2200 i2',
        '2 = 2,2 i2 - 0,68 i3',
        '2 = 2.2 kΩ i2 − 680 Ω i3',
        '4 = 4400 i2 - 1360 i3',
        '0 = 2200 i2 - 680 i3 - 2',
        '2200 × i₂ − 680 × i₃ − 2 = 0',
        '1 = 1100 i2 - 340 i3',
      ],
      ['2 = 2200 i2 + 680 i3', '-2 = 2200 i2 - 680 i3', '2 = 2200 i2'],
    ],
    [
      'k-sub1',
      [
        '5 = 3980 i1 - 680 i2',
        '5 = 3300 i1 + 680 (i1 - i2)',
        '3980 i1 - 680 i2 = 5',
        '-5 = -3980 i1 + 680 i2',
        '5 + 680 i2 = 3980 i1',
        '5 = 3,98 i1 - 0,68 i2',
        '5 = 3300 i1 + 680 i1 - 680 i2',
        '10 = 7960 i1 - 1360 i2',
        '3980·i₁ − 680·i₂ − 5 = 0',
        '5 = 3,98k i1 - 680 i2',
        '0 = 3980 i1 - 680 i2 - 5',
      ],
      ['5 = 3980 i1 + 680 i2', '5 = 3300 i1 - 680 i2', '-5 = 3980 i1 - 680 i2'],
    ],
  ];
  for (const [id, ok, ko] of cases) {
    it(`${id} : ${ok.length} formes acceptées, erreurs de signe rejetées`, () => {
      expect(ok.length).toBeGreaterThanOrEqual(10);
      const vars = (step(id).answer as { vars: string[] }).vars;
      for (const s of ok) expect(checkEquation(s, exp(id), vars).ok, s).toBe(true);
      for (const s of ko) expect(checkEquation(s, exp(id), vars).ok, s).toBe(false);
    });
  }

  it('syntaxe : messages clairs', () => {
    expect(checkEquation('5 3300 i1', exp('k-m1'), V3).message).toMatch(/=/);
    expect(checkEquation('5 = i1 i2', exp('k-m1'), V3).message).toMatch(/linéaire/);
    expect(checkEquation('5 = 3300 x', exp('k-m1'), V3).message).toMatch(/Inconnue/);
    expect(checkEquation('5 = 3300 i3', exp('k-sub1'), ['i1', 'i2']).message).toMatch(/i3/);
  });

  it('valeurs : unités et expressions', () => {
    expect(parseValue('1,433 mA').value).toBeCloseTo(0.001433, 9);
    expect(parseValue('3,3 kΩ').value).toBe(3300);
    expect(parseValue('5/3300').value).toBeCloseTo(5 / 3300, 12);
    expect(parseEquation('i1 = 2 i2').c).toEqual({ i1: 1, i2: -2 });
  });
});

describe('Diagnostics des erreurs courantes', () => {
  it('signe d’un courant par rapport à sa flèche', () => {
    const r = checkEquation('5 = 3300 i1 - 680 i3', exp('k-m1'), V3);
    expect(r.diagnostic).toEqual({ kind: 'current-sign', variable: 'i3' });
    expect(r.bad).toEqual(['i3']);
    expect(r.message).toMatch(/flèche/);
  });
  it('signe d’une source par rapport au sens de parcours', () => {
    expect(checkEquation('-2 = 2200 i2 - 680 i3', exp('k-m2'), V3).diagnostic).toEqual({ kind: 'source-sign', source: 'E2' });
    // Deux sources dans la maille : on sait laquelle est retournée.
    const e: ExpectedEquation = { c: { i1: -1000, i3: 500 }, sources: [{ name: 'E1', value: 5 }, { name: 'E3', value: -2 }] };
    const r = compareEquation(parseEquation('7 = 1000 i1 - 500 i3'), e);
    expect(r.diagnostic).toEqual({ kind: 'source-sign', source: 'E3' });
    expect(r.bad).toEqual(['const']);
    expect(compareEquation(parseEquation('5 = 1000 i1 - 500 i3'), e).diagnostic).toEqual({ kind: 'missing-source', source: 'E3' });
  });
  it('terme manquant', () => {
    expect(checkEquation('5 = 3300 i1', exp('k-m1'), V3).diagnostic).toEqual({ kind: 'missing-term', variable: 'i3' });
  });
  it('terme en trop', () => {
    expect(checkEquation('5 = 3300 i1 + 680 i3 + 2200 i2', exp('k-m1'), V3).diagnostic).toEqual({ kind: 'extra-term', variable: 'i2' });
  });
  it('résistances additionnées au lieu de la formule du parallèle', () => {
    const st = circuitSession(A1, 'thevenin').steps.find((s) => s.id === 't-rth') as TutorStep;
    const r = checkValue('5500', 1, (st.answer as { expected: number }).expected, (st.answer as { mistakes: Mistake[] }).mistakes);
    expect(r.verdict).toBe('mistake');
    expect(r.message).toMatch(/parallèle/);
    const sup = circuitSession(A1, 'superposition').steps.find((s) => s.id === 's-E1-req') as TutorStep;
    const ans = sup.answer as { expected: number; mistakes: Mistake[] };
    expect(checkValue(String(3300 + 2200 + 680), 1, ans.expected, ans.mistakes).message).toMatch(/parallèle/);
  });
  it('confusion mA / A', () => {
    const st = step('k-i2');
    const e = (st.answer as { expected: number }).expected;
    const r = checkValue(String(e * 1000), 1, e);
    expect(r.verdict).toBe('unit');
    expect(r.message).toMatch(/mA\/A/);
    // Même valeur saisie dans la bonne unité : acceptée.
    expect(checkValue(String(e * 1000), 1e-3, e).ok).toBe(true);
  });
  it('mauvaise branche dans le diviseur de courant', () => {
    const st = circuitSession(A1, 'superposition').steps.find((s) => s.id === 's-E1-ia') as TutorStep;
    const ans = st.answer as { expected: number; mistakes: { value: number }[] };
    const wrong = ans.mistakes[0].value;
    const r = checkValue(String(wrong), 1, ans.expected, ans.mistakes as never);
    expect(r.verdict).toBe('mistake');
    expect(r.message).toMatch(/Mauvaise branche/);
  });
  it('signe d’une valeur', () => {
    const e = (step('k-i2').answer as { expected: number }).expected;
    expect(checkValue(String(-e), 1, e).verdict).toBe('sign');
  });
});

describe('Insertion par clic sur le schéma', () => {
  const sess = circuitSession(A1, 'kirchhoff');
  it('une résistance insère R·i (courant de sa branche), une source sa f.é.m.', () => {
    const m1 = step('k-m1');
    expect(tokensForElement(sess, m1, 'R1')).toEqual([{ t: 'val', v: '3300', label: expect.any(String), ref: 'R1' }, { t: 'op', v: '×' }, { t: 'var', v: 'i1' }]);
    expect(tokensToText(tokensForElement(sess, m1, 'R3'))).toBe('680 * i3');
    expect(tokensToText(tokensForElement(sess, m1, 'E1'))).toBe('5');
    // Étape de valeur : seulement la valeur du composant.
    expect(tokensToText(tokensForElement(sess, step('k-i2'), 'R2'))).toBe('2200');
    // Élément inconnu : rien.
    expect(tokensForElement(sess, m1, 'X9')).toEqual([]);
  });
  it('une équation construite au clic est vérifiée', () => {
    const m1 = step('k-m1');
    let toks: EditorToken[] = tokensForElement(sess, m1, 'E1');
    toks = [...toks, { t: 'op', v: '=' }];
    toks = appendTokens(toks, tokensForElement(sess, m1, 'R1'));
    toks = appendTokens(toks, tokensForElement(sess, m1, 'R3'));
    expect(tokensToText(toks)).toBe('5 = 3300 * i1 + 680 * i3');
    expect(checkEquation(tokensToText(toks), exp('k-m1'), V3).ok).toBe(true);
  });
});

describe('Tuteur des questions de calcul des labos', () => {
  it('chaque question couverte existe et le résultat final est celui attendu', () => {
    expect(LAB_TUTOR_KEYS.length).toBeGreaterThanOrEqual(10);
    for (const key of LAB_TUTOR_KEYS) {
      const [labId, manipId, qid] = key.split('/');
      const lab = LABS.find((l) => l.id === labId);
      const manip = lab?.manipulations.find((m) => m.id === manipId);
      const qn = manip?.questions.find((x) => x.id === qid);
      expect(qn, key).toBeDefined();
      const sess = labSession(lab as never, manip as never, qid);
      expect(sess, key).not.toBeNull();
      const expected = qn?.type === 'numeric' && qn.expected.kind === 'constant' ? qn.expected.value : NaN;
      expect(relClose(sess?.final[0].value as number, expected, 1e-9), `${key} : ${sess?.final[0].value} ≠ ${expected}`).toBe(true);
      for (const st of sess?.steps ?? []) {
        for (const ref of st.highlight.lit ?? []) expect(manip?.schema.components.some((c) => c.id === ref), `${key} ${st.id} ${ref}`).toBe(true);
      }
    }
  });
});

describe('Affichage des équations attendues', () => {
  it('A.1, maille M1 : « 5 = 3300 i1 + 680 i3 » (signes justes)', () => {
    expect(step('k-m1').latex).toBe(String.raw`5 = 3300\,i_{1} + 680\,i_{3}`);
    expect(step('k-m2').latex).toBe(String.raw`2 = -680\,i_{3} + 2200\,i_{2}`);
  });
});

describe('Aide de niveau 3 et diagnostics (corrections après test)', () => {
  it('maille M2 de A.1 : chaque terme et son signe sont expliqués', () => {
    const d = step('k-m2').details ?? [];
    expect(d.join('\n')).toContain(String.raw`de M vers N, contre le sens de la flèche de i3, donc $-680\,i_{3}$`);
    expect(d.join('\n')).toContain('On parcourt la branche de R3 (680');
    expect(d.some((x) => x.includes('E2') && x.includes('du − vers le +') && x.includes('$+2$'))).toBe(true);
    // Les signes expliqués sont ceux de l'équation attendue (forme « sources = Σ R·i »).
    expect(step('k-m2').latex).toBe(String.raw`2 = -680\,i_{3} + 2200\,i_{2}`);
  });

  it('toutes les étapes d’équation des 28 exercices ont un détail terme à terme', () => {
    for (const x of SYLLABUS) {
      for (const st of circuitSession(x.circuit, 'kirchhoff').steps) {
        if (st.answer.kind === 'equation' && st.id !== 'k-elim') expect(st.details?.length ?? 0, `${x.circuit.id} ${st.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('loi des nœuds avec tous les signes identiques : on explique la règle', () => {
    const e = step('k-noeud').answer as { kind: 'equation'; expected: ExpectedEquation };
    const r = checkEquation('i1 + i2 + i3 = 0', e.expected, ['i1', 'i2', 'i3']);
    expect(r.ok).toBe(false);
    expect(r.diagnostic.kind).toBe('node-same-sign');
    expect(r.message).toContain('entrants');
    expect(r.bad).toEqual(expect.arrayContaining(['i1', 'i2', 'i3']));
    // Un seul signe faux : on désigne toujours le courant concerné.
    expect(checkEquation('i1 + i2 - i3 = 0', e.expected, ['i1', 'i2', 'i3']).diagnostic.kind).toBe('current-sign');
  });

  it('les messages ne citent que des noms affichés : N, M et les vrais noms des composants', () => {
    for (const x of SYLLABUS) {
      for (const method of METHODS) {
        const sess = circuitSession(x.circuit, method);
        const shown = new Set([
          ...(sess.schema.drawing?.labels ?? []).map((l) => l.text),
          ...sess.schema.components.map((c) => c.label?.split(' = ')[0] ?? ''),
          ...(sess.schema.drawing?.arrows ?? []).map((a) => a.label),
        ]);
        expect(shown.has('N') && shown.has('M')).toBe(true);
        for (const st of sess.steps) {
          const texts = [st.instruction, ...st.hints, ...(st.details ?? []), ...(st.answer.kind === 'value' ? st.answer.mistakes.map((m) => m.message) : [])];
          for (const t of texts) {
            for (const name of t.match(/\b[RE]\d\b/g) ?? []) expect(shown.has(name), `${x.circuit.id} ${method} ${st.id} : ${name} dans « ${t} »`).toBe(true);
          }
        }
      }
    }
    const sup = circuitSession(SYLLABUS[0].circuit, 'superposition').steps.find((s) => s.id === 's-E1-req');
    const msg = sup?.answer.kind === 'value' ? sup.answer.mistakes[0].message : '';
    expect(msg).toContain('R2·R3/(R2 + R3)');
  });
});
