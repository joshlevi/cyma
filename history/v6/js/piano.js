/**
 * Small additive piano. Each note is a hammered, inharmonic string:
 * a fast attack, highs that die first, a softer held tone, and a release
 * when the key comes up. A short noise burst feeds a shared soundboard.
 */

const PARTIALS = 6;
const STRETCH = 0.0004;
const MAX_NOTES = 12;

export function partialFrequency(fundamental, harmonic) {
  const n = harmonic;
  return fundamental * n * Math.sqrt(1 + STRETCH * n * n);
}

export class PianoSynth {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.voices = new Map();
    this.level = ctx.createGain();
    this.level.gain.value = 0.9;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -14;
    this.limiter.knee.value = 8;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.12;
    this.level.connect(this.limiter);
    this.limiter.connect(destination);

    this.bodyIn = ctx.createGain();
    this.bodyIn.gain.value = 1;
    const board = [98, 196, 311, 480, 730];
    for (const freq of board) {
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = freq;
      filter.Q.value = 6;
      const gain = ctx.createGain();
      gain.gain.value = 0.16;
      this.bodyIn.connect(filter);
      filter.connect(gain);
      gain.connect(this.level);
    }
    this.hammer = makeHammer(ctx);
  }

  setLevel(value) {
    const now = this.ctx.currentTime;
    const gain = this.level.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.0001, gain.value), now);
    gain.linearRampToValueAtTime(Math.max(0.0001, value), now + 0.03);
  }

  activeNotes() {
    return [...this.voices.values()].map((voice) => voice.hz);
  }

  noteOn(hz) {
    if (!(hz > 0)) return;
    const key = keyOf(hz);
    const existing = this.voices.get(key);
    if (existing) {
      existing.refs += 1;
      if (existing.releasing) this.reattack(existing);
      return;
    }
    if (this.voices.size >= MAX_NOTES) this.steal();
    const voice = this.startVoice(hz);
    voice.refs = 1;
    this.voices.set(key, voice);
  }

  noteOff(hz) {
    const voice = this.voices.get(keyOf(hz));
    if (!voice) return;
    voice.refs -= 1;
    if (voice.refs > 0) return;
    this.release(voice);
  }

  releaseAll() {
    for (const voice of this.voices.values()) this.stopSoon(voice);
    this.voices.clear();
  }

  startVoice(hz) {
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.005;
    const master = ctx.createGain();
    master.gain.setValueAtTime(1, now);
    master.gain.exponentialRampToValueAtTime(0.55, now + 4);
    master.connect(this.level);
    const partials = [];
    const decay = 0.42 + Math.min(1.15, 220 / hz);
    const highs = 1.15;
    for (let n = 1; n <= PARTIALS; n += 1) {
      const freq = partialFrequency(hz, n);
      if (freq > 7600) break;
      const tilt = 1 / n ** 0.9;
      const peak = tilt * (n === 1 ? 1 : highs);
      const sustain = tilt * 0.34 ** (n - 1);
      partials.push(this.makeString(freq, peak, sustain, decay / n ** 0.55, now, master));
      if (n <= 2) {
        const cents = n === 1 ? 5.5 : -4.5;
        const spread = decay / n ** 0.55;
        partials.push(this.makeString(freq * 2 ** (cents / 1200), peak * 0.42, sustain * 0.42, spread, now, master));
      }
    }
    const sum = partials.reduce((total, partial) => total + partial.peak, 0) || 1;
    const voiceGain = 0.22 / sum;
    for (const partial of partials) {
      const gain = partial.gain.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(0.0001, now);
      gain.exponentialRampToValueAtTime(Math.max(0.0002, partial.peak * voiceGain), now + 0.011);
      gain.exponentialRampToValueAtTime(Math.max(0.0002, partial.sustain * voiceGain), now + 0.011 + Math.max(0.08, partial.decay));
    }
    this.strike(hz, now);
    return { hz, master, partials, refs: 1, releasing: false, stopTimer: 0 };
  }

  makeString(freq, peak, sustain, decay, when, master) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.0001, when);
    osc.connect(gain);
    gain.connect(master);
    osc.start(when);
    return { osc, gain, peak, sustain, decay };
  }

  strike(hz, when) {
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.hammer;
    const tone = ctx.createBiquadFilter();
    tone.type = "bandpass";
    tone.frequency.setValueAtTime(Math.min(2400, hz * 4), when);
    tone.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.35, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
    noise.connect(tone);
    tone.connect(gain);
    gain.connect(this.bodyIn);
    noise.start(when);
    noise.stop(when + 0.06);
  }

  reattack(voice) {
    voice.releasing = false;
    if (voice.stopTimer) window.clearTimeout(voice.stopTimer);
    const now = this.ctx.currentTime;
    const master = voice.master.gain;
    const current = Math.max(0.0001, master.value);
    master.cancelScheduledValues(now);
    master.setValueAtTime(current, now);
    master.exponentialRampToValueAtTime(Math.max(current, 0.12), now + 0.02);
  }

  release(voice) {
    if (voice.releasing) return;
    voice.releasing = true;
    const now = this.ctx.currentTime;
    const release = 0.16 + Math.min(0.7, 160 / voice.hz);
    const master = voice.master.gain;
    master.cancelScheduledValues(now);
    master.setValueAtTime(Math.max(0.0001, master.value), now);
    master.exponentialRampToValueAtTime(0.0001, now + release);
    voice.stopTimer = window.setTimeout(() => this.stopSoon(voice), (release + 0.05) * 1000);
  }

  stopSoon(voice) {
    const when = this.ctx.currentTime + 0.02;
    for (const partial of voice.partials) {
      try { partial.osc.stop(when); } catch { /* already stopped */ }
      try { partial.osc.disconnect(); } catch { /* already disconnected */ }
    }
    try { voice.master.disconnect(); } catch { /* already disconnected */ }
    const key = keyOf(voice.hz);
    if (this.voices.get(key) === voice) this.voices.delete(key);
    if (this.voices.size === 0 && this.onSilent) this.onSilent();
  }

  steal() {
    const oldest = this.voices.values().next().value;
    if (!oldest) return;
    this.voices.delete(keyOf(oldest.hz));
    this.stopSoon(oldest);
  }
}

function makeHammer(ctx) {
  const length = Math.floor(ctx.sampleRate * 0.05);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.01));
  }
  return buffer;
}

function keyOf(hz) {
  return hz.toFixed(2);
}
