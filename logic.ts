export const clamp = (x: number, max: number, min = 1) =>
  Math.min(max, Math.max(min, x));
export const time = (ms: number) =>
  Math.floor(ms / 60000) +
  ":" +
  String(Math.floor(ms / 1000) % 60).padStart(2, "0");
export function advance(
  speed: number,
  target: number,
  step: number,
  count: number,
  reps: number,
) {
  return count % reps
    ? speed
    : speed >= target
      ? 0
      : Math.min(target, speed + step);
}
export const bounds = (a: number, b: number, n: number) => [
  clamp(Math.min(a, b), n),
  clamp(Math.max(a, b), n),
];
// Maps a key press to a shortcut name, or "" when the focused control owns the
// key. `input` is the focused input's type, or "" outside form fields.
export function shortcut(
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey">,
  input = "",
) {
  const native =
    input === "range"
      ? /^(Arrow|Page|Home$|End$)/.test(e.key)
      : input === "checkbox"
        ? e.key === " "
        : input !== "";
  if (native) return "";
  if (e.ctrlKey || e.metaKey) return "Ctrl+" + e.key;
  return (e.shiftKey && e.key.startsWith("Arrow") ? "Shift+" : "") + e.key;
}
