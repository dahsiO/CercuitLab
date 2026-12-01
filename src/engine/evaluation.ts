/**
 * Correction des questions : retrouve l'appareil qui mesure la grandeur
 * demandée sur la paillasse, puis valide la saisie du joueur.
 */

import type { BenchPart } from './bench';
import type { MeasureQuestion, NumericExpectation, Quantity, Schema } from './experiment';
import { INSTRUMENTS, type Reading } from './instruments';
import { linearRegression } from './linalg';
import { checkMeasurement, parseMeasurement, parseNumber, parseUnit, type ParsedMeasurement } from './notation';
import type { NodeId } from './netlist';
import { temperatureFromResistance, TUNGSTEN_ALPHA, ROOM_TEMPERATURE } from './bulb';
import { voltageBetween, type Solution } from './solver';
import { compatible, permutations, type BenchGraph, type MeterConnection, type TopologyMapping } from './topology';

export interface InstrumentMatch {
  instrumentId: string;
  reading: Reading;
}

export interface LocateResult {
  matches: InstrumentMatch[];
  /** Indice pédagogique si aucun appareil ne convient. */
  hint?: string;
}

function componentEnds(schema: Schema, id: string): [string, string] | null {
  const c = schema.components.find((x) => x.id === id);
  if (!c) return null;
  const nodes = c.type === 'potentiometer' ? [c.nodes[0], c.nodes[2]] : [c.nodes[0], c.nodes[1]];
  if (!nodes[0] || !nodes[1]) {
    // Potentiomètre monté en rhéostat : extrémité utilisée + curseur.
    const used = c.nodes.filter((n): n is string => n !== null);
    return used.length >= 2 ? [used[0], used[1]] : null;
  }
  return [nodes[0], nodes[1]];
}

function sameNodes(graph: BenchGraph, conn: MeterConnection, r1: string, r2: string): boolean {
  const a = graph.reduced.find(conn.input);
  const b = graph.reduced.find(conn.com);
  return (a === r1 && b === r2) || (a === r2 && b === r1);
}

/** L'ampèremètre est-il en série avec la pièce `partId` (chaîne de nœuds de degré 2) ? */
export function ammeterInSeries(graph: BenchGraph, partId: string, ammeter: MeterConnection): boolean {
  const rep = (n: NodeId) => graph.full.find(n);
  interface Edge {
    id: string;
    ends: string[];
  }
  const used = graph.components.filter((p) => !graph.isolated.has(p.partId));
  const deg = new Map<string, number>();
  const bump = (n: NodeId) => deg.set(rep(n), (deg.get(rep(n)) ?? 0) + 1);
  for (const p of used) p.terminals.forEach(bump);
  for (const a of graph.ammeters) {
    bump(a.input);
    bump(a.com);
  }
  const edges: Edge[] = [];
  for (const p of used) {
    const active = p.terminals.filter((t) => (deg.get(rep(t)) ?? 0) >= 2).map(rep);
    edges.push({ id: p.partId, ends: active });
  }
  for (const a of graph.ammeters) edges.push({ id: `meter:${a.partId}`, ends: [rep(a.input), rep(a.com)] });
  const target = `meter:${ammeter.partId}`;
  const start = edges.find((e) => e.id === partId);
  if (!start || start.ends.length !== 2) return false;
  const atNode = (node: string) => edges.filter((e) => e.ends.includes(node));

  for (const startNode of start.ends) {
    let node = startNode;
    let prev: Edge = start;
    for (let steps = 0; steps < 64; steps++) {
      const others = atNode(node).filter((e) => e !== prev);
      if (others.length !== 1) break;
      const e = others[0];
      if (e.id === target) return true;
      if (e.ends.length !== 2) break;
      node = e.ends[0] === node ? e.ends[1] : e.ends[0];
      prev = e;
      if (e === start) break;
    }
  }
  return false;
}

