import { registerSW } from "virtual:pwa-register";

declare const __APP_VERSION__: string;
declare const __APP_BUILD__: string;
export const APP_VERSION = __APP_VERSION__;
export const APP_BUILD = __APP_BUILD__;

let reg: ServiceWorkerRegistration | undefined;
let lastCheck = 0;

// autoUpdate (vite.config.ts) aktiverar en ny version direkt och laddar om sidan.
// Vi gör den hårdare genom att leta efter ny version vid start, när appen kommer
// i förgrunden (högst var 60:e sekund) och var 30:e minut medan den är öppen.
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_url, r) {
    reg = r;
    if (!r) return;
    setInterval(() => void check(), 30 * 60 * 1000);
  },
});

async function check() {
  lastCheck = Date.now();
  try { await reg?.update(); } catch { /* offline */ }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && Date.now() - lastCheck > 60_000) void check();
});

/** Knappen i Inställningar. Resultatet säger vad som hände; vid ny version laddas sidan om. */
export async function checkForUpdate(): Promise<"updating" | "current" | "offline" | "error"> {
  if (!navigator.onLine) return "offline";
  if (!reg) return "error";
  try {
    await reg.update();
    for (let i = 0; i < 10; i++) {                       // ge installationen några sekunder
      if (reg.waiting || reg.installing) { await updateSW(true); return "updating"; }
      await new Promise((r) => setTimeout(r, 400));
    }
    return "current";
  } catch { return "error"; }
}

/** Nödutgång: avregistrerar service workern, tömmer cachen och laddar om. */
export async function forceReload() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations();
    await Promise.all((regs ?? []).map((r) => r.unregister()));
    await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } finally { location.reload(); }
}
