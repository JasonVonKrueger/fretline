import test from "node:test";
import assert from "node:assert/strict";
import * as at from "@coderline/alphatab";
import { advance, time, bounds, shortcut } from "./logic.ts";
import { parse, demo } from "./engine.ts";
import { fillChords, fingering } from "./chords.ts";
globalThis.alphaTab = at;
test("GP7 round trip and backup bytes", () => {
  const data = new at.exporter.Gp7Exporter().export(
    parse(demo),
    new at.Settings(),
  );
  const score = parse(new Uint8Array(JSON.parse(JSON.stringify([...data]))));
  assert.equal(score.masterBars.length, 16);
  assert.equal(score.tracks.length, 3);
});
test("empty input", () => assert.throws(() => parse(new Uint8Array())));
test("bounds", () => assert.deepEqual(bounds(8, -1, 6), [1, 6]));
test("training", () =>
  assert.deepEqual(
    [
      advance(50, 60, 6, 1, 2),
      advance(56, 60, 6, 2, 2),
      advance(60, 60, 6, 2, 2),
    ],
    [50, 60, 0],
  ));
test("clock", () => assert.equal(time(61001), "1:01"));
test("shortcuts", () => {
  const press = (key, mods, input) => shortcut({ key, ...mods }, input);
  assert.equal(press("f"), "f");
  assert.equal(press("f", { metaKey: true }), "Ctrl+f");
  assert.equal(press("f", { ctrlKey: true }), "Ctrl+f");
  assert.equal(press("ArrowLeft", { shiftKey: true }), "Shift+ArrowLeft");
  assert.equal(press(" ", {}, "range"), " ");
  assert.equal(press("ArrowUp", {}, "range"), "");
  assert.equal(press("Home", {}, "range"), "");
  assert.equal(press(" ", {}, "checkbox"), "");
  assert.equal(press("l", {}, "checkbox"), "l");
  for (const type of ["text", "number", "file"])
    assert.equal(press("l", {}, type), "");
});
const guitar = [64, 59, 55, 50, 45, 40];
const shape = (name, tuning = guitar) =>
  fingering(name, tuning)
    ?.toReversed()
    .map((f) => (f < 0 ? "x" : f))
    .join("");
test("chord fingerings", () => {
  for (const [name, frets] of Object.entries({
    G: "320003",
    Bm: "x24432",
    "F#m": "244222",
    "C#m": "x46654",
    B7: "x21202",
    "(C#5)": "x466xx",
    "F#(7)": "242322",
    "E79-": "020101",
    "D/F#": "200232",
    "F#m/A": "x04222",
  }))
    assert.equal(shape(name), frets, name);
  for (const name of [
    "N.F.C",
    "(N.C.)",
    "bad",
    "here",
    "Dady think",
    "C G",
    "",
  ])
    assert.equal(shape(name), undefined, name);
  // Tuned down a half step, a bass, and a ukulele.
  assert.equal(
    shape(
      "A",
      guitar.map((t) => t - 1),
    ),
    "x02220",
  );
  assert.equal(shape("C", [43, 38, 33, 28]), undefined);
  assert.equal(shape("C", [69, 64, 60, 67]), "0003");
});
test("only empty chord diagrams are filled", () => {
  const score = parse(
    new TextEncoder().encode(
      String.raw`\track "Guitar" \staff{tabs} \tuning (E4 B3 G3 D3 A2 E2)
\chord ("G" x x x x x x) \chord ("Bm" x x x x x x) \chord ("N.F.C" x x x x x x)
\chord ("A" 5 5 6 7 7 5) \chord ("A" x x x x x x)
. (3.6 {ch "G"}) (2.5 {ch "Bm"}) (0.6 {ch "N.F.C"}) (0.5 {ch "A"})`,
    ),
  );
  fillChords(score);
  const got = Object.fromEntries(
    [...score.tracks[0].staves[0].chords.values()].map((c) => [c.name, c]),
  );
  assert.deepEqual(got.G.strings, [3, 0, 0, 0, 2, 3]);
  assert.equal(got.G.firstFret, 1);
  assert.deepEqual(got.Bm.barreFrets, [2]);
  assert.equal(got["N.F.C"].showDiagram, false);
});
