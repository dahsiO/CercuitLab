import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { FORMULAS } from './formulas';

describe('Fiches de formules', () => {
  it('chaque fiche a un exemple chiffré complet (données, au moins 3 étapes, résultat)', () => {
    expect(FORMULAS).toHaveLength(11);
    for (const f of FORMULAS) {
      expect(f.worked.data.length, f.id).toBeGreaterThan(20);
      expect(f.worked.steps.length, f.id).toBeGreaterThanOrEqual(3);
      expect(f.worked.result, f.id).toMatch(/\d/);
    }
  });

  it('la formule de chaque fiche se compile en KaTeX (mode bloc)', () => {
    for (const f of FORMULAS) expect(() => katex.renderToString(f.latex, { displayMode: true, throwOnError: true }), f.id).not.toThrow();
  });

  it('toutes les formules des exemples se compilent en KaTeX', () => {
    for (const f of FORMULAS) {
      for (const text of [f.worked.data, ...f.worked.steps]) {
        const parts = text.split('$');
        expect(parts.length % 2, `${f.id} : « $ » non apparié dans ${text}`).toBe(1);
        parts.forEach((p, i) => {
          if (i % 2 === 1) expect(() => katex.renderToString(p, { throwOnError: true }), `${f.id} : ${p}`).not.toThrow();
        });
      }
    }
  });
});
