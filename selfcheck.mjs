import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { consonance } from "./js/consonance.js";
import { displayRings, dispersionK, micPatternLevel, planModes } from "./js/physics.js";
import { analyzeBuffer } from "./js/analyze.js";
import { chooseFundamental, collectPeaks, magnitudeDb, noiseFloor, yinPitch } from "./js/pitch.js";
import { CHANTS, chantById, chantPartials, omBlend, voiceHz } from "./js/chants.js";
import { beatBand } from "./js/harmony.js";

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
assert.equal(stable.turb, 0);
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

const expectedHz = {
  "om-136": 136.1,
  "om-432": 432,
  lam: 396,
  vam: 417,
  ram: 528,
  yam: 639,
  ham: 741,
  "om-ajna": 852,
  ah: 528,
  hu: 432,
};
for (const chant of CHANTS) {
  assert.equal(chant.hz, expectedHz[chant.id], chant.id);
  assert.ok(chant.source && chant.source.length > 20, chant.id);
  const partials = chantPartials(chant, 1);
  assert.ok(Math.abs(partials[0].hz - chant.hz) < 0.001, `${chant.id} partial ${partials[0].hz}`);
  assert.ok(partials[1].hz > partials[0].hz);
}
assert.equal(voiceHz(528).sounding, 132);
assert.equal(voiceHz(136.1).octaves, 0);
assert.ok(Math.abs(voiceHz(639).sounding - 159.75) < 0.01);
assert.equal(voiceHz(741).octaves, 2);
assert.equal(voiceHz(852).octaves, 3);
const early = omBlend(1);
const mid = omBlend(4);
const late = omBlend(7);
assert.ok(early.a > early.u && early.a > early.m, JSON.stringify(early));
assert.ok(mid.u > mid.a && mid.u > mid.m, JSON.stringify(mid));
assert.ok(late.m > late.u && late.m > late.a, JSON.stringify(late));
for (const file of ["human-aum-528.mp3.analysis.json", "monk-om.mp3.analysis.json"]) {
  const analysis = JSON.parse(readFileSync(new URL(`./assets/audio/${file}`, import.meta.url), "utf8"));
  assert.equal(analysis.version, 1);
  assert.equal(analysis.hopSeconds, 0.05);
  assert.ok(analysis.referenceRms > 0);
  assert.ok(analysis.frames.length > 800);
  assert.ok(analysis.frames.some((frame) => frame[1] > 0 && frame[4].length >= 4));
}
const openOm = chantPartials(chantById("om-136"), 1);
const nasalOm = chantPartials(chantById("om-136"), 7);
assert.notEqual(openOm[2].mag.toFixed(3), nasalOm[2].mag.toFixed(3));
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
