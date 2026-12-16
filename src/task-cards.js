import { icon } from "./icons.js";
import { label } from "./cards.js";
import { clamp } from "./layout.js";

// Stay outside the scrollable SVG so neither cards nor edits affect fit, pan or export.
export function taskCards({ chart, canvas, current, get, protectedBy, exists, save, notify }) {
  const layer = document.getElementById("task-layer");
  const cards = new Map();
  const key = (id) => current().id + ":" + id;
  let frame;
  function schedule() {
    if (!frame && cards.size) frame = requestAnimationFrame(position);
  }
  canvas.addEventListener("scroll", schedule);
  const resize = new ResizeObserver(schedule);
  resize.observe(layer);

  function position() {
    frame = 0;
    const bounds = layer.getBoundingClientRect();
    if (!bounds.width) return;
    const used = [];
    const visible = [];
    for (const card of cards.values()) {
      if (card.panel.hidden || !card.anchor) continue;
      const rect = card.anchor.getBoundingClientRect();
      const x = rect.left + rect.width / 2 - bounds.left,
        y = rect.top + rect.height / 2 - bounds.top;
      card.panel.style.visibility = x < 0 || y < 0 || x > bounds.width || y > bounds.height ? "hidden" : "";
      if (!card.panel.style.visibility)
        visible.push({ card, x, y, w: card.panel.offsetWidth, h: card.panel.offsetHeight });
    }
    // Spread neighboring cards in reading order when there is room for a single row.
    visible.sort((a, b) => a.x - b.x);
    const step = (visible[0]?.w || 0) + 10;
    const row =
      visible.length > 1 &&
      step * visible.length + 4 <= bounds.width &&
      visible.every((item) => Math.abs(item.y - visible[0].y) < 12);
    let nextLeft = 7;
    for (const [index, { card, x, y, w, h }] of visible.entries()) {
      const below = y + 21;
      const above = y - h - 21;
      const left = row
        ? clamp(x - w / 2, nextLeft, bounds.width - (visible.length - index) * step + 3)
        : x - 14;
      nextLeft = left + step;
      const spots = [
        [left, below],
        [x - w + 14, below],
        [left, above],
        [x - w + 14, above],
        [x + 22, y - h / 2],
        [x - w - 22, y - h / 2],
      ];
      for (const other of used)
        spots.push(
          [other.right + 10, below],
          [other.left - w - 10, below],
          [left, other.bottom + 10],
          [left, other.top - h - 10],
        );
      let best,
        score = Infinity;
      for (const [sx, sy] of spots) {
        const l = clamp(sx, 7, bounds.width - w - 7),
          t = clamp(sy, 7, bounds.height - h - 7);
        const r = l + w,
          b = t + h;
        let cost = Math.abs(l - left) + Math.abs(t - below);
        for (const other of used)
          cost +=
            Math.max(0, Math.min(r, other.right) - Math.max(l, other.left) + 8) *
            Math.max(0, Math.min(b, other.bottom) - Math.max(t, other.top) + 8);
        for (const pin of visible)
          if (pin.x > l - 16 && pin.x < r + 16 && pin.y > t - 16 && pin.y < b + 16) cost += 100000;
        if (cost < score) {
          score = cost;
          best = { left: l, top: t, right: r, bottom: b };
        }
      }
      used.push(best);
      card.panel.style.left = Math.round(best.left) + "px";
      card.panel.style.top = Math.round(best.top) + "px";
      const tipX = clamp(x, best.left, best.right),
        tipY = clamp(y, best.top, best.bottom);
      const distance = Math.hypot(tipX - x, tipY - y);
      const inset = distance ? Math.min(1, 12 / distance) : 0;
      card.line.setAttribute(
        "d",
        "M" + (x + (tipX - x) * inset) + " " + (y + (tipY - y) * inset) + " L" + tipX + " " + tipY,
      );
      card.line.style.visibility = "";
    }
    for (const card of cards.values())
      if (card.panel.hidden || card.panel.style.visibility) card.line.style.visibility = "hidden";
    if (visible.length && chart.getAnimations({ subtree: true }).some((a) => a.playState === "running"))
      schedule();
  }

  const links = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  layer.append(links);
  function button(action, glyph, title) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = action;
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.innerHTML = icon(glyph);
    return btn;
  }
  function create(id) {
    const stand = current().id;
    const panel = document.createElement("section");
    panel.style.visibility = "hidden";
    panel.className = "task-card";
    panel.dataset.taskCard = id;
    const header = document.createElement("header");
    const title = document.createElement("strong");
    const apply = button("task-save", "disk", "Aufgaben speichern");
    const reset = button("task-reset", "undo", "Entwurf verwerfen");
    const close = button("task-close", "close", "Aufgaben schließen");
    const input = document.createElement("textarea");
    input.maxLength = 6000;
    input.placeholder = "Aufgaben eintragen …";
    const hint = document.createElement("p");
    hint.setAttribute("role", "status");
    header.append(title, reset, apply, close);
    panel.append(header, input, hint);
    const line = document.createElementNS(links.namespaceURI, "path");
    links.append(line);
    layer.append(panel);
    resize.observe(panel);
    const card = { stand, id, panel, line, open: true, base: get(id).tasks, dirty: false };
    input.value = card.base;
    function refresh() {
      const unit = stand === current().id && get(id);
      card.anchor = unit && chart.querySelector('[data-tasks="' + id + '"]');
      if (panel.hidden) panel.style.visibility = "hidden";
      panel.hidden = !unit || !card.open;
      if (!unit) return;
      if (!card.dirty || input.value === unit.tasks) {
        if (input.value !== unit.tasks) input.value = unit.tasks;
        card.base = unit.tasks;
        card.dirty = false;
      }
      const lock = protectedBy(id);
      const conflict = unit.tasks !== card.base;
      title.textContent = label(unit);
      title.title = title.textContent;
      panel.setAttribute("aria-label", "Aufgaben · " + label(unit));
      input.setAttribute("aria-label", "Aufgaben für " + label(unit));
      input.readOnly = !!lock;
      apply.hidden = !!lock;
      apply.disabled = conflict || !card.dirty;
      reset.hidden = !card.dirty;
      panel.classList.toggle("dirty", card.dirty);
      hint.textContent = lock
        ? "Gesperrt durch „" + label(lock) + "“"
        : conflict
          ? "Aufgaben wurden zwischenzeitlich geändert. Kopiere deinen Text und verwirf den Entwurf, um die aktuelle Fassung zu laden."
          : card.dirty
            ? "Ungespeicherter Entwurf"
            : "";
      hint.hidden = !hint.textContent;
      card.anchor?.setAttribute("aria-expanded", String(card.open));
      card.anchor?.classList.toggle("dirty", card.dirty);
      schedule();
    }
    card.refresh = refresh;
    input.oninput = () => {
      card.dirty = input.value !== card.base;
      refresh();
    };
    apply.onclick = () => {
      if (stand !== current().id || protectedBy(id) || !get(id) || !card.dirty) return;
      if (get(id).tasks !== card.base) return refresh();
      const value = input.value.trim();
      card.dirty = false;
      save(id, value);
      refresh();
    };
    reset.onclick = () => {
      card.dirty = false;
      refresh();
      input.focus();
    };
    close.onclick = () => toggle(id);
    panel.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!apply.hidden) apply.click();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        toggle(id);
        card.anchor?.focus({ preventScroll: true });
      }
    };
    return card;
  }
  function remove(card) {
    resize.unobserve(card.panel);
    card.panel.remove();
    card.line.remove();
  }
  function toggle(id) {
    const k = key(id);
    let card = cards.get(k);
    if (!card) {
      card = create(id);
      cards.set(k, card);
    } else card.open = !card.open;
    card.refresh();
    if (card.open) {
      cancelAnimationFrame(frame);
      position();
    }
    if (!card.open) {
      if (card.dirty)
        notify("Aufgabenentwurf bleibt bis zum Projektwechsel oder Schließen der App erhalten.");
      else {
        remove(card);
        cards.delete(k);
      }
    }
    return card;
  }
  return {
    toggle,
    schedule,
    refresh() {
      for (const card of cards.values()) card.refresh();
      schedule();
    },
    clear() {
      for (const card of cards.values()) remove(card);
      cards.clear();
    },
    pending: () => [...cards.values()].some((card) => card.dirty && exists(card.stand, card.id)),
  };
}
