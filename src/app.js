import {
  types,
  fields,
  scopes,
  palette,
  colors,
  unitColors,
  storageKey,
  clone,
  uid,
  rootId,
  make,
  start,
  example,
  validate,
  descendants,
  copyBranch,
  duplicate,
  peopleText,
  validSource,
  formatVK,
  validVK,
  vkTotals,
  branchLocks,
  verifyBranchLocks,
  LockedBranchError,
} from "./model.js";
import { icon } from "./icons.js";
import { esc, label } from "./cards.js";
import { clamp, layoutChart, minimumZoom } from "./layout.js";
import { showRing, showColorRing, showCopyRing, ring } from "./ring.js";
import { enableInstallation } from "./install.js";
import { enableUpdates } from "./updates.js";
import { taskCards } from "./task-cards.js";
import { initAgent } from "./agent.js";
import { projectHistory } from "./chat-file.js";

const $ = (id) => document.getElementById(id);
document.querySelectorAll("[data-i]").forEach((b) => b.insertAdjacentHTML("afterbegin", icon(b.dataset.i)));
const desktop = window.orgadoDesktop;
let db,
  restored = true;
try {
  const saved = desktop ? desktop.load() : localStorage.getItem(storageKey);
  if (saved === false) throw Error();
  db = saved ? validate(JSON.parse(saved)) : example();
  delete db.chatHistory;
} catch {
  db = example();
  restored = false;
  $("io-warning").hidden = false;
  $("io-warning").textContent =
    "Lokaler Speicher nicht verfügbar oder ungültig. Bitte speichere Änderungen über Projekt als Datei.";
}
let locks;
let mode = "chart",
  baseId = null,
  editId = null,
  undoStack = [],
  redoStack = [],
  timer,
  focusTimer;
const current = () => db.variants.find((v) => v.id === db.current);
const units = () => current().units;
const get = (id) => units().find((u) => u.id === id);
const agent = initAgent(
  current,
  () => db.variants,
  choose,
  (draft, imported, inPlace) => {
    if (inPlace) {
      if (imported || db.current === "ist") return;
      change(
        () => {
          current().units = draft.units;
        },
        "Änderungen in „" + current().name + "“ übernommen",
      );
      return;
    }
    baseId = db.current;
    mode = "chart";
    autoFit = true;
    change(() => {
      if (imported) db.example = false;
      db.variants.push(draft);
      db.current = draft.id;
    }, "Neue Variante angelegt");
  },
);
function notify(msg) {
  clearTimeout(timer);
  $("notice").textContent = msg;
  $("notice").hidden = false;
  timer = setTimeout(() => ($("notice").hidden = true), 3100);
}
function persist() {
  try {
    if (!restored) throw Error();
    if (desktop) {
      if (!desktop.persist(JSON.stringify(db))) throw Error();
    } else localStorage.setItem(storageKey, JSON.stringify(db));
    $("save-state").textContent = desktop ? "Auf diesem PC gespeichert" : "Lokal im Browser gespeichert";
    $("io-warning").hidden = true;
  } catch {
    $("save-state").textContent = "Als Datei speichern";
    $("io-warning").hidden = false;
    $("io-warning").textContent =
      "Automatisches Speichern ist nicht verfügbar. Sichere das Projekt als Datei.";
  }
}
function change(action, msg, focus, projectChange = null) {
  const old = clone(db);
  action();
  try {
    validate(db);
    if (!projectChange) {
      for (const stand of old.variants) {
        if (!stand.units.some((u) => u.locked)) continue;
        const next = db.variants.find((v) => v.id === stand.id);
        if (next) verifyBranchLocks(stand.units, next.units, true);
      }
    }
  } catch (error) {
    db = old;
    locks = branchLocks(units());
    if (error instanceof LockedBranchError) return notify(error.message);
    notify("Diese Änderung ist nicht möglich. Prüfe die Hierarchie und die Eingaben.");
    return;
  }
  undoStack.push({ project: old, projectChange });
  if (undoStack.length > 45) undoStack.shift();
  redoStack = [];
  persist();
  render(focus);
  if (msg) notify(msg);
}
function historyMove(from, to) {
  if (!from.length) return;
  const { project, projectChange } = from.pop();
  to.push({ project: db, projectChange: projectChange && agent.archive.bookmark() });
  db = project;
  if (projectChange) {
    tasks.clear();
    agent.archive.resume(projectChange);
  }
  persist();
  render();
  notify(from === undoStack ? "Änderung rückgängig gemacht" : "Änderung wiederholt");
}
function choose(id) {
  if (db.current === id) return;
  if (baseId === id) baseId = db.current;
  db.current = id;
  persist();
  render();
}
function render(focus) {
  locks = branchLocks(units());
  agent.refresh();
  const v = current(),
    sg = units().filter((u) => u.type === "Sachgebiet"),
    title = get(rootId).name;
  document.title = "OrgadO · " + title;
  $("project").textContent = title;
  $("project").title = title;
  $("example").hidden = !db.example;
  document.querySelector(".head").dataset.print = v.name;
  const breakdown = scopes
    .map((scope) => {
      const count = sg.filter((unit) => unit.scope === scope).length;
      return count ? "<li><b>" + count + "</b> " + scope.toLowerCase() + "</li>" : "";
    })
    .join("");
  const total = sg.length + (sg.length === 1 ? " Sachgebiet" : " Sachgebiete");
  const goal = db.example ? "<small>" + (sg.length === 8 ? "Ziel erreicht" : "Ziel 8") + "</small>" : "";
  const others = units().length - 1;
  $("sub").innerHTML =
    "<div><strong>" +
    total +
    "</strong>" +
    goal +
    "</div>" +
    (breakdown
      ? '<ul aria-label="Nach Ausrichtung">' + breakdown + "</ul>"
      : "<span>" + others + (others === 1 ? " weitere Einheit" : " weitere Einheiten") + "</span>");
  $("stands").replaceChildren(
    ...db.variants.map((s) => {
      const b = document.createElement("button");
      b.setAttribute("aria-pressed", s.id === v.id);
      b.dataset.stand = s.id;
      b.title = s.name + " · Rechtsklick oder lange drücken für Aktionen";
      b.setAttribute("aria-haspopup", "dialog");
      bindStandMenu(b, s);
      b.innerHTML = "<span>" + esc(s.name) + "</span>";
      b.onclick = () => choose(s.id);
      return b;
    }),
  );
  const selected = $("stands").querySelector('[aria-pressed="true"]');
  if (
    selected.offsetLeft + selected.offsetWidth >
      $("stands").offsetWidth + $("stands").offsetLeft + $("stands").scrollLeft ||
    selected.offsetLeft < $("stands").offsetLeft + $("stands").scrollLeft
  )
    selected.scrollIntoView({ block: "nearest", inline: "nearest" });
  for (const suffix of ["", "-small"]) {
    $("undo" + suffix).disabled = !undoStack.length;
    $("redo" + suffix).disabled = !redoStack.length;
  }
  const missing = units().filter((u) => !u.parent && u.id !== rootId);
  $("unassigned").hidden = !missing.length;
  $("unassigned").textContent = missing.length + " frei";
  $("legend").innerHTML = [
    ...scopes.filter((s) => sg.some((u) => !u.color && u.scope === s)),
    ...(units().some((u) => !u.color && u.type !== "Sachgebiet" && u.id !== rootId) ? ["Einheit"] : []),
  ]
    .map(
      (s) =>
        '<span class="key" style="--swatch:' +
        palette[s] +
        '">' +
        {
          Dezentral: "Dezentrale Sachgebiete",
          Zentral: "Zentrale Sachgebiete",
          Gemischt: "Gemischte Sachgebiete",
          Einheit: "Weitere Einheiten",
        }[s] +
        "</span>",
    )
    .join("");
  if (db.variants.length === 1) mode = "chart";
  $("show-compare").disabled = db.variants.length === 1;
  $("show-compare").title =
    db.variants.length === 1 ? "Lege zum Vergleichen eine Variante an" : "Varianten vergleichen";
  const graph = mode === "chart";
  $("show-chart").setAttribute("aria-pressed", graph);
  $("show-compare").setAttribute("aria-pressed", !graph);
  $("board").hidden = $("foot").hidden = !graph;
  $("compare").hidden = graph;
  $("export").disabled = !graph;
  $("add").disabled = !graph;
  if (graph) draw(focus);
  else compare();
}
// Lay out the tree in logical coordinates, independently of zoom and panning.
let fullRows = false,
  zoom = 1,
  autoFit = true,
  layout = { w: 1, h: 1 },
  mainBounds,
  dropOrigin;
const chart = $("chart"),
  canvas = $("canvas"),
  stage = $("stage");