/** Trouve les appareils qui mesurent actuellement la grandeur demandée. */
export function locateInstruments(
  quantity: Quantity,
  schema: Schema,
  mapping: TopologyMapping,
  graph: BenchGraph,
  readings: ReadonlyMap<string, Reading>,
): LocateResult {
  const matches: InstrumentMatch[] = [];
  let wrongMode = false;

  const nodesFor = (): [string, string] | null => {
    let names: [string, string] | null;
    if (quantity.kind === 'voltage-between' || quantity.kind === 'resistance-between') names = quantity.nodes;
    else if (quantity.kind === 'voltage-across' || quantity.kind === 'resistance-of') names = componentEnds(schema, quantity.component);
    else names = null;
    if (!names) return null;
    const r1 = mapping.nodes.get(names[0]);
    const r2 = mapping.nodes.get(names[1]);
    return r1 && r2 ? [r1, r2] : null;
  };

  if (quantity.kind === 'current-through') {
    const partId = mapping.components.get(quantity.component);
    if (partId) {
      for (const a of graph.ammeters) {
        if (!ammeterInSeries(graph, partId, a)) continue;
        const r = readings.get(a.partId);
        if (r && (r.quantity === 'A' || r.status === 'tripped')) matches.push({ instrumentId: a.partId, reading: r });
        else wrongMode = true;
      }
    }
    return {
      matches,
      hint: wrongMode
        ? 'Un appareil est bien en série, mais il n’est pas réglé en ampèremètre.'
        : 'Aucun ampèremètre n’est branché en série dans cette branche (borne A ou + et borne COM).',
    };
  }

  const reps = nodesFor();
  if (!reps) return { matches, hint: 'Grandeur introuvable dans le schéma.' };
  const isOhm = quantity.kind === 'resistance-of' || quantity.kind === 'resistance-between';
  const conns = isOhm ? [...graph.ohmmeters, ...graph.voltmeters] : [...graph.voltmeters, ...graph.ohmmeters];
  for (const c of conns) {
    if (!sameNodes(graph, c, reps[0], reps[1])) continue;
    const r = readings.get(c.partId);
    const want = isOhm ? 'ohm' : 'V';
    if (r && r.quantity === want) matches.push({ instrumentId: c.partId, reading: r });
    else wrongMode = true;
  }
  return {
    matches,
    hint: wrongMode
      ? `L’appareil est bien placé, mais il n’est pas réglé en ${isOhm ? 'ohmmètre' : 'voltmètre'}.`
      : isOhm
        ? 'Aucun ohmmètre n’est branché aux bornes de cet élément (bornes VΩ et COM).'
        : 'Aucun voltmètre n’est branché aux bornes de cet élément (en parallèle).',
  };
}

/**
 * Repli quand le montage complet ne correspond pas au schéma : on essaie chaque
 * pièce compatible avec le composant visé (ex. mesurer une résistance isolée).
 */
export function looseLocate(
  quantity: Quantity,
  schema: Schema,
  graph: BenchGraph,
  readings: ReadonlyMap<string, Reading>,
): LocateResult {
  if (!('component' in quantity)) return { matches: [] };
  const comp = schema.components.find((c) => c.id === quantity.component);
  if (!comp) return { matches: [] };
  const all: InstrumentMatch[] = [];
  let hint: string | undefined;
  for (const p of graph.components) {
    if (!compatible(comp, p)) continue;
    for (const perm of permutations(comp.type, true)) {
      const nodes = new Map<string, string>();
      comp.nodes.forEach((name, i) => {
        if (name) nodes.set(name, graph.reduced.find(p.terminals[perm[i]]));
      });
      const mapping: TopologyMapping = { components: new Map([[comp.id, p.partId]]), nodes };
      const loc = locateInstruments(quantity, schema, mapping, graph, readings);
      for (const m of loc.matches) if (!all.some((x) => x.instrumentId === m.instrumentId)) all.push(m);
      hint ??= loc.hint;
    }
  }
  return { matches: all, hint };
}

export interface MeasureEvaluation {
  ok: boolean;
  messages: string[];
  parsed?: ParsedMeasurement;
  instrumentId?: string;
  reading?: Reading;
  /** Calibre adapté (compétences). */
  adequateRange: boolean;
  /** Type d'erreur principal (pour les statistiques). */
  errorKind?: 'notation' | 'branchement' | 'lecture' | 'incertitude' | 'unite' | 'calibre' | 'cible';
}

