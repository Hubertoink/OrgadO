import { fields, rootId, vkTotals, formatVK } from "./model.js";
import { connectionSettings } from "./connection.js";
import { chatArchive } from "./chat-history.js";
import { chatView } from "./chat-view.js";
import { liveAnswer, receive } from "./chat-stream.js";
import { renderReport } from "./report.js";
import { questionReplies } from "./question-replies.js";
import { layoutChart } from "./layout.js";
import { attachFiles } from "./attachments.js";
import { prepareVariant, prepareImport } from "./proposal.js";
import { mimes } from "./media.js";
const $ = (id) => document.getElementById(id);
function userLabel(attachment) {
  const label = { image: "Bild", file: "Datei", multiple: "Anhänge" }[attachment];
  return label ? "Du · " + label + " mitgesendet" : "Du";
}

function localCheck(stand) {
  const reports = new Map(),
    free = [],
    empty = [];
  for (const u of stand.units) {
    if (u.parent) reports.set(u.parent, (reports.get(u.parent) || 0) + 1);
    else if (u.id !== rootId) free.push(u.name);
    if (!u.tasks.trim()) empty.push(u.name);
  }
  const top = stand.units
    .filter((u) => reports.has(u.id))
    .sort((a, b) => reports.get(b.id) - reports.get(a.id))
    .slice(0, 4)
    .map((u) => u.name + " (" + reports.get(u.id) + ")");
  const vk = vkTotals(stand.units).get(rootId).total;
  const sample = (names) => names.slice(0, 5).join(", ") + (names.length > 5 ? " …" : "");
  return [
    stand.name + " · " + stand.units.length + " Einheiten einschließlich Abteilungsleitung",
    vk !== undefined
      ? "Erfasste Stellenanteile der Abteilung einschließlich Untereinheiten · " + formatVK(vk)
      : "",
    free.length ? free.length + " freie Zweige\n" + sample(free) : "Alle Einheiten sind zugeordnet.",
    top.length ? "Die meisten direkten Untereinheiten\n" + top.join("\n") : "",
    empty.length
      ? "Ohne Aufgabenbeschreibung (" + empty.length + ")\n" + sample(empty)
      : "Alle Einheiten haben Aufgabenbeschreibungen.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// Only include known project fields, even after importing a file with extra metadata.
function snapshot(stand, full, people) {
  const totals = full ? vkTotals(stand.units) : null;
  const keys = full ? [...fields, "color", "staffLayout", "vk"] : ["name", "code", "type", "scope"];
  return {
    id: stand.id,
    name: stand.name,
    note: full ? stand.note : undefined,
    units: stand.units.map((u) => ({
      id: u.id,
      parent: u.parent,
      ...Object.fromEntries(keys.map((key) => [key, u[key]])),
      vkTotal: totals?.get(u.id).total,
      position: full && u.position ? { x: u.position.x, y: u.position.y } : undefined,
      people: people ? u.people?.map(({ name, role, source }) => ({ name, role, source })) : undefined,
    })),
  };
}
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
export function initAgent(current, variants, createVariant) {
  let session = null,
    history = [],
    sources = new Map(),
    controller = null,
    restoreId = 0;
  const app = location.protocol === "http:" && location.hostname === "127.0.0.1";
  const pane = $("agent"),
    input = $("agent-input"),
    scope = $("agent-scope");
  const config = $("agent-config"),
    log = $("agent-log");
  const effort = $("agent-effort"),
    web = $("agent-web"),
    people = $("agent-people");
  const replies = questionReplies(update);
  const attachments = attachFiles(update, () => session && config.hidden && !controller && pane.open);
  const archive = chatArchive(restore);
  const view = chatView(archive);
  const connection = connectionSettings(archive);
  let initializing = app;
  function applyPreferences(prefs) {
    if (!prefs) return;
    if ([...scope.options].some((o) => o.value === prefs.scope)) scope.value = prefs.scope;
    if (typeof prefs.people === "boolean") people.checked = prefs.people;
    if (typeof prefs.web === "boolean") web.checked = prefs.web;
    if ([...effort.options].some((o) => o.value === prefs.effort)) effort.value = prefs.effort;
  }
  function chatSettings() {
    return { scope: scope.value, people: people.checked, web: web.checked, effort: effort.value };
  }
  async function fingerprint(version) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(version));
    return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
  }
  function previewPlan(entry, result, version, turn) {
    if (
      !result.imported &&
      result.researched &&
      result.plan.operations.some((op) => op.action === "person" && !op.source)
    )
      throw Error();
    const { draft, changes } = result.imported
      ? prepareImport(variants(), result.plan)
      : prepareVariant(current(), variants(), result.plan, [...sources.keys()]);
    const panel = document.createElement("section"),
      title = document.createElement("strong"),
      list = document.createElement("ul"),
      apply = document.createElement("button");
    panel.className = "proposal";
    title.textContent =
      draft.name +
      (result.imported ? " · Importvorschau · " + draft.units.length + " Einheiten" : " · Vorschau");
    for (const text of changes) {
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    }
    apply.className = "btn primary";
    apply.textContent = "Als neue Variante übernehmen";
    apply.onclick = () => {
      if (version !== JSON.stringify(current()) || variants().some((v) => v.name === draft.name)) {
        apply.disabled = true;
        apply.textContent = "Stand geändert. Bitte neu erstellen.";
        return;
      }
      apply.disabled = true;
      apply.textContent = "Variante übernommen";
      attachments.clear();
      if (pane.matches(":modal")) toggle(false);
      createVariant(draft, result.imported);
    };
    panel.append(title);
    if (result.imported) {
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
      svg.querySelectorAll(".adder,.outline").forEach((el) => el.remove());
      const image = document.createElement("img");
      image.alt = "Organigramm aus der Vorlage";
      image.src =
        "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      const details = document.createElement("details"),
        summary = document.createElement("summary");
      summary.textContent = "Einheiten und Zuordnungen prüfen";
      details.append(summary, list);
      panel.append(image, details);
    } else {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent =
        changes.length === 1 ? "1 Änderung prüfen" : changes.length + " Änderungen prüfen";
      details.open = changes.length <= 4;
      details.append(summary, list);
      panel.append(impactTable(current(), draft), details);
    }
    const note = document.createElement("span");
    note.className = "hint";
    note.textContent = "Die Variante enthält eine Kurznotiz. Die vollständige Antwort bleibt im Chatverlauf.";
    turn.changes = changes;
    panel.append(note, apply);
    entry.append(panel);
  }
  function settings(open) {
    config.hidden = !open;
    $("agent-chat").hidden = open;
    $("agent-settings").setAttribute("aria-expanded", open);
    if (!open) $("agent-key").value = "";
    if (open && app) $("agent-key").focus();
  }
  function toggle(open) {
    if (open) view.show();
    else pane.close();
    $("assistant").setAttribute("aria-expanded", open);
    if (open) {
      update();
      if (session && config.hidden) input.focus();
      else $("agent-settings").focus();
    } else {
      settings(false);
      archive.show(false);
      $("assistant").focus();
    }
  }
  let outside = false;
  pane.onpointerdown = (e) => {
    outside = pane.matches(":modal") && e.target === pane && e.button === 0;
  };
  pane.onclick = (e) => {
    if (outside && e.target === pane) toggle(false);
    outside = false;
  };
  pane.oncancel = (e) => {
    e.preventDefault();
    toggle(false);
  };
  function composedText() {
    return [replies.message(), input.value.trim()].filter(Boolean).join("\n\n");
  }
  function update() {
    $("agent-disconnect").hidden = !session && !connection.saved();
    $("agent-disconnect").textContent = connection.saved() ? "Verbindung löschen" : "Trennen";
    $("agent-connect").textContent = session ? "Änderungen übernehmen" : "Prüfen und verbinden";
    $("agent-setup").disabled = initializing;
    $("agent-key").disabled =
      $("agent-model").disabled =
      $("agent-remember").disabled =
        !app || initializing || !!controller;
    $("agent-intro").hidden = !!session;
    $("agent-compose").hidden = !session;
    $("agent-key").required = !session;
    $("agent-key").placeholder = session ? "Bisherigen Schlüssel weiterverwenden" : "sk-…";
    $("agent-suggest").hidden = !session;
    $("agent-review").hidden = !session || scope.value === "none";
    $("agent-welcome").querySelector("h3").textContent = session
      ? "Wie kann ich helfen?"
      : "Organisation prüfen";
    $("agent-welcome").querySelector("p").textContent = !session
      ? "Der lokale Check zeigt freie Einheiten, Leitungsspannen und fehlende Aufgaben im aktuellen Stand."
      : scope.value === "none"
        ? "Stelle eine Frage ohne Projektdaten. Der Strukturcheck läuft immer lokal."
        : "Frag nach Zuständigkeiten oder beschreibe eine Änderung. Ich kann eine Variante vorbereiten, die du vor der Übernahme prüfst.";
    $("agent-status").textContent = session ? "OpenAI · " + session.model : "Lokaler Modus";
    $("agent-status").classList.toggle("connected", !!session);
    const project = scope.value !== "none";
    people.disabled = !project || !!controller;
    for (const control of [web, effort, scope]) control.disabled = !!controller;
    $("agent-options").querySelector("summary").textContent = [
      "Automatisch",
      scope.selectedOptions[0].textContent,
      web.checked ? "" : "Websuche aus",
    ]
      .filter(Boolean)
      .join(" · ");
    const included = {
      all: "alle Stände mit Aufgaben, VK, Profilen und Notizen",
      current: "den aktuellen Stand mit Aufgaben, VK, Profilen und Notizen",
      structure: "die aktuelle Struktur",
    }[scope.value];
    $("agent-disclosure").textContent = project
      ? "OpenAI erhält den Chat und " +
        included +
        (people.checked ? " einschließlich Personen." : " ohne Personenfelder.")
      : "OpenAI erhält den Chat ohne Projektdaten. Varianten sind hier nicht verfügbar.";
    attachments.disable(!session || !!controller);
    const count = replies.refresh(!!controller, !!session);
    const tooLong = composedText().length > 30000;
    $("reply-limit").hidden = !tooLong;
    $("agent-send").querySelector("span").textContent = count ? "Gesammelt senden" : "Senden";
    $("agent-send").disabled =
      !session ||
      attachments.busy ||
      tooLong ||
      (!count && !input.value.trim() && !attachments.names().length);
    $("agent-send").hidden = !!controller;
    $("agent-stop").hidden = !controller;
    $("agent-history").disabled = $("agent-clear").disabled = !!controller;
    input.disabled = !session || !!controller;
    $("agent-settings").disabled = initializing || !!controller;
    $("agent-connect").disabled = initializing || !!controller || !app;
    $("agent-back").disabled = !!controller;
    $("agent-disconnect").disabled = !!controller;
    input.placeholder =
      session && count
        ? "Optional etwas zu den Antworten ergänzen …"
        : session
          ? attachments.names().length
            ? "Ohne Nachricht senden, um die Vorlage zu analysieren …"
            : "Frage stellen oder Datei einfügen …"
          : "Zum Chatten zuerst die KI einrichten.";
  }
  function stop() {
    controller?.abort();
    controller = null;
    $("agent-wait").hidden = true;
    update();
  }
  function clear(keepAttachments = false, reset = true) {
    restoreId++;
    replies.reset();
    if (reset) archive.reset();
    stop();
    history = [];
    sources.clear();
    if (!keepAttachments) attachments.clear();
    log.replaceChildren();
    $("agent-options").open = false;
    $("agent-welcome").hidden = false;
    input.value = "";
    update();
  }
  function remember(turn) {
    const { result } = turn;
    for (const c of result.citations) sources.set(c.url, c.title);
    let content = result.text;
    if (result.citations.length)
      content += "\nBelegte Quellen: " + JSON.stringify(result.citations.map((c) => c.url));
    if (turn.changes)
      content +=
        "\nFrüherer Vorschlag für " +
        turn.stand +
        " (aktueller Stand laut Projektdaten): " +
        JSON.stringify(result.plan.operations ?? result.plan.units);
    history.push({ role: "user", content: turn.prompt }, { role: "assistant", content });
    history = history.slice(-14);
  }
  function answer(turn, version, allowPlan) {
    const { result } = turn;
    const entry = message(
      (result.researched ? "OrgadO · Webrecherche" : "OrgadO · KI") + " · " + turn.stand,
      result.text,
      "answer",
    );
    for (const c of result.citations) sources.set(c.url, c.title);
    for (const op of result.plan?.operations || []) {
      if (
        op?.action === "person" &&
        sources.has(op.source) &&
        !result.citations.some((c) => c.url === op.source)
      )
        result.citations.push({
          url: op.source,
          title: sources.get(op.source),
          start: result.text.length,
          end: result.text.length,
        });
    }
    replies.bind(renderReport(entry, result, turn.attachment), turn);
    if (result.plan) {
      if (allowPlan) {
        try {
          previewPlan(entry, result, version, turn);
        } catch {
          message(
            "Entwurf nicht anwendbar",
            "Zuordnungen oder Quellen sind unvollständig. Bitte den Entwurf präzisieren.",
            "error",
          );
        }
      } else {
        const details = document.createElement("details"),
          summary = document.createElement("summary");
        summary.textContent = "Früherer Entwurf · " + result.plan.name;
        details.append(summary);
        for (const text of turn.changes || []) {
          const item = document.createElement("p");
          item.textContent = text;
          details.append(item);
        }
        entry.append(details);
      }
    }
    remember(turn);
    return entry;
  }
  function restore(thread) {
    clear(false, false);
    if (!thread) return;
    applyPreferences(thread.settings);
    $("agent-welcome").hidden = true;
    const version = JSON.stringify(current()),
      token = restoreId;
    let digest;
    for (const turn of thread.turns) {
      if (turn.local) {
        message("Lokaler Strukturcheck", turn.local, "local");
        continue;
      }
      message(userLabel(turn.attachment), turn.prompt, "user");
      const entry = answer(turn, version, false);
      if (turn.stamp && turn.changes)
        (digest ??= fingerprint(version)).then((stamp) => {
          if (token !== restoreId || turn.stamp !== stamp || version !== JSON.stringify(current())) return;
          try {
            previewPlan(entry, turn.result, version, turn);
            entry.querySelector(":scope > details")?.remove();
          } catch {}
        });
    }
    update();
    bottom();
  }
  function bottom() {
    const area = $("agent-scroll");
    area.scrollTop = area.scrollHeight;
  }
  function message(label, content, kind) {
    const entry = document.createElement("article");
    entry.className = kind;
    const heading = document.createElement("strong"),
      body = document.createElement("p");
    heading.textContent = label;
    body.textContent = content;
    entry.append(heading, body);
    log.append(entry);
    bottom();
    return entry;
  }
  async function request(route, data, signal, live) {
    let response, result;
    try {
      response = await fetch("/api/" + route, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-OrgadO": "1" },
        body: JSON.stringify({ ...data, session: session?.session }),
        signal,
        cache: "no-store",
        keepalive: route === "disconnect",
      });
      result = await receive(response, live);
    } catch {
      throw Error("Lokaler KI-Dienst nicht erreichbar. Starte die App über den mitgelieferten Starter.");
    }
    if (!response.ok || result.error) {
      if (route === "chat" && response.status === 401) {
        session = null;
        await connection.forget();
        $("agent-feedback").textContent = "Bitte den API-Schlüssel erneut eingeben.";
      }
      throw Error(result.error || "Die Anfrage ist fehlgeschlagen.");
    }
    return result;
  }
  $("assistant").onclick = () => toggle(!pane.open);
  $("agent-close").onclick = () => toggle(false);
  $("agent-settings").onclick = () => settings(config.hidden);
  $("agent-back").onclick = () => settings(false);
  $("agent-setup").onclick = () => settings(true);
  $("agent-review").onclick = () => {
    input.value =
      "Würdige den aktiven Entwurf kritisch und entwickle eine zweite Variante nach einem anderen Organisationsprinzip. Vergleiche beide anhand derselben Kriterien und gib eine begründete Empfehlung. Was müssen wir vor der Entscheidung klären?";
    update();
    input.focus();
  };
  $("agent-suggest").onclick = () => {
    input.value = web.checked
      ? "Recherchiere auf den offiziellen Seiten der Stadt Mannheim die Leitung der Jugendförderung und der zugehörigen Sachgebiete. Nenne Belege und kennzeichne offene Stellen oder unklare Angaben."
      : scope.value === "none"
        ? "Wann ist eine Stabsstelle sinnvoll?"
        : "Prüfe die Leitungsspannen und entwirf eine Variante mit klareren Zuständigkeiten.";
    update();
    input.focus();
  };
  $("agent-check").onclick = () => {
    $("agent-welcome").hidden = true;
    const local = localCheck(current());
    message("Lokaler Strukturcheck", local, "local");
    archive.add({ local, stand: current().name }, chatSettings());
  };
  $("agent-clear").onclick = () => clear();
  function savePreferences() {
    archive.setPreferences({ chat: chatSettings() });
    update();
  }
  web.onchange = effort.onchange = savePreferences;
  scope.onchange = people.onchange = () => {
    const draft = input.value;
    clear(true);
    $("agent-options").open = true;
    input.value = draft;
    savePreferences();
  };
  if (!app) {
    $("agent-how").textContent =
      "Für den KI-Chat öffne OrgadO über den App-Starter. In der HTML-Einzeldatei ist der lokale Strukturcheck verfügbar.";
    $("agent-key").disabled = $("agent-model").disabled = true;
  }
  config.onsubmit = async (e) => {
    e.preventDefault();
    if (!app || controller || initializing) return;
    const persist = $("agent-remember").checked;
    const active = (controller = new AbortController());
    const key = $("agent-key").value.trim();
    $("agent-key").value = "";
    $("agent-feedback").textContent = "Modellzugriff wird geprüft …";
    update();
    try {
      const next = await request("connect", { model: $("agent-model").value.trim(), key }, active.signal);
      if (active.signal.aborted) return;
      session = next;
      if (!(await connection.connected(next, persist))) return;
      $("agent-feedback").textContent = "Verbunden mit " + session.model;
      settings(false);
      if (pane.matches(":modal") || pane.contains(document.activeElement)) input.focus();
    } catch (error) {
      $("agent-feedback").textContent = error.message;
    } finally {
      if (controller === active) stop();
    }
  };
  $("agent-disconnect").onclick = async () => {
    if (controller) return;
    const saved = connection.saved();
    const active = (controller = new AbortController());
    update();
    try {
      if (!(await connection.forget())) return;
      if (session) await request("disconnect", {}).catch(() => {});
      session = null;
      $("agent-key").value = "";
      attachments.clear();
      $("agent-feedback").textContent = saved ? "Gespeicherte Verbindung gelöscht." : "Verbindung getrennt.";
    } finally {
      if (controller === active) stop();
    }
  };
  window.addEventListener("pagehide", (event) => {
    if (window.orgadoDesktop && !event.persisted && session) request("disconnect", {}).catch(() => {});
  });
  $("agent-stop").onclick = () => {
    stop();
    input.focus();
  };
  input.oninput = update;
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $("agent-compose").requestSubmit();
    }
  };
  pane.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (!$("chat-history").hidden) archive.show(false);
      else if (config.hidden) toggle(false);
      else settings(false);
    }
  });
  $("agent-compose").onsubmit = async (e) => {
    e.preventDefault();
    const attached = attachments.parts();
    const draft = input.value;
    const content =
      composedText() ||
      (attached.length
        ? scope.value === "none"
          ? "Was ist in der Vorlage zu erkennen?"
          : "Lege aus der Vorlage ein Organigramm als neue Variante an. Frage bei Unklarheiten nach."
        : "");
    if (!content || content.length > 30000 || controller || !session || attachments.busy) return;
    const version = JSON.stringify(current());
    const stands = [current()];
    if (scope.value === "all") stands.push(...variants().filter((v) => v.id !== current().id));
    const context =
      scope.value === "none"
        ? null
        : stands.map((v) => snapshot(v, scope.value !== "structure", people.checked));
    const active = (controller = new AbortController());
    const messages = [
      ...history.slice(-14).map(({ role, content }) => ({ role, content: content.slice(0, 30000) })),
      { role: "user", content },
    ];
    $("agent-welcome").hidden = true;
    $("agent-wait").hidden = false;
    const live = liveAnswer(log, active.signal);
    const stand = current().name;
    input.value = "";
    const names = attachments.names();
    let attachment;
    if (names.length > 1) attachment = "multiple";
    else if (names.length) attachment = mimes[attached[0].kind].startsWith("image/") ? "image" : "file";
    const outgoing = message(
      userLabel(attachment),
      content + (attached.length ? "\n📎 " + names.join(", ") : ""),
      "user",
    );
    $("agent-options").open = false;
    update();
    bottom();
    let answerEntry, progress;
    try {
      const result = await request(
        "chat",
        { messages, context, effort: effort.value, web: web.checked, attachments: attached },
        active.signal,
        live,
      );
      if (active.signal.aborted) return;
      const turn = { prompt: content, stand, result, attachment };
      if (result.plan) {
        live.progress("preview");
        turn.stamp = await fingerprint(version);
      }
      if (active.signal.aborted) return;
      progress = live.finish();
      answerEntry = answer(turn, version, version === JSON.stringify(current()));
      archive.add(turn, chatSettings());
      replies.sent();
    } catch (error) {
      if (!active.signal.aborted) message("Anfrage fehlgeschlagen", error.message, "error");
      if (outgoing.isConnected) {
        outgoing.remove();
        input.value = draft;
        update();
      }
    } finally {
      if (controller === active) {
        stop();
        if (pane.matches(":modal") || pane.contains(document.activeElement))
          input.focus({ preventScroll: true });
        if (answerEntry) {
          const area = $("agent-scroll");
          area.scrollTop = progress.streamed
            ? progress.follow
              ? area.scrollHeight
              : progress.scroll
            : answerEntry.offsetTop - 12;
        } else bottom();
      }
    }
  };
  try {
    applyPreferences(archive.preferences().chat);
    restore(archive.current());
  } catch {
    clear(false, false);
    $("chat-warning").textContent =
      "Das letzte Gespräch konnte nicht geladen werden. Andere Gespräche sind über den Verlauf verfügbar.";
    $("chat-warning").hidden = false;
  }
  if (app) {
    connection.restore().then((restored) => {
      session = restored;
      initializing = false;
      update();
    });
  }
  return {
    refresh: update,
    hasPendingInput: () => !!(controller || composedText() || attachments.busy || attachments.names().length),
    archive,
    openProject: (history) => archive.openProject(history, chatSettings()),
  };
}
