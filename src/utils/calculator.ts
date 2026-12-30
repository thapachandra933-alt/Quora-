export type AngleMode = 'DEG' | 'RAD' | 'GRAD';

export interface CalculatorEvalOptions {
  angleMode?: AngleMode;
  ans?: number;
  memory?: number;
}

export interface ArithmeticEvaluation {
  ok: boolean;
  expression: string;
  normalizedExpression: string;
  value?: number;
  formattedResult?: string;
  fractionResult?: string | null;
  error?: string;
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | {
      type: 'op';
      value: '+' | '-' | '*' | '/' | '%' | '^' | 'mod' | 'npr' | 'ncr';
    }
  | { type: 'postfix'; value: '!' | 'sq' | 'cb' | 'inv' | 'pct' }
  | { type: 'paren'; value: '(' | ')' };

const FUNCTION_NAMES = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'log',
  'log10',
  'log2',
  'ln',
  'exp',
  'sqrt',
  'cbrt',
  'abs',
  'floor',
  'ceil',
  'round',
]);

function sanitizeMathSymbols(raw: string): string {
  return raw
    .replace(/[×✕✖]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt')
    .replace(/π/g, 'pi')
    .replace(/sin⁻¹/gi, 'asin')
    .replace(/cos⁻¹/gi, 'acos')
    .replace(/tan⁻¹/gi, 'atan')
    .replace(/x⁻¹|\^−1|\^-1/gi, '⁻¹')
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
    .replace(/(?<=\d)\s*[xX]\s*(?=\d|\()/g, ' * ')
    .trim();
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '²') {
      tokens.push({ type: 'postfix', value: 'sq' });
      i++;
      continue;
    }
    if (ch === '³') {
      tokens.push({ type: 'postfix', value: 'cb' });
      i++;
      continue;
    }
    if (ch === '⁻¹' || expr.startsWith('⁻¹', i)) {
      tokens.push({ type: 'postfix', value: 'inv' });
      i += expr.startsWith('⁻¹', i) ? 2 : 1;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'postfix', value: '!' });
      i++;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '%') {
      // Treat % as postfix percent (/100) if followed by end, ), operator, or postfix;
      // treat % as binary modulo if followed by a digit, ., (, letter, or unary sign before a value.
      const rest = expr.slice(i + 1).trimStart();
      const nextCh = rest[0] ?? '';
      const startsOperand =
        nextCh !== '' && /[0-9.a-zA-Z(]/.test(nextCh);
      if (startsOperand) {
        tokens.push({ type: 'op', value: '%' });
      } else {
        tokens.push({ type: 'postfix', value: 'pct' });
      }
      i++;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') {
          dotCount++;
          if (dotCount > 1) {
            throw new Error('Invalid decimal number in expression.');
          }
        }
        numStr += expr[i];
        i++;
      }
      if (numStr === '.') {
        throw new Error('Incomplete decimal point.');
      }
      // Scientific notation e.g. 1.5e-4 or 2e6
      if (
        i < expr.length &&
        (expr[i] === 'e' || expr[i] === 'E') &&
        /[+\-0-9]/.test(expr[i + 1] ?? '')
      ) {
        const expSign =
          expr[i + 1] === '+' || expr[i + 1] === '-' ? expr[i + 1] : '';
        const digitStart = expSign ? i + 2 : i + 1;
        if (digitStart < expr.length && /[0-9]/.test(expr[digitStart])) {
          let expDigits = '';
          let j = digitStart;
          while (j < expr.length && /[0-9]/.test(expr[j])) {
            expDigits += expr[j];
            j++;
          }
          numStr += `${expr[i]}${expSign}${expDigits}`;
          i = j;
        }
      }

      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) {
        throw new Error('Number is out of valid range.');
      }
      tokens.push({ type: 'number', value: parsed });
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let word = '';
      while (i < expr.length && /[a-zA-Z0-9]/.test(expr[i])) {
        word += expr[i];
        i++;
      }
      const lower = word.toLowerCase();
      if (lower === 'mod') {
        tokens.push({ type: 'op', value: 'mod' });
      } else if (lower === 'npr' || lower === 'p') {
        tokens.push({ type: 'op', value: 'npr' });
      } else if (lower === 'ncr' || lower === 'c') {
        tokens.push({ type: 'op', value: 'ncr' });
      } else if (
        FUNCTION_NAMES.has(lower) ||
        lower === 'pi' ||
        lower === 'e' ||
        lower === 'ans' ||
        lower === 'm'
      ) {
        tokens.push({ type: 'ident', value: lower });
      } else {
        throw new Error(`Unknown function or symbol "${word}".`);
      }
      continue;
    }

    throw new Error(`Unsupported character "${ch}" in math expression.`);
  }

  return tokens;
}

