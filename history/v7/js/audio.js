import { PianoSynth } from "./piano.js";
import {
  chooseFundamental,
  collectPeaks,
  noiseFloor,
  rmsOf,
  yinPitch,
} from "./pitch.js";

const MAX_VOICES = 8;

function promoteFundamental(peaks, count, hz) {
  if (!(hz > 0) || !count) return count;
  let match = -1;
  for (let i = 0; i < count; i += 1) {
    if (Math.abs(peaks[i].hz - hz) / hz < 0.035) {
      match = i;
      break;
    }
  }
  if (match > 0) {
    const swapHz = peaks[0].hz;
    const swapMag = peaks[0].mag;
    const swapDb = peaks[0].db;
    peaks[0].hz = peaks[match].hz;
    peaks[0].mag = peaks[match].mag;
    peaks[0].db = peaks[match].db;
    peaks[match].hz = swapHz;
    peaks[match].mag = swapMag;
    peaks[match].db = swapDb;
    return count;
  }
  if (match === 0) return count;
  const limit = Math.min(peaks.length, count + 1);
  for (let i = limit - 1; i > 0; i -= 1) {
    peaks[i].hz = peaks[i - 1].hz;
    peaks[i].mag = peaks[i - 1].mag;
    peaks[i].db = peaks[i - 1].db;
  }
  peaks[0].hz = hz;
  peaks[0].db = count ? peaks[1].db : -20;
  peaks[0].mag = 0.85;
  return limit;
}

export function partialsFor(freqs, wave) {
  const acc = [];
  const add = (hz, mag) => {
    if (hz < 4 || hz > 5000 || mag < 0.04) return;
    const hit = acc.find((p) => Math.abs(p.hz - hz) / hz < 0.015);
    if (hit) hit.mag += mag;
    else acc.push({ hz, mag });
  };
  for (const freq of freqs) {
    if (!(freq > 0)) continue;
    if (wave === "square") {
      for (let n = 1; n <= 9; n += 2) add(freq * n, 1 / n);
    } else if (wave === "triangle") {
      for (let n = 1; n <= 9; n += 2) add(freq * n, 1 / (n * n));
    } else if (wave === "sawtooth") {
      for (let n = 1; n <= 6; n += 1) add(freq * n, 1 / n);
    } else {
      add(freq, 1);
    }
  }
  acc.sort((a, b) => b.mag - a.mag);
  const peak = acc[0]?.mag || 1;
  return acc.slice(0, 5).map((p) => ({ hz: p.hz, mag: p.mag / peak }));
}

export class AudioEngine {
  constructor() {
    this.params = {
      hz: 528,
      wave: "sine",
      fmRatio: 2,
      fmIndex: 0,
      lfoRate: 0.35,
      lfoDepth: 0,
      volume: 0.4,
      binauralOn: false,
      leftHz: 200,
      rightHz: 202,
    };
    this.source = "idle";
    this.fileName = "";
    this.chord = [];
    this.buffer = null;
    this.ticket = 0;
    this.ctx = null;
    this.voices = [];
  }

