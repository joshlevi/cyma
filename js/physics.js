import { besselJ, besselJp } from "./bessel.js";
import { turbulence } from "./consonance.js";

/**
 * Gravity-capillary waves in a circular dish.
 *
 * The dish is 12 cm across and filled to 5 mm. The dispersion relation is
 * ω² = (g k + (σ/ρ) k³) tanh(k h). A pure tone above about 16 Hz excites
 * the Faraday subharmonic at f/2. In this dish that wavelength is short
 * enough that many waves fit across the cell, so the pattern is the
 * lattice the Faraday instability actually selects (squares for one
 * capillary frequency, hexagons when a second drive sits at the octave),
 * not a single invented azimuthal order.
 *
 * Only when fewer than about four wavelengths fit does the circular wall
 * pick one Bessel mode. The free-surface boundary condition there is zero
 * radial slope, J'_m(k a) = 0.
 */

export const G = 9.81;
export const SIGMA_OVER_RHO = 7.2e-5;
export const DEPTH_M = 0.005;
export const DISH_RADIUS_M = 0.06;
export const DISH_M = DISH_RADIUS_M * 2;
export const FARADAY_THRESHOLD = 0.22;
const HARMONIC_BELOW_HZ = 16;
const FEW_WAVES = 4.5;

/**
 * Mic level that already cleared the noise gate, lifted just far enough
 * for the Faraday planner to draw. Noise under the gate stays at 0.
 */
export function micPatternLevel(level, gate = 0.06) {
  if (!(level >= gate)) return 0;
  const lifted = FARADAY_THRESHOLD + 0.06 + (level - gate) * 0.85;
  return lifted > 1 ? 1 : lifted;
}

export function dispersionK(freqHz) {
  const freq = Math.max(0.4, freqHz);
  const omega2 = (2 * Math.PI * freq) ** 2;
  let k = Math.cbrt(omega2 / SIGMA_OVER_RHO);
  for (let i = 0; i < 14; i += 1) {
    const kh = k * DEPTH_M;
    const th = Math.tanh(kh);
    const sech2 = 1 - th * th;
    const poly = G * k + SIGMA_OVER_RHO * k * k * k;
    const f = poly * th - omega2;
    const df = (G + 3 * SIGMA_OVER_RHO * k * k) * th + poly * DEPTH_M * sech2;
    k = Math.max(0.4, k - f / df);
  }
  return k;
}

/** Subharmonic Faraday response, except at very low drive where the harmonic tongue wins. */
export function responseFrequency(driveHz) {
  if (!(driveHz > 0)) return 0;
  return driveHz < HARMONIC_BELOW_HZ ? driveHz : driveHz / 2;
}

/** Wavelengths across the dish diameter at this response frequency. */
export function displayRings(responseHz) {
  const waves = (dispersionK(responseHz) * DISH_RADIUS_M) / Math.PI;
  return Math.min(140, Math.max(0.5, waves));
}

export function symmetryOrder(rings) {
  if (rings < FEW_WAVES) return 0;
  return 4;
}

/**
 * Standing-wave plan for the current drive.
 * Simple ratios lock into a periodic lattice. Rough ratios drift.
 */
export function planModes(peaks, amplitude, consonance, time) {
  const src = (peaks || [])
    .filter((p) => p && p.hz > 3 && p.mag > 0.06)
    .slice(0, 5);
  if (!src.length || !(amplitude > 0)) return emptyPlan();
  const tones = src.map((p) => toneOf(p));
  if (amplitude < FARADAY_THRESHOLD) return meniscusPlan(tones, time);

  const score = clamp(consonance == null ? 1 : consonance, 0, 1);
  const turb = turbulence(score);
  const disorder = amplitude > 0.84 ? clamp((amplitude - 0.84) / 0.16, 0, 1) : 0;
  const close = closePair(tones);
  const locked = turb < 0.22 && !close;
  const built = buildWaves(tones, { turb, time, close, locked });
  const modes = tones.map((tone, i) => ({
    hz: tone.hz,
    responseHz: tone.responseHz,
    rings: tone.rings,
    m: built.family === "bessel" ? built.waves[0].m : built.family === "hex" ? 6 : 4,
    phase: built.waves[Math.min(i, built.waves.length - 1)].phase,
    mag: tone.mag,
  }));
  return {
    modes,
    waves: built.waves,
    family: built.family,
    turb,
    disorder,
    faraday: true,
    meniscus: false,
    beatHz: close ? Math.abs(tones[0].hz - tones[1].hz) : 0,
    gain: 1,
  };
}