function insertImplicitMultiplication(tokens: Token[]): Token[] {
  const result: Token[] = [];
  const isValueTokenEnd = (t: Token): boolean =>
    t.type === 'number' ||
    t.type === 'postfix' ||
    (t.type === 'paren' && t.value === ')') ||
    (t.type === 'ident' && !FUNCTION_NAMES.has(t.value));

  const isValueTokenStart = (t: Token): boolean =>
    t.type === 'number' ||
    (t.type === 'paren' && t.value === '(') ||
    t.type === 'ident';

  for (let i = 0; i < tokens.length; i++) {
    const prev = result[result.length - 1];
    const curr = tokens[i];
    if (prev && isValueTokenEnd(prev) && isValueTokenStart(curr)) {
      // Do not insert * between number/ident unless appropriate
      if (
        !(prev.type === 'ident' && FUNCTION_NAMES.has(prev.value))
      ) {
        result.push({ type: 'op', value: '*' });
      }
    }
    result.push(curr);
  }
  return result;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error('Factorial requires a non-negative integer.');
  }
  if (n > 170) {
    throw new Error('Factorial input exceeds maximum (170!).');
  }
  let res = 1;
  for (let k = 2; k <= n; k++) {
    res *= k;
  }
  return res;
}

function combinations(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) {
    throw new Error('nCr requires integers with 0 ≤ r ≤ n.');
  }
  const k = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - k + i)) / i;
  }
  return Math.round(res);
}

function permutations(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) {
    throw new Error('nPr requires integers with 0 ≤ r ≤ n.');
  }
  let res = 1;
  for (let i = 0; i < r; i++) {
    res *= n - i;
  }
  return res;
}

function toRadians(val: number, mode: AngleMode): number {
  if (mode === 'DEG') return (val * Math.PI) / 180;
  if (mode === 'GRAD') return (val * Math.PI) / 200;
  return val;
}

function fromRadians(rad: number, mode: AngleMode): number {
  if (mode === 'DEG') return (rad * 180) / Math.PI;
  if (mode === 'GRAD') return (rad * 200) / Math.PI;
  return rad;
}

function snapTrigNearZero(val: number): number {
  return Math.abs(val) < 1e-12 ? 0 : val;
}

function evaluateFunction(name: string, arg: number, angleMode: AngleMode): number {
  switch (name) {
    case 'sin':
      return snapTrigNearZero(Math.sin(toRadians(arg, angleMode)));
    case 'cos':
      return snapTrigNearZero(Math.cos(toRadians(arg, angleMode)));
    case 'tan': {
      const rad = toRadians(arg, angleMode);
      if (Math.abs(Math.cos(rad)) < 1e-12) {
        throw new Error('tan(x) is undefined at this angle.');
      }
      return snapTrigNearZero(Math.tan(rad));
    }
    case 'asin':
      if (arg < -1 || arg > 1) throw new Error('sin⁻¹ domain is [-1, 1].');
      return fromRadians(Math.asin(arg), angleMode);
    case 'acos':
      if (arg < -1 || arg > 1) throw new Error('cos⁻¹ domain is [-1, 1].');
      return fromRadians(Math.acos(arg), angleMode);
    case 'atan':
      return fromRadians(Math.atan(arg), angleMode);
    case 'sinh':
      return Math.sinh(arg);
    case 'cosh':
      return Math.cosh(arg);
    case 'tanh':
      return Math.tanh(arg);
    case 'asinh':
      return Math.asinh(arg);
    case 'acosh':
      if (arg < 1) throw new Error('acosh(x) requires x ≥ 1.');
      return Math.acosh(arg);
    case 'atanh':
      if (arg <= -1 || arg >= 1) throw new Error('atanh(x) requires -1 < x < 1.');
      return Math.atanh(arg);
    case 'log':
    case 'log10':
      if (arg <= 0) throw new Error('log(x) requires x > 0.');
      return Math.log10(arg);
    case 'log2':
      if (arg <= 0) throw new Error('log₂(x) requires x > 0.');
      return Math.log2(arg);
    case 'ln':
      if (arg <= 0) throw new Error('ln(x) requires x > 0.');
      return Math.log(arg);
    case 'exp':
      return Math.exp(arg);
    case 'sqrt':
      if (arg < 0) throw new Error('√(x) requires x ≥ 0.');
      return Math.sqrt(arg);
    case 'cbrt':
      return Math.cbrt(arg);
    case 'abs':
      return Math.abs(arg);
    case 'floor':
      return Math.floor(arg);
    case 'ceil':
      return Math.ceil(arg);
    case 'round':
      return Math.round(arg);
    default:
      throw new Error(`Unsupported function "${name}".`);
  }
}

