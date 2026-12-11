import { analyzeBuffer, formatSummary } from "./analyze.js";
import { AudioEngine, partialsFor } from "./audio.js";
import { beatingHz, consonance } from "./consonance.js";
import {
  CHORD_QUALITIES,
  CHURCH_MODES,
  diatonicChords,
  diatonicVoicing,
  inScale,
  modeById,
  noteLabel,
  pitchClass,
  qualityById,
  voicingFromKey,
  beatBand,
} from "./harmony.js";
import { dbToDrive } from "./pitch.js";
import { micPatternLevel } from "./physics.js";
import { WaterView } from "./water.js";

const STORE = "cyma.water.v1";
const CHAKRAS = [
  { hz: 396, name: "Root", color: "#E23B2F" },
  { hz: 417, name: "Sacral", color: "#F18A1E" },
  { hz: 528, name: "Solar plexus", color: "#E6B325" },
  { hz: 639, name: "Heart", color: "#3CB44A" },
  { hz: 741, name: "Throat", color: "#2E7BE6" },
  { hz: 852, name: "Third eye", color: "#5B4BDB" },
  { hz: 963, name: "Crown", color: "#C46BDB" },
];
const SCHUMANN = [
  { hz: 7.83, name: "Earth", earth: true },
  { hz: 14.3, name: "II" },
  { hz: 20.8, name: "III" },
  { hz: 27.3, name: "IV" },
  { hz: 33.8, name: "V" },
];
const PRESETS = [
  { id: "delta", name: "Delta", beat: 2, left: 200, right: 202, use: "Deep sleep, recovery" },
  { id: "theta", name: "Theta", beat: 6, left: 200, right: 206, use: "Meditation, drowsiness, anxiety" },
  { id: "alpha", name: "Alpha", beat: 10, left: 200, right: 210, use: "Relaxed, calm focus" },
  { id: "beta", name: "Beta", beat: 15, left: 200, right: 215, use: "Alert study and focus" },
  { id: "gamma", name: "Gamma", beat: 40, left: 200, right: 240, use: "Attention, memory" },
];
const WAVES = [
  { id: "sine", label: "Sine" },
  { id: "triangle", label: "Triangle" },
  { id: "sawtooth", label: "Saw" },
  { id: "square", label: "Square" },
];
const WHITES = [
  { semi: 0, name: "C" },
  { semi: 2, name: "D" },
  { semi: 4, name: "E" },
  { semi: 5, name: "F" },
  { semi: 7, name: "G" },
  { semi: 9, name: "A" },
  { semi: 11, name: "B" },
  { semi: 12, name: "C" },
];
const BLACKS = [
  { semi: 1, name: "C#", after: 0 },
  { semi: 3, name: "D#", after: 1 },
  { semi: 6, name: "F#", after: 3 },
  { semi: 8, name: "G#", after: 4 },
  { semi: 10, name: "A#", after: 5 },
];
const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const QUIET = { r: 214, g: 178, b: 92 };

const state = {
  hz: 528,
  wave: "sine",
  volume: 0.4,
  tuning: 432,
  sensitivity: 1.8,
  octave: 0,
  binauralOn: false,
  leftHz: 200,
  rightHz: 202,
  fmIndex: 0,
  fmRatio: 2,
  lfoRate: 0.35,
  lfoDepth: 0,
  preset: null,
  harmony: "single",
  modeId: "ionian",
  rootPc: 0,
  highlightNotes: true,
  viewMode: "physical",
};

let latched = [];
let latchedId = "";
const micHold = Array.from({ length: 6 }, () => ({ hz: 0, mag: 0, db: -99 }));
let micHoldCount = 0;
let micHoldHz = 0;
let micEnv = 0;

const engine = new AudioEngine();
const held = new Map();
let water = null;
let full = false;
let keysOpen = false;
let moreOpen = false;
let error = "";
let analysisToken = 0;
let recorder = null;
let recordChunks = [];
let recordMime = "video/webm";
let view = {
  hz: 0,
  amp: 0,
  score: 1,
  silent: true,
  quality: "Still",
  figure: "Still",
  layer: "",
  color: QUIET,
  beatHz: 0,
};

const $ = (id) => document.getElementById(id);

function mount() {
  loadState();
  const root = document.getElementById("app");
  root.innerHTML = template();
  const canvas = $("view");
  water = new WaterView(canvas);
  bind();
  const stage = $("stage");
  const observer = new ResizeObserver(() => water.resize());
  observer.observe(stage);
  water.resize();
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const drive = sampleDrive();
    water.frame({
      peaks: drive.peaks,
      amp: drive.amp,
      consonance: drive.score,
      silent: drive.silent,
      color: drive.color,
      beatHz: drive.beatHz,
      style: state.viewMode,
      dt,
    });
    view = { ...drive, figure: water.label };
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.setInterval(paintReadout, 120);
  paintReadout();
  refresh();
}

