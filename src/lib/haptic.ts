// Lätt haptisk knack vid tryck. Safari har inget vibrations-API, men sedan iOS 18
// ger en <input type="checkbox" switch> en systemhaptik när den slås om, även när
// den klickas via en dold <label>. Fungerar bara inne i en användarhandling (tryck),
// och tyst ingenting på äldre iOS och på datorer. Rör ingen data.
let label: HTMLLabelElement | null = null;

export function haptic(): void {
  try {
    if (typeof navigator.vibrate === "function") { navigator.vibrate(8); return; }
    if (!label) {
      label = document.createElement("label");
      label.setAttribute("aria-hidden", "true");
      label.style.display = "none";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      input.tabIndex = -1;
      label.appendChild(input);
      document.body.appendChild(label);
    }
    label.click();
  } catch { /* haptik är bara pynt */ }
}
