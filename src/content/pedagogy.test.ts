import { beforeEach, describe, expect, it } from 'vitest';
import { LABS } from '../levels';
import { useCompetenceStore } from '../store/competenceStore';
import { PREDICTIONS, UNDERSTAND_LABS, UNDERSTAND_REQUIRED, WHY_QUESTIONS } from './pedagogy';
import { WHY, WHY_ORDER, whyTopicsFor } from './why';

const manipOf = (key: string) => {
  const [labId, manipId] = key.split('/');
  return LABS.find((l) => l.id === labId)?.manipulations.find((m) => m.id === manipId);
};

describe('contenus « Pourquoi ? »', () => {
  it('chaque sujet a une règle, 3 à 5 lignes et la conséquence d’une erreur', () => {
    for (const id of WHY_ORDER) {
      expect(WHY[id].lines.length).toBeGreaterThanOrEqual(3);
      expect(WHY[id].lines.length).toBeLessThanOrEqual(5);
      expect(WHY[id].mistake.length).toBeGreaterThan(20);
    }
    expect(new Set(WHY_ORDER).size).toBe(Object.keys(WHY).length);
  });
  it('les consignes d’énoncé sont reliées aux bons sujets', () => {
    expect(whyTopicsFor('Mesure la tension aux bornes de R2')).toContain('voltmetre-parallele');
    expect(whyTopicsFor('Insère successivement l’ampèremètre en série dans la branche de la source')).toContain('amperemetre-serie');
    expect(whyTopicsFor('Mesure chacune à l’ohmmètre. Aucune source ne doit être branchée.')).toContain('ohmmetre-hors-tension');
    expect(whyTopicsFor('Interrupteur ouvert : mesure la tension aux bornes de K')).toContain('circuit-ouvert');
    expect(whyTopicsFor('Fais vérifier le montage, puis allume la sortie')).toContain('alim-eteinte');
  });
});

describe('questions « pourquoi » des carnets', () => {
  it('sont ajoutées aux bonnes manipulations, avec une réponse valide', () => {
    let n = 0;
    for (const [key, qs] of Object.entries(WHY_QUESTIONS)) {
      const m = manipOf(key);
      expect(m, key).toBeDefined();
      for (const q of qs) {
        expect(m?.questions.some((x) => x.id === q.id)).toBe(true);
        expect(q.answer).toBeLessThan(q.choices.length);
        expect(WHY[q.why as keyof typeof WHY]).toBeDefined();
        n++;
      }
    }
    expect(n).toBeGreaterThanOrEqual(5);
    // La bonne réponse n'est pas toujours à la même place.
    expect(new Set(Object.values(WHY_QUESTIONS).flat().map((q) => q.answer)).size).toBeGreaterThan(1);
  });
  it('les identifiants restent uniques dans chaque manipulation', () => {
    for (const l of LABS) for (const m of l.manipulations) expect(new Set(m.questions.map((q) => q.id)).size).toBe(m.questions.length);
  });
});

describe('prédictions', () => {
  it('portent sur des manipulations existantes et se révèlent sur une question du carnet', () => {
    expect(Object.keys(PREDICTIONS)).toEqual(expect.arrayContaining(['labo-01/1b', 'labo-01/1c', 'labo-01/1d']));
    for (const [key, p] of Object.entries(PREDICTIONS)) {
      const m = manipOf(key);
      expect(m, key).toBeDefined();
      expect(p.answer).toBeLessThan(p.choices.length);
      if (p.revealAfter) expect(m?.questions.some((q) => q.id === p.revealAfter), `${key} ${p.revealAfter}`).toBe(true);
    }
  });
});

describe('compétence « Comprendre »', () => {
  beforeEach(() => useCompetenceStore.setState({ badges: {}, understood: [] }));
  it(`${UNDERSTAND_REQUIRED} réponses du premier coup dans ${UNDERSTAND_LABS} labos`, () => {
    const st = () => useCompetenceStore.getState();
    for (const k of ['labo-01/1b/prediction', 'labo-01/1c/prediction', 'labo-01/1d/prediction', 'labo-02/2b/why-ohm-isole']) expect(st().recordUnderstanding(k)).toBe(false);
    // 5 réponses mais seulement 2 labos : pas encore.
    expect(st().recordUnderstanding('labo-02/2e/why-v-parallele')).toBe(false);
    expect(st().badges.comprendre).toBeUndefined();
    expect(st().recordUnderstanding('labo-03/3a/why-alim-off')).toBe(true);
    expect(st().badges.comprendre).toBeDefined();
  });
});
