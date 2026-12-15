/**
 * Expressions et équations linéaires saisies par l'élève (tuteur pas à pas).
 *
 * Syntaxe acceptée : nombres à virgule ou à point, unités collées ou non
 * (« 3,3 kΩ », « 3.3k », « 12 mA », « 5 V »), variables i1, i2, i3 (ou i₁…)
 * et autres noms (I, U, ETH…), opérateurs + − × ÷ * / ·, parenthèses,
 * multiplication implicite (« 3300 i1 », « 2(i1 + i2) »), un seul « = ».
 *
 * Une équation est ramenée à sa forme linéaire Σ c·x + k = 0 (membre de
 * gauche moins membre de droite) : c'est cette forme qui est comparée.
 */

export interface Linear {
  /** Coefficient de chaque variable. */
  c: Record<string, number>;
  /** Terme constant. */
  k: number;
}

export class ExprError extends Error {}

/** Facteurs des unités (préfixes compris). */
export const UNIT_FACTOR: Record<string, number> = {
  Ω: 1,
  kΩ: 1e3,
  MΩ: 1e6,
  V: 1,
  mV: 1e-3,
  A: 1,
  mA: 1e-3,
  µA: 1e-6,
  W: 1,
  mW: 1e-3,
  S: 1,
  mS: 1e-3,
  k: 1e3,
  M: 1e6,
};

type Tok =
  | { t: 'num'; v: number; unit: string | null }
  | { t: 'var'; v: string }
  | { t: 'op'; v: '+' | '-' | '*' | '/' | '=' | '(' | ')' };

/** Écriture normalisée : chiffres en indice, signes typographiques, « ohm ». */
export function normalizeInput(s: string): string {
  return s
    .replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
    .replace(/[−–]/g, '-')
    .replace(/[×·∙⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/\bohms?\b/gi, 'Ω')
    .replace(/[Ωω]/g, 'Ω')
    .replace(/u(?=A\b)/g, 'µ')
    .replace(/μ/g, 'µ');
}

const UNIT_RE = /^(kΩ|MΩ|Ω|mV|V|mA|µA|A|mW|W|mS|S|k|M)(?![A-Za-z0-9_Ωµ])/;

function tokenize(src: string): Tok[] {
  const s = normalizeInput(src);
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(\d+(?:[.,]\d*)?|[.,]\d+)(?:e[-+]?\d+)?/i.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      while (s[i] === ' ') i++;
      const u = UNIT_RE.exec(s.slice(i));
      let unit: string | null = null;
      if (u) {
        unit = u[1];
        i += u[0].length;
      }
      out.push({ t: 'num', v: Number(num[0].replace(',', '.')), unit });
      continue;
    }
    const id = /^[A-Za-zÉé][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) {
      out.push({ t: 'var', v: id[0] });
      i += id[0].length;
      continue;
    }
    if ('+-*/=()'.includes(ch)) {
      out.push({ t: 'op', v: ch as '+' });
      i++;
      continue;
    }
    if (ch === 'Ω') {
      // Unité seule après une parenthèse ou une variable : sans effet (déjà en ohms).
      i++;
      continue;
    }
    throw new ExprError(`Caractère inattendu « ${ch} »`);
  }
  return out;
}

/* ------------------------------ Formes linéaires ------------------------------ */

const constant = (k: number): Linear => ({ c: {}, k });
const isConst = (a: Linear) => Object.values(a.c).every((x) => x === 0);
function add(a: Linear, b: Linear, sign = 1): Linear {
  const c = { ...a.c };
  for (const [v, x] of Object.entries(b.c)) c[v] = (c[v] ?? 0) + sign * x;
  return { c, k: a.k + sign * b.k };
}
function scale(a: Linear, f: number): Linear {
  const c: Record<string, number> = {};
  for (const [v, x] of Object.entries(a.c)) c[v] = x * f;
  return { c, k: a.k * f };
}
function mul(a: Linear, b: Linear): Linear {
  if (isConst(a)) return scale(b, a.k);
  if (isConst(b)) return scale(a, b.k);
  throw new ExprError('Produit de deux inconnues : l’équation doit rester linéaire');
}
function div(a: Linear, b: Linear): Linear {
  if (!isConst(b)) throw new ExprError('Division par une inconnue : réécris l’équation sans fraction en inconnue');
  if (b.k === 0) throw new ExprError('Division par zéro');
  return scale(a, 1 / b.k);
}