const tasks = taskCards({
  chart,
  canvas,
  current,
  get,
  protectedBy: (id) => locks.owners.get(id),
  exists: (stand, id) => db.variants.find((v) => v.id === stand)?.units.some((u) => u.id === id),
  save(id, value) {
    if (get(id).tasks === value) return;
    change(() => {
      get(id).tasks = value;
    }, "Aufgaben gespeichert");
  },
  notify,
});
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const overlays = [...document.querySelectorAll(".head .intro > *, .head .segments")];
function coversCard(box, card) {
  return (
    card.left < box.right + 10 &&
    card.right > box.left - 10 &&
    card.top < box.bottom + 10 &&
    card.bottom > box.top - 10
  );
}
function reveal(id, center = false) {
  const el = chart.querySelector('[data-node="' + id + '"]');
  if (!el) return;
  chart.querySelector(".flash")?.classList.remove("flash");
  el.classList.add("flash");
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => el.classList.remove("flash"), 1500);
  const frame = el.closest(".free")?.querySelector(".free-frame");
  const target = frame && frame.getBoundingClientRect().height < canvas.clientHeight - 80 ? frame : el;
  const rect = target.getBoundingClientRect(),
    bounds = canvas.getBoundingClientRect();
  const outside =
    rect.top < bounds.top + 22 ||
    rect.bottom > bounds.bottom - 50 ||
    rect.left < bounds.left ||
    rect.right > bounds.right ||
    overlays.some((item) => coversCard(item.getBoundingClientRect(), rect));
  if (center || outside)
    target.scrollIntoView({
      block: "center",
      inline: "center",
      behavior: center && !reducedMotion.matches ? "smooth" : "instant",
    });
}
// Match cards by unit ID, including when switching between variants.
function cardRects() {
  const rects = new Map();
  for (const card of chart.querySelectorAll(".card")) {
    const rect = card.getBoundingClientRect();
    if (rect.width) rects.set(card.parentNode.dataset.node, rect);
  }
  return rects;
}
function animateLayout(before) {
  if (reducedMotion.matches || !before.size) return;
  const after = cardRects();
  for (const item of chart.querySelectorAll(".item")) {
    const id = item.querySelector(".node").dataset.node,
      a = before.get(id),
      b = after.get(id);
    if (!b) continue;
    const dx = a ? (a.left + a.width / 2 - b.left - b.width / 2) / zoom : 0,
      dy = a ? (a.top - b.top) / zoom : 8;
    if (a && Math.abs(dx) + Math.abs(dy) + Math.abs(a.width - b.width) < 1) continue;
    const start = {
      transform:
        "translate(" +
        dx +
        "px," +
        dy +
        "px) scale(" +
        (a ? a.width / b.width : 0.96) +
        "," +
        (a ? a.height / b.height : 0.96) +
        ")",
      opacity: a ? 1 : 0,
    };
    item.firstElementChild.animate([start, { transform: "none", opacity: 1 }], {
      duration: 280,
      easing: "cubic-bezier(.2,.8,.2,1)",
    });
  }
}
// Keep the requested position unless a card is in the way.
function draw(focus, animate = true) {
  if (mode !== "chart" || !canvas.clientWidth) return;
  const before = animate && !reducedMotion.matches ? cardRects() : new Map();
  if (dropOrigin && focus) before.set(focus, dropOrigin);
  if (autoFit) stage.classList.remove("pannable");
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  drawnWidth = width;
  drawnHeight = height;
  $("toggle-vk").setAttribute("aria-pressed", !db.hideVK);
  $("toggle-vk").title = db.hideVK ? "Stellenanteile anzeigen" : "Stellenanteile ausblenden";
  const result = layoutChart({
    units: units(),
    width,
    height,
    fullRows,
    autoFit,
    zoom,
    locks,
    showVK: !db.hideVK,
  });
  const { left, top, right, bottom, viewTop, html } = result;
  mainBounds = result.mainBounds;
  zoom = result.zoom;
  const prev = chart.getBoundingClientRect(),
    old = layout;
  layout = { x: left, y: top, w: right - left, h: bottom - top };
  chart.setAttribute("viewBox", [left, top, layout.w, layout.h].join(" "));
  chart.innerHTML = html;
  chart.setAttribute("aria-label", "Organigramm " + get(rootId).name + ", " + current().name);
  if (autoFit) {
    positionChart(viewTop - top);
  } else sizeChart();
  if (!autoFit && old.x !== undefined) {
    const next = chart.getBoundingClientRect();
    canvas.scrollLeft += next.left - prev.left + (old.x - left) * zoom;
    canvas.scrollTop += next.top - prev.top + (old.y - top) * zoom;
  }
  if (focus) reveal(focus);
  animateLayout(before);
  tasks.refresh();
}
// Fit into the full canvas first. Leave space only for overlays that actually
// obscure a card. Manual panning removes the inset without moving the pointer.
function positionChart(viewOffset = null) {
  const bounds = canvas.getBoundingClientRect();
  const blocks = overlays.map((item) => item.getBoundingClientRect());
  const floor = viewOffset === null ? 0 : minimumZoom(canvas.clientWidth);
  let inset = 0;
  for (let pass = 0; pass <= blocks.length; pass++) {
    stage.style.setProperty("--chart-inset", inset + "px");
    sizeChart();
    canvas.scrollLeft = viewOffset === null ? 0 : -layout.x * zoom - canvas.clientWidth / 2;
    canvas.scrollTop = viewOffset === null ? 0 : viewOffset * zoom;
    if (pass === blocks.length) break;
    const cards = [...chart.querySelectorAll(".card, .free-frame")].map((el) => el.getBoundingClientRect());
    const previous = inset;
    for (const box of blocks) {
      if (cards.some((card) => coversCard(box, card)))
        inset = Math.max(inset, Math.ceil(box.bottom - bounds.top) + 12);
    }
    inset = Math.min(inset, Math.max(0, canvas.clientHeight - 48));
    if (previous === inset) break;
    zoom = Math.min(zoom, Math.max(floor, (canvas.clientHeight - inset - 1) / layout.h));
  }
}
function sizeChart() {
  tasks.schedule();
  chart.style.setProperty("--corner-scale", clamp(1 / zoom, 0.7, 1.3));
  chart.setAttribute("width", layout.w * zoom);
  chart.setAttribute("height", layout.h * zoom);
  $("scale").textContent = Math.round(zoom * 100) + " %";
  $("minus").disabled = zoom <= 0.12;
  $("plus").disabled = zoom >= 3;
}
function setZoom(next, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  const r = chart.getBoundingClientRect(),
    c = canvas.getBoundingClientRect();
  const ax = (c.left + x - r.left) / zoom,
    ay = (c.top + y - r.top) / zoom;
  autoFit = false;
  zoom = clamp(next, 0.02, 3);
  sizeChart();
  const after = chart.getBoundingClientRect();
  canvas.scrollLeft += after.left + ax * zoom - c.left - x;
  canvas.scrollTop += after.top + ay * zoom - c.top - y;
}
$("plus").onclick = () => setZoom(zoom * 1.2);
$("minus").onclick = () => setZoom(zoom / 1.2);
$("scale").onclick = () => setZoom(1);
$("fit").onclick = () => {
  stage.classList.remove("pannable");
  autoFit = true;
  zoom = Math.min(1.12, (canvas.clientWidth - 1) / layout.w, (canvas.clientHeight - 1) / layout.h);
  positionChart();
};
$("toggle-vk").onclick = () => {
  if (db.hideVK) delete db.hideVK;
  else db.hideVK = true;
  persist();
  draw();
};
$("orient").onclick = () => {
  fullRows = !fullRows;
  $("orient").setAttribute("aria-pressed", fullRows);
  $("orient").title = fullRows
    ? "Einrichtungen kompakt anordnen"
    : "Alle Einheiten einer Ebene nebeneinander";
  autoFit = true;
  draw();
};
canvas.addEventListener(
  "wheel",
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    setZoom(zoom * Math.exp(-e.deltaY * 0.004), e.clientX - rect.x, e.clientY - rect.y);
  },
  { passive: false },
);
let resizing, drawnWidth, drawnHeight;
new ResizeObserver(() => {
  if (matchMedia("print").matches) return;
  if (canvas.clientWidth === drawnWidth && canvas.clientHeight === drawnHeight) return;
  cancelAnimationFrame(resizing);
  resizing = requestAnimationFrame(() => draw(null, false));
}).observe(canvas);
const colorOptions = Object.keys(colors).map((color) => {
  const option = document.createElement("label");
  const { fill, ink } = unitColors({ color });
  option.title = color;
  option.style.backgroundColor = fill;
  option.style.color = ink;
  option.innerHTML =
    '<input type="radio" name="color" value="' + color + '" aria-label="' + color + '">' + icon("check");
  $("swatches").append(option);
  return option.firstElementChild;
});
function previewColor() {
  const color = $("unit-form").elements.color.value;
  const type = $("type").value;
  const { fill, ink } = unitColors({ type, scope: $("scope").value, color });
  const preview = $("color-preview");
  preview.style.backgroundColor = fill;
  preview.style.color = ink;
  preview.innerHTML = icon(types[type]) + esc(color || "Automatisch");
  $("reset-color").disabled = !color;
}
function selectColor(color) {
  for (const option of colorOptions) option.checked = option.value === color;
  previewColor();
}
$("swatches").onchange = previewColor;
$("reset-color").onclick = () => selectColor();
$("scope").onchange = previewColor;
function personRow(person) {
  const row = document.createElement("div");
  row.className = "person-row";
  row.innerHTML =
    '<label class="field">Name<input class="person-name" required maxlength="100" autocomplete="off"></label>' +
    '<label class="field">Funktion<input class="person-role" required maxlength="70" list="person-roles" autocomplete="off"></label>' +
    '<button type="button" class="square danger" aria-label="Person entfernen" title="Person entfernen">' +
    icon("bin") +
    "</button>" +
    '<label class="field">Quelle (optional)<input class="person-source" type="url" maxlength="1500" placeholder="https://…" autocomplete="off"></label>';
  const name = row.querySelector(".person-name"),
    role = row.querySelector(".person-role"),
    source = row.querySelector(".person-source");
  const defaultRoles = {
    Sachgebiet: "Sachgebietsleitung",
    Abteilung: "Abteilungsleitung",
    Referat: "Referatsleitung",
    Stabsstelle: "Stabsstellenleitung",
    Team: "Teamleitung",
  };
  name.value = person?.name || "";
  role.value =
    person?.role ||
    ($("person-list").childElementCount ? "Stellvertretung" : defaultRoles[$("type").value] || "Leitung");
  source.value = person?.source || "";
  source.oninput = () =>
    source.setCustomValidity(validSource(source.value) ? "" : "Bitte eine HTTPS-Adresse eingeben.");
  for (const field of [name, role])
    field.oninput = () => field.setCustomValidity(field.value.trim() ? "" : "Bitte einen Wert eingeben.");
  row.querySelector("button").onclick = () => row.remove();
  $("person-list").append(row);
  if (!person) name.focus();
}
$("person-add").onclick = () => personRow();

