import { besselJ, besselZero } from "./bessel.js";
import { patternLabel, planModes } from "./physics.js";

const SIZE = 216;
const PROFILE = 160;

/**
 * Renders the Faraday standing-wave field into the dish.
 * Consonant drives stay phase-locked and symmetric. Dissonant drives
 * drift and spatially warp, so the surface stops holding a figure.
 */
export class WaterView {
  constructor(canvas) {
    this.view = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas is unavailable");
    this.ctx = ctx;
    this.buffer = document.createElement("canvas");
    this.buffer.width = SIZE;
    this.buffer.height = SIZE;
    const bctx = this.buffer.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!bctx) throw new Error("Canvas is unavailable");
    this.bctx = bctx;
    this.image = bctx.createImageData(SIZE, SIZE);
    this.height = new Float32Array(SIZE * SIZE);
    this.rho = new Float32Array(SIZE * SIZE);
    this.ang = new Float32Array(SIZE * SIZE);
    this.profile = new Float32Array(PROFILE);
    this.j0 = new Float32Array(PROFILE);
    this.modeProfiles = [new Float32Array(PROFILE), new Float32Array(PROFILE), new Float32Array(PROFILE)];
    this.time = 0;
    this.label = "Still";
    this.width = 0;
    this.cssHeight = 0;
    this.dpr = 1;
    this.resizing = false;
    this.layoutPolar();
  }

  layoutPolar() {
    for (let y = 0; y < SIZE; y += 1) {
      const ny = (y / (SIZE - 1)) * 2 - 1;
      for (let x = 0; x < SIZE; x += 1) {
        const nx = (x / (SIZE - 1)) * 2 - 1;
        const i = y * SIZE + x;
        this.rho[i] = Math.hypot(nx, ny);
        this.ang[i] = Math.atan2(ny, nx);
      }
    }
  }

  resize() {
    if (this.resizing) return;
    this.resizing = true;
    try {
      const rect = this.view.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w === this.width && h === this.cssHeight && dpr === this.dpr) return;
      this.width = w;
      this.cssHeight = h;
      this.dpr = dpr;
      this.view.width = Math.round(w * dpr);
      this.view.height = Math.round(h * dpr);
    } finally {
      this.resizing = false;
    }
  }

  frame(input) {
    this.resize();
    const dt = Number.isFinite(input.dt) ? input.dt : 1 / 60;
    this.time += dt;
    const plan = planModes(input.peaks, input.amp, input.consonance, this.time);
    this.label = input.silent || !plan.modes.length ? "Still" : patternLabel(plan);
    if (input.silent || !plan.modes.length) {
      this.paintStill(input.color);
      return;
    }
    this.paintField(plan, input);
  }

  paintStill(color) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.cssHeight;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#070605";
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.5;
    const pool = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
    pool.addColorStop(0, "#141c28");
    pool.addColorStop(0.72, "#0a1018");
    pool.addColorStop(1, "#07080c");
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = pool;
    ctx.fill();
    this.strokeRim(ctx, cx, cy, radius, color, 0.55);
  }

  paintField(plan, input) {
    this.stillKey = "";
    const beat = input.beatHz > 0.15 ? input.beatHz : 0;
    const env = beat
      ? 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(this.time * beat * Math.PI * 2))
      : 1;
    const turb = plan.turb;
    const modes = plan.modes;
    const j0Edge = besselZero(0, Math.max(1, Math.round(modes[0].rings)));
    fillRadial(this.j0, (r) => besselJ(0, j0Edge * r));
    modes.forEach((mode, index) => {
      const edge = besselZero(mode.m, Math.max(1, Math.round(mode.rings)));
      fillRadial(this.modeProfiles[index], (r) => besselJ(mode.m, edge * r));
    });

    const height = this.height;
    const rho = this.rho;
    const ang = this.ang;
    let maxAbs = 0.0001;
    const body = turb > 0.25 ? 0.18 : 0.72;
    for (let i = 0; i < height.length; i += 1) {
      const r = rho[i];
      if (r > 1) {
        height[i] = 0;
        continue;
      }
      const nx = Math.cos(ang[i]) * r;
      const ny = Math.sin(ang[i]) * r;
      let rr = r;
      let th = ang[i];
      if (turb > 0) {
        const wobble = Math.sin(nx * 9 + this.time * (1.1 + turb * 2.4)) * Math.sin(ny * 11 - this.time * 1.6);
        rr = clamp(r + turb * 0.16 * wobble, 0, 1);
        th += turb * 0.9 * Math.sin(nx * 6.5 + ny * 5.5 - this.time * 1.8);
      }
      let h = body * sampleProfile(this.j0, rr);
      let weight = body;
      for (let m = 0; m < modes.length; m += 1) {
        const mode = modes[m];
        const radial = sampleProfile(this.modeProfiles[m], rr);
        const wave = Math.cos(mode.m * th + mode.phase);
        const mag = mode.mag;
        h += mag * radial * wave;
        weight += mag;
      }
      if (turb > 0) {
        h += turb * 0.9 * Math.sin(nx * 14 + this.time * 2.2) * Math.sin(ny * 16 - this.time * 1.5);
        h += turb * 0.6 * Math.sin(nx * 7 + ny * 12 + this.time * 1.3);
      }
      h /= Math.max(0.001, weight);
      height[i] = h;
      const abs = Math.abs(h);
      if (abs > maxAbs) maxAbs = abs;
    }

    const data = this.image.data;
    const color = input.color;
    const depth = 0.72 + 0.28 * clamp((input.amp - 0.22) / 0.5, 0, 1);
    for (let i = 0; i < height.length; i += 1) {
      const o = i * 4;
      const r = rho[i];
      if (r > 1) {
        data[o] = 5;
        data[o + 1] = 6;
        data[o + 2] = 8;
        data[o + 3] = 255;
        continue;
      }
      let s = Math.min(1, Math.abs(height[i]) / maxAbs);
      if (s < 0.07) s *= s / 0.07;
      s = Math.pow(s, 0.78) * env * depth * (1 - r * r * 0.18);
      if (s < 0) s = 0;
      if (s > 1) s = 1;
      const spec = Math.min(1, s * s * 1.35);
      data[o] = byte(3 + color.r * s * 0.7 + 255 * spec * 0.58);
      data[o + 1] = byte(7 + color.g * s * 0.76 + 246 * spec * 0.5);
      data[o + 2] = byte(14 + color.b * s * 0.66 + 214 * spec * 0.32);
      data[o + 3] = 255;
    }
    this.bctx.putImageData(this.image, 0, 0);

    const ctx = this.ctx;
    const w = this.width;
    const h = this.cssHeight;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#070605";
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.buffer, cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
    this.strokeRim(ctx, cx, cy, radius, color, 0.95);
  }

  strokeRim(ctx, cx, cy, radius, color, alpha) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha})`;
    ctx.lineWidth = 1.75;
    ctx.stroke();
  }
}

function fillRadial(out, fn) {
  for (let i = 0; i < PROFILE; i += 1) out[i] = fn(i / (PROFILE - 1));
}

function sampleProfile(samples, r) {
  const x = clamp(r, 0, 1) * (PROFILE - 1);
  const i = Math.min(PROFILE - 2, Math.floor(x));
  const t = x - i;
  return samples[i] * (1 - t) + samples[i + 1] * t;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function byte(v) {
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v;
}