/* --------------------------------- Analyse --------------------------------- */

class Parser {
  private p = 0;
  constructor(
    private toks: Tok[],
    private allowed: readonly string[] | null,
  ) {}
  private peek(): Tok | undefined {
    return this.toks[this.p];
  }
  private isOp(v: string): boolean {
    const t = this.peek();
    return t?.t === 'op' && t.v === v;
  }
  atEnd(): boolean {
    return this.p >= this.toks.length;
  }
  expr(): Linear {
    let acc = this.term();
    while (this.isOp('+') || this.isOp('-')) {
      const sign = (this.toks[this.p++] as { v: string }).v === '+' ? 1 : -1;
      acc = add(acc, this.term(), sign);
    }
    return acc;
  }
  private term(): Linear {
    let acc = this.factor();
    for (;;) {
      if (this.isOp('*')) {
        this.p++;
        acc = mul(acc, this.factor());
      } else if (this.isOp('/')) {
        this.p++;
        acc = div(acc, this.factor());
      } else {
        const t = this.peek();
        // Multiplication implicite : « 3300 i1 », « 2(i1 + i2) », « i1 (3300) ».
        if (t && (t.t === 'num' || t.t === 'var' || (t.t === 'op' && t.v === '('))) acc = mul(acc, this.factor());
        else return acc;
      }
    }
  }
  private factor(): Linear {
    const t = this.peek();
    if (!t) throw new ExprError('Expression incomplète');
    if (t.t === 'op' && (t.v === '+' || t.v === '-')) {
      this.p++;
      const f = this.factor();
      return t.v === '-' ? scale(f, -1) : f;
    }
    if (t.t === 'num') {
      this.p++;
      return constant(t.v * (t.unit ? UNIT_FACTOR[t.unit] : 1));
    }
    if (t.t === 'var') {
      this.p++;
      const name = t.v;
      if (this.allowed && !this.allowed.includes(name)) throw new ExprError(`Inconnue « ${name} » : utilise ${this.allowed.join(', ')}`);
      return { c: { [name]: 1 }, k: 0 };
    }
    if (t.t === 'op' && t.v === '(') {
      this.p++;
      const e = this.expr();
      if (!this.isOp(')')) throw new ExprError('Parenthèse non fermée');
      this.p++;
      return e;
    }
    throw new ExprError(t.t === 'op' && t.v === '=' ? 'Il manque un membre à l’équation' : `« ${t.v} » inattendu`);
  }
  expect(v: string) {
    if (!this.isOp(v)) throw new ExprError(v === '=' ? 'Il manque le signe « = »' : `« ${v} » attendu`);
    this.p++;
  }
}

/** Analyse une expression (sans « = ») et la ramène à sa forme linéaire. */
export function parseExpression(src: string, allowed: readonly string[] | null = null): Linear {
  const toks = tokenize(src);
  if (toks.length === 0) throw new ExprError('Expression vide');
  const p = new Parser(toks, allowed);
  const e = p.expr();
  if (!p.atEnd()) throw new ExprError('Expression mal formée');
  return e;
}

/** Analyse une équation « gauche = droite » : forme linéaire de gauche − droite. */
export function parseEquation(src: string, allowed: readonly string[] | null = null): Linear {
  const toks = tokenize(src);
  const eqs = toks.filter((t) => t.t === 'op' && t.v === '=').length;
  if (eqs === 0) throw new ExprError('Il manque le signe « = »');
  if (eqs > 1) throw new ExprError('Un seul signe « = » par équation');
  const p = new Parser(toks, allowed);
  const left = p.expr();
  p.expect('=');
  const right = p.expr();
  if (!p.atEnd()) throw new ExprError('Équation mal formée');
  return add(left, right, -1);
}

/** Valeur d'une expression constante (« 5/3300 », « 1,2 mA »), en unités SI. */
export function parseValue(src: string): { value: number; unit: string | null } {
  const toks = tokenize(src);
  const units = toks.filter((t): t is Extract<Tok, { t: 'num' }> => t.t === 'num' && t.unit !== null).map((t) => t.unit as string);
  const e = parseExpression(src, []);
  return { value: e.k, unit: units.length ? units[units.length - 1] : null };
}

/** Variables d'une forme linéaire (coefficient non nul). */
export const variablesOf = (a: Linear, eps = 0): string[] => Object.keys(a.c).filter((v) => Math.abs(a.c[v]) > eps);