function parseTokens(tokens: Token[], options?: CalculatorEvalOptions): number {
  let pos = 0;
  const angleMode: AngleMode = options?.angleMode ?? 'DEG';
  const ansVal = typeof options?.ans === 'number' && Number.isFinite(options.ans) ? options.ans : 0;
  const memVal =
    typeof options?.memory === 'number' && Number.isFinite(options.memory) ? options.memory : 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (true) {
      const next = peek();
      if (next?.type === 'op' && (next.value === '+' || next.value === '-')) {
        consume();
        const right = parseTerm();
        left = next.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseCombinatoric();
    while (true) {
      const next = peek();
      if (
        next?.type === 'op' &&
        (next.value === '*' ||
          next.value === '/' ||
          next.value === '%' ||
          next.value === 'mod')
      ) {
        consume();
        const right = parseCombinatoric();
        if (next.value === '*') {
          left = left * right;
        } else if (next.value === '/') {
          if (right === 0) {
            throw new Error('Cannot divide by zero.');
          }
          left = left / right;
        } else {
          if (right === 0) {
            throw new Error('Cannot compute modulo by zero.');
          }
          left = left % right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseCombinatoric = (): number => {
    let left = parseUnary();
    while (true) {
      const next = peek();
      if (next?.type === 'op' && (next.value === 'ncr' || next.value === 'npr')) {
        consume();
        const right = parseUnary();
        left =
          next.value === 'ncr'
            ? combinations(left, right)
            : permutations(left, right);
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    const next = peek();
    if (next?.type === 'op' && (next.value === '+' || next.value === '-')) {
      consume();
      const val = parseUnary();
      return next.value === '-' ? -val : val;
    }
    return parsePower();
  };

  const parsePower = (): number => {
    const base = parsePostfix();
    const next = peek();
    if (next?.type === 'op' && next.value === '^') {
      consume();
      const exp = parseUnary();
      const res = Math.pow(base, exp);
      if (!Number.isFinite(res)) {
        throw new Error('Power result is out of range.');
      }
      return res;
    }
    return base;
  };

  const parsePostfix = (): number => {
    let val = parsePrimary();
    while (true) {
      const next = peek();
      if (next?.type === 'postfix') {
        consume();
        if (next.value === '!') {
          val = factorial(val);
        } else if (next.value === 'sq') {
          val = val * val;
        } else if (next.value === 'cb') {
          val = val * val * val;
        } else if (next.value === 'inv') {
          if (val === 0) throw new Error('Cannot invert zero.');
          val = 1 / val;
        } else if (next.value === 'pct') {
          val = val / 100;
        }
      } else {
        break;
      }
    }
    return val;
  };

  const parsePrimary = (): number => {
    const next = peek();
    if (!next) {
      throw new Error('Unexpected end of expression.');
    }
    if (next.type === 'number') {
      consume();
      return next.value;
    }
    if (next.type === 'ident') {
      consume();
      if (next.value === 'pi') return Math.PI;
      if (next.value === 'e') return Math.E;
      if (next.value === 'ans') return ansVal;
      if (next.value === 'm') return memVal;

      if (FUNCTION_NAMES.has(next.value)) {
        const after = peek();
        let argVal: number;
        if (after?.type === 'paren' && after.value === '(') {
          consume();
          argVal = parseExpression();
          const closing = peek();
          if (!closing || closing.type !== 'paren' || closing.value !== ')') {
            throw new Error(`Missing closing parenthesis after ${next.value}(.`);
          }
          consume();
        } else {
          // Support Casio-style shorthand like `sin 30`
          argVal = parsePower();
        }
        return evaluateFunction(next.value, argVal, angleMode);
      }
    }
    if (next.type === 'paren' && next.value === '(') {
      consume();
      const inside = parseExpression();
      const closing = peek();
      if (!closing || closing.type !== 'paren' || closing.value !== ')') {
        throw new Error('Missing closing parenthesis.');
      }
      consume();
      return inside;
    }
    throw new Error('Unexpected token in expression.');
  };

  const value = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected extra input in expression.');
  }
  return value;
}

export function formatArithmeticResult(value: number): string {
  if (!Number.isFinite(value)) return 'Error';
  const normalized = Object.is(value, -0) ? 0 : Number(value.toPrecision(12));
  if (
    Math.abs(normalized) >= 1e12 ||
    (Math.abs(normalized) > 0 && Math.abs(normalized) < 1e-8)
  ) {
    return normalized.toExponential(6).replace(/\.?0+e/, 'e');
  }
  const str = String(normalized);
  if (!str.includes('.')) {
    return normalized.toLocaleString('en-US');
  }
  const [intPart, decPart] = str.split('.');
  const formattedInt = Number(intPart).toLocaleString('en-US');
  return `${formattedInt}.${decPart}`;
}

export function toFractionString(value: number): string | null {
  if (!Number.isFinite(value)) return null;
  if (Number.isInteger(value)) return null;
  if (Math.abs(value) > 1e6) return null;

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const tolerance = 1e-9;
  const maxDenominator = 10000;

  let h1 = 1;
  let h2 = 0;
  let k1 = 0;
  let k2 = 1;
  let b = abs;

  for (let i = 0; i < 32; i++) {
    const a = Math.floor(b);
    const auxH = a * h1 + h2;
    const auxK = a * k1 + k2;
    if (auxK > maxDenominator) break;
    h2 = h1;
    h1 = auxH;
    k2 = k1;
    k1 = auxK;
    if (Math.abs(abs - h1 / k1) <= abs * tolerance + 1e-12) {
      break;
    }
    const frac = b - a;
    if (frac < 1e-12) break;
    b = 1 / frac;
  }

  if (k1 <= 1) return null;
  if (Math.abs(abs - h1 / k1) > 1e-7) return null;
  return `${sign}${h1}/${k1}`;
}

export function formatDisplayExpression(raw: string): string {
  return sanitizeMathSymbols(raw)
    .replace(/\s*\*\s*/g, ' × ')
    .replace(/\s*\/\s*/g, ' ÷ ')
    .replace(/(?<![eE])\s*\+\s*/g, ' + ')
    .replace(/(?<![eE])\s*-\s*/g, ' - ')
    .replace(/\bsqrt(?=\(|[a-zA-Z0-9])/gi, '√')
    .replace(/\bcbrt(?=\(|[a-zA-Z0-9])/gi, '∛')
    .replace(/\bpi\b/gi, 'π')
    .replace(/\s+/g, ' ')
    .trim();
}

export function evaluateArithmeticExpression(
  raw: string,
  options?: CalculatorEvalOptions
): ArithmeticEvaluation {
  const cleaned = sanitizeMathSymbols(raw.replace(/=\s*$/, '').replace(/\?+$/, ''));
  if (!cleaned) {
    return {
      ok: false,
      expression: raw,
      normalizedExpression: '',
      error: 'Enter a calculation such as sin(30), √(144), or 24 × 15.',
    };
  }

  try {
    const tokens = insertImplicitMultiplication(tokenize(cleaned));
    if (tokens.length === 0) {
      return {
        ok: false,
        expression: raw,
        normalizedExpression: cleaned,
        error: 'Enter a valid math expression.',
      };
    }
    const rawValue = parseTokens(tokens, options);
    if (!Number.isFinite(rawValue)) {
      return {
        ok: false,
        expression: raw,
        normalizedExpression: cleaned,
        error: 'Result is undefined or out of range.',
      };
    }
    const cleanNumber = Object.is(rawValue, -0) ? 0 : Number(rawValue.toPrecision(12));
    return {
      ok: true,
      expression: raw,
      normalizedExpression: cleaned,
      value: cleanNumber,
      formattedResult: formatArithmeticResult(cleanNumber),
      fractionResult: toFractionString(cleanNumber),
    };
  } catch (err) {
    return {
      ok: false,
      expression: raw,
      normalizedExpression: cleaned,
      error: err instanceof Error ? err.message : 'Invalid math expression.',
    };
  }
}

export function tryExtractDirectMathQuery(
  rawText: string
): { kind: 'open_box' } | { kind: 'evaluate'; evaluation: ArithmeticEvaluation } | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  if (
    /^(?:open\s+)?(?:a\s+|the\s+)?(?:casio\s+|scientific\s+)?calculator(?:\s+box)?$/i.test(
      trimmed
    ) ||
    /^(?:show|give|launch)\s+(?:me\s+)?(?:a\s+)?(?:casio\s+|scientific\s+)?calculator(?:\s+box)?$/i.test(
      trimmed
    )
  ) {
    return { kind: 'open_box' };
  }

  // Strip common conversational prefixes like "what is", "calculate", "solve", "compute"
  let candidate = trimmed
    .replace(
      /^(?:please\s+)?(?:what(?:'s|\s+is)|calculate|compute|evaluate|find|solve|how\s+much\s+is)\s+/i,
      ''
    )
    .replace(/\?+$/g, '')
    .replace(/=\s*$/g, '')
    .trim();

  // Convert simple spoken arithmetic connectors only when digits surround them
  candidate = candidate
    .replace(/(\d)\s+(?:plus|added\s+to)\s+(\d)/gi, '$1 + $2')
    .replace(/(\d)\s+(?:minus|take\s+away)\s+(\d)/gi, '$1 - $2')
    .replace(/(\d)\s+(?:times|multiplied\s+by)\s+(\d)/gi, '$1 * $2')
    .replace(/(\d)\s+(?:divided\s+by|over)\s+(\d)/gi, '$1 / $2');

  // Arithmetic or scientific math expressions
  if (
    /^[a-zA-Z0-9\s+\-*/×÷().%,^!√∛π²³⁻¹]+$/.test(candidate) &&
    (/[+\-*/×÷%^!²³]/.test(candidate) ||
      /(?:sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|log|ln|sqrt|cbrt|abs|exp|npr|ncr|mod)\b/i.test(
        candidate
      )) &&
    /[0-9π]|\be\b/i.test(candidate)
  ) {
    const evalResult = evaluateArithmeticExpression(candidate, { angleMode: 'DEG' });
    if (evalResult.ok) {
      return { kind: 'evaluate', evaluation: evalResult };
    }
  }

  // Natural phrasing like "multiply 24 by 18" / "divide 144 by 12" / "add 45 and 55" / "subtract 15 from 90"
  const numPattern = '(-?\\d+(?:[.,]\\d+)?)';
  const mulMatch = new RegExp(
    `^multiply\\s+${numPattern}\\s+(?:by|and|with)\\s+${numPattern}$`,
    'i'
  ).exec(candidate);
  if (mulMatch) {
    const evalResult = evaluateArithmeticExpression(`${mulMatch[1]} * ${mulMatch[2]}`);
    if (evalResult.ok) return { kind: 'evaluate', evaluation: evalResult };
  }

  const divMatch = new RegExp(`^divide\\s+${numPattern}\\s+by\\s+${numPattern}$`, 'i').exec(
    candidate
  );
  if (divMatch) {
    const evalResult = evaluateArithmeticExpression(`${divMatch[1]} / ${divMatch[2]}`);
    if (evalResult.ok) return { kind: 'evaluate', evaluation: evalResult };
  }

  const addMatch = new RegExp(
    `^add\\s+${numPattern}\\s+(?:and|to|with|\\+)\\s+${numPattern}$`,
    'i'
  ).exec(candidate);
  if (addMatch) {
    const evalResult = evaluateArithmeticExpression(`${addMatch[1]} + ${addMatch[2]}`);
    if (evalResult.ok) return { kind: 'evaluate', evaluation: evalResult };
  }

  const subMatch = new RegExp(
    `^subtract\\s+${numPattern}\\s+from\\s+${numPattern}$`,
    'i'
  ).exec(candidate);
  if (subMatch) {
    const evalResult = evaluateArithmeticExpression(`${subMatch[2]} - ${subMatch[1]}`);
    if (evalResult.ok) return { kind: 'evaluate', evaluation: evalResult };
  }

  return null;
}
