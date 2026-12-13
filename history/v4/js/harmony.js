/** Chord qualities and church modes for the keyboard. */

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export const CHORD_QUALITIES = [
  { id: "single", name: "Single", subtitle: "One note", intervals: [0] },
  { id: "maj7", name: "Major Major", subtitle: "Major 7th", intervals: [0, 4, 7, 11] },
  { id: "dom7", name: "Major Minor", subtitle: "Dominant 7th", intervals: [0, 4, 7, 10] },
  { id: "min7", name: "Minor Minor", subtitle: "Minor 7th", intervals: [0, 3, 7, 10] },
  { id: "halfdim", name: "Diminished Minor", subtitle: "Half-diminished", intervals: [0, 3, 6, 10] },
];

export const CHURCH_MODES = [
  { id: "ionian", name: "Ionian", subtitle: "Major scale", steps: [0, 2, 4, 5, 7, 9, 11] },
  { id: "dorian", name: "Dorian", subtitle: "Dorian mode", steps: [0, 2, 3, 5, 7, 9, 10] },
  { id: "phrygian", name: "Phrygian", subtitle: "Phrygian mode", steps: [0, 1, 3, 5, 7, 8, 10] },
  { id: "lydian", name: "Lydian", subtitle: "Lydian mode", steps: [0, 2, 4, 6, 7, 9, 11] },
  { id: "mixolydian", name: "Mixolydian", subtitle: "Mixolydian mode", steps: [0, 2, 4, 5, 7, 9, 10] },
  { id: "aeolian", name: "Aeolian", subtitle: "Natural minor", steps: [0, 2, 3, 5, 7, 8, 10] },
  { id: "locrian", name: "Locrian", subtitle: "Locrian mode", steps: [0, 1, 3, 5, 6, 8, 10] },
];

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

export function qualityById(id) {
  return CHORD_QUALITIES.find((item) => item.id === id) || CHORD_QUALITIES[0];
}

export function modeById(id) {
  return CHURCH_MODES.find((item) => item.id === id) || null;
}

export function pitchClass(semi) {
  return ((semi % 12) + 12) % 12;
}

/** Semitone offsets from a pressed key. Single notes stay put; seventh qualities stack up. */
export function voicingFromKey(semi, qualityId) {
  const quality = qualityById(qualityId);
  return quality.intervals.map((interval) => semi + interval);
}

export function scalePitchClasses(mode, rootPc) {
  return mode.steps.map((step) => pitchClass(rootPc + step));
}

export function inScale(semi, mode, rootPc) {
  const scale = new Set(scalePitchClasses(mode, rootPc));
  return scale.has(pitchClass(semi));
}

/**
 * Seventh chord built on each scale degree by stacking thirds inside the mode.
 * Intervals are measured upward from that degree.
 */
export function diatonicChords(mode, rootPc) {
  const scale = mode.steps.map((step) => pitchClass(rootPc + step));
  return scale.map((root, degree) => {
    const tones = [0, 2, 4, 6].map((skip) => scale[(degree + skip) % 7]);
    const intervals = tones.map((tone) => (tone - root + 12) % 12);
    const quality = qualityFromIntervals(intervals);
    return {
      degree,
      numeral: numeralFor(degree, quality),
      rootPc: root,
      intervals,
      quality,
      subtitle: qualityLabel(quality),
    };
  });
}

/** Place a diatonic chord in the current octave, starting on the visible root. */
export function diatonicVoicing(chord, octaveBaseSemi = 0) {
  const start = octaveBaseSemi + chord.rootPc;
  return chord.intervals.map((interval) => start + interval);
}

export function noteLabel(semi) {
  return NOTE_NAMES[pitchClass(semi)];
}

/** Named band for a binaural beat in Hz. Empty when it sits outside those bands. */
export function beatBand(hz) {
  const beat = Math.abs(hz);
  if (beat < 0.5) return "";
  if (beat < 4) return "Delta";
  if (beat < 8) return "Theta";
  if (beat < 13) return "Alpha";
  if (beat < 30) return "Beta";
  if (beat <= 80) return "Gamma";
  return "";
}

function qualityFromIntervals(intervals) {
  const key = intervals.join(",");
  if (key === "0,4,7,11") return "maj7";
  if (key === "0,4,7,10") return "dom7";
  if (key === "0,3,7,10") return "min7";
  if (key === "0,3,6,10") return "halfdim";
  if (key === "0,3,6,9") return "dim7";
  return "other";
}

function qualityLabel(quality) {
  if (quality === "maj7") return "Major 7th";
  if (quality === "dom7") return "Dominant 7th";
  if (quality === "min7") return "Minor 7th";
  if (quality === "halfdim") return "Half-diminished";
  if (quality === "dim7") return "Diminished 7th";
  return "Seventh chord";
}

function numeralFor(degree, quality) {
  const base = ROMAN[degree] || String(degree + 1);
  if (quality === "min7") return base.toLowerCase();
  if (quality === "halfdim") return `${base.toLowerCase()}ø`;
  if (quality === "dim7") return `${base.toLowerCase()}°`;
  return base;
}
