/**
 * Solveur de circuits DC par analyse nodale modifiée (MNA).
 *
 *   [ G  B ] [ v ]   [ i ]
 *   [ C  0 ] [ j ] = [ e ]
 *
 * - Les fils et interrupteurs fermés fusionnent leurs nœuds (Union-Find) :
 *   pas de résistance « presque nulle » qui dégraderait le conditionnement.
 * - Chaque composante connexe reçoit sa propre masse (borne − de sa première
 *   source, sinon son premier nœud).
 * - Non-linéarités (ampoules, limitation de courant des alimentations)
 *   traitées par itération de point fixe amortie.
 */

import { bulbBrightness, bulbResistance, bulbTemperature, type BulbModel } from './bulb';
import { UnionFind } from './graph';
import { solveLinearSystem, zeros } from './linalg';
import { elementNodes, type CircuitElement, type Netlist, type NodeId } from './netlist';

export const GMIN = 1e-12;
const MIN_RESISTANCE = 1e-6;

export type IssueKind = 'short-circuit' | 'open-circuit' | 'floating-node' | 'singular' | 'no-convergence';

export interface CircuitIssue {
  kind: IssueKind;
  message: string;
  elementIds: string[];
  nodes: NodeId[];
}

export interface BulbState {
  temperature: number;
  resistance: number;
  voltage: number;
  current: number;
  power: number;
  brightness: number;
}

export type SourceMode = 'CV' | 'CC';

export interface Solution {
  /** false si le circuit n'a pas pu être résolu (court-circuit franc d'une source idéale, matrice singulière). */
  ok: boolean;
  issues: CircuitIssue[];
  /** Potentiel de chaque nœud connu (relatif à la masse de sa composante). */
  nodeVoltage: Map<NodeId, number>;
  /** Composante connexe de chaque nœud. */
  componentOf: Map<NodeId, number>;
  /** Composantes contenant une source active (hors sources de test d'ohmmètre). */
  poweredComponents: Set<number>;
  /**
   * Courants par élément :
   * - résistance, ampoule : courant de a vers b à travers l'élément ;
   * - potentiomètre : `${id}:aw` (a → curseur) et `${id}:wb` (curseur → b) ;
   * - source de tension : courant débité (sortant par la borne +) ;
   * - source de courant : courant imposé.
   */
  currents: Map<string, number>;
  sourceMode: Map<string, SourceMode>;
  bulbs: Map<string, BulbState>;
  /** Nœuds reliés à au moins un élément qui n'appartient pas à un appareil de mesure. */
  circuitNodes: Set<NodeId>;
  iterations: number;
}

/** Différence de potentiel V(a) − V(b) ; null si non définie (nœuds inconnus ou isolés l'un de l'autre). */
export function voltageBetween(sol: Solution, a: NodeId, b: NodeId): number | null {
  const ca = sol.componentOf.get(a);
  const cb = sol.componentOf.get(b);
  if (ca === undefined || cb === undefined || ca !== cb) return null;
  const va = sol.nodeVoltage.get(a);
  const vb = sol.nodeVoltage.get(b);
  if (va === undefined || vb === undefined) return null;
  return va - vb;
}

/* ------------------------------------------------------------------------ */

type Branch =
  | { kind: 'R'; id: string; a: string; b: string; r: number }
  | { kind: 'BULB'; id: string; a: string; b: string; model: BulbModel }
  | { kind: 'V'; id: string; pos: string; neg: string; emf: number; r: number; limit?: number }
  | { kind: 'I'; id: string; from: string; to: string; current: number; probe: boolean };

interface Prepared {
  uf: UnionFind;
  branches: Branch[];
  /** Branches telles que déclarées (nœuds d'origine), pour les diagnostics. */
  allNodes: Set<NodeId>;
}

function prepare(netlist: Netlist): Prepared {
  const uf = new UnionFind();
  const allNodes = new Set<NodeId>();
  const branches: Branch[] = [];
  for (const e of netlist.elements) {
    for (const n of elementNodes(e)) {
      uf.add(n);
      allNodes.add(n);
    }
  }
  for (const e of netlist.elements) {
    switch (e.kind) {
      case 'wire':
        uf.union(e.a, e.b);
        break;
      case 'switch':
        if (e.closed) uf.union(e.a, e.b);
        break;
      case 'resistor':
        branches.push({ kind: 'R', id: e.id, a: e.a, b: e.b, r: Math.max(e.resistance, MIN_RESISTANCE) });
        break;
      case 'potentiometer': {
        const p = Math.min(1, Math.max(0, e.position));
        branches.push({ kind: 'R', id: `${e.id}:aw`, a: e.a, b: e.wiper, r: Math.max(p * e.resistance, 1e-4) });
        branches.push({ kind: 'R', id: `${e.id}:wb`, a: e.wiper, b: e.b, r: Math.max((1 - p) * e.resistance, 1e-4) });
        break;
      }
      case 'bulb':
        branches.push({ kind: 'BULB', id: e.id, a: e.a, b: e.b, model: e.model });
        break;
      case 'vsource':
        branches.push({
          kind: 'V',
          id: e.id,
          pos: e.pos,
          neg: e.neg,
          emf: e.emf,
          r: e.internalResistance,
          limit: e.currentLimit,
        });
        break;
      case 'isource':
        branches.push({ kind: 'I', id: e.id, from: e.from, to: e.to, current: e.current, probe: e.probe ?? false });
        break;
    }
  }
  return { uf, branches, allNodes };
}