// The same editor applies to every node. The selected parent determines its level.
let newPosition, childVK, initialFields;
function selectedStands() {
  const ids = new Set(Array.from($("stand-list").querySelectorAll("input:checked:enabled"), (c) => c.value));
  return db.variants.filter((v) => ids.has(v.id));
}
function updateStands() {
  const selected = selectedStands();
  const available = $("stand-list").querySelectorAll("input:enabled").length;
  const all = available === selected.length;
  $("stand-all").hidden = available < 2;
  $("stand-all").textContent = all ? "Nur aktueller Stand" : "Alle verfügbaren";
  const owner = locks.owners.get(editId);
  if (owner) {
    $("stand-info").hidden = true;
    $("apply").disabled = owner.id !== editId || $("locked").checked;
    $("apply").textContent = "Zweig entsperren";
    return;
  }
  $("stand-info").hidden = false;
  $("apply").disabled = !!editId && !selected.length;
  $("apply").textContent = !editId
    ? "Hinzufügen"
    : selected.length > 1
      ? "Speichern (" + selected.length + ")"
      : "Speichern";
  $("stand-error").hidden = true;
  $("stand-help").textContent = !editId
    ? "Neue Einheit in „" + current().name + "“."
    : !selected.length
      ? "Wähle mindestens einen Stand aus."
      : "Nur geänderte Felder werden in die ausgewählten Stände übernommen.";
}
function showStands(unit) {
  const list = $("stand-list");
  list.replaceChildren();
  list.hidden = !unit;
  $("stand-title").textContent = unit ? "Bearbeitet wird:" : "Stand";
  if (unit)
    for (const stand of db.variants) {
      const match = stand.units.find((candidate) => candidate.id === unit.id);
      const row = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.value = stand.id;
      check.checked = stand.id === db.current;
      const protectedUnit = match && branchLocks(stand.units).owners.has(unit.id);
      check.disabled = !match || protectedUnit;
      check.setAttribute("aria-label", stand.name);
      const name = document.createElement("span");
      name.textContent = stand.name;
      if (match && match.name !== unit.name) {
        const alias = document.createElement("small");
        alias.textContent = "Hier als „" + match.name + "“";
        name.append(alias);
      }
      row.append(check, name);
      if (!match || check.checked || protectedUnit) {
        const status = document.createElement("small");
        status.textContent = !match ? "Fehlt" : protectedUnit ? "Gesperrt" : "Aktuell";
        if (!match) row.title = "Diese Einheit ist in diesem Stand nicht vorhanden.";
        row.append(status);
      }
      list.append(row);
    }
  updateStands();
}
$("locked").onchange = updateStands;
$("stand-list").onchange = updateStands;
$("stand-all").onclick = () => {
  const selectAll = !!$("stand-list").querySelector("input:enabled:not(:checked)");
  for (const check of $("stand-list").querySelectorAll("input:enabled"))
    check.checked = selectAll || check.value === db.current;
  updateStands();
};
function updateVK() {
  const raw = $("vk").value.trim();
  const value = raw === "" ? undefined : Number(raw.replace(",", "."));
  const valid = value === undefined || (/^(?:\d+(?:[.,]\d{0,4})?|[.,]\d{1,4})$/.test(raw) && validVK(value));
  $("vk").setCustomValidity(
    valid
      ? ""
      : "Bitte einen positiven Wert oder 0 mit bis zu vier Nachkommastellen eingeben (unter 1.000.000 VK).",
  );
  $("vk-children").textContent = formatVK(childVK);
  $("vk-total").textContent =
    valid && (value !== undefined || childVK !== undefined) ? formatVK((value ?? 0) + (childVK ?? 0)) : "–";
  return value;
}
$("vk").oninput = updateVK;
function edit(id = null, parentId = null, position = null) {
  newPosition = position;
  const unit = id ? get(id) : null,
    isRoot = id === rootId;
  if (id && !unit) return;
  if (locks.owners.has(parentId)) return notify("Dieser Zweig ist gesperrt.");
  editId = id;
  const owner = locks.owners.get(id);
  const fixed = locks.fixed.has(id);
  $("lock-option").hidden = !unit;
  $("locked").checked = !!owner;
  $("locked").disabled = !!owner && owner.id !== id;
  $("unit-data").disabled = !!owner;
  $("lock-label").textContent = owner ? "Zweig gesperrt" : "Zweig sperren";
  $("lock-hint").textContent = !owner
    ? "Schützt diese Einheit und alle Untereinheiten vor Änderungen durch dich und die KI."
    : owner.id === id
      ? "Entferne das Häkchen und bestätige unten, um den Zweig zu entsperren."
      : "Zum Entsperren das Schloss bei „" + label(owner) + "“ öffnen.";
  $("parent").disabled = fixed;
  $("staff-layout").disabled = fixed;
  const p = get(parentId);
  const data =
    unit ||
    make(
      "",
      parentId,
      "",
      !parentId || parentId === rootId ? "Sachgebiet" : p?.type === "Sachgebiet" ? "Jugendhaus" : "Angebot",
      { scope: parentId === rootId ? "Dezentral" : p?.scope || "Dezentral" },
    );
  $("editor-heading").textContent = owner
    ? "Einheit ansehen"
    : unit
      ? "Einheit bearbeiten"
      : "Einheit hinzufügen";
  $("type").replaceChildren(
    ...Object.keys(types)
      .filter((t) => (isRoot ? t === "Abteilung" : t !== "Abteilung"))
      .map((t) => new Option(t, t)),
  );
  $("type").disabled = isRoot;
  for (const f of fields) $(f).value = data[f] || "";
  $("vk").value = data.vk === undefined ? "" : String(data.vk).replace(".", ",");
  childVK = unit ? vkTotals(units()).get(unit.id).subtotal : undefined;
  updateVK();
  $("staff-layout").value = data.staffLayout || "side";
  $("person-list").replaceChildren();
  data.people?.forEach(personRow);
  selectColor(data.color);
  $("name").setCustomValidity("");
  $("name").placeholder = data.type === "Sachgebiet" ? "z. B. Nordwest" : "Name der Einheit";
  $("scope-label").hidden = $("parent-label").hidden = isRoot;
  $("delete").hidden = !unit || isRoot || fixed;
  $("details").open = false;
  if (!isRoot) {
    const excluded = unit ? descendants(unit.id, units()) : new Set();
    const options = [];
    function append(u, depth = 0) {
      if (excluded.has(u.id)) return;
      const title = (depth ? "  ".repeat(depth) + "↳ " : "") + label(u);
      const blocked = locks.owners.has(u.id);
      const option = new Option(title + (blocked ? " · Gesperrt" : ""), u.id);
      option.disabled = blocked;
      options.push(option);
      for (const c of units()) if (c.parent === u.id) append(c, depth + 1);
    }
    append(get(rootId));
    for (const u of units()) if (!u.parent && u.id !== rootId) append(u);
    options.unshift(new Option("Ohne Zuordnung · frei platzieren", ""));
    $("parent").replaceChildren(...options);
    $("parent").value = data.parent || "";
  }
  updateStaffChoice();
  $("code").placeholder = isRoot
    ? "z. B. Abteilungsleitung"
    : data.type === "Sachgebiet"
      ? "z. B. SG 01"
      : "Optional";
  showStands(unit);
  initialFields = unit ? readUnitForm(id, data.vk) : null;
  $("editor").showModal();
  $("editor").querySelector(".fields").scrollTop = 0;
  if (owner) {
    if (owner.id === id) $("locked").focus();
    else $("editor").querySelector("[data-close]").focus();
  } else {
    $("name").focus();
    $("name").select();
  }
}
function updateStaffChoice() {
  $("staff-label").hidden = $("type").value !== "Stabsstelle" || !["", rootId].includes($("parent").value);
}
$("type").onchange = () => {
  updateStaffChoice();
  previewColor();
  $("code").placeholder = $("type").value === "Sachgebiet" ? "z. B. SG 01" : "Optional";
  $("name").placeholder = $("type").value === "Sachgebiet" ? "z. B. Nordwest" : "Name der Einheit";
};
$("parent").onchange = () => {
  $("stand-error").hidden = true;
  const parent = get($("parent").value);
  if (!editId && parent && parent.id !== rootId) {
    $("scope").value = parent.scope;
    if ($("type").value === "Sachgebiet")
      $("type").value = parent.type === "Sachgebiet" ? "Jugendhaus" : "Angebot";
    previewColor();
  }
  updateStaffChoice();
};
$("name").oninput = () => $("name").setCustomValidity("");
function readUnitForm(id, vk) {
  const u = { id, parent: id === rootId ? null : $("parent").value || null };
  if (editId && $("locked").checked) u.locked = true;
  if (vk !== undefined) u.vk = vk;
  if (!editId && !u.parent && newPosition) u.position = newPosition;
  for (const f of fields) u[f] = $(f).value.trim();
  const people = Array.from($("person-list").children, (row) => ({
    name: row.querySelector(".person-name").value.trim(),
    role: row.querySelector(".person-role").value.trim(),
    source: row.querySelector(".person-source").value.trim(),
  }));
  if (people.length) u.people = people;
  if (u.type === "Stabsstelle") u.staffLayout = $("staff-layout").value;
  const color = $("unit-form").elements.color.value;
  if (color) u.color = color;
  return u;
}
function standError(text) {
  $("stand-error").textContent = text;
  $("stand-error").hidden = false;
  $("stand-error").scrollIntoView({ block: "nearest" });
}
$("unit-form").onsubmit = (e) => {
  e.preventDefault();
  const owner = locks.owners.get(editId);
  if (owner) {
    if (owner.id === editId && !$("locked").checked) {
      $("editor").close();
      toggleLock(editId);
    }
    return;
  }
  if (!$("name").value.trim()) {
    $("name").setCustomValidity("Bitte eine Bezeichnung eingeben.");
    $("name").reportValidity();
    return;
  }
  const vk = updateVK();
  if (!$("vk").reportValidity()) return;
  const id = editId || uid();
  const u = readUnitForm(id, vk);
  const targets = editId ? selectedStands() : [current()];
  if (!targets.length) return;
  // Compare normalized form values so untouched fields stay specific to each variant.
  const changed = editId
    ? [...new Set([...Object.keys(initialFields), ...Object.keys(u)])].filter(
        (key) => JSON.stringify(initialFields[key]) !== JSON.stringify(u[key]),
      )
    : [];
  if (editId && !changed.length) {
    $("editor").close();
    return;
  }
  for (const stand of targets) {
    const guard = branchLocks(stand.units);
    if (
      guard.owners.has(id) ||
      (changed.includes("parent") && guard.fixed.has(id)) ||
      ((!editId || changed.includes("parent")) && guard.owners.has(u.parent))
    )
      return standError("Eine Zweigsperre in „" + stand.name + "“ verhindert diese Zuordnung.");
  }
  if (changed.includes("parent") && u.parent) {
    for (const stand of targets) {
      if (!stand.units.some((item) => item.id === u.parent))
        return standError(
          "Die neue übergeordnete Einheit fehlt in „" +
            stand.name +
            "“. Ändere die Zuordnung oder die Auswahl.",
        );
      if (descendants(id, stand.units).has(u.parent))
        return standError(
          "Diese Zuordnung erzeugt in „" +
            stand.name +
            "“ einen Kreis. Ändere die Zuordnung oder die Auswahl.",
        );
    }
  }
  $("editor").close();
  change(
    () => {
      if (!editId) return units().push(u);
      for (const stand of targets) {
        const existing = stand.units.find((item) => item.id === id);
        if (changed.includes("parent") && existing.parent !== u.parent) delete existing.position;
        for (const key of changed) {
          if (u[key] === undefined) delete existing[key];
          else existing[key] = clone(u[key]);
        }
        if (existing.type !== "Stabsstelle") delete existing.staffLayout;
      }
    },
    targets.length > 1
      ? "Änderungen in " + targets.length + " Ständen gespeichert"
      : targets[0] !== current()
        ? "Änderungen in „" + targets[0].name + "“ gespeichert"
        : u.id !== rootId && !u.parent
          ? "Freie Einheit · Zum Andocken auf eine andere Einheit ziehen"
          : editId
            ? "Änderungen gespeichert"
            : "Einheit hinzugefügt",
    targets.includes(current()) ? id : undefined,
  );
};
function popup(
  { title, text = "", ok = "Speichern", name = null, caption = "Bezeichnung", note = null, remove = false },
  action,
) {
  $("pop-heading").textContent = title;
  $("open-chat-label").hidden = true;
  $("pop-text").hidden = !text;
  $("pop-text").textContent = text;
  $("pop-name-label").hidden = $("pop-name").disabled = name === null;
  $("pop-label").textContent = caption;
  $("pop-name").value = name || "";
  $("pop-name").setCustomValidity("");
  $("pop-note-label").hidden = note === null;
  $("pop-note").value = note || "";
  $("pop-ok").textContent = ok;
  $("pop-ok").className = remove ? "btn danger" : "btn primary";
  $("pop-form").onsubmit = (e) => {
    e.preventDefault();
    const value = $("pop-name").value.trim();
    if (name !== null && !value) {
      $("pop-name").setCustomValidity("Bitte einen Namen eingeben.");
      $("pop-name").reportValidity();
      return;
    }
    action(value, $("pop-note").value.trim());
  };
  $("popup").showModal();
  if (name !== null) {
    $("pop-name").focus();
    $("pop-name").select();
  } else $("popup").querySelector(".modalfoot [data-close]").focus();
}
$("pop-name").oninput = () => $("pop-name").setCustomValidity("");
function problem(text) {
  $("pop-name").setCustomValidity(text);
  $("pop-name").reportValidity();
}
$("delete").onclick = () => removeUnit(editId);
function removeUnit(id) {
  const u = get(id);
  if (!u || u.id === rootId) return;
  const count = units().filter((x) => x.parent === u.id).length;
  const detail = count
    ? "Die direkt untergeordneten Einheiten (" +
      count +
      ") bleiben erhalten und wechseln zu „" +
      label(get(u.parent)) +
      "“."
    : "";
  popup(
    {
      title: "Einheit entfernen?",
      text: "„" + u.name + "“ wird nur aus „" + current().name + "“ entfernt. " + detail,
      ok: "Entfernen",
      remove: true,
    },
    () => {
      $("popup").close();
      $("editor").close();
      change(() => {
        for (const child of units()) if (child.parent === u.id) child.parent = u.parent;
        current().units = units().filter((x) => x.id !== u.id);
      }, "Einheit entfernt");
    },
  );
}
let lastFreeId;
$("unassigned").onclick = () => {
  const free = units().filter((u) => u.id !== rootId && !u.parent);
  const next = free[(free.findIndex((u) => u.id === lastFreeId) + 1) % free.length];
  if (next) {
    lastFreeId = next.id;
    reveal(next.id, true);
  }
};
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => b.closest("dialog").close()));
// A drag that starts inside the form and ends on the backdrop is not a dismissal.
const editor = $("editor");
let pressedBackdrop = false;
editor.addEventListener("pointerdown", (e) => {
  pressedBackdrop = e.target === editor && e.button === 0;
});
editor.addEventListener("click", (e) => {
  if (pressedBackdrop && e.target === editor) editor.close();
  pressedBackdrop = false;
});
$("add").onclick = () => edit();
function toggleLock(id) {
  const unit = get(id),
    owner = locks.owners.get(id);
  if (!unit || (owner && owner.id !== id)) return;
  change(
    () => {
      if (owner) delete unit.locked;
      else unit.locked = true;
    },
    "Zweig „" + label(unit) + (owner ? "“ entsperrt" : "“ gesperrt"),
  );
  if (!reducedMotion.matches)
    chart
      .querySelector('[data-lock="' + id + '"] .corner-face')
      ?.animate([{ scale: "0.8" }, { scale: "1.12" }, { scale: "1" }], { duration: 200, easing: "ease-out" });
}
function activate(target) {
  const doc = target.closest("[data-tasks]");
  if (doc) {
    const card = tasks.toggle(doc.dataset.tasks);
    if (card.open && doc.matches(":focus-visible"))
      card.panel.querySelector("textarea").focus({ preventScroll: true });
    return;
  }
  const lock = target.closest("[data-lock]");
  if (lock) {
    const id = lock.dataset.lock;
    const focused = document.activeElement === lock && lock.matches(":focus-visible");
    toggleLock(id);
    if (focused) chart.querySelector('[data-lock="' + id + '"]')?.focus({ preventScroll: true });
    return;
  }
  const item = target.closest("[data-node],[data-add]");
  if (!item) return;
  if (item.dataset.add) edit(null, item.dataset.add);
  else edit(item.dataset.node);
}
chart.addEventListener("keydown", (e) => {
  if (["Enter", " "].includes(e.key)) {
    e.preventDefault();
    activate(e.target);
  }
});
let clipboard = null;
function chooseCopy(id, x, y) {
  const branch = copyBranch(id, units());
  function copy(whole) {
    clipboard = whole ? branch : [branch[0]];
    notify((whole ? "Zweig" : "Einheit") + " kopiert · Zum Einfügen das Ringmenü öffnen");
  }
  if (branch.length === 1) copy(false);
  else showCopyRing(x, y, branch.length, copy);
}
function pasteBranch(branch, parent = null, position = null, stand = db.current) {
  const target = db.variants.find((v) => v.id === stand);
  const copies = duplicate(branch, target, parent, position),
    first = copies[0];
  change(
    () => {
      target.units.push(...copies);
      if (db.current !== stand) {
        baseId = db.current;
        db.current = stand;
        autoFit = true;
      }
    },
    (copies.length === 1 ? "Einheit" : "Zweig") + " in „" + target.name + "“ kopiert",
    first.id,
  );
}
function moveBranch(id, parent, position) {
  const u = get(id);
  if (!u || id === rootId || (parent && (parent === u.parent || descendants(id, units()).has(parent))))
    return;
  change(
    () => {
      u.parent = parent;
      if (position && !parent) u.position = position;
      else delete u.position;
    },
    parent ? "Angedockt an „" + get(parent).name + "“" : "Frei platziert",
    id,
  );
}
function boardPoint(x, y) {
  const pt = new DOMPoint(x, y).matrixTransform(chart.getScreenCTM().inverse());
  return { x: Math.round(pt.x), y: Math.round(pt.y) };
}
function chooseCardColor(unit, x, y) {
  showColorRing(unit.color, x, y, (color) => {
    if (unit.color === color) return;
    change(
      () => {
        if (color) unit.color = color;
        else delete unit.color;
      },
      color ? "Kartenfarbe geändert" : "Standardfarbe wiederhergestellt",
      unit.id,
    );
  });
}
function openRing(id, x, y) {
  if (mode !== "chart" || ring.open) return;
  closeMenus();
  const u = get(id),
    position = boardPoint(x, y);
  const owner = locks.owners.get(id);
  const movable = id !== rootId && !locks.fixed.has(id);
  const add = ["plus", u ? "Darunter" : "Neue Einheit", !owner && (() => edit(null, id || null, position))];
  const paste = [
    "paste",
    "Einfügen",
    !owner && clipboard && (() => pasteBranch(clipboard, id || null, position)),
  ];
  const actions = u
    ? [
        ["edit", owner ? "Ansehen" : "Bearbeiten", () => edit(id)],
        [
          owner ? "unlock" : "lock",
          owner ? "Entsperren" : "Sperren",
          (!owner || owner.id === id) && (() => toggleLock(id)),
        ],
        ["palette", "Kartenfarbe", !owner && (() => chooseCardColor(u, x, y))],
        add,
        ["copy", "Kopieren", id !== rootId && (() => chooseCopy(id, x, y))],
        paste,
        ["bin", "Löschen", movable && (() => removeUnit(id))],
        ["unlink", "Lösen", movable && u.parent && (() => moveBranch(id, null))],
      ]
    : [
        add,
        paste,
        ["fit", "Einpassen", () => $("fit").click()],
        ["copy", "Variante", () => editStand(true)],
        ["undo", "Rückgängig", undoStack.length && (() => $("undo").click())],
        ["redo", "Wiederholen", redoStack.length && (() => $("redo").click())],
      ];
  showRing(actions, x, y);
}
stage.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (pointer?.started) return;
  cancelDrag();
  const node = e.target.closest(".item")?.querySelector(".node");
  openRing(node?.dataset.node, e.clientX, e.clientY);
});
canvas.addEventListener("keydown", (e) => {
  if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
    e.preventDefault();
    const node = e.target.closest(".item")?.querySelector(".node");
    const rect = (node || canvas).getBoundingClientRect();
    openRing(node?.dataset.node, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }
});
let pointer = null,
  blockClick = false;
