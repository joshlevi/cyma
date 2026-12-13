import assert from "node:assert/strict";
import { consonance, roughness, turbulence } from "./js/consonance.js";
import { displayRings, dispersionK, micPatternLevel, planModes } from "./js/physics.js";
import { analyzeBuffer } from "./js/analyze.js";
import { partialFrequency } from "./js/piano.js";
import { chooseFundamental, collectPeaks, magnitudeDb, noiseFloor, yinPitch } from "./js/pitch.js";
import { beatBand, diatonicChords, modeById, qualityById, voicingFromKey } from "./js/harmony.js";

const tone = consonance([{ hz: 440, mag: 1 }]);
const fifth = consonance([{ hz: 440, mag: 1 }, { hz: 660, mag: 1 }]);
const fourth = consonance([{ hz: 440, mag: 1 }, { hz: 440 * 4 / 3, mag: 1 }]);
const third = consonance([{ hz: 440, mag: 1 }, { hz: 550, mag: 1 }]);
const octave = consonance([{ hz: 440, mag: 1 }, { hz: 880, mag: 1 }]);
const sixth = consonance([{ hz: 200, mag: 1 }, { hz: 240, mag: 1 }]);
const tritone = consonance([{ hz: 440, mag: 1 }, { hz: 622, mag: 1 }]);
const semitone = consonance([{ hz: 440, mag: 1 }, { hz: 466, mag: 1 }]);
const series = consonance([
  { hz: 220, mag: 1 },
  { hz: 440, mag: 0.5 },
  { hz: 660, mag: 0.33 },
  { hz: 880, mag: 0.25 },
]);

assert.equal(tone, 1);
assert.equal(series, 1);
assert.ok(fifth > 0.8, `fifth ${fifth}`);
assert.ok(fourth > 0.8, `fourth ${fourth}`);
assert.ok(third > 0.8, `third ${third}`);
assert.ok(octave > 0.8, `octave ${octave}`);
assert.ok(sixth > 0.8, `sixth ${sixth}`);
assert.ok(tritone < 0.45, `tritone ${tritone}`);
assert.ok(semitone < 0.45, `semitone ${semitone}`);

assert.ok(dispersionK(400) > dispersionK(100));
assert.ok(displayRings(20) > displayRings(4));
assert.ok(displayRings(100) > displayRings(20));
assert.ok(displayRings(264) > displayRings(100));
assert.ok(displayRings(500) > displayRings(264));

const quiet = planModes([{ hz: 528, mag: 1 }], 0.05, 1, 0);
assert.equal(quiet.modes.length, 0);
assert.equal(quiet.faraday, false);

const stable = planModes([{ hz: 440, mag: 1 }, { hz: 660, mag: 1 }], 0.6, fifth, 0.4);
assert.ok(stable.turb < 0.15, `fifth turb ${stable.turb}`);
assert.equal(stable.faraday, true);
assert.ok(stable.modes.every((mode) => mode.phase === 0));
assert.ok(stable.modes[0].responseHz === 220);
assert.ok(stable.modes[1].rings > stable.modes[0].rings);

const messyA = planModes([{ hz: 440, mag: 1 }, { hz: 622, mag: 1 }], 0.6, tritone, 0);
const messyB = planModes([{ hz: 440, mag: 1 }, { hz: 622, mag: 1 }], 0.6, tritone, 1.4);
assert.ok(messyA.turb > 0.5, `turb ${messyA.turb}`);
assert.notEqual(messyA.modes[0].phase, messyB.modes[0].phase);

const rate = 44100;
const n = rate * 2;
const sine = new Float32Array(n);
for (let i = 0; i < n; i += 1) {
  const t = i / rate;
  const env = 0.35 + 0.3 * Math.sin(2 * Math.PI * 10 * t);
  sine[i] = env * Math.sin(2 * Math.PI * 220 * t);
}
const summary = analyzeBuffer({
  sampleRate: rate,
  length: n,
  numberOfChannels: 1,
  getChannelData: () => sine,
});
assert.ok(Math.abs(summary.dominant[0].hz - 220) < 4, JSON.stringify(summary.dominant));
assert.ok(summary.centroid < 500, `centroid ${summary.centroid}`);
assert.equal(summary.harmonic, "Mostly harmonic");
assert.ok(summary.loudness.dbfs < 0);
assert.ok(summary.modulation.some((band) => band.name === "Alpha"), JSON.stringify(summary.modulation));

const noise = new Float32Array(rate);
for (let i = 0; i < noise.length; i += 1) noise[i] = Math.random() * 2 - 1;
const noisy = analyzeBuffer({
  sampleRate: rate,
  length: noise.length,
  numberOfChannels: 1,
  getChannelData: () => noise,
});
assert.ok(noisy.centroid > 1500, `noise centroid ${noisy.centroid}`);
assert.notEqual(noisy.harmonic, "Mostly harmonic");

const stretched = partialFrequency(440, 2);
assert.ok(stretched > 880 && stretched < 890, `stretch ${stretched}`);
assert.deepEqual(voicingFromKey(0, "maj7"), [0, 4, 7, 11]);
assert.deepEqual(voicingFromKey(0, "dom7"), [0, 4, 7, 10]);
assert.deepEqual(voicingFromKey(0, "min7"), [0, 3, 7, 10]);
assert.deepEqual(voicingFromKey(0, "halfdim"), [0, 3, 6, 10]);
assert.equal(qualityById("single").intervals.length, 1);