  arm() {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  fundamentals() {
    if (this.source === "piano") return this.piano ? this.piano.activeNotes() : [];
    if (this.source !== "tone") return [];
    if (this.params.fmIndex > 0.08 || this.params.lfoDepth > 0.08) return [];
    if (this.chord.length) return this.chord.slice(0, MAX_VOICES);
    if (this.params.binauralOn) return [this.params.leftHz, this.params.rightHz];
    return [this.params.hz];
  }

  setParams(next) {
    this.params = { ...this.params, ...next };
    if (next.hz != null) this.params.hz = clamp(next.hz, 5, 2000);
    if (next.leftHz != null) this.params.leftHz = clamp(next.leftHz, 40, 1400);
    if (next.rightHz != null) this.params.rightHz = clamp(next.rightHz, 40, 1400);
    if (next.wave && this.carrierL) {
      this.carrierL.type = next.wave;
      this.carrierR.type = next.wave;
      for (const voice of this.voices) voice.osc.type = next.wave;
    }
    if (this.piano) this.piano.setLevel(this.params.volume);
    this.applyMix();
  }

  noteOn(hz) {
    this.arm();
    if (!this.piano) return;
    if (this.source !== "piano") {
      this.releaseMic();
      this.stopFileNode();
      this.chord = [];
      this.source = "piano";
      this.route(this.synthGain, true);
    }
    this.piano.noteOn(hz);
  }

  noteOff(hz) {
    if (!this.piano) return;
    this.piano.noteOff(hz);
  }

  silencePiano() {
    if (this.piano) this.piano.releaseAll();
  }

  setChord(freqs) {
    this.chord = freqs.filter((hz) => hz > 0).slice(0, MAX_VOICES);
    this.applyMix();
  }

  playTone() {
    this.ticket += 1;
    this.arm();
    this.silencePiano();
    this.releaseMic();
    this.stopFileNode();
    this.source = "tone";
    this.route(this.synthGain, true);
    this.applyMix();
  }

  async listen() {
    this.arm();
    const ticket = ++this.ticket;
    this.silencePiano();
    this.stopFileNode();
    this.chord = [];
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const missing = new Error("Microphone is unavailable");
      missing.name = "NotSupportedError";
      throw missing;
    }
    const resumePromise = this.ctx ? this.ctx.resume() : Promise.resolve();
    if (!this.micStream) {
      const stream = await this.openMic();
      if (!this.ctx || ticket !== this.ticket) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      this.micStream = stream;
      this.micNode = this.ctx.createMediaStreamSource(stream);
    }
    if (ticket !== this.ticket) return false;
    await resumePromise;
    if (this.ctx && this.ctx.state === "suspended") await this.ctx.resume();
    this.source = "mic";
    this.route(this.micNode, false);
    return true;
  }