export function evaluateMeasure(
  question: MeasureQuestion,
  input: string,
  schema: Schema,
  mapping: TopologyMapping | null,
  graph: BenchGraph,
  readings: ReadonlyMap<string, Reading>,
  parts: readonly BenchPart[],
  solution?: Solution,
): MeasureEvaluation {
  if (question.quantity.kind === 'meter-range' || question.quantity.kind === 'meter-resistance') {
    return evaluateMeterQuantity(question.quantity.kind, question.unit, input, graph, readings);
  }
  const parsed = parseMeasurement(input);
  if (!parsed.ok) return { ok: false, messages: [parsed.error], adequateRange: false, errorKind: 'notation' };
  let trueSign: 1 | -1 | null = null;
  if (question.signed) {
    trueSign = mapping && solution ? signOf(question.quantity, schema, mapping, graph, solution) : null;
    if (trueSign === null) {
      return {
        ok: false,
        messages: ['Ici le signe compte : fais d’abord vérifier ton montage, pour que le sens des flèches du schéma soit repéré sur ta paillasse.'],
        adequateRange: false,
        errorKind: 'branchement',
      };
    }
  }
  let loc: LocateResult = mapping ? locateInstruments(question.quantity, schema, mapping, graph, readings) : { matches: [] };
  if (loc.matches.length === 0) {
    const loose = looseLocate(question.quantity, schema, graph, readings);
    if (loose.matches.length > 0) loc = loose;
    else if (!mapping) {
      return {
        ok: false,
        messages: [
          'Ton montage ne correspond pas au schéma : impossible de savoir ce que tu mesures. Fais-le vérifier.',
          ...(loose.hint ? [loose.hint] : []),
        ],
        adequateRange: false,
        errorKind: 'branchement',
      };
    }
  }
  let matches = loc.matches;
  if (question.genre || question.instruments) {
    const modelOf = (id: string) => parts.find((p) => p.id === id)?.type;
    matches = matches.filter((m) => {
      const model = modelOf(m.instrumentId);
      if (!model || !(model in INSTRUMENTS)) return false;
      const def = INSTRUMENTS[model as keyof typeof INSTRUMENTS];
      if (question.genre && def.genre !== question.genre) return false;
      if (question.instruments && !question.instruments.includes(def.id)) return false;
      return true;
    });
    if (matches.length === 0 && loc.matches.length > 0) {
      return {
        ok: false,
        messages: [`Cette mesure doit être faite avec un appareil ${question.genre === 'analog' ? 'analogique' : question.genre === 'digital' ? 'digital' : 'précis'} (${(question.instruments ?? []).map((i) => INSTRUMENTS[i].name).join(', ') || 'voir consigne'}).`],
        adequateRange: false,
        errorKind: 'branchement',
      };
    }
  }
  if (matches.length === 0) return { ok: false, messages: [loc.hint ?? 'Aucun appareil ne mesure cette grandeur.'], adequateRange: false, errorKind: 'branchement' };

  const usable = matches.filter((m) => m.reading.status === 'ok');
  if (usable.length === 0) {
    const st = matches[0].reading.status;
    const msg =
      st === 'OL'
        ? 'L’appareil affiche « OL » (ou l’aiguille est en butée) : le calibre est trop petit.'
        : st === 'tripped'
          ? 'La protection de l’appareil a sauté : remplace le fusible / réarme le disjoncteur.'
          : st === 'reverse'
            ? 'L’aiguille est en butée à gauche : inverse les câbles.'
            : st === 'ERR'
              ? 'L’appareil affiche « ERR » : un ohmmètre ne s’utilise que hors tension.'
              : 'L’appareil n’affiche rien : vérifie qu’il est allumé et réglé sur le bon mode.';
    return { ok: false, messages: [msg], adequateRange: false, errorKind: st === 'OL' ? 'calibre' : 'branchement' };
  }

  // On garde le premier appareil dont la lecture valide la réponse, sinon le premier.
  let best: { m: InstrumentMatch; check: ReturnType<typeof checkMeasurement> } | null = null;
  // Grandeur signée : on compare à la valeur absolue lue, munie du signe imposé par le sens du schéma.
  const orient = (r: Reading): Reading => (trueSign === null ? r : { ...r, value: trueSign * Math.abs(r.value) });
  let signProblem = false;
  for (const m of usable) {
    const check = checkMeasurement(parsed.measurement, question.unit, orient(m.reading));
    if (!best || (check.ok && !best.check.ok)) best = { m, check };
  }
  const { m, check } = best as NonNullable<typeof best>;
  if (trueSign !== null && !check.intervalOk) {
    const flipped = { ...parsed.measurement, value: -parsed.measurement.value };
    signProblem = checkMeasurement(flipped, question.unit, orient(m.reading)).intervalOk;
  }
  const messages = signProblem
    ? [
        question.quantity.kind === 'current-through'
          ? 'Le signe est faux : un courant est positif s’il circule dans le sens de la flèche du schéma, négatif sinon. Regarde par quelle borne il entre dans l’ampèremètre.'
          : 'Le signe est faux : U = V(premier point) − V(second point), compare avec le sens de branchement du voltmètre.',
        ...check.problems.filter((p) => !p.startsWith('L’intervalle')),
      ]
    : [...check.problems];
  let ok = check.ok;
  let errorKind: MeasureEvaluation['errorKind'] = !check.unitOk
    ? 'unite'
    : !check.uncertaintyOk
      ? 'incertitude'
      : !check.intervalOk || !check.graduationOk
        ? 'lecture'
        : undefined;
  if (ok && question.target) {
    if (Math.abs(m.reading.value - question.target.value) > question.target.tolerance) {
      ok = false;
      errorKind = 'cible';
      messages.push('La mesure est correcte, mais le réglage demandé n’est pas atteint : ajuste le composant.');
    }
  }
  if (ok) {
    messages.push('Mesure validée.');
    if (!m.reading.adequateRange) messages.push('Remarque : un calibre plus petit donnerait une mesure plus précise.');
  }
  return {
    ok,
    messages,
    parsed: parsed.measurement,
    instrumentId: m.instrumentId,
    reading: m.reading,
    adequateRange: m.reading.adequateRange,
    errorKind,
  };
}

