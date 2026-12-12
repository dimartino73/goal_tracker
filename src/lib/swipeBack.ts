// Svep från vänsterkanten för att gå tillbaka, som i iOS-appar. Bara när appen körs
// från hemskärmen: i Safari har webbläsaren redan en egen bakåtgest på samma kant.
import { useEffect, type RefObject } from "react";

const EDGE = 24;      // px från vänsterkanten där gesten får börja
const THRESHOLD = 0.3; // andel av skärmbredden som räcker för att gå tillbaka

export const standalone = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  window.matchMedia?.("(display-mode: standalone)").matches === true;

export function useSwipeBack(ref: RefObject<HTMLElement>, backHref: string | undefined): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !backHref || !standalone()) return;
    let x0 = 0, y0 = 0, dx = 0, mode: "idle" | "maybe" | "drag" | "no" = "idle";

    const set = (x: number, anim: boolean) => {
      el.style.transition = anim ? "transform .25s cubic-bezier(.2,.8,.2,1)" : "none";
      el.style.transform = x ? `translateX(${x}px)` : "";
    };
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || t.clientX > EDGE) { mode = "no"; return; }
      x0 = t.clientX; y0 = t.clientY; dx = 0; mode = "maybe";
    };
    const move = (e: TouchEvent) => {
      if (mode === "no" || mode === "idle") return;
      const t = e.touches[0];
      dx = Math.max(0, t.clientX - x0);
      const dy = Math.abs(t.clientY - y0);
      if (mode === "maybe") {
        if (dy > 10 && dy > dx) { mode = "no"; return; }
        if (dx > 10) mode = "drag";
      }
      if (mode === "drag") { e.preventDefault(); set(dx, false); }
    };
    const end = () => {
      if (mode === "drag") {
        const w = window.innerWidth;
        if (dx > w * THRESHOLD) {
          set(w, true);
          window.setTimeout(() => { location.hash = backHref; el.style.transition = "none"; el.style.transform = ""; }, 220);
        } else set(0, true);
      }
      mode = "idle";
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
      el.style.transform = "";
    };
  }, [ref, backHref]);
}