function branchEnds(b: Branch): [string, string] {
  switch (b.kind) {
    case 'V':
      return [b.pos, b.neg];
    case 'I':
      return [b.from, b.to];
    default:
      return [b.a, b.b];
  }
}

export interface SolveOptions {
  maxIterations?: number;
  tolerance?: number;
}

export function solveCircuit(netlist: Netlist, options: SolveOptions = {}): Solution {
  const maxIterations = options.maxIterations ?? 400;
  const tolerance = options.tolerance ?? 1e-10;
  const { uf, branches, allNodes } = prepare(netlist);
  const rep = (n: string) => uf.find(n);
  const issues: CircuitIssue[] = [];

  // --- Connexité (sur les nœuds fusionnés) --------------------------------
  const conn = new UnionFind();
  for (const n of allNodes) conn.add(rep(n));
  for (const b of branches) {
    const [x, y] = branchEnds(b);
    conn.union(rep(x), rep(y));
  }
  const componentIndex = new Map<string, number>();
  const componentOfRep = new Map<string, number>();
  const reps = [...new Set([...allNodes].map(rep))].sort();
  for (const r of reps) {
    const root = conn.find(r);
    if (!componentIndex.has(root)) componentIndex.set(root, componentIndex.size);
    componentOfRep.set(r, componentIndex.get(root) as number);
  }

  // --- Masse par composante -------------------------------------------------
  const groundOfComponent = new Map<number, string>();
  for (const b of branches) {
    if (b.kind === 'V') {
      const c = componentOfRep.get(rep(b.neg)) as number;
      if (!groundOfComponent.has(c)) groundOfComponent.set(c, rep(b.neg));
    }
  }
  for (const r of reps) {
    const c = componentOfRep.get(r) as number;
    if (!groundOfComponent.has(c)) groundOfComponent.set(c, r);
  }
  const grounds = new Set(groundOfComponent.values());

  const poweredComponents = new Set<number>();
  for (const b of branches) {
    if ((b.kind === 'V' && b.emf !== 0) || (b.kind === 'I' && !b.probe && b.current !== 0)) {
      const [x] = branchEnds(b);
      poweredComponents.add(componentOfRep.get(rep(x)) as number);
    }
  }

  // --- Indices des inconnues ----------------------------------------------
  const nodeIndex = new Map<string, number>();
  for (const r of reps) if (!grounds.has(r)) nodeIndex.set(r, nodeIndex.size);
  const n = nodeIndex.size;

  // --- Sources court-circuitées par des fils ------------------------------
  let fatal = false;
  const shorted = new Set<string>();
  for (const b of branches) {
    if (b.kind === 'V' && rep(b.pos) === rep(b.neg)) {
      shorted.add(b.id);
      if (b.emf !== 0) {
        issues.push({
          kind: 'short-circuit',
          message:
            b.r > 0 || b.limit !== undefined
              ? `La source ${b.id} est court-circuitée : ses bornes + et − sont reliées directement.`
              : `Court-circuit franc de la source idéale ${b.id} : courant infini, circuit insoluble.`,
          elementIds: [b.id],
          nodes: [b.pos, b.neg],
        });
        if (b.r === 0 && b.limit === undefined) fatal = true;
      }
    }
  }

  // --- États non linéaires --------------------------------------------------
  const sourceMode = new Map<string, SourceMode>();
  for (const b of branches) if (b.kind === 'V') sourceMode.set(b.id, shorted.has(b.id) && b.r === 0 ? 'CC' : 'CV');
  const bulbTemp = new Map<string, number>();
  for (const b of branches) if (b.kind === 'BULB') bulbTemp.set(b.id, b.model.t0);

  const nodeVoltage = new Map<NodeId, number>();
  const currents = new Map<string, number>();
  const bulbs = new Map<string, BulbState>();
  let x: number[] | null = null;
  let iterations = 0;
  let converged = false;

  const v = (node: string): number => {
    const idx = nodeIndex.get(rep(node));
    return idx === undefined || x === null ? 0 : x[idx];
  };

  if (!fatal) {
    for (iterations = 1; iterations <= maxIterations; iterations++) {
      // Variables de branche pour les sources idéales en mode CV.
      const vIndex = new Map<string, number>();
      for (const b of branches) {
        if (b.kind === 'V' && b.r === 0 && sourceMode.get(b.id) === 'CV' && !shorted.has(b.id)) {
          vIndex.set(b.id, n + vIndex.size);
        }
      }
      const size = n + vIndex.size;
      const A = zeros(size);
      const rhs = new Array<number>(size).fill(0);
      const idx = (node: string) => nodeIndex.get(rep(node));
      const stampG = (a: string, b: string, g: number) => {
        const ia = idx(a);
        const ib = idx(b);
        if (ia !== undefined) A[ia][ia] += g;
        if (ib !== undefined) A[ib][ib] += g;
        if (ia !== undefined && ib !== undefined) {
          A[ia][ib] -= g;
          A[ib][ia] -= g;
        }
      };
      /** Injecte un courant I entrant dans le nœud `into` et sortant de `outOf`. */
      const stampI = (outOf: string, into: string, i: number) => {
        const io = idx(outOf);
        const ii = idx(into);
        if (io !== undefined) rhs[io] -= i;
        if (ii !== undefined) rhs[ii] += i;
      };
      for (let k = 0; k < n; k++) A[k][k] += GMIN;

      for (const b of branches) {
        switch (b.kind) {
          case 'R':
            stampG(b.a, b.b, 1 / b.r);
            break;
          case 'BULB':
            stampG(b.a, b.b, 1 / bulbResistance(b.model, bulbTemp.get(b.id) as number));
            break;
          case 'I':
            stampI(b.from, b.to, b.current);
            break;
          case 'V': {
            const mode = sourceMode.get(b.id);
            if (mode === 'CC') {
              stampI(b.neg, b.pos, b.limit ?? 0);
              if (b.r > 0) stampG(b.pos, b.neg, 1 / b.r);
            } else if (b.r > 0) {
              // Norton : conductance 1/r et source de courant E/r.
              stampG(b.pos, b.neg, 1 / b.r);
              stampI(b.neg, b.pos, b.emf / b.r);
            } else if (!shorted.has(b.id)) {
              const k = vIndex.get(b.id) as number;
              const ip = idx(b.pos);
              const ineg = idx(b.neg);
              if (ip !== undefined) {
                A[ip][k] += 1;
                A[k][ip] += 1;
              }
              if (ineg !== undefined) {
                A[ineg][k] -= 1;
                A[k][ineg] -= 1;
              }
              rhs[k] = b.emf;
            }
            break;
          }
        }
      }

      x = solveLinearSystem(A, rhs);
      if (x === null) {
        issues.push({
          kind: 'singular',
          message: 'Le circuit est insoluble (sources de tension en boucle ou en parallèle directe ?).',
          elementIds: [],
          nodes: [],
        });
        fatal = true;
        break;
      }

      // Courants des sources idéales en CV.
      let changed = false;
      for (const b of branches) {
        if (b.kind !== 'V') continue;
        const mode = sourceMode.get(b.id);
        let delivered: number;
        if (mode === 'CC') {
          delivered = (b.limit ?? 0) - (b.r > 0 ? (v(b.pos) - v(b.neg)) / b.r : 0);
        } else if (b.r > 0) {
          delivered = (b.emf - (v(b.pos) - v(b.neg))) / b.r;
        } else if (shorted.has(b.id)) {
          delivered = 0;
        } else {
          // La variable MNA est le courant entrant par la borne + : courant débité = −j.
          delivered = -x[vIndex.get(b.id) as number];
        }
        currents.set(b.id, delivered);
        if (b.limit !== undefined && !shorted.has(b.id)) {
          if (mode === 'CV' && delivered > b.limit * (1 + 1e-9)) {
            sourceMode.set(b.id, 'CC');
            changed = true;
          } else if (mode === 'CC' && v(b.pos) - v(b.neg) > b.emf * (1 + 1e-9)) {
            sourceMode.set(b.id, 'CV');
            changed = true;
          }
        }
      }

      // Ampoules : mise à jour amortie de la température.
      let maxRel = 0;
      for (const b of branches) {
        if (b.kind !== 'BULB') continue;
        const t = bulbTemp.get(b.id) as number;
        const r = bulbResistance(b.model, t);
        const u = v(b.a) - v(b.b);
        const tNew = bulbTemperature(b.model, (u * u) / r);
        const tNext = t + 0.5 * (tNew - t);
        const rNext = bulbResistance(b.model, tNext);
        maxRel = Math.max(maxRel, Math.abs(rNext - r) / r);
        bulbTemp.set(b.id, tNext);
      }
      if (!changed && maxRel < tolerance) {
        converged = true;
        break;
      }
    }
    if (!fatal && !converged) {
      issues.push({
        kind: 'no-convergence',
        message: 'La simulation non linéaire n’a pas convergé.',
        elementIds: [],
        nodes: [],
      });
    }
  }

  // --- Résultats -------------------------------------------------------------
  const componentOf = new Map<NodeId, number>();
  for (const node of allNodes) {
    const r = rep(node);
    componentOf.set(node, componentOfRep.get(r) as number);
    if (!fatal) nodeVoltage.set(node, v(node));
  }
  if (!fatal) {
    for (const b of branches) {
      if (b.kind === 'R') currents.set(b.id, (v(b.a) - v(b.b)) / b.r);
      else if (b.kind === 'I') currents.set(b.id, b.current);
      else if (b.kind === 'BULB') {
        const t = bulbTemp.get(b.id) as number;
        const r = bulbResistance(b.model, t);
        const u = v(b.a) - v(b.b);
        currents.set(b.id, u / r);
        bulbs.set(b.id, {
          temperature: t,
          resistance: r,
          voltage: u,
          current: u / r,
          power: (u * u) / r,
          brightness: bulbBrightness(t),
        });
      }
    }
  }

  issues.push(...diagnose(netlist, uf));

  // Nœuds reliés au circuit proprement dit (hors appareils de mesure).
  const circuitReps = new Set<string>();
  for (const e of netlist.elements) {
    if (e.owner !== undefined) continue;
    for (const node of elementNodes(e)) circuitReps.add(rep(node));
  }
  const circuitNodes = new Set<NodeId>();
  for (const node of allNodes) if (circuitReps.has(rep(node))) circuitNodes.add(node);

  return {
    ok: !fatal,
    issues,
    nodeVoltage,
    componentOf,
    poweredComponents,
    currents,
    sourceMode,
    bulbs,
    circuitNodes,
    iterations,
  };
}