export function patternLabel(plan) {
  if (plan && plan.caption && !(plan.disorder > 0.5)) return plan.caption;
  if (!plan || plan.meniscus) return plan && plan.meniscus ? "Meniscus" : "Still";
  if (!plan.modes.length && !(plan.waves && plan.waves.length)) return "Still";
  if (plan.disorder > 0.5) return "Breaking up";
  const n = Math.max(1, Math.round(plan.modes[0] ? plan.modes[0].rings : 1));
  if (plan.family === "quasiperiodic" || plan.turb > 0.34) return "Quasi-periodic";
  if (plan.family === "hex") return `hexagons · ${n} waves`;
  if (plan.family === "superlattice") return `superlattice · ${n} waves`;
  if (plan.family === "beat") return `beating squares · ${n} waves`;
  if (plan.family === "bessel") {
    const m = plan.modes[0].m;
    return `${m}-fold · ${n} nodal ring${n === 1 ? "" : "s"}`;
  }
  return `squares · ${n} waves`;
}

/** Height of the planned surface. nx, ny are fractions of the dish radius. */
export function surfaceHeight(plan, nx, ny, time = 0) {
  if (!plan || !plan.waves || !plan.waves.length) return 0;
  const r2 = nx * nx + ny * ny;
  if (r2 > 1) return 0;
  let h = 0;
  const measured = plan.family === "measured";
  const weight = measured ? 1 : (plan.waves.reduce((sum, wave) => sum + wave.mag, 0) || 1);
  for (let i = 0; i < plan.waves.length; i += 1) h += waveHeight(plan.waves[i], nx, ny);
  if (!measured) h /= weight;
  if (plan.beatHz > 0.3 && (plan.family === "beat" || plan.family === "drift" || measured)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * plan.beatHz * Math.PI * 2);
    h *= 0.45 + 0.55 * pulse;
  }
  if (plan.family === "beat" && plan.beatHz > 0.3) {
    const ka = plan.waves[0].ka;
    h += 0.22 * Math.sin(nx * ka * 0.47 + time * 1.4) * Math.cos(ny * ka * 0.13 - time * 0.6);
  }
  if (!measured && plan.turb > 0.22) {
    const t = plan.turb;
    h += t * 0.28 * Math.sin(nx * 9.5 + time * 1.3) * Math.sin(ny * 8.2 - time * 0.9);
  }
  if (plan.disorder > 0) {
    const d = plan.disorder;
    h += d * 0.85 * Math.sin(nx * 14 + time * 2.6) * Math.sin(ny * 11 - time * 2.1);
    h += d * 0.45 * Math.sin(nx * 22 - ny * 17 + time * 4.2);
  }
  return h;
}

function emptyPlan() {
  return {
    modes: [],
    waves: [],
    family: "silent",
    turb: 0,
    disorder: 0,
    faraday: false,
    meniscus: false,
    beatHz: 0,
    gain: 0,
  };
}

function meniscusPlan(tones, time) {
  const drive = tones[0];
  const ka = dispersionK(drive.hz) * DISH_RADIUS_M;
  return {
    modes: [],
    waves: [{
      family: "meniscus",
      ka,
      mag: 0.22,
      phase: time * 1.4,
      angle: 0,
      m: 0,
    }],
    family: "meniscus",
    turb: 0,
    disorder: 0,
    faraday: false,
    meniscus: true,
    beatHz: 0,
    gain: 0.32,
  };
}

function toneOf(peak) {
  const responseHz = responseFrequency(peak.hz);
  const k = dispersionK(responseHz);
  const ka = k * DISH_RADIUS_M;
  return {
    hz: peak.hz,
    mag: peak.mag,
    responseHz,
    k,
    ka,
    rings: ka / Math.PI,
  };
}

function buildWaves(tones, opts) {
  const primary = tones[0];
  if (tones.length === 1 && primary.rings < FEW_WAVES) {
    const mode = nearestMode(primary.k);
    return {
      family: "bessel",
      waves: [{
        family: "bessel",
        ka: mode.z,
        mag: primary.mag,
        phase: 0,
        angle: 0,
        m: mode.m,
      }],
    };
  }
  if (opts.locked && hasOctave(tones)) {
    const base = tones.reduce((best, tone) => (tone.ka < best.ka ? tone : best));
    return {
      family: "hex",
      waves: [{ family: "hex", ka: base.ka, mag: 1, phase: 0, angle: 0, m: 6 }],
    };
  }
  const sameK = tones.every((tone) => Math.abs(tone.ka - tones[0].ka) < 0.5);
  const family = tones.length === 1 || (opts.locked && sameK)
    ? "squares"
    : opts.close
      ? "beat"
      : opts.locked
        ? "superlattice"
        : "quasiperiodic";
  const waves = tones.map((tone, i) => {
    let angle = 0;
    let phase = 0;
    if (opts.close && i > 0) {
      angle = 0.22;
      phase = opts.time * 0.8;
    } else if (!opts.locked) {
      phase = opts.time * (0.75 + i * 0.4);
      angle = 0.15 + i * (0.72 + opts.turb * 0.38);
      return { family: "stripe", ka: tone.ka, mag: tone.mag, phase, angle, m: 1 };
    }
    return { family: "square", ka: tone.ka, mag: tone.mag, phase, angle, m: 4 };
  });
  return { family, waves };
}

