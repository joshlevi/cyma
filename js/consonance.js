/**
 * Consonance of a set of partials.
 *
 * Ratio simplicity rewards small-integer relationships (1:1, 2:1, 3:2,
 * 4:3, 5:4, and a few other tight ratios). Plomp–Levelt / Sethares
 * roughness penalizes partials that fall inside a critical band.
 * A single tone, and a harmonic series of one fundamental, score as 1.
 */

const FAVORITES = new Set([
  "1:1",
  "2:1",
  "3:2",
  "4:3",
  "5:4",
  "6:5",
  "5:3",
  "8:5",
  "5:2",
  "3:1",
  "4:1",
  "5:1",
  "6:1",
]);

export function consonance(peaks) {
  return consonanceDetail(peaks).score;
}

export function consonanceDetail(peaks) {
  const list = (peaks || [])
    .filter((p) => p && p.hz > 1 && (p.mag == null || p.mag > 0.05))
    .slice(0, 6)
    .map((p) => ({ hz: p.hz, mag: p.mag == null ? 1 : p.mag }));
  if (list.length <= 1) return { score: 1, simplicity: 1, roughness: 0 };
  if (isHarmonicSeries(list)) return { score: 1, simplicity: 1, roughness: 0 };

  let sim = 0;
  let rough = 0;
  let scoreAcc = 0;
  let weight = 0;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const w = list[i].mag * list[j].mag;
      const interval = bestInterval(list[i].hz, list[j].hz);
      const roughness = plompLevelt(list[i].hz, list[j].hz);
      const roughN = Math.min(1, roughness / 0.16);
      // A close match to a small-integer ratio stays geometric even when
      // the partials still carry some roughness. Complex ratios do not.
      const pairScore = interval.favorite && interval.cents < 25
        ? 0.9 + 0.1 * (1 - roughN)
        : interval.simplicity * (1 - 0.72 * roughN);
      sim += interval.simplicity * w;
      rough += roughness * w;
      scoreAcc += pairScore * w;
      weight += w;
    }
  }
  if (weight <= 0) return { score: 1, simplicity: 1, roughness: 0 };
  return {
    score: clamp(scoreAcc / weight, 0, 1),
    simplicity: sim / weight,
    roughness: rough / weight,
  };
}

/** Sethares form of the Plomp–Levelt curve. Peaks near a minor second. */
export function plompLevelt(f1, f2) {
  const d = Math.abs(f2 - f1);
  const s = 0.24 / (0.021 * Math.min(f1, f2) + 19);
  const x = s * d;
  return Math.max(0, Math.exp(-3.5 * x) - Math.exp(-5.75 * x));
}

export function pairSimplicity(f1, f2) {
  return bestInterval(f1, f2).simplicity;
}

function bestInterval(f1, f2) {
  const ratio = Math.max(f1, f2) / Math.max(1e-6, Math.min(f1, f2));
  let bestCents = Infinity;
  let bestKey = "";
  for (let q = 1; q <= 6; q += 1) {
    for (let p = q; p <= 8; p += 1) {
      if (gcd(p, q) !== 1) continue;
      const cents = Math.abs(1200 * Math.log2(ratio / (p / q)));
      if (cents < bestCents) {
        bestCents = cents;
        bestKey = `${p}:${q}`;
      }
    }
  }
  const favorite = FAVORITES.has(bestKey);
  const [num, den] = bestKey.split(":").map(Number);
  const complex = !favorite && Math.max(num, den) >= 7;
  const adjusted = favorite && bestCents < 45
    ? bestCents * 0.65
    : bestCents + (favorite ? 0 : 18) + (complex ? 80 : 0);
  return {
    cents: bestCents,
    favorite,
    simplicity: Math.exp(-(adjusted * adjusted) / (2 * 36 * 36)),
  };
}

function isHarmonicSeries(list) {
  const f0 = Math.min(...list.map((p) => p.hz));
  if (f0 < 30) return false;
  return list.every((p) => {
    const n = Math.round(p.hz / f0);
    return n >= 1 && n <= 16 && Math.abs(p.hz - n * f0) / f0 < 0.035;
  });
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
