import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Calculator, Check, Copy, Delete } from 'lucide-react';
import type { ChatCalculatorArtifact } from '../types';
import { ThinkingAnimation } from './ThinkingAnimation';
import {
  evaluateArithmeticExpression,
  formatArithmeticResult,
  formatDisplayExpression,
  type AngleMode,
} from '../utils/calculator';

interface ChatCalculatorBoxProps {
  artifact: ChatCalculatorArtifact;
  onUpdateArtifact?: (next: ChatCalculatorArtifact) => void;
}

interface CalcHistoryEntry {
  expression: string;
  result: string;
}

type CasioMode = 'comp' | 'eqn' | 'base' | 'conv';
type BaseKind = 'DEC' | 'HEX' | 'OCT' | 'BIN';
type UnitCategory = 'length' | 'mass' | 'temp' | 'angle' | 'data';

interface SciKeyDef {
  id: string;
  label: string;
  insert: string;
  shiftLabel?: string;
  shiftInsert?: string;
  ariaLabel: string;
  action?: 'mc' | 'mr' | 'mplus' | 'mminus';
}

const SCI_KEYS: SciKeyDef[] = [
  {
    id: 'sqrt',
    label: '√(',
    insert: '√(',
    shiftLabel: '∛(',
    shiftInsert: '∛(',
    ariaLabel: 'Square root or cube root',
  },
  {
    id: 'sq',
    label: 'x²',
    insert: '²',
    shiftLabel: 'x³',
    shiftInsert: '³',
    ariaLabel: 'Square or cube',
  },
  {
    id: 'pow',
    label: 'xⁿ',
    insert: '^',
    shiftLabel: 'x⁻¹',
    shiftInsert: '⁻¹',
    ariaLabel: 'Power or reciprocal',
  },
  {
    id: 'log',
    label: 'log',
    insert: 'log(',
    shiftLabel: '10ˣ',
    shiftInsert: '10^',
    ariaLabel: 'Base 10 logarithm or power of 10',
  },
  {
    id: 'ln',
    label: 'ln',
    insert: 'ln(',
    shiftLabel: 'eˣ',
    shiftInsert: 'exp(',
    ariaLabel: 'Natural logarithm or exponential',
  },
  {
    id: 'fact',
    label: 'x!',
    insert: '!',
    shiftLabel: 'abs',
    shiftInsert: 'abs(',
    ariaLabel: 'Factorial or absolute value',
  },
  {
    id: 'sin',
    label: 'sin',
    insert: 'sin(',
    shiftLabel: 'sin⁻¹',
    shiftInsert: 'asin(',
    ariaLabel: 'Sine or inverse sine',
  },
  {
    id: 'cos',
    label: 'cos',
    insert: 'cos(',
    shiftLabel: 'cos⁻¹',
    shiftInsert: 'acos(',
    ariaLabel: 'Cosine or inverse cosine',
  },
  {
    id: 'tan',
    label: 'tan',
    insert: 'tan(',
    shiftLabel: 'tan⁻¹',
    shiftInsert: 'atan(',
    ariaLabel: 'Tangent or inverse tangent',
  },
  {
    id: 'hyp',
    label: 'sinh',
    insert: 'sinh(',
    shiftLabel: 'cosh',
    shiftInsert: 'cosh(',
    ariaLabel: 'Hyperbolic sine or cosine',
  },
  {
    id: 'lparen',
    label: '(',
    insert: '(',
    shiftLabel: 'tanh',
    shiftInsert: 'tanh(',
    ariaLabel: 'Open parenthesis or hyperbolic tangent',
  },
  {
    id: 'rparen',
    label: ')',
    insert: ')',
    shiftLabel: 'mod',
    shiftInsert: ' mod ',
    ariaLabel: 'Close parenthesis or modulo',
  },
  {
    id: 'comb',
    label: 'nCr',
    insert: ' C ',
    shiftLabel: 'nPr',
    shiftInsert: ' P ',
    ariaLabel: 'Combinations nCr or Permutations nPr',
  },
  {
    id: 'pct',
    label: '%',
    insert: '%',
    shiftLabel: 'log₂',
    shiftInsert: 'log2(',
    ariaLabel: 'Percent or base 2 logarithm',
  },
  {
    id: 'const',
    label: 'π',
    insert: 'π',
    shiftLabel: 'e',
    shiftInsert: 'e',
    ariaLabel: 'Pi or Euler constant e',
  },
  {
    id: 'mem_r',
    label: 'MR',
    insert: '',
    shiftLabel: 'MC',
    action: 'mr',
    ariaLabel: 'Memory recall or memory clear on shift',
  },
  {
    id: 'mem_plus',
    label: 'M+',
    insert: '',
    shiftLabel: 'M−',
    action: 'mplus',
    ariaLabel: 'Memory add or memory subtract on shift',
  },
  {
    id: 'mem_var',
    label: 'M',
    insert: 'M',
    shiftLabel: 'round',
    shiftInsert: 'round(',
    ariaLabel: 'Insert stored memory value or round',
  },
];

