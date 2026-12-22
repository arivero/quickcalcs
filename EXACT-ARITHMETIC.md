# Exact decimal arithmetic in the calculators

The results used here are standard elementary number theory. The repository-specific part is the way they are packaged: one result object for all layouts (`src/variants/shared/precision.js`), a separate certificate checker (`checker.js`) and an explanation panel (`explain.js`). This text is unreviewed. The certificates establish arithmetic facts only; whether the explanation helps anyone learn would need a controlled user study.

## Inputs

An operand stays a string until it is evaluated. A string with signed integer digits $a$ and $s$ fractional places denotes $a/10^s$; it is read into BigInt and reduced by the gcd. The four operations act on reduced pairs $(n,d)$ with $d>0$. No Number conversion takes place, so $0.1+0.2=3/10$ and $9007199254740993$ stays distinct from $9007199254740992$.

| Operand or result | State |
| --- | --- |
| at least one digit (`5.` and `.5` included) | read as written |
| blank | $0$ (the keypad layouts display `0`; the canvas layout leaves the box empty) |
| `-`, `.`, `-.` | `incomplete` |
| division by a zero value | `div-zero` |

## Rounding certificate

Let $N=|n|$. Euclidean division by $d$ gives

$$
10^p N = dq + r, \qquad 0 \le r < d .
$$

Dividing by $10^p d$ shows $q/10^p \le N/d < (q+1)/10^p$, since $N/d = (q + r/d)/10^p$ with $0 \le r/d < 1$. The nearest multiple of $10^{-p}$ is therefore $q/10^p$ when $2r<d$ and $(q+1)/10^p$ when $2r>d$. When $2r=d$ both are equally near and the even one of $q$, $q+1$ is chosen. In all cases the chosen $m$ satisfies

$$
\left| \frac{m}{10^p} - \frac{N}{d} \right| \le \frac{1}{2}\,10^{-p} .
$$

The sign is attached afterwards; ties to even is symmetric under change of sign. A negative value that rounds to zero is shown as `0`. The shown value is exact iff $r=0$.

The calculators use $p=12$. For $0 < |n/d| < 10^{-6}$ they use $p=k+11$, where $k$ is the least integer with $10^k N \ge d$, which keeps 12 significant digits. Integer parts are written out in full.

## Termination and period

Write $d = 2^a 5^b d_0$ with $\gcd(d_0,10)=1$ and put $\mu=\max(a,b)$. Long division starts from $N = dI + r_0$ and continues with

$$
10 r_j = d c_{j+1} + r_{j+1}, \qquad 0 \le r_{j+1} < d .
$$

Here $0 \le c_{j+1} \le 9$ because $r_j<d$, and $r_j \equiv 10^j N \pmod d$. The pair $(n,d)$ is reduced, so $N$ is invertible modulo $d$. Hence for $i<j$:

$$
r_i = r_j \iff d \mid 10^i \left(10^{j-i}-1\right) \iff i \ge \mu \text{ and } 10^{j-i} \equiv 1 \pmod{d_0} .
$$

The second equivalence holds because $10^{j-i}-1$ is coprime to $10$ (so $2^a 5^b$ must divide $10^i$) and $d_0$ is coprime to $10^i$. Also $r_j=0$ iff $d \mid 10^j$, which happens iff $d_0=1$ and $j \ge \mu$.

So the expansion terminates iff $d_0=1$, after exactly $\mu$ places. Otherwise the first repeated remainder is $r_{\mu+\lambda}=r_\mu$, where $\lambda$ is the multiplicative order of $10$ modulo $d_0$: there are $\mu$ digits before the cycle and the period is $\lambda$.

The program finds this by remembering remainders, without factoring $d_0$. It runs at most 120 digits. A cycle is reported when $\mu+\lambda \le 120$. Beyond that the panel shows the digits as a correct prefix and states that the cycle is not determined; it still says whether the decimal terminates or repeats, which follows from removing the factors 2 and 5 from $d$.

## What the checker verifies

`checker.js` imports nothing from the arithmetic module and applies only multiplication, addition and comparison to BigInt values. It verifies:

- the rational result against the two operand strings by cross multiplication, with negative parts moved to the other side so that no subtraction is needed;
- $10^pN = dq+r$ and $0 \le r < d$;
- the parity of $q$ through a supplied $q = h+h+b$ with $b \in \{0,1\}$;
- the rounding step, the exactness flag, and that the displayed string reads back as the rounded integer with the right sign;
- every long-division step, the absence of an earlier repetition, and the claimed ending (zero, repeated remainder, or cut off).

It does not check that $(n,d)$ is in lowest terms. The classification and the period statement rely on that; the tests compare them with a brute-force computation of the order of $10$ for all denominators up to 400.
