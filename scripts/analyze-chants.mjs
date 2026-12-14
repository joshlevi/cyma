import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";

const RATE = 12000;
const FFT_SIZE = 4096;
const HOP_SECONDS = 0.05;
const HOP = Math.round(RATE * HOP_SECONDS);
const inputs = process.argv.slice(2);

if (!inputs.length) {
  console.error("Usage: node scripts/analyze-chants.mjs <audio-file> [...]");
  process.exit(1);
}

for (const input of inputs) {
  const path = resolve(input);
  const decoded = spawnSync("ffmpeg", [
    "-v", "error", "-i", path, "-ac", "1", "-ar", String(RATE),
    "-f", "f32le", "pipe:1",
  ], { encoding: null, maxBuffer: 128 * 1024 * 1024 });
  if (decoded.status !== 0) {
    process.stderr.write(decoded.stderr || "ffmpeg failed\n");
    process.exit(decoded.status || 1);
  }
  const bytes = decoded.stdout;
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));
  const frames = [];
  for (let center = 0; center < samples.length; center += HOP) {
    frames.push(analyzeFrame(samples, center));
  }
  const medianHz = correctPitchOctaves(frames);
  const out = {
    version: 1,
    source: basename(input),
    sampleRate: RATE,
    hopSeconds: HOP_SECONDS,
    duration: round(samples.length / RATE, 4),
    medianHz,
    referenceRms: percentile(frames.map((frame) => frame[2]), 0.95),
    frames,
  };
  const output = `${path}.analysis.json`;
  writeFileSync(output, `${JSON.stringify(out)}\n`);
  console.log(`${output}: ${frames.length} frames`);
}

function analyzeFrame(samples, center) {
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const start = center - (FFT_SIZE >> 1);
  let sumSq = 0;
  for (let i = 0; i < FFT_SIZE; i += 1) {
    const source = start + i;
    const value = source >= 0 && source < samples.length ? samples[source] : 0;
    sumSq += value * value;
    re[i] = value * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  }
  const rms = Math.sqrt(sumSq / FFT_SIZE);
  fft(re, im);
  const mags = new Float64Array(FFT_SIZE >> 1);
  for (let i = 1; i < mags.length; i += 1) mags[i] = Math.hypot(re[i], im[i]);
  const { hz, clarity } = pitchFromCorrelation(samples, start);
  const candidates = [];
  const binHz = RATE / FFT_SIZE;
  const minBin = Math.max(1, Math.ceil(45 / binHz));
  const maxBin = Math.min(mags.length - 2, Math.floor(5000 / binHz));
  for (let i = minBin; i <= maxBin; i += 1) {
    if (mags[i] <= mags[i - 1] || mags[i] < mags[i + 1]) continue;
    const refined = parabolic(mags, i);
    candidates.push({ hz: refined * binHz, mag: mags[i] });
  }
  candidates.sort((a, b) => b.mag - a.mag);
  const selected = [];
  for (const candidate of candidates) {
    if (selected.some((peak) => Math.abs(peak.hz - candidate.hz) < 18)) continue;
    selected.push(candidate);
    if (selected.length === 6) break;
  }
  if (hz > 0 && !selected.some((peak) => Math.abs(peak.hz - hz) / hz < 0.04)) {
    const bin = Math.max(1, Math.min(mags.length - 1, Math.round(hz / binHz)));
    selected.push({ hz, mag: mags[bin] });
  }
  selected.sort((a, b) => b.mag - a.mag);
  const peakMag = selected[0]?.mag || 1;
  return [
    round(center / RATE, 3),
    round(hz, 2),
    round(rms, 5),
    round(clarity, 3),
    selected.slice(0, 6).map((peak) => [round(peak.hz, 2), round(peak.mag / peakMag, 3)]),
  ];
}

function pitchFromCorrelation(samples, start) {
  const minLag = Math.floor(RATE / 360);
  const maxLag = Math.ceil(RATE / 55);
  let bestLag = 0;
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let cross = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = 0; i < FFT_SIZE - lag; i += 2) {
      const aIndex = start + i;
      const bIndex = aIndex + lag;
      const a = aIndex >= 0 && aIndex < samples.length ? samples[aIndex] : 0;
      const b = bIndex >= 0 && bIndex < samples.length ? samples[bIndex] : 0;
      cross += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const score = cross / Math.sqrt(Math.max(1e-12, energyA * energyB));
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  if (best < 0.42 || !bestLag) return { hz: 0, clarity: Math.max(0, best) };
  return { hz: RATE / bestLag, clarity: best };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let j = 0; j < len / 2; j += 1) {
        const cos = Math.cos(angle * j);
        const sin = Math.sin(angle * j);
        const even = i + j;
        const odd = even + len / 2;
        const tr = re[odd] * cos - im[odd] * sin;
        const ti = re[odd] * sin + im[odd] * cos;
        re[odd] = re[even] - tr;
        im[odd] = im[even] - ti;
        re[even] += tr;
        im[even] += ti;
      }
    }
  }
}

function parabolic(values, index) {
  const a = values[index - 1];
  const b = values[index];
  const c = values[index + 1];
  const denominator = a - 2 * b + c;
  return denominator ? index + 0.5 * (a - c) / denominator : index;
}

function round(value, places) {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

function percentile(values, fraction) {
  const sorted = values.filter((value) => value > 0).sort((a, b) => a - b);
  if (!sorted.length) return 1;
  return round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))], 5);
}

function correctPitchOctaves(frames) {
  const voiced = frames.map((frame) => frame[1]).filter((hz) => hz > 0).sort((a, b) => a - b);
  if (!voiced.length) return 0;
  const median = voiced[Math.floor(voiced.length / 2)];
  for (const frame of frames) {
    let hz = frame[1];
    if (!(hz > 0)) continue;
    while (hz < median * 0.67) hz *= 2;
    while (hz > median * 1.5) hz /= 2;
    frame[1] = round(hz, 2);
  }
  return round(median, 2);
}