/**
 * Diagnostics topologiques : circuits ouverts (source hors de toute boucle)
 * et nœuds flottants (borne reliée à rien d'autre). Les éléments des appareils
 * de mesure sont ignorés pour ne pas masquer les erreurs de montage.
 */
function diagnose(netlist: Netlist, wireUf: UnionFind): CircuitIssue[] {
  const issues: CircuitIssue[] = [];
  // Les éléments internes des appareils comptent pour la connexité (un ampèremètre en
  // série ferme la boucle) mais seuls les éléments du circuit sont signalés.
  const circuit: CircuitElement[] = netlist.elements.filter(
    (e) => e.kind !== 'wire' && !(e.kind === 'switch' && e.closed) && !(e.kind === 'isource' && e.probe),
  );
  const rep = (node: string) => wireUf.find(node);

  // Degré de chaque nœud fusionné.
  const degree = new Map<string, number>();
  for (const e of circuit) {
    if (e.kind === 'switch') continue; // interrupteur ouvert : borne libre volontaire
    for (const node of elementNodes(e)) degree.set(rep(node), (degree.get(rep(node)) ?? 0) + 1);
  }
  const floating: string[] = [];
  for (const e of circuit) {
    if (e.kind === 'switch' || e.kind === 'isource' || e.owner !== undefined) continue;
    const nodes = e.kind === 'potentiometer' ? [e.a, e.b] : elementNodes(e);
    const dangling = nodes.filter((node) => (degree.get(rep(node)) ?? 0) <= 1);
    // Un élément dont toutes les bornes sont libres est simplement posé sur la paillasse.
    if (dangling.length > 0 && dangling.length < nodes.length) floating.push(...dangling);
  }
  if (floating.length > 0) {
    issues.push({
      kind: 'floating-node',
      message: 'Certaines bornes ne sont reliées à rien (nœuds flottants).',
      elementIds: [],
      nodes: floating,
    });
  }

  // Circuit ouvert : la source n'est dans aucune boucle fermée.
  for (const s of circuit) {
    if (s.kind !== 'vsource' || s.owner !== undefined) continue;
    const uf = new UnionFind();
    for (const e of circuit) {
      if (e === s || e.kind === 'switch') continue;
      const nodes = elementNodes(e).map(rep);
      for (let i = 1; i < nodes.length; i++) uf.union(nodes[0], nodes[i]);
    }
    const p = rep(s.pos);
    const m = rep(s.neg);
    if (p !== m && !uf.same(p, m)) {
      issues.push({
        kind: 'open-circuit',
        message: `Circuit ouvert : aucun chemin ne relie les bornes de la source ${s.id}.`,
        elementIds: [s.id],
        nodes: [s.pos, s.neg],
      });
    }
  }
  return issues;
}