const preview = $("drag-preview");
chart.addEventListener("click", (e) => {
  if ((!blockClick || !e.detail) && !ring.open) activate(e.target);
});
const touches = new Map();
function pinchDistance() {
  const [a, b] = touches.values();
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
stage.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") touches.set(e.pointerId, e);
  if (!e.isPrimary) {
    cancelDrag();
    blockClick = true;
    return;
  }
  blockClick = false;
  const middle = e.button === 1 && e.pointerType === "mouse";
  if (!middle && (e.button !== 0 || e.target.closest("[data-add],[data-lock],[data-tasks]"))) return;
  if (middle) e.preventDefault();
  const node = middle ? null : e.target.closest("[data-node]"),
    id = node?.dataset.node;
  const p = (pointer = {
    x: e.clientX,
    y: e.clientY,
    left: canvas.scrollLeft,
    top: canvas.scrollTop,
    id,
    node,
    pid: e.pointerId,
    middle,
  });
  if (middle) startDrag(p);
  if (e.pointerType !== "mouse")
    p.hold = setTimeout(() => {
      blockClick = true;
      cancelDrag();
      openRing(id, p.x, p.y);
    }, 480);
});
// Visual order follows the order of siblings in the stand, including vertical stacks.
const insertion = document.createElement("div");
insertion.id = "insertion";
insertion.hidden = true;
document.body.append(insertion);
function siblingIds(id) {
  const u = get(id);
  if (!u?.parent) return [];
  const side = (n) => n.parent === rootId && n.type === "Stabsstelle" && n.staffLayout !== "line";
  return units()
    .filter((n) => n.parent === u.parent && side(n) === side(u))
    .map((n) => n.id);
}
function reorder(id, anchor, after) {
  if (locks.fixed.has(id)) return notify("Der Zweig ist durch eine Sperre fixiert.");
  const peers = siblingIds(id);
  const old = peers.indexOf(id);
  let into = peers.indexOf(anchor);
  if (old < 0 || into < 0 || id === anchor) return;
  if (after) into++;
  if (old < into) into--;
  if (into === old) return;
  change(
    () => {
      const list = units();
      const [item] = list.splice(
        list.findIndex((u) => u.id === id),
        1,
      );
      list.splice(list.findIndex((u) => u.id === anchor) + (after ? 1 : 0), 0, item);
    },
    "Reihenfolge geändert",
    id,
  );
}
function siblingSlots(p) {
  const ids = new Set(siblingIds(p.id));
  if (ids.size < 2) return [];
  const peers = [...chart.querySelectorAll(".node")]
    .filter((n) => ids.has(n.dataset.node))
    .map((n) => ({ id: n.dataset.node, rect: n.querySelector(".card").getBoundingClientRect() }));
  const vertical = Math.abs(peers[0].rect.top - peers[1].rect.top) > 2;
  const start = vertical ? "top" : "left",
    end = vertical ? "bottom" : "right",
    size = vertical ? "height" : "width";
  peers.sort((a, b) => a.rect[start] - b.rect[start]);
  const slots = [];
  for (let i = 0; i <= peers.length; i++) {
    const before = peers[i - 1],
      after = peers[i];
    if ((!before && after?.id === p.id) || (!after && before?.id === p.id)) continue;
    const a = before?.rect,
      b = after?.rect,
      r = b || a;
    const at = a && b ? (a[end] + b[start]) / 2 : a ? a[end] + 5 : b[start] - 5;
    slots.push({
      anchor: (after?.id === p.id ? before : after || before).id,
      after: !after || after.id === p.id,
      vertical,
      at,
      min: a ? a[end] - a[size] * 0.26 : at - 12,
      max: b ? b[start] + b[size] * 0.26 : at + 12,
      cross: vertical ? r.left : r.top,
      span: vertical ? r.width : r.height,
    });
  }
  return slots;
}
function findSlot(p, x, y) {
  const dx = canvas.scrollLeft - p.left,
    dy = canvas.scrollTop - p.top;
  for (const slot of p.slots) {
    const { vertical, at, min, max, cross, span } = slot;
    const point = vertical ? y + dy : x + dx,
      across = vertical ? x + dx : y + dy;
    if (point < min || point > max || across < cross || across > cross + span) continue;
    Object.assign(insertion.style, {
      left: (vertical ? cross : at - 2) - dx + "px",
      top: (vertical ? at - 2 : cross) - dy + "px",
      width: (vertical ? span : 4) + "px",
      height: (vertical ? 4 : span) + "px",
    });
    return slot;
  }
}
chart.addEventListener("keydown", (e) => {
  if (!e.altKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  const id = e.target.closest("[data-node]")?.dataset.node;
  if (!id) return;
  e.preventDefault();
  const ids = siblingIds(id),
    after = ["ArrowRight", "ArrowDown"].includes(e.key);
  const target = ids[ids.indexOf(id) + (after ? 1 : -1)];
  if (target) reorder(id, target, after);
  chart.querySelector('[data-node="' + id + '"]')?.focus({ preventScroll: true });
});
function startDrag(p) {
  p.started = true;
  blockClick = true;
  stage.setPointerCapture(p.pid);
  if (!p.node || p.id === rootId) {
    stage.classList.add("pan");
    return;
  }
  if (locks.fixed.has(p.id)) {
    p.blocked = true;
    notify(
      locks.owners.has(p.id)
        ? "Dieser Zweig ist gesperrt."
        : "Eine Untereinheit ist gesperrt. Der Zweig bleibt an seiner Position.",
    );
    return;
  }
  p.reject = descendants(p.id, units());
  p.slots = siblingSlots(p);
  const rect = p.node.querySelector(".card").getBoundingClientRect();
  p.offsetX = p.x - rect.left;
  p.offsetY = p.y - rect.top;
  const svg = preview.querySelector("svg"),
    card = p.node.cloneNode(true);
  card.removeAttribute("tabindex");
  card.removeAttribute("data-node");
  card.removeAttribute("class");
  svg.replaceChildren(card);
  const box = p.node.querySelector(".card").getBBox();
  svg.setAttribute("viewBox", [box.x, 0, box.width, box.height].join(" "));
  svg.setAttribute("width", rect.width);
  svg.setAttribute("height", rect.height);
  preview.hidden = false;
  chart.classList.add("dragging");
  stage.classList.add("dragging");
  p.members = [...chart.querySelectorAll(".node")].filter((n) => p.reject.has(n.dataset.node));
  for (const n of p.members) n.classList.add("moving");
  $("notice").hidden = true;
}
function updateDrag(p) {
  const { cx: x, cy: y } = p;
  const under = document.elementFromPoint(x, y);
  const tab = under?.closest("[data-stand]");
  let node = under?.closest("[data-node]");
  // Allow small corrections within the original footprint of a loose card.
  if (node === p.node && !get(p.id).parent) node = null;
  const id = node?.dataset.node;
  p.stand = tab?.dataset.stand;
  p.dest = id || null;
  p.valid = !!tab || (canvas.contains(under) && (!id || (!p.reject.has(id) && !locks.owners.has(id))));
  p.slot = !tab && !p.copy && canvas.contains(under) ? findSlot(p, x, y) : null;
  insertion.hidden = !p.slot;
  if (p.slot) p.valid = true;
  const highlight = p.valid && !p.slot ? tab || node || null : null;
  if (p.highlight !== highlight) {
    p.highlight?.classList.remove("target", "copy-target");
    if (highlight) highlight.classList.add(tab ? "copy-target" : "target");
    p.highlight = highlight || null;
  }
  preview.style.transform = "translate3d(" + (x - p.offsetX) + "px," + (y - p.offsetY) + "px,0)";
  preview.classList.toggle("above", y > innerHeight - 115);
  preview.classList.toggle("valid", p.valid && !!(highlight || p.slot));
  const hint = p.slot
    ? (p.slot.after ? "Nach " : "Vor ") + label(get(p.slot.anchor)) + " einfügen"
    : !p.valid
      ? locks.owners.has(id)
        ? "Zweig gesperrt"
        : "Abbrechen"
      : tab
        ? "Kopie in „" + tab.textContent + "“"
        : id
          ? (p.copy ? "Kopie unter " : "Andocken an ") + get(id).name
          : p.copy
            ? "Frei kopieren"
            : get(p.id).parent
              ? "Verbindung lösen"
              : "Frei platzieren";
  const caption = preview.querySelector("span");
  const message = p.valid && p.reject.size > 1 ? hint + " · " + p.reject.size + " Einheiten" : hint;
  if (caption.textContent !== message) caption.textContent = message;
}
function dragScroll(p) {
  const bounds = canvas.getBoundingClientRect();
  const delta = (v, a, b) => (v < a || v > b ? 0 : v < a + 32 ? -9 : v > b - 32 ? 9 : 0);
  const dx = delta(p.cx, bounds.left, bounds.right),
    dy = delta(p.cy, bounds.top, bounds.bottom);
  if (dx || dy) {
    canvas.scrollBy(dx, dy);
    updateDrag(p);
  }
  p.frame = requestAnimationFrame(() => dragScroll(p));
}
stage.addEventListener("pointermove", (e) => {
  if (touches.has(e.pointerId) && touches.size === 2) {
    const old = pinchDistance();
    touches.set(e.pointerId, e);
    const [a, b] = touches.values(),
      r = canvas.getBoundingClientRect();
    if (old > 0)
      setZoom(
        (zoom * pinchDistance()) / old,
        (a.clientX + b.clientX) / 2 - r.x,
        (a.clientY + b.clientY) / 2 - r.y,
      );
    return;
  }
  if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
  const p = pointer;
  if (!p || e.pointerId !== p.pid) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  if (!p.started && Math.hypot(dx, dy) < 7) return;
  clearTimeout(p.hold);
  if (!p.started) startDrag(p);
  if (p.blocked) return;
  if (!p.reject) {
    if (p.middle && !(e.buttons & 4)) return cancelDrag();
    if (!stage.classList.contains("pannable")) {
      // Add room around a fitted chart without moving the card under the pointer.
      autoFit = false;
      const before = chart.getBoundingClientRect();
      stage.classList.add("pannable");
      const after = chart.getBoundingClientRect();
      p.left += after.left - before.left;
      p.top += after.top - before.top;
    }
    canvas.scrollLeft = p.left - dx;
    canvas.scrollTop = p.top - dy;
    return;
  }
  p.cx = e.clientX;
  p.cy = e.clientY;
  p.copy = e.ctrlKey || e.metaKey || e.altKey;
  updateDrag(p);
  if (!p.frame) p.frame = requestAnimationFrame(() => dragScroll(p));
});
function cancelDrag() {
  const p = pointer;
  if (!p) return;
  pointer = null;
  clearTimeout(p.hold);
  cancelAnimationFrame(p.frame);
  stage.classList.remove("pan", "dragging");
  chart.classList.remove("dragging");
  for (const n of p.members || []) n.classList.remove("moving");
  p.highlight?.classList.remove("target", "copy-target");
  insertion.hidden = true;
  preview.hidden = true;
  if (p.members) preview.querySelector("svg").replaceChildren();
  if (stage.hasPointerCapture(p.pid)) stage.releasePointerCapture(p.pid);
}
window.addEventListener("pointerup", (e) => {
  touches.delete(e.pointerId);
  const p = pointer;
  if (!p || p.pid !== e.pointerId) return;
  if (!p.started && p.node && e.pointerType === "touch") {
    e.preventDefault();
    blockClick = true;
    cancelDrag();
    activate(p.node);
    return;
  }
  if (p.reject) {
    p.cx = e.clientX;
    p.cy = e.clientY;
    updateDrag(p);
    dropOrigin = preview.getBoundingClientRect();
  }
  cancelDrag();
  if (p.valid) {
    const pos = boardPoint(dropOrigin.left + dropOrigin.width / 2, dropOrigin.top);
    if (p.slot) reorder(p.id, p.slot.anchor, p.slot.after);
    else if (p.stand || p.copy) pasteBranch(copyBranch(p.id, units()), p.dest, p.stand ? null : pos, p.stand);
    else moveBranch(p.id, p.dest, pos);
  }
  dropOrigin = null;
});
window.addEventListener("pointercancel", (e) => {
  touches.delete(e.pointerId);
  cancelDrag();
});
window.addEventListener("blur", () => {
  touches.clear();
  cancelDrag();
});
window.addEventListener("resize", () => {
  cancelDrag();
  ring.close();
});
$("stands").addEventListener(
  "wheel",
  (e) => {
    const strip = e.currentTarget;
    if (e.ctrlKey || e.deltaX || strip.scrollWidth <= strip.clientWidth) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 20 : 1);
  },
  { passive: false },
);
function bindStandMenu(button, stand) {
  let hold, x, y;
  const cancel = () => clearTimeout(hold);
  function open() {
    cancel();
    if (ring.open || !button.isConnected) return;
    closeMenus();
    const rect = button.getBoundingClientRect();
    const base = stand.id === "ist";
    showRing(
      [
        ["edit", base ? "Notiz" : "Bearbeiten", () => editStand(false, stand)],
        ["copy", "Duplizieren", () => editStand(true, stand)],
        [base ? "undo" : "bin", base ? "Zurücksetzen" : "Löschen", () => removeStand(stand)],
      ],
      rect.left + rect.width / 2,
      rect.bottom,
    );
    ring.setAttribute("aria-label", "Aktionen für " + stand.name);
  }
  button.oncontextmenu = (e) => {
    e.preventDefault();
    open();
  };
  button.onkeydown = (e) => {
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      open();
    }
  };
  button.onpointerdown = (e) => {
    if (e.pointerType === "mouse" || e.button !== 0) return;
    x = e.clientX;
    y = e.clientY;
    hold = setTimeout(open, 480);
  };
  button.onpointermove = (e) => {
    if (Math.hypot(e.clientX - x, e.clientY - y) > 8) cancel();
  };
  button.onpointerup = button.onpointercancel = button.onpointerleave = cancel;
}
function editStand(copy, from = current()) {
  const base = from.id === "ist" && !copy;
  let number = 1;
  while (db.variants.some((v) => v.name === "Variante " + number)) number++;
  popup(
    {
      title: copy ? "Neue Variante" : base ? "Ist-Stand beschreiben" : "Variante bearbeiten",
      text: copy
        ? "Alle Einheiten und Aufgaben aus „" + from.name + "“ werden unabhängig kopiert."
        : base
          ? "Der Ist-Stand bleibt die gemeinsame Vergleichsbasis."
          : "",
      name: base ? null : copy ? "Variante " + number : from.name,
      caption: "Name der Variante",
      note: from.note,
      ok: copy ? "Variante erstellen" : "Speichern",
    },
    (name, note) => {
      if (
        !base &&
        db.variants.some(
          (v) => (copy || v.id !== from.id) && v.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
        )
      ) {
        problem("Dieser Name ist bereits vergeben.");
        return;
      }
      $("popup").close();
      if (copy) {
        baseId = from.id;
        mode = "chart";
        autoFit = true;
      }
      change(
        () => {
          if (copy) {
            const variant = { ...clone(from), id: uid(), name, note };
            db.variants.push(variant);
            db.current = variant.id;
          } else {
            if (!base) from.name = name;
            from.note = note;
          }
        },
        copy ? "Variante erstellt" : "Änderungen gespeichert",
      );
    },
  );
}
$("copy").onclick = () => editStand(true);
function removeStand(v) {
  const base = v.id === "ist";
  popup(
    {
      title: base ? "Ist-Stand zurücksetzen?" : "Variante löschen?",
      text: base
        ? "Nur der Abteilungsname bleibt im Ist-Stand erhalten. Alle weiteren Einheiten, Aufgaben, Personen und Notizen dieses Stands werden entfernt. Deine Varianten bleiben erhalten."
        : "„" + v.name + "“ wird mit ihren Zuordnungen entfernt. Die anderen Stände bleiben erhalten.",
      ok: base ? "Zurücksetzen" : "Löschen",
      remove: true,
    },
    () => {
      $("popup").close();
      if (base && db.current === "ist") autoFit = true;
      change(
        () => {
          if (base) {
            db.variants[0] = start(v.units.find((u) => u.id === rootId).name).variants[0];
            db.example = false;
          } else {
            db.variants = db.variants.filter((x) => x.id !== v.id);
            if (db.current === v.id) db.current = "ist";
          }
        },
        base ? "Ist-Stand zurückgesetzt" : "Variante gelöscht",
      );
    },
  );
}
$("undo").onclick = $("undo-small").onclick = () => historyMove(undoStack, redoStack);
$("redo").onclick = $("redo-small").onclick = () => historyMove(redoStack, undoStack);
$("show-chart").onclick = () => {
  mode = "chart";
  render();
};
$("show-compare").onclick = () => {
  mode = "compare";
  render();
};
$("base").onchange = () => {
  baseId = $("base").value;
  compare();
};
function compare() {
  const curr = current(),
    others = db.variants.filter((v) => v !== curr);
  const base = others.find((v) => v.id === baseId) || others[0];
  baseId = base.id;
  $("base").replaceChildren(...others.map((v) => new Option(v.name, v.id)));
  $("base").value = base.id;
  const before = new Map(base.units.map((u) => [u.id, u])),
    after = new Map(curr.units.map((u) => [u.id, u]));
  const changes = [];
  function addChange(name, prop, left, right, id) {
    const link = id ? '<button data-edit="' + id + '">' + esc(name) + "</button>" : esc(name);
    changes.push(
      "<tr><td><small>" +
        esc(prop) +
        "</small>" +
        link +
        "</td><td>" +
        esc(left || "–") +
        "</td><td>" +
        esc(right || "–") +
        "</td></tr>",
    );
  }
  const baseVK = vkTotals(base.units),
    currVK = vkTotals(curr.units);
  const props = {
    name: "Bezeichnung",
    type: "Typ",
    scope: "Ausrichtung",
    code: "Kürzel",
    tasks: "Aufgaben",
    area: "Sozialraum",
    audience: "Zielgruppen",
    principles: "Organisationsprinzipien",
    function: "Funktion",
  };
  for (const [id, a] of before) {
    const b = after.get(id);
    if (!b) {
      addChange(label(a), "Entfällt", label(before.get(a.parent)), "–");
      if (a.vk !== undefined) addChange(label(a), "Eigene Stellenanteile", formatVK(a.vk), "–");
      continue;
    }
    if (a.parent !== b.parent)
      addChange(label(b), "Neue Zuordnung", label(before.get(a.parent)), label(after.get(b.parent)), id);
    for (const field of fields)
      if (a[field] !== b[field]) addChange(label(b), props[field], a[field], b[field], id);
    if (a.vk !== b.vk) addChange(label(b), "Eigene Stellenanteile", formatVK(a.vk), formatVK(b.vk), id);
    const oldTotal = baseVK.get(id),
      newTotal = currVK.get(id);
    if (
      oldTotal.total !== newTotal.total &&
      (oldTotal.subtotal !== undefined || newTotal.subtotal !== undefined)
    )
      addChange(label(b), "VK gesamt", formatVK(oldTotal.total), formatVK(newTotal.total), id);
    if (a.color !== b.color)
      addChange(label(b), "Kartenfarbe", a.color || "Automatisch", b.color || "Automatisch", id);
    if (peopleText(a) !== peopleText(b)) addChange(label(b), "Besetzung", peopleText(a), peopleText(b), id);
    if (
      a.type === "Stabsstelle" &&
      b.type === a.type &&
      a.parent === rootId &&
      b.parent === rootId &&
      (a.staffLayout || "side") !== (b.staffLayout || "side")
    ) {
      const position = (u) => (u.staffLayout === "line" ? "In der Reihe" : "Seitlich links");
      addChange(label(b), "Position der Stabsstelle", position(a), position(b), id);
    }
  }
  for (const [id, b] of after)
    if (!before.has(id)) {
      addChange(label(b), "Neue Einheit", "–", label(after.get(b.parent)), id);
      if (b.vk !== undefined) addChange(label(b), "Eigene Stellenanteile", "–", formatVK(b.vk), id);
    }
  const count = (v) => v.units.filter((u) => u.type === "Sachgebiet").length;
  const heading =
    "<table><thead><tr><th>Merkmal / Einheit</th><th>" +
    esc(base.name) +
    "</th><th>" +
    esc(curr.name) +
    "</th></tr></thead><tbody>";
  $("comparison").innerHTML =
    heading +
    "<tr><td>Sachgebiete</td><td>" +
    count(base) +
    "</td><td>" +
    count(curr) +
    "</td></tr>" +
    (changes.join("") || '<tr><td colspan="3">Keine Unterschiede bei Struktur und Aufgaben.</td></tr>') +
    "</tbody></table>";
  $("question").hidden = !curr.note;
  $("question").textContent = curr.note;
}
$("comparison").onclick = (e) => {
  const b = e.target.closest("[data-edit]");
  if (b) edit(b.dataset.edit);
};
function closeMenus() {
  $("file-menu").hidden = true;
  $("files").setAttribute("aria-expanded", false);
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("#files");
  if (button) {
    const menu = $(button.getAttribute("aria-controls")),
      opening = menu.hidden;
    closeMenus();
    menu.hidden = !opening;
    button.setAttribute("aria-expanded", opening);
  } else closeMenus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeMenus();
    cancelDrag();
  }
  if (
    e.target.closest?.("#agent,#task-layer") ||
    document.querySelector("dialog:modal") ||
    !(e.ctrlKey || e.metaKey)
  )
    return;
  if (pointer) return;
  const k = e.key.toLowerCase();
  const id = e.target.closest("[data-node]")?.dataset.node;
  if (mode === "chart" && k === "c" && id && id !== rootId) {
    e.preventDefault();
    const box = e.target.closest("[data-node]").getBoundingClientRect();
    chooseCopy(id, box.left + box.width / 2, box.top + box.height / 2);
  }
  if (mode === "chart" && k === "v" && clipboard) {
    e.preventDefault();
    pasteBranch(clipboard, id || null);
  }
  if (k === "z" || k === "y") {
    e.preventDefault();
    $(k === "y" || e.shiftKey ? "redo" : "undo").click();
  }
  if (k === "s") {
    e.preventDefault();
    $("save").click();
  }
});
function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name.replace(/[\\/:*?"<>|]/g, "-");
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
const projectLimit = 15_000_000;
async function saveProject(selected) {
  const project = { ...db };
  if (selected?.size) project.chatHistory = agent.archive.exportSelected(selected);
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  if (blob.size > projectLimit) {
    const message = selected?.size
      ? "Die Datei wäre größer als 15 MB. Wähle weniger Gespräche aus."
      : "Das Projekt überschreitet die maximale Dateigröße von 15 MB.";
    if ($("save-options").open) $("save-description").textContent = message;
    else notify(message);
    return;
  }
  $("save-options").close();
  if (desktop) {
    const saved = await desktop.save(json);
    if (saved !== null) notify(saved ? "Projekt gespeichert" : "Speichern fehlgeschlagen");
    return;
  }
  download(blob, "OrgadO - " + get(rootId).name + (selected?.size ? " mit KI-Verlauf" : "") + ".json");
}
function selectedChats() {
  return new Set(Array.from($("save-conversations").querySelectorAll("input:checked"), (c) => c.value));
}
function updateSaveOptions() {
  const include = $("save-with-chats").checked;
  const count = selectedChats().size;
  $("save-conversations").hidden = !include;
  $("save-confirm").disabled = include && !count;
  $("save-description").textContent = !include
    ? "Alle Stände werden ohne KI-Verlauf gespeichert."
    : !count
      ? "Wähle mindestens ein Gespräch aus."
      : "Alle Stände und " + count + (count === 1 ? " Gespräch" : " Gespräche") + " werden gespeichert.";
}
$("save-form").onchange = updateSaveOptions;
$("save-form").onsubmit = (e) => {
  e.preventDefault();
  const include = $("save-with-chats").checked;
  const selected = selectedChats();
  if (include && !selected.size) return;
  saveProject(include ? selected : null).catch(() => {
    $("save-description").textContent =
      "Der ausgewählte Verlauf kann nicht gespeichert werden. Prüfe die Auswahl.";
  });
};
$("save").onclick = () => {
  const choices = agent.archive.choices();
  if (!choices.length) return saveProject();
  $("save-summary").textContent =
    get(rootId).name + " · " + db.variants.length + (db.variants.length === 1 ? " Stand" : " Stände");
  $("save-with-chats").checked = false;
  $("save-chat-list").replaceChildren();
  $("save-other-list").replaceChildren();
  for (const chat of choices) {
    const row = document.createElement("label");
    row.className = "save-check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = chat.linked;
    input.value = chat.id;
    const title = document.createElement("span");
    title.textContent = chat.title;
    const info = document.createElement("small");
    info.textContent =
      (chat.active ? "Aktuell · " : "") +
      chat.stand +
      " · " +
      new Date(chat.time).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
    title.append(info);
    row.append(input, title);
    $(chat.linked ? "save-chat-list" : "save-other-list").append(row);
  }
  $("save-other").hidden = !$("save-other-list").childElementCount;
  $("save-other").open = !$("save-chat-list").childElementCount;
  updateSaveOptions();
  $("save-options").showModal();
  $("save-options").querySelector(".fields").scrollTop = 0;
  $("save-with-chats").focus();
};
$("export").onclick = () => {
  const svg = chart.cloneNode(true);
  svg.querySelectorAll(".adder,.outline,.branch-lock,.task-toggle,.free").forEach((el) => el.remove());
  svg.querySelectorAll("g").forEach((el) => {
    for (const a of Array.from(el.attributes))
      if (["tabindex", "class", "data-node", "role", "aria-label"].includes(a.name))
        el.removeAttribute(a.name);
  });
  const { x, y, w, h } = mainBounds;
  svg.removeAttribute("id");
  svg.removeAttribute("style");
  svg.setAttribute("width", w);
  svg.setAttribute("height", h + 35);
  svg.setAttribute("viewBox", [x, y - 35, w, h + 35].join(" "));
  svg.setAttribute("font-family", "Inter, Segoe UI, Arial, sans-serif");
  svg.insertAdjacentHTML(
    "afterbegin",
    '<rect x="' +
      x +
      '" y="' +
      (y - 35) +
      '" width="' +
      w +
      '" height="' +
      (h + 35) +
      '" fill="white"/><text x="' +
      (x + 20) +
      '" y="' +
      (y - 8) +
      '" font-size="13" fill="#48516b">' +
      esc(current().name) +
      (db.example ? " · Beispiel" : "") +
      "</text>",
  );
  download(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" }),
    get(rootId).name + " - " + current().name + ".svg",
  );
};
function printBounds(bounds) {
  if (mode === "chart" && bounds)
    chart.setAttribute("viewBox", [bounds.x, bounds.y, bounds.w, bounds.h].join(" "));
}
window.addEventListener("beforeprint", () => printBounds(mainBounds));
window.addEventListener("afterprint", () => printBounds(layout));
$("print").onclick = () => {
  closeMenus();
  window.print();
};
function replaceProject(project, history = null) {
  tasks.clear();
  clipboard = null;
  const previous = agent.archive.bookmark();
  $("popup").close();
  autoFit = true;
  mode = "chart";
  fullRows = false;
  $("orient").setAttribute("aria-pressed", "false");
  baseId = null;
  change(
    () => {
      db = project;
    },
    history ? "Projekt mit KI-Verlauf geöffnet" : "Projekt geöffnet",
    undefined,
    previous,
  );
  agent.openProject(history);
}
const replaceInfo = () =>
  "Das aktuelle Projekt wird ersetzt. " +
  (tasks.pending() ? "Ungespeicherte Aufgabenentwürfe gehen dabei verloren. " : "") +
  "Über „Projekt speichern“ kannst du vorher eine Kopie sichern.";
$("new").onclick = () =>
  popup(
    {
      title: "Leeres Projekt",
      caption: "Name der Abteilung",
      name: "Jugendförderung",
      text: replaceInfo(),
      ok: "Projekt anlegen",
    },
    (name) => replaceProject(start(name)),
  );
$("demo").onclick = () =>
  popup({ title: "Beispiel laden?", text: replaceInfo(), ok: "Beispiel laden" }, () =>
    replaceProject(example()),
  );
$("load").onclick = () => {
  $("upload").value = "";
  $("upload").click();
};
$("upload").onchange = async () => {
  const file = $("upload").files[0];
  if (!file) return;
  try {
    if (file.size > projectLimit) throw Error();
    const { chatHistory, ...project } = validate(JSON.parse(await file.text()));
    let history = null;
    let warning = "";
    if (chatHistory !== undefined) {
      try {
        history = projectHistory(chatHistory);
      } catch {
        warning = "Der enthaltene KI-Verlauf ist nicht lesbar. Du kannst das Projekt ohne Verlauf öffnen. ";
      }
    }
    popup(
      {
        title: "Projekt öffnen?",
        text:
          "„" +
          file.name +
          "“ mit " +
          project.variants.length +
          (project.variants.length === 1 ? " Stand" : " Ständen") +
          " öffnen? " +
          warning +
          replaceInfo(),
        ok: "Öffnen",
      },
      () => replaceProject(project, history && $("open-with-chats").checked ? history : null),
    );
    if (history) {
      const count = history.threads.length;
      $("open-chat-label").hidden = false;
      $("open-with-chats").checked = true;
      $("open-chat-count").textContent =
        "KI-Verlauf lokal übernehmen (" + count + (count === 1 ? " Gespräch)" : " Gespräche)");
    }
  } catch {
    notify("Die Datei ist kein lesbares OrgadO-Projekt. Der aktuelle Stand bleibt erhalten.");
  }
};
if (desktop) $("save-state").textContent = "Automatische Sicherung auf diesem PC";
if (!restored) $("save-state").textContent = "Als Datei speichern";
render();
if (desktop?.update) enableUpdates(desktop, agent, notify, tasks);
if (!desktop && location.protocol !== "file:") enableInstallation();
