// Prototype: one Web Audio signal chain per track. Works the same in a live
// AudioContext and an OfflineAudioContext.
export type Preset = "none" | "clean" | "crunch" | "high" | "bass" | "drums";
export const presets: Record<Preset, string> = {
  none: "No amp",
  clean: "Clean",
  crunch: "Crunch",
  high: "High gain",
  bass: "Bass",
  drums: "Drum room",
};
export type Stem = { buffer: AudioBuffer; rms: number };
export type Setting = {
  preset: Preset;
  drive: number;
  volume: number;
  double: boolean;
};

const chain = (...nodes: AudioNode[]) => {
  nodes.reduce((a, b) => a.connect(b));
  return { in: nodes[0], out: nodes.at(-1)! };
};
const gain = (c: BaseAudioContext, value: number) =>
  new GainNode(c, { gain: value });
const eq = (
  c: BaseAudioContext,
  type: BiquadFilterType,
  frequency: number,
  gain = 0,
  Q = 0.7,
) => new BiquadFilterNode(c, { type, frequency, gain, Q });

// A valve-like curve: `bias` makes one side clip sooner, which adds warmth.
function valve(c: BaseAudioContext, bias: number) {
  const curve = new Float32Array(4097),
    rest = Math.tanh(bias);
  for (let i = 0; i < curve.length; i++)
    curve[i] = Math.tanh(((i - 2048) / 2048) * 6 + bias) - rest;
  return new WaveShaperNode(c, { curve, oversample: "4x" });
}
// Input level that the curve treats as unity.
const into = (c: BaseAudioContext, value: number) => gain(c, value / 6);

// A 4x12 guitar cabinet: little below 80 Hz or above 5 kHz. `shift` detunes
// the peaks so that two of them don't sound identical.
const cabinet = (c: BaseAudioContext, shift: number) => [
  eq(c, "highpass", 85, 0, 0.9),
  eq(c, "peaking", 125 * shift, 3.5, 1.2),
  eq(c, "peaking", 420 * shift, -2, 0.9),
  eq(c, "peaking", 2600 * shift, 4.5, 1.1),
  eq(c, "lowpass", 5200 * shift, 0, 0.9),
  eq(c, "lowpass", 6200 * shift, 0, 0.6),
];

function amp(c: BaseAudioContext, s: Setting, rms: number, shift = 1) {
  // Bring every part to the same level, so presets behave the same.
  const level = 0.12 / Math.max(rms, 0.005),
    drive = 2 ** ((s.drive - 50) / 16);
  switch (s.preset) {
    case "high":
      return chain(
        gain(c, level),
        eq(c, "highpass", 130),
        eq(c, "peaking", 850, 7, 0.6),
        into(c, 9 * drive),
        valve(c, 0.25),
        eq(c, "highpass", 60),
        eq(c, "lowpass", 7000),
        into(c, 3.5),
        valve(c, 0.1),
        eq(c, "lowshelf", 160, 1),
        eq(c, "peaking", 650, -1, 0.7),
        eq(c, "highshelf", 3000, 2),
        ...cabinet(c, shift),
        gain(c, 0.36),
      );
    case "crunch":
      return chain(
        gain(c, level),
        eq(c, "highpass", 100),
        eq(c, "peaking", 700, 4, 0.6),
        into(c, 4 * drive),
        valve(c, 0.35),
        eq(c, "highpass", 40),
        ...cabinet(c, shift),
        gain(c, 0.4),
      );
    case "clean":
      return chain(
        gain(c, level),
        eq(c, "highpass", 80),
        into(c, 0.9 * drive),
        valve(c, 0.2),
        eq(c, "peaking", 500, -2, 0.8),
        eq(c, "highshelf", 2500, 3),
        ...cabinet(c, shift),
        gain(c, 0.75),
      );
    case "bass":
      return chain(
        gain(c, level),
        new DynamicsCompressorNode(c, {
          threshold: -24,
          ratio: 4,
          attack: 0.01,
          release: 0.12,
        }),
        into(c, 1.6 * drive),
        valve(c, 0.2),
        eq(c, "highpass", 38),
        eq(c, "peaking", 90, 1, 0.9),
        eq(c, "peaking", 350, -1, 0.9),
        eq(c, "peaking", 1100, 8, 0.7),
        eq(c, "lowpass", 4200),
        gain(c, 0.32),
      );
    case "drums":
      return chain(
        gain(c, level),
        eq(c, "peaking", 70, 1, 1),
        eq(c, "peaking", 400, -1, 0.9),
        eq(c, "highshelf", 6000, 3),
        new DynamicsCompressorNode(c, {
          threshold: -20,
          ratio: 3,
          attack: 0.015,
          release: 0.1,
        }),
        gain(c, 0.9),
      );
    default:
      return chain(gain(c, level), gain(c, 0.8));
  }
}

