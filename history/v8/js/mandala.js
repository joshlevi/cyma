import { besselJp } from "./bessel.js";
import { planModes } from "./physics.js";

/**
 * Artistic radial figures. Not a Faraday measurement.
 * A pure tone is a star of rings and petals. A simple ratio interlaces
 * those counts (a fifth is 3 and 2, an octave doubles the fold). A rough
 * set keeps the same partials but lets the petals drift.
 */

const FOLD_STEPS = [4, 5, 6, 6, 7, 8, 8, 8];
const ZERO_CACHE = new Map();

/** Readable ring count. Rises with pitch, and stays coarse enough to see. */
export function mandalaRings(hz) {
  const t = Math.log(Math.max(40, hz) / 40) / Math.log(30);
  return Math.max(3, Math.min(16, Math.round(3 + t * 12)));
}

/** Petal count for one tone. Rises in steps with pitch. */
export function mandalaFolds(hz) {
  const t = Math.log(Math.max(50, Math.min(1000, hz)) / 50) / Math.log(20);
  const index = Math.round(t * (FOLD_STEPS.length - 1));
  return FOLD_STEPS[Math.max(0, Math.min(FOLD_STEPS.length - 1, index))];
}

export function planMandala(peaks, amplitude, consonance, time) {
  const base = planModes(peaks, amplitude, consonance, time);
  if (!base.faraday) return base;
  const tones = base.modes.map((mode) => ({ hz: mode.hz, mag: mode.mag || 1 }));
  const locked = base.family === "squares" || base.family === "superlattice" || base.family === "hex" || base.family === "bessel";
  let built;
  if (!locked) built = drifting(tones, base.turb, time);
  else if (base.family === "hex") built = octaveFigure(tones);
  else if (tones.length === 1 || samePitch(tones)) built = pureFigure(tones[0].hz);
  else built = ratioFigure(tones);
  return {
    ...base,
    waves: built.waves,
    family: built.family,
    caption: built.caption,
    modes: tones.map((tone, i) => ({
      hz: tone.hz,
      responseHz: base.modes[i].responseHz,
      rings: built.rings,
      m: built.orders[Math.min(i, built.orders.length - 1)] || 0,
      phase: built.waves[Math.min(i, built.waves.length - 1)].phase,
      mag: tone.mag,
    })),
  };
}

function pureFigure(hz) {
  const rings = mandalaRings(hz);
  const folds = mandalaFolds(hz);
  return {
    family: "mandala",
    rings,
    orders: [folds],
    caption: `${folds}-fold · ${rings} ring${rings === 1 ? "" : "s"}`,
    waves: [
      petal(0, rings, 0.7, 0),
      petal(folds, Math.max(2, Math.round(rings / 3)), 1, 0),
    ],
  };
}

function octaveFigure(tones) {
  const low = Math.min(...tones.map((tone) => tone.hz));
  const high = Math.max(...tones.map((tone) => tone.hz));
  const folds = Math.min(16, mandalaFolds(low) * 2);
  const rings = mandalaRings(high);
  return {
    family: "mandala",
    rings,
    orders: [folds],
    caption: `${folds}-fold · octave`,
    waves: [
      petal(0, rings, 0.62, 0),
      petal(Math.max(3, Math.round(folds / 2)), Math.max(2, Math.round(rings / 4)), 0.55, 0),
      petal(folds, Math.max(2, Math.round(rings / 3)), 1, 0),
    ],
  };
}

function ratioFigure(tones) {
  const root = Math.min(...tones.map((tone) => tone.hz));
  const orders = [];
  const notes = [];
  for (let i = 0; i < tones.length; i += 1) {
    if (Math.abs(tones[i].hz - root) < 0.8) continue;
    const ratio = bestRatio(root, tones[i].hz);
    if (ratio.cents > 40) continue;
    if (!orders.includes(ratio.q)) orders.push(ratio.q);
    if (!orders.includes(ratio.p)) orders.push(ratio.p);
    notes.push(`${ratio.p}:${ratio.q}`);
  }
  if (!orders.length) return pureFigure(root);
  const rings = mandalaRings(Math.max(...tones.map((tone) => tone.hz)));
  const waves = [petal(0, rings, 0.22, 0)];
  orders.forEach((order, index) => {
    waves.push(petal(order, 1, 1.1, 0));
  });
  const ratioNote = [...new Set(notes)].join(" · ") || orders.slice().reverse().join(":");
  return {
    family: "mandala",
    rings,
    orders,
    caption: `${ratioNote} · ${rings} rings`,
    waves,
  };
}

function drifting(tones, turb, time) {
  const rings = mandalaRings(tones[0].hz);
  const waves = [];
  const orders = [];
  tones.forEach((tone, i) => {
    const order = 3 + ((Math.round(tone.hz / 7) + i * 4) % 8);
    orders.push(order);
    const phase = time * (0.7 + turb * 1.6) * (0.6 + i * 0.45);
    waves.push(petal(order, Math.max(2, Math.round(rings / 3)), tone.mag, phase));
  });
  return {
    family: "drift",
    rings,
    orders,
    caption: "Drifting figure",
    waves,
  };
}

function petal(order, radial, mag, phase) {
  const safeOrder = Math.max(0, Math.min(16, order | 0));
  const index = safeOrder === 0
    ? Math.max(1, Math.min(12, radial | 0))
    : safeOrder <= 4 ? 3 : 2;
  return {
    family: "bessel",
    m: safeOrder,
    ka: jpZero(safeOrder, index),
    mag,
    phase,
    angle: 0,
  };
}

function samePitch(tones) {
  const low = Math.min(...tones.map((tone) => tone.hz));
  const high = Math.max(...tones.map((tone) => tone.hz));
  return high - low < 0.8;
}

function bestRatio(f1, f2) {
  const ratio = Math.max(f1, f2) / Math.max(1e-6, Math.min(f1, f2));
  let best = { p: 1, q: 1, cents: Infinity };
  for (let q = 1; q <= 8; q += 1) {
    for (let p = q; p <= 12; p += 1) {
      if (gcd(p, q) !== 1) continue;
      const cents = Math.abs(1200 * Math.log2(ratio / (p / q)));
      if (cents < best.cents) best = { p, q, cents };
    }
  }
  return best;
}

function jpZero(m, s) {
  const key = `${m}:${s}`;
  const cached = ZERO_CACHE.get(key);
  if (cached) return cached;
  let x = m === 0 ? 1 : Math.max(0.4, m * 0.7);
  let prev = besselJp(m, x);
  let found = 0;
  let zero = x;
  while (found < s && x < 90) {
    const step = 0.08;
    const y = besselJp(m, x + step);
    if (prev === 0 || prev * y < 0) {
      let lo = x;
      let hi = x + step;
      for (let n = 0; n < 24; n += 1) {
        const mid = (lo + hi) / 2;
        if (besselJp(m, lo) * besselJp(m, mid) <= 0) hi = mid;
        else lo = mid;
      }
      found += 1;
      zero = (lo + hi) / 2;
    }
    x += step;
    prev = y;
  }
  ZERO_CACHE.set(key, zero);
  return zero;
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
