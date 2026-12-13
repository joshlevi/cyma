import { turbulence } from "./consonance.js";

/**
 * Gravity-capillary water waves for a circular dish.
 *
 * Deep-water dispersion: ω² = g k + (σ/ρ) k³.
 * Faraday waves on a vertically driven surface appear at the subharmonic
 * f/2 once the drive clears a threshold amplitude. The dish is 12 cm
 * across; ring counts follow that wave number, with a ceiling so the
 * pattern stays readable on a small canvas.
 */

export const G = 9.81;
export const SIGMA_OVER_RHO = 7.2e-5;
export const DISH_M = 0.12;
export const FARADAY_THRESHOLD = 0.22;

/**
 * Mic level that already cleared the noise gate, lifted just far enough
 * for the Faraday planner to draw. Noise under the gate stays at 0.
 * The published build drew any mic above ~0.07; the planner stays blank below 0.22.
 */
export function micPatternLevel(level, gate = 0.06) {
  if (!(level >= gate)) return 0;
  const lifted = FARADAY_THRESHOLD + 0.06 + (level - gate) * 0.85;
  return lifted > 1 ? 1 : lifted;
}

const K_AT_100 = dispersionK(100);
const RING_SCALE = 10 / K_AT_100;

export function dispersionK(freqHz) {
  const freq = Math.max(0.4, freqHz);
  const omega2 = (2 * Math.PI * freq) ** 2;
  let k = Math.cbrt(omega2 / SIGMA_OVER_RHO);
  for (let i = 0; i < 8; i += 1) {
    const f = SIGMA_OVER_RHO * k * k * k + G * k - omega2;
    const df = 3 * SIGMA_OVER_RHO * k * k + G;
    k = Math.max(0.4, k - f / df);
  }
  return k;
}

/** Nodal-ring count across the dish. Monotonic with the physical wave number. */
export function displayRings(responseHz) {
  const k = dispersionK(responseHz);
  return Math.min(26, Math.max(0.85, k * RING_SCALE));
}

export function symmetryOrder(rings) {
  if (rings < 1.6) return 2;
  if (rings < 3.5) return 3;
  if (rings < 6) return 4;
  if (rings < 10) return 5;
  if (rings < 15) return 6;
  return 8;
}

/**
 * Standing-wave plan for the current drive.
 * `consonance` near 1 locks every mode in phase (a stable geometric figure).
 * A low score lets phases drift and flags the field as turbulent.
 */
export function planModes(peaks, amplitude, consonance, time) {
  const src = (peaks || [])
    .filter((p) => p && p.hz > 3 && p.mag > 0.06)
    .slice(0, 5);
  if (!src.length || amplitude < FARADAY_THRESHOLD) {
    return { modes: [], turb: 0, faraday: false };
  }
  const score = clamp(consonance, 0, 1);
  const turb = turbulence(score);
  const orders = turb < 0.22 ? lockedOrders(src) : src.map((_, i) => 3 + ((i * 2) % 6));
  const modes = src.map((p, i) => {
    const responseHz = p.hz / 2;
    const rings = displayRings(responseHz);
    const m = orders[i];
    const phase = turb < 0.22 ? 0 : time * (0.35 + turb * 1.8) * (0.4 + i * 0.55);
    return { hz: p.hz, responseHz, rings, m, phase, mag: p.mag };
  });
  return { modes, turb, faraday: true };
}

export function patternLabel(plan) {
  if (!plan.modes.length) return "Still";
  if (plan.turb > 0.34) return "Shifting surface";
  const primary = plan.modes[0];
  const rings = Math.max(1, Math.round(primary.rings));
  return `${primary.m}-fold · ${rings} nodal ring${rings === 1 ? "" : "s"}`;
}

function lockedOrders(src) {
  if (src.length === 1) return [symmetryOrder(displayRings(src[0].hz / 2))];
  const ratio = bestSmallRatio(src[0].hz, src[1].hz);
  const rings0 = displayRings(src[0].hz / 2);
  const rings1 = displayRings(src[1].hz / 2);
  const orders = [orderFromRatio(ratio.p, rings0), orderFromRatio(ratio.q, rings1)];
  for (let i = 2; i < src.length; i += 1) {
    orders.push(symmetryOrder(displayRings(src[i].hz / 2)));
  }
  return orders;
}

function orderFromRatio(n, rings) {
  if (n <= 1) return symmetryOrder(rings);
  return Math.min(8, n);
}

function bestSmallRatio(f1, f2) {
  const ratio = Math.max(f1, f2) / Math.max(1e-6, Math.min(f1, f2));
  let best = { p: 1, q: 1, cents: Infinity };
  for (let q = 1; q <= 6; q += 1) {
    for (let p = q; p <= 8; p += 1) {
      if (gcd(p, q) !== 1) continue;
      const cents = Math.abs(1200 * Math.log2(ratio / (p / q)));
      if (cents < best.cents) best = { p, q, cents };
    }
  }
  return best;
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
