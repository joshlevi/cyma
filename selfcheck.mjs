import assert from "node:assert/strict";
import { consonance, roughness, turbulence } from "./js/consonance.js";
import { besselJp } from "./js/bessel.js";
import { planMandala, radialSpacing } from "./js/mandala.js";
import { displayRings, dispersionK, micPatternLevel, planModes, responseFrequency, surfaceHeight } from "./js/physics.js";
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

const driveCounts = [50, 100, 200, 432, 528, 1000].map((hz) => displayRings(responseFrequency(hz)));
for (let i = 1; i < driveCounts.length; i += 1) {
  assert.ok(driveCounts[i] > driveCounts[i - 1], `rings ${driveCounts}`);
}

function crestPeriod(hz) {
  const plan = planModes([{ hz, mag: 1 }], 0.6, 1, 0);
  const ka = plan.waves[0].ka;
  const expected = (2 * Math.PI) / ka;
  const steps = 6000;
  const peaks = [];
  let older = surfaceHeight(plan, 0, 0, 0);
  let prev = surfaceHeight(plan, 1 / steps, 0, 0);
  for (let i = 2; i < steps; i += 1) {
    const x = i / steps;
    const h = surfaceHeight(plan, x, 0, 0);
    if (prev >= older && prev >= h) peaks.push((i - 1) / steps);
    older = prev;
    prev = h;
  }
  const gaps = [];
  for (let i = 1; i < peaks.length; i += 1) gaps.push(peaks[i] - peaks[i - 1]);
  gaps.sort((a, b) => a - b);
  const mid = gaps[Math.floor(gaps.length / 2)] || 0;
  return { mid, expected, ratio: mid / expected, family: plan.family, waves: plan.modes[0].rings };
}

for (const hz of [50, 100, 200, 432, 528, 1000]) {
  const measured = crestPeriod(hz);
  assert.equal(measured.family, "squares", `${hz} ${measured.family}`);
  assert.ok(Math.abs(measured.ratio - 1) < 0.08, `${hz} spacing ${JSON.stringify(measured)}`);
}

function symmetry(peaks, score, time) {
  const plan = planModes(peaks, 0.6, score, time);
  const turns = [90, 60];
  let best = 0;
  for (const deg of turns) {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let xy = 0;
    let xx = 0;
    let yy = 0;
    const n = 36;
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const nx = ((x + 0.5) / n) * 1.6 - 0.8;
        const ny = ((y + 0.5) / n) * 1.6 - 0.8;
        const h = surfaceHeight(plan, nx, ny, time);
        const xr = c * nx - s * ny;
        const yr = s * nx + c * ny;
        const h2 = surfaceHeight(plan, xr, yr, time);
        xy += h * h2;
        xx += h * h;
        yy += h2 * h2;
      }
    }
    const corr = xy / Math.sqrt(xx * yy);
    if (corr > best) best = corr;
  }
  return best;
}

const root = 220;
const pair = (ratio) => [{ hz: root, mag: 1 }, { hz: root * ratio, mag: 1 }];
const fifthSym = symmetry(pair(3 / 2), fifth, 0.4);
const fourthSym = symmetry(pair(4 / 3), fourth, 0.4);
const thirdSym = symmetry(pair(5 / 4), third, 0.4);
const octaveSym = symmetry(pair(2), octave, 0.4);
const pureSym = symmetry([{ hz: 528, mag: 1 }], 1, 0.4);
const triSym = symmetry(pair(2 ** (6 / 12)), tritone, 0.4);
const secondSym = symmetry(pair(2 ** (1 / 12)), semitone, 0.4);
const triadSym = symmetry(
  [{ hz: root, mag: 1 }, { hz: root * 5 / 4, mag: 1 }, { hz: root * 3 / 2, mag: 1 }],
  major,
  0.4,
);
const clusterSym = symmetry(
  [
    { hz: root, mag: 1 },
    { hz: root * 1.07, mag: 0.8 },
    { hz: root * 1.41, mag: 0.7 },
    { hz: root * 1.73, mag: 0.6 },
  ],
  0.05,
  0.4,
);
assert.ok(pureSym > 0.9, `pure ${pureSym}`);
assert.ok(fifthSym > 0.88, `fifth sym ${fifthSym}`);
assert.ok(fourthSym > 0.88, `fourth sym ${fourthSym}`);
assert.ok(thirdSym > 0.85, `third sym ${thirdSym}`);
assert.ok(octaveSym > 0.85, `octave sym ${octaveSym}`);
assert.ok(triadSym > 0.85, `triad sym ${triadSym}`);
assert.ok(triSym < 0.55, `tritone sym ${triSym}`);
assert.ok(secondSym < fifthSym - 0.12, `m2 ${secondSym} fifth ${fifthSym}`);
assert.ok(clusterSym < 0.55, `cluster ${clusterSym}`);

