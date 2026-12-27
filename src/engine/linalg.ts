/**
 * Algèbre linéaire minimale pour le solveur MNA.
 * Élimination de Gauss avec pivot partiel sur une matrice dense.
 */

export type Matrix = number[][];

export function zeros(n: number): Matrix {
  const m: Matrix = [];
  for (let i = 0; i < n; i++) m.push(new Array<number>(n).fill(0));
  return m;
}

/**
 * Résout A·x = b. Les entrées ne sont pas modifiées.
 * Renvoie `null` si la matrice est singulière (pivot trop petit).
 */
export function solveLinearSystem(A: Matrix, b: readonly number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row) => row.slice());
  const x = b.slice();

  // Seuil de singularité relatif à chaque colonne : un nœud isolé (GMIN seul) reste soluble
  // même si un shunt presque nul se trouve ailleurs dans le circuit.
  const eps = b.map((_, c) => M.reduce((m, row) => Math.max(m, Math.abs(row[c])), 0) * 1e-18);

  for (let col = 0; col < n; col++) {
    // Pivot partiel : on cherche la plus grande valeur absolue de la colonne.
    let pivotRow = col;
    let best = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > best) {
        best = v;
        pivotRow = r;
      }
    }
    if (best <= eps[col]) return null;
    if (pivotRow !== col) {
      [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
      [x[col], x[pivotRow]] = [x[pivotRow], x[col]];
    }
    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / pivot;
      if (f === 0) continue;
      const rowR = M[r];
      const rowC = M[col];
      for (let c = col; c < n; c++) rowR[c] -= f * rowC[c];
      x[r] -= f * x[col];
    }
  }

  // Remontée.
  const out = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = x[r];
    for (let c = r + 1; c < n; c++) s -= M[r][c] * out[c];
    out[r] = s / M[r][r];
  }
  return out;
}

/** Régression linéaire y = a·x + b par moindres carrés. */
export function linearRegression(points: ReadonlyArray<{ x: number; y: number }>): {
  slope: number;
  intercept: number;
  r2: number;
} | null {
  const n = points.length;
  if (n < 2) return null;
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
    syy += (p.y - my) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}
