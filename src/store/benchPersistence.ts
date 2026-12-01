/**
 * Sauvegarde de la paillasse par manipulation (localStorage) et de la
 * position du joueur (labo, manipulation) pour la restaurer au rechargement.
 * Toutes les lectures / écritures sont protégées : sans stockage disponible,
 * le jeu fonctionne simplement sans sauvegarde.
 */

import type { BenchPart, Cable } from '../engine/bench';
import { PART_SPECS } from '../engine/catalog';
import type { Lab } from '../engine/experiment';

const BENCH_KEY = 'circuitlab-bench';
const SESSION_KEY = 'circuitlab-session';

export interface BenchSnapshot {
  parts: BenchPart[];
  cables: Cable[];
}

export interface SessionSnapshot {
  view: 'menu' | 'lab' | 'training';
  labId: string | null;
  manipIndex: number;
  dynamicLab: Lab | null;
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Stockage indisponible ou plein : on continue sans sauvegarde.
  }
}

function isSnapshot(x: unknown): x is BenchSnapshot {
  if (typeof x !== 'object' || x === null) return false;
  const s = x as Partial<BenchSnapshot>;
  return (
    Array.isArray(s.parts) &&
    Array.isArray(s.cables) &&
    s.parts.every((p) => typeof p === 'object' && p !== null && typeof p.id === 'string' && p.type in PART_SPECS)
  );
}

function allBenches(): Record<string, BenchSnapshot> {
  const all = readJson(BENCH_KEY);
  return typeof all === 'object' && all !== null ? (all as Record<string, BenchSnapshot>) : {};
}

export function loadBench(key: string): BenchSnapshot | null {
  const snap = allBenches()[key];
  if (!isSnapshot(snap)) return null;
  // Par sécurité, les alimentations sont éteintes au rechargement (la vérification est perdue).
  const parts = snap.parts.map((p) => (p.type === 'topward' || p.type === 'grey-supply' ? { ...p, outputOn: false } : p));
  return { parts, cables: snap.cables };
}

export function saveBench(key: string, snap: BenchSnapshot): void {
  const all = allBenches();
  all[key] = snap;
  writeJson(BENCH_KEY, all);
}

export function loadSession(): SessionSnapshot | null {
  const s = readJson(SESSION_KEY);
  if (typeof s !== 'object' || s === null) return null;
  const x = s as Partial<SessionSnapshot>;
  if (x.view !== 'menu' && x.view !== 'lab' && x.view !== 'training') return null;
  return {
    view: x.view,
    labId: typeof x.labId === 'string' ? x.labId : null,
    manipIndex: typeof x.manipIndex === 'number' ? x.manipIndex : 0,
    dynamicLab: typeof x.dynamicLab === 'object' && x.dynamicLab !== null ? x.dynamicLab : null,
  };
}

export function saveSession(s: SessionSnapshot): void {
  writeJson(SESSION_KEY, s);
}

/** Plus grand numéro utilisé dans les identifiants (`resistor-12` → 12). */
export function maxIdNumber(snap: BenchSnapshot): number {
  let max = 0;
  for (const x of [...snap.parts, ...snap.cables]) {
    const m = /-(\d+)$/.exec(x.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}
