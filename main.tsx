import { attach, unload, sync } from "./backing";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  FolderOpen,
  Library,
  Play,
  Pause,
  Square,
  Repeat2,
  Volume2,
  Settings,
  Maximize,
  SkipBack,
  ChevronLeft,
  ChevronRight,
  Timer,
  Eye,
  EyeOff,
  Guitar,
  SlidersHorizontal,
  PanelLeft,
  PanelRight,
  Star,
  Music2,
  Plus,
  Minus,
  AudioLines,
  Ellipsis,
  Gauge,
} from "lucide-react";
import * as store from "./store";
import * as font from "./font";
import { engine, parse, demo } from "./engine";
import { fillChords } from "./chords";
import { advance, bounds, time, clamp, shortcut } from "./logic";
import "./style.css";
import {
  awake,
  install,
  installed,
  installPrompt,
  mobile,
  watch,
} from "./mobile";
const el = (id: string) => document.getElementById(id)!;
const root = createRoot(el("root"));
let api: ReturnType<typeof engine>,
  sc: ReturnType<typeof parse>,
  songs: any[] = [],
  song: any,
  p: any = {},
  menu = "",
  query = "",
  sel = 0,
  bar = 1,
  playing = false,
  ready = false,
  msg = "Loading score…",
  drag = 0,
  training = false,
  count = 0,
  notes: any[] = [],
  tempo = 0,
  visual = "",
  filter = "";
const o = Object.assign(
  {
    speed: 100,
    volume: 80,
    zoom: 100,
    mode: 1,
    follow: true,
    left: innerWidth >= 1150,
    right: innerWidth >= 1450,
    bottom: true,
    metro: 65,
    click: 75,
    rows: -1,
  },
  JSON.parse(localStorage.fretline || "{}"),
);
function save() {
  localStorage.fretline = JSON.stringify(o);
  if (song)
    store
      .patch(song.id, { practice: song.practice, last: song.last })
      .catch(saveFailed);
  draw();
}
const saveFailed = () => alert("Library save failed");
let edits = 0;
function edit(s: any, fields: object) {
  edits++;
  Object.assign(s, fields);
  store.edit(s.id, fields).catch(saveFailed);
  draw();
}
// Pick up songs that other tabs added, changed or removed.
async function refresh() {
  let list, before;
  do {
    before = edits;
    list = await store.readAll();
  } while (before !== edits);
  songs = list.map((s) =>
    s.id === song?.id ? Object.assign(song, { fav: s.fav, list: s.list }) : s,
  );
  draw();
}
// Another tab may have practiced or removed this song since we listed it.
async function openStored(s: any) {
  try {
    const stored = await store.read(s.id);
    if (!stored) {
      await refresh();
      msg = "This song was removed in another tab.";
      return draw();
    }
    Object.assign(s, stored);
  } catch {
    // Storage is unavailable, so use the copy in memory.
  }
  open(s);
}
function configure() {
  Object.assign(api.settings.display, {
    scale: o.zoom / 115,
    systemPaddingTop: 8,
    systemPaddingBottom: 8,
    firstSystemPaddingTop: 10,
    staveProfile: o.mode,
    layoutMode: o.horizontal ? 1 : 0,
    barsPerRow: o.rows,
  });
  api.settings.player.scrollMode = o.follow ? 2 : 0;
  api.updateSettings();
  if (sc) api.render();
}
function audio() {
  api.masterVolume = o.volume / 100;
  api.playbackSpeed = o.speed / 100;
  api.metronomeVolume = o.metronome ? o.metro / 100 : 0;
  api.countInVolume = o.countIn ? o.click / 100 : 0;
}
function pref(k: string, v: any) {
  o[k] = v;
  if (["zoom", "mode", "horizontal", "follow", "rows"].includes(k)) configure();
  else if (ready) audio();
  save();
}
const flip = (k: string) => {
    if (o.focus && ["left", "right", "bottom"].includes(k)) {
      o.focus = false;
      pref(k, true);
    } else pref(k, !o[k]);
  },
  zoom = (d: number) => pref("zoom", clamp(o.zoom + d, 200, 40)),
  speed = (v: number) => pref("speed", clamp(Math.round(v), 200, 10));
function mix(i: number, change = {}) {
  const m = Object.assign(p.mix[i], change),
    t = [sc.tracks[i]];
  api.changeTrackMute(t, !!m.mute);
  api.changeTrackSolo(t, !!m.solo);
  api.changeTrackVolume(t, m.vol / 100);
}
function show(i: number, toggle = false) {
  sel = i;
  let a = p.visible as number[];
  p.visible = toggle
    ? a.includes(i)
      ? a.filter((x) => x !== i)
      : [...a, i]
    : [i];
  if (!p.visible.length) p.visible = [i];
  api.renderTracks(p.visible.map((x: number) => sc.tracks[x]));
  if (!playing) atCursor();
  save();
}
const total = () => sc.masterBars.length;
const tick = (n: number) =>
  n > total()
    ? api.tickCache!.getMasterBar(sc.masterBars.at(-1)!).end
    : api.tickCache!.getMasterBarStart(sc.masterBars[clamp(n, total()) - 1]);
