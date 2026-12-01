/**
 * Modèle de l'ampoule à incandescence (filament de tungstène).
 *
 *   R(T) = R0 · (1 + α (T − T0))       α = 0,0047 /°C, T0 = 20 °C
 *   T    = T0 + k · P^0,6               (modèle thermique simplifié)
 *
 * k est calibré pour que le filament atteigne `hotTemperature` à la puissance
 * nominale, et R0 pour que R(T_chaud) = U_nom / I_nom.
 */

export const TUNGSTEN_ALPHA = 0.0047;
export const ROOM_TEMPERATURE = 20;
export const THERMAL_EXPONENT = 0.6;

export interface BulbModel {
  /** Tension nominale (indiquée sur la boîte), en V. */
  ratedVoltage: number;
  /** Courant nominal, en A. */
  ratedCurrent: number;
  /** Résistance à froid (20 °C), en Ω. */
  coldResistance: number;
  alpha: number;
  t0: number;
  /** Coefficient thermique k (°C / W^0,6). */
  k: number;
  exponent: number;
  /** L'ampoule grille si |U| > burnFactor · U_nom. */
  burnFactor: number;
}

export function createBulbModel(
  ratedVoltage: number,
  ratedCurrent: number,
  hotTemperature = 2500,
  burnFactor = 1.3,
): BulbModel {
  const hotResistance = ratedVoltage / ratedCurrent;
  const coldResistance = hotResistance / (1 + TUNGSTEN_ALPHA * (hotTemperature - ROOM_TEMPERATURE));
  const ratedPower = ratedVoltage * ratedCurrent;
  const k = (hotTemperature - ROOM_TEMPERATURE) / Math.pow(ratedPower, THERMAL_EXPONENT);
  return {
    ratedVoltage,
    ratedCurrent,
    coldResistance,
    alpha: TUNGSTEN_ALPHA,
    t0: ROOM_TEMPERATURE,
    k,
    exponent: THERMAL_EXPONENT,
    burnFactor,
  };
}

/** Ampoule standard du labo : 6 V – 100 mA (0,6 W). */
export const LAB_BULB: BulbModel = createBulbModel(6, 0.1);

export function bulbResistance(m: BulbModel, temperature: number): number {
  return m.coldResistance * (1 + m.alpha * (temperature - m.t0));
}

export function bulbTemperature(m: BulbModel, power: number): number {
  return m.t0 + m.k * Math.pow(Math.max(power, 0), m.exponent);
}

/** Température déduite d'une résistance mesurée (inversion de R(T)). */
export function temperatureFromResistance(m: Pick<BulbModel, 'alpha' | 't0'>, r0: number, r: number): number {
  return m.t0 + (r / r0 - 1) / m.alpha;
}

/**
 * Luminosité relative ∈ [0, 1] : le filament n'émet visiblement qu'au-delà
 * d'environ 700 °C, puis la luminosité croît fortement avec T.
 */
export function bulbBrightness(temperature: number, hotTemperature = 2500): number {
  const visible = 700;
  if (temperature <= visible) return 0;
  const x = (temperature - visible) / (hotTemperature - visible);
  return Math.max(0, Math.min(1, Math.pow(x, 1.6)));
}