const triEarly = planModes(pair(2 ** (6 / 12)), 0.6, tritone, 0.2);
const triLate = planModes(pair(2 ** (6 / 12)), 0.6, tritone, 0.9);
let drift = 0;
let hold = 0;
const fifthPlanA = planModes(pair(3 / 2), 0.6, fifth, 0.2);
const fifthPlanB = planModes(pair(3 / 2), 0.6, fifth, 0.9);
for (let i = 0; i < 40; i += 1) {
  const x = (i / 39) * 1.4 - 0.7;
  const a = surfaceHeight(triEarly, x, 0.2, 0.2);
  const b = surfaceHeight(triLate, x, 0.2, 0.9);
  drift += (a - b) ** 2;
  const c = surfaceHeight(fifthPlanA, x, 0.2, 0.2);
  const d = surfaceHeight(fifthPlanB, x, 0.2, 0.9);
  hold += (c - d) ** 2;
}
assert.ok(drift > hold * 8, `drift ${drift} hold ${hold}`);

const below = planModes([{ hz: 440, mag: 1 }], 0.08, 1, 0);
const above = planModes([{ hz: 440, mag: 1 }], 0.6, 1, 0);
const loud = planModes([{ hz: 440, mag: 1 }], 0.97, 1, 0);
assert.equal(below.faraday, false);
assert.equal(below.meniscus, true);
assert.equal(above.faraday, true);
assert.ok(above.disorder === 0, `disorder ${above.disorder}`);
assert.ok(loud.disorder > 0.6, `loud ${loud.disorder}`);
assert.ok(Math.abs(surfaceHeight(below, 0.2, 0, 0)) < Math.abs(surfaceHeight(above, 0.2, 0, 0)) * 0.5);

const low = planModes([{ hz: 8, mag: 1 }], 0.6, 1, 0);
assert.equal(low.family, "bessel");
assert.ok(Math.abs(besselJp(low.waves[0].m, low.waves[0].ka)) < 0.04, `wall slope ${besselJp(low.waves[0].m, low.waves[0].ka)}`);

