/**
 * Whole-file signal summary. The buffer is walked from start to end:
 * an averaged magnitude FFT, an RMS loudness track, and the spectrum
 * of that amplitude envelope in the delta–gamma range.
 */

const FFT = 4096;
const AM_BANDS = [
  { name: "Delta", lo: 0.5, hi: 4 },
  { name: "Theta", lo: 4, hi: 8 },
  { name: "Alpha", lo: 8, hi: 13 },
  { name: "Beta", lo: 13, hi: 30 },
  { name: "Gamma", lo: 30, hi: 45 },
];

export function analyzeBuffer(buffer) {
  const rate = buffer.sampleRate;
  const length = buffer.length;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const at = (i) => (ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i]);

  const spectrum = new Float64Array(FFT / 2);
  let windows = 0;
  if (length >= FFT) {
    const target = 360;
    const hop = Math.max(FFT, Math.floor((length - FFT) / target));
    const frame = new Float32Array(FFT);
    const window = hann(FFT);
    for (let start = 0; start + FFT <= length; start += hop) {
      for (let i = 0; i < FFT; i += 1) frame[i] = at(start + i) * window[i];
      const mag = fftMag(frame);
      for (let i = 0; i < mag.length; i += 1) spectrum[i] += mag[i];
      windows += 1;
    }
  }
  if (windows > 0) {
    for (let i = 0; i < spectrum.length; i += 1) spectrum[i] /= windows;
  }
  const binHz = rate / FFT;

  const dominant = pickPeaks(spectrum, binHz);
  const centroid = spectralCentroid(spectrum, binHz);
  const harmonic = harmonicReport(spectrum, binHz, dominant);
  const loudness = loudnessReport(at, length, rate);
  const modulation = modulationReport(at, length, rate);

  return {
    dominant,
    centroid,
    harmonic,
    loudness,
    modulation,
    duration: length / rate,
    sampleRate: rate,
  };
}

export function formatSummary(summary) {
  const dominant = summary.dominant.length
    ? summary.dominant.map((p) => `${formatHz(p.hz)} Hz`).join(", ")
    : "No clear tonal peaks";
  const centroid = Number.isFinite(summary.centroid) ? `${formatHz(summary.centroid)} Hz` : "—";
  const loud = summary.loudness;
  const loudness = `${signedDb(loud.dbfs)} dBFS · dynamic range ${loud.dynamicRange.toFixed(0)} dB`;
  const modulation = summary.modulation.length
    ? summary.modulation.map((b) => `${b.name} ${b.hz.toFixed(1)} Hz (${b.strength})`).join(" · ")
    : "No strong low-frequency amplitude modulation";
  return { dominant, centroid, harmonic: summary.harmonic, loudness, modulation };
}

function pickPeaks(spectrum, binHz) {
  let max = 0;
  for (let i = 0; i < spectrum.length; i += 1) if (spectrum[i] > max) max = spectrum[i];
  if (max <= 0) return [];
  const thresh = max * 0.12;
  const found = [];
  for (let i = 2; i < spectrum.length - 1; i += 1) {
    const f = i * binHz;
    if (f < 30 || f > 8000) continue;
    const m = spectrum[i];
    if (m < thresh || m < spectrum[i - 1] || m <= spectrum[i + 1]) continue;
    const a = spectrum[i - 1];
    const b = m;
    const c = spectrum[i + 1];
    const denom = a - 2 * b + c;
    const shift = denom === 0 ? 0 : 0.5 * (a - c) / denom;
    found.push({ hz: (i + shift) * binHz, mag: b / max });
  }
  found.sort((a, b) => b.mag - a.mag);
  const kept = [];
  for (const peak of found) {
    if (kept.some((p) => Math.abs(p.hz - peak.hz) / peak.hz < 0.02)) continue;
    kept.push(peak);
    if (kept.length === 5) break;
  }
  return kept;
}

function spectralCentroid(spectrum, binHz) {
  let num = 0;
  let den = 0;
  for (let i = 1; i < spectrum.length; i += 1) {
    const f = i * binHz;
    if (f > 12000) break;
    num += f * spectrum[i];
    den += spectrum[i];
  }
  return den > 0 ? num / den : NaN;
}

function harmonicReport(spectrum, binHz, dominant) {
  if (!dominant.length) return "Noisy — no stable harmonics to measure";
  let best = 0;
  const candidates = [];
  for (const peak of dominant) {
    candidates.push(peak.hz);
    for (const n of [2, 3, 4]) candidates.push(peak.hz / n);
  }
  for (const f0 of candidates) {
    if (f0 < 35 || f0 > 2500) continue;
    best = Math.max(best, harmonicEnergy(spectrum, binHz, f0));
  }
  if (best >= 0.62) return "Mostly harmonic";
  if (best >= 0.38) return "Mixed — harmonic partials plus inharmonic or noisy energy";
  return "Noisy or inharmonic";
}

function harmonicEnergy(spectrum, binHz, f0) {
  let harm = 0;
  let total = 0;
  for (let i = 1; i < spectrum.length; i += 1) {
    const f = i * binHz;
    if (f < 40 || f > 8000) continue;
    const e = spectrum[i] * spectrum[i];
    total += e;
    const n = Math.round(f / f0);
    if (n >= 1 && n <= 24 && Math.abs(f - n * f0) <= Math.max(binHz * 1.6, f0 * 0.03)) {
      harm += e;
    }
  }
  return total > 0 ? harm / total : 0;
}

