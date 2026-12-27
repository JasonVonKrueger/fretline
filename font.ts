import type { engine } from "./engine";
import * as store from "./store";
type Font = { name: string; data: Uint8Array };
let api: ReturnType<typeof engine>,
  waiting: { resolve: () => void; reject: (e: unknown) => void } | null = null,
  changed: (message: string) => void;
export let name = "";
export let busy = false;
let attached = false,
  again = false,
  damaged = false;

const load = (data: Uint8Array, append: boolean) =>
  new Promise<void>((resolve, reject) => {
    waiting = { resolve, reject };
    api.loadSoundFont(data, append);
  });
async function builtin() {
  const r = await fetch("/soundfont/sonivox.sf2");
  if (!r.ok) throw Error("Built-in sound font missing");
  return new Uint8Array(await r.arrayBuffer());
}
// The last font with an instrument wins, so the built-in font only fills in
// what a custom font lacks.
async function apply(font?: Font | null) {
  const base = await builtin();
  damaged = false;
  await load(base, false);
  name = "";
  if (font) await load(font.data, true);
  name = font?.name || "";
}
async function run(task: () => Promise<string>): Promise<void> {
  if (busy) return;
  busy = true;
  changed("Loading sound font…");
  let message;
  try {
    message = await task();
  } catch (e) {
    message = "Sound font error • " + e;
  }
  busy = false;
  if (again) {
    again = false;
    return run(startup);
  }
  if (damaged) {
    damaged = false; // Try once, even if the repair itself fails.
    return run(repair);
  }
  changed(message);
}
const reset = async (message: string) => {
  await store.setFont(null).catch(() => {});
  await apply();
  return message;
};
export const choose = (file: File) =>
  run(async () => {
    const font = {
      name: file.name,
      data: new Uint8Array(await file.arrayBuffer()),
    };
    try {
      await apply(font);
    } catch {
      await apply(await store.readFont().catch(() => null));
      return "Cannot use " + file.name + " as a sound font.";
    }
    try {
      await store.setFont(font);
    } catch {
      return "Sound font loaded, but there was no room to save it.";
    }
    return "";
  });
export const useBuiltin = () => run(() => reset(""));
const repair = () =>
  reset("That sound font is damaged. Using the built-in one.");
async function startup() {
  const font = await store.readFont().catch(() => null);
  try {
    await apply(font);
    return "";
  } catch (e) {
    if (!font || again) throw e;
    return reset("Saved sound font failed. Using the built-in one.");
  }
}
const settle = () => {
  const w = waiting;
  waiting = null;
  return w;
};
export function init(
  a: ReturnType<typeof engine>,
  onChange: (message: string) => void,
) {
  api = a;
  changed = onChange;
}
// alphaTab creates its player with the first score, and replaces it for scores
// with an embedded recording. Each new player starts without a font.
export function attach() {
  const player = api.player;
  if (attached || !player) return;
  attached = true;
  player.soundFontLoaded.on(() => settle()?.resolve());
  player.soundFontLoadFailed.on((e) => {
    const w = settle();
    if (w) w.reject(e);
    // A damaged font can load but then fail when its instruments are read.
    else if (name) {
      damaged = true;
      run(repair); // Ignored while busy; the current run repairs it at the end.
    }
  });
  const ready = () => {
    if (busy) {
      again = true;
      settle()?.reject(Error("Player restarted"));
    } else run(startup);
  };
  player.ready.on(ready);
  if (player.isReady) ready();
}
