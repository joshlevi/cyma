/**
 * Live pitch and partials.
 * YIN on the waveform resists octave errors. An FFT peak with parabolic
 * interpolation cross-checks it, and takes over when the period is only
 * a few samples. Spectral peaks are the partials drawn on the water.
 */

const DEFAULT_THRESHOLD = 0.12;

export function yinPitch(samples, sampleRate, diff, offset = 0, length = samples.length, threshold = DEFAULT_THRESHOLD) {
  const half = length >> 1;
  const minTau = Math.max(2, Math.floor(sampleRate / 1400));
  const maxTau = Math.min(half - 2, Math.floor(sampleRate / 50));
  if (maxTau <= minTau + 2) return { hz: 0, clarity: 0 };
  for (let tau = 1; tau <= maxTau; tau += 1) {
    let sum = 0;
    const base = offset;
    const end = offset + length - tau;
    for (let j = base; j < end; j += 1) {
      const delta = samples[j] - samples[j + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }
  diff[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau += 1) {
    running += diff[tau];
    diff[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
  }
  let tau = minTau;
  let found = false;
  for (; tau < maxTau; tau += 1) {
    if (diff[tau] < threshold) {
      while (tau + 1 < maxTau && diff[tau + 1] < diff[tau]) tau += 1;
      found = true;
      break;
    }
  }
  if (!found) return { hz: 0, clarity: 0 };
  const better = tau + parabolaShift(diff[tau - 1], diff[tau], diff[tau + 1]);
  if (!(better > 1)) return { hz: 0, clarity: 0 };
  return { hz: sampleRate / better, clarity: clamp01(1 - diff[tau]) };
}

/** Loudest interpolated peak in a dB spectrum. */
export function dominantPeak(db, binHz, minHz = 50, maxHz = 4000) {
  const start = Math.max(1, Math.floor(minHz / binHz));
  const end = Math.min(db.length - 2, Math.ceil(maxHz / binHz));
  let best = -Infinity;
  let bin = -1;
  for (let i = start; i < end; i += 1) {
    if (db[i] > db[i - 1] && db[i] >= db[i + 1] && db[i] > best) {
      best = db[i];
      bin = i;
    }
  }
  if (bin < 0) return { hz: 0, db: -Infinity };
  const shift = parabolaShift(db[bin - 1], db[bin], db[bin + 1]);
  return { hz: (bin + shift) * binHz, db: best };
}

/**
 * Prefer YIN when it is clear. If the FFT sits on a harmonic of that
 * period, keep YIN. If YIN missed by an octave, take the FFT peak.
 * Above ~700 Hz the FFT interpolation is the finer measurement.
 */
/**
 * Pick the heard fundamental. YIN is trusted unless it has locked onto a
 * subharmonic that the spectrum does not contain.
 */
export function chooseFundamental(yinHz, clarity, peaks, count, db, binHz) {
  let low = 0;
  let loud = -Infinity;
  for (let i = 0; i < count; i += 1) {
    if (peaks[i].db > loud) loud = peaks[i].db;
  }
  for (let i = 0; i < count; i += 1) {
    if (peaks[i].db < loud - 18) continue;
    if (!low || peaks[i].hz < low) low = peaks[i].hz;
  }
  const yinOk = yinHz > 45 && yinHz < 2000 && clarity >= 0.85;
  if (yinOk && low) {
    const yinDb = dbAt(db, binHz, yinHz);
    const subharmonic = yinHz < low * 0.72 && yinDb < loud - 12;
    if (subharmonic) return low;
    const rel = Math.abs(yinHz - low) / low;
    if (rel < 0.035) return yinHz < 700 ? yinHz * 0.7 + low * 0.3 : yinHz * 0.25 + low * 0.75;
    return yinHz;
  }
  if (yinOk) return yinHz;
  return low || 0;
}

export function fusePitch(yinHz, clarity, fftHz) {
  const yinOk = yinHz > 40 && yinHz < 2000 && clarity >= 0.82;
  const fftOk = fftHz > 40 && fftHz < 5000;
  if (!yinOk && !fftOk) return 0;
  if (!yinOk) return fftHz;
  if (!fftOk) return yinHz;
  const ratio = fftHz / yinHz;
  const near = (target) => Math.abs(ratio - target) < 0.04;
  if (near(1)) {
    return yinHz < 700 ? yinHz * 0.65 + fftHz * 0.35 : yinHz * 0.25 + fftHz * 0.75;
  }
  if (near(2) || near(3) || near(4)) return yinHz;
  if (near(0.5) || near(1 / 3)) return fftHz;
  return clarity > 0.9 ? yinHz : fftHz;
}

/**
 * Write up to `out.length` peaks, loudest first, each at least `rise` dB
 * above the noise floor. Magnitudes are linear, relative to the loudest.
 */
export function collectPeaks(db, binHz, out, floorDb, rise = 12, minHz = 45, maxHz = 5000) {
  const start = Math.max(1, Math.floor(minHz / binHz));
  const end = Math.min(db.length - 2, Math.ceil(maxHz / binHz));
  const cutoff = floorDb + rise;
  let count = 0;
  for (let i = start; i < end; i += 1) {
    const value = db[i];
    if (value < cutoff || value < db[i - 1] || value < db[i + 1]) continue;
    if (count === out.length && value <= out[count - 1].db) continue;
    if (count < out.length) count += 1;
    let slot = count - 1;
    while (slot > 0 && value > out[slot - 1].db) {
      out[slot].hz = out[slot - 1].hz;
      out[slot].db = out[slot - 1].db;
      out[slot].mag = out[slot - 1].mag;
      slot -= 1;
    }
    const shift = parabolaShift(db[i - 1], value, db[i + 1]);
    out[slot].hz = (i + shift) * binHz;
    out[slot].db = value;
    out[slot].mag = 0;
  }
  if (!count) {
    for (let i = 0; i < out.length; i += 1) {
      out[i].hz = 0;
      out[i].db = -Infinity;
      out[i].mag = 0;
    }
    return 0;
  }
  const top = out[0].db;
  let kept = 0;
  for (let i = 0; i < count; i += 1) {
    if (out[i].db < top - 36) continue;
    let clash = false;
    for (let k = 0; k < kept; k += 1) {
      if (Math.abs(out[k].hz - out[i].hz) < Math.max(8, out[i].hz * 0.015)) {
        clash = true;
        break;
      }
    }
    if (clash) continue;
    if (kept !== i) {
      out[kept].hz = out[i].hz;
      out[kept].db = out[i].db;
    }
    out[kept].mag = 10 ** ((out[kept].db - top) / 20);
    kept += 1;
  }
  for (let i = kept; i < out.length; i += 1) {
    out[i].hz = 0;
    out[i].db = -Infinity;
    out[i].mag = 0;
  }
  return kept;
}

/** Median dB between minHz and maxHz, used as the noise floor. */
export function noiseFloor(db, binHz, scratch, minHz = 80, maxHz = 5000) {
  const start = Math.max(1, Math.floor(minHz / binHz));
  const end = Math.min(db.length, Math.ceil(maxHz / binHz));
  let n = 0;
  for (let i = start; i < end && n < scratch.length; i += 4) {
    scratch[n] = db[i];
    n += 1;
  }
  if (!n) return -80;
  // partial insertion so the median is scratch[n >> 1] without a full sort alloc
  for (let i = 1; i < n; i += 1) {
    const value = scratch[i];
    let j = i - 1;
    while (j >= 0 && scratch[j] > value) {
      scratch[j + 1] = scratch[j];
      j -= 1;
    }
    scratch[j + 1] = value;
  }
  return scratch[n >> 1];
}

export function rmsOf(samples, offset = 0, length = samples.length) {
  let sum = 0;
  const end = offset + length;
  for (let i = offset; i < end; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, length));
}

/** Map full-scale dB into 0..1. Silence near -46 dBFS, full near -8 dBFS. */
export function dbToDrive(db) {
  const t = (db + 46) / 38;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

export function parabolaShift(y0, y1, y2) {
  const denom = y0 - 2 * y1 + y2;
  if (!denom) return 0;
  const shift = 0.5 * (y0 - y2) / denom;
  if (shift > 0.5) return 0.5;
  if (shift < -0.5) return -0.5;
  return shift;
}

function dbAt(db, binHz, hz) {
  const idx = Math.round(hz / binHz);
  if (idx < 1 || idx >= db.length) return -Infinity;
  return db[idx];
}

/** Power-of-two magnitude spectrum in dBFS, for tests and offline checks. */
export function magnitudeDb(samples) {
  const n = samples.length;
  const real = new Float64Array(n);
  const imag = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    real[i] = samples[i] * w;
  }
  let j = 0;
  for (let i = 0; i < n; i += 1) {
    if (i < j) {
      const tmp = real[i];
      real[i] = real[j];
      real[j] = tmp;
    }
    let bit = n >> 1;
    while (bit >= 1 && j >= bit) {
      j -= bit;
      bit >>= 1;
    }
    j += bit;
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k += 1) {
        const ang = step * k;
        const wr = Math.cos(ang);
        const wi = Math.sin(ang);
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
  const db = new Float32Array(n >> 1);
  const scale = 2 / n;
  for (let i = 0; i < db.length; i += 1) {
    const mag = Math.hypot(real[i], imag[i]) * scale;
    db[i] = 20 * Math.log10(Math.max(mag, 1e-10));
  }
  return db;
}

function clamp01(value) {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}
