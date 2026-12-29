// Prototype: renders each track on its own, then plays them through amps.
// Separate from the app: nothing here is imported by main.tsx.
import type { model } from "@coderline/alphatab";
import { parse } from "../engine.ts";
import { time } from "../logic.ts";
import {
  build,
  loudness,
  presets,
  type Preset,
  type Setting,
  type Stem,
} from "./amps.ts";
declare const alphaTab: typeof import("@coderline/alphatab");
const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const rate = 44100;
const file = el<HTMLInputElement>("file"),
  length = el<HTMLSelectElement>("length"),
  font = el<HTMLInputElement>("font"),
  play = el<HTMLButtonElement>("play"),
  seek = el<HTMLInputElement>("seek"),
  before = el<HTMLButtonElement>("before"),
  after = el<HTMLButtonElement>("after");
const say = (text: string) => (el("status").textContent = text);

const api = new alphaTab.AlphaTabApi(el("score"), {
  core: {
    scriptFile: location.origin + "/alphaTab.min.js",
    fontDirectory: "/font/",
  },
  player: { playerMode: alphaTab.PlayerMode.Disabled },
});

let stems: Stem[] = [],
  settings: Setting[] = [],
  current: AudioBuffer | undefined,
  currentLoudness = 0,
  studio = true,
  job = 0;

const drums = (t: model.Track) => t.staves.some((s) => s.isPercussion);
function guess(t: model.Track): Preset {
  const p = t.playbackInfo.program;
  if (drums(t)) return "drums";
  if (p === 30) return "high";
  if (p === 29) return "crunch";
  if (p >= 26 && p <= 28) return "clean";
  if (p >= 32 && p <= 39) return "bass";
  return "none";
}
const isGuitar = (p: Preset) => p === "high" || p === "crunch" || p === "clean";
// Mostly chords means a rhythm part, which is usually recorded twice.
function rhythm(t: model.Track) {
  let beats = 0,
    notes = 0;
  for (const s of t.staves)
    for (const b of s.bars)
      for (const v of b.voices)
        for (const x of v.beats)
          if (x.notes.length) {
            beats++;
            notes += x.notes.length;
          }
  return notes / (beats || 1) > 1.4;
}

/** Synthesizes the whole band, or one track by itself. */
async function render(
  sound: Uint8Array,
  seconds: number,
  tracks: number,
  only?: number,
) {
  const options = new alphaTab.synth.AudioExportOptions();
  options.soundFonts = [sound];
  options.sampleRate = rate;
  options.useSyncPoints = false;
  if (only !== undefined)
    for (let i = 0; i < tracks; i++)
      options.trackVolume.set(i, i === only ? 1 : 0);
  const exporter = await api.exportAudio(options);
  const chunks: Float32Array[] = [];
  let size = 0;
  try {
    while (!seconds || size < seconds * rate * 2) {
      const chunk = await exporter.render(2000);
      if (!chunk) break;
      chunks.push(chunk.samples);
      size += chunk.samples.length;
    }
  } finally {
    exporter.destroy();
  }
  const frames = size / 2,
    // Amps are mono, so only the full mix and drums keep both sides.
    stereo = only === undefined || drums(api.score!.tracks[only]),
    buffer = new AudioBuffer({
      length: Math.max(1, frames),
      numberOfChannels: stereo ? 2 : 1,
      sampleRate: rate,
    }),
    left = buffer.getChannelData(0),
    right = stereo ? buffer.getChannelData(1) : undefined;
  let at = 0;
  for (const samples of chunks)
    for (let i = 0; i < samples.length; i += 2, at++)
      if (right) {
        left[at] = samples[i];
        right[at] = samples[i + 1];
      } else left[at] = (samples[i] + samples[i + 1]) / 2;
  return buffer;
}

