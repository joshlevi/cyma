/**
 * Sung syllables at traditional pitch associations.
 *
 * These pairings are customary, not measurements of a body or a dish.
 * Sources are noted on each chant.
 *
 * A voiced syllable is a harmonic stack. The water is driven at the stated
 * pitch and its harmonics. When that pitch sits above a comfortable drone
 * (about 560 Hz), the voice sounds an octave lower so the vowel still
 * reads as a voice, and the dish still uses the stated pitch.
 */

export const OM_PERIOD = 8;

/** Male-range vowel formants, Hz. Bandwidths are the filter Q targets. */
const VOWELS = {
  a: { f1: 730, f2: 1090, f3: 2440, q: 6, nasal: 0, open: 1 },
  u: { f1: 320, f2: 870, f3: 2240, q: 8, nasal: 0.15, open: 0.72 },
  m: { f1: 250, f2: 1000, f3: 2100, q: 11, nasal: 1, open: 0.28 },
};

export const CHANTS = [
  {
    id: "om-136",
    name: "Om",
    hz: 136.1,
    vowel: "aum",
    detail: "Cosmic",
    sample: "assets/audio/monk-om.mp3",
    sampleHz: 90,
    source: "Hans Cousto, The Cosmic Octave: the Earth-year tone, an audible octave of Earth's orbit, about 136.10 Hz, near C#. Often called the cosmic Om.",
  },
  {
    id: "om-432",
    name: "Om",
    hz: 432,
    vowel: "aum",
    detail: "432",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "A modern pairing of Om with the 432 Hz tuning. Not a classical mantra pitch.",
  },
  {
    id: "lam",
    name: "Lam",
    hz: 396,
    vowel: "ah",
    detail: "Root",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "Bija Lam for Muladhara is classical (sat-cakra teachings). Pairing it with solfeggio 396 Hz is a late-20th-century sound-healing map (Puleo / Horowitz list, later laid on the chakras).",
  },
  {
    id: "vam",
    name: "Vam",
    hz: 417,
    vowel: "ah",
    detail: "Sacral",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "Bija Vam for Svadhisthana is classical. The 417 Hz pairing is the same modern solfeggio-to-chakra map.",
  },
  {
    id: "ram",
    name: "Ram",
    hz: 528,
    vowel: "ah",
    detail: "Solar",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "Bija Ram for Manipura is classical. 528 Hz is the solfeggio 'MI' tone in that modern map, also called a heart tone in other charts.",
  },
  {
    id: "yam",
    name: "Yam",
    hz: 639,
    vowel: "ah",
    detail: "Heart",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "Bija Yam for Anahata is classical. 639 Hz is the solfeggio step commonly placed on the heart in the same modern map.",
  },
  {
    id: "ham",
    name: "Ham",
    hz: 741,
    vowel: "ah",
    detail: "Throat",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "Bija Ham for Vishuddha is classical. 741 Hz is the solfeggio step commonly placed on the throat.",
  },
  {
    id: "om-ajna",
    name: "Om",
    hz: 852,
    vowel: "aum",
    detail: "Brow",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "Om as the Ajna bija is classical. 852 Hz is the solfeggio step commonly placed on the brow.",
  },
  {
    id: "ah",
    name: "Ah",
    hz: 528,
    vowel: "ah",
    detail: "Heart",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "The open Ah is widely sung as a heart syllable at the 528 Hz solfeggio tone in contemporary practice.",
  },
  {
    id: "hu",
    name: "Hu",
    hz: 432,
    vowel: "u",
    detail: "Sufi",
    sample: "assets/audio/human-aum-528.mp3",
    sampleHz: 129,
    source: "Hu is the Sufi zikr of the divine name. It has no single classical pitch. 432 Hz is one widespread modern pairing; others use 528 Hz.",
  },
];

export function chantById(id) {
  return CHANTS.find((chant) => chant.id === id) || null;
}

/**
 * Fold a stated association into a natural adult male chant register.
 * The dish still uses the stated frequency and its harmonics.
 */
export function voiceHz(hz) {
  let sounding = hz;
  let octaves = 0;
  while (sounding > 200) {
    sounding /= 2;
    octaves += 1;
  }
  return { sounding, octaves };
}

/** Weights of A, U, and the nasal M across one Om cycle. */
export function omBlend(time) {
  const period = OM_PERIOD;
  const x = ((time % period) + period) % period;
  const a = windowWeight(x, 0, 0.05, 2.2, 3.3);
  const u = windowWeight(x, 2.2, 3.3, 5.2, 6.4);
  const m = windowWeight(x, 5.2, 6.4, period, period + 0.2);
  const sum = a + u + m || 1;
  return { a: a / sum, u: u / sum, m: m / sum };
}

export function vowelShape(kind, time) {
  if (kind === "aum") return mixVowels(omBlend(time));
  if (kind === "u") return { ...VOWELS.u };
  return { ...VOWELS.a };
}

/** Harmonic stack at the stated pitch, colored by the vowel. */
export function chantPartials(chant, time) {
  const shape = vowelShape(chant.vowel, time);
  const peaks = [];
  for (let n = 1; n <= 6; n += 1) {
    const hz = chant.hz * n;
    const formant = formantWeight(hz, shape);
    const mag = (1 / n) * (0.35 + 0.65 * formant) * (shape.open + (1 - shape.open) * (n === 1 ? 1 : 0.35));
    peaks.push({ hz, mag });
  }
  const peak = Math.max(...peaks.map((item) => item.mag), 1e-6);
  return peaks.map((item) => ({ hz: item.hz, mag: item.mag / peak }));
}

function mixVowels(blend) {
  const out = { f1: 0, f2: 0, f3: 0, q: 0, nasal: 0, open: 0 };
  const parts = [["a", blend.a], ["u", blend.u], ["m", blend.m]];
  for (const [name, weight] of parts) {
    const vowel = VOWELS[name];
    out.f1 += vowel.f1 * weight;
    out.f2 += vowel.f2 * weight;
    out.f3 += vowel.f3 * weight;
    out.q += vowel.q * weight;
    out.nasal += vowel.nasal * weight;
    out.open += vowel.open * weight;
  }
  return out;
}

function formantWeight(hz, shape) {
  const centers = [shape.f1, shape.f2, shape.f3];
  let best = 0;
  for (const center of centers) {
    const width = Math.max(80, center / shape.q);
    const x = (hz - center) / width;
    best = Math.max(best, Math.exp(-0.5 * x * x));
  }
  return best * (1 - 0.45 * shape.nasal) + (shape.nasal > 0.5 && hz < 400 ? 0.35 : 0);
}

function windowWeight(x, riseStart, riseEnd, fallStart = Infinity, fallEnd = Infinity) {
  if (x < riseStart || x > fallEnd) return 0;
  if (x < riseEnd) return (x - riseStart) / Math.max(1e-6, riseEnd - riseStart);
  if (x > fallStart) return 1 - (x - fallStart) / Math.max(1e-6, fallEnd - fallStart);
  return 1;
}
