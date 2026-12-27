import type { model } from "@coderline/alphatab";
// Many files name their chords without saying how to play them, which draws
// empty diagrams. This works out a usual fingering from the name.

// Semitones above the root: needed notes | notes that may be left out.
const kinds: Record<string, string> = {
  "": "0 4 7",
  m: "0 3 7",
  5: "0 7",
  b5: "0 4 6",
  dim: "0 3 6",
  aug: "0 4 8",
  sus2: "0 2 7",
  sus4: "0 5 7",
  add4: "0 4 5|7",
  madd4: "0 3 5|7",
  add9: "0 2 4|7",
  madd9: "0 2 3|7",
  addb9: "0 1 4|7",
  6: "0 4 9|7",
  m6: "0 3 9|7",
  69: "0 2 4 9|7",
  7: "0 4 10|7",
  m7: "0 3 10|7",
  maj7: "0 4 11|7",
  mmaj7: "0 3 11|7",
  dim7: "0 3 6 9",
  m7b5: "0 3 6 10",
  "7b5": "0 4 6 10",
  "7#5": "0 4 8 10",
  "7b9": "0 1 4 10|7",
  "7#9": "0 3 4 10|7",
  "7sus4": "0 5 10|7",
  9: "0 2 4 10|7",
  m9: "0 2 3 10|7",
  maj9: "0 2 4 11|7",
  11: "0 5 10|2 7",
  m11: "0 3 5 10|2 7",
  13: "0 4 9 10|2 7",
};
const letters: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};
const pitch = (letter: string, sign = "") =>
  (letters[letter] + (sign === "#" ? 1 : sign === "b" ? 11 : 0)) % 12;

export function parseChord(name: string) {
  const text = name
    .replace(/[()\s]/g, "")
    .replace(/♯/g, "#")
    .replace(/♭/g, "b")
    .replace("6/9", "69");
  const m = /^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/.exec(text);
  if (!m) return;
  const kind = m[3]
    // Older files write altered notes as 5-, /5- or -5.
    .replace(/\/?(5|9)([-+])$/, (_, n, s) => (s === "-" ? "b" : "#") + n)
    .replace(/([-+])(5|9)$/, (_, s, n) => (s === "-" ? "b" : "#") + n)
    .replace(/^(maj|Maj|MAJ|M|Δ)(?=7|9|$)/, "maj")
    .replace(/^(minor|min|mi|-)/, "m")
    .replace(/^mM(?=7)|^mMaj(?=7)/, "mmaj")
    .replace(/^maj$/, "")
    .replace(/^(°|o)/, "dim")
    .replace(/^ø7?$/, "m7b5")
    .replace(/^\+$/, "aug")
    .replace(/^(aug7|7aug|7\+|\+7)$/, "7#5")
    .replace(/^mb5$/, "dim")
    .replace(/^add2$/, "add9")
    .replace(/^2$/, "sus2")
    .replace(/sus$/, "sus4");
  if (!Object.hasOwn(kinds, kind)) return;
  const root = pitch(m[1], m[2]);
  return { root, kind, bass: m[4] ? pitch(m[4], m[5]) : root };
}

const standard = [64, 59, 55, 50, 45, 40];
// Everyday shapes in standard tuning, low string first.
const open: Record<string, string> = Object.fromEntries(
  (
    "C:x32010 D:xx0232 E:022100 F:133211 G:320003 A:x02220 B:x24442 " +
    "Cm:x35543 Dm:xx0231 Em:022000 Am:x02210 Bm:x24432 " +
    "C7:x32310 D7:xx0212 E7:020100 G7:320001 A7:x02020 B7:x21202 " +
    "Dm7:xx0211 Em7:022030 Am7:x02010 " +
    "Cmaj7:x32000 Dmaj7:xx0222 Emaj7:021100 Fmaj7:xx3210 Gmaj7:320002 " +
    "Amaj7:x02120 " +
    "Dsus2:xx0230 Esus2:024400 Fsus2:xx3011 Gsus2:300033 Asus2:x02200 Dsus4:xx0233 Esus4:022200 Asus4:x02230 " +
    "E7b9:020101 Em9:020002 Edim7:012020 Cadd9:x32030 G6:320000 E6:022120 A6:x02222 D6:xx0202 " +
    "D/F#:200232 C/E:032010 C/G:332010 G/B:x20003 G/D:xx0003 " +
    "A/C#:x42220 A/E:002220 D/A:x00232 F/C:x33211 F/A:x03211 E/B:x22100 " +
    "Am/G:302210 Am/E:002210 Em/D:xx0000 Bm/A:x04432 F#m/A:x04222"
  )
    .split(" ")
    .map((x) => {
      const [name, frets] = x.split(":"),
        c = parseChord(name)!;
      return [[c.root, c.kind, c.bass].join(), frets];
    }),
);
// Shapes that slide along the neck, with the root on the low E or the A string.
// "x" is not played.
const movable: Record<string, [string, string]> = {
  "": ["022100", "x02220"],
  m: ["022000", "x02210"],
  5: ["022xxx", "x022xx"],
  7: ["020100", "x02020"],
  m7: ["020000", "x02010"],
  maj7: ["0x110x", "x02120"],
  sus4: ["022200", "x02230"],
  sus2: ["", "x02200"],
  "7sus4": ["020200", "x02030"],
  dim: ["0120xx", "x0121x"],
  dim7: ["2x121x", "x1202x"],
  m7b5: ["2x221x", "x0101x"],
  9: ["020102", "x21222"],
  m9: ["131113", "x20222"],
  maj9: ["1x2213", "x2132x"],
  69: ["322233", "x21122"],
  13: ["1x1233", ""],
  "7#5": ["1x122x", ""],
  "7b9": ["131212", "x21212"],
  "7#9": ["", "x2123x"],
};
const read = (shape: string) =>
  [...shape].reverse().map((x) => (x === "x" ? -1 : +x));