/**
 * Signe vrai de la grandeur dans l'orientation du schéma (courant de nodes[0]
 * vers nodes[1], tension V(n1) − V(n2)), d'après la solution du circuit.
 */
export function signOf(quantity: Quantity, schema: Schema, mapping: TopologyMapping, graph: BenchGraph, sol: Solution): 1 | -1 | null {
  if (quantity.kind === 'current-through') {
    const comp = schema.components.find((c) => c.id === quantity.component);
    const partId = mapping.components.get(quantity.component);
    const part = graph.components.find((p) => p.partId === partId);
    if (!comp || !part || !comp.nodes[0]) return null;
    const current = sol.currents.get(part.partId);
    if (current === undefined) return null;
    // Courant du solveur : de la 1re borne de la pièce vers la 2e (résistance a → b) ;
    // pour une source, courant débité (sortant par la borne +), compté positivement.
    const first = graph.reduced.find(part.terminals[0]);
    const forward = mapping.nodes.get(comp.nodes[0]) === first;
    const v = current * (forward ? 1 : -1);
    return v < 0 ? -1 : 1;
  }
  let names: [string, string] | null = null;
  if (quantity.kind === 'voltage-between') names = quantity.nodes;
  else if (quantity.kind === 'voltage-across') names = componentEnds(schema, quantity.component);
  if (!names) return null;
  const a = mapping.nodes.get(names[0]);
  const b = mapping.nodes.get(names[1]);
  if (!a || !b) return null;
  const u = voltageBetween(sol, a, b);
  if (u === null) return null;
  return u < 0 ? -1 : 1;
}

/* ----------------------- Questions numériques ---------------------------- */