async function open() {
  const f = file.files?.[0];
  if (!f) return;
  const id = ++job;
  stop();
  position = 0;
  enable(false);
  try {
    say("Reading…");
    const score = parse(new Uint8Array(await f.arrayBuffer()));
    const own = font.files?.[0];
    const sound = new Uint8Array(
      own
        ? await own.arrayBuffer()
        : await (await fetch("/soundfont/sonivox.sf2")).arrayBuffer(),
    );
    if (id !== job) return;
    api.renderScore(score, [0]);
    const tracks = score.tracks,
      guesses = tracks.map(guess),
      started = performance.now();
    settings = tracks.map((t, i) => ({
      preset: guesses[i],
      drive: 50,
      volume: 80,
      double: (guesses[i] === "high" || guesses[i] === "crunch") && rhythm(t),
    }));
    const seconds = +length.value;
    say("Rendering the current sound…");
    const full = await render(sound, seconds, tracks.length);
    if (id !== job) return;
    // The sound font's distorted guitars are recordings of an amp already, so
    // start from its clean guitar instead.
    tracks.forEach((t, i) => {
      if (!isGuitar(guesses[i])) return;
      t.playbackInfo.program = 27;
      for (const s of t.staves)
        for (const b of s.bars)
          for (const v of b.voices)
            for (const x of v.beats)
              for (const a of x.automations)
                if (
                  a.type === alphaTab.model.AutomationType.Instrument &&
                  a.value >= 26 &&
                  a.value <= 30
                )
                  a.value = 27;
    });
    // Each export has its own worker. Three at once leaves room for the rest
    // of the computer.
    const made: Stem[] = [];
    let next = 0,
      done = 0;
    const show = () => say(`Rendering tracks… ${done} of ${tracks.length}`);
    show();
    await Promise.all(
      [0, 1, 2].map(async () => {
        while (next < tracks.length && id === job) {
          const i = next++,
            buffer = await render(sound, seconds, tracks.length, i);
          made[i] = { buffer, rms: loudness(buffer) };
          done++;
          if (id === job) show();
        }
      }),
    );
    if (id !== job) return;
    stems = made;
    current = full;
    currentLoudness = loudness(full);
    const took = (performance.now() - started) / 1000,
      bytes = [full, ...stems.map((s) => s.buffer)].reduce(
        (n, b) => n + b.length * b.numberOfChannels * 4,
        0,
      );
    table(tracks);
    seek.max = String(full.duration);
    await match();
    if (id !== job) return;
    enable(true);
    say(
      `Ready: ${time(full.duration * 1000)} of music, ${tracks.length} tracks, rendered in ${took.toFixed(1)} seconds using ${Math.round(bytes / 1e6)} MB.`,
    );
  } catch (e) {
    if (id === job) say("Could not prepare this score. " + e);
  }
}
function enable(on: boolean) {
  for (const x of [play, before, after, seek]) x.disabled = !on;
  document.querySelector("table")!.hidden = !on;
}

/** The studio mix as audio, for matching loudness. */
export async function bounce(from: number, seconds: number) {
  const c = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate),
    { sources, lfos } = build(c, stems, settings, c.destination);
  for (const l of lfos) l.start();
  for (const s of sources) s.start(0, from);
  return c.startRendering();
}
let studioGain = 1,
  matching = 0;
// Louder nearly always sounds better, so compare at equal loudness.
async function match() {
  const id = ++matching,
    seconds = Math.min(20, current!.duration),
    from = (current!.duration - seconds) / 2;
  const slice = new AudioBuffer({
    length: Math.floor(seconds * rate),
    numberOfChannels: 2,
    sampleRate: rate,
  });
  for (let ch = 0; ch < 2; ch++)
    slice.copyToChannel(
      current!
        .getChannelData(ch)
        .subarray(
          Math.floor(from * rate),
          Math.floor(from * rate) + slice.length,
        ),
      ch,
    );
  const level = loudness(await bounce(from, seconds));
  if (id !== matching) return;
  studioGain = level > 0.0001 ? loudness(slice) / level : 1;
  // A quiet sound font would leave both hard to hear.
  boost = Math.min(4, 0.1 / Math.max(0.01, currentLoudness));
  levels();
}

