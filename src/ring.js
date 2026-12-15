import { icon } from "./icons.js";
import { esc } from "./cards.js";
import { clamp } from "./layout.js";
import { colors, unitColors } from "./model.js";
const $ = (id) => document.getElementById(id);
export const ring = $("ring");
function present(buttons, x, y, radius, palette = false, copying = false) {
  const extent = radius + (palette ? 26 : 44);
  const scale = Math.min(1, (Math.min(innerWidth, innerHeight) - 16) / (2 * extent));
  const margin = extent * scale + 6;
  ring.classList.toggle("palette", palette);
  ring.classList.toggle("copying", copying);
  ring.setAttribute(
    "aria-label",
    palette ? "Kartenfarbe" : copying ? "Was möchtest du kopieren?" : "Schnellaktionen",
  );
  $("wheel").style.setProperty("--radius", radius + "px");
  Object.assign($("wheel").style, {
    left: clamp(x, margin, innerWidth - margin) + "px",
    top: clamp(y, margin, innerHeight - margin) + "px",
    transform: "scale(" + scale + ")",
  });
  buttons.forEach((button, i) => {
    const angle = ((i + (palette ? 0.5 : 0)) * 2 * Math.PI) / buttons.length;
    button.style.setProperty("--x", Math.round(radius * Math.sin(angle)) + "px");
    button.style.setProperty("--y", Math.round(-radius * Math.cos(angle)) + "px");
    button.style.setProperty("--delay", i * 10 + "ms");
  });
  $("choices").replaceChildren(...buttons);
  ringPressed = false;
  ring.showModal();
}
function ringButton(run) {
  const button = document.createElement("button");
  button.disabled = !run;
  button.onclick = () => {
    ring.close();
    run();
  };
  return button;
}
export function showRing(actions, x, y) {
  const buttons = actions.map(([glyph, title, run]) => {
    const button = ringButton(run);
    button.innerHTML = icon(glyph) + esc(title);
    if (glyph === "bin") button.className = "danger";
    return button;
  });
  present(buttons, x, y, actions.length > 6 ? 124 : 104);
}
export function showCopyRing(x, y, count, apply) {
  const buttons = [
    ["copy", "Nur diese Einheit", "Ohne Untereinheiten", false],
    ["org", "Ganzer Zweig", count + (count === 1 ? " Einheit" : " Einheiten") + " insgesamt", true],
  ].map(([glyph, title, detail, whole]) => {
    const button = ringButton(() => apply(whole));
    button.setAttribute("aria-label", title);
    button.innerHTML = icon(glyph) + "<span>" + title + "</span><small>" + detail + "</small>";
    return button;
  });
  present(buttons, x, y, 100, false, true);
}
export function showColorRing(selected, x, y, apply) {
  const buttons = Object.keys(colors).map((color) => {
    const button = ringButton(() => apply(color));
    const { fill, ink } = unitColors({ color });
    button.title = color;
    button.setAttribute("aria-label", color);
    button.setAttribute("aria-pressed", color === selected);
    button.style.backgroundColor = fill;
    button.style.color = ink;
    if (color === selected) button.innerHTML = icon("check");
    return button;
  });
  present(buttons, x, y, 124, true);
  const reset = ringButton(() => apply(undefined));
  reset.className = "ring-reset";
  reset.textContent = "Standardfarbe";
  reset.setAttribute("aria-pressed", !selected);
  if (!selected) reset.insertAdjacentHTML("afterbegin", icon("check"));
  $("choices").append(reset);
}
// Touch browsers may synthesize a click on the menu when the long press ends.
let ringPressed = false;
ring.addEventListener("pointerdown", () => {
  ringPressed = true;
});
ring.addEventListener(
  "click",
  (e) => {
    if (e.detail && !ringPressed) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
$("dismiss").onclick = () => ring.close();
ring.onclick = (e) => {
  if (!e.target.closest("button")) ring.close();
};
ring.oncontextmenu = (e) => e.preventDefault();
