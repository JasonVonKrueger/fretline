# Fretline

A local score reader and practice player built with React, TypeScript, Vite and alphaTab. This is a partial implementation. It opens an original AlphaTex exercise on first use.

## Run

Use Node 24 and npm. Run `npm install` (including postinstall), then `npm run dev`. Open http://localhost:5180. The port is set in vite.config.ts. Browsers keep a separate library for each port, so export a backup before changing it. The setup script copies the library worker, Bravura fonts and SONiVOX sound bank into public. No music is uploaded.

For production run `npm run build` and serve dist at the root of a dedicated HTTPS origin. Test locally with `npx vite preview`. The build generates sw.js and precaches static files. Load once online and allow caching to finish before disconnecting. Install via the browser's app menu where available. Keep using the same origin and port for access to existing data.

## Phones and tablets

Small touchscreens get their own layout: playback controls and Tracks, Practice, Sound and More tabs at the bottom, with the library at the top left. Tablets keep the desktop layout with larger buttons. A window used with a mouse always keeps the desktop layout. The multitrack timeline is desktop and tablet only.

Phones need the HTTPS address of a production build. Over plain HTTP, such as a local network address, browsers block offline use, installing and score imports. To install, use the browser's Add to Home Screen, or Install app under More where offered. On phones the screen stays on during playback. Each device has its own library; move songs with Export backup and Restore.

## Workflow

Drop one or multiple files or choose Open. The generated GP7 .gp fixture and AlphaTex exercise have been tested. Other inputs go through alphaTab's automatic importer. GP3–5, GPX, GP8, XML, compressed MusicXML, MIDI and Power Tab compatibility has not been established here. No additional format converters are installed.

Choose a track name for single-track notation. Eye controls combine tracks. M and S control the mix independently. Drag across the bottom timeline for A–B playback or enter inclusive bar numbers. The plus button remembers a named range. Set trainer speeds and repetitions and select Start training. Space pauses and resumes. Sound accepts a session-only local backing recording with a saved offset and level. Positive offsets delay the recording. Backing playback below 25% is disabled.

For better sound, open Sound and choose an .sf2 or .sf3 sound font. It is stored in this browser, works offline and stays until you select Use built-in. Instruments it lacks fall back to the built-in font. Use a General MIDI font: a single-instrument font often sits in the piano slot, so guitar tracks would not use it. Library backups do not include it.

Fretboard and Piano light up the notes at the cursor, during playback and when you click the score while paused. Piano shows every visible track; Fretboard follows the selected one.

Library search covers names, artists, albums and filenames. Assign one playlist label per song. Switch songs before removing a stored copy. Export JSON backups regularly. Restore replaces the library after confirmation. Only restore trusted files exported by this app. Original score bytes and per-song settings are in IndexedDB. Interface preferences live separately in localStorage. Browser storage can be evicted.

## Keys

| Keys | Action |
|---|---|
| Space / Escape | Play or pause / dismiss menu or stop |
| Home / End | First / last bar |
| Left / Right | Previous / next bar, Shift for sections |
| Up / Down | Speed ±1% |
| L / [ / ] | Toggle loop / start / end |
| M / C | Click / count-in |
| S / U | Solo / mute selected track |
| F / T / N | Full screen / tab / standard |
| B / P | Fretboard / piano |
| + / - / 0 | Zoom in / out / reset |
| Ctrl+O / Ctrl+F / Ctrl+, / ? | Open / library / settings / help |

On a Mac, Cmd works in place of Ctrl. Shortcuts are off while typing in a field. A focused slider keeps its arrow, Home and End keys, and a focused checkbox keeps Space.

## Checks

Run `npm test` for unit and score round-trip checks. With Edge installed and Vite running, run `node e2e.mjs`. For offline reload checks set URL to the preview origin before running the same script. The test exports the original exercise to a temporary in-memory GP7 file. It checks score loading, rendering, progress, trainer advancement and restoration. It does not listen to the output or certify audio quality. Run `node smoke.mjs` against the dev server for a screenshot.

Run `node tabs.mjs` against the dev server to check that two tabs share one library safely.

Run `node fonts.mjs` to check choosing, rejecting and restoring sound fonts.

Run `node phone.mjs` for the phone layout and `node lights.mjs` for the fretboard and piano lights.

## Limits

- Only desktop Edge was exercised, including its phone emulation. Real phones, Safari, audible output, other browsers and large arrangements need more validation.
- Timeline bars use the first playback occurrence and simple nonempty-bar indicators. Complex repeats, partial bars, tempo transitions and selection boundaries need more testing. The scrolling score uses alphaTab vertical or horizontal layout without printed pagination.
- Playback follows alphaTab's built-in metronome and count-in. Custom count lengths, training delays, advanced trainer presets, pan, patch selection, meters, external MIDI, waveform editing and synchronization anchors are absent. Backing sync is experimental and can drift. Visualizers use active beats and fixed ranges.
- Practice tracking is an optional approximate active-time counter and loop count per song. No streaks, goal reports, section statistics or accuracy detection. Playlist sorting, advanced metadata filters, shortcut remapping, full theme controls and comprehensive accessibility work remain open.
- Each save rewrites the open song. If one song is open in two tabs, the last practice save wins. Large files and backups may block the UI or exceed quota. Imports are parsed on the main thread. No complete recovery for malformed backups, worker failures or disabled browser storage.

## Credits

alphaTab (MPL 2.0, https://github.com/CoderLine/alphaTab), SONiVOX (Apache 2.0, see soundfont/LICENSE), Bravura (SIL OFL, see font/Bravura-OFL.txt), React and Vite (MIT), idb-keyval (Apache 2.0), Lucide (ISC and MIT), TypeScript and Playwright (Apache 2.0), Prettier (MIT). See installed packages for notices and package-lock.json for versions.
