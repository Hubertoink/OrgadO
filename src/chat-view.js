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
    area.scrollTop += after.top + fraction * after.height - y + box.top - area.getBoundingClientRect().top;
  };
}

export function chatView(archive) {
  const pane = $("agent"),
    grip = $("chat-grip"),
    dock = $("chat-dock"),
    expand = $("chat-expand");
  const wide = matchMedia("(min-width: 770px)");
  const prefs = archive.preferences().view;
  let full = prefs?.full === true,
    pinned = prefs?.docked === true,
    width = Number.isInteger(prefs?.width) ? prefs.width : 560;
  const save = () => archive.setPreferences({ view: { full, width, docked: pinned } });
  const docked = () => pinned && !full && wide.matches;
  const minimum = () => (docked() ? 350 : 480);
  const limit = () => (docked() ? innerWidth - 420 : Math.max(480, innerWidth - 48));
  const show = () => (docked() ? pane.show() : pane.showModal());
  function resize(value) {
    const actual = clamp(value, minimum(), limit());
    pane.style.setProperty("--chat-width", actual + "px");
    grip.setAttribute("aria-valuemin", minimum());
    grip.setAttribute("aria-valuemax", limit());
    grip.setAttribute("aria-valuenow", actual);
  }
  function draw() {
    // Switching between show() and showModal() requires a closed dialog.
    const reopen = pane.open && pane.classList.contains("docked") !== docked();
    const focus = document.activeElement;
    if (reopen) pane.close();
    pane.classList.toggle("docked", docked());
    dock.hidden = !wide.matches;
    dock.title = docked() ? "KI-Assistent lösen" : "KI-Assistent rechts andocken";
    dock.setAttribute("aria-label", dock.title);
    dock.setAttribute("aria-pressed", docked());
    dock.innerHTML = icon(docked() ? "undock" : "dock");
    pane.classList.toggle("expanded", full);
    expand.setAttribute("aria-expanded", full);
    expand.innerHTML = icon(full ? "shrink" : "fit");
    expand.title = full ? "Zurück zur Seitenansicht" : "Chat vergrößern";
    expand.setAttribute("aria-label", expand.title);
    resize(width);
    if (reopen) {
      show();
      if (pane.contains(focus) && !focus.hidden) focus.focus({ preventScroll: true });
    }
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
  dock.onclick = () =>
    change(() => {
      pinned = !docked();
      full = false;
    });
  grip.ondblclick = () => change(() => (width = 560));
  grip.onkeydown = (event) => {
    const current = pane.offsetWidth;
    const value = { ArrowLeft: current + 40, ArrowRight: current - 40, Home: minimum(), End: limit() }[
      event.key
    ];
    if (typeof value !== "number") return;
    event.preventDefault();
    change(() => (width = clamp(value, minimum(), limit())));
  };
  let drag;
  grip.onpointerdown = (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    grip.setPointerCapture(event.pointerId);
    drag = { start: event.clientX, width: pane.offsetWidth, restore: readingPosition() };
  };
  grip.onpointermove = (event) => {
    if (!drag || !grip.hasPointerCapture(event.pointerId)) return;
    width = clamp(Math.round(drag.width + drag.start - event.clientX), minimum(), limit());
    resize(width);
    drag.restore();
  };
  grip.onlostpointercapture = () => {
    drag = null;
    save();
  };
  window.addEventListener("resize", () => resize(width));
  function adapt() {
    const other = document.querySelector("dialog:modal:not(#agent)");
    if (other && pane.open) {
      other.addEventListener("close", adapt, { once: true });
      return;
    }
    const restore = readingPosition();
    draw();
    restore();
  }
  wide.addEventListener("change", adapt);
  draw();
  return { show };
}