function waveHeight(wave, nx, ny) {
  if (wave.family === "meniscus") {
    const r = Math.hypot(nx, ny);
    return wave.mag * Math.exp(-3.4 * (1 - r)) * Math.cos(wave.ka * (1 - r) + wave.phase);
  }
  if (wave.family === "spectrum") {
    const radius = Math.hypot(nx, ny);
    const theta = Math.atan2(ny, nx);
    const phase = wave.phase || 0;
    const radialPhase = wave.ka * radius + (wave.drift ? phase : 0);
    const spacing = (2 * Math.PI) / Math.max(wave.ka, 1e-6);
    const pixel = 2 / 304;
    const target = Math.max(spacing * 0.16, pixel * 1.2);
    const delta = Math.min(1.15, (Math.PI * target) / spacing);
    const power = Math.log(0.5) / Math.log(Math.max(0.08, Math.cos(delta)));
    const ridge = Math.pow(Math.max(0, Math.cos(radialPhase)), Math.min(40, Math.max(1, power)));
    const angled = wave.fold > 1 || wave.drift;
    const sector = angled ? Math.pow(Math.max(0, Math.cos(wave.fold * theta + phase)), 8) : 1;
    return wave.mag * ridge * sector;
  }
  if (wave.family === "bessel") {
    const r = Math.hypot(nx, ny);
    const th = Math.atan2(ny, nx);
    return wave.mag * 3.4 * besselJ(wave.m, wave.ka * Math.min(r, 1)) * Math.cos(wave.m * th + wave.phase);
  }
  const c = Math.cos(wave.angle);
  const s = Math.sin(wave.angle);
  const x = nx * c + ny * s;
  const y = -nx * s + ny * c;
  const visc = 1 / (1 + (wave.ka / 460) ** 2);
  if (wave.family === "hex") {
    const k = wave.ka;
    return wave.mag * visc * (
      Math.cos(k * x + wave.phase)
      + Math.cos(k * (-0.5 * x + 0.86602540378 * y) + wave.phase)
      + Math.cos(k * (-0.5 * x - 0.86602540378 * y) + wave.phase)
    );
  }
  if (wave.family === "stripe") return wave.mag * visc * Math.cos(wave.ka * x + wave.phase);
  return wave.mag * visc * (
    Math.cos(wave.ka * x + wave.phase) + Math.cos(wave.ka * y + wave.phase)
  );
}

function closePair(tones) {
  if (tones.length !== 2) return false;
  const delta = Math.abs(tones[0].hz - tones[1].hz);
  if (delta < 0.8 || delta > 30) return false;
  const ratio = Math.max(tones[0].hz, tones[1].hz) / Math.min(tones[0].hz, tones[1].hz);
  return ratio < 1.1;
}

function hasOctave(tones) {
  for (let i = 0; i < tones.length; i += 1) {
    for (let j = i + 1; j < tones.length; j += 1) {
      const ratio = Math.max(tones[i].hz, tones[j].hz) / Math.min(tones[i].hz, tones[j].hz);
      const cents = Math.abs(1200 * Math.log2(ratio / 2));
      if (cents < 25) return true;
    }
  }
  return false;
}

function nearestMode(k) {
  const target = k * DISH_RADIUS_M;
  let best = JP_ZEROS[0];
  let bestErr = Math.abs(best.z - target);
  for (let i = 1; i < JP_ZEROS.length; i += 1) {
    const err = Math.abs(JP_ZEROS[i].z - target) * (1 + 0.015 * JP_ZEROS[i].m);
    if (err < bestErr) {
      best = JP_ZEROS[i];
      bestErr = err;
    }
  }
  return best;
}

const JP_ZEROS = buildJpZeros();

function buildJpZeros() {
  const found = [];
  for (let m = 0; m <= 6; m += 1) {
    let x = m === 0 ? 0.5 : 0.2;
    let prev = besselJp(m, x);
    let guard = 0;
    while (found.filter((item) => item.m === m).length < 6 && x < 40 && guard < 4000) {
      guard += 1;
      const step = 0.04;
      const y = besselJp(m, x + step);
      if (prev === 0 || prev * y < 0) {
        let lo = x;
        let hi = x + step;
        for (let n = 0; n < 28; n += 1) {
          const mid = (lo + hi) / 2;
          if (besselJp(m, lo) * besselJp(m, mid) <= 0) hi = mid;
          else lo = mid;
        }
        const z = (lo + hi) / 2;
        const last = found.length ? found[found.length - 1] : null;
        if (!last || last.m !== m || z - last.z > 0.3) found.push({ m, n: found.filter((item) => item.m === m).length + 1, z });
      }
      x += step;
      prev = y;
    }
  }
  return found;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
