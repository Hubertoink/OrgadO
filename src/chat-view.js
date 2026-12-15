import { icon } from "./icons.js";

const $ = (id) => document.getElementById(id);
const clamp = (n, min, max) => Math.min(Math.max(min, n), max);

// Keep the paragraph being read in view, including when a long reply is still streaming.
function readingPosition() {
  const area = $("chat-history").hidden ? $("agent-scroll") : $("chat-history");
  if (!area.clientHeight || area.scrollTop < 1) return () => {};
  if (area.scrollHeight - area.clientHeight - area.scrollTop < 4)
    return () => (area.scrollTop = area.scrollHeight);
  const box = area.getBoundingClientRect();
  const y = box.top + Math.min(80, box.height / 2);
  const item = document
    .elementFromPoint(box.left + box.width / 2, y)
    ?.closest("p, li, tr, h3, h4, article, #chat-list > div");
  if (!item || !area.contains(item)) return () => {};
  const before = item.getBoundingClientRect();
  const fraction = (y - before.top) / Math.max(before.height, 1);
  return () => {
    const after = item.getBoundingClientRect();
    area.scrollTop += after.top + fraction * after.height - y;
  };
}

export function chatView(archive) {
  const pane = $("agent"),
    grip = $("chat-grip"),
    expand = $("chat-expand");
  const prefs = archive.preferences().view;
  let full = prefs?.full === true,
    width = Number.isInteger(prefs?.width) ? prefs.width : 560,
    size = Number.isInteger(prefs?.size) ? clamp(prefs.size, 14, 22) : 15;
  const save = () => archive.setPreferences({ view: { full, width, size } });
  const limit = () => Math.max(480, innerWidth - 48);
  function resize(value) {
    const actual = clamp(value, 480, limit());
    pane.style.setProperty("--chat-width", actual + "px");
    grip.setAttribute("aria-valuemin", 480);
    grip.setAttribute("aria-valuemax", limit());
    grip.setAttribute("aria-valuenow", actual);
  }
  function draw() {
    pane.classList.toggle("expanded", full);
    expand.setAttribute("aria-expanded", full);
    expand.innerHTML = icon(full ? "shrink" : "fit");
    expand.title = full ? "Zurück zur Seitenansicht" : "Chat vergrößern";
    expand.setAttribute("aria-label", expand.title);
    document.documentElement.style.setProperty("--chat-size", size + "px");
    $("chat-size").textContent = size;
    $("chat-size").setAttribute("aria-label", "Schriftgröße " + size + " Pixel, auf 15 zurücksetzen");
    $("chat-smaller").disabled = size === 14;
    $("chat-larger").disabled = size === 22;
    resize(width);
  }
  function change(action) {
    const restore = readingPosition();
    action();
    draw();
    restore();
    save();
  }
  expand.onclick = () => {
    change(() => (full = !full));
    if (matchMedia("(prefers-reduced-motion: no-preference)").matches)
      pane.animate(
        [
          { opacity: 0.9, transform: "translateX(12px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 160, easing: "ease-out" },
      );
  };
  $("chat-smaller").onclick = () => change(() => size--);
  $("chat-larger").onclick = () => change(() => size++);
  $("chat-size").onclick = () => change(() => (size = 15));
  grip.ondblclick = () => change(() => (width = 560));
  grip.onkeydown = (event) => {
    const current = pane.offsetWidth;
    const value = { ArrowLeft: current + 40, ArrowRight: current - 40, Home: 480, End: limit() }[event.key];
    if (typeof value !== "number") return;
    event.preventDefault();
    change(() => (width = clamp(value, 480, limit())));
  };
  let drag;
  grip.onpointerdown = (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    grip.setPointerCapture(event.pointerId);
    drag = { start: event.clientX, width: pane.offsetWidth, restore: readingPosition() };
  };
  grip.onpointermove = (event) => {
    if (!drag || !grip.hasPointerCapture(event.pointerId)) return;
    width = clamp(Math.round(drag.width + drag.start - event.clientX), 480, limit());
    resize(width);
    drag.restore();
  };
  grip.onlostpointercapture = () => {
    drag = null;
    save();
  };
  window.addEventListener("resize", () => resize(width));
  draw();
}