function template() {
  return `
    <div class="app" id="shell">
      <header>
        <div class="brand">
          <h1>CYMA</h1>
          <p>Visible sound</p>
          <a class="history-link" href="/cyma/history/">Version history</a>
        </div>
        <div class="readout" id="readout">
          <p class="hz" id="hz">—</p>
          <p class="meta" id="meta">Still</p>
          <p class="figure" id="figure">Still</p>
        </div>
        <div class="header-actions">
          <button type="button" class="stop" id="stop" aria-label="Stop">${icon("stop")} Stop</button>
          <button type="button" class="icon-btn" id="full" aria-label="Full screen" title="Full screen">${icon("full")}</button>
        </div>
      </header>
      <div class="stage" id="stage">
        <canvas id="view" aria-label="Water surface"></canvas>
        <div class="stage-bar" id="stage-bar" hidden>
          <button type="button" class="stage-btn" id="stage-mic">${icon("mic")} Mic</button>
          <button type="button" class="stage-btn stop is-on" id="stage-stop">${icon("stop")} Stop</button>
          <button type="button" class="stage-btn" id="stage-tools">Show controls</button>
        </div>
      </div>
      <section class="tools" id="tools">
        <div class="mode-switch" role="group" aria-label="Pattern mode">
          <button type="button" id="mode-physical" aria-pressed="true">Physical</button>
          <button type="button" id="mode-mandala" aria-pressed="false" title="Artistic figures, not a Faraday measurement">Mandala</button>
        </div>
        <p class="hint" id="mode-note">Physical: Faraday waves in the dish.</p>
        <p class="status" id="status"></p>
        <div id="mic-readout" hidden>
          <p class="mic-pitch" id="mic-pitch"></p>
          <p class="hint" id="mic-partials"></p>
          <canvas id="mic-spectrum" width="640" height="42" aria-hidden="true"></canvas>
        </div>
        <div class="chakras" id="chakras"></div>
        <div class="row row-5" id="sources">
          <button type="button" class="pill" id="mic" aria-label="Microphone">${icon("mic")} Mic</button>
          <button type="button" class="pill" id="tone" aria-label="Tone">Tone</button>
          <button type="button" class="pill" id="examine" aria-label="Examine an audio file" title="Decode a file, summarize the signal, and play it on the water">Examine</button>
          <button type="button" class="pill" id="keys" aria-label="Keyboard">${icon("keys")}</button>
          <button type="button" class="pill" id="more" aria-label="More controls">${icon("chevron")}</button>
        </div>
        <div class="meter" aria-hidden="true"><span id="meter"></span></div>
        <div id="binaural">
          <div class="binaural-head">
            <p class="group-label" style="margin:0">Binaural beats</p>
            <button type="button" class="mini" id="binaural-toggle" aria-pressed="false">Off</button>
          </div>
          <div class="row row-5 presets" id="presets"></div>
          <label class="slider" id="left-slider">Left ear</label>
          <label class="slider" id="right-slider">Right ear</label>
          <p class="beat-read" id="beat-read"></p>
          <p class="hint">Headphones. Both tones drive the dish, so the water shows the acoustic beat.</p>
        </div>
        <div class="row row-2" id="capture">
          <button type="button" class="pill" id="snapshot" aria-label="Save a PNG snapshot">Snapshot</button>
          <button type="button" class="pill" id="record" aria-label="Record video" aria-pressed="false">${icon("dot")} Record</button>
        </div>
        <section class="analysis" id="analysis" hidden>
          <h2>Signal summary</h2>
          <p class="file-name" id="analysis-file"></p>
          <dl>
            <div><dt>Dominant frequencies</dt><dd id="an-dom">—</dd></div>
            <div><dt>Spectral centroid</dt><dd id="an-cent">—</dd></div>
            <div><dt>Harmonic content</dt><dd id="an-harm">—</dd></div>
            <div><dt>Loudness</dt><dd id="an-loud">—</dd></div>
            <div><dt>Amplitude modulation</dt><dd id="an-mod">—</dd></div>
          </dl>
          <p class="note">These figures describe the signal — its frequencies, spectrum, loudness, and amplitude changes. They are not a medical reading.</p>
        </section>
        <div class="panel" id="keyboard" hidden></div>
        <div class="panel" id="more-panel" hidden></div>
      </section>
      <input id="file" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac" hidden />
    </div>
  `;
}

function bind() {
  $("chakras").innerHTML = CHAKRAS.map((c) => `
    <button type="button" class="chakra" data-hz="${c.hz}" data-name="${c.name}" aria-label="${c.name} ${c.hz} Hz">
      <i class="chakra-dot" style="background:${c.color}"></i>
      <span>${c.hz}</span>
    </button>
  `).join("");
  $("presets").innerHTML = PRESETS.map((p) => `
    <button type="button" class="preset" data-preset="${p.id}" aria-pressed="false"
      aria-label="${p.name}, ${p.beat} Hz beat, left ${p.left} Hz, right ${p.right} Hz. ${p.use}"
      title="${p.use}">
      <strong>${p.name}</strong>
      <em>${p.beat} Hz beat</em>
      <small>${p.use}</small>
    </button>
  `).join("");
  renderKeyboard();
  renderMore();

  $("stop").addEventListener("click", stopAll);
  $("stage-stop").addEventListener("click", stopAll);
  $("full").addEventListener("click", () => setFull(!full));
  $("stage-tools").addEventListener("click", () => setFull(false));
  $("mic").addEventListener("click", () => void toggleMic());
  $("stage-mic").addEventListener("click", () => void toggleMic());
  $("tone").addEventListener("click", () => {
    clearHeld();
    error = "";
    state.preset = matchedPreset();
    pushAudio();
    engine.playTone();
    refresh();
  });
  $("examine").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", () => {
    const file = $("file").files && $("file").files[0];
    $("file").value = "";
    if (file) void examine(file);
  });
  $("keys").addEventListener("click", () => {
    keysOpen = !keysOpen;
    refresh();
  });
  $("more").addEventListener("click", () => {
    moreOpen = !moreOpen;
    refresh();
  });
  $("mode-physical").addEventListener("click", () => setViewMode("physical"));
  $("mode-mandala").addEventListener("click", () => setViewMode("mandala"));
  $("snapshot").addEventListener("click", saveSnapshot);
  $("record").addEventListener("click", () => void toggleRecord());
  $("chakras").addEventListener("click", (event) => {
    const button = event.target.closest("[data-hz]");
    if (!button) return;
    setHz(Number(button.dataset.hz));
  });
  $("presets").addEventListener("click", (event) => {
    const button = event.target.closest("[data-preset]");
    if (!button) return;
    const preset = PRESETS.find((item) => item.id === button.dataset.preset);
    if (preset) applyPreset(preset);
  });
  mountSlider($("left-slider"), () => `${formatHz(state.leftHz)} Hz`, 40, 1000, 0.1, state.leftHz, (value) => {
    state.leftHz = clamp(value, 40, 1000);
    state.binauralOn = true;
    state.preset = matchedPreset();
    pushAudio();
    if (engine.source !== "tone") engine.playTone();
    refresh();
  });
  mountSlider($("right-slider"), () => `${formatHz(state.rightHz)} Hz`, 40, 1000, 0.1, state.rightHz, (value) => {
    state.rightHz = clamp(value, 40, 1000);
    state.binauralOn = true;
    state.preset = matchedPreset();
    pushAudio();
    if (engine.source !== "tone") engine.playTone();
    refresh();
  });
  $("binaural-toggle").addEventListener("click", () => {
    state.binauralOn = !state.binauralOn;
    state.preset = matchedPreset();
    clearHeld();
    pushAudio();
    if (state.binauralOn) engine.playTone();
    refresh();
  });
  const shell = $("shell");
  shell.addEventListener("dragover", (event) => event.preventDefault());
  shell.addEventListener("drop", (event) => {
    event.preventDefault();
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) void examine(file);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && full) setFull(false);
  });
}