  openMic() {
    const strict = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    };
    return navigator.mediaDevices.getUserMedia({ audio: strict }).catch((err) => {
      if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError" || err.name === "SecurityError")) throw err;
      return navigator.mediaDevices.getUserMedia({ audio: true });
    });
  }

  async loadFile(file) {
    this.arm();
    const ticket = ++this.ticket;
    this.silencePiano();
    const ctx = this.ctx;
    if (!ctx) return null;
    const raw = await file.arrayBuffer();
    if (ticket !== this.ticket) return null;
    const audio = await ctx.decodeAudioData(raw.slice(0));
    if (ticket !== this.ticket) return null;
    this.buffer = audio;
    this.fileName = file.name || "audio";
    this.chord = [];
    this.releaseMic();
    this.playBuffer();
    return audio;
  }

  rest() {
    this.ticket += 1;
    this.chord = [];
    this.silencePiano();
    this.releaseMic();
    this.stopFileNode();
    this.source = "idle";
    this.route(null, false);
    this.applyMix();
  }

  read() {
    const analyser = this.analyser;
    const time = this.timeF;
    const db = this.freqDb;
    const peaks = this.peakOut;
    const result = this.readResult;
    if (!analyser || !time || !db || !peaks || !result) return null;
    analyser.getFloatTimeDomainData(time);
    analyser.getFloatFrequencyData(db);
    const rate = analyser.context.sampleRate;
    const binHz = rate / analyser.fftSize;
    const yinLength = Math.min(2048, time.length);
    const yin = yinPitch(time, rate, this.yinDiff, time.length - yinLength, yinLength);
    const floor = noiseFloor(db, binHz, this.floorScratch);
    const count = collectPeaks(db, binHz, peaks, floor);
    const hz = chooseFundamental(yin.hz, yin.clarity, peaks, count, db, binHz);
    const ordered = promoteFundamental(peaks, count, hz);
    const rms = rmsOf(time, time.length - yinLength, yinLength);
    this.fillSpectrum(db, binHz);
    result.hz = hz;
    result.amp = Math.min(1, rms * 3.6);
    result.rms = rms;
    result.rmsDb = 20 * Math.log10(Math.max(rms, 1e-8));
    result.peaks = peaks;
    result.count = ordered;
    result.clarity = yin.clarity;
    result.spectrum = this.bars;
    return result;
  }

  fillSpectrum(db, binHz) {
    const bars = this.bars;
    const minF = Math.log(70);
    const maxF = Math.log(4500);
    for (let i = 0; i < bars.length; i += 1) {
      const freq = Math.exp(minF + ((maxF - minF) * i) / (bars.length - 1));
      const idx = Math.max(1, Math.min(db.length - 1, Math.round(freq / binHz)));
      const norm = (db[idx] + 78) / 66;
      bars[i] = norm <= 0 ? 0 : norm >= 1 ? 255 : (norm * 255) | 0;
    }
  }

  recordStream() {
    return this.recordDest ? this.recordDest.stream : null;
  }

  build() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error("Web Audio is unavailable");
    const ctx = new AudioCtx();
    this.ctx = ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.05;
    this.analyser = analyser;
    this.timeF = new Float32Array(analyser.fftSize);
    this.freqDb = new Float32Array(analyser.frequencyBinCount);
    this.yinDiff = new Float32Array(2048);
    this.floorScratch = new Float32Array(1024);
    this.peakOut = Array.from({ length: 6 }, () => ({ hz: 0, mag: 0, db: -Infinity }));
    this.bars = new Uint8Array(40);
    this.readResult = {
      hz: 0,
      amp: 0,
      rms: 0,
      rmsDb: -80,
      peaks: this.peakOut,
      count: 0,
      clarity: 0,
      spectrum: this.bars,
    };

    const input = ctx.createGain();
    const monitor = ctx.createGain();
    monitor.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.005;
    comp.release.value = 0.18;
    input.connect(analyser);
    analyser.connect(monitor);
    monitor.connect(comp);
    comp.connect(ctx.destination);
    this.input = input;
    this.monitor = monitor;

    const recordDest = ctx.createMediaStreamDestination();
    input.connect(recordDest);
    this.recordDest = recordDest;

    const synthGain = ctx.createGain();
    synthGain.gain.value = 1;
    this.synthGain = synthGain;
    const carrierGain = ctx.createGain();
    carrierGain.gain.value = 0;
    this.carrierGain = carrierGain;
    const fileGain = ctx.createGain();
    fileGain.gain.value = this.params.volume;
    this.fileGain = fileGain;

    const carrierL = ctx.createOscillator();
    const carrierR = ctx.createOscillator();
    const modulator = ctx.createOscillator();
    const modGain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    carrierL.type = this.params.wave;
    carrierR.type = this.params.wave;
    modulator.type = "sine";
    lfo.type = "sine";
    modGain.gain.value = 0;
    lfoGain.gain.value = 0;
    modulator.connect(modGain);
    modGain.connect(carrierL.frequency);
    modGain.connect(carrierR.frequency);
    lfo.connect(lfoGain);
    lfoGain.connect(carrierL.frequency);
    lfoGain.connect(carrierR.frequency);
    const merger = ctx.createChannelMerger(2);
    carrierL.connect(merger, 0, 0);
    carrierR.connect(merger, 0, 1);
    merger.connect(carrierGain);
    carrierGain.connect(synthGain);
    carrierL.start();
    carrierR.start();
    modulator.start();
    lfo.start();
    this.carrierL = carrierL;
    this.carrierR = carrierR;
    this.modulator = modulator;
    this.modGain = modGain;
    this.lfo = lfo;
    this.lfoGain = lfoGain;

    this.piano = new PianoSynth(ctx, synthGain);
    this.piano.setLevel(this.params.volume);
    this.piano.onSilent = () => {
      window.setTimeout(() => {
        if (this.source === "piano" && this.piano.activeNotes().length === 0) {
          this.source = "idle";
          if (this.wired === this.synthGain) this.route(null, false);
        }
      }, 40);
    };

    for (let i = 0; i < MAX_VOICES; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = this.params.wave;
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(synthGain);
      osc.start();
      this.voices.push({ osc, gain });
    }
    this.applyMix();
  }

  applyMix() {
    const ctx = this.ctx;
    if (!ctx || !this.carrierL || !this.carrierGain || !this.fileGain) return;
    const p = this.params;
    const now = ctx.currentTime;
    const level = this.source === "tone" ? p.volume : 0;
    const chordOn = this.chord.length > 0 && this.source === "tone";
    if (p.binauralOn) {
      this.carrierL.frequency.setTargetAtTime(p.leftHz, now, 0.02);
      this.carrierR.frequency.setTargetAtTime(p.rightHz, now, 0.02);
      this.modGain.gain.setTargetAtTime(0, now, 0.02);
      this.lfoGain.gain.setTargetAtTime(0, now, 0.02);
      this.carrierGain.gain.setTargetAtTime(chordOn ? level * 0.45 : level, now, 0.02);
    } else if (!chordOn) {
      this.carrierL.frequency.setTargetAtTime(p.hz, now, 0.015);
      this.carrierR.frequency.setTargetAtTime(p.hz, now, 0.015);
      const modHz = Math.max(0.5, p.hz * p.fmRatio);
      this.modulator.frequency.setTargetAtTime(modHz, now, 0.02);
      this.modGain.gain.setTargetAtTime(p.fmIndex * modHz, now, 0.03);
      this.lfo.frequency.setTargetAtTime(Math.max(0.02, p.lfoRate), now, 0.05);
      this.lfoGain.gain.setTargetAtTime(p.lfoDepth * p.hz * 0.45, now, 0.03);
      this.carrierGain.gain.setTargetAtTime(level, now, 0.02);
    } else {
      this.modGain.gain.setTargetAtTime(0, now, 0.02);
      this.lfoGain.gain.setTargetAtTime(0, now, 0.02);
      this.carrierGain.gain.setTargetAtTime(0, now, 0.02);
    }
    this.fileGain.gain.setTargetAtTime(this.source === "file" ? p.volume : p.volume, now, 0.02);
    const voiceLevel = chordOn ? level / Math.sqrt(this.chord.length) : 0;
    for (let i = 0; i < this.voices.length; i += 1) {
      const voice = this.voices[i];
      const hz = this.chord[i];
      if (hz && chordOn) {
        voice.osc.frequency.setTargetAtTime(hz, now, 0.012);
        voice.gain.gain.setTargetAtTime(voiceLevel, now, 0.012);
      } else {
        voice.gain.gain.setTargetAtTime(0, now, 0.02);
      }
    }
  }

  route(node, monitorOn) {
    if (this.wired && this.wired !== node) {
      try { this.wired.disconnect(); } catch { /* already disconnected */ }
    }
    this.wired = null;
    if (node && this.input) {
      try { node.disconnect(); } catch { /* first connection */ }
      node.connect(this.input);
      this.wired = node;
    }
    if (this.monitor) this.monitor.gain.value = monitorOn ? 1 : 0;
    this.applyMix();
  }

  playBuffer() {
    const ctx = this.ctx;
    if (!ctx || !this.buffer || !this.fileGain) return;
    this.stopFileNode();
    const node = ctx.createBufferSource();
    node.buffer = this.buffer;
    node.loop = false;
    node.connect(this.fileGain);
    node.onended = () => {
      if (this.fileNode !== node) return;
      this.fileNode = null;
      if (this.source === "file") {
        this.source = "idle";
        if (this.wired === this.fileGain) this.route(null, false);
      }
    };
    node.start();
    this.fileNode = node;
    this.source = "file";
    this.route(this.fileGain, true);
  }

  stopFileNode() {
    const node = this.fileNode;
    this.fileNode = null;
    if (!node) return;
    node.onended = null;
    try { node.stop(); } catch { /* already stopped */ }
    try { node.disconnect(); } catch { /* already disconnected */ }
    try { this.fileGain?.disconnect(); } catch { /* not routed */ }
    if (this.wired === this.fileGain) this.wired = null;
  }

  releaseMic() {
    if (this.micStream) this.micStream.getTracks().forEach((track) => track.stop());
    this.micStream = null;
    if (this.micNode) {
      try { this.micNode.disconnect(); } catch { /* already disconnected */ }
    }
    if (this.wired === this.micNode) this.wired = null;
    this.micNode = null;
  }
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}