const NUM_PAD_BUTTONS: Array<{
  label: string;
  value: string;
  variant: 'digit' | 'op' | 'del' | 'ac' | 'util' | 'equals';
  ariaLabel?: string;
}> = [
  { label: '7', value: '7', variant: 'digit' },
  { label: '8', value: '8', variant: 'digit' },
  { label: '9', value: '9', variant: 'digit' },
  { label: 'DEL', value: 'BACKSPACE', variant: 'del', ariaLabel: 'Delete last character' },
  { label: 'AC', value: 'CLEAR', variant: 'ac', ariaLabel: 'All clear' },
  { label: '4', value: '4', variant: 'digit' },
  { label: '5', value: '5', variant: 'digit' },
  { label: '6', value: '6', variant: 'digit' },
  { label: '×', value: ' × ', variant: 'op', ariaLabel: 'Multiply' },
  { label: '÷', value: ' ÷ ', variant: 'op', ariaLabel: 'Divide' },
  { label: '1', value: '1', variant: 'digit' },
  { label: '2', value: '2', variant: 'digit' },
  { label: '3', value: '3', variant: 'digit' },
  { label: '+', value: ' + ', variant: 'op', ariaLabel: 'Add' },
  { label: '−', value: ' - ', variant: 'op', ariaLabel: 'Subtract' },
  { label: '0', value: '0', variant: 'digit' },
  { label: '.', value: '.', variant: 'digit', ariaLabel: 'Decimal point' },
  { label: '×10ˣ', value: 'e', variant: 'util', ariaLabel: 'Scientific exponent e' },
  { label: 'Ans', value: 'Ans', variant: 'util', ariaLabel: 'Previous answer' },
  { label: '=', value: 'EQUALS', variant: 'equals', ariaLabel: 'Evaluate' },
];

const CASIO_UNIT_PRESETS: Record<
  UnitCategory,
  Array<{ label: string; factorLabel: string; convert: (v: number) => number }>
> = {
  length: [
    { label: 'in → cm', factorLabel: '× 2.54', convert: (v) => v * 2.54 },
    { label: 'cm → in', factorLabel: '÷ 2.54', convert: (v) => v / 2.54 },
    { label: 'mi → km', factorLabel: '× 1.60934', convert: (v) => v * 1.609344 },
    { label: 'km → mi', factorLabel: '÷ 1.60934', convert: (v) => v / 1.609344 },
    { label: 'ft → m', factorLabel: '× 0.3048', convert: (v) => v * 0.3048 },
    { label: 'm → ft', factorLabel: '÷ 0.3048', convert: (v) => v / 0.3048 },
  ],
  mass: [
    { label: 'lb → kg', factorLabel: '× 0.45359', convert: (v) => v * 0.45359237 },
    { label: 'kg → lb', factorLabel: '÷ 0.45359', convert: (v) => v / 0.45359237 },
    { label: 'oz → g', factorLabel: '× 28.3495', convert: (v) => v * 28.349523125 },
    { label: 'g → oz', factorLabel: '÷ 28.3495', convert: (v) => v / 28.349523125 },
  ],
  temp: [
    { label: '°C → °F', factorLabel: '9/5 + 32', convert: (v) => (v * 9) / 5 + 32 },
    { label: '°F → °C', factorLabel: '5/9 − 32', convert: (v) => ((v - 32) * 5) / 9 },
    { label: '°C → K', factorLabel: '+ 273.15', convert: (v) => v + 273.15 },
    { label: 'K → °C', factorLabel: '− 273.15', convert: (v) => v - 273.15 },
  ],
  angle: [
    { label: 'deg → rad', factorLabel: '× π/180', convert: (v) => (v * Math.PI) / 180 },
    { label: 'rad → deg', factorLabel: '× 180/π', convert: (v) => (v * 180) / Math.PI },
    { label: 'deg → grad', factorLabel: '× 10/9', convert: (v) => (v * 10) / 9 },
    { label: 'grad → deg', factorLabel: '× 9/10', convert: (v) => (v * 9) / 10 },
  ],
  data: [
    { label: 'GB → MB', factorLabel: '× 1024', convert: (v) => v * 1024 },
    { label: 'MB → GB', factorLabel: '÷ 1024', convert: (v) => v / 1024 },
    { label: 'MB → KB', factorLabel: '× 1024', convert: (v) => v * 1024 },
    { label: 'kcal → kJ', factorLabel: '× 4.184', convert: (v) => v * 4.184 },
  ],
};

