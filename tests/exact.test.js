import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  classifyDenominator,
  evaluateBinaryOperation,
  longDivision,
  parseDecimal,
  reduce,
  roundRational,
} from '../src/variants/shared/precision.js';
import { checkCertificate, checkOperation, checkTrace } from '../src/variants/shared/checker.js';
import { describeResult } from '../src/variants/shared/explain.js';

const ADD = '+';
const SUB = '\u2212';
const MUL = '\u00d7';
const DIV = ':';
const run = (a, op, b) => evaluateBinaryOperation(op, a, b);

// Independent oracle: walk the multiples of 1/10^p up to |n/d| and pick the
// nearest one, ties to the even one.
function nearest(n, d, p) {
  const target = BigInt(Math.abs(n)) * 10n ** BigInt(p);
  const den = BigInt(d);
  let m = 0n;
  while ((m + 1n) * den <= target) m += 1n;
  const below = target - m * den;
  const above = (m + 1n) * den - target;
  if (above < below || (above === below && m % 2n === 1n)) m += 1n;
  return m;
}

// Value of a decimal string in units of 10^-p, computed with string padding.
function units(text, p) {
  const [whole, frac = ''] = text.replace('-', '').split('.');
  return BigInt(whole + frac.padEnd(p, '0'));
}

test('rounding and certificate against a brute force search', () => {
  for (let n = -60; n <= 60; n += 1) {
    for (let d = 1; d <= 40; d += 1) {
      for (let p = 0; p <= 2; p += 1) {
        const c = roundRational(BigInt(n), BigInt(d), p);
        const m = nearest(n, d, p);
        assert.equal(c.rounded, m, `${n}/${d} p=${p}`);
        assert.equal(units(c.text, p), m);
        assert.equal(c.text.startsWith('-'), n < 0 && m !== 0n);
        assert.equal(c.exact, (Math.abs(n) * 10 ** p) % d === 0);
        assert.ok(checkCertificate(c), `checker ${n}/${d} p=${p}`);
      }
    }
  }
});

test('half-unit ties, both sides, carries and signs', () => {
  // [a, divisor 1, displayed text]
  const cases = [
    ['1.0000000000005', '1'],
    ['1.0000000000015', '1.000000000002'],
    ['1.00000000000049999999999999999999', '1'],
    ['1.00000000000050000000000000000001', '1.000000000001'],
    ['-1.0000000000005', '-1'],
    ['-1.0000000000015', '-1.000000000002'],
    ['0.9999999999995', '1'],
    ['99.9999999999995', '100'],
    ['-99.9999999999995', '-100'],
    ['0.9999999999985', '0.999999999998'],
  ];
  for (const [input, shown] of cases) {
    const result = run(input, MUL, '1');
    assert.equal(result.text, shown, input);
    assert.equal(result.exact, false);
    assert.ok(checkCertificate(result.certificate));
  }
  assert.equal(roundRational(5n, 2n, 0).text, '2');
  assert.equal(roundRational(7n, 2n, 0).text, '4');
  assert.equal(roundRational(-7n, 2n, 0).text, '-4');
  assert.equal(roundRational(-1n, 2n, 0).text, '0');
  assert.equal(roundRational(199n, 200n, 2).text, '1');
});

test('exact decimal arithmetic on typed strings', () => {
  assert.deepEqual(run('0.1', ADD, '0.2').value, { n: 3n, d: 10n });
  assert.equal(run('0.1', ADD, '0.2').text, '0.3');
  assert.equal(run('9007199254740992', ADD, '0').text, '9007199254740992');
  assert.equal(run('9007199254740993', ADD, '0').text, '9007199254740993');
  assert.equal(run('9007199254740993', SUB, '9007199254740992').text, '1');
  assert.equal(run('123456789123456789', MUL, '987654321987654321').text,
    '121932631356500531347203169112635269');
  assert.equal(run('0.0000001', MUL, '1').text, '0.0000001');
  assert.equal(run('1', DIV, '3000000').text, '0.000000333333333333');
  assert.equal(run('5.', MUL, '.5').text, '2.5');
  assert.equal(run('', ADD, '7').text, '7');
});

test('zero, division by zero and incomplete input are distinct states', () => {
  for (const zero of ['0', '-0', '0.000', '']) {
    assert.equal(run('5', DIV, zero).state, 'div-zero', zero);
    assert.equal(run(zero, ADD, '0').text, '0');
    assert.equal(run(zero, ADD, '0').exact, true);
  }
  assert.equal(run('0', DIV, '-7').text, '0');
  for (const partial of ['-', '.', '-.', '1e3', '1..2']) {
    assert.equal(parseDecimal(partial), null, partial);
    assert.equal(run(partial, ADD, '1').state, 'incomplete');
  }
  assert.equal(run('1', '^', '1').state, 'unknown-op');
});

test('the operation checker accepts true results and rejects wrong ones', () => {
  const inputs = ['0', '1', '-1', '2', '0.5', '-0.04', '7', '12.5', '-3'];
  for (const a of inputs) {
    for (const b of inputs) {
      for (const op of [ADD, SUB, MUL, DIV]) {
        const result = run(a, op, b);
        if (result.state !== 'ok') continue;
        assert.ok(checkOperation(op, a, b, result.value), `${a} ${op} ${b}`);
        const { n, d } = result.value;
        assert.equal(checkOperation(op, a, b, { n: n + 1n, d }), false);
        // cross-check with binary floating point, ample for these small inputs
        const f = { [ADD]: +a + +b, [SUB]: +a - +b, [MUL]: +a * +b, [DIV]: +a / +b }[op];
        assert.ok(Math.abs(Number(n) / Number(d) - f) < 1e-9);
      }
    }
  }
  assert.equal(checkOperation(DIV, '1', '0', { n: 1n, d: 1n }), false);
});

