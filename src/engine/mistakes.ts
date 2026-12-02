/**
 * Erreurs de mesure « laissées faire » puis expliquées (bloc pédagogique 3.2) :
 * voltmètre en série, ohmmètre sous tension, ohmmètre sur un composant encore câblé.
 * L'ampèremètre en parallèle est déjà détecté par la simulation (fusible).
 *
 * Fonctions pures : on ne modifie pas le moteur, on le relance sur une variante de la paillasse
 * (voltmètre remplacé par un fil, composant mesuré retiré) pour savoir ce que le joueur a fait.
 */

import type { WhyId } from '../content/why';
import { benchToNetlist, isInstrumentPart, type BenchPart, type Cable } from './bench';
import { simulate, type SimulationResult } from './simulation';
import type { BenchGraph } from './topology';

export type MistakeKind = 'voltmeter-series' | 'ohm-live' | 'ohm-in-circuit';

export interface Mistake {
  kind: MistakeKind;
  instrumentId: string;
  message: string;
  topic: WhyId;
}

const PASSIVE = new Set(['resistor', 'bulb', 'pot55', 'pot2k2', 'rheostat']);

/** Plus grand courant dans un dipôle passif (résistance, ampoule, potentiomètre) du montage. */
function maxPassiveCurrent(parts: readonly BenchPart[], sim: SimulationResult): number {
  let max = 0;
  for (const [id, i] of sim.solution.currents) {
    const partId = id.split(':')[0];
    const p = parts.find((q) => q.id === partId);
    if (p && PASSIVE.has(p.type)) max = Math.max(max, Math.abs(i));
  }
  return max;
}

function isVoltmeterMode(p: BenchPart): boolean {
  if (!isInstrumentPart(p)) return false;
  if (p.type === 'analog-voltmeter') return true;
  return p.state.mode === 'V';
}

export function detectMistakes(parts: readonly BenchPart[], cables: readonly Cable[], graph: BenchGraph, sim: SimulationResult, realistic: boolean): Mistake[] {
  const out: Mistake[] = [];
  const rep = (n: string) => graph.reduced.find(n);
  const used = graph.components.filter((c) => !graph.isolated.has(c.partId));
  const degree = new Map<string, number>();
  for (const c of used) for (const t of c.terminals) degree.set(rep(t), (degree.get(rep(t)) ?? 0) + 1);

  // 1. Voltmètre en série : une de ses bornes n'arrive que sur UN dipôle passif, et le remplacer par un fil
  //    ferait circuler un courant dans le montage (il bloque donc le courant de la boucle).
  for (const v of graph.voltmeters) {
    const part = parts.find((p) => p.id === v.partId);
    if (!part || !isVoltmeterMode(part)) continue;
    const lonely = [v.input, v.com].some((node) => {
      if (!graph.cabled.has(node)) return false;
      const r = rep(node);
      if ((degree.get(r) ?? 0) !== 1) return false;
      const comp = used.find((c) => c.terminals.some((t) => rep(t) === r));
      return comp !== undefined && comp.type !== 'dc-source' && comp.type !== 'battery';
    });
    if (!lonely) continue;
    if (maxPassiveCurrent(parts, sim) > 1e-5) continue;
    const inTerm = v.input.slice(v.input.indexOf('.') + 1);
    const shorted: Cable[] = [...cables, { id: '__probe-short', from: { partId: v.partId, terminal: inTerm }, to: { partId: v.partId, terminal: 'COM' }, color: 'black' }];
    const alt = simulate({ ...benchToNetlist(parts, shorted), realistic });
    if (maxPassiveCurrent(parts, alt) > 1e-4) {
      out.push({
        kind: 'voltmeter-series',
        instrumentId: v.partId,
        topic: 'voltmetre-parallele',
        message:
          'Ton voltmètre est branché en série : sa très grande résistance bloque le courant, la lampe s’éteint et il affiche ≈ la tension de la source. Un voltmètre se branche en parallèle, aux bornes du dipôle.',
      });
    }
  }

  // 2. Ohmmètre sous tension (affiche ERR) et 3. ohmmètre sur un composant encore câblé.
  for (const o of graph.ohmmeters) {
    const reading = sim.readings.get(o.partId);
    if (reading?.status === 'ERR') {
      out.push({
        kind: 'ohm-live',
        instrumentId: o.partId,
        topic: 'ohmmetre-hors-tension',
        message: 'L’ohmmètre affiche ERR : le composant est sous tension. On mesure une résistance source coupée (ou débranchée), composant isolé.',
      });
      continue;
    }
    if (reading?.status !== 'ok') continue;
    const a = graph.full.find(o.input);
    const b = graph.full.find(o.com);
    if (a === b) continue;
    // Composant(s) mesuré(s) : deux de leurs bornes sont sur les deux pointes.
    const targets = graph.components.filter((c) => {
      const nodes = c.terminals.map((t) => graph.full.find(t));
      return nodes.includes(a) && nodes.includes(b);
    });
    if (targets.length === 0) continue;
    const others = graph.components.filter(
      (c) => !targets.includes(c) && !graph.isolated.has(c.partId) && c.terminals.some((t) => [a, b].includes(graph.full.find(t))),
    );
    if (others.length === 0) continue;
    // Sans le(s) composant(s) mesuré(s), l'ohmmètre trouve-t-il encore un chemin ?
    const ids = new Set(targets.map((t) => t.partId));
    const alt = simulate({ ...benchToNetlist(parts.filter((p) => !ids.has(p.id)), cables), realistic });
    const altReading = alt.readings.get(o.partId);
    if (altReading?.status === 'ok') {
      out.push({
        kind: 'ohm-in-circuit',
        instrumentId: o.partId,
        topic: 'ohmmetre-hors-tension',
        message:
          'Le composant mesuré est encore câblé au reste du circuit : l’ohmmètre mesure la résistance équivalente de tout ce qui est en parallèle, pas celle du composant. Débranche au moins une de ses pattes.',
      });
    }
  }
  return out;
}
