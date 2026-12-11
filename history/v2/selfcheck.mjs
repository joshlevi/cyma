import assert from "node:assert/strict";
import { consonance } from "./js/consonance.js";
import { displayRings, dispersionK, planModes } from "./js/physics.js";
import { analyzeBuffer } from "./js/analyze.js";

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

console.log("selfcheck ok", {
  fifth: fifth.toFixed(3),
  tritone: tritone.toFixed(3),
  semitone: semitone.toFixed(3),
  rings: [4, 20, 100, 264, 500].map((f) => [f, displayRings(f).toFixed(2)]),
  alpha: summary.modulation,
});