function usual(root: number, kind: string, bass: number) {
  const known = open[[root, kind, bass].join()];
  if (known) return read(known);
  if (bass !== root || !movable[kind]) return;
  const shapes = movable[kind].flatMap((shape, i) => {
    if (!shape) return [];
    const by = ((root + (i ? 3 : 8)) % 12) - +shape[i],
      frets = read(shape).map((f) => (f < 0 ? f : f + by));
    return by < 0 ? [] : [{ by, frets }];
  });
  return shapes.sort((a, b) => a.by - b.by)[0]?.frets;
}

// How many fingers a shape takes, and the fret held flat by the first one.
function hold(frets: number[]) {
  const held = frets.filter((f) => f > 0),
    low = Math.min(...held),
    first = frets.indexOf(low),
    last = frets.lastIndexOf(low);
  const barre =
    held.length > 4 &&
    last > first &&
    frets.slice(first, last).every((f) => f >= low);
  return {
    barre: barre ? low : 0,
    fingers: barre ? 1 + held.filter((f) => f > low).length : held.length,
  };
}

// Any other chord or tuning: try every shape within four frets and keep the
// easiest one that has all the needed notes and the right bass note.
function search(tuning: number[], root: number, kind: string, bass: number) {
  const [need, extra = ""] = kinds[kind]
    .split("|")
    .map((x) => x.split(" ").map((n) => (+n + root) % 12));
  const must = [...new Set([...need, bass])],
    may = new Set([...must, ...(extra || [])]);
  let best: number[] | undefined,
    bestCost = Infinity;
  const consider = (frets: number[]) => {
    const notes = frets.flatMap((f, i) => (f < 0 ? [] : [tuning[i] + f]));
    if (notes.length < Math.min(3, must.length)) return;
    if (!must.every((n) => notes.some((x) => x % 12 === n))) return;
    // Ukulele-sized instruments strum every string, whatever note is lowest.
    if (tuning.length < 6 && notes.length < tuning.length) return;
    if (tuning.length > 5 && Math.min(...notes) % 12 !== bass) return;
    const held = frets.filter((f) => f > 0),
      { fingers } = hold(frets);
    if (fingers > 4) return;
    const cost =
      (held.length ? Math.min(...held) + Math.max(...held) : 0) +
      fingers +
      // Open strings ring oddly against notes far up the neck.
      (frets.includes(0) && Math.max(...held) > 4 ? 5 : 0) +
      frets.reduce((n, f, i) => n + (f >= 0 ? 0 : i > 2 ? 4 : 2), 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = frets;
    }
  };
  for (let low = 1; low < 12; low++) {
    const choices = tuning.map((t) =>
      [0, low, low + 1, low + 2, low + 3].filter((f) => may.has((t + f) % 12)),
    );
    // Played strings are next to each other, so none needs muting mid-strum.
    for (let from = 0; from < tuning.length; from++) {
      const grow = (i: number, frets: number[]) => {
        if (i > from)
          consider([...frets, ...Array(tuning.length - i).fill(-1)]);
        if (i < tuning.length)
          for (const f of choices[i]) grow(i + 1, [...frets, f]);
      };
      grow(from, Array(from).fill(-1));
    }
  }
  return best;
}

const cache = new Map<string, number[] | undefined>();
/** Frets from the highest string to the lowest, -1 for strings not played. */
export function fingering(name: string, tuning: number[]) {
  const chord = parseChord(name);
  // Bass parts name the chord the band plays, not one to finger.
  if (!chord || tuning.length < 4 || Math.max(...tuning) < 55) return;
  const { root, kind, bass } = chord,
    key = [root, kind, bass, ...tuning].join();
  if (cache.has(key)) return cache.get(key);
  // With the whole guitar tuned down, names still mean the standard shapes.
  // A dropped low string alone doesn't change that.
  const shift = tuning[0] - standard[0],
    level = standard
      .slice(0, 5)
      .every((t, i) => tuning.length > 5 && tuning[i] - t === shift),
    at = level ? tuning.map((t) => t - shift) : tuning;
  const shape = level ? usual(root, kind, bass) : undefined,
    fits = shape && (at[5] === standard[5] || shape[5] < 0);
  const frets = fits
    ? [...shape, ...Array(at.length - 6).fill(-1)]
    : search(at, root, kind, bass);
  cache.set(key, frets);
  return frets;
}

/** Fills in empty chord diagrams, and hides those whose name isn't a chord. */
export function fillChords(score: model.Score) {
  for (const track of score.tracks)
    for (const staff of track.staves) {
      const chords = [...(staff.chords?.values() ?? [])],
        blank = (c: model.Chord) => c.strings.every((f) => f < 0),
        drawn = new Map(
          chords.filter((c) => !blank(c)).map((c) => [c.name, c]),
        );
      for (const c of chords.filter(blank)) {
        const same = drawn.get(c.name),
          frets = same?.strings ?? fingering(c.name, staff.tuning);
        if (!frets) {
          c.showDiagram = false;
          continue;
        }
        const barre = hold(frets).barre;
        c.strings = [...frets];
        // The diagram has room for five frets.
        c.firstFret =
          same?.firstFret ??
          (Math.max(...frets) > 5
            ? Math.min(...frets.filter((f) => f > 0))
            : 1);
        c.barreFrets = same ? [...same.barreFrets] : barre ? [barre] : [];
      }
    }
}
