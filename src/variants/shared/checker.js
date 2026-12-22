// Certificate checker. It imports nothing from the code that builds the
// certificates and uses only BigInt multiplication, addition and comparison.

const DIGIT = {
  0: 0n, 1: 1n, 2: 2n, 3: 3n, 4: 4n, 5: 5n, 6: 6n, 7: 7n, 8: 8n, 9: 9n,
};

// Reads a decimal string as (plus - minus) / scale with plus, minus >= 0.
function readDecimal(text) {
  let digits = 0n;
  let scale = 1n;
  let places = 0;
  let negative = false;
  let dot = false;
  let count = 0;
  let index = 0;
  for (const ch of text) {
    if (ch === '-' && index === 0) negative = true;
    else if (ch === '.' && !dot) dot = true;
    else if (Object.hasOwn(DIGIT, ch)) {
      digits = digits * 10n + DIGIT[ch];
      count += 1;
      if (dot) {
        scale = scale * 10n;
        places += 1;
      }
    } else return null;
    index += 1;
  }
  if (count === 0 && text !== '') return null;
  return { plus: negative ? 0n : digits, minus: negative ? digits : 0n, scale, places };
}

// n/d equals a (op) b, by cross multiplication with every term kept positive.
export function checkOperation(op, aText, bText, value) {
  const a = readDecimal(aText);
  const b = readDecimal(bText);
  const { n, d } = value;
  if (!a || !b || !(d > 0n)) return false;
  const ab = a.scale * b.scale;
  switch (op) {
    case '+':
      return n * ab + d * (a.minus * b.scale + b.minus * a.scale)
        === d * (a.plus * b.scale + b.plus * a.scale);
    case '\u2212':
      return n * ab + d * (a.minus * b.scale + b.plus * a.scale)
        === d * (a.plus * b.scale + b.minus * a.scale);
    case '\u00d7':
      return n * ab + d * (a.plus * b.minus + a.minus * b.plus)
        === d * (a.plus * b.plus + a.minus * b.minus);
    case ':':
      return b.plus !== b.minus
        && n * a.scale * b.plus + d * b.scale * a.minus
          === d * b.scale * a.plus + n * a.scale * b.minus;
    default:
      return false;
  }
}

// 10^p N = d q + r, the ties-to-even step, the flags and the displayed text.
export function checkCertificate(c) {
  const { numerator: n, denominator: d, magnitude: N, quotient: q, remainder: r } = c;
  if (!(d > 0n && N >= 0n && q >= 0n && r >= 0n && r < d)) return false;
  if (c.negative ? !(n < 0n && n + N === 0n) : n !== N) return false;
  let scale = 1n;
  for (let k = 0; k < c.places; k += 1) scale = scale * 10n;
  if (scale * N !== d * q + r) return false;
  if (!(c.half >= 0n && (c.parity === 0n || c.parity === 1n))) return false;
  if (q !== c.half + c.half + c.parity) return false;
  const twice = r + r;
  const up = twice > d || (twice === d && c.parity === 1n);
  if (c.up !== up || c.rounded !== (up ? q + 1n : q)) return false;
  if (c.exact !== (r === 0n)) return false;
  const shown = readDecimal(c.text);
  if (!shown || c.text === '' || shown.places > c.places) return false;
  let digits = shown.plus + shown.minus;
  for (let k = shown.places; k < c.places; k += 1) digits = digits * 10n;
  if (digits !== c.rounded) return false;
  return (c.text[0] === '-') === (c.negative && c.rounded > 0n);
}

// Every step 10 r = d c + r', no remainder seen twice before the last one, and
// the last remainder justifies the claimed status.
export function checkTrace(t) {
  const { magnitude: N, denominator: d, integerPart, remainders, digits } = t;
  const steps = digits.length;
  if (!(d > 0n && integerPart >= 0n) || remainders.length !== steps + 1) return false;
  if (!(remainders[0] >= 0n && remainders[0] < d)) return false;
  if (d * integerPart + remainders[0] !== N) return false;
  const seen = new Set();
  for (let j = 0; j < steps; j += 1) {
    const r = remainders[j];
    const c = digits[j];
    const next = remainders[j + 1];
    if (r === 0n || seen.has(r)) return false;
    seen.add(r);
    if (!(c >= 0n && c <= 9n && next >= 0n && next < d)) return false;
    if (10n * r !== d * c + next) return false;
  }
  const last = remainders[steps];
  switch (t.status) {
    case 'terminates':
      return last === 0n;
    case 'repeats':
      return t.cycleStart >= 0 && t.cycleStart < steps && last === remainders[t.cycleStart];
    case 'truncated':
      return last !== 0n && !seen.has(last);
    default:
      return false;
  }
}