function seek(n: number) {
  if (!ready) return;
  bar = clamp(n, total());
  api.tickPosition = tick(bar);
  draw();
}
// alphaTab reports beats of hidden tracks too.
const visibleNotes = (beats: any[]) =>
  beats
    .filter((b) => p.visible.includes(b.voice.bar.staff.track.index))
    .flatMap((b) => b.notes);
// alphaTab only reports beats during playback. While paused, look up the notes
// and bar under the cursor. Returns whether anything changed.
function atCursor(position = api.tickPosition) {
  if (!ready) return false;
  const found = api.tickCache?.findBeat(new Set<number>(p.visible), position);
  if (!found) return false;
  const next = visibleNotes(
      found.beatLookup.highlightedBeats.map((h) => h.beat),
    ),
    n = found.beat.voice.bar.index + 1;
  if (
    n === bar &&
    next.length === notes.length &&
    next.every((note, i) => note === notes[i])
  )
    return false;
  notes = next;
  bar = n;
  return true;
}
function section(dir: number) {
  const a = sc.masterBars.flatMap((m, i) => (m.section ? [i + 1] : []));
  seek(
    dir > 0
      ? a.find((n) => n > bar) || total()
      : a.findLast((n) => n < bar) || 1,
  );
}
function loop(a = p.a, b = p.b, on = true) {
  if (!ready) return;
  [p.a, p.b] = bounds(a, b, total());
  p.loop = on;
  api.isLooping = on;
  api.playbackRange = on
    ? { startTick: tick(p.a), endTick: tick(p.b + 1) - 1 }
    : null;
  if (on) seek(p.a);
  else training = false;
  save();
}
function stop() {
  training = false;
  count = 0;
  api.stop();
  draw();
}
function toggle() {
  if (!playing && !training && p.limit && count >= p.limit) count = 0;
  api.playPause();
}
function train() {
  if (mobile) menu = "";
  stop();
  training = true;
  speed(p.start);
  loop();
  api.play();
}
function open(s: any) {
  try {
    const next = parse(s.data);
    fillChords(next);
    if (!next.tracks.length || !next.masterBars.length)
      throw Error("Missing music");
    unload();
    api.stop();
    ready = playing = training = false;
    notes = [];
    bar = 1;
    sel = s.practice?.visible?.[0] || 0;
    count = 0;
    sc = next;
    song = s;
    p = s.practice ??= {
      a: 1,
      b: Math.min(4, total()),
      visible: [0],
      mix: sc.tracks.map(() => ({ vol: 100 })),
      saved: [],
      start: 50,
      target: 100,
      step: 5,
      reps: 3,
      seconds: 0,
    };
    s.last = Date.now();
    o.last = s.id;
    tempo = sc.tempo;
    menu = "";
    msg = "Rendering…";
    save();
    api.renderScore(sc, p.visible);
    font.attach();
    el("paper").scrollTo(0, 0);
  } catch (e) {
    msg = "Cannot open score. " + e;
    draw();
  }
}
async function load(files: FileList) {
  msg = "Reading files…";
  draw();
  let first,
    errors = [];
  for (const f of Array.from(files))
    try {
      const data = new Uint8Array(await f.arrayBuffer()),
        id = Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
        ).join("-");
      let s = songs.find((x) => x.id === id);
      if (!s) {
        const x = parse(data);
        if (!x.tracks.length || !x.masterBars.length) throw Error();
        s = {
          id,
          data,
          name: x.title || f.name,
          artist: x.artist,
          album: x.album,
          file: f.name,
          added: Date.now(),
        };
        songs.push(s);
      }
      edits++;
      await store.add(s).catch(saveFailed);
      first ??= s;
    } catch {
      errors.push(f.name);
    }
  if (first) await openStored(first);
  if (errors.length)
    alert("Unsupported or damaged file • " + errors.join(", "));
  msg = "";
  draw();
}
function adjacent(d: number) {
  if (songs.length)
    openStored(songs[(songs.indexOf(song) + songs.length + d) % songs.length]);
}
const full = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
const pick = () => el("files").click();
function panel(v: string) {
  menu = menu === v ? "" : v;
  draw();
}
function init() {
  api = engine(el("score"));
  configure();
  api.error.on((e) => {
    msg = "Player error • " + e;
    draw();
  });
  font.init(api, (message) => {
    if (message || msg === "Loading sound font…") msg = message;
    draw();
  });
  api.renderFinished.on(() => {
    if (msg === "Rendering…") msg = "";
    draw();
  });
  api.playerReady.on(() => {
    ready = true;
    audio();
    p.mix.forEach((_: any, i: number) => mix(i));
    loop(p.a, p.b, !!p.loop);
    if (!p.loop && p.position) seek(p.position);
    atCursor();
    draw();
  });
  api.playerStateChanged.on((e) => {
    playing = e.state === 1;
    if (!playing) sync(0, false, 100, 0, 0);
    awake(playing);
    draw();
  });
  api.activeBeatsChanged.on((e) => {
    notes = visibleNotes(e.activeBeats);
    const n = e.activeBeats.length ? e.activeBeats[0].voice.bar.index + 1 : bar;
    if (n !== bar || visual) {
      bar = p.position = n;
      draw();
    }
  });
  api.playerPositionChanged.on((e) => {
    if (!playing && atCursor(e.currentTick)) draw();
    sync(e.currentTime, playing, o.speed, p.offset || 0, p.blend ?? 80);
    if (el("clock"))
      el("clock").textContent = time(e.currentTime) + " / " + time(e.endTime);
    if (el("progress"))
      (el("progress") as HTMLInputElement).value = String(
        (e.currentTick / e.endTick) * 1000 || 0,
      );
    if (e.originalTempo && tempo !== e.originalTempo) {
      tempo = e.originalTempo;
      draw();
    }
  });
  api.playbackRangeChanged.on(({ playbackRange: r }) => {
    if (!ready || !r) return;
    const number = (t: number) =>
      sc.masterBars.findLastIndex((_, i) => tick(i + 1) <= t) + 1;
    p.a = number(r.startTick);
    p.b = number(r.endTick);
    save();
  });
  api.playerFinished.on(() => {
    if (!p.loop) return;
    count++;
    p.completed = (p.completed || 0) + 1;
    if (training) {
      const next = advance(o.speed, p.target, p.step, count, p.reps);
      if (!next) {
        training = false;
        api.pause();
      } else speed(next);
    } else if (p.limit && count >= p.limit) api.pause();
    save();
  });
  setInterval(() => {
    if (playing && o.track) {
      p.seconds++;
      if (p.seconds % 10 === 0) save();
    }
  }, 1000);
  store.onRemoteChange((change) => {
    refresh()
      .then(() => {
        if (change === "replaced" && song) return openStored(song);
      })
      .catch(() => {});
  });
  store
    .migrate()
    .then(store.readAll)
    .then(async (list) => {
      songs = list;
      if (!songs.length) {
        songs.push({
          id: "study",
          name: "Afterglow",
          artist: "Fretline Studies",
          data: demo,
          file: "Study.alphatex",
        });
        await store.add(songs[0]);
      }
      open(songs.find((s) => s.id === o.last) || songs[0]);
    })
    .catch((e) => {
      msg = String(e);
      draw();
    });
  window.onpagehide = save;
  window.ondragover = (e) => e.preventDefault();
  window.ondrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer) load(e.dataTransfer.files);
  };
  window.onpointerup = () => (drag = 0);
  window.onkeydown = (e) => {
    const t = e.target;
    const action =
      keys()[
        shortcut(
          e,
          t instanceof HTMLInputElement
            ? t.type
            : t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
              ? "text"
              : "",
        )
      ];
    if (action && sc) {
      e.preventDefault();
      action();
    }
  };
}
function change(i: number, k: string, v: any = !p.mix[i][k]) {
  mix(i, { [k]: v });
  save();
}
function viz(v: string) {
  if (mobile) menu = "";
  o.focus = false;
  visual = visual === v ? "" : v;
  if (!playing) atCursor();
  draw();
}
const keys = (): Record<string, () => unknown> => ({
  " ": toggle,
  Escape: () => (menu ? panel(menu) : stop()),
  Home: () => seek(1),
  End: () => seek(total()),
  ArrowLeft: () => seek(bar - 1),
  ArrowRight: () => seek(bar + 1),
  "Shift+ArrowLeft": () => section(-1),
  "Shift+ArrowRight": () => section(1),
  ArrowUp: () => speed(o.speed + 1),
  ArrowDown: () => speed(o.speed - 1),
  l: () => loop(p.a, p.b, !p.loop),
  "[": () => loop(bar, Math.max(bar, p.b)),
  "]": () => loop(Math.min(bar, p.a), bar),
  m: () => flip("metronome"),
  c: () => flip("countIn"),
  s: () => change(sel, "solo"),
  u: () => change(sel, "mute"),
  f: full,
  t: () => pref("mode", o.mode === 3 ? 1 : 3),
  n: () => pref("mode", o.mode === 2 ? 1 : 2),
  b: () => viz("Strings"),
  p: () => viz("Keys"),
  "+": () => zoom(10),
  "-": () => zoom(-10),
  "0": () => pref("zoom", 100),
  "Ctrl+o": pick,
  "Ctrl+f": () => panel("Library"),
  "Ctrl+,": () => panel("Settings"),
  "?": () => panel("Help"),
});
const btn = (label: string, icon: any, fn: () => unknown, on = false) => (
  <button
    title={label}
    aria-label={label}
    className={on ? "on" : ""}
    onClick={fn}
  >
    {icon}
  </button>
);
const range = (
  label: string,
  v: number,
  fn: (n: number) => void,
  max = 100,
  min = 0,
) => (
  <input
    type="range"
    aria-label={label}
    min={min}
    max={max}
    value={v}
    onChange={(e) => fn(+e.target.value)}
  />
);
const num = (
  label: string,
  v: number,
  fn: (n: number) => void,
  max = 200,
  min = 1,
) => (
  <input
    type="number"
    aria-label={label}
    key={label + v}
    min={min}
    max={max}
    defaultValue={v}
    onKeyDown={(e) => {
      if (e.key === "Enter") e.currentTarget.blur();
    }}
    onBlur={(e) => {
      const n = clamp(Math.round(+e.target.value), max, min);
      e.target.value = String(n);
      if (n !== v) fn(n);
    }}
  />
);
const colors = [
  "#f09e81",
  "#f1d97d",
  "#75c9e0",
  "#efb56c",
  "#bda2ef",
  "#91c89e",
];
function tracks(mixer = false) {
  return sc.tracks.map((t, i) => {
    const m = p.mix[i];
    return (
      <div
        className={"track " + (sel === i ? "chosen" : "")}
        key={i}
        style={{ borderLeftColor: colors[i % colors.length] }}
      >
        <button className="name" onClick={() => show(i)}>
          <Guitar />
          {t.name || "Track " + (i + 1)}
        </button>
        {mixer
          ? range("Track volume", m.vol, (v) => change(i, "vol", v), 160)
          : btn(
              "Visibility",
              p.visible.includes(i) ? <Eye /> : <EyeOff />,
              () => show(i, true),
            )}
        {btn("Mute " + t.name, "M", () => change(i, "mute"), m.mute)}
        {btn("Solo " + t.name, "S", () => change(i, "solo"), m.solo)}
        {mobile &&
          range("Track volume", m.vol, (v) => change(i, "vol", v), 160)}
      </div>
    );
  });
}
function practice() {
  return (
    <>
      <h3>
        Playback speed <strong>{o.speed}%</strong>
      </h3>
      {range("Speed", o.speed, speed, 200, 10)}
      <div className="row">
        {[50, 75, 100, 125].map((n) => (
          <button
            key={n}
            className={o.speed === n ? "on" : ""}
            onClick={() => speed(n)}
          >
            {n}%
          </button>
        ))}
      </div>
      <hr />
      <h3>Loop measures {btn("Toggle loop", "A–B", keys().l, p.loop)}</h3>
      <div className="row">
        {num("First measure", p.a, (a) => loop(a, p.b), total())} →{" "}
        {num("Last measure", p.b, (b) => loop(p.a, b), total())}
        {btn("Save loop", <Plus />, () => {
          const name = prompt("Loop name");
          if (name) {
            p.saved.push({ name, a: p.a, b: p.b });
            save();
          }
        })}
      </div>
      {mobile && (
        <div className="grid">
          <button onClick={keys()["["]}>Start at bar {bar}</button>
          <button onClick={keys()["]"]}>End at bar {bar}</button>
        </div>
      )}
      <label>
        Cycles (0 ∞){" "}
        {num(
          "Cycles",
          p.limit || 0,
          (v) => {
            p.limit = v;
            count = 0;
            save();
          },
          999,
          0,
        )}
      </label>
      {p.saved.map((s: any, i: number) => (
        <button key={i} onClick={() => loop(s.a, s.b)}>
          {s.name} · {s.a}–{s.b}
        </button>
      ))}
      <hr />
      <h3>Speed trainer</h3>
      {[
        ["start", "Start %"],
        ["target", "Target %"],
        ["step", "Increase %"],
        ["reps", "Cycles per speed"],
      ].map(([k, l]) => (
        <label key={k}>
          {l}
          {num(
            l,
            p[k],
            (v) => {
              p[k] = v;
              save();
            },
            200,
            ["start", "target"].includes(k) ? 10 : 1,
          )}
        </label>
      ))}
      <button
        className="primary wide"
        disabled={!ready || p.target < p.start}
        onClick={training ? stop : train}
      >
        {training ? "End training" : "Start training"}
      </button>
      <label>
        Completed cycles <b>{count}</b>
      </label>
    </>
  );
}
function timeline() {
  return (
    <footer>
      <div className="row">
        <b>Mixer</b>
        <button
          onClick={() => {
            p.mix.forEach((_: any, i: number) =>
              mix(i, { mute: false, solo: false, vol: 100 }),
            );
            save();
          }}
        >
          Reset
        </button>
        <b>Timeline</b>
        <span style={{ flex: 1 }} />
        {btn("Previous section", "«", () => section(-1))} Bar {bar} / {total()}{" "}
        {btn("Next section", "»", () => section(1))}
      </div>
      <div className="lanes">
        <div style={{ paddingTop: 21, width: 275, flexShrink: 0 }}>
          {tracks(true)}
        </div>
        <div className="timeline">
          {sc.masterBars.map((m, i) => {
            const n = i + 1;
            return (
              <div
                key={n}
                className={
                  "measure " +
                  (p.loop && n >= p.a && n <= p.b ? "region " : "") +
                  (bar === n ? "current" : "")
                }
                onPointerDown={(e) => {
                  drag = e.shiftKey ? p.a : n;
                  if (e.shiftKey) loop(drag, n);
                  else seek(n);
                }}
                onPointerEnter={() => {
                  if (drag) loop(drag, n);
                }}
              >
                <div title={m.section?.text}>
                  {n} {m.section?.text}
                </div>
                {sc.tracks.map((t) => (
                  <div
                    key={t.index}
                    className="clip"
                    style={{
                      background: t.staves[0].bars[i]?.isEmpty
                        ? "transparent"
                        : colors[t.index % colors.length],
                    }}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </footer>
  );
}
// Five octaves from C2, moved or widened for tracks that go beyond them.
const spans = new WeakMap<object, number[]>();
function keySpan() {
  let low = 36,
    high = 0;
  for (const i of p.visible) {
    const t = sc.tracks[i];
    if (!spans.has(t)) {
      const all = t.staves
        .filter((s) => !s.isPercussion)
        .flatMap((s) => s.bars)
        .flatMap((b) => b.voices)
        .flatMap((v) => v.beats)
        .flatMap((b) => b.notes)
        .map((n) => n.realValue);
      spans.set(
        t,
        all.reduce(([a, b], n) => [Math.min(a, n), Math.max(b, n)], [36, 0]),
      );
    }
    const [a, b] = spans.get(t)!;
    low = Math.min(low, a);
    high = Math.max(high, b);
  }
  low = Math.max(0, Math.floor(low / 12) * 12);
  return [low, Math.max(low + 60, Math.ceil(high / 12) * 12)];
}
// On narrow screens, keep the lit notes in view.
function reveal(e: HTMLElement | null) {
  if (!e || e.scrollWidth <= e.clientWidth) return;
  const lit = e.querySelector(".on")?.getBoundingClientRect(),
    box = e.getBoundingClientRect();
  if (lit && (lit.left < box.left || lit.right > box.right))
    e.scrollLeft += lit.left - box.left - (box.width - lit.width) / 2;
}
function board() {
  // The fretboard has one tuning, so it follows one track. The piano shows
  // every track in the score.
  const track = p.visible.includes(sel) ? sel : p.visible[0],
    tuning = sc.tracks[track].staves[0].tuning,
    name = (n: number) => "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ")[n % 12],
    // A new key for each note replays the flash when a pitch repeats.
    cell = (id: number, hit: any, off: string, label: any) => (
      <span key={hit ? id + "-" + hit.id : id} className={hit ? "on" : off}>
        {label}
      </span>
    );
  if (visual === "Strings") {
    const mine = notes.filter(
      (n) => n.beat.voice.bar.staff.track.index === track,
    );
    return (
      <div className="board" ref={(e) => reveal(e)}>
        {tuning.length ? (
          tuning.map((pitch, i) => (
            <div key={i}>
              {Array.from({ length: 25 }, (_, f) =>
                cell(
                  f,
                  mine.find(
                    (n) => n.string === tuning.length - i && n.fret === f,
                  ),
                  "",
                  f || name(pitch),
                ),
              )}
            </div>
          ))
        ) : (
          <p>This track has no strings. Try the piano view.</p>
        )}
      </div>
    );
  }
  const [low, high] = keySpan(),
    pitched = notes.filter((n) => !n.beat.voice.bar.staff.isPercussion);
  return (
    <div className="board" ref={(e) => reveal(e)}>
      <div>
        {Array.from({ length: high - low + 1 }, (_, i) =>
          cell(
            i,
            pitched.find((n) => n.realValue === low + i),
            name(i).length > 1 ? "black" : "white",
            name(i),
          ),
        )}
      </div>
    </div>
  );
}
async function backup() {
  await refresh().catch(() => {});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([
      JSON.stringify(songs.map((s) => ({ ...s, data: Array.from(s.data) }))),
    ]),
  );
  a.download = "Fretline.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function restore(f: File) {
  try {
    const list = JSON.parse(await f.text()).map((s: any) => {
      const data = new Uint8Array(s.data);
      const score = parse(data);
      return {
        ...s,
        data,
        practice:
          score.tracks.length === s.practice?.mix?.length
            ? s.practice
            : undefined,
      };
    });
    if (list.length && confirm("Replace your library with this backup?")) {
      try {
        await store.replaceAll(list);
      } catch {
        return saveFailed();
      }
      edits++;
      songs = list;
      open(list[0]);
    }
  } catch {
    alert("Invalid backup");
  }
}
function library() {
  return (
    <>
      <input
        autoFocus={!mobile} // It would open the phone keyboard.
        placeholder="Search titles, artists, files…"
        value={query}
        onChange={(e) => {
          query = e.target.value;
          draw();
        }}
      />
      <select
        value={filter}
        onChange={(e) => {
          filter = e.target.value;
          draw();
        }}
      >
        <option value="">Recent</option>
        <option>Favorites</option>
        {Array.from(new Set(songs.map((s) => s.list).filter(Boolean))).map(
          (x) => (
            <option key={x}>{x}</option>
          ),
        )}
      </select>
      {songs
        .filter(
          (s) =>
            (!filter || (filter === "Favorites" ? s.fav : s.list === filter)) &&
            [s.name, s.artist, s.album, s.file]
              .join(" ")
              .toLowerCase()
              .includes(query.toLowerCase()),
        )
        .sort((a, b) => b.last - a.last)
        .map((s) => (
          <div className="row" key={s.id}>
            {btn("Favorite", <Star />, () => edit(s, { fav: !s.fav }), s.fav)}
            <button onClick={() => openStored(s)}>
              {s.name} · {s.artist || s.file}
            </button>
            <button
              onClick={() => {
                edit(s, { list: prompt("Playlist", s.list) || "" });
              }}
            >
              Playlist
            </button>
            {s !== song && (
              <button
                onClick={() => {
                  if (confirm("Remove stored copy?")) {
                    edits++;
                    songs = songs.filter((x) => x !== s);
                    store.remove(s.id).catch(saveFailed);
                    draw();
                  }
                }}
              >
                ×
              </button>
            )}
          </div>
        ))}
      <hr />
      <button onClick={backup}>Export backup</button>
      <label>
        Restore
        <input
          type="file"
          accept=".json"
          onChange={(e) => restore(e.target.files![0])}
        />
      </label>
    </>
  );
}
function settings() {
  return (
    <>
      {menu === "Sound" && sc && (
        <>
          {mobile && (
            <label>
              Volume{" "}
              {range("Master volume", o.volume, (v) => pref("volume", v))}
            </label>
          )}
          <h3>Sound font</h3>
          <p>{font.name || "Built-in (SONiVOX)"}</p>
          <input
            type="file"
            aria-label="Sound font file"
            accept={mobile ? undefined : ".sf2,.sf3"}
            disabled={font.busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) font.choose(file);
            }}
          />
          {font.name && (
            <button disabled={font.busy} onClick={font.useBuiltin}>
              Use built-in
            </button>
          )}
          <p>
            Free fonts to download:{" "}
            <a
              href="https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/"
              target="_blank"
              rel="noreferrer"
            >
              MuseScore General
            </a>{" "}
            (SF3, 38 MB) or{" "}
            <a
              href="https://github.com/mrbumpy409/GeneralUser-GS"
              target="_blank"
              rel="noreferrer"
            >
              GeneralUser GS
            </a>{" "}
            (SF2, 31 MB).
          </p>
          <hr />
          <h3>Backing audio · session only</h3>
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => {
              if (e.target.files?.length) attach(e.target.files[0]);
            }}
          />
          <button onClick={unload}>Detach</button>
          <label>
            Delay (ms)
            {num(
              "Offset",
              (p.offset || 0) * 1000,
              (v) => {
                p.offset = v / 1000;
                save();
              },
              999999,
              -999999,
            )}
          </label>
          <label>
            Blend{" "}
            {range("Backing volume", p.blend ?? 80, (v) => {
              p.blend = v;
              save();
            })}
          </label>
          <hr />
        </>
      )}
      {["light", "darkSheet", "horizontal", "follow", "track"].map((k, i) => (
        <label key={k}>
          {
            [
              "Light theme",
              "Dark score",
              "Horizontal layout",
              "Follow playback",
              "Track practice time",
            ][i]
          }
          <input type="checkbox" checked={!!o[k]} onChange={() => flip(k)} />
        </label>
      ))}
      <label>
        Bars per row (−1 auto)
        {num("Bars", o.rows, (v) => pref("rows", v || -1), 16, -1)}
      </label>
      <label>
        Metronome {range("Click", o.metro, (v) => pref("metro", v))}
      </label>
      <label>
        Count-in {range("Count volume", o.click, (v) => pref("click", v))}
      </label>
      {[25, 40, 50, 60, 70, 75, 80, 90, 100, 110, 125, 150, 200].map((v) => (
        <button key={v} onClick={() => speed(v)}>
          {v}%
        </button>
      ))}
    </>
  );
}
const trackPanel = () => (
  <>
    <h2>
      Tracks <small>{sc.tracks.length}</small>
    </h2>
    {tracks()}
    <hr />
    <h3>Sections</h3>
    {sc.masterBars.map(
      (m, i) =>
        m.section && (
          <button
            className="wide"
            key={i}
            onClick={() => {
              if (mobile) menu = "";
              seek(i + 1);
            }}
          >
            {m.section.text} <small>{i + 1}</small>
          </button>
        ),
    )}
    <hr />
    <h3>Practice notes</h3>
    <textarea
      key={song.id}
      defaultValue={p.notes}
      placeholder="Add a note…"
      onChange={(e) => {
        p.notes = e.target.value;
        save();
      }}
    />
    <p>{time(p.seconds * 1000)} practiced</p>
  </>
);
const seekBar = () => (
  <input
    id="progress"
    type="range"
    aria-label="Seek"
    max={1000}
    defaultValue={0}
    onChange={(e) => {
      if (ready)
        api.tickPosition = (tick(total() + 1) * +e.target.value) / 1000;
    }}
  />
);
function mobileHeader() {
  return (
    <header>
      {btn("Library", <Library />, () => panel("Library"))}
      <div className="title">
        <b>{song?.name || "Fretline"}</b>
        {sc && (
          <small>
            {sc.tracks[sel]?.name} · Bar {bar}/{total()}
          </small>
        )}
      </div>
      <select
        aria-label="Notation"
        value={o.mode}
        onChange={(e) => pref("mode", +e.target.value)}
      >
        <option value={1}>Both</option>
        <option value={2}>Score</option>
        <option value={3}>Tab</option>
      </select>
    </header>
  );
}
function dock() {
  const k = keys();
  const tab = (name: string, icon: any) => (
    <button
      key={name}
      aria-label={name}
      className={menu === name ? "active" : ""}
      onClick={() => panel(name)}
    >
      {icon}
      {name}
    </button>
  );
  return (
    <div className="dock">
      <div className="seek">
        {seekBar()}
        <small id="clock">0:00</small>
      </div>
      <div className="transport">
        {btn("Metronome", <Timer />, k.m, o.metronome)}
        {btn("Beginning", <SkipBack />, k.Home)}
        {btn("Previous bar", <ChevronLeft />, k.ArrowLeft)}
        <button
          className="primary"
          aria-label={playing ? "Pause" : "Play"}
          disabled={!ready}
          onClick={k[" "]}
        >
          {playing ? <Pause /> : <Play fill="currentColor" />}
        </button>
        {btn("Next bar", <ChevronRight />, k.ArrowRight)}
        {btn("Loop", <Repeat2 />, k.l, p.loop)}
      </div>
      <div className="tabs">
        {tab("Tracks", <Guitar />)}
        {tab("Practice", <Gauge />)}
        {tab("Sound", <Volume2 />)}
        {tab("More", <Ellipsis />)}
      </div>
    </div>
  );
}
function more() {
  const k = keys();
  return (
    <>
      <label>
        Zoom
        <span className="row">
          {btn("Zoom out", <Minus />, k["-"])}
          {btn("Reset zoom", o.zoom + "%", k["0"])}
          {btn("Zoom in", <Plus />, k["+"])}
        </span>
      </label>
      <label>
        Tempo (BPM)
        {num(
          "BPM",
          Math.round((tempo * o.speed) / 100),
          (v) => speed((v * 100) / tempo),
          999,
        )}
      </label>
      <label>
        Count-in
        <input
          type="checkbox"
          checked={!!o.countIn}
          onChange={() => flip("countIn")}
        />
      </label>
      <div className="grid">
        <button className={visual === "Strings" ? "on" : ""} onClick={k.b}>
          Fretboard
        </button>
        <button className={visual === "Keys" ? "on" : ""} onClick={k.p}>
          Piano
        </button>
        <button onClick={() => adjacent(-1)}>Previous song</button>
        <button onClick={() => adjacent(1)}>Next song</button>
        <button onClick={() => panel("Settings")}>Settings</button>
        <button onClick={() => panel("Help")}>Help</button>
        {document.fullscreenEnabled && !installed && (
          <button onClick={full}>Full screen</button>
        )}
        {installPrompt && (
          <button className="primary" onClick={install}>
            Install app
          </button>
        )}
      </div>
      {!installed && !installPrompt && (
        <p>
          To install, use your browser's menu: Add to Home Screen. On iPhone and
          iPad it is under Share.
        </p>
      )}
    </>
  );
}
function draw() {
  const k = keys();
  root.render(
    <div
      className={"app" + (o.light ? " light" : "") + (mobile ? " mobile" : "")}
    >
      <input
        hidden
        multiple
        type="file"
        id="files"
        onChange={(e) => {
          load(e.target.files!);
          e.target.value = "";
        }}
      />
      {!mobile && (
        <nav>
          <strong>
            <AudioLines /> Fretline
          </strong>
          {[
            "File",
            "View",
            "Playback",
            "Sound",
            "Practice",
            "Tools",
            "Settings",
            "Help",
          ].map((x) => (
            <button key={x} onClick={() => panel(x)}>
              {x}
            </button>
          ))}
        </nav>
      )}
      {mobile ? (
        mobileHeader()
      ) : (
        <header>
          {btn(
            "Open file",
            <>
              <FolderOpen /> Open
            </>,
            pick,
          )}
          {btn("Library", <Library />, () => panel("Library"))}
          {sc && (
            <>
              {btn("Previous song", "‹", () => adjacent(-1))}
              {btn("Next song", "›", () => adjacent(1))}
              <i />
              <span style={{ flex: 1 }} />
              {btn("Beginning", <SkipBack />, k.Home)}
              {btn("Previous bar", <ChevronLeft />, k.ArrowLeft)}
              <button
                className="primary"
                disabled={!ready}
                title="Play / pause (Space)"
                onClick={k[" "]}
              >
                {playing ? <Pause /> : <Play fill="currentColor" />}
              </button>
              {btn("Stop", <Square />, stop)}
              {btn("Next bar", <ChevronRight />, k.ArrowRight)}
              <div className="readout">
                <b>
                  {sel + 1}. {sc.tracks[sel]?.name}
                </b>
                <small>
                  {bar}/{total()} · <span id="clock">0:00</span> · {tempo} BPM ·{" "}
                  {sc?.masterBars[bar - 1]?.timeSignatureNumerator}/
                  {sc?.masterBars[bar - 1]?.timeSignatureDenominator}
                </small>
              </div>
              {btn("Loop (L)", <Repeat2 />, k.l, p.loop)}
              {btn("Metronome (M)", <Timer />, k.m, o.metronome)}
              {btn("Count-in (C)", "1234", k.c, o.countIn)}
              {num("Speed %", o.speed, speed, 200, 10)}% <Music2 />
              {num(
                "BPM",
                Math.round((tempo * o.speed) / 100),
                (v) => speed((v * 100) / tempo),
                999,
              )}{" "}
              BPM
              <i />
              <Volume2 />
              {range("Master volume", o.volume, (v) => pref("volume", v))}
              <span style={{ flex: 1 }} />
              {btn("Zoom out", <Minus />, k["-"])}
              {btn("Reset zoom", o.zoom + "%", k["0"])}
              {btn("Zoom in", <Plus />, k["+"])}
              {btn("Full screen", <Maximize />, full)}
              {btn("Settings", <Settings />, () => panel("Settings"))}
            </>
          )}
        </header>
      )}
      {!mobile && (
        <div className="strip">
          {btn("Tracks", <PanelLeft />, () => flip("left"), !o.focus && o.left)}

          <select
            value={o.mode}
            onChange={(e) => pref("mode", +e.target.value)}
          >
            <option value={1}>Score + Tab</option>
            <option value={2}>Score</option>
            <option value={3}>Tab</option>
          </select>
          <b title={song?.artist}>{song?.name}</b>
          {btn(
            "Focus score",
            o.focus ? "Restore panels" : "Focus",
            () => flip("focus"),
            o.focus,
          )}
          {btn("Fretboard", "Fretboard", k.b, visual === "Strings")}
          {btn("Piano", "Piano", k.p, visual === "Keys")}
          {btn(
            "Mixer",
            <SlidersHorizontal />,
            () => flip("bottom"),
            !o.focus && o.bottom,
          )}
          {btn(
            "Practice",
            <PanelRight />,
            () => flip("right"),
            !o.focus && o.right,
          )}
        </div>
      )}
      {!mobile && seekBar()}
      <main>
        {sc && !mobile && !o.focus && o.left && <aside>{trackPanel()}</aside>}
        <section
          id="paper"
          data-horizontal={o.horizontal || false}
          className={o.darkSheet ? "dark" : ""}
        >
          <div id="score" />
        </section>
        {sc && !mobile && !o.focus && o.right && (
          <aside>
            <h2>Practice</h2>
            {practice()}
          </aside>
        )}
      </main>
      {sc && (mobile || !o.focus) && visual && board()}

      {mobile ? dock() : sc && !o.focus && o.bottom && timeline()}
      {msg && (
        <button
          className="msg"
          onClick={() => {
            msg = "";
            draw();
          }}
        >
          {msg}
        </button>
      )}
      {menu && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (!mobile && e.target === e.currentTarget) panel(menu);
          }}
          onClick={(e) => {
            if (mobile && e.target === e.currentTarget) panel(menu);
          }}
        >
          <article role="dialog" aria-label={menu}>
            <h2>
              {menu}
              <button
                aria-label={mobile ? "Close" : undefined}
                onClick={() => panel(menu)}
              >
                ×
              </button>
            </h2>
            {menu === "Tracks" && sc ? (
              trackPanel()
            ) : menu === "More" && sc ? (
              more()
            ) : menu === "Help" && mobile ? (
              <p>
                Tap the score to jump to a note. Open Library to add scores from
                your device. Use Tracks to choose, mute or solo parts, and
                Practice to change speed, set a loop or start the speed trainer.
                Zoom, fretboard and piano are under More.
              </p>
            ) : menu === "Help" ? (
              <p>
                Drop scores anywhere or use Ctrl+O. Space plays or pauses. Esc
                stops. Arrows move by bar or change speed. Shift + arrows jump
                sections. Drag the timeline to set a loop. L toggles looping, [
                and ] set endpoints. M metronome · C count-in · S solo · U mute
                · B fretboard · P piano · F fullscreen · T tab · N score · + / −
                zoom.
              </p>
            ) : menu === "File" || menu === "Library" ? (
              <>
                <button className="primary" onClick={pick}>
                  Open files
                </button>
                {library()}
              </>
            ) : menu === "Tools" && sc ? (
              <>
                {tracks(true)}
                <button onClick={k.b}>Fretboard</button>
                <button onClick={k.p}>Piano</button>
              </>
            ) : menu === "Practice" && sc ? (
              practice()
            ) : (
              settings()
            )}
          </article>
        </div>
      )}
    </div>,
  );
}
watch(() => {
  // Panels differ between layouts, so close any open one.
  menu = "";
  draw();
});
flushSync(draw);
init();
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js");