const ionian = diatonicChords(modeById("ionian"), 0).map((chord) => chord.quality);
assert.deepEqual(ionian, ["maj7", "min7", "min7", "maj7", "dom7", "min7", "halfdim"]);
assert.equal(beatBand(2), "Delta");
assert.equal(beatBand(6), "Theta");
assert.equal(beatBand(10), "Alpha");
assert.equal(beatBand(15), "Beta");
assert.equal(beatBand(40), "Gamma");
assert.equal(micPatternLevel(0.02), 0);
assert.ok(micPatternLevel(0.08) >= 0.22);
assert.ok(micPatternLevel(0.8) > micPatternLevel(0.08));

const major = consonance([{ hz: 261.63, mag: 1 }, { hz: 329.63, mag: 1 }, { hz: 392, mag: 1 }]);
const clash = consonance([{ hz: 261.63, mag: 1 }, { hz: 369.99, mag: 1 }]);
assert.ok(major > 0.75, `major triad ${major}`);
assert.ok(clash < major, `tritone ${clash} vs major ${major}`);

function pairRough(ratio) {
  return roughness([{ hz: 440, mag: 1 }, { hz: 440 * ratio, mag: 1 }]);
}
const unison = roughness([{ hz: 440, mag: 1 }]);
const octaveRough = pairRough(2);
const fifthRough = pairRough(3 / 2);
const majorThird = pairRough(5 / 4);
const tritoneRough = pairRough(2 ** (6 / 12));
const minorSecond = pairRough(2 ** (1 / 12));
const noisyRough = roughness([
  { hz: 180, mag: 1 },
  { hz: 230, mag: 0.8 },
  { hz: 310, mag: 0.7 },
  { hz: 470, mag: 0.6 },
  { hz: 690, mag: 0.5 },
]);
assert.ok(unison < octaveRough, `unison ${unison} octave ${octaveRough}`);
assert.ok(octaveRough < fifthRough, `octave ${octaveRough} fifth ${fifthRough}`);
assert.ok(fifthRough < majorThird, `fifth ${fifthRough} third ${majorThird}`);
assert.ok(majorThird < tritoneRough, `third ${majorThird} tritone ${tritoneRough}`);
assert.ok(majorThird < minorSecond, `third ${majorThird} m2 ${minorSecond}`);
assert.ok(unison < noisyRough, `tone ${unison} noise ${noisyRough}`);
assert.ok(turbulence(1 - fifthRough) < 0.2, `fifth turb ${turbulence(1 - fifthRough)}`);
assert.ok(turbulence(1 - tritoneRough) > 0.55, `tritone turb ${turbulence(1 - tritoneRough)}`);

const pitchN = 4096;
const pitchDiff = new Float32Array(pitchN);
const pitchErrors = {};
for (const freq of [110, 220.5, 440, 1000]) {
  const samples = new Float32Array(pitchN);
  for (let i = 0; i < pitchN; i += 1) samples[i] = Math.sin((2 * Math.PI * freq * i) / rate);
  const yin = yinPitch(samples, rate, pitchDiff, pitchN - 2048, 2048);
  const db = magnitudeDb(samples);
  const binHz = rate / pitchN;
  const found = Array.from({ length: 6 }, () => ({ hz: 0, db: -Infinity, mag: 0 }));
  const count = collectPeaks(db, binHz, found, noiseFloor(db, binHz, new Float32Array(1024)));
  const hz = chooseFundamental(yin.hz, yin.clarity, found, count, db, binHz);
  const err = Math.abs(hz - freq);
  pitchErrors[freq] = Number(err.toFixed(3));
  assert.ok(err <= 0.5, `${freq} Hz estimated as ${hz} (err ${err})`);
}
const chord = new Float32Array(pitchN);
for (let i = 0; i < pitchN; i += 1) {
  const t = i / rate;
  chord[i] = 0.5 * Math.sin(2 * Math.PI * 440 * t) + 0.45 * Math.sin(2 * Math.PI * 554.37 * t);
}
const chordDb = magnitudeDb(chord);
const chordBin = rate / pitchN;
const chordPeaks = Array.from({ length: 6 }, () => ({ hz: 0, db: -Infinity, mag: 0 }));
const chordCount = collectPeaks(chordDb, chordBin, chordPeaks, noiseFloor(chordDb, chordBin, new Float32Array(1024)));
const chordHz = chooseFundamental(yinPitch(chord, rate, pitchDiff, pitchN - 2048, 2048).hz, 1, chordPeaks, chordCount, chordDb, chordBin);
assert.ok(Math.abs(chordHz - 440) < 1.5, `chord fundamental ${chordHz}`);
assert.ok(chordPeaks.some((peak) => Math.abs(peak.hz - 554.37) < 1.5), JSON.stringify(chordPeaks.slice(0, chordCount)));
const hiss = new Float32Array(pitchN);
for (let i = 0; i < pitchN; i += 1) hiss[i] = Math.random() * 2 - 1;
const hissYin = yinPitch(hiss, rate, pitchDiff, pitchN - 2048, 2048);
assert.equal(hissYin.hz, 0);

console.log("selfcheck ok", {
  pitchErrors,
  fifth: fifth.toFixed(3),
  tritone: tritone.toFixed(3),
  semitone: semitone.toFixed(3),
  rings: [4, 20, 100, 264, 500].map((f) => [f, displayRings(f).toFixed(2)]),
  alpha: summary.modulation,
});