function loudnessReport(at, length, rate) {
  const win = Math.max(64, Math.round(rate * 0.05));
  const stride = 4;
  const values = [];
  for (let start = 0; start + win <= length; start += win) {
    let acc = 0;
    let n = 0;
    for (let i = 0; i < win; i += stride) {
      const v = at(start + i);
      acc += v * v;
      n += 1;
    }
    values.push(Math.sqrt(acc / Math.max(1, n)));
  }
  if (!values.length) return { dbfs: -80, dynamicRange: 0 };
  let meanSq = 0;
  for (const v of values) meanSq += v * v;
  meanSq /= values.length;
  const dbfs = 20 * Math.log10(Math.max(1e-8, Math.sqrt(meanSq)));
  const sorted = values.map((v) => 20 * Math.log10(Math.max(1e-8, v))).sort((a, b) => a - b);
  const p10 = sorted[Math.floor(sorted.length * 0.1)];
  const p90 = sorted[Math.floor(sorted.length * 0.9)];
  return { dbfs, dynamicRange: Math.max(0, p90 - p10) };
}

function modulationReport(at, length, rate) {
  const envRate = 100;
  const hop = Math.max(1, Math.round(rate / envRate));
  const env = [];
  for (let start = 0; start + hop <= length; start += hop) {
    let acc = 0;
    const stride = hop > 32 ? 2 : 1;
    let n = 0;
    for (let i = 0; i < hop; i += stride) {
      const v = at(start + i);
      acc += v * v;
      n += 1;
    }
    env.push(Math.sqrt(acc / Math.max(1, n)));
  }
  if (env.length < 32) return [];
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length;
  if (mean < 1e-5) return [];

  const size = env.length >= 4096 ? 4096 : nextPow2(Math.max(256, env.length));
  const hopE = size >> 1;
  const acc = new Float64Array(size / 2);
  let frames = 0;
  const frame = new Float32Array(size);
  const window = hann(size);
  const push = (start, count) => {
    for (let i = 0; i < size; i += 1) {
      const v = i < count ? env[start + i] - mean : 0;
      frame[i] = v * window[Math.min(i, count - 1)];
    }
    if (count < size) {
      const short = hann(count);
      for (let i = 0; i < count; i += 1) frame[i] = (env[start + i] - mean) * short[i];
      for (let i = count; i < size; i += 1) frame[i] = 0;
    }
    const mag = fftMag(frame);
    for (let i = 0; i < mag.length; i += 1) acc[i] += mag[i];
    frames += 1;
  };
  if (env.length >= size) {
    for (let start = 0; start + size <= env.length; start += hopE) push(start, size);
  } else {
    push(0, env.length);
  }
  for (let i = 0; i < acc.length; i += 1) acc[i] /= frames;

  const bin = envRate / size;
  let max = 0;
  for (let i = 1; i < acc.length; i += 1) {
    const f = i * bin;
    if (f < 0.45 || f > 46) continue;
    if (acc[i] > max) max = acc[i];
  }
  if (max <= 0) return [];

  const hits = [];
  for (const band of AM_BANDS) {
    let peak = 0;
    let peakHz = 0;
    for (let i = 2; i < acc.length - 1; i += 1) {
      const f = i * bin;
      if (f < band.lo || f >= band.hi) continue;
      if (acc[i] < acc[i - 1] || acc[i] <= acc[i + 1]) continue;
      if (acc[i] > peak) {
        peak = acc[i];
        peakHz = f;
      }
    }
    if (peakHz <= 0 || peak < max * 0.4) continue;
    hits.push({
      name: band.name,
      hz: peakHz,
      strength: peak >= max * 0.72 ? "strong" : "present",
    });
  }
  return hits;
}

function nextPow2(n) {
  let p = 256;
  while (p < n && p < 8192) p *= 2;
  return p;
}

function hann(n) {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i += 1) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
  return w;
}

function fftMag(input) {
  const n = input.length;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let i = 0; i < n; i += 1) real[i] = input[i];
  let j = 0;
  for (let i = 0; i < n; i += 1) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (2 * Math.PI) / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k += 1) {
        const ang = step * k;
        const wr = Math.cos(ang);
        const wi = -Math.sin(ang);
        const jr = i + k;
        const kr = jr + half;
        const tr = wr * real[kr] - wi * imag[kr];
        const ti = wr * imag[kr] + wi * real[kr];
        real[kr] = real[jr] - tr;
        imag[kr] = imag[jr] - ti;
        real[jr] += tr;
        imag[jr] += ti;
      }
    }
  }
  const mag = new Float32Array(n / 2);
  for (let i = 0; i < mag.length; i += 1) mag[i] = Math.hypot(real[i], imag[i]);
  return mag;
}

function formatHz(hz) {
  if (!Number.isFinite(hz)) return "—";
  if (hz < 100) return (Math.round(hz * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return String(Math.round(hz));
}

function signedDb(db) {
  const rounded = Math.round(db);
  return rounded > 0 ? `+${rounded}` : String(rounded);
}