// Room reverb: noise that dies away and gets darker.
function room(c: BaseAudioContext) {
  const n = Math.round(c.sampleRate * 1.1),
    buffer = new AudioBuffer({
      length: n,
      numberOfChannels: 2,
      sampleRate: c.sampleRate,
    });
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let seed = 7 + ch * 1000,
      low = 0;
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      const t = i / n,
        noise = (seed / 2147483647) * 2 - 1;
      low += (noise - low) * (0.6 - 0.5 * t);
      data[i] = low * (1 - t) * Math.exp(-5 * t);
    }
  }
  return new ConvolverNode(c, { buffer });
}

const sends: Record<Preset, number> = {
  none: 0,
  clean: 0.28,
  crunch: 0.16,
  high: 0.12,
  bass: 0.02,
  drums: 0.2,
};

/** Builds the studio mix. Start every source it returns at the same time. */
export function build(
  c: BaseAudioContext,
  stems: Stem[],
  settings: Setting[],
  out: AudioNode,
) {
  const reverb = room(c),
    mix = gain(c, 0.5),
    limit = new DynamicsCompressorNode(c, {
      threshold: -8,
      knee: 6,
      ratio: 8,
      attack: 0.004,
      release: 0.15,
    });
  reverb.connect(mix);
  mix.connect(limit).connect(out);
  const lfos: OscillatorNode[] = [];
  const sources = stems.map((stem, i) => {
    const s = settings[i],
      source = new AudioBufferSourceNode(c, { buffer: stem.buffer }),
      fader = gain(c, (s.volume / 100) ** 2),
      send = gain(c, sends[s.preset]);
    fader.connect(mix);
    fader.connect(send).connect(reverb);
    if (!s.double) {
      const a = amp(c, s, stem.rms);
      source.connect(a.in);
      a.out.connect(fader);
      return source;
    }
    // Two takes of the part, left and right. The second runs slightly late
    // and drifts, like a player recording it again.
    for (const [pan, late, shift] of [
      [-0.85, 0, 1],
      [0.85, 0.017, 1.06],
    ]) {
      const a = amp(c, s, stem.rms, shift),
        delay = new DelayNode(c, { delayTime: late, maxDelayTime: 0.1 });
      if (late) {
        const lfo = new OscillatorNode(c, { frequency: 0.23 });
        lfo.connect(gain(c, 0.004)).connect(delay.delayTime);
        lfos.push(lfo);
      }
      source.connect(delay).connect(a.in);
      a.out
        .connect(new StereoPannerNode(c, { pan }))
        .connect(gain(c, 0.75))
        .connect(fader);
    }
    return source;
  });
  return { sources, lfos };
}

/** Loudness of the parts that aren't silent. */
export function loudness(buffer: AudioBuffer) {
  const block = Math.round(buffer.sampleRate * 0.1),
    levels: number[] = [],
    data = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      buffer.getChannelData(i),
    );
  for (let i = 0; i + block <= buffer.length; i += block) {
    let sum = 0;
    for (const d of data)
      for (let j = i; j < i + block; j++) sum += d[j] * d[j];
    levels.push(sum / block / data.length);
  }
  const top = Math.max(0, ...levels),
    heard = levels.filter((x) => x > top / 1000);
  return Math.sqrt(heard.reduce((a, b) => a + b, 0) / (heard.length || 1));
}