export interface RecordedMeasure {
  value: number;
  uncertainty: number;
}

export function computeExpectation(
  e: NumericExpectation,
  measures: ReadonlyMap<string, RecordedMeasure>,
  series: ReadonlyMap<string, ReadonlyArray<{ x: number; y: number }>>,
): number | null {
  const get = (id: string) => measures.get(id) ?? null;
  switch (e.kind) {
    case 'constant':
      return e.value;
    case 'relative-precision': {
      const m = get(e.of);
      return m && m.value !== 0 ? (100 * m.uncertainty) / Math.abs(m.value) : null;
    }
    case 'quotient': {
      const a = get(e.numerator);
      const b = get(e.denominator);
      return a && b && b.value !== 0 ? a.value / b.value : null;
    }
    case 'product': {
      const a = get(e.a);
      const b = get(e.b);
      return a && b ? a.value * b.value : null;
    }
    case 'slope': {
      const pts = series.get(e.of);
      const reg = pts ? linearRegression(pts) : null;
      return reg ? reg.slope * (e.scale ?? 1) : null;
    }
    case 'internal-resistance': {
      const emf = get(e.emf);
      const u = get(e.voltage);
      const i = get(e.current);
      return emf && u && i && i.value !== 0 ? (emf.value - u.value) / i.value : null;
    }
    case 'sum': {
      let total = 0;
      for (const t of e.terms) {
        const m = get(t.of);
        if (!m) return null;
        total += t.sign * m.value;
      }
      return total;
    }
    case 'measured':
      return get(e.of)?.value ?? null;
    case 'filament-temperature': {
      const u = get(e.voltage);
      const i = get(e.current);
      const r0 = get(e.coldResistance);
      if (!u || !i || !r0 || i.value === 0) return null;
      return temperatureFromResistance({ alpha: TUNGSTEN_ALPHA, t0: ROOM_TEMPERATURE }, r0.value, u.value / i.value);
    }
  }
}

/** Tolérance absolue propre à certaines attentes (somme : Σ ΔX), sinon null. */
export function expectationAbsoluteTolerance(e: NumericExpectation, measures: ReadonlyMap<string, RecordedMeasure>): number | null {
  if (e.kind !== 'sum') return null;
  let tol = 0;
  for (const t of e.terms) tol += measures.get(t.of)?.uncertainty ?? 0;
  return tol;
}

/* ---------------- Calibre et résistance interne d'un appareil ---------------- */

export interface MeterPair {
  ammeterId: string;
  ammeter: Reading;
  voltmeter: Reading;
}

/** Ampèremètres en service avec un voltmètre branché directement à leurs bornes. */
export function meterPairs(graph: BenchGraph, readings: ReadonlyMap<string, Reading>): MeterPair[] {
  const out: MeterPair[] = [];
  for (const a of graph.ammeters) {
    const ra = readings.get(a.partId);
    if (!ra || ra.quantity !== 'A') continue;
    const ends = [graph.full.find(a.input), graph.full.find(a.com)];
    for (const v of graph.voltmeters) {
      if (v.partId === a.partId) continue;
      const ve = [graph.full.find(v.input), graph.full.find(v.com)];
      const same = (ve[0] === ends[0] && ve[1] === ends[1]) || (ve[0] === ends[1] && ve[1] === ends[0]);
      const rv = readings.get(v.partId);
      if (same && rv && rv.quantity === 'V') out.push({ ammeterId: a.partId, ammeter: ra, voltmeter: rv });
    }
  }
  return out;
}

/** r = U/I et Δr = r·(ΔU/|U| + ΔI/|I|). */
export function meterResistance(p: MeterPair): { value: number; uncertainty: number } | null {
  const u = p.voltmeter;
  const i = p.ammeter;
  if (u.status !== 'ok' || i.status !== 'ok' || i.value === 0 || u.value === 0) return null;
  const r = Math.abs(u.value / i.value);
  return { value: r, uncertainty: r * (u.uncertainty / Math.abs(u.value) + i.uncertainty / Math.abs(i.value)) };
}