const same = planModes([{ hz: 220, mag: 1 }, { hz: 220, mag: 1 }], 0.6, 1, 0);
assert.equal(same.family, "squares");
const toneMarks = [136.1, 396, 417, 432, 528, 639, 741, 852];
const spacings = toneMarks.map((hz) => radialSpacing(hz));
for (let i = 1; i < spacings.length; i += 1) {
  assert.ok(spacings[i] < spacings[i - 1], `spacing ${toneMarks[i]} ${spacings[i]} vs ${spacings[i - 1]}`);
}
function measuredGaps(hz) {
  const plan = planMandala([{ hz, mag: 1 }], 0.6, 1, 0);
  const steps = 4000;
  const peaks = [];
  let older = surfaceHeight(plan, 0, 0, 0);
  let prev = surfaceHeight(plan, 1 / steps, 0, 0);
  for (let i = 2; i < steps; i += 1) {
    const x = i / steps;
    const h = surfaceHeight(plan, x, 0, 0);
    if (prev > 0.2 && prev >= older && prev >= h) peaks.push((i - 1) / steps);
    older = prev;
    prev = h;
  }
  const gaps = [];
  for (let i = 1; i < peaks.length; i += 1) gaps.push(peaks[i] - peaks[i - 1]);
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] || 0;
}
for (const hz of [136.1, 396, 528, 852]) {
  const gap = measuredGaps(hz);
  const expect = radialSpacing(hz);
  assert.ok(Math.abs(gap / expect - 1) < 0.08, `${hz} gap ${gap} expect ${expect}`);
}
function sung(hz) {
  return [1, 0.62, 0.4, 0.28, 0.18, 0.12].map((mag, index) => ({ hz: hz * (index + 1), mag }));
}
const sine528 = planMandala([{ hz: 528, mag: 1 }], 0.6, 1, 0);
const chant528 = planMandala(sung(528), 0.6, 1, 0);
assert.equal(sine528.measure.depth, 1);
assert.equal(chant528.measure.depth, 6);
assert.ok(chant528.measure.folds.includes(2) && chant528.measure.folds.includes(6));
assert.ok(chant528.waves.every((wave) => wave.phase === 0));
function fieldOf(plan) {
  const n = 180;
  const values = [];
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const nx = ((x + 0.5) / n) * 1.6 - 0.8;
      const ny = ((y + 0.5) / n) * 1.6 - 0.8;
      values.push(surfaceHeight(plan, nx, ny, 0.4));
    }
  }
  return values;
}
function correlate(a, b) {
  let xy = 0;
  let xx = 0;
  let yy = 0;
  for (let i = 0; i < a.length; i += 1) {
    xy += a[i] * b[i];
    xx += a[i] * a[i];
    yy += b[i] * b[i];
  }
  return xy / Math.sqrt(xx * yy);
}
const sineField = fieldOf(sine528);
const chantField = fieldOf(chant528);
assert.ok(correlate(sineField, chantField) < 0.99, `sine vs chant ${correlate(sineField, chantField)}`);
assert.ok(foldEnergy(chant528, 6) > 0.01, `chant fold ${foldEnergy(chant528, 6)}`);
assert.ok(foldEnergy(sine528, 6) < 0.002, `sine fold ${foldEnergy(sine528, 6)}`);
function angularSpread(plan) {
  const samples = [];
  const r = 0.55;
  for (let i = 0; i < 64; i += 1) {
    const th = (i / 64) * Math.PI * 2;
    samples.push(surfaceHeight(plan, r * Math.cos(th), r * Math.sin(th), 0.4));
  }
  const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
  return samples.reduce((sum, v) => sum + (v - mean) ** 2, 0) / samples.length;
}
assert.ok(angularSpread(chant528) > angularSpread(sine528) * 4, "chant harmonics should break the pure rings");
function foldEnergy(plan, fold) {
  let c = 0;
  let s = 0;
  let n = 0;
  for (let ri = 2; ri < 18; ri += 1) {
    const r = ri / 20;
    for (let i = 0; i < 72; i += 1) {
      const th = (i / 72) * Math.PI * 2;
      const h = Math.max(0, surfaceHeight(plan, r * Math.cos(th), r * Math.sin(th), 0));
      c += h * Math.cos(fold * th);
      s += h * Math.sin(fold * th);
      n += 1;
    }
  }
  return Math.hypot(c, s) / n;
}
const pair528 = planMandala([{ hz: 528, mag: 1 }, { hz: 1056, mag: 1 }], 0.6, 1, 0);
assert.ok(foldEnergy(pair528, 2) > foldEnergy(sine528, 2) * 4, `2-fold ${foldEnergy(pair528, 2)} vs sine ${foldEnergy(sine528, 2)}`);
const signatures = toneMarks.map((hz) => fieldOf(planMandala(sung(hz), 0.6, 1, 0.4)));
let closest = 0;
for (let i = 0; i < signatures.length; i += 1) {
  for (let j = i + 1; j < signatures.length; j += 1) {
    closest = Math.max(closest, correlate(signatures[i], signatures[j]));
  }
}
assert.ok(closest < 0.97, `chant signatures too alike ${closest}`);
assert.ok(correlate(signatures[1], signatures[signatures.length - 1]) < 0.5, "396 and 852 should not match");
const driftA = planMandala(pair(2 ** (6 / 12)), 0.6, tritone, 0.2);
const turning = driftA.waves.find((wave) => wave.drift);
assert.ok(turning && turning.beat > 1, "a tritone partial should stay unlocked");
const driftB = planMandala(pair(2 ** (6 / 12)), 0.6, tritone, 0.2 + 0.25 / turning.beat);
const later = driftB.waves.find((wave) => wave.hz === turning.hz);
assert.ok(Math.abs(later.phase - turning.phase) > 1, "unlocked phase should advance at the residual");
const driftCorr = correlate(fieldOf(driftA), fieldOf(driftB));
assert.ok(driftCorr < 0.95, `tritone should move ${driftCorr}`);
const held = correlate(
  fieldOf(planMandala(sung(396), 0.6, 1, 0.2)),
  fieldOf(planMandala(sung(396), 0.6, 1, 1.4)),
);
assert.ok(held > 0.999, `harmonic chant should hold ${held}`);

const ears = planModes([{ hz: 200, mag: 1 }, { hz: 210, mag: 1 }], 0.6, consonance([{ hz: 200, mag: 1 }, { hz: 210, mag: 1 }]), 0.3);
assert.equal(ears.family, "beat");
assert.ok(Math.abs(ears.beatHz - 10) < 0.01);

console.log("selfcheck ok", {
  pitchErrors,
  fifth: fifth.toFixed(3),
  tritone: tritone.toFixed(3),
  semitone: semitone.toFixed(3),
  rings: [4, 20, 100, 264, 500].map((f) => [f, displayRings(f).toFixed(2)]),
  drives: [50, 100, 200, 432, 528, 1000].map((hz, i) => [hz, driveCounts[i].toFixed(2)]),
  symmetry: {
    pure: pureSym.toFixed(3),
    fifth: fifthSym.toFixed(3),
    fourth: fourthSym.toFixed(3),
    third: thirdSym.toFixed(3),
    octave: octaveSym.toFixed(3),
    triad: triadSym.toFixed(3),
    tritone: triSym.toFixed(3),
    minor2: secondSym.toFixed(3),
    cluster: clusterSym.toFixed(3),
  },
  spacing: [50, 100, 200, 432, 528, 1000].map((hz) => {
    const m = crestPeriod(hz);
    return [hz, m.ratio.toFixed(3), m.waves.toFixed(1)];
  }),
  alpha: summary.modulation,
});
