import { cpSync as copy } from "node:fs";
for (const file of [
  "alphaTab.min.js",
  "font",
  "soundfont/sonivox.sf2",
  "soundfont/LICENSE",
])
  copy("node_modules/@coderline/alphatab/dist/" + file, "public/" + file, {
    recursive: true,
  });
