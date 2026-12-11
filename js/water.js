import { planMandala } from "./mandala.js";
import { patternLabel, planModes, surfaceHeight } from "./physics.js";

const SIZE = 304;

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
    this.drip = new Float32Array(SIZE * SIZE);
    this.drops = [
      { age: 0.9, amp: 0.42 },
    ];
    this.nextDrop = 6.4;
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.mix = 0;
    this.styleMix = 0;
    this.ka = 40;
    this.gain = 1;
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
    const wantStyle = input.style === "mandala" ? 1 : 0;
    this.styleMix += (wantStyle - this.styleMix) * (1 - Math.exp(-dt / 0.48));
    if (this.styleMix < 0.001) this.styleMix = 0;
    if (this.styleMix > 0.999) this.styleMix = 1;
    const physical = planModes(input.peaks, input.amp, input.consonance, this.time);
    const heard = input.spectrum && input.spectrum.length ? input.spectrum : input.peaks;
    const mandala = this.styleMix > 0.004 ? planMandala(heard, input.amp, input.consonance, this.time) : physical;
    this.measure = this.styleMix > 0.5 && mandala.measure ? mandala.measure : null;
    const shown = this.styleMix > 0.5 ? mandala : physical;
    const driven = !input.silent && ((physical.waves && physical.waves.length) || (mandala.waves && mandala.waves.length));
    if (driven && shown.waves && shown.waves[0] && shown.waves[0].ka) this.ka = shown.waves[0].ka;
    this.gain = shown.gain || (driven ? 1 : 0);
    const target = driven ? 1 : 0;
    const tau = target
      ? (this.ka > 200 ? 0.34 : 0.52)
      : (this.reducedMotion ? 2.6 : 1.8);
    this.mix += (target - this.mix) * (1 - Math.exp(-dt / tau));
    if (this.mix < 0.001) this.mix = 0;
    if (this.mix > 0.999) this.mix = 1;
    this.advanceDrips(dt);
    if (driven) this.computeField(physical, mandala, input);
    this.label = this.mix < 0.35 ? "Ripples" : patternLabel(shown);
    this.paintBlend(input.color);
  }

  advanceDrips(dt) {
    const calm = this.reducedMotion;
    this.nextDrop -= dt;
    if (this.nextDrop <= 0) {
      this.drops.push({
        age: 0,
        amp: calm ? 0.16 + Math.random() * 0.08 : 0.32 + Math.random() * 0.14,
      });
      this.nextDrop = calm ? 8 + Math.random() * 6 : 5 + Math.random() * 4;
    }
    const life = calm ? 11 : 9;
    for (let i = this.drops.length - 1; i >= 0; i -= 1) {
      this.drops[i].age += dt;
      if (this.drops[i].age > life) this.drops.splice(i, 1);
    }
  }

  ripple(r) {
    const calm = this.reducedMotion;
    const breath = 0.86 + 0.14 * (0.5 + 0.5 * Math.sin(this.time * (calm ? 0.22 : 0.32)));
    let h = (calm ? 0.0015 : 0.003) * Math.sin(r * 18 + this.time * 0.28) * (0.75 + 0.25 * Math.sin(this.time * 0.2));
    const capSpeed = calm ? 0.14 : 0.26;
    const gravSpeed = calm ? 0.06 : 0.11;
    for (let i = 0; i < this.drops.length; i += 1) {
      const drop = this.drops[i];
      const age = drop.age;
      const front = capSpeed * age;
      const dampCap = Math.exp(-age * (calm ? 1.7 : 1.15));
      const xc = (r - front) / 0.12;
      h += drop.amp * 0.7 * dampCap * Math.exp(-(xc * xc) * 0.35) * Math.cos(xc * 2.2);
      const tail = gravSpeed * age;
      const dampGrav = Math.exp(-age * (calm ? 0.7 : 0.42));
      const xg = (r - tail) / 0.16;
      h += drop.amp * 0.85 * dampGrav * Math.exp(-(xg * xg) * 0.55) * Math.cos(xg * 1.15);
      if (age < 0.5) h += drop.amp * 0.22 * (1 - age / 0.5) * Math.exp(-(r * r) / 0.01);
    }
    return h * breath * (calm ? 0.55 : 1);
  }

  computeField(physical, mandala, input) {
    this.stillKey = "";
    const beat = input.beatHz > 0.35 ? Math.min(input.beatHz, 16) : 0;
    const pulse = beat ? 0.5 + 0.5 * Math.sin(this.time * beat * Math.PI * 2) : 1;
    const turb = (this.styleMix > 0.5 ? mandala.turb : physical.turb) || 0;
    this.beatEnv = beat ? 1 - (0.18 + turb * 0.35) * (1 - pulse) : 1;
    const height = this.height;
    const rho = this.rho;
    const ang = this.ang;
    const time = this.time;
    const mandalaAmount = this.styleMix;
    const physicalAmount = 1 - mandalaAmount;
    for (let i = 0; i < height.length; i += 1) {
      const r = rho[i];
      if (r > 1) {
        height[i] = 0;
        continue;
      }
      const nx = Math.cos(ang[i]) * r;
      const ny = Math.sin(ang[i]) * r;
      let h = 0;
      if (physicalAmount > 0.004) h += physicalAmount * surfaceHeight(physical, nx, ny, time);
      if (mandalaAmount > 0.004) h += mandalaAmount * surfaceHeight(mandala, nx, ny, time);
      height[i] = h;
    }
  }

  paintBlend(color) {
    const mix = this.mix;
    const drip = this.drip;
    const rho = this.rho;
    const height = this.height;
    for (let i = 0; i < drip.length; i += 1) drip[i] = rho[i] > 1 ? 0 : this.ripple(rho[i]);
    const data = this.image.data;
    const env = this.beatEnv || 1;
    const gain = this.gain || 1;
    for (let i = 0; i < height.length; i += 1) {
      const o = i * 4;
      const r = rho[i];
      if (r > 1) {
        data[o] = 4;
        data[o + 1] = 5;
        data[o + 2] = 7;
        data[o + 3] = 255;
        continue;
      }
      const y = Math.floor(i / SIZE);
      const x = i - y * SIZE;
      const h = drip[i] * (1 - mix) + height[i] * mix;
      const left = x > 0 ? drip[i - 1] * (1 - mix) + height[i - 1] * mix : h;
      const right = x + 1 < SIZE ? drip[i + 1] * (1 - mix) + height[i + 1] * mix : h;
      const up = y > 0 ? drip[i - SIZE] * (1 - mix) + height[i - SIZE] * mix : h;
      const down = y + 1 < SIZE ? drip[i + SIZE] * (1 - mix) + height[i + SIZE] * mix : h;
      const hx = (right - left) * 0.5;
      const hy = (down - up) * 0.5;
      const slope = Math.min(1, Math.hypot(hx, hy) * 3.2);
      const nxL = -hx * 5;
      const nyL = -hy * 5;
      const nzL = 1;
      const inv = 1 / Math.hypot(nxL, nyL, nzL);
      const light = Math.max(0, (nxL * 0.4 + nyL * -0.2 + nzL * 0.9) * inv);
      const spec = (light ** 14) * (0.35 + slope) * (0.06 + 0.94 * mix);
      const crest = Math.pow(Math.min(1, Math.max(0, h) / (mix > 0.45 ? 1.55 : 0.42)), mix > 0.45 ? 0.58 : 0.85);
      const idleDim = 0.52 + 0.48 * mix;
      const lit = Math.min(1, crest * 0.92 + spec * 0.55) * (mix > 0.2 ? env : 1) * (0.55 + 0.45 * gain) * idleDim;
      const cr = color.r * mix + 176 * (1 - mix);
      const cg = color.g * mix + 198 * (1 - mix);
      const cb = color.b * mix + 206 * (1 - mix);
      data[o] = byte(6 + cr * lit * 0.8 + 255 * spec);
      data[o + 1] = byte(12 + cg * lit * 0.72 + 236 * spec);
      data[o + 2] = byte(18 + cb * lit * 0.55 + 200 * spec);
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

function byte(v) {
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v;
}