test('a tampered certificate is rejected', () => {
  const good = run('-2', DIV, '3').certificate;
  assert.ok(checkCertificate(good));
  const forged = [
    { quotient: good.quotient + 1n },
    { remainder: good.remainder + good.denominator, quotient: good.quotient - 1n },
    { denominator: good.denominator + 1n },
    { magnitude: good.magnitude + 1n },
    { negative: false },
    { places: good.places + 1 },
    { half: good.half + 1n },
    { up: !good.up },
    { rounded: good.rounded - 1n },
    { exact: true },
    { text: '-0.666666666666' },
    { text: '0.666666666667' },
  ];
  for (const change of forged) {
    assert.equal(checkCertificate({ ...good, ...change }), false, Object.keys(change).join());
  }
});

// Brute force order of 10 modulo m (m coprime to 10).
function order(m) {
  if (m === 1) return 0;
  let k = 1;
  let x = 10 % m;
  while (x !== 1) {
    x = (x * 10) % m;
    k += 1;
  }
  return k;
}

test('preperiod, period and digits for every small denominator', () => {
  for (let den = 1; den <= 400; den += 1) {
    for (const num of [1, 7, -13, den + 3]) {
      const { n, d } = reduce(BigInt(num), BigInt(den));
      const kind = classifyDenominator(d);
      let core = Number(d);
      let twos = 0;
      let fives = 0;
      for (; core % 2 === 0; core /= 2) twos += 1;
      for (; core % 5 === 0; core /= 5) fives += 1;
      const trace = longDivision(n, d, 500);
      assert.ok(checkTrace(trace), `${n}/${d}`);
      assert.equal(kind.preperiod, Math.max(twos, fives));
      if (core === 1) {
        assert.equal(trace.status, 'terminates');
        assert.equal(trace.digits.length, Math.max(twos, fives));
      } else {
        assert.equal(trace.status, 'repeats');
        assert.equal(trace.cycleStart, Math.max(twos, fives));
        assert.equal(trace.digits.length - trace.cycleStart, order(core));
      }
      const magnitude = n < 0n ? -n : n;
      const length = trace.digits.length;
      const direct = (magnitude * 10n ** BigInt(length)) / d;
      assert.equal(BigInt(`${trace.integerPart}${trace.digits.join('')}`), direct);
    }
  }
});

test('examples of the ticket and the display budget', () => {
  const eighth = longDivision(1n, 8n);
  assert.deepEqual([eighth.status, eighth.digits.join('')], ['terminates', '125']);
  const sixth = longDivision(1n, 6n);
  assert.deepEqual([sixth.cycleStart, sixth.digits.join('')], [1, '16']);
  const seventh = longDivision(1n, 7n);
  assert.deepEqual([seventh.cycleStart, seventh.digits.join('')], [0, '142857']);

  // 1/97 has period 96
  assert.equal(longDivision(1n, 97n, 96).status, 'repeats');
  const cut = longDivision(1n, 97n, 95);
  assert.equal(cut.status, 'truncated');
  assert.equal(cut.cycleStart, null);
  assert.ok(checkTrace(cut));
  assert.equal(checkTrace({ ...cut, status: 'repeats', cycleStart: 0 }), false);
  assert.equal(checkTrace({ ...cut, status: 'terminates' }), false);
  const wrongDigit = [...cut.digits];
  wrongDigit[3] += 1n;
  assert.equal(checkTrace({ ...cut, digits: wrongDigit }), false);
});

test('the explanation states what was established', () => {
  const sixth = describeResult(run('1', DIV, '6'));
  assert.equal(sixth.label, 'rounded');
  assert.deepEqual(sixth.expansion, { head: '0.1', cycle: '6', open: false });
  assert.ok(sixth.lines.includes('10^12 \u00d7 1 = 6 \u00d7 166666666666 + 4'));
  assert.equal(sixth.lines.at(-1), 'Certificate check: passed.');

  const cut = describeResult(run('1', DIV, '97'), 20);
  assert.equal(cut.expansion.open, true);
  assert.ok(cut.lines.some((line) => line.includes('not determined')));
  assert.equal(cut.lines.at(-1), 'Certificate check: passed.');

  const deep = describeResult(run('1', DIV, '1125899906842624')); // 2^50
  assert.equal(deep.label, 'rounded');
  assert.ok(deep.lines.some((line) => line.includes('terminates after 50 places')));

  assert.ok(sixth.lines.some((line) => line.includes('1 digit before the cycle, period 1.')));
  const negative = describeResult(run('-2', DIV, '3'));
  assert.ok(negative.lines.some((line) => line.includes('the sign is attached after rounding')));
  const forged = { ...run('1', DIV, '6'), certificate: run('1', DIV, '7').certificate };
  assert.equal(describeResult(forged).lines.at(-1), 'Certificate check: FAILED.');

  assert.equal(describeResult(run('1', DIV, '8')).label, 'exact');
  assert.equal(describeResult(run('1', DIV, '0')).label, 'division by zero');
  assert.equal(describeResult(run('-', ADD, '1')).label, 'incomplete number');
});

test('the checker source uses no subtraction, division, remainder or power', () => {
  const code = readFileSync(new URL('../src/variants/shared/checker.js', import.meta.url), 'utf8')
    .replace(/\/\/.*$/gm, '')
    .replace(/'[^'\n]*'/g, "''");
  assert.doesNotMatch(code, /[-/%]|\*\*|\bimport\b/);
});
