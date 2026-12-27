declare const alphaTab: typeof import("@coderline/alphatab");
export const engine = (el: HTMLElement) =>
  new alphaTab.AlphaTabApi(el, {
    core: {
      scriptFile: location.origin + "/alphaTab.min.js",
      fontDirectory: "/font/",
    },
    display: { staveProfile: 1 },
    player: {
      enablePlayer: true,
      soundFont: null, // font.ts loads it
      scrollElement: "#paper",
      enableCursor: true,
      enableUserInteraction: true,
    },
  });
export function parse(data: Uint8Array) {
  if (!data.length) throw Error("Empty file");
  return alphaTab.importer.ScoreLoader.loadScoreFromBytes(
    data,
    new alphaTab.Settings(),
  );
}
const bars = [
  "0.6 2.4 4.3 0.2 3.2 4.3 2.4 0.2",
  "3.6 0.4 2.3 3.2 0.1 3.2 2.3 0.4",
  "3.5 2.4 0.3 1.2 3.1 1.2 0.3 2.4",
  "0.5 2.4 2.3 0.2 1.2 0.2 2.3 2.4",
];
export const demo = new TextEncoder().encode(
  String.raw`\title "Afterglow"
\artist "Fretline Studies"
\tempo 96
.
` +
    ["Lead Guitar", "Rhythm Guitar", "Electric Bass"]
      .map(
        (name, i) =>
          '\\track "' +
          name +
          '" \\instrument ' +
          [27, 25, 34][i] +
          " " +
          Array.from(
            { length: 16 },
            (_, j) =>
              (j % 4
                ? ""
                : '\\section "' +
                  ["Intro", "Verse", "Chorus", "Outro"][j / 4] +
                  '" ') +
              (i === 0
                ? ":8 " + bars[j % 4]
                : i === 1
                  ? ":2 " +
                    [
                      "(0.6 2.5 2.4)",
                      "(3.6 2.5 0.4)",
                      "(3.5 2.4 0.3)",
                      "(0.5 2.4 2.3)",
                    ][j % 4] +
                    " r"
                  : ":4 " + ["0.4", "3.4", "3.3", "0.3"][j % 4] + " r 2.3 r"),
          ).join(" | "),
      )
      .join("\n"),
);