function evaluateMeterQuantity(
  kind: 'meter-range' | 'meter-resistance',
  unit: MeasureQuestion['unit'],
  input: string,
  graph: BenchGraph,
  readings: ReadonlyMap<string, Reading>,
): MeasureEvaluation {
  const pairs = meterPairs(graph, readings);
  const fail = (msg: string, errorKind: MeasureEvaluation['errorKind'] = 'branchement'): MeasureEvaluation => ({
    ok: false,
    messages: [msg],
    adequateRange: false,
    errorKind,
  });
  if (pairs.length === 0) {
    return fail('Il faut un ampèremètre en service (mode A, dans le circuit) avec un voltmètre branché directement à ses bornes.');
  }
  if (kind === 'meter-range') {
    const n = parseNumber(input);
    const u = n ? parseUnit(n.unit) : null;
    if (!n || !u) return fail('Écris le calibre avec son unité, par ex. « 10 mA ».', 'notation');
    const value = n.value;
    const match = pairs.find((p) => p.ammeter.range && Math.abs(p.ammeter.range.max - value) <= 1e-9 + 1e-6 * value);
    if (u.unit !== unit) return fail('Unité incorrecte : un calibre d’ampèremètre s’exprime en A (ou mA).', 'unite');
    if (!match) return fail('Ce n’est pas le calibre sur lequel l’ampèremètre est réglé.', 'lecture');
    return {
      ok: true,
      messages: ['Calibre noté.'],
      parsed: { value, uncertainty: 0, unit, factor: u.factor, unitText: n.unit },
      instrumentId: match.ammeterId,
      reading: match.ammeter,
      adequateRange: true,
    };
  }
  const parsed = parseMeasurement(input);
  if (!parsed.ok) return fail(parsed.error, 'notation');
  const m = parsed.measurement;
  if (m.unit !== unit) return fail('Unité incorrecte : une résistance s’exprime en Ω.', 'unite');
  let lastProblem = 'Les deux appareils doivent afficher une valeur (pas d’OL, aiguille déviée).';
  for (const p of pairs) {
    const r = meterResistance(p);
    if (!r) continue;
    const intervalOk = Math.abs(m.value - r.value) <= m.uncertainty + 1e-4 * r.uncertainty;
    const uncertaintyOk = m.uncertainty >= 0.5 * r.uncertainty && m.uncertainty <= 2 * r.uncertainty;
    if (intervalOk && uncertaintyOk) {
      return { ok: true, messages: ['Mesure validée.'], parsed: m, instrumentId: p.ammeterId, reading: p.ammeter, adequateRange: true };
    }
    lastProblem = !intervalOk
      ? 'L’intervalle ne contient pas r = U/I calculé avec les valeurs affichées par les deux appareils.'
      : 'Δr incorrect : Δr = r·(ΔU/U + ΔI/I), avec les incertitudes de lecture des deux appareils.';
  }
  return fail(lastProblem, 'lecture');
}

/* ---------------------- Séries : transformation, maximum ---------------------- */

/** Points tracés : bruts, ou (X = U/I ; P = U·I) pour la transformation « puissance ». */
export function plottedPoints(points: readonly { x: number; y: number }[], transform?: 'power'): { x: number; y: number }[] {
  if (transform !== 'power') return points.map((p) => ({ x: p.x, y: p.y }));
  return points.filter((p) => p.x !== 0).map((p) => ({ x: Math.abs(p.y / p.x), y: Math.abs(p.x * p.y) }));
}

/**
 * Intervalle acceptable pour l'abscisse du maximum : entre les voisins du point
 * le plus haut. null si le maximum est au bord (il manque des points).
 */
export function maximumInterval(points: readonly { x: number; y: number }[]): { best: { x: number; y: number }; lo: number; hi: number } | null {
  if (points.length < 3) return null;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  let k = 0;
  for (let i = 1; i < sorted.length; i++) if (sorted[i].y > sorted[k].y) k = i;
  if (k === 0 || k === sorted.length - 1) return null;
  return { best: sorted[k], lo: sorted[k - 1].x, hi: sorted[k + 1].x };
}
