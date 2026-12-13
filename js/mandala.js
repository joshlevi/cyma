import { dispersionK, responseFrequency, DISH_RADIUS_M, planModes } from "./physics.js";

/**
 * Mandala geometry is read from the measured partials.
 * No pitch buckets, no ring ceiling, no rescaling that flattens a spectrum.
 * Each partial keeps its own wavelength and its own magnitude.
 */

const SIMPLE = [
  [2, 1],
  [3, 2],
  [4, 3],
  [5, 4],
  [6, 5],
  [5, 3],
  [8, 5],
  [3, 1],
  [4, 1],
  [5, 1],
  [6, 1],
  [8, 1],
];

export function planMandala(peaks, amplitude, consonance, time) {
  const base = planModes(peaks, amplitude, consonance, time);
  if (!base.faraday) return base;
  const list = (peaks || [])
    .filter((peak) => peak && peak.hz > 3 && peak.mag > 0)
    .slice()
    .sort((a, b) => b.mag - a.mag);
  if (!list.length) return base;
  const f0 = fundamentalOf(list);
  const layers = list.map((peak) => layerFor(peak, f0, time));
  const depth = layers.length;
  const ratios = layers
    .filter((layer) => layer.ratio)
    .map((layer) => layer.ratio);
  const folds = [...new Set(layers.map((layer) => layer.fold))];
  const beatHz = layers.reduce((best, layer) => {
    if (!(layer.beat > 0.35)) return best;
    return best === 0 || layer.beat < best ? layer.beat : best;
  }, 0);
  const waves = layers.map((layer) => ({
    family: "spectrum",
    hz: layer.hz,
    ka: layer.ka,
    fold: layer.fold,
    mag: layer.mag,
    phase: layer.phase,
    drift: !layer.locked,
    beat: layer.beat,
    m: layer.fold,
  }));
  const f0Text = formatHz(f0);
  const ratioText = ratios.length ? ratios.join(" ") : "1:1";
  const caption = `${f0Text} Hz · depth ${depth} · ${folds.join(",")} fold`;
  return {
    ...base,
    waves,
    family: "measured",
    disorder: 0,
    beatHz: beatHz > 0.35 && beatHz < 16 ? beatHz : 0,
    caption,
    measure: {
      f0,
      depth,
      folds,
      ratios,
      partials: layers.map((layer) => ({
        hz: layer.hz,
        mag: layer.mag,
        fold: layer.fold,
        rings: layer.rings,
        ratio: layer.ratio || `${layer.fold}:1`,
        locked: layer.locked,
      })),
      text: `${f0Text} Hz · partials ${layers.map((layer) => formatHz(layer.hz)).join(", ")} · ${ratioText} · folds ${folds.join(",")} · depth ${depth}`,
    },
    modes: layers.map((layer) => ({
      hz: layer.hz,
      responseHz: layer.responseHz,
      rings: layer.rings,
      m: layer.fold,
      phase: layer.phase,
      mag: layer.mag,
    })),
  };
}

/** Radial crest spacing, in fractions of the dish radius, at this drive frequency. */
export function radialSpacing(hz) {
  const ka = dispersionK(responseFrequency(hz)) * DISH_RADIUS_M;
  return (2 * Math.PI) / ka;
}

function fundamentalOf(list) {
  const peak = Math.max(...list.map((item) => item.mag));
  const strong = list.filter((item) => item.mag >= peak * 0.2);
  return Math.min(...(strong.length ? strong : list).map((item) => item.hz));
}

function layerFor(peak, f0, time) {
  const hz = peak.hz;
  const responseHz = responseFrequency(hz);
  const ka = dispersionK(responseHz) * DISH_RADIUS_M;
  const rings = ka / (2 * Math.PI);
  const ratio = hz / f0;
  const nearest = Math.max(1, Math.round(ratio));
  const residual = Math.abs(hz - nearest * f0);
  const centsOff = Math.abs(1200 * Math.log2(hz / (nearest * f0)));
  const harmonic = centsOff < 35;
  const simple = harmonic ? null : matchSimple(ratio);
  const locked = harmonic || !!simple;
  const fold = harmonic ? nearest : simple ? simple.p : nearest;
  const beat = locked ? 0 : residual;
  const phase = locked ? 0 : residual * time * Math.PI * 2 + ratio * 1.3;
  return {
    hz,
    mag: peak.mag,
    responseHz,
    ka,
    rings,
    fold,
    locked,
    beat,
    phase,
    ratio: harmonic ? `${nearest}:1` : simple ? `${simple.p}:${simple.q}` : "",
  };
}

function matchSimple(ratio) {
  let best = null;
  for (const [p, q] of SIMPLE) {
    const cents = Math.abs(1200 * Math.log2(ratio / (p / q)));
    if (cents > 18) continue;
    if (!best || cents < best.cents) best = { p, q, cents };
  }
  return best;
}

function formatHz(hz) {
  const rounded = Math.round(hz * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

