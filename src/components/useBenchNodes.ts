import { useMemo } from 'react';
import { terminalSchemaNodes } from '../engine/assembly';
import type { BenchPart, Cable } from '../engine/bench';
import { PART_SPECS } from '../engine/catalog';
import type { Manipulation } from '../engine/experiment';
import { benchClasses, NODE_PALETTE, nodeColor, schemaNodeOrder } from '../engine/nodes';

export interface BenchNodes {
  /** Borne `part.terminal` → classe (nœud électrique de la paillasse). */
  classOf: (key: string) => string;
  /** Classe → nœud du schéma (canonique), s'il est reconnu. */
  schemaNode: Map<string, string>;
  /** Classe → couleur (celle du nœud du schéma si reconnu) ; seulement les nœuds d'au moins deux bornes. */
  color: Map<string, string>;
  /** Classe → bornes. */
  members: Map<string, string[]>;
}

/** Nœuds de la paillasse et leur correspondance avec ceux du schéma (couleurs partagées). */
export function useBenchNodes(parts: readonly BenchPart[], cables: readonly Cable[], manip: Manipulation | undefined): BenchNodes {
  return useMemo(() => {
    const uf = benchClasses(parts, cables);
    const nodeOf = manip ? terminalSchemaNodes({ schema: manip.schema, parts, cables, requiresVerification: false }) : () => undefined;
    const votes = new Map<string, Map<string, number>>();
    const members = new Map<string, string[]>();
    for (const p of parts) {
      for (const t of PART_SPECS[p.type].terminals) {
        const key = `${p.id}.${t.id}`;
        const rep = uf.find(key);
        members.set(rep, [...(members.get(rep) ?? []), key]);
        const n = nodeOf({ partId: p.id, terminal: t.id });
        if (!n) continue;
        const m = votes.get(rep) ?? new Map<string, number>();
        m.set(n, (m.get(n) ?? 0) + 1);
        votes.set(rep, m);
      }
    }
    const schemaNode = new Map<string, string>();
    for (const [rep, m] of votes) schemaNode.set(rep, [...m].sort((a, b) => b[1] - a[1])[0][0]);
    const colorOfNode = manip ? nodeColor(manip.schema) : () => NODE_PALETTE[0];
    const used = manip ? schemaNodeOrder(manip.schema).length : 0;
    const color = new Map<string, string>();
    let extra = 0;
    for (const [rep, keys] of members) {
      // Seuls les vrais nœuds du montage (au moins deux bornes reliées) sont colorés.
      if (keys.length < 2) continue;
      const n = schemaNode.get(rep);
      color.set(rep, n ? colorOfNode(n) : NODE_PALETTE[(used + extra++) % NODE_PALETTE.length]);
    }
    return { classOf: (k: string) => uf.find(k), schemaNode, color, members };
  }, [parts, cables, manip]);
}
