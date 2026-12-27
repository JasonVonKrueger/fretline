import test from "node:test";
import assert from "node:assert/strict";
import * as at from "@coderline/alphatab";
import { advance, time, bounds, shortcut } from "./logic.ts";
import { parse, demo } from "./engine.ts";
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
