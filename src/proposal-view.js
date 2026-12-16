import { rootId, vkTotals, formatVK, LockedBranchError } from "./model.js";
import { layoutChart } from "./layout.js";
import { prepareVariant, prepareImport } from "./proposal.js";

function impactTable(original, draft) {
  function stats(stand) {
    const groups = stand.units.filter((u) => u.type === "Sachgebiet");
    const direct = stand.units.filter((u) => u.parent === rootId);
    return [
      groups.length,
      ["Dezentral", "Zentral", "Gemischt"].map((s) => groups.filter((u) => u.scope === s).length).join(" / "),
      direct.length,
      formatVK(vkTotals(stand.units).get(rootId).total),
    ];
  }
  const table = document.createElement("table");
  const rows = [
    "Sachgebiete",
    "Dezentral / zentral / gemischt",
    "Direkt der Abteilung zugeordnet",
    "Erfasste VK der Abteilung",
  ];
  const before = stats(original),
    after = stats(draft);
  const head = table.createTHead().insertRow();
  for (const name of ["Kennzahlen", original.name, "Entwurf"]) {
    const cell = document.createElement("th");
    cell.textContent = name;
    head.append(cell);
  }
  const body = table.createTBody();
  for (const [i, title] of rows.entries()) {
    const row = body.insertRow();
    for (const value of [title, before[i], after[i]]) row.insertCell().textContent = value;
    if (before[i] !== after[i]) row.className = "changed";
  }
  return table;
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function changeList(changes, previousTasks = new Map()) {
  const list = element("ul");
  for (const [i, text] of changes.entries()) {
    const item = element("li", text);
    if (previousTasks.has(i)) {
      const previous = element("details", "", "previous-tasks");
      previous.append(element("summary", "Bisherige Aufgaben"), element("p", previousTasks.get(i)));
      item.append(previous);
    }
    list.append(item);
  }
  return list;
}

function importPreview(panel, draft, list) {
  const { html, mainBounds: b } = layoutChart({
    units: draft.units,
    width: 1440,
    height: 840,
    autoFit: true,
    fullRows: false,
  });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("xmlns", svg.namespaceURI);
  svg.setAttribute("viewBox", [b.x, b.y, b.w, b.h].join(" "));
  svg.setAttribute("font-family", "Segoe UI, sans-serif");
  svg.innerHTML = html;
  svg.querySelectorAll(".adder,.outline,.branch-lock").forEach((el) => el.remove());
  const image = document.createElement("img");
  image.alt = "Organigramm aus der Vorlage";
  image.src =
    "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  const details = document.createElement("details"),
    summary = document.createElement("summary");
  summary.textContent = "Einheiten und Zuordnungen prüfen";
  details.append(summary, list);
  panel.append(image, details);
}

// Keep proposals separate from the report so refreshing a preview never resets inline replies.
export function proposalView(entry, turn, sources, { current, variants, choose, accept }, submitted) {
  const { result } = turn;
  const { plan, imported } = result;
  const slot = element("div");
  entry.append(slot);
  function target() {
    // Older conversations recorded only the display name. Never guess between duplicates.
    const matches = variants().filter((v) =>
      turn.standId !== undefined ? v.id === turn.standId : v.name === turn.stand,
    );
    return matches.length === 1 ? matches[0] : null;
  }
  function prepare(stand) {
    if (imported) return prepareImport(variants(), plan);
    if (result.researched && plan.operations.some((op) => op.action === "person" && !op.source))
      throw Error();
    return prepareVariant(stand, variants(), plan, sources);
  }

  function preview(container, original, prepared, revised) {
    const { draft, changes, previousTasks } = prepared;
    const version = JSON.stringify(original);
    const panel = element("section", "", "proposal");
    container.replaceChildren(panel);
    if (revised && !imported) {
      panel.append(
        element("strong", "Neu geprüft für „" + original.name + "“"),
        element(
          "span",
          "Die Vorschau verwendet den aktuellen Stand. Prüfe vor der Übernahme, welche deiner Änderungen ersetzt würden.",
          "review-warning",
        ),
      );
    } else {
      panel.append(
        element(
          "strong",
          draft.name +
            (imported ? " · Importvorschau · " + draft.units.length + " Einheiten" : " · Vorschau"),
        ),
      );
    }
    if (!imported && (!changes.length || JSON.stringify(draft.units) === JSON.stringify(original.units))) {
      panel.append(element("span", "Alle vorgeschlagenen Änderungen sind bereits enthalten."));
      return;
    }
    const list = changeList(changes, previousTasks);
    if (imported) importPreview(panel, draft, list);
    else {
      const details = element("details");
      details.open = revised || changes.length <= 4;
      details.append(
        element(
          "summary",
          changes.length === 1 ? "1 Änderung prüfen" : changes.length + " Änderungen prüfen",
        ),
        list,
      );
      panel.append(impactTable(original, draft), details);
    }
    function apply(inPlace) {
      if (
        version !== JSON.stringify(current()) ||
        target()?.id !== current().id ||
        (!inPlace && variants().some((v) => v.name === draft.name))
      ) {
        earlier(true);
        return;
      }
      const label = inPlace ? "Änderungen in „" + original.name + "“ übernommen" : "Variante übernommen";
      accept(draft, imported, inPlace);
      const status = element("details", "", "proposal-status");
      status.append(element("summary", label), changeList(changes));
      slot.replaceChildren(status);
    }
    if (!imported && original.id !== "ist") {
      const replace = element("button", "In „" + original.name + "“ übernehmen", "btn primary");
      replace.onclick = () => apply(true);
      panel.append(
        element(
          "span",
          "Der Name und die Notiz der bestehenden Variante bleiben erhalten. Du kannst die Übernahme rückgängig machen.",
          "hint",
        ),
        replace,
      );
    }
    const copy = element(
      "button",
      "Als neue Variante übernehmen",
      imported || original.id === "ist" ? "btn primary" : "btn",
    );
    copy.onclick = () => apply(false);
    panel.append(copy);
  }

  function unavailable(container, error) {
    if (error instanceof LockedBranchError) {
      container.replaceChildren(
        element(
          "p",
          error.message + " Bitte lass den Vorschlag unter Beachtung der Sperre überarbeiten.",
          "review-warning",
        ),
      );
      return;
    }
    container.replaceChildren(
      element(
        "p",
        "Dieser Entwurf passt nicht mehr zum Stand oder enthält unvollständige Angaben. Bitte lass die betroffenen Einheiten, Zuordnungen und Quellen erneut prüfen.",
        "review-warning",
      ),
    );
    if (turn.changes?.length) container.append(changeList(turn.changes));
  }
  function earlier(open = false) {
    const details = element("details", "", "earlier-plan");
    const content = element("div");
    const targetName = target()?.name;
    const summary = element("summary", "Früherer Entwurf · " + plan.name);
    summary.append(
      element("span", targetName ? "Vorschlag für „" + targetName + "“ prüfen" : "Details anzeigen"),
    );
    details.append(summary, content);
    slot.replaceChildren(details);
    function review() {
      if (content.childElementCount || !details.isConnected) return;
      const stand = target();
      if (!stand) {
        content.append(
          element(
            "p",
            "„" +
              turn.stand +
              "“ fehlt in diesem Projekt oder ist nicht eindeutig zugeordnet. Öffne das ursprüngliche Projekt, um den Entwurf zu prüfen.",
          ),
        );
      } else if (stand.id !== current().id) {
        const switchTo = element("button", "„" + stand.name + "“ öffnen und prüfen", "btn");
        switchTo.onclick = () => {
          if (target()?.id === stand.id) choose(stand.id);
          earlier(true);
        };
        content.append(
          element(
            "p",
            "Dieser Vorschlag gehört zu „" + stand.name + "“. Der geöffnete Stand bleibt unverändert.",
          ),
          switchTo,
        );
      } else {
        try {
          preview(content, stand, prepare(stand), true);
        } catch (error) {
          unavailable(content, error);
        }
        return;
      }
      if (turn.changes?.length) content.append(changeList(turn.changes));
    }
    details.ontoggle = () => {
      if (!details.open) return;
      review();
      details.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    };
    if (open) {
      details.open = true;
      review();
    }
  }

  function exact(prepared) {
    if (target()?.id !== current().id) return earlier();
    try {
      const data = prepared ?? prepare(current());
      turn.changes = data.changes;
      preview(slot, current(), data, false);
    } catch (error) {
      unavailable(slot, error);
    }
  }
  if (submitted !== undefined) {
    // Snapshot changes even if the user switched tabs or edited a unit during generation.
    try {
      const prepared = prepare(JSON.parse(submitted));
      turn.changes = prepared.changes;
      if (submitted === JSON.stringify(current())) exact(prepared);
      else earlier();
    } catch (error) {
      unavailable(slot, error);
    }
  } else earlier();
  return { exact, earlier };
}
