/**
 * Stores : annuler / rétablir, plaque expérimentale, sauvegarde de la paillasse
 * par manipulation, compétence « montage ».
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';

// localStorage en mémoire (Vitest tourne sous Node).
const memory = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: (i: number) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size;
  },
});

type Stores = {
  bench: typeof import('./benchStore');
  exp: typeof import('./experimentStore');
  comp: typeof import('./competenceStore');
};
let S: Stores;

beforeAll(async () => {
  S = {
    bench: await import('./benchStore'),
    exp: await import('./experimentStore'),
    comp: await import('./competenceStore'),
  };
});

describe('Annuler / rétablir', () => {
  it('Ctrl+Z annule l’ajout d’un câble puis d’une pièce, Ctrl+Y rétablit', () => {
    const b = () => S.bench.useBenchStore.getState();
    b().clear();
    const r = b().addPart('resistor', 200, 200, { nominal: 100 });
    const e = b().addPart('topward', 400, 200);
    b().clickTerminal({ partId: r, terminal: 'a' });
    b().clickTerminal({ partId: e, terminal: '+' });
    expect(b().cables).toHaveLength(1);
    b().undo();
    expect(b().cables).toHaveLength(0);
    expect(b().parts).toHaveLength(2);
    b().undo();
    expect(b().parts).toHaveLength(1);
    b().redo();
    b().redo();
    expect(b().parts).toHaveLength(2);
    expect(b().cables).toHaveLength(1);
  });

  it('une alimentation réapparue par Ctrl+Z revient éteinte', () => {
    const b = () => S.bench.useBenchStore.getState();
    b().clear();
    const e = b().addPart('topward', 400, 200);
    S.bench.useBenchStore.setState({ parts: b().parts.map((p) => (p.id === e && p.type === 'topward' ? { ...p, outputOn: true } : p)) });
    b().removePart(e);
    b().undo();
    const t = b().parts.find((p) => p.id === e);
    expect(t?.type === 'topward' && t.outputOn).toBe(false);
  });
});

describe('Plaque expérimentale', () => {
  it('une résistance posée près de deux bornes s’y enclenche, puis se détache quand on l’éloigne', () => {
    const b = () => S.bench.useBenchStore.getState();
    b().clear();
    b().addPart('plaque', 300, 330);
    const r = b().addPart('resistor', 292, 285, { nominal: 1000 });
    b().snapPart(r);
    const contacts = b().cables.filter((c) => c.contact);
    expect(contacts.map((c) => c.to.terminal).sort()).toEqual(['p2', 'p3']);
    expect(b().parts.find((p) => p.id === r)).toMatchObject({ x: 300, y: 280 });
    b().movePart(r, 700, 700);
    b().snapPart(r);
    expect(b().cables.filter((c) => c.contact)).toHaveLength(0);
  });

  const b = () => S.bench.useBenchStore.getState();
  const part = (id: string) => b().parts.find((p) => p.id === id)!;
  const legs = (id: string) => b().cables.filter((c) => c.contact && c.from.partId === id).map((c) => `${c.from.terminal}:${c.to.terminal}`).sort();

  it('lâchée n’importe où sur la plaque, une résistance s’enclenche (horizontale ou verticale)', () => {
    for (const plateRotations of [0, 1]) {
      for (const turns of [0, 1, 2, 3]) {
        for (const [dx, dy] of [[0, 0], [45, 5], [-120, -30], [60, 35], [-60, 60]]) {
          b().clear();
          const pl = b().addPart('plaque', 600, 500);
          for (let k = 0; k < plateRotations; k++) b().rotatePart(pl);
          const r = b().addPart('resistor', 100, 100, { nominal: 1000 });
          for (let k = 0; k < turns; k++) b().rotatePart(r);
          b().movePart(r, 600 + (plateRotations ? dy : dx), 500 + (plateRotations ? dx : dy));
          b().snapPart(r);
          expect(legs(r)).toHaveLength(2);
          expect(part(r).rotation).toBe(turns * 90);
        }
      }
    }
  });

  it('deux résistances lâchées près l’une de l’autre ne s’empilent pas par accident', () => {
    b().clear();
    b().addPart('plaque', 600, 500);
    const r1 = b().addPart('resistor', 600, 450);
    b().snapPart(r1);
    const r2 = b().addPart('resistor', 640, 455);
    b().snapPart(r2);
    expect(legs(r1)).toEqual(['a:p2', 'b:p3']);
    expect(legs(r2)).toEqual(['a:p3', 'b:p4']);
    // Lâchée exactement au même endroit : montage en parallèle voulu.
    const r3 = b().addPart('resistor', 600, 450);
    b().snapPart(r3);
    expect(legs(r3)).toEqual(['a:p2', 'b:p3']);
  });

  it('un câble sur la borne de la plaque et un câble sur la résistance sont sur le même circuit', async () => {
    const { terminalNode } = await import('../engine/bench');
    b().clear();
    const pl = b().addPart('plaque', 600, 500);
    const r = b().addPart('resistor', 640, 480, { nominal: 1000 });
    b().snapPart(r);
    const e = b().addPart('battery', 200, 200);
    const [ha] = legs(r).map((l) => l.split(':')[1]);
    b().clickTerminal({ partId: e, terminal: '+' });
    b().clickTerminal({ partId: pl, terminal: ha });
    b().clickTerminal({ partId: e, terminal: '−' });
    b().clickTerminal({ partId: r, terminal: 'b' });
    expect(Math.abs(b().sim.solution.currents.get(r) ?? 0)).toBeGreaterThan(1e-3);
    const v = b().sim.solution.nodeVoltage;
    expect(v.get(terminalNode({ partId: pl, terminal: ha }))).toBeCloseTo(v.get(terminalNode({ partId: r, terminal: 'a' })) ?? NaN, 6);
  });

  it('déplacer ou tourner la plaque emporte tout ce qu’elle porte, et rien d’autre', async () => {
    const { terminalPosition } = await import('../engine/bench');
    const { PART_SPECS } = await import('../engine/catalog');
    b().clear();
    const r = b().addPart('resistor', 600, 450);
    const pl = b().addPart('plaque', 600, 500);
    b().snapPart(pl); // plaque glissée sous la résistance
    expect(legs(r)).toHaveLength(2);
    const lamp = b().addPart('bulb', 660, 520);
    const far = b().addPart('resistor', 1200, 900);
    const aligned = () =>
      legs(r).every((l) => {
        const [t, h] = l.split(':');
        const P = terminalPosition(part(r), PART_SPECS.resistor.terminals.find((q) => q.id === t)!);
        const H = terminalPosition(part(pl), PART_SPECS.plaque.terminals.find((q) => q.id === h)!);
        return Math.hypot(P.x - H.x, P.y - H.y) < 1e-6;
      });
    b().movePart(pl, 750, 560);
    expect(part(r)).toMatchObject({ x: 750, y: 510 });
    expect(part(lamp)).toMatchObject({ x: 810, y: 580 });
    expect(part(far)).toMatchObject({ x: 1200, y: 900 });
    expect(aligned()).toBe(true);
    const before = legs(r);
    for (let k = 0; k < 4; k++) {
      b().rotatePart(pl);
      expect(aligned()).toBe(true);
      expect(legs(r)).toEqual(before);
    }
    expect(part(lamp)).toMatchObject({ x: 810, y: 580, rotation: 0 });
  });

  it('une ancienne sauvegarde est réparée : résistance laissée derrière ou posée sans contact', async () => {
    const { repairPlates } = await import('../engine/plateAttach');
    b().clear();
    const pl = b().addPart('plaque', 600, 500);
    const r = b().addPart('resistor', 600, 450);
    b().snapPart(r);
    b().addPart('resistor', 630, 530);
    const old = { parts: b().parts.map((p) => (p.id === pl ? { ...p, x: 900 } : p)), cables: b().cables };
    let n = 0;
    const fixed = repairPlates(old, () => `k-${++n}`);
    expect(fixed.parts.find((p) => p.id === r)).toMatchObject({ x: 900, y: 450 });
    const here = repairPlates({ parts: b().parts, cables: b().cables }, () => `k-${++n}`);
    expect(here.cables.filter((c) => c.contact)).toHaveLength(4);
    expect(repairPlates(here, () => 'x')).toEqual(here);
  });
});

describe('Sauvegarde de la paillasse par manipulation', () => {
  it('chaque manipulation retrouve sa paillasse ; « Recommencer » la vide', async () => {
    const b = () => S.bench.useBenchStore.getState();
    const x = () => S.exp.useExperimentStore.getState();
    x().openLab('labo-04');
    b().clear();
    b().addPart('resistor', 100, 100, { nominal: 100 });
    x().setManip(1);
    // Pas de sauvegarde pour 4b : paillasse vide.
    expect(b().parts).toHaveLength(0);
    b().addPart('resistor', 300, 100, { nominal: 220 });
    b().addPart('resistor', 400, 100, { nominal: 220 });
    x().setManip(0);
    expect(b().parts).toHaveLength(1);
    x().setManip(1);
    expect(b().parts).toHaveLength(2);
    S.bench.flushBenchSave();
    // Rechargement simulé : la session et la paillasse sont restaurées.
    const saved = JSON.parse(memory.get('circuitlab-session') ?? '{}') as { view: string; labId: string; manipIndex: number };
    expect(saved).toMatchObject({ view: 'lab', labId: 'labo-04', manipIndex: 1 });
    S.bench.useBenchStore.setState({ parts: [], cables: [] });
    S.exp.restoreSession();
    expect(x().view).toBe('lab');
    expect(x().labId).toBe('labo-04');
    expect(x().manipIndex).toBe(1);
    expect(b().parts).toHaveLength(2);
    x().restartManip();
    expect(b().parts).toHaveLength(0);
  });
});

describe('Compétence « Monter en autonomie »', () => {
  it('exige 3 montages validés du premier coup dans des manipulations différentes', () => {
    const c = () => S.comp.useCompetenceStore.getState();
    c().resetProgress();
    c().markVerified('labo-01', '1a', true);
    c().markVerified('labo-01', '1a', true);
    c().markVerified('labo-02', '2e', false);
    expect(S.exp.countFirstTryMontages()).toBe(1);
    c().markVerified('labo-03', '3a', true);
    c().markVerified('labo-04', '4c', true);
    expect(S.exp.countFirstTryMontages()).toBeGreaterThanOrEqual(S.exp.MONTAGE_REQUIRED);
  });
});

describe('Aide au montage', () => {
  const runPlan = async () => {
    const { planAssembly } = await import('../engine/assembly');
    const { assemblyInput } = await import('./assistStore');
    for (const step of planAssembly(assemblyInput() as NonNullable<ReturnType<typeof assemblyInput>>)) {
      if (step.kind === 'verify') S.exp.useExperimentStore.getState().verify();
      else S.bench.useBenchStore.getState().applyAssist(step);
    }
  };

  it('le montage automatique est validé mais ne compte pas pour « Monter en autonomie » ; l’indice ne pénalise rien', async () => {
    const b = () => S.bench.useBenchStore.getState();
    const x = () => S.exp.useExperimentStore.getState();
    const nb = (await import('./notebookStore')).useNotebookStore;
    const assist = (await import('./assistStore')).useAssistStore;
    S.comp.useCompetenceStore.getState().resetProgress();

    // 4c avec le montage automatique.
    x().openLab('labo-04');
    x().setManip(2);
    x().restartManip();
    nb.getState().countAid('labo-04/4c', 'auto');
    await runPlan();
    expect(x().lastVerification?.ok).toBe(true);
    expect(S.comp.useCompetenceStore.getState().labs['labo-04']?.verified).toContain('4c');
    expect(S.comp.useCompetenceStore.getState().labs['labo-04']?.verifiedFirstTry ?? []).not.toContain('4c');
    // Une action de l'aide = une entrée dans l'historique.
    const n = b().cables.length;
    b().undo();
    expect(b().cables).toHaveLength(n - 1);

    // 4d avec un simple indice : le premier coup compte.
    x().setManip(3);
    x().restartManip();
    assist.getState().showHint();
    expect(assist.getState().hint).toMatch(/source/);
    expect(nb.getState().aids['labo-04/4d']).toMatchObject({ hint: 1, step: 0, auto: 0 });
    await runPlan();
    expect(S.comp.useCompetenceStore.getState().labs['labo-04']?.verifiedFirstTry).toContain('4d');
  });
});

describe('Une paillasse par manipulation', () => {
  it('monter en 1a, passer en 0a (paillasse vide), revenir en 1a (montage restauré)', () => {
    const b = () => S.bench.useBenchStore.getState();
    const x = () => S.exp.useExperimentStore.getState();
    memory.delete('circuitlab-bench');
    x().openLab('labo-01');
    expect(x().manipIndex).toBe(0);
    expect(b().parts).toHaveLength(0);
    const e = b().addPart('topward', 200, 300);
    const p = b().addPart('pot55', 500, 200);
    b().clickTerminal({ partId: e, terminal: '+' });
    b().clickTerminal({ partId: p, terminal: 'a' });
    x().openLab('labo-00');
    expect(b().parts).toHaveLength(0);
    expect(b().cables).toHaveLength(0);
    expect(b().past).toHaveLength(0);
    b().addPart('plaque', 400, 300);
    // Autre manipulation du même labo : vide aussi, et le montage de 0a n'y apparaît pas.
    x().setManip(1);
    expect(b().parts).toHaveLength(0);
    x().setManip(0);
    expect(b().parts.map((q) => q.type)).toEqual(['plaque']);
    x().openLab('labo-01');
    expect(b().parts.map((q) => q.type)).toEqual(['topward', 'pot55']);
    expect(b().cables).toHaveLength(1);
  });

  it('chaque exercice d’entraînement a sa propre paillasse', async () => {
    const { trainingLab } = await import('../engine/trainingLab');
    const { SYLLABUS } = await import('../engine/training');
    const b = () => S.bench.useBenchStore.getState();
    const x = () => S.exp.useExperimentStore.getState();
    x().openDynamicLab(trainingLab(SYLLABUS[0].circuit));
    expect(b().parts).toHaveLength(0);
    b().addPart('topward', 200, 300);
    x().openDynamicLab(trainingLab(SYLLABUS[1].circuit));
    expect(b().parts).toHaveLength(0);
    x().openDynamicLab(trainingLab(SYLLABUS[0].circuit));
    expect(b().parts).toHaveLength(1);
  });
});

describe('Indice toujours à jour', () => {
  it('l’indice est recalculé à chaque clic et à chaque changement de la paillasse', async () => {
    const b = () => S.bench.useBenchStore.getState();
    const x = () => S.exp.useExperimentStore.getState();
    const assist = (await import('./assistStore')).useAssistStore;
    const nb = (await import('./notebookStore')).useNotebookStore;
    x().openLab('labo-04');
    x().setManip(2);
    x().restartManip();
    assist.getState().showHint();
    const first = assist.getState().hint;
    expect(first).toMatch(/source/);
    // Le joueur pose la source : l'indice change tout seul, sans compter une aide de plus.
    const before = nb.getState().aids['labo-04/4c']?.hint;
    b().addPart('topward', 200, 300);
    expect(assist.getState().hint).not.toBe(first);
    expect(nb.getState().aids['labo-04/4c']?.hint).toBe(before);
    // On annule : l'indice redevient celui du début.
    b().undo();
    expect(assist.getState().hint).toBe(first);
    // Nouveau clic : recalculé (et compté).
    assist.getState().showHint();
    expect(assist.getState().hint).toBe(first);
    expect(nb.getState().aids['labo-04/4c']?.hint).toBe((before ?? 0) + 1);
    assist.getState().close();
  });
});

describe('Compteur d’aides du carnet', () => {
  const answerDialog = async (p: Promise<void>) => {
    const { useConfirmStore } = await import('./confirmStore');
    await Promise.resolve();
    useConfirmStore.getState().answer(true);
    await p;
  };

  it('le montage automatique seul n’incrémente que « montage automatique », l’étape suivante seule que « étape suivante »', async () => {
    const x = () => S.exp.useExperimentStore.getState();
    const assist = (await import('./assistStore')).useAssistStore;
    const nb = (await import('./notebookStore')).useNotebookStore;
    nb.setState({ aids: {} });

    // Montage automatique jusqu'au bout (étapes suivantes / précédentes comprises).
    x().openLab('labo-04');
    x().setManip(2);
    x().restartManip();
    await answerDialog(assist.getState().startAuto());
    assist.getState().togglePlay();
    assist.getState().nextAuto();
    assist.getState().nextAuto();
    assist.getState().prevAuto();
    for (let k = 0; k < 40 && assist.getState().step; k++) assist.getState().nextAuto();
    expect(x().lastVerification?.ok).toBe(true);
    expect(nb.getState().aids['labo-04/4c']).toEqual({ hint: 0, step: 0, auto: 1 });
    assist.getState().close();

    // Étape suivante + « Faire pour moi », trois fois.
    x().setManip(3);
    x().restartManip();
    await answerDialog(assist.getState().showStep());
    assist.getState().doStep();
    await assist.getState().showStep();
    assist.getState().doStep();
    await assist.getState().showStep();
    expect(nb.getState().aids['labo-04/4d']).toEqual({ hint: 0, step: 3, auto: 0 });
    // Le compteur du montage automatique de 4c n'a pas bougé.
    expect(nb.getState().aids['labo-04/4c']).toEqual({ hint: 0, step: 0, auto: 1 });
    assist.getState().close();
  });
});

describe('Fin du montage automatique', () => {
  it('si la vérification est faite, le message final le dit au lieu de demander de cliquer sur « Faire vérifier »', async () => {
    const x = () => S.exp.useExperimentStore.getState();
    const A = await import('./assistStore');
    const assist = A.useAssistStore;
    x().openLab('labo-04');
    x().setManip(4);
    x().restartManip();
    const p = assist.getState().startAuto();
    await Promise.resolve();
    (await import('./confirmStore')).useConfirmStore.getState().answer(true);
    await p;
    assist.getState().togglePlay();
    // Juste avant la vérification, le message demande de la faire.
    for (let k = 0; k < 40 && assist.getState().step && assist.getState().step?.kind !== 'verify'; k++) assist.getState().nextAuto();
    expect(assist.getState().step?.kind).toBe('verify');
    expect(A.doneMessage()).toMatch(/Faire vérifier/);
    assist.getState().nextAuto();
    expect(assist.getState().step).toBeNull();
    expect(x().lastVerification?.ok).toBe(true);
    expect(A.doneMessage()).toBe('Montage vérifié ✓, règle la source et allume-la.');
    // Le montage change : la vérification est perdue, le message aussi.
    S.bench.useBenchStore.getState().addPart('resistor', 900, 500, { nominal: 330 });
    expect(A.doneMessage()).not.toMatch(/vérifié ✓/);
    assist.getState().close();
  });
});

describe('Contraintes de paillasse (0d / 0d2)', () => {
  it('la vérification refuse la variante non demandée, avec un message clair, et accepte la bonne', async () => {
    const { applyAssemblyAction, planAssembly } = await import('../engine/assembly');
    const b = () => S.bench.useBenchStore.getState();
    const x = () => S.exp.useExperimentStore.getState();
    x().openLab('labo-00');
    const lab = (await import('../levels')).LABS.find((l) => l.id === 'labo-00');
    const build = (id: string) => {
      const m = lab?.manipulations.find((q) => q.id === id);
      let st = { parts: [] as import('../engine/bench').BenchPart[], cables: [] as import('../engine/bench').Cable[] };
      for (const s of planAssembly({ schema: m!.schema, parts: [], cables: [], requiresVerification: false, plateLayout: m!.plateLayout })) st = applyAssemblyAction(st, s);
      return st;
    };
    x().setManip(lab!.manipulations.findIndex((m) => m.id === '0d2'));
    b().loadSnapshot(build('0d'));
    x().verify();
    expect(x().lastVerification?.ok).toBe(false);
    expect(x().lastVerification?.messages.join(' ')).toMatch(/AUCUNE borne/);
    b().loadSnapshot(build('0d2'));
    x().verify();
    expect(x().lastVerification?.ok).toBe(true);
  });
});