let context: AudioContext | undefined,
  nodes: AudioScheduledSourceNode[] = [],
  studioOut: GainNode | undefined,
  currentOut: GainNode | undefined,
  playing = false,
  position = 0,
  startedAt = 0,
  boost = 1;
const now = () =>
  playing ? position + context!.currentTime - startedAt : position;
function levels() {
  before.setAttribute("aria-pressed", String(!studio));
  after.setAttribute("aria-pressed", String(studio));
  if (!context) return;
  const t = context.currentTime;
  studioOut?.gain.setTargetAtTime(studio ? studioGain * boost : 0, t, 0.01);
  currentOut?.gain.setTargetAtTime(studio ? 0 : boost, t, 0.01);
}
async function start() {
  context ??= new AudioContext({ sampleRate: rate });
  await context.resume();
  studioOut = new GainNode(context, { gain: 0 });
  currentOut = new GainNode(context, { gain: 0 });
  studioOut.connect(context.destination);
  currentOut.connect(context.destination);
  // Both run together, so switching never loses the place.
  const { sources, lfos } = build(context, stems, settings, studioOut);
  const plain = new AudioBufferSourceNode(context, { buffer: current });
  plain.connect(currentOut);
  startedAt = context.currentTime + 0.05;
  for (const l of lfos) l.start(startedAt);
  for (const s of [...sources, plain]) s.start(startedAt, position);
  nodes = [...sources, plain, ...lfos];
  playing = true;
  play.textContent = "Pause";
  levels();
}
function stop() {
  if (playing) position = Math.max(0, now());
  for (const n of nodes) n.stop();
  nodes = [];
  studioOut?.disconnect();
  currentOut?.disconnect();
  playing = false;
  play.textContent = "Play";
}
let timer = 0;
/** Rebuilds the amps after a change, keeping the place. */
function changed() {
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    if (playing) {
      stop();
      await start();
    }
    await match();
  }, 150);
}

function table(tracks: model.Track[]) {
  el("tracks").replaceChildren(
    ...tracks.map((t, i) => {
      const s = settings[i],
        row = document.createElement("tr"),
        name = document.createElement("th"),
        amp = document.createElement("select"),
        cell = (x: HTMLElement) => {
          const td = document.createElement("td");
          td.append(x);
          return td;
        },
        input = (type: string, label: string) => {
          const x = document.createElement("input");
          x.type = type;
          x.setAttribute("aria-label", label + ", " + t.name);
          return x;
        };
      name.scope = "row";
      name.textContent = t.name || "Track " + (i + 1);
      for (const [value, label] of Object.entries(presets))
        amp.add(new Option(label, value));
      amp.value = s.preset;
      amp.setAttribute("aria-label", "Amp, " + t.name);
      amp.onchange = () => {
        s.preset = amp.value as Preset;
        changed();
      };
      const slider = (key: "drive" | "volume") => {
        const x = input("range", key);
        x.value = String(s[key]);
        x.oninput = () => {
          s[key] = +x.value;
          changed();
        };
        return x;
      };
      const double = input("checkbox", "Double");
      double.checked = s.double;
      double.onchange = () => {
        s.double = double.checked;
        changed();
      };
      row.append(
        name,
        ...[amp, slider("drive"), slider("volume"), double].map(cell),
      );
      return row;
    }),
  );
}

file.onchange = length.onchange = font.onchange = open;
play.onclick = () => (playing ? stop() : start());
before.onclick = () => ((studio = false), levels());
after.onclick = () => ((studio = true), levels());
seek.oninput = async () => {
  const was = playing;
  stop();
  position = +seek.value;
  if (was) await start();
};
setInterval(() => {
  if (!current) return;
  if (playing && now() >= current.duration) {
    stop();
    position = 0;
  }
  const at = Math.max(0, now());
  if (playing) seek.value = String(at);
  el("clock").textContent = time(at * 1000);
}, 200);
// For the test script.
Object.assign(window, {
  studio: {
    bounce,
    get state() {
      return { stems, settings, current, studioGain, playing, now: now() };
    },
  },
});
