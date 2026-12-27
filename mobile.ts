// The phone layout is only for small touchscreens. Windows used with a mouse
// keep the desktop layout at any size.
const query = matchMedia(
  "(pointer: coarse) and (max-width: 800px), (pointer: coarse) and (max-height: 500px)",
);
export let mobile = query.matches;
export const installed =
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as any).standalone === true;
export let installPrompt: any = null;

export function watch(redraw: () => void) {
  query.addEventListener("change", () => {
    mobile = query.matches;
    redraw();
  });
  // Desktop browsers keep their own install button and prompt.
  addEventListener("beforeinstallprompt", (e) => {
    if (!mobile) return;
    e.preventDefault();
    installPrompt = e;
    redraw();
  });
  addEventListener("appinstalled", () => {
    installPrompt = null;
    redraw();
  });
  if (!mobile) return;
  // Ask the browser not to evict the library when space runs low.
  navigator.storage?.persist?.().catch(() => {});
  // Let iPhones play with the silent switch on, like other music apps.
  const session = (navigator as any).audioSession;
  if (session) session.type = "playback";
}
export async function install() {
  const prompt = installPrompt;
  installPrompt = null; // A prompt works once.
  await prompt?.prompt();
}

// Keep the screen on while music plays.
let lock: WakeLockSentinel | null = null,
  wanted = false;
export async function awake(on: boolean) {
  wanted = on && mobile;
  try {
    if (wanted && !lock) {
      const next = await navigator.wakeLock?.request("screen");
      if (!next) return;
      lock = next;
      next.addEventListener("release", () => {
        if (lock === next) lock = null;
      });
    }
    if (!wanted) await lock?.release();
  } catch {
    // Not supported or refused, for example in low power mode.
  }
}
// The browser drops the lock when the app is hidden.
document.addEventListener("visibilitychange", () => {
  if (wanted && !document.hidden) awake(true);
});