function renderKeyboard() {
  const panel = $("keyboard");
  const low = noteHz(0);
  const high = noteHz(12);
  panel.innerHTML = `
    <div class="key-head">
      <div>
        <p class="group-label" style="margin:0">Keyboard · C${4 + state.octave}–C${5 + state.octave}</p>
        <p class="hint" id="harmony-caption" style="margin:0">C ${formatHz(low)} Hz · C ${formatHz(high)} Hz</p>
      </div>
      <div style="display:flex;gap:4px">
        <button type="button" class="oct" id="oct-down" aria-label="Octave down">−</button>
        <button type="button" class="oct" id="oct-up" aria-label="Octave up">+</button>
      </div>
    </div>
    <div>
      <p class="group-label">Chord</p>
      <div class="harmony" id="qualities"></div>
    </div>
    <div>
      <p class="group-label">Church modes</p>
      <div class="harmony" id="modes"></div>
    </div>
    <div id="mode-tools">
      <p class="group-label">Root</p>
      <div class="harmony" id="roots"></div>
      <p class="group-label">Diatonic chords</p>
      <div class="harmony" id="diatonic"></div>
    </div>
    <label class="highlight-toggle"><input id="highlight-notes" type="checkbox" /> Highlight chord notes</label>
    <div class="piano" id="piano"></div>
  `;
  $("qualities").innerHTML = CHORD_QUALITIES.map((item) => chordButton(item.id, item.name, item.subtitle, "data-quality")).join("");
  $("modes").innerHTML = CHURCH_MODES.map((item) => chordButton(item.id, item.name, item.subtitle, "data-mode")).join("");
  $("roots").innerHTML = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"].map((name, index) => `
    <button type="button" class="pill root-pill" data-root="${index}">${name}</button>
  `).join("");
  $("qualities").addEventListener("click", (event) => {
    const button = event.target.closest("[data-quality]");
    if (!button) return;
    state.harmony = button.dataset.quality;
    releaseLatched();
    paintKeys();
    refresh();
  });
  $("modes").addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (!button) return;
    state.harmony = "mode";
    state.modeId = button.dataset.mode;
    releaseLatched();
    paintKeys();
    refresh();
  });
  $("roots").addEventListener("click", (event) => {
    const button = event.target.closest("[data-root]");
    if (!button) return;
    state.rootPc = Number(button.dataset.root);
    releaseLatched();
    paintKeys();
  });
  $("diatonic").addEventListener("click", (event) => {
    const button = event.target.closest("[data-degree]");
    if (!button) return;
    toggleDiatonic(Number(button.dataset.degree));
  });
  $("highlight-notes").checked = state.highlightNotes;
  $("highlight-notes").addEventListener("change", () => {
    state.highlightNotes = $("highlight-notes").checked;
    paintKeys();
  });
  const piano = $("piano");
  for (const key of WHITES) piano.appendChild(makeKey("white-key", key.semi, key.name));
  for (const key of BLACKS) {
    const button = makeKey("black-key", key.semi, key.name);
    button.style.left = `calc(${((key.after + 1) / 8) * 100}% - 0.68rem)`;
    piano.appendChild(button);
  }
  $("oct-down").disabled = state.octave === -1;
  $("oct-up").disabled = state.octave === 1;
  $("oct-down").addEventListener("click", () => shiftOctave(-1));
  $("oct-up").addEventListener("click", () => shiftOctave(1));
  paintKeys();
}

function chordButton(id, name, subtitle, attr) {
  return `<button type="button" class="preset" ${attr}="${id}"><strong>${name}</strong><small>${subtitle}</small></button>`;
}

function makeKey(className, semi, name) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.semi = String(semi);
  button.setAttribute("aria-label", `${name} ${formatHz(noteHz(semi))} Hz`);
  button.innerHTML = `<span>${name}</span><span>${formatHz(noteHz(semi))}</span>`;
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    const tones = tonesForKey(semi);
    if (!tones) return;
    try { button.setPointerCapture(event.pointerId); } catch { /* pointer already released */ }
    held.set(event.pointerId, tones);
    for (const tone of tones) engine.noteOn(noteHz(tone));
    error = "";
    paintKeys();
    refresh();
  });
  const release = (event) => {
    const tones = held.get(event.pointerId);
    if (!tones) return;
    held.delete(event.pointerId);
    for (const tone of tones) engine.noteOff(noteHz(tone));
    paintKeys();
    refresh();
  };
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  return button;
}

function tonesForKey(semi) {
  if (state.harmony === "mode") {
    const mode = modeById(state.modeId);
    if (!mode || !inScale(semi, mode, state.rootPc)) return null;
    return [semi];
  }
  return voicingFromKey(semi, state.harmony);
}

function toggleDiatonic(degree) {
  const mode = modeById(state.modeId);
  if (!mode) return;
  const id = `${state.modeId}-${state.rootPc}-${degree}`;
  if (latchedId === id) {
    releaseLatched();
    paintKeys();
    return;
  }
  releaseLatched();
  const chord = diatonicChords(mode, state.rootPc)[degree];
  latched = diatonicVoicing(chord, 0);
  latchedId = id;
  for (const semi of latched) engine.noteOn(noteHz(semi));
  error = "";
  paintKeys();
  refresh();
}

function releaseHeld() {
  for (const tones of held.values()) {
    for (const semi of tones) engine.noteOff(noteHz(semi));
  }
  held.clear();
}

function releaseLatched() {
  for (const semi of latched) engine.noteOff(noteHz(semi));
  latched = [];
  latchedId = "";
}

function renderMore() {
  const panel = $("more-panel");
  panel.innerHTML = `
    <div class="row row-4" id="waves">
      ${WAVES.map((wave) => `<button type="button" class="pill" data-wave="${wave.id}">${wave.label}</button>`).join("")}
    </div>
    <label class="slider" id="freq-slider">Frequency</label>
    <div>
      <p class="group-label">Schumann · Earth 7.83</p>
      <div class="row row-5" id="schumann">
        ${SCHUMANN.map((item) => `<button type="button" class="pill" data-schumann="${item.hz}">${item.earth ? "7.83" : formatHz(item.hz)}</button>`).join("")}
      </div>
    </div>
    <div class="tune" id="tune">
      <button type="button" data-tuning="432">A 432</button>
      <button type="button" data-tuning="440">A 440</button>
    </div>
    <label class="slider" id="sens-slider">Mic sensitivity</label>
    <label class="slider" id="fm-slider">FM index</label>
    <label class="slider" id="lfo-slider">LFO depth</label>
    <label class="slider" id="vol-slider">Volume</label>
  `;
  mountSlider($("freq-slider"), () => `${formatHz(state.hz)} Hz`, 0, 1000, 1, hzToSlider(state.hz), (value) => {
    setHz(sliderToHz(value));
  });
  mountSlider($("sens-slider"), () => state.sensitivity.toFixed(1), 0.6, 4, 0.1, state.sensitivity, (value) => {
    state.sensitivity = value;
    save();
  });
  mountSlider($("fm-slider"), () => state.fmIndex.toFixed(1), 0, 6, 0.1, state.fmIndex, (value) => {
    state.fmIndex = value;
    pushAudio();
  });
  mountSlider($("lfo-slider"), () => `${Math.round(state.lfoDepth * 100)}%`, 0, 1, 0.01, state.lfoDepth, (value) => {
    state.lfoDepth = value;
    pushAudio();
  });
  mountSlider($("vol-slider"), () => `${Math.round(state.volume * 100)}%`, 0, 1, 0.01, state.volume, (value) => {
    state.volume = value;
    pushAudio();
  });
  $("waves").addEventListener("click", (event) => {
    const button = event.target.closest("[data-wave]");
    if (!button) return;
    state.wave = button.dataset.wave;
    pushAudio();
    refresh();
  });
  $("schumann").addEventListener("click", (event) => {
    const button = event.target.closest("[data-schumann]");
    if (!button) return;
    setHz(Number(button.dataset.schumann));
  });
  $("tune").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tuning]");
    if (!button) return;
    state.tuning = Number(button.dataset.tuning);
    releaseHeld();
    releaseLatched();
    save();
    renderKeyboard();
    refresh();
  });
  $("sens-slider").hidden = engine.source !== "mic";
  setViewMode(state.viewMode);
}

function mountSlider(label, display, min, max, step, value, onChange) {
  const title = label.textContent;
  label.innerHTML = `<span><span>${title}</span><b></b></span><input class="fader" type="range" min="${min}" max="${max}" step="${step}" />`;
  const input = label.querySelector("input");
  const out = label.querySelector("b");
  const paint = () => {
    out.textContent = display();
    input.setAttribute("aria-valuetext", display());
  };
  input.value = String(value);
  input.addEventListener("input", () => {
    onChange(Number(input.value));
    paint();
  });
  label.paint = paint;
  paint();
}

function refresh() {
  const source = engine.source;
  const playing = source !== "idle";
  $("stop").classList.toggle("is-on", playing);
  $("mic").classList.toggle("is-on", source === "mic");
  $("stage-mic").classList.toggle("is-on", source === "mic");
  $("tone").classList.toggle("is-on", source === "tone" && held.size === 0);
  $("examine").classList.toggle("is-on", source === "file");
  $("keys").classList.toggle("is-on", keysOpen);
  $("more").classList.toggle("is-on", moreOpen);
  $("more").classList.toggle("is-open", moreOpen);
  $("keyboard").hidden = !keysOpen;
  $("more-panel").hidden = !moreOpen;
  $("stage-bar").hidden = !full;
  $("tools").hidden = full;
  $("stage").classList.toggle("is-full", full);
  const fullBtn = $("full");
  fullBtn.setAttribute("aria-label", full ? "Show controls" : "Full screen");
  fullBtn.title = full ? "Show controls" : "Full screen";
  fullBtn.innerHTML = icon(full ? "close" : "full");

  for (const button of document.querySelectorAll("[data-preset]")) {
    const on = state.preset === button.dataset.preset && state.binauralOn && source === "tone";
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  const carrier = state.binauralOn ? (state.leftHz + state.rightHz) / 2 : state.hz;
  for (const button of document.querySelectorAll(".chakra")) {
    const hz = Number(button.dataset.hz);
    const on = source !== "idle" && (
      view.layer === button.dataset.name
      || (source === "tone" && held.size === 0 && !state.binauralOn && Math.abs(state.hz - hz) < 0.6)
      || (state.binauralOn && source === "tone" && held.size === 0 && Math.abs(carrier - hz) < 0.6)
    );
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  $("status").textContent = statusText();
  paintEars();
  if (moreOpen) paintMore();
  if (keysOpen) paintKeys();
}

function paintMore() {
  const panel = $("more-panel");
  if (!panel || panel.hidden) return;
  for (const button of panel.querySelectorAll("[data-wave]")) {
    button.classList.toggle("is-on", button.dataset.wave === state.wave);
    button.setAttribute("aria-pressed", button.dataset.wave === state.wave ? "true" : "false");
  }
  for (const button of panel.querySelectorAll("[data-schumann]")) {
    const on = engine.source === "tone" && !state.binauralOn && Math.abs(state.hz - Number(button.dataset.schumann)) < 0.05;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  for (const button of panel.querySelectorAll("[data-tuning]")) {
    button.classList.toggle("is-on", Number(button.dataset.tuning) === state.tuning);
    button.setAttribute("aria-pressed", Number(button.dataset.tuning) === state.tuning ? "true" : "false");
  }
  const freq = $("freq-slider");
  if (freq && document.activeElement !== freq.querySelector("input")) {
    freq.querySelector("input").value = String(hzToSlider(state.hz));
    freq.paint();
  }
  const sens = $("sens-slider");
  if (sens) sens.hidden = engine.source !== "mic";
}

function paintEars() {
  const beatHz = Math.abs(state.rightHz - state.leftHz);
  const band = beatBand(beatHz);
  const beat = $("beat-read");
  if (beat) beat.textContent = band ? `Beat ${formatHz(beatHz)} Hz · ${band}` : `Beat ${formatHz(beatHz)} Hz`;
  syncEarSlider("left-slider", state.leftHz);
  syncEarSlider("right-slider", state.rightHz);
  const toggle = $("binaural-toggle");
  if (toggle) {
    toggle.textContent = state.binauralOn ? "On" : "Off";
    toggle.classList.toggle("is-on", state.binauralOn);
    toggle.setAttribute("aria-pressed", state.binauralOn ? "true" : "false");
  }
}

function syncEarSlider(id, hz) {
  const label = $(id);
  if (!label || !label.paint) return;
  const input = label.querySelector("input");
  if (input && document.activeElement !== input) input.value = String(hz);
  label.paint();
}

function paintKeys() {
  const mode = state.harmony === "mode" ? modeById(state.modeId) : null;
  const sounding = soundingSemis();
  const fingered = fingeredSemis();
  const light = state.highlightNotes ? sounding : fingered;
  for (const button of document.querySelectorAll(".white-key, .black-key")) {
    const semi = Number(button.dataset.semi);
    const allowed = !mode || inScale(semi, mode, state.rootPc);
    const on = allowed && light.some((tone) => pitchClass(tone) === pitchClass(semi));
    button.dataset.scale = allowed ? "true" : "false";
    button.dataset.on = on ? "true" : "false";
    button.disabled = !allowed;
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  for (const button of document.querySelectorAll("[data-quality]")) {
    const on = state.harmony === button.dataset.quality;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  for (const button of document.querySelectorAll("[data-mode]")) {
    const on = state.harmony === "mode" && state.modeId === button.dataset.mode;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  const tools = $("mode-tools");
  if (tools) tools.hidden = state.harmony !== "mode";
  for (const button of document.querySelectorAll("[data-root]")) {
    const on = Number(button.dataset.root) === state.rootPc;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  const row = $("diatonic");
  if (row && mode) {
    const chords = diatonicChords(mode, state.rootPc);
    if (row.childElementCount !== chords.length) {
      row.innerHTML = chords.map((chord) => chordButton(String(chord.degree), chord.numeral, chord.subtitle, "data-degree")).join("");
    }
    for (const button of row.querySelectorAll("[data-degree]")) {
      const on = latchedId === `${state.modeId}-${state.rootPc}-${button.dataset.degree}`;
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }
  const caption = $("harmony-caption");
  if (caption) caption.textContent = harmonyCaption();
}

function soundingSemis() {
  const semis = [];
  for (const tones of held.values()) semis.push(...tones);
  semis.push(...latched);
  return semis;
}

function fingeredSemis() {
  const semis = [];
  for (const tones of held.values()) if (tones.length) semis.push(tones[0]);
  if (latched.length) semis.push(latched[0]);
  return semis;
}

function harmonyCaption() {
  const low = noteHz(0);
  const high = noteHz(12);
  const range = `C ${formatHz(low)} Hz · C ${formatHz(high)} Hz`;
  if (state.harmony === "mode") {
    const mode = modeById(state.modeId);
    return mode ? `${mode.name} from ${noteLabel(state.rootPc)} · ${mode.subtitle}. ${range}` : range;
  }
  const quality = qualityById(state.harmony);
  if (quality.id === "single") return `Single notes. ${range}`;
  const sounding = soundingSemis();
  const names = state.highlightNotes && sounding.length
    ? ` · ${[...new Set(sounding.map((semi) => noteLabel(semi)))].join(" ")}`
    : "";
  return `${quality.name} · ${quality.subtitle}${names}. ${range}`;
}

function paintReadout() {
  const hz = $("hz");
  const meta = $("meta");
  const figure = $("figure");
  const meter = $("meter");
  if (!hz || !meta || !figure || !meter) return;
  const silent = view.silent;
  hz.textContent = silent ? "—" : `${formatHz(view.hz)} Hz`;
  hz.style.color = silent ? "" : cssColor(view.color);
  const note = view.hz > 16 ? noteName(view.hz, state.tuning) : null;
  const parts = [view.quality];
  if (view.layer) parts.push(view.layer);
  if (note) parts.push(`${note.note} ${signed(note.cents)}`);
  meta.textContent = parts.join(" · ");
  figure.textContent = view.figure;
  meter.style.width = `${Math.round(view.amp * 100)}%`;
  meter.style.background = cssColor(view.color);
  paintMicReadout();
  const status = $("status");
  if (status && status.textContent !== statusText()) status.textContent = statusText();
  const source = engine.source;
  if ($("examine").classList.contains("is-on") !== (source === "file")) refresh();
  else if ($("stop").classList.contains("is-on") !== (source !== "idle")) refresh();
}

function statusText() {
  if (error) return error;
  const source = engine.source;
  if (source === "mic") {
    if (view.silent) return "Listening. The water holds until a tone rises above the noise.";
    if (view.quality === "Dissonant") return "The spectrum is inharmonic, so the surface keeps shifting.";
    if (view.quality === "Resonant") return "A steady tone. The water is holding its figure.";
    return view.layer
      ? `${view.layer} · ${formatHz(view.layerHz || view.hz)} Hz`
      : "The water is following the microphone.";
  }
  if (source === "file") {
    return engine.fileName ? `Playing ${engine.fileName} on the water.` : "Reading the file on the water.";
  }
  if (source === "piano") {
    if (view.quality === "Dissonant") return "These notes do not share a simple ratio, so the surface keeps shifting.";
    if (view.quality === "Resonant") return "The chord sits in a stable pattern on the water.";
    return "The water follows the piano.";
  }
  if (source === "tone") {
    if (view.quality === "Dissonant") return "These tones do not share a simple ratio, so the surface keeps shifting.";
    if (view.quality === "Still") return "Tone armed, but nothing is reaching the water.";
    if (Math.abs((view.hz || state.hz) - 7.83) < 0.08 && !state.binauralOn) {
      return "Earth 7.83 Hz. Wide waves on the water, then it holds.";
    }
    const preset = PRESETS.find((item) => item.id === state.preset);
    if (state.binauralOn && preset && held.size === 0) {
      return `${preset.name} · ${preset.beat} Hz beat on a ${preset.left} Hz carrier.`;
    }
    if (view.layer) return `${view.layer} · ${formatHz(view.hz)} Hz`;
    return "The water follows the tone.";
  }
  return "Quiet. Drops cross the water until there is sound.";
}

function sampleDrive() {
  const reading = engine.read();
  const source = engine.source;
  if (source !== "mic") {
    micEnv = 0;
    micHoldHz = 0;
  }
  let peaks = [];
  let amp = 0;
  let score = 1;
  let beatHz = 0;
  let heard = 0;
  const binauralOnly = state.binauralOn && engine.chord.length === 0 && source === "tone";
  if (source === "piano") {
    const funds = engine.fundamentals();
    if (funds.length) {
      peaks = partialsFor(funds, "sine");
      score = consonance(funds.map((hz) => ({ hz, mag: 1 })));
      heard = Math.min(...funds);
      beatHz = beatingHz(peaks);
    }
    const sensed = reading ? Math.min(1, reading.amp * 2.6) : 0;
    amp = funds.length ? faradayAmp(sensed, 0.48) : 0;
  } else if (source === "tone") {
    if (binauralOnly) {
      const pair = [
        { hz: state.leftHz, mag: 1 },
        { hz: state.rightHz, mag: 1 },
      ];
      peaks = pair;
      score = consonance(pair);
      beatHz = Math.abs(state.rightHz - state.leftHz);
      heard = (state.leftHz + state.rightHz) / 2;
    } else {
      const funds = engine.fundamentals();
      const shaped = state.fmIndex > 0.08 || state.lfoDepth > 0.08;
      if (shaped && reading && reading.count > 0) {
        peaks = reading.peaks;
        score = consonance(reading.peaks);
        heard = reading.hz || funds[0] || state.hz;
      } else if (funds.length) {
        peaks = partialsFor(funds, state.wave);
        score = consonance(funds.map((hz) => ({ hz, mag: 1 })));
        heard = funds[0];
      }
    }
    const sensed = reading ? Math.min(1, reading.amp * 2.6) : 0;
    amp = state.volume > 0.02 ? faradayAmp(sensed, 0.42) : 0;
  } else if (source === "mic" && reading) {
    const sensed = reading.rms * (state.sensitivity / 1.8);
    const drive = dbToDrive(20 * Math.log10(Math.max(sensed, 1e-8)));
    micEnv += (drive - micEnv) * (drive > micEnv ? 0.45 : 0.1);
    const voiced = reading.hz > 0 && reading.count > 0 && drive >= 0.08;
    if (voiced) {
      micHoldHz = reading.hz;
      micHoldCount = Math.min(reading.count, micHold.length);
      for (let i = 0; i < micHoldCount; i += 1) {
        micHold[i].hz = reading.peaks[i].hz;
        micHold[i].mag = reading.peaks[i].mag;
        micHold[i].db = reading.peaks[i].db;
      }
      for (let i = micHoldCount; i < micHold.length; i += 1) {
        micHold[i].hz = 0;
        micHold[i].mag = 0;
      }
    } else if (micEnv < 0.06) {
      micHoldHz = 0;
      micHoldCount = 0;
    }
    if (micHoldHz > 0 && micHoldCount > 0) {
      peaks = micHold;
      amp = micPatternLevel(micEnv);
      score = consonance(micHold);
      heard = micHoldHz;
      beatHz = beatingHz(micHold);
    }
  } else if (source !== "idle" && reading && reading.count > 0) {
    const scaled = Math.min(1, reading.amp * 1.5);
    if (scaled >= 0.045) {
      peaks = reading.peaks;
      amp = scaled;
      score = consonance(reading.peaks);
      heard = reading.hz;
      beatHz = beatingHz(reading.peaks);
    }
  }
  const silent = source === "idle" || peaks.length === 0 || amp < 0.02;
  const hz = silent ? 0 : heard;
  const color = silent ? colorForHz(state.hz) : colorForHz(hz || state.hz);
  const layer = silent ? "" : layerName(hz, peaks);
  return {
    peaks: silent ? [] : peaks,
    amp: silent ? 0 : amp,
    score: silent ? 1 : score,
    beatHz: silent ? 0 : beatHz,
    hz,
    silent,
    source,
    color,
    layer,
    layerHz: layer ? hz : 0,
    quality: qualityOf(hz, silent ? 1 : score, silent),
    partials: source === "mic" && !silent ? partialLine(peaks) : "",
    spectrum: source === "mic" && reading ? reading.spectrum : null,
  };
}

function partialLine(peaks) {
  const parts = [];
  for (let i = 0; i < peaks.length && parts.length < 4; i += 1) {
    if (peaks[i].mag > 0.05 && peaks[i].hz > 0) parts.push(`${formatHz(peaks[i].hz)} Hz`);
  }
  return parts.join(" · ");
}

function paintMicReadout() {
  const box = $("mic-readout");
  if (!box) return;
  const show = engine.source === "mic";
  box.hidden = !show;
  if (!show) return;
  const pitch = $("mic-pitch");
  const partials = $("mic-partials");
  if (view.silent) {
    if (pitch) pitch.textContent = "Listening";
    if (partials) partials.textContent = "No tone above the noise floor.";
  } else {
    const note = view.hz > 16 ? noteName(view.hz, state.tuning) : null;
    if (pitch) {
      pitch.textContent = note
        ? `${formatHz(view.hz)} Hz · ${note.note} ${signed(note.cents)}`
        : `${formatHz(view.hz)} Hz`;
    }
    if (partials) partials.textContent = view.partials ? `Partials ${view.partials}` : "";
  }
  const canvas = $("mic-spectrum");
  const bars = view.spectrum;
  if (!canvas || !bars) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#100e0c";
  ctx.fillRect(0, 0, w, h);
  const slot = w / bars.length;
  ctx.fillStyle = "#e0b15a";
  for (let i = 0; i < bars.length; i += 1) {
    const bh = (bars[i] / 255) * (h - 4);
    ctx.fillRect(i * slot + 1, h - 2 - bh, Math.max(1, slot - 2), bh);
  }
}

function clusterBeat(peaks) {
  const freqs = [];
  for (let i = 0; i < peaks.length; i += 1) {
    if (peaks[i].mag > 0.06 && peaks[i].hz > 0) freqs.push(peaks[i].hz);
  }
  if (freqs.length < 2) return 0;
  freqs.sort((a, b) => a - b);
  if (freqs[freqs.length - 1] / freqs[0] < 1.12) return freqs[freqs.length - 1] - freqs[0];
  return 0;
}

/** Default listening level stays just above onset. Full volume reaches disorder. */
function faradayAmp(sensed, floor) {
  const hot = Math.max(sensed, floor);
  return Math.min(1, hot * (0.42 + state.volume * 0.85));
}

function qualityOf(hz, score, silent) {
  if (silent) return "Still";
  if (Math.abs(hz - 7.83) < 0.08) return "Earth";
  if (score > 0.82) return "Resonant";
  if (score > 0.58) return "Harmonic";
  return "Dissonant";
}

function layerName(hz) {
  if (!(hz > 0)) return "";
  let best = null;
  let bestDistance = Infinity;
  for (const chakra of CHAKRAS) {
    const distance = Math.abs(Math.log(hz / chakra.hz));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = chakra;
    }
  }
  return best && bestDistance < 0.03 ? best.name : "";
}

function applyPreset(preset) {
  clearHeld();
  error = "";
  state.binauralOn = true;
  state.leftHz = preset.left;
  state.rightHz = preset.right;
  state.hz = preset.left;
  state.preset = preset.id;
  engine.setChord([]);
  pushAudio();
  engine.playTone();
  refresh();
}

function setHz(hz) {
  state.hz = clamp(hz, 7.83, 1200);
  if (state.binauralOn) {
    const beat = state.rightHz - state.leftHz;
    state.leftHz = clamp(state.hz, 40, 1000);
    state.rightHz = clamp(state.leftHz + beat, 40, 1000);
  }
  state.preset = matchedPreset();
  error = "";
  pushAudio();
  if (engine.source !== "tone") engine.playTone();
  refresh();
}

async function toggleMic() {
  error = "";
  if (engine.source === "mic") {
    stopAll();
    return;
  }
  clearHeld();
  try {
    const ok = await engine.listen();
    if (!ok && engine.source !== "mic") return;
    refresh();
  } catch (err) {
    engine.rest();
    const name = err && err.name;
    error = name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError"
      ? "Microphone blocked. Allow microphone access for this site, then try again."
      : "Microphone is unavailable in this browser. Allow access, or play a tone.";
    refresh();
  }
}

async function examine(file) {
  error = "";
  clearHeld();
  const token = ++analysisToken;
  showAnalysis(file.name || "audio", { reading: true });
  try {
    const buffer = await engine.loadFile(file);
    if (!buffer || token !== analysisToken) return;
    refresh();
    const summary = analyzeBuffer(buffer);
    if (token !== analysisToken) return;
    showAnalysis(engine.fileName, { summary });
  } catch {
    if (token !== analysisToken) return;
    error = "Couldn't read that file. Try mp3, wav, m4a, or ogg.";
    $("analysis").hidden = true;
    refresh();
  }
}

function showAnalysis(name, result) {
  const panel = $("analysis");
  panel.hidden = false;
  $("analysis-file").textContent = name;
  if (result.reading) {
    $("an-dom").textContent = "Reading the whole file…";
    $("an-cent").textContent = "—";
    $("an-harm").textContent = "—";
    $("an-loud").textContent = "—";
    $("an-mod").textContent = "—";
    return;
  }
  const text = formatSummary(result.summary);
  $("an-dom").textContent = text.dominant;
  $("an-cent").textContent = text.centroid;
  $("an-harm").textContent = text.harmonic;
  $("an-loud").textContent = text.loudness;
  $("an-mod").textContent = text.modulation;
}

function stopAll() {
  analysisToken += 1;
  clearHeld();
  engine.rest();
  error = "";
  refresh();
}

function clearHeld() {
  releaseHeld();
  releaseLatched();
  engine.setChord([]);
  paintKeys();
}

function shiftOctave(step) {
  state.octave = clamp(state.octave + step, -1, 1);
  releaseHeld();
  releaseLatched();
  save();
  renderKeyboard();
}

function setFull(next) {
  full = next;
  refresh();
  requestAnimationFrame(() => water && water.resize());
}

function saveSnapshot() {
  const canvas = $("view");
  canvas.toBlob((blob) => {
    if (!blob) {
      error = "Couldn't save a snapshot from this canvas.";
      refresh();
      return;
    }
    downloadBlob(blob, `cyma-water-${stamp()}.png`);
  }, "image/png");
}

async function toggleRecord() {
  if (recorder && recorder.state === "recording") {
    recorder.stop();
    return;
  }
  const canvas = $("view");
  if (!canvas.captureStream || typeof MediaRecorder === "undefined") {
    error = "This browser can't record the canvas.";
    refresh();
    return;
  }
  try {
    engine.arm();
  } catch {
    error = "Web Audio is unavailable, so the recording has no sound.";
    refresh();
  }
  try {
    const stream = canvas.captureStream(30);
    const extra = engine.recordStream();
    const track = extra && extra.getAudioTracks()[0];
    if (track) stream.addTrack(track);
    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
      "video/mp4",
    ];
    const mime = candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    recordMime = recorder.mimeType || mime || "video/webm";
    recordChunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) recordChunks.push(event.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(recordChunks, { type: recordMime });
      const ext = recordMime.includes("mp4") ? "mp4" : "webm";
      downloadBlob(blob, `cyma-water-${stamp()}.${ext}`);
      const button = $("record");
      button.classList.remove("is-recording");
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", "Record video");
      button.innerHTML = `${icon("dot")} Record`;
      recorder = null;
    };
    recorder.start(200);
    const button = $("record");
    button.classList.add("is-recording");
    button.setAttribute("aria-pressed", "true");
    button.setAttribute("aria-label", "Stop recording");
    button.innerHTML = `${icon("dot")} Stop`;
  } catch {
    error = "Couldn't start a recording in this browser.";
    refresh();
  }
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function pushAudio() {
  engine.setParams({
    hz: state.hz,
    wave: state.wave,
    fmRatio: state.fmRatio,
    fmIndex: state.fmIndex,
    lfoRate: state.lfoRate,
    lfoDepth: state.lfoDepth,
    volume: state.volume,
    binauralOn: state.binauralOn,
    leftHz: state.leftHz,
    rightHz: state.rightHz,
  });
  save();
}

function matchedPreset() {
  if (!state.binauralOn) return null;
  const hit = PRESETS.find((preset) => Math.abs(preset.left - state.leftHz) < 0.25 && Math.abs(preset.right - state.rightHz) < 0.25);
  return hit ? hit.id : null;
}

function noteHz(semi) {
  return state.tuning * 2 ** (-9 / 12) * 2 ** (state.octave + semi / 12);
}

function colorForHz(hz) {
  const stops = CHAKRAS.map((chakra) => ({ hz: chakra.hz, ...hex(chakra.color) }));
  if (!Number.isFinite(hz) || hz < 48) {
    const t = clamp((hz - 7.83) / 36, 0, 1);
    return mix(QUIET, stops[0], t * 0.45);
  }
  if (hz <= stops[0].hz) return mix(QUIET, stops[0], (hz - 48) / (stops[0].hz - 48));
  const last = stops[stops.length - 1];
  if (hz >= last.hz) return last;
  let index = 0;
  while (stops[index + 1].hz < hz) index += 1;
  const t = (Math.log(hz) - Math.log(stops[index].hz)) / (Math.log(stops[index + 1].hz) - Math.log(stops[index].hz));
  return mix(stops[index], stops[index + 1], t);
}

function noteName(hz, tuning) {
  const midi = Math.round(12 * Math.log2(hz / tuning) + 69);
  const pitch = tuning * 2 ** ((midi - 69) / 12);
  const cents = Math.round(1200 * Math.log2(hz / pitch));
  return { note: `${NOTES[(midi % 12 + 12) % 12]}${Math.floor(midi / 12) - 1}`, cents };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE) || localStorage.getItem("cyma.v2");
    if (!raw) return;
    const data = JSON.parse(raw);
    const waves = WAVES.map((wave) => wave.id);
    state.hz = clamp(Number(data.hz) || 528, 7.83, 1200);
    state.wave = waves.includes(data.wave) ? data.wave : "sine";
    state.volume = clamp(Number(data.volume) || 0.4, 0, 1);
    state.tuning = data.tuning === 440 ? 440 : 432;
    state.sensitivity = clamp(Number(data.sensitivity) || 1.8, 0.6, 4);
    state.octave = data.octave === -1 || data.octave === 1 ? data.octave : 0;
    state.fmIndex = clamp(Number(data.fmIndex) || 0, 0, 6);
    state.fmRatio = clamp(Number(data.fmRatio) || 2, 0.5, 8);
    state.lfoRate = clamp(Number(data.lfoRate) || 0.35, 0.05, 12);
    state.lfoDepth = clamp(Number(data.lfoDepth) || 0, 0, 1);
    state.leftHz = clamp(Number(data.leftHz) || 200, 40, 1000);
    state.rightHz = clamp(Number(data.rightHz) || 202, 40, 1000);
    state.viewMode = data.viewMode === "mandala" ? "mandala" : "physical";
  } catch { /* ignore unreadable settings */ }
}

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({
      hz: state.hz,
      wave: state.wave,
      volume: state.volume,
      tuning: state.tuning,
      sensitivity: state.sensitivity,
      octave: state.octave,
      fmIndex: state.fmIndex,
      fmRatio: state.fmRatio,
      lfoRate: state.lfoRate,
      lfoDepth: state.lfoDepth,
      leftHz: state.leftHz,
      rightHz: state.rightHz,
      viewMode: state.viewMode,
    }));
  } catch { /* private mode */ }
}

function setViewMode(mode) {
  state.viewMode = mode === "mandala" ? "mandala" : "physical";
  const physical = $("mode-physical");
  const mandala = $("mode-mandala");
  const note = $("mode-note");
  if (physical && mandala) {
    const artistic = state.viewMode === "mandala";
    physical.classList.toggle("is-on", !artistic);
    mandala.classList.toggle("is-on", artistic);
    physical.setAttribute("aria-pressed", artistic ? "false" : "true");
    mandala.setAttribute("aria-pressed", artistic ? "true" : "false");
    if (note) {
      note.textContent = artistic
        ? "Mandala: artistic figures, not a measurement."
        : "Physical: Faraday waves in the dish.";
    }
  }
  save();
}

function hzToSlider(hz) {
  const lo = Math.log(7.83);
  const hi = Math.log(1200);
  return Math.round(((Math.log(clamp(hz, 7.83, 1200)) - lo) / (hi - lo)) * 1000);
}

function sliderToHz(value) {
  const lo = Math.log(7.83);
  const hi = Math.log(1200);
  return Math.exp(lo + (value / 1000) * (hi - lo));
}

function formatHz(hz) {
  if (!Number.isFinite(hz) || hz < 1) return "—";
  if (hz < 40) return (Math.round(hz * 100) / 100).toFixed(2).replace(/\.?0+$/, "");
  const rounded = Math.round(hz * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function signed(cents) {
  if (!cents) return "±0";
  return cents > 0 ? `+${cents}` : String(cents);
}

function stamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function hex(value) {
  return {
    r: Number.parseInt(value.slice(1, 3), 16),
    g: Number.parseInt(value.slice(3, 5), 16),
    b: Number.parseInt(value.slice(5, 7), 16),
  };
}

function mix(a, b, t) {
  const amount = clamp(t, 0, 1);
  return {
    r: Math.round(a.r + (b.r - a.r) * amount),
    g: Math.round(a.g + (b.g - a.g) * amount),
    b: Math.round(a.b + (b.b - a.b) * amount),
  };
}

function cssColor(color) {
  return `rgb(${color.r}, ${color.g}, ${color.b})`;
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function icon(name) {
  const common = 'viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  if (name === "mic") return `<svg ${common}><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/></svg>`;
  if (name === "keys") return `<svg ${common}><path d="M18.5 8c-1.4 0-2.6-.8-3.2-2A6.87 6.87 0 0 0 2 9v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-8.5C22 9.6 20.4 8 18.5 8"/><path d="M2 14h20"/><path d="M6 14v4M10 14v4M14 14v4M18 14v4"/></svg>`;
  if (name === "chevron") return `<svg ${common}><path d="m6 9 6 6 6-6"/></svg>`;
  if (name === "full") return `<svg ${common}><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>`;
  if (name === "close") return `<svg ${common}><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>`;
  if (name === "stop") return `<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1.5" fill="currentColor"/></svg>`;
  if (name === "dot") return `<i class="record-dot" aria-hidden="true"></i>`;
  return "";
}

mount();
