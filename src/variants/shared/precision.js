// Exact decimal arithmetic on BigInt rationals. Derivation: EXACT-ARITHMETIC.md.
// Operand strings are the only source of input values; no binary floating point.

export const DISPLAY_PLACES = 12;
export const TRACE_BUDGET = 120;

export function powerOfTen(k) {
  return 10n ** BigInt(k);
}

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

export function reduce(n, d) {
  if (d === 0n) throw new RangeError('zero denominator');
  const g = gcd(n, d);
  const sign = d < 0n ? -1n : 1n;
  return { n: (sign * n) / g, d: (sign * d) / g };
}

// Returns the reduced pair of a decimal string, or null while it has no digit
// yet ('-', '.', '-.') or is otherwise not a decimal. A blank operand reads as
// 0, which is what every calculator shows for it.
export function parseDecimal(str) {
  if (str === '') return { n: 0n, d: 1n };
  const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(str);
  if (!match) return null;
  const [, sign, whole, fraction = ''] = match;
  if (whole === '' && fraction === '') return null;
  const magnitude = BigInt(whole + fraction);
  return reduce(sign ? -magnitude : magnitude, powerOfTen(fraction.length));
}

function decimalText(negative, m, places) {
  let digits = m.toString();
  if (places > 0) {
    digits = digits.padStart(places + 1, '0');
    const fraction = digits.slice(-places).replace(/0+$/, '');
    digits = digits.slice(0, -places) + (fraction ? '.' + fraction : '');
  }
  return negative && m !== 0n ? '-' + digits : digits;
}

// 12 places, or 12 significant digits for 0 < |n/d| < 10^-6.
export function displayPlaces(n, d) {
  const N = n < 0n ? -n : n;
  if (N === 0n || N * 1000000n >= d) return DISPLAY_PLACES;
  let k = 0;
  for (let scaled = N; scaled < d; scaled *= 10n) k += 1;
  return k + DISPLAY_PLACES - 1;
}

// Round n/d (d > 0) to `places` decimals, ties to even, with its certificate.
export function roundRational(n, d, places) {
  const negative = n < 0n;
  const magnitude = negative ? -n : n;
  const scaled = powerOfTen(places) * magnitude;
  const quotient = scaled / d;
  const remainder = scaled % d;
  const half = quotient / 2n;
  const parity = quotient % 2n;
  const twice = remainder + remainder;
  const up = twice > d || (twice === d && parity === 1n);
  const rounded = up ? quotient + 1n : quotient;
  return {
    numerator: n,
    denominator: d,
    places,
    negative,
    magnitude,
    quotient,
    remainder,
    half,
    parity,
    up,
    rounded,
    exact: remainder === 0n,
    text: decimalText(negative, rounded, places),
  };
}

// d = 2^twos * 5^fives * core with gcd(core, 10) = 1.
export function classifyDenominator(d) {
  let core = d;
  let twos = 0;
  let fives = 0;
  while (core % 2n === 0n) {
    core /= 2n;
    twos += 1;
  }
  while (core % 5n === 0n) {
    core /= 5n;
    fives += 1;
  }
  return { twos, fives, core, terminates: core === 1n, preperiod: Math.max(twos, fives) };
}

// Long division of |n|/d, at most `budget` fractional digits.
// status: 'terminates', 'repeats' (digits from cycleStart on recur) or
// 'truncated' (a certified prefix; no cycle found within the budget).
export function longDivision(n, d, budget = TRACE_BUDGET) {
  const magnitude = n < 0n ? -n : n;
  let r = magnitude % d;
  const trace = {
    negative: n < 0n,
    magnitude,
    denominator: d,
    integerPart: magnitude / d,
    remainders: [r],
    digits: [],
    status: 'truncated',
    cycleStart: null,
  };
  const seen = new Map();
  for (;;) {
    if (r === 0n) {
      trace.status = 'terminates';
      break;
    }
    if (seen.has(r)) {
      trace.status = 'repeats';
      trace.cycleStart = seen.get(r);
      break;
    }
    if (trace.digits.length >= budget) break;
    seen.set(r, trace.digits.length);
    const t = 10n * r;
    r = t % d;
    trace.digits.push(t / d);
    trace.remainders.push(r);
  }
  return trace;
}

const OPERATIONS = {
  '+': (a, b) => reduce(a.n * b.d + b.n * a.d, a.d * b.d),
  '\u2212': (a, b) => reduce(a.n * b.d - b.n * a.d, a.d * b.d),
  '\u00d7': (a, b) => reduce(a.n * b.n, a.d * b.d),
  ':': (a, b) => (b.n === 0n ? null : reduce(a.n * b.d, a.d * b.n)),
};

// The result object shared by all calculators.
// state: 'ok' | 'incomplete' | 'div-zero' | 'unknown-op'.
export function evaluateBinaryOperation(op, aStr, bStr) {
  const operands = { op, a: aStr, b: bStr };
  const fail = (state) => ({ ...operands, state, text: '\u2014' });
  if (!Object.hasOwn(OPERATIONS, op)) return fail('unknown-op');
  const a = parseDecimal(aStr);
  const b = parseDecimal(bStr);
  if (!a || !b) return fail('incomplete');
  const value = OPERATIONS[op](a, b);
  if (!value) return fail('div-zero');
  const certificate = roundRational(value.n, value.d, displayPlaces(value.n, value.d));
  return {
    ...operands,
    state: 'ok',
    value,
    exact: certificate.exact,
    certificate,
    text: certificate.text,
    trace: (budget) => longDivision(value.n, value.d, budget),
  };
}