const CASIO_CONSTANTS: Array<{ symbol: string; name: string; value: string }> = [
  { symbol: 'g', name: 'Gravity', value: '9.80665' },
  { symbol: 'c', name: 'Light speed', value: '299792458' },
  { symbol: 'φ', name: 'Golden ratio', value: '1.6180339887' },
  { symbol: 'R', name: 'Gas const', value: '8.314462618' },
];

export function ChatCalculatorBox({
  artifact,
  onUpdateArtifact,
}: ChatCalculatorBoxProps) {
  const [casioMode, setCasioMode] = useState<CasioMode>('comp');
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [shiftActive, setShiftActive] = useState(false);
  const [fractionView, setFractionView] = useState(false);
  const [memoryValue, setMemoryValue] = useState<number>(0);
  const [ansValue, setAnsValue] = useState<number>(() => {
    const raw = Number((artifact.result ?? '').replace(/,/g, ''));
    return Number.isFinite(raw) ? raw : 0;
  });

  const [expression, setExpression] = useState(() =>
    artifact.expression ? formatDisplayExpression(artifact.expression) : ''
  );
  const [history, setHistory] = useState<CalcHistoryEntry[]>(() =>
    artifact.expression && artifact.result
      ? [
          {
            expression: formatDisplayExpression(artifact.expression),
            result: artifact.result,
          },
        ]
      : []
  );
  const [copiedResult, setCopiedResult] = useState(false);
  const [committedError, setCommittedError] = useState<string | null>(null);
  const [calcGeneratingAnim, setCalcGeneratingAnim] = useState(false);
  const [resultPopKey, setResultPopKey] = useState(0);
  const calcAnimTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (calcAnimTimerRef.current !== null) {
        window.clearTimeout(calcAnimTimerRef.current);
      }
    };
  }, []);

  const triggerCalcGeneratingAnim = () => {
    if (calcAnimTimerRef.current !== null) {
      window.clearTimeout(calcAnimTimerRef.current);
    }
    setCalcGeneratingAnim(true);
    setResultPopKey((k) => k + 1);
    calcAnimTimerRef.current = window.setTimeout(() => {
      setCalcGeneratingAnim(false);
      calcAnimTimerRef.current = null;
    }, 550);
  };

  // EQN mode (Quadratic ax^2 + bx + c = 0)
  const [coeffA, setCoeffA] = useState('1');
  const [coeffB, setCoeffB] = useState('-5');
  const [coeffC, setCoeffC] = useState('6');

  // BASE-N mode
  const [baseKind, setBaseKind] = useState<BaseKind>('DEC');
  const [baseInput, setBaseInput] = useState('255');

  // CONV mode
  const [unitCategory, setUnitCategory] = useState<UnitCategory>('length');
  const [unitIndex, setUnitIndex] = useState(0);
  const [convInput, setConvInput] = useState('10');

  useEffect(() => {
    const nextExpr = artifact.expression
      ? formatDisplayExpression(artifact.expression)
      : '';
    setExpression(nextExpr);
  }, [artifact.expression]);

  const liveEval = useMemo(() => {
    if (!expression.trim()) return null;
    return evaluateArithmeticExpression(expression, {
      angleMode,
      ans: ansValue,
      memory: memoryValue,
    });
  }, [expression, angleMode, ansValue, memoryValue]);

  const displayedResult = useMemo(() => {
    if (!expression.trim()) return '0';
    if (!liveEval?.ok) return '...';
    if (fractionView && liveEval.fractionResult) {
      return liveEval.fractionResult;
    }
    return liveEval.formattedResult ?? '0';
  }, [expression, liveEval, fractionView]);

  const cycleAngleMode = () => {
    setAngleMode((prev) => (prev === 'DEG' ? 'RAD' : prev === 'RAD' ? 'GRAD' : 'DEG'));
  };

  const commitEvaluation = () => {
    if (!expression.trim()) return;
    const evaluation = evaluateArithmeticExpression(expression, {
      angleMode,
      ans: ansValue,
      memory: memoryValue,
    });
    if (!evaluation.ok || !evaluation.formattedResult) {
      setCommittedError(evaluation.error || 'Math ERROR');
      return;
    }

    setCommittedError(null);
    triggerCalcGeneratingAnim();
    if (typeof evaluation.value === 'number' && Number.isFinite(evaluation.value)) {
      setAnsValue(evaluation.value);
    }
    const formattedExpr = formatDisplayExpression(expression);
    const resultStr =
      fractionView && evaluation.fractionResult
        ? evaluation.fractionResult
        : evaluation.formattedResult;

    setHistory((prev) => {
      const top = prev[0];
      if (top && top.expression === formattedExpr && top.result === resultStr) {
        return prev;
      }
      return [{ expression: formattedExpr, result: resultStr }, ...prev].slice(0, 8);
    });

    onUpdateArtifact?.({
      expression: formattedExpr,
      normalizedExpression: evaluation.normalizedExpression,
      result: resultStr,
      openedBoxOnly: false,
    });
  };

  const insertToken = (val: string) => {
    setCommittedError(null);
    setExpression((prev) => {
      const isOperator = /^\s[+\-×÷]\s$/.test(val);
      if (!prev && isOperator && val.trim() !== '-') {
        const seed = Number.isFinite(ansValue) ? String(ansValue) : '0';
        return `${seed}${val}`;
      }
      if (isOperator && /[+\-×÷]\s*$/.test(prev)) {
        return `${prev.replace(/[+\-×÷]\s*$/, '').trimEnd()}${val}`;
      }
      return `${prev}${val}`.replace(/\s{2,}/g, ' ');
    });
  };

  const handleSciPress = (key: SciKeyDef) => {
    setCommittedError(null);
    const useShift = shiftActive;

    if (key.id === 'mem_r') {
      if (useShift) {
        setMemoryValue(0);
      } else {
        setExpression((prev) => `${prev}${formatArithmeticResult(memoryValue).replace(/,/g, '')}`);
      }
      setShiftActive(false);
      return;
    }

    if (key.id === 'mem_plus') {
      const currentVal =
        liveEval?.ok && typeof liveEval.value === 'number' ? liveEval.value : ansValue;
      if (Number.isFinite(currentVal)) {
        setMemoryValue((prev) => (useShift ? prev - currentVal : prev + currentVal));
      }
      setShiftActive(false);
      return;
    }

    const tokenToInsert =
      useShift && key.shiftInsert !== undefined ? key.shiftInsert : key.insert;
    if (tokenToInsert) {
      insertToken(tokenToInsert);
    }
    if (useShift) setShiftActive(false);
  };

  const handleButtonPress = (value: string) => {
    setCommittedError(null);
    if (value === 'CLEAR') {
      setExpression('');
      setShiftActive(false);
      return;
    }
    if (value === 'BACKSPACE') {
      setExpression((prev) => {
        const trimmed = prev.replace(/\s+$/, '');
        const multiToken = trimmed.match(/(asin\(|acos\(|atan\(|sinh\(|cosh\(|tanh\(|log2\(|cbrt\(|log\(|sin\(|cos\(|tan\(|exp\(|abs\(|ln\(|Ans|mod|⁻¹)$/);
        if (multiToken) {
          return trimmed.slice(0, -multiToken[0].length).trimEnd();
        }
        return trimmed.slice(0, -1).trimEnd();
      });
      return;
    }
    if (value === 'EQUALS') {
      commitEvaluation();
      return;
    }
    insertToken(value);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEvaluation();
    }
  };

  const handleCopyResult = async () => {
    const valToCopy =
      casioMode === 'comp'
        ? displayedResult
        : casioMode === 'conv'
          ? convResultLabel
          : baseValues.dec;
    try {
      await navigator.clipboard.writeText(valToCopy);
      setCopiedResult(true);
      setTimeout(() => setCopiedResult(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  // Quadratic solver computation
  const eqnSolution = useMemo(() => {
    const a = Number(coeffA);
    const b = Number(coeffB);
    const c = Number(coeffC);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
      return { valid: false, message: 'Enter valid numeric coefficients.' };
    }
    if (a === 0) {
      if (b === 0) {
        return { valid: false, message: 'a and b cannot both be zero.' };
      }
      const x = -c / b;
      return {
        valid: true,
        linear: true,
        x1: formatArithmeticResult(x),
        x2: null,
        disc: null,
        vertex: null,
      };
    }
    const disc = b * b - 4 * a * c;
    const h = -b / (2 * a);
    const k = a * h * h + b * h + c;
    const vertex = `(${formatArithmeticResult(h)}, ${formatArithmeticResult(k)})`;
    if (disc > 0) {
      const sq = Math.sqrt(disc);
      return {
        valid: true,
        linear: false,
        disc: formatArithmeticResult(disc),
        x1: formatArithmeticResult((-b + sq) / (2 * a)),
        x2: formatArithmeticResult((-b - sq) / (2 * a)),
        vertex,
      };
    }
    if (disc === 0) {
      return {
        valid: true,
        linear: false,
        disc: '0',
        x1: formatArithmeticResult(-b / (2 * a)),
        x2: `${formatArithmeticResult(-b / (2 * a))} (double)`,
        vertex,
      };
    }
    const imag = Math.sqrt(-disc) / (2 * Math.abs(a));
    const realStr = formatArithmeticResult(h);
    const imagStr = formatArithmeticResult(imag);
    return {
      valid: true,
      linear: false,
      disc: formatArithmeticResult(disc),
      x1: `${realStr} + ${imagStr}i`,
      x2: `${realStr} − ${imagStr}i`,
      vertex,
    };
  }, [coeffA, coeffB, coeffC]);

  // BASE-N integer conversions
  const baseValues = useMemo(() => {
    const cleaned = baseInput.trim().toUpperCase();
    if (!cleaned) {
      return { valid: false, dec: '0', hex: '0', oct: '0', bin: '0' };
    }
    const radix =
      baseKind === 'HEX' ? 16 : baseKind === 'OCT' ? 8 : baseKind === 'BIN' ? 2 : 10;
    const validators: Record<BaseKind, RegExp> = {
      DEC: /^-?[0-9]+$/,
      HEX: /^-?[0-9A-F]+$/,
      OCT: /^-?[0-7]+$/,
      BIN: /^-?[01]+$/,
    };
    if (!validators[baseKind].test(cleaned)) {
      return { valid: false, dec: 'Error', hex: 'Error', oct: 'Error', bin: 'Error' };
    }
    const parsed = parseInt(cleaned, radix);
    if (!Number.isSafeInteger(parsed)) {
      return { valid: false, dec: 'Range', hex: 'Range', oct: 'Range', bin: 'Range' };
    }
    const sign = parsed < 0 ? '-' : '';
    const abs = Math.abs(parsed);
    return {
      valid: true,
      dec: parsed.toString(10),
      hex: `${sign}${abs.toString(16).toUpperCase()}`,
      oct: `${sign}${abs.toString(8)}`,
      bin: `${sign}${abs.toString(2)}`,
    };
  }, [baseInput, baseKind]);

  // Unit conversion
  const activePresets = CASIO_UNIT_PRESETS[unitCategory];
  const safePreset = activePresets[unitIndex] ?? activePresets[0];
  const convResultLabel = useMemo(() => {
    const n = Number(convInput);
    if (!convInput.trim() || !Number.isFinite(n)) return '0';
    return formatArithmeticResult(safePreset.convert(n));
  }, [convInput, safePreset]);

  return (
    <div className="max-w-md overflow-hidden rounded-xl border border-slate-300 bg-slate-100 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      {/* Casio Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-900 px-3.5 py-2 text-slate-100 dark:border-slate-700 dark:bg-slate-950">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-tight">
          <Calculator className="h-3.5 w-3.5 text-amber-400" />
          <span>Casio Scientific</span>
        </div>

        <div
          role="tablist"
          aria-label="Calculator modes"
          className="flex items-center gap-1 rounded bg-slate-800 p-0.5"
        >
          {(
            [
              { id: 'comp', label: 'COMP' },
              { id: 'eqn', label: 'EQN' },
              { id: 'base', label: 'BASE' },
              { id: 'conv', label: 'CONV' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={casioMode === m.id}
              onClick={() => {
                setCasioMode(m.id);
                triggerCalcGeneratingAnim();
              }}
              className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                casioMode === m.id
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {casioMode === 'comp' ? (
        <>
          {/* Natural V.P.A.M. LCD Display */}
          <div className="border-b border-slate-300 bg-slate-200/80 p-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="rounded-lg border border-[#b7c5a5] bg-[#e8efde] px-3 py-2.5 text-slate-900 shadow-inner dark:border-[#2e4032] dark:bg-[#19231b] dark:text-[#e6f3db]">
              {/* LCD Status Indicators */}
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-semibold">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={cycleAngleMode}
                    title="Click to cycle DEG / RAD / GRAD"
                    className="rounded border border-slate-700/30 bg-slate-900/10 px-1.5 py-0.5 dark:border-emerald-300/25 dark:bg-emerald-300/10"
                  >
                    {angleMode}
                  </button>
                  {shiftActive && (
                    <span className="rounded bg-amber-500 px-1.5 py-0.5 text-slate-950">
                      S
                    </span>
                  )}
                  {memoryValue !== 0 && (
                    <span
                      title={`Memory M = ${formatArithmeticResult(memoryValue)}`}
                      className="rounded bg-slate-900/15 px-1.5 py-0.5 dark:bg-white/15"
                    >
                      M:{formatArithmeticResult(memoryValue)}
                    </span>
                  )}
                  {fractionView && (
                    <span className="rounded bg-slate-900/15 px-1.5 py-0.5 dark:bg-white/15">
                      a b/c
                    </span>
                  )}
                  {calcGeneratingAnim && (
                    <span className="rounded bg-slate-900/10 px-1.5 py-0.5 dark:bg-white/10">
                      <ThinkingAnimation compact stage="generating" />
                    </span>
                  )}
                </div>
                <span className="opacity-70 tabular-nums">
                  Ans={formatArithmeticResult(ansValue)}
                </span>
              </div>

              <label className="sr-only" htmlFor="spark-calc-input">
                Casio scientific math expression
              </label>
              <input
                id="spark-calc-input"
                type="text"
                value={expression}
                onChange={(e) => {
                  setCommittedError(null);
                  setExpression(e.target.value);
                }}
                onKeyDown={handleKeyDown}
                placeholder="e.g. sin(30) + √(144) or 5C2"
                className="w-full bg-transparent text-right font-mono text-sm font-medium text-slate-900 placeholder:text-slate-600/60 focus:outline-none dark:text-[#e6f3db] dark:placeholder:text-[#a8be9b]/60"
              />

              <div className="mt-1.5 flex items-end justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyResult()}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold opacity-75 transition-opacity hover:opacity-100 whitespace-nowrap shrink-0"
                >
                  {copiedResult ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>

                <div
                  key={resultPopKey}
                  className="animate-calc-pop min-w-0 flex-1 truncate text-right font-mono text-2xl font-bold tracking-tight tabular-nums"
                >
                  {displayedResult}
                </div>
              </div>

              {committedError && (
                <p className="mt-1 text-right font-mono text-[11px] font-semibold text-red-700 dark:text-red-400">
                  {committedError}
                </p>
              )}
            </div>
          </div>

          {/* Casio Modifier Strip: SHIFT · MODE DRG · S⇔D · Ans · = */}
          <div className="grid grid-cols-5 gap-1.5 px-3 pt-2.5">
            <button
              type="button"
              onClick={() => setShiftActive((s) => !s)}
              aria-pressed={shiftActive}
              className={`h-8 rounded-md border font-mono text-[11px] font-bold transition-colors ${
                shiftActive
                  ? 'border-amber-600 bg-amber-400 text-slate-950'
                  : 'border-slate-300 bg-amber-100 text-amber-900 hover:bg-amber-200 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60'
              }`}
            >
              SHIFT
            </button>
            <button
              type="button"
              onClick={cycleAngleMode}
              title="Switch angle unit (DEG / RAD / GRAD)"
              className="h-8 rounded-md border border-slate-300 bg-slate-200 font-mono text-[11px] font-semibold text-slate-800 hover:bg-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              DRG:{angleMode}
            </button>
            <button
              type="button"
              onClick={() => setFractionView((f) => !f)}
              aria-pressed={fractionView}
              title="Convert between Standard fraction and Decimal (S⇔D)"
              className={`h-8 rounded-md border font-mono text-[11px] font-semibold transition-colors ${
                fractionView
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 bg-slate-200 text-slate-800 hover:bg-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              S⇔D
            </button>
            <button
              type="button"
              onClick={() => insertToken(expression.trim() ? ' × 10^' : '10^')}
              className="h-8 rounded-md border border-slate-300 bg-slate-200 font-mono text-[11px] font-semibold text-slate-800 hover:bg-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              10^
            </button>
            <button
              type="button"
              onClick={() => insertToken(' ÷ ')}
              className="h-8 rounded-md border border-slate-300 bg-slate-200 font-mono text-[11px] font-semibold text-slate-800 hover:bg-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              a/b
            </button>
          </div>

          {/* Scientific Functions Matrix (6 columns) */}
          <div className="grid grid-cols-6 gap-1 px-3 pt-2">
            {SCI_KEYS.map((key) => (
              <button
                key={key.id}
                type="button"
                onClick={() => handleSciPress(key)}
                aria-label={key.ariaLabel}
                className="flex h-9 flex-col items-center justify-center rounded-md border border-slate-300 bg-slate-800 px-1 text-white transition-colors hover:bg-slate-700 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800"
              >
                {key.shiftLabel && (
                  <span className="font-mono text-[8px] leading-none text-amber-300">
                    {key.shiftLabel}
                  </span>
                )}
                <span className="font-mono text-[11px] leading-tight font-semibold">
                  {shiftActive && key.shiftLabel ? key.shiftLabel : key.label}
                </span>
              </button>
            ))}
          </div>

          {/* Standard Lower Casio Keypad (5 columns) */}
          <div className="grid grid-cols-5 gap-1.5 p-3">
            {NUM_PAD_BUTTONS.map((btn) => {
              let cls =
                'border-slate-300 bg-white text-slate-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700';
              if (btn.variant === 'del' || btn.variant === 'ac') {
                cls =
                  'border-amber-600/80 bg-amber-500 text-slate-950 hover:bg-amber-400 dark:border-amber-500 dark:bg-amber-500 dark:text-slate-950';
              } else if (btn.variant === 'op') {
                cls =
                  'border-slate-300 bg-slate-200 text-slate-900 hover:bg-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800';
              } else if (btn.variant === 'util') {
                cls =
                  'border-slate-300 bg-slate-200 text-slate-800 hover:bg-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
              } else if (btn.variant === 'equals') {
                cls =
                  'border-blue-700 bg-blue-600 text-white hover:bg-blue-700 dark:border-blue-500 dark:bg-blue-600 dark:hover:bg-blue-500';
              }

              return (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => handleButtonPress(btn.value)}
                  aria-label={btn.ariaLabel || btn.label}
                  className={`inline-flex h-10 items-center justify-center rounded-md border font-mono text-sm font-bold transition-colors active:scale-[0.98] ${cls}`}
                >
                  {btn.value === 'BACKSPACE' ? (
                    <Delete className="h-4 w-4" />
                  ) : (
                    btn.label
                  )}
                </button>
              );
            })}
          </div>
        </>
      ) : casioMode === 'eqn' ? (
        /* Quadratic Solver: ax^2 + bx + c = 0 */
        <div className="space-y-3 p-3.5">
          <div className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Quadratic Solver: <span className="font-mono">ax² + bx + c = 0</span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'eqn-a', label: 'a', val: coeffA, set: setCoeffA },
                  { id: 'eqn-b', label: 'b', val: coeffB, set: setCoeffB },
                  { id: 'eqn-c', label: 'c', val: coeffC, set: setCoeffC },
                ] as const
              ).map((field) => (
                <div key={field.id}>
                  <label
                    htmlFor={field.id}
                    className="mb-1 block font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    {field.label} =
                  </label>
                  <input
                    id={field.id}
                    type="number"
                    step="any"
                    value={field.val}
                    onChange={(e) => field.set(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border border-[#b7c5a5] bg-[#e8efde] p-3 font-mono text-xs text-slate-900 dark:border-[#2e4032] dark:bg-[#19231b] dark:text-[#e6f3db]">
            {eqnSolution.valid ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="opacity-75">x₁ =</span>
                  <span className="font-bold tabular-nums">{eqnSolution.x1}</span>
                </div>
                {eqnSolution.x2 && (
                  <div className="flex items-center justify-between">
                    <span className="opacity-75">x₂ =</span>
                    <span className="font-bold tabular-nums">{eqnSolution.x2}</span>
                  </div>
                )}
                {eqnSolution.disc !== null && (
                  <div className="flex items-center justify-between border-t border-slate-700/15 pt-1.5 text-[11px] dark:border-white/10">
                    <span className="opacity-75">Discriminant Δ</span>
                    <span className="tabular-nums">{eqnSolution.disc}</span>
                  </div>
                )}
                {eqnSolution.vertex && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="opacity-75">Vertex (h, k)</span>
                    <span className="tabular-nums">{eqnSolution.vertex}</span>
                  </div>
                )}
              </>
            ) : (
              <div className="text-red-700 dark:text-red-400">{eqnSolution.message}</div>
            )}
          </div>
        </div>
      ) : casioMode === 'base' ? (
        /* BASE-N Mode: DEC / HEX / OCT / BIN */
        <div className="space-y-3 p-3.5">
          <div className="flex items-center gap-1.5">
            {(['DEC', 'HEX', 'OCT', 'BIN'] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => {
                  const nextVal =
                    b === 'DEC'
                      ? baseValues.dec
                      : b === 'HEX'
                        ? baseValues.hex
                        : b === 'OCT'
                          ? baseValues.oct
                          : baseValues.bin;
                  setBaseKind(b);
                  if (baseValues.valid) setBaseInput(nextVal);
                }}
                className={`flex-1 rounded border py-1.5 font-mono text-xs font-bold transition-colors ${
                  baseKind === b
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {b}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="casio-base-input"
              className="mb-1 block font-mono text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              Enter {baseKind} integer
            </label>
            <input
              id="casio-base-input"
              type="text"
              value={baseInput}
              onChange={(e) => setBaseInput(e.target.value)}
              placeholder={`Enter ${baseKind} value`}
              className="w-full rounded border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5 rounded-lg border border-[#b7c5a5] bg-[#e8efde] p-3 font-mono text-xs text-slate-900 dark:border-[#2e4032] dark:bg-[#19231b] dark:text-[#e6f3db]">
            {(
              [
                { label: 'DEC', val: baseValues.dec },
                { label: 'HEX', val: baseValues.hex },
                { label: 'OCT', val: baseValues.oct },
                { label: 'BIN', val: baseValues.bin },
              ] as const
            ).map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-2">
                <span className="font-semibold opacity-70">{row.label}</span>
                <span className="truncate font-bold tabular-nums">{row.val}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* CONV Mode: Unit Converter & Constants */
        <div className="space-y-3 p-3.5">
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'length', label: 'Length' },
                { id: 'mass', label: 'Mass' },
                { id: 'temp', label: 'Temp' },
                { id: 'angle', label: 'Angle' },
                { id: 'data', label: 'Data/Energy' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setUnitCategory(cat.id);
                  setUnitIndex(0);
                }}
                className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                  unitCategory === cat.id
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="casio-conv-val"
                className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Input Value
              </label>
              <input
                id="casio-conv-val"
                type="number"
                step="any"
                value={convInput}
                onChange={(e) => setConvInput(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="casio-conv-pair"
                className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Conversion
              </label>
              <select
                id="casio-conv-pair"
                value={unitIndex}
                onChange={(e) => setUnitIndex(Number(e.target.value))}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {activePresets.map((p, idx) => (
                  <option key={p.label} value={idx}>
                    {p.label} ({p.factorLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[#b7c5a5] bg-[#e8efde] px-3 py-2.5 text-slate-900 dark:border-[#2e4032] dark:bg-[#19231b] dark:text-[#e6f3db]">
            <span className="font-mono text-xs opacity-75">{safePreset.label}</span>
            <span className="font-mono text-lg font-bold tabular-nums">
              {convResultLabel}
            </span>
          </div>

          <div>
            <div className="mb-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              Scientific Constants (tap to use in COMP)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {CASIO_CONSTANTS.map((c) => (
                <button
                  key={c.symbol}
                  type="button"
                  onClick={() => {
                    insertToken(c.value);
                    setCasioMode('comp');
                  }}
                  className="flex items-center justify-between rounded border border-slate-300 bg-white px-2.5 py-1.5 text-left text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <span className="font-semibold">
                    {c.symbol} · {c.name}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                    {c.value}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Recent Calculations Tape inside Box */}
      {history.length > 0 && casioMode === 'comp' && (
        <div className="border-t border-slate-300 bg-slate-200/50 px-3.5 py-2 dark:border-slate-700 dark:bg-slate-950/60">
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            Calculation Tape
          </div>
          <ul className="space-y-1">
            {history.slice(0, 4).map((item, idx) => (
              <li key={`${item.expression}-${idx}`}>
                <button
                  type="button"
                  onClick={() => setExpression(item.expression)}
                  className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left font-mono text-xs text-slate-700 hover:bg-slate-300/60 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <span className="truncate">{item.expression}</span>
                  <span className="shrink-0 font-semibold text-slate-950 tabular-nums dark:text-white">
                    = {item.result}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
