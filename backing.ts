const audio = new Audio();
audio.preservesPitch = true;
let url = "",
  pending = false;
export function unload() {
  audio.pause();
  audio.removeAttribute("src");
  URL.revokeObjectURL(url);
  url = "";
}
export function attach(file: File) {
  unload();
  url = URL.createObjectURL(file);
  audio.src = url;
  audio.onerror = () => {
    if (url) alert("Unable to decode backing audio");
  };
}
export function sync(
  ms: number,
  playing: boolean,
  speed: number,
  offset: number,
  volume: number,
) {
  if (!url) return;
  const position = (ms * speed) / 100000 - offset;
  audio.volume = volume / 100;
  audio.playbackRate = Math.max(0.25, speed / 100);
  if (!playing || position < 0 || position >= audio.duration || speed < 25) {
    audio.pause();
    return;
  }
  if (Math.abs(position - audio.currentTime) > 0.18)
    audio.currentTime = position;
  if (audio.paused && !pending) {
    pending = true;
    audio
      .play()
      .catch((e) => {
        if (e.name !== "AbortError") {
          unload();
          alert("Backing playback blocked. Reattach audio and press Play.");
        }
      })
      .finally(() => (pending = false));
  }
}
