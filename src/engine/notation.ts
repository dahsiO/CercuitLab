/**
 * Notation de laboratoire : X = (X̄ ± ΔX) unité.
 * Analyse de la saisie du joueur et validation par rapport à la lecture réelle
 * de l'appareil.
 */

import type { BaseUnit } from './experiment';
import type { Reading } from './instruments';

export interface ParsedMeasurement {
  /** X̄ en SI. */
  value: number;
  /** ΔX en SI. */
  uncertainty: number;
  unit: BaseUnit;
  /** Facteur du préfixe (1e-3 pour mA…). */
  factor: number;
  unitText: string;
}

export type ParseResult = { ok: true; measurement: ParsedMeasurement } | { ok: false; error: string };

const PREFIXES: Record<string, number> = { '': 1, m: 1e-3, 'µ': 1e-6, u: 1e-6, k: 1e3, K: 1e3, M: 1e6 };

/** Analyse une unité (« mA », « kΩ », « V », « kohm »…). */
export function parseUnit(text: string): { unit: BaseUnit; factor: number } | null {
  const t = text.trim().replace(/ohms?$/i, 'Ω').replace(/^μ/, 'µ');
  const m = /^([mµuKkM]?)(V|A|Ω)$/.exec(t);
  if (!m) return null;
  return { unit: m[2] as BaseUnit, factor: PREFIXES[m[1]] };
}

const NUM = '[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][-+]?\\d+)?';

function normalize(text: string): string {
  return text
    .trim()
    .replace(/^[^=()]*=/, '') // « U1 = … »
    .replace(/,/g, '.')
    .replace(/\+\s*\/\s*-|\+\s*-/g, '±')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMeasurement(input: string): ParseResult {
  const text = normalize(input);
  if (text === '') return { ok: false, error: 'Réponse vide.' };
  const re = new RegExp(`^\\(?\\s*(${NUM})\\s*±\\s*(${NUM})\\s*\\)?\\s*(\\S+)?$`);
  const m = re.exec(text);
  if (!m) {
    return {
      ok: false,
      error: 'Notation incorrecte. Écris la mesure sous la forme (X̄ ± ΔX) unité, par exemple (14,42 ± 0,01) mA.',
    };
  }
  if (!m[3]) return { ok: false, error: 'Il manque l’unité : (X̄ ± ΔX) unité.' };
  const u = parseUnit(m[3]);
  if (!u) return { ok: false, error: `Unité « ${m[3]} » non reconnue (V, mV, A, mA, Ω, kΩ, MΩ…).` };
  const mean = Number(m[1]);
  const delta = Number(m[2]);
  if (!(delta > 0)) return { ok: false, error: 'ΔX doit être strictement positif.' };
  return {
    ok: true,
    measurement: { value: mean * u.factor, uncertainty: delta * u.factor, unit: u.unit, factor: u.factor, unitText: m[3] },
  };
}

/** Nombre simple avec unité facultative (questions numériques). Renvoie la valeur en SI si l'unité est V/A/Ω. */
export function parseNumber(input: string): { value: number; unit: string } | null {
  const text = input.trim().replace(/^[^=]*=/, '').replace(/,/g, '.').trim();
  const m = new RegExp(`^(${NUM})\\s*(.*)$`).exec(text);
  if (!m) return null;
  const v = Number(m[1]);
  if (!Number.isFinite(v)) return null;
  const unitText = m[2].trim();
  const u = parseUnit(unitText);
  if (u) return { value: v * u.factor, unit: u.unit };
  return { value: v, unit: unitText };
}

export interface MeasurementCheck {
  ok: boolean;
  unitOk: boolean;
  uncertaintyOk: boolean;
  intervalOk: boolean;
  graduationOk: boolean;
  problems: string[];
}

const UNIT_NAMES: Record<BaseUnit, string> = { V: 'une tension (V)', A: 'un courant (A)', Ω: 'une résistance (Ω)' };

/**
 * Valide une mesure saisie par rapport à la lecture de l'appareil :
 * l'intervalle [X̄ − ΔX ; X̄ + ΔX] doit contenir la valeur affichée et ΔX doit
 * correspondre à l'appareil (1 digit ou ½ graduation).
 */
export function checkMeasurement(m: ParsedMeasurement, expectedUnit: BaseUnit, reading: Reading): MeasurementCheck {
  const problems: string[] = [];
  const unitOk = m.unit === expectedUnit;
  if (!unitOk) problems.push(`Unité incorrecte : on attend ${UNIT_NAMES[expectedUnit]}.`);
  const u = reading.uncertainty;
  const rel = 1e-6;
  const uncertaintyOk = u > 0 && Math.abs(m.uncertainty - u) <= rel * u + 1e-15;
  const analog = reading.range?.kind === 'analog';
  if (!uncertaintyOk) {
    problems.push(
      analog
        ? 'ΔX incorrect : pour un appareil à aiguille, ΔX vaut la moitié de la plus petite graduation.'
        : 'ΔX incorrect : pour un appareil digital, ΔX vaut 1 unité du dernier digit affiché.',
    );
  }
  const tol = Math.max(Math.abs(m.uncertainty), 1e-15) * 1e-6 + 1e-15;
  const intervalOk = Math.abs(m.value - reading.value) <= m.uncertainty + tol;
  if (!intervalOk) problems.push('L’intervalle (X̄ ± ΔX) ne contient pas la valeur indiquée par l’appareil. Relis l’affichage !');
  let graduationOk = true;
  if (analog && uncertaintyOk) {
    const grad = 2 * u;
    const xmin = (m.value - m.uncertainty) / grad;
    graduationOk = Math.abs(xmin - Math.round(xmin)) < 1e-3;
    if (!graduationOk) problems.push('Xmin et Xmax doivent être deux graduations voisines du cadran.');
  }
  return { ok: unitOk && uncertaintyOk && intervalOk && graduationOk, unitOk, uncertaintyOk, intervalOk, graduationOk, problems };
}

/** Formatte une valeur SI avec préfixe adapté (affichage des corrections). */
export function formatSI(value: number, unit: string, digits = 4): string {
  const abs = Math.abs(value);
  const prefixes: [number, string][] = [
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
  ];
  const [f, p] = abs === 0 ? [1, ''] : (prefixes.find(([f]) => abs >= f) ?? [1e-6, 'µ']);
  const usePrefix = unit === 'V' || unit === 'A' || unit === 'Ω';
  const v = usePrefix ? value / f : value;
  return `${Number(v.toPrecision(digits)).toString().replace('.', ',')} ${usePrefix ? p : ''}${unit}`;
}
