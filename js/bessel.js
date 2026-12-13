/**
 * Bessel J_n via Miller's downward recurrence.
 * The power series overflows for the arguments a multi-ring dish needs,
 * and that single bad sample was flattening the whole pattern.
 */

const ORDERS = 18;
const X_MAX = 80;
const STEPS = 1600;
const DX = X_MAX / STEPS;
const TABLE = Array.from({ length: ORDERS }, () => new Float32Array(STEPS + 1));

{
  const start = new Float64Array(ORDERS);
  start[0] = 1;
  for (let n = 0; n < ORDERS; n += 1) TABLE[n][0] = start[n];
  for (let i = 1; i <= STEPS; i += 1) {
    const column = besselColumn(i * DX, ORDERS - 1);
    for (let n = 0; n < ORDERS; n += 1) TABLE[n][i] = column[n];
  }
}

export function besselJ(order, x) {
  const n = order < 0 ? 0 : order >= ORDERS ? ORDERS - 1 : order | 0;
  const ax = x < 0 ? -x : x;
  let y;
  if (ax >= X_MAX) {
    y = Math.sqrt(2 / (Math.PI * ax)) * Math.cos(ax - (n * Math.PI) / 2 - Math.PI / 4);
  } else {
    const f = ax / DX;
    const i = Math.floor(f);
    const t = f - i;
    const row = TABLE[n];
    y = row[i] * (1 - t) + row[i + 1] * t;
  }
  if (x < 0 && n % 2 === 1) return -y;
  return y;
}

/** Approximate s-th positive zero of J_m (s starts at 1). */
export function besselZero(m, s) {
  return Math.PI * (s + 0.5 * m - 0.25);
}

/** J'_m(x). Order 0 is −J_1. */
export function besselJp(order, x) {
  const m = order < 0 ? 0 : order | 0;
  if (m === 0) return -besselJ(1, x);
  return 0.5 * (besselJ(m - 1, x) - besselJ(m + 1, x));
}

function besselColumn(x, maxOrder) {
  const m = Math.max(maxOrder + 12, Math.ceil(x) + 24);
  const acc = new Float64Array(m + 2);
  acc[m] = 1;
  for (let k = m; k >= 1; k -= 1) {
    acc[k - 1] = (2 * k / x) * acc[k] - acc[k + 1];
    if (Math.abs(acc[k - 1]) > 1e8) {
      for (let i = k - 1; i <= m; i += 1) acc[i] *= 1e-8;
    }
  }
  let norm = acc[0];
  for (let k = 2; k <= m; k += 2) norm += 2 * acc[k];
  const scale = norm === 0 ? 0 : 1 / norm;
  const out = new Float64Array(maxOrder + 1);
  for (let n = 0; n <= maxOrder; n += 1) out[n] = acc[n] * scale;
  return out;
}
