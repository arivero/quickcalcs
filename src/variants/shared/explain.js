// "exact" / "rounded" chip with an explanation on demand, shared by all layouts.
import { classifyDenominator, TRACE_BUDGET } from './precision.js';
import { checkCertificate, checkOperation, checkTrace } from './checker.js';

const SHOWN_STEPS = 24;

function count(k, noun) {
  return `${k} ${noun}${k === 1 ? '' : 's'}`;
}

function fraction(n, d) {
  return d === 1n ? `${n}` : `${n}/${d}`;
}

export function statusLabel(result) {
  if (result.state === 'ok') return result.exact ? 'exact' : 'rounded';
  if (result.state === 'div-zero') return 'division by zero';
  if (result.state === 'incomplete') return 'incomplete number';
  return 'no result';
}

// Plain data for the panel, so that it can be tested without a DOM.
export function describeResult(result, budget = TRACE_BUDGET) {
  const label = statusLabel(result);
  if (result.state !== 'ok') return { label, lines: [], expansion: null, steps: [] };
  const c = result.certificate;
  const { n, d } = result.value;
  const trace = result.trace(budget);
  const kind = classifyDenominator(d);

  const twice = c.remainder + c.remainder;
  let tie = `2r < d, so q stays`;
  if (twice > d) tie = `2r > d, so q goes up by 1`;
  else if (twice === d) tie = `2r = d (a tie): q is ${c.parity ? 'odd, so it goes up by 1' : 'even, so it stays'}`;

  const lines = [
    `Exact value: ${fraction(n, d)}`,
    `10^${c.places} \u00d7 ${c.magnitude} = ${d} \u00d7 ${c.quotient} + ${c.remainder}`,
    `Here ${d} is the denominator d, ${c.quotient} the quotient q and ${c.remainder} the remainder r`
      + `${c.negative ? '; the sign is attached after rounding' : ''}.`,
    c.exact
      ? `r = 0, so ${result.text} is exact.`
      : `${tie}. Shown: ${result.text}, within half a unit of decimal place ${c.places}.`,
  ];

  if (trace.status === 'terminates') {
    lines.push(`The decimal terminates after ${count(trace.digits.length, 'place')}.`);
  } else if (trace.status === 'repeats') {
    lines.push(`The decimal repeats: ${count(trace.cycleStart, 'digit')} before the cycle, period ${trace.digits.length - trace.cycleStart}.`);
  } else if (kind.terminates) {
    lines.push(`The decimal terminates after ${count(kind.preperiod, 'place')}; the first ${trace.digits.length} are shown.`);
  } else {
    lines.push(`The decimal repeats, but the cycle is not determined within ${trace.digits.length} digits. The digits shown are a correct prefix.`);
  }

  const cycleStart = trace.status === 'repeats' ? trace.cycleStart : trace.digits.length;
  const expansion = {
    head: `${trace.negative ? '-' : ''}${trace.integerPart}`
      + (trace.digits.length ? '.' + trace.digits.slice(0, cycleStart).join('') : ''),
    cycle: trace.digits.slice(cycleStart).join(''),
    open: trace.status === 'truncated',
  };

  const steps = [`${trace.magnitude} = ${d} \u00d7 ${trace.integerPart} + ${trace.remainders[0]}`];
  trace.digits.slice(0, SHOWN_STEPS).forEach((digit, j) => {
    steps.push(`10 \u00d7 ${trace.remainders[j]} = ${d} \u00d7 ${digit} + ${trace.remainders[j + 1]}`);
  });
  if (trace.digits.length > SHOWN_STEPS) {
    steps.push(`\u2026 ${trace.digits.length - SHOWN_STEPS} more steps`);
  }

  // The three checks must speak about the same fraction.
  const sameFraction = c.numerator === n && c.denominator === d
    && trace.magnitude === c.magnitude && trace.denominator === d;
  const verified = sameFraction
    && checkOperation(result.op, result.a, result.b, result.value)
    && checkCertificate(c) && checkTrace(trace);
  lines.push(verified ? 'Certificate check: passed.' : 'Certificate check: FAILED.');

  return { label, lines, expansion, steps };
}

const CSS = `
[data-result], [data-result-value], [data-field-value], [data-expression-value] {
  overflow-wrap: anywhere; }
.xq { font: 12px/1.45 system-ui, sans-serif; text-align: center; }
.xq summary { cursor: pointer; display: inline-block; list-style: none; padding: 2px 10px;
  border: 1px solid rgba(255,255,255,0.25); border-radius: 999px; color: #98a2b3; }
.xq-panel { position: fixed; left: 8px; right: 8px; bottom: 8px; z-index: 100; max-height: 55vh;
  overflow: auto; margin: 0 auto; max-width: 560px; padding: 10px 14px; text-align: left;
  background: #0b1222; color: #eaf2ff; border: 1px solid rgba(255,255,255,0.3);
  border-radius: 14px; overflow-wrap: anywhere; user-select: text; }
.xq-panel p { margin: 4px 0; }
.xq-cycle { text-decoration: overline; }
.xq-steps { font-family: ui-monospace, monospace; }
.xq-floating { position: fixed; top: 8px; right: 8px; z-index: 100; }
`;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Appends the chip to `container`; without one it floats in the top corner.
// Returns update(result), to be called whenever the result changes.
export function mountExplanation(container) {
  if (typeof document === 'undefined' || !document.head) return () => {};
  document.head.appendChild(element('style', '', CSS));
  const details = element('details', container ? 'xq' : 'xq xq-floating');
  const summary = element('summary');
  const panel = element('div', 'xq-panel');
  details.append(summary, panel);
  (container ?? document.body).appendChild(details);
  // Keep taps on the chip from reaching the calculator underneath.
  ['click', 'pointerdown'].forEach((type) => {
    details.addEventListener(type, (event) => event.stopPropagation());
  });

  let current = null;

  function fill() {
    panel.textContent = '';
    if (!details.open || !current) return;
    const info = describeResult(current);
    const close = element('button', '', 'Close');
    close.type = 'button';
    close.addEventListener('click', (event) => {
      event.preventDefault();
      details.open = false;
    });
    panel.appendChild(close);
    if (info.expansion) {
      const p = element('p', '', info.expansion.head);
      if (info.expansion.cycle && !info.expansion.open) {
        p.appendChild(element('span', 'xq-cycle', info.expansion.cycle));
      }
      if (info.expansion.open) p.append('\u2026');
      panel.appendChild(p);
    }
    if (!info.lines.length) panel.appendChild(element('p', '', info.label));
    info.lines.forEach((line) => panel.appendChild(element('p', '', line)));
    info.steps.forEach((step) => panel.appendChild(element('div', 'xq-steps', step)));
  }

  details.addEventListener('toggle', fill);

  return function update(result) {
    const same = current && current.op === result.op
      && current.a === result.a && current.b === result.b;
    current = result;
    summary.textContent = `${statusLabel(result)} \u00b7 explain`;
    if (!same) fill();
  };
}
